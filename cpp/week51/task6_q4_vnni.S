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
// Signature:
//   void w51_q4_gemv4_avx2(const BlockQ4* w0, // rdi
//                          const BlockQ4* w1, // rsi
//                          const BlockQ4* w2, // rdx
//                          const BlockQ4* w3, // rcx
//                          const BlockQ8* x,  // r8
//                          size_t nb,         // r9
//                          float* out4);      // [rsp + 8]
.macro Q4_ROW_ACC w_ptr, y_acc, x_bias
    vmovdqu      xmm10, xmmword ptr [\w_ptr + 4]
    vpsrlw       xmm11, xmm10, 4
    vinserti128  ymm10, ymm10, xmm11, 1
    vpand        ymm10, ymm10, ymm15
    vpmaddubsw   ymm10, ymm10, ymm12            // reuse loaded x.qs in ymm12!
    vpmaddwd     ymm10, ymm10, ymm14
    vcvtdq2ps    ymm10, ymm10
    vmovss       xmm11, dword ptr [\w_ptr]
    vmulss       xmm11, xmm11, xmm13            // reuse loaded x.scale in xmm13!
    vfmadd231ss  \x_bias, xmm11, xmm9           // reuse float(sum_q) in xmm9!
    vbroadcastss ymm11, xmm11
    vfmadd231ps  \y_acc, ymm10, ymm11
.endm

.macro Q4_HSUM_STORE y_acc, x_acc, x_bias, out_ptr, disp
    vextractf128 xmm10, \y_acc, 1
    vaddps       xmm11, \x_acc, xmm10
    vmovshdup    xmm10, xmm11
    vaddps       xmm11, xmm11, xmm10
    vmovhlps     xmm10, xmm10, xmm11
    vaddss       xmm11, xmm11, xmm10
    vfnmadd231ss xmm11, \x_bias, dword ptr [rip + .Lq4v_eight_f32]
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
    vxorps xmm4, xmm4, xmm4                     // row 0..3 bias accs
    vxorps xmm5, xmm5, xmm5
    vxorps xmm6, xmm6, xmm6
    vxorps xmm7, xmm7, xmm7

    test r9, r9
    jz   .Lq4g_store

    vpbroadcastb ymm15, byte ptr [rip + .Lq4v_0f]
    vpbroadcastw ymm14, word ptr [rip + .Lq4v_one16]

.p2align 5
.Lq4g_loop:
    prefetcht0 [rdi + 160]
    prefetcht0 [rsi + 160]
    prefetcht0 [rdx + 160]
    prefetcht0 [rcx + 160]

    vmovdqu   ymm12, ymmword ptr [r8 + 8]       // x[b].qs loaded ONCE for 4 rows!
    vmovss    xmm13, dword ptr [r8]             // x[b].scale
    vcvtsi2ss xmm9,  xmm9, dword ptr [r8 + 4]   // float(x[b].sum_q)

    Q4_ROW_ACC rdi, ymm0, xmm4
    Q4_ROW_ACC rsi, ymm1, xmm5
    Q4_ROW_ACC rdx, ymm2, xmm6
    Q4_ROW_ACC rcx, ymm3, xmm7

    add  rdi, 20
    add  rsi, 20
    add  rdx, 20
    add  rcx, 20
    add  r8,  48
    dec  r9
    jnz  .Lq4g_loop

.Lq4g_store:
    Q4_HSUM_STORE ymm0, xmm0, xmm4, rax, 0
    Q4_HSUM_STORE ymm1, xmm1, xmm5, rax, 4
    Q4_HSUM_STORE ymm2, xmm2, xmm6, rax, 8
    Q4_HSUM_STORE ymm3, xmm3, xmm7, rax, 12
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
