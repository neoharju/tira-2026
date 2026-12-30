.intel_syntax noprefix
.text

// Task 5A: Force branchless cmov on unpredictable 50/50 stateful loop where
// GCC 16.2 -O3 emits a mispredicted conditional jump (jg).
// Signature:
//   uint64_t w50_cmov_unpredictable(const int64_t* a,  // rdi
//                                   const uint64_t* b, // rsi
//                                   size_t n,          // rdx
//                                   int64_t thresh);   // rcx
.p2align 5
.globl w50_cmov_unpredictable
.type w50_cmov_unpredictable, @function
w50_cmov_unpredictable:
    .cfi_startproc
    mov  rax, 1
    test rdx, rdx
    jz   .Lcmov_done

.p2align 5
.Lcmov_loop:
    mov   r8,  [rsi]            // b[i]
    lea   r9,  [rax + rax*2]    // s * 3
    add   r9,  r8               // taken:     s * 3 + b[i]
    xor   rax, r8               // s ^ b[i]
    add   rax, 7                // not-taken: (s ^ b[i]) + 7
    cmp   qword ptr [rdi], rcx  // a[i] > thresh ?
    cmovg rax, r9               // branchless select
    add   rdi, 8
    add   rsi, 8
    dec   rdx
    jnz   .Lcmov_loop

.Lcmov_done:
    ret
    .cfi_endproc
.size w50_cmov_unpredictable, .-w50_cmov_unpredictable

// Task 5B: Force predicted branches on 99.9%-biased running argmax where
// GCC 16.2 -O3 emits cmovl and serializes the loop-carried dependency chain.
// Signature:
//   int64_t w50_branch_biased(const int64_t* a,  // rdi
//                             size_t n,          // rsi
//                             size_t* out_idx);  // rdx
.p2align 5
.globl w50_branch_biased
.type w50_branch_biased, @function
w50_branch_biased:
    .cfi_startproc
    test rsi, rsi
    jz   .Lbias_empty

    mov  rax, [rdi]             // best = a[0]
    xor  r8d, r8d               // best_i = 0
    mov  rcx, 1                 // i = 1
    cmp  rsi, 5
    jb   .Lbias_tail_check
    lea  r10, [rsi - 3]         // loop while rcx < rsi - 3 (i.e. rcx + 3 < rsi)

.p2align 5
.Lbias_loop4:
    cmp  qword ptr [rdi + rcx*8],      rax
    jg   .Lbias_upd0
.Lbias_r1:
    cmp  qword ptr [rdi + rcx*8 + 8],  rax
    jg   .Lbias_upd1
.Lbias_r2:
    cmp  qword ptr [rdi + rcx*8 + 16], rax
    jg   .Lbias_upd2
.Lbias_r3:
    cmp  qword ptr [rdi + rcx*8 + 24], rax
    jg   .Lbias_upd3
.Lbias_r4:
    add  rcx, 4
    cmp  rcx, r10
    jb   .Lbias_loop4

.Lbias_tail_check:
    cmp  rcx, rsi
    jae  .Lbias_done
.Lbias_tail:
    cmp  qword ptr [rdi + rcx*8], rax
    jg   .Lbias_upd_tail
.Lbias_rt:
    inc  rcx
    cmp  rcx, rsi
    jb   .Lbias_tail

.Lbias_done:
    mov  [rdx], r8
    ret

.Lbias_empty:
    xor  eax, eax
    mov  qword ptr [rdx], 0
    ret

// Cold update paths placed out-of-line after the hot return.
.p2align 4
.Lbias_upd0:
    mov  rax, [rdi + rcx*8]
    mov  r8,  rcx
    jmp  .Lbias_r1

.Lbias_upd1:
    mov  rax, [rdi + rcx*8 + 8]
    lea  r8,  [rcx + 1]
    jmp  .Lbias_r2

.Lbias_upd2:
    mov  rax, [rdi + rcx*8 + 16]
    lea  r8,  [rcx + 2]
    jmp  .Lbias_r3

.Lbias_upd3:
    mov  rax, [rdi + rcx*8 + 24]
    lea  r8,  [rcx + 3]
    jmp  .Lbias_r4

.Lbias_upd_tail:
    mov  rax, [rdi + rcx*8]
    mov  r8,  rcx
    jmp  .Lbias_rt
    .cfi_endproc
.size w50_branch_biased, .-w50_branch_biased

.section .note.GNU-stack,"",@progbits
