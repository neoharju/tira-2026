#include "workload.hpp"

#include <algorithm>
#include <limits>
#include <random>

namespace w33 {

namespace {

// How often each operation occurs, in the sequence of the enumeration Op.
constexpr std::array<int, op_count> production_weights = {
    /* col */ 18, /* imm */ 10, /* add */ 16, /* sub */ 8, /* mul */ 6, /* div */ 1, /* mod */ 1, /* band */ 3,
    /* bor */ 2,  /* bxor */ 2, /* shl */ 1,  /* shr */ 2, /* lt */ 8,  /* le */ 3,  /* eq */ 3,  /* ne */ 1,
    /* min */ 2,  /* max */ 2,  /* abs */ 1,  /* neg */ 1, /* mix */ 1, /* jz */ 8,  /* jmp */ 0, /* halt */ 0};

constexpr std::array<int, op_count> selftest_weights = {
    /* col */ 2, /* imm */ 2, /* add */ 2, /* sub */ 2, /* mul */ 2, /* div */ 8, /* mod */ 8, /* band */ 2,
    /* bor */ 2, /* bxor */ 2, /* shl */ 8, /* shr */ 8, /* lt */ 2,  /* le */ 2,  /* eq */ 2,  /* ne */ 2,
    /* min */ 2, /* max */ 2,  /* abs */ 6, /* neg */ 6, /* mix */ 8, /* jz */ 2,  /* jmp */ 0, /* halt */ 0};

}  // namespace

std::vector<Instr> make_program(Mix mix, std::size_t length, std::uint64_t seed) {
    std::mt19937_64 rng(seed);
    const auto& weights = mix == Mix::production ? production_weights : selftest_weights;
    int total = 0;
    for (const int w : weights) total += w;

    std::vector<Instr> code;
    code.reserve(length + 1);

    for (std::size_t i = 0; i < length; ++i) {
        int pick = static_cast<int>(rng() % static_cast<std::uint64_t>(total));
        std::size_t op = 0;
        while (pick >= weights[op]) pick -= weights[op++];

        Instr in{static_cast<Op>(op), static_cast<std::uint8_t>(rng() % 8), static_cast<std::uint8_t>(rng() % 8),
                 static_cast<std::uint8_t>(rng() % 8), 0};
        if (in.op == Op::col) in.a = static_cast<std::uint8_t>(rng() % 4);
        if (in.op == Op::imm) {
            in.imm = mix == Mix::production ? static_cast<std::int32_t>(rng() % 100) + 1  // 1 ... 100
                                            : static_cast<std::int32_t>(rng() % 5) - 2;   // -2 ... 2
        }
        if (in.op == Op::jz) in.imm = static_cast<std::int32_t>(std::min(length, i + 2 + rng() % 4));  // a short jump forward
        code.push_back(in);
    }

    code.push_back({Op::halt, 0, 0, 0, 0});
    return code;
}

std::vector<Row> make_rows(Mix mix, std::size_t count, std::uint64_t seed) {
    std::mt19937_64 rng(seed);
    std::vector<Row> rows(count);

    for (Row& row : rows) {
        for (Value& v : row) {
            if (mix == Mix::production) {
                v = static_cast<Value>(rng() % 1000) + 1;
            } else {
                switch (rng() % 4) {
                    case 0: v = 0; break;
                    case 1: v = -1; break;
                    case 2: v = (rng() & 1) != 0 ? std::numeric_limits<Value>::min() : std::numeric_limits<Value>::max(); break;
                    default: v = static_cast<Value>(rng()); break;
                }
            }
        }
    }

    return rows;
}

bool valid(std::span<const Instr> code) {
    if (code.empty() || code.back().op != Op::halt) return false;
    if (code.size() > static_cast<std::size_t>(std::numeric_limits<std::int32_t>::max())) return false;

    for (std::size_t i = 0; i < code.size(); ++i) {
        const Instr& in = code[i];
        if (static_cast<int>(in.op) >= op_count) return false;
        if (in.dst >= 8 || in.a >= 8 || in.b >= 8) return false;
        if (in.op == Op::col && in.a >= 4) return false;
        if (in.op == Op::jz || in.op == Op::jmp) {
            // Forward only: then each program ends.
            if (in.imm <= static_cast<std::int64_t>(i) || static_cast<std::size_t>(in.imm) >= code.size()) return false;
        }
    }

    return true;
}

}  // namespace w33
