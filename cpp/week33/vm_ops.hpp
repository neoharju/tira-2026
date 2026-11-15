// The operations of the interpreter (vm_ops.cpp), in the namespace of the
// current build of the interpreter. Only vm_run.cpp and vm_ops.cpp use this file.
#pragma once
#include "vm.hpp"

#ifndef W33_VM
#error "the build sets W33_VM to the namespace of this build of the interpreter"
#endif

namespace w33::W33_VM {

Value op_add(Value x, Value y);
Value op_sub(Value x, Value y);
Value op_mul(Value x, Value y);
Value op_div(Value x, Value y);
Value op_mod(Value x, Value y);
Value op_shl(Value x, Value y);
Value op_shr(Value x, Value y);
Value op_min(Value x, Value y);
Value op_max(Value x, Value y);
Value op_abs(Value x);
Value op_mix(Value x, Value y);

}  // namespace w33::W33_VM
