// A place to try things out. Copy a function from the course material above
// main(), and the lines that use it into main(). Then build it and run it:
//
//   cmake --build --preset debug --target play && ./build/debug/play/play
#include "std.hpp"

int main() {
    std::vector<int> numbers = {5, 4, 1, 7, 9, 6};
    std::println("{}", numbers);
}
