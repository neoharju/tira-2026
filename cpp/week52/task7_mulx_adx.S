.intel_syntax noprefix
.text

// void w52_mac_u128_adx_asm(const U128* a, const U128* b, size_t n, uint64_t out[4])
//   rdi = const U128* a
//   rsi = const U128* b
//   rdx = size_t n
//   rcx = uint64_t out[4]
//
// Computes exact 256-bit sum_{i=0}^{n-1} a[i] * b[i] (mod 2^256) using BMI2 MULX +
// ADX dual carry chains (ADCX on CF, ADOX on OF) running in parallel in registers.
// Caller MUST verify tira::asm_util::has_adx() before calling.
.p2align 5
.globl w52_mac_u128_adx_asm
.type w52_mac_u128_adx_asm, @function
w52_mac_u128_adx_asm:
    push    rbx
    push    r12
    push    r13

    xor     r8d,  r8d                 // acc.w[0]
    xor     r9d,  r9d                 // acc.w[1]
    xor     r10d, r10d                // acc.w[2]
    xor     r11d, r11d                // acc.w[3]
    xor     r12d, r12d                // constant 0 for carry propagation

    test    rdx, rdx
    jz      .Lstore

    mov     r13, rdx                  // loop counter n
    mov     rbx, rcx                  // save out pointer

.p2align 5
.Lloop:
    // Clear both CF and OF before starting dual carry chains
    xor     eax, eax

    // Row 0: a.lo * (b.lo, b.hi)
    mov     rdx, [rdi]                // a.lo (implicit source operand of mulx)
    mulx    rcx, rax, [rsi]           // rcx:rax = a.lo * b.lo (flags untouched)
    adcx    r8,  rax                  // w0 += lo(a0*b0), CF -> w1
    adcx    r9,  rcx                  // w1 += hi(a0*b0) + CF, CF -> w2

    mulx    rcx, rax, [rsi + 8]       // rcx:rax = a.lo * b.hi (flags untouched)
    adox    r9,  rax                  // w1 += lo(a0*b1), OF -> w2 (parallel with CF chain)
    adox    r10, rcx                  // w2 += hi(a0*b1) + OF, OF -> w3

    // Flush both CF and OF carries cleanly into upper limbs
    adcx    r10, r12                  // w2 += CF, CF -> w3
    adcx    r11, r12                  // w3 += CF
    adox    r11, r12                  // w3 += OF

    // Clear CF and OF for Row 1
    xor     eax, eax

    // Row 1: a.hi * (b.lo, b.hi)
    mov     rdx, [rdi + 8]            // a.hi
    mulx    rcx, rax, [rsi]           // rcx:rax = a.hi * b.lo (contributes to w1, w2)
    adcx    r9,  rax                  // w1 += lo(a1*b0), CF -> w2
    adcx    r10, rcx                  // w2 += hi(a1*b0) + CF, CF -> w3
    adcx    r11, r12                  // w3 += CF

    mulx    rcx, rax, [rsi + 8]       // rcx:rax = a.hi * b.hi (contributes to w2, w3)
    adox    r10, rax                  // w2 += lo(a1*b1), OF -> w3
    adox    r11, rcx                  // w3 += hi(a1*b1) + OF

    add     rdi, 16
    add     rsi, 16
    dec     r13
    jnz     .Lloop

    mov     rcx, rbx

.Lstore:
    mov     [rcx + 0],  r8
    mov     [rcx + 8],  r9
    mov     [rcx + 16], r10
    mov     [rcx + 24], r11

    pop     r13
    pop     r12
    pop     rbx
    ret
.size w52_mac_u128_adx_asm, .-w52_mac_u128_adx_asm

.section .note.GNU-stack,"",@progbits
