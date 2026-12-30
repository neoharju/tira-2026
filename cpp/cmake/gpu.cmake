# Part VI: the weeks with CUDA. The presets gpu and gpu-debug build only these weeks.
#
# CMake looks for nvcc in the variable CUDACXX, in the PATH and in /usr/local/cuda.
# The host compiler of nvcc is the C++ compiler of the project (GCC 16). By default, the
# code is only for the GPU of this computer. On a computer without a GPU, give an
# architecture yourself, for example -DCMAKE_CUDA_ARCHITECTURES=89.
if(NOT CMAKE_CUDA_COMPILER AND NOT DEFINED ENV{CUDACXX})
  find_program(TIRA_NVCC nvcc PATHS ENV CUDA_PATH ENV CUDA_HOME /usr/local/cuda PATH_SUFFIXES bin)
  if(NOT TIRA_NVCC)
    message(FATAL_ERROR "The CUDA compiler nvcc is not on this computer. Weeks 41-49 need CUDA 13.5 or newer: see cpp/README.md.")
  endif()
  set(CMAKE_CUDA_COMPILER ${TIRA_NVCC})
endif()
if(NOT CMAKE_CUDA_HOST_COMPILER)
  set(CMAKE_CUDA_HOST_COMPILER ${CMAKE_CXX_COMPILER})
endif()
if(NOT CMAKE_CUDA_ARCHITECTURES)
  set(CMAKE_CUDA_ARCHITECTURES native)
endif()
set(CMAKE_CUDA_STANDARD_REQUIRED OFF)  # CMake 4.2 does not know that nvcc has C++23. The option for it is below.
enable_language(CUDA)
if(CMAKE_CUDA_COMPILER_VERSION VERSION_LESS 13.5)
  message(FATAL_ERROR "This is CUDA ${CMAKE_CUDA_COMPILER_VERSION}. Weeks 41-49 need CUDA 13.5 or newer: see cpp/README.md.")
endif()

option(TIRA_GPU_SYNCCHECK "Run compute-sanitizer synccheck in gpu-debug" ON)
option(TIRA_GPU_INITCHECK "Run compute-sanitizer initcheck in gpu-debug" OFF)

find_package(CUDAToolkit REQUIRED)
find_package(OpenMP REQUIRED)
find_package(Threads REQUIRED)

add_library(gpu_common INTERFACE)
target_include_directories(gpu_common INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/common)
target_link_libraries(gpu_common INTERFACE tira_options CUDA::cudart_static OpenMP::OpenMP_CXX Threads::Threads)

# -lineinfo connects each instruction of a kernel with its line in the source file, for the profiler and the sanitizer.
target_compile_options(gpu_common INTERFACE
  $<$<AND:$<COMPILE_LANGUAGE:CUDA>,$<CUDA_COMPILER_ID:NVIDIA>>:-std=c++23;-lineinfo;-Xcompiler=-Wall,-Wextra,-Wshadow>
  $<$<AND:$<COMPILE_LANGUAGE:CUDA>,$<CUDA_COMPILER_ID:NVIDIA>,$<CONFIG:Release>>:-g>
)
if(TIRA_WERROR)
  target_compile_options(gpu_common INTERFACE
    $<$<AND:$<COMPILE_LANGUAGE:CUDA>,$<CUDA_COMPILER_ID:NVIDIA>>:-Xcompiler=-Werror;-Werror=cross-execution-space-call>
  )
endif()

if(CMAKE_SYSTEM_PROCESSOR MATCHES "^(x86_64|AMD64|amd64)$")
  include(CheckCXXCompilerFlag)
  check_cxx_compiler_flag(-march=x86-64-v3 TIRA_GPU_HAS_X86_64_V3)
  if(TIRA_GPU_HAS_X86_64_V3)
    target_compile_options(gpu_common INTERFACE $<$<COMPILE_LANGUAGE:CXX>:-march=x86-64-v3>)
  endif()
endif()

if(TIRA_GPU_CHECK)
  # Keep standard assert() active in host and device code during gpu-debug runs.
  string(REPLACE "-DNDEBUG" "" CMAKE_CXX_FLAGS_RELEASE "${CMAKE_CXX_FLAGS_RELEASE}")
  string(REPLACE "-DNDEBUG" "" CMAKE_CUDA_FLAGS_RELEASE "${CMAKE_CUDA_FLAGS_RELEASE}")

  get_filename_component(cuda_bin ${CMAKE_CUDA_COMPILER} DIRECTORY)
  find_program(TIRA_COMPUTE_SANITIZER compute-sanitizer HINTS ${cuda_bin} REQUIRED)
  # A wrong index of a cuda::std::span stops the program, on the host and on the GPU. The tests use smaller inputs,
  # because a kernel in compute-sanitizer is much slower.
  target_compile_definitions(gpu_common INTERFACE
    CCCL_ENABLE_ASSERTIONS
    TIRA_GPU_CHECK
    $<$<AND:$<COMPILE_LANGUAGE:CXX>,$<CXX_COMPILER_ID:GNU,Clang,AppleClang>>:_GLIBCXX_ASSERTIONS>
  )
endif()

# Compile GPU doctest main() once per preset instead of once per week executable.
add_library(tira_gpu_test_main OBJECT common/gpu_test_main.cpp)
target_link_libraries(tira_gpu_test_main PRIVATE gpu_common doctest::doctest)

# A week: the files with the tasks and the baselines, and the tests in test.cpp. In the gpu-debug preset, each test
# runs in compute-sanitizer: memcheck (wrong addresses), racecheck (shared-memory races), synccheck (divergent
# barriers), and optionally initcheck (uninitialized device memory reads).
function(tira_gpu_week week)
  add_library(w${week} STATIC ${ARGN})
  target_link_libraries(w${week} PUBLIC gpu_common)
  target_include_directories(w${week} PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
  add_executable(w${week}_test test.cpp)
  target_link_libraries(w${week}_test PRIVATE w${week} tira_gpu_test_main doctest::doctest)
  if(EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/bench.cpp)
    add_executable(w${week}_bench bench.cpp)
    target_link_libraries(w${week}_bench PRIVATE w${week})
  endif()
  foreach(task RANGE 1 8)
    set(test $<TARGET_FILE:w${week}_test> "--test-case=task${task}*")
    if(TIRA_GPU_CHECK)
      set(check ${TIRA_COMPUTE_SANITIZER} --error-exitcode 1)
      # "explicit" reports each call of CUDA that fails. By default, the tool also reports remarks of the driver, and
      # there's one about each pool of cuda::make_pinned_buffer, although the call works.
      add_test(NAME w${week}.task${task} COMMAND ${check} --tool memcheck --report-api-errors explicit ${test})
      add_test(NAME w${week}.task${task}.races COMMAND ${check} --tool racecheck ${test})
      if(TIRA_GPU_SYNCCHECK)
        add_test(NAME w${week}.task${task}.sync COMMAND ${check} --tool synccheck ${test})
      endif()
      if(TIRA_GPU_INITCHECK)
        add_test(NAME w${week}.task${task}.init COMMAND ${check} --tool initcheck ${test})
      endif()
    else()
      add_test(NAME w${week}.task${task} COMMAND ${test})
    endif()
  endforeach()
  # One program at a time: two tests on the same GPU would only wait for each other.
  get_property(tests DIRECTORY PROPERTY TESTS)
  set_tests_properties(${tests} PROPERTIES RESOURCE_LOCK gpu TIMEOUT 300)
endfunction()

get_filename_component(cuda_bin ${CMAKE_CUDA_COMPILER} DIRECTORY)
find_program(TIRA_CUOBJDUMP cuobjdump HINTS ${cuda_bin})
find_package(Python3 COMPONENTS Interpreter)

# Compiles a target-arch (sm_86 / sm_89 / sm_100a / sm_103a) kernel into a .fatbin
# (embedding both PTX and SASS) on any host with CUDA 13.5+ and runs
# cpp/common/check_sass.py against the disassembled SASS/PTX.
function(tira_blackwell_cubin target arch source)
  cmake_parse_arguments(ARG "NO_SPILLS" "" "REQUIRE_SASS;REQUIRE_PTX;FORBID_SASS" ${ARGN})
  string(REGEX REPLACE "^sm_" "" arch_num "${arch}")
  set(fatbin "${CMAKE_CURRENT_BINARY_DIR}/${target}.fatbin")
  add_custom_command(
    OUTPUT "${fatbin}"
    COMMAND ${CMAKE_CUDA_COMPILER} -std=c++23 -O3 -lineinfo
            -gencode "arch=compute_${arch_num},code=[${arch},compute_${arch_num}]"
            -fatbin
            -I${CMAKE_CURRENT_SOURCE_DIR} -I${CMAKE_SOURCE_DIR}/common
            "${CMAKE_CURRENT_SOURCE_DIR}/${source}" -o "${fatbin}"
    DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/${source}"
    COMMENT "Compiling ${arch} fatbin (PTX+SASS): ${target}"
  )
  add_custom_target(${target} ALL DEPENDS "${fatbin}")
  if(Python3_Interpreter_FOUND AND TIRA_CUOBJDUMP)
    set(cmd ${Python3_EXECUTABLE} "${CMAKE_SOURCE_DIR}/common/check_sass.py" "${fatbin}" --cuobjdump "${TIRA_CUOBJDUMP}")
    if(ARG_NO_SPILLS)
      list(APPEND cmd --no-spills)
    endif()
    foreach(pat IN LISTS ARG_REQUIRE_SASS)
      list(APPEND cmd --require-sass "${pat}")
    endforeach()
    foreach(pat IN LISTS ARG_REQUIRE_PTX)
      list(APPEND cmd --require-ptx "${pat}")
    endforeach()
    foreach(pat IN LISTS ARG_FORBID_SASS)
      list(APPEND cmd --forbid-sass "${pat}")
    endforeach()
    add_test(NAME "${target}.sass" COMMAND ${cmd})
  endif()
endfunction()

foreach(week 41 42 43 44 45 46 47 48 49 54 55 56 57)
  if(EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/week${week})
    add_subdirectory(week${week})
  endif()
endforeach()
