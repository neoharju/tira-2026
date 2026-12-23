// Week 37: string_mask, which runs the StringScanner of task 2 over a text. This
// file is given (you do not need to change it).
#include "block.hpp"
#include "tasks.hpp"

namespace w37 {

bool string_mask(std::string_view json, std::span<std::uint64_t> mask) {
    StringScanner scanner;
    std::size_t i = 0;
    for (; i + 64 <= json.size(); i += 64) mask[i / 64] = scanner.next(Block::load(json.data() + i)).inside;
    if (i < json.size()) {
        const std::uint64_t exists = (std::uint64_t{1} << (json.size() - i)) - 1;  // the bits of the bytes that exist
        mask[i / 64] = scanner.next(Block::load_rest(json.substr(i))).inside & exists;
    }
    return !scanner.inside();
}

}  // namespace w37
