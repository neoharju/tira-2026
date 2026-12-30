# Course grader

`grade.sh` evaluates one week of a single student submission on the course machine:

```bash
grader/grade.sh --week 17 --submission /srv/submissions/student42 --out /srv/results/student42/week17
```

It prints a concise summary and saves both the summary and full per-step logs under `--out`.

| Exit status | Meaning |
|---|---|
| `0` | Every graded task passes (week 40: all 4 automatic points). |
| `1` | The submission was graded, and at least one task fails or it has no points. |
| `2` | There is no complete result: a wrong option, a missing tool, a sandbox that does not start, or a build that does not work (also when the submission does not compile). The summary names the presets that failed to build. |

## Grading pipeline

1. **Clean template copy** — Copies the grader's clean reference tree (`--template`, defaulting to the parent directory of `grader/`) into a fresh temporary workspace.
2. **Allow-listed file import** — Copies **only** the permitted student files for that week:
   - `task*` files (excluding `tasks.hpp`);
   - designated editable headers: `heap4.hpp`, `workspace.hpp`, and `dijkstra.hpp` (week 18); `astar.hpp` (week 19); `witness.hpp` and `query.hpp` (week 20); `lpm.hpp` (week 29);
   - for week 40, files under `systems/` (`store`, `search`, `routes`, `sales`, and `solutions`, including newly added files) plus `my-system.txt`. The template must contain the instructor-supplied starter services in `week40/systems`, which are omitted from the public repo.

   Tests, reference baselines, benchmarks, input generators, CMake files, and `common/` always come from the grader's own tree. Any ignored modifications in the submission are listed in the summary for transparency.
3. **Review list** — Lists code for human review: reading environment variables, filesystem or `/proc` access, stopping the process, touching benchmark state, inline assembly, and code that runs before `main()`. The list has two sources: the changed lines of the source, and the symbols of the compiled object files, which also show a call that a macro or a template hides. The list is a help for the reader and not a protection: it never fails a submission, and a determined author can get around it. The sandbox and the random inputs are the protection.
4. **Weeks 1–16** — Builds `debug` (ASan+UBSan) and `release`, and then runs the tests of both. A task passes if both presets pass within the 10-second per-task timeout. (`tsan` and benchmarks are skipped for these weeks.)
5. **Weeks 17–40** — Pinned to `--cpus`, with a time limit for each step:
   1. Build `debug` (GCC 16, ASan + UBSan), `tsan` (Clang + ThreadSanitizer) and `release`.
   2. Run the tests of `debug` and `tsan`.
   3. Run the `release` benchmark `--runs` times with `TIRA_SEED=random`, with each benchmark task in its own sandbox (requiring exit status `0` to credit a speed goal). Any task crashing or producing no result is marked as missing its target.
6. **Pass criterion** — A task passes when all tests pass across required presets and more than half of the benchmark runs meet its speedup target.
7. **Week 40 scoring** — Grades a single complete service. Because a service spawns 8 worker threads and the load generator needs its own core, allocate at least 9 cores via `--cpus`. The script awards up to 4 of 8 points (3 for hitting the performance target, 1 for tests); the remaining 4 points come from manual review of the profile and report.
8. **Week 39 scratch disk** — Point `TIRA_SCRATCH` to an SSD directory with at least 1.5 GB free. The grader creates an isolated per-submission subdirectory and deletes it upon completion.
9. **Weeks 41–49 (GPU)** — Weeks 41–48 build and test with `gpu-debug` (running each test twice under `compute-sanitizer`: `memcheck` and `racecheck`) and `gpu`, then run the `gpu` benchmark with the same pass criteria as steps 5–6. Week 49 is hybrid: tasks 1–4 and 6–8 use the CPU presets, and task 5 uses `gpu-debug` and `gpu` when an NVIDIA GPU and `nvcc` are present.

## Sandbox isolation

Every build and execution step runs inside a [bubblewrap](https://github.com/containers/bubblewrap) (`bwrap`) sandbox:

- **Namespaces**: Isolated network, PID, IPC, UTS, user, and cgroup namespaces—**no network access** and no visibility into host processes.
- **Filesystem**: System paths (`/usr`, `/etc`, toolchains) are mounted **read-only**. `/home` and all unmounted host directories do not exist inside the sandbox; `grade.sh` refuses to mount `/`, `/home`, `/root`, `/tmp`, or `$HOME` as a toolchain prefix.
- **GPU devices**: `/dev/nvidia*` devices are exposed only during weeks 41–49.
- **Build before run**: All presets are built before the first program of the student starts. A build step can write only to the build folder of its own preset (`build/<preset>`); the sources are read-only.
- **Read-only grader files**: Every step that runs student code (tests and benchmarks) sees the whole workspace **read-only**: the tests, the benchmarks, the build folders and `TIRA_DATA`. So a submission cannot replace a test or a program that a later step uses. The only writable places are a private `/tmp` and `/dev/shm`, an in-memory folder for the logs of CTest, and (for week 39) the submission's SSD scratch subdirectory. (For week 33's PGO training step, student code runs with `/grade` read-only and only its `build/release/week33/profile/<variant>` directory writable, after which the grader validates that only flat regular `*.gcda` files were written and disarms the training binary before continuing the release build.)
- **One sandbox for each test**: The names of the tests come from `ctest -N` before any student code runs. Then each test runs in its own sandbox, and its exit status is the result. Printed text never counts, so a program cannot print the result of another test. A program that never ends or that stops CTest costs only its own test.
- **Privileges & lifecycle**: Runs as `nobody` with all capabilities dropped, in a new session (detached from the controlling terminal), and terminates automatically if the grader exits.

`grade.sh` refuses to run as root. Inside the sandbox, `nobody` is the account that started the script, so root outside would still be root for the files of the host. Run it under a dedicated service account without any rights.

The sandbox isolates the host, the grader's files and other submissions, but cannot prevent student code linked into a test or benchmark binary from inspecting or stopping that same process. Step 3 lists suspicious constructs for review, and `TIRA_SEED=random` (see `CALIBRATION.md`) defeats input memorization.

`grader/test_grade.sh` tests all of this with a submission that attacks the grader. Run it after a change to `grade.sh` and on a new grading machine.

## Limits

| Resource | Limit of one step | How |
|---|---|---|
| Wall time | `--timeout` (default 1800 s) | `timeout` |
| Cores | `--cpus` | `taskset` |
| Memory, including `/tmp` and `/dev/shm` | `TIRA_MEMORY` (default 75% of the memory of the machine), no swap | cgroup: `systemd-run --user --scope` |
| Processes and threads | 512 | cgroup and `RLIMIT_NPROC` |
| `/tmp`, `/dev/shm` | 4 GB, 1 GB | size of the `tmpfs` |
| One file | 4 GB | `RLIMIT_FSIZE` |
| Folder on the disk (a build folder, or the scratch folder of week 39) | 8 GB | the grader measures it every 2 seconds and stops the step |
| Output | 16 MB | the rest is cut off |

Never use `ulimit -v` instead of the cgroup: ASan and TSan reserve terabytes of virtual address space. If several graders run on one machine, set `TIRA_MEMORY` so that the sum fits into its memory.

The cgroup needs the systemd user manager of the service account. An account without a login gets it with:

```bash
sudo loginctl enable-linger grader
```

If the grader cannot set the limits, it stops with exit status 2. `TIRA_MEMORY=none` grades without a memory limit (for example in a CI container that is thrown away); then the kernel stops the student's program first if the machine runs out of memory. For a stricter limit of the disk, set `TMPDIR` to a filesystem with a quota.

## Host requirements

- **Core tools**: GCC 16 (`TIRA_GCC`), Clang with LLVM's OpenMP runtime (`TIRA_CLANG`), CMake, `bubblewrap` 0.7 or newer, `util-linux` (`taskset`, `prlimit`, `choom`), systemd, and Python 3.
- **Kernel**: Linux 5.14 or newer. On older kernels, the process limit counts all processes of the account and not only the ones in the sandbox.
- **GPU weeks (41–49)**: NVIDIA GPU with compute capability **8.9+** (Ada Lovelace or newer), driver **580+**, and CUDA **13.5** (`TIRA_NVCC` pointing to `nvcc`). Dedicate the GPU exclusively to one grader instance at a time. If students have shell access on the host, enable non-root access to GPU performance counters for Nsight Compute.
- **Week 48 task 6**: NCCL **2.30+** installed either inside the CUDA prefix (parent of `bin/nvcc`) or under `/usr`. The sandbox only mounts those trees and strips `NCCL_HOME`. One GPU suffices for correctness; two identical GPUs enable the multi-GPU targets on tasks 3, 6, and 7.
- **Week 39**: SSD storage and kernel support for `io_uring` (`kernel.io_uring_disabled=0`).
- **Offline `doctest.h`**: Because sandboxed builds have no network access, `grade.sh` downloads `doctest.h` once on the host, verifies its SHA-256, caches it in `TIRA_CACHE`, and stages it into each build directory.
- **Unprivileged user namespaces**: Kernel must permit unprivileged user namespaces (`kernel.unprivileged_userns_clone=1` on Debian/Ubuntu). On Ubuntu 24.04/26.04, configure an AppArmor profile permitting `bwrap`.
