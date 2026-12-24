// The simple versions. Most of them have one thread for each row.
#include <bit>
#include <cub/device/device_reduce.cuh>
#include <cub/device/device_scan.cuh>
#include <cub/device/device_select.cuh>
#include <cuda/algorithm>
#include <cuda/atomic>
#include <cuda/buffer>
#include <cuda/launch>
#include <stdexcept>
#include <string>
#include <vector>

#include "table.hpp"
#include "tasks.hpp"

namespace w47::baseline {

namespace {

constexpr auto relaxed = cuda::std::memory_order_relaxed;
template <class T>
using Atomic = cuda::atomic_ref<T, cuda::thread_scope_device>;

void check(cudaError_t error) {
    if (error != cudaSuccess) throw std::runtime_error(cudaGetErrorString(error));
}

template <class T>
cuda::device_buffer<T> memory(cuda::stream_ref stream, std::size_t n) {
    return cuda::make_device_buffer<T>(stream, stream.device(), n, cuda::no_init);
}

// Waits for the stream and gives us one value from the memory of the GPU.
template <class T>
T value_at(cuda::stream_ref stream, span<const T> values, std::size_t i) {
    T value;
    cuda::copy_bytes(stream, values.subspan(i, 1), span<T>(&value, 1));
    stream.sync();
    return value;
}

// One thread for each of n items.
template <class Kernel, class... Arguments>
void for_each(cuda::stream_ref stream, std::size_t n, Kernel kernel, Arguments... arguments) {
    if (n > 0) cuda::launch(stream, cuda::distribute<256>(n), kernel, arguments...);
}

__device__ std::size_t me() { return cuda::gpu_thread.rank(cuda::grid); }
__host__ __device__ bool bit(span<const std::uint32_t> bits, std::size_t row) { return bits[row / 32] >> row % 32 & 1; }

// ------------------------------------------------------------------- Task 1

__global__ void filter_kernel(Column column, std::int32_t low, std::int32_t high, span<std::uint32_t> selected) {
    const std::size_t w = me();
    if (w >= selected.size()) return;
    std::uint32_t passed = 0;
    for (std::size_t row = 32 * w; row < cuda::std::min(32 * w + 32, column.rows()); ++row)
        if (low <= column.values[row] && column.values[row] < high) passed |= 1u << row % 32;
    selected[w] &= passed & column.valid[w];
}

__global__ void products_kernel(Column a, Column b, span<const std::uint32_t> selected, span<std::int64_t> products, span<std::int64_t> ones) {
    const std::size_t row = me();
    if (row >= a.rows()) return;
    const bool counts = bit(selected, row) && bit(a.valid, row) && bit(b.valid, row);
    products[row] = counts ? std::int64_t{a.values[row]} * b.values[row] : 0;
    ones[row] = counts;
}

// ------------------------------------------------------------------- Task 2

__global__ void flags_kernel(span<const std::uint32_t> selected, span<std::uint32_t> flags) {
    if (me() < flags.size()) flags[me()] = bit(selected, me());
}

__global__ void copy_rows_kernel(Column in, span<const std::uint32_t> selected, span<const std::uint32_t> places, NewColumn out) {
    const std::size_t row = me();
    if (row >= in.rows() || !bit(selected, row)) return;
    const std::uint32_t place = places[row];
    out.values[place] = in.values[row];
    if (bit(in.valid, row)) Atomic<std::uint32_t>{out.valid[place / 32]}.fetch_or(1u << place % 32, relaxed);
}

// ------------------------------------------------------------------- Task 3

__global__ void lengths_kernel(Strings strings, span<const std::uint32_t> rows, span<std::uint32_t> lengths) {
    const std::size_t i = me();
    if (i < lengths.size()) lengths[i] = i < rows.size() ? strings.offsets[rows[i] + 1] - strings.offsets[rows[i]] : 0;
}

__global__ void copy_strings_kernel(Strings strings, span<const std::uint32_t> rows, span<const std::uint32_t> offsets, span<char> chars) {
    const std::size_t i = me();
    if (i >= rows.size()) return;
    const std::uint32_t from = strings.offsets[rows[i]], to = offsets[i], length = offsets[i + 1] - to;
    for (std::uint32_t c = 0; c < length; ++c) chars[to + c] = strings.chars[from + c];
}

// ------------------------------------------------------------------- Task 4

__global__ void unpack_kernel(Packed column, span<std::int32_t> values) {
    const std::size_t b = me();
    if (b >= column.blocks.size()) return;
    const Block block = column.blocks[b];
    const std::uint32_t first = block.first + (block.differences ? 32 : 0);
    for (std::uint32_t i = 0; i < 1024 && b * block_rows + i < column.rows; ++i) {
        const std::uint32_t lane = i % 32, at = i / 32 * block.width;
        std::uint64_t bits = 0;
        if (block.width > 0) bits = column.words[first + at / 32 * 32 + lane];
        if (at % 32 + block.width > 32) bits |= std::uint64_t{column.words[first + (at / 32 + 1) * 32 + lane]} << 32;
        const auto number = static_cast<std::uint32_t>(bits >> at % 32 & ((std::uint64_t{1} << block.width) - 1));
        std::uint32_t before = 0;
        if (block.differences) before = i < 32 ? column.words[block.first + lane] : static_cast<std::uint32_t>(values[b * block_rows + i - 32]);
        values[b * block_rows + i] = static_cast<std::int32_t>(before + static_cast<std::uint32_t>(block.smallest) + number);
    }
}

// ------------------------------------------------------------------- Task 5

// Finds the group of a key in the table, or makes a new one in the first empty slot. The slots are searched one after the other.
__device__ Group& group_of(span<Group> table, std::uint32_t key) {
    for (std::size_t slot = mix(key) & (table.size() - 1);; slot = (slot + 1) & (table.size() - 1)) {
        const Atomic<std::uint32_t> place{table[slot].key};
        std::uint32_t old = place.load(relaxed);
        if (old == no_key && place.compare_exchange_strong(old, key, relaxed)) old = key;
        if (old == key) return table[slot];
    }
}

__global__ void group_kernel(span<const std::uint32_t> keys, span<const std::int32_t> values, span<Group> table) {
    const std::size_t row = me();
    if (row >= keys.size()) return;
    Group& group = group_of(table, keys[row]);
    Atomic<std::uint32_t>{group.count}.fetch_add(1, relaxed);
    Atomic<std::int64_t>{group.sum}.fetch_add(values[row], relaxed);
    Atomic<std::int32_t>{group.min}.fetch_min(values[row], relaxed);
    Atomic<std::int32_t>{group.max}.fetch_max(values[row], relaxed);
}

struct IsUsed {
    __device__ bool operator()(const Group& group) const { return group.key != no_key; }
};

// ------------------------------------------------------------------- Task 6

// The table has one slot for each row of the small table: the key is in the upper half, and the number of the row in the lower half.
using Slot = std::uint64_t;
constexpr Slot empty = ~Slot{0};

__global__ void build_kernel(span<const std::uint32_t> keys, span<Slot> table) {
    const std::size_t row = me();
    if (row >= keys.size()) return;
    for (std::size_t slot = mix(keys[row]) & (table.size() - 1);; slot = (slot + 1) & (table.size() - 1)) {
        Slot old = empty;
        if (Atomic<Slot>{table[slot]}.compare_exchange_strong(old, Slot{keys[row]} << 32 | row, relaxed)) return;
    }
}

// Calls match(row of the small table) for each match of the key.
template <class Match>
__device__ void probe(span<const Slot> table, std::uint32_t key, Match match) {
    for (std::size_t slot = mix(key) & (table.size() - 1); table[slot] != empty; slot = (slot + 1) & (table.size() - 1))
        if (table[slot] >> 32 == key) match(static_cast<std::uint32_t>(table[slot]));
}

__global__ void count_kernel(span<const Slot> table, span<const std::uint32_t> keys, span<std::uint32_t> counts) {
    const std::size_t row = me();
    if (row >= counts.size()) return;
    std::uint32_t count = 0;
    if (row < keys.size()) probe(table, keys[row], [&](std::uint32_t) { ++count; });
    counts[row] = count;
}

__global__ void pairs_kernel(span<const Slot> table, span<const std::uint32_t> keys, span<const std::uint32_t> places, span<RowPair> pairs) {
    const std::size_t row = me();
    if (row >= keys.size()) return;
    std::uint32_t place = places[row];
    probe(table, keys[row], [&](std::uint32_t small) { pairs[place++] = {small, static_cast<std::uint32_t>(row)}; });
}

// ------------------------------------------------------------------- Task 7

__global__ void find_word_kernel(Strings strings, span<const char> word, span<std::uint32_t> selected) {
    const std::size_t row = me();
    if (row >= strings.rows()) return;
    const std::uint32_t end = strings.offsets[row + 1];
    for (std::uint32_t begin = strings.offsets[row]; begin + word.size() <= end; ++begin) {
        std::size_t c = 0;
        while (c < word.size() && strings.chars[begin + c] == word[c]) ++c;
        if (c < word.size()) continue;
        Atomic<std::uint32_t>{selected[row / 32]}.fetch_or(1u << row % 32, relaxed);
        return;
    }
}

// ------------------------------------------------------------------- Task 8

__global__ void gather_kernel(span<const RowPair> pairs, span<const std::uint32_t> category, span<const std::int32_t> price, span<const std::int32_t> quantity,
                              span<std::uint32_t> keys, span<std::int32_t> values) {
    const std::size_t i = me();
    if (i >= pairs.size()) return;
    keys[i] = category[pairs[i].small];
    values[i] = price[pairs[i].large] * quantity[pairs[i].large];
}

__global__ void sums_kernel(span<const Group> groups, span<std::int64_t> sums) {
    if (me() < groups.size()) sums[groups[me()].key] = groups[me()].sum;
}

// A column whose rows all have a value. (Without `baseline::`, the compiler also finds your function with the same name.)
GpuColumn unpacked(cuda::stream_ref stream, Packed column) {
    GpuColumn result(stream, column.rows);
    baseline::unpack(stream, column, result.values);
    cuda::fill_bytes(stream, result.valid, 0xff);
    return result;
}

}  // namespace

void filter(cuda::stream_ref stream, Column column, std::int32_t low, std::int32_t high, span<std::uint32_t> selected) {
    for_each(stream, selected.size(), filter_kernel, column, low, high, selected);
}

Total sum_of_products(cuda::stream_ref stream, Column a, Column b, span<const std::uint32_t> selected) {
    if (a.rows() == 0) return {0, 0};
    auto products = memory<std::int64_t>(stream, a.rows()), ones = memory<std::int64_t>(stream, a.rows()), sums = memory<std::int64_t>(stream, 2);
    for_each(stream, a.rows(), products_kernel, a, b, selected, span<std::int64_t>(products), span<std::int64_t>(ones));
    check(cub::DeviceReduce::Sum(products.data(), sums.data(), a.rows(), stream.get()));
    check(cub::DeviceReduce::Sum(ones.data(), sums.data() + 1, a.rows(), stream.get()));
    return {value_at<std::int64_t>(stream, sums, 0), value_at<std::int64_t>(stream, sums, 1)};
}

std::uint32_t copy_rows(cuda::stream_ref stream, std::span<const Column> columns, span<const std::uint32_t> selected, std::span<const NewColumn> results) {
    if (columns.empty() || columns[0].rows() == 0) return 0;
    const std::size_t rows = columns[0].rows();
    auto flags = memory<std::uint32_t>(stream, rows), places = memory<std::uint32_t>(stream, rows);
    for_each(stream, rows, flags_kernel, selected, span<std::uint32_t>(flags));
    check(cub::DeviceScan::ExclusiveSum(flags.data(), places.data(), rows, stream.get()));
    for (std::size_t c = 0; c < columns.size(); ++c) {
        cuda::fill_bytes(stream, results[c].valid, 0);
        for_each(stream, rows, copy_rows_kernel, columns[c], selected, span<const std::uint32_t>(places), results[c]);
    }
    return value_at<std::uint32_t>(stream, places, rows - 1) + value_at<std::uint32_t>(stream, flags, rows - 1);
}

GpuStrings copy_strings(cuda::stream_ref stream, Strings strings, span<const std::uint32_t> rows) {
    auto offsets = memory<std::uint32_t>(stream, rows.size() + 1);
    for_each(stream, offsets.size(), lengths_kernel, strings, rows, span<std::uint32_t>(offsets));
    check(cub::DeviceScan::ExclusiveSum(offsets.data(), offsets.data(), offsets.size(), stream.get()));
    auto chars = memory<char>(stream, value_at<std::uint32_t>(stream, offsets, rows.size()));
    for_each(stream, rows.size(), copy_strings_kernel, strings, rows, span<const std::uint32_t>(offsets), span<char>(chars));
    return {std::move(offsets), std::move(chars)};
}

void unpack(cuda::stream_ref stream, Packed column, span<std::int32_t> values) { for_each(stream, column.blocks.size(), unpack_kernel, column, values); }

std::uint32_t group_by(cuda::stream_ref stream, span<const std::uint32_t> keys, span<const std::int32_t> values, span<Group> groups) {
    if (keys.empty()) return 0;
    const std::size_t slots = std::bit_ceil(2 * std::min(groups.size(), keys.size()));
    auto table = cuda::make_device_buffer<Group>(stream, stream.device(), slots, Group{no_key, 0, 0, 0x7fffffff, -0x7fffffff - 1});
    for_each(stream, keys.size(), group_kernel, keys, values, span<Group>(table));
    auto size = memory<std::int64_t>(stream, 1);
    check(cub::DeviceSelect::If(table.data(), groups.data(), size.data(), static_cast<std::int64_t>(slots), IsUsed{}, stream));
    return static_cast<std::uint32_t>(value_at<std::int64_t>(stream, size, 0));
}

cuda::device_buffer<RowPair> join(cuda::stream_ref stream, span<const std::uint32_t> small, span<const std::uint32_t> large) {
    auto table = memory<Slot>(stream, std::bit_ceil(2 * small.size() + 1));
    cuda::fill_bytes(stream, table, 0xff);
    for_each(stream, small.size(), build_kernel, small, span<Slot>(table));
    auto places = memory<std::uint32_t>(stream, large.size() + 1);
    for_each(stream, places.size(), count_kernel, span<const Slot>(table), large, span<std::uint32_t>(places));
    check(cub::DeviceScan::ExclusiveSum(places.data(), places.data(), places.size(), stream.get()));
    auto pairs = memory<RowPair>(stream, value_at<std::uint32_t>(stream, places, large.size()));
    for_each(stream, large.size(), pairs_kernel, span<const Slot>(table), large, span<const std::uint32_t>(places), span<RowPair>(pairs));
    return pairs;
}

void find_word(cuda::stream_ref stream, Strings strings, std::string_view word, span<std::uint32_t> selected) {
    auto on_gpu = memory<char>(stream, word.size());
    cuda::copy_bytes(stream, word, on_gpu);
    cuda::fill_bytes(stream, selected, 0);
    for_each(stream, strings.rows(), find_word_kernel, strings, span<const char>(on_gpu), selected);
    stream.sync();
}

void revenue(cuda::stream_ref stream, PackedSales sales, Products products, const Query& query, span<std::int64_t> sums) {
    // The rows of the sales that we need, and three of their columns.
    std::uint32_t rows = 0;
    std::vector<GpuColumn> kept;
    for (int c = 0; c < 3; ++c) kept.emplace_back(stream, sales.rows());
    {
        std::vector<GpuColumn> columns;
        for (const Packed& column : {sales.product, sales.quantity, sales.price, sales.day, sales.discount}) columns.push_back(unpacked(stream, column));
        auto selected = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), words_for(sales.rows()), ~0u);
        baseline::filter(stream, columns[3].view(), query.day_low, query.day_high, selected);
        baseline::filter(stream, columns[4].view(), query.discount_low, query.discount_high, selected);
        const Column in[] = {columns[0].view(), columns[1].view(), columns[2].view()};
        const NewColumn out[] = {kept[0].new_view(), kept[1].new_view(), kept[2].new_view()};
        rows = baseline::copy_rows(stream, in, selected, out);
    }

    // The products that we need.
    auto numbers = memory<std::uint32_t>(stream, products.number.size()), category = memory<std::uint32_t>(stream, products.number.size());
    std::uint32_t kept_products = 0;
    {
        auto selected = memory<std::uint32_t>(stream, words_for(products.number.size()));
        baseline::find_word(stream, products.name, query.word, selected);
        auto valid = memory<std::uint32_t>(stream, selected.size()), ignored = memory<std::uint32_t>(stream, selected.size());
        cuda::fill_bytes(stream, valid, 0xff);
        const auto signed_in = [](span<const std::uint32_t> x) { return span<const std::int32_t>(reinterpret_cast<const std::int32_t*>(x.data()), x.size()); };
        const auto signed_out = [](span<std::uint32_t> x) { return span<std::int32_t>(reinterpret_cast<std::int32_t*>(x.data()), x.size()); };
        const Column in[] = {{signed_in(products.number), valid}, {signed_in(products.category), valid}};
        const NewColumn out[] = {{signed_out(numbers), ignored}, {signed_out(category), ignored}};
        kept_products = baseline::copy_rows(stream, in, selected, out);
    }

    // The join and the groups.
    const span<const std::int32_t> product = kept[0].view().values.first(rows);
    const auto pairs = baseline::join(stream, span<const std::uint32_t>(numbers).first(kept_products), {reinterpret_cast<const std::uint32_t*>(product.data()), rows});
    auto keys = memory<std::uint32_t>(stream, pairs.size());
    auto values = memory<std::int32_t>(stream, pairs.size());
    for_each(stream, pairs.size(), gather_kernel, span<const RowPair>(pairs), span<const std::uint32_t>(category), kept[2].view().values, kept[1].view().values,
             span<std::uint32_t>(keys), span<std::int32_t>(values));
    auto groups = memory<Group>(stream, categories);
    const std::uint32_t found = baseline::group_by(stream, keys, values, groups);
    cuda::fill_bytes(stream, sums, 0);
    for_each(stream, found, sums_kernel, span<const Group>(groups).first(found), sums);
    stream.sync();
}

}  // namespace w47::baseline
