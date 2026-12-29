#include "profiler.hpp"

#include <cxxabi.h>
#include <dlfcn.h>
#include <execinfo.h>
#include <fcntl.h>
#include <signal.h>
#include <sys/wait.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <cerrno>
#include <charconv>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <format>
#include <fstream>
#include <map>
#include <set>
#include <stdexcept>
#include <thread>

namespace w40 {

namespace {

// ---------------------------------------------------------------- The samples

constexpr int max_depth = 48;
struct Sample {
    int thread;
    int depth;
    void* frame[max_depth];  // the inner function first
};

// The handler of a signal can run between any two instructions, for example in
// the middle of malloc. So it must not allocate and must not take a lock: it
// writes into an array that exists already.
constexpr std::size_t capacity = 200'000;
std::unique_ptr<Sample[]> samples;
std::atomic<std::size_t> used{0};
std::atomic<bool> stopping{true};
std::atomic<std::size_t> in_flight{0};
struct sigaction previous_action {};

static_assert(std::atomic<bool>::is_always_lock_free && std::atomic<std::size_t>::is_always_lock_free);

void take_sample(int, siginfo_t* info, void*) {
    const int saved = errno;
    in_flight.fetch_add(1, std::memory_order_seq_cst);
    if (!stopping.load(std::memory_order_seq_cst) && info != nullptr && info->si_code == SI_TIMER) {
        const std::size_t i = used.fetch_add(1, std::memory_order_relaxed);
        if (i < capacity) {
            Sample& s = samples[i];
            s.thread = info->si_value.sival_int;
            s.depth = backtrace(s.frame, max_depth);
        }
    }
    in_flight.fetch_sub(1, std::memory_order_acq_rel);
    errno = saved;
}

// The clock that runs only while thread `tid` is on a core. Linux makes its
// number from the number of the thread (pthread_getcpuclockid does the same).
clockid_t cpu_clock_of(int tid) { return static_cast<clockid_t>((~static_cast<unsigned>(tid) << 3) | 6); }

// ---------------------------------------------------------------- Names

// "_ZNSt6vectorIiSaIiEE9push_backEOi" -> "std::vector<int, std::allocator<int> >::push_back(int&&)"
std::string demangled(const char* name) {
    int status = -1;
    char* plain = abi::__cxa_demangle(name, nullptr, nullptr, &status);
    std::string result = plain ? plain : name;
    std::free(plain);
    return result;
}

// "std::vector<int, std::allocator<int> >::push_back(int&&)" -> "std::vector::push_back"
std::string short_name(std::string_view name) {
    std::string out;
    int depth = 0;
    for (std::size_t i = 0; i < name.size(); ++i) {
        const char c = name[i];
        if (name.substr(i).starts_with("(anonymous namespace)::")) {
            i += 22;
            continue;
        }
        if (depth == 0 && name.substr(i).starts_with("operator")) {  // operator<, operator(): these signs are the name
            const std::size_t end = name.find('(', i + 8 + (name.substr(i).starts_with("operator()") ? 2 : 0));
            out += name.substr(i, end == std::string_view::npos ? end : end - i);
            if (end == std::string_view::npos) break;
            i = end - 1;
            continue;
        }
        if (c == '<' || c == '(' || c == '{') ++depth;
        if (depth == 0) out += c;
        if (c == '>' || c == ')' || c == '}') --depth;
    }
    // Without the return type and what comes behind the name (" const", "[clone ...]").
    while (out.ends_with(' ') || out.ends_with(" const") || out.ends_with(" [clone .cold]") || out.ends_with("::")) {
        if (out.ends_with(" const")) out.resize(out.size() - 6);
        else if (out.ends_with(" [clone .cold]")) out.resize(out.size() - 14);
        else if (out.ends_with("::")) out.resize(out.size() - 2);
        else out.pop_back();
    }
    if (const std::size_t space = out.rfind(' '); space != std::string::npos && !out.contains("operator")) out = out.substr(space + 1);
    std::ranges::replace(out, ';', ':');
    return out.empty() ? std::string(name) : out;
}

// Functions that only call the next one: they make a picture deep and say nothing.
bool plumbing(std::string_view name) {
    for (const std::string_view p : {"__invoke", "_M_invoke", "std::__invoke", "std::invoke", "std::_Function_handler", "std::function", "std::thread::", "std::jthread::", "std::execute_native", "_start"})
        if (name.starts_with(p)) return true;
    return name.ends_with("operator()");
}

// Where an address is. One address can be in more than one function if the
// compiler put a called function into its caller: then the inner one is first.
struct Place {
    std::vector<std::string> functions;
    std::string library;  // empty for our own program
    bool named = true;    // false: the library does not tell the name of this function
};

// addr2line reads the debug information of our program, and dladdr knows the
// public functions of the libraries.
std::map<void*, Place> places_of(const std::set<void*>& addresses) {
    std::map<void*, Place> places;
    Dl_info self{};
    dladdr(reinterpret_cast<void*>(&take_sample), &self);
    std::vector<void*> ours;
    for (void* a : addresses) {
        Dl_info info{};
        if (dladdr(a, &info) != 0 && info.dli_fbase == self.dli_fbase) {
            ours.push_back(a);
            continue;
        }
        const std::string library = info.dli_fname ? std::filesystem::path(info.dli_fname).filename().string() : "unknown";
        if (info.dli_sname == nullptr) {
            places[a] = {{"[" + library + "]"}, library, false};
            continue;
        }
        places[a] = {{short_name(demangled(info.dli_sname))}, library, true};
    }

    if (ours.empty()) return places;
    std::error_code error;
    std::string program = std::filesystem::read_symlink("/proc/self/exe", error).string();
    if (error || program.empty()) return places;
    std::string list = (std::filesystem::temp_directory_path(error) / "w40-profile-XXXXXX").string();
    if (error) return places;
    const int in_fd = mkostemp(list.data(), O_CLOEXEC);
    if (in_fd < 0) return places;
    unlink(list.c_str());

    std::string input;
    input.reserve(ours.size() * 20);
    const auto base = reinterpret_cast<std::uintptr_t>(self.dli_fbase);
    for (void* a : ours) input += std::format("{:#x}\n", static_cast<std::uint64_t>(reinterpret_cast<std::uintptr_t>(a) - base));
    for (std::size_t written = 0; written < input.size();) {
        const ssize_t n = write(in_fd, input.data() + written, input.size() - written);
        if (n < 0) {
            if (errno == EINTR) continue;
            close(in_fd);
            return places;
        }
        written += static_cast<std::size_t>(n);
    }
    if (lseek(in_fd, 0, SEEK_SET) < 0) {
        close(in_fd);
        return places;
    }

    int out_pipe[2]{-1, -1};
    if (pipe2(out_pipe, O_CLOEXEC) != 0) {
        close(in_fd);
        return places;
    }

    char arg0[] = "addr2line";
    char arg1[] = "-fai";
    char arg2[] = "-e";
    char* const argv[] = {arg0, arg1, arg2, program.data(), nullptr};

    const pid_t pid = fork();
    if (pid < 0) {
        close(in_fd);
        close(out_pipe[0]);
        close(out_pipe[1]);
        return places;
    }
    if (pid == 0) {
        if (dup2(in_fd, STDIN_FILENO) < 0 || dup2(out_pipe[1], STDOUT_FILENO) < 0) _exit(127);
        const int devnull = open("/dev/null", O_WRONLY);
        if (devnull >= 0) {
            dup2(devnull, STDERR_FILENO);
            if (devnull > STDERR_FILENO) close(devnull);
        }
        if (in_fd > STDERR_FILENO) close(in_fd);
        if (out_pipe[0] > STDERR_FILENO) close(out_pipe[0]);
        if (out_pipe[1] > STDERR_FILENO) close(out_pipe[1]);
        execvp("addr2line", argv);
        _exit(127);
    }

    close(in_fd);
    close(out_pipe[1]);
    if (FILE* in = fdopen(out_pipe[0], "r")) {
        char* line = nullptr;
        std::size_t size = 0, at = 0;  // `at` addresses have come so far
        for (bool is_name = true; getline(&line, &size, in) > 0;) {
            std::string text(line);
            if (text.ends_with('\n')) text.pop_back();
            if (text.starts_with("0x")) {  // -a: each address comes before its functions
                ++at, is_name = true;
                continue;
            }
            if (is_name && at >= 1 && at <= ours.size()) places[ours[at - 1]].functions.push_back(text == "??" ? "[our program]" : short_name(demangled(text.c_str())));
            is_name = !is_name;  // -f: a line with the function, and then a line with the file
        }
        std::free(line);
        fclose(in);
    } else {
        close(out_pipe[0]);
    }
    int status = 0;
    while (waitpid(pid, &status, 0) < 0 && errno == EINTR) {}
    return places;
}

}  // namespace

Profiler::Profiler(Clock clock, int samples_per_second) {
    if (samples_per_second <= 0) throw std::invalid_argument("samples_per_second must be positive");
    samples = std::make_unique<Sample[]>(capacity);
    used.store(0, std::memory_order_relaxed);
    stopping.store(false, std::memory_order_release);
    void* warm[4];
    backtrace(warm, 4);  // the first call loads a library, and a signal handler must not do that

    struct sigaction action {};
    action.sa_sigaction = take_sample;
    action.sa_flags = SA_SIGINFO | SA_RESTART;  // a system call that the signal interrupts starts again
    if (sigaction(SIGPROF, &action, &previous_action) != 0) {
        stopping.store(true, std::memory_order_relaxed);
        samples.reset();
        throw std::runtime_error("the profiler cannot use SIGPROF");
    }
    running_ = true;

    std::error_code error;
    for (const auto& entry : std::filesystem::directory_iterator("/proc/self/task", error)) {
        const std::string id = entry.path().filename().string();
        int tid = 0;
        if (std::from_chars(id.data(), id.data() + id.size(), tid).ec != std::errc{}) continue;
        std::string name;
        std::ifstream comm(entry.path() / "comm");
        std::getline(comm, name);
        std::ranges::replace(name, ';', ':');

        sigevent event{};
        event.sigev_notify = SIGEV_THREAD_ID;  // the signal goes to this thread, not to any thread of the process
        event.sigev_signo = SIGPROF;
        event._sigev_un._tid = tid;
        event.sigev_value.sival_int = static_cast<int>(threads_.size());
        timer_t timer{};
        if (timer_create(clock == Clock::cpu ? cpu_clock_of(tid) : CLOCK_MONOTONIC, &event, &timer) != 0) continue;  // the thread has just ended
        threads_.emplace_back(tid, name);
        timers_.push_back(timer);
        constexpr std::int64_t billion = 1'000'000'000;
        const std::int64_t gap = std::max<std::int64_t>(1, billion / samples_per_second);
        const std::int64_t first = 1 + gap * static_cast<std::int64_t>(timers_.size() % 16) / 16;  // not all threads at the same moment
        itimerspec when{};
        when.it_interval.tv_sec = static_cast<time_t>(gap / billion);
        when.it_interval.tv_nsec = static_cast<long>(gap % billion);
        when.it_value.tv_sec = static_cast<time_t>(first / billion);
        when.it_value.tv_nsec = static_cast<long>(first % billion);
        timer_settime(timer, 0, &when, nullptr);
    }
}

std::vector<std::pair<std::string, std::size_t>> Profiler::stop() {
    if (!running_) return {};
    running_ = false;
    stopping.store(true, std::memory_order_seq_cst);
    for (timer_t timer : timers_) timer_delete(timer);
    timers_.clear();
    sigaction(SIGPROF, &previous_action, nullptr);
    while (in_flight.load(std::memory_order_seq_cst) != 0) std::this_thread::yield();

    const std::size_t n = std::min(used.load(std::memory_order_acquire), capacity);
    constexpr int skip = 2;  // the handler, and the frame that the kernel makes for a signal
    // The inner frame is the address where the thread was. The others are return
    // addresses: one byte before them is still in the call.
    const auto address = [](const Sample& s, int i) {
        return reinterpret_cast<void*>(reinterpret_cast<std::uintptr_t>(s.frame[i]) - static_cast<std::uintptr_t>(i > skip));
    };
    std::set<void*> addresses;
    for (std::size_t i = 0; i < n; ++i)
        for (int f = skip; f < samples[i].depth; ++f) addresses.insert(address(samples[i], f));
    const std::map<void*, Place> places = places_of(addresses);

    std::map<std::string, std::size_t> stacks;
    for (std::size_t i = 0; i < n; ++i) {
        const Sample& s = samples[i];
        if (s.thread < 0 || static_cast<std::size_t>(s.thread) >= threads_.size()) continue;
        std::string stack = threads_[static_cast<std::size_t>(s.thread)].second;
        std::string caller;  // the library of the last frame
        for (int f = s.depth; f-- > skip;) {
            const auto it = places.find(address(s, f));
            if (it == places.end()) continue;
            const Place& place = it->second;
            const bool start = f + 1 == s.depth || caller == "start";  // the functions of the system that start a thread
            const bool same = !place.library.empty() && place.library == caller;
            caller = start && !place.named ? "start" : place.library;
            if (!place.named && (start || same)) continue;  // it belongs to the function of the library that has a name
            for (std::size_t k = place.functions.size(); k-- > 0;)
                if (!plumbing(place.functions[k])) stack += ";" + place.functions[k];
        }
        ++stacks[stack];
    }
    std::vector<std::pair<std::string, std::size_t>> list(stacks.begin(), stacks.end());
    std::ranges::stable_sort(list, [](const auto& a, const auto& b) { return a.second > b.second; });
    samples.reset();
    return list;
}

Profiler::~Profiler() { stop(); }

std::string profile_table(const std::vector<std::pair<std::string, std::size_t>>& stacks, std::size_t lines) {
    std::map<std::string, std::pair<std::size_t, std::size_t>> functions;  // self, total
    std::size_t all = 0;
    for (const auto& [stack, count] : stacks) {
        all += count;
        std::set<std::string> seen;
        std::string last;
        for (std::size_t from = stack.find(';'); from != std::string::npos;) {
            const std::size_t to = stack.find(';', from + 1);
            last = stack.substr(from + 1, to == std::string::npos ? to : to - from - 1);
            if (seen.insert(last).second) functions[last].second += count;
            from = to;
        }
        if (!last.empty()) functions[last].first += count;
    }
    std::vector<std::pair<std::string, std::pair<std::size_t, std::size_t>>> list(functions.begin(), functions.end());
    std::ranges::stable_sort(list, [](const auto& a, const auto& b) { return a.second.first > b.second.first; });
    std::string out = std::format("  {:>7}{:>8}  {}\n", "self", "total", "function");
    for (std::size_t i = 0; i < std::min(lines, list.size()); ++i) {
        const auto percent = [&](std::size_t x) { return 100.0 * static_cast<double>(x) / static_cast<double>(std::max<std::size_t>(all, 1)); };
        out += std::format("  {:>6.1f}%{:>7.1f}%  {}\n", percent(list[i].second.first), percent(list[i].second.second), list[i].first);
    }
    return out;
}

}  // namespace w40
