// The operations of the interpreter. They are in their own file: without
// link-time optimization, the compiler cannot put them into the loop of run().
// Most of them have a common path and a rare path.
#include "vm_ops.hpp"

#include <limits>

namespace w33::W33_VM {

namespace {
constexpr Value lowest = std::numeric_limits<Value>::min();
constexpr Value highest = std::numeric_limits<Value>::max();
}  // namespace

#ifdef W33_VM_COUNT
Counts counts;
#define W33_RARE() ++counts.rare
#else
#define W33_RARE() static_cast<void>(0)
#endif

// The arithmetic saturates: a result that does not fit stays at the limit.
Value op_add(Value x, Value y) {
    Value r;
    if (__builtin_add_overflow(x, y, &r)) {
        W33_RARE();
        return y > 0 ? highest : lowest;
    }
    return r;
}

Value op_sub(Value x, Value y) {
    Value r;
    if (__builtin_sub_overflow(x, y, &r)) {
        W33_RARE();
        return y < 0 ? highest : lowest;
    }
    return r;
}

Value op_mul(Value x, Value y) {
    Value r;
    if (__builtin_mul_overflow(x, y, &r)) {
        W33_RARE();
        return (x < 0) == (y < 0) ? highest : lowest;
    }
    return r;
}

// A division by 0 gives 0. The one quotient that does not fit saturates.
Value op_div(Value x, Value y) {
    if (y == 0) {
        W33_RARE();
        return 0;
    }
    if (x == lowest && y == -1) {
        W33_RARE();
        return highest;
    }
    return x / y;
}

Value op_mod(Value x, Value y) {
    if (y == 0 || y == -1) {  // lowest % -1 does not fit in the CPU's division
        W33_RARE();
        return 0;
    }
    return x % y;
}

// A shift by 64 or more gives 0 (or the sign). A negative count shifts in the
// other direction.
Value op_shl(Value x, Value y) {
    if (y < 0) {
        W33_RARE();
        return y <= -64 ? (x < 0 ? -1 : 0) : x >> -y;
    }
    if (y >= 64) {
        W33_RARE();
        return 0;
    }
    return static_cast<Value>(static_cast<std::uint64_t>(x) << y);
}

Value op_shr(Value x, Value y) {
    if (y < 0) {
        W33_RARE();
        return y <= -64 ? 0 : static_cast<Value>(static_cast<std::uint64_t>(x) << -y);
    }
    if (y >= 64) {
        W33_RARE();
        return x < 0 ? -1 : 0;
    }
    return x >> y;
}

Value op_min(Value x, Value y) { return x < y ? x : y; }
Value op_max(Value x, Value y) { return x < y ? y : x; }

Value op_abs(Value x) {
    if (x == lowest) {
        W33_RARE();
        return highest;
    }
    return x < 0 ? -x : x;
}

// A hash step: the last part of MurmurHash3.
Value op_mix(Value x, Value y) {
    auto h = static_cast<std::uint64_t>(x) ^ (static_cast<std::uint64_t>(y) * 0x9E3779B97F4A7C15ULL);
    h ^= h >> 33;
    h *= 0xFF51AFD7ED558CCDULL;
    h ^= h >> 33;
    h *= 0xC4CEB9FE1A85EC53ULL;
    h ^= h >> 33;
    return static_cast<Value>(h);
}

}  // namespace w33::W33_VM
