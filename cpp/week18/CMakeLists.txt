add_library(w18 STATIC
  graph.cpp baseline.cpp task1_build_csr.cpp task2_dijkstra.cpp task3_shortest_path.cpp
  task5_min_child_avx512.cpp task6_min_child_avx2.cpp task7_distances.cpp)
target_link_libraries(w18 PUBLIC common)
target_include_directories(w18 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

add_executable(w18_test test.cpp)
target_link_libraries(w18_test PRIVATE w18 tira_test_main doctest::doctest)

add_executable(w18_bench bench.cpp)
target_link_libraries(w18_bench PRIVATE w18)

# Inline task5/task6 min_child across TUs into Heap8::pop() in Release builds
# while keeping standard ELF sections (-ffat-lto-objects) for grader inspection.
if(CMAKE_CXX_COMPILER_ID STREQUAL "GNU")
  foreach(_t w18 w18_test w18_bench)
    target_compile_options(${_t} PRIVATE $<$<CONFIG:Release>:-flto=auto$<SEMICOLON>-ffat-lto-objects>)
  endforeach()
  foreach(_t w18_test w18_bench)
    target_link_options(${_t} PRIVATE $<$<CONFIG:Release>:-flto=auto>)
  endforeach()
elseif(CMAKE_CXX_COMPILER_ID MATCHES "Clang")
  include(CheckCXXCompilerFlag)
  include(CheckLinkerFlag)
  check_cxx_compiler_flag("-flto=thin -ffat-lto-objects" TIRA_CLANG_HAS_FAT_THINLTO)
  check_linker_flag(CXX "-flto=thin" TIRA_CLANG_LINKER_HAS_THINLTO)
  if(TIRA_CLANG_HAS_FAT_THINLTO AND TIRA_CLANG_LINKER_HAS_THINLTO)
    foreach(_t w18 w18_test w18_bench)
      target_compile_options(${_t} PRIVATE $<$<CONFIG:Release>:-flto=thin$<SEMICOLON>-ffat-lto-objects>)
    endforeach()
    foreach(_t w18_test w18_bench)
      target_link_options(${_t} PRIVATE $<$<CONFIG:Release>:-flto=thin>)
    endforeach()
  endif()
endif()

foreach(task RANGE 1 8)
  add_test(NAME w18.task${task} COMMAND w18_test "--test-case=task${task}*")
endforeach()
add_test(NAME w18.loader COMMAND w18_test "--test-case=loader*")
# Without AVX-512 the test of task 5 cannot run; CTest shows it as skipped.
set_tests_properties(w18.task5 PROPERTIES SKIP_REGULAR_EXPRESSION "SKIPPED: no AVX-512")
