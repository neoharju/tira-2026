// Task 8: a CSV table on all cores.
//
// Cut the text into parts. A part can begin anywhere, also inside the quotes of a
// note, and the bytes of the part alone do not tell you. Read the text two times:
// in the first pass, each part finds out what the parts after it need to know, for
// both possible answers. Then you know for each part how it begins, and which
// field of the table is its first one. The second pass calls csv_index and
// parse_fields (table.hpp). Now this is the baseline, on one thread. Automatic
// vectorization is off for this file.
#include <omp.h>

#include "block.hpp"
#include "tasks.hpp"

namespace w37 {

bool parse_orders(std::string_view text, Orders& out) { return baseline::parse_orders(text, out); }

}  // namespace w37
