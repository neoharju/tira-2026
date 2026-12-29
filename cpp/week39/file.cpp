#include "file.hpp"

#include <fcntl.h>
#include <linux/magic.h>
#include <sys/stat.h>
#include <sys/vfs.h>
#include <unistd.h>

#include <algorithm>
#include <bit>
#include <cerrno>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <new>
#include <string>
#include <system_error>

namespace w39 {

void throw_error(std::int64_t result, const char* what) {
    throw std::system_error(static_cast<int>(-result), std::generic_category(), what);
}

std::filesystem::path scratch_folder() {
    const char* folder = std::getenv("TIRA_SCRATCH");
    return folder != nullptr && *folder != '\0' ? folder : ".";
}

bool scratch_is_on_a_disk() {
    struct statfs info {};
    return ::statfs(scratch_folder().c_str(), &info) == 0 && info.f_type != TMPFS_MAGIC && info.f_type != RAMFS_MAGIC;
}

OsFile::OsFile() {
    std::string name = (scratch_folder() / "tira-week39-XXXXXX").string();
    fd_ = ::mkostemp(name.data(), O_CLOEXEC);
    if (fd_ < 0) throw std::system_error(errno, std::generic_category(), "cannot make a file in the scratch folder " + scratch_folder().string());
    ::unlink(name.c_str());  // the file stays until the descriptor is closed
}

OsFile::~OsFile() { ::close(fd_); }

std::int64_t OsFile::pread(std::byte* to, std::size_t bytes, std::uint64_t offset) {
    const ssize_t n = ::pread(fd_, to, bytes, static_cast<off_t>(offset));
    return n < 0 ? -errno : n;
}

std::int64_t OsFile::pwrite(const std::byte* from, std::size_t bytes, std::uint64_t offset) {
    const ssize_t n = ::pwrite(fd_, from, bytes, static_cast<off_t>(offset));
    return n < 0 ? -errno : n;
}

std::int64_t OsFile::fdatasync() { return ::fdatasync(fd_) == 0 ? 0 : -errno; }

bool OsFile::direct(bool on) {
    const int flags = ::fcntl(fd_, F_GETFL);
    if (flags < 0 || ::fcntl(fd_, F_SETFL, on ? flags | O_DIRECT : flags & ~O_DIRECT) != 0) return false;
    rules_ = {};
    if (!on) return true;
    rules_ = {.memory = 4096, .block = 4096};  // these are right for almost every disk
#ifdef STATX_DIOALIGN
    // Linux 6.1 and later: the file system says what it wants. A 0 means that
    // direct I/O does not work for this file.
    struct statx info {};
    if (::statx(fd_, "", AT_EMPTY_PATH, STATX_DIOALIGN, &info) == 0 && (info.stx_mask & STATX_DIOALIGN) != 0) {
        if (info.stx_dio_mem_align == 0 || info.stx_dio_offset_align == 0) {
            ::fcntl(fd_, F_SETFL, flags & ~O_DIRECT);
            rules_ = {};
            return false;
        }
        rules_ = {.memory = info.stx_dio_mem_align, .block = info.stx_dio_offset_align};
    }
#endif
    return true;
}

void OsFile::forget_cache() { ::posix_fadvise(fd_, 0, 0, POSIX_FADV_DONTNEED); }

namespace {
std::uint64_t word_of(std::uint64_t seed, std::uint64_t index) {
    std::uint64_t x = seed + (index + 1) * 0x9E3779B97F4A7C15ULL;
    x = (x ^ (x >> 30)) * 0xBF58476D1CE4E5B9ULL;
    x = (x ^ (x >> 27)) * 0x94D049BB133111EBULL;
    return x ^ (x >> 31);
}
}  // namespace

std::byte expected_byte(std::uint64_t seed, std::uint64_t offset) {
    return static_cast<std::byte>(word_of(seed, offset / 8) >> (offset % 8 * 8));
}

void expected_bytes(std::uint64_t seed, std::uint64_t offset, std::span<std::byte> out) {
    std::size_t i = 0;
    for (; i < out.size() && (offset + i) % 8 != 0; ++i) out[i] = expected_byte(seed, offset + i);
    for (; i + 8 <= out.size(); i += 8) {
        const std::uint64_t word = word_of(seed, (offset + i) / 8);
        std::memcpy(out.data() + i, &word, 8);
    }
    for (; i < out.size(); ++i) out[i] = expected_byte(seed, offset + i);
}

bool is_expected(std::uint64_t seed, std::uint64_t offset, std::span<const std::byte> bytes) {
    std::size_t i = 0;
    for (; i < bytes.size() && (offset + i) % 8 != 0; ++i)
        if (bytes[i] != expected_byte(seed, offset + i)) return false;
    for (; i + 8 <= bytes.size(); i += 8) {
        std::uint64_t word = 0;
        std::memcpy(&word, bytes.data() + i, 8);
        if (word != word_of(seed, (offset + i) / 8)) return false;
    }
    for (; i < bytes.size(); ++i)
        if (bytes[i] != expected_byte(seed, offset + i)) return false;
    return true;
}

void write_test_data(File& file, std::uint64_t bytes, std::uint64_t seed) {
    static_assert(std::endian::native == std::endian::little);
    constexpr std::size_t piece = std::size_t{1} << 20;
    struct Free {
        void operator()(std::byte* p) const { ::operator delete(p, std::align_val_t{4096}); }
    };
    const std::unique_ptr<std::byte, Free> buffer(static_cast<std::byte*>(::operator new(piece, std::align_val_t{4096})));
    for (std::uint64_t offset = 0; offset < bytes;) {
        const std::size_t n = std::min<std::uint64_t>(piece, bytes - offset);
        expected_bytes(seed, offset, {buffer.get(), n});
        std::int64_t done = 0;
        do {
            done = file.pwrite(buffer.get(), n, offset);
        } while (done == -EINTR);
        if (done < 0) throw_error(done, "write_test_data");
        if (done == 0) throw std::system_error(EIO, std::generic_category(), "write_test_data: zero-byte write");
        offset += static_cast<std::uint64_t>(done);
    }
    std::int64_t r = 0;
    do {
        r = file.fdatasync();
    } while (r == -EINTR);
    if (r < 0) throw_error(r, "write_test_data");
}

}  // namespace w39
