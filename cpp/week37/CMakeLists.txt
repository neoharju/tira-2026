add_library(w37 STATIC
  data.cpp exact.cpp table.cpp json.cpp utf8.cpp lz4.cpp fsst.cpp baseline.cpp task1_csv.cpp task3_json.cpp task4_integers.cpp
  task5_double.cpp task6_unpack.cpp task7_svb.cpp task8_table.cpp)
target_link_libraries(w37 PUBLIC common)
target_include_directories(w37 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

# The multiplication without carries (_mm_clmulepi64_si128) is not a part of
# x86-64-v3, but each x86-64 CPU with AVX2 has it.
target_compile_options(w37 PUBLIC -mpclmul)

# The task files are compiled without automatic vectorization: the speed must
# come from your code. Task 2 is a header (task2_strings.hpp), which json.cpp and
# task 3 include. The simple versions and the LZ4 decoders have the same options:
# they handle one byte at a time, as they are written.
set_source_files_properties(baseline.cpp json.cpp lz4.cpp task1_csv.cpp task3_json.cpp task4_integers.cpp task6_unpack.cpp
                            task7_svb.cpp task8_table.cpp PROPERTIES COMPILE_OPTIONS "${TIRA_NO_VECTORIZE}")

# In task 5 you write the function that std::from_chars and strtod already have:
# no_library.hpp makes their names an error in this file.
set_source_files_properties(task5_double.cpp PROPERTIES COMPILE_OPTIONS
                            "${TIRA_NO_VECTORIZE};-include;${CMAKE_CURRENT_SOURCE_DIR}/no_library.hpp")

add_executable(w37_test test.cpp ../common/test_main.cpp)
target_link_libraries(w37_test PRIVATE w37 doctest::doctest)

add_executable(w37_bench bench.cpp)
target_link_libraries(w37_bench PRIVATE w37)

foreach(task RANGE 1 8)
  add_test(NAME w37.task${task} COMMAND w37_test "--test-case=task${task}*")
endforeach()
# The given code of the chapter (UTF-8, LZ4 and FSST) has tests too.
add_test(NAME w37.given COMMAND w37_test "--test-case=given*")

# The libFuzzer target, in the fuzz preset only (it needs Clang).
if(TIRA_FUZZ)
  add_executable(w37_fuzz fuzz.cpp)
  target_link_libraries(w37_fuzz PRIVATE w37)
  target_link_options(w37_fuzz PRIVATE -fsanitize=fuzzer)
endif()
