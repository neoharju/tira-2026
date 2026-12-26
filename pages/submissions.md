---
title: Submissions
permalink: /submissions/
nav: 4
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

{% capture repo %}https://github.com/{{ site.repository }}/tree/{{ site.repository_branch }}{% endcapture %}

# Submissions

When you hand in your solutions, a program tests them. We call it the grader. In Parts I and II, it checks that the answers are right and that your code isn't too slow for a large input. From Part III on, it also measures how much faster your code is than a simple version. This page explains how it works. There's no course running at the moment, so there's nowhere to send your code yet, but you can run the tests and also the grader itself on your own computer.

(The tasks of the original course, in Finnish and with Python, are on [CSES](https://cses.fi/tira26k/list/).)

## Getting the code

The starting code of all tasks is in the folder [`cpp`]({{ repo }}/cpp) of the course repository. Please don't make a fork of it on GitHub: a fork of a public repository is always public, and then everybody can read your solutions. Instead, clone the repository, and make a new, empty and private repository for your own work:

```console
$ git clone https://github.com/{{ site.repository }}.git
$ cd {{ site.repository | split: "/" | last }}
$ git remote rename origin course
$ git remote add origin git@github.com:YOUR-NAME/YOUR-PRIVATE-REPOSITORY.git
$ git push -u origin {{ site.repository_branch }}
```

Now `git push` sends your commits to your own repository. When we correct something in the course, you can get it with

```console
$ git pull --no-rebase course {{ site.repository_branch }}
```

## What you hand in

You write your solutions into the task files. For example, the first task of week 1 is in `week01/task1_count_odd.cpp`, and the first task of week 17 is in `week17/task1_moving_average.cpp`. Some tasks have a header instead, with the ending `.hpp`, and the [README]({{ repo }}/cpp#task-files-by-week) has a list of all these files.

You only hand in the task files. The grader puts them into a new copy of the folder `cpp`, and everything else in it is ours: the tests, the benchmarks and the simple versions. So there's no point in changing any of them. If you've changed another file and your code needs this, it won't compile in the grader. To help you find such a mistake, the summary lists all files that you've changed and that the grader didn't take.

## What the grader does

In weeks 1 to 16, the grader builds and runs your code twice, each time with other compiler options:

1. With the preset `debug`, the sanitizers stop your program at the first memory error or undefined behaviour.
2. With the preset `release`, the compiler optimizes your code.

You get the point for a task if all of its tests pass in both presets. The tests of a task have 10 seconds in total. This is much more than a good solution needs, so there's no need to save every step. But one of the inputs is always so large that a slow algorithm can't finish in this time.

From week 17 on, speed matters more, and there are three steps:

1. With the preset `debug`, it runs the tests of the week. Here the sanitizers stop your program at the first memory error or undefined behaviour.
2. With the preset `tsan`, it runs the same tests again and looks for data races.
3. With the preset `release`, it runs the benchmark. It does this three times, and each round of a benchmark has new random inputs.

You get the point for a task if its tests pass in both presets, and if your code reaches the speed goal in at least two of the three runs. (A few tasks have no speed goal, and then the tests are enough.) All of this happens in a sandbox without a network, where your program can't see any other files of the computer.

The grader also makes a list of lines that a person should look at, for example if your code opens files or contains inline assembly. This isn't forbidden, and it doesn't cost you any points by itself. We only want to know why it's there.

## The speed goals

From week 17 on, most tasks have a speed goal. A goal isn't a time but a ratio. For example, a goal of 4 means that your code has to be four times faster than the simple version in `baseline.cpp` on the same machine and with the same inputs.

We get the goals from our own solutions. We run each of them 20 times, take the speedup that it reaches in nine of ten runs, and multiply it by 0.85. This means that your code can be a little slower than ours, by about 15 %, and still reach the goal.

A speedup depends on the machine, so you'll get other numbers on your own computer than the grader does. If you have more than four cores, the parallel tasks will look easier, and if you don't have AVX-512, you can't measure the few tasks that use it. The goals from week 37 on aren't final yet. In the code, a comment `// provisional` marks them.

## Checking your code yourself

Let's say that you've finished the second task of week 1. In the folder `cpp`, you can build the tests of the week and run the ones for your task:

```console
$ cmake --build --preset debug --target w01_test
$ ctest --preset debug -R w01.task2
```

If they pass, you can do the same with `release` in the place of `debug`. For the second task of week 17, you can go through the same three steps as the grader:

```console
$ cmake --build --preset debug --target w17_test
$ ctest --preset debug -R w17.task2
$ cmake --build --preset tsan --target w17_test
$ ctest --preset tsan -R w17.task2
$ cmake --build --preset release --target w17_bench
$ TIRA_SEED=random ./build/release/week17/w17_bench task2
```

(Before the first time, you have to configure each preset. [Week 1]({{ '/week1/#a-first-program' | relative_url }}) and [week 17]({{ '/week17/#tools' | relative_url }}) explain how.)

If you'd like to see the summary that we get, you can also run the grader itself. It needs [bubblewrap](https://github.com/containers/bubblewrap) for the sandbox, which is the package `bubblewrap` on Ubuntu. For week 17, it takes about a minute:

```console
$ export TIRA_GCC=$HOME/gcc16/bin/g++
$ grader/grade.sh --week 17 --submission . --out ~/week17-result
```

Its [README]({{ repo }}/cpp/grader) describes the other options, and what to do if your system doesn't allow the sandbox.
