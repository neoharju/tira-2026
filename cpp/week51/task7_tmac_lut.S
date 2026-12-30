.intel_syntax noprefix

.section .rodata
.p2align 4
.Ltmac_0f:
    .byte 0x0F
.p2align 2
.Ltmac_00ff:
    .word 0x00FF
.p2align 4
.Ltmac_80:
    .byte 0x80

.text

// Task 7: T-MAC 2-bit multiplier-free LUT GEMV microkernel using vpshufb.
// Computes 32 output rows across n_groups (K / 4) activation groups with ZERO
// multiply instructions anywhere in the function!
//
// Microarchitecture optimization (Port-5 bottleneck elimination):
//   Naively widening 32 signed int8 LUT results via vpmovsxbw + vextracti128
//   consumes 8 Port-5 shuffle uops/group on Skylake/Comet Lake (1 Port 5 -> 8 cyc!).
//   Instead, we XOR the 16B LUT with 0x80 (+128 unsigned bias: [-124..124] -> [4..252])
//   so even rows widen via `vpand ymm, 0x00FF` (Ports 0/1/5) and odd rows widen via
//   `vpsrlw ymm, 8` (Port 0) — dropping Port-5 pressure from 8 uops to JUST 2 (`vpshufb`)!
//   Every 64 groups (max uint16 sum 64*252 = 16128 << 65535), we subtract `chunk*128`,
//   combine bit-planes via shift + add/sub, deinterleave even/odd rows, and widen to int32.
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
    vpbroadcastw ymm14, word ptr [rip + .Ltmac_00ff]
    vpbroadcastb ymm13, byte ptr [rip + .Ltmac_80]

.p2align 5
.Ltmac_outer:
    // Process up to 64 groups in uint16 before subtracting chunk*128 bias and widening.
    mov  rax, rdx
    cmp  rax, 64
    jbe  .Ltmac_chunk_ok
    mov  rax, 64
.Ltmac_chunk_ok:
    mov  r9, rax                // save chunk_len for bias removal
    sub  rdx, rax

    vpxor ymm4, ymm4, ymm4      // plane-0 even rows (uint16)
    vpxor ymm5, ymm5, ymm5      // plane-0 odd  rows (uint16)
    vpxor ymm6, ymm6, ymm6      // plane-1 even rows (uint16)
    vpxor ymm7, ymm7, ymm7      // plane-1 odd  rows (uint16)

.p2align 5
.Ltmac_inner:
    vbroadcasti128 ymm0, xmmword ptr [rdi]      // 16B signed LUT in both 128b halves
    vmovdqu        ymm1, ymmword ptr [rsi]      // 32 rows x 4 cols of 2-bit weights
    vpxor          ymm0, ymm0, ymm13            // bias +128: signed [-124..124] -> uint8 [4..252]

    vpand          ymm2, ymm1, ymm15            // plane-0 nibble indices
    vpsrlw         ymm3, ymm1, 4
    vpand          ymm3, ymm3, ymm15            // plane-1 nibble indices

    // 64 parallel LUT lookups (128 2-bit MACs!) with ZERO multipliers:
    vpshufb        ymm2, ymm0, ymm2             // plane-0 uint8 biased sums (32 rows)
    vpshufb        ymm3, ymm0, ymm3             // plane-1 uint8 biased sums (32 rows)

    // Zero-Port-5 widen uint8 -> uint16 (even via vpand, odd via vpsrlw):
    vpand          ymm1, ymm2, ymm14
    vpsrlw         ymm2, ymm2, 8
    vpaddw         ymm4, ymm4, ymm1
    vpaddw         ymm5, ymm5, ymm2

    vpand          ymm1, ymm3, ymm14
    vpsrlw         ymm3, ymm3, 8
    vpaddw         ymm6, ymm6, ymm1
    vpaddw         ymm7, ymm7, ymm3

    add  rdi, 16
    add  rsi, 32
    dec  rax
    jnz  .Ltmac_inner

    // Remove chunk_len * 128 bias -> exact signed int16 in [-7936..+7936]
    shl          r9d, 7
    vmovd        xmm0, r9d
    vpbroadcastw ymm0, xmm0
    vpsubw       ymm4, ymm4, ymm0
    vpsubw       ymm5, ymm5, ymm0
    vpsubw       ymm6, ymm6, ymm0
    vpsubw       ymm7, ymm7, ymm0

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
    // Re-interleave even/odd rows back into contiguous rows 0..31 and widen to int32:
    //   ymm0 = [r0..r7  | r16..r23],  ymm1 = [r8..r15 | r24..r31]
    vpunpcklwd   ymm0, ymm4, ymm5
    vpunpckhwd   ymm1, ymm4, ymm5

    vpmovsxwd    ymm2, xmm0
    vpaddd       ymm8, ymm8, ymm2
    vpmovsxwd    ymm2, xmm1
    vpaddd       ymm9, ymm9, ymm2

    vextracti128 xmm0, ymm0, 1
    vpmovsxwd    ymm2, xmm0
    vpaddd       ymm10, ymm10, ymm2
    vextracti128 xmm1, ymm1, 1
    vpmovsxwd    ymm2, xmm1
    vpaddd       ymm11, ymm11, ymm2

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
