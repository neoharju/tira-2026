# The harness and the worked example.
add_library(w40 STATIC
  all_systems.cpp profiler.cpp usage.cpp links/links.cpp links/workload.cpp links/v0_start.cpp links/v1_log.cpp links/v2_hand_over.cpp
  links/v3_shards.cpp links/v4_top.cpp links/v5_limit.cpp)
target_link_libraries(w40 PUBLIC common ${CMAKE_DL_LIBS})
target_include_directories(w40 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
# So that the profiler can walk up the stack, also through the libraries of the program.
target_compile_options(w40 PUBLIC -fno-omit-frame-pointer)

add_executable(w40_bench bench.cpp)
target_link_libraries(w40_bench PRIVATE w40)
add_executable(w40_sweep sweep.cpp)
target_link_libraries(w40_sweep PRIVATE w40)

add_executable(w40_test test.cpp links/test.cpp ../common/test_main.cpp)
target_link_libraries(w40_test PRIVATE w40 doctest::doctest)
add_test(NAME w40.harness COMMAND w40_test "--test-case=harness*")
add_test(NAME w40.links COMMAND w40_test "--test-case=links*")
add_custom_target(w40_tests DEPENDS w40_test)  # all test programs of this week

# The four systems of the capstone are solutions of earlier weeks, so they are
# not in the public repository.
if(EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/systems/CMakeLists.txt)
  add_subdirectory(systems)
else()
  message(STATUS "Week 40: the folder cpp/week40/systems is missing, so only the worked example is built. "
                 "You get the folder from your teacher in week 40.")
endif()
