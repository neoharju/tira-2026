.intel_syntax noprefix
.text

// int w52_umwait_once_asm(const uint64_t* addr, uint64_t expected,
//                         uint64_t deadline_tsc, uint32_t control)
// Arms user-space address monitor on [rdi], re-checks *addr == expected, and if equal
// executes UMWAIT until a store modifies the monitored cache line or TSC reaches deadline.
// Returns: 0 if *addr changed before wait, 1 if woke by store/event (CF=0), 2 if deadline expired (CF=1).
// Caller MUST verify tira::asm_util::has_waitpkg() before calling.
.p2align 4
.globl w52_umwait_once_asm
.type w52_umwait_once_asm, @function
w52_umwait_once_asm:
    umonitor rdi
    mov     rax, [rdi]
    cmp     rax, rsi
    jne     .Lchanged_immediately
    mov     r8d, ecx          // control hint (0 = C0.2 deeper, 1 = C0.1 fast wake)
    mov     eax, edx          // low 32 bits of TSC deadline
    shr     rdx, 32           // high 32 bits of TSC deadline in edx
    umwait  r8d
    setc    al
    movzx   eax, al
    inc     eax               // 1 = woke before deadline, 2 = deadline reached
    ret
.Lchanged_immediately:
    xor     eax, eax
    ret
.size w52_umwait_once_asm, .-w52_umwait_once_asm

// int w52_tpause_until_asm(uint64_t deadline_tsc, uint32_t control)
// Enters low-power wait state until TSC reaches deadline_tsc.
// Returns 1 if deadline expired (CF=1), 0 if woken early by an event/interrupt.
// Caller MUST verify tira::asm_util::has_waitpkg() before calling.
.p2align 4
.globl w52_tpause_until_asm
.type w52_tpause_until_asm, @function
w52_tpause_until_asm:
    mov     ecx, esi          // control hint in ecx
    mov     eax, edi          // low 32 bits of TSC deadline
    mov     rdx, rdi
    shr     rdx, 32           // high 32 bits of TSC deadline
    tpause  ecx
    setc    al
    movzx   eax, al
    ret
.size w52_tpause_until_asm, .-w52_tpause_until_asm

.section .note.GNU-stack,"",@progbits
