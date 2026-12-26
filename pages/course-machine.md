---
title: Computers
permalink: /course-machine/
nav: 5
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

{% capture repo %}https://github.com/{{ site.repository }}/tree/{{ site.repository_branch }}{% endcapture %}

# Computers

Parts I and II only need a C++ compiler that's new enough, so you can do them on almost any computer. From Part III on, we use the vector instructions of x86-64 processors, so it matters which processor you have. For Part VI, you also need a GPU from NVIDIA.

## The compiler

Our programs are written in C++23, and we print whole lists with `std::println`. For this you need GCC 15 or newer. We use GCC 16, and it's best if you use it too, because then you see the same messages as in the chapters. It's newer than the compiler that comes with your system, but you can install it into your home folder without changing anything else. The [README]({{ repo }}/cpp#toolchain--hardware-requirements) has the commands for this and for the other tools.

On Windows, you can install [WSL 2](https://learn.microsoft.com/en-us/windows/wsl/install), which runs Linux next to your other programs.

On a Mac, you can install GCC with [Homebrew](https://formulae.brew.sh/formula/gcc). When you configure the preset `debug`, CMake tries out whether this compiler has the sanitizers, which stop a program at the first memory error. If they don't work on your Mac, you'll see a warning, and the tests are built without them. Then it can take longer to find the reason when a program behaves in a strange way, but the grader always uses the sanitizers.

## The processor

From Part III on, you need a processor with AVX2. Intel's Core and Xeon processors have it since 2013, and AMD's processors since 2017. On Linux, you can ask for it like this:

```console
$ grep -o -m 1 avx2 /proc/cpuinfo
avx2
```

If the command prints nothing, your processor doesn't have AVX2.

You also need Linux. Almost everything works in WSL 2 as well. However, `perf` often can't count cycles and instructions in it, or in any other virtual machine. ([Week 33]({{ '/week33/' | relative_url }}) explains what you can measure without them.)

## AVX-512

Seven tasks use AVX-512, which most laptops don't have: task 5 of week 18, task 5 of week 25, task 7 of week 26, tasks 3 and 4 of week 34, task 5 of week 35, and task 2 of week 36. You can still write and test this code with Intel's [Software Development Emulator](https://www.intel.com/content/www/us/en/developer/articles/tool/software-development-emulator.html), which runs a program as if your processor had AVX-512. It's slow, so it tells you whether your code is correct, but not whether it's fast. For this you need the course machine.

## The GPU

In Part VI, we write programs for GPUs with NVIDIA's CUDA, and they don't run on the GPUs of other companies. You don't need a large one, though. Every GPU of the generation Turing (2018) or newer is enough, for example a GeForce GTX 1650. This command shows you which GPU you have, and the version of its driver:

```console
$ nvidia-smi --query-gpu=name,compute_cap,driver_version --format=csv
name, compute_cap, driver_version
NVIDIA GeForce RTX 2060 with Max-Q Design, 7.5, 595.112.07
```

The number in the middle is the compute capability, which stands for the generation of the GPU. You need 7.5 or more, and then all tasks run on your GPU. (Week 48 is about several GPUs, but one is enough for its tasks.) The driver needs to be version 580 or newer. If your GPU is newer, you can also try the parts of the text that need 8.0 or 9.0.

You also need CUDA 13.5, which you can install into your home folder, just like the compiler. The [README]({{ repo }}/cpp#toolchain--hardware-requirements) has the commands. CUDA works in WSL 2 too, but there you only install the driver for Windows, and not a second one inside of WSL.

If you don't have such a GPU, we plan a second development server with one. It isn't running yet. Until then, you can also rent a computer with a GPU from a cloud provider. This costs a lot more than a small virtual machine, so don't forget to switch it off when you're done.

## If you have a Mac or another ARM computer

You can do Parts I and II on such a computer. But the processors in Macs with Apple silicon don't have AVX2, because they aren't x86-64 processors at all, and Intel's emulator doesn't run on them either. For the later parts, we plan a development server: a computer with Linux where you can log in with `ssh`, compile your code, and use gdb and `perf`. It isn't running yet. Until then, a small virtual machine from any cloud provider is enough to write and test your code, as long as it has an x86-64 processor.

## The course machine

The grader needs a computer of its own. It'll have AVX2 and AVX-512, at least 16 cores and a fast SSD, and you won't be able to log in to it. Your code waits in a queue, and when it's your turn, it gets some cores that nobody else can use. This way, the speed of your code doesn't depend on what the others are doing. For Part VI, there'll be another computer with a GPU, and it works in the same way.

The course machine isn't running yet either. Once it is, we'll measure all speed goals again there, so some of them may still change a little.

## When you share a computer

On the development server, you're not alone. A program with 16 threads makes everybody else's programs slower, and theirs make your measurements useless. So it's best to do this:

* Use only a few threads while you're looking for a bug. `OMP_NUM_THREADS=2` is enough to find a data race.
* Look at `top` before you measure, or at `nvidia-smi` if you want to use the GPU. If other programs are running, wait, or don't trust the numbers.
* Check that your own programs have stopped before you log out.
* Make your folder private with `chmod 700`, so that nobody can read your solutions.
