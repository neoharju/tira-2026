// Task 6: a log with group commit. Now each append writes and syncs its own
// record, and all other threads wait for the lock: it is correct, and slow.
// Change the inside of the class as you want, but keep its public functions.
#pragma once
#include <cerrno>
#include <cstddef>
#include <cstdint>
#include <mutex>
#include <string>
#include <string_view>

#include "file.hpp"
#include "record.hpp"

namespace w39 {

// A log for many threads, with the records of record.hpp.
//
// * append(payload) adds one record to the end of the log, and returns when the
//   record is durable: when a crash can not take it away any more. It returns the
//   place in the file directly after the record.
// * While one thread writes and syncs, the records of the other threads collect.
//   The next thread writes all of them with one call of pwrite (or a few, if the
//   file writes less than it was asked to), and syncs once.
// * The records of one thread are in the file in the sequence of its calls.
// * If a write or a sync fails, each append whose record is not durable throws
//   std::system_error (throw_error). After that, the log is broken, and each later
//   append throws too. A second call of fdatasync does not help: the kernel can
//   forget the pages that it could not write, and then it reports a success for data
//   that is lost. -EINTR is not a failure.
// * The file ends at `end` before the first record. No append runs when the log is
//   destroyed.
class GroupCommitLog {
public:
    explicit GroupCommitLog(File& file, std::uint64_t end = 0) : file_(file), end_(end) {}
    GroupCommitLog(const GroupCommitLog&) = delete;
    GroupCommitLog& operator=(const GroupCommitLog&) = delete;

    std::uint64_t append(std::string_view payload) {
        const std::lock_guard lock(lock_);
        if (error_ != 0) throw_error(error_, "GroupCommitLog: the log is broken");
        std::string record;
        append_record(record, payload);
        for (std::size_t done = 0; done < record.size();) {
            const std::int64_t n =
                file_.pwrite(reinterpret_cast<const std::byte*>(record.data()) + done, record.size() - done, end_ + done);
            if (n < 0 && n != -EINTR) throw_error(error_ = n, "GroupCommitLog: pwrite");
            if (n > 0) done += static_cast<std::size_t>(n);
        }
        std::int64_t r = 0;
        do r = file_.fdatasync();
        while (r == -EINTR);
        if (r < 0) throw_error(error_ = r, "GroupCommitLog: fdatasync");
        end_ += record.size();
        return end_;
    }

private:
    File& file_;
    std::mutex lock_;
    std::uint64_t end_;
    std::int64_t error_ = 0;  // the first failure
};

}  // namespace w39
