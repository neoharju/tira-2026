// The GPUs of this computer as a list, with two streams for each of them, and copies from one GPU to another.
//
// If the computer has fewer GPUs than the list, some of them are in the list more than once. Each place of the list still has its own
// streams, and the tests give it its own memory. So your code can't tell the difference, and it also works on a computer with one GPU.
#pragma once
#include <cuda/devices>
#include <cuda/std/span>
#include <cuda/stream>
#include <cstddef>
#include <cstdint>
#include <deque>
#include <type_traits>
#include <vector>

namespace w48 {

using cuda::std::span;

// The model of the links between the GPUs. A message with m bytes takes latency + m * seconds_per_byte seconds. A GPU can send one
// message and receive one message at the same time, but not two of the same kind.
struct Link {
    double latency = 10e-6;              // 10 microseconds
    double seconds_per_byte = 1 / 25e9;  // 25 GB/s
    [[nodiscard]] double seconds(std::size_t bytes) const { return latency + static_cast<double>(bytes) * seconds_per_byte; }
};

// A message that went from one GPU to another. `start` and `end` are seconds in the model.
struct Copy {
    int from, to;
    std::size_t bytes;
    double start, end;
};

// What the streams of a list have in common.
struct Clocks {
    double host = 0;            // in the model: until when the host has waited
    std::uint64_t delays = 0;   // the random numbers for the delays, or 0 if there are none
};

// A stream of one GPU. You can use it wherever a cuda::stream_ref is needed, for example in cuda::launch.
class Stream {
public:
    Stream(cuda::device_ref device, Clocks& clocks) : stream_(device), clocks_(clocks) {}

    // In the tests, a random delay goes into the stream first. If a wait is missing somewhere, the work comes too early or too late.
    operator cuda::stream_ref() {
        if (clocks_.delays != 0) delay();
        return stream_;
    }

    // All work that comes into this stream from now on waits until the work that is in `other` now is done. The host doesn't wait.
    void wait(const Stream& other);

    // The host waits until the stream is empty.
    void sync();

    [[nodiscard]] cuda::device_ref device() const { return stream_.device(); }

private:
    friend class Gpus;
    void delay();

    cuda::stream stream_;
    Clocks& clocks_;
    double done_ = 0;  // in the model: when the work of this stream is done
};

// One place of the list.
struct Gpu {
    Stream stream;  // for kernels
    Stream link;    // for the copies from this GPU to other ones
};

class Gpus {
public:
    // A list with `count` GPUs. If `delays` isn't 0, all work waits for a random time before it starts.
    explicit Gpus(int count, std::uint64_t delays = 0);
    Gpus(const Gpus&) = delete;
    Gpus& operator=(const Gpus&) = delete;

    [[nodiscard]] int size() const { return static_cast<int>(list_.size()); }
    Gpu& operator[](int g) { return list_[static_cast<std::size_t>(g)]; }

    // Puts a copy from the memory of GPU `from` to the memory of GPU `to` into the stream list[from].link. It starts when the earlier
    // copies of this stream are done. It doesn't wait for any other stream: if it has to, call list[from].link.wait(...) before.
    template <class T>
    void copy(int from, int to, span<T> source, std::type_identity_t<span<std::remove_const_t<T>>> destination) {
        copy_bytes(from, to, source.data(), destination.data(), source.size_bytes(), destination.size_bytes());
    }

    // The host waits until all streams are empty.
    void sync();

    // How many different GPUs are in the list.
    [[nodiscard]] int different() const { return different_; }

    // For the tests and the benchmarks: all messages since the last call of start_model, and the time that they take in the model.
    // The model only knows the copies between two places of the list and the waits. Kernels take no time there.
    void start_model(Link link);
    [[nodiscard]] const std::vector<Copy>& messages() const { return messages_; }
    [[nodiscard]] double model_seconds() const;

private:
    void copy_bytes(int from, int to, const void* source, void* destination, std::size_t bytes, std::size_t room);

    std::deque<Gpu> list_;
    int different_;
    Clocks clocks_;
    Link link_;
    std::vector<double> receives_until_;  // in the model: when a GPU has received its last message
    std::vector<Copy> messages_;
};

}  // namespace w48
