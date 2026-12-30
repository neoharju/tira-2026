.intel_syntax noprefix
.text

// void w52_cldemote_line(const void* addr)
// Demotes the cache line containing `addr` toward shared LLC for fast peer handoff.
// Caller MUST verify tira::asm_util::has_cldemote() before calling.
.p2align 4
.globl w52_cldemote_line
.type w52_cldemote_line, @function
w52_cldemote_line:
    cldemote [rdi]
    ret
.size w52_cldemote_line, .-w52_cldemote_line

// void w52_prefetchw_line(void* addr)
// Acquires MESI Exclusive/Modified ownership ahead of a store to cut RFO stalls.
.p2align 4
.globl w52_prefetchw_line
.type w52_prefetchw_line, @function
w52_prefetchw_line:
    prefetchw [rdi]
    ret
.size w52_prefetchw_line, .-w52_prefetchw_line

// void w52_pause_once(void)
.p2align 4
.globl w52_pause_once
.type w52_pause_once, @function
w52_pause_once:
    pause
    ret
.size w52_pause_once, .-w52_pause_once

.section .note.GNU-stack,"",@progbits
