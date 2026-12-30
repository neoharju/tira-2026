.intel_syntax noprefix
.text

// Task 2: Hand-written zero-spill AVX2 6x16 FP32 BLIS microkernel.
// Register map (16/16 YMM pinned, ZERO stack spills inside the K-loop):
//   ymm4,  ymm5  : C[0, 0..7],  C[0, 8..15]
//   ymm6,  ymm7  : C[1, 0..7],  C[1, 8..15]
//   ymm8,  ymm9  : C[2, 0..7],  C[2, 8..15]
//   ymm10, ymm11 : C[3, 0..7],  C[3, 8..15]
//   ymm12, ymm13 : C[4, 0..7],  C[4, 8..15]
//   ymm14, ymm15 : C[5, 0..7],  C[5, 8..15]
//   ymm0,  ymm1  : B[k, 0..7],  B[k, 8..15] (1 full 64B cache line per k)
//   ymm2,  ymm3  : alternating A[k, r] broadcasts hiding load latency
//
// Signature:
//   void w51_ukernel_avx2_6x16(size_t kc,       // rdi
//                              const float* Ap, // rsi (6 * kc)
//                              const float* Bp, // rdx (kc * 16)
//                              float* C,        // rcx
//                              size_t ldc,      // r8  (floats)
//                              int accumulate); // r9d

.macro BLIS_6X16_KSTEP a_off, b_off
    vmovups      ymm0, ymmword ptr [rdx + \b_off]
    vmovups      ymm1, ymmword ptr [rdx + \b_off + 32]
    vbroadcastss ymm2, dword ptr [rsi + \a_off]
    vbroadcastss ymm3, dword ptr [rsi + \a_off + 4]
    vfmadd231ps  ymm4,  ymm2, ymm0
    vfmadd231ps  ymm5,  ymm2, ymm1
    vbroadcastss ymm2, dword ptr [rsi + \a_off + 8]
    vfmadd231ps  ymm6,  ymm3, ymm0
    vfmadd231ps  ymm7,  ymm3, ymm1
    vbroadcastss ymm3, dword ptr [rsi + \a_off + 12]
    vfmadd231ps  ymm8,  ymm2, ymm0
    vfmadd231ps  ymm9,  ymm2, ymm1
    vbroadcastss ymm2, dword ptr [rsi + \a_off + 16]
    vfmadd231ps  ymm10, ymm3, ymm0
    vfmadd231ps  ymm11, ymm3, ymm1
    vbroadcastss ymm3, dword ptr [rsi + \a_off + 20]
    vfmadd231ps  ymm12, ymm2, ymm0
    vfmadd231ps  ymm13, ymm2, ymm1
    vfmadd231ps  ymm14, ymm3, ymm0
    vfmadd231ps  ymm15, ymm3, ymm1
.endm

.p2align 5
.globl w51_ukernel_avx2_6x16
.type w51_ukernel_avx2_6x16, @function
w51_ukernel_avx2_6x16:
    .cfi_startproc
    shl  r8, 2                  // r8 = ldc in bytes

    test r9d, r9d
    jnz  .Luk2_load_c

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
    jmp  .Luk2_k_dispatch

.Luk2_load_c:
    mov  rax, rcx
    vmovups ymm4,  ymmword ptr [rax]
    vmovups ymm5,  ymmword ptr [rax + 32]
    add  rax, r8
    vmovups ymm6,  ymmword ptr [rax]
    vmovups ymm7,  ymmword ptr [rax + 32]
    add  rax, r8
    vmovups ymm8,  ymmword ptr [rax]
    vmovups ymm9,  ymmword ptr [rax + 32]
    add  rax, r8
    vmovups ymm10, ymmword ptr [rax]
    vmovups ymm11, ymmword ptr [rax + 32]
    add  rax, r8
    vmovups ymm12, ymmword ptr [rax]
    vmovups ymm13, ymmword ptr [rax + 32]
    add  rax, r8
    vmovups ymm14, ymmword ptr [rax]
    vmovups ymm15, ymmword ptr [rax + 32]

.Luk2_k_dispatch:
    mov  r10, rdi
    shr  r10, 2                 // r10 = kc / 4
    jz   .Luk2_tail_check

.p2align 5
.Luk2_loop4:
    BLIS_6X16_KSTEP 0,  0
    BLIS_6X16_KSTEP 24, 64
    BLIS_6X16_KSTEP 48, 128
    BLIS_6X16_KSTEP 72, 192
    add  rsi, 96
    add  rdx, 256
    dec  r10
    jnz  .Luk2_loop4

.Luk2_tail_check:
    and  rdi, 3
    jz   .Luk2_store_c

.p2align 4
.Luk2_loop1:
    BLIS_6X16_KSTEP 0, 0
    add  rsi, 24
    add  rdx, 64
    dec  rdi
    jnz  .Luk2_loop1

.Luk2_store_c:
    mov  rax, rcx
    vmovups ymmword ptr [rax],      ymm4
    vmovups ymmword ptr [rax + 32], ymm5
    add  rax, r8
    vmovups ymmword ptr [rax],      ymm6
    vmovups ymmword ptr [rax + 32], ymm7
    add  rax, r8
    vmovups ymmword ptr [rax],      ymm8
    vmovups ymmword ptr [rax + 32], ymm9
    add  rax, r8
    vmovups ymmword ptr [rax],      ymm10
    vmovups ymmword ptr [rax + 32], ymm11
    add  rax, r8
    vmovups ymmword ptr [rax],      ymm12
    vmovups ymmword ptr [rax + 32], ymm13
    add  rax, r8
    vmovups ymmword ptr [rax],      ymm14
    vmovups ymmword ptr [rax + 32], ymm15
    vzeroupper
    ret
    .cfi_endproc
.size w51_ukernel_avx2_6x16, .-w51_ukernel_avx2_6x16

.section .note.GNU-stack,"",@progbits
