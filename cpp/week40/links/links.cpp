// The questions for the worked example, and the check of the answers.
#include "links.hpp"

#include <algorithm>

#include "load.hpp"
#include "zipf.hpp"

namespace w40 {

namespace {
constexpr std::uint64_t codes = 3'521'614'606'208;  // 62^7: all codes with 7 letters or digits
constexpr std::string_view alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
}  // namespace

std::string code_of(std::uint64_t seed, std::uint64_t i) {
    // The factor has no common divisor with 62^7, so different numbers i give
    // different codes, and neighbours look unrelated. For i < 10,000,000, the
    // product fits in 64 bits.
    std::uint64_t x = (i * 1'734'567'891'011 + Random(seed)() % codes) % codes;
    std::string code(7, '0');
    for (char& c : code) c = alphabet[x % 62], x /= 62;
    return code;
}

std::string address_of(std::string_view code) {
    std::string a = "https://shop.example/items/";
    a.append(code).append("?campaign=winter&from=").append(code.substr(0, 3));
    return a;
}

std::vector<bool> ask_links(std::span<LinkRequest> requests, std::span<const std::uint64_t> arrivals, const LinkOptions& options,
                            std::uint64_t seed, std::uint64_t& created) {
    std::vector<bool> known(arrivals.size(), true);
    const Zipf popular(options.links);
    Random random(seed);
    std::uint64_t second = 0;
    for (std::size_t i = 0; i < arrivals.size(); ++i) {
        LinkQuestion& q = requests[i].question;
        if (arrivals[i] / 1'000'000'000 != second) {
            second = arrivals[i] / 1'000'000'000;
            q.kind = LinkQuestion::Kind::top;
            continue;
        }
        const std::uint64_t dice = random.below(100);
        if (dice == 0) {
            q.kind = LinkQuestion::Kind::create;
            q.code = code_of(options.seed, options.links + created++);
            q.address = address_of(q.code);
        } else if (dice == 1) {
            q.kind = LinkQuestion::Kind::open;
            q.code = code_of(options.seed, 5'000'000 + random.below(5'000'000));  // nobody made this link
            known[i] = false;
        } else {
            q.kind = LinkQuestion::Kind::open;
            q.code = code_of(options.seed, popular(random));
        }
    }
    return known;
}

std::string check_links(std::span<const LinkRequest> requests, const std::vector<bool>& known) {
    for (std::size_t i = 0; i < requests.size(); ++i) {
        const LinkRequest& r = requests[i];
        if (r.status() != Status::answered) continue;
        const LinkQuestion& q = r.question;
        const LinkAnswer& a = r.answer;
        switch (q.kind) {
            case LinkQuestion::Kind::open:
                if (a.found != known[i]) return "open " + q.code + (known[i] ? " did not find the link" : " found a link that nobody made");
                if (a.found && a.address != address_of(q.code)) return "open " + q.code + " gave a wrong address: " + a.address;
                break;
            case LinkQuestion::Kind::create:
                if (!a.found) return "create " + q.code + " failed, but the code was free";
                break;
            case LinkQuestion::Kind::clicks: break;
            case LinkQuestion::Kind::top:
                if (a.top.size() != 10) return "the top ten has " + std::to_string(a.top.size()) + " links";
                if (!std::ranges::is_sorted(a.top, [](const auto& x, const auto& y) { return x.second > y.second || (x.second == y.second && x.first < y.first); }))
                    return "the top ten is not sorted";
                break;
        }
    }
    return {};
}

}  // namespace w40
