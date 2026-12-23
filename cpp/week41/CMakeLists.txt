tira_gpu_week(41
  baseline.cpp baseline.cu task1_blend.cu task2_places.cu task3_busy.cpp task4_mandelbrot.cu task5_blocks.cpp
  task6_smooth.cu task7_group_sums.cu task8_accelerations.cu)

# How long do a launch and a copy take? (not a task)
add_executable(w41_costs costs.cu)
target_link_libraries(w41_costs PRIVATE gpu_common)
