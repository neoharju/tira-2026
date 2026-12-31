---
title: Model exam for Part II
permalink: /model-exam-2/
other: /mallitentti2/
hide: true
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# Model exam for Part II

Here is a sample exam for Part II. As in Part I, there are five problems. Solving the first three is required to pass, while problems 4 and 5 determine grades 4 and 5 (see [Points and exams]({{ '/completion/' | relative_url }}) for details). In Part II, you will not write long programs; instead, the problems test how the algorithms operate and why they succeed or fail.

Try solving all five problems on paper first, giving yourself two hours, before checking the answers below.

## Problem 1

Trace one of the course algorithms on a concrete graph. Required to pass the exam.

**Example.** Which edges does Kruskal's algorithm select in the graph below, and in what order? What is the total weight of the resulting spanning tree?

<figure class="plain-graph">
<svg viewBox="0 0 560 250" role="img" aria-label="An undirected weighted graph with nodes 0 to 5 and edges 0–1 (weight 6), 0–2 (weight 3), 1–2 (weight 2), 1–3 (weight 5), 2–4 (weight 8), 3–4 (weight 1), 3–5 (weight 7), and 4–5 (weight 4).">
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

Kruskal's algorithm inspects the edges in increasing order of weight, adding each edge that connects two separate components. It selects 3–4 (weight 1), 1–2 (weight 2), 0–2 (weight 3), 4–5 (weight 4), and 1–3 (weight 5). All six nodes are now connected, so the remaining edges (0–1, 3–5, and 2–4) would create cycles and are skipped. The total weight is $$1 + 2 + 3 + 4 + 5 = 15$$.

## Problem 2

Construct a graph satisfying a given structural property. Required to pass the exam.

**Example.** Construct a directed graph with five nodes that admits **exactly three** topological orders, and list all three of them.

**Answer**

One valid graph has the directed edges $$0 \to 1$$, $$1 \to 2$$, $$2 \to 3$$, $$0 \to 4$$, and $$4 \to 3$$. Nodes 0, 1, 2, and 3 must appear in that fixed sequence, whereas node 4 can sit in any of the three positions strictly between 0 and 3. The three topological orders are therefore:

* 0, 4, 1, 2, 3
* 0, 1, 4, 2, 3
* 0, 1, 2, 4, 3.

## Problem 3

Construct a counterexample showing that a greedy heuristic is not optimal. Required to pass the exam.

**Example.** Two workers must complete a set of tasks of known durations in hours. Both start at the same time and execute their assigned tasks sequentially, and we wish to minimize the time at which both workers finish (the makespan). Consider the greedy strategy that processes tasks from longest to shortest, always assigning the next task to whichever worker currently has the lighter total load.

For example, given durations 5, 4, and 3 hours, one worker takes the 5-hour task while the other takes the 4-hour and 3-hour tasks, finishing in 7 hours, which is optimal.

Construct an input on which this greedy strategy fails to find an optimal schedule. State both the greedy makespan and a better schedule.

**Answer**

Take the five task durations 3, 3, 2, 2, and 2. The greedy rule assigns one 3-hour task to each worker, then one 2-hour task to each (bringing both to 5 hours), and finally gives the remaining 2-hour task to one worker for a makespan of 7 hours. Yet giving both 3-hour tasks to one worker and all three 2-hour tasks to the other balances both workers at 6 hours.

## Problem 4

Tracing a recursive recurrence, required only for grades 4 and 5.

**Example.** Consider the function:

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

What value does `f(12)` return?

**Answer**

The function sums `f(i)` over every proper divisor $$i$$ of $$n$$ and adds 1. Evaluating bottom-up over the divisors of 12 gives:

* `f(1) = 1`
* `f(2) = 1 + f(1) = 2`
* `f(3) = 1 + f(1) = 2`
* `f(4) = 1 + f(1) + f(2) = 4`
* `f(6) = 1 + f(1) + f(2) + f(3) = 6`
* `f(12) = 1 + f(1) + f(2) + f(3) + f(4) + f(6) = 16`

Hence `f(12)` returns 16.

## Problem 5

A theoretical proof question, required only for grade 5.

**Example.** Suppose a flow network contains a direct edge from the source to the sink with strictly positive capacity. Prove that this edge is saturated (carries flow equal to its full capacity) in every maximum flow.

**Answer**

Suppose for the sake of contradiction that there exists a maximum flow in which this direct edge is not saturated. Then the edge still has positive residual capacity, so we can augment the flow by pushing additional units directly along that single-edge path from source to sink while leaving every other edge unchanged. Flow conservation at all intermediate nodes is unaffected because none of them are touched, so the result is a valid flow of strictly greater value, contradicting maximality. Therefore, the direct edge must be saturated in every maximum flow.
