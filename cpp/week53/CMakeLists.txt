add_library(w53 STATIC
  baseline.cpp
  task1_jit.cpp
  task2_consttime.S
  task2_consttime.cpp
  task3_stitch.S
  task3_stitch.cpp
  task4_gfni.S
  task4_gfni.cpp
  task5_pagesafe_strlen.S
  task5_pagesafe_strlen.cpp
  task6_ifunc.S
  task6_ifunc.cpp
  task7_memcpy.S
  task7_memcpy.cpp
  task8_capstone.cpp)
target_link_libraries(w53 PUBLIC common)
target_include_directories(w53 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

add_executable(w53_test test.cpp)
target_link_libraries(w53_test PRIVATE w53 tira_test_main doctest::doctest)

add_executable(w53_bench bench.cpp)
target_link_libraries(w53_bench PRIVATE w53)

foreach(task RANGE 1 8)
  add_test(NAME w53.task${task} COMMAND w53_test "--test-case=task${task}*")
endforeach()
