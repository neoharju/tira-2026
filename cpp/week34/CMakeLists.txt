add_library(w34 STATIC
  orders.cpp baseline.cpp task1_popcount.cpp task2_hex.cpp task3_filter.cpp task4_expand.cpp task5_decode.cpp
  task6_columns.cpp)
target_link_libraries(w34 PUBLIC common)
target_include_directories(w34 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

# The baselines and the tasks with intrinsics are compiled without automatic vectorization.
set_source_files_properties(baseline.cpp task1_popcount.cpp task2_hex.cpp task3_filter.cpp task4_expand.cpp task5_decode.cpp
                            task6_columns.cpp PROPERTIES COMPILE_OPTIONS "${TIRA_NO_VECTORIZE}")

# Tasks 7 and 8 use std::simd (C++26, <simd>). The standard library of GCC has
# it from GCC 16 on. With another compiler (Clang in the tsan preset, an older
# GCC), the build takes simd_stub.cpp, and the tests of the two tasks do nothing.
if(CMAKE_CXX_COMPILER_ID STREQUAL "GNU" AND CMAKE_CXX_COMPILER_VERSION VERSION_GREATER_EQUAL 16)
  add_library(w34_simd OBJECT task7_min_max.cpp task8_query_simd.cpp simd_yes.cpp)
  # -std=c++26 comes after the -std=c++23 of the other files, and the last one counts.
  target_compile_options(w34_simd PRIVATE -std=c++26 ${TIRA_NO_VECTORIZE})
else()
  message(STATUS "week 34: no <simd> with this compiler, tasks 7 and 8 are not built (use GCC 16)")
  add_library(w34_simd OBJECT simd_stub.cpp)
endif()
target_link_libraries(w34_simd PRIVATE common)
target_include_directories(w34_simd PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})

add_executable(w34_test test.cpp ../common/test_main.cpp)
target_link_libraries(w34_test PRIVATE w34 w34_simd doctest::doctest)

add_executable(w34_bench bench.cpp)
target_link_libraries(w34_bench PRIVATE w34 w34_simd)

foreach(task RANGE 1 8)
  add_test(NAME w34.task${task} COMMAND w34_test "--test-case=task${task}*")
endforeach()
