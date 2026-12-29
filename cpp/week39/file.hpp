// Week 39: files, as the kernel shows them. The tasks 5, 6 and 8 use the class
// File and not the system calls. Then the tests can give them a file that is
// difficult: it reads less than you ask for, it is interrupted, it fails, or it
// loses the power.
#pragma once
#include <cstddef>
#include <cstdint>
#include <filesystem>
#include <span>

namespace w39 {

// What direct I/O (O_DIRECT) wants: the address of the memory is a multiple of
// `memory`, and the offset and the length are multiples of `block`. Both are
// powers of two.
struct DirectRules {
    std::size_t memory = 1, block = 1;
};

// A file. The three functions have the contract of the system calls pread,
// pwrite and fdatasync, with one difference: an error is a negative result
// (-EIO), and not -1 with errno. Many threads can use a file at the same time.
//
// * pread returns the number of bytes that it read. This can be less than
//   `bytes`, and 0 means that `offset` is at the end of the file or after it.
// * pwrite returns the number of bytes that it wrote, also possibly less.
// * fdatasync returns 0 when all bytes that were written before the call are
//   durable: they survive a power failure.
// * Each of them can return -EINTR: a signal came first, and nothing happened.
//   Then call it again.
class File {
public:
    virtual ~File() = default;
    [[nodiscard]] virtual std::int64_t pread(std::byte* to, std::size_t bytes, std::uint64_t offset) = 0;
    [[nodiscard]] virtual std::int64_t pwrite(const std::byte* from, std::size_t bytes, std::uint64_t offset) = 0;
    [[nodiscard]] virtual std::int64_t fdatasync() = 0;
    // The rules of this file for direct I/O, or {1, 1} if it goes through the page cache.
    [[nodiscard]] virtual DirectRules rules() const = 0;
};

// A real file, from a folder of the system. It closes itself.
class OsFile final : public File {
public:
    // A new file without a name in scratch_folder(). It disappears when it is
    // closed, also after a crash of the program.
    OsFile();
    ~OsFile() override;
    OsFile(const OsFile&) = delete;
    OsFile& operator=(const OsFile&) = delete;

    [[nodiscard]] std::int64_t pread(std::byte* to, std::size_t bytes, std::uint64_t offset) override;
    [[nodiscard]] std::int64_t pwrite(const std::byte* from, std::size_t bytes, std::uint64_t offset) override;
    [[nodiscard]] std::int64_t fdatasync() override;
    [[nodiscard]] DirectRules rules() const override { return rules_; }

    [[nodiscard]] int descriptor() const { return fd_; }

    // Turns direct I/O on or off. Returns false if the file system does not have it.
    bool direct(bool on);

    // Tells the kernel to forget the cached pages of this file (after a sync).
    void forget_cache();

private:
    int fd_ = -1;
    DirectRules rules_;
};

// The folder for the files of the tests and the benchmarks: the environment
// variable TIRA_SCRATCH, or the current folder. It must be on a disk: /tmp is
// in memory on many computers.
[[nodiscard]] std::filesystem::path scratch_folder();

// False if the folder is in memory (tmpfs). Then the times say nothing about a disk.
[[nodiscard]] bool scratch_is_on_a_disk();

// The test data. Every 8 bytes of a file are a random number that depends only
// on the seed and on their place, so a test can check any range without a copy
// of the file.
[[nodiscard]] std::byte expected_byte(std::uint64_t seed, std::uint64_t offset);
void expected_bytes(std::uint64_t seed, std::uint64_t offset, std::span<std::byte> out);
// True if `bytes` are the bytes of the test data at `offset`.
[[nodiscard]] bool is_expected(std::uint64_t seed, std::uint64_t offset, std::span<const std::byte> bytes);

// Writes the first `bytes` bytes of the test data into the file, and makes them
// durable. Throws std::system_error if the disk is full.
void write_test_data(File& file, std::uint64_t bytes, std::uint64_t seed);

// Throws std::system_error for a negative result of a File.
[[noreturn]] void throw_error(std::int64_t result, const char* what);

}  // namespace w39
