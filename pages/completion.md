---
title: How to complete a part
nav_title: Points and exams
permalink: /completion/
nav: 2
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# How to complete a part

Each of the six parts is a course of its own, and each of them is as large as a course of 5 credits. That's about 135 hours of work. If you want to finish a part in eight weeks, you'll need about 17 hours in each of them for the lecture, the chapter and the tasks.

To complete a part, you have to collect enough points from the tasks, and you have to pass the exam.

## Points and grades

Every week has eight tasks, and each of them gives you one point, so there are 64 points in a part. All tasks of a part have the same deadline. Until then, you can solve them in any order.

You need at least five points from each week. Over eight weeks this makes 40 points, which is enough for grade 1. For a better grade you need more points, but it doesn't matter from which weeks they come. For grades 4 and 5, you also have to solve more problems in the exam:

| Grade | Points from the tasks | Problems in the exam |
| --- | --- | --- |
| 1 | 40–44 | 1, 2 and 3 |
| 2 | 45–49 | 1, 2 and 3 |
| 3 | 50–54 | 1, 2 and 3 |
| 4 | 55–59 | 1, 2, 3 and 4 |
| 5 | 60–64 | all five |

You need both for a grade. If you have 62 points but only solve the first three problems of the exam, your grade is 3.

## The exam

The exam takes two hours. You write it on campus with pen and paper, and you can't use a computer, a phone or notes. Please bring something to write with, and either your student card or an identity card (a driving licence is fine).

There are five problems. In Part I, you write three short programs and a longer one, and the last problem is a proof. In Part II, you show what an algorithm does with a given graph, and why a simple idea doesn't always work, and the last problem is a proof again. The best way to see what this means is to try the two model exams, for [Part I]({{ '/model-exam-1/' | relative_url }}) and for [Part II]({{ '/model-exam-2/' | relative_url }}). They also have the answers.

In Parts III to VI, the problems look like this:

1. You write a short function in C++. We don't mind a missing semicolon, as long as the function does the right thing.
2. You go through an algorithm step by step. For example, you draw a B+ tree after one of its pages has been split.
3. You explain a piece of code that uses SIMD or threads. What's in this mask? Where is the data race? Instead of code, it can also be the output of `perf stat` for two versions of a function, and then you explain why they're different.
4. You write a longer program.
5. You prove or calculate something, for example why A\* finds a shortest path, or how many false positives a Bloom filter gives us.

## Explaining your code

Our tests can check that your code is correct, but they can't check that you understand it. This is why, in Parts III to VI, we choose one or two of your solutions at random after the deadline, and you explain them to a teacher in a talk of about ten minutes. (If there are too many students for this, you'll answer the same questions in writing.)

Bring your code with you, and the output of `perf stat` for it. We'll ask which of the counters changed most when you compare your code with the simple version, why it changed, and what limits your code now. This can be the number of instructions, the branches, the cache misses or the bandwidth of the memory, and [week 17]({{ '/week17/' | relative_url }}) and [week 33]({{ '/week33/' | relative_url }}) explain how to tell. If you can't explain a solution, you lose its point.

## The last week of Part V

[Week 40]({{ '/week40/' | relative_url }}) is different. There are no small tasks. Instead, you get a complete service that is too slow, and you make it faster. It also has 8 points: 2 for finding out what limits the service, 3 for reaching the goal, 1 for keeping it correct, and 2 for a report of two pages and a short talk about it. This talk replaces the one that I described above, so we don't choose any of your solutions from this week.
