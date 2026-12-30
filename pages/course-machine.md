---
title: Computers
permalink: /course-machine/
nav: 5
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

{% capture repo %}https://github.com/{{ site.repository }}/tree/{{ site.repository_branch }}{% endcapture %}

# Computers

Parts I and II need nothing more than a sufficiently modern C++ compiler, so you can complete them on almost any laptop or desktop. From Part III onward—including the CPU half of Part VII (weeks 50–53)—we rely on x86-64 vector instructions and Linux profiling tools, so the processor architecture matters. For Part VI (weeks 41–48 and week 49 task 5) and the GPU half of Part VII (weeks 54–57), you also need an NVIDIA GPU with CUDA.

## The compiler

All course programs are written in C++23 and print containers directly with `std::println`, which requires GCC 15 or newer. We build and calibrate with GCC 16, and we strongly recommend using it yourself so that compiler diagnostics and code generation match the chapters. Although GCC 16 is newer than most distribution packages, you can install it neatly into your home directory without touching the system toolchain; the [README]({{ repo }}/cpp#toolchain--hardware-requirements) gives the exact commands for GCC 16 and the supporting tools.

On Windows, install [WSL 2](https://learn.microsoft.com/en-us/windows/wsl/install), which runs a full Linux environment alongside Windows.

On macOS, you can install GCC via [Homebrew](https://formulae.brew.sh/formula/gcc). When you configure the `debug` preset, CMake probes whether your compiler supports the sanitizers that halt a program at the first memory bug. If they aren't available on your Mac, CMake prints a warning and builds the local tests without them—which makes subtle memory errors harder to spot locally, though the course grader always runs with sanitizers enabled.

## The processor

From Part III onward, you need an x86-64 processor with AVX2 (available on Intel Core and Xeon chips since 2013, and AMD processors since 2017). On Linux, check for it with:

```console
$ grep -o -m 1 avx2 /proc/cpuinfo
avx2
```

If that command produces no output, your processor lacks AVX2.

You also need Linux. Almost everything works inside WSL 2, though `perf` typically cannot read hardware cycle and instruction counters inside WSL 2 or other virtual machines. ([Week 33]({{ '/week33/' | relative_url }}) explains how to work around missing PMU counters.)

In the CPU half of Part VII (weeks 50–53), we also inspect disassembly with `objdump -d -M intel` and model port pressure with `llvm-mca`. Every task that targets newer x86-64 extensions (`AVX-512`, `GFNI`, `cldemote`, `WAITPKG`) still assembles into the binary and selects its implementation via runtime CPUID checks, so all tests pass on any standard x86-64-v3 (AVX2/FMA/BMI2) host.

## AVX-512

Seven tasks in Parts III to V target AVX-512, which most laptops do not support: task 5 of week 18, task 5 of week 25, task 7 of week 26, tasks 3 and 4 of week 34, task 5 of week 35, and task 2 of week 36. You can still write and verify these implementations using Intel's [Software Development Emulator](https://www.intel.com/content/www/us/en/developer/articles/tool/software-development-emulator.html), which emulates AVX-512 instructions in software. Emulation is too slow for benchmarking—it confirms correctness, while timing requires the course machine. (In Part VII's weeks 50, 51 and 53, the AVX-512 kernels assemble directly for disassembly checks and fall back to AVX2 automatically at runtime when AVX-512 is absent.)

## The GPU

In Part VI and the GPU half of Part VII (weeks 54–57), we write kernels with NVIDIA's CUDA; they do not run on GPUs from other vendors. You don't need a datacentre card, however—any GPU from the Turing generation (2018) onward suffices, such as a GeForce GTX 1650 or laptop RTX 2060. Check your GPU model, compute capability and driver version with:

```console
$ nvidia-smi --query-gpu=name,compute_cap,driver_version --format=csv
name, compute_cap, driver_version
NVIDIA GeForce RTX 2060 with Max-Q Design, 7.5, 595.112.07
```

The middle column is the **compute capability**, which identifies the architecture generation. Anything at 7.5 or higher runs every local test in Parts VI and VII. (Week 48 explores multi-GPU programming, yet a single GPU is enough to run all of its correctness tests.) Your NVIDIA driver must be version 580 or newer; if you have an Ampere (8.0/8.6) or Ada/Hopper (8.9/9.0) card, you can also run the newer architectural paths directly.

You also need **CUDA 13.5** or newer, which installs cleanly into your home directory just like GCC 16—see the [README]({{ repo }}/cpp#toolchain--hardware-requirements) for the setup commands. CUDA works under WSL 2 as well, provided you install only the Windows host driver and never a second Linux driver inside WSL.

What about Part VII's Ampere, Ada and Blackwell B200/B300 PTX chapters (weeks 54–57) if you only have a Turing or consumer RTX GPU? Every runnable task in weeks 54–57 uses `#if __CUDA_ARCH__` guards with a mathematically equivalent Turing fallback, so all tests and benchmarks run natively on `sm_75`, `sm_86` and `sm_89` under both `gpu` and `gpu-debug` (`compute-sanitizer`). Alongside the runnable binaries, CUDA 13.5 compiles dedicated **`.fatbin` contract binaries** straight on your machine for newer silicon—Ampere (`sm_86`) in weeks 54–55, Ada (`sm_89`) in week 55, and Blackwell B200/B300 (`sm_100a` and `sm_103a`) in weeks 56–57. CTest then inspects those fatbins automatically with `cuobjdump` to verify zero register spills and confirm that the exact target SASS opcodes (`HMMA`, `UTMALDG.2D`, `UTCHMMA`, `LDTM`, and SFU-free polynomial paths) were emitted. You can therefore write, compile and audit real Blackwell PTX without owning a Blackwell server.

If you don't have an NVIDIA GPU, we plan to offer a shared GPU development server, though it isn't online yet. Until then, you can rent a GPU instance from a cloud provider—just remember that GPU instances cost far more than a small CPU virtual machine, so switch yours off as soon as you finish.

## If you have a Mac or another ARM computer

Parts I and II work smoothly on Apple silicon and other ARM machines. For Part III onward, however, Apple silicon is not x86-64: it lacks AVX2, and Intel's emulator won't run on it either. We plan to provide a shared Linux x86-64 development server that you can reach over `ssh` with GCC, GDB and `perf` pre-installed. Until that server is live, any modest x86-64 Linux virtual machine from a cloud provider is enough to build and test your code.

## The course machine

The automated grader runs on a dedicated host equipped with AVX2 and AVX-512, at least 16 cores and a fast SSD, with no interactive student logins. Submissions wait in a queue and receive exclusive cores while they run, so your timing is never skewed by anyone else's workload. A second dedicated grading host with an NVIDIA GPU will handle Part VI and the GPU weeks of Part VII in the same isolated way.

Neither course machine is online yet. Once they are running, we'll re-calibrate all speed targets on them, so a few provisional goals may shift slightly.

## When you share a computer

On a shared development server, you aren't alone. Launching a 16-thread benchmark slows down everyone else on the host—and their workloads invalidate your timings in return. Keep four habits in mind:

* Use only a few threads while debugging; `OMP_NUM_THREADS=2` is plenty to expose a data race.
* Check `top` before timing CPU code, or `nvidia-smi` before timing GPU code. If the machine is busy, wait—or don't trust the measurements.
* Confirm that none of your processes are still running before you log out.
* Keep your working directory private with `chmod 700` so other users cannot read your solutions.
