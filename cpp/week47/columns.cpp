// The packed columns, the shop and the random columns, all on the host.
#include "columns.hpp"

#include <algorithm>
#include <array>
#include <bit>
#include <cmath>
#include <cuda/algorithm>
#include <limits>
#include <numbers>
#include <numeric>
#include <ranges>
#include <unordered_map>

#include "gpu.hpp"

namespace w47 {

namespace {

// Random numbers (splitmix64). at(i) is the i-th number, so the threads can make them in any order.
struct Random {
    std::uint64_t seed;
    std::uint64_t at(std::uint64_t i) const {
        std::uint64_t z = seed * 0xD1B54A32D192ED03ULL + (i + 1) * 0x9E3779B97F4A7C15ULL;
        z = (z ^ z >> 30) * 0xBF58476D1CE4E5B9ULL;
        z = (z ^ z >> 27) * 0x94D049BB133111EBULL;
        return z ^ z >> 31;
    }
    std::uint64_t below(std::uint64_t i, std::uint64_t limit) const { return (at(i) >> 32) * limit >> 32; }
    double unit(std::uint64_t i) const { return static_cast<double>(at(i) >> 11) * 0x1.0p-53; }  // from 0 to 1
};

// Different inputs give different results, and the results look random. All of them have 28 bits.
std::uint32_t scramble(std::uint32_t x) { return (x * 0x9E3779B1u + 0x1234567u) & 0xfffffff; }

}  // namespace

// ------------------------------------------------------------- Memory on the GPU

GpuColumn::GpuColumn(cuda::stream_ref stream, const std::vector<std::int32_t>& numbers, const std::vector<std::uint32_t>& bits)
    : values(tira::to_gpu(stream, numbers)), valid(tira::to_gpu(stream, bits)) {}

GpuColumn::GpuColumn(cuda::stream_ref stream, std::size_t rows)
    : values(tira::gpu_buffer<std::int32_t>(stream, rows)), valid(tira::gpu_buffer<std::uint32_t>(stream, words_for(rows))) {}

GpuStrings to_gpu(cuda::stream_ref stream, const std::vector<std::string>& strings) {
    std::vector<std::uint32_t> offsets{0};
    std::vector<char> chars;
    for (const std::string& s : strings) chars.append_range(s), offsets.push_back(static_cast<std::uint32_t>(chars.size()));
    return {tira::to_gpu(stream, offsets), tira::to_gpu(stream, chars)};
}

std::vector<std::string> to_host(cuda::stream_ref stream, const GpuStrings& strings) {
    const auto offsets = tira::to_host(stream, strings.offsets);
    const auto chars = tira::to_host(stream, strings.chars);
    if (offsets.empty()) return {};
    std::vector<std::string> all(offsets.size() - 1);
    for (std::size_t i = 0; i < all.size(); ++i)
        if (offsets[i] <= offsets[i + 1] && offsets[i + 1] <= chars.size()) all[i].assign(chars.begin() + offsets[i], chars.begin() + offsets[i + 1]);
        else all[i] = "(wrong offsets)";
    return all;
}

// -------------------------------------------------------------- Packed columns

GpuPacked pack(cuda::stream_ref stream, const std::vector<std::int32_t>& values) {
    const std::size_t rows = values.size(), count = (rows + block_rows - 1) / block_rows;
    std::vector<Block> blocks(count);
    const auto value = [&](std::size_t row) { return values[std::min(row, rows - 1)]; };
    const auto range = [](std::int64_t low, std::int64_t high) { return std::bit_width(static_cast<std::uint64_t>(high - low)); };

#pragma omp parallel for schedule(static)
    for (std::size_t b = 0; b < count; ++b) {
        std::int64_t low = std::numeric_limits<std::int64_t>::max(), high = std::numeric_limits<std::int64_t>::min(), low_step = low, high_step = high;
        for (std::size_t row = b * block_rows; row < (b + 1) * block_rows; ++row) {
            low = std::min<std::int64_t>(low, value(row)), high = std::max<std::int64_t>(high, value(row));
            if (row % block_rows < 32) continue;
            const std::int64_t step = std::int64_t{value(row)} - value(row - 32);
            low_step = std::min(low_step, step), high_step = std::max(high_step, step);
        }
        const int plain = range(low, high), steps = range(low_step, high_step);
        const bool differences = steps + 1 < plain && std::abs(low_step) < 0x7fffffff;
        blocks[b] = {0, static_cast<std::int32_t>(differences ? low_step : low), static_cast<std::uint8_t>(differences ? steps : plain), differences};
    }
    std::uint32_t size = 0;
    for (Block& block : blocks) block.first = std::exchange(size, size + 32u * (block.width + block.differences));

    std::vector<std::uint32_t> words(size);
#pragma omp parallel for schedule(static)
    for (std::size_t b = 0; b < count; ++b) {
        const Block block = blocks[b];
        if (block.width == 0 && !block.differences) continue;
        for (std::uint32_t lane = 0; lane < 32; ++lane) {
            auto before = static_cast<std::uint32_t>(value(b * block_rows + lane)) - static_cast<std::uint32_t>(block.smallest);
            std::uint32_t* base = words.data() + block.first + lane;
            std::size_t offset = 0;
            if (block.differences) base[offset] = before, offset += 32;
            std::uint64_t bits = 0;
            int have = 0;
            for (std::uint32_t i = 0; i < 32; ++i) {
                const auto now = static_cast<std::uint32_t>(value(b * block_rows + 32 * i + lane));
                bits |= std::uint64_t{now - (block.differences ? before : 0) - static_cast<std::uint32_t>(block.smallest)} << have;
                before = now;
                if ((have += block.width) >= 32) base[offset] = static_cast<std::uint32_t>(bits), offset += 32, bits >>= 32, have -= 32;
            }
        }
    }
    return {rows, tira::to_gpu(stream, blocks), tira::to_gpu(stream, words)};
}

// ------------------------------------------------------------------- The shop

Shop make_shop(std::size_t sales, std::size_t products, std::uint64_t seed) {
    static constexpr auto look = std::to_array({"small", "large", "green", "red", "blue", "old", "round", "heavy", "folding", "quiet"});
    static constexpr auto from = std::to_array({"wooden", "steel", "paper", "glass", "cotton", "stone", "leather", "plastic"});
    static constexpr auto what = std::to_array({"lamp", "table", "chair", "box", "clock", "bag", "bicycle bell", "tea pot", "notebook", "umbrella", "mirror", "candle"});
    const Random random{seed};
    Shop shop;
    HostProducts& p = shop.products;
    p.number.resize(products), p.category.resize(products), p.name.resize(products);
    for (std::size_t i = 0; i < products; ++i) {
        const std::uint64_t r = random.at(i);
        p.number[i] = scramble(static_cast<std::uint32_t>(i));
        p.category[i] = static_cast<std::uint32_t>(std::min(r % 32, (r >> 8) % categories));
        p.name[i] = std::string(look[(r >> 16) % look.size()]) + ' ' + from[(r >> 24) % from.size()] + ' ' + what[(r >> 32) % what.size()];
        if ((r >> 40) % 3 == 0) p.name[i] += " no. " + std::to_string((r >> 48) % 1000);
    }

    HostSales& s = shop.sales;
    for (auto* column : {&s.day, &s.product, &s.quantity, &s.price, &s.discount}) column->resize(sales);
    // Each day has another number of sales. until[d] is the share of the sales before the end of the day d.
    std::vector<double> until(2556);
    double sum = 0;
    for (std::size_t d = 0; d < until.size(); ++d) until[d] = sum += (d % 7 < 5 ? 1.0 : 1.7) * (1 + 0.4 * std::sin(2 * std::numbers::pi * static_cast<double>(d) / 365.25)) * (0.7 + 0.6 * random.unit(d ^ 0xDA));
#pragma omp parallel for schedule(static)
    for (std::size_t i = 0; i < sales; ++i) {
        const double share = (static_cast<double>(i) + 0.5) / static_cast<double>(sales) * sum;
        s.day[i] = static_cast<std::int32_t>(std::min(std::ranges::upper_bound(until, share) - until.begin(), std::ptrdiff_t{2555}));
        const double u = random.unit(3 * i + products);
        const auto which = static_cast<std::uint32_t>(u * std::sqrt(u) * static_cast<double>(products) * 1.02);  // 1 % of the sales have a product that isn't there
        const std::uint64_t r = random.at(3 * i + products + 1);
        s.product[i] = static_cast<std::int32_t>(scramble(which));
        s.quantity[i] = static_cast<std::int32_t>(1 + r % 50);
        s.price[i] = static_cast<std::int32_t>(100 + (r >> 8) % 99'900);
        s.discount[i] = static_cast<std::int32_t>((r >> 40) % 11);
    }
    return shop;
}

GpuShop::GpuShop(cuda::stream_ref stream, const Shop& shop)
    : day(pack(stream, shop.sales.day)),
      product(pack(stream, shop.sales.product)),
      quantity(pack(stream, shop.sales.quantity)),
      price(pack(stream, shop.sales.price)),
      discount(pack(stream, shop.sales.discount)),
      number(tira::to_gpu(stream, shop.products.number)),
      category(tira::to_gpu(stream, shop.products.category)),
      name(to_gpu(stream, shop.products.name)) {}

std::vector<std::int64_t> revenue(const Shop& shop, const Query& query) {
    const auto& [day, product, quantity, price, discount] = shop.sales;
    std::unordered_map<std::uint32_t, std::uint32_t> category;
    for (std::size_t i = 0; i < shop.products.number.size(); ++i)
        if (shop.products.name[i].contains(query.word)) category[shop.products.number[i]] = shop.products.category[i];
    std::vector<std::int64_t> sums(categories);
    for (std::size_t i = 0; i < day.size(); ++i) {
        if (day[i] < query.day_low || day[i] >= query.day_high || discount[i] < query.discount_low || discount[i] >= query.discount_high) continue;
        if (const auto found = category.find(static_cast<std::uint32_t>(product[i])); found != category.end()) sums[found->second] += std::int64_t{price[i]} * quantity[i];
    }
    return sums;
}

// ------------------------------------------------------------- Random columns

std::vector<std::int32_t> random_values(std::size_t rows, std::int32_t low, std::int32_t high, std::uint64_t seed) {
    const Random random{seed};
    std::vector<std::int32_t> values(rows);
    const auto range = static_cast<std::uint64_t>(std::int64_t{high} - low);
#pragma omp parallel for schedule(static)
    for (std::size_t i = 0; i < rows; ++i) values[i] = static_cast<std::int32_t>(low + static_cast<std::int64_t>(random.below(i, range)));
    return values;
}

std::vector<std::uint32_t> random_bits(std::size_t rows, double probability, std::uint64_t seed) {
    const Random random{seed};
    std::vector<std::uint32_t> bits(words_for(rows));
#pragma omp parallel for schedule(static)
    for (std::size_t w = 0; w < bits.size(); ++w)
        for (std::size_t i = w * 32; i < std::min(rows, w * 32 + 32); ++i) bits[w] |= std::uint32_t{random.unit(i) < probability} << i % 32;
    return bits;
}

std::vector<std::string> random_comments(std::size_t rows, std::uint64_t seed) {
    static constexpr auto word = std::to_array({"the",   "it",    "is",     "very",  "good",  "and",    "my",    "came",   "late", "colour", "small", "works", "again", "would", "buy",  "not",
                                                "happy", "with",  "after",  "a",     "week",  "broken", "box",   "nice",   "but",  "price",  "for",   "fast",  "old",   "lamp",  "door", "never",
                                                "light", "table", "strong", "smell", "sound", "loud",   "quiet", "return", "new",  "one",    "to",    "of",    "in",    "this",  "that", "excellent"});
    const Random random{seed};
    std::vector<std::string> comments(rows);
#pragma omp parallel for schedule(dynamic, 256)
    for (std::size_t i = 0; i < rows; ++i) {
        const Random own{random.at(i)};
        std::uint64_t words = own.below(0, 33) == 0 ? 0 : 1 + static_cast<std::uint64_t>(-8 * std::log(1 - own.unit(1)));
        if (own.below(2, 200) == 0) words = 400 + own.below(3, 1200);
        for (std::uint64_t k = 0; k < words; ++k) {
            if (k > 0) comments[i] += ' ';
            comments[i] += word[own.below(4 + k, word.size())];
        }
    }
    return comments;
}

std::vector<std::uint32_t> random_keys(std::size_t rows, std::uint32_t different, std::uint64_t seed) {
    const Random random{seed};
    std::vector<std::uint32_t> keys(rows);
#pragma omp parallel for schedule(static)
    for (std::size_t i = 0; i < rows; ++i) {
        const double u = random.unit(i);
        keys[i] = scramble(static_cast<std::uint32_t>(u * u * different));
    }
    return keys;
}

}  // namespace w47
