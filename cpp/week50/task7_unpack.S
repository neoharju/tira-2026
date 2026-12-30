.intel_syntax noprefix

.section .rodata
.p2align 5
.Lq4_signed_lut_y:
    .byte -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7
    .byte -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7
.Lq4_mask_0f_y:
    .fill 32, 1, 0x0F
.p2align 2
.Lq4_mask_0f_d:
    .long 0x0000000F
.Lq4_magic_f32:
    .long 0x4B000000            // 2^23 = 8388608.0f
.Lq4_bias_f32:
    .long 0x4B000008            // 2^23 + 8 = 8388616.0f

.text

// Task 7 (AVX2): 4-bit LLM weight block unpacking using 256-bit vpshufb
// (decodes all 32 nibbles of a block in ONE single vpshufb ymm instruction!)
// unrolled 2 blocks (64 weights) per loop iteration.
// Signature:
//   void w50_unpack_q4_avx2(const Q4Block* blocks, // rdi (20 bytes/block)
//                           size_t nblocks,        // rsi
//                           float* out);           // rdx (32 floats/block)
.macro UNPACK_Q4_AVX2_ONE src_off, dst_off
    vbroadcastss ymm13, dword ptr [rdi + \src_off]          // scale
    vmovdqu      xmm0,  xmmword ptr [rdi + \src_off + 4]    // 16 packed bytes
    vpsrlw       xmm1,  xmm0, 4                             // high nibbles
    vinserti128  ymm0,  ymm0, xmm1, 1                       // [lo0..15 | hi0..15]
    vpand        ymm0,  ymm0, ymm14                         // 32 nibbles in [0..15]
    vpshufb      ymm0,  ymm15, ymm0                         // 32 signed int8 in [-8..+7]!

    // Low 16 weights (xmm0) -> 2 YMM FP32 vectors
    vpmovsxbd    ymm2,  xmm0
    vpsrldq      xmm3,  xmm0, 8
    vpmovsxbd    ymm3,  xmm3
    vcvtdq2ps    ymm2,  ymm2
    vcvtdq2ps    ymm3,  ymm3
    vmulps       ymm2,  ymm2, ymm13
    vmulps       ymm3,  ymm3, ymm13
    vmovups      ymmword ptr [rdx + \dst_off + 0],  ymm2
    vmovups      ymmword ptr [rdx + \dst_off + 32], ymm3

    // High 16 weights (upper 128b of ymm0) -> 2 YMM FP32 vectors
    vextracti128 xmm1,  ymm0, 1
    vpmovsxbd    ymm4,  xmm1
    vpsrldq      xmm5,  xmm1, 8
    vpmovsxbd    ymm5,  xmm5
    vcvtdq2ps    ymm4,  ymm4
    vcvtdq2ps    ymm5,  ymm5
    vmulps       ymm4,  ymm4, ymm13
    vmulps       ymm5,  ymm5, ymm13
    vmovups      ymmword ptr [rdx + \dst_off + 64], ymm4
    vmovups      ymmword ptr [rdx + \dst_off + 96], ymm5
.endm

.p2align 5
.globl w50_unpack_q4_avx2
.type w50_unpack_q4_avx2, @function
w50_unpack_q4_avx2:
    .cfi_startproc
    test rsi, rsi
    jz   .Lq4_avx2_done

    vmovdqa ymm15, ymmword ptr [rip + .Lq4_signed_lut_y]
    vmovdqa ymm14, ymmword ptr [rip + .Lq4_mask_0f_y]

    mov  rcx, rsi
    shr  rcx, 1
    jz   .Lq4_avx2_tail

.p2align 5
.Lq4_avx2_loop2:
    UNPACK_Q4_AVX2_ONE 0,  0
    UNPACK_Q4_AVX2_ONE 20, 128
    add  rdi, 40
    add  rdx, 256
    dec  rcx
    jnz  .Lq4_avx2_loop2

.Lq4_avx2_tail:
    test rsi, 1
    jz   .Lq4_avx2_done
    UNPACK_Q4_AVX2_ONE 0, 0

.Lq4_avx2_done:
    vzeroupper
    ret
    .cfi_endproc
.size w50_unpack_q4_avx2, .-w50_unpack_q4_avx2

// Task 7 (AVX-512, runtime-gated): vpternlogd (0xEA = (A & B) | C) masks each
// 4-bit nibble and injects IEEE-754 exponent 2^23 in one 1-cycle instruction!
.p2align 5
.globl w50_unpack_q4_avx512
.type w50_unpack_q4_avx512, @function
w50_unpack_q4_avx512:
    .cfi_startproc
    test rsi, rsi
    jz   .Lq4_avx512_done

    vpbroadcastd zmm14, dword ptr [rip + .Lq4_mask_0f_d]
    vpbroadcastd zmm15, dword ptr [rip + .Lq4_magic_f32]
    vpbroadcastd zmm13, dword ptr [rip + .Lq4_bias_f32]

.p2align 5
.Lq4_avx512_loop:
    vbroadcastss zmm12, dword ptr [rdi]
    vpmovzxbd    zmm0,  xmmword ptr [rdi + 4]
    vpsrld       zmm1,  zmm0, 4

    vpternlogd   zmm0,  zmm14, zmm15, 0xEA
    vpternlogd   zmm1,  zmm14, zmm15, 0xEA

    vsubps       zmm0,  zmm0,  zmm13
    vsubps       zmm1,  zmm1,  zmm13
    vmulps       zmm0,  zmm0,  zmm12
    vmulps       zmm1,  zmm1,  zmm12

    vmovups      zmmword ptr [rdx],      zmm0
    vmovups      zmmword ptr [rdx + 64], zmm1

    add rdi, 20
    add rdx, 128
    dec rsi
    jnz .Lq4_avx512_loop

.Lq4_avx512_done:
    vzeroupper
    ret
    .cfi_endproc
.size w50_unpack_q4_avx512, .-w50_unpack_q4_avx512

.section .note.GNU-stack,"",@progbits
