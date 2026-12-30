add_library(w52 STATIC
  baseline.cpp
  task1_spsc_asm.S
  task1_spsc_cldemote.cpp
  task2_waitpkg.S
  task2_waitpkg.cpp
  task3_match.S
  task3_match.cpp
  task4_itch_parse.S
  task4_itch_parse.cpp
  task5_warming.cpp
  task6_ntlog.S
  task6_ntlog.cpp
  task7_mulx_adx.S
  task7_mulx_adx.cpp
  task8_t2t.cpp)
target_link_libraries(w52 PUBLIC common)
target_include_directories(w52 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

add_executable(w52_test test.cpp)
target_link_libraries(w52_test PRIVATE w52 tira_test_main doctest::doctest)

add_executable(w52_bench bench.cpp)
target_link_libraries(w52_bench PRIVATE w52)

foreach(task RANGE 1 8)
  add_test(NAME w52.task${task} COMMAND w52_test "--test-case=task${task}*")
endforeach()
