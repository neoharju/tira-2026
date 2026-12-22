add_library(w36 STATIC
  table.cpp engines.cpp baseline.cpp task1_select.cpp task2_select_simd.cpp task3_nulls.cpp task5_perfect.cpp task6_join.cpp
  task7_radix_join.cpp task8_morsels.cpp)
target_link_libraries(w36 PUBLIC common)
target_include_directories(w36 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

# The task files are compiled without automatic vectorization: the speed must
# come from your code. The engines and the baselines have the normal options.
# Task 4 is a header (task4_groups.hpp): it has the options of the file that
# includes it.
set_source_files_properties(task1_select.cpp task2_select_simd.cpp task3_nulls.cpp task5_perfect.cpp task6_join.cpp
                            task7_radix_join.cpp task8_morsels.cpp PROPERTIES COMPILE_OPTIONS "${TIRA_NO_VECTORIZE}")

add_executable(w36_test test.cpp ../common/test_main.cpp)
target_link_libraries(w36_test PRIVATE w36 doctest::doctest)

add_executable(w36_bench bench.cpp)
target_link_libraries(w36_bench PRIVATE w36)

foreach(task RANGE 1 8)
  add_test(NAME w36.task${task} COMMAND w36_test "--test-case=task${task}*")
endforeach()
