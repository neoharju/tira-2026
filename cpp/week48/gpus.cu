#include "gpus.hpp"

#include <algorithm>
#include <cstdlib>
#include <cuda/algorithm>
#include <cuda/launch>
#include <cuda/memory_pool>
#include <stdexcept>
#include <string>

namespace w48 {

namespace {

// By default, the host has 8 queues to a GPU, and two streams with the same queue wait for each other. A list with 16 GPUs has 32 streams.
// CUDA reads this variable when it starts, so we have to set it before main.
[[maybe_unused]] const int queues = setenv("CUDA_DEVICE_MAX_CONNECTIONS", "32", 0);

__global__ void spin(long long cycles) {
    const long long start = clock64();
    while (clock64() - start < cycles) {}
}

}  // namespace

void Stream::delay() {
    std::uint64_t& x = clocks_.delays;  // xorshift: it never becomes 0
    x ^= x << 13, x ^= x >> 7, x ^= x << 17;
    if (x % 4 == 0) return;
    cuda::launch(stream_, cuda::make_config(cuda::block_dims<1>(), cuda::grid_dims(1)), spin, static_cast<long long>(x >> 20 & 0x3ffff));  // up to 0.2 ms
}

void Stream::wait(const Stream& other) {
    stream_.wait(other.stream_);
    done_ = std::max(done_, other.done_);
}

void Stream::sync() {
    stream_.sync();
    clocks_.host = std::max(clocks_.host, done_);
}

Gpus::Gpus(int count, std::uint64_t delays) : different_(std::min(count, static_cast<int>(cuda::devices.size()))), clocks_{0, delays}, receives_until_(static_cast<std::size_t>(count)) {
    if (count < 1) throw std::invalid_argument("a list needs at least one GPU");
    for (int g = 0; g < count; ++g) {
        const cuda::device_ref device = cuda::devices[static_cast<std::size_t>(g % different_)];
        list_.push_back({Stream(device, clocks_), Stream(device, clocks_)});
    }
    // Two GPUs can use each other's memory directly if their connection allows it. Without this, a copy goes over the memory of the host.
    for (int a = 0; a < different_; ++a)
        for (int b = 0; b < different_; ++b)
            if (const cuda::device_ref owner = list_[a].stream.device(), user = list_[b].stream.device(); a != b && user.has_peer_access_to(owner))
                cuda::device_default_memory_pool(owner).enable_access_from(user);
}

void Gpus::sync() {
    for (Gpu& gpu : list_) gpu.stream.sync(), gpu.link.sync();
}

void Gpus::copy_bytes(int from, int to, const void* source, void* destination, std::size_t bytes, std::size_t room) {
    if (from < 0 || from >= size() || to < 0 || to >= size()) throw std::out_of_range("copy from GPU " + std::to_string(from) + " to GPU " + std::to_string(to) + ": the list has " + std::to_string(size()));
    if (bytes > room) throw std::length_error("copy: the destination has only " + std::to_string(room) + " of " + std::to_string(bytes) + " bytes");
    if (bytes == 0) return;
    Stream& link = list_[static_cast<std::size_t>(from)].link;
    cuda::copy_bytes(link, span(static_cast<const std::byte*>(source), bytes), span(static_cast<std::byte*>(destination), bytes));
    if (from == to) return;
    double& receives_until = receives_until_[static_cast<std::size_t>(to)];
    const double start = std::max({link.done_, receives_until, clocks_.host});
    link.done_ = receives_until = start + link_.seconds(bytes);
    messages_.push_back({from, to, bytes, start, link.done_});
}

void Gpus::start_model(Link link) {
    sync();
    link_ = link;
    clocks_.host = 0;
    messages_.clear();
    std::ranges::fill(receives_until_, 0.0);
    for (Gpu& gpu : list_) gpu.stream.done_ = gpu.link.done_ = 0;
}

double Gpus::model_seconds() const {
    double end = 0;
    for (const Copy& c : messages_) end = std::max(end, c.end);
    return end;
}

}  // namespace w48
