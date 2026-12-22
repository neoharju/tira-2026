add_library(w35 STATIC
  data.cpp baseline.cpp task1_radix.cpp task2_parallel_radix.cpp task3_sort16.cpp task4_partition.cpp
  task5_partition_inplace.cpp task6_quicksort.cpp task7_samplesort.cpp task8_merge.cpp)
target_link_libraries(w35 PUBLIC common)
target_include_directories(w35 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

# The task files are compiled without automatic vectorization: the speed must
# come from your code. The baselines (the sort functions of the standard
# library) have the normal options of the preset.
set_source_files_properties(task1_radix.cpp task2_parallel_radix.cpp task3_sort16.cpp task4_partition.cpp
                            task5_partition_inplace.cpp task6_quicksort.cpp task7_samplesort.cpp task8_merge.cpp
                            PROPERTIES COMPILE_OPTIONS "${TIRA_NO_VECTORIZE}")

add_executable(w35_test test.cpp ../common/test_main.cpp)
target_link_libraries(w35_test PRIVATE w35 doctest::doctest)

add_executable(w35_bench bench.cpp)
target_link_libraries(w35_bench PRIVATE w35)

foreach(task RANGE 1 8)
  add_test(NAME w35.task${task} COMMAND w35_test "--test-case=task${task}*")
endforeach()
