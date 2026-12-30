add_library(w51 STATIC
  baseline.cpp
  task1_pack.cpp
  task2_avx2_6x16.S task2_avx2_6x16.cpp
  task3_avx512_14x32.S task3_avx512_14x32.cpp
  task4_prefetch.S task4_prefetch.cpp
  task5_blis_gemm.cpp
  task6_q4_vnni.S task6_q4_vnni.cpp
  task7_tmac_lut.S task7_tmac_lut.cpp
  task8_fused_epilogue.cpp)
target_link_libraries(w51 PUBLIC common)
target_include_directories(w51 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

add_executable(w51_test test.cpp)
target_link_libraries(w51_test PRIVATE w51 tira_test_main doctest::doctest)

add_executable(w51_bench bench.cpp)
target_link_libraries(w51_bench PRIVATE w51)

foreach(task RANGE 1 8)
  add_test(NAME w51.task${task} COMMAND w51_test "--test-case=task${task}*")
endforeach()
