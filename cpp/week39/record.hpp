// Week 39: the records of a log, in the format of week 31:
//   [crc: 4 bytes][length: 4 bytes][payload: `length` bytes]
// Both numbers are little-endian, and crc is the CRC-32C of the 4 bytes of the
// length and the payload.
#pragma once
#include <cstddef>
#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

#include "file.hpp"

namespace w39 {

inline constexpr std::size_t record_header = 8;

// Appends one record with this payload to `log`.
void append_record(std::string& log, std::string_view payload);

// The records of a log, from its start to the first record that is not complete
// or whose crc is wrong. A crash can leave such a record at the end.
struct Recovered {
    std::vector<std::string> records;  // the payloads
    std::size_t valid_bytes = 0;       // the bytes of these records
};
[[nodiscard]] Recovered recover(std::string_view log);

// The bytes of a file from `offset` to its end, with File::pread.
[[nodiscard]] std::string read_file(File& file, std::uint64_t offset = 0);

}  // namespace w39
