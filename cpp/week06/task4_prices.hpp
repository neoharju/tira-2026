// Task 4: The price list
#pragma once
#include <vector>

namespace w06 {

class Prices {
public:
    // A shop with the products 0, 1, ..., n - 1. All prices are 0.
    explicit Prices(int n) {
        // Write your code here.
    }

    // Changes the price of the product i.
    void set(int i, int price) {
        // Write your code here.
    }

    // Gives all products the same price.
    void set_all(int price) {
        // Write your code here.
    }

    // The price of the product i.
    [[nodiscard]] int get(int i) const {
        // Write your code here.
        return 0;
    }

private:
    // Your variables come here.
};

}  // namespace w06
