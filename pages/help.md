---
title: Help
permalink: /help/
nav: 8
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

{% capture repo %}https://github.com/{{ site.repository }}/tree/{{ site.repository_branch }}{% endcapture %}

# Help

## Where to ask

The original course has a [Discord server](https://study.cs.helsinki.fi/discord/join/tira), where you can talk to other students and to the teachers. There are no channels for the C++ version and for the later parts yet, but you can already ask about the algorithms of Parts I and II.

## How to ask

If you want a good answer, we need to know what you did and what you saw. So tell us

* the week and the task,
* the command that you ran,
* what it printed (if there are many errors, the first one is usually the important one),
* what you expected instead, and what you've tried so far.

Please don't show your solution in a public channel. If you can't ask your question without code, write a small example that has the same problem. (While you do this, you'll often find the answer yourself.)

## Common problems

**The compiler doesn't find `<print>` or `<simd>`, or it can't print a vector.** You're using the compiler of your system, and it's too old. Install GCC 16 as described in the [README]({{ repo }}/cpp#toolchain--hardware-requirements), and tell CMake about it. If the build folder already exists, CMake remembers the old compiler, so you have to add `--fresh`:

```console
$ cmake --preset release --fresh -DCMAKE_CXX_COMPILER=$HOME/gcc16/bin/g++
```

**A test stops after 10 seconds.** This happens in weeks 1 to 16 if your algorithm is too slow for the largest input. The last line of the output tells you which input this was. If the small tests pass, your idea is probably right, and you should count the steps that your code takes for a list of this size. It can also be a loop that never ends.

**The test says `Assertion '__n < this->size()' failed`.** Your code has used an index that isn't in the list. The compiler only looks for this in the `debug` build. In the `release` build, the program would go on with a wrong value, or it would crash somewhere else.

**The program stops with "Illegal instruction".** Your processor doesn't have one of the instructions in the program. Most of the time this is AVX-512, and then you can test your code with Intel's [emulator]({{ '/course-machine/#avx-512' | relative_url }}). If it happens in all tasks, your processor doesn't have AVX2.

**`perf` isn't allowed to measure.** Many Linux systems don't let normal users read the counters of the processor. If the computer is yours, you can change this until the next restart:

```console
$ sudo sysctl kernel.perf_event_paranoid=2
```

**`perf stat` prints `<not supported>`.** You're in a virtual machine, or in WSL 2, and it hides the counters. [Week 33]({{ '/week33/' | relative_url }}) explains what you can do without them.

**The speedup is different each time.** Something else is running on your computer, or it's saving energy. Close the browser, plug in your laptop, and look at the number after the `±`: if it's large, the speedup doesn't mean much.

**My tests pass, but the grader doesn't accept my code.** The grader uses only your task files, so your code may need a change that you made somewhere else. You can [run the grader yourself]({{ '/submissions/#checking-your-code-yourself' | relative_url }}) to find out.

## Mistakes in the material

If you find a mistake on a page, use the link "Suggest a fix on GitHub" at its end. GitHub then opens the text of the page in an editor, and sends us your change when you're done. You need a GitHub account for this, but nothing else.
