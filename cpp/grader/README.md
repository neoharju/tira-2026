# Course grader

`grade.sh` evaluates one week of a single student submission on the course machine:

```bash
grader/grade.sh --week 17 --submission /srv/submissions/student42 --out /srv/results/student42/week17
```

It prints a concise summary and saves both the summary and full per-step logs under `--out`.

## Grading pipeline

1. **Clean template copy** — Copies the grader's clean reference tree (`--template`, defaulting to the parent directory of `grader/`) into a fresh temporary workspace.
2. **Allow-listed file import** — Copies **only** the permitted student files for that week:
   - `task*` files (excluding `tasks.hpp`);
   - designated editable headers: `heap4.hpp`, `workspace.hpp`, and `dijkstra.hpp` (week 18); `astar.hpp` (week 19); `witness.hpp` and `query.hpp` (week 20); `lpm.hpp` (week 29);
   - for week 40, files under `systems/` (`store`, `search`, `routes`, `sales`, and `solutions`, including newly added files) plus `my-system.txt`. The template must contain the instructor-supplied starter services in `week40/systems`, which are omitted from the public repo.

   Tests, reference baselines, benchmarks, input generators, CMake files, and `common/` always come from the grader's own tree. Any ignored modifications in the submission are listed in the summary for transparency.
3. **Static review audit** — Flags patterns for human review: reading environment variables, filesystem or `/proc` access, touching benchmark state, inline assembly, and pre-`main()` constructors. Flags are informational and do not automatically fail a submission.
4. **Weeks 1–16** — Builds and runs tests inside the sandbox under `debug` (ASan+UBSan) and `release`. A task passes if both presets pass within the 10-second per-task timeout. (`tsan` and benchmarks are skipped for these weeks.)
5. **Weeks 17–40** — Inside the sandbox, pinned to `--cpus` with per-step timeouts:
   1. Build and test with `debug` (GCC 16, ASan + UBSan).
   2. Build and test with `tsan` (Clang + ThreadSanitizer).
   3. Build `release` and run the benchmark `--runs` times with `TIRA_SEED=random`. If a crash or abort stops the suite early, remaining tasks are re-run individually; any task still producing no result is marked as missing its target.
6. **Pass criterion** — A task passes when all tests pass across required presets and more than half of the benchmark runs meet its speedup target.
7. **Week 40 scoring** — Grades a single complete service. Because a service spawns 8 worker threads and the load generator needs its own core, allocate at least 9 cores via `--cpus`. The script awards up to 4 of 8 points (3 for hitting the performance target, 1 for tests); the remaining 4 points come from manual review of the profile and report.
8. **Week 39 scratch disk** — Point `TIRA_SCRATCH` to an SSD directory with at least 1.5 GB free. The grader creates an isolated per-submission subdirectory and deletes it upon completion.
9. **Weeks 41–48 (GPU)** — Builds and tests with `gpu-debug` (running each test twice under `compute-sanitizer`: `memcheck` and `racecheck`) and `gpu`, then runs the `gpu` benchmark with the same pass criteria as steps 5–6.

## Sandbox isolation

Every build and execution step runs inside a [bubblewrap](https://github.com/containers/bubblewrap) (`bwrap`) sandbox:

- **Namespaces**: Isolated network, PID, IPC, UTS, user, and cgroup namespaces—**no network access** and no visibility into host processes.
- **Filesystem**: System paths (`/usr`, `/etc`, toolchains) are mounted **read-only**. `/home` and all unmounted host directories do not exist inside the sandbox.
- **GPU devices**: `/dev/nvidia*` devices are exposed only during weeks 41–48.
- **Writable paths**: Restricted to the temporary workspace copy, a private `/tmp`, and (for week 39) the submission's SSD scratch subdirectory. Reference datasets (`TIRA_DATA`) are mounted read-only.
- **Privileges & lifecycle**: Runs as `nobody` with all capabilities dropped, in a new session (detached from the controlling terminal), and terminates automatically if the grader exits.
- **Resource limits**: `timeout` caps wall time per step and `taskset` pins execution to `--cpus`. Memory can be capped via `TIRA_MEMORY` (e.g., `24G`) using `systemd-run` cgroups—never use `ulimit -v`, as ASan/TSan reserve terabytes of virtual address space.

Run `grade.sh` under a dedicated unprivileged service account. Although student code maps to `nobody` inside the user namespace, its host-level processes remain owned by the invoking user.

The sandbox isolates the host and other submissions, but cannot prevent student code linked into the benchmark binary from inspecting in-process benchmark memory. Step 3 flags suspicious constructs for review, and `TIRA_SEED=random` (see `CALIBRATION.md`) defeats input memorization.

## Host requirements

- **Core tools**: GCC 16 (`TIRA_GCC`), Clang with LLVM's OpenMP runtime (`TIRA_CLANG`), CMake, `bubblewrap`, `taskset` (`util-linux`), and Python 3.
- **GPU weeks (41–48)**: NVIDIA GPU with compute capability **8.9+** (Ada Lovelace or newer), driver **580+**, and CUDA **13.5** (`TIRA_NVCC` pointing to `nvcc`). Dedicate the GPU exclusively to one grader instance at a time. If students have shell access on the host, enable non-root access to GPU performance counters for Nsight Compute.
- **Week 48 task 6**: NCCL **2.30+** installed either inside the CUDA prefix (parent of `bin/nvcc`) or under `/usr`. The sandbox only mounts those trees and strips `NCCL_HOME`. One GPU suffices for correctness; two identical GPUs enable the multi-GPU targets on tasks 3, 6, and 7.
- **Week 39**: SSD storage and kernel support for `io_uring` (`kernel.io_uring_disabled=0`).
- **Offline `doctest.h`**: Because sandboxed builds have no network access, `grade.sh` downloads `doctest.h` once on the host, verifies its SHA-256, caches it in `TIRA_CACHE`, and stages it into each build directory.
- **Unprivileged user namespaces**: Kernel must permit unprivileged user namespaces (`kernel.unprivileged_userns_clone=1` on Debian/Ubuntu). On Ubuntu 24.04, configure an AppArmor profile permitting `bwrap`.
