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
    - title: Start with week 17
      url: /week17/
      primary: true
    - title: How to complete a part
      url: /completion/
    - title: Code on GitHub
      url: https://github.com/neoharju/tira-2026/tree/main/cpp
      icon: code
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

## How the course works

The course has six parts, and each of them takes eight weeks. Parts I and II are about the algorithms that every programmer needs: lists, sorting, hashing, trees and graphs. From Part III on we write larger programs, such as a route planner, a search engine and the inside of a database, and we make them fast. (Part VI, which is about programs for the GPU, isn't finished yet. Parts I and II are only in [Finnish]({{ '/fi/' | relative_url }}) at the moment, and their code is in Python.)

For each week there's a chapter on this site, a lecture of two hours, and eight tasks. In the tasks, we write the most important pieces of these programs ourselves. When you hand in your code, a program tests it and, for most tasks from week 17 on, also measures how fast it is.

Every part is a course of its own, with its own exam and its own grade, so you don't have to take all of them. [How to complete a part]({{ '/completion/' | relative_url }}) explains the points and the exam, and [Submissions]({{ '/submissions/' | relative_url }}) explains what we do with your code.

## What you need

To begin with week 17, you should know the usual data structures and algorithms, from this course or from another one. You should also be able to read and write basic C++, which means functions, `std::vector`, references and simple classes. You don't have to know anything about SIMD, about threads, or about what happens inside a CPU, because this is what [week 17]({{ '/week17/' | relative_url }}) is about.

Your computer needs Linux, or Windows with WSL 2, and an x86-64 processor with AVX2. Most PCs of the last ten years have one. If you have a Mac with Apple silicon, please read [Computers]({{ '/course-machine/' | relative_url }}) first.

## In which order?

It's best to read the chapters of a part in order, but you can skip whole parts. This map shows which chapters use something from earlier ones. If you choose a chapter, it tells you what you should know before you read it, and which later chapters will need it.

{% include course-map.html %}

Week 17 has no lines, because almost all of the later chapters use it. So if you begin with Part IV or Part V, read week 17 first.

## About this material

Parts I and II are the course *Tietorakenteet ja algoritmit* of the University of Helsinki, which was written by Antti Laaksonen. Its official pages are at [tira.mooc.fi](https://tira.mooc.fi/kevat-2026/). The other parts are an unofficial continuation of this course. The site was made with Antti Laaksonen's permission, and it isn't for commercial use.
