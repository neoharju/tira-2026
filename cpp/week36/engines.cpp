// The four engines of engines.hpp. This file is compiled with the normal
// options of the preset: the compiler can vectorize the fused loop.
#include "engines.hpp"

#include <algorithm>
#include <array>
#include <memory>
#include <vector>

namespace w36::engine {

namespace {

// The sum of a[i] * b[i] for the rows of the selection vector.
std::int64_t sum_product(std::span<const std::int32_t> a, std::span<const std::int32_t> b, std::span<const std::uint16_t> sel) {
    std::int64_t sum = 0;
    for (const std::uint16_t i : sel) sum += std::int64_t{a[i]} * b[i];
    return sum;
}

}  // namespace

std::int64_t vectorized(const Sales& t, const Query& q, Select select, Refine refine) {
    std::int64_t total = 0;
    std::array<std::uint16_t, batch_size> sel{};
    for (std::size_t start = 0; start < t.rows(); start += batch_size) {
        const std::size_t len = std::min(batch_size, t.rows() - start);
        const auto column = [&](const std::vector<std::int32_t>& c) { return std::span(c).subspan(start, len); };
        std::size_t n = select(column(t.day), q.day_lo, q.day_hi, std::span(sel));
        n = refine(column(t.quantity), std::span(sel).first(n), q.quantity_lo, q.quantity_hi, std::span(sel));
        n = refine(column(t.discount), std::span(sel).first(n), q.discount_lo, q.discount_hi, std::span(sel));
        total += sum_product(column(t.price), column(t.quantity), std::span(sel).first(n));
    }
    return total;
}

// ---------------------------------------------------------------- Volcano

namespace {

struct Row {
    std::int32_t day, quantity, price, discount;
};

struct Expr {
    virtual ~Expr() = default;
    virtual std::int64_t eval(const Row& r) const = 0;
};

struct Field : Expr {
    std::int32_t Row::* field;
    explicit Field(std::int32_t Row::* f) : field(f) {}
    std::int64_t eval(const Row& r) const override { return r.*field; }
};

struct Constant : Expr {
    std::int64_t value;
    explicit Constant(std::int64_t v) : value(v) {}
    std::int64_t eval(const Row&) const override { return value; }
};

struct Binary : Expr {
    enum Op { less, greater_equal, logical_and, multiply } op;
    const Expr* left;
    const Expr* right;
    Binary(Op o, const Expr* l, const Expr* r) : op(o), left(l), right(r) {}
    std::int64_t eval(const Row& r) const override {
        switch (op) {
            case less: return left->eval(r) < right->eval(r);
            case greater_equal: return left->eval(r) >= right->eval(r);
            case logical_and: return left->eval(r) && right->eval(r);
            case multiply: return left->eval(r) * right->eval(r);
        }
        return 0;
    }
};

// The plan owns all its expressions. The nodes point to their children.
class Plan {
public:
    template <class T, class... Args>
    const Expr* make(Args... args) {
        nodes_.push_back(std::make_unique<T>(args...));
        return nodes_.back().get();
    }
    const Expr* in_range(std::int32_t Row::* f, std::int32_t lo, std::int32_t hi) {
        return make<Binary>(Binary::logical_and, make<Binary>(Binary::greater_equal, make<Field>(f), make<Constant>(lo)),
                            make<Binary>(Binary::less, make<Field>(f), make<Constant>(hi)));
    }

private:
    std::vector<std::unique_ptr<Expr>> nodes_;
};

struct Operator {
    virtual ~Operator() = default;
    virtual bool next(Row& row) = 0;  // false at the end
};

struct Scan : Operator {
    const Sales& t;
    std::size_t i = 0;
    explicit Scan(const Sales& s) : t(s) {}
    bool next(Row& row) override {
        if (i == t.rows()) return false;
        row = {t.day[i], t.quantity[i], t.price[i], t.discount[i]};
        ++i;
        return true;
    }
};

struct Filter : Operator {
    Operator& child;
    const Expr& predicate;
    Filter(Operator& c, const Expr& p) : child(c), predicate(p) {}
    bool next(Row& row) override {
        while (child.next(row))
            if (predicate.eval(row) != 0) return true;
        return false;
    }
};

}  // namespace

std::int64_t volcano(const Sales& t, const Query& q) {
    Plan plan;
    const Expr* predicate =
        plan.make<Binary>(Binary::logical_and,
                          plan.make<Binary>(Binary::logical_and, plan.in_range(&Row::day, q.day_lo, q.day_hi),
                                            plan.in_range(&Row::quantity, q.quantity_lo, q.quantity_hi)),
                          plan.in_range(&Row::discount, q.discount_lo, q.discount_hi));
    const Expr* product = plan.make<Binary>(Binary::multiply, plan.make<Field>(&Row::price), plan.make<Field>(&Row::quantity));
    Scan scan(t);
    Filter filter(scan, *predicate);
    Operator& root = filter;  // the plan: Scan -> Filter -> SUM

    std::int64_t total = 0;
    Row row;
    while (root.next(row)) total += product->eval(row);
    return total;
}

// ---------------------------------------------------------------- One column at a time

std::int64_t column_at_a_time(const Sales& t, const Query& q) {
    const std::size_t n = t.rows();
    std::vector<std::uint32_t> sel(n);  // a selection vector for the whole table
    std::size_t k = 0;
    for (std::size_t i = 0; i < n; ++i) {
        sel[k] = static_cast<std::uint32_t>(i);
        const std::int32_t day = t.day[i];
        k += (day >= q.day_lo) & (day < q.day_hi);
    }
    const auto refine = [&](const std::vector<std::int32_t>& col, std::int32_t lo, std::int32_t hi) {
        std::size_t m = 0;
        for (std::size_t j = 0; j < k; ++j) {
            const std::uint32_t row = sel[j];
            sel[m] = row;
            const std::int32_t v = col[row];
            m += (v >= lo) & (v < hi);
        }
        k = m;
    };
    refine(t.quantity, q.quantity_lo, q.quantity_hi);
    refine(t.discount, q.discount_lo, q.discount_hi);
    std::vector<std::int64_t> product(k);  // the whole intermediate column
    for (std::size_t j = 0; j < k; ++j) product[j] = std::int64_t{t.price[sel[j]]} * t.quantity[sel[j]];
    std::int64_t total = 0;
    for (const std::int64_t p : product) total += p;
    return total;
}

// ---------------------------------------------------------------- Fused

std::int64_t fused(const Sales& t, const Query& q) {
    const std::int32_t* day = t.day.data();
    const std::int32_t* quantity = t.quantity.data();
    const std::int32_t* price = t.price.data();
    const std::int32_t* discount = t.discount.data();
    const std::size_t n = t.rows();
    std::int64_t total = 0;
    for (std::size_t i = 0; i < n; ++i) {
        const bool keep = (day[i] >= q.day_lo) & (day[i] < q.day_hi) & (quantity[i] >= q.quantity_lo) & (quantity[i] < q.quantity_hi) &
                          (discount[i] >= q.discount_lo) & (discount[i] < q.discount_hi);
        // A row that does not pass adds 0: no branch, so the compiler can use SIMD.
        const std::int32_t p = keep ? price[i] : 0;
        total += std::int64_t{p} * quantity[i];
    }
    return total;
}

}  // namespace w36::engine
