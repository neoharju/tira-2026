// The loop of the interpreter: for each row, execute the operations of the
// program until halt.
#include "vm_ops.hpp"

namespace w33::W33_VM {

#ifdef W33_VM_COUNT
#define W33_COUNT(op) ++counts.ops[static_cast<std::size_t>(op)]
#else
#define W33_COUNT(op) static_cast<void>(0)
#endif

Value run(std::span<const Instr> code, std::span<const Row> rows) {
    std::uint64_t total = 0;

    for (const Row& row : rows) {
        std::array<Value, 8> r{};
        const Instr* pc = code.data();

        for (;;) {
            const Instr in = *pc++;
            W33_COUNT(in.op);

            switch (in.op) {
                case Op::col: r[in.dst] = row[in.a]; break;
                case Op::imm: r[in.dst] = in.imm; break;
                case Op::add: r[in.dst] = op_add(r[in.a], r[in.b]); break;
                case Op::sub: r[in.dst] = op_sub(r[in.a], r[in.b]); break;
                case Op::mul: r[in.dst] = op_mul(r[in.a], r[in.b]); break;
                case Op::div: r[in.dst] = op_div(r[in.a], r[in.b]); break;
                case Op::mod: r[in.dst] = op_mod(r[in.a], r[in.b]); break;
                case Op::band: r[in.dst] = r[in.a] & r[in.b]; break;
                case Op::bor: r[in.dst] = r[in.a] | r[in.b]; break;
                case Op::bxor: r[in.dst] = r[in.a] ^ r[in.b]; break;
                case Op::shl: r[in.dst] = op_shl(r[in.a], r[in.b]); break;
                case Op::shr: r[in.dst] = op_shr(r[in.a], r[in.b]); break;
                case Op::lt: r[in.dst] = r[in.a] < r[in.b]; break;
                case Op::le: r[in.dst] = r[in.a] <= r[in.b]; break;
                case Op::eq: r[in.dst] = r[in.a] == r[in.b]; break;
                case Op::ne: r[in.dst] = r[in.a] != r[in.b]; break;
                case Op::min: r[in.dst] = op_min(r[in.a], r[in.b]); break;
                case Op::max: r[in.dst] = op_max(r[in.a], r[in.b]); break;
                case Op::abs: r[in.dst] = op_abs(r[in.a]); break;
                case Op::neg: r[in.dst] = op_sub(0, r[in.a]); break;
                case Op::mix: r[in.dst] = op_mix(r[in.a], r[in.b]); break;
                case Op::jz:
                    if (r[in.a] == 0) pc = code.data() + in.imm;
                    break;
                case Op::jmp: pc = code.data() + in.imm; break;
                case Op::halt: goto next_row;
            }
        }

    next_row:
        total += static_cast<std::uint64_t>(r[0]);
    }

    return static_cast<Value>(total);
}

}  // namespace w33::W33_VM
