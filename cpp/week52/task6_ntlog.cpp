// Task 6: C++ wrapper around the AVX2 non-temporal audit log writer.
#include "tasks.hpp"

extern "C" {
void w52_ntlog_write_64b_asm(void* dst, const void* src, std::size_t count) noexcept;
void w52_ntlog_append_one_asm(void* dst64, const void* src64) noexcept;
}

namespace w52 {

void write_audit_log_nt(std::span<const AuditRecord> records, AuditRecord* dst) {
    if (records.empty()) return;
    w52_ntlog_write_64b_asm(dst, records.data(), records.size());
}

void append_audit_record_nt(const AuditRecord& record, AuditRecord* dst_slot) {
    w52_ntlog_append_one_asm(dst_slot, &record);
}

}  // namespace w52
