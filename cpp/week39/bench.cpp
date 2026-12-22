// Speed goals for week 39. Run in the release build: ./w39_bench [task]
//
// Task 3 uses OMP_NUM_THREADS threads (the grader uses 4). Tasks 5 to 8 need a
// folder on a disk, with about 1.5 GB of free space:
//
//   TIRA_SCRATCH=~/scratch ./w39_bench task5
//
// All goals are provisional: they come from reasoning, and not from a calibration
// (cpp/CALIBRATION.md). Calibrate them on the course machine and on its disk.
#include <omp.h>

#include <algorithm>
#include <atomic>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <optional>
#include <print>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

#include "tasks.hpp"
#include "tira.hpp"
#include "workload.hpp"

using namespace w39;

namespace {

// Memory for direct I/O.
struct alignas(page_bytes) Page {
    std::byte bytes[page_bytes];
};
std::span<std::byte> bytes_of(std::vector<Page>& pages) { return {pages[0].bytes, pages.size() * page_bytes}; }

// The disk benchmarks need a real disk, and two of them io_uring. Without them there
// is no result, and no result is not a success.
bool has_disk(std::string_view task, bool needs_ring) {
    if (!scratch_is_on_a_disk()) {
        std::println("{}: SKIPPED, the folder {} is in memory (set TIRA_SCRATCH to a folder on a disk)", task, scratch_folder().string());
        return false;
    }
    if (needs_ring && !Ring::available()) {
        std::println("{}: SKIPPED, this system does not allow io_uring", task);
        return false;
    }
    OsFile file;
    if (!file.direct(true)) {
        std::println("{}: SKIPPED, the folder {} has no direct I/O", task, scratch_folder().string());
        return false;
    }
    return true;
}

// ---------------------------------------------------------------- Memory

// A server that reads 40 documents, looks at each one, and forgets it.
bool bench_arena() {
    constexpr std::size_t documents = 40, nodes = 5000;
    std::vector<std::vector<NodeShape>> shapes(documents);
    std::uint64_t want = 0, got = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            for (std::size_t d = 0; d < documents; ++d) shapes[d] = make_document(nodes, seed + d);
        },
        [&] {
            want = 0;
            std::pmr::memory_resource* const memory = std::pmr::new_delete_resource();
            for (const auto& shape : shapes) {
                Node* const root = build_document(shape, memory);
                want = want * 31 + read_document(root);
                destroy_document(root, memory);
            }
        },
        [&] {
            got = 0;
            Arena arena;
            for (const auto& shape : shapes) {
                got = got * 31 + read_document(build_document(shape, &arena));
                arena.release();
            }
        },
        [&] { return got == want; }, 9, 391);
    return tira::report("task1 Arena, documents", r, 2.5);  // provisional
}

bool bench_heap() {
    constexpr std::size_t slots = 10'000;
    std::vector<HeapStep> steps;
    std::vector<std::byte*> blocks(slots);
    std::uint64_t want = 0, got = 0;
    auto r = tira::compare_fresh([&](std::uint64_t seed) { steps = make_steps(2'000'000, slots, seed); },
                                 [&] { want = run_steps(steps, blocks, [](std::size_t n) { return std::malloc(n); }, [](void* p) { std::free(p); }); },
                                 [&] {
                                     SizeClassHeap heap;
                                     got = run_steps(steps, blocks, [&](std::size_t n) { return heap.allocate(n); }, [&](void* p) { heap.deallocate(p); });
                                 },
                                 [&] { return got == want; }, 9, 392);
    return tira::report("task2 SizeClassHeap", r, 1.5);  // provisional
}

// Each thread works with its own blocks. Then pairs of threads: one allocates, and
// the other one gives the blocks back.
bool bench_threads() {
    const int threads = std::max(2, static_cast<int>(tira::threads()));
    constexpr std::size_t slots = 2000;
    std::vector<std::vector<HeapStep>> steps(static_cast<std::size_t>(threads));
    std::uint64_t want = 0, got = 0;

    const auto churn = [&](auto make_cache) {
        std::uint64_t sum = 0;
#pragma omp parallel num_threads(threads) reduction(+ : sum)
        {
            auto cache = make_cache();
            std::vector<std::byte*> blocks(slots);
            sum += run_steps(steps[static_cast<std::size_t>(omp_get_thread_num())], blocks, [&](std::size_t n) { return cache->allocate(n); },
                             [&](void* p) { cache->deallocate(p); });
        }
        return sum;
    };
    const auto fresh = [&](std::uint64_t seed) {
        for (std::size_t t = 0; t < steps.size(); ++t) steps[t] = make_steps(200'000, slots, seed + t);
    };
    baseline::LockedHeap locked;
    auto r = tira::compare_fresh(
        fresh, [&] { want = churn([&] { return &locked; }); },
        [&] {
            ThreadCachedHeap heap;
            got = churn([&] { return std::make_unique<ThreadCachedHeap::Cache>(heap); });
        },
        [&] { return got == want; }, 9, 393);
    const bool alone = tira::report("task3 every thread for itself", r, 5.0);  // provisional

    const int pairs = threads / 2;
    constexpr std::size_t groups = 500;
    const auto hand_over = [&](auto make_cache) {
        std::vector<Pipe> pipes(static_cast<std::size_t>(pairs));
        std::uint64_t sum = 0;
#pragma omp parallel num_threads(2 * pairs) reduction(+ : sum)
        {
            const auto id = static_cast<std::size_t>(omp_get_thread_num());
            auto cache = make_cache();
            Pipe& pipe = pipes[id / 2];
            const std::vector<HeapStep>& work = steps[id / 2];
            for (std::size_t g = 0; g < groups; ++g) {
                if (id % 2 == 0) {
                    Pipe::Group group;
                    for (std::size_t i = 0; i < Pipe::group; ++i) {
                        const std::uint64_t number = g * Pipe::group + i;
                        group[i] = static_cast<std::byte*>(cache->allocate(std::max(8u, work[number].bytes)));
                        std::memcpy(group[i], &number, sizeof number);
                    }
                    pipe.put(group);
                } else {
                    for (std::byte* p : pipe.take()) {
                        std::uint64_t number = 0;
                        std::memcpy(&number, p, sizeof number);
                        sum += number * number;
                        cache->deallocate(p);
                    }
                }
            }
        }
        return sum;
    };
    r = tira::compare_fresh(
        fresh, [&] { want = hand_over([&] { return &locked; }); },
        [&] {
            ThreadCachedHeap heap;
            got = hand_over([&] { return std::make_unique<ThreadCachedHeap::Cache>(heap); });
        },
        [&] { return got == want; }, 9, 394);
    return tira::report("task3 producer and consumer", r, 3.0) && alone;  // provisional
}

bool bench_classes() {
    constexpr std::size_t k = class_count;
    std::vector<SizeCount> histogram;
    std::vector<std::uint32_t> want, got;
    auto r = tira::compare_fresh([&](std::uint64_t seed) { histogram = make_histogram(3000, max_small, seed); },
                                 [&] { want = baseline::best_classes(histogram, k); }, [&] { got = best_classes(histogram, k); },
                                 [&] {
                                     return !got.empty() && got.size() <= k && std::ranges::is_sorted(got) && got.back() == histogram.back().bytes &&
                                            internal_waste(histogram, got) == internal_waste(histogram, want);
                                 },
                                 9, 395);
    const bool ok = tira::report("task4 best_classes", r, 15.0);  // provisional
    double asked = 0;
    for (const auto [bytes, count] : histogram) asked += static_cast<double>(bytes) * static_cast<double>(count);
    std::println("      waste of the last histogram: {:.2f} % with the {} classes of size_classes.hpp, {:.2f} % with the best {} (no goal)",
                 100 * static_cast<double>(internal_waste(histogram, class_bytes)) / asked, class_count,
                 100 * static_cast<double>(internal_waste(histogram, want)) / asked, k);
    return ok;
}

// ---------------------------------------------------------------- The disk

bool bench_direct() {
    if (!has_disk("task5", false)) return false;
    constexpr std::size_t file_bytes = std::size_t{256} << 20, range = (std::size_t{16} << 20) + 12'345;
    OsFile file;
    write_test_data(file, file_bytes, 395);
    file.direct(true);
    std::vector<Page> simple(range / page_bytes + 2), mine(range / page_bytes + 2);
    const std::span<std::byte> want = bytes_of(simple).first(range), got = bytes_of(mine).subspan(777, range);  // not a good address
    std::uint64_t want_at = 0, got_at = 0;
    std::size_t want_bytes = 0, got_bytes = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            want_at = rng.below(file_bytes - range);  // two places, so that no side reads what the other one has just read
            got_at = rng.below(file_bytes - range);
        },
        [&] { want_bytes = baseline::read_direct(file, want_at, want); }, [&] { got_bytes = read_direct(file, got_at, got); },
        [&] { return want_bytes == range && got_bytes == range && is_expected(395, want_at, want) && is_expected(395, got_at, got); }, 9, 396);
    return tira::report("task5 read_direct, 16 MB", r, 5.0);  // provisional
}

// Counts the syncs of a log.
class CountedFile final : public File {
public:
    explicit CountedFile(File& file) : file_(file) {}
    std::int64_t pread(std::byte* to, std::size_t bytes, std::uint64_t offset) override { return file_.pread(to, bytes, offset); }
    std::int64_t pwrite(const std::byte* from, std::size_t bytes, std::uint64_t offset) override { return file_.pwrite(from, bytes, offset); }
    std::int64_t fdatasync() override {
        syncs.fetch_add(1, std::memory_order_relaxed);
        return file_.fdatasync();
    }
    DirectRules rules() const override { return file_.rules(); }
    std::atomic<std::size_t> syncs{0};

private:
    File& file_;
};

bool bench_log() {
    if (!has_disk("task6", false)) return false;
    constexpr std::size_t threads = 16, records = 8;
    std::vector<std::string> payloads;
    std::optional<OsFile> want_file, got_file;
    std::size_t syncs = 0;
    const auto run = [&](auto& log) {
        std::vector<std::jthread> pool;
        for (std::size_t t = 0; t < threads; ++t)
            pool.emplace_back([&, t] {
                for (std::size_t i = 0; i < records; ++i) log.append(payloads[t * records + i]);
            });
    };
    // All records are in the file, in any sequence.
    const auto is_complete = [&](File& file) {
        std::vector<std::string> found = recover(read_file(file)).records, all = payloads;
        std::ranges::sort(found);
        std::ranges::sort(all);
        return found == all;
    };
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            payloads.clear();
            for (std::size_t i = 0; i < threads * records; ++i) payloads.push_back(std::to_string(rng()) + std::string(100 + rng.below(200), 'x'));
            want_file.emplace();
            got_file.emplace();
        },
        [&] {
            baseline::SyncLog log(*want_file);
            run(log);
        },
        [&] {
            CountedFile file(*got_file);
            GroupCommitLog log(file);
            run(log);
            syncs = file.syncs;
        },
        [&] { return is_complete(*want_file) && is_complete(*got_file); }, 7, 397);
    const bool ok = tira::report("task6 GroupCommitLog, 16 threads", r, 4.0);  // provisional
    std::println("      the last round: {} records, and your log called fdatasync {} times (no goal)", threads * records, syncs);
    return ok;
}

bool bench_reader() {
    if (!has_disk("task7", true)) return false;
    constexpr std::size_t file_pages = std::size_t{1} << 18, reads = 4096;  // 1 GB, and 16 MB of it in each round
    OsFile file;
    write_test_data(file, file_pages * page_bytes, 397);
    file.direct(true);
    Ring ring(file.descriptor(), 64);
    std::vector<PageId> want_pages(reads), got_pages(reads);
    std::vector<Page> want(reads), got(reads);
    const auto is_right = [&](std::span<const PageId> pages, std::vector<Page>& bytes) {
        for (std::size_t i = 0; i < reads; ++i)
            if (!is_expected(397, std::uint64_t{pages[i]} * page_bytes, bytes[i].bytes)) return false;
        return true;
    };
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            for (PageId& p : want_pages) p = static_cast<PageId>(rng.below(file_pages));
            for (PageId& p : got_pages) p = static_cast<PageId>(rng.below(file_pages));
        },
        [&] { baseline::read_pages(file, want_pages, bytes_of(want)); }, [&] { read_pages(ring, got_pages, bytes_of(got)); },
        [&] { return is_right(want_pages, want) && is_right(got_pages, got); }, 9, 398);
    return tira::report("task7 read_pages, depth 64", r, 8.0);  // provisional
}

// 60 lists of 64 pages. Most pages come from a small part of the file, and one of
// three pages is changed. Each side has its own file.
bool bench_pool() {
    if (!has_disk("task8", true)) return false;
    constexpr std::size_t file_pages = 16'384, frames = 1024, lists = 60, list = 64;
    OsFile want_file, got_file;
    for (OsFile* f : {&want_file, &got_file}) {
        write_test_data(*f, file_pages * page_bytes, 398);
        f->direct(true);
    }
    Ring ring(got_file.descriptor(), 256);
    std::vector<PageId> pages(lists * list);
    std::vector<bool> changes(pages.size());
    std::optional<baseline::SyncPool> want_pool;
    std::optional<UringPool> got_pool;
    std::uint64_t want = 0, got = 0;
    const auto run = [&](auto& pool) {
        std::vector<std::byte*> data(list);
        std::uint64_t sum = 0;
        for (std::size_t l = 0; l < lists; ++l) {
            const std::span<const PageId> now = std::span(pages).subspan(l * list, list);
            if (!pool.fix_many(now, data)) return std::uint64_t{0};
            for (std::size_t i = 0; i < list; ++i) {
                std::uint64_t word = 0;
                std::memcpy(&word, data[i] + 8 * (l % 512), sizeof word);
                sum = sum * 31 + word;
                word = word * 3 + 1;
                const bool change = changes[l * list + i];
                if (change) std::memcpy(data[i] + 8 * (l % 512), &word, sizeof word);
                pool.unfix(now[i], change);
            }
        }
        pool.checkpoint();
        return sum;
    };
    std::vector<Page> a(256), b(256);
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            for (std::size_t i = 0; i < pages.size(); ++i) {
                pages[i] = static_cast<PageId>(rng.below(rng.below(4) == 0 ? file_pages : file_pages / 16));
                changes[i] = rng.below(3) == 0;
            }
            got_pool.reset();
            want_pool.emplace(want_file, frames);
            got_pool.emplace(ring, frames);
        },
        [&] { want = run(*want_pool); }, [&] { got = run(*got_pool); },
        [&] {
            if (got != want) return false;
            for (std::size_t p = 0; p < file_pages; p += a.size()) {  // the files are equal after the checkpoint
                const auto bytes = static_cast<std::int64_t>(a.size() * page_bytes);
                if (want_file.pread(a[0].bytes, a.size() * page_bytes, p * page_bytes) != bytes) return false;
                if (got_file.pread(b[0].bytes, b.size() * page_bytes, p * page_bytes) != bytes) return false;
                if (std::memcmp(a[0].bytes, b[0].bytes, a.size() * page_bytes) != 0) return false;
            }
            return true;
        },
        9, 399);
    return tira::report("task8 UringPool", r, 5.0);  // provisional
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_arena},
                             {"task2", bench_heap},
                             {"task3", bench_threads},
                             {"task4", bench_classes},
                             {"task5", bench_direct},
                             {"task6", bench_log},
                             {"task7", bench_reader},
                             {"task8", bench_pool}}}
        .run(argc, argv);
}
