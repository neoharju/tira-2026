---
title: Front page
permalink: /
layout: home
nav: 1
other: /fi/
hero:
  title: Data Structures and Algorithms
  lead: This course begins with lists, sorting and graphs, and it ends with the code inside databases, search engines and GPUs. We write everything in modern C++, and we measure how fast it is.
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

The course has seven parts, and each of them takes eight weeks. Parts I and II are about the algorithms that every programmer needs: lists, sorting, hashing, trees and graphs. From Part III on we write larger programs, such as a route planner, a search engine and the inside of a database, and we make them fast. Part VI is about programs for the GPU. (It has one more chapter, in which we simulate a quantum computer. No other chapter needs it.) Part VII goes one layer deeper, dropping below C++ and CUDA into Intel-syntax x86-64 assembly and PTX for BLIS/LLM microkernels, nanosecond HFT loops, and Blackwell-era GPU kernels.

For each week there's a chapter on this site, a lecture of two hours, and eight tasks. In Parts I and II, a task is a small problem that we solve with the algorithms of the chapter. Later on, we use the tasks to write the most important pieces of the larger programs ourselves. When you hand in your code, a program tests it and, for most tasks from week 17 on, also measures how fast it is.

All of our programs are in C++. In Parts I and II, there's a switch above each piece of code that shows it in Python. So if you already know Python, you can compare the two, and you'll learn C++ on the way.

Every part is a course of its own, with its own exam and its own grade, so you don't have to take all of them. [How to complete a part]({{ '/completion/' | relative_url }}) explains the points and the exam, and [Submissions]({{ '/submissions/' | relative_url }}) explains what we do with your code.

## What you need

To begin with [week 1]({{ '/week1/' | relative_url }}), you only need some experience with small programs, in Python or in any other language. You should know what variables, conditions, loops and functions are. You don't have to know any C++, because the chapters of Part I explain it step by step.

If you already know the usual data structures and algorithms, you can also begin with [week 17]({{ '/week17/' | relative_url }}). For this you should be able to read and write basic C++, which means functions, `std::vector`, references and simple classes. You don't have to know anything about SIMD, about threads, or about what happens inside a CPU, because this is what week 17 is about.

For Parts I and II, any computer with a new C++ compiler is good enough. From Part III on, you need Linux, or Windows with WSL 2, and an x86-64 processor with AVX2. Most PCs of the last ten years have one. If you have a Mac with Apple silicon, please read [Computers]({{ '/course-machine/' | relative_url }}) first.

## In which order?

It's best to read the chapters of a part in order, but you can skip whole parts. This map shows which chapters use something from earlier ones. If you choose a chapter, it tells you what you should know before you read it, and which later chapters will need it.

{% include course-map.html %}

There are no lines from week 17 to the later chapters, because almost all of them use it. So if you begin with Part IV or Part V, read week 17 first.

## About this material

Parts I and II follow the course *Tietorakenteet ja algoritmit* of the University of Helsinki, which was written by Antti Laaksonen. They have the same subjects in the same order, but the text and the tasks are new, and the code is in C++. The original is still here [in Finnish and with Python]({{ '/fi/' | relative_url }}), and its official pages are at [tira.mooc.fi](https://tira.mooc.fi/kevat-2026/). The other parts are an unofficial continuation of this course. The site was made with Antti Laaksonen's permission.

You may copy and change the English text and the figures for anything that isn't commercial, and the source code if your version stays open. In both cases, please name Antti Laaksonen and me. The [licenses](https://github.com/neoharju/tira-2026/blob/main/LICENSE.md) have the details.
