.intel_syntax noprefix
.text

// size_t w53_pagesafe_strlen_asm(const char* s)
//   rdi = const char* s
//
// Strictly page-safe AVX2 strlen: aligns down to 32 bytes for the first chunk, advances
// to a 128-byte boundary (128 divides 4096, so a 128-byte aligned block never crosses
// a 4 KB page!), then scans 128 bytes per iteration using 4x vpminub + vpcmpeqb.
.p2align 5
.globl w53_pagesafe_strlen_asm
.type w53_pagesafe_strlen_asm, @function
w53_pagesafe_strlen_asm:
    mov     rax, rdi
    mov     rcx, rdi
    and     rax, -32                  // aligned32 = s & ~31 (always inside s's 4 KB page)
    and     ecx, 31                   // offset = s & 31

    vpxor   ymm0, ymm0, ymm0
    vpcmpeqb ymm1, ymm0, ymmword ptr [rax]
    vpmovmskb edx, ymm1
    shr     edx, cl                   // discard NUL matches preceding s
    test    edx, edx
    jnz     .Lstrlen_hit_first

    // Advance in aligned 32-byte steps until 128-byte aligned (at most 3 steps)
    add     rax, 32
.Lstrlen_align128:
    test    al, 96                    // (rax & 127) == 0? (already multiple of 32 -> check bits 5..6)
    jz      .Lstrlen_loop128
    vpcmpeqb ymm1, ymm0, ymmword ptr [rax]
    vpmovmskb edx, ymm1
    test    edx, edx
    jnz     .Lstrlen_hit_32
    add     rax, 32
    jmp     .Lstrlen_align128

    // Main loop: 128-byte aligned 4-vector scan (never crosses a 4096-byte page boundary)
.p2align 5
.Lstrlen_loop128:
    vmovdqa ymm1, ymmword ptr [rax]
    vmovdqa ymm2, ymmword ptr [rax + 32]
    vmovdqa ymm3, ymmword ptr [rax + 64]
    vmovdqa ymm4, ymmword ptr [rax + 96]
    vpminub ymm5, ymm1, ymm2
    vpminub ymm6, ymm3, ymm4
    vpminub ymm5, ymm5, ymm6
    vpcmpeqb ymm5, ymm5, ymm0
    vpmovmskb edx, ymm5
    test    edx, edx
    jnz     .Lstrlen_hit_128
    add     rax, 128
    jmp     .Lstrlen_loop128

.Lstrlen_hit_128:
    vpcmpeqb ymm1, ymm1, ymm0
    vpmovmskb edx, ymm1
    test    edx, edx
    jnz     .Lstrlen_hit_32

    vpcmpeqb ymm2, ymm2, ymm0
    vpmovmskb edx, ymm2
    test    edx, edx
    jnz     .Lstrlen_hit_64

    vpcmpeqb ymm3, ymm3, ymm0
    vpmovmskb edx, ymm3
    test    edx, edx
    jnz     .Lstrlen_hit_96

    vpcmpeqb ymm4, ymm4, ymm0
    vpmovmskb edx, ymm4
    tzcnt   edx, edx
    add     rax, 96
    sub     rax, rdi
    add     rax, rdx
    vzeroupper
    ret

.Lstrlen_hit_96:
    tzcnt   edx, edx
    add     rax, 64
    sub     rax, rdi
    add     rax, rdx
    vzeroupper
    ret

.Lstrlen_hit_64:
    tzcnt   edx, edx
    add     rax, 32
    sub     rax, rdi
    add     rax, rdx
    vzeroupper
    ret

.Lstrlen_hit_32:
    tzcnt   edx, edx
    sub     rax, rdi
    add     rax, rdx
    vzeroupper
    ret

.Lstrlen_hit_first:
    tzcnt   eax, edx
    vzeroupper
    ret
.size w53_pagesafe_strlen_asm, .-w53_pagesafe_strlen_asm

// const void* w53_pagesafe_memchr_asm(const void* s, int c, size_t n)
//   rdi = const void* s
//   esi = int c (searched byte = sil)
//   rdx = size_t n
//
// Strictly page-safe AVX2 memchr: never loads past the 32-byte aligned chunk
// containing the last valid byte (s + n - 1), and returns NULL immediately if n == 0.
.p2align 5
.globl w53_pagesafe_memchr_asm
.type w53_pagesafe_memchr_asm, @function
w53_pagesafe_memchr_asm:
    test    rdx, rdx
    jz      .Lmemchr_null

    vmovd   xmm0, esi
    vpbroadcastb ymm0, xmm0           // 32 copies of target byte

    mov     rax, rdi
    mov     rcx, rdi
    and     rax, -32                  // aligned = s & ~31
    and     ecx, 31                   // offset = s & 31

    vpcmpeqb ymm1, ymm0, ymmword ptr [rax]
    vpmovmskb r8d, ymm1
    shr     r8d, cl                   // valid matches starting at s

    // avail = 32 - offset (in [1..32])
    mov     r9d, 32
    sub     r9d, ecx
    cmp     rdx, r9
    jbe     .Lmemchr_check_clipped_first

    test    r8d, r8d
    jnz     .Lmemchr_found_first

    // Advance past first chunk: rem = n - avail
    sub     rdx, r9
    add     rax, 32

.p2align 5
.Lmemchr_loop:
    vpcmpeqb ymm1, ymm0, ymmword ptr [rax]
    vpmovmskb r8d, ymm1
    cmp     rdx, 32
    jbe     .Lmemchr_check_clipped_tail
    test    r8d, r8d
    jnz     .Lmemchr_found_aligned
    add     rax, 32
    sub     rdx, 32
    jmp     .Lmemchr_loop

.Lmemchr_check_clipped_first:
    test    r8d, r8d
    jz      .Lmemchr_null_vzero
    tzcnt   r8d, r8d
    cmp     r8, rdx
    jae     .Lmemchr_null_vzero
    lea     rax, [rdi + r8]
    vzeroupper
    ret

.Lmemchr_found_first:
    tzcnt   r8d, r8d
    lea     rax, [rdi + r8]
    vzeroupper
    ret

.Lmemchr_check_clipped_tail:
    test    r8d, r8d
    jz      .Lmemchr_null_vzero
    tzcnt   r8d, r8d
    cmp     r8, rdx
    jae     .Lmemchr_null_vzero
    add     rax, r8
    vzeroupper
    ret

.Lmemchr_found_aligned:
    tzcnt   r8d, r8d
    add     rax, r8
    vzeroupper
    ret

.Lmemchr_null_vzero:
    vzeroupper
.Lmemchr_null:
    xor     eax, eax
    ret
.size w53_pagesafe_memchr_asm, .-w53_pagesafe_memchr_asm

.section .note.GNU-stack,"",@progbits
