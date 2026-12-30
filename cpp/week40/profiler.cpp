#include "profiler.hpp"

#include <cxxabi.h>
#include <dlfcn.h>
#include <fcntl.h>
#include <link.h>
#include <signal.h>
#include <sys/wait.h>
#include <ucontext.h>
#include <unistd.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <cerrno>
#include <charconv>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <format>
#include <fstream>
#include <map>
#include <set>
#include <stdexcept>
#include <thread>
#include <utility>

namespace w40 {

namespace {

class UniqueFd {
public:
    UniqueFd() = default;
    explicit UniqueFd(int fd) noexcept : fd_(fd) {}
    ~UniqueFd() { reset(); }
    UniqueFd(const UniqueFd&) = delete;
    UniqueFd& operator=(const UniqueFd&) = delete;
    UniqueFd(UniqueFd&& other) noexcept : fd_(std::exchange(other.fd_, -1)) {}
    UniqueFd& operator=(UniqueFd&& other) noexcept {
        if (this != &other) reset(std::exchange(other.fd_, -1));
        return *this;
    }

    [[nodiscard]] int get() const noexcept { return fd_; }
    [[nodiscard]] int release() noexcept { return std::exchange(fd_, -1); }
    explicit operator bool() const noexcept { return fd_ >= 0; }

    void reset(int fd = -1) noexcept {
        if (fd_ >= 0) ::close(fd_);
        fd_ = fd;
    }

private:
    int fd_ = -1;
};

// ---------------------------------------------------------------- The samples

constexpr int max_depth = 48;
struct Sample {
    int thread;
    int depth;
    std::array<void*, max_depth> frame;  // the inner function first (frame[0] = interrupted RIP)
};

// Pre-captured readable/writable VMAs from /proc/self/maps so the signal handler can
// verify frame pointers stay inside a mapped stack region without syscalls or locks.
struct Range {
    std::uintptr_t lo = 0;
    std::uintptr_t hi = 0;
    bool is_main_stack = false;
};
constexpr std::size_t max_vmas = 4096;
std::array<Range, max_vmas> vmas{};
std::size_t vma_count = 0;
Range main_stack{};

void load_readable_vmas() {
    vma_count = 0;
    main_stack = {};
    std::ifstream in("/proc/self/maps");
    std::string line;
    while (vma_count < max_vmas && std::getline(in, line)) {
        const std::size_t dash = line.find('-');
        if (dash == std::string::npos) continue;
        const std::size_t sp1 = line.find(' ', dash + 1);
        if (sp1 == std::string::npos || sp1 + 5 > line.size()) continue;
        if (line[sp1 + 1] != 'r' || line[sp1 + 2] != 'w') continue;
        std::uintptr_t lo = 0, hi = 0;
        if (std::from_chars(line.data(), line.data() + dash, lo, 16).ec != std::errc{}) continue;
        if (std::from_chars(line.data() + dash + 1, line.data() + sp1, hi, 16).ec != std::errc{}) continue;
        if (lo >= hi) continue;
        const bool is_stack = line.ends_with("[stack]");
        if (is_stack) main_stack = {lo, hi, true};
        // Keep distinct /proc/self/maps VMAs separate (Linux already merges identical
        // adjacent anonymous VMAs, so adjacent lines are separate mappings that may be unmapped independently).
        vmas[vma_count++] = {lo, hi, is_stack};
    }
}

std::uintptr_t stack_ceiling(std::uintptr_t sp) noexcept {
    std::size_t l = 0, r = vma_count;
    while (l < r) {
        const std::size_t m = l + (r - l) / 2;
        if (vmas[m].hi <= sp) l = m + 1;
        else r = m;
    }
    if (l < vma_count && vmas[l].lo <= sp && sp < vmas[l].hi) return vmas[l].hi;
    constexpr std::uintptr_t max_main_stack_growth = 8u << 20;
    if (main_stack.hi > sp && main_stack.hi - sp <= max_main_stack_growth) return main_stack.hi;
    return 0;
}

// Signal-safe frame-pointer walker (requires -fno-omit-frame-pointer, which w40 exports).
// Avoids glibc backtrace(), which calls dl_iterate_phdr() and can deadlock on _dl_load_lock.
#if defined(__SANITIZE_ADDRESS__)
__attribute__((no_sanitize("address")))
#elif defined(__has_feature)
#if __has_feature(address_sanitizer)
__attribute__((no_sanitize("address")))
#endif
#endif
#if defined(__SANITIZE_THREAD__)
__attribute__((no_sanitize("thread")))
#elif defined(__has_feature)
#if __has_feature(thread_sanitizer)
__attribute__((no_sanitize("thread")))
#endif
#endif
int walk_frame_pointers(const ucontext_t* uc, std::array<void*, max_depth>& frames) noexcept {
    if (uc == nullptr) return 0;
    int depth = 0;
#if defined(__x86_64__)
    const auto rip = static_cast<std::uintptr_t>(uc->uc_mcontext.gregs[REG_RIP]);
    const auto rsp = static_cast<std::uintptr_t>(uc->uc_mcontext.gregs[REG_RSP]);
    std::uintptr_t fp = static_cast<std::uintptr_t>(uc->uc_mcontext.gregs[REG_RBP]);
    if (rip != 0) frames[static_cast<std::size_t>(depth++)] = reinterpret_cast<void*>(rip);
    const std::uintptr_t hi = stack_ceiling(rsp);
    constexpr std::uintptr_t max_frame_jump = 1u << 20;
    while (depth < max_depth && fp != 0 && (fp & 7u) == 0 && fp >= rsp && hi >= 16 && fp <= hi - 16) {
        // Direct aligned volatile loads avoid calling ASan/TSan memcpy interceptors at -O0 inside SIGPROF.
        const std::uintptr_t next_fp = *reinterpret_cast<const volatile std::uintptr_t*>(fp);
        const std::uintptr_t ret_ip = *reinterpret_cast<const volatile std::uintptr_t*>(fp + sizeof(std::uintptr_t));
        if (ret_ip == 0) break;
        frames[static_cast<std::size_t>(depth++)] = reinterpret_cast<void*>(ret_ip);
        if (next_fp <= fp || next_fp - fp > max_frame_jump) break;
        fp = next_fp;
    }
#else
    (void)frames;
#endif
    return depth;
}

// The handler of a signal can run between any two instructions, for example in
// the middle of malloc. So it must not allocate and must not take a lock: it
// writes into an array that exists already.
constexpr std::size_t capacity = 200'000;
std::unique_ptr<Sample[]> samples;
std::atomic<bool> active{false};
std::atomic<std::size_t> used{0};
std::atomic<bool> stopping{true};
std::atomic<std::size_t> in_flight{0};
struct sigaction previous_action {};

static_assert(std::atomic<bool>::is_always_lock_free && std::atomic<std::size_t>::is_always_lock_free);

void take_sample(int, siginfo_t* info, void* uctx) {
    const int saved = errno;
    in_flight.fetch_add(1, std::memory_order_seq_cst);
    if (!stopping.load(std::memory_order_seq_cst) && info != nullptr && info->si_code == SI_TIMER) {
        const std::size_t i = used.fetch_add(1, std::memory_order_relaxed);
        if (i < capacity) {
            Sample& s = samples[i];
            s.thread = info->si_value.sival_int;
            s.depth = walk_frame_pointers(static_cast<const ucontext_t*>(uctx), s.frame);
        }
    }
    in_flight.fetch_sub(1, std::memory_order_acq_rel);
    errno = saved;
}

// The clock that runs only while thread `tid` is on a core. Linux makes its
// number from the number of the thread (pthread_getcpuclockid does the same).
clockid_t cpu_clock_of(int tid) { return static_cast<clockid_t>((~static_cast<unsigned>(tid) << 3) | 6); }

// ---------------------------------------------------------------- Names

// "_ZNSt6vectorIiSaIiEE9push_backEOi" -> "std::vector<int, std::allocator<int> >::push_back(int&&)"
std::string demangled(const char* name) {
    int status = -1;
    char* plain = abi::__cxa_demangle(name, nullptr, nullptr, &status);
    std::string result = plain ? plain : name;
    std::free(plain);
    return result;
}

// "std::vector<int, std::allocator<int> >::push_back(int&&)" -> "std::vector::push_back"
std::string short_name(std::string_view name) {
    std::string out;
    int depth = 0;
    for (std::size_t i = 0; i < name.size(); ++i) {
        const char c = name[i];
        if (name.substr(i).starts_with("(anonymous namespace)::")) {
            i += 22;
            continue;
        }
        if (depth == 0 && name.substr(i).starts_with("operator")) {  // operator<, operator(): these signs are the name
            const std::size_t end = name.find('(', i + 8 + (name.substr(i).starts_with("operator()") ? 2 : 0));
            out += name.substr(i, end == std::string_view::npos ? end : end - i);
            if (end == std::string_view::npos) break;
            i = end - 1;
            continue;
        }
        if (c == '<' || c == '(' || c == '{') ++depth;
        if (depth == 0) out += c;
        if (c == '>' || c == ')' || c == '}') --depth;
    }
    // Without the return type and what comes behind the name (" const", "[clone ...]").
    while (out.ends_with(' ') || out.ends_with(" const") || out.ends_with(" [clone .cold]") || out.ends_with("::")) {
        if (out.ends_with(" const")) out.resize(out.size() - 6);
        else if (out.ends_with(" [clone .cold]")) out.resize(out.size() - 14);
        else if (out.ends_with("::")) out.resize(out.size() - 2);
        else out.pop_back();
    }
    if (const std::size_t space = out.rfind(' '); space != std::string::npos && !out.contains("operator")) out = out.substr(space + 1);
    std::ranges::replace(out, ';', ':');
    return out.empty() ? std::string(name) : out;
}

// Functions that only call the next one: they make a picture deep and say nothing.
bool plumbing(std::string_view name) {
    for (const std::string_view p : {"__invoke", "_M_invoke", "std::__invoke", "std::invoke", "std::_Function_handler", "std::function", "std::thread::", "std::jthread::", "std::execute_native", "_start"})
        if (name.starts_with(p)) return true;
    return name.ends_with("operator()");
}

// Where an address is. One address can be in more than one function if the
// compiler put a called function into its caller: then the inner one is first.
struct Place {
    std::vector<std::string> functions;
    std::string library;  // empty for our own program
    bool named = true;    // false: the library does not tell the name of this function
};

// addr2line reads the debug information of our program, and dladdr knows the
// public functions of the libraries.
std::map<void*, Place> places_of(const std::set<void*>& addresses) {
    std::map<void*, Place> places;
    Dl_info self{};
    dladdr(reinterpret_cast<void*>(&take_sample), &self);
    std::vector<void*> ours;
    for (void* a : addresses) {
        Dl_info info{};
        if (dladdr(a, &info) != 0 && info.dli_fbase == self.dli_fbase) {
            ours.push_back(a);
            continue;
        }
        const std::string library = info.dli_fname ? std::filesystem::path(info.dli_fname).filename().string() : "unknown";
        if (info.dli_sname == nullptr) {
            places[a] = {{"[" + library + "]"}, library, false};
            continue;
        }
        places[a] = {{short_name(demangled(info.dli_sname))}, library, true};
    }

    if (ours.empty()) return places;
    // Locate addr2line via trusted absolute paths rather than untrusted PATH lookup.
    const char* addr2line_path = nullptr;
    for (const char* candidate : {"/usr/bin/addr2line", "/bin/addr2line", "/usr/local/bin/addr2line"}) {
        if (::access(candidate, X_OK) == 0) {
            addr2line_path = candidate;
            break;
        }
    }
    if (addr2line_path == nullptr) return places;

    std::error_code error;
    std::string program = std::filesystem::read_symlink("/proc/self/exe", error).string();
    if (error || program.empty()) return places;
    std::string list = (std::filesystem::temp_directory_path(error) / "w40-profile-XXXXXX").string();
    if (error) return places;
    UniqueFd in_fd(mkostemp(list.data(), O_CLOEXEC));
    if (!in_fd) return places;
    unlink(list.c_str());

    // Obtain the main executable's true ELF load bias via dl_iterate_phdr:
    // 0 for non-PIE (ET_EXEC) and the ASLR base for PIE (ET_DYN).
    std::uintptr_t load_bias = 0;
    dl_iterate_phdr(
        [](dl_phdr_info* info, std::size_t, void* data) -> int {
            if (info->dlpi_name != nullptr && info->dlpi_name[0] == '\0') {
                *static_cast<std::uintptr_t*>(data) = static_cast<std::uintptr_t>(info->dlpi_addr);
                return 1;
            }
            return 0;
        },
        &load_bias);

    std::string input;
    input.reserve(ours.size() * 20);
    for (void* a : ours) input += std::format("{:#x}\n", static_cast<std::uint64_t>(reinterpret_cast<std::uintptr_t>(a) - load_bias));
    for (std::size_t written = 0; written < input.size();) {
        const ssize_t n = write(in_fd.get(), input.data() + written, input.size() - written);
        if (n < 0) {
            if (errno == EINTR) continue;
            return places;
        }
        written += static_cast<std::size_t>(n);
    }
    if (lseek(in_fd.get(), 0, SEEK_SET) < 0) return places;

    std::array<int, 2> raw_pipe{-1, -1};
    if (pipe2(raw_pipe.data(), O_CLOEXEC) != 0) return places;
    UniqueFd pipe_read(raw_pipe[0]);
    UniqueFd pipe_write(raw_pipe[1]);

    std::string arg0 = addr2line_path;
    char arg1[] = "-fai";
    char arg2[] = "-e";
    std::array<char*, 5> argv = {arg0.data(), arg1, arg2, program.data(), nullptr};

    const pid_t pid = fork();
    if (pid < 0) return places;
    if (pid == 0) {
        if (in_fd.get() == STDIN_FILENO) {
            if (fcntl(STDIN_FILENO, F_SETFD, 0) < 0) _exit(127);
        } else if (dup2(in_fd.get(), STDIN_FILENO) < 0) {
            _exit(127);
        }
        if (pipe_write.get() == STDOUT_FILENO) {
            if (fcntl(STDOUT_FILENO, F_SETFD, 0) < 0) _exit(127);
        } else if (dup2(pipe_write.get(), STDOUT_FILENO) < 0) {
            _exit(127);
        }
        const int devnull = open("/dev/null", O_WRONLY);
        if (devnull >= 0) {
            dup2(devnull, STDERR_FILENO);
            if (devnull > STDERR_FILENO) close(devnull);
        }
        execv(addr2line_path, argv.data());
        _exit(127);
    }

    in_fd.reset();
    pipe_write.reset();
    if (FILE* in = fdopen(pipe_read.get(), "r")) {
        (void)pipe_read.release();  // owned by FILE* now
        char* line = nullptr;
        std::size_t size = 0, at = 0;  // `at` addresses have come so far
        for (bool is_name = true; getline(&line, &size, in) > 0;) {
            std::string text(line);
            if (text.ends_with('\n')) text.pop_back();
            if (text.starts_with("0x")) {  // -a: each address comes before its functions
                ++at, is_name = true;
                continue;
            }
            if (is_name && at >= 1 && at <= ours.size()) places[ours[at - 1]].functions.push_back(text == "??" ? "[our program]" : short_name(demangled(text.c_str())));
            is_name = !is_name;  // -f: a line with the function, and then a line with the file
        }
        std::free(line);
        fclose(in);
    }
    int status = 0;
    while (waitpid(pid, &status, 0) < 0 && errno == EINTR) {}
    return places;
}

}  // namespace

Profiler::Profiler(Clock clock, int samples_per_second) {
    if (samples_per_second <= 0) throw std::invalid_argument("samples_per_second must be positive");
    if (active.exchange(true, std::memory_order_acq_rel)) throw std::logic_error("only one Profiler may run at a time");
    try {
        samples = std::make_unique<Sample[]>(capacity);
    } catch (...) {
        samples.reset();
        active.store(false, std::memory_order_release);
        throw;
    }
    used.store(0, std::memory_order_relaxed);
    stopping.store(true, std::memory_order_release);

    struct sigaction action {};
    action.sa_sigaction = take_sample;
    action.sa_flags = SA_SIGINFO | SA_RESTART;  // a system call that the signal interrupts starts again
    if (sigaction(SIGPROF, &action, &previous_action) != 0) {
        samples.reset();
        active.store(false, std::memory_order_release);
        throw std::runtime_error("the profiler cannot use SIGPROF");
    }
    running_ = true;

    try {
        std::error_code error;
        for (const auto& entry : std::filesystem::directory_iterator("/proc/self/task", error)) {
            const std::string id = entry.path().filename().string();
            int tid = 0;
            if (std::from_chars(id.data(), id.data() + id.size(), tid).ec != std::errc{}) continue;
            std::string name;
            std::ifstream comm(entry.path() / "comm");
            std::getline(comm, name);
            std::ranges::replace(name, ';', ':');

            sigevent event{};
            event.sigev_notify = SIGEV_THREAD_ID;  // the signal goes to this thread, not to any thread of the process
            event.sigev_signo = SIGPROF;
#ifdef sigev_notify_thread_id
            event.sigev_notify_thread_id = tid;
#else
            event._sigev_un._tid = tid;
#endif
            event.sigev_value.sival_int = static_cast<int>(threads_.size());
            // Reserve storage before creating the timer so OOM can never leak or orphan a timer.
            threads_.reserve(threads_.size() + 1);
            timers_.reserve(timers_.size() + 1);
            timer_t timer{};
            if (timer_create(clock == Clock::cpu ? cpu_clock_of(tid) : CLOCK_MONOTONIC, &event, &timer) != 0) continue;  // the thread has just ended
            timers_.push_back(timer);
            threads_.emplace_back(tid, std::move(name));
        }
        // Snapshot /proc/self/maps after thread discovery so every timed thread's stack VMA is included.
        load_readable_vmas();
    } catch (...) {
        disarm();
        throw;
    }

    // Arm timers in a non-throwing loop after all allocations and VMA snapshots succeed.
    stopping.store(false, std::memory_order_release);
    constexpr std::int64_t billion = 1'000'000'000;
    const std::int64_t gap = std::max<std::int64_t>(1, billion / samples_per_second);
    for (std::size_t idx = 0; idx < timers_.size(); ++idx) {
        const std::int64_t first = 1 + gap * static_cast<std::int64_t>((idx + 1) % 16) / 16;  // not all threads at the same moment
        itimerspec when{};
        when.it_interval.tv_sec = static_cast<time_t>(gap / billion);
        when.it_interval.tv_nsec = static_cast<long>(gap % billion);
        when.it_value.tv_sec = static_cast<time_t>(first / billion);
        when.it_value.tv_nsec = static_cast<long>(first % billion);
        (void)timer_settime(timers_[idx], 0, &when, nullptr);
    }
}

void Profiler::stop_timers() noexcept {
    running_ = false;
    stopping.store(true, std::memory_order_seq_cst);
    for (timer_t timer : timers_) timer_delete(timer);
    timers_.clear();
    // Install SIG_IGN first: Linux do_sigaction discards already-queued per-thread
    // SIGPROF signals so they cannot kill the process once previous_action (SIG_DFL) is restored.
    struct sigaction ignore {};
    ignore.sa_handler = SIG_IGN;
    sigaction(SIGPROF, &ignore, nullptr);
    while (in_flight.load(std::memory_order_seq_cst) != 0) std::this_thread::yield();
    sigaction(SIGPROF, &previous_action, nullptr);
}

void Profiler::disarm() noexcept {
    if (!running_) return;
    stop_timers();
    samples.reset();
    active.store(false, std::memory_order_release);
}

std::vector<std::pair<std::string, std::size_t>> Profiler::stop() {
    if (!running_) return {};
    stop_timers();

    struct ReleaseGuard {
        ~ReleaseGuard() {
            samples.reset();
            active.store(false, std::memory_order_release);
        }
    } release_guard;

    const std::size_t n = std::min(used.load(std::memory_order_acquire), capacity);
    constexpr int skip = 0;  // walk_frame_pointers starts directly at the interrupted thread's RIP
    // The inner frame is the address where the thread was. The others are return
    // addresses: one byte before them is still in the call.
    const auto address = [](const Sample& s, int i) {
        return reinterpret_cast<void*>(reinterpret_cast<std::uintptr_t>(s.frame[static_cast<std::size_t>(i)]) - static_cast<std::uintptr_t>(i > skip));
    };
    std::set<void*> addresses;
    for (std::size_t i = 0; i < n; ++i)
        for (int f = skip; f < samples[i].depth; ++f) addresses.insert(address(samples[i], f));
    const std::map<void*, Place> places = places_of(addresses);

    std::map<std::string, std::size_t> stacks;
    for (std::size_t i = 0; i < n; ++i) {
        const Sample& s = samples[i];
        if (s.thread < 0 || static_cast<std::size_t>(s.thread) >= threads_.size()) continue;
        std::string stack = threads_[static_cast<std::size_t>(s.thread)].second;
        std::string caller;  // the library of the last frame
        for (int f = s.depth; f-- > skip;) {
            const auto it = places.find(address(s, f));
            if (it == places.end()) continue;
            const Place& place = it->second;
            const bool start = f + 1 == s.depth || caller == "start";  // the functions of the system that start a thread
            const bool same = !place.library.empty() && place.library == caller;
            caller = start && !place.named ? "start" : place.library;
            if (!place.named && (start || same)) continue;  // it belongs to the function of the library that has a name
            for (std::size_t k = place.functions.size(); k-- > 0;)
                if (!plumbing(place.functions[k])) stack += ";" + place.functions[k];
        }
        ++stacks[stack];
    }
    std::vector<std::pair<std::string, std::size_t>> list(stacks.begin(), stacks.end());
    std::ranges::stable_sort(list, [](const auto& a, const auto& b) { return a.second > b.second; });
    return list;
}

Profiler::~Profiler() { disarm(); }

std::string profile_table(const std::vector<std::pair<std::string, std::size_t>>& stacks, std::size_t lines) {
    std::map<std::string, std::pair<std::size_t, std::size_t>> functions;  // self, total
    std::size_t all = 0;
    for (const auto& [stack, count] : stacks) {
        all += count;
        std::set<std::string> seen;
        std::string last;
        for (std::size_t from = stack.find(';'); from != std::string::npos;) {
            const std::size_t to = stack.find(';', from + 1);
            last = stack.substr(from + 1, to == std::string::npos ? to : to - from - 1);
            if (seen.insert(last).second) functions[last].second += count;
            from = to;
        }
        if (!last.empty()) functions[last].first += count;
    }
    std::vector<std::pair<std::string, std::pair<std::size_t, std::size_t>>> list(functions.begin(), functions.end());
    std::ranges::stable_sort(list, [](const auto& a, const auto& b) { return a.second.first > b.second.first; });
    std::string out = std::format("  {:>7}{:>8}  {}\n", "self", "total", "function");
    for (std::size_t i = 0; i < std::min(lines, list.size()); ++i) {
        const auto percent = [&](std::size_t x) { return 100.0 * static_cast<double>(x) / static_cast<double>(std::max<std::size_t>(all, 1)); };
        out += std::format("  {:>6.1f}%{:>7.1f}%  {}\n", percent(list[i].second.first), percent(list[i].second.second), list[i].first);
    }
    return out;
}

}  // namespace w40
