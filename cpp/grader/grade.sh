#!/usr/bin/env bash
# Grades one week of one submission in a sandbox. See grader/README.md.
#
#   grader/grade.sh --week 17 --submission DIR --out DIR [options]
#
# DIR is the copy of the cpp folder (or of one week folder) of the student.
# The grader builds its own copy of the template (--template). The copy has
# only the task files of the student. The grader runs the tests and the
# benchmarks with bubblewrap: no network, no other processes, a read-only
# system, and no files outside the build folder.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
template=$(cd "$here/.." && pwd)
week="" submission="" out=""
cpus="0-3" threads=4 runs=3 step_timeout=1800
gcc="${TIRA_GCC:-g++}" clang="${TIRA_CLANG:-clang++}"
data="${TIRA_DATA:-}" cache="${TIRA_CACHE:-$HOME/.cache/tira-grader}"
memory="${TIRA_MEMORY:-}"

usage() {
    sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'
    cat <<'EOF'
Options:
  --template DIR   the copy of the cpp folder that the grader uses (default: the folder above this script)
  --cpus LIST      the cores of the job, for taskset (default 0-3)
  --threads N      OMP_NUM_THREADS for the tests and the benchmarks (default 4)
  --runs N         the number of benchmark runs; more than half must reach a goal (default 3)
  --timeout S      the time limit of each step, in seconds (default 1800)
Environment: TIRA_GCC (GCC 16), TIRA_CLANG, TIRA_NVCC (the compiler of CUDA, for weeks
41-48), TIRA_DATA (the data folder, read-only), TIRA_CACHE (the grader keeps doctest.h
here), TIRA_MEMORY (for example 24G: a memory limit with systemd-run, if it is
available), TIRA_SCRATCH (necessary for week 39: a folder on an SSD with 1.5 GB of free
space).
EOF
    exit 2
}

while [ $# -gt 0 ]; do
    case "$1" in
        --week) week=$2; shift 2 ;;
        --submission) submission=$2; shift 2 ;;
        --out) out=$2; shift 2 ;;
        --template) template=$(cd "$2" && pwd); shift 2 ;;
        --cpus) cpus=$2; shift 2 ;;
        --threads) threads=$2; shift 2 ;;
        --runs) runs=$2; shift 2 ;;
        --timeout) step_timeout=$2; shift 2 ;;
        *) usage ;;
    esac
done
[ -n "$week" ] && [ -n "$submission" ] && [ -n "$out" ] || usage
[[ "$week" =~ ^[0-9]+$ ]] && week=$(printf '%02d' "$((10#$week))")  # the folder of week 1 is week01
[[ "$week" =~ ^[0-9]+$ ]] && [ -d "$template/week$week" ] || { echo "no week $week in $template" >&2; exit 2; }
command -v bwrap > /dev/null || { echo "bubblewrap (bwrap) is needed" >&2; exit 2; }
if [ "$(id -u)" = 0 ]; then
    echo "warning: run the grader as an unprivileged user: in the sandbox, root outside is still root" >&2
fi

# The compilers by full paths without ".." and without linked folders: the
# sandbox has only some folders of this computer, and it cannot follow them.
canonical() {
    local p
    p=$(command -v "$1") || return 1
    printf '%s/%s\n' "$(cd "$(dirname "$p")" && pwd -P)" "$(basename "$p")"
}
# Weeks 1-16 have only tests. Weeks 41-48 have their own presets, and they run on a GPU. All other weeks have tests in
# the debug and the tsan build, and benchmarks in the release build.
basics=false gpu=false
[[ "$week" =~ ^[0-9]+$ ]] && [ "$((10#$week))" -le 16 ] && basics=true
[[ "$week" =~ ^4[1-8]$ ]] && gpu=true

gcc=$(canonical "$gcc") || { echo "no GCC: ${TIRA_GCC:-g++}" >&2; exit 2; }
nvcc=""
if $gpu; then
    nvcc=$(canonical "${TIRA_NVCC:-nvcc}" || canonical /usr/local/cuda/bin/nvcc) || { echo "no nvcc: ${TIRA_NVCC:-nvcc}" >&2; exit 2; }
    [ -e /dev/nvidiactl ] || { echo "weeks 41-48 need an NVIDIA GPU, and this computer has none" >&2; exit 2; }
    clang=""
else
    clang=$(canonical "$clang") || { echo "no Clang: ${TIRA_CLANG:-clang++}" >&2; exit 2; }
fi
# CMake and CTest of this computer, by their full paths: the PATH of the sandbox
# has only /usr/bin and /bin, and GitHub's runner image has CMake in /usr/local/bin.
cmake=$(readlink -f "$(command -v cmake)") || { echo "cmake is needed" >&2; exit 2; }
ctest="$(dirname "$cmake")/ctest"
[ -x "$ctest" ] || { echo "no ctest next to $cmake" >&2; exit 2; }
mkdir -p "$out"
out=$(cd "$out" && pwd)
log="$out/grade.log"
: > "$log"

# ---------------------------------------------------------------- Files
#
# The grader takes only these files from the submission: the task files and
# the few other files that the tasks tell students to change. All other files
# (tests, benchmarks, baselines, generators, CMake files, common/) are the
# copies of the grader.
student_files() {
    (cd "$template/week$week" && ls task* 2> /dev/null | grep -v '^tasks\.hpp$') || true  # week 40 has no task files
    case "$week" in
        18) printf '%s\n' heap4.hpp workspace.hpp dijkstra.hpp ;;
        19) printf '%s\n' astar.hpp ;;
        20) printf '%s\n' witness.hpp query.hpp ;;
        29) printf '%s\n' lpm.hpp ;;
        # Week 40: the code in the folder `systems`, also in new files.
        40) (cd "$src" && find systems -type f -regextype posix-extended \
                 -regex 'systems/(my-system\.txt|(store|search|routes|sales|solutions)/[A-Za-z0-9_./-]+\.(cpp|hpp))' | sort) ;;
    esac
}

src="$submission"
[ -d "$submission/week$week" ] && src="$submission/week$week"
[ -d "$src" ] || { echo "no submission folder $src" >&2; exit 2; }
if [ "$week" = 40 ]; then
    [ -d "$src/systems" ] || { echo "week 40: no folder systems in $src" >&2; exit 2; }
    [ -f "$template/week40/systems/CMakeLists.txt" ] || { echo "week 40: put the starting systems into $template/week40/systems" >&2; exit 2; }
fi
if [ "$week" = 39 ]; then  # The /tmp of the sandbox is in memory, but this week measures a disk.
    [ -d "${TIRA_SCRATCH:-}" ] || { echo "week 39: set TIRA_SCRATCH to a folder on an SSD" >&2; exit 2; }
    case "$(stat -f -c %T "$TIRA_SCRATCH")" in tmpfs | ramfs) echo "week 39: $TIRA_SCRATCH is in memory" >&2; exit 2 ;; esac
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/tira-grade.XXXXXX") scratch=""
trap 'rm -rf "$work" ${scratch:+"$scratch"}' EXIT
[ "$week" = 39 ] && scratch=$(mktemp -d "$TIRA_SCRATCH/tira-grade.XXXXXX")
tar -C "$template" --exclude=./build --exclude=./data --exclude=./grader -cf - . | tar -C "$work" -xf -

if [ "$week" = 40 ]; then
    # A student can remove and rename files. Thus a folder of the submission takes the place of the
    # whole folder of the template.
    for d in store search routes sales solutions; do
        [ -d "$src/systems/$d" ] && rm -rf "$work/week40/systems/${d:?}"
    done
fi

taken=() review=()
while read -r f; do
    s="$src/$f"
    [ -e "$s" ] || continue
    if [ -L "$s" ] || [ ! -f "$s" ]; then review+=("$f: not a regular file, not used"); continue; fi
    if [ "$(stat -c %s "$s")" -gt 1048576 ]; then review+=("$f: larger than 1 MB, not used"); continue; fi
    mkdir -p "$(dirname "$work/week$week/$f")"  # week 40 has folders
    cp "$s" "$work/week$week/$f"
    taken+=("$f")
done < <(student_files)

# List the changed files that the grader does not take. Then the student knows why.
ignored=() depth=1
[ "$week" = 40 ] && depth=2  # also systems/CMakeLists.txt and the contracts of the systems
while read -r f; do
    [ -f "$template/week$week/$f" ] || continue
    printf '%s\n' "${taken[@]:-}" | grep -qx "$f" && continue
    cmp -s "$src/$f" "$template/week$week/$f" || ignored+=("$f")
done < <(cd "$src" && find . -maxdepth "$depth" -type f -printf '%P\n')

# List code for a person to examine. This code can read the state of the
# benchmark, the environment or files, or it can run before main(). It is not
# an error by itself. The teacher decides.
for f in "${taken[@]:-}"; do
    [ -n "$f" ] || continue
    cmp -s "$work/week$week/$f" "$template/week$week/$f" && continue  # the student did not change it
    while IFS= read -r line; do review+=("$f:$line"); done < <(
        grep -nE '\b(getenv|secure_getenv|environ|syscall|dlopen|dlsym|ptrace|mmap|fork|vfork|execv[pe]?|system|popen|fopen|open)\s*\(|std::(i|o)?fstream|/proc/|/dev/|tira::(detail|round_seed)|TIRA_SEED|__attribute__\s*\(\(\s*(constructor|destructor)|\basm\b|__asm__|init_priority|#\s*include\s*<(fstream|filesystem|cstdio)>' \
            "$work/week$week/$f" || true)
done

# ---------------------------------------------------------------- Sandbox

doctest_h="$cache/doctest-2.4.12.h"
doctest_sha=94029a7d32da24a56249658147dbd2b33ff0b9ed665295cbbaf19aafff5b0ced
if [ ! -f "$doctest_h" ] || ! echo "$doctest_sha  $doctest_h" | sha256sum -c --quiet - 2> /dev/null; then
    mkdir -p "$cache"
    curl -fsSL -o "$doctest_h.part" https://raw.githubusercontent.com/doctest/doctest/v2.4.12/doctest/doctest.h
    echo "$doctest_sha  $doctest_h.part" | sha256sum -c --quiet -
    mv "$doctest_h.part" "$doctest_h"
fi
for preset in debug tsan release gpu gpu-debug; do  # CMake finds it there, thus it does not download it.
    mkdir -p "$work/build/$preset/_deps/doctest/doctest"
    cp "$doctest_h" "$work/build/$preset/_deps/doctest/doctest/doctest.h"
done

sandbox_args=(--unshare-all --die-with-parent --new-session --cap-drop ALL
    --uid 65534 --gid 65534 --hostname grader
    --ro-bind /usr /usr --ro-bind /etc /etc
    --proc /proc --dev /dev --tmpfs /tmp
    --ro-bind-try /sys/devices/system/cpu /sys/devices/system/cpu    # OMP_PLACES=cores reads the topology.
    --ro-bind-try /sys/devices/system/node /sys/devices/system/node
    --bind "$work" /grade --chdir /grade
    --clearenv --setenv PATH /usr/bin:/bin --setenv HOME /tmp --setenv LANG C.UTF-8
    --setenv OMP_NUM_THREADS "$threads" --setenv OMP_PROC_BIND close --setenv OMP_PLACES cores)
for d in bin sbin lib lib32 lib64; do
    if [ -L "/$d" ]; then sandbox_args+=(--symlink "$(readlink "/$d")" "/$d")
    elif [ -d "/$d" ]; then sandbox_args+=(--ro-bind "/$d" "/$d"); fi
done
mounted=" "
for tool in "$gcc" $clang $nvcc "$cmake"; do  # Mount a tool outside /usr (for example GCC 16 in /opt) read-only, one time.
    prefix=$(dirname "$(dirname "$(readlink -f "$tool")")")
    case "$prefix" in /usr | /usr/*) continue ;; esac
    case "$mounted" in *" $prefix "*) continue ;; esac
    sandbox_args+=(--ro-bind "$prefix" "$prefix")
    mounted+="$prefix "
done
[ -n "$data" ] && [ -d "$data" ] && sandbox_args+=(--ro-bind "$(cd "$data" && pwd)" /grade/data)

# The files of the driver, for the programs that use the GPU.
if $gpu; then
    for d in /dev/nvidia*; do [ -c "$d" ] && sandbox_args+=(--dev-bind "$d" "$d"); done
    sandbox_args+=(--setenv CUDACXX "$nvcc")
fi

# The threads of a service get the cores of the thread that starts them. With these two variables,
# OpenMP binds this thread to one core, and then all workers of the service share it.
[ "$week" = 40 ] && sandbox_args+=(--unsetenv OMP_PROC_BIND --unsetenv OMP_PLACES)

# A new folder on the disk, only for this submission.
[ -n "$scratch" ] && sandbox_args+=(--bind "$scratch" /scratch --setenv TIRA_SCRATCH /scratch)

limit=()
if [ -n "$memory" ] && command -v systemd-run > /dev/null; then
    limit=(systemd-run --user --scope --quiet -p "MemoryMax=$memory" -p MemorySwapMax=0)
fi

# Runs one step in the sandbox, on the cores of the job, with a time limit.
run() {
    local name=$1
    shift
    echo "== $name" >> "$log"
    local status=0
    "${limit[@]}" timeout --kill-after=10 "$step_timeout" taskset -c "$cpus" bwrap "${sandbox_args[@]}" -- "$@" > "$out/$name.txt" 2>&1 || status=$?
    tail -n 20 "$out/$name.txt" >> "$log"
    echo "   exit $status" >> "$log"
    return 0
}

targets=(--target "w${week}_test")
[ -f "$template/week$week/bench.cpp" ] && targets+=(--target "w${week}_bench")
[ "$week" = 40 ] && targets=(--target w40_tests --target w40_bench)  # also the tests of the week that the engine comes from
# check PRESET COMPILER: builds the week in a preset and runs its tests.
check() {
    run "configure-$1" "$cmake" --preset "$1" -DCMAKE_CXX_COMPILER="$2"
    run "build-$1" "$cmake" --build --preset "$1" -j "$threads" "${targets[@]}"
    [ "${3:-tests}" = "build only" ] || run "tests-$1" "$ctest" --preset "$1" -R "^w$week\." --timeout "$step_timeout"
}
if $gpu; then  # Each test of gpu-debug runs in compute-sanitizer. A data race can also show in the fast build.
    check gpu-debug "$gcc"
    check gpu "$gcc"
elif $basics; then  # The release build has the full speed, thus its time limits show if an algorithm is too slow.
    check debug "$gcc"
    check release "$gcc"
else
    check debug "$gcc"
    check tsan "$clang"
    check release "$gcc" "build only"
fi

# The benchmark program does all tasks in one process. If the code of one task stops this process, the
# other tasks have no result, and this is not their fault. Thus each task without a line runs again, alone.
bench="./build/release/week$week/w${week}_bench"
$gpu && bench="./build/gpu/week$week/w${week}_bench"
bench_tasks=""
if [ -f "$template/week$week/bench.cpp" ]; then
    bench_tasks=$(grep -oE '\{"task[0-9]+"' "$template/week$week/bench.cpp" | tr -d '{"' | sort -u -V | tr '\n' ' ') || true
else
    runs=0
fi
for r in $(seq 1 "$runs"); do
    run "bench-$r" env TIRA_SEED=random "$bench"
    for t in $bench_tasks; do
        grep -qE "^$t\b" "$out/bench-$r.txt" || run "bench-$r-$t" env TIRA_SEED=random "$bench" "$t"
    done
done

# ---------------------------------------------------------------- Summary

python3 - "$out" "$week" "$runs" "$bench_tasks" <<'EOF' > "$out/summary.txt"
import re, sys
out, week, runs, bench_tasks = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4].split()

def read(name):
    try:
        return open(f"{out}/{name}.txt", errors="replace").read()
    except FileNotFoundError:
        return ""

def ctest(name):
    status = {}
    for m in re.finditer(r"Test +#\d+: w\d+\.(\w+)(\.races)? \.+\s*(\*{3})?(\w+)", read(name)):
        result = "pass" if m.group(4) == "Passed" else m.group(4).lower()
        if m.group(2) and result != "pass":  # weeks 41-48: the second run, which looks for data races
            result = "races"
        if status.get(m.group(1), "pass") == "pass":  # both runs must pass
            status[m.group(1)] = result
    return status

gpu = 41 <= int(week) <= 48
first, second = ("gpu-debug", "gpu") if gpu else ("debug", "tsan")
debug, tsan = ctest(f"tests-{first}"), ctest(f"tests-{second}")

if int(week) <= 16:  # Parts I and II: only tests. The time limits of the release build show slow algorithms.
    release = ctest("tests-release")
    print(f"week {int(week)}\n")
    print(f"{'task':<8}{'debug tests':<14}{'release tests':<16}result")
    points = 0
    for t in sorted(set(debug) | set(release), key=lambda t: (len(t), t)):
        d, r = debug.get(t, "-"), release.get(t, "-")
        points += (ok := d == "pass" and r == "pass")
        print(f"{t:<8}{d:<14}{r:<16}{'PASS' if ok else 'FAIL'}")
    print(f"\npoints: {points}")
    sys.exit()

speed = {}  # task -> list of run results: True (goal reached), False, or None (no goal).
silent = {}  # task -> the number of runs that gave no result, also when the task ran alone.
for r in range(1, runs + 1):
    seen = {}
    text = "\n".join([read(f"bench-{r}")] + [read(f"bench-{r}-{t}") for t in bench_tasks])
    for line in text.splitlines():
        m = re.match(r"(task\d+)\b", line)
        if not m:
            continue
        t, line = m.group(1), line.rstrip()
        if "no goal" in line:
            ok = None
        elif line.endswith(" ok"):
            ok = True
        else:  # BELOW GOAL, WRONG, SKIPPED, NOT GRADED or not measured.
            ok = False
        if ok is not None or t not in seen:
            seen[t] = ok if seen.get(t, True) is not False else False
    for t in bench_tasks:
        if t not in seen:
            seen[t], silent[t] = False, silent.get(t, 0) + 1
    for t, ok in seen.items():
        speed.setdefault(t, []).append(ok)

if week == "40":  # The capstone: one goal with 3 points, and 1 point if all tests pass. A person gives the other 4.
    print(f"week 40: {runs} benchmark runs with new inputs (TIRA_SEED=random)\n")
    names = sorted(set(debug) | set(tsan))
    print(f"{'tests':<12}{'debug':<10}tsan")
    for t in names:
        print(f"{t:<12}{debug.get(t, '-'):<10}{tsan.get(t, '-')}")
    correct = bool(names) and all(debug.get(t) == "pass" and tsan.get(t) == "pass" for t in names)
    reached = sum(x is True for x in speed.get("task2", []))
    fast = reached * 2 > runs
    print(f"\nthe goal is reached:  {reached}/{runs} runs  {'3 points' if correct and fast else '0 points, because a test fails' if fast else '0 points'}")
    print(f"it stays correct:     {'1 point' if correct else '0 points'}")
    print("the profile (2 points) and the report (2 points): a person reads them")
    print(f"\npoints: {(3 if correct and fast else 0) + correct} of 4")
    sys.exit()

tasks = sorted(set(debug) | set(tsan) | set(speed), key=lambda t: (len(t), t))
print(f"week {week}: {runs} benchmark runs with new inputs (TIRA_SEED=random)\n")
print(f"{'task':<8}{first + ' tests':<17}{second + ' tests':<14}{'speed goal':<16}result")
points = 0
for t in tasks:
    d, s = debug.get(t, "-"), tsan.get(t, "-")
    goal = speed.get(t, [])
    graded = [x for x in goal if x is not None]
    if not graded:
        g, g_ok = "none", True
    else:
        n = sum(graded)
        g, g_ok = f"{n}/{len(graded)} runs", n * 2 > runs
    ok = d == "pass" and s in ("pass", "-") and g_ok
    points += ok and t.startswith("task")
    print(f"{t:<8}{d:<17}{s:<14}{g:<16}{'PASS' if ok else 'FAIL'}")
print(f"\npoints: {points}")
for t, n in silent.items():
    print(f"{t}: the benchmark stopped without a result in {n} of {runs} runs (a crash, or the time limit)")
EOF

{
    echo
    echo "files taken from the submission: ${taken[*]:-none}"
    [ ${#ignored[@]} -gt 0 ] && printf 'changed, but the grader uses its own copy: %s\n' "${ignored[*]}"
    if [ ${#review[@]} -gt 0 ]; then
        echo "for a person to review (not an error by itself):"
        printf '  %s\n' "${review[@]}"
    fi
} >> "$out/summary.txt"
cat "$out/summary.txt"
