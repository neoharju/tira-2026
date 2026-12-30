#!/usr/bin/env bash
# Grades one week of one submission in a sandbox. See grader/README.md.
#
#   grader/grade.sh --week 17 --submission DIR --out DIR [options]
#
# DIR is the copy of the cpp folder (or of one week folder) of the student.
# The grader builds its own copy of the template (--template). The copy has
# only the task files of the student. The grader builds everything first. Then
# it runs the tests and the benchmarks with bubblewrap: no network, no other
# processes, limits for the memory and the processes, and all files read-only.
#
# Exit status: 0 if all tasks pass, 1 if a task fails, and 2 if there is no
# complete result: a wrong option, a missing tool, or a build that does not
# work (for example, because the submission does not compile).
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
template=$(cd "$here/.." && pwd)
week="" submission="" out=""
cpus="0-3" threads=4 runs=3 step_timeout=1800
gcc="${TIRA_GCC:-g++}" clang="${TIRA_CLANG:-clang++}"
data="${TIRA_DATA:-}" cache="${TIRA_CACHE:-$HOME/.cache/tira-grader}"
memory="${TIRA_MEMORY:-75%}"

# The limits of one step. No program of the course needs more.
max_tasks=512           # processes and threads
max_file=$((4 << 30))   # bytes in one file, also in an object file of the compiler
max_tmp=$((4 << 30))    # bytes in /tmp. This folder is in memory
max_shm=$((1 << 30))    # bytes in /dev/shm
max_log=$((16 << 20))   # bytes of output
max_disk=8192           # MB in the folder on the disk that the step can write to (the build folder, or the disk of week 39)

usage() {
    sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
    cat <<'EOF'
Options:
  --template DIR   the copy of the cpp folder that the grader uses (default: the folder above this script)
  --cpus LIST      the cores of the job, for taskset (default 0-3)
  --threads N      OMP_NUM_THREADS for the tests and the benchmarks (default 4)
  --runs N         the number of benchmark runs; more than half must reach a goal (default 3)
  --timeout S      the time limit of each step, in seconds (default 1800)
Environment: TIRA_GCC (GCC 16), TIRA_CLANG, TIRA_NVCC (the compiler of CUDA, for weeks
41-49), TIRA_DATA (the data folder, read-only), TIRA_CACHE (the grader keeps doctest.h
here), TIRA_MEMORY (the memory limit of a step, for example 24G; default: 75% of the memory
of the computer; none: no limit), TIRA_SCRATCH (necessary for week 39: a folder on an SSD
with 1.5 GB of free space).
EOF
    exit 2
}

while [ $# -gt 0 ]; do
    case "$1" in
        --week) [ $# -ge 2 ] || usage; week=$2; shift 2 ;;
        --submission) [ $# -ge 2 ] || usage; submission=$2; shift 2 ;;
        --out) [ $# -ge 2 ] || usage; out=$2; shift 2 ;;
        --template) [ $# -ge 2 ] || usage; [ -d "$2" ] || { echo "no template folder $2" >&2; exit 2; }; template=$(cd "$2" && pwd); shift 2 ;;
        --cpus) [ $# -ge 2 ] || usage; cpus=$2; shift 2 ;;
        --threads) [ $# -ge 2 ] || usage; threads=$2; shift 2 ;;
        --runs) [ $# -ge 2 ] || usage; runs=$2; shift 2 ;;
        --timeout) [ $# -ge 2 ] || usage; step_timeout=$2; shift 2 ;;
        *) usage ;;
    esac
done
[ -n "$week" ] && [ -n "$submission" ] && [ -n "$out" ] || usage
[[ "$threads" =~ ^[1-9][0-9]*$ ]] || { echo "--threads must be a positive integer: $threads" >&2; exit 2; }
[[ "$runs" =~ ^[1-9][0-9]*$ ]] || { echo "--runs must be a positive integer: $runs" >&2; exit 2; }
[[ "$step_timeout" =~ ^[1-9][0-9]*$ ]] || { echo "--timeout must be a positive integer: $step_timeout" >&2; exit 2; }
[[ "$cpus" =~ ^[0-9]+([-,][0-9]+)*$ ]] || { echo "--cpus must be a valid CPU list (for example 0-3): $cpus" >&2; exit 2; }
[[ "$week" =~ ^[0-9]+$ ]] && week=$(printf '%02d' "$((10#$week))")  # the folder of week 1 is week01
[[ "$week" =~ ^[0-9]+$ ]] && [ -d "$template/week$week" ] || { echo "no week $week in $template" >&2; exit 2; }
command -v bwrap > /dev/null || { echo "bubblewrap (bwrap) is needed" >&2; exit 2; }
if [ "$(id -u)" = 0 ]; then
    # In the sandbox, the user `nobody` is the user who starts this script. If this is root, a program of a student
    # can read each file that the sandbox shows, for example /etc/shadow.
    echo "do not run the grader as root: use a service account without rights (see grader/README.md)" >&2
    exit 2
fi

# The compilers by full paths without ".." and without linked folders: the
# sandbox has only some folders of this computer, and it cannot follow them.
canonical() {
    local p
    p=$(command -v "$1") || return 1
    printf '%s/%s\n' "$(cd "$(dirname "$p")" && pwd -P)" "$(basename "$p")"
}
# Weeks 1-16 have only tests. Weeks 41-48 run on a GPU, and week 49 has CPU tasks and one GPU task (task 5).
# All other weeks have tests in the debug and the tsan build, and benchmarks in the release build.
basics=false gpu=false hybrid=false has_gpu=false
[[ "$week" =~ ^[0-9]+$ ]] && [ "$((10#$week))" -le 16 ] && basics=true
[[ "$week" =~ ^4[1-8]$ ]] && gpu=true
[ "$week" = 49 ] && hybrid=true

gcc=$(canonical "$gcc") || { echo "no GCC: ${TIRA_GCC:-g++}" >&2; exit 2; }
nvcc=""
if $gpu; then
    nvcc=$(canonical "${TIRA_NVCC:-nvcc}" || canonical /usr/local/cuda/bin/nvcc) || { echo "no nvcc: ${TIRA_NVCC:-nvcc}" >&2; exit 2; }
    [ -e /dev/nvidiactl ] || { echo "weeks 41-48 need an NVIDIA GPU, and this computer has none" >&2; exit 2; }
    clang=""
    has_gpu=true
else
    clang=$(canonical "$clang") || { echo "no Clang: ${TIRA_CLANG:-clang++}" >&2; exit 2; }
    if $hybrid && [ -e /dev/nvidiactl ] && nvcc=$(canonical "${TIRA_NVCC:-nvcc}" || canonical /usr/local/cuda/bin/nvcc); then
        has_gpu=true
    fi
fi
# CMake and CTest of this computer, by their full paths: the PATH of the sandbox
# has only /usr/bin and /bin, and GitHub's runner image has CMake in /usr/local/bin.
cmake=$(readlink -f "$(command -v cmake)") || { echo "cmake is needed" >&2; exit 2; }
ctest="$(dirname "$cmake")/ctest"
[ -x "$ctest" ] || { echo "no ctest next to $cmake" >&2; exit 2; }

# Each step gets its own cgroup with a limit for the memory and for the number of processes. With systemd, this needs
# no root. (`ulimit -v` is not possible: AddressSanitizer and ThreadSanitizer reserve terabytes of addresses.)
limit=(choom -n 1000 --)  # If the computer has no free memory, the kernel stops this program first.
if [ "$memory" != none ]; then
    export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"  # A service account has no login that sets it.
    limit=(systemd-run --user --scope --quiet -p "MemoryMax=$memory" -p MemorySwapMax=0 -p "TasksMax=$max_tasks" "${limit[@]}")
    # systemd gives no error if the account has no right to set a limit. Thus look at the limits of a real step.
    # shellcheck disable=SC2016  # the shell in the cgroup expands this
    real=$("${limit[@]}" sh -c 'd=/sys/fs/cgroup$(cut -d: -f3- /proc/self/cgroup); cat "$d/memory.max" "$d/pids.max"' 2> /dev/null | tr '\n' ' ') || real=""
    if ! [[ "$real" =~ ^[0-9]+\ [0-9]+\ $ ]]; then
        echo "no limits for the memory and the processes: systemd-run --user does not work for this account." >&2
        echo "grader/README.md tells how to allow it. TIRA_MEMORY=none grades without a memory limit." >&2
        exit 2
    fi
fi
mkdir -p "$out"
out=$(cd "$out" && pwd)
log="$out/grade.log"
: > "$log"
rm -f "$out"/{configure,build,train,list,tests,bench}-*.txt "$out"/{sandbox,results,bench-results,summary}.txt  # the files of an earlier run

# ---------------------------------------------------------------- Files
#
# The grader takes only these files from the submission: the task files and
# the few other files that the tasks tell students to change. All other files
# (tests, benchmarks, baselines, generators, CMake files, common/) are the
# copies of the grader.
student_files() {
    find "$template/week$week" -maxdepth 1 -name 'task*' ! -name tasks.hpp -printf '%f\n' | sort -V  # week 40 has no task files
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
trap 'chmod -R u+rwX "$work" ${scratch:+"$scratch"} 2>/dev/null || true; rm -rf "$work" ${scratch:+"$scratch"}' EXIT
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
# benchmark, the environment or files, it can stop the program, or it can run
# before main(). It is not an error by itself. The teacher decides. The list
# only helps: a program can hide what it does. The sandbox protects the
# computer, and the new inputs of each round protect the goals.
functions='getenv|secure_getenv|syscall|dlopen|dlsym|ptrace|mmap(64)?|fork|vfork|clone|exec(v|ve|vp|vpe|l|lp|le)|posix_spawnp?|system|popen|kill|raise|_exit|_Exit|quick_exit|exit|(open|openat|creat|fopen|freopen)(64)?'
headers='fstream|filesystem|cstdio|csignal|(stdio|unistd|fcntl|spawn|dlfcn|signal)\.h|sys/[a-z/_]+\.h|bits/stdc\+\+\.h'
suspicious="\\b($functions)\\s*\\(|\\b(basic_)?([io]?fstream|filebuf)\\b|\\benviron\\b|/proc/|/dev/|tira::(detail|round_seed)|TIRA_SEED"
suspicious+="|\\b(constructor|destructor)\\b|init_priority|\\b(asm|__asm|__asm__)\\b|#\\s*embed|#\\s*include\\s*[<\"]($headers)[>\"]"
changed=()
for f in "${taken[@]:-}"; do
    [ -n "$f" ] || continue
    cmp -s "$work/week$week/$f" "$template/week$week/$f" && continue  # the student did not change it
    changed+=("$f")
    while IFS= read -r line; do
        [ -f "$template/week$week/$f" ] && grep -qxF -- "${line#*:}" "$template/week$week/$f" && continue  # a line of the template
        review+=("$f:$line")
    done < <(grep -nE "$suspicious" "$work/week$week/$f" || true)
done

# ---------------------------------------------------------------- Sandbox

doctest_h="$cache/doctest-2.4.12.h"
doctest_sha=94029a7d32da24a56249658147dbd2b33ff0b9ed665295cbbaf19aafff5b0ced
if [ ! -f "$doctest_h" ] || ! echo "$doctest_sha  $doctest_h" | sha256sum -c --quiet - 2> /dev/null; then
    mkdir -p "$cache"
    doctest_tmp=$(mktemp "$cache/doctest.XXXXXX")
    if ! curl -fsSL --proto '=https' --tlsv1.2 -o "$doctest_tmp" https://raw.githubusercontent.com/doctest/doctest/v2.4.12/doctest/doctest.h ||
       ! echo "$doctest_sha  $doctest_tmp" | sha256sum -c --quiet -; then
        rm -f "$doctest_tmp"
        echo "failed to download or verify doctest.h" >&2
        exit 2
    fi
    mv -f "$doctest_tmp" "$doctest_h"
fi
for preset in debug tsan release gpu gpu-debug; do  # CMake finds it there, thus it does not download it.
    mkdir -p "$work/build/$preset/_deps/doctest/doctest"
    cp "$doctest_h" "$work/build/$preset/_deps/doctest/doctest/doctest.h"
done

mkdir -p "$work/data"  # the place for TIRA_DATA
sandbox_args=(--unshare-all --die-with-parent --new-session --cap-drop ALL
    --uid 65534 --gid 65534 --hostname grader
    --ro-bind /usr /usr --ro-bind /etc /etc
    --proc /proc --dev /dev --size "$max_shm" --tmpfs /dev/shm --size "$max_tmp" --tmpfs /tmp
    --ro-bind-try /sys/devices/system/cpu /sys/devices/system/cpu    # OMP_PLACES=cores reads the topology.
    --ro-bind-try /sys/devices/system/node /sys/devices/system/node
    --ro-bind "$work" /grade --chdir /grade
    --clearenv --setenv PATH /usr/bin:/bin --setenv HOME /tmp --setenv LANG C.UTF-8
    --setenv OMP_NUM_THREADS "$threads" --setenv OMP_PROC_BIND close --setenv OMP_PLACES cores)
for d in bin sbin lib lib32 lib64; do
    if [ -L "/$d" ]; then sandbox_args+=(--symlink "$(readlink "/$d")" "/$d")
    elif [ -d "/$d" ]; then sandbox_args+=(--ro-bind "/$d" "/$d"); fi
done

tools=("$gcc" "$cmake")
[ -n "$clang" ] && tools+=("$clang")
[ -n "$nvcc" ] && tools+=("$nvcc")
mounted=" "
mount_prefix() {
    local path=$1 prefix
    prefix=$(dirname "$(dirname "$path")")
    case "$prefix" in /usr | /usr/*) return 0 ;; esac
    if [ "$prefix" = / ] || [ "$prefix" = /home ] || [ "$prefix" = /root ] || [ "$prefix" = /tmp ] || [ "$prefix" = "${HOME:-}" ]; then
        echo "refusing to mount $prefix into the sandbox (from $path): install the tool in its own folder, such as /opt/gcc16" >&2
        exit 2
    fi
    case "$mounted" in *" $prefix "*) return 0 ;; esac
    sandbox_args+=(--ro-bind "$prefix" "$prefix")
    mounted+="$prefix "
}
for tool in "${tools[@]}"; do  # Mount both wrapper and resolved tool prefixes outside /usr read-only, once each.
    mount_prefix "$tool"
    resolved=$(readlink -f "$tool")
    [ "$resolved" = "$tool" ] || mount_prefix "$resolved"
done
[ -n "$data" ] && [ -d "$data" ] && sandbox_args+=(--ro-bind "$(cd "$data" && pwd)" /grade/data)

# The files of the driver, for the programs that use the GPU.
if $has_gpu; then
    for d in /dev/nvidia*; do [ -c "$d" ] && sandbox_args+=(--dev-bind "$d" "$d"); done
    sandbox_args+=(--setenv CUDACXX "$nvcc")
fi
sandbox_args+=(--remount-ro /dev)  # Without this, /dev is a second folder in memory, and it has no limit.

# The threads of a service get the cores of the thread that starts them. With these two variables,
# OpenMP binds this thread to one core, and then all workers of the service share it.
[ "$week" = 40 ] && sandbox_args+=(--unsetenv OMP_PROC_BIND --unsetenv OMP_PLACES)

# Stops the process PID if FOLDER becomes too large.
watch_disk() {
    local size sleep_pid=""
    trap '[ -z "$sleep_pid" ] || kill "$sleep_pid" 2> /dev/null || true; exit 0' TERM INT
    while :; do
        sleep 2 &
        sleep_pid=$!
        wait "$sleep_pid" 2> /dev/null || return
        size=$(du -s --block-size=1M "$2" 2> /dev/null | cut -f1) || true
        [ "${size:-0}" -le "$max_disk" ] || { kill -TERM "$1" 2> /dev/null; return; }
    done
}

# run NAME PRESET COMMAND...: runs one step in the sandbox, on the cores of the job, with all limits.
#
# A step of the build has a PRESET, and it can write only to the build folder of this preset.
# A "rw:<relpath>" PRESET mounts /grade read-only and binds only /grade/<relpath> read-write
# (used to isolate Week 33 PGO training runs so student code cannot modify build/release).
# All other steps ("") run the code of the student with every file read-only.
run() {
    local name=$1 preset=$2 folder=$scratch status=0 mounts=() p rel
    shift 2
    if [[ "$preset" == rw:* ]]; then
        rel=${preset#rw:}
        folder="$work/$rel"
        mounts=(--bind "$folder" "/grade/$rel")
    elif [ -n "$preset" ]; then
        folder="$work/build/$preset"
        mounts=(--bind "$folder" "/grade/build/$preset")
    else
        for p in "${built[@]}"; do mounts+=(--size "$max_log" --tmpfs "/grade/build/$p/Testing"); done
        [ -z "$scratch" ] || mounts+=(--bind "$scratch" /scratch --setenv TIRA_SCRATCH /scratch)
    fi
    echo "== $name" >> "$log"
    {
        "${limit[@]}" timeout --kill-after=10 "$step_timeout" taskset -c "$cpus" bwrap "${sandbox_args[@]}" "${mounts[@]}" -- \
            prlimit --nproc="$max_tasks" --fsize="$max_file" --core=0 -- "$@" &
        step=$! watcher=""
        if [ -n "$folder" ]; then watch_disk "$step" "$folder" > /dev/null 2>&1 & watcher=$!; fi
        wait "$step" || status=$?
        [ -z "$watcher" ] || kill "$watcher" 2> /dev/null || true
        exit "$status"
    } 2>&1 | head -c "$max_log" > "$out/$name.txt" || status=$?
    tail -n 20 "$out/$name.txt" >> "$log"
    echo "   exit $status" >> "$log"
    return "$status"
}

# ---------------------------------------------------------------- Build
#
# The grader builds all presets before it runs the first program of the student.

targets=(--target "w${week}_test")
[ -f "$template/week$week/bench.cpp" ] && targets+=(--target "w${week}_bench")
[ "$week" = 40 ] && targets=(--target w40_tests --target w40_bench)  # also the tests of the week that the engine comes from

if $gpu; then  # Each test of gpu-debug runs in compute-sanitizer. A data race can also show in the fast build.
    presets=(gpu-debug gpu) tested=(gpu-debug gpu) fast=gpu
elif $hybrid && $has_gpu; then  # Week 49: CPU tasks plus task 5 on the GPU.
    presets=(debug tsan release gpu-debug gpu) tested=(debug tsan gpu-debug gpu) fast=release
elif $basics; then  # The release build has the full speed, thus its time limits show if an algorithm is too slow.
    presets=(debug release) tested=(debug release) fast=release
else
    presets=(debug tsan release) tested=(debug tsan) fast=release
fi

built=() broken=()
# A first step without the code of the student. If it does not work, the reason is this computer.
if ! run sandbox "" sh -c ': & wait'; then
    cat "$out/sandbox.txt" >&2
    echo "the sandbox does not work on this computer: see grader/README.md" >&2
    exit 2
fi
for preset in "${presets[@]}"; do
    compiler=$gcc
    [ "$preset" = tsan ] && compiler=$clang
    mkdir -p "$work/build/$preset/Testing"
    if [ "$week" = 33 ] && [ "$preset" = release ]; then
        # Week 33 PGO isolation: (a) build the training binaries without running student code,
        # (b) run each w33_train_* with /grade RO and only build/release/week33/profile/<v> RW,
        # (c) disarm w33_train_* with a fail-closed stub, stamp profile/<v>.stamp newer than it,
        #     and build w33_test/w33_bench (Unix Makefiles honors the stamp and never runs student code RW).
        w33_ok=false
        if run "configure-$preset" "$preset" "$cmake" --preset "$preset" -G "Unix Makefiles" -DCMAKE_CXX_COMPILER="$compiler" &&
           run "build-$preset-train" "$preset" "$cmake" --build --preset "$preset" -j "$threads" --target w33_train_vm_pgo --target w33_train_vm_lto_pgo; then
            w33_ok=true
            for v in vm_pgo vm_lto_pgo; do
                prof_rel="build/$preset/week33/profile/$v"
                train_bin="$work/build/$preset/week33/w33_train_$v"
                stamp="$work/build/$preset/week33/profile/$v.stamp"
                rm -rf "$work/$prof_rel" "$stamp"
                mkdir -p "$work/$prof_rel"
                if ! run "train-$preset-$v" "rw:$prof_rel" "./build/$preset/week33/w33_train_$v"; then
                    w33_ok=false
                    break
                fi
                chmod -R u+rwX "$work/$prof_rel" 2>/dev/null || true
                if ! bad_prof=$(find "$work/$prof_rel" -mindepth 1 ! \( -maxdepth 1 -type f -name '*.gcda' \) -print -quit); then
                    echo "week 33 training profile inspection failed in profile/$v" >> "$log"
                    w33_ok=false
                    break
                fi
                if [ -n "$bad_prof" ]; then
                    echo "week 33 training created unexpected profile entry in profile/$v: $bad_prof" >> "$log"
                    w33_ok=false
                    break
                fi
                # Disarm the student training binary before Step C so build-release can never execute student code RW.
                printf '#!/bin/sh\necho "error: unexpected w33_train_%s execution during build-release" >&2\nexit 1\n' "$v" > "$train_bin"
                chmod 755 "$train_bin"
                touch "$stamp"
                if [ ! "$stamp" -nt "$train_bin" ]; then
                    sleep 0.05
                    touch "$stamp"
                fi
            done
        fi
        if $w33_ok &&
           run "build-$preset" "$preset" "$cmake" --build --preset "$preset" -j "$threads" "${targets[@]}" &&
           run "list-$preset" "$preset" "$ctest" --preset "$preset" -N -R "^w$week\."; then
            built+=("$preset")
        else
            broken+=("$preset")
        fi
    else
        # The list has the names of the tests before a program of the student can print something.
        if run "configure-$preset" "$preset" "$cmake" --preset "$preset" -DCMAKE_CXX_COMPILER="$compiler" &&
            run "build-$preset" "$preset" "$cmake" --build --preset "$preset" -j "$threads" "${targets[@]}" &&
            run "list-$preset" "$preset" "$ctest" --preset "$preset" -N -R "^w$week\."; then
            built+=("$preset")
        else
            broken+=("$preset")
        fi
    fi
done
is_built() { [[ " ${built[*]:-} " == *" $1 "* ]]; }

# The object files show which functions of the system the changed files really call, also if a macro or a template hides
# their names in the source, and if a part of a file runs before main().
nm=$("$gcc" -print-prog-name=nm) readelf=$("$gcc" -print-prog-name=readelf)
scan_presets=("$fast")
$hybrid && $has_gpu && scan_presets+=(gpu)
changed_hpp=false
for scan_preset in "${scan_presets[@]}"; do
    is_built "$scan_preset" || continue
    for f in "${changed[@]:-}"; do
        case "$f" in
            *.hpp) changed_hpp=true; continue ;;
            *.cpp | *.cu) ;;
            *) continue ;;
        esac
        while IFS= read -r object; do
            calls=$("$nm" --undefined-only --demangle "$object" | sed -E 's/^ +[A-Za-z] //' |
                grep -E "^(($functions|write)$|std::(__cxx11::)?basic_(filebuf|[io]?fstream)|std::filesystem::)" | sed -E 's/[(<].*//' | sort -u | paste -sd ' ') || true
            [ -z "$calls" ] || review+=("$f: the compiled code uses $calls")
            sections=$("$readelf" --sections --wide "$object") || true
            [[ "$sections" =~ \.(init_array|ctors) ]] && review+=("$f: a part of this code runs before main()")
        done < <(find "$work/build/$scan_preset/week$week" -name "$(basename "$f").o")
    done
    if $changed_hpp; then
        # Header-only tasks are instantiated in test.cpp / bench.cpp: check their objects for process/file syscalls.
        hostile='syscall|dlopen|dlsym|ptrace|fork|vfork|clone|exec(v|ve|vp|vpe|l|lp|le)|posix_spawnp?|system|popen|kill|raise|_exit|_Exit|quick_exit|(openat|creat|fopen|freopen)(64)?'
        while IFS= read -r object; do
            calls=$("$nm" --undefined-only --demangle "$object" | sed -E 's/^ +[A-Za-z] //' |
                grep -E "^($hostile)$" | sed -E 's/[(<].*//' | sort -u | paste -sd ' ') || true
            [ -z "$calls" ] || review+=("$(basename "$object"): the compiled code uses $calls")
        done < <(find "$work/build/$scan_preset/week$week" \( -name 'test*.cpp.o' -o -name 'bench*.cpp.o' \))
    fi
done

# ---------------------------------------------------------------- Tests and benchmarks

# Each test runs in its own sandbox, and the exit status is its result. The printed text is only for people, because a
# program can print anything, also the lines of CTest. And a program that never ends or that stops CTest costs only its own test.
: > "$out/results.txt"
for preset in "${tested[@]}"; do
    is_built "$preset" || continue
    mapfile -t tests < <(sed -nE 's/^ *Test +#[0-9]+: (w[0-9]+\.[A-Za-z0-9_.]+).*/\1/p' "$out/list-$preset.txt")
    for t in "${tests[@]}"; do
        name="tests-$preset-${t#*.}" status=0
        run "$name" "" "$ctest" --preset "$preset" -R "^${t//./\\.}\$" --no-tests=error --timeout "$step_timeout" || status=$?
        echo "$preset ${t#*.} $status" >> "$out/results.txt"
    done
done

# Each benchmark task runs in its own sandbox (except week 40, which benchmarks one whole service).
# Its exit status must be 0, so a task cannot print fake results for other tasks or crash after printing "ok".
bench="./build/$fast/week$week/w${week}_bench"
bench_tasks="" gpu_bench_tasks=""
if [ -f "$template/week$week/bench.cpp" ]; then
    bench_tasks=$(grep -oE '\{"task[0-9]+"' "$template/week$week/bench.cpp" | tr -d '{"' | sort -u -V | tr '\n' ' ') || true
else
    runs=0
fi
if $hybrid && $has_gpu && [ -f "$template/week$week/bench_gpu.cpp" ]; then
    gpu_bench_tasks=$(grep -oE '\{"task[0-9]+"' "$template/week$week/bench_gpu.cpp" | tr -d '{"' | sort -u -V | tr '\n' ' ') || true
fi
: > "$out/bench-results.txt"
if is_built "$fast"; then
    for r in $(seq 1 "$runs"); do
        if [ "$week" = 40 ]; then
            status=0
            run "bench-$r" "" env TIRA_SEED=random "$bench" || status=$?
            echo "$r task2 $status" >> "$out/bench-results.txt"
        else
            for t in $bench_tasks; do
                status=0
                run "bench-$r-$t" "" env TIRA_SEED=random "$bench" "$t" || status=$?
                echo "$r $t $status" >> "$out/bench-results.txt"
            done
        fi
    done
fi
if $hybrid && $has_gpu && is_built gpu; then
    for r in $(seq 1 "$runs"); do
        for t in $gpu_bench_tasks; do
            status=0
            run "bench-$r-$t" "" env TIRA_SEED=random "./build/gpu/week$week/w${week}_bench" "$t" || status=$?
            echo "$r $t $status" >> "$out/bench-results.txt"
        done
    done
fi

# ---------------------------------------------------------------- Summary

# The names of the tasks are in the tests of the grader. So the table has all of them, also if nothing compiles.
tasks=$(grep -ohsE 'TEST_CASE\("task[0-9]+' "$template/week$week"/test*.cpp | grep -oE 'task[0-9]+' | sort -u -V | tr '\n' ' ') || true
all_bench_tasks=$(printf '%s %s\n' "$bench_tasks" "$gpu_bench_tasks" | tr ' ' '\n' | grep -v '^$' | sort -u -V | tr '\n' ' ') || true
verdict=0
python3 - "$out" "$week" "$runs" "$all_bench_tasks" "$tasks" "$fast" "${broken[*]:-}" "$has_gpu" <<'EOF' > "$out/summary.txt" || verdict=$?
import re, sys
out, week, runs, bench_tasks = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4].split()
all_tasks, fast, broken, has_gpu = sys.argv[5].split(), sys.argv[6], sys.argv[7].split(), sys.argv[8] == "true"
PASSED, FAILED = 0, 10  # the exit status of this program; an error in it gives 1

def read(name):
    try:
        return open(f"{out}/{name}.txt", errors="replace").read()
    except FileNotFoundError:
        return ""

def ctest(preset):
    """The results of the tests of one preset. The exit status decides, and the text only tells the reason."""
    if preset in broken:
        return dict.fromkeys(all_tasks, "no build")
    status = {}
    for line in read("results").splitlines():
        if not line.strip():
            continue
        where, test, code = line.split()
        if where != preset:
            continue
        task, _, suffix = test.partition(".")  # weeks 41-49: extra compute-sanitizer runs (.races, .sync, .init)
        if code == "0":
            result = "pass"
        elif "***Timeout" in read(f"tests-{preset}-{test}"):
            result = "timeout"
        elif suffix == "races":
            result = "races"
        elif suffix == "sync":
            result = "sync"
        elif suffix == "init":
            result = "init"
        else:
            result = "failed"
        if status.get(task, "pass") == "pass":  # all runs for a task must pass
            status[task] = result
    return status

gpu = 41 <= int(week) <= 48
hybrid = week == "49"
first, second = ("gpu-debug", "gpu") if gpu else ("debug", "tsan")
debug, tsan = ctest(first), ctest(second)
if hybrid:
    if has_gpu:
        gd, gr = ctest("gpu-debug"), ctest("gpu")
        for t, v in gd.items():
            debug[t] = v
        for t, v in gr.items():
            tsan[t] = v
    else:
        debug.setdefault("task5", "no gpu")
        tsan.setdefault("task5", "no gpu")

if int(week) <= 16:  # Parts I and II: only tests. The time limits of the release build show slow algorithms.
    release = ctest("release")
    print(f"week {int(week)}\n")
    print(f"{'task':<8}{'debug tests':<14}{'release tests':<16}result")
    points = 0
    rows = sorted(set(debug) | set(release), key=lambda t: (len(t), t))
    for t in rows:
        d, r = debug.get(t, "-"), release.get(t, "-")
        points += (ok := d == "pass" and r == "pass")
        print(f"{t:<8}{d:<14}{r:<16}{'PASS' if ok else 'FAIL'}")
    print(f"\npoints: {points}")
    sys.exit(PASSED if points and points == len(rows) else FAILED)

bench_exit = {}
for line in read("bench-results").splitlines():
    if not line.strip():
        continue
    r_str, t, code = line.split()
    bench_exit[(int(r_str), t)] = int(code)

speed = {}  # task -> list of run results: True (goal reached), False, or None (no goal).
silent = {}  # task -> the number of runs that gave no result, also when the task ran alone.
if fast in broken:
    speed, runs = {t: ["no build"] for t in bench_tasks}, 0
for r in range(1, runs + 1):
    for t in bench_tasks:
        if hybrid and t == "task5" and not has_gpu:
            speed.setdefault(t, []).append("no gpu")
            continue
        if hybrid and t == "task5" and "gpu" in broken:
            speed.setdefault(t, []).append("no build")
            continue
        code = bench_exit.get((r, t))
        text = read(f"bench-{r}") if week == "40" else read(f"bench-{r}-{t}")
        found = None
        for line in text.splitlines():
            m = re.match(r"(task\d+)\b", line)
            if not m or m.group(1) != t:
                continue
            line = line.rstrip()
            if "no goal" in line:
                ok = None
            elif line.endswith(" ok") and code == 0:
                ok = True
            else:  # BELOW GOAL, WRONG, SKIPPED, NOT GRADED, non-zero exit, or crash.
                ok = False
            if found is None or ok is not None:
                found = ok if found is not False else False
        if found is None and code != 0:
            found = False
            silent[t] = silent.get(t, 0) + 1
        elif found is None and not re.search(rf"^{re.escape(t)}\b", text, re.M):
            found = False
            silent[t] = silent.get(t, 0) + 1
        speed.setdefault(t, []).append(found)

if week == "40":  # The capstone: one goal with 3 points, and 1 point if all tests pass. A person gives the other 4.
    print(f"week 40: {runs} benchmark runs with new inputs (TIRA_SEED=random)\n")
    names = sorted(set(debug) | set(tsan))
    print(f"{'tests':<12}{'debug':<10}tsan")
    for t in names:
        print(f"{t:<12}{debug.get(t, '-'):<10}{tsan.get(t, '-')}")
    correct = bool(names) and all(debug.get(t) == "pass" and tsan.get(t) == "pass" for t in names)
    reached = sum(x is True for x in speed.get("task2", []))
    quick = reached * 2 > runs
    print(f"\nthe goal is reached:  {reached}/{runs} runs  {'3 points' if correct and quick else '0 points, because a test fails' if quick else '0 points'}")
    print(f"it stays correct:     {'1 point' if correct else '0 points'}")
    print("the profile (2 points) and the report (2 points): a person reads them")
    points = (3 if correct and quick else 0) + correct
    print(f"\npoints: {points} of 4")
    sys.exit(PASSED if points == 4 else FAILED)

tasks = sorted(set(debug) | set(tsan) | set(bench_tasks), key=lambda t: (len(t), t))
graded_tasks = [t for t in tasks if t.startswith("task")]
print(f"week {week}: {runs} benchmark runs with new inputs (TIRA_SEED=random)\n")
print(f"{'task':<8}{first + ' tests':<17}{second + ' tests':<14}{'speed goal':<16}result")
points = 0
helpers_ok = True
for t in tasks:
    d, s = debug.get(t, "-"), tsan.get(t, "-")
    goal = speed.get(t, [])
    graded = [x for x in goal if x is not None]
    if "no build" in goal:
        g, g_ok = "no build", False
    elif "no gpu" in goal:
        g, g_ok = "no gpu", False
    elif not graded:
        g, g_ok = "none", True
    else:
        n = sum(graded)
        g, g_ok = f"{n}/{len(graded)} runs", n * 2 > runs
    ok = d == "pass" and s == "pass" and g_ok
    if t.startswith("task"):
        points += int(ok)
    elif t != "bonus":
        helpers_ok = helpers_ok and ok
    print(f"{t:<8}{d:<17}{s:<14}{g:<16}{'PASS' if ok else 'FAIL'}")
print(f"\npoints: {points}")
for t, n in silent.items():
    print(f"{t}: the benchmark stopped without a result in {n} of {runs} runs (a crash, or the time limit)")
sys.exit(PASSED if graded_tasks and points == len(graded_tasks) and helpers_ok else FAILED)
EOF

{
    echo
    [ ${#broken[@]} -gt 0 ] && echo "this result is not complete, because the build does not work: ${broken[*]} (see configure-*.txt and build-*.txt)"
    echo "files taken from the submission: ${taken[*]:-none}"
    [ ${#ignored[@]} -gt 0 ] && printf 'changed, but the grader uses its own copy: %s\n' "${ignored[*]}"
    if [ ${#review[@]} -gt 0 ]; then
        echo "for a person to review (not an error by itself):"
        printf '  %s\n' "${review[@]}"
    fi
} >> "$out/summary.txt"
cat "$out/summary.txt"

[ ${#broken[@]} -eq 0 ] || exit 2
case "$verdict" in
    0) exit 0 ;;
    10) exit 1 ;;
    *) echo "the summary has an error" >&2; exit 2 ;;
esac
