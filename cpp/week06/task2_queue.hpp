// Task 2: A queue from two stacks
#pragma once
#include <stdexcept>
#include <vector>

namespace w06 {

template <typename T>
class Queue {
public:
    // Adds an element at the back.
    void push(const T& x) {
        // Write your code here.
    }

    // Returns the element at the front. If there is none: std::out_of_range.
    [[nodiscard]] const T& front() {
        // Write your code here.
        throw std::logic_error("Queue::front has no code yet");
    }

    // Removes the element at the front. If there is none: std::out_of_range.
    void pop() {
        // Write your code here.
    }

    [[nodiscard]] int size() const {
        // Write your code here.
        return 0;
    }

private:
    std::vector<T> in_;   // new elements come here
    std::vector<T> out_;  // elements leave from here
};

}  // namespace w06
