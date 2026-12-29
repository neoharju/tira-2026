.intel_syntax noprefix
.text

// void w53_ct_cswap_u64_asm(uint64_t* a, uint64_t* b, size_t count, uint64_t swap_bit)
//   rdi = uint64_t* a
//   rsi = uint64_t* b
//   rdx = size_t count
//   rcx = uint64_t swap_bit (swaps iff non-zero)
//
// Zero secret-dependent branches and zero secret-dependent addresses: compilers cannot
// re-introduce branches because this code lives in standalone Intel-syntax assembly.
.p2align 5
.globl w53_ct_cswap_u64_asm
.type w53_ct_cswap_u64_asm, @function
w53_ct_cswap_u64_asm:
    test    rdx, rdx
    jz      .Lcswap_done

    // Branchlessly expand (swap_bit != 0) into all-ones mask (-1) or 0 in rcx:
    // neg sets CF=1 iff rcx != 0; sbb rcx, rcx yields -CF (0xFFFFFFFFFFFFFFFF or 0).
    neg     rcx
    sbb     rcx, rcx

.p2align 4
.Lcswap_loop:
    mov     r8, [rdi]
    mov     r9, [rsi]
    mov     rax, r8
    xor     rax, r9
    and     rax, rcx                  // mask & (a[i] ^ b[i])
    xor     r8, rax
    xor     r9, rax
    mov     [rdi], r8
    mov     [rsi], r9
    add     rdi, 8
    add     rsi, 8
    dec     rdx
    jnz     .Lcswap_loop

.Lcswap_done:
    ret
.size w53_ct_cswap_u64_asm, .-w53_ct_cswap_u64_asm

// void w53_ct_lookup_32b_asm(const void* table, size_t num_entries,
//                            size_t secret_idx, void* out32)
//   rdi = const void* table (num_entries * 32 bytes)
//   rsi = size_t num_entries
//   rdx = size_t secret_idx
//   rcx = void* out32
//
// Scans every 32-byte row linearly with AVX2 masks so cache-line access pattern and
// control flow are completely independent of `secret_idx`.
.p2align 5
.globl w53_ct_lookup_32b_asm
.type w53_ct_lookup_32b_asm, @function
w53_ct_lookup_32b_asm:
    vpxor   ymm0, ymm0, ymm0          // accumulated 32-byte result
    test    rsi, rsi
    jz      .Llookup_store

    xor     r8d, r8d                  // row index i = 0

.p2align 4
.Llookup_loop:
    // mask = (i == secret_idx) ? -1ULL : 0ULL  (zero branches)
    xor     r9d, r9d
    cmp     r8, rdx
    sete    r9b
    neg     r9
    vmovq   xmm1, r9
    vpbroadcastq ymm1, xmm1           // 256-bit all-ones or all-zeros mask
    vmovdqu ymm2, ymmword ptr [rdi]
    vpand   ymm2, ymm2, ymm1
    vpor    ymm0, ymm0, ymm2

    add     rdi, 32
    inc     r8
    cmp     r8, rsi
    jb      .Llookup_loop

.Llookup_store:
    vmovdqu ymmword ptr [rcx], ymm0
    vzeroupper
    ret
.size w53_ct_lookup_32b_asm, .-w53_ct_lookup_32b_asm

.section .note.GNU-stack,"",@progbits
