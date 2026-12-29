# Week 49 has one task for the GPU. It's in the presets gpu and gpu-debug, and all others are in the presets for the CPU.
if(TIRA_GPU)
  add_library(w49 STATIC state.cpp circuits.cpp gpu_baseline.cu task5_gpu.cu)
  target_link_libraries(w49 PUBLIC gpu_common)
  target_include_directories(w49 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
  add_executable(w49_test test_gpu.cpp ../common/gpu_test_main.cpp)
  target_link_libraries(w49_test PRIVATE w49 doctest::doctest)
  add_executable(w49_bench bench_gpu.cpp)
  target_link_libraries(w49_bench PRIVATE w49)
  if(TIRA_GPU_CHECK)
    # Run memcheck (out-of-bounds/invalid addresses), racecheck (shared-memory hazards),
    # optional synccheck (divergent barriers/warp masks), and optional initcheck (uninitialized global reads).
    set(check ${TIRA_COMPUTE_SANITIZER} --error-exitcode 1)
    add_test(NAME w49.task5 COMMAND ${check} --tool memcheck --report-api-errors explicit $<TARGET_FILE:w49_test> "--test-case=task5*")
    add_test(NAME w49.task5.races COMMAND ${check} --tool racecheck $<TARGET_FILE:w49_test> "--test-case=task5*")
    set(w49_gpu_tests w49.task5 w49.task5.races)
    if(NOT DEFINED TIRA_GPU_SYNCCHECK OR TIRA_GPU_SYNCCHECK)
      add_test(NAME w49.task5.sync COMMAND ${check} --tool synccheck $<TARGET_FILE:w49_test> "--test-case=task5*")
      list(APPEND w49_gpu_tests w49.task5.sync)
    endif()
    if(TIRA_GPU_INITCHECK)
      add_test(NAME w49.task5.init COMMAND ${check} --tool initcheck $<TARGET_FILE:w49_test> "--test-case=task5*")
      list(APPEND w49_gpu_tests w49.task5.init)
    endif()
    set_tests_properties(${w49_gpu_tests} PROPERTIES RESOURCE_LOCK gpu TIMEOUT 300)
  else()
    add_test(NAME w49.task5 COMMAND w49_test "--test-case=task5*")
    set_tests_properties(w49.task5 PROPERTIES RESOURCE_LOCK gpu TIMEOUT 300)
  endif()
  return()
endif()

add_library(w49 STATIC
  state.cpp circuits.cpp baseline.cpp task1_gate.cpp task2_gate_simd.cpp task3_gate_parallel.cpp task4_circuit.cpp task6_grover.cpp
  task7_qft.cpp task8_maxcut.cpp)
target_link_libraries(w49 PUBLIC common)
target_include_directories(w49 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

# The simple versions and the first two tasks are compiled without automatic vectorization.
set_source_files_properties(baseline.cpp task1_gate.cpp task2_gate_simd.cpp PROPERTIES COMPILE_OPTIONS "${TIRA_NO_VECTORIZE}")

add_executable(w49_test test.cpp)
target_link_libraries(w49_test PRIVATE w49 tira_test_main doctest::doctest)

add_executable(w49_bench bench.cpp)
target_link_libraries(w49_bench PRIVATE w49)

foreach(task 1 2 3 4 6 7 8)
  add_test(NAME w49.task${task} COMMAND w49_test "--test-case=task${task}*")
endforeach()
