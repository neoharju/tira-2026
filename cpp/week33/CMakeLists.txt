add_library(w33 STATIC
  machine.cpp workload.cpp baseline.cpp baseline_scalar.cpp task2_latency.cpp task3_sum.cpp task4_partition.cpp
  task5_transpose8.cpp task6_transpose.cpp task7_train.cpp task8_poly.cpp)
target_link_libraries(w33 PUBLIC common)
target_include_directories(w33 PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

# The scalar baselines and the SIMD tasks are compiled without automatic vectorization.
set_source_files_properties(baseline_scalar.cpp task3_sum.cpp task5_transpose8.cpp task6_transpose.cpp task8_poly.cpp
                            PROPERTIES COMPILE_OPTIONS "${TIRA_NO_VECTORIZE}")

# ---------------------------------------------------------------- Task 7
#
# The interpreter (vm_run.cpp and vm_ops.cpp) is compiled several times, with
# different options, into different namespaces:
# w33_vm(<target> <namespace> <sources> <options>...).
set(vm_sources vm_run.cpp vm_ops.cpp)
function(w33_vm target namespace sources)
  add_library(${target} OBJECT ${sources})
  target_link_libraries(${target} PRIVATE common)
  target_include_directories(${target} PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})
  target_compile_definitions(${target} PRIVATE W33_VM=${namespace})
  target_compile_options(${target} PRIVATE ${ARGN})
endfunction()

w33_vm(w33_vm_plain vm_plain "${vm_sources}")
w33_vm(w33_vm_count vm_count "${vm_sources}" -DW33_VM_COUNT)  # with counters of the executed operations, for the tests
set(w33_vms w33_vm_plain w33_vm_count)

# Link-time optimization and profile-guided optimization, with GCC in the
# release preset only (the other presets have sanitizers, and Clang has other options).
if(CMAKE_CXX_COMPILER_ID STREQUAL "GNU" AND CMAKE_BUILD_TYPE STREQUAL "Release")
  set(w33_builds ON)
  w33_vm(w33_vm_lto vm_lto "${vm_sources}" -flto=auto)
  list(APPEND w33_vms w33_vm_lto)

  set(profile ${CMAKE_CURRENT_BINARY_DIR}/profile)
  foreach(v vm_pgo vm_lto_pgo)
    if(v STREQUAL "vm_lto_pgo")
      set(lto -flto=auto)
    else()
      set(lto "")
    endif()

    # Step 1: the interpreter with counters (-fprofile-generate), and a program
    # that runs train() of task 7 on it. Link ONLY workload.cpp, task7_train.cpp,
    # and the instrumented interpreter (never the full w33 library).
    # -fprofile-prefix-path makes the names of the profile files the same in step 1 and step 3.
    w33_vm(w33_${v}_gen ${v} "${vm_sources}" ${lto} -fprofile-generate -fprofile-update=single
      -fprofile-dir=${profile}/${v} -fprofile-prefix-path=${CMAKE_CURRENT_BINARY_DIR}/CMakeFiles/w33_${v}_gen.dir)
    add_executable(w33_train_${v} train_main.cpp workload.cpp task7_train.cpp)
    target_compile_definitions(w33_train_${v} PRIVATE W33_VM=${v})
    target_include_directories(w33_train_${v} PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})
    target_link_libraries(w33_train_${v} PRIVATE common w33_${v}_gen)
    target_link_options(w33_train_${v} PRIVATE ${lto} -fprofile-generate)

    # Step 2: the training run. The program writes the profile when it ends.
    add_custom_command(OUTPUT ${profile}/${v}.stamp
      COMMAND ${CMAKE_COMMAND} -E rm -rf ${profile}/${v}
      COMMAND w33_train_${v}
      COMMAND ${CMAKE_COMMAND} -E touch ${profile}/${v}.stamp
      DEPENDS w33_train_${v}
      COMMENT "Task 7: the training run of ${v}")
    add_custom_target(w33_profile_${v} DEPENDS ${profile}/${v}.stamp)

    # Step 3: the interpreter again, optimized with the profile (-fprofile-use).
    # Each source is a file with one line that includes the real source. The
    # build makes that file again after each training run. Thus a new profile
    # compiles the interpreter again.
    set(wrappers "")
    foreach(s ${vm_sources})
      file(CONFIGURE OUTPUT ${CMAKE_CURRENT_BINARY_DIR}/wrap/${s} CONTENT "#include \"${CMAKE_CURRENT_SOURCE_DIR}/${s}\"\n" @ONLY)
      add_custom_command(OUTPUT ${CMAKE_CURRENT_BINARY_DIR}/${v}/${s}
        COMMAND ${CMAKE_COMMAND} -E copy ${CMAKE_CURRENT_BINARY_DIR}/wrap/${s} ${CMAKE_CURRENT_BINARY_DIR}/${v}/${s}
        DEPENDS ${CMAKE_CURRENT_BINARY_DIR}/wrap/${s} ${profile}/${v}.stamp)
      list(APPEND wrappers ${CMAKE_CURRENT_BINARY_DIR}/${v}/${s})
    endforeach()
    w33_vm(w33_${v} ${v} "${wrappers}" ${lto} -fprofile-use -fprofile-dir=${profile}/${v}
      -fprofile-prefix-path=${CMAKE_CURRENT_BINARY_DIR}/CMakeFiles/w33_${v}.dir/${v}
      -Wno-missing-profile -Wno-error=coverage-mismatch)
    add_dependencies(w33_${v} w33_profile_${v})
    list(APPEND w33_vms w33_${v})
  endforeach()
endif()

add_executable(w33_test test.cpp)
target_link_libraries(w33_test PRIVATE w33 w33_vm_plain w33_vm_count tira_test_main doctest::doctest)

add_executable(w33_bench bench.cpp)
target_link_libraries(w33_bench PRIVATE w33 ${w33_vms})
if(w33_builds)
  target_compile_definitions(w33_bench PRIVATE W33_HAS_BUILDS)
  target_link_options(w33_bench PRIVATE -flto=auto)  # for the objects of vm_lto and vm_lto_pgo
endif()

foreach(task RANGE 1 8)
  add_test(NAME w33.task${task} COMMAND w33_test "--test-case=task${task}*")
endforeach()
