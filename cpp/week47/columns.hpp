// Week 47: the columns of a table, and the table of the last task (you don't need to change this file).
#pragma once
#include <cstdint>
#include <cuda/buffer>
#include <cuda/std/span>
#include <cuda/stream>
#include <string>
#include <string_view>
#include <vector>

namespace w47 {

using cuda::std::span;

// ---------------------------------------------------------------- Columns

// One bit for each row of a table: the row i has the bit i % 32 of the word i / 32. So a warp with 32 rows has one word. The bits
// after the last row are always 0.
[[nodiscard]] __host__ __device__ constexpr std::size_t words_for(std::size_t rows) { return (rows + 31) / 32; }

// A column with whole numbers. A row has a value if its bit in `valid` is 1. If it's 0, the row is NULL, and its number in `values`
// can be anything.
struct Column {
    span<const std::int32_t> values;
    span<const std::uint32_t> valid;
    [[nodiscard]] __host__ __device__ std::size_t rows() const { return values.size(); }
};

// The place for a new column.
struct NewColumn {
    span<std::int32_t> values;
    span<std::uint32_t> valid;
};

// A column with strings. The characters of all rows are in one long text, and the row i has the characters chars[offsets[i]] to
// chars[offsets[i + 1] - 1]. There is one more offset than there are rows.
struct Strings {
    span<const std::uint32_t> offsets;
    span<const char> chars;
    [[nodiscard]] __host__ __device__ std::size_t rows() const { return offsets.empty() ? 0 : offsets.size() - 1; }
};

// --------------------------------------------------------- A packed column

// A block has 1,024 rows of a column, and each of the 32 lanes of a warp has 32 of them: lane l has the rows l, l + 32, l + 64 and so
// on. All rows of a block have a number with `width` bits (0 to 32). The numbers of a lane are one after the other in words of its own,
// from the lowest bit on: its word j is words[first + 32 * j + l].
//
// The value of a row is `smallest` plus its number. If `differences` is true, it's the value of the lane's row before plus `smallest` plus
// its number, and for the first row of lane l, "the value before" is words[first + l]. The other words of the block come after these 32.
// The sums are sums of 32-bit numbers without a sign, so they can go over the end and begin again at 0.
struct Block {
    std::uint32_t first;
    std::int32_t smallest;
    std::uint8_t width;
    bool differences;
};
inline constexpr int block_rows = 1024;

struct Packed {
    std::size_t rows;  // the last block can have fewer than 1,024 rows. Then its other numbers don't matter.
    span<const Block> blocks;
    span<const std::uint32_t> words;
};

// ------------------------------------------- The memory for them on the GPU

struct GpuColumn {
    cuda::device_buffer<std::int32_t> values;
    cuda::device_buffer<std::uint32_t> valid;
    GpuColumn(cuda::stream_ref stream, const std::vector<std::int32_t>& values, const std::vector<std::uint32_t>& valid);
    GpuColumn(cuda::stream_ref stream, std::size_t rows);  // without values
    [[nodiscard]] Column view() const { return {values, valid}; }
    [[nodiscard]] NewColumn new_view() { return {values, valid}; }
};

struct GpuStrings {
    cuda::device_buffer<std::uint32_t> offsets;
    cuda::device_buffer<char> chars;
    [[nodiscard]] Strings view() const { return {offsets, chars}; }
};
[[nodiscard]] GpuStrings to_gpu(cuda::stream_ref stream, const std::vector<std::string>& strings);
[[nodiscard]] std::vector<std::string> to_host(cuda::stream_ref stream, const GpuStrings& strings);

struct GpuPacked {
    std::size_t rows;
    cuda::device_buffer<Block> blocks;
    cuda::device_buffer<std::uint32_t> words;
    [[nodiscard]] Packed view() const { return {rows, blocks, words}; }
    [[nodiscard]] std::size_t bytes() const { return blocks.size() * sizeof(Block) + words.size() * 4; }
};
// Packs a column on the host. Each block takes the smaller one of the two forms.
[[nodiscard]] GpuPacked pack(cuda::stream_ref stream, const std::vector<std::int32_t>& values);

// ------------------------------------------------- The shop of week 36

// The sales, in the order of their days. Each column has one value for each sale, and there are no NULLs.
struct HostSales {
    std::vector<std::int32_t> day;       // 0 to 2555
    std::vector<std::int32_t> product;   // the number of the product
    std::vector<std::int32_t> quantity;  // 1 to 50
    std::vector<std::int32_t> price;     // for one piece, in cents: 100 to 99,999
    std::vector<std::int32_t> discount;  // in percent: 0 to 10
};
// The products. Their numbers are all different, but in no order, and some of the sales have a product that isn't here any more.
struct HostProducts {
    std::vector<std::uint32_t> number;
    std::vector<std::uint32_t> category;  // 0 to 24
    std::vector<std::string> name;
};
inline constexpr int categories = 25;

struct Shop {
    HostSales sales;
    HostProducts products;
};
[[nodiscard]] Shop make_shop(std::size_t sales, std::size_t products, std::uint64_t seed);

struct PackedSales {
    Packed day, product, quantity, price, discount;
    [[nodiscard]] __host__ __device__ std::size_t rows() const { return day.rows; }
};
struct Products {
    span<const std::uint32_t> number, category;
    Strings name;
};
struct GpuShop {
    GpuPacked day, product, quantity, price, discount;
    cuda::device_buffer<std::uint32_t> number, category;
    GpuStrings name;
    GpuShop(cuda::stream_ref stream, const Shop& shop);
    [[nodiscard]] PackedSales sales() const { return {day.view(), product.view(), quantity.view(), price.view(), discount.view()}; }
    [[nodiscard]] Products products() const { return {number, category, name.view()}; }
};

// SELECT category, SUM(price * quantity) FROM sales JOIN products ON sales.product = products.number
// WHERE day_low <= day AND day < day_high AND discount_low <= discount AND discount < discount_high AND name LIKE '%word%'
// GROUP BY category
struct Query {
    std::int32_t day_low, day_high, discount_low, discount_high;
    std::string word;
};
// The answer on the host, one row after the other: the sum for each category.
[[nodiscard]] std::vector<std::int64_t> revenue(const Shop& shop, const Query& query);

// ------------------------------------------------------- Random columns

// Random numbers from low to high - 1.
[[nodiscard]] std::vector<std::int32_t> random_values(std::size_t rows, std::int32_t low, std::int32_t high, std::uint64_t seed);

// One bit for each row, and it's 1 with this probability.
[[nodiscard]] std::vector<std::uint32_t> random_bits(std::size_t rows, double probability, std::uint64_t seed);

// Comments of customers: words with spaces between them. Most comments have fewer than 100 characters, but one of 200 has several thousand.
[[nodiscard]] std::vector<std::string> random_comments(std::size_t rows, std::uint64_t seed);

// Keys for a join or for groups: numbers of `different` keys, and a few of them are much more frequent than the others.
[[nodiscard]] std::vector<std::uint32_t> random_keys(std::size_t rows, std::uint32_t different, std::uint64_t seed);

}  // namespace w47
