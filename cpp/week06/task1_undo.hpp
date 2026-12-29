// Task 1: Undo and redo
#pragma once
#include <string>
#include <vector>

namespace w06 {

class Editor {
public:
    // Writes the character c at the end of the text.
    void type(char c) {
        // Write your code here.
    }

    // Removes the last character of the text, if there is one.
    void erase() {
        // Write your code here.
    }

    // Takes back the last change that has not been taken back yet.
    void undo() {
        // Write your code here.
    }

    // Makes the change again that the last undo has taken back.
    void redo() {
        // Write your code here.
    }

    [[nodiscard]] std::string text() const {
        // Write your code here.
        return "";
    }

private:
    // Your variables come here.
};

}  // namespace w06
