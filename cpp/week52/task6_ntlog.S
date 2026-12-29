.intel_syntax noprefix
.text

// void w52_ntlog_write_64b_asm(void* dst, const void* src, size_t count)
//   rdi = 64-byte-aligned destination audit buffer
//   rsi = source array of 64-byte AuditRecords
//   rdx = number of 64-byte records
//
// Streams 64-byte audit records via AVX2 non-temporal stores (vmovntdq) through
// Write-Combining buffers, avoiding Read-For-Ownership (RFO) and L1d/L2 pollution.
.p2align 5
.globl w52_ntlog_write_64b_asm
.type w52_ntlog_write_64b_asm, @function
w52_ntlog_write_64b_asm:
    test    rdx, rdx
    jz      .Ldone

    // Unroll 2 records (128 bytes) per iteration when possible
    cmp     rdx, 2
    jb      .Ltail

.p2align 5
.Lloop2:
    vmovdqu ymm0, ymmword ptr [rsi]
    vmovdqu ymm1, ymmword ptr [rsi + 32]
    vmovdqu ymm2, ymmword ptr [rsi + 64]
    vmovdqu ymm3, ymmword ptr [rsi + 96]
    vmovntdq ymmword ptr [rdi],      ymm0
    vmovntdq ymmword ptr [rdi + 32], ymm1
    vmovntdq ymmword ptr [rdi + 64], ymm2
    vmovntdq ymmword ptr [rdi + 96], ymm3
    add     rsi, 128
    add     rdi, 128
    sub     rdx, 2
    cmp     rdx, 2
    jae     .Lloop2

.Ltail:
    test    rdx, rdx
    jz      .Lfence
    vmovdqu ymm0, ymmword ptr [rsi]
    vmovdqu ymm1, ymmword ptr [rsi + 32]
    vmovntdq ymmword ptr [rdi],      ymm0
    vmovntdq ymmword ptr [rdi + 32], ymm1

.Lfence:
    sfence
    vzeroupper
.Ldone:
    ret
.size w52_ntlog_write_64b_asm, .-w52_ntlog_write_64b_asm

// void w52_ntlog_append_one_asm(void* dst64, const void* src64)
// Streams a single 64-byte aligned AuditRecord non-temporally with sfence.
.p2align 4
.globl w52_ntlog_append_one_asm
.type w52_ntlog_append_one_asm, @function
w52_ntlog_append_one_asm:
    vmovdqu ymm0, ymmword ptr [rsi]
    vmovdqu ymm1, ymmword ptr [rsi + 32]
    vmovntdq ymmword ptr [rdi],      ymm0
    vmovntdq ymmword ptr [rdi + 32], ymm1
    sfence
    vzeroupper
    ret
.size w52_ntlog_append_one_asm, .-w52_ntlog_append_one_asm

.section .note.GNU-stack,"",@progbits
