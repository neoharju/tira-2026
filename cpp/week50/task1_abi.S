.intel_syntax noprefix
.text

// Task 1: Standalone System V AMD64 ABI kernel in Intel syntax.
// Signature:
//   uint64_t w50_abi_mix(const uint64_t* a,   // rdi
//                        const uint64_t* b,   // rsi
//                        size_t n,            // rdx
//                        uint64_t scale,      // rcx
//                        uint64_t bias,       // r8
//                        uint64_t mask,       // r9
//                        uint64_t seed);      // [rsp + 8] on entry
//
// Preserves all 6 callee-saved GPRs (rbx, rbp, r12..r15), maintains 16-byte
// stack alignment, and uses 4-way unrolled BMI2 mulx with negative-offset
// macro-fused indexing.
.p2align 5
.globl w50_abi_mix
.type w50_abi_mix, @function
w50_abi_mix:
    .cfi_startproc
    push rbp
    .cfi_def_cfa_offset 16
    .cfi_offset rbp, -16
    mov  rbp, rsp
    .cfi_def_cfa_register rbp
    push rbx
    .cfi_offset rbx, -24
    push r12
    .cfi_offset r12, -32
    push r13
    .cfi_offset r13, -40
    push r14
    .cfi_offset r14, -48
    push r15
    .cfi_offset r15, -56
    sub  rsp, 8                 // keep rsp 16-byte aligned; [rsp] holds scale

    mov  [rsp], rcx             // save scale until epilogue
    mov  rbx, rdx               // rbx = n
    xor  r12d, r12d             // 4 independent 64-bit accumulators
    xor  r13d, r13d
    xor  r14d, r14d
    xor  r15d, r15d

    mov  rcx, rbx
    and  rcx, -4                // n_vec = n & ~3
    jz   .Labi_tail_check

    // Negative byte offset: rdi/rsi point to end of vectorized range,
    // rcx counts up by +32 bytes to 0 (single induction var, macro-fused!).
    lea  rdi, [rdi + rcx*8]
    lea  rsi, [rsi + rcx*8]
    shl  rcx, 3
    neg  rcx

.p2align 5
.Labi_loop4:
    mov  rdx, [rdi + rcx]
    mov  rax, [rsi + rcx]
    xor  rdx, r9
    add  rax, r8
    mulx r11, r10, rax
    xor  r10, r11
    add  r12, r10

    mov  rdx, [rdi + rcx + 8]
    mov  rax, [rsi + rcx + 8]
    xor  rdx, r9
    add  rax, r8
    mulx r11, r10, rax
    xor  r10, r11
    add  r13, r10

    mov  rdx, [rdi + rcx + 16]
    mov  rax, [rsi + rcx + 16]
    xor  rdx, r9
    add  rax, r8
    mulx r11, r10, rax
    xor  r10, r11
    add  r14, r10

    mov  rdx, [rdi + rcx + 24]
    mov  rax, [rsi + rcx + 24]
    xor  rdx, r9
    add  rax, r8
    mulx r11, r10, rax
    xor  r10, r11
    add  r15, r10

    add  rcx, 32
    jnz  .Labi_loop4

.Labi_tail_check:
    and  rbx, 3
    jz   .Labi_done

.Labi_tail:
    mov  rdx, [rdi]
    xor  rdx, r9
    mov  rax, [rsi]
    add  rax, r8
    mulx r11, r10, rax
    xor  r10, r11
    add  r12, r10
    add  rdi, 8
    add  rsi, 8
    dec  rbx
    jnz  .Labi_tail

.Labi_done:
    add  r12, r13
    add  r14, r15
    add  r12, r14
    add  r12, [rbp + 16]        // 7th argument: seed on caller stack
    mov  rax, [rsp]             // restore scale
    xor  rax, r12

    add  rsp, 8
    pop  r15
    pop  r14
    pop  r13
    pop  r12
    pop  rbx
    pop  rbp
    .cfi_def_cfa rsp, 8
    ret
    .cfi_endproc
.size w50_abi_mix, .-w50_abi_mix

// ABI canary harness verifying rbx, rbp, r12..r15 survive bit-for-bit across call.
.p2align 5
.globl w50_abi_canary_call
.type w50_abi_canary_call, @function
w50_abi_canary_call:
    .cfi_startproc
    push rbp
    .cfi_def_cfa_offset 16
    .cfi_offset rbp, -16
    push rbx
    .cfi_def_cfa_offset 24
    .cfi_offset rbx, -24
    push r12
    .cfi_def_cfa_offset 32
    .cfi_offset r12, -32
    push r13
    .cfi_def_cfa_offset 40
    .cfi_offset r13, -40
    push r14
    .cfi_def_cfa_offset 48
    .cfi_offset r14, -48
    push r15
    .cfi_def_cfa_offset 56
    .cfi_offset r15, -56
    sub  rsp, 24                // 56 + 24 = 80 (16-byte aligned before call)
    .cfi_def_cfa_offset 80

    mov  r10, [rsp + 80]        // seed
    mov  r11, [rsp + 88]        // canary_ok pointer
    mov  [rsp], r10             // 7th arg for w50_abi_mix
    mov  [rsp + 8], r11

    movabs rbx, 0x1122334455667788
    movabs rbp, 0x2233445566778899
    movabs r12, 0x33445566778899AA
    movabs r13, 0x445566778899AABB
    movabs r14, 0x5566778899AABBCC
    movabs r15, 0x66778899AABBCCDD

    call w50_abi_mix

    xor  ecx, ecx
    movabs r10, 0x1122334455667788
    xor  rbx, r10
    or   rcx, rbx
    movabs r10, 0x2233445566778899
    xor  rbp, r10
    or   rcx, rbp
    movabs r10, 0x33445566778899AA
    xor  r12, r10
    or   rcx, r12
    movabs r10, 0x445566778899AABB
    xor  r13, r10
    or   rcx, r13
    movabs r10, 0x5566778899AABBCC
    xor  r14, r10
    or   rcx, r14
    movabs r10, 0x66778899AABBCCDD
    xor  r15, r10
    or   rcx, r15

    xor  edx, edx
    test rcx, rcx
    sete dl
    mov  r11, [rsp + 8]
    mov  [r11], rdx

    add  rsp, 24
    .cfi_def_cfa_offset 56
    pop  r15
    .cfi_def_cfa_offset 48
    pop  r14
    .cfi_def_cfa_offset 40
    pop  r13
    .cfi_def_cfa_offset 32
    pop  r12
    .cfi_def_cfa_offset 24
    pop  rbx
    .cfi_def_cfa_offset 16
    pop  rbp
    .cfi_def_cfa_offset 8
    ret
    .cfi_endproc
.size w50_abi_canary_call, .-w50_abi_canary_call

.section .note.GNU-stack,"",@progbits
