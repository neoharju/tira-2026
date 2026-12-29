.intel_syntax noprefix
.text

// void w52_mac_u128_adx_asm(const U128* a, const U128* b, size_t n, uint64_t out[4])
//   rdi = const U128* a
//   rsi = const U128* b
//   rdx = size_t n
//   rcx = uint64_t out[4]
//
// Computes exact 256-bit sum_{i=0}^{n-1} a[i] * b[i] (mod 2^256) using BMI2 MULX +
// ADX dual carry chains (ADCX on CF, ADOX on OF) with COMPLETELY DISJOINT
// accumulator registers so CF and OF chains run in parallel with zero WAR/WAW
// stalls and zero carry-flush uops on the primary 256-bit chain:
//   Chain A (r8, r9, r10, r11 via CF/adcx):  sum(a.lo*b.lo + (a.hi*b.hi << 128))
//   Chain B (r14, r15, rbp    via OF/adox + add/adc): sum((a.lo*b.hi + a.hi*b.lo) << 64)
// Final epilogue merges Chain B into Chain A once at the end.
// Caller MUST verify tira::asm_util::has_adx() before calling.

.macro ADX_MAC_STEP off
    xor     eax, eax                  // clear BOTH CF and OF simultaneously
    mov     rdx, [rdi + \off]         // a.lo
    mulx    rcx, rax, [rsi + \off]    // p00 = a.lo * b.lo -> limbs (0, 1)
    adcx    r8,  rax
    adcx    r9,  rcx
    mulx    rcx, rax, [rsi + \off + 8]// p01 = a.lo * b.hi -> limbs (1, 2)
    adox    r14, rax                  // runs IN PARALLEL with adcx r8/r9!
    adox    r15, rcx
    adox    rbp, r12

    mov     rdx, [rdi + \off + 8]     // a.hi
    mulx    rcx, rax, [rsi + \off + 8]// p11 = a.hi * b.hi -> limbs (2, 3)
    adcx    r10, rax                  // continues CF from r9 directly into r10, r11!
    adcx    r11, rcx                  // (carry out of limb 3 = 2^256 == 0 mod 2^256)
    mulx    rcx, rax, [rsi + \off]    // p10 = a.hi * b.lo -> limbs (1, 2)
    add     r14, rax                  // independent of r8..r11 (CF is dead after r11)
    adc     r15, rcx
    adc     rbp, r12
.endm

.p2align 5
.globl w52_mac_u128_adx_asm
.type w52_mac_u128_adx_asm, @function
w52_mac_u128_adx_asm:
    .cfi_startproc
    push    rbx
    push    rbp
    push    r12
    push    r13
    push    r14
    push    r15

    xor     r8d,  r8d                 // Chain A: w[0..3]
    xor     r9d,  r9d
    xor     r10d, r10d
    xor     r11d, r11d
    xor     r12d, r12d                // constant 0 for carry propagation
    xor     r14d, r14d                // Chain B: cross-term w[1..3]
    xor     r15d, r15d
    xor     ebp,  ebp

    mov     rbx, rcx                  // save out pointer
    mov     r13, rdx                  // loop counter n
    test    r13, r13
    jz      .Lstore

    cmp     r13, 2
    jb      .Ltail

.p2align 5
.Lloop2:
    ADX_MAC_STEP 0
    ADX_MAC_STEP 16
    add     rdi, 32
    add     rsi, 32
    sub     r13, 2
    cmp     r13, 2
    jae     .Lloop2

.Ltail:
    test    r13, r13
    jz      .Lmerge
    ADX_MAC_STEP 0

.Lmerge:
    // Merge Chain B (limbs 1..3) into Chain A once at epilogue
    add     r9,  r14
    adc     r10, r15
    adc     r11, rbp

.Lstore:
    mov     [rbx + 0],  r8
    mov     [rbx + 8],  r9
    mov     [rbx + 16], r10
    mov     [rbx + 24], r11

    pop     r15
    pop     r14
    pop     r13
    pop     r12
    pop     rbp
    pop     rbx
    ret
    .cfi_endproc
.size w52_mac_u128_adx_asm, .-w52_mac_u128_adx_asm

.section .note.GNU-stack,"",@progbits
