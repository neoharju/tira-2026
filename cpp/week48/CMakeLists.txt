# NCCL is a library of its own, and only task 6 uses it. CMake looks for include/nccl.h and lib/libnccl.so in the folders of the system, in the
# folder of CUDA, and in the folder that the variable NCCL_HOME names (see cpp/README.md). Without NCCL, everything else still works, and only
# the test of task 6 fails.
cmake_path(GET CMAKE_CUDA_COMPILER PARENT_PATH cuda_home)  # the folder with nvcc
cmake_path(GET cuda_home PARENT_PATH cuda_home)
find_path(NCCL_INCLUDE_DIR nccl.h HINTS ${NCCL_HOME} ENV NCCL_HOME ${cuda_home} PATH_SUFFIXES include)
find_library(NCCL_LIBRARY NAMES nccl libnccl.so.2 HINTS ${NCCL_HOME} ENV NCCL_HOME ${cuda_home} PATH_SUFFIXES lib lib64)

# When NCCL starts, it asks for kernels that only exist for newer GPUs, and memcheck reports these calls. The file has the calls that it leaves out.
if(TIRA_GPU_CHECK)
  set(TIRA_COMPUTE_SANITIZER ${TIRA_COMPUTE_SANITIZER} --suppressions ${CMAKE_CURRENT_SOURCE_DIR}/nccl.xml)
endif()

tira_gpu_week(48
  gpus.cu kernels.cu communicators.cpp plan.cpp baseline.cu task1_parts.cu task2_sort_large.cu task3_heat.cu task4_broadcast.cu
  task5_all_reduce.cu task6_kmeans.cu task7_sort_keys.cu task8_plan.cpp)

if(NCCL_INCLUDE_DIR AND NCCL_LIBRARY)
  message(STATUS "NCCL: ${NCCL_LIBRARY}")
  target_compile_definitions(w48 PUBLIC TIRA_NCCL)
  target_include_directories(w48 SYSTEM PUBLIC ${NCCL_INCLUDE_DIR})
  target_link_libraries(w48 PUBLIC ${NCCL_LIBRARY})
else()
  message(STATUS "NCCL is not on this computer, so the test of task 6 in week 48 will fail (see cpp/README.md)")
endif()

# How fast are the links of this computer? (not a task)
add_executable(w48_links links.cpp)
target_link_libraries(w48_links PRIVATE w48)
