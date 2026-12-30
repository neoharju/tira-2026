---
title: Front page
permalink: /
layout: home
nav: 1
other: /fi/
hero:
  title: Data Structures and Algorithms
  lead: From lists, sorting and graph algorithms to storage engines, GPU kernels, x86-64 assembly and PTX—a seven-part course in modern C++ where every idea is built from scratch and measured on real hardware.
  actions:
    - title: Start with week 1
      url: /week1/
      primary: true
    - title: How to complete a part
      url: /completion/
    - title: Code on GitHub
      url: https://github.com/neoharju/tira-2026/tree/main/cpp
      icon: code
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

## How the course works

The course is organised into **seven parts**, with eight weeks in each—plus a self-contained ninth chapter at the end of Part VI in which we build a state-vector quantum simulator from scratch (no other chapter depends on it). Parts I and II cover the core algorithms and data structures every programmer relies on: lists, sorting, hashing, trees, graphs, dynamic programming and network flows. From Part III onward, we move from textbook problems to real hardware and larger systems, building a continental route planner, a web search engine, vector indexes, the storage engine inside a database, and high-throughput C++ services—measuring where every cycle goes along the way. Part VI brings these algorithms onto CUDA GPUs, where tens of thousands of threads execute in parallel. Finally, Part VII drops one layer deeper, beneath C++ and CUDA into Intel-syntax x86-64 assembly, runtime JITs, PTX and SASS for BLIS and T-MAC microkernels, nanosecond trading loops, and Blackwell-era LLM kernels.

Each week pairs a chapter on this site with a two-hour lecture and eight programming tasks (save for week 40, where we profile and optimise a complete slow service). In Parts I and II, the tasks are self-contained algorithmic problems that put the chapter's techniques directly to work; from Part III onward, they ask us to implement the performance-critical core of each system ourselves. Submitted code is checked automatically for correctness and, for most tasks from week 17 onward, benchmarked against a reference baseline.

Every program in the course is written in modern C++ (C++23). Throughout Parts I and II, a toggle above each code listing displays the equivalent Python, so if you already know Python you can compare the two side by side and pick up C++ as we go.

Each part stands as an independent course with its own exam and grade, so you don't have to take all seven. [How to complete a part]({{ '/completion/' | relative_url }}) explains the points, grading scale and exam format, and [Submissions]({{ '/submissions/' | relative_url }}) walks through how the automated grader tests and benchmarks your code.

## What you need

To start at [week 1]({{ '/week1/' | relative_url }}), you only need modest experience writing small programs in Python or another language—variables, conditionals, loops and functions. No prior knowledge of C++ is assumed, because Part I introduces the language step by step alongside the algorithms.

If you are already comfortable with standard data structures and algorithms, you can jump straight in at [week 17]({{ '/week17/' | relative_url }}). For that entry point you should be able to read and write basic C++ (functions, `std::vector`, references and simple classes). You don't need any background in SIMD, multithreading, or CPU microarchitecture—building that foundation is precisely what week 17 is for.

For Parts I and II, any computer with a recent C++ compiler is enough. From Part III onward, we target Linux (or Windows under WSL 2) on an x86-64 processor with AVX2, which covers almost every PC built in the last decade. Part VI and the GPU half of Part VII (weeks 54–57) additionally use an NVIDIA GPU with CUDA. If you work on a Mac with Apple silicon, read [Computers]({{ '/course-machine/' | relative_url }}) first.

## In which order?

Within a part, it's best to read the chapters in sequence, though you can freely skip whole parts. The interactive map below traces which chapters build on earlier ones: select any chapter to see what it relies on and which later chapters depend on it.

{% include course-map.html %}

We omit outgoing lines from week 17 so the map stays readable, since almost every chapter from week 18 onward uses its toolchain and hardware model. If you start at Part IV or later, read week 17 first.

## About this material

Parts I and II follow the University of Helsinki course *Tietorakenteet ja algoritmit*, written by Antti Laaksonen. They cover the same topics in the same order, while the English text, tasks and C++ implementations are newly written. The original version remains hosted here [in Finnish and with Python]({{ '/fi/' | relative_url }}), and its official pages live at [tira.mooc.fi](https://tira.mooc.fi/kevat-2026/). Parts III to VII are an unofficial continuation of that course, created with Antti Laaksonen's permission.

You may copy and adapt the English text and figures for any non-commercial purpose, and reuse the source code provided your derivative remains open. In both cases, please credit Antti Laaksonen and me. Full terms are set out in the [licences](https://github.com/neoharju/tira-2026/blob/main/LICENSE.md).
