# Task starter code & benchmarks

This directory contains the starter code and test suites for weeks 1–49, plus performance benchmarks and speedup targets from week 17 onward. Problem statements live in the course chapters. Week 40 works differently—it provides complete services rather than isolated tasks (see [Notes for weeks 35–40](#notes-for-weeks-3540)). Weeks 41–48 (and week 49 task 5) target CUDA GPUs and use dedicated CMake presets (see [Part VI: GPU tasks](#part-vi-gpu-tasks)).

## Toolchain & hardware requirements

### Weeks 1–16

Only two tools are required:

- **GCC 15 or newer** — tests and chapter examples print containers with `std::println`, which older versions do not support. **GCC 16** is recommended so compiler diagnostics match the course text.
- **CMake 3.25 or newer**

Works on Linux, Windows (WSL 2), and macOS. On macOS, install both via Homebrew (`brew install gcc cmake`) and invoke the versioned binary (e.g., `g++-16`)—the unversioned `g++` points to Apple Clang, which is unsupported. If your compiler lacks AddressSanitizer, CMake warns and local tests will not catch memory bugs (the course grader always runs with ASan).

### Weeks 17–40

- **Linux (or WSL 2)** on an **x86-64 CPU with AVX2** (Intel Haswell / AMD Zen or newer). On other architectures, CMake configures only weeks 1–16.
- **GCC 16**, **CMake 3.25+**, and **GDB**. GCC 14 and 15 also compile most tasks, but all speedup targets are calibrated on GCC 16 (chapter 18 demonstrates how different compilers shift speedups). Week 34 tasks 7–8 also require C++26 `<simd>`, which is only available in GCC 16; on older compilers those two tasks are skipped and their tests report why.
- **Clang** with LLVM's OpenMP runtime and sanitizer runtimes (including libFuzzer) for the `tsan` and `fuzz` presets.
- **[Intel SDE](https://www.intel.com/content/www/us/en/developer/articles/tool/software-development-emulator.html)** (optional) to test AVX-512 tasks (`week18` task 5, `week25` task 5, `week26` task 7, `week34` tasks 3–4, `week35` task 5, `week36` task 2) on hardware without AVX-512. SDE emulates instructions slowly—use it only for correctness tests, never benchmarking.

On Ubuntu 24.04, install the system packages:

```bash
sudo apt install g++-14 cmake gdb clang libomp-dev libclang-rt-18-dev linux-tools-generic
```

`g++-14` is required even when compiling with GCC 16: Clang (used by `tsan`) picks up the libstdc++ headers from the newest system GCC, and Ubuntu 24.04's default GCC 13 lacks `<print>`.

Ubuntu 24.04 does not package GCC 16, so install it without root via `micromamba` from [conda-forge](https://conda-forge.org/) into `~/gcc16`:

```bash
curl -Ls https://conda.anaconda.org/conda-forge/linux-64/micromamba-2.10.0-0.tar.bz2 | tar -xj bin/micromamba
./bin/micromamba create -y -p ~/gcc16 -c conda-forge gxx=16.2 gcc=16.2 libsanitizer=16.2
```

This installs `~/gcc16/bin/g++`. Binaries built with it automatically resolve `libstdc++`, `libgomp`, and sanitizer runtimes from `~/gcc16/lib` with no extra environment variables.

### Weeks 41–49 (GPU)

In addition to GCC 16 and CMake 3.25+:

- **NVIDIA GPU** with compute capability **7.5 or newer** (Turing, 2018+; check [NVIDIA's table](https://developer.nvidia.com/cuda-gpus)). All correctness tests run on 7.5+.
- **NVIDIA driver 580 or newer** (under WSL 2, install only the Windows host driver).
- **CUDA 13.5 or newer** (older toolkits reject GCC 16 and C++23).
- **NCCL 2.30 or newer** (required only for week 48 task 6).

You can install CUDA system-wide via [NVIDIA's Linux guide](https://docs.nvidia.com/cuda/cuda-installation-guide-linux/) or user-locally (~500 MB) into `~/cuda13` with the same `micromamba` binary:

```bash
./bin/micromamba create -y -p ~/cuda13 -c conda-forge cuda-nvcc-impl=13.5 cuda-cudart-dev=13.5 cccl=3.5 cuda-sanitizer-api=13.5 cuda-gdb=13.5 cuda-cuobjdump=13.5
```

To add [NCCL](https://docs.nvidia.com/deeplearning/nccl/user-guide/docs/index.html) (~220 MB) for week 48 task 6 in a location CMake discovers automatically:

```bash
./bin/micromamba install -y -p ~/cuda13 -c conda-forge "nccl>=2.30"
```

If NCCL lives elsewhere, set `NCCL_HOME` to a directory containing `include/nccl.h` and `lib/libnccl.so`. If you install NCCL after the initial CMake configure, re-run configure with `--fresh`. Without NCCL, only week 48 task 6 is unavailable.

Nsight Systems and Nsight Compute are not included in the minimal conda-forge install; get them from the full CUDA Toolkit or [NVIDIA's developer tools page](https://developer.nvidia.com/tools-overview).

## Building and testing

Weeks 1–40 provide four CMake presets:

| Preset | Purpose |
| --- | --- |
| `debug` | Day-to-day development (all weeks). Enables AddressSanitizer and UndefinedBehaviorSanitizer to halt on the first memory error or UB. |
| `tsan` | Concurrency checking (week 17+). Runs Clang with ThreadSanitizer to detect data races. |
| `fuzz` | Fuzz testing (week 26+). Runs Clang with libFuzzer, ASan, and UBSan. |
| `release` | Benchmarking (all weeks). Full optimization (`-O3`) with debug symbols for `perf` and GDB. |

Configure, build, and run tests:

```bash
cmake --preset debug -DCMAKE_CXX_COMPILER=$HOME/gcc16/bin/g++
cmake --build --preset debug
ctest --preset debug
```

Building every week takes several minutes. To build only one week's test binary, target `wNN_test`:

```bash
cmake --build --preset debug --target w01_test
```

The same workflow applies to `release`. Because `tsan` and `fuzz` hard-code Clang, configure them without `-DCMAKE_CXX_COMPILER`.

Omitting `-DCMAKE_CXX_COMPILER` on `debug` or `release` falls back to the system default compiler (GCC 13 on Ubuntu 24.04, which is too old). CMake caches the chosen compiler inside the build directory, so you only pass it once; to switch compilers in an existing build directory, pass `--fresh`.

Run a single task's tests via CTest or invoke the doctest binary directly for verbose output:

```bash
ctest --preset debug -R w01.task3
./build/debug/week01/w01_test -tc="task3*"
```

In weeks 1–16, each task test has a 10-second timeout and prints a banner immediately before its largest input—if execution stops right after that line, your solution is too slow.

`play/play.cpp` is a scratchpad pre-configured with the standard headers used in Parts I–II:

```bash
cmake --build --preset debug --target play && ./build/debug/play/play
```

For week 26's fuzz target, run libFuzzer for 60 seconds and replay any discovered `crash-*` artifact:

```bash
cmake --preset fuzz && cmake --build --preset fuzz --target w26_fuzz
mkdir -p corpus && ./build/fuzz/week26/w26_fuzz -max_total_time=60 corpus
./build/fuzz/week26/w26_fuzz crash-...
```

## Part VI: GPU tasks

Weeks 41–49 have two dedicated presets that build the CUDA GPU weeks (including week 49 task 5; week 49's CPU tasks 1–4 and 6–8 build under the CPU presets):

| Preset | Purpose |
| --- | --- |
| `gpu-debug` | Development & debugging. Enables bounds checking and runs every test twice under `compute-sanitizer`: `w41.task1` (`memcheck`) catches invalid memory accesses, and `w41.task1.races` (`racecheck`) catches unsynchronized shared-memory races within a thread block. |
| `gpu` | Benchmarking and full-speed test execution. |

The test harness invokes `compute-sanitizer` with `--report-api-errors explicit`. Running it manually without that flag may emit harmless driver warnings about `cuMemPoolSetAccess` on pinned memory pools.

Point `CUDACXX` at `nvcc` if it is not already on `PATH` or in `/usr/local/cuda`:

```bash
CUDACXX=$HOME/cuda13/bin/nvcc cmake --preset gpu-debug -DCMAKE_CXX_COMPILER=$HOME/gcc16/bin/g++
cmake --build --preset gpu-debug --target w41_test
ctest --preset gpu-debug -R w41.task1
```

The `gpu` preset uses the exact same commands. By default CMake compiles for the local GPU; to cross-compile on a headless machine without a GPU, pass an explicit architecture such as `-DCMAKE_CUDA_ARCHITECTURES=89`.

Key notes for GPU weeks:

- `*.cu` files are compiled by `nvcc` (with GCC as the host compiler); host-only tasks are standard `.cpp` files.
- Because kernel execution is asynchronous, an illegal device memory access often surfaces at a later API call (such as `stream.sync()`). Use `gpu-debug` to pinpoint the exact kernel line.
- `w41_costs` benchmarks kernel launch and transfer overhead (chapter 41); `w48_links` measures copy and collective/P2P bandwidth across message sizes (chapter 48), exercising inter-GPU links when two GPUs are present.
- Week 48 tasks accept a list of GPU devices and wrap around if fewer physical GPUs are installed, so every correctness test runs on a single GPU. Tasks 4, 5, 7, and 8 model link times analytically; the multi-GPU speedup goals for tasks 3, 6, and 7 display `"no goal"` on single-GPU machines.
- On dual-GPU Linux hosts without a VM, read [NVIDIA's multi-GPU IOMMU guidance](https://docs.nvidia.com/cuda/cuda-programming-guide/03-advanced/multi-gpu-systems.html) before starting week 48: an active IOMMU can silently corrupt peer-to-peer GPU copies.
- Nsight Compute requires hardware performance counter access on Linux; if it fails with `ERR_NVGPUCTRPERM`, follow [NVIDIA's permission setup](https://developer.nvidia.com/ERR_NVGPUCTRPERM) (Nsight Systems does not need this).
- GPU speedup targets are not yet finalized and are marked `// provisional` in source.

## Benchmarks & speedup targets

Weeks 1–16 are graded on correctness within the 10-second timeout. From week 17 onward, benchmarks measure your implementation against a reference baseline and compare the speedup to a target:

```bash
./build/release/week17/w17_bench task3
```

Omit the task name to run the entire week. Calibration hardware:

- **Weeks 17–32**: GCC 16 on 4 cores of an Intel Xeon Emerald Rapids (AVX-512).
- **Weeks 33–34**: Lower of 4-core Xeon Granite Rapids and 4-core Xeon Emerald Rapids calibrations.
- **Weeks 35–36**: 4 cores of an Intel Core i7-10875H (no AVX-512).
- **Week 37 onward**: Marked `// provisional` pending final calibration.

Parallel tasks scale via OpenMP (`OMP_NUM_THREADS`, defaulting to all hardware threads). Close background workloads before measuring.

Every benchmark round generates **fresh inputs** and verifies your output, preventing memoization across calls. Reported speedups are the median across rounds, with `±` indicating the interquartile spread (25th–75th percentile); a wide spread usually signals host contention.

Control input generation with `TIRA_SEED`:

| `TIRA_SEED` | Behavior |
| --- | --- |
| unset | Fixed deterministic inputs across runs (ideal for A/B comparisons of your own optimizations). |
| integer | Deterministic inputs from a custom seed. |
| `random` | Fresh random inputs on every round (used by the course grader). |

```bash
TIRA_SEED=random ./build/release/week17/w17_bench task3
```

The course grader (`grader/README.md`) copies only your task files into a clean sandboxed copy of this directory. See `CALIBRATION.md` for the goal-calibration methodology.

## Task files by week

| Week | Tasks | Files |
| --- | --- | --- |
| 1–16 | 1–8 | `week01/task1_count_odd.cpp` … `week16/task8_mine.cpp` (one file per task) |
| 6 | 1–8 | `week06/task1_undo.hpp` … `week06/task8_history.hpp` (classes) |
| 11 | 5, 6, 8 | `week11/task5_emergency_room.hpp`, `task6_top_list.hpp`, `task8_limiter.hpp` (classes) |
| 12 | 1, 2, 7 | `week12/task1_exchange.hpp`, `task2_download.hpp`, `task7_ranking.hpp` (classes) |
| 17 | 1 | `week17/task1_moving_average.cpp` |
| 17 | 2–8 | `week17/task2_blend_plane.cpp` … `week17/task8_prefix_sum.cpp` |
| 18 | 1, 2, 3, 7 | `week18/task1_build_csr.cpp`, `task2_dijkstra.cpp`, `task3_shortest_path.cpp`, `task7_distances.cpp` (tasks 2–3 also edit `dijkstra.hpp`) |
| 18 | 4 | `week18/heap4.hpp` |
| 18 | 5, 6 | `week18/task5_min_child_avx512.cpp`, `week18/task6_min_child_avx2.cpp` |
| 18 | 8 | `week18/workspace.hpp` |
| 19 | 1 | `week19/astar.hpp` |
| 19 | 2–8 | `week19/task2_geo.cpp` … `week19/task8_landmark_rows.cpp` |
| 20 | 1, 2, 6, 7 | `week20/task1_shortcuts.cpp`, `task2_contract.cpp`, `task6_min_plus.cpp`, `task7_parallel.cpp` |
| 20 | 3 | `week20/witness.hpp` (and `task2_contract.cpp`) |
| 20 | 4, 5 | `week20/query.hpp`, `task4_query.cpp`, `task5_path.cpp` |
| 20 | 8 | `week20/task7_parallel.cpp` |
| 21 | 1–8 | `week21/task1_index.cpp` … `week21/task8_parallel_index.cpp` (task 2 also contains `and_query`) |
| 22 | 1–6, 8 | `week22/task1_push.cpp` … `week22/task6_pull_parallel.cpp`, `week22/task8_order.cpp` |
| 22 | 7 | `week22/task6_pull_parallel.cpp` |
| 23 | 1–8 | `week23/task1_distance.cpp` … `week23/task8_batch.cpp` (task 6 contains three functions) |
| 24 | 1–8 | `week24/task1_select.cpp` … `week24/task8_settings.cpp` |
| 25 | 1–8 | `week25/task1_eytzinger.cpp` … `week25/task8_parallel_build.cpp` |
| 26 | 1–4, 6–8 | `week26/task1_find.cpp` … `week26/task4_erase.cpp`, `week26/task6_node_avx2.cpp` … `week26/task8_bulk_load.cpp` |
| 26 | 5 | `week26/task5_fuzz.hpp` (template shared by tests and `fuzz.cpp`) |
| 27 | 1–4, 6–8 | `week27/task1_slotted_page.cpp` … `week27/task4_sketch.cpp`, `week27/task6_blocked_sketch.cpp` … `week27/task8_guards.cpp` |
| 27 | 5 | `week27/task5_wtinylfu.hpp` (class template) |
| 28 | 1–3, 5–8 | `week28/task1_robin_hood.cpp` … `week28/task3_swiss_erase.cpp`, `week28/task5_batch.cpp` … `week28/task8_consistent.cpp` |
| 28 | 4 | `week28/task4_group_sse.hpp` |
| 29 | 1–3, 6, 7 | `week29/task1_find.cpp` … `week29/task3_scan.cpp`, `week29/task6_lpm.cpp`, `week29/task7_parallel_build.cpp` |
| 29 | 4, 5 | `week29/task4_find16.hpp`, `week29/task5_lower16.hpp` |
| 29 | 8 | `week29/task7_parallel_build.cpp` |
| 30 | 1–5, 7, 8 | `week30/task1_morton.cpp` … `week30/task5_queries.cpp`, `week30/task7_str_parallel.cpp`, `week30/task8_batch.cpp` |
| 30 | 6 | `week30/task6_node_avx2.hpp` |
| 31 | 1–8 | `week31/task1_wal.cpp` … `week31/task8_subcompactions.cpp` |
| 32 | 1–7 | `week32/task1_find.cpp` … `week32/task7_check.cpp` |
| 32 | 8 | `week32/task8_stress.hpp` (template used by tests) |
| 33 | 1 | `week33/task1_measure.hpp` (three functions, one templated) |
| 33 | 2–8 | `week33/task2_latency.cpp` … `week33/task8_poly.cpp` |
| 34 | 1–6 | `week34/task1_popcount.cpp` … `week34/task6_columns.cpp` |
| 34 | 7, 8 | `week34/task7_min_max.cpp`, `week34/task8_query_simd.cpp` (C++26 `<simd>`) |
| 35 | 1–8 | `week35/task1_radix.cpp` … `week35/task8_merge.cpp` |
| 36 | 1–3, 5–8 | `week36/task1_select.cpp` … `week36/task3_nulls.cpp`, `week36/task5_perfect.cpp` … `week36/task8_morsels.cpp` |
| 36 | 4 | `week36/task4_groups.hpp` (class) |
| 37 | 1, 3–8 | `week37/task1_csv.cpp`, `week37/task3_json.cpp` … `week37/task8_table.cpp` |
| 37 | 2 | `week37/task2_strings.hpp` |
| 38 | 1–8 | `week38/task1_spsc.hpp` … `week38/task8_scenarios.hpp` (templates also driven by the model checker) |
| 39 | 1–3, 6, 8 | `week39/task1_arena.hpp` … `week39/task3_thread_cache.hpp`, `week39/task6_log.hpp`, `week39/task8_pool.hpp` (classes) |
| 39 | 4, 5, 7 | `week39/task4_fragmentation.cpp`, `week39/task5_direct.cpp`, `week39/task7_reader.cpp` |
| 40 | 1–4 | `week40/systems` (distributed separately by the instructor) |
| 41 | 1, 2, 4, 6–8 | `week41/task1_blend.cu` … `week41/task8_accelerations.cu` |
| 41 | 3, 5 | `week41/task3_busy.cpp`, `week41/task5_blocks.cpp` (host-side) |
| 42 | 1 | `week42/task1_sectors.cpp` (host-side) |
| 42 | 2–8 | `week42/task2_transpose.cu` … `week42/task8_depth.cu`, plus shared `week42/task_helpers.hpp` |
| 43 | 1–8 | `week43/task1_histograms.cu` … `week43/task8_groups.cu`, plus shared `week43/task_helpers.hpp` |
| 44 | 1–8 | `week44/task1_pagerank.cu` … `week44/task8_components.cu`, plus shared `week44/task_helpers.hpp` |
| 45 | 1–4, 6, 8 | `week45/task1_tiles.cu` … `week45/task4_two_buffers.cu`, `week45/task6_blocks.cu`, `week45/task8_fastest.cu`, plus shared `week45/task_helpers.hpp` |
| 45 | 5, 7 | `week45/task5_fp8.hpp`, `week45/task7_layout.hpp` (host, device, and compile-time helpers) |
| 46 | 1–8 | `week46/task1_nearest.cu` … `week46/task8_index.cu`, plus shared `week46/task_helpers.hpp` |
| 47 | 1–8 | `week47/task1_filter.cu` … `week47/task8_query.cu`, plus shared `week47/task_helpers.hpp` |
| 48 | 1–7 | `week48/task1_parts.cu` … `week48/task7_sort_keys.cu`, plus shared `week48/task_helpers.hpp` |
| 48 | 8 | `week48/task8_plan.cpp` (host-side) |
| 49 | 1–4, 6–8 | `week49/task1_gate.cpp` … `week49/task4_circuit.cpp`, `week49/task6_grover.cpp` … `week49/task8_maxcut.cpp`, plus shared `week49/task_helpers.hpp` (CPU presets) |
| 49 | 5 | `week49/task5_gpu.cu` (GPU presets) |

Each week's `tasks.hpp` defines the exact function signatures and contracts. Some weeks include shared support headers (such as `week08/graph.hpp`, `week15/union_find.hpp`, or `week16/flow.hpp`). Do not edit those support headers, test suites, reference baselines, or benchmarks—the grader always builds against its own clean copies.

## Datasets

- **Weeks 1–16**: Hand-crafted edge cases, progressively larger random tests, and one large stress input per task (fixed seeds for reproducible runs).
- **Weeks 18–19**: DIMACS New York road network if fetched via `tools/download_dimacs.sh`; otherwise a synthetic road graph of matching size.
- **Week 20**: Synthetic grids (25,600 and 40,000 nodes), keeping baseline contraction runtime reasonable.
- **Week 21**: Synthetic documents with Zipf-distributed terms.
- **Week 22**: SNAP `web-Google` graph if fetched via `tools/download_snap.sh`; otherwise a matching synthetic web graph.
- **Weeks 23–24**: Leading vectors from SIFT1M if fetched via `tools/download_sift.sh`; otherwise SIFT-like synthetic vectors (200k for week 23, 100k for week 24).
- **Weeks 25–28**: Synthetic keys and access traces.
- **Week 29**: Synthetic keys; task 6 uses the IPv4 BGP table from `tools/download_bgp.sh` if present, otherwise a synthetic table with a realistic prefix-length distribution.
- **Week 30**: Synthetic 2D coordinates modeled on Finnish towns.
- **Weeks 31–32**: Synthetic key-value workloads and concurrent transactions. Run all week 32 tests under `tsan` as well.
- **Weeks 33–34**: Synthetic numeric arrays, text, orders, and bytecode programs.
- **Weeks 35–37**: Synthetic keys, relational tables, CSV/JSON payloads, and numbers.
- **Week 38**: Synthetic values, task trees, and concurrency histories.
- **Week 39**: Synthetic allocation traces and disk I/O files. Point `TIRA_SCRATCH` at an existing directory on an SSD with at least 1.5 GB free (`/tmp` is often RAM-backed `tmpfs` and will not measure real disk I/O).
- **Week 40**: Each service generates its own dataset and request stream.
- **Weeks 41–43**: Synthetic images, numeric arrays, matrices, bracket strings, keys, and key-value pairs.
- **Week 44**: Synthetic social and road graphs generated on the host before each benchmark (takes a few seconds).

## Notes for weeks 33–34

- Week 33 focuses on measurement—always use `release` on an idle machine. Task 1 targets sample variance below 10% rather than a speedup; task 7 is graded purely on passing its tests.
- Under `release` with GCC, week 33 compiles the interpreter four ways (`-O3`, LTO, PGO, and LTO+PGO), running your training script (`task7_train.cpp`) during the build to gather profile data. Editing `task7_train.cpp` triggers a rebuild of the PGO binaries.
- VMs and WSL 2 often hide hardware PMU counters, causing `perf stat` to print `<not supported>` for cycles and instructions; chapter 33 covers fallback techniques, and the course machine exposes full counters.
- Week 34 tasks 7–8 compile as C++26 using `<simd>`; do not use raw platform intrinsics in those files.

## Notes for weeks 35–40

- Every week 38 data structure is concurrent—run the `tsan` preset in addition to `debug`. Start with the `"every order of small programs"` tests powered by the single-threaded model checker (`week38/model.hpp`), which prints the exact failing interleaving.
- Week 38 includes two extra tools: `w38_litmus` runs the chapter's litmus test across two real cores, and `w38_orders` systematically relaxes memory orderings one at a time to show which barriers are load-bearing:

  ```bash
  ./build/release/week38/w38_orders
  ```

- Week 39 relies on `O_DIRECT` and `io_uring`. Many container runtimes and hardened servers block `io_uring`; tests will report if it is unavailable, in which case use a VM or native Linux host.
- Week 40 replaces task files with four full services supplied by your instructor under `week40/systems` (without that folder, CMake builds only the chapter's worked example). Write your chosen service name to `week40/systems/my-system.txt` and evaluate it:

  ```bash
  ./build/release/week40/w40_bench
  ./build/release/week40/w40_sweep store
  ./build/release/week40/w40_bench store --rate 20000 --use --profile wall
  ```

  `w40_bench` checks whether your service meets its SLA target, `w40_sweep` plots latency across load levels, and `--rate ... --use --profile wall` profiles resource saturation and thread wait time at a fixed request rate. Run `ctest --preset debug -R w40` for functional tests.

Please keep your solutions private and do not publish them in a public repository. This is a request to everyone who takes the course, and the license doesn't require it.

## License

Copyright © 2026 Niklas E. O. Harju. The code in this directory is licensed under the [GNU AGPL 3.0](../LICENSES/AGPL-3.0-only.txt), with the additional terms in [`LICENSE.md`](../LICENSE.md). It belongs to a course that is based on *Tietorakenteet ja algoritmit* by Antti Laaksonen.
