// A place for code that several of your tasks need. For example, the tasks 1 and 2 both send parts of an array to the GPU and back. The grader
// takes this file together with your task files. If you put a whole kernel here, make it static, because several of your files include this one.
#pragma once
#include <cuda/algorithm>
#include <cuda/buffer>
#include <cuda/launch>

#include "gpu.hpp"
#include "tasks.hpp"

namespace w48 {}
