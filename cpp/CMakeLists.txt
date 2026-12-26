cmake_minimum_required(VERSION 3.25)
project(tira_cpp LANGUAGES CXX)

# C++23 without compiler extensions, for every target.
set(CMAKE_CXX_STANDARD 23)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)  # for clangd and clang-tidy
set(CMAKE_CXX_FLAGS_RELEASE "-O3 -g -DNDEBUG")  # -g lets perf and gdb show source lines

add_compile_options($<$<COMPILE_LANGUAGE:CXX>:-Wall$<SEMICOLON>-Wextra$<SEMICOLON>-Wpedantic$<SEMICOLON>-Wshadow>)
option(TIRA_WERROR "Make warnings into errors (the CI uses this)" OFF)
if(TIRA_WERROR)
  add_compile_options($<$<COMPILE_LANGUAGE:CXX>:-Werror>)
endif()

option(TIRA_REQUIRE_ALL "Stop if this computer cannot build weeks 17-40 (the CI uses this)" OFF)
option(TIRA_GPU "Build weeks 41-49 CUDA targets instead of CPU targets (the presets gpu and gpu-debug; needs CUDA)" OFF)
option(TIRA_GPU_CHECK "Run the tests of weeks 41-49 in compute-sanitizer (the gpu-debug preset)" OFF)

set(TIRA_SANITIZE "" CACHE STRING "Sanitizers to build with, for example address;undefined or thread")
option(TIRA_FUZZ "Build the libFuzzer targets (with Clang; the fuzz preset)" OFF)
if(TIRA_SANITIZE)
  list(JOIN TIRA_SANITIZE "," sanitizers)
  # Not every compiler has the sanitizers (GCC on a Mac, for example, depends on the version). The build
  # works without them, but then nothing finds the memory errors.
  include(CheckCXXSourceCompiles)
  set(CMAKE_REQUIRED_FLAGS -fsanitize=${sanitizers})
  check_cxx_source_compiles("extern \"C\" int LLVMFuzzerTestOneInput(const unsigned char*, decltype(sizeof(0))) { return 0; } int main() { return 0; }" TIRA_HAS_SANITIZERS)
  unset(CMAKE_REQUIRED_FLAGS)
  if(NOT TIRA_HAS_SANITIZERS)
    message(WARNING "This compiler cannot build with -fsanitize=${sanitizers}, so the tests will not find memory errors. The grader will. See cpp/README.md.")
    set(TIRA_SANITIZE "")
  endif()
endif()
if(TIRA_SANITIZE)
  add_compile_options(-fsanitize=${sanitizers} -fno-omit-frame-pointer)
  add_link_options(-fsanitize=${sanitizers})
  if("undefined" IN_LIST TIRA_SANITIZE)
    add_compile_options(-fno-sanitize-recover=undefined)  # stop at the first error
  endif()
  if("thread" IN_LIST TIRA_SANITIZE OR "fuzzer-no-link" IN_LIST TIRA_SANITIZE)
    add_compile_options(-O1)  # ThreadSanitizer and fuzzing are very slow without optimization
  endif()
  if("fuzzer-no-link" IN_LIST TIRA_SANITIZE AND CMAKE_CXX_COMPILER_ID MATCHES "Clang")
    # With AddressSanitizer at -O1, Clang cannot vectorize some `omp simd`
    # loops, and it warns about each of them. Speed does not matter when fuzzing.
    add_compile_options(-Wno-pass-failed)
  endif()
endif()

# doctest: an installed copy if there is one, otherwise the single header.
find_package(doctest 2.4 QUIET)
if(NOT doctest_FOUND)
  set(doctest_dir ${CMAKE_BINARY_DIR}/_deps/doctest)
  if(NOT EXISTS ${doctest_dir}/doctest/doctest.h)
    file(DOWNLOAD https://raw.githubusercontent.com/doctest/doctest/v2.4.12/doctest/doctest.h
         ${doctest_dir}/doctest/doctest.h
         EXPECTED_HASH SHA256=94029a7d32da24a56249658147dbd2b33ff0b9ed665295cbbaf19aafff5b0ced
         STATUS status)
    list(GET status 0 code)
    if(NOT code EQUAL 0)
      message(FATAL_ERROR "Could not download doctest.h: ${status}. Install doctest (for example the package doctest-dev) and try again.")
    endif()
  endif()
  add_library(doctest INTERFACE)
  target_include_directories(doctest SYSTEM INTERFACE ${doctest_dir})
  # doctest 2.4.12 includes <ciso646> under Clang, which emits a C++20 #warning in libstdc++ 15+.
  target_compile_options(doctest INTERFACE "$<$<CXX_COMPILER_ID:Clang>:-Wno-#warnings>")
  add_library(doctest::doctest ALIAS doctest)
else()
  set_property(TARGET doctest::doctest APPEND PROPERTY INTERFACE_COMPILE_OPTIONS "$<$<CXX_COMPILER_ID:Clang>:-Wno-#warnings>")
endif()

enable_testing()

# ---------------------------------------------------------------- Part VI
if(TIRA_GPU)
  include(cmake/gpu.cmake)
  return()
endif()

# Compile doctest's main() once per preset instead of once per week executable.
add_library(tira_test_main OBJECT common/test_main.cpp)
target_link_libraries(tira_test_main PRIVATE doctest::doctest)

# ---------------------------------------------------------------- Parts I and II
#
# Weeks 1-16 use only the standard library, so they build on any computer with
# GCC 15 or newer. The tests print containers, and this needs the formatting of
# ranges. The code has no threads: the tsan preset, which uses Clang and perhaps
# an older standard library, leaves these weeks out.
if(NOT "thread" IN_LIST TIRA_SANITIZE)
  include(CheckCXXSourceCompiles)
  set(CMAKE_REQUIRED_FLAGS -std=c++23)
  check_cxx_source_compiles("#include <print>\n#include <vector>\nint main() { std::println(\"{}\", std::vector{1, 2, 3}); }" TIRA_HAS_CXX23_LIBRARY)
  unset(CMAKE_REQUIRED_FLAGS)
  if(TIRA_HAS_CXX23_LIBRARY)
    add_library(basics INTERFACE)
    target_include_directories(basics INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/common)
    # The starting code does not use its parameters yet, and an int is good enough for the size of a list.
    target_compile_options(basics INTERFACE -Wno-unused-parameter -Wno-sign-compare)

    # A week: the files with the tasks, and the tests in test.cpp. Each task has 10 seconds.
    function(tira_week week)
      add_executable(w${week}_test test.cpp ../common/memory.cpp ${ARGN})
      target_link_libraries(w${week}_test PRIVATE basics tira_test_main doctest::doctest)
      foreach(task RANGE 1 8)
        add_test(NAME w${week}.task${task} COMMAND w${week}_test "--test-case=task${task}*")
        set_tests_properties(w${week}.task${task} PROPERTIES TIMEOUT 10)
      endforeach()
    endfunction()

    add_subdirectory(play)
    foreach(week 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16)
      if(EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/week${week})
        add_subdirectory(week${week})
      endif()
    endforeach()
  else()
    message(WARNING "Weeks 1-16 are not built, because the standard library of ${CMAKE_CXX_COMPILER} is too old. They need GCC 15 or newer: see cpp/README.md.")
  endif()
endif()

# ---------------------------------------------------------------- Parts III-V
#
# From week 17 on, all code may use AVX2, FMA and BMI2 (x86-64-v3, Intel
# Haswell and AMD Zen or newer) and OpenMP. Functions that use AVX-512 say so
# with [[gnu::target("avx512f")]].
include(CheckCXXCompilerFlag)
check_cxx_compiler_flag(-march=x86-64-v3 TIRA_HAS_X86_64_V3)
find_package(OpenMP)
find_package(Threads)
if(NOT (TIRA_HAS_X86_64_V3 AND OpenMP_CXX_FOUND AND Threads_FOUND))
  if(TIRA_REQUIRE_ALL)
    message(FATAL_ERROR "Weeks 17-40 need an x86-64 CPU and OpenMP.")
  endif()
  message(STATUS "Only weeks 1-16 are built: from week 17 on, the code needs an x86-64 CPU and OpenMP.")
  return()
endif()
add_compile_options(-march=x86-64-v3)

add_library(common INTERFACE)
target_include_directories(common INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/common)
target_link_libraries(common INTERFACE OpenMP::OpenMP_CXX Threads::Threads)

# Under Clang ThreadSanitizer, link LLVM Archer (libarcher.so) so libomp reports
# OpenMP fork/join/barrier happens-before edges to TSan via OMPT and avoids false positives.
if("thread" IN_LIST TIRA_SANITIZE AND CMAKE_CXX_COMPILER_ID MATCHES "Clang")
  string(REGEX MATCH "^[0-9]+" _tira_clang_major "${CMAKE_CXX_COMPILER_VERSION}")
  find_library(TIRA_ARCHER_LIB
    NAMES archer
    HINTS "/usr/lib/llvm-${_tira_clang_major}/lib" "/usr/lib/x86_64-linux-gnu"
  )
  if(TIRA_ARCHER_LIB)
    get_filename_component(_tira_archer_dir "${TIRA_ARCHER_LIB}" DIRECTORY)
    message(STATUS "Using LLVM Archer for OpenMP ThreadSanitizer support: ${TIRA_ARCHER_LIB}")
    target_link_options(common INTERFACE
      "SHELL:-Wl,--push-state,--no-as-needed ${TIRA_ARCHER_LIB} -Wl,--pop-state"
      "LINKER:-rpath,${_tira_archer_dir}"
    )
  else()
    message(WARNING "libarcher not found: OpenMP barriers may trigger ThreadSanitizer false positives.")
  endif()
endif()

# Code compiled without automatic vectorization, for scalar baselines.
if(CMAKE_CXX_COMPILER_ID MATCHES "Clang")
  set(TIRA_NO_VECTORIZE -fno-vectorize -fno-slp-vectorize)
else()
  set(TIRA_NO_VECTORIZE -fno-tree-vectorize)
endif()

add_subdirectory(week17)
add_subdirectory(week18)
add_subdirectory(week19)
add_subdirectory(week20)
add_subdirectory(week21)
add_subdirectory(week22)
add_subdirectory(week23)
add_subdirectory(week24)
add_subdirectory(week25)
add_subdirectory(week26)
add_subdirectory(week27)
add_subdirectory(week28)
add_subdirectory(week29)
add_subdirectory(week30)
add_subdirectory(week31)
add_subdirectory(week32)
add_subdirectory(week33)
add_subdirectory(week34)
add_subdirectory(week35)
add_subdirectory(week36)
add_subdirectory(week37)
add_subdirectory(week38)
add_subdirectory(week39)
add_subdirectory(week40)
add_subdirectory(week49)  # the tasks for the CPU; task 5 is in the presets gpu and gpu-debug
