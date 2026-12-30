cmake_minimum_required(VERSION 3.25)
project(tira_cpp LANGUAGES CXX)

# C++23 without compiler extensions, for every target.
set(CMAKE_CXX_STANDARD 23)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)  # for clangd and clang-tidy

option(TIRA_WERROR "Make warnings into errors (the CI uses this)" OFF)
option(TIRA_REQUIRE_ALL "Stop if this computer cannot build weeks 17-40 (the CI uses this)" OFF)
option(TIRA_GPU "Build weeks 41-49 CUDA targets instead of CPU targets (the presets gpu and gpu-debug; needs CUDA)" OFF)
option(TIRA_GPU_CHECK "Run the tests of weeks 41-49 in compute-sanitizer (the gpu-debug preset)" OFF)

set(TIRA_SANITIZE "" CACHE STRING "Sanitizers to build with, for example address;undefined or thread")
option(TIRA_FUZZ "Build the libFuzzer targets (with Clang; the fuzz preset)" OFF)

# Shared target-scoped compiler/linker options (avoids global add_compile_options
# and preserves user CMAKE_CXX_FLAGS_RELEASE overrides while ensuring -g in Release).
add_library(tira_options INTERFACE)
target_compile_options(tira_options INTERFACE
  $<$<AND:$<COMPILE_LANGUAGE:CXX>,$<CXX_COMPILER_ID:GNU,Clang,AppleClang>>:-Wall;-Wextra;-Wpedantic;-Wshadow>
  $<$<AND:$<COMPILE_LANGUAGE:CXX>,$<CXX_COMPILER_ID:GNU,Clang,AppleClang>,$<CONFIG:Release>>:-g>
)
if(TIRA_WERROR)
  target_compile_options(tira_options INTERFACE
    $<$<AND:$<COMPILE_LANGUAGE:CXX>,$<CXX_COMPILER_ID:GNU,Clang,AppleClang>>:-Werror>
  )
endif()

if(TIRA_SANITIZE)
  list(JOIN TIRA_SANITIZE "," sanitizers)
  string(MAKE_C_IDENTIFIER "${sanitizers}" _tira_san_id)
  set(_tira_san_var "TIRA_HAS_SANITIZERS_${_tira_san_id}")
  # Not every compiler has all sanitizers (e.g. GCC on macOS). Fail hard for CI,
  # fuzz, and tsan presets so broken runtimes never silently pass without checks.
  include(CheckCXXSourceCompiles)
  set(CMAKE_REQUIRED_FLAGS -fsanitize=${sanitizers})
  check_cxx_source_compiles(
    "extern \"C\" int LLVMFuzzerTestOneInput(const unsigned char*, decltype(sizeof(0))) { return 0; } int main() { return 0; }"
    ${_tira_san_var})
  unset(CMAKE_REQUIRED_FLAGS)
  if(NOT ${_tira_san_var})
    if(TIRA_REQUIRE_ALL OR TIRA_FUZZ OR "thread" IN_LIST TIRA_SANITIZE)
      message(FATAL_ERROR "This compiler cannot build with -fsanitize=${sanitizers}. See cpp/README.md.")
    endif()
    message(WARNING "This compiler cannot build with -fsanitize=${sanitizers}, so the tests will not find memory errors. The grader will. See cpp/README.md.")
    set(TIRA_SANITIZE "")
  endif()
endif()
if(TIRA_SANITIZE)
  target_compile_options(tira_options INTERFACE $<$<COMPILE_LANGUAGE:CXX>:-fsanitize=${sanitizers};-fno-omit-frame-pointer>)
  target_link_options(tira_options INTERFACE -fsanitize=${sanitizers})
  if("undefined" IN_LIST TIRA_SANITIZE)
    target_compile_options(tira_options INTERFACE $<$<COMPILE_LANGUAGE:CXX>:-fno-sanitize-recover=undefined>)  # stop at the first error
  endif()
  if("thread" IN_LIST TIRA_SANITIZE OR "fuzzer-no-link" IN_LIST TIRA_SANITIZE)
    target_compile_options(tira_options INTERFACE $<$<COMPILE_LANGUAGE:CXX>:-O1>)  # ThreadSanitizer and fuzzing are very slow without optimization
  endif()
  if("fuzzer-no-link" IN_LIST TIRA_SANITIZE AND CMAKE_CXX_COMPILER_ID MATCHES "Clang")
    # With AddressSanitizer at -O1, Clang cannot vectorize some `omp simd`
    # loops, and it warns about each of them. Speed does not matter when fuzzing.
    target_compile_options(tira_options INTERFACE $<$<COMPILE_LANGUAGE:CXX>:-Wno-pass-failed>)
  endif()
endif()

# Enable libstdc++ bounds/precondition assertions in Debug, TSan, and Fuzz presets
# (GCC 15 enables this automatically at -O0, but NOT at -O1 used by tsan/fuzz, nor on Clang/older GCC).
target_compile_definitions(tira_options INTERFACE
  $<$<AND:$<COMPILE_LANGUAGE:CXX>,$<OR:$<CONFIG:Debug>,$<BOOL:${TIRA_SANITIZE}>>,$<CXX_COMPILER_ID:GNU,Clang,AppleClang>>:_GLIBCXX_ASSERTIONS>
)

# doctest: an installed copy if there is one, otherwise the single header (staged atomically).
find_package(doctest 2.4 QUIET)
if(NOT doctest_FOUND)
  set(doctest_dir ${CMAKE_BINARY_DIR}/_deps/doctest)
  set(doctest_header ${doctest_dir}/doctest/doctest.h)
  set(doctest_sha256 "94029a7d32da24a56249658147dbd2b33ff0b9ed665295cbbaf19aafff5b0ced")
  set(doctest_ok FALSE)
  if(EXISTS "${doctest_header}")
    file(SHA256 "${doctest_header}" _doctest_existing_sha)
    if(_doctest_existing_sha STREQUAL "${doctest_sha256}")
      set(doctest_ok TRUE)
    else()
      file(REMOVE "${doctest_header}")
    endif()
  endif()
  if(NOT doctest_ok)
    file(MAKE_DIRECTORY "${doctest_dir}/doctest")
    set(doctest_tmp "${doctest_header}.tmp")
    file(DOWNLOAD https://raw.githubusercontent.com/doctest/doctest/v2.4.12/doctest/doctest.h
         "${doctest_tmp}"
         EXPECTED_HASH SHA256=${doctest_sha256}
         TLS_VERIFY ON
         TIMEOUT 60
         STATUS status)
    list(GET status 0 code)
    if(NOT code EQUAL 0)
      file(REMOVE "${doctest_tmp}")
      message(FATAL_ERROR "Could not download doctest.h: ${status}. Install doctest (for example the package doctest-dev) and try again.")
    endif()
    file(RENAME "${doctest_tmp}" "${doctest_header}")
  endif()
  add_library(doctest INTERFACE)
  target_include_directories(doctest SYSTEM INTERFACE ${doctest_dir})
  # doctest 2.4.12 includes <ciso646> under Clang, which emits a C++20 #warning in libstdc++ 15+.
  target_compile_options(doctest INTERFACE "$<$<AND:$<COMPILE_LANGUAGE:CXX>,$<CXX_COMPILER_ID:Clang>>:-Wno-#warnings>")
  add_library(doctest::doctest ALIAS doctest)
else()
  set_property(TARGET doctest::doctest APPEND PROPERTY INTERFACE_COMPILE_OPTIONS "$<$<AND:$<COMPILE_LANGUAGE:CXX>,$<CXX_COMPILER_ID:Clang>>:-Wno-#warnings>")
endif()

enable_testing()

# ---------------------------------------------------------------- Part VI
if(TIRA_GPU)
  include(cmake/gpu.cmake)
  return()
endif()

# Compile doctest's main() once per preset instead of once per week executable.
add_library(tira_test_main OBJECT common/test_main.cpp)
target_link_libraries(tira_test_main PRIVATE tira_options doctest::doctest)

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
    target_link_libraries(basics INTERFACE tira_options)
    # The starting code does not use its parameters yet, and an int is good enough for the size of a list.
    target_compile_options(basics INTERFACE
      $<$<AND:$<COMPILE_LANGUAGE:CXX>,$<CXX_COMPILER_ID:GNU,Clang,AppleClang>>:-Wno-unused-parameter;-Wno-sign-compare>
    )

    # Compile memory.cpp once as an OBJECT library so global operator new/delete overrides
    # are always linked into w01_test..w16_test without pulling doctest.h 16 times.
    add_library(tira_memory OBJECT common/memory.cpp)
    target_include_directories(tira_memory PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/common)
    target_link_libraries(tira_memory PRIVATE tira_options)

    # A week: the files with the tasks, and the tests in test.cpp. Each task has 10 seconds.
    function(tira_week week)
      add_executable(w${week}_test test.cpp ${ARGN})
      target_link_libraries(w${week}_test PRIVATE basics tira_memory tira_test_main doctest::doctest)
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

add_library(common INTERFACE)
target_include_directories(common INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/common)
target_compile_options(common INTERFACE $<$<COMPILE_LANGUAGE:CXX>:-march=x86-64-v3>)
target_link_libraries(common INTERFACE tira_options OpenMP::OpenMP_CXX Threads::Threads)

# Under Clang ThreadSanitizer, link LLVM Archer (libarcher.so) so libomp reports
# OpenMP fork/join/barrier happens-before edges to TSan via OMPT and avoids false positives.
if("thread" IN_LIST TIRA_SANITIZE AND CMAKE_CXX_COMPILER_ID MATCHES "Clang")
  string(REGEX MATCH "^[0-9]+" _tira_clang_major "${CMAKE_CXX_COMPILER_VERSION}")
  get_filename_component(_tira_clang_dir "${CMAKE_CXX_COMPILER}" DIRECTORY)
  find_library(TIRA_ARCHER_LIB
    NAMES archer
    HINTS
      "${_tira_clang_dir}/../lib"
      "${_tira_clang_dir}/../lib/x86_64-linux-gnu"
      "/usr/lib/llvm-${_tira_clang_major}/lib"
      "/usr/lib/x86_64-linux-gnu"
  )
  if(TIRA_ARCHER_LIB)
    get_filename_component(_tira_archer_dir "${TIRA_ARCHER_LIB}" DIRECTORY)
    message(STATUS "Using LLVM Archer for OpenMP ThreadSanitizer support: ${TIRA_ARCHER_LIB}")
    target_link_options(common INTERFACE
      "SHELL:-Wl,--push-state,--no-as-needed ${TIRA_ARCHER_LIB} -Wl,--pop-state"
      "LINKER:-rpath,${_tira_archer_dir}"
    )
  elseif(TIRA_REQUIRE_ALL)
    message(FATAL_ERROR "libarcher not found: OpenMP ThreadSanitizer builds require libarcher.")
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

foreach(week 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 49)
  if(EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/week${week})
    add_subdirectory(week${week})
  endif()
endforeach()

# ---------------------------------------------------------------- Part VII (CPU assembly, weeks 50-53)
enable_language(ASM)
foreach(week 50 51 52 53)
  if(EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/week${week})
    add_subdirectory(week${week})
  endif()
endforeach()
