.intel_syntax noprefix
.text

// Task 2: Fixed 64-op/iteration micro-benchmark chains in Intel syntax for
// measuring true hardware instruction latency and reciprocal throughput
// without compiler constant-folding or reordering.

// 64 serial 64-bit ADD instructions (true latency = 1.0 core cycle/op).
.p2align 5
.globl w50_lat_add
.type w50_lat_add, @function
w50_lat_add:
    .cfi_startproc
    mov  rax, 1
    mov  rdx, 3
    test rdi, rdi
    jz   .Llat_add_done
.p2align 5
.Llat_add_loop:
    .rept 64
    add  rax, rdx
    .endr
    dec  rdi
    jnz  .Llat_add_loop
.Llat_add_done:
    ret
    .cfi_endproc
.size w50_lat_add, .-w50_lat_add

// 64 independent 64-bit ADD instructions across 8 GPRs (reciprocal throughput).
.p2align 5
.globl w50_tput_add
.type w50_tput_add, @function
w50_tput_add:
    .cfi_startproc
    mov  rax, 1
    mov  rcx, 2
    mov  rdx, 3
    mov  rsi, 4
    mov  r8,  5
    mov  r9,  6
    mov  r10, 7
    mov  r11, 8
    test rdi, rdi
    jz   .Ltput_add_done
.p2align 5
.Ltput_add_loop:
    .rept 8
    add  rax, 1
    add  rcx, 1
    add  rdx, 1
    add  rsi, 1
    add  r8,  1
    add  r9,  1
    add  r10, 1
    add  r11, 1
    .endr
    dec  rdi
    jnz  .Ltput_add_loop
.Ltput_add_done:
    add  rax, rcx
    add  rdx, rsi
    add  r8,  r9
    add  r10, r11
    add  rax, rdx
    add  r8,  r10
    add  rax, r8
    ret
    .cfi_endproc
.size w50_tput_add, .-w50_tput_add

// 64 serial 64-bit IMUL instructions (latency = 3.0 core cycles/op on Intel/AMD).
.p2align 5
.globl w50_lat_imul
.type w50_lat_imul, @function
w50_lat_imul:
    .cfi_startproc
    mov  rax, 1
    mov  rdx, 3
    test rdi, rdi
    jz   .Llat_imul_done
.p2align 5
.Llat_imul_loop:
    .rept 64
    imul rax, rdx
    .endr
    dec  rdi
    jnz  .Llat_imul_loop
.Llat_imul_done:
    ret
    .cfi_endproc
.size w50_lat_imul, .-w50_lat_imul

// 64 independent 64-bit IMUL instructions across 8 GPRs (reciprocal throughput = 1.0 cyc/op).
.p2align 5
.globl w50_tput_imul
.type w50_tput_imul, @function
w50_tput_imul:
    .cfi_startproc
    mov  rax, 1
    mov  rcx, 3
    mov  rdx, 5
    mov  rsi, 7
    mov  r8,  9
    mov  r9,  11
    mov  r10, 13
    mov  r11, 15
    test rdi, rdi
    jz   .Ltput_imul_done
.p2align 5
.Ltput_imul_loop:
    .rept 8
    imul rax, rax, 3
    imul rcx, rcx, 3
    imul rdx, rdx, 3
    imul rsi, rsi, 3
    imul r8,  r8,  3
    imul r9,  r9,  3
    imul r10, r10, 3
    imul r11, r11, 3
    .endr
    dec  rdi
    jnz  .Ltput_imul_loop
.Ltput_imul_done:
    add  rax, rcx
    add  rdx, rsi
    add  r8,  r9
    add  r10, r11
    add  rax, rdx
    add  r8,  r10
    add  rax, r8
    ret
    .cfi_endproc
.size w50_tput_imul, .-w50_tput_imul

// 64 serial 256-bit AVX2 FMA instructions (latency = 4.0 cyc/op on Skylake/Comet Lake).
.p2align 5
.globl w50_lat_fma
.type w50_lat_fma, @function
w50_lat_fma:
    .cfi_startproc
    vxorps ymm0, ymm0, ymm0
    mov    eax, 0x3F800000      // 1.0f
    vmovd  xmm1, eax
    vbroadcastss ymm1, xmm1
    mov    eax, 0x3A83126F      // 0.001f (stays well-normalized)
    vmovd  xmm2, eax
    vbroadcastss ymm2, xmm2
    test   rdi, rdi
    jz     .Llat_fma_done
.p2align 5
.Llat_fma_loop:
    .rept 64
    vfmadd231ps ymm0, ymm1, ymm2
    .endr
    dec  rdi
    jnz  .Llat_fma_loop
.Llat_fma_done:
    vmovd eax, xmm0
    vzeroupper
    ret
    .cfi_endproc
.size w50_lat_fma, .-w50_lat_fma

// 64 independent 256-bit AVX2 FMA instructions across 10 YMM chains (0.5 cyc/op
// on both 4-cycle Skylake/Comet Lake and 5-cycle Haswell/Zen/Sapphire Rapids).
.p2align 5
.globl w50_tput_fma
.type w50_tput_fma, @function
w50_tput_fma:
    .cfi_startproc
    vxorps ymm0, ymm0, ymm0
    vxorps ymm1, ymm1, ymm1
    vxorps ymm2, ymm2, ymm2
    vxorps ymm3, ymm3, ymm3
    vxorps ymm4, ymm4, ymm4
    vxorps ymm5, ymm5, ymm5
    vxorps ymm6, ymm6, ymm6
    vxorps ymm7, ymm7, ymm7
    vxorps ymm8, ymm8, ymm8
    vxorps ymm9, ymm9, ymm9
    mov    eax, 0x3F800000      // 1.0f
    vmovd  xmm10, eax
    vbroadcastss ymm10, xmm10
    mov    eax, 0x3A83126F      // 0.001f
    vmovd  xmm11, eax
    vbroadcastss ymm11, xmm11
    test   rdi, rdi
    jz     .Ltput_fma_done
.p2align 5
.Ltput_fma_loop:
    .rept 6
    vfmadd231ps ymm0, ymm10, ymm11
    vfmadd231ps ymm1, ymm10, ymm11
    vfmadd231ps ymm2, ymm10, ymm11
    vfmadd231ps ymm3, ymm10, ymm11
    vfmadd231ps ymm4, ymm10, ymm11
    vfmadd231ps ymm5, ymm10, ymm11
    vfmadd231ps ymm6, ymm10, ymm11
    vfmadd231ps ymm7, ymm10, ymm11
    vfmadd231ps ymm8, ymm10, ymm11
    vfmadd231ps ymm9, ymm10, ymm11
    .endr
    vfmadd231ps ymm0, ymm10, ymm11
    vfmadd231ps ymm1, ymm10, ymm11
    vfmadd231ps ymm2, ymm10, ymm11
    vfmadd231ps ymm3, ymm10, ymm11
    dec  rdi
    jnz  .Ltput_fma_loop
.Ltput_fma_done:
    vaddps ymm0, ymm0, ymm1
    vaddps ymm2, ymm2, ymm3
    vaddps ymm4, ymm4, ymm5
    vaddps ymm6, ymm6, ymm7
    vaddps ymm8, ymm8, ymm9
    vaddps ymm0, ymm0, ymm2
    vaddps ymm4, ymm4, ymm6
    vaddps ymm0, ymm0, ymm4
    vaddps ymm0, ymm0, ymm8
    vmovd  eax, xmm0
    vzeroupper
    ret
    .cfi_endproc
.size w50_tput_fma, .-w50_tput_fma

.section .note.GNU-stack,"",@progbits
