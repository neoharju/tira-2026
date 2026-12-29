// Week 37: is a text correct UTF-8? This file is given: it is code to read and to
// play with, from the section "Is this text at all?" of the chapter.
#pragma once
#include <string_view>

namespace w37 {

// True if each byte of the text is a part of a correct UTF-8 character (RFC 3629).
// The method of Keiser and Lemire (2021): 32 bytes at a time, with three table
// lookups for each byte.
[[nodiscard]] bool is_utf8(std::string_view text);

namespace baseline {
// One character at a time.
[[nodiscard]] bool is_utf8(std::string_view text);
}

}  // namespace w37
