# Part VI: the weeks with CUDA. The presets gpu and gpu-debug build only these weeks.
#
# CMake looks for nvcc in the variable CUDACXX, in the PATH and in /usr/local/cuda.
# The host compiler of nvcc is the C++ compiler of the project (GCC 16). By default, the
# code is only for the GPU of this computer. On a computer without a GPU, give an
# architecture yourself, for example -DCMAKE_CUDA_ARCHITECTURES=89.
if(NOT CMAKE_CUDA_COMPILER AND NOT DEFINED ENV{CUDACXX})
  find_program(TIRA_NVCC nvcc PATHS ENV CUDA_PATH ENV CUDA_HOME /usr/local/cuda PATH_SUFFIXES bin)
  if(NOT TIRA_NVCC)
    message(FATAL_ERROR "The CUDA compiler nvcc is not on this computer. Weeks 41-48 need CUDA 13.5 or newer: see cpp/README.md.")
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
  message(FATAL_ERROR "This is CUDA ${CMAKE_CUDA_COMPILER_VERSION}. Weeks 41-48 need CUDA 13.5 or newer: see cpp/README.md.")
endif()
set(CMAKE_CUDA_FLAGS_RELEASE "-O3 -g -DNDEBUG")

# -lineinfo connects each instruction of a kernel with its line in the source file, for the profiler and the sanitizer.
add_compile_options($<$<COMPILE_LANGUAGE:CUDA>:-std=c++23$<SEMICOLON>-lineinfo$<SEMICOLON>-Wall>)

find_package(CUDAToolkit REQUIRED)
find_package(OpenMP REQUIRED)
find_package(Threads REQUIRED)

add_library(gpu_common INTERFACE)
target_include_directories(gpu_common INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/common)
target_link_libraries(gpu_common INTERFACE CUDA::cudart_static OpenMP::OpenMP_CXX Threads::Threads)
target_compile_options(gpu_common INTERFACE $<$<COMPILE_LANGUAGE:CXX>:-march=x86-64-v3>)

set(TIRA_SANITIZER "")
if(TIRA_GPU_CHECK)
  get_filename_component(cuda_bin ${CMAKE_CUDA_COMPILER} DIRECTORY)
  find_program(TIRA_COMPUTE_SANITIZER compute-sanitizer HINTS ${cuda_bin} REQUIRED)
  # A wrong index of a cuda::std::span stops the program, on the host and on the GPU. The tests use smaller inputs,
  # because a kernel in compute-sanitizer is much slower.
  add_compile_definitions(CCCL_ENABLE_ASSERTIONS TIRA_GPU_CHECK)
endif()

# A week: the files with the tasks and the baselines, and the tests in test.cpp. In the gpu-debug preset, each test
# runs in compute-sanitizer two times. The first run (memcheck) finds wrong addresses. The second one (racecheck)
# finds threads of a block that use the same place of the shared memory without a barrier between them.
function(tira_gpu_week week)
  add_library(w${week} STATIC ${ARGN})
  target_link_libraries(w${week} PUBLIC gpu_common)
  target_include_directories(w${week} PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
  add_executable(w${week}_test test.cpp ../common/gpu_test_main.cpp)
  target_link_libraries(w${week}_test PRIVATE w${week} doctest::doctest)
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
    else()
      add_test(NAME w${week}.task${task} COMMAND ${test})
    endif()
  endforeach()
  # One program at a time: two tests on the same GPU would only wait for each other.
  get_property(tests DIRECTORY PROPERTY TESTS)
  set_tests_properties(${tests} PROPERTIES RESOURCE_LOCK gpu TIMEOUT 300)
endfunction()

foreach(week 41 42 43 44 45 46 47 48 49)
  if(EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/week${week})
    add_subdirectory(week${week})
  endif()
endforeach()
