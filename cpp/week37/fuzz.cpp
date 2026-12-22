// The libFuzzer target of week 37: all functions of the week with bytes that
// nobody thought of. Each answer is compared with a simple version. Build and run
// it with the fuzz preset (see cpp/README.md):
//   cmake --preset fuzz && cmake --build --preset fuzz --target w37_fuzz
//   OMP_NUM_THREADS=3 ./build/fuzz/week37/w37_fuzz -max_total_time=60
//
// The first byte of the input selects the function, and the second one is a number
// that some functions need. The rest is the text.
#include <algorithm>
#include <array>
#include <bit>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <optional>
#include <span>
#include <string_view>
#include <vector>

#include "fsst.hpp"
#include "lz4.hpp"
#include "tasks.hpp"
#include "utf8.hpp"

using namespace w37;

namespace {

void require(bool same) {
    if (!same) std::abort();
}

// The form of a number, as the contract of parse_double has it.
bool is_number(std::string_view s) {
    const auto digits = [&] {
        const std::size_t n = std::min(s.find_first_not_of("0123456789"), s.size());
        s.remove_prefix(n);
        return n > 0;
    };
    const auto next = [&](std::string_view letters) {
        const bool yes = !s.empty() && letters.contains(s[0]);
        s.remove_prefix(yes);
        return yes;
    };
    next("-");
    if (!digits()) return false;
    if (next(".") && !digits()) return false;
    if (next("eE")) {
        next("+-");
        if (!digits()) return false;
    }
    return s.empty();
}

void csv(std::string_view text, bool inside) {
    std::vector<std::uint32_t> a(text.size()), b(text.size());
    const CsvIndex want = baseline::csv_index(text, inside, a);
    require(csv_index(text, inside, b) == want);
    require(std::equal(a.begin(), a.begin() + static_cast<std::ptrdiff_t>(want.separators), b.begin()));
}

void json(std::string_view text) {
    std::vector<std::uint64_t> ma((text.size() + 63) / 64), mb(ma.size());
    require(baseline::string_mask(text, ma) == string_mask(text, mb) && ma == mb);
    std::vector<std::uint32_t> a(text.size()), b(text.size());
    const auto want = baseline::json_index(text, a);
    require(json_index(text, b) == want);
    if (want) require(std::equal(a.begin(), a.begin() + static_cast<std::ptrdiff_t>(*want), b.begin()));
}

void integers(std::string_view text) {  // the fields are what stands between the commas
    std::vector<Field> fields;
    for (std::size_t begin = 0; begin <= text.size();) {
        const std::size_t end = std::min(text.find(',', begin), text.size());
        fields.push_back({static_cast<std::uint32_t>(begin), static_cast<std::uint32_t>(end)});
        begin = end + 1;
    }
    for (const Field& f : fields) {
        std::uint64_t a = 0, b = 0;
        const bool want = baseline::parse_integers(text, std::span(&f, 1), std::span(&a, 1));
        require(parse_integers(text, std::span(&f, 1), std::span(&b, 1)) == want);
        if (want) require(a == b);
    }
    std::vector<std::uint64_t> a(fields.size()), b(fields.size());
    const bool want = baseline::parse_integers(text, fields, a);
    require(parse_integers(text, fields, b) == want);
    if (want) require(a == b);
}

void number(std::string_view text) {
    double value = 0;
    const bool want = is_number(text);
    require(parse_double(text, value) == want);
    if (want) require(std::bit_cast<std::uint64_t>(value) == std::bit_cast<std::uint64_t>(exact_double(text)));
}

void packed(std::span<const std::uint8_t> bytes, unsigned bits) {
    const std::size_t n = bits == 0 ? 100 : bytes.size() * 8 / bits + bytes.size() % 2;  // sometimes one integer too many
    std::vector<std::uint32_t> a(n), b(n);
    const bool want = baseline::unpack(bytes, bits, 7, a);
    require(unpack(bytes, bits, 7, b) == want);
    if (!want) return;
    require(a == b);
    baseline::prefix_sum(a, 1);
    prefix_sum(b, 1);
    require(a == b);
}

void stream_vbyte(std::span<const std::uint8_t> bytes, std::size_t n) {
    std::vector<std::uint32_t> a(n), b(n);
    const auto want = baseline::svb_decode(bytes, a);
    require(svb_decode(bytes, b) == want);
    if (want) require(a == b);
}

void table(std::string_view text) {
    Orders a, b;
    std::vector<std::uint32_t> ends(text.size());
    const CsvIndex r = baseline::csv_index(text, false, ends);
    bool want = !r.inside_quotes && r.separators % 3 == 0 && (text.empty() || text.back() == '\n');
    if (want) {
        a.resize(r.separators / 3);
        want = parse_fields(text, 0, std::span(ends).first(r.separators), 0, 0, a);
    }
    for (auto parse : {baseline::parse_orders, parse_orders}) {
        require(parse(text, b) == want);
        if (!want) continue;
        require(a.rows() == b.rows());
        for (std::size_t i = 0; i < a.rows(); ++i)
            require(a.id[i] == b.id[i] && a.note[i].begin == b.note[i].begin && a.note[i].end == b.note[i].end &&
                    std::bit_cast<std::uint64_t>(a.price[i]) == std::bit_cast<std::uint64_t>(b.price[i]));
    }
}

void given(std::span<const std::uint8_t> bytes, std::string_view text, std::size_t room) {
    require(is_utf8(text) == baseline::is_utf8(text));

    std::vector<std::uint8_t> a(room * 16), b(room * 16);
    const auto n = lz4_decode(bytes, a);
    require(lz4_decode_wild(bytes, b) == n);
    if (n) require(std::equal(a.begin(), a.begin() + static_cast<std::ptrdiff_t>(*n), b.begin()));
    std::vector<std::uint8_t> back(bytes.size());
    require(lz4_decode(lz4_encode(bytes), back) == bytes.size() && std::ranges::equal(back, bytes));

    static constexpr std::array<std::string_view, 3> sample = {"https://www.example.com/a", "https://www.example.com/b", "http://example.org/"};
    static const SymbolTable symbols(sample);
    std::vector<char> out(room);
    symbols.decode(bytes, out);
    std::vector<std::uint8_t> code;
    symbols.encode(text, code);
    std::vector<char> again(text.size() + 8);
    require(symbols.decode(code, again) == text.size() && std::string_view(again.data(), text.size()) == text);
}

}  // namespace

extern "C" int LLVMFuzzerTestOneInput(const std::uint8_t* data, std::size_t size) {
    if (size < 2) return 0;
    const std::span bytes(data + 2, size - 2);
    const std::string_view text(reinterpret_cast<const char*>(bytes.data()), bytes.size());
    switch (data[0] % 8) {
        case 0: csv(text, data[1] % 2 != 0); break;
        case 1: json(text); break;
        case 2: integers(text); break;
        case 3: number(text); break;
        case 4: packed(bytes, data[1] % 35); break;
        case 5: stream_vbyte(bytes, data[1]); break;
        case 6: table(text); break;
        case 7: given(bytes, text, data[1]); break;
    }
    return 0;
}
