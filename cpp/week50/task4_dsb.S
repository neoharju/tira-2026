.intel_syntax noprefix
.text

// Task 4: DSB 32-byte fetch-window alignment cliff + micro-fused addressing.
// Frontend-bound kernel: computes a 4-lane running checksum over uint32_t data:
//   for each pair (x, y) = (data[2i], data[2i+1]):
//     s0 += x + 1;  s1 = (s1 ^ y) + 3;  s2 += x + 5;  s3 += y + 7
// Returns s0 + s1 + s2 + s3 (mod 2^64).
//
// w50_dsb_bad:  misaligned across 32-byte fetch boundaries with closing jb
//               straddling a 32-byte boundary (ejecting the loop from the DSB
//               onto the legacy 4-uop MITE decoder on Skylake/Comet Lake) AND
//               using un-laminated indexed load-op operands [rdi + rdx*4].
// w50_dsb_good: aligned with .p2align 5, pure loads + register ALU (zero
//               un-lamination), and a negative-offset macro-fused `add + jnz`
//               countdown loop cleanly inside two 32-byte DSB lines.

.p2align 5
.globl w50_dsb_bad
.type w50_dsb_bad, @function
w50_dsb_bad:
    .cfi_startproc
    xor  eax, eax
    xor  ecx, ecx
    xor  r8d, r8d
    xor  r9d, r9d
    xor  edx, edx
    mov  r10, rsi
    and  r10, -2                // n_even = n & ~1
    jz   .Ldsb_bad_tail

    // Deliberately pad so the closing `jb` straddles a 32-byte boundary!
    .p2align 5
    .rept 24
    nop
    .endr
.Ldsb_bad_loop:
    mov  r11d, dword ptr [rdi + rdx*4]
    add  rax, r11
    mov  r11d, dword ptr [rdi + rdx*4 + 4]
    xor  rcx, r11
    mov  r11d, dword ptr [rdi + rdx*4]
    add  r8,  r11
    mov  r11d, dword ptr [rdi + rdx*4 + 4]
    add  r9,  r11
    add  rax, 1
    add  rcx, 3
    add  r8,  5
    add  r9,  7
    add  rdx, 2
    cmp  rdx, r10
    jb   .Ldsb_bad_loop

.Ldsb_bad_tail:
    cmp  rdx, rsi
    jae  .Ldsb_bad_done
    mov  r11d, dword ptr [rdi + rdx*4]
    add  rax, r11
    add  rax, 1
    add  r8,  r11
    add  r8,  5
.Ldsb_bad_done:
    add  rax, rcx
    add  r8,  r9
    add  rax, r8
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
    xor  r8d, r8d
    xor  r9d, r9d
    mov  rdx, rsi
    and  rdx, -2                // n_even = n & ~1
    jz   .Ldsb_good_tail

    // Advance base pointer to end of even pairs; negative index rdx counts up to 0
    // with macro-fused `add rdx, 2; jnz` inside a clean .p2align 5 DSB window!
    lea  rdi, [rdi + rdx*4]
    neg  rdx

.p2align 5
.Ldsb_good_loop:
    mov  r10d, dword ptr [rdi + rdx*4]
    mov  r11d, dword ptr [rdi + rdx*4 + 4]
    add  rax, r10
    xor  rcx, r11
    add  r8,  r10
    add  r9,  r11
    add  rax, 1
    add  rcx, 3
    add  r8,  5
    add  r9,  7
    add  rdx, 2
    jnz  .Ldsb_good_loop

.Ldsb_good_tail:
    test rsi, 1
    jz   .Ldsb_good_done
    mov  r10d, dword ptr [rdi]
    add  rax, r10
    add  rax, 1
    add  r8,  r10
    add  r8,  5
.Ldsb_good_done:
    add  rax, rcx
    add  r8,  r9
    add  rax, r8
    ret
    .cfi_endproc
.size w50_dsb_good, .-w50_dsb_good

.section .note.GNU-stack,"",@progbits
