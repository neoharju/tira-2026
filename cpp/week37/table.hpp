// Week 37: the table of task 8. This file is given (you do not need to change it).
//
// The table is a CSV text (RFC 4180) without a header. Each row has three fields
// and ends with a newline, also the last one:
//
//   4711,"Two boxes, please ring ""Smith""",19.99
//
// * id: an integer (task 4)
// * note: a text in quotes. Commas and newlines can be in it, and a quote in it is
//   written two times.
// * price: a number (task 5)
#pragma once
#include <cstddef>
#include <cstdint>
#include <memory>
#include <span>
#include <string_view>
#include <type_traits>

#include "data.hpp"

namespace w37 {

// An array whose values have no content at first. A std::vector writes a zero to
// each value before we can use it, and it does this on one thread.
template <class T>
    requires std::is_trivially_default_constructible_v<T> && std::is_trivially_destructible_v<T>
class Array {
public:
    void resize(std::size_t n) {  // the old values are lost
        if (n > room_) data_ = std::make_unique_for_overwrite<T[]>(n), room_ = n;
        size_ = n;
    }
    [[nodiscard]] std::size_t size() const { return size_; }
    [[nodiscard]] T* data() { return data_.get(); }
    [[nodiscard]] const T* data() const { return data_.get(); }
    T& operator[](std::size_t i) { return data_[i]; }
    const T& operator[](std::size_t i) const { return data_[i]; }

private:
    std::unique_ptr<T[]> data_;
    std::size_t size_ = 0, room_ = 0;
};

struct Orders {
    Array<std::uint64_t> id;
    Array<Field> note;  // the bytes between the quotes, as they are in the text
    Array<double> price;

    [[nodiscard]] std::size_t rows() const { return id.size(); }
    void resize(std::size_t rows) {
        id.resize(rows);
        note.resize(rows);
        price.resize(rows);
    }
};

// Parses some fields that follow each other, and writes them to their places in
// `out`, which has the right number of rows already.
//
// * ends[i] is the end of field i: the position of the comma or newline after it,
//   counted from text[base] (csv_index of a part of the text gives this).
// * begin is the position in `text` where field 0 begins. It can be before base.
// * first is the number of field 0 in the whole table. Field f belongs to row
//   f / 3, and f % 3 is its column.
//
// Returns false if a field is not correct, or if a row has too many or too few
// fields. Different threads can parse different fields of the same table.
[[nodiscard]] bool parse_fields(std::string_view text, std::size_t base, std::span<const std::uint32_t> ends, std::size_t begin, std::size_t first,
                                Orders& out);

}  // namespace w37
