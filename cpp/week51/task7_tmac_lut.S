.intel_syntax noprefix

.section .rodata
.p2align 4
.Ltmac_0f:
    .byte 0x0F

.text

// Task 7: T-MAC 2-bit multiplier-free LUT GEMV microkernel using vpshufb.
// Computes 32 output rows across n_groups (K / 4) activation groups with ZERO
// multiply instructions anywhere in the function!
//
// Each 16-byte LUT entry at lut[g*16 + m] holds the int8 partial sum of up to
// 4 activations in [-31..+31] (sum in [-124..+124], zero overflow).
// Each 32-byte weight chunk at W[g*32 + r] holds:
//   low nibble  = 4 bits of plane 0 (b0) for row r
//   high nibble = 4 bits of plane 1 (b1) for row r
// Mode:
//   mode == 0 (signed 2-bit):   w = b0 - 2*b1 in {-2, -1, 0, +1}
//   mode != 0 (unsigned 2-bit): w = b0 + 2*b1 in { 0, +1, +2, +3}
//
// Signature:
//   void w51_tmac_tile32_avx2(const int8_t* lut,   // rdi (n_groups * 16 B)
//                             const uint8_t* W,    // rsi (n_groups * 32 B)
//                             size_t n_groups,     // rdx
//                             int32_t* out32,      // rcx (32 int32s)
//                             int unsigned_mode);  // r8d
.p2align 5
.globl w51_tmac_tile32_avx2
.type w51_tmac_tile32_avx2, @function
w51_tmac_tile32_avx2:
    .cfi_startproc
    vpxor ymm8,  ymm8,  ymm8    // int32 acc rows  0.. 7
    vpxor ymm9,  ymm9,  ymm9    // int32 acc rows  8..15
    vpxor ymm10, ymm10, ymm10   // int32 acc rows 16..23
    vpxor ymm11, ymm11, ymm11   // int32 acc rows 24..31

    test rdx, rdx
    jz   .Ltmac_store

    vpbroadcastb ymm15, byte ptr [rip + .Ltmac_0f]

.p2align 5
.Ltmac_outer:
    // Process up to 64 groups in int16 before widening to int32:
    //   |acc0| <= 64*124 = 7936, |acc0 +/- 2*acc1| <= 23808 < 32767 (0 overflow!).
    mov  rax, rdx
    cmp  rax, 64
    jbe  .Ltmac_chunk_ok
    mov  rax, 64
.Ltmac_chunk_ok:
    sub  rdx, rax

    vpxor ymm4, ymm4, ymm4      // plane-0 int16 rows  0..15
    vpxor ymm5, ymm5, ymm5      // plane-0 int16 rows 16..31
    vpxor ymm6, ymm6, ymm6      // plane-1 int16 rows  0..15
    vpxor ymm7, ymm7, ymm7      // plane-1 int16 rows 16..31

.p2align 5
.Ltmac_inner:
    vbroadcasti128 ymm0, xmmword ptr [rdi]      // 16B LUT in both 128b halves
    vmovdqu        ymm1, ymmword ptr [rsi]      // 32 rows x 4 cols of 2-bit weights

    vpand          ymm2, ymm1, ymm15            // plane-0 nibble indices
    vpsrlw         ymm3, ymm1, 4
    vpand          ymm3, ymm3, ymm15            // plane-1 nibble indices

    // 64 parallel LUT lookups (128 2-bit MACs!) with ZERO multipliers:
    vpshufb        ymm2, ymm0, ymm2             // plane-0 int8 sums (32 rows)
    vpshufb        ymm3, ymm0, ymm3             // plane-1 int8 sums (32 rows)

    // Widen int8 -> int16 and accumulate
    vpmovsxbw      ymm1, xmm2
    vpaddw         ymm4, ymm4, ymm1
    vextracti128   xmm1, ymm2, 1
    vpmovsxbw      ymm1, xmm1
    vpaddw         ymm5, ymm5, ymm1

    vpmovsxbw      ymm1, xmm3
    vpaddw         ymm6, ymm6, ymm1
    vextracti128   xmm1, ymm3, 1
    vpmovsxbw      ymm1, xmm1
    vpaddw         ymm7, ymm7, ymm1

    add  rdi, 16
    add  rsi, 32
    dec  rax
    jnz  .Ltmac_inner

    // Combine bit-planes with shift + add/sub (still ZERO multipliers!)
    vpsllw ymm6, ymm6, 1
    vpsllw ymm7, ymm7, 1
    test   r8d, r8d
    jnz    .Ltmac_unsigned_comb
    vpsubw ymm4, ymm4, ymm6     // signed 2-bit: plane0 - 2*plane1
    vpsubw ymm5, ymm5, ymm7
    jmp    .Ltmac_widen32

.Ltmac_unsigned_comb:
    vpaddw ymm4, ymm4, ymm6     // unsigned 2-bit: plane0 + 2*plane1
    vpaddw ymm5, ymm5, ymm7

.Ltmac_widen32:
    // Widen 32 x int16 -> 32 x int32 across ymm8..ymm11
    vpmovsxwd    ymm1, xmm4
    vpaddd       ymm8, ymm8, ymm1
    vextracti128 xmm1, ymm4, 1
    vpmovsxwd    ymm1, xmm1
    vpaddd       ymm9, ymm9, ymm1

    vpmovsxwd    ymm1, xmm5
    vpaddd       ymm10, ymm10, ymm1
    vextracti128 xmm1, ymm5, 1
    vpmovsxwd    ymm1, xmm1
    vpaddd       ymm11, ymm11, ymm1

    test rdx, rdx
    jnz  .Ltmac_outer

.Ltmac_store:
    vmovdqu ymmword ptr [rcx],      ymm8
    vmovdqu ymmword ptr [rcx + 32], ymm9
    vmovdqu ymmword ptr [rcx + 64], ymm10
    vmovdqu ymmword ptr [rcx + 96], ymm11
    vzeroupper
    ret
    .cfi_endproc
.size w51_tmac_tile32_avx2, .-w51_tmac_tile32_avx2

.section .note.GNU-stack,"",@progbits
