add_library(w39 STATIC
  os.cpp file.cpp uring.cpp record.cpp frames.cpp workload.cpp baseline.cpp task4_fragmentation.cpp task5_direct.cpp
  task7_reader.cpp)
target_link_libraries(w39 PUBLIC common)
target_include_directories(w39 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

# Tasks 1, 2, 3, 6 and 8 are headers: they have the options of the files that
# include them.
add_executable(w39_test test.cpp)
target_link_libraries(w39_test PRIVATE w39 tira_test_main doctest::doctest)

add_executable(w39_bench bench.cpp)
target_link_libraries(w39_bench PRIVATE w39)

foreach(task RANGE 1 8)
  add_test(NAME w39.task${task} COMMAND w39_test "--test-case=task${task}*")
endforeach()

# Bonus: the heap of task 3 as the malloc of other programs. It brings its own copy of
# the C++ library, because the other programs can have an older one. The sanitizers
# have their own malloc.
if(NOT TIRA_SANITIZE)
  add_library(w39_malloc MODULE malloc.cpp os.cpp)
  target_link_libraries(w39_malloc PRIVATE tira_options)
  target_compile_options(w39_malloc PRIVATE $<$<COMPILE_LANGUAGE:CXX>:-march=x86-64-v3> -fvisibility=hidden -fno-builtin)
  target_link_options(w39_malloc PRIVATE -static-libstdc++ -static-libgcc -Wl,--exclude-libs,ALL)
endif()
