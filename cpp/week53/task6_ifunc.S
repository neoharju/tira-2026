.intel_syntax noprefix
.text

// float w53_dot_avx2_asm(const float* a, const float* b, size_t n)
//   rdi = a, rsi = b, rdx = n -> xmm0 = dot product
// 4-accumulator AVX2 + FMA loop (32 floats/iter) + 8-float tail + scalar tail.
.p2align 5
.globl w53_dot_avx2_asm
.type w53_dot_avx2_asm, @function
w53_dot_avx2_asm:
    vxorps  ymm0, ymm0, ymm0
    vxorps  ymm1, ymm1, ymm1
    vxorps  ymm2, ymm2, ymm2
    vxorps  ymm3, ymm3, ymm3

    cmp     rdx, 32
    jb      .Lavx2_tail8

.p2align 5
.Lavx2_loop32:
    vmovups ymm4, ymmword ptr [rdi]
    vmovups ymm5, ymmword ptr [rdi + 32]
    vmovups ymm6, ymmword ptr [rdi + 64]
    vmovups ymm7, ymmword ptr [rdi + 96]
    vfmadd231ps ymm0, ymm4, ymmword ptr [rsi]
    vfmadd231ps ymm1, ymm5, ymmword ptr [rsi + 32]
    vfmadd231ps ymm2, ymm6, ymmword ptr [rsi + 64]
    vfmadd231ps ymm3, ymm7, ymmword ptr [rsi + 96]
    add     rdi, 128
    add     rsi, 128
    sub     rdx, 32
    cmp     rdx, 32
    jae     .Lavx2_loop32

.Lavx2_tail8:
    cmp     rdx, 8
    jb      .Lavx2_reduce
.Lavx2_loop8:
    vmovups ymm4, ymmword ptr [rdi]
    vfmadd231ps ymm0, ymm4, ymmword ptr [rsi]
    add     rdi, 32
    add     rsi, 32
    sub     rdx, 8
    cmp     rdx, 8
    jae     .Lavx2_loop8

.Lavx2_reduce:
    vaddps  ymm0, ymm0, ymm1
    vaddps  ymm2, ymm2, ymm3
    vaddps  ymm0, ymm0, ymm2
    vextractf128 xmm1, ymm0, 1
    vaddps  xmm0, xmm0, xmm1
    vhaddps xmm0, xmm0, xmm0
    vhaddps xmm0, xmm0, xmm0

    test    rdx, rdx
    jz      .Lavx2_done
.Lavx2_scalar:
    vmovss  xmm4, dword ptr [rdi]
    vfmadd231ss xmm0, xmm4, dword ptr [rsi]
    add     rdi, 4
    add     rsi, 4
    dec     rdx
    jnz     .Lavx2_scalar

.Lavx2_done:
    vzeroupper
    ret
.size w53_dot_avx2_asm, .-w53_dot_avx2_asm

// float w53_dot_avx512_asm(const float* a, const float* b, size_t n)
//   rdi = a, rsi = b, rdx = n -> xmm0 = dot product
// 4-accumulator AVX-512F loop (64 floats/iter) + 16-float tail + scalar tail.
// Dispatched automatically via ELF STT_GNU_IFUNC only on CPUs advertising AVX-512F.
.p2align 5
.globl w53_dot_avx512_asm
.type w53_dot_avx512_asm, @function
w53_dot_avx512_asm:
    vxorps  zmm0, zmm0, zmm0
    vxorps  zmm1, zmm1, zmm1
    vxorps  zmm2, zmm2, zmm2
    vxorps  zmm3, zmm3, zmm3

    cmp     rdx, 64
    jb      .Lavx512_tail16

.p2align 5
.Lavx512_loop64:
    vmovups zmm4, zmmword ptr [rdi]
    vmovups zmm5, zmmword ptr [rdi + 64]
    vmovups zmm6, zmmword ptr [rdi + 128]
    vmovups zmm7, zmmword ptr [rdi + 192]
    vfmadd231ps zmm0, zmm4, zmmword ptr [rsi]
    vfmadd231ps zmm1, zmm5, zmmword ptr [rsi + 64]
    vfmadd231ps zmm2, zmm6, zmmword ptr [rsi + 128]
    vfmadd231ps zmm3, zmm7, zmmword ptr [rsi + 192]
    add     rdi, 256
    add     rsi, 256
    sub     rdx, 64
    cmp     rdx, 64
    jae     .Lavx512_loop64

.Lavx512_tail16:
    cmp     rdx, 16
    jb      .Lavx512_reduce
.Lavx512_loop16:
    vmovups zmm4, zmmword ptr [rdi]
    vfmadd231ps zmm0, zmm4, zmmword ptr [rsi]
    add     rdi, 64
    add     rsi, 64
    sub     rdx, 16
    cmp     rdx, 16
    jae     .Lavx512_loop16

.Lavx512_reduce:
    vaddps  zmm0, zmm0, zmm1
    vaddps  zmm2, zmm2, zmm3
    vaddps  zmm0, zmm0, zmm2
    vextractf64x4 ymm1, zmm0, 1
    vaddps  ymm0, ymm0, ymm1
    vextractf128 xmm1, ymm0, 1
    vaddps  xmm0, xmm0, xmm1
    vhaddps xmm0, xmm0, xmm0
    vhaddps xmm0, xmm0, xmm0

    test    rdx, rdx
    jz      .Lavx512_done
.Lavx512_scalar:
    vmovss  xmm4, dword ptr [rdi]
    vfmadd231ss xmm0, xmm4, dword ptr [rsi]
    add     rdi, 4
    add     rsi, 4
    dec     rdx
    jnz     .Lavx512_scalar

.Lavx512_done:
    vzeroupper
    ret
.size w53_dot_avx512_asm, .-w53_dot_avx512_asm

.section .note.GNU-stack,"",@progbits
