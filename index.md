---
title: Front page
permalink: /
layout: home
nav: 1
other: /fi/
hero:
  title: Data Structures and Algorithms
  lead: A seven-part course in modern C++ covering algorithmic methods and hardware-level implementation, from core data structures and graph algorithms to storage engines, CUDA GPUs, x86-64 assembly, and PTX.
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

Most computational problems have many correct solutions that vary dramatically in speed once inputs grow large. This course teaches a broad set of algorithmic and hardware-level methods for finding efficient solutions and verifying that they are correct.

The material is organized into **seven parts** totaling **57 chapters**. Parts I and II (weeks 1–16) cover core data structures and algorithmic techniques, including dynamic arrays, hashing, sorting, trees, dynamic programming, graphs, shortest paths, spanning trees, and network flows, together with the analysis used to compare competing solutions. Parts III to V (weeks 17–40) bring those methods onto real hardware and larger systems. You implement a continental route planner, a web search engine, high-dimensional vector indexes, and a crash-safe database storage engine, then profile and optimize full C++ systems with SIMD, lock-free concurrency, custom allocators, and direct SSD I/O. Part VI (weeks 41–49) moves these workloads onto CUDA GPUs across an eight-week core sequence (weeks 41–48), plus an optional, self-contained ninth chapter in week 49 on state-vector quantum simulation (no other chapter depends on it). Part VII (weeks 50–57) works below C++ and CUDA in Intel-syntax x86-64 assembly, runtime JITs, PTX, and SASS, covering BLIS and T-MAC microkernels, nanosecond trading loops, and Blackwell-era LLM kernels.

Each week pairs a chapter on this site with a two-hour lecture and eight programming tasks, except for week 40, where you profile and optimize a complete slow service. In Parts I and II, the tasks are self-contained algorithmic problems that test the chapter's techniques directly; from Part III onward, you implement the performance-critical core of each system yourself. Submitted code is checked automatically for correctness and, for most tasks from week 17 onward, benchmarked against a reference baseline.

Every program in the course is written in modern C++ (C++23), since direct control over memory layout, allocations, and copies often decides runtime once you have chosen a good algorithm. Throughout Parts I and II, a toggle above each code listing displays the equivalent Python so you can read unfamiliar C++ syntax immediately.

Each part stands as an independent course with its own exam and grade, so you do not have to take all seven. [How to complete a part]({{ '/completion/' | relative_url }}) explains the points, grading scale, and exam format, and [Submissions]({{ '/submissions/' | relative_url }}) describes how the automated grader tests and benchmarks your code.

## What you need

To start at [week 1]({{ '/week1/' | relative_url }}), we assume you can already program and are comfortable with basic discrete mathematics and proofs. No prior C++ experience is required. Part I introduces the subset of the language we use as we need it, and every listing in Parts I and II includes a Python equivalent.

If you already know standard data structures and algorithms, you can start directly at [week 17]({{ '/week17/' | relative_url }}). For that entry point, you should be able to read and write standard C++ (functions, `std::vector`, references, and basic classes). You do not need prior experience with SIMD, multithreading, or CPU microarchitecture; week 17 introduces those topics.

For Parts I and II, any computer with a recent C++ compiler is enough. From Part III onward (including weeks 50–53 of Part VII), we target Linux (or Windows under WSL 2) on an x86-64 processor with AVX2, which covers almost every PC built in the last decade. Part VI and the GPU half of Part VII (weeks 54–57) also require an NVIDIA GPU with CUDA. If you work on a Mac with Apple silicon, read [Computers]({{ '/course-machine/' | relative_url }}) first.

## In which order?

Within a part, read the chapters in sequence, though you can skip whole parts freely. The interactive map below shows which chapters build on earlier ones. Select any chapter to see its prerequisites and which later chapters depend on it.

{% include course-map.html %}

Outgoing edges from week 17 are omitted to keep the map readable, since almost every chapter from week 18 onward relies on its toolchain and hardware model. If you start at Part IV or later, read week 17 first.

## About this material

Parts I and II follow the University of Helsinki course *Tietorakenteet ja algoritmit*, written by Antti Laaksonen. They cover the same topics in the same order, while the English text, tasks, and C++ implementations are newly written. The original version remains hosted here [in Finnish and with Python]({{ '/fi/' | relative_url }}), and its official pages live at [tira.mooc.fi](https://tira.mooc.fi/kevat-2026/). Parts III to VII are an unofficial continuation of that course, created with Antti Laaksonen's permission.

You may copy and adapt the English text and figures for any non-commercial purpose, and reuse the source code provided your derivative remains open. In both cases, please credit Antti Laaksonen and me. Full terms are listed in the [licenses](https://github.com/neoharju/tira-2026/blob/main/LICENSE.md).
