.intel_syntax noprefix
.text

// Task 3: Zero-spill 7x16 FP32 FMA accumulation (14 accumulators + 1 B_half +
// 1 A_bcast = 16/16 YMM pinned, ZERO stack spills inside the K-loop!).
// GCC 16.2 -O3 eagerly holds both halves of B[k] live simultaneously (14+2+1=17),
// forcing LRA to spill accumulator c[6][8..15] to [rsp - 120] on every K-step.
// Live-range splitting B into sequential halves eliminates the spill completely.
//
// Signature:
//   void w50_fma_7x16_nospill(size_t K,       // rdi
//                             const float* A, // rsi (K x 7)
//                             const float* B, // rdx (K x 16)
//                             float* C);      // rcx (7 x 16)

.macro FMA7X16_KSTEP a_off, b_off
    // Left half: B[k, 0..7] in ymm0 -> update even accumulators ymm2,4,6,8,10,12,14
    vmovups      ymm0, ymmword ptr [rdx + \b_off]
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 0]
    vfmadd231ps  ymm2,  ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 4]
    vfmadd231ps  ymm4,  ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 8]
    vfmadd231ps  ymm6,  ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 12]
    vfmadd231ps  ymm8,  ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 16]
    vfmadd231ps  ymm10, ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 20]
    vfmadd231ps  ymm12, ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 24]
    vfmadd231ps  ymm14, ymm1, ymm0

    // Right half: B[k, 8..15] reuses ymm0 -> update odd accumulators ymm3,5,7,9,11,13,15
    vmovups      ymm0, ymmword ptr [rdx + \b_off + 32]
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 0]
    vfmadd231ps  ymm3,  ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 4]
    vfmadd231ps  ymm5,  ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 8]
    vfmadd231ps  ymm7,  ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 12]
    vfmadd231ps  ymm9,  ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 16]
    vfmadd231ps  ymm11, ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 20]
    vfmadd231ps  ymm13, ymm1, ymm0
    vbroadcastss ymm1, dword ptr [rsi + \a_off + 24]
    vfmadd231ps  ymm15, ymm1, ymm0
.endm

.p2align 5
.globl w50_fma_7x16_nospill
.type w50_fma_7x16_nospill, @function
w50_fma_7x16_nospill:
    .cfi_startproc
    vxorps ymm2,  ymm2,  ymm2
    vxorps ymm3,  ymm3,  ymm3
    vxorps ymm4,  ymm4,  ymm4
    vxorps ymm5,  ymm5,  ymm5
    vxorps ymm6,  ymm6,  ymm6
    vxorps ymm7,  ymm7,  ymm7
    vxorps ymm8,  ymm8,  ymm8
    vxorps ymm9,  ymm9,  ymm9
    vxorps ymm10, ymm10, ymm10
    vxorps ymm11, ymm11, ymm11
    vxorps ymm12, ymm12, ymm12
    vxorps ymm13, ymm13, ymm13
    vxorps ymm14, ymm14, ymm14
    vxorps ymm15, ymm15, ymm15

    mov  r8, rdi
    shr  r8, 2                  // K / 4
    jz   .Lsp3_tail_check

.p2align 5
.Lsp3_loop4:
    FMA7X16_KSTEP 0,  0
    FMA7X16_KSTEP 28, 64
    FMA7X16_KSTEP 56, 128
    FMA7X16_KSTEP 84, 192
    add  rsi, 112
    add  rdx, 256
    dec  r8
    jnz  .Lsp3_loop4

.Lsp3_tail_check:
    and  rdi, 3
    jz   .Lsp3_store

.p2align 4
.Lsp3_loop1:
    FMA7X16_KSTEP 0, 0
    add  rsi, 28
    add  rdx, 64
    dec  rdi
    jnz  .Lsp3_loop1

.Lsp3_store:
    vmovups ymmword ptr [rcx + 0],   ymm2
    vmovups ymmword ptr [rcx + 32],  ymm3
    vmovups ymmword ptr [rcx + 64],  ymm4
    vmovups ymmword ptr [rcx + 96],  ymm5
    vmovups ymmword ptr [rcx + 128], ymm6
    vmovups ymmword ptr [rcx + 160], ymm7
    vmovups ymmword ptr [rcx + 192], ymm8
    vmovups ymmword ptr [rcx + 224], ymm9
    vmovups ymmword ptr [rcx + 256], ymm10
    vmovups ymmword ptr [rcx + 288], ymm11
    vmovups ymmword ptr [rcx + 320], ymm12
    vmovups ymmword ptr [rcx + 352], ymm13
    vmovups ymmword ptr [rcx + 384], ymm14
    vmovups ymmword ptr [rcx + 416], ymm15
    vzeroupper
    ret
    .cfi_endproc
.size w50_fma_7x16_nospill, .-w50_fma_7x16_nospill

.section .note.GNU-stack,"",@progbits
