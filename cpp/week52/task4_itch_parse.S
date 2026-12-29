.intel_syntax noprefix

.section .rodata
.p2align 5
.LkSubZero:    .fill 32, 1, 0xD0          // -'0' (mod 256)
.LkBiasSub:    .fill 32, 1, 0x50          // -128 - '0' (0x80 - 0x30)
.LkMaxDigit:   .fill 32, 1, 0x89          // -128 + 9
.LkMul10_1:    .fill 16, 2, 0x010A        // bytes [10, 1]
.LkMul100_1:   .fill  8, 4, 0x00010064    // words [100, 1]
.LkMul10000_1: .fill  8, 4, 0x00012710    // words [10000, 1]

// 256-entry L1d-resident LUT mapping raw side_flags byte -> packed [0, side, flags, valid=1]
.p2align 6
.LkSfMetaLut:
.set sf, 0
.rept 256
    .long (0x01000000 | (((sf >> 7) & 1) << 8) | ((sf & 0x7F) << 16))
    .set sf, sf + 1
.endr

.text
// size_t w52_parse_itch_batch_asm(const ItchFrame* frames, ParsedItch* out, size_t count)
//   rdi = const ItchFrame* frames  (32 bytes/frame)
//   rsi = ParsedItch* out          (32 bytes/record)
//   rdx = size_t count
// Returns number of valid parsed frames in rax.
//
// Zero-spill AVX2 + BMI2 parser: processes 2 ITCH frames (64 B in -> 64 B out) per loop
// iteration using vpmaddubsw/vpmaddwd/vpackssdw for 4x 8-digit ASCII parsing, BMI2 pext
// for non-contiguous venue/seq extraction, and direct vmovq stores for (price, qty).
.p2align 5
.globl w52_parse_itch_batch_asm
.type w52_parse_itch_batch_asm, @function
w52_parse_itch_batch_asm:
    test        rdx, rdx
    jz          .Lzero

    push        rbx
    push        rbp
    push        r12
    push        r13
    push        r14
    push        r15

    mov         rbx, rdx                        // valid_count = count (decremented only on invalid)
    mov         r11, rdx
    and         r11, 1                          // has_tail = count & 1
    and         rdx, -2                         // pair_count = count & ~1
    shl         rdx, 5                          // pair_bytes = pair_count * 32
    lea         rbp, [rdi + rdx]                // end pointer for 2-frame loop

    lea         r12, [rip + .LkSfMetaLut]
    movabs      r13, 0x0000FFFFFFFFFFFF         // 48-bit timestamp mask
    movabs      r14, 0x00F0000000F0000F         // kVenuePextMask
    movabs      r15, 0xFF0FFFFFFF0FFFF0         // kSeqPextMask

    vmovdqa     ymm1, YMMWORD PTR [rip + .LkMul10000_1]
    vmovdqa     ymm2, YMMWORD PTR [rip + .LkMul100_1]
    vmovdqa     ymm3, YMMWORD PTR [rip + .LkMul10_1]
    vmovdqa     ymm4, YMMWORD PTR [rip + .LkSubZero]
    vmovdqa     ymm5, YMMWORD PTR [rip + .LkMaxDigit]
    vmovdqa     ymm6, YMMWORD PTR [rip + .LkBiasSub]

    cmp         rdi, rbp
    jae         .Ltail

.p2align 5
.Lloop2:
    // Decode + validate 32 ASCII bytes across two frames in parallel (zero stack spills)
    vmovdqu     xmm0, XMMWORD PTR [rdi + 16]
    vinserti128 ymm0, ymm0, XMMWORD PTR [rdi + 48], 1
    vpaddb      ymm7, ymm0, ymm6
    vpaddb      ymm0, ymm0, ymm4
    vpcmpgtb    ymm7, ymm7, ymm5
    vpmovmskb   r10d, ymm7
    vpmaddubsw  ymm0, ymm0, ymm3
    vpmaddwd    ymm0, ymm0, ymm2
    vpackssdw   ymm0, ymm0, ymm0
    vpmaddwd    ymm0, ymm0, ymm1
    test        r10d, r10d
    jnz         .Lbad_pair

    // Frame 0 (hot valid path)
    movbe       rax, QWORD PTR [rdi + 0]
    movbe       r8,  QWORD PTR [rdi + 8]
    and         rax, r13
    mov         QWORD PTR [rsi + 0], rax
    pext        r9,  r8, r15
    pext        r8,  r8, r14
    mov         QWORD PTR [rsi + 8], r9
    mov         DWORD PTR [rsi + 16], r8d
    vmovq       QWORD PTR [rsi + 20], xmm0
    movzx       eax, BYTE PTR [rdi + 1]
    movzx       ecx, BYTE PTR [rdi + 0]
    or          ecx, DWORD PTR [r12 + rax * 4]
    mov         DWORD PTR [rsi + 28], ecx

    // Frame 1 (hot valid path)
    vextracti128 xmm7, ymm0, 1
    movbe       rax, QWORD PTR [rdi + 32]
    movbe       r8,  QWORD PTR [rdi + 40]
    and         rax, r13
    mov         QWORD PTR [rsi + 32], rax
    pext        r9,  r8, r15
    pext        r8,  r8, r14
    mov         QWORD PTR [rsi + 40], r9
    mov         DWORD PTR [rsi + 48], r8d
    vmovq       QWORD PTR [rsi + 52], xmm7
    movzx       eax, BYTE PTR [rdi + 33]
    movzx       ecx, BYTE PTR [rdi + 32]
    or          ecx, DWORD PTR [r12 + rax * 4]
    mov         DWORD PTR [rsi + 60], ecx

.Lnext_pair:
    add         rdi, 64
    add         rsi, 64
    cmp         rdi, rbp
    jb          .Lloop2

.Ltail:
    test        r11, r11
    jz          .Ldone

    // Odd trailing single frame (uses 128-bit XMM halves of ymm1..ymm6)
    vmovdqu     xmm0, XMMWORD PTR [rdi + 16]
    vpaddb      xmm7, xmm0, xmm6
    vpaddb      xmm0, xmm0, xmm4
    vpcmpgtb    xmm7, xmm7, xmm5
    vpmovmskb   r10d, xmm7
    vpmaddubsw  xmm0, xmm0, xmm3
    vpmaddwd    xmm0, xmm0, xmm2
    vpackssdw   xmm0, xmm0, xmm0
    vpmaddwd    xmm0, xmm0, xmm1

    movbe       rax, QWORD PTR [rdi + 0]
    movbe       r8,  QWORD PTR [rdi + 8]
    and         rax, r13
    mov         QWORD PTR [rsi + 0], rax
    pext        r9,  r8, r15
    pext        r8,  r8, r14
    mov         QWORD PTR [rsi + 8], r9
    mov         DWORD PTR [rsi + 16], r8d
    movzx       eax, BYTE PTR [rdi + 1]
    movzx       ecx, BYTE PTR [rdi + 0]
    or          ecx, DWORD PTR [r12 + rax * 4]
    test        r10d, r10d
    jnz         .Ltail_invalid
    vmovq       QWORD PTR [rsi + 20], xmm0
    mov         DWORD PTR [rsi + 28], ecx
    jmp         .Ldone

.Ltail_invalid:
    mov         QWORD PTR [rsi + 20], 0
    and         ecx, 0x00FFFFFF
    mov         DWORD PTR [rsi + 28], ecx
    dec         rbx

.Ldone:
    vzeroupper
    mov         rax, rbx
    pop         r15
    pop         r14
    pop         r13
    pop         r12
    pop         rbp
    pop         rbx
    ret

.Lzero:
    xor         eax, eax
    ret

// Cold path: at least one byte in the 2-frame pair failed ASCII digit validation.
// Kept out-of-line after .Ldone so it never pollutes the hot loop I-cache / DSB.
.Lbad_pair:
    movbe       rax, QWORD PTR [rdi + 0]
    movbe       r8,  QWORD PTR [rdi + 8]
    and         rax, r13
    mov         QWORD PTR [rsi + 0], rax
    pext        r9,  r8, r15
    pext        r8,  r8, r14
    mov         QWORD PTR [rsi + 8], r9
    mov         DWORD PTR [rsi + 16], r8d
    movzx       eax, BYTE PTR [rdi + 1]
    movzx       ecx, BYTE PTR [rdi + 0]
    or          ecx, DWORD PTR [r12 + rax * 4]
    test        r10d, 0xFFFF
    jnz         .Lf0_invalid
    vmovq       QWORD PTR [rsi + 20], xmm0
    mov         DWORD PTR [rsi + 28], ecx
    jmp         .Lf1_check

.Lf0_invalid:
    mov         QWORD PTR [rsi + 20], 0
    and         ecx, 0x00FFFFFF
    mov         DWORD PTR [rsi + 28], ecx
    dec         rbx

.Lf1_check:
    vextracti128 xmm7, ymm0, 1
    movbe       rax, QWORD PTR [rdi + 32]
    movbe       r8,  QWORD PTR [rdi + 40]
    and         rax, r13
    mov         QWORD PTR [rsi + 32], rax
    pext        r9,  r8, r15
    pext        r8,  r8, r14
    mov         QWORD PTR [rsi + 40], r9
    mov         DWORD PTR [rsi + 48], r8d
    movzx       eax, BYTE PTR [rdi + 33]
    movzx       ecx, BYTE PTR [rdi + 32]
    or          ecx, DWORD PTR [r12 + rax * 4]
    test        r10d, 0xFFFF0000
    jnz         .Lf1_invalid
    vmovq       QWORD PTR [rsi + 52], xmm7
    mov         DWORD PTR [rsi + 60], ecx
    jmp         .Lnext_pair

.Lf1_invalid:
    mov         QWORD PTR [rsi + 52], 0
    and         ecx, 0x00FFFFFF
    mov         DWORD PTR [rsi + 60], ecx
    dec         rbx
    jmp         .Lnext_pair

.size w52_parse_itch_batch_asm, .-w52_parse_itch_batch_asm
.section .note.GNU-stack,"",@progbits
