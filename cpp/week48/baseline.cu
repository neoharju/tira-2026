// The simple versions. They do one thing after the other, and the host waits after each step.
#include <algorithm>
#include <cuda/algorithm>
#include <cuda/buffer>
#include <cuda/launch>
#include <queue>
#include <ranges>
#include <stdexcept>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"

namespace w48 {

namespace baseline {

void process(cuda::device_ref device, span<float> data, std::size_t part, Work work) {
    cuda::stream stream{device};
    auto memory = tira::gpu_buffer<float>(stream, std::min(part, data.size()));
    for (std::size_t first = 0; first < data.size(); first += part) {
        const span<float> values = data.subspan(first, std::min(part, data.size() - first));
        const span<float> on_gpu(memory.data(), values.size());
        cuda::copy_bytes(stream, values, on_gpu);
        work(stream, on_gpu, first);
        cuda::copy_bytes(stream, on_gpu, values);
        stream.sync();
    }
}

void sort_large(cuda::device_ref device, span<std::uint32_t> keys, span<std::uint32_t> sorted, std::size_t memory) {
    if (keys.empty()) return;
    cuda::stream stream{device};
    std::size_t part = memory / (2 * sizeof(std::uint32_t));  // two arrays, and the room that the sort needs
    while (part * 2 * sizeof(std::uint32_t) + sort_room(part) > memory) part -= part / 100 + 1;
    part = std::min(part, keys.size());
    auto a = tira::gpu_buffer<std::uint32_t>(stream, part), b = tira::gpu_buffer<std::uint32_t>(stream, part);
    auto room = tira::gpu_buffer<std::byte>(stream, sort_room(part));
    using Front = std::pair<std::uint32_t, std::size_t>;  // the next key of a run, and its place
    std::priority_queue<Front, std::vector<Front>, std::greater<>> fronts;
    for (std::size_t first = 0; first < keys.size(); first += part) {
        const span<std::uint32_t> run = keys.subspan(first, std::min(part, keys.size() - first));
        cuda::copy_bytes(stream, run, span<std::uint32_t>(a.data(), run.size()));
        const span<std::uint32_t> result = sort(stream, {a.data(), run.size()}, {b.data(), run.size()}, room);
        cuda::copy_bytes(stream, result, run);
        stream.sync();
        fronts.emplace(run[0], first);
    }
    for (std::uint32_t& out : sorted) {
        const auto [key, place] = fronts.top();
        fronts.pop();
        out = key;
        if (const std::size_t next = place + 1; next % part != 0 && next < keys.size()) fronts.emplace(keys[next], next);
    }
}

void heat(Gpus& gpus, Plate& plate, int steps) {
    const std::size_t width = plate.width;
    const auto row = [&](cuda::device_buffer<float>& buffer, std::size_t r) { return span<float>(buffer.data() + r * width, width); };
    std::vector<float> values(width);
    const auto copy_row = [&](int from, span<const float> source, int to, span<float> destination) {
        cuda::copy_bytes(gpus[from].stream, source, values);
        gpus.sync();
        cuda::copy_bytes(gpus[to].stream, values, destination);
        gpus.sync();
    };
    for (int step = 0; step < steps; ++step) {
        for (int g = 0; g < gpus.size(); ++g) heat_rows(gpus[g].stream, width, plate.now[g], plate.next[g], 1, plate.rows[g] + 1);
        gpus.sync();
        for (int g = 0; g + 1 < gpus.size(); ++g) {
            copy_row(g, row(plate.next[g], plate.rows[g]), g + 1, row(plate.next[g + 1], 0));
            copy_row(g + 1, row(plate.next[g + 1], 1), g, row(plate.next[g], plate.rows[g] + 1));
        }
        std::swap(plate.now, plate.next);
    }
}

void broadcast(Gpus& gpus, const Parts& data, int root) {
    gpus.sync();
    for (int g = 0; g < gpus.size(); ++g)
        if (g != root) gpus.copy(root, g, data[root], data[g]);
    gpus.sync();
}

void all_reduce(Gpus& gpus, const Parts& data) {
    auto received = tira::gpu_buffer<std::uint32_t>(gpus[0].stream, data[0].size());
    gpus.sync();
    for (int g = 1; g < gpus.size(); ++g) {
        gpus.copy(g, 0, data[g], received);
        gpus.sync();
        add(gpus[0].stream, received, data[0]);
        gpus.sync();
    }
    baseline::broadcast(gpus, data, 0);
}

void kmeans(Gpus& gpus, const Communicators&, const Parts& pixels, const Parts& colours, int rounds) {
    const std::size_t numbers = 4 * colours[0].size();
    std::vector<cuda::device_buffer<std::uint64_t>> sums;
    for (int g = 0; g < gpus.size(); ++g) sums.push_back(tira::gpu_buffer<std::uint64_t>(gpus[g].stream, numbers));
    for (int round = 0; round < rounds; ++round) {
        for (int g = 0; g < gpus.size(); ++g) add_pixels(gpus[g].stream, pixels[g], colours[g], sums[g]);
        std::vector<std::uint64_t> all(numbers);
        for (int g = 0; g < gpus.size(); ++g)
            for (auto [sum, x] : std::views::zip(all, tira::to_host<std::uint64_t>(gpus[g].stream, sums[g]))) sum += x;
        for (int g = 0; g < gpus.size(); ++g) {
            cuda::copy_bytes(gpus[g].stream, all, sums[g]);
            new_colours(gpus[g].stream, sums[g], colours[g]);
        }
        gpus.sync();
    }
}

void sort_keys(Gpus& gpus, const Parts& keys) {
    std::size_t n = 0;
    for (const auto& part : keys) n += part.size();
    auto a = tira::gpu_buffer<std::uint32_t>(gpus[0].stream, n), b = tira::gpu_buffer<std::uint32_t>(gpus[0].stream, n);
    auto room = tira::gpu_buffer<std::byte>(gpus[0].stream, sort_room(n));
    gpus.sync();
    std::size_t place = 0;
    for (int g = 0; g < gpus.size(); place += keys[g++].size()) gpus.copy(g, 0, keys[g], {a.data() + place, keys[g].size()});
    gpus.sync();
    const span<std::uint32_t> all = sort(gpus[0].stream, a, b, room);
    gpus.sync();
    place = 0;
    for (int g = 0; g < gpus.size(); place += keys[g++].size()) gpus.copy(0, g, all.subspan(place, keys[g].size()), keys[g]);
    gpus.sync();
}

std::vector<Message> plan_broadcast(int gpus, std::size_t bytes, Link) {
    std::vector<Message> plan;
    for (int g = 1; g < gpus; ++g) plan.push_back({0, g, 0, bytes});
    return plan;
}

}  // namespace baseline

}  // namespace w48
