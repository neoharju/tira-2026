// Task 1: Mini x86-64 Runtime JIT Compiler (~170 lines emitting raw AVX2+FMA machine code
// into W^X mmap/mprotect executable memory, specializing dimension K, scale, and bias).
#include "tasks.hpp"

#include <sys/mman.h>
#include <unistd.h>

#include <bit>
#include <cstring>
#include <stdexcept>
#include <utility>

namespace w53 {

namespace {

class X64Emitter {
public:
    void u8(std::uint8_t b) { code_.push_back(b); }
    void u32(std::uint32_t v) {
        for (int i = 0; i < 4; ++i) u8(static_cast<std::uint8_t>((v >> (8 * i)) & 0xFFu));
    }
    void i32(std::int32_t v) { u32(static_cast<std::uint32_t>(v)); }

    std::size_t pos() const noexcept { return code_.size(); }
    const std::vector<std::uint8_t>& bytes() const noexcept { return code_; }

    void patch_i32(std::size_t offset, std::int32_t v) {
        const auto u = static_cast<std::uint32_t>(v);
        for (std::size_t i = 0; i < 4; ++i) code_[offset + i] = static_cast<std::uint8_t>((u >> (8 * i)) & 0xFFu);
    }

    // Emit ModRM + optional disp8/disp32 for [base + disp] (base in 0..7, not rsp/rbp)
    void modrm_mem(std::uint8_t reg, std::uint8_t base, std::int32_t disp) {
        if (disp == 0) {
            u8(static_cast<std::uint8_t>((reg << 3) | base));
        } else if (disp >= -128 && disp <= 127) {
            u8(static_cast<std::uint8_t>(0x40u | (reg << 3) | base));
            u8(static_cast<std::uint8_t>(static_cast<std::int8_t>(disp)));
        } else {
            u8(static_cast<std::uint8_t>(0x80u | (reg << 3) | base));
            i32(disp);
        }
    }

    // vxorps ymm_d, ymm_d, ymm_d  (VEX.256.0F.WIG 57 /r)
    void vxorps_ymm(std::uint8_t d) {
        u8(0xC5);
        u8(static_cast<std::uint8_t>(0x80u | ((~d & 0xFu) << 3) | 0x04u));
        u8(0x57);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | d));
    }

    // vmovups ymm_d, [base + disp]  (VEX.256.0F.WIG 10 /r)
    void vmovups_load_ymm(std::uint8_t d, std::uint8_t base, std::int32_t disp) {
        u8(0xC5);
        u8(0xFC);
        u8(0x10);
        modrm_mem(d, base, disp);
    }

    // vfmadd231ps ymm_acc, ymm_src, [base + disp]  (VEX.256.66.0F38.W0 B8 /r)
    void vfmadd231ps_ymm_mem(std::uint8_t acc, std::uint8_t src, std::uint8_t base, std::int32_t disp) {
        u8(0xC4);
        u8(0xE2);
        u8(static_cast<std::uint8_t>(((~src & 0xFu) << 3) | 0x05u));
        u8(0xB8);
        modrm_mem(acc, base, disp);
    }

    // vaddps ymm_d, ymm_a, ymm_b  (VEX.256.0F.WIG 58 /r)
    void vaddps_ymm(std::uint8_t d, std::uint8_t a, std::uint8_t b) {
        u8(0xC5);
        u8(static_cast<std::uint8_t>(0x80u | ((~a & 0xFu) << 3) | 0x04u));
        u8(0x58);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | b));
    }

    // vextractf128 xmm_d, ymm_s, 1  (VEX.256.66.0F3A.W0 19 /r 01)
    void vextractf128_hi(std::uint8_t d, std::uint8_t s) {
        u8(0xC4);
        u8(0xE3);
        u8(0x7D);
        u8(0x19);
        u8(static_cast<std::uint8_t>(0xC0u | (s << 3) | d));
        u8(0x01);
    }

    // vaddps xmm_d, xmm_a, xmm_b  (VEX.128.0F.WIG 58 /r)
    void vaddps_xmm(std::uint8_t d, std::uint8_t a, std::uint8_t b) {
        u8(0xC5);
        u8(static_cast<std::uint8_t>(0x80u | ((~a & 0xFu) << 3)));
        u8(0x58);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | b));
    }

    // vhaddps xmm_d, xmm_a, xmm_b  (VEX.128.F2.0F.WIG 7C /r)
    void vhaddps_xmm(std::uint8_t d, std::uint8_t a, std::uint8_t b) {
        u8(0xC5);
        u8(static_cast<std::uint8_t>(0x80u | ((~a & 0xFu) << 3) | 0x03u));
        u8(0x7C);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | b));
    }

    // vmovss xmm_d, [base + disp]  (VEX.LIG.F3.0F.WIG 10 /r)
    void vmovss_load(std::uint8_t d, std::uint8_t base, std::int32_t disp) {
        u8(0xC5);
        u8(0xFA);
        u8(0x10);
        modrm_mem(d, base, disp);
    }

    // vfmadd231ss xmm_acc, xmm_src, [base + disp]  (VEX.LIG.66.0F38.W0 B9 /r)
    void vfmadd231ss_mem(std::uint8_t acc, std::uint8_t src, std::uint8_t base, std::int32_t disp) {
        u8(0xC4);
        u8(0xE2);
        u8(static_cast<std::uint8_t>(((~src & 0xFu) << 3) | 0x01u));
        u8(0xB9);
        modrm_mem(acc, base, disp);
    }

    // mov eax, imm32 ; vmovd xmm_d, eax  (VEX.128.66.0F.W0 6E /r)
    void load_imm_f32(std::uint8_t d, float val) {
        u8(0xB8);
        u32(std::bit_cast<std::uint32_t>(val));
        u8(0xC5);
        u8(0xF9);
        u8(0x6E);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | 0u));
    }

    // vfmadd213ss xmm_d, xmm_mul, xmm_add  (VEX.LIG.66.0F38.W0 A9 /r)
    void vfmadd213ss(std::uint8_t d, std::uint8_t mul, std::uint8_t add) {
        u8(0xC4);
        u8(0xE2);
        u8(static_cast<std::uint8_t>(((~mul & 0xFu) << 3) | 0x01u));
        u8(0xA9);
        u8(static_cast<std::uint8_t>(0xC0u | (d << 3) | add));
    }

    // mov ecx, imm32
    void mov_ecx_imm32(std::uint32_t v) {
        u8(0xB9);
        u32(v);
    }

    // add r64, imm32 (r in 0..7)
    void add_r64_imm32(std::uint8_t r, std::int32_t imm) {
        u8(0x48);
        u8(0x81);
        u8(static_cast<std::uint8_t>(0xC0u | r));
        i32(imm);
    }

    // dec ecx ; jnz target_pos
    void dec_ecx_jnz(std::size_t target_pos) {
        u8(0xFF);
        u8(0xC9);
        u8(0x0F);
        u8(0x85);
        const auto rel = static_cast<std::int32_t>(static_cast<std::ptrdiff_t>(target_pos) -
                                                   static_cast<std::ptrdiff_t>(pos() + 4));
        i32(rel);
    }

    void vzeroupper() {
        u8(0xC5);
        u8(0xF8);
        u8(0x77);
    }
    void ret() { u8(0xC3); }

private:
    std::vector<std::uint8_t> code_;
};

constexpr std::uint8_t kRegRdi = 7;
constexpr std::uint8_t kRegRsi = 6;

}  // namespace

JitScaledDot::JitScaledDot(std::size_t k, float scale, float bias) {
    X64Emitter e;
    // Zero 4 independent AVX2 accumulators ymm0..ymm3 (hides 4-cycle FMA latency)
    e.vxorps_ymm(0);
    e.vxorps_ymm(1);
    e.vxorps_ymm(2);
    e.vxorps_ymm(3);

    std::size_t offset_elems = 0;
    const std::size_t blocks32 = k / 32;

    if (blocks32 > 0 && k <= 256) {
        // Fully unrolled specialization: zero loop counter, zero branches
        for (std::size_t b = 0; b < blocks32; ++b) {
            const auto base_off = static_cast<std::int32_t>(offset_elems * 4);
            for (std::uint8_t lane = 0; lane < 4; ++lane) {
                const std::int32_t d = base_off + static_cast<std::int32_t>(lane) * 32;
                e.vmovups_load_ymm(static_cast<std::uint8_t>(4 + lane), kRegRdi, d);
                e.vfmadd231ps_ymm_mem(lane, static_cast<std::uint8_t>(4 + lane), kRegRsi, d);
            }
            offset_elems += 32;
        }
    } else if (blocks32 > 0) {
        // Specialized counted loop for larger K (32 floats = 128 bytes/iter)
        e.mov_ecx_imm32(static_cast<std::uint32_t>(blocks32));
        const std::size_t loop_top = e.pos();
        for (std::uint8_t lane = 0; lane < 4; ++lane) {
            const std::int32_t d = static_cast<std::int32_t>(lane) * 32;
            e.vmovups_load_ymm(static_cast<std::uint8_t>(4 + lane), kRegRdi, d);
            e.vfmadd231ps_ymm_mem(lane, static_cast<std::uint8_t>(4 + lane), kRegRsi, d);
        }
        e.add_r64_imm32(kRegRdi, 128);
        e.add_r64_imm32(kRegRsi, 128);
        e.dec_ecx_jnz(loop_top);
        // After loop, rdi/rsi already point to the tail; reset relative offset to 0
        offset_elems = 0;
    }

    // Specialized exact 8-float tail (0..3 chunks, no runtime tail branch)
    const std::size_t rem_after_32 = k % 32;
    const std::size_t tail8 = rem_after_32 / 8;
    for (std::size_t t = 0; t < tail8; ++t) {
        const auto d = static_cast<std::int32_t>((offset_elems + t * 8) * 4);
        e.vmovups_load_ymm(4, kRegRdi, d);
        e.vfmadd231ps_ymm_mem(static_cast<std::uint8_t>(t & 3u), 4, kRegRsi, d);
    }
    offset_elems += tail8 * 8;

    // Reduce 4 YMM accumulators -> scalar float in xmm0
    e.vaddps_ymm(0, 0, 1);
    e.vaddps_ymm(2, 2, 3);
    e.vaddps_ymm(0, 0, 2);
    e.vextractf128_hi(1, 0);
    e.vaddps_xmm(0, 0, 1);
    e.vhaddps_xmm(0, 0, 0);
    e.vhaddps_xmm(0, 0, 0);

    // Specialized exact scalar tail (0..7 elements, baked into instruction stream)
    const std::size_t rem_scalar = k % 8;
    for (std::size_t s = 0; s < rem_scalar; ++s) {
        const auto d = static_cast<std::int32_t>((offset_elems + s) * 4);
        e.vmovss_load(4, kRegRdi, d);
        e.vfmadd231ss_mem(0, 4, kRegRsi, d);
    }

    // Apply baked runtime scale and bias: xmm0 = xmm0 * scale + bias
    e.load_imm_f32(4, scale);
    e.load_imm_f32(5, bias);
    e.vfmadd213ss(0, 4, 5);
    e.vzeroupper();
    e.ret();

    raw_code_ = e.bytes();
    code_size_ = raw_code_.size();
    const long page = sysconf(_SC_PAGESIZE);
    const std::size_t page_sz = page > 0 ? static_cast<std::size_t>(page) : 4096u;
    map_size_ = ((code_size_ + page_sz - 1u) / page_sz) * page_sz;

    // Strict W^X: map RW, copy machine code, then flip to RX before executing
    void* p = mmap(nullptr, map_size_, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (p == MAP_FAILED) {
        throw std::runtime_error("mmap failed for JIT buffer");
    }
    std::memcpy(p, raw_code_.data(), code_size_);
    if (mprotect(p, map_size_, PROT_READ | PROT_EXEC) != 0) {
        munmap(p, map_size_);
        throw std::runtime_error("mprotect(PROT_READ|PROT_EXEC) failed for JIT buffer");
    }
    mem_ = p;
    fn_ = reinterpret_cast<Fn>(p);
}

JitScaledDot::~JitScaledDot() {
    if (mem_ != nullptr) {
        munmap(mem_, map_size_);
    }
}

JitScaledDot::JitScaledDot(JitScaledDot&& other) noexcept
    : mem_(std::exchange(other.mem_, nullptr)),
      map_size_(std::exchange(other.map_size_, 0)),
      code_size_(std::exchange(other.code_size_, 0)),
      fn_(std::exchange(other.fn_, nullptr)),
      raw_code_(std::move(other.raw_code_)) {}

JitScaledDot& JitScaledDot::operator=(JitScaledDot&& other) noexcept {
    if (this != &other) {
        if (mem_ != nullptr) munmap(mem_, map_size_);
        mem_ = std::exchange(other.mem_, nullptr);
        map_size_ = std::exchange(other.map_size_, 0);
        code_size_ = std::exchange(other.code_size_, 0);
        fn_ = std::exchange(other.fn_, nullptr);
        raw_code_ = std::move(other.raw_code_);
    }
    return *this;
}

float JitScaledDot::operator()(const float* x, const float* w) const noexcept { return fn_(x, w); }

}  // namespace w53
