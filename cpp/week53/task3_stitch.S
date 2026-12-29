.intel_syntax noprefix
.text

// Macro: hash one 128-bit ciphertext block `blk` into `xmm4` (tag) using
// xmm5 = H, xmm6 = poly (0x87), temps xmm11..xmm14, and update CRC-32C in r10.
// Uses Port 1 (crc32) + Port 5 (pclmulqdq), completely disjoint from AES-NI on Port 0.
.macro AUTH_BLOCK blk
    movq    rax, \blk
    crc32   r10, rax
    pextrq  rax, \blk, 1
    crc32   r10, rax

    pxor    xmm4, \blk                // x = tag ^ blk
    movdqa  xmm11, xmm4
    movdqa  xmm12, xmm4
    movdqa  xmm13, xmm4
    pclmulqdq xmm11, xmm5, 0x00       // p0 = lo * lo
    pclmulqdq xmm12, xmm5, 0x11       // p1 = hi * hi
    pclmulqdq xmm13, xmm5, 0x10       // p2 = lo * hi
    pclmulqdq xmm4,  xmm5, 0x01       // p3 = hi * lo
    pxor    xmm4, xmm13               // mid = p2 ^ p3
    movdqa  xmm14, xmm4
    pslldq  xmm14, 8                  // mid << 64
    psrldq  xmm4,  8                  // mid >> 64
    pxor    xmm11, xmm14              // lo = p0 ^ (mid << 64)
    pxor    xmm12, xmm4               // hi = p1 ^ (mid >> 64)

    // Reduce hi * x^128 + lo mod (x^128 + x^7 + x^2 + x + 1)
    movdqa  xmm13, xmm12
    pclmulqdq xmm13, xmm6, 0x00       // r0 = hi.lo * 0x87
    pclmulqdq xmm12, xmm6, 0x01       // r1 = hi.hi * 0x87
    movdqa  xmm14, xmm12
    pslldq  xmm14, 8                  // r1.lo << 64
    pclmulqdq xmm12, xmm6, 0x01       // r2 = r1.hi * 0x87
    pxor    xmm11, xmm13
    pxor    xmm11, xmm14
    pxor    xmm11, xmm12
    movdqa  xmm4, xmm11
.endm

// Helper macro: build 4 sequential counters in xmm0..xmm3 from (r8=nonce_lo, r9=nonce_hi)
// and advance r8:r9 by 4.
.macro PREP_4_COUNTERS
    movq    xmm0, r8
    pinsrq  xmm0, r9, 1
    add     r8, 1
    adc     r9, 0
    movq    xmm1, r8
    pinsrq  xmm1, r9, 1
    add     r8, 1
    adc     r9, 0
    movq    xmm2, r8
    pinsrq  xmm2, r9, 1
    add     r8, 1
    adc     r9, 0
    movq    xmm3, r8
    pinsrq  xmm3, r9, 1
    add     r8, 1
    adc     r9, 0
.endm

// void w53_aes128_ctr_only_asm(const uint8_t* in, uint8_t* out, size_t num_blocks,
//                              const uint8_t* rk, uint64_t nonce_lo, uint64_t nonce_hi)
// Pass 1 baseline: 4-way pipelined AES-128-CTR encryption only.
.p2align 5
.globl w53_aes128_ctr_only_asm
.type w53_aes128_ctr_only_asm, @function
w53_aes128_ctr_only_asm:
    cmp     rdx, 4
    jb      .Lctr_tail

.p2align 5
.Lctr_loop4:
    PREP_4_COUNTERS
    movdqu  xmm15, [rcx + 0]
    pxor    xmm0, xmm15
    pxor    xmm1, xmm15
    pxor    xmm2, xmm15
    pxor    xmm3, xmm15

    movdqu  xmm15, [rcx + 16]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 32]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 48]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 64]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 80]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 96]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 112]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 128]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 144]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 160]
    aesenclast xmm0, xmm15
    aesenclast xmm1, xmm15
    aesenclast xmm2, xmm15
    aesenclast xmm3, xmm15

    movdqu  xmm4, [rdi + 0]
    movdqu  xmm5, [rdi + 16]
    movdqu  xmm6, [rdi + 32]
    movdqu  xmm7, [rdi + 48]
    pxor    xmm0, xmm4
    pxor    xmm1, xmm5
    pxor    xmm2, xmm6
    pxor    xmm3, xmm7
    movdqu  [rsi + 0],  xmm0
    movdqu  [rsi + 16], xmm1
    movdqu  [rsi + 32], xmm2
    movdqu  [rsi + 48], xmm3

    add     rdi, 64
    add     rsi, 64
    sub     rdx, 4
    cmp     rdx, 4
    jae     .Lctr_loop4

.Lctr_tail:
    test    rdx, rdx
    jz      .Lctr_done
.Lctr_loop1:
    movq    xmm0, r8
    pinsrq  xmm0, r9, 1
    add     r8, 1
    adc     r9, 0
    pxor    xmm0, [rcx + 0]
    aesenc  xmm0, [rcx + 16]
    aesenc  xmm0, [rcx + 32]
    aesenc  xmm0, [rcx + 48]
    aesenc  xmm0, [rcx + 64]
    aesenc  xmm0, [rcx + 80]
    aesenc  xmm0, [rcx + 96]
    aesenc  xmm0, [rcx + 112]
    aesenc  xmm0, [rcx + 128]
    aesenc  xmm0, [rcx + 144]
    aesenclast xmm0, [rcx + 160]
    movdqu  xmm1, [rdi]
    pxor    xmm0, xmm1
    movdqu  [rsi], xmm0
    add     rdi, 16
    add     rsi, 16
    dec     rdx
    jnz     .Lctr_loop1
.Lctr_done:
    ret
.size w53_aes128_ctr_only_asm, .-w53_aes128_ctr_only_asm

// void w53_auth_crc_clmul_only_asm(const uint8_t* data, size_t num_blocks,
//                                  const uint8_t* h_key, uint64_t out_tag[3])
// Pass 2 baseline: CRC-32C + GF(2^128) PCLMULQDQ over ciphertext.
// out_tag[0] = crc32c (zero-extended), out_tag[1] = ghash_lo, out_tag[2] = ghash_hi.
.p2align 5
.globl w53_auth_crc_clmul_only_asm
.type w53_auth_crc_clmul_only_asm, @function
w53_auth_crc_clmul_only_asm:
    pxor    xmm4, xmm4                // tag = 0
    movdqu  xmm5, [rdx]               // H
    mov     eax, 0x87
    movq    xmm6, rax                 // poly = 0x87
    mov     r10d, 0xFFFFFFFF          // initial CRC-32C

    test    rsi, rsi
    jz      .Lauth_done

.p2align 4
.Lauth_loop:
    movdqu  xmm7, [rdi]
    AUTH_BLOCK xmm7
    add     rdi, 16
    dec     rsi
    jnz     .Lauth_loop

.Lauth_done:
    not     r10d
    mov     [rcx + 0], r10
    movq    [rcx + 8], xmm4
    pextrq  rax, xmm4, 1
    mov     [rcx + 16], rax
    ret
.size w53_auth_crc_clmul_only_asm, .-w53_auth_crc_clmul_only_asm

// void w53_stitch_aes_auth_asm(const uint8_t* in, uint8_t* out, size_t num_blocks,
//                              const uint8_t* rk, uint64_t nonce_lo, uint64_t nonce_hi,
//                              const uint8_t* h_key, uint64_t out_tag[3])
//   rdi=[in], rsi=[out], rdx=[num_blocks], rcx=[rk], r8=[nonce_lo], r9=[nonce_hi]
//   [rsp+8]  = const uint8_t* h_key
//   [rsp+16] = uint64_t out_tag[3]
//
// Single-pass port-disjoint stitched AES-128-CTR (Port 0) + CRC32C (Port 1) + PCLMULQDQ (Port 5).
.p2align 5
.globl w53_stitch_aes_auth_asm
.type w53_stitch_aes_auth_asm, @function
w53_stitch_aes_auth_asm:
    mov     r11, [rsp + 8]            // h_key
    push    rbx
    mov     rbx, [rsp + 24]           // out_tag (shifted +8 by push rbx)

    pxor    xmm4, xmm4                // tag = 0
    movdqu  xmm5, [r11]               // H
    mov     eax, 0x87
    movq    xmm6, rax                 // poly = 0x87
    mov     r10d, 0xFFFFFFFF          // running CRC-32C

    cmp     rdx, 4
    jb      .Lst_tail

    // Prologue: encrypt first 4 blocks into xmm7..xmm10 (stored to out; kept in regs for stitched auth)
    PREP_4_COUNTERS
    movdqu  xmm15, [rcx + 0]
    pxor    xmm0, xmm15
    pxor    xmm1, xmm15
    pxor    xmm2, xmm15
    pxor    xmm3, xmm15
    movdqu  xmm15, [rcx + 16]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 32]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 48]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 64]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 80]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 96]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 112]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 128]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 144]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 160]
    aesenclast xmm0, xmm15
    aesenclast xmm1, xmm15
    aesenclast xmm2, xmm15
    aesenclast xmm3, xmm15

    movdqu  xmm7,  [rdi + 0]
    movdqu  xmm8,  [rdi + 16]
    movdqu  xmm9,  [rdi + 32]
    movdqu  xmm10, [rdi + 48]
    pxor    xmm7,  xmm0
    pxor    xmm8,  xmm1
    pxor    xmm9,  xmm2
    pxor    xmm10, xmm3
    movdqu  [rsi + 0],  xmm7
    movdqu  [rsi + 16], xmm8
    movdqu  [rsi + 32], xmm9
    movdqu  [rsi + 48], xmm10

    add     rdi, 64
    add     rsi, 64
    sub     rdx, 4
    cmp     rdx, 4
    jb      .Lst_drain4

    // Main stitched loop: Port 0 (4x aesenc) + Port 1 (crc32) + Port 5 (pclmulqdq) simultaneously!
.p2align 5
.Lst_loop4:
    PREP_4_COUNTERS
    movdqu  xmm15, [rcx + 0]
    pxor    xmm0, xmm15
    pxor    xmm1, xmm15
    pxor    xmm2, xmm15
    pxor    xmm3, xmm15

    // Round 1 + Auth prev block 0 (xmm7)
    movdqu  xmm15, [rcx + 16]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    AUTH_BLOCK xmm7

    // Round 2 + Round 3 + Auth prev block 1 (xmm8)
    movdqu  xmm15, [rcx + 32]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 48]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    AUTH_BLOCK xmm8

    // Round 4 + Round 5 + Auth prev block 2 (xmm9)
    movdqu  xmm15, [rcx + 64]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 80]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    AUTH_BLOCK xmm9

    // Round 6 + Round 7 + Auth prev block 3 (xmm10)
    movdqu  xmm15, [rcx + 96]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 112]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    AUTH_BLOCK xmm10

    // Rounds 8, 9, 10
    movdqu  xmm15, [rcx + 128]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 144]
    aesenc  xmm0, xmm15
    aesenc  xmm1, xmm15
    aesenc  xmm2, xmm15
    aesenc  xmm3, xmm15
    movdqu  xmm15, [rcx + 160]
    aesenclast xmm0, xmm15
    aesenclast xmm1, xmm15
    aesenclast xmm2, xmm15
    aesenclast xmm3, xmm15

    movdqu  xmm7,  [rdi + 0]
    movdqu  xmm8,  [rdi + 16]
    movdqu  xmm9,  [rdi + 32]
    movdqu  xmm10, [rdi + 48]
    pxor    xmm7,  xmm0
    pxor    xmm8,  xmm1
    pxor    xmm9,  xmm2
    pxor    xmm10, xmm3
    movdqu  [rsi + 0],  xmm7
    movdqu  [rsi + 16], xmm8
    movdqu  [rsi + 32], xmm9
    movdqu  [rsi + 48], xmm10

    add     rdi, 64
    add     rsi, 64
    sub     rdx, 4
    cmp     rdx, 4
    jae     .Lst_loop4

.Lst_drain4:
    AUTH_BLOCK xmm7
    AUTH_BLOCK xmm8
    AUTH_BLOCK xmm9
    AUTH_BLOCK xmm10

.Lst_tail:
    test    rdx, rdx
    jz      .Lst_done
.Lst_loop1:
    movq    xmm0, r8
    pinsrq  xmm0, r9, 1
    add     r8, 1
    adc     r9, 0
    pxor    xmm0, [rcx + 0]
    aesenc  xmm0, [rcx + 16]
    aesenc  xmm0, [rcx + 32]
    aesenc  xmm0, [rcx + 48]
    aesenc  xmm0, [rcx + 64]
    aesenc  xmm0, [rcx + 80]
    aesenc  xmm0, [rcx + 96]
    aesenc  xmm0, [rcx + 112]
    aesenc  xmm0, [rcx + 128]
    aesenc  xmm0, [rcx + 144]
    aesenclast xmm0, [rcx + 160]
    movdqu  xmm7, [rdi]
    pxor    xmm7, xmm0
    movdqu  [rsi], xmm7
    AUTH_BLOCK xmm7
    add     rdi, 16
    add     rsi, 16
    dec     rdx
    jnz     .Lst_loop1

.Lst_done:
    not     r10d
    mov     [rbx + 0], r10
    movq    [rbx + 8], xmm4
    pextrq  rax, xmm4, 1
    mov     [rbx + 16], rax
    pop     rbx
    ret
.size w53_stitch_aes_auth_asm, .-w53_stitch_aes_auth_asm

.section .note.GNU-stack,"",@progbits
