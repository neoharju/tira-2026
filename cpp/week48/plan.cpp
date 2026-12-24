// The time of a plan for a broadcast in the model.
#include <algorithm>
#include <stdexcept>

#include "tasks.hpp"

namespace w48 {

double plan_seconds(int gpus, std::size_t bytes, Link link, const std::vector<Message>& plan) {
    // For each GPU, the places at which something changes: from such a place on, the bytes have been there since this time.
    struct Piece {
        std::size_t first, last;
        double since;
    };
    const auto p = static_cast<std::size_t>(gpus);
    std::vector<std::vector<Piece>> pieces(p);
    std::vector<double> sends_until(p), receives_until(p);
    pieces[0] = {{0, bytes, 0}};
    double end = 0;
    for (const Message& m : plan) {
        if (m.from < 0 || m.from >= gpus || m.to < 0 || m.to >= gpus || m.from == m.to) throw std::out_of_range("a message between two GPUs that aren't there, or from a GPU to itself");
        if (m.bytes == 0 || m.first > bytes || m.bytes > bytes - m.first) throw std::out_of_range("a message without bytes, or with bytes after the end of the data");
        const auto from = static_cast<std::size_t>(m.from), to = static_cast<std::size_t>(m.to);
        double start = std::max(sends_until[from], receives_until[to]);
        std::size_t place = m.first;
        const std::size_t last = m.first + m.bytes;
        const auto next = [](auto& list, std::size_t x) {  // the first piece that ends after x
            return std::ranges::upper_bound(list, x, {}, &Piece::last);
        };
        for (auto i = next(pieces[from], place); place < last; ++i) {
            if (i == pieces[from].end() || i->first > place) throw std::logic_error("a GPU sends bytes that it doesn't have yet");
            start = std::max(start, i->since);
            place = i->last;
        }
        const double done = start + link.seconds(m.bytes);
        sends_until[from] = receives_until[to] = done;
        end = std::max(end, done);
        // The new bytes that the other GPU didn't have before.
        std::vector<Piece>& list = pieces[to];
        for (place = m.first; place < last;) {
            const auto i = next(list, place);
            if (i != list.end() && i->first <= place) {
                place = i->last;
                continue;
            }
            const std::size_t until = i == list.end() ? last : std::min(last, i->first);
            const bool joins = i != list.begin() && std::prev(i)->last == place && std::prev(i)->since == done;
            if (joins) std::prev(i)->last = until;
            else list.insert(i, {place, until, done});
            place = until;
        }
    }
    for (const std::vector<Piece>& list : pieces) {
        std::size_t place = 0;
        for (const Piece& piece : list) place = piece.first == place ? piece.last : 0;
        if (place != bytes) throw std::logic_error("a GPU doesn't get all bytes");
    }
    return end;
}

}  // namespace w48
