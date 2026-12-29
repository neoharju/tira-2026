add_library(w50 STATIC
  baseline.cpp
  task1_abi.S task1_abi.cpp
  task2_rdtscp.S task2_rdtscp.cpp
  task3_spill.S task3_spill.cpp
  task4_dsb.S task4_dsb.cpp
  task5_cmov.S task5_cmov.cpp
  task6_asmgoto.cpp
  task7_unpack.S task7_unpack.cpp
  task8_ports.S task8_ports.cpp)
target_link_libraries(w50 PUBLIC common)
target_include_directories(w50 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

# Compile task6_asmgoto.cpp with Intel inline-asm dialect so asm goto uses Intel syntax.
set_source_files_properties(task6_asmgoto.cpp PROPERTIES COMPILE_OPTIONS "-masm=intel")

add_executable(w50_test test.cpp)
target_link_libraries(w50_test PRIVATE w50 tira_test_main doctest::doctest)

add_executable(w50_bench bench.cpp)
target_link_libraries(w50_bench PRIVATE w50)

foreach(task RANGE 1 8)
  add_test(NAME w50.task${task} COMMAND w50_test "--test-case=task${task}*")
endforeach()
