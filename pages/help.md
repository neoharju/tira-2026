---
title: Help
permalink: /help/
nav: 8
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

{% capture repo %}https://github.com/{{ site.repository }}/tree/{{ site.repository_branch }}{% endcapture %}

# Help

## Where to ask

The original course runs a [Discord server](https://study.cs.helsinki.fi/discord/join/tira) where you can talk with fellow students and course staff. Dedicated channels for the C++ edition and the later parts do not exist yet, though you can already ask algorithmic questions covering Parts I and II there.

## How to ask

A sharp answer depends on knowing exactly what you ran and what happened. Include:

* the week and task number,
* the exact command you executed,
* the output it produced (if there is a wall of compiler errors, the first one is almost always the real cause),
* what you expected instead, and what you have already tried.

Please don't paste your solution into a public channel. If your question genuinely needs code, trim it down to a minimal example that reproduces the same failure—more often than not, distilling the example exposes the bug before you even hit send.

## Common problems

**The compiler can't find `<print>` or `<simd>`, or fails to print a `std::vector`.** CMake picked up your system compiler, which is too old. Install GCC 16 following the [README]({{ repo }}/cpp#toolchain--hardware-requirements) and point CMake at it. Because CMake caches the compiler inside an existing build directory, pass `--fresh` when switching:

```console
$ cmake --preset release --fresh -DCMAKE_CXX_COMPILER=$HOME/gcc16/bin/g++
```

**A test times out after 10 seconds.** In weeks 1 to 16, this usually means your algorithm is asymptotically too slow for the largest stress input. The last line of output names the test case that stalled. If all smaller tests pass, your logic is likely sound—count the operations your code performs for an input of that size (or check for an infinite loop).

**A test fails with `Assertion '__n < this->size()' failed`.** Your code indexed past the bounds of a container. That check is enabled only in the `debug` build; under `release`, the same bug would silently read garbage or crash elsewhere.

**The program crashes with "Illegal instruction".** Your CPU lacks an instruction present in the binary. Usually that instruction is AVX-512, in which case you can test your solution under Intel's [emulator]({{ '/course-machine/#avx-512' | relative_url }}). If every task crashes the same way, your processor does not support AVX2.

**`perf` is denied permission to measure.** Most Linux distributions restrict unprivileged access to hardware performance counters. On your own machine, you can lift that restriction until the next reboot with:

```console
$ sudo sysctl kernel.perf_event_paranoid=2
```

**`perf stat` prints `<not supported>`.** You are running inside a virtual machine or WSL 2, which does not expose hardware PMU counters. [Week 33]({{ '/week33/' | relative_url }}) explains what you can still measure without them.

**Measured speedups fluctuate wildly from run to run.** Background load or power-saving frequency scaling is adding noise. Close browser tabs, plug in your laptop, and watch the interquartile spread after `±`—when that spread is wide, the median ratio isn't telling you much.

**Local tests pass, but the grader rejects my submission.** The grader copies only your task files into a clean checkout, so your solution may depend on an edit you made to another file. You can [run the grader yourself]({{ '/submissions/#checking-your-code-yourself' | relative_url }}) to catch this immediately.

## Mistakes in the material

If you spot an error, typo or unclear explanation on any page, click "Suggest a fix on GitHub" at the bottom. GitHub opens the page source directly in its editor and submits your proposed edit as a pull request—all you need is a GitHub account.
