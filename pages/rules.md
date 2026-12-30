---
title: Rules
permalink: /rules/
nav: 6
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# Rules

Because the programming tasks count directly towards your final grade, every solution you submit must be your own work. Here is what that means in practice.

## What you can do

* You may discuss the tasks with other students and work through ideas together, provided each of you then writes the code independently.
* You may copy and adapt code from the course chapters—that is what it's there for.
* You may build on hints and ideas from the teachers or the official course channels.
* You may look up reference material online: what a hardware instruction does, what a compiler diagnostic means, or how an algorithm works in principle. Each chapter's "Code to read" section even points you to real production codebases; study them to understand the design, then write your own implementation.
* If you've taken the course previously and a task hasn't changed, you may resubmit your own earlier solution.

## What you can't do

* You may not submit code written by someone else, whether it comes from a classmate, an external library, a web page or an AI assistant.
* You may not search for finished solutions to a task—if the exercise asks you to implement B+ tree insertion, don't look up a ready-made B+ tree implementation.
* Two students may not hand in the same code, even if they designed the approach together.
* You may not publish your solutions, even after the course ends. If you want to back them up on GitHub, use a private repository ([Submissions]({{ '/submissions/#getting-the-code' | relative_url }}) explains how; note that a GitHub fork of a public repository is always public).

## What about AI?

You may use an AI assistant the same way you use documentation or a textbook—to clarify a concept, decode a cryptic compiler error, or unpack a section of a chapter that felt murky. (Do verify what it tells you, of course; it sounds just as confident when it is completely wrong.) What you must not do is let it solve tasks for you: don't paste task statements into it, and don't hand it your buggy code to fix.

It is tempting to imagine that nobody will notice. In spring 2026, one task asked students to find the single value occurring an odd number of times in a list. The natural solution counts frequencies with a hash map, though there is also a terse one-liner that XORs every element together—something few beginners stumble upon unprompted, yet almost always the first answer an LLM offers. Out of 163 students who solved the task, 14 submitted the XOR trick. We can't prove where each of them found it, and some certainly thought of it themselves; nevertheless, only 5 of those 14 passed the course. One dropped out in week 6, and the other 8 gathered enough task points only to fail the exam.

In the exam hall you have nothing but a pen and a sheet of paper, and the only thing that carries you through is the fluency you built by solving the tasks yourself. ([Here]({{ '/tekoaly/' | relative_url }}) is the full account, in Finnish.)

## What if something looks wrong?

If a submission appears not to be your own work, we will always talk to you first. The simplest way to clear up any doubt is to walk us through how your code works. In **Parts III to VII**, we ask every student to do this for one or two randomly selected [solutions]({{ '/completion/#explaining-your-code' | relative_url }}); if you cannot explain a solution, you forfeit its point.

Where academic misconduct is confirmed, we follow the university's formal procedures, set out in [_What is cheating and plagiarism?_](https://studies.helsinki.fi/instructions/article/what-cheating-and-plagiarism).
