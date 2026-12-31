---
title: Rules
permalink: /rules/
nav: 6
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# Rules

Because the programming tasks count directly toward your final grade, every solution you submit must be your own work.

## What you can do

* You may discuss the tasks with other students and work through ideas together, provided each of you then writes the code independently.
* You may copy and adapt code from the course chapters.
* You may build on hints and ideas from the teachers or the official course channels.
* You may look up reference material online, such as what a hardware instruction does, what a compiler diagnostic means, or how an algorithm works in principle. Each chapter's "Code to read" section also points to real production codebases; study them to understand the design, then write your own implementation.
* If you have taken the course previously and a task has not changed, you may resubmit your own earlier solution.

## What you can't do

* You may not submit code written by someone else, whether it comes from a classmate, an external library, a web page, or an AI assistant.
* You may not search for finished solutions to a task. If an exercise asks you to implement B+ tree insertion, do not look up a ready-made B+ tree implementation.
* Two students may not hand in the same code, even if they designed the approach together.
* You may not publish your solutions, even after the course ends. If you want to back them up on GitHub, use a private repository ([Submissions]({{ '/submissions/#getting-the-code' | relative_url }}) explains how; note that a GitHub fork of a public repository is always public).

## What about AI?

You may use an AI assistant the same way you use documentation or a textbook, to clarify a concept, decode a compiler error, or work through a section of a chapter that was unclear. (Verify what it tells you, since it sounds just as confident when it is wrong.) Do not let it solve tasks for you, do not paste task statements into it, and do not hand it your buggy code to fix.

It is tempting to imagine that nobody will notice. In spring 2026, one task asked students to find the single value occurring an odd number of times in a list. The natural solution counts frequencies with a hash map, though there is also a terse one-liner that XORs every element together. Few students write that trick unprompted, yet it is almost always the first answer an LLM offers. Out of 163 students who solved the task, 14 submitted the XOR solution. We cannot prove where each of them found it, and some certainly thought of it themselves; nevertheless, only 5 of those 14 passed the course. One dropped out in week 6, and the other 8 gathered enough task points only to fail the exam.

In the exam hall you have only a pen and paper, so you must rely on what you actually learned by writing the solutions yourself. ([Here]({{ '/tekoaly/' | relative_url }}) is the full account, in Finnish.)

## What if something looks wrong?

If a submission appears not to be your own work, we will always talk to you first. The simplest way to clear up any doubt is to walk us through how your code works. In **Parts III to VII**, we ask every student to do this for one or two randomly selected [solutions]({{ '/completion/#explaining-your-code' | relative_url }}); if you cannot explain a solution, you forfeit its point.

Where academic misconduct is confirmed, we follow the university's formal procedures, set out in [_What is cheating and plagiarism?_](https://studies.helsinki.fi/instructions/article/what-cheating-and-plagiarism).
