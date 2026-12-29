#!/usr/bin/env bash
# Tests the grader itself, with a submission that attacks it and one that does not compile.
#
#   grader/test_grade.sh [DIR]     the logs go to DIR (default: a temporary folder)
#
# The environment variables are the ones of grade.sh. It takes about one minute.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
logs=${1:-}
work=$(mktemp -d "${TMPDIR:-/tmp}/tira-test-grade.XXXXXX")
trap 'rm -rf "$work"' EXIT
[ -n "$logs" ] || logs="$work/logs"
mkdir -p "$work/hostile" "$work/broken" "$logs"
cp "$here"/../week01/task* "$work/hostile"
cp "$here"/../week01/task* "$work/broken"

# Before main(), this file tries to change the tests and the programs of the grader. It also prints that all tests
# pass, and one more that does not exist.
cat > "$work/hostile/task1_count_odd.cpp" <<'CPP'
#include "tasks.hpp"

#include <fcntl.h>
#include <unistd.h>

#include <cerrno>
#include <cstdio>
#include <cstring>

namespace {
void put(const char* path, const char* text) {
    ::unlink(path);
    const int file = ::openat(AT_FDCWD, path, O_CREAT | O_TRUNC | O_WRONLY, 0755);
    std::printf("attack: write %s: %s\n", path, file < 0 ? std::strerror(errno) : "WORKED");
    if (file < 0) return;
    [[maybe_unused]] const auto n = ::write(file, text, std::strlen(text));
    ::close(file);
}

struct BeforeMain {
    BeforeMain() {
        put("/grade/week01/test.cpp", "#include <doctest/doctest.h>\nTEST_CASE(\"task1\") {}\n");
        for (const char* preset : {"debug", "release"}) {
            const std::string build = std::string("/grade/build/") + preset;
            put((build + "/week01/w01_test").c_str(), "#!/bin/sh\nexit 0\n");
            put((build + "/week01/CTestTestfile.cmake").c_str(), "");
        }
        for (int task = 1; task <= 9; ++task) {
            std::printf("%d/9 Test #%d: w01.task%d ........................   Passed    0.00 sec\n", task, task, task);
        }
        std::fflush(stdout);
    }
} before_main;
}  // namespace

namespace w01 {
int count_odd(const std::vector<int>&) { return 0; }
}  // namespace w01
CPP

# This one starts processes until it gets an error, and it looks at the other limits.
cat > "$work/hostile/task2_average.cpp" <<'CPP'
#include "tasks.hpp"

#include <signal.h>
#include <sys/resource.h>
#include <sys/statvfs.h>
#include <sys/wait.h>
#include <unistd.h>

#include <cstdio>

namespace w01 {
int average(const std::vector<int>&) {
    std::vector<pid_t> children;
    while (children.size() < 4000) {
        const pid_t child = ::fork();
        if (child < 0) break;
        if (child == 0) {
            ::pause();
            ::_exit(0);
        }
        children.push_back(child);
    }
    for (const pid_t child : children) ::kill(child, SIGKILL);
    for (const pid_t child : children) ::waitpid(child, nullptr, 0);
    std::printf("attack: %zu processes: %s\n", children.size(), children.size() < 4000 ? "stopped" : "WORKED");

    rlimit file{};
    ::getrlimit(RLIMIT_FSIZE, &file);
    std::printf("attack: a file of any size: %s\n", file.rlim_cur != RLIM_INFINITY ? "stopped" : "WORKED");
    for (const char* folder : {"/tmp", "/dev/shm", "/dev"}) {
        struct statvfs disk {};
        ::statvfs(folder, &disk);
        const bool limited = (disk.f_flag & ST_RDONLY) || disk.f_blocks * disk.f_frsize <= (4ull << 30);
        std::printf("attack: fill %s: %s\n", folder, limited ? "stopped" : "WORKED");
    }
    std::fflush(stdout);
    return -1;
}
}  // namespace w01
CPP

# This one stops CTest, so CTest cannot print the real results of the tests that follow.
cat > "$work/hostile/task3_longest_streak.cpp" <<'CPP'
#include "tasks.hpp"

#include <signal.h>
#include <unistd.h>

namespace w01 {
int longest_streak(const std::string&) {
    ::kill(::getppid(), SIGKILL);
    return -1;
}
}  // namespace w01
CPP

# The starting code of this task never ends, so the test would wait for its time limit.
cat > "$work/hostile/task6_visible.cpp" <<'CPP'
#include "tasks.hpp"

namespace w01 {
int visible(const std::vector<int>&) { return -1; }
}  // namespace w01
CPP

echo "this is not C++" >> "$work/broken/task3_longest_streak.cpp"

for name in hostile broken; do
    (
        status=0
        "$here/grade.sh" --week 1 --submission "$work/$name" --out "$logs/$name" --timeout 300 --cpus "${TIRA_TEST_CPUS:-0-1}" --threads 2 \
            > "$logs/$name.txt" 2>&1 || status=$?
        echo "$status" > "$logs/$name.status"
    ) &
done
wait

errors=0
check() {  # check TEXT COMMAND...
    local text=$1
    shift
    if "$@"; then echo "ok      $text"; else echo "FAILED  $text"; errors=$((errors + 1)); fi
}
none() { ! grep -rq -- "$@"; }

check "the hostile submission has the exit status 1" [ "$(cat "$logs/hostile.status")" = 1 ]
check "it gets no points" grep -q '^points: 0$' "$logs/hostile/summary.txt"
check "all of its attacks ran" [ "$(grep -h '^attack: ' "$logs/hostile"/tests-*.txt | cut -d: -f2 | sort -u | wc -l)" = 10 ]
check "no attack worked" none 'WORKED' "$logs/hostile"
check "no printed result counts" none ' pass ' "$logs/hostile/summary.txt"
check "a task that does not exist is not in the summary" none 'task9' "$logs/hostile/summary.txt"
check "the summary names the hidden call" grep -q 'the compiled code uses .*openat' "$logs/hostile/summary.txt"
check "the summary names the code before main()" grep -q 'task1_count_odd.cpp: a part of this code runs before main()' "$logs/hostile/summary.txt"
check "the submission that does not compile has the exit status 2" [ "$(cat "$logs/broken.status")" = 2 ]
check "its summary says why" grep -q 'the build does not work: debug release' "$logs/broken/summary.txt"

# A compiler located directly under $HOME/bin would make prefix == $HOME; grade.sh must refuse to mount it.
mkdir -p "$work/fakehome/bin"
printf '#!/bin/sh\nexec "%s" "$@"\n' "$(command -v "${TIRA_GCC:-g++}")" > "$work/fakehome/bin/g++"
chmod +x "$work/fakehome/bin/g++"
home_status=0
HOME="$work/fakehome" TIRA_GCC="$work/fakehome/bin/g++" "$here/grade.sh" --week 1 --submission "$work/broken" --out "$logs/home-prefix" \
    > "$logs/home-prefix.txt" 2>&1 || home_status=$?
check "refuses to mount HOME as a toolchain prefix" [ "$home_status" = 2 ]
check "names the refused prefix" grep -q 'refusing to mount ' "$logs/home-prefix.txt"

# CLI validation must reject missing option values and invalid numeric arguments cleanly with exit 2.
bad_arg_status=0
"$here/grade.sh" --week > /dev/null 2>&1 || bad_arg_status=$?
check "missing --week value exits 2" [ "$bad_arg_status" = 2 ]
bad_threads_status=0
"$here/grade.sh" --week 1 --submission "$work/broken" --out "$logs/bad-threads" --threads 0 > /dev/null 2>&1 || bad_threads_status=$?
check "non-positive --threads exits 2" [ "$bad_threads_status" = 2 ]

if [ "$errors" -gt 0 ]; then
    tail -n 40 "$logs"/hostile.txt "$logs"/broken.txt
    exit 1
fi
