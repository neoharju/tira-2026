---
title: How to complete a part
nav_title: Points and exams
permalink: /completion/
nav: 2
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# How to complete a part

Each of the **seven parts** is a self-contained course equivalent to 5 ECTS credits—roughly 135 hours of work. If you plan to finish a part in eight weeks, expect around 17 hours a week for the lecture, chapter reading and programming tasks. (Note that **Part VI** spans nine weeks: weeks 41–48 form the core eight-week GPU sequence, while [week 49]({{ '/week49/' | relative_url }}) on state-vector quantum simulation is an optional standalone chapter that no other week depends on. **Part VII** covers the eight bare-metal CPU and GPU weeks 50–57.)

Completing a part requires both enough task points and a passing exam.

## Points and grades

Every core week contains eight tasks worth one point each, giving 64 points across an eight-week part. (In Part VI, the grading scale below applies to the eight core weeks 41–48; week 49 is optional.) All tasks within a part share a single deadline, and until then you may solve them in any order.

You must earn at least five points from each week. Across eight weeks that gives 40 points, which is the threshold for grade 1. Higher grades require more points overall—from whichever weeks you prefer—and grades 4 and 5 also require solving additional problems in the exam:

| Grade | Points from the tasks | Problems in the exam |
| --- | --- | --- |
| 1 | 40–44 | 1, 2 and 3 |
| 2 | 45–49 | 1, 2 and 3 |
| 3 | 50–54 | 1, 2 and 3 |
| 4 | 55–59 | 1, 2, 3 and 4 |
| 5 | 60–64 | all five |

Both conditions must be met for a given grade. If you collect 62 task points but solve only the first three problems in the exam, your final grade is 3.

## The exam

The exam lasts two hours and is written on campus with pen and paper—no computers, phones or reference notes are permitted. Bring something to write with together with either your student card or official photo identification (a driving licence is fine).

Every exam has five problems. In Part I, you write three short C++ functions and one longer one, followed by a proof. In Part II, you trace how an algorithm behaves on a given graph, construct a counterexample showing why a naïve strategy fails, and finish with another proof. The quickest way to see what to expect is to work through the model exams for [Part I]({{ '/model-exam-1/' | relative_url }}) and [Part II]({{ '/model-exam-2/' | relative_url }}), both of which include full solutions.

In **Parts III to VII**, the five problems follow this pattern:

1. **A short implementation.** You write a concise C++ function—or, in Parts VI and VII, a short CUDA, PTX or assembly kernel helper. A missing semicolon won't cost you marks so long as the logic is sound.
2. **An algorithm trace.** You step through a data structure or algorithm by hand—for instance, sketching a B+ tree after a page split, or tracking warp lanes across a reduction.
3. **Code or profile analysis.** You explain a snippet using SIMD, threads, GPU warps or low-level assembly (what does this bitmask select? where is the data race or register spill?), or you compare `perf stat` or `cuobjdump` output for two versions of a kernel and explain why their counters differ.
4. **A longer implementation problem.**
5. **A proof or quantitative derivation**—for example, proving why A\* finds a shortest path, computing a Bloom filter's false-positive rate, or deriving a roofline ridge point.

## Explaining your code

Automated tests can verify that your code produces the right answers and meets its speed target, but they can't check whether you genuinely understand why it works. For that reason, in **Parts III to VII** we pick one or two of your submissions at random after the deadline and ask you to walk a teacher through them in a ten-minute discussion. (If enrolment is too large for oral reviews, you answer the same questions in writing.)

Bring your code together with its profiling output (`perf stat` on CPU tasks, or `cuobjdump` and profiler output on GPU tasks). We'll ask which counters changed most compared with the baseline, why they changed, and what limits your implementation now—instruction count, branch mispredictions, cache misses, register pressure or memory bandwidth—using the methodology from [week 17]({{ '/week17/' | relative_url }}) and [week 33]({{ '/week33/' | relative_url }}). If you can't explain a submitted solution, you forfeit its point.

## The last week of Part V

[Week 40]({{ '/week40/' | relative_url }}) works differently from the other weeks. Rather than eight isolated exercises, you receive a complete service that runs too slowly and your job is to diagnose and fix it. It still carries 8 points: 2 for identifying what limits the service, 3 for reaching the performance target, 1 for keeping the behaviour correct, and 2 for a two-page engineering report and brief discussion. That discussion takes the place of the random oral check described above, so no separate tasks are sampled from week 40.
