add_library(w38 STATIC model.cpp cores.cpp baseline.cpp)
target_link_libraries(w38 PUBLIC common)
target_include_directories(w38 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

# The model checker runs each scenario many thousand times, so it is optimized in
# every build. Your structures are templates: they have the options of the file that
# includes them.
set_source_files_properties(model.cpp PROPERTIES COMPILE_OPTIONS "-O2")

add_executable(w38_test test.cpp ../common/test_main.cpp)
target_link_libraries(w38_test PRIVATE w38 doctest::doctest)

add_executable(w38_bench bench.cpp)
target_link_libraries(w38_bench PRIVATE w38)

# The puzzle of the chapter on your machine, and the memory orders that your
# structures need.
add_executable(w38_litmus litmus.cpp)
target_link_libraries(w38_litmus PRIVATE w38)
add_executable(w38_orders orders.cpp)
target_link_libraries(w38_orders PRIVATE w38)

add_test(NAME w38.given COMMAND w38_test "--test-case=given*")
add_test(NAME w38.bonus COMMAND w38_test "--test-case=bonus*")
foreach(task RANGE 1 8)
  add_test(NAME w38.task${task} COMMAND w38_test "--test-case=task${task}*")
endforeach()
