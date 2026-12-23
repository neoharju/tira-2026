#include "workload.hpp"

#include <algorithm>
#include <map>
#include <utility>

namespace w39 {

namespace {
constexpr std::string_view words =
    "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega "
    "red orange yellow green blue indigo violet black white grey brown pink north south east west spring summer autumn winter";
static_assert(words.size() >= 100 + 96);  // the largest start and the longest text
}  // namespace

std::vector<NodeShape> make_document(std::size_t nodes, std::uint64_t seed) {
    Random rng(seed);
    std::vector<NodeShape> shape(nodes);
    for (std::size_t i = 0; i < nodes; ++i) {
        // A node hangs below one of the last 40 nodes: a tree that is neither a list nor flat.
        const std::size_t back = i == 0 ? 0 : 1 + rng.below(std::min<std::size_t>(i, 40));
        shape[i] = {.parent = static_cast<std::uint32_t>(i - back),
                    .name_bytes = static_cast<std::uint16_t>(4 + rng.below(28)),
                    .text_bytes = static_cast<std::uint16_t>(rng.below(3) == 0 ? 0 : 16 + rng.below(80))};
    }
    return shape;
}

Node* build_document(std::span<const NodeShape> shape, std::pmr::memory_resource* memory) {
    std::pmr::polymorphic_allocator<> allocator(memory);
    std::vector<Node*> nodes(shape.size());
    for (std::size_t i = 0; i < shape.size(); ++i) {
        Node* const n = nodes[i] = allocator.new_object<Node>(memory);
        n->name = words.substr(i % 64, shape[i].name_bytes);
        n->text = words.substr(i % 100, shape[i].text_bytes);
        if (i > 0) nodes[shape[i].parent]->children.push_back(n);
    }
    return nodes.empty() ? nullptr : nodes[0];
}

void destroy_document(Node* root, std::pmr::memory_resource* memory) {
    if (root == nullptr) return;
    for (Node* child : root->children) destroy_document(child, memory);
    std::pmr::polymorphic_allocator<>(memory).delete_object(root);
}

std::uint64_t read_document(const Node* root) {
    if (root == nullptr) return 0;
    std::uint64_t sum = root->name.size() * 257 + static_cast<unsigned char>(root->name.back());
    if (!root->text.empty()) sum = sum * 31 + root->text.size() * 257 + static_cast<unsigned char>(root->text.back());
    for (const Node* child : root->children) sum = sum * 31 + read_document(child);
    return sum;
}

std::uint32_t request_bytes(Random& rng) {
    const std::uint64_t kind = rng.below(100);
    if (kind < 60) return static_cast<std::uint32_t>(16 + rng.below(112));   // up to 127
    if (kind < 90) return static_cast<std::uint32_t>(128 + rng.below(384));  // up to 511
    if (kind < 99) return static_cast<std::uint32_t>(512 + rng.below(1536)); // up to 2047
    return static_cast<std::uint32_t>(2048 + rng.below(6144));               // up to 8191
}

std::vector<HeapStep> make_steps(std::size_t steps, std::size_t slots, std::uint64_t seed) {
    Random rng(seed);
    std::vector<HeapStep> s(steps);
    for (HeapStep& step : s) step = {.slot = static_cast<std::uint32_t>(rng.below(slots)), .bytes = request_bytes(rng)};
    for (std::size_t slot = 0; slot < slots; ++slot) s.push_back({.slot = static_cast<std::uint32_t>(slot), .bytes = 0});
    return s;
}

std::vector<Event> make_service(std::size_t blocks, std::size_t survivors, std::size_t rounds, std::uint64_t seed) {
    Random rng(seed);
    std::vector<Event> trace;
    std::vector<std::uint32_t> live;
    std::uint32_t next = 0;
    for (std::size_t r = 0; r < rounds; ++r) {
        const std::uint64_t add = 24 * r;
        while (live.size() < blocks) {
            live.push_back(next);
            trace.push_back({.block = next++, .bytes = static_cast<std::uint32_t>(40 + add + rng.below(80))});
        }
        for (std::size_t i = live.size(); i-- > 1;) std::swap(live[i], live[rng.below(i + 1)]);
        while (live.size() > blocks * survivors / 1000) {
            trace.push_back({.block = live.back(), .bytes = 0});
            live.pop_back();
        }
    }
    return trace;
}

std::vector<SizeCount> make_histogram(std::size_t sizes, std::uint32_t largest, std::uint64_t seed) {
    Random rng(seed);
    std::map<std::uint32_t, std::uint64_t> count;
    while (count.size() < std::min<std::size_t>(sizes, largest)) {
        const auto bytes = static_cast<std::uint32_t>(1 + rng.below(largest));
        // Some sizes are popular: a program has many objects of the same type.
        count[bytes] += rng.below(50) == 0 ? 1 + rng.below(1'000'000) : 1 + rng.below(2'000) * largest / bytes;
    }
    std::vector<SizeCount> h;
    for (const auto [bytes, n] : count) h.push_back({bytes, n});
    return h;
}

}  // namespace w39
