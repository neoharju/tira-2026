.intel_syntax noprefix
.text

// Task 3: Hand-written zero-spill AVX-512 14x32 FP32 BLIS microkernel using
// EVEX embedded broadcasts ({1to16}).
// Register map (32/32 ZMM pinned, ZERO stack spills):
//   zmm4..zmm31 : 28 accumulators (14 rows x 2 ZMM = 14 x 32 floats)
//   zmm0, zmm1  : B[k, 0..31] buffer A
//   zmm2, zmm3  : B[k+1, 0..31] double-buffer B
//   A elements  : broadcast inline via dword ptr [rsi + disp]{1to16} (0 regs!)

.macro ZMM_ZERO_PAIR lo, hi
    vpxord \lo, \lo, \lo
    vpxord \hi, \hi, \hi
.endm

.macro ZMM_LOAD_ROW lo, hi
    vmovups \lo, zmmword ptr [rax]
    vmovups \hi, zmmword ptr [rax + 64]
    add     rax, r8
.endm

.macro ZMM_STORE_ROW lo, hi
    vmovups zmmword ptr [rax],      \lo
    vmovups zmmword ptr [rax + 64], \hi
    add     rax, r8
.endm

.macro ZMM_FMA_ROW lo, hi, b0, b1, a_disp
    vfmadd231ps \lo, \b0, dword ptr [rsi + \a_disp]{1to16}
    vfmadd231ps \hi, \b1, dword ptr [rsi + \a_disp]{1to16}
.endm

.macro BLIS_14X32_KSTEP a_base, b_base, b0, b1
    vmovups \b0, zmmword ptr [rdx + \b_base]
    vmovups \b1, zmmword ptr [rdx + \b_base + 64]
    ZMM_FMA_ROW zmm4,  zmm5,  \b0, \b1, (\a_base + 0)
    ZMM_FMA_ROW zmm6,  zmm7,  \b0, \b1, (\a_base + 4)
    ZMM_FMA_ROW zmm8,  zmm9,  \b0, \b1, (\a_base + 8)
    ZMM_FMA_ROW zmm10, zmm11, \b0, \b1, (\a_base + 12)
    ZMM_FMA_ROW zmm12, zmm13, \b0, \b1, (\a_base + 16)
    ZMM_FMA_ROW zmm14, zmm15, \b0, \b1, (\a_base + 20)
    ZMM_FMA_ROW zmm16, zmm17, \b0, \b1, (\a_base + 24)
    ZMM_FMA_ROW zmm18, zmm19, \b0, \b1, (\a_base + 28)
    ZMM_FMA_ROW zmm20, zmm21, \b0, \b1, (\a_base + 32)
    ZMM_FMA_ROW zmm22, zmm23, \b0, \b1, (\a_base + 36)
    ZMM_FMA_ROW zmm24, zmm25, \b0, \b1, (\a_base + 40)
    ZMM_FMA_ROW zmm26, zmm27, \b0, \b1, (\a_base + 44)
    ZMM_FMA_ROW zmm28, zmm29, \b0, \b1, (\a_base + 48)
    ZMM_FMA_ROW zmm30, zmm31, \b0, \b1, (\a_base + 52)
.endm

.p2align 5
.globl w51_ukernel_avx512_14x32
.type w51_ukernel_avx512_14x32, @function
w51_ukernel_avx512_14x32:
    .cfi_startproc
    shl  r8, 2                  // r8 = ldc in bytes
    test r9d, r9d
    jnz  .Luk3_load_c

    ZMM_ZERO_PAIR zmm4,  zmm5
    ZMM_ZERO_PAIR zmm6,  zmm7
    ZMM_ZERO_PAIR zmm8,  zmm9
    ZMM_ZERO_PAIR zmm10, zmm11
    ZMM_ZERO_PAIR zmm12, zmm13
    ZMM_ZERO_PAIR zmm14, zmm15
    ZMM_ZERO_PAIR zmm16, zmm17
    ZMM_ZERO_PAIR zmm18, zmm19
    ZMM_ZERO_PAIR zmm20, zmm21
    ZMM_ZERO_PAIR zmm22, zmm23
    ZMM_ZERO_PAIR zmm24, zmm25
    ZMM_ZERO_PAIR zmm26, zmm27
    ZMM_ZERO_PAIR zmm28, zmm29
    ZMM_ZERO_PAIR zmm30, zmm31
    jmp  .Luk3_dispatch

.Luk3_load_c:
    mov  rax, rcx
    ZMM_LOAD_ROW zmm4,  zmm5
    ZMM_LOAD_ROW zmm6,  zmm7
    ZMM_LOAD_ROW zmm8,  zmm9
    ZMM_LOAD_ROW zmm10, zmm11
    ZMM_LOAD_ROW zmm12, zmm13
    ZMM_LOAD_ROW zmm14, zmm15
    ZMM_LOAD_ROW zmm16, zmm17
    ZMM_LOAD_ROW zmm18, zmm19
    ZMM_LOAD_ROW zmm20, zmm21
    ZMM_LOAD_ROW zmm22, zmm23
    ZMM_LOAD_ROW zmm24, zmm25
    ZMM_LOAD_ROW zmm26, zmm27
    ZMM_LOAD_ROW zmm28, zmm29
    ZMM_LOAD_ROW zmm30, zmm31

.Luk3_dispatch:
    mov  r10, rdi
    shr  r10, 2                 // kc / 4
    jz   .Luk3_tail_check

.p2align 5
.Luk3_loop4:
    BLIS_14X32_KSTEP 0,   0,   zmm0, zmm1
    BLIS_14X32_KSTEP 56,  128, zmm2, zmm3
    BLIS_14X32_KSTEP 112, 256, zmm0, zmm1
    BLIS_14X32_KSTEP 168, 384, zmm2, zmm3
    add  rsi, 224
    add  rdx, 512
    dec  r10
    jnz  .Luk3_loop4

.Luk3_tail_check:
    and  rdi, 3
    jz   .Luk3_store_c

.p2align 4
.Luk3_loop1:
    BLIS_14X32_KSTEP 0, 0, zmm0, zmm1
    add  rsi, 56
    add  rdx, 128
    dec  rdi
    jnz  .Luk3_loop1

.Luk3_store_c:
    mov  rax, rcx
    ZMM_STORE_ROW zmm4,  zmm5
    ZMM_STORE_ROW zmm6,  zmm7
    ZMM_STORE_ROW zmm8,  zmm9
    ZMM_STORE_ROW zmm10, zmm11
    ZMM_STORE_ROW zmm12, zmm13
    ZMM_STORE_ROW zmm14, zmm15
    ZMM_STORE_ROW zmm16, zmm17
    ZMM_STORE_ROW zmm18, zmm19
    ZMM_STORE_ROW zmm20, zmm21
    ZMM_STORE_ROW zmm22, zmm23
    ZMM_STORE_ROW zmm24, zmm25
    ZMM_STORE_ROW zmm26, zmm27
    ZMM_STORE_ROW zmm28, zmm29
    ZMM_STORE_ROW zmm30, zmm31
    vzeroupper
    ret
    .cfi_endproc
.size w51_ukernel_avx512_14x32, .-w51_ukernel_avx512_14x32

.section .note.GNU-stack,"",@progbits
