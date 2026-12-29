// Task 8: CPU Half Capstone — Runtime JIT-specialized Quantized INT8xFP32 MLP microkernel.
// Dynamically emits an AVX2+FMA 4-output-channel microkernel reusing each 8-float activation
// vector across 4 int8 weight rows via vpmovsxbd + vcvtdq2ps + vfmadd231ps, with a fused
// 4-channel horizontal reduction, per-channel scale+bias, and optional baked ReLU epilogue.
#include "tasks.hpp"

#include <sys/mman.h>
#include <unistd.h>

#include <algorithm>
#include <cstring>
#include <stdexcept>
#include <utility>
#include <vector>

namespace w53 {

namespace {

class MlpEmitter {
public:
    void u8(std::uint8_t b) { code_.push_back(b); }
    void u32(std::uint32_t v) {
        for (int i = 0; i < 4; ++i) u8(static_cast<std::uint8_t>((v >> (8 * i)) & 0xFFu));
    }
    void i32(std::int32_t v) { u32(static_cast<std::uint32_t>(v)); }
    std::size_t pos() const noexcept { return code_.size(); }
    const std::vector<std::uint8_t>& bytes() const noexcept { return code_; }

    void modrm_mem(std::uint8_t reg, std::uint8_t base3, std::int32_t disp) {
        if (disp == 0) {
            u8(static_cast<std::uint8_t>((reg << 3) | base3));
        } else if (disp >= -128 && disp <= 127) {
            u8(static_cast<std::uint8_t>(0x40u | (reg << 3) | base3));
            u8(static_cast<std::uint8_t>(static_cast<std::int8_t>(disp)));
        } else {
            u8(static_cast<std::uint8_t>(0x80u | (reg << 3) | base3));
            i32(disp);
        }
    }

    // lea r10, [rsi + rdx]
    void lea_r10_rsi_rdx() {
        u8(0x4C); u8(0x8D); u8(0x14); u8(0x16);
    }
    // lea r11, [r10 + rdx]
    void lea_r11_r10_rdx() {
        u8(0x4D); u8(0x8D); u8(0x1C); u8(0x12);
    }
    // lea rax, [r11 + rdx]
    void lea_rax_r11_rdx() {
        u8(0x49); u8(0x8D); u8(0x04); u8(0x13);
    }

    // vxorps ymm_d, ymm_d, ymm_d
    void vxorps_ymm(std::uint8_t d) {
        u8(0xC5);
        u8(static_cast<std::uint8_t>(0x80u | ((~d & 0xFu) << 3) | 0x04u));
        u8(0x57);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | d));
    }

    // vxorps xmm_d, xmm_d, xmm_d
    void vxorps_xmm(std::uint8_t d) {
        u8(0xC5);
        u8(static_cast<std::uint8_t>(0x80u | ((~d & 0xFu) << 3)));
        u8(0x57);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | d));
    }

    // vmovups ymm_d, [rdi + disp]
    void vmovups_load_ymm_rdi(std::uint8_t d, std::int32_t disp) {
        u8(0xC5); u8(0xFC); u8(0x10);
        modrm_mem(d, 7, disp);
    }

    // vpmovsxbd ymm_d, qword ptr [base_reg + disp]  (VEX.256.66.0F38.WIG 21 /r)
    void vpmovsxbd_ymm(std::uint8_t d, std::uint8_t base_reg, std::int32_t disp) {
        u8(0xC4);
        u8(base_reg >= 8 ? 0xC2u : 0xE2u);  // R=1, X=1, B=~(base>>3), mmmmm=2 (0F38)
        u8(0x7D);                           // W=0, vvvv=1111, L=1, pp=01 (66)
        u8(0x21);
        modrm_mem(d, static_cast<std::uint8_t>(base_reg & 7u), disp);
    }

    // vcvtdq2ps ymm_d, ymm_s  (VEX.256.0F.WIG 5B /r)
    void vcvtdq2ps_ymm(std::uint8_t d, std::uint8_t s) {
        u8(0xC5); u8(0xFC); u8(0x5B);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | s));
    }

    // vfmadd231ps ymm_acc, ymm_src1, ymm_src2  (VEX.256.66.0F38.W0 B8 /r)
    void vfmadd231ps_ymm(std::uint8_t acc, std::uint8_t src1, std::uint8_t src2) {
        u8(0xC4); u8(0xE2);
        u8(static_cast<std::uint8_t>(((~src1 & 0xFu) << 3) | 0x05u));
        u8(0xB8);
        u8(static_cast<std::uint8_t>(0xC0u | (acc << 3) | src2));
    }

    // vhaddps ymm_d, ymm_a, ymm_b  (VEX.256.F2.0F.WIG 7C /r)
    void vhaddps_ymm(std::uint8_t d, std::uint8_t a, std::uint8_t b) {
        u8(0xC5);
        u8(static_cast<std::uint8_t>(0x80u | ((~a & 0xFu) << 3) | 0x07u));
        u8(0x7C);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | b));
    }

    // vextractf128 xmm_d, ymm_s, 1
    void vextractf128_hi(std::uint8_t d, std::uint8_t s) {
        u8(0xC4); u8(0xE3); u8(0x7D); u8(0x19);
        u8(static_cast<std::uint8_t>(0xC0u | (s << 3) | d));
        u8(0x01);
    }

    // vaddps xmm_d, xmm_a, xmm_b
    void vaddps_xmm(std::uint8_t d, std::uint8_t a, std::uint8_t b) {
        u8(0xC5);
        u8(static_cast<std::uint8_t>(0x80u | ((~a & 0xFu) << 3)));
        u8(0x58);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | b));
    }

    // vmovups xmm_d, [rcx]
    void vmovups_load_xmm_rcx(std::uint8_t d) {
        u8(0xC5); u8(0xF8); u8(0x10);
        u8(static_cast<std::uint8_t>((d << 3) | 1u));
    }

    // vmovups xmm_d, [r8]
    void vmovups_load_xmm_r8(std::uint8_t d) {
        u8(0xC4); u8(0xC1); u8(0x78); u8(0x10);
        u8(static_cast<std::uint8_t>((d << 3) | 0u));
    }

    // vfmadd213ps xmm_d, xmm_mul, xmm_add  (VEX.128.66.0F38.W0 A8 /r)
    void vfmadd213ps_xmm(std::uint8_t d, std::uint8_t mul, std::uint8_t add) {
        u8(0xC4); u8(0xE2);
        u8(static_cast<std::uint8_t>(((~mul & 0xFu) << 3) | 0x01u));
        u8(0xA8);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | add));
    }

    // vmaxps xmm_d, xmm_a, xmm_b  (VEX.128.0F.WIG 5F /r)
    void vmaxps_xmm(std::uint8_t d, std::uint8_t a, std::uint8_t b) {
        u8(0xC5);
        u8(static_cast<std::uint8_t>(0x80u | ((~a & 0xFu) << 3)));
        u8(0x5F);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | b));
    }

    // vmovups [r9], xmm_s  (VEX.128.0F.WIG 11 /r, base=r9 -> B=0)
    void vmovups_store_xmm_r9(std::uint8_t s) {
        u8(0xC4); u8(0xC1); u8(0x78); u8(0x11);
        u8(static_cast<std::uint8_t>((s << 3) | 1u));
    }

    // mov edx, imm32
    void mov_edx_imm32(std::uint32_t v) { u8(0xBA); u32(v); }

    // add r64, imm8
    void add_r64_imm8(std::uint8_t r, std::int8_t imm) {
        u8(r >= 8 ? 0x49u : 0x48u);
        u8(0x83);
        u8(static_cast<std::uint8_t>(0xC0u | (r & 7u)));
        u8(static_cast<std::uint8_t>(imm));
    }

    // dec edx ; jnz target
    void dec_edx_jnz(std::size_t target) {
        u8(0xFF); u8(0xCA);
        u8(0x0F); u8(0x85);
        const auto rel = static_cast<std::int32_t>(static_cast<std::ptrdiff_t>(target) -
                                                   static_cast<std::ptrdiff_t>(pos() + 4));
        i32(rel);
    }

    void vzeroupper() { u8(0xC5); u8(0xF8); u8(0x77); }
    void ret() { u8(0xC3); }

private:
    std::vector<std::uint8_t> code_;
};

constexpr std::uint8_t kRax = 0;
constexpr std::uint8_t kRsi = 6;
constexpr std::uint8_t kRdi = 7;
constexpr std::uint8_t kR10 = 10;
constexpr std::uint8_t kR11 = 11;

}  // namespace

JitQuantizedMlp::JitQuantizedMlp(std::size_t k, bool apply_relu) : k_(k), apply_relu_(apply_relu) {
    MlpEmitter e;
    // Derive pointers for rows 1, 2, 3 from w0 (rsi) and stride (rdx)
    e.lea_r10_rsi_rdx();
    e.lea_r11_r10_rdx();
    e.lea_rax_r11_rdx();

    // Zero 4 output-channel accumulators ymm0..ymm3
    e.vxorps_ymm(0);
    e.vxorps_ymm(1);
    e.vxorps_ymm(2);
    e.vxorps_ymm(3);

    const std::size_t chunks8 = k / 8;
    const std::array<std::uint8_t, 4> row_regs{kRsi, kR10, kR11, kRax};

    if (chunks8 > 0 && k <= 128) {
        // Fully unrolled specialization for small K: zero loop overhead
        for (std::size_t c = 0; c < chunks8; ++c) {
            const auto off_x = static_cast<std::int32_t>(c * 32);
            const auto off_w = static_cast<std::int32_t>(c * 8);
            e.vmovups_load_ymm_rdi(4, off_x);
            for (std::uint8_t r = 0; r < 4; ++r) {
                e.vpmovsxbd_ymm(5, row_regs[r], off_w);
                e.vcvtdq2ps_ymm(5, 5);
                e.vfmadd231ps_ymm(r, 4, 5);
            }
        }
    } else if (chunks8 > 0) {
        // 2x unrolled loop (16 elements / iter) when chunks8 >= 2
        const std::size_t pairs16 = chunks8 / 2;
        if (pairs16 > 0) {
            e.mov_edx_imm32(static_cast<std::uint32_t>(pairs16));
            const std::size_t loop_top = e.pos();
            for (std::size_t u = 0; u < 2; ++u) {
                const auto off_x = static_cast<std::int32_t>(u * 32);
                const auto off_w = static_cast<std::int32_t>(u * 8);
                e.vmovups_load_ymm_rdi(4, off_x);
                for (std::uint8_t r = 0; r < 4; ++r) {
                    e.vpmovsxbd_ymm(5, row_regs[r], off_w);
                    e.vcvtdq2ps_ymm(5, 5);
                    e.vfmadd231ps_ymm(r, 4, 5);
                }
            }
            e.add_r64_imm8(kRdi, 64);
            e.add_r64_imm8(kRsi, 16);
            e.add_r64_imm8(kR10, 16);
            e.add_r64_imm8(kR11, 16);
            e.add_r64_imm8(kRax, 16);
            e.dec_edx_jnz(loop_top);
        }
        if ((chunks8 & 1u) != 0u) {
            e.vmovups_load_ymm_rdi(4, 0);
            for (std::uint8_t r = 0; r < 4; ++r) {
                e.vpmovsxbd_ymm(5, row_regs[r], 0);
                e.vcvtdq2ps_ymm(5, 5);
                e.vfmadd231ps_ymm(r, 4, 5);
            }
        }
    }

    // 4-channel parallel horizontal reduction -> xmm0 = [sum0, sum1, sum2, sum3]
    e.vhaddps_ymm(0, 0, 1);
    e.vhaddps_ymm(2, 2, 3);
    e.vhaddps_ymm(0, 0, 2);
    e.vextractf128_hi(1, 0);
    e.vaddps_xmm(0, 0, 1);

    // Fused scale + bias in registers
    e.vmovups_load_xmm_rcx(4);
    e.vmovups_load_xmm_r8(5);
    e.vfmadd213ps_xmm(0, 4, 5);

    // Baked activation decision (zero runtime branch)
    if (apply_relu) {
        e.vxorps_xmm(6);
        e.vmaxps_xmm(0, 0, 6);
    }

    e.vmovups_store_xmm_r9(0);
    e.vzeroupper();
    e.ret();

    const auto& bytes = e.bytes();
    code_size_ = bytes.size();
    const long page = sysconf(_SC_PAGESIZE);
    const std::size_t page_sz = page > 0 ? static_cast<std::size_t>(page) : 4096u;
    map_size_ = ((code_size_ + page_sz - 1u) / page_sz) * page_sz;

    void* p = mmap(nullptr, map_size_, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (p == MAP_FAILED) {
        throw std::runtime_error("mmap failed for MLP JIT buffer");
    }
    std::memcpy(p, bytes.data(), code_size_);
    if (mprotect(p, map_size_, PROT_READ | PROT_EXEC) != 0) {
        munmap(p, map_size_);
        throw std::runtime_error("mprotect(PROT_READ|PROT_EXEC) failed for MLP JIT buffer");
    }
    mem_ = p;
    fn_ = reinterpret_cast<MicroFn>(p);
}

JitQuantizedMlp::~JitQuantizedMlp() {
    if (mem_ != nullptr) {
        munmap(mem_, map_size_);
    }
}

JitQuantizedMlp::JitQuantizedMlp(JitQuantizedMlp&& other) noexcept
    : k_(other.k_),
      apply_relu_(other.apply_relu_),
      mem_(std::exchange(other.mem_, nullptr)),
      map_size_(std::exchange(other.map_size_, 0)),
      code_size_(std::exchange(other.code_size_, 0)),
      fn_(std::exchange(other.fn_, nullptr)) {}

JitQuantizedMlp& JitQuantizedMlp::operator=(JitQuantizedMlp&& other) noexcept {
    if (this != &other) {
        if (mem_ != nullptr) munmap(mem_, map_size_);
        k_ = other.k_;
        apply_relu_ = other.apply_relu_;
        mem_ = std::exchange(other.mem_, nullptr);
        map_size_ = std::exchange(other.map_size_, 0);
        code_size_ = std::exchange(other.code_size_, 0);
        fn_ = std::exchange(other.fn_, nullptr);
    }
    return *this;
}

void JitQuantizedMlp::forward(std::size_t m, std::size_t n, std::span<const float> x,
                              std::span<const std::int8_t> w_q, std::span<const float> scale,
                              std::span<const float> bias, std::span<float> y) const noexcept {
    const std::size_t k_vec = (k_ / 8u) * 8u;
    const std::size_t n_vec = (n / 4u) * 4u;

    for (std::size_t row = 0; row < m; ++row) {
        const float* x_row = x.data() + row * k_;
        float* y_row = y.data() + row * n;

        // Fast 4-channel JIT path when K is a multiple of 8
        if (k_vec == k_) {
            for (std::size_t col = 0; col < n_vec; col += 4) {
                fn_(x_row, w_q.data() + col * k_, k_, scale.data() + col, bias.data() + col, y_row + col);
            }
        } else {
            // Non-multiple-of-8 K: call JIT for k_vec prefix if non-empty, or scalar fallback
            for (std::size_t col = 0; col < n_vec; ++col) {
                float acc = 0.0f;
                const std::int8_t* w_row = w_q.data() + col * k_;
                for (std::size_t j = 0; j < k_; ++j) acc += x_row[j] * static_cast<float>(w_row[j]);
                float v = acc * scale[col] + bias[col];
                if (apply_relu_ && v < 0.0f) v = 0.0f;
                y_row[col] = v;
            }
        }

        // Remaining output channels (n % 4)
        for (std::size_t col = n_vec; col < n; ++col) {
            float acc = 0.0f;
            const std::int8_t* w_row = w_q.data() + col * k_;
            for (std::size_t j = 0; j < k_; ++j) acc += x_row[j] * static_cast<float>(w_row[j]);
            float v = acc * scale[col] + bias[col];
            if (apply_relu_ && v < 0.0f) v = 0.0f;
            y_row[col] = v;
        }
    }
}

}  // namespace w53
