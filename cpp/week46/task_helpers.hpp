// A place for code that several of your tasks need. For example, the tasks 1, 2 and 4 all multiply 32 queries by 32 vectors. The
// grader takes this file together with your task files. If you put a whole kernel here, make it static, because several of your
// files include this one.
#pragma once
#include <cuda/launch>
#include <cuda/warp>

#include "matrix_unit.hpp"
#include "tasks.hpp"

namespace w46 {}
