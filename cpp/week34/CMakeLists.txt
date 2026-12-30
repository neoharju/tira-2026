add_library(w34 STATIC
  orders.cpp baseline.cpp task1_popcount.cpp task2_hex.cpp task3_filter.cpp task4_expand.cpp task5_decode.cpp
  task6_columns.cpp)
target_link_libraries(w34 PUBLIC common)
target_include_directories(w34 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

# The baselines and the tasks with intrinsics are compiled without automatic vectorization.
set_source_files_properties(baseline.cpp task1_popcount.cpp task2_hex.cpp task3_filter.cpp task4_expand.cpp task5_decode.cpp
                            task6_columns.cpp PROPERTIES COMPILE_OPTIONS "${TIRA_NO_VECTORIZE}")

# Tasks 7 and 8 use std::simd (C++26, <simd>). Probe compiler and standard
# library support directly rather than hardcoding a GCC version; when <simd> is
# unavailable (for example Clang in the tsan preset or GCC < 16), the build uses
# simd_stub.cpp and the tests of the two tasks report SKIPPED.
include(CheckCXXSourceCompiles)
set(CMAKE_REQUIRED_FLAGS "-std=c++26")
check_cxx_source_compiles("
  #include <simd>
  int main() {
    std::simd::vec<int> v{};
    return static_cast<int>(v.size());
  }
" W34_HAS_STD_SIMD)
unset(CMAKE_REQUIRED_FLAGS)

if(W34_HAS_STD_SIMD)
  add_library(w34_simd OBJECT task7_min_max.cpp task8_query_simd.cpp simd_yes.cpp)
  # -std=c++26 comes after the -std=c++23 of the other files, and the last one counts.
  target_compile_options(w34_simd PRIVATE -std=c++26 ${TIRA_NO_VECTORIZE})
else()
  message(STATUS "week 34: no <simd> with this compiler, tasks 7 and 8 are not built (use GCC 16)")
  add_library(w34_simd OBJECT simd_stub.cpp)
endif()
target_link_libraries(w34_simd PRIVATE common)
target_include_directories(w34_simd PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})

add_executable(w34_test test.cpp)
target_link_libraries(w34_test PRIVATE w34 w34_simd tira_test_main doctest::doctest)

add_executable(w34_bench bench.cpp)
target_link_libraries(w34_bench PRIVATE w34 w34_simd)

foreach(task RANGE 1 8)
  add_test(NAME w34.task${task} COMMAND w34_test "--test-case=task${task}*")
endforeach()
