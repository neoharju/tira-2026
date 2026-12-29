.intel_syntax noprefix
.text

// Task 4: Prefetch-choreographed AVX2 6x16 FP32 BLIS microkernel.
// Signature:
//   void w51_ukernel_avx2_6x16_prefetch(size_t kc,           // rdi
//                                       const float* Ap,     // rsi
//                                       const float* Bp,     // rdx
//                                       float* C,            // rcx
//                                       size_t ldc,          // r8  (floats)
//                                       int accumulate,      // r9d
//                                       const float* Ap_next);// [rsp + 8]
//
// Prefetch plan:
//   - Prologue: prefetcht0 all 6 output rows of C so they arrive in L1d before
//               the epilogue store-back (hiding L3/DRAM RFO latency).
//   - K-loop:   prefetcht0 ahead in Bp (+512B, +576B) and Ap (+384B) into L1d,
//               plus prefetcht1 for the next micro-panel Ap_next into L2.

.macro PF_6X16_KSTEP a_off, b_off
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
.globl w51_ukernel_avx2_6x16_prefetch
.type w51_ukernel_avx2_6x16_prefetch, @function
w51_ukernel_avx2_6x16_prefetch:
    .cfi_startproc
    mov  r11, [rsp + 8]         // 7th arg: Ap_next (may be NULL)
    shl  r8, 2                  // r8 = ldc in bytes

    // Prefetch all 6 rows of C into L1d (exclusive-intent) early so RFO
    // completes during the K-loop instead of stalling the store epilogue.
    mov  rax, rcx
    prefetcht0 [rax]
    add  rax, r8
    prefetcht0 [rax]
    add  rax, r8
    prefetcht0 [rax]
    add  rax, r8
    prefetcht0 [rax]
    add  rax, r8
    prefetcht0 [rax]
    add  rax, r8
    prefetcht0 [rax]

    test r9d, r9d
    jnz  .Lpf_load_c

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
    jmp  .Lpf_dispatch

.Lpf_load_c:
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

.Lpf_dispatch:
    mov  r10, rdi
    shr  r10, 2                 // kc / 4
    jz   .Lpf_tail_check

    test r11, r11
    jz   .Lpf_loop4_no_next

.p2align 5
.Lpf_loop4_with_next:
    prefetcht0 [rdx + 512]
    prefetcht1 [r11]
    PF_6X16_KSTEP 0,  0
    prefetcht0 [rdx + 576]
    PF_6X16_KSTEP 24, 64
    prefetcht0 [rsi + 384]
    PF_6X16_KSTEP 48, 128
    prefetcht1 [r11 + 64]
    PF_6X16_KSTEP 72, 192
    add  rsi, 96
    add  rdx, 256
    add  r11, 96
    dec  r10
    jnz  .Lpf_loop4_with_next
    jmp  .Lpf_tail_check

.p2align 5
.Lpf_loop4_no_next:
    prefetcht0 [rdx + 512]
    PF_6X16_KSTEP 0,  0
    prefetcht0 [rdx + 576]
    PF_6X16_KSTEP 24, 64
    prefetcht0 [rsi + 384]
    PF_6X16_KSTEP 48, 128
    PF_6X16_KSTEP 72, 192
    add  rsi, 96
    add  rdx, 256
    dec  r10
    jnz  .Lpf_loop4_no_next

.Lpf_tail_check:
    and  rdi, 3
    jz   .Lpf_store_c

.p2align 4
.Lpf_loop1:
    PF_6X16_KSTEP 0, 0
    add  rsi, 24
    add  rdx, 64
    dec  rdi
    jnz  .Lpf_loop1

.Lpf_store_c:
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
.size w51_ukernel_avx2_6x16_prefetch, .-w51_ukernel_avx2_6x16_prefetch

.section .note.GNU-stack,"",@progbits
