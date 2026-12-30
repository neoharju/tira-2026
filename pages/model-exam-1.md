---
title: Model exam for Part I
permalink: /model-exam-1/
other: /mallitentti1/
hide: true
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# Model exam for Part I

Here is a sample exam for Part I. The real exam also consists of five problems in the same style: solving the first three is required to pass, while problems 4 and 5 determine grades 4 and 5 (see [Points and exams]({{ '/completion/' | relative_url }}) for the full grading scheme).

You write your C++ solutions on paper. We grade the algorithmic logic rather than compiler-level syntax, so a missing semicolon or a slightly misremembered standard-library function name won't cost you marks, and you don't need `#include` directives.

Try working through all five problems yourself first—with pen and paper, giving yourself two hours—before reading the answers below.

## Problem 1

A short implementation using loops, conditionals and a list. Required to pass the exam.

**Example.** Write a function `mix(a, b)` that takes two lists of integers and returns a new list containing their elements alternately, starting with the first element of `a`. Once one list ends, append the remaining elements of the other.

For example, given `[1, 2, 3, 4]` and `[10, 20]`, the function returns `[1, 10, 2, 20, 3, 4]`.

**Answer**

```cpp
std::vector<int> mix(const std::vector<int>& a, const std::vector<int>& b) {
    std::vector<int> result;
    for (int i = 0; i < a.size() || i < b.size(); i++) {
        if (i < a.size()) {
            result.push_back(a[i]);
        }
        if (i < b.size()) {
            result.push_back(b[i]);
        }
    }
    return result;
}
```

## Problem 2

An efficient single-pass algorithm: scan the list once, maintaining the right auxiliary state in variables or a hash structure along the way. Required to pass the exam.

**Example.** Write a function `closest_equal(numbers)` that returns the smallest distance between any two equal elements in a list, measured as the difference between their indices. If all elements are distinct, return −1. Your solution must remain fast on a list of one million elements.

For example, given `[3, 1, 4, 5, 3, 4, 3]`, the answer is 2, since `3` appears at index 4 and again at index 6.

**Answer**

For each value, we only need to remember the most recent index where we saw it.

```cpp
int closest_equal(const std::vector<int>& numbers) {
    std::unordered_map<int, int> last;
    int n = numbers.size();
    int result = -1;
    for (int i = 0; i < n; i++) {
        if (last.contains(numbers[i])) {
            int distance = i - last[numbers[i]];
            if (result == -1 || distance < result) {
                result = distance;
            }
        }
        last[numbers[i]] = i;
    }
    return result;
}
```

## Problem 3

A recursive tree traversal that visits each node's children and combines their return values. Required to pass the exam.

**Example.** Tree nodes have the following definition:

```cpp
struct Node {
    int value;
    std::vector<Node> children = {};
};
```

All node values are positive. Write a recursive function `best_path(node)` that takes the root of a tree and returns the maximum sum of values along any path from the root down to a leaf.

**Answer**

```cpp
int best_path(const Node& node) {
    int best = 0;
    for (const Node& child : node.children) {
        best = std::max(best, best_path(child));
    }
    return node.value + best;
}
```

## Problem 4

A more demanding algorithmic problem, required only for grades 4 and 5.

**Example.** Given a list of integers, each move chooses one element and increments it by 1. Write a function `make_different(numbers)` that returns the minimum number of moves needed to make all elements distinct. The list may contain up to one million elements.

For example, given `[3, 1, 2, 1, 3]`, the answer is 5: we can transform the list into `[4, 1, 3, 2, 5]` using 1 + 0 + 1 + 1 + 2 moves.

**Answer**

We sort the list and sweep from smallest to largest. Each element must be strictly larger than its predecessor; whenever it isn't, we raise it to `numbers[i - 1] + 1` and add the increment to our move count.

```cpp
long long make_different(std::vector<long long> numbers) {
    std::ranges::sort(numbers);
    int n = numbers.size();
    long long steps = 0;
    for (int i = 1; i < n; i++) {
        if (numbers[i] <= numbers[i - 1]) {
            long long goal = numbers[i - 1] + 1;
            steps += goal - numbers[i];
            numbers[i] = goal;
        }
    }
    return steps;
}
```

Note that the total number of moves can reach roughly $$n^2/2$$, which overflows a 32-bit `int`, so we use `long long`.

## Problem 5

A theoretical proof question, required only for grade 5.

**Example.** A function $$f(n)$$ is $$O(g(n))$$ if there exist positive constants $$c$$ and $$n_0$$ such that $$f(n) \le c \, g(n)$$ for all $$n \ge n_0$$.

Using this definition, prove that if $$f(n)$$ is $$O(g(n))$$ and $$g(n)$$ is $$O(h(n))$$, then $$f(n)$$ is $$O(h(n))$$.

**Answer**

Since $$f(n)$$ is $$O(g(n))$$, there exist positive constants $$c_1$$ and $$n_1$$ such that $$f(n) \le c_1 \, g(n)$$ for all $$n \ge n_1$$. Likewise, since $$g(n)$$ is $$O(h(n))$$, there exist positive constants $$c_2$$ and $$n_2$$ such that $$g(n) \le c_2 \, h(n)$$ for all $$n \ge n_2$$.

Set $$n_0 = \max(n_1, n_2)$$ and $$c = c_1 c_2$$. Whenever $$n \ge n_0$$, both inequalities hold simultaneously, so

$$f(n) \le c_1 \, g(n) \le c_1 c_2 \, h(n) = c \, h(n).$$

Because both $$c$$ and $$n_0$$ are positive constants, it follows directly from the definition that $$f(n)$$ is $$O(h(n))$$.
