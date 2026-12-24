// Task 7: which strings have this word? The simple version has one thread for each string.
#include "task_helpers.hpp"

namespace w47 {

void find_word(cuda::stream_ref stream, Strings strings, std::string_view word, span<std::uint32_t> selected) { baseline::find_word(stream, strings, word, selected); }

}  // namespace w47
