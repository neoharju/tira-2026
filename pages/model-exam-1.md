---
title: Model exam for Part I
permalink: /model-exam-1/
other: /mallitentti1/
hide: true
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# Model exam for Part I

This is what an exam of Part I looks like. The exam has five problems, and they're of the same kind as the ones on this page. To pass, you have to solve the first three. The other two are for the grades 4 and 5, and [Points and exams]({{ '/completion/' | relative_url }}) has the details.

You write your programs in C++ on paper. We look at the logic of the program, so it doesn't matter if a semicolon is missing or if you've forgotten the exact name of a function in the standard library. You don't have to write any `#include` lines either.

It's best to solve the problems yourself first, with a pen and a sheet of paper, and to look at the answers after that. An exam takes two hours.

## Problem 1

This is a small program that needs loops, conditions and a list. You have to solve it to pass the exam.

**Example.** Write the function `mix(a, b)`, which gets two lists of integers and returns a new one. The new list has the elements of the two lists by turns, beginning with the first element of `a`. When one of the lists ends, the rest of the other one follows.

For example, if the lists are `[1, 2, 3, 4]` and `[10, 20]`, the function returns `[1, 10, 2, 20, 3, 4]`.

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

Here you have to write an efficient algorithm. It's enough to go through the list with one loop, and to remember the right things in variables or in a data structure on the way. You have to solve this problem to pass the exam.

**Example.** Write the function `closest_equal(numbers)`, which returns the smallest distance between two equal elements of a list. The distance is the difference of their indexes. If all elements are different, the function returns −1. It should also be fast for a list with a million elements.

For example, if the list is `[3, 1, 4, 5, 3, 4, 3]`, the result is 2, because there's a 3 at the index 4 and another one at the index 6.

**Answer**

For each number, we only have to know where we've seen it last.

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

In this problem, you write a recursive function for a tree. It goes through the children of a node, and it calculates its own result from their results. You have to solve this problem to pass the exam.

**Example.** The nodes of a tree have the following type:

```cpp
struct Node {
    int value;
    std::vector<Node> children = {};
};
```

All values are positive. Write the recursive function `best_path(node)`. It gets the root of a tree, and it returns the largest sum of values that we can collect on a path from the root down to a leaf.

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

This is a more difficult program. You only need it for the grades 4 and 5.

**Example.** We have a list of integers, and in one step we can choose one of the numbers and add 1 to it. Write the function `make_different(numbers)`, which returns the smallest number of steps after which all numbers are different. The list can have a million elements.

For example, if the list is `[3, 1, 2, 1, 3]`, the result is 5. We can change it into `[4, 1, 3, 2, 5]`, and this takes 1 + 0 + 1 + 1 + 2 steps.

**Answer**

We sort the list and go through it from the smallest number to the largest one. Each number has to be larger than the one before it. If it isn't, we make it larger, but only as much as we have to.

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

The number of steps can be about $$n^2/2$$, so it doesn't fit into an `int`.

## Problem 5

This is a question about the theory. You only need it for the grade 5.

**Example.** A function $$f(n)$$ is $$O(g(n))$$ if there are positive constants $$c$$ and $$n_0$$ such that $$f(n) \le c \, g(n)$$ for all $$n \ge n_0$$.

Use this definition to prove the following. If $$f(n)$$ is $$O(g(n))$$ and $$g(n)$$ is $$O(h(n))$$, then $$f(n)$$ is $$O(h(n))$$.

**Answer**

Because $$f(n)$$ is $$O(g(n))$$, there are positive constants $$c_1$$ and $$n_1$$ such that $$f(n) \le c_1 \, g(n)$$ for all $$n \ge n_1$$. In the same way, there are positive constants $$c_2$$ and $$n_2$$ such that $$g(n) \le c_2 \, h(n)$$ for all $$n \ge n_2$$.

Now let $$n_0$$ be the larger one of $$n_1$$ and $$n_2$$, and let $$c = c_1 c_2$$. If $$n \ge n_0$$, both inequalities are true, and we get

$$f(n) \le c_1 \, g(n) \le c_1 c_2 \, h(n) = c \, h(n).$$

The constants $$c$$ and $$n_0$$ are positive, so $$f(n)$$ is $$O(h(n))$$.
