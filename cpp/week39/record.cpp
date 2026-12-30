#include "record.hpp"

#include <nmmintrin.h>

#include <array>
#include <cerrno>
#include <cstring>
#include <limits>
#include <stdexcept>

namespace w39 {

namespace {

// CRC-32C with the instruction of SSE4.2 (week 31).
std::uint32_t crc32c(std::uint32_t crc, std::string_view data) {
    crc = ~crc;
    while (data.size() >= 8) {
        std::uint64_t word = 0;
        std::memcpy(&word, data.data(), 8);
        crc = static_cast<std::uint32_t>(_mm_crc32_u64(crc, word));
        data.remove_prefix(8);
    }
    for (const char c : data) crc = _mm_crc32_u8(crc, static_cast<unsigned char>(c));
    return ~crc;
}

std::uint32_t record_crc(std::uint32_t length, std::string_view payload) {
    std::array<char, 4> bytes{};
    std::memcpy(bytes.data(), &length, 4);
    return crc32c(crc32c(0, {bytes.data(), bytes.size()}), payload);
}

}  // namespace

void append_record(std::string& log, std::string_view payload) {
    if (payload.size() > std::numeric_limits<std::uint32_t>::max()) throw std::length_error("append_record: payload exceeds 4 GiB");
    const auto length = static_cast<std::uint32_t>(payload.size());
    const std::uint32_t crc = record_crc(length, payload);
    std::array<char, record_header> header{};
    std::memcpy(header.data(), &crc, 4);
    std::memcpy(header.data() + 4, &length, 4);
    log.reserve(log.size() + record_header + payload.size());  // the only step that can fail
    log.append(header.data(), header.size());
    log.append(payload);
}

Recovered recover(std::string_view log) {
    Recovered r;
    while (log.size() - r.valid_bytes >= record_header) {
        const char* const at = log.data() + r.valid_bytes;
        std::uint32_t crc = 0, length = 0;
        std::memcpy(&crc, at, 4);
        std::memcpy(&length, at + 4, 4);
        if (length > log.size() - r.valid_bytes - record_header) break;  // the length comes from a disk: it can be anything
        const std::string_view payload(at + record_header, length);
        if (record_crc(length, payload) != crc) break;
        r.records.emplace_back(payload);
        r.valid_bytes += record_header + length;
    }
    return r;
}

std::string read_file(File& file, std::uint64_t offset) {
    std::string all, piece(std::size_t{1} << 16, '\0');
    while (true) {
        const std::int64_t n = file.pread(reinterpret_cast<std::byte*>(piece.data()), piece.size(), offset + all.size());
        if (n == -EINTR) continue;
        if (n < 0) throw_error(n, "read_file");
        if (n == 0) return all;
        all.append(piece, 0, static_cast<std::size_t>(n));
    }
}

}  // namespace w39
