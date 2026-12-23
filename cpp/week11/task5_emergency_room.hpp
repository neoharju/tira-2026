// Task 5: The emergency room
#pragma once
#include <vector>

namespace w11 {

class EmergencyRoom {
public:
    // The patients have the numbers 0, 1, ..., n - 1. At the beginning, nobody is waiting.
    explicit EmergencyRoom(int n) {
        // Write your code here.
    }

    // A patient who isn't waiting yet arrives. (It can be somebody who has been here before.)
    void arrive(int patient, int urgency) {
        // Write your code here.
    }

    // The urgency of a patient who's waiting changes.
    void change(int patient, int urgency) {
        // Write your code here.
    }

    // A patient who's waiting goes home.
    void leave(int patient) {
        // Write your code here.
    }

    // Removes the patient with the smallest number for the urgency and returns it. If there
    // are several, the one with the smallest number of the patient. Somebody is waiting.
    int next() {
        // Write your code here.
        return -1;
    }

private:
    // Your variables come here.
};

}  // namespace w11
