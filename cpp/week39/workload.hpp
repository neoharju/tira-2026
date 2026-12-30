// Week 39: the work of the benchmarks and of some tests.
#pragma once
#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <memory_resource>
#include <span>
#include <string>
#include <string_view>
#include <vector>

#include "tasks.hpp"

namespace w39 {

// Random numbers from a seed (splitmix64).
class Random {
public:
    explicit Random(std::uint64_t seed) : state_(seed) {}
    std::uint64_t operator()() {
        std::uint64_t x = state_ += 0x9E3779B97F4A7C15ULL;
        x = (x ^ (x >> 30)) * 0xBF58476D1CE4E5B9ULL;
        x = (x ^ (x >> 27)) * 0x94D049BB133111EBULL;
        return x ^ (x >> 31);
    }
    // A number in [0, n).
    std::uint64_t below(std::uint64_t n) { return (*this)() % n; }

private:
    std::uint64_t state_;
};

// ---------------------------------------------------------------- Documents (task 1)

// A document as a parser of XML or JSON builds it: a tree of nodes, and each node
// has a name, a text and children. All its memory comes from one memory resource.
struct Node {
    explicit Node(std::pmr::memory_resource* memory) : name(memory), text(memory), children(memory) {}
    std::pmr::string name, text;
    std::pmr::vector<Node*> children;
};

// What a document looks like: for each node its parent (a node before it), and the
// lengths of its name and its text. Node 0 is the root.
struct NodeShape {
    std::uint32_t parent;
    std::uint16_t name_bytes, text_bytes;
};
[[nodiscard]] std::vector<NodeShape> make_document(std::size_t nodes, std::uint64_t seed);

// Builds the tree, and returns its root.
[[nodiscard]] Node* build_document(std::span<const NodeShape> shape, std::pmr::memory_resource* memory);
// Destroys a tree and gives its memory back, node by node.
void destroy_document(Node* root, std::pmr::memory_resource* memory);
// Reads the whole tree: a number that depends on all names, texts and children.
[[nodiscard]] std::uint64_t read_document(const Node* root);

// ---------------------------------------------------------------- Heaps (tasks 2, 3)

// One step of a program: the block in this slot goes back (if there is one), and
// then a block of `bytes` bytes comes into the slot (0: the slot stays empty).
struct HeapStep {
    std::uint32_t slot, bytes;
};

// The size of one request: mostly small ones, and a few up to 8 KB.
[[nodiscard]] std::uint32_t request_bytes(Random& rng);

// `steps` steps on random slots. All slots are empty at the end.
[[nodiscard]] std::vector<HeapStep> make_steps(std::size_t steps, std::size_t slots, std::uint64_t seed);

// Runs the steps on a heap. The program writes a number at the start of each block,
// and reads it before the block goes back. Returns a sum of these numbers.
template <class Allocate, class Deallocate>
std::uint64_t run_steps(std::span<const HeapStep> steps, std::span<std::byte*> slots, Allocate allocate, Deallocate deallocate) {
    std::uint64_t sum = 0, number = 0;
    for (const auto [slot, bytes] : steps) {
        ++number;
        std::byte*& p = slots[slot];
        if (p != nullptr) {
            std::uint64_t old = 0;
            std::memcpy(&old, p, sizeof old);
            sum = sum * 31 + old;
            deallocate(p);
            p = nullptr;
        }
        if (bytes != 0) {
            p = static_cast<std::byte*>(allocate(bytes));
            std::memcpy(p, &number, sizeof number);
        }
    }
    return sum;
}

// A pipe from one thread to another one, for groups of blocks.
class Pipe {
public:
    static constexpr std::size_t group = 256;
    using Group = std::array<std::byte*, group>;

    void put(const Group& g) {
        Place& p = places_[in_++ % places_.size()];
        p.full.wait(true, std::memory_order_acquire);
        p.blocks = g;
        p.full.store(true, std::memory_order_release);
        p.full.notify_one();
    }
    Group take() {
        Place& p = places_[out_++ % places_.size()];
        p.full.wait(false, std::memory_order_acquire);
        const Group g = p.blocks;
        p.full.store(false, std::memory_order_release);
        p.full.notify_one();
        return g;
    }

private:
    struct alignas(64) Place {
        std::atomic<bool> full{false};
        Group blocks{};
    };
    std::array<Place, 8> places_;
    alignas(64) std::size_t in_ = 0;
    alignas(64) std::size_t out_ = 0;
};

// ---------------------------------------------------------------- Fragmentation (task 4)

// The life of a service: it takes `blocks` blocks of random sizes. Then most of
// them go back, in a random sequence, and only `survivors` of 1000 stay. This
// happens `rounds` times, and in each round the sizes are a little larger.
[[nodiscard]] std::vector<Event> make_service(std::size_t blocks, std::size_t survivors, std::size_t rounds, std::uint64_t seed);

// The sizes of many requests: `sizes` different sizes between 1 and `largest`, with
// some popular ones.
[[nodiscard]] std::vector<SizeCount> make_histogram(std::size_t sizes, std::uint32_t largest, std::uint64_t seed);

}  // namespace w39
