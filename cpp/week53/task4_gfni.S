.intel_syntax noprefix
.text

// void w53_gfni_affine_asm(const uint8_t* in, uint8_t* out, size_t n,
//                          uint64_t matrix, uint8_t xor_imm)
//   rdi = in, rsi = out, rdx = n (bytes), rcx = 8x8 GF(2) matrix, r8d = xor_imm
//
// Applies an arbitrary 8x8 GF(2) affine transform per byte in 1 cycle using
// vgf2p8affineqb (GFNI + AVX2). Caller MUST verify tira::asm_util::has_gfni().
.p2align 5
.globl w53_gfni_affine_asm
.type w53_gfni_affine_asm, @function
w53_gfni_affine_asm:
    vmovq   xmm1, rcx
    vpbroadcastq ymm1, xmm1           // 8x8 GF(2) matrix replicated across 4 qwords
    vmovd   xmm2, r8d
    vpbroadcastb ymm2, xmm2           // runtime 8-bit XOR constant

    cmp     rdx, 32
    jb      .Lgfni_tail

.p2align 5
.Lgfni_loop32:
    vmovdqu ymm0, ymmword ptr [rdi]
    vgf2p8affineqb ymm0, ymm0, ymm1, 0
    vpxor   ymm0, ymm0, ymm2
    vmovdqu ymmword ptr [rsi], ymm0
    add     rdi, 32
    add     rsi, 32
    sub     rdx, 32
    cmp     rdx, 32
    jae     .Lgfni_loop32

.Lgfni_tail:
    test    rdx, rdx
    jz      .Lgfni_done
.Lgfni_loop1:
    movzx   eax, byte ptr [rdi]
    vmovd   xmm0, eax
    vgf2p8affineqb xmm0, xmm0, xmm1, 0
    vpxor   xmm0, xmm0, xmm2
    vmovd   eax, xmm0
    mov     byte ptr [rsi], al
    inc     rdi
    inc     rsi
    dec     rdx
    jnz     .Lgfni_loop1

.Lgfni_done:
    vzeroupper
    ret
.size w53_gfni_affine_asm, .-w53_gfni_affine_asm

// void w53_gfni_bitrev_asm(const uint8_t* in, uint8_t* out, size_t n)
// Specialized 1-cycle bit-reversal using vgf2p8affineqb with 0x8040201008040201.
// Caller MUST verify tira::asm_util::has_gfni().
.p2align 5
.globl w53_gfni_bitrev_asm
.type w53_gfni_bitrev_asm, @function
w53_gfni_bitrev_asm:
    movabs  rcx, 0x8040201008040201
    xor     r8d, r8d
    jmp     w53_gfni_affine_asm
.size w53_gfni_bitrev_asm, .-w53_gfni_bitrev_asm

.section .note.GNU-stack,"",@progbits
