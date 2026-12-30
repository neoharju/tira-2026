.intel_syntax noprefix

.section .rodata
.p2align 4
.Lq4v_0f:
    .byte 0x0F
.p2align 2
.Lq4v_one16:
    .word 1
.p2align 2
.Lq4v_eight_f32:
    .long 0x41000000            // 8.0f

.text

// Task 6 (AVX2): llama.cpp-style Q4_0 x Q8_0 dot product using vpmaddubsw.
// BlockQ4 = { float scale (0); uint8_t qs[16] (4) } -> stride 20 bytes
// BlockQ8 = { float scale (0); int32_t sum_q (4); int8_t qs[32] (8) } -> stride 48 bytes
// Identity: sum((u_i - 8) * q_i) = sum(u_i * q_i) - 8 * sum_q.
// Max pair product |u*q| <= 15*127 = 1905 => pairwise sum <= 3810 << 32767 (0 overflow!).
// Zero horizontal reductions inside the loop: accumulates 8 FP32 lanes in ymm0.
// Signature:
//   float w51_q4_dot_avx2(const BlockQ4* w, // rdi
//                         const BlockQ8* x, // rsi
//                         size_t nb);       // rdx
.p2align 5
.globl w51_q4_dot_avx2
.type w51_q4_dot_avx2, @function
w51_q4_dot_avx2:
    .cfi_startproc
    vxorps       ymm0, ymm0, ymm0               // 8-lane FP32 dot accumulator
    vxorps       xmm1, xmm1, xmm1               // scalar sum(d_w * d_x * sum_q)
    test         rdx, rdx
    jz           .Lq4d_done

    vpbroadcastb ymm15, byte ptr [rip + .Lq4v_0f]
    vpbroadcastw ymm14, word ptr [rip + .Lq4v_one16]

.p2align 5
.Lq4d_loop:
    vmovdqu      xmm2, xmmword ptr [rdi + 4]    // 16 packed bytes = 32 nibbles
    vpsrlw       xmm3, xmm2, 4
    vinserti128  ymm2, ymm2, xmm3, 1            // lo=low nibbles, hi=high nibbles
    vpand        ymm2, ymm2, ymm15              // 32 unsigned bytes u in [0..15]

    vpmaddubsw   ymm2, ymm2, ymmword ptr [rsi + 8] // u * q -> 16 int16
    vpmaddwd     ymm2, ymm2, ymm14              // 16 int16 -> 8 int32
    vcvtdq2ps    ymm2, ymm2                     // 8 int32 -> 8 FP32

    vmovss       xmm4, dword ptr [rdi]          // d_w
    vmulss       xmm4, xmm4, dword ptr [rsi]    // d = d_w * d_x
    vcvtsi2ss    xmm5, xmm5, dword ptr [rsi + 4]// float(sum_q)
    vfmadd231ss  xmm1, xmm4, xmm5               // acc_bias += d * sum_q

    vbroadcastss ymm4, xmm4
    vfmadd231ps  ymm0, ymm2, ymm4               // ymm0 += d * partial_dots

    add  rdi, 20
    add  rsi, 48
    dec  rdx
    jnz  .Lq4d_loop

    // Horizontal reduce ymm0 -> xmm0
    vextractf128 xmm2, ymm0, 1
    vaddps       xmm0, xmm0, xmm2
    vmovshdup    xmm2, xmm0
    vaddps       xmm0, xmm0, xmm2
    vmovhlps     xmm2, xmm2, xmm0
    vaddss       xmm0, xmm0, xmm2
    vfnmadd231ss xmm0, xmm1, dword ptr [rip + .Lq4v_eight_f32] // xmm0 -= 8 * acc_bias

.Lq4d_done:
    vzeroupper
    ret
    .cfi_endproc
.size w51_q4_dot_avx2, .-w51_q4_dot_avx2

// Task 6 (AVX2 4-row GEMV): processes 4 rows of W simultaneously against one
// activation vector x (4x register reuse of BlockQ8 x and 4 independent chains).
// Folds `-8 * sum_q` directly into lane 0 of the int32 partial dot BEFORE
// vcvtdq2ps, eliminating all 4 bias accumulators, scalar FP conversions, and
// catastrophic cancellation across blocks!
// Signature:
//   void w51_q4_gemv4_avx2(const BlockQ4* w0, // rdi
//                          const BlockQ4* w1, // rsi
//                          const BlockQ4* w2, // rdx
//                          const BlockQ4* w3, // rcx
//                          const BlockQ8* x,  // r8
//                          size_t nb,         // r9
//                          float* out4);      // [rsp + 8]
.macro Q4_ROW_ACC w_ptr, w_off, y_acc, t0, t1
    vmovdqu      xmm\t0, xmmword ptr [\w_ptr + \w_off + 4]
    vpsrlw       xmm\t1, xmm\t0, 4
    vinserti128  ymm\t0, ymm\t0, xmm\t1, 1
    vpand        ymm\t0, ymm\t0, ymm15
    vpmaddubsw   ymm\t0, ymm\t0, ymm12          // reuse loaded x.qs in ymm12!
    vpmaddwd     ymm\t0, ymm\t0, ymm14          // 8 int32 partial sums
    vpsubd       ymm\t0, ymm\t0, ymm9           // lane 0 -= 8 * sum_q (exact!)
    vcvtdq2ps    ymm\t0, ymm\t0
    vbroadcastss ymm\t1, dword ptr [\w_ptr + \w_off]
    vmulps       ymm\t1, ymm\t1, ymm13          // d = d_w * d_x
    vfmadd231ps  \y_acc, ymm\t0, ymm\t1
.endm

.macro Q4_HSUM_STORE y_acc, x_acc, out_ptr, disp
    vextractf128 xmm10, \y_acc, 1
    vaddps       xmm11, \x_acc, xmm10
    vmovshdup    xmm10, xmm11
    vaddps       xmm11, xmm11, xmm10
    vmovhlps     xmm10, xmm10, xmm11
    vaddss       xmm11, xmm11, xmm10
    vmovss       dword ptr [\out_ptr + \disp], xmm11
.endm

.p2align 5
.globl w51_q4_gemv4_avx2
.type w51_q4_gemv4_avx2, @function
w51_q4_gemv4_avx2:
    .cfi_startproc
    mov  rax, [rsp + 8]                         // out4
    vxorps ymm0, ymm0, ymm0                     // row 0..3 vector accs
    vxorps ymm1, ymm1, ymm1
    vxorps ymm2, ymm2, ymm2
    vxorps ymm3, ymm3, ymm3

    test r9, r9
    jz   .Lq4g_store

    vpbroadcastb ymm15, byte ptr [rip + .Lq4v_0f]
    vpbroadcastw ymm14, word ptr [rip + .Lq4v_one16]

    // 2x-unrolled block loop with independent scratch pairs (ymm4/5, ymm6/7, ymm8/10, ymm11/5)
    mov  r10, r9
    shr  r10, 1
    jz   .Lq4g_tail

.p2align 5
.Lq4g_loop2:
    vmovdqu      ymm12, ymmword ptr [r8 + 8]    // block 0: x[b].qs loaded ONCE for 4 rows!
    vbroadcastss ymm13, dword ptr [r8]          // block 0: x[b].scale broadcast on Port 2/3
    vmovd        xmm9,  dword ptr [r8 + 4]      // lane 0 = sum_q, lanes 1..7 = 0!
    vpslld       xmm9,  xmm9, 3                 // lane 0 = 8 * sum_q (zero-extends ymm9!)
    Q4_ROW_ACC rdi, 0, ymm0, 4, 5
    Q4_ROW_ACC rsi, 0, ymm1, 6, 7
    Q4_ROW_ACC rdx, 0, ymm2, 8, 10
    Q4_ROW_ACC rcx, 0, ymm3, 11, 5

    vmovdqu      ymm12, ymmword ptr [r8 + 56]   // block 1: x[b+1].qs loaded ONCE for 4 rows!
    vbroadcastss ymm13, dword ptr [r8 + 48]
    vmovd        xmm9,  dword ptr [r8 + 52]
    vpslld       xmm9,  xmm9, 3
    Q4_ROW_ACC rdi, 20, ymm0, 4, 5
    Q4_ROW_ACC rsi, 20, ymm1, 6, 7
    Q4_ROW_ACC rdx, 20, ymm2, 8, 10
    Q4_ROW_ACC rcx, 20, ymm3, 11, 5

    add  rdi, 40
    add  rsi, 40
    add  rdx, 40
    add  rcx, 40
    add  r8,  96
    dec  r10
    jnz  .Lq4g_loop2

.Lq4g_tail:
    test r9, 1
    jz   .Lq4g_store
    vmovdqu      ymm12, ymmword ptr [r8 + 8]
    vbroadcastss ymm13, dword ptr [r8]
    vmovd        xmm9,  dword ptr [r8 + 4]
    vpslld       xmm9,  xmm9, 3
    Q4_ROW_ACC rdi, 0, ymm0, 4, 5
    Q4_ROW_ACC rsi, 0, ymm1, 6, 7
    Q4_ROW_ACC rdx, 0, ymm2, 8, 10
    Q4_ROW_ACC rcx, 0, ymm3, 11, 5

.Lq4g_store:
    Q4_HSUM_STORE ymm0, xmm0, rax, 0
    Q4_HSUM_STORE ymm1, xmm1, rax, 4
    Q4_HSUM_STORE ymm2, xmm2, rax, 8
    Q4_HSUM_STORE ymm3, xmm3, rax, 12
    vzeroupper
    ret
    .cfi_endproc
.size w51_q4_gemv4_avx2, .-w51_q4_gemv4_avx2

// Task 6 (AVX-512 VNNI, runtime-gated): uses hardware vpdpbusd on 512-bit ZMM
// registers (processing 2 Q4 blocks = 64 weights per vpdpbusd instruction!).
// Signature:
//   float w51_q4_dot_vnni(const BlockQ4* w, // rdi
//                         const BlockQ8* x, // rsi
//                         size_t nb);       // rdx
.p2align 5
.globl w51_q4_dot_vnni
.type w51_q4_dot_vnni, @function
w51_q4_dot_vnni:
    .cfi_startproc
    vxorps       zmm0, zmm0, zmm0               // 16-lane FP32 dot acc
    vxorps       xmm1, xmm1, xmm1               // scalar sum(d_w * d_x * sum_q)
    test         rdx, rdx
    jz           .Lvnni_done

    vpbroadcastb zmm15, byte ptr [rip + .Lq4v_0f]

    cmp  rdx, 2
    jb   .Lvnni_tail_check

.p2align 5
.Lvnni_loop2:
    // Pack 2 blocks (64 unsigned 4-bit nibbles) into zmm2:
    //   lanes 0..31  = block 0 [lo0..15, hi0..15]
    //   lanes 32..63 = block 1 [lo0..15, hi0..15]
    vmovdqu      xmm2, xmmword ptr [rdi + 4]
    vpsrlw       xmm3, xmm2, 4
    vinserti128  ymm2, ymm2, xmm3, 1

    vmovdqu      xmm4, xmmword ptr [rdi + 24]
    vpsrlw       xmm5, xmm4, 4
    vinserti128  ymm4, ymm4, xmm5, 1
    vinserti64x4 zmm2, zmm2, ymm4, 1
    vpandd       zmm2, zmm2, zmm15

    // Load 2 x 32 signed int8 activations into zmm3
    vmovdqu      ymm3, ymmword ptr [rsi + 8]
    vinserti64x4 zmm3, zmm3, ymmword ptr [rsi + 56], 1

    // Single AVX-512 VNNI instruction: 64 unsigned x signed MACs -> 16 int32!
    vpxord       zmm6, zmm6, zmm6
    vpdpbusd     zmm6, zmm2, zmm3
    vcvtdq2ps    zmm6, zmm6

    // Per-block scales: low 8 floats = d0, high 8 floats = d1
    vmovss       xmm7, dword ptr [rdi]
    vmulss       xmm7, xmm7, dword ptr [rsi]
    vcvtsi2ss    xmm8, xmm8, dword ptr [rsi + 4]
    vfmadd231ss  xmm1, xmm7, xmm8
    vbroadcastss ymm7, xmm7

    vmovss       xmm9, dword ptr [rdi + 20]
    vmulss       xmm9, xmm9, dword ptr [rsi + 48]
    vcvtsi2ss    xmm8, xmm8, dword ptr [rsi + 52]
    vfmadd231ss  xmm1, xmm9, xmm8
    vbroadcastss ymm9, xmm9

    vinsertf64x4 zmm7, zmm7, ymm9, 1
    vfmadd231ps  zmm0, zmm6, zmm7

    add  rdi, 40
    add  rsi, 96
    sub  rdx, 2
    cmp  rdx, 2
    jae  .Lvnni_loop2

.Lvnni_tail_check:
    test rdx, rdx
    jz   .Lvnni_reduce

    // Single trailing block via 256-bit vpdpbusd (AVX512VL + AVX512VNNI)
    vmovdqu      xmm2, xmmword ptr [rdi + 4]
    vpsrlw       xmm3, xmm2, 4
    vinserti128  ymm2, ymm2, xmm3, 1
    vpand        ymm2, ymm2, ymm15
    vpxor        ymm6, ymm6, ymm6
    vpdpbusd     ymm6, ymm2, ymmword ptr [rsi + 8]
    vcvtdq2ps    ymm6, ymm6
    vmovss       xmm7, dword ptr [rdi]
    vmulss       xmm7, xmm7, dword ptr [rsi]
    vcvtsi2ss    xmm8, xmm8, dword ptr [rsi + 4]
    vfmadd231ss  xmm1, xmm7, xmm8
    vbroadcastss ymm7, xmm7
    vfmadd231ps  ymm0, ymm6, ymm7

.Lvnni_reduce:
    vextractf64x4 ymm2, zmm0, 1
    vaddps        ymm0, ymm0, ymm2
    vextractf128  xmm2, ymm0, 1
    vaddps        xmm0, xmm0, xmm2
    vmovshdup     xmm2, xmm0
    vaddps        xmm0, xmm0, xmm2
    vmovhlps      xmm2, xmm2, xmm0
    vaddss        xmm0, xmm0, xmm2
    vfnmadd231ss  xmm0, xmm1, dword ptr [rip + .Lq4v_eight_f32]

.Lvnni_done:
    vzeroupper
    ret
    .cfi_endproc
.size w51_q4_dot_vnni, .-w51_q4_dot_vnni

.section .note.GNU-stack,"",@progbits
