#include "table.hpp"

#include <array>

#include "tasks.hpp"

namespace w37 {

bool parse_fields(std::string_view text, std::size_t base, std::span<const std::uint32_t> ends, std::size_t begin, std::size_t first,
                  Orders& out) {
    constexpr std::size_t batch = 256;
    std::array<Field, batch> ids{};  // the integers of `count` neighbouring rows, for one call of parse_integers
    std::size_t row = first / 3, column = first % 3, count = 0, id_row = row + (column > 0);
    bool ok = true;
    const auto parse_ids = [&] {
        ok &= parse_integers(text, std::span(ids).first(count), std::span(out.id.data() + id_row, count));
        id_row += count;
        count = 0;
    };
    for (const std::uint32_t e : ends) {
        const std::size_t end = base + e;
        const Field field{static_cast<std::uint32_t>(begin), static_cast<std::uint32_t>(end)};
        begin = end + 1;
        if (column == 0) {
            ok &= text[end] == ',';
            ids[count++] = field;
            if (count == batch) parse_ids();
            column = 1;
        } else if (column == 1) {
            bool quoted = field.end - field.begin >= 2 && text[field.begin] == '"' && text[field.end - 1] == '"';
            if (quoted) {
                const std::string_view inner = text.substr(field.begin + 1, field.end - field.begin - 2);
                for (std::size_t q = inner.find('"'); q != std::string_view::npos; q = inner.find('"', q + 2)) {
                    if (q + 1 == inner.size() || inner[q + 1] != '"') {
                        quoted = false;
                        break;
                    }
                }
            }
            ok &= quoted && text[end] == ',';
            out.note[row] = quoted ? Field{field.begin + 1, field.end - 1} : field;
            column = 2;
        } else {
            ok &= text[end] == '\n' && parse_double(text.substr(field.begin, field.end - field.begin), out.price[row]);
            column = 0;
            ++row;
        }
    }
    if (count > 0) parse_ids();
    return ok;
}

}  // namespace w37
