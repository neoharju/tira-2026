.intel_syntax noprefix
.text

// Task 4: Pure DSB 32-byte fetch-window alignment cliff on IDENTICAL instructions.
// Computes a frontend-bound paired checksum over uint32_t pairs:
//   s0 += data[2i]; s1 ^= data[2i+1]; return s0 + s1 (mod 2^64).
//
// Both w50_dsb_bad and w50_dsb_good execute the BYTE-FOR-BYTE IDENTICAL 5-uop,
// 21-byte loop body (2 loads + 2 independent 1-cycle ALU ops + 1 macro-fused
// `add rdx, 2; jnz`, ZERO loop-carried latency > 1 cycle).
// The ONLY difference is 32-byte alignment:
//   - w50_dsb_bad:  starts at 32B + 20 (0x..14..0x..28), splitting the 21-byte
//                   loop across TWO 32-byte DSB fetch windows! Because Skylake /
//                   Comet Lake delivers at most ONE DSB window per cycle, the
//                   frontend drops to 2.00 cycles/iter.
//   - w50_dsb_good: `.p2align 5` places all 21 bytes inside ONE 32-byte DSB
//                   fetch window (0x..00..0x..14), letting the 4-wide allocate
//                   pipeline run at 5/4 = 1.25 cycles/iter -> textbook 1.60x cliff!

.macro DSB_LOOP_BODY label
\label:
    mov  r10d, dword ptr [rdi + rdx*4]
    mov  r11d, dword ptr [rdi + rdx*4 + 4]
    add  rax, r10
    xor  rcx, r11
    add  rdx, 2
    jnz  \label
.endm

.p2align 5
.globl w50_dsb_bad
.type w50_dsb_bad, @function
w50_dsb_bad:
    .cfi_startproc
    xor  eax, eax
    xor  ecx, ecx
    mov  rdx, rsi
    and  rdx, -2                // n_even = n & ~1
    jz   .Ldsb_bad_tail

    lea  rdi, [rdi + rdx*4]
    neg  rdx

    // Pad 20 bytes past a 32-byte boundary so the 21-byte loop straddles 0x20
    // (2 DSB windows -> 2.00 cyc/iter vs 1.25 cyc/iter when aligned!).
    .p2align 5
    .rept 20
    nop
    .endr
    DSB_LOOP_BODY .Ldsb_bad_loop

.Ldsb_bad_tail:
    test rsi, 1
    jz   .Ldsb_bad_done
    mov  r10d, dword ptr [rdi]
    add  rax, r10
.Ldsb_bad_done:
    add  rax, rcx
    ret
    .cfi_endproc
.size w50_dsb_bad, .-w50_dsb_bad

.p2align 5
.globl w50_dsb_good
.type w50_dsb_good, @function
w50_dsb_good:
    .cfi_startproc
    xor  eax, eax
    xor  ecx, ecx
    mov  rdx, rsi
    and  rdx, -2                // n_even = n & ~1
    jz   .Ldsb_good_tail

    lea  rdi, [rdi + rdx*4]
    neg  rdx

.p2align 5
    DSB_LOOP_BODY .Ldsb_good_loop

.Ldsb_good_tail:
    test rsi, 1
    jz   .Ldsb_good_done
    mov  r10d, dword ptr [rdi]
    add  rax, r10
.Ldsb_good_done:
    add  rax, rcx
    ret
    .cfi_endproc
.size w50_dsb_good, .-w50_dsb_good

.section .note.GNU-stack,"",@progbits
