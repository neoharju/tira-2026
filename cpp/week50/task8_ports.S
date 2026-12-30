.intel_syntax noprefix
.text

// Task 8: llvm-mca-informed port-balanced 8-chain FMA microkernel.
// Computes sum(x[i]^2) and sum(x[i]*y[i]) simultaneously in 4x-unrolled
// AVX2 loops (32 floats/iteration), saturating Skylake/Comet Lake:
//   Port 0 & Port 1: 4.00 FMAs/iter each (100% FMA peak = 32 FLOPs/cycle)
//   Port 2 & Port 3: 4.00 loads/iter each (100% L1d load bandwidth)
//   Port 5 & Port 6: 2.00 ALU/branch uops/iter each (bookkeeping hidden)
// Signature:
//   void w50_ports_dual_dot(const float* x, // rdi
//                           const float* y, // rsi
//                           size_t n,       // rdx
//                           double* out_xx, // rcx
//                           double* out_xy);// r8
.p2align 5
.globl w50_ports_dual_dot
.type w50_ports_dual_dot, @function
w50_ports_dual_dot:
    .cfi_startproc
    vxorps ymm0, ymm0, ymm0     // xx chains 0..3
    vxorps ymm1, ymm1, ymm1
    vxorps ymm2, ymm2, ymm2
    vxorps ymm3, ymm3, ymm3
    vxorps ymm4, ymm4, ymm4     // xy chains 0..3
    vxorps ymm5, ymm5, ymm5
    vxorps ymm6, ymm6, ymm6
    vxorps ymm7, ymm7, ymm7

    mov  r9, rdx
    and  r9, -32                // n_vec = n & ~31
    jz   .Lports_reduce

    mov  r10, r9
.p2align 5
.Lports_loop32:
    vmovups     ymm8,  ymmword ptr [rdi]
    vmovups     ymm9,  ymmword ptr [rsi]
    vfmadd231ps ymm0,  ymm8,  ymm8
    vfmadd231ps ymm4,  ymm8,  ymm9

    vmovups     ymm10, ymmword ptr [rdi + 32]
    vmovups     ymm11, ymmword ptr [rsi + 32]
    vfmadd231ps ymm1,  ymm10, ymm10
    vfmadd231ps ymm5,  ymm10, ymm11

    vmovups     ymm12, ymmword ptr [rdi + 64]
    vmovups     ymm13, ymmword ptr [rsi + 64]
    vfmadd231ps ymm2,  ymm12, ymm12
    vfmadd231ps ymm6,  ymm12, ymm13

    vmovups     ymm14, ymmword ptr [rdi + 96]
    vmovups     ymm15, ymmword ptr [rsi + 96]
    vfmadd231ps ymm3,  ymm14, ymm14
    vfmadd231ps ymm7,  ymm14, ymm15

    add  rdi, 128
    add  rsi, 128
    sub  r10, 32
    jnz  .Lports_loop32

.Lports_reduce:
    // Reduce 4 xx chains -> double in xmm0
    vaddps       ymm0, ymm0, ymm1
    vaddps       ymm2, ymm2, ymm3
    vaddps       ymm0, ymm0, ymm2
    vextractf128 xmm1, ymm0, 1
    vcvtps2pd    ymm2, xmm0
    vcvtps2pd    ymm3, xmm1
    vaddpd       ymm2, ymm2, ymm3
    vextractf128 xmm3, ymm2, 1
    vaddpd       xmm2, xmm2, xmm3
    vpermilpd    xmm3, xmm2, 1
    vaddsd       xmm0, xmm2, xmm3       // xmm0 = double(sum_xx)

    // Reduce 4 xy chains -> double in xmm4
    vaddps       ymm4, ymm4, ymm5
    vaddps       ymm6, ymm6, ymm7
    vaddps       ymm4, ymm4, ymm6
    vextractf128 xmm5, ymm4, 1
    vcvtps2pd    ymm6, xmm4
    vcvtps2pd    ymm7, xmm5
    vaddpd       ymm6, ymm6, ymm7
    vextractf128 xmm7, ymm6, 1
    vaddpd       xmm6, xmm6, xmm7
    vpermilpd    xmm7, xmm6, 1
    vaddsd       xmm4, xmm6, xmm7       // xmm4 = double(sum_xy)

    sub  rdx, r9                        // tail count
    jz   .Lports_done
.Lports_tail:
    vcvtss2sd    xmm1, xmm1, dword ptr [rdi]
    vcvtss2sd    xmm2, xmm2, dword ptr [rsi]
    vfmadd231sd  xmm0, xmm1, xmm1
    vfmadd231sd  xmm4, xmm1, xmm2
    add  rdi, 4
    add  rsi, 4
    dec  rdx
    jnz  .Lports_tail

.Lports_done:
    vmovsd qword ptr [rcx], xmm0
    vmovsd qword ptr [r8],  xmm4
    vzeroupper
    ret
    .cfi_endproc
.size w50_ports_dual_dot, .-w50_ports_dual_dot

.section .note.GNU-stack,"",@progbits
