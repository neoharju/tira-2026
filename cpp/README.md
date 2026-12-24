# Code for the tasks

This file is written in ASD-STE100 Simplified Technical English (Issue 9).

This folder has the starting code for the tasks of weeks 1–47. It has one file
and some tests for each task. From week 17 on, it also has benchmarks with the
speed goals. The course material gives the descriptions of the tasks. Week 40
is different: it has complete systems in place of tasks (see "Notes for weeks
35–40"). Weeks 41–48 are programs for a GPU, and they have their own presets
(see "Part VI: programs for the GPU").

## Equipment

For weeks 1–16, you need only these two programs:

* GCC 15 or newer. The tests and the examples of the chapters print complete
  lists with `std::println`, and older versions cannot do this. It is best to
  use GCC 16, because the messages in the chapters come from it.
* CMake 3.25 or newer.

They work on Linux, in WSL 2 on Windows, and on a Mac. On a Mac, you can
install them with Homebrew (`brew install gcc cmake`). Then the name of the
compiler contains its version, for example `g++-16`. The name `g++` is Apple's
Clang there, and it does not work for the course. If your compiler has no
AddressSanitizer, CMake shows a warning, and the tests do not find memory
errors. The grader always uses AddressSanitizer.

For weeks 17–40, you need this equipment:

* Linux (or WSL 2 on Windows) on an x86-64 computer with AVX2: Intel Haswell
  (2013), AMD Zen (2017) or newer. On a computer with a different CPU, CMake
  builds only weeks 1–16.
* GCC 16, CMake 3.25 or newer, and gdb. GCC 14 and GCC 15 also compile the
  code. But the speed goals come from GCC 16, and other compilers give other
  speedups (week 18 has an example). Measure with GCC 16. Tasks 7 and 8 of
  week 34 use the header `<simd>`, which only GCC 16 has. With an older
  compiler, the build does not contain these two tasks, and their tests tell
  you so.
* For the `tsan` and `fuzz` presets: Clang with the OpenMP runtime of LLVM and
  its sanitizer libraries. These libraries include libFuzzer.
* For AVX-512 code (week 18 task 5, week 25 task 5, week 26 task 7, week 34
  tasks 3 and 4, week 35 task 5, week 36 task 2) on a computer without
  AVX-512:
  [Intel SDE](https://www.intel.com/content/www/us/en/developer/articles/tool/software-development-emulator.html).
  It runs a program as if the CPU has AVX-512. It is slow, thus use it only
  for tests.

On Ubuntu 24.04, install the other tools from the package manager:

```bash
sudo apt install g++-14 cmake gdb clang libomp-dev libclang-rt-18-dev linux-tools-generic
```

`g++-14` is necessary also if you use GCC 16. Clang (the `tsan` preset) uses
the standard library of the newest GCC in the system. The library of GCC 13,
the default GCC of Ubuntu 24.04, has no `<print>`.

Ubuntu 24.04 has no package for GCC 16. You can install it from
[conda-forge](https://conda-forge.org/) with micromamba, without root
rights, into the folder `~/gcc16`:

```bash
curl -Ls https://conda.anaconda.org/conda-forge/linux-64/micromamba-2.10.0-0.tar.bz2 | tar -xj bin/micromamba
```

```bash
./bin/micromamba create -y -p ~/gcc16 -c conda-forge gxx=16.2 gcc=16.2 libsanitizer=16.2
```

Then the compiler is `~/gcc16/bin/g++`. The programs that it builds find its
libraries (`libstdc++`, `libgomp` and the sanitizers) in `~/gcc16/lib`. No
other settings are necessary.

For weeks 41–48, you need this equipment in addition to GCC 16:

* A GPU from NVIDIA with compute capability 7.5 or newer (Turing, 2018). This
  [list](https://developer.nvidia.com/cuda-gpus) gives the compute capability
  of each GPU. All tests operate on 7.5.
* The NVIDIA driver, version 580 or newer. In WSL 2, install only the driver
  for Windows.
* CUDA 13.5 or newer. Older versions do not accept GCC 16 and C++23.
* CMake 3.25 or newer, as for the other weeks.
* Only for task 6 of week 48: the library NCCL, version 2.30 or newer (see
  below).

NVIDIA's [installation guide](https://docs.nvidia.com/cuda/cuda-installation-guide-linux/)
tells you how to install CUDA for the full system. You can also install it from
conda-forge without root rights, into the folder `~/cuda13` (about 500 MB), with
the same micromamba as for GCC 16:

```bash
./bin/micromamba create -y -p ~/cuda13 -c conda-forge cuda-nvcc-impl=13.5 cuda-cudart-dev=13.5 cccl=3.5 cuda-sanitizer-api=13.5 cuda-gdb=13.5 cuda-cuobjdump=13.5
```

Task 6 of week 48 uses the library
[NCCL](https://docs.nvidia.com/deeplearning/nccl/user-guide/docs/index.html).
This command puts it into the same folder (about 220 MB), and CMake finds it
there:

```bash
./bin/micromamba install -y -p ~/cuda13 -c conda-forge "nccl>=2.30"
```

If NCCL is in a different folder, give the name of this folder in the variable
`NCCL_HOME`. It must contain `include/nccl.h` and `lib/libnccl.so`. If you
install NCCL later than the first configuration, configure the preset again
with the option `--fresh`. Without NCCL, only task 6 does not operate.

The profilers Nsight Systems and Nsight Compute are not in this folder. They
are parts of the full CUDA Toolkit. You can also download them from
[NVIDIA](https://developer.nvidia.com/tools-overview).

## How to build and test

There are four build presets for weeks 1–40:

| Preset | Use |
| --- | --- |
| `debug` | When you write code (all weeks). AddressSanitizer and UndefinedBehaviorSanitizer stop the program at the first memory error or undefined behaviour. |
| `tsan` | For parallel code (from week 17). ThreadSanitizer shows data races. This preset uses Clang. |
| `fuzz` | For fuzz tests with libFuzzer (from week 26), with AddressSanitizer and UndefinedBehaviorSanitizer. This preset uses Clang. |
| `release` | When you measure (all weeks). Full optimization, and debug information for `perf` and gdb. |

```bash
cmake --preset debug -DCMAKE_CXX_COMPILER=$HOME/gcc16/bin/g++
```

```bash
cmake --build --preset debug
```

```bash
ctest --preset debug
```

The second command builds all weeks, and this can take some minutes. To build
the tests of only one week, give the target `wNN_test`:

```bash
cmake --build --preset debug --target w01_test
```

The same commands work with `release`. The `tsan` and `fuzz` presets
always use Clang. Thus configure them without `-DCMAKE_CXX_COMPILER`.

Without that option, `debug` and `release` use your default C++ compiler.
On Ubuntu 24.04 it is GCC 13, which is too old. CMake keeps the compiler in
the build folder, thus you must give the option only one time. To change the
compiler of a build folder that exists, add `--fresh` to the configure
command.

To run the tests of one task, use:

```bash
ctest --preset debug -R w01.task3
```

Or run the test program. It shows more detail:

```bash
./build/debug/week01/w01_test -tc="task3*"
```

In weeks 1–16, the tests of a task have a time limit of 10 seconds. The test
prints a line before the largest input of the task. If this line is the last
line of the output, your algorithm is too slow.

The file `play/play.cpp` is for your own experiments, and for the examples in
the chapters of Parts I and II. It includes the full standard library that
these chapters use:

```bash
cmake --build --preset debug --target play && ./build/debug/play/play
```

Week 26 has a fuzz target. To fuzz it for a minute, use the commands below.
libFuzzer keeps the interesting inputs in the folder `corpus`. If an input
breaks your code, libFuzzer saves it as a `crash-...` file. You can run that
file again.

```bash
cmake --preset fuzz && cmake --build --preset fuzz --target w26_fuzz
```

```bash
mkdir -p corpus && ./build/fuzz/week26/w26_fuzz -max_total_time=60 corpus
```

```bash
./build/fuzz/week26/w26_fuzz crash-...
```

## Part VI: programs for the GPU

Weeks 41–48 have two presets. Each of them builds only these weeks:

| Preset | Use |
| --- | --- |
| `gpu-debug` | When you write code. The library does a check of each index, and each test runs in `compute-sanitizer` two times. `w41.task1` finds wrong addresses, and `w41.task1.races` finds threads of a block that use shared memory without a barrier. |
| `gpu` | When you measure, and for the tests at full speed. |

The tests start `compute-sanitizer` with `--report-api-errors explicit`. If you
start it without this option, it can also show a message of the driver about
`cuMemPoolSetAccess` for each pool of pinned memory. This message is not an
error in your program.

Tell CMake where `nvcc` is with the variable `CUDACXX`. This is not necessary
if `nvcc` is in your `PATH` or in `/usr/local/cuda`:

```bash
CUDACXX=$HOME/cuda13/bin/nvcc cmake --preset gpu-debug -DCMAKE_CXX_COMPILER=$HOME/gcc16/bin/g++
```

```bash
cmake --build --preset gpu-debug --target w41_test
```

```bash
ctest --preset gpu-debug -R w41.task1
```

The same commands work with `gpu`. The build makes code for the GPU of your
computer. If the computer has no GPU, give an architecture yourself, for
example `-DCMAKE_CUDA_ARCHITECTURES=89`. Then you can build the programs, but
you cannot run them.

* The files `*.cu` contain code for the GPU. `nvcc` compiles them, and it uses
  GCC for the code of the host. A task that needs no kernel is a `.cpp` file.
* A program that makes an illegal access can stop with an error at a later
  call, for example at `stream.sync()`. The preset `gpu-debug` shows the
  correct line.
* `w41_costs` measures the time of a launch and of a copy (chapter 41).
* `w48_links` measures the time of a copy and of messages with different sizes
  (chapter 48). If the computer has two GPUs, the messages go from one GPU to
  the other.
* The tasks of week 48 use a list of GPUs. If the computer has fewer GPUs than
  the list, the list contains the same GPU more than one time. Thus one GPU is
  sufficient for all tests. The benchmarks of tasks 4, 5, 7 and 8 calculate the
  time of the messages with a model of the links, and this does not need two
  GPUs. Three goals (tasks 3, 6 and 7) need two GPUs. On a computer with one
  GPU, the benchmark shows "no goal" for them.
* If your Linux computer has two GPUs, read what NVIDIA's
  [guide](https://docs.nvidia.com/cuda/cuda-programming-guide/03-advanced/multi-gpu-systems.html)
  tells about the IOMMU before you start week 48. On a computer without a
  virtual machine, an active IOMMU can cause incorrect data in a direct copy
  between two GPUs, and there is no error message.
* Nsight Compute reads hardware counters. On Linux, only the administrator can
  use them at first. The error is then `ERR_NVGPUCTRPERM`, and
  [this page](https://developer.nvidia.com/ERR_NVGPUCTRPERM) tells how the
  administrator changes it. Nsight Systems does not need this permission.
* The speed goals are not calibrated yet, and a comment `// provisional` marks
  them in the code.

## Speed goals

Weeks 1–16 have no speed goals. From week 17 on, the benchmarks compare your
code with a simple baseline. They show the speedup
and the goal:

```bash
./build/release/week17/w17_bench task3
```

Without an argument, a benchmark program does all tasks of the week. The
goals come from GCC 16 on an Intel Xeon (Emerald Rapids) with 4 cores and
AVX-512. The goals of weeks 33 and 34 come from two calibrations, on 4 cores
of a Xeon of the Granite Rapids generation and of the Emerald Rapids
generation: each goal is the lower one of the two. The goals of weeks 35 and
36 come from 4 cores of an Intel Core i7-10875H, which has no AVX-512. The
goals from week 37 on are not calibrated yet, and a comment `// provisional`
marks them in the code. The parallel tasks use as many threads as OpenMP
(`OMP_NUM_THREADS`; the default is one thread for each hardware thread). Stop
other programs before you measure.

Each round of a goal has **new inputs**, and the benchmark does a check of
your result in each round. Thus a program cannot keep the result of an
earlier call and give it again. The speedup is the median of the rounds. The
number after `±` shows the difference between the rounds (the spread between
the 25th and the 75th percentile). A large spread shows that the machine is
busy.

`TIRA_SEED` selects the inputs:

| `TIRA_SEED` | Inputs |
| --- | --- |
| not set | The same inputs in each run. Use this to compare your own versions. |
| a number | Other fixed inputs. The course can give you your own number. |
| `random` | New random inputs in each round. The grader uses this. |

```bash
TIRA_SEED=random ./build/release/week17/w17_bench task3
```

The grader (`grader/README.md`) builds its own copy of this folder with only
your task files in it. It runs the copy in a sandbox on the course machine.
`CALIBRATION.md` gives the procedure that sets the goals.

## Files

| Week | Task | File |
| --- | --- | --- |
| 1–16 | 1–8 | `week01/task1_count_odd.cpp` … `week16/task8_mine.cpp` (one file for each task) |
| 6 | 1–8 | `week06/task1_undo.hpp` … `week06/task8_history.hpp` (classes) |
| 11 | 5, 6, 8 | `week11/task5_emergency_room.hpp`, `task6_top_list.hpp`, `task8_limiter.hpp` (classes) |
| 12 | 1, 2, 7 | `week12/task1_exchange.hpp`, `task2_download.hpp`, `task7_ranking.hpp` (classes) |
| 17 | 1 | `week17/task1_moving_average.cpp` |
| 17 | 2–8 | `week17/task2_blend_plane.cpp` … `week17/task8_prefix_sum.cpp` |
| 18 | 1, 2, 3, 7 | `week18/task1_build_csr.cpp`, `task2_dijkstra.cpp`, `task3_shortest_path.cpp`, `task7_distances.cpp` (tasks 2 and 3 also use `dijkstra.hpp`) |
| 18 | 4 | `week18/heap4.hpp` |
| 18 | 5, 6 | `week18/task5_min_child_avx512.cpp`, `week18/task6_min_child_avx2.cpp` |
| 18 | 8 | `week18/workspace.hpp` |
| 19 | 1 | `week19/astar.hpp` |
| 19 | 2–8 | `week19/task2_geo.cpp` … `week19/task8_landmark_rows.cpp` |
| 20 | 1, 2, 6, 7 | `week20/task1_shortcuts.cpp`, `task2_contract.cpp`, `task6_min_plus.cpp`, `task7_parallel.cpp` |
| 20 | 3 | `week20/witness.hpp` (and `task2_contract.cpp`) |
| 20 | 4, 5 | `week20/query.hpp`, `task4_query.cpp`, `task5_path.cpp` |
| 20 | 8 | `week20/task7_parallel.cpp` |
| 21 | 1–8 | `week21/task1_index.cpp` … `week21/task8_parallel_index.cpp` (task 2 also has `and_query`) |
| 22 | 1–6, 8 | `week22/task1_push.cpp` … `week22/task6_pull_parallel.cpp`, `week22/task8_order.cpp` |
| 22 | 7 | `week22/task6_pull_parallel.cpp` |
| 23 | 1–8 | `week23/task1_distance.cpp` … `week23/task8_batch.cpp` (task 6 has three functions) |
| 24 | 1–8 | `week24/task1_select.cpp` … `week24/task8_settings.cpp` |
| 25 | 1–8 | `week25/task1_eytzinger.cpp` … `week25/task8_parallel_build.cpp` |
| 26 | 1–4, 6–8 | `week26/task1_find.cpp` … `week26/task4_erase.cpp`, `week26/task6_node_avx2.cpp` … `week26/task8_bulk_load.cpp` |
| 26 | 5 | `week26/task5_fuzz.hpp` (a template; the tests and `fuzz.cpp` use it) |
| 27 | 1–4, 6–8 | `week27/task1_slotted_page.cpp` … `week27/task4_sketch.cpp`, `week27/task6_blocked_sketch.cpp` … `week27/task8_guards.cpp` |
| 27 | 5 | `week27/task5_wtinylfu.hpp` (a class template) |
| 28 | 1–3, 5–8 | `week28/task1_robin_hood.cpp` … `week28/task3_swiss_erase.cpp`, `week28/task5_batch.cpp` … `week28/task8_consistent.cpp` |
| 28 | 4 | `week28/task4_group_sse.hpp` |
| 29 | 1–3, 6, 7 | `week29/task1_find.cpp` … `week29/task3_scan.cpp`, `week29/task6_lpm.cpp`, `week29/task7_parallel_build.cpp` |
| 29 | 4, 5 | `week29/task4_find16.hpp`, `week29/task5_lower16.hpp` |
| 29 | 8 | `week29/task7_parallel_build.cpp` |
| 30 | 1–5, 7, 8 | `week30/task1_morton.cpp` … `week30/task5_queries.cpp`, `week30/task7_str_parallel.cpp`, `week30/task8_batch.cpp` |
| 30 | 6 | `week30/task6_node_avx2.hpp` |
| 31 | 1–8 | `week31/task1_wal.cpp` … `week31/task8_subcompactions.cpp` |
| 32 | 1–7 | `week32/task1_find.cpp` … `week32/task7_check.cpp` |
| 32 | 8 | `week32/task8_stress.hpp` (a template; the tests use it) |
| 33 | 1 | `week33/task1_measure.hpp` (three functions; one is a template) |
| 33 | 2–8 | `week33/task2_latency.cpp` … `week33/task8_poly.cpp` |
| 34 | 1–6 | `week34/task1_popcount.cpp` … `week34/task6_columns.cpp` |
| 34 | 7, 8 | `week34/task7_min_max.cpp`, `week34/task8_query_simd.cpp` (C++26, with `<simd>`) |
| 35 | 1–8 | `week35/task1_radix.cpp` … `week35/task8_merge.cpp` |
| 36 | 1–3, 5–8 | `week36/task1_select.cpp` … `week36/task3_nulls.cpp`, `week36/task5_perfect.cpp` … `week36/task8_morsels.cpp` |
| 36 | 4 | `week36/task4_groups.hpp` (a class) |
| 37 | 1, 3–8 | `week37/task1_csv.cpp`, `week37/task3_json.cpp` … `week37/task8_table.cpp` |
| 37 | 2 | `week37/task2_strings.hpp` |
| 38 | 1–8 | `week38/task1_spsc.hpp` … `week38/task8_scenarios.hpp` (templates; the tests also use them with the model checker) |
| 39 | 1–3, 6, 8 | `week39/task1_arena.hpp` … `week39/task3_thread_cache.hpp`, `week39/task6_log.hpp`, `week39/task8_pool.hpp` (classes) |
| 39 | 4, 5, 7 | `week39/task4_fragmentation.cpp`, `week39/task5_direct.cpp`, `week39/task7_reader.cpp` |
| 40 | 1–4 | the folder `week40/systems`, which your teacher gives you |
| 41 | 1, 2, 4, 6–8 | `week41/task1_blend.cu` … `week41/task8_accelerations.cu` |
| 41 | 3, 5 | `week41/task3_busy.cpp`, `week41/task5_blocks.cpp` (they run on the host) |
| 42 | 1 | `week42/task1_sectors.cpp` (it runs on the host) |
| 42 | 2–8 | `week42/task2_transpose.cu` … `week42/task8_depth.cu`, and `week42/task_helpers.hpp` for functions that several tasks use |
| 43 | 1–8 | `week43/task1_histograms.cu` … `week43/task8_groups.cu`, and `week43/task_helpers.hpp` for functions that several tasks use |
| 44 | 1–8 | `week44/task1_pagerank.cu` … `week44/task8_components.cu`, and `week44/task_helpers.hpp` for functions that several tasks use |
| 45 | 1–4, 6, 8 | `week45/task1_tiles.cu` … `week45/task4_two_buffers.cu`, `week45/task6_blocks.cu`, `week45/task8_fastest.cu`, and `week45/task_helpers.hpp` for functions that several tasks use |
| 45 | 5, 7 | `week45/task5_fp8.hpp`, `week45/task7_layout.hpp` (functions for the host, the GPU and the compiler) |
| 46 | 1–8 | `week46/task1_nearest.cu` … `week46/task8_index.cu`, and `week46/task_helpers.hpp` for functions that several tasks use |
| 47 | 1–8 | `week47/task1_filter.cu` … `week47/task8_query.cu`, and `week47/task_helpers.hpp` for functions that several tasks use |
| 48 | 1–7 | `week48/task1_parts.cu` … `week48/task7_sort_keys.cu`, and `week48/task_helpers.hpp` for functions that several tasks use |
| 48 | 8 | `week48/task8_plan.cpp` (it runs on the host) |

`tasks.hpp` in the folder of each week tells what each function must do. Some
weeks also have a header with code that the tasks use, for example
`week08/graph.hpp`, `week15/union_find.hpp` or `week16/flow.hpp`. Do not change
these headers, the tests, the baselines or the benchmarks. The grader uses its
own copies.

## Data

* **Weeks 1–16:** small examples, random inputs that become larger with each
  round, and one large input for each task. The seeds do not change, thus the
  inputs are the same in each run.
* **Weeks 18 and 19:** the DIMACS road network of New York, if you download it
  with `tools/download_dimacs.sh`. If not, a generated road network of the
  same size.
* **Week 20:** always generated grids (25,600 and 40,000 nodes), because the
  baseline contraction is slow.
* **Week 21:** generated documents. Their words follow Zipf's law.
* **Week 22:** the SNAP web graph web-Google, if you download it with
  `tools/download_snap.sh`. If not, a generated web graph of the same size.
* **Weeks 23 and 24:** the first vectors of SIFT1M, if you download it with
  `tools/download_sift.sh`. If not, generated vectors that are similar to SIFT
  (200,000 for week 23 and 100,000 for week 24).
* **Weeks 25–28:** generated keys and access traces.
* **Week 29:** generated keys. Task 6 uses the IPv4 BGP table of
  `tools/download_bgp.sh` if you download it. If not, a generated table with
  the same mix of prefix lengths.
* **Week 30:** generated points that follow the towns of Finland.
* **Weeks 31 and 32:** generated keys, values and transactions. In week 32,
  all tasks use threads. Thus run all of its tests in the `tsan` preset too.
* **Weeks 33 and 34:** generated numbers, text, orders and programs for an
  interpreter.
* **Weeks 35–37:** generated keys, tables, CSV and JSON files, and numbers.
* **Week 38:** generated numbers, trees of tasks, and histories.
* **Week 39:** generated traces of allocations, and files that the benchmark
  writes itself. Set the variable `TIRA_SCRATCH` to a folder that exists, on an
  SSD with 1.5 GB of free space. `/tmp` is often in memory, and then you
  measure no disk.
* **Week 40:** each system makes its own data and its own requests.
* **Week 41:** generated images, groups of numbers, and bodies.
* **Week 42:** generated numbers, a matrix, and texts with brackets.
* **Week 43:** generated keys, and pairs of a key and a value.
* **Week 44:** a generated social network and a generated road network. The host
  makes them before each benchmark, and this takes some seconds.

## Notes for weeks 33 and 34

* Week 33 measures, thus use the `release` preset and a quiet machine. Task 1
  has no speedup: its goal is a spread of the samples below 10 %. Task 7 has
  no speed goal: its tests are the goal.
* The `release` preset with GCC builds the interpreter of week 33 four times:
  with `-O3`, with link-time optimization, with a profile, and with the two
  together. The build runs your training run (`task7_train.cpp`) to make the
  profile. Thus a change of that file compiles the interpreter again.
* A virtual machine or WSL 2 can hide the hardware counters of `perf`. Then
  `perf stat` shows `<not supported>` for cycles and instructions. Chapter 33
  tells what you can measure without them. The course machine has the
  counters.
* Tasks 7 and 8 of week 34 are compiled as C++26. Do not use intrinsics in
  them.

## Notes for weeks 35–40

* All structures of week 38 are for more than one thread. Thus run all of its
  tests in the `tsan` preset too. The tests with the name "every order of
  small programs" use the model checker of the week (`week38/model.hpp`). It
  uses one thread, and it shows you the exact order of the steps that breaks
  your code. Thus make these tests pass first.
* Week 38 has two more programs. `w38_litmus` runs the puzzle of the chapter on
  two cores of your computer. `w38_orders` makes the memory orders of your
  structures weaker, one at a time, and it tells you which of them are
  necessary:

```bash
./build/release/week38/w38_orders
```

* Week 39 uses `O_DIRECT` and io_uring. Many containers and some servers do
  not let a program use io_uring. Then the tests and the benchmark tell you so,
  and you can use a virtual machine or a computer of your own.
* Week 40 has no task files, but four complete systems. You get them from your
  teacher as the folder `week40/systems`. Without it, CMake builds only the
  worked example of the chapter. Write the name of your system into
  `week40/systems/my-system.txt`, and measure it as a service:

```bash
./build/release/week40/w40_bench
```

```bash
./build/release/week40/w40_sweep store
```

```bash
./build/release/week40/w40_bench store --rate 20000 --use --profile wall
```

  The first command tells you if the system reaches its goal. The second one
  measures the latency at each rate. The third one runs the system at a fixed
  rate, and it shows which resource is busy and where the threads wait.
  `ctest --preset debug -R w40` runs all tests of the week.

Keep your solutions private. Do not put them in a public repository.
