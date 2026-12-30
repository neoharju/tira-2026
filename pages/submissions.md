---
title: Submissions
permalink: /submissions/
nav: 4
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

{% capture repo %}https://github.com/{{ site.repository }}/tree/{{ site.repository_branch }}{% endcapture %}

# Submissions

Every submission is evaluated automatically by a test harness we call the **grader**. In Parts I and II, the grader checks functional correctness and verifies that your code finishes cleanly on large stress inputs. From Part III onward, it also benchmarks your implementation against a reference baseline. No taught instance is currently open for remote uploads, though you can run the full test suites, benchmarks and the grader itself right on your own machine.

(Submissions for the original Finnish Python course live on [CSES](https://cses.fi/tira26k/list/).)

## Getting the code

All task starter files live in the [`cpp`]({{ repo }}/cpp) directory of the course repository. Please don't fork it directly on GitHub: a fork of a public repository is always public, exposing your solutions to everyone. Instead, clone the course repository and push your own work to a fresh, empty **private** repository:

```console
$ git clone https://github.com/{{ site.repository }}.git
$ cd {{ site.repository | split: "/" | last }}
$ git remote rename origin course
$ git remote add origin git@github.com:YOUR-NAME/YOUR-PRIVATE-REPOSITORY.git
$ git push -u origin {{ site.repository_branch }}
```

From then on, `git push` updates your private repository. Whenever we publish fixes or additions to the course materials, pull them in with:

```console
$ git pull --no-rebase course {{ site.repository_branch }}
```

## What you hand in

You implement your solutions inside the designated task files—for instance, `week01/task1_count_odd.cpp` for week 1 task 1, or `week17/task1_moving_average.cpp` for week 17 task 1. Some exercises use header files (`.hpp`), assembly files (`.S`) or CUDA sources (`.cu`); the [README]({{ repo }}/cpp#task-files-by-week) lists the files for each week.

Only the task files are submitted. The grader copies them into a fresh checkout of `cpp` containing our own pristine copies of the test suites, benchmarks, support headers and baselines. Editing anything outside your task files therefore has no effect—and if your code relies on such an edit, it will fail to compile in the grader. To make those mistakes easy to catch, the grader summary lists every modified file that was ignored.

## What the grader does

In weeks 1 to 16, the grader compiles and runs your submission under two presets:

1. Under `debug`, AddressSanitizer and UndefinedBehaviorSanitizer halt your program at the first memory error or undefined behaviour.
2. Under `release`, the compiler optimises your code for speed.

You earn the point if all tests pass in both presets within a 10-second total timeout per task. That budget is generous for an algorithm with the right time complexity—there's no need for micro-optimisation in Parts I and II—while the largest input is sized so that an asymptotically slower solution cannot finish in time.

From week 17 onward, performance counts alongside correctness, and CPU weeks go through three stages:

1. Under `debug`, the grader runs the week's unit tests with AddressSanitizer and UndefinedBehaviorSanitizer enabled.
2. Under `tsan`, it re-runs the same tests under ThreadSanitizer to catch data races.
3. Under `release`, it runs the benchmark suite three times, generating fresh random inputs on every round.

(GPU weeks in Parts VI and VII use the corresponding `gpu-debug` and `gpu` presets, running `compute-sanitizer` for memory and shared-memory race checks alongside CUDA benchmarks and SASS contract checks.)

You earn the point if all correctness tests pass and your code meets the speedup target in at least two of the three benchmark rounds (a handful of tasks have no speedup target, so passing the tests is sufficient). Everything executes inside a network-isolated sandbox that hides the rest of the host filesystem.

The grader also flags patterns for brief human review—for example, opening files or using unexpected inline assembly. These flags aren't prohibitions and never deduct points automatically; they simply prompt us to check why the construct is there.

## The speed goals

From week 17 onward, most tasks specify a speedup target expressed as a **ratio** rather than a raw time. A goal of 4× means your implementation must run at least four times faster than the reference `baseline.cpp` on the same machine and identical inputs.

Targets are calibrated directly from our own reference solutions: we run each reference 20 times, take the speedup exceeded in nine out of ten runs, and multiply by 0.85. Your code can therefore sit up to roughly 15% behind ours and still pass comfortably.

Because speedup ratios depend on the hardware, numbers on your laptop will differ from those on the grader. A machine with more than four cores makes multi-threaded tasks look easier, and without AVX-512 you cannot benchmark the few AVX-512 tasks locally. Targets from week 37 onward are not yet final and are marked `// provisional` in the source.

## Checking your code yourself

Suppose you have finished task 2 of week 1. Inside `cpp`, build that week's tests and run just your task:

```console
$ cmake --build --preset debug --target w01_test
$ ctest --preset debug -R w01.task2
```

Once those pass, repeat the same two commands with `release` in place of `debug`. For week 17 task 2, you can mirror all three stages of the grader locally:

```console
$ cmake --build --preset debug --target w17_test
$ ctest --preset debug -R w17.task2
$ cmake --build --preset tsan --target w17_test
$ ctest --preset tsan -R w17.task2
$ cmake --build --preset release --target w17_bench
$ TIRA_SEED=random ./build/release/week17/w17_bench task2
```

(Configure each preset once before your first build; [week 1]({{ '/week1/#a-first-program' | relative_url }}) and [week 17]({{ '/week17/#tools' | relative_url }}) show the exact commands.)

If you want to inspect the exact report we see, you can run the grader itself locally. Its sandbox uses [bubblewrap](https://github.com/containers/bubblewrap) (packaged as `bubblewrap` on Ubuntu). Grading week 17 takes roughly a minute:

```console
$ export TIRA_GCC=$HOME/gcc16/bin/g++
$ grader/grade.sh --week 17 --submission . --out ~/week17-result
```

See the grader's [README]({{ repo }}/cpp/grader) for additional options and for what to do if your environment restricts sandboxing.
