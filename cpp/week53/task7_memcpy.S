.intel_syntax noprefix
.text

// void* w53_memcpy_asm(void* dst, const void* src, size_t n)
//   rdi = dst, rsi = src, rdx = n -> rax = original dst
//
// Hand-tuned overlapping branchless small copies (1..128 B), aligned 128 B/iter AVX2
// loop for medium copies, and non-temporal vmovntdq + sfence path for >= 256 KiB.
.p2align 5
.globl w53_memcpy_asm
.type w53_memcpy_asm, @function
w53_memcpy_asm:
    mov     rax, rdi                  // return value = dst

    cmp     rdx, 32
    ja      .Lmc_gt32

    // 16..32 bytes: two overlapping XMM loads before stores
    cmp     rdx, 16
    jae     .Lmc_16_32

    // 8..15 bytes: two overlapping 64-bit loads before stores
    cmp     rdx, 8
    jae     .Lmc_8_15

    // 4..7 bytes
    cmp     rdx, 4
    jae     .Lmc_4_7

    // 2..3 bytes
    cmp     rdx, 2
    jae     .Lmc_2_3

    // 0..1 bytes
    test    rdx, rdx
    jz      .Lmc_ret
    movzx   ecx, byte ptr [rsi]
    mov     byte ptr [rdi], cl
.Lmc_ret:
    ret

.Lmc_2_3:
    movzx   ecx, word ptr [rsi]
    movzx   r8d, word ptr [rsi + rdx - 2]
    mov     word ptr [rdi], cx
    mov     word ptr [rdi + rdx - 2], r8w
    ret

.Lmc_4_7:
    mov     ecx, dword ptr [rsi]
    mov     r8d, dword ptr [rsi + rdx - 4]
    mov     dword ptr [rdi], ecx
    mov     dword ptr [rdi + rdx - 4], r8d
    ret

.Lmc_8_15:
    mov     rcx, qword ptr [rsi]
    mov     r8,  qword ptr [rsi + rdx - 8]
    mov     qword ptr [rdi], rcx
    mov     qword ptr [rdi + rdx - 8], r8
    ret

.Lmc_16_32:
    vmovdqu xmm0, xmmword ptr [rsi]
    vmovdqu xmm1, xmmword ptr [rsi + rdx - 16]
    vmovdqu xmmword ptr [rdi], xmm0
    vmovdqu xmmword ptr [rdi + rdx - 16], xmm1
    ret

.Lmc_gt32:
    // 33..64 bytes: two overlapping YMM loads/stores
    cmp     rdx, 64
    ja      .Lmc_gt64
    vmovdqu ymm0, ymmword ptr [rsi]
    vmovdqu ymm1, ymmword ptr [rsi + rdx - 32]
    vmovdqu ymmword ptr [rdi], ymm0
    vmovdqu ymmword ptr [rdi + rdx - 32], ymm1
    vzeroupper
    ret

.Lmc_gt64:
    // 65..128 bytes: four overlapping YMM loads/stores
    cmp     rdx, 128
    ja      .Lmc_gt128
    vmovdqu ymm0, ymmword ptr [rsi]
    vmovdqu ymm1, ymmword ptr [rsi + 32]
    vmovdqu ymm2, ymmword ptr [rsi + rdx - 64]
    vmovdqu ymm3, ymmword ptr [rsi + rdx - 32]
    vmovdqu ymmword ptr [rdi], ymm0
    vmovdqu ymmword ptr [rdi + 32], ymm1
    vmovdqu ymmword ptr [rdi + rdx - 64], ymm2
    vmovdqu ymmword ptr [rdi + rdx - 32], ymm3
    vzeroupper
    ret

.Lmc_gt128:
    // Save final 128-byte tail pointers (always valid since n > 128)
    lea     r10, [rsi + rdx - 128]    // src_tail128
    lea     r11, [rdi + rdx - 128]    // dst_tail128
    lea     r9,  [rdi + rdx]          // dst_end

    // Copy unaligned head 32 bytes, then advance dst to next 32-byte aligned address
    vmovdqu ymm0, ymmword ptr [rsi]
    vmovdqu ymmword ptr [rdi], ymm0

    mov     rcx, rdi
    and     rcx, 31
    mov     r8d, 32
    sub     r8, rcx                   // advance = 32 - (dst & 31) in [1..32]
    add     rdi, r8
    add     rsi, r8

    // Choose non-temporal streaming path for >= 256 KiB
    cmp     rdx, 262144
    jae     .Lmc_nt_check

    // Medium path: aligned 128B/iter temporal AVX2 stores while rdi + 128 <= dst_end
    lea     rcx, [rdi + 128]
    cmp     rcx, r9
    ja      .Lmc_finish_tail128

.p2align 5
.Lmc_loop128:
    vmovdqu ymm0, ymmword ptr [rsi]
    vmovdqu ymm1, ymmword ptr [rsi + 32]
    vmovdqu ymm2, ymmword ptr [rsi + 64]
    vmovdqu ymm3, ymmword ptr [rsi + 96]
    vmovdqa ymmword ptr [rdi],      ymm0
    vmovdqa ymmword ptr [rdi + 32], ymm1
    vmovdqa ymmword ptr [rdi + 64], ymm2
    vmovdqa ymmword ptr [rdi + 96], ymm3
    add     rsi, 128
    add     rdi, 128
    lea     rcx, [rdi + 128]
    cmp     rcx, r9
    jbe     .Lmc_loop128

.Lmc_finish_tail128:
    vmovdqu ymm0, ymmword ptr [r10]
    vmovdqu ymm1, ymmword ptr [r10 + 32]
    vmovdqu ymm2, ymmword ptr [r10 + 64]
    vmovdqu ymm3, ymmword ptr [r10 + 96]
    vmovdqu ymmword ptr [r11],      ymm0
    vmovdqu ymmword ptr [r11 + 32], ymm1
    vmovdqu ymmword ptr [r11 + 64], ymm2
    vmovdqu ymmword ptr [r11 + 96], ymm3
    vzeroupper
    ret

.Lmc_nt_check:
    lea     rcx, [rdi + 128]
    cmp     rcx, r9
    ja      .Lmc_finish_tail128

.p2align 5
.Lmc_nt_loop128:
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
    lea     rcx, [rdi + 128]
    cmp     rcx, r9
    jbe     .Lmc_nt_loop128

    sfence
    jmp     .Lmc_finish_tail128
.size w53_memcpy_asm, .-w53_memcpy_asm

.section .note.GNU-stack,"",@progbits
