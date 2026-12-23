---
title: Model exam for Part II
permalink: /model-exam-2/
other: /mallitentti2/
hide: true
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# Model exam for Part II

This is what an exam of Part II looks like. It also has five problems, and you have to solve the first three to pass. The other two are for the grades 4 and 5, and [Points and exams]({{ '/completion/' | relative_url }}) has the details. This time, you don't have to write long programs. The problems are about how the algorithms work and why they're correct.

It's best to solve the problems yourself first, with a pen and a sheet of paper, and to look at the answers after that. An exam takes two hours.

## Problem 1

We give you a graph, and you tell us the result of one of the algorithms of the course. You have to solve this problem to pass the exam.

**Example.** Which edges does Kruskal's algorithm choose in the following graph, and in which order? What's the sum of their weights?

<figure class="plain-graph">
<svg viewBox="0 0 560 250" role="img" aria-label="A graph with the nodes 0 to 5. The edges are 0–1 with the weight 6, 0–2 with 3, 1–2 with 2, 1–3 with 5, 2–4 with 8, 3–4 with 1, 3–5 with 7 and 4–5 with 4.">
  <g fill="none" stroke="currentColor" stroke-width="2">
    <path d="M60 125 L190 45 M60 125 L190 205 M190 45 L190 205 M190 45 L360 45 M190 205 L360 205 M360 45 L360 205 M360 45 L500 125 M360 205 L500 125"/>
  </g>
  <g font-size="18" text-anchor="middle" fill="currentColor">
    <text x="114" y="74">6</text><text x="114" y="188">3</text><text x="176" y="131">2</text><text x="275" y="34">5</text><text x="275" y="228">8</text><text x="376" y="131">1</text><text x="441" y="74">7</text><text x="441" y="188">4</text>
  </g>
  <g class="plain-nodes" stroke="currentColor" stroke-width="2">
    <circle cx="60" cy="125" r="21"/><circle cx="190" cy="45" r="21"/><circle cx="190" cy="205" r="21"/><circle cx="360" cy="45" r="21"/><circle cx="360" cy="205" r="21"/><circle cx="500" cy="125" r="21"/>
  </g>
  <g font-size="19" text-anchor="middle" fill="currentColor">
    <text x="60" y="131">0</text><text x="190" y="51">1</text><text x="190" y="211">2</text><text x="360" y="51">3</text><text x="360" y="211">4</text><text x="500" y="131">5</text>
  </g>
</svg>
</figure>

**Answer**

The algorithm goes through the edges from the smallest weight to the largest one. It chooses the edge 3–4 with the weight 1, then 1–2 with 2, 0–2 with 3, 4–5 with 4 and 1–3 with 5. Now all nodes are connected, so it doesn't choose any of the edges 0–1, 3–5 and 2–4. The sum of the weights is $$1 + 2 + 3 + 4 + 5 = 15$$.

## Problem 2

Here you have to find a graph with certain properties. You have to solve this problem to pass the exam.

**Example.** Give an example of a directed graph that has five nodes and exactly three topological orders. Write down all three of them.

**Answer**

One such graph has the edges $$0 \to 1$$, $$1 \to 2$$, $$2 \to 3$$, $$0 \to 4$$ and $$4 \to 3$$. The nodes 0, 1, 2 and 3 have to be in this order, and the node 4 can be anywhere between 0 and 3. So the topological orders are

* 0, 4, 1, 2, 3
* 0, 1, 4, 2, 3
* 0, 1, 2, 4, 3.

## Problem 3

We give you a greedy algorithm that doesn't always work, and you show us why. You have to solve this problem to pass the exam.

**Example.** Two people have to do some tasks, and for each task we know how many hours it takes. The two begin at the same time, each of them does one task after the other, and we want them to be ready as early as possible. A greedy algorithm goes through the tasks from the longest one to the shortest one, and it always gives the next task to the person who has less work so far.

For example, if the tasks take 5, 4 and 3 hours, one person gets the first task and the other one gets the other two, and they're ready after 7 hours. This is the best solution.

Give an example in which the algorithm doesn't find the best solution. What's its result, and what would be better?

**Answer**

One example is 3, 3, 2, 2 and 2. The algorithm first gives a task with 3 hours to each person. Then both of them get a task with 2 hours, so both have 5 hours of work. The last task goes to one of them, and this person needs 7 hours. It would be better if one person did both tasks with 3 hours, and the other one did the three tasks with 2 hours. Then they'd be ready after 6 hours.

## Problem 4

This problem is about recursion. You only need it for the grades 4 and 5.

**Example.** Let's look at the following function:

```cpp
int f(int n) {
    int result = 1;
    for (int i = 1; i < n; i++) {
        if (n % i == 0) {
            result += f(i);
        }
    }
    return result;
}
```

What does the call `f(12)` return?

**Answer**

The function calls itself for each number that divides $$n$$ and is smaller than $$n$$. So we begin with the small numbers:

* `f(1) = 1`
* `f(2) = 1 + f(1) = 2`
* `f(3) = 1 + f(1) = 2`
* `f(4) = 1 + f(1) + f(2) = 4`
* `f(6) = 1 + f(1) + f(2) + f(3) = 6`
* `f(12) = 1 + f(1) + f(2) + f(3) + f(4) + f(6) = 16`

The call `f(12)` returns 16.

## Problem 5

This is a question about the theory. You only need it for the grade 5.

**Example.** In a network, there's an edge that leads directly from the source to the sink, and its capacity is larger than 0. Prove that this edge is full in every maximum flow.

**Answer**

Let's assume that there's a maximum flow in which this edge isn't full. Then the edge still has room, and we could send more along the path that consists of only this edge. All other edges would stay as they are. At each node except for the source and the sink, the same amount would still come in and go out, so this would be a flow too, and it would be larger than the first one. But the first one was a maximum flow, so this isn't possible. Our assumption was wrong, and the edge is full.
