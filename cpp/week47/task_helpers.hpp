// A place for code that several of your tasks need. For example, the tasks 2, 3 and 6 all have a pass that counts, a scan, and a pass
// that writes. The grader takes this file together with your task files. If you put a whole kernel here, make it static, because
// several of your files include this one.
#pragma once
#include <cuda/launch>
#include <cuda/warp>

#include "table.hpp"
#include "tasks.hpp"

namespace w47 {}
