# Plan: Parts III–VI

This file is written in ASD-STE100 Simplified Technical English (Issue 9).

This file is the agreed plan for new 5-credit courses. The courses continue
*Tietorakenteet ja algoritmit* (Osa I–II) on this site, in English, as weeks
17–40. Part VI (GPUs) comes after them.

**Status (December 2026):**

* Parts I and II (weeks 1–16) are in English and in C++23, and a switch shows
  each example in Python (section 13). The Finnish version is at `/fi/`.
* Parts III and IV (weeks 17–32) are complete. They have 16 chapters with
  interactive figures and 128 tasks. Each task has starting code, tests, a
  benchmark and a calibrated goal in `cpp/`.
* Part V (weeks 33–40) has all its chapters, figures and tasks (section 7).
  Two things must come from a quiet machine: the goals of weeks 37–40, which
  are provisional, and the times in the tables of chapters 38–40.
* Part VI (weeks 41–48) has the chapters, figures and tasks of weeks 41–47
  (section 8). Their goals are provisional too. Weeks 48 and 49 are in work.
* The course pages are written, but they have no dates, rooms or names of
  teachers (section 14).

## 1. Overview

| Part | Weeks | Course | Content |
|---|---|---|---|
| III | 17–24 | Search at Scale | Shortest paths in road networks, text search, web search, vector search |
| IV | 25–32 | Storage Engines | The data structures in databases: B+ trees, buffer pools, hash tables, tries, spatial indexes, LSM trees, MVCC |
| V | 33–40 | Performance Engineering | Measurement and the CPU, advanced SIMD, sort algorithms, vectorized query execution, parsers and compression, concurrency, memory allocators and I/O, a capstone project |
| VI | 41–48 | GPU Programs | CUDA, the memory hierarchy of a GPU, tensor cores, GPU versions of the algorithms of Parts III–V (section 8) |

* **Prerequisites:** Osa I–II. A student can do the parts in any sequence.
  But the later parts use the tools and the hardware model of week 17, and
  some weeks use earlier weeks (section 2.8). The first week of each part
  shows the tools again.
* **Week format:** the same as in Osa I–II. Each week has one chapter, a
  lecture of 2 hours and 8 tasks.
* **Language:** English for the material, the tasks and the exam. The chapters
  have the voice of a lecturer (section 2.10).

## 2. Design principles

### 2.1 SIMD and parallel code from the first week

Each week has an optimization part. In Parts III and IV, a typical week has
5–6 tasks on the algorithm and 2–3 tasks on its optimization. The first week
of each part (17, 25, 33) and all of Part V are only about optimization.

The optimization uses SIMD, threads or both. The algorithm of the week
decides which. No task is an artificial kernel. Each part has SIMD tasks in
at least five weeks and parallel tasks in at least five weeks.

### 2.2 The hardware model comes first

Week 17 teaches the model that all later optimizations use:

* latency and throughput;
* caches, cache lines and memory bandwidth;
* branch prediction;
* data layout: an array of structs or a struct of arrays.

Week 25 (memory) and week 33 (the CPU and measurement) give more detail. Thus Parts
IV and V can stand alone.

### 2.3 The SIMD ladder

| Weeks | Skill | Examples |
|---|---|---|
| 17 | automatic vectorization, `#pragma omp simd`, first intrinsics | RGBA blend with saturated arithmetic |
| 18–19 | compares, minimum and maximum, masks | AVX-512 8-ary heap, landmark bounds |
| 20, 23 | arithmetic, FMA, more than one accumulator | min-plus distance tables, vector distances |
| 21 | compare → movemask → shuffle | intersection of Roaring containers and posting lists |
| 22, 24 | memory-bound code: prefetch, gathers | PageRank, HNSW |
| 25–31 | search in a node, group probes, filters | static B-tree and B+ tree nodes, Count-Min sketch, Swiss tables, ART Node16, R-tree nodes, split-block Bloom filters |
| 33–40 | shuffles, `pshufb` tables, AVX-512 compress, sort networks, selection vectors, portable SIMD with `std::simd` | sort algorithms, query execution, parsers, compression |

Part IV also uses two scalar instructions: BMI2 `pdep`/`pext` for Morton keys
(week 30) and SSE4.2 `crc32` for checksums (week 31). The course teaches them
where it uses them. They are not SIMD.

### 2.4 The concurrency ladder

| Stage | Tools | Weeks |
|---|---|---|
| Data parallelism without shared mutable state | OpenMP `parallel for` and reductions, `std::jthread`, partition and merge, buffers for each thread, batches of independent queries | 17–24 |
| Mutual exclusion | `std::mutex`, `std::shared_mutex`, shards, latch coupling | 24 (bonus), 27–32 |
| Atomics and the memory model | `std::atomic`, memory orders, lock-free queues, work-stealing deques, optimistic lock coupling, memory reclamation, tests for lock-free code | 38 |
| Threads and memory together | caches for each thread in allocators, asynchronous I/O with completion queues | 39 |

Week 17 teaches ThreadSanitizer. Each parallel task must be clean under it.

### 2.5 AVX-512 where the algorithm must have it

AVX2 (x86-64-v3) is the baseline. The course uses AVX-512 only where AVX2
does not have the necessary instructions:

* the 8-ary heap in week 18: an unsigned 64-bit minimum and compares into a
  mask register (`vpminuq`, `vpcmpuq`). AVX2 does not have these.
* 64-bit keys in B+ tree nodes in week 26: AVX-512 compares 8 keys at a time,
  AVX2 compares only 4 signed keys.
* compress, mask registers and permutes with two sources, for filters,
  partitions, selection vectors and sort algorithms in Part V.

The course machine has AVX-512. If the x86 computer of a student does not have
AVX-512, the student does a check of the code with Intel SDE and measures on
the course machine. Students with ARM laptops (Apple silicon) use the
development server (section 9).

GCC selects the vector width of automatically vectorized loops from `-march`.
With GCC 16, `-march=x86-64-v4`, `-march=znver4` and `-march=znver5` give
512-bit loops. But `-march=sapphirerapids` gives 256-bit loops, unless you add
`-mprefer-vector-width=512`. Week 33 or 34 shows this with the vectorization
report, because it changes what "AVX-512 code" means for compiled loops.

### 2.6 Skeletons, not infrastructure

Each task has a skeleton. The skeleton already does the input and output, the
data load, the tests and the benchmark. It also has a scalar reference
implementation. The students write the algorithm and its optimized version.

### 2.7 Production code in each week

Each week gives code to read: the open-source system or the paper where the
algorithm is used in production.

### 2.8 Dependencies between weeks

The material refers to earlier weeks frequently. These are the main
dependencies:

* All weeks use the tools and the hardware model of week 17.
* Weeks 19–20 use the CSR graphs and the heaps of week 18.
* Week 36 uses the hash tables of week 28 and the sort algorithms of week 35.
* Week 37 implements the Stream VByte decoder that week 21 describes.
* Week 38 implements the optimistic lock coupling that week 32 describes. It
  tests it with the history checker of week 32.

If a student starts with Part IV or V, the student reads week 17 first.

### 2.9 Measurement is a part of each task

Students learn to measure before they optimize. The benchmark of each goal
cannot be tricked (section 4). Week 33 makes measurement a topic. It teaches
the noise of a machine, the statistics of a benchmark, tail latency, and the
tools that show where the time goes.

### 2.10 The voice of the chapters

The chapters are lecture notes. They sound like a lecturer who explains the
subject to a class. Thus they do not use the Simplified Technical English of
this file and of the READMEs. These rules are for each chapter, and also for
its bonus section:

* **A sentence shows how things are related:** what causes a thing, what it
  needs, or what it makes possible. It does not only give the next fact.
* **One thought leads, and the others depend on it.** A reason or a purpose
  usually comes before the main clause, and a result comes after it. The text
  does not connect main clauses in a chain with "and", "so" and "which".
* **The text names a thing again** ("this table", "such keys"). It does not
  use "it" and "they" in each sentence.
* **The words are those of an educated lecturer.** Words such as "arise",
  "require" and "correspond" are normal, and an informal word is sometimes
  good. But English is a foreign language for most students. Thus the text
  explains each technical word where it first occurs, and each idiom that a
  reader cannot guess.
* **The text says how sure a statement is**, and when a result is a surprise.
  The facts in the text must support such a remark.
* **"We" do the work, "I" have opinions, and "you" have doubts.** The short
  forms of speech ("it's", "we'll", "don't") are permitted, but the long forms
  occur next to them.
* **A chapter or a section starts with the position of the reader:** what we
  have, what is not satisfactory, and what we will do now.
* **A new concept comes from a known one.** It gets its name after the text
  shows what it does.
* **A simple idea that fails** is a good example. The text says that it fails,
  and what the failure tells us.
* **After a formula, a number, a table or a listing**, the text says what it
  means and where its limits are.
* **A paragraph is one full step of an argument**, usually in five or six
  sentences. It has no headline at the start and no moral at the end.
* **The text does not hide its limits.** It says what it assumes, what it does
  not include, and what is not known.
* **No sentence is there only for its effect** (hooks, slogans, last lines).
  The text answers a question immediately. Jokes are rare, and a joke is one
  short remark.
* **There are no targets** for the length of a sentence or for the frequency of
  a word. Such targets make a text artificial. But long sentences and very
  short ones occur next to each other.
* **A task stays short and exact**, because the grade depends on its text.
* The text is original. All numbers, code and links stay correct.

The chapters of weeks 17–49 are older than these rules. Until somebody writes
such a chapter again, it shows the correct structure, but not the voice. The
teachers have a longer description of the voice, with examples. It is not in
this repository. If the two do not agree, the longer description is correct.

## 3. Tools

Week 17 introduces these tools, and all later weeks use them. The course
compiler is **GCC 16**. The goals are calibrated with it.

| Area | Tools |
|---|---|
| Language | C++23 with GCC 16 (`-std=c++23`; the default of GCC 16 is C++20); C++26 for `std::simd` in Part V |
| Build | CMake presets: `debug` (`-O0 -g`, AddressSanitizer and UBSanitizer), `tsan` (ThreadSanitizer), `release` (`-O3 -march=x86-64-v3`, AVX-512 targets where a task must have them) |
| Debugger | gdb: breakpoints, watchpoints, backtraces, SIMD registers (`p $zmm0`) |
| Sanitizers | AddressSanitizer, UndefinedBehaviorSanitizer, ThreadSanitizer |
| Profilers | `perf stat` (cycles, instructions, IPC, cache misses and branch misses; `-r` for more than one run), `perf record`, `perf report`, `perf annotate`; top-down analysis in week 33 |
| Vectorization | Compiler Explorer; GCC `-fopt-info-vec-optimized` and `-fopt-info-vec-missed` |
| Tests | doctest; random tests against reference implementations; libFuzzer from week 26; a check of histories against a sequential model from week 32 |
| Benchmarks | `tira::compare_fresh`: new inputs in each round, a check of each result, and the median and the spread of the round ratios (`cpp/CALIBRATION.md`) |
| Style | clang-format, clang-tidy |
| SIMD | automatic vectorization → `#pragma omp simd` → AVX2 and AVX-512 intrinsics → portable SIMD in Part V with `std::simd` |
| Parallel code | OpenMP and `std::jthread` → mutexes → `std::atomic` (Part V). Not `std::execution`: in the standard library of GCC, its parallel algorithms must have TBB. |

The `tsan` preset is the only exception to GCC. The OpenMP runtime of GCC
(libgomp) has no ThreadSanitizer instrumentation, and it gives false reports.
Thus `tsan` uses Clang and the OpenMP runtime of LLVM. GCC 16 builds all code
that the grader measures.

This table shows what GCC 16.2 (libstdc++, `-std=c++26`) has for Part V:

| Feature | GCC 16.2 | Result for the course |
|---|---|---|
| `std::simd` (`<simd>`, `std::simd::vec<T>`) | yes: 8 floats with AVX2, 16 with `-march=x86-64-v4` | Week 34 uses it. The material uses the C++26 names (`std::simd::vec`), not `std::experimental::simd`. |
| `<hazard_pointer>`, `<rcu>` | no | Week 38 implements epochs and hazard pointers, and the students read the code of Folly. |
| senders (`std::execution::just` and others) | no | The course does not use them. |
| `std::inplace_vector`, `<flat_map>`, `<mdspan>`, `<generator>` | yes | The starting code of Part V can use them. |
| contracts (`__cpp_contracts`) | yes | Optional in Part V. No task must have them. |

**The C++ self-study chapter** comes before the first part. It is C++ for
Python programmers. It teaches values and references, RAII, `std::vector`,
`std::span`, `std::string_view`, simple templates, undefined behaviour and
CMake. It has exercises, but no tasks with points. Now Parts I–II are in C++
(section 13), and Part I teaches this content from week 1. Thus there is no
separate chapter.

## 4. Assessment

**Points:** Each week has 8 tasks of 1 point, thus 64 points for each part.
To pass, a student must have at least 5 points from each week. The grades are
the same as in Osa I–II: 40 points → 1, 45 → 2, 50 → 3, 55 → 4, 60 → 5.

**Automatic checks:** A program checks each task. There are no reports.

* Correctness: random tests and adversarial tests against reference
  implementations.
* Exact counts from deterministic runs, for example the number of settled
  nodes or of added shortcuts.
* Speed: a ratio to the baseline. Each round of a benchmark has **new
  inputs**, and the benchmark checks each result (`tira::compare_fresh`).
  Thus a program cannot keep earlier results and give them again. The grader
  uses `TIRA_SEED=random` and does 3 runs. A goal is reached if more than
  half of the runs reach it. `cpp/CALIBRATION.md` gives the procedure that
  sets the goals.
* Parallel tasks use a fixed number of threads on reserved cores. They must
  be clean under ThreadSanitizer.
* Each task must be clean under AddressSanitizer and UBSanitizer.
* The grader runs each submission in a sandbox (`cpp/grader/`). The sandbox
  has no network and a read-only system. The grader takes only the task files
  of the student. The tests, the benchmarks and the baselines are always the
  copies of the grader. The grader also makes a list of code for a person to
  examine: code that reads the environment, files or the state of the
  benchmark, and code that runs before `main()`.
* The tasks of Parts I–II are in `cpp/` too. They have tests with a time
  limit of 10 seconds, and no speed goals. (The Finnish original uses CSES.
  CSES accepts C++, thus such tasks can also be on CSES.) Tasks with a speed
  ratio, parallel tasks and AVX-512 tasks must use the grader on the course
  machine.

**Variants for each student:** The grader gives each student different
inputs. For the fixed runs, `TIRA_SEED` comes from the student number. For the
graded runs, the inputs are random. The tests stay public. More variants for
each task are possible: a different size of the data, a different
distribution of the keys (uniform, Zipf, sorted, in clusters), or a different
constant (the `k` of top-k, the fan-out of a node). The student number selects
the variant. Each variant must keep the calibrated goal correct. Calibrate
with all variants (`CALIBRATION.md`, section 10).

**"Explain your `perf stat`":** A student can solve a task and not
understand the solution (see `tekoaly.md` and `tekoaly2.md`). Thus the course
adds a short check that the student understands the solution:

1. After the deadline, the course selects one or two tasks of each part for
   each student, at random.
2. The student brings the solution and its `perf stat` output to a talk of
   10 minutes with a teaching assistant. Or the student writes the answers
   under supervision.
3. The student tells which counter changed most against the baseline, why it
   changed, and what limits the code now (instructions, branches, cache
   misses or memory bandwidth).
4. If the student cannot explain the solution, the student loses the points
   of that task.

The exam (below) asks the same type of question about code that it shows.

**Exam:** The same as in Osa I–II: 2 hours on campus, with a pen and paper.
No computer, phone or notes. The exam has 5 tasks. To pass, a student must
solve tasks 1–3. Grade 4 or 5 also must have task 4, and grade 5 also must
have task 5. These are the proposed types of tasks:

1. a short C++ function, written on paper;
2. a trace of an algorithm of the part (Dijkstra with a 4-ary heap, a split
   of a B+ tree, a compaction);
3. a question about SIMD code or parallel code: what does a mask compute,
   where is the data race? Or two `perf stat` outputs of two versions of a
   function: what is the difference, and why?
4. a more difficult program;
5. a more difficult theoretical task: a proof (a consistent heuristic, a stop
   rule) or a calculation (false positive rates, amplification, Amdahl's
   law, Little's law).

**Exam language:** English. Examine the rules of the university about the
right of students to answer in Finnish or Swedish.

## 5. Part III — Search at Scale (weeks 17–24) — complete

| Week | Topic | SIMD | Parallel |
|---|---|---|---|
| 17 | C++ Tools, Hardware and First Kernels | RGBA blend | reduction, histogram, prefix sum |
| 18 | Dijkstra at Scale | AVX-512 8-ary heap | batches of queries |
| 19 | A*, ALT and Bidirectional Search | landmark bounds | landmark preprocessing |
| 20 | Contraction Hierarchies | min-plus distance tables | contraction of independent sets |
| 21 | Text Search | intersection of Roaring containers and posting lists | index build in shards |
| 22 | PageRank | rank update | pull-based matrix–vector product |
| 23 | Vector Search I: Exact Search and Quantization | FMA distances, PQ fast scan | batches of queries |
| 24 | Vector Search II: Graph Indexes | byte distances, prefetch | parallel queries |

These are the tasks of the chapters. The task names are the titles in the
chapters. The chapters and `cpp/README.md` give the details.

| Week | Tasks |
|---|---|
| 17 | Find the bug · Let the compiler vectorize · Blend RGBA pixels with AVX2 · A parallel sum · Minimum and its position with `std::jthread` · A byte histogram · A histogram without contention · A parallel prefix sum |
| 18 | Build CSR by counting · Dijkstra for any heap · Stopping at the target · A 4-ary heap · The smallest child with AVX-512 · The smallest child with AVX2 · Queries in parallel · Versioned distances |
| 19 | A* search · The straight-line bound · Farthest-point landmarks · ALT · Bidirectional Dijkstra · Bidirectional paths · The ALT bound for 16 landmarks · Landmark rows in parallel |
| 20 | The shortcuts of one node · Contraction in a given order · Fast contraction · CH query · Unpacking paths · SIMD distance table · Parallel contraction · Parallel speedup |
| 21 | Build the index fast · AND queries · The best k documents · MaxScore · Roaring intersection · SIMD intersection · Gaps and varints · Parallel indexing |
| 22 | Push step · Pull step · PageRank · Personalized PageRank · SIMD update · Parallel pull step · Balance the work · An order for the caches |
| 23 | Distances with FMA · Brute force · A k-d tree · k-means · The inverted file · Product quantization · Fast scan · Many queries in parallel |
| 24 | Choosing the neighbours · Beam search · Inserting a node · Search · Distances of bytes · Prefetching · Parallel queries · Recall and work |

The texts to read and the bonuses are as in the first plan: Boost.Graph and
OSPF (18), Goldberg & Harrelson and the 15-puzzle (19), OSRM and PHAST (20),
Lucene and Roaring (21), Brin & Page and HyperBall (22), FAISS, ScaNN and
float16 (23), hnswlib, DiskANN and binary quantization (24).

## 6. Part IV — Storage Engines (weeks 25–32) — complete

| Week | Topic | SIMD | Parallel |
|---|---|---|---|
| 25 | The Memory Hierarchy and Layouts | node search in a static B-tree | parallel searches, a build with first touch |
| 26 | B+ Trees | search in a node (AVX2 / AVX-512) | bulk load |
| 27 | Pages, Buffer Pool and Caching | blocked Count-Min sketch | sharded buffer pool, latches |
| 28 | Hash Tables | group probe of a Swiss table | sharded concurrent map |
| 29 | Tries and Radix Trees | ART nodes of 16 keys | parallel build |
| 30 | Spatial Indexes | node tests in an R-tree | STR bulk load, batches of queries |
| 31 | LSM Trees | split-block Bloom filter | subcompactions |
| 32 | Concurrency Control and MVCC | — | latch coupling, concurrent readers and writers |

These are the tasks of the chapters:

| Week | Tasks |
|---|---|
| 25 | The Eytzinger layout · The Eytzinger search · The static B+ tree · The B+ tree search with AVX2 · The B+ tree search with AVX-512 · Prefetching · Searches in parallel · Building in parallel |
| 26 | Find · Insert · Range scan · Erase · A differential fuzz harness · Node search with AVX2 · Node search with AVX-512 · Parallel bulk load |
| 27 | A slotted page · CLOCK replacement · The buffer pool · The frequency sketch · W-TinyLFU · A blocked sketch with SIMD · A sharded buffer pool · Latches and guards |
| 28 | Robin Hood hashing · Swiss table find and insert · Swiss table erase · The SSE2 group probe · Batches of lookups · Cuckoo hashing · A sharded map · Consistent hashing |
| 29 | Find · Insert · Range scan · Find a byte with SSE2 · The place of a byte with SSE2 · Longest-prefix match · A parallel build · Uneven ranges |
| 30 | Morton keys with BMI2 · Hilbert keys · Cells · STR bulk loading · Range and nearest-neighbour queries · The node test with AVX2 · Parallel STR · Batches of range queries |
| 31 | The write-ahead log · A skip-list memtable · Lookup in a table · CRC-32C with SSE4.2 · Compaction · A split-block Bloom filter · The filter with AVX2 · Subcompactions |
| 32 | Find and scan with latch coupling · Insert with safe nodes · Optimistic insert and erase · Snapshot reads · Writes, commits and aborts · Garbage collection · Checking a history · The stress test |

These are the changes against the first plan:

* Week 25 has parallel searches and a parallel build with first touch. It does
  not have a task on the scale of the bandwidth.
* Week 27 has latches and guards as its eighth task.
* Week 28 has batches of lookups and cuckoo hashing.
* Week 29 has a second parallel task with uneven ranges of keys.

The bonuses are as in the chapters: sort networks (26), page checksums (27), a
Bloom filter in one register (28), string keys (29), points in polygons (30),
Merkle trees (31) and write skew (32).

## 7. Part V — Performance Engineering (weeks 33–40)

Each week of Part V is about optimization. These are the changes against the
first plan:

* The two weeks on sort algorithms become one week.
* The topics of the week on parallel patterns go to other weeks. Week 17
  already has the parallel scan, and work stealing goes to week 38.
* Compression goes into the same week as parsers.

This gives space for three topics that industry uses each day: vectorized query
execution, memory allocators and real I/O. It also gives space for a capstone
project. Measurement becomes a topic in week 33.

| Week | Topic | SIMD | Parallel |
|---|---|---|---|
| 33 | The CPU in Depth and How to Measure | more than one accumulator, 8×8 transpose | scale, roofline, noise |
| 34 | Advanced SIMD | shuffles, `pshufb`, compress, gathers, `std::simd` | — |
| 35 | Sort Algorithms | sort networks, vectorized partitions | parallel radix sort, samplesort |
| 36 | Vectorized Query Execution | selection vectors, filters with compress, hash probes in batches | morsel-driven parallelism |
| 37 | Fast Parsers and Compression | delimiter scans, JSON structural index, number parsers, Stream VByte, bit unpacking | parsers and compression in parallel chunks |
| 38 | Concurrency and Lock-Free Code | — | lock-free queues, work stealing, optimistic lock coupling, reclamation, tests |
| 39 | Memory Allocators and Real I/O | — | caches for each thread, asynchronous I/O |
| 40 | Capstone Project | as the project must have | as the project must have |

These are the tasks of the chapters:

| Week | Tasks |
|---|---|
| 33 | A stable measurement · A latency histogram without coordinated omission · The sum with more than one accumulator · A partition without branches · The transpose of 8 × 8 floats · The transpose in cache blocks · The training run of a profile · A polynomial at the roof |
| 34 | Count bits with a table in a register · Decode hexadecimal text · A filter with compress · Values back between the nulls · A dictionary column with a gather · A query on columns · The smallest and the largest value with std::simd · The query with std::simd |
| 35 | An LSD radix sort · A parallel radix sort · A network for 16 values · A partition from a table · A partition in place, two times · A vectorized quicksort · A parallel samplesort · A merge with a loser tree |
| 36 | A filter with a selection vector · The filter with SIMD · Add two columns with nulls · Group numbers from a hash table · GROUP BY with an array · A hash join in batches · A radix join · GROUP BY with morsels |
| 37 | The separators of a CSV text · Strings and backslashes · The structural index of a JSON text · Integers with eight digits at a time · The nearest double · Unpack integers and add up gaps · A Stream VByte decoder · A CSV table on all cores |
| 38 | A ring for one producer and one consumer · A queue for many producers and many consumers · A deque for work stealing · A scheduler that steals work · Epochs · Readers that write nothing · Was this history possible? · Scenarios that find the bugs |
| 39 | An arena · A heap with size classes · A heap for many threads · Fragmentation · Any range of a file with direct I/O · A log with group commit · Read many pages with io_uring · A buffer pool on io_uring |
| 40 | Find the bottleneck · Reach the goal · Keep it correct · The report and the talk |

These are the changes against the plan of weeks 33 and 34:

* Week 33 has 8 tasks of 1 point. The transpose is two tasks: the block of
  8 × 8 floats in registers, and the cache blocks.
* The tasks of week 33 are in the sequence of the chapter. The two tasks on
  measurement come first, because all other tasks use the method.
* The goal of the first task is a spread below 10 %. A fixed governor is not
  a part of the goal: a student cannot change the governor of the course
  machine or of a virtual machine. The chapter gives the commands.
* The task on PGO and LTO has no speed goal. The gain of a profile on a small
  program is some per cent, and it is not stable enough for a goal. The task
  is the training run: a test compares its mix of operations with the mix of
  production. The benchmark shows the four builds (`-O3`, LTO, PGO, and the
  two together). With the training run of the starting code, the build with
  the two was not faster than `-O3` in our runs (0.98 to 1.02 times). With
  the reference training run, it was 1.14 to 1.24 times faster. A later
  calibration on the course machine can make a goal from this difference.
* The test machine of the two weeks is a virtual machine, and it hides its
  hardware counters. The chapters give times, counts of instructions from a
  simulator (Valgrind) and the `perf` commands. The outputs of `perf stat`
  with hardware counters must come from the course machine.
* Week 34 has `expand` as its second AVX-512 task. It has no task on scatters.
* The bonuses are the clock speed of a core from a chain of multiplications
  (33) and function multiversioning with `target_clones` (34).

The goals of the two weeks come from two virtual machines with 4 cores: an
Intel Xeon of the Granite Rapids generation, and one of the Emerald Rapids
generation. Each goal is the lower one of the two calibrations. Calibrate
them again on the course machine (`cpp/CALIBRATION.md`).

These are the changes against the plan of weeks 35–40:

* Weeks 35 and 36 have the 8 tasks of 1 point that the table shows. The goals
  come from a laptop with AVX2. It has no AVX-512, thus the two goals for
  AVX-512 (35.5 and 36.2) are provisional.
* In week 38, the eighth task gives scenarios to a small model checker, and
  each scenario must find a bug. It is not a stress test, because the model
  checker finds the same bug in each run. The tests of the other tasks use
  many threads.
* Week 38 gives the code of the hazard pointers in its bonus section. The
  students implement the epochs. The insert of the tree with optimistic
  latches is also given.
* In week 40, the services have a restart request, and the course has a small
  profiler of its own for students who cannot use `perf`. The 3 points for
  the goal count only if all tests pass.

### Week 33 — The CPU in Depth and How to Measure (complete)

**Content:**

* pipelines, execution ports, micro-ops, tables of latency and throughput
  (uops.info), branch prediction, top-down analysis, the roofline model.
* **Measurement method:**
  * the noise of a machine: frequency scale, turbo, other processes, SMT
    siblings, thermal limits;
  * how to control the noise: pin the threads (`taskset`, `OMP_PLACES`), use
    a fixed governor;
  * a warm-up, and more than one run (`perf stat -r`);
  * medians, percentiles and the spread, not one number;
  * a comparison of two versions in alternate rounds, as `tira::compare_fresh`
    does;
  * why new inputs are necessary: caches, branch predictors, and programs
    that keep results.
* **Latency distributions:** p50, p99 and p99.9; the tail latency of a service
  under load; coordinated omission (Gil Tene), and why a closed-loop benchmark
  hides it; HdrHistogram.
* **Optimization by the compiler:** profile-guided optimization
  (`-fprofile-generate` and `-fprofile-use`), link-time optimization (`-flto`),
  and a change of the code layout after the link with BOLT. The week measures
  what each one changes.
* Dense linear algebra is the usual example of the roofline model. The course
  does not teach GEMM kernels. For GEMM kernels, students can do the course
  [LAFF-On Programming for High Performance](https://www.ulaff.net/) (Robert
  van de Geijn, Margaret Myers and Devangi Parikh, UT Austin). It builds a
  BLIS-style GEMM step by step.

**Tasks (8):**

| Task | Points |
|---|---|
| Setup and a stable measurement (pinned threads, a fixed governor, a spread below a limit) | 1 |
| Dependency chains: a SIMD sum with more than one accumulator | 1 |
| A rewrite without branches | 1 |
| A cache-blocked transpose with 8×8 AVX2 blocks | 2 |
| A latency histogram with p99 for a loop of requests, open-loop, without coordinated omission | 1 |
| PGO and LTO on a given program, and the counters that explain the gain | 1 |
| Parallel scale and the position on the roofline | 1 |

**Read:** uops.info; the top-down microarchitecture analysis of Intel; Gil
Tene, *How NOT to Measure Latency*; HdrHistogram; the BOLT paper (Panchenko et
al., CGO 2019); Brendan Gregg, *Systems Performance*.

### Week 34 — Advanced SIMD (complete)

**Content:**

* shuffles and permutes;
* `pshufb` lookup tables;
* AVX-512 masks, compress and expand;
* gathers and scatters;
* portable SIMD with `std::simd` (C++26, `<simd>`, `std::simd::vec<T>`, GCC 16
  with `-std=c++26`): what it compiles to, and where intrinsics are still
  necessary;
* the vector width that GCC selects (section 2.5).

**Tasks (8):** `pshufb` lookups (popcount, hexadecimal decoder) 2 · an AVX-512
compress filter 2 · gathers and a struct of arrays 2 · a portable version with
`std::simd` 2

**Read:** simdjson; Highway; the `std::simd` proposal (P1928).

### Week 35 — Sort Algorithms (complete)

This week has the content of the two weeks on sort algorithms in the first
plan.

**Content:**

* introsort (libstdc++), pdqsort (Go since 1.19), ipnsort and driftsort (Rust
  since 1.81), the merge policy of Powersort (CPython since 3.11), dual-pivot
  quicksort (Java): to read and to compare;
* LSD radix sort;
* sort networks (bitonic) in registers;
* vectorized partitions (AVX2 permutation tables, AVX-512 compress);
* parallel radix sort and samplesort;
* external merge sort with a loser tree, as a section.

**Tasks (8):** LSD radix sort 1 · parallel radix sort 1 · bitonic network 1 ·
vectorized partition 2 · vectorized quicksort 1 · parallel samplesort 1 ·
external merge sort 1

**Read:** x86-simd-sort (NumPy); vqsort of Highway; pdqsort; the
descriptions of driftsort and ipnsort.

### Week 36 — Vectorized Query Execution (new, complete)

Databases and data frames execute their queries as loops over columns. In
this week, the students build the core of the engines of DuckDB, ClickHouse,
Velox and Polars. The week uses the hash tables of week 28 and the sort
algorithms of week 35.

**Content:**

* columnar data (Apache Arrow): validity bitmaps, offsets for strings,
  dictionary encoding;
* execution of one vector at a time (MonetDB/X100): a batch of 1024–2048
  rows, and why it is faster than one tuple at a time and than full
  materialization;
* selection vectors, and filters without branches (AVX-512 compress);
* hash aggregation (`GROUP BY`) with a Swiss table, and partial aggregates for
  each thread;
* hash joins: a build and a probe in batches with prefetch (week 28), and the
  radix-partitioned join that keeps each partition in the cache;
* morsel-driven parallelism (Leis et al., 2014): small units of work that
  each thread takes when it is free;
* compiled execution and vectorized execution, to read (HyPer and Vectorwise).

**Tasks (8):** a filter with a selection vector 1 · the same filter with
AVX-512 compress 1 · arithmetic on columns with nulls 1 · hash aggregation 2 ·
a hash join with batches of probes 1 · a radix-partitioned join 1 · parallel
aggregation with morsels 1

**Read:** Boncz, Zukowski & Nes, *MonetDB/X100* (CIDR 2005); Leis et al.,
*Morsel-Driven Parallelism* (SIGMOD 2014); Kersten et al., *Everything You
Always Wanted to Know About Compiled and Vectorized Queries* (VLDB 2018); the
execution engine of DuckDB; the columnar format of Apache Arrow.

### Week 37 — Fast Parsers and Compression (complete)

Parsers and decompressors both change a stream of bytes into values at the
speed of memory. They use the same tools: masks, `pshufb` tables and prefix
sums.

**Content:**

* SIMD scans for delimiters; a CSV splitter;
* a JSON structural index with masks for quotes and escapes (stage 1 of
  simdjson);
* UTF-8 validation (simdutf);
* **number parsers:**
  * integers with SWAR: 8 digits in one 64-bit word;
  * floating-point numbers with the Eisel–Lemire algorithm (fast_float, which
    is now in `std::from_chars` of GCC);
  * exact rounding, and why `strtod` is slow;
* bit packing, delta coding and frame-of-reference coding;
* the Stream VByte decoder with `pshufb` (week 21 describes it);
* the format of LZ4 and a decoder for it; zstd and Huffman coding, to read;
* parsers and compression in parallel chunks: where the boundary of a chunk
  can be.

**Tasks (8):** CSV splitter 1 · JSON structural index 2 · an integer parser
with SWAR 1 · a floating-point parser (Eisel–Lemire) 1 · SIMD bit unpacking 1
· Stream VByte 1 · a parser in parallel chunks 1

**Read:** simdjson; simdutf; Daniel Lemire, *Number Parsing at a Gigabyte per
Second* (2021) and fast_float; Lemire et al., Stream VByte; LZ4; zstd.

### Week 38 — Concurrency and Lock-Free Code (complete)

**Content:**

* the C++ memory model and the memory orders;
* atomics, false sharing and the cost of contention;
* lock-free queues: a ring buffer for one producer, and a queue for more than
  one producer;
* work stealing: the Chase–Lev deque, and a small task scheduler with it (from
  the week on parallel patterns in the first plan);
* memory reclamation: epochs and hazard pointers. The students implement them,
  because the library of GCC 16 has no `<hazard_pointer>` and no `<rcu>`.
* optimistic lock coupling on the B+ tree (week 32 describes it);
* **tests for lock-free code:**
  * ThreadSanitizer finds data races. It does not find a bug in code that
    uses atomics correctly but in the wrong sequence.
  * stress tests with many threads and small sizes;
  * a linearizability check of recorded histories against a sequential model
    (the checker of week 32, with more features);
  * litmus tests for memory orders;
  * mutants with weaker memory orders, which the tests must find, as in weeks
    26 and 32;
  * model checkers (GenMC, CDSChecker), to read.

**Tasks (8):** a ring buffer for one producer 1 · a queue for more than one
producer 1 · the Chase–Lev deque 1 · a work-stealing scheduler 1 · epoch-based
reclamation 1 · optimistic lock coupling on the B+ tree 1 · a linearizability
checker 1 · a stress test that finds the mutants 1

**Read:** Leis et al., *The ART of Practical Synchronization* (DaMoN 2016) and
LeanStore; Chase & Lev, *Dynamic Circular Work-Stealing Deque* (SPAA 2005); the
hazard pointers of Folly; crossbeam-epoch; Herlihy & Wing, *Linearizability*
(1990); Knossos of Jepsen, and Porcupine.

### Week 39 — Memory Allocators and Real I/O (new, complete)

Each server controls two resources that Parts III–IV used without a look
inside: the memory from `new`, and the disk. (Part IV simulates the disk in
memory.)

**Content, allocators:**

* what `malloc` does: size classes, free lists, arenas, and when the memory
  goes back to the operating system;
* fragmentation, and why a service that runs for a long time becomes larger;
* caches for each thread (tcmalloc, jemalloc, mimalloc), and the cost when a
  thread frees memory of another thread;
* arena allocation and bump allocation, object pools, `std::pmr`;
* huge pages for allocators (week 25), and the measurement of an allocator
  with `perf` and with allocation counters.

**Content, I/O:**

* the page cache, `read` and `write`, `mmap`, and `O_DIRECT` with aligned
  buffers;
* `fsync` and `fdatasync`, what is durable and when (week 31), and group
  commit;
* asynchronous I/O with `io_uring`: submission queues and completion queues,
  batches, registered buffers and polled I/O; liburing;
* the bandwidth and the latency of an NVMe SSD at different queue depths
  (Little's law again), measured with `fio`.

**Tasks (8):** a bump arena and `std::pmr` 1 · a size-class allocator 1 ·
caches for each thread 1 · a measurement of fragmentation 1 · `O_DIRECT` reads
with aligned buffers 1 · a log with group commit 1 · a reader with `io_uring`
at a queue depth 1 · the buffer pool of week 27 on `io_uring` 1

**Read:** mimalloc (Leijen, Zorn & de Moura, 2019); jemalloc; tcmalloc; Axboe,
*Efficient IO with io_uring*; Haas & Leis, *What Modern NVMe Storage Can Do,
and How to Exploit It* (VLDB 2023).

**Infrastructure:** The course machine must have an NVMe SSD that the grader
can use for `O_DIRECT` and `io_uring`. The sandbox must allow `io_uring`
(section 9).

### Week 40 — Capstone Project (new, complete)

Real performance work starts from a full program and a target, not from one
function. In the capstone, each student (or pair of students) receives a full
system of the course and a service-level goal. The student must reach the
goal.

**The task:** Select one system of the course: the LSM store of week 31, the
HNSW search of week 24, the route planner of weeks 18–20 or the query engine
of week 36. Run it as a service with a load generator. Make it reach a goal for
the throughput and the p99 latency on the course machine. All tests of the
system must still pass.

**Points (8):**

| Item | Points |
|---|---|
| A profile of the starting system that finds its bottleneck (`perf`, latency histograms) | 2 |
| The goal is reached. The grader measures it with new inputs and an open-loop load. | 3 |
| Correctness: the tests of the system, the sanitizers and a stress test | 1 |
| A short report (2 pages): what you measured, what you changed, what each change gave, and the counters that explain it | 2 |

**Rules:** The starting systems are the reference solutions of the earlier
weeks. Thus a student does not use their own earlier tasks. The report and a
talk of 10 minutes replace "Explain your `perf stat`" in this week.

**Read:** the USE method of Brendan Gregg; Dean & Barroso, *The Tail at
Scale* (CACM 2013).

## 8. Part VI — GPU Programs (weeks 41–48)

Part VI is a separate part after Part V. It does not change Parts III–V. It
takes the algorithms of the earlier parts to a processor that has thousands of
threads: reductions and scans, sort algorithms, hash tables, graphs, matrix
products, vector search and queries. Each week has the same format as before:
one chapter, a bonus section, figures and 8 tasks of 1 point.

| Week | Topic | Algorithms of earlier weeks | GPU skill |
|---|---|---|---|
| 41 | The GPU Model | the image blend (17), Little's law (33) | threads, warps, blocks, occupancy, the tools |
| 42 | Reductions and Scans | the best sum (3), the parallel scan (17), selection vectors (36) | coalesced access, shared memory, atomics, look-back |
| 43 | Sort Algorithms and Hash Tables | radix sort (35), hash tables (28) | histograms, scatter, merge path, compare-and-swap |
| 44 | Graphs | BFS (8), shortest paths (14, 18–20), union-find (15), PageRank (22) | frontiers, balance of the work |
| 45 | Matrix Units | tiles and the roofline (33) | tensor cores, FP16, BF16, FP8 |
| 46 | Vector Search | exact search, IVF and PQ (23), HNSW (24) | batches as matrix products, selection of the k best |
| 47 | Query Execution | columns, filters, joins (36), bit packing (37) | two-pass output, strings, fused kernels |
| 48 | More Than One GPU | external sort (35), asynchronous I/O (39) | streams, copies during kernels, collectives |

These are the tasks of the chapters:

| Week | Tasks |
|---|---|
| 41 | Blend two images · Which thread computes which pixel? · Busy lanes · The Mandelbrot set · How many blocks fit? · Three bugs · Many small sums · Bodies that attract each other |
| 42 | Count the sectors · The transpose with tiles · The sum of an array · The largest sum of a sublist · A scan in three steps · A scan in one pass · A filter in one pass · The depth of brackets |
| 43 | Histograms of four bytes · One step of a radix sort · The keys of a tile in order · The whole radix sort · Merge two sorted arrays · Insert millions of pairs · Search with buckets · Count the groups |
| 44 | One step of PageRank · Breadth-first search with pull · One round with a frontier · A thread for each edge · A search in both directions · The algorithm of Bellman and Ford · Near and far · Components |
| 45 | A product with tiles · A product with the matrix unit · The elements of a lane · Two buffers · Numbers in 8 bits · A scale for each block · A layout is a function · The fastest product |
| 46 | The nearest vector · The k best results · The new centroids · A search in lists · A search in codes · A search in a graph · The edges of the graph · An index of your choice |
| 47 | A filter and a sum · Copy the rows that stay · Copy strings · Unpack a column · Groups · A join · Search in strings · The full query |

The chapters were written on a laptop with an RTX 2060 (compute capability
7.5), and all tasks operate on it. Its clock is not stable. Thus the goals of
these weeks are provisional until the calibration on the GPU node. The code
for newer GPUs in the bonus of week 45 was compiled, but it did not run.

### The tools of Part VI

* **CUDA 13.5 with GCC 16 as the host compiler and `-std=c++23`.** CUDA 13.5
  is the first version that we tried with GCC 16. (The CUDA 13.1 toolkit
  accepts only GCC 15 and C++20.) CMake 4.2 does not know C++23 for NVCC. Thus
  the CMake file gives the option itself.
* **The C++ runtime of CUDA** (`cuda::stream`, `cuda::buffer`,
  `cuda::launch`, `cuda::std::span`) for the host code: it has types, it
  frees the memory by itself, and it has no hidden state. The kernels are
  `__global__` functions. Week 41 also shows the older style (`cudaMalloc`,
  `<<<blocks, threads>>>`), because most production code uses it.
* **Two presets:** `gpu` (optimized, for the tests and the benchmarks) and
  `gpu-debug` (assertions in the library, and each test runs in
  `compute-sanitizer`: `memcheck` for all tests, `racecheck` for the tests
  with shared memory). They take the places of `release` and `debug`.
* **Profilers:** Nsight Systems for the timeline, Nsight Compute for one
  kernel. Both have a command line, thus they also operate on a server.
* **Libraries to read and to compare with:** CUB and Thrust (in the toolkit),
  cuCollections, CUTLASS, cuVS, cuDF and NCCL. The tasks do not use them,
  except where the task is about the library.

### The GPU

* All tasks operate on compute capability 7.5 (Turing) or newer. The tasks of
  week 45 use FP16 and 8-bit integers in the tensor cores. The FP8 task is a
  conversion in software. Thus no task needs a data type that an older GPU
  does not have.
* Text and bonus sections can use newer hardware: asynchronous copies in
  hardware (8.0), clusters and the Tensor Memory Accelerator (9.0).
* The GPU nodes of the course must have compute capability 8.9 or newer. With
  9.0 or newer, the students can also try the code of the bonus sections.

### Week 41 — The GPU Model (complete)

**Content:** a processor for throughput: streaming multiprocessors, registers,
memory, and Little's law for the memory requests; the first program (buffers,
a stream, a kernel, copies); threads, warps, blocks and the grid; branches in
a warp, and the lanes that wait; registers and occupancy; the tools; the time
of a launch and of a copy.

**Tasks (8):** blend two images · which block, warp and lane · lanes that wait ·
the Mandelbrot set with new work for free lanes · how many blocks fit · three
bugs for compute-sanitizer · ten thousand small sums with one launch · all
pairs of bodies

**Bonus:** a lock on a GPU, and why it can stop a warp.

**Read:** Nickolls et al., *Scalable Parallel Programming with CUDA* (2008);
Aila & Laine, *Understanding the Efficiency of Ray Traversal on GPUs* (2009);
the CUDA Programming Guide.

### Week 42 — Reductions and Scans (complete)

**Content:** the memory requests of a warp and the sectors; an array of
structs against a struct of arrays; shared memory as a buffer; reductions
with lanes, warps and blocks, and with other operations than a sum; scans in a
warp, in a block and in a large array; one pass with decoupled look-back;
filters; CUB and Thrust.

**Tasks (8):** count the sectors of a warp · transpose with tiles · a
reduction · the best subarray as a reduction · a scan in three steps · a scan
in one pass · a stable filter · the depth of brackets with CUB

**Bonus:** a parser with a scan: the states of a machine as functions.

**Read:** Blelloch, *Prefix Sums and Their Applications* (1990); Harris,
Sengupta & Owens, *Parallel Prefix Sum (Scan) with CUDA* (2007); Merrill &
Garland, *Single-pass Parallel Prefix Scan with Decoupled Look-back* (2016).

### Week 43 — Sort Algorithms and Hash Tables (complete)

**Content:** histograms with atomics and with one histogram for each block;
one digit of radix sort: count, scan, scatter; the order in a block before the
scatter; one sweep for each digit (Onesweep); merge path; hash tables with
compare-and-swap, buckets of the size of a sector; groups: sort or hash.

**Tasks (8):** a histogram · one digit · sort in a block · the full radix sort ·
merge two sorted arrays · insert a million keys · find with buckets · count the
groups

**Bonus:** a bucketed cuckoo hash table.

**Read:** Adinets & Merrill, *Onesweep* (2022); Green, McColl & Bader, *GPU
Merge Path* (2012); Jünger et al., *WarpCore* (2020); Awad et al., *Better GPU
Hash Tables* (2021).

### Week 44 — Graphs (complete)

**Content:** a graph in CSR on the GPU, and the nodes with many neighbours;
BFS over all nodes and with a frontier; the balance of the edges with a scan
and a search; the change of direction; shortest paths with a near and a far
pile; road networks against social networks; connected components with an
atomic union-find.

**Tasks (8):** PageRank with a balance of the edges · BFS over all nodes · a
frontier without duplicates · the owner of an edge · the change of direction ·
Bellman-Ford with a frontier · near and far · components

**Bonus:** PHAST: all distances from one node of a road network, with the
contraction hierarchy of week 20.

**Read:** Merrill, Garland & Grimshaw, *Scalable GPU Graph Traversal* (2012);
Davidson et al., *Work-Efficient Parallel GPU Methods for Single-Source
Shortest Paths* (2014); Wang et al., *Gunrock* (2016); Delling et al., *PHAST*
(2011).

### Week 45 — Matrix Units (complete)

**Content:** the matrix product and its roof; tiles in shared memory; the
tensor core and WMMA; the instruction with 16 × 8 × 8 elements, and which lane
holds which element; double buffers and asynchronous copies; FP16, BF16 and
FP8, their ranges and their errors; layouts as functions (CuTe); CUTLASS.

**Tasks (8):** a product with tiles · a product with WMMA · the elements of a
lane · two buffers · numbers in 8 bits · a scale for each block · a layout is a
function · the fastest product

**Bonus:** the same product with CUDA Tile, clusters and the Tensor Memory
Accelerator.

**Read:** the documentation of CUTLASS and CuTe; Micikevicius et al., *FP8
Formats for Deep Learning* (2022).

### Week 46 — Vector Search (complete)

**Content:** exact search as a matrix product; the k best of each row;
k-means; inverted lists and the balance of the lists; product quantization
with tables in shared memory; a graph with a fixed degree (CAGRA), its search
and its construction; recall against queries per second.

**Tasks (8):** exact search in batches · the k best · one step of k-means · lists
in groups of 32 · a scan of product codes · the search in a graph · the graph
from the lists · the recall goal

**Bonus:** codes of one bit for each dimension.

**Read:** Johnson, Douze & Jégou, *Billion-scale similarity search with GPUs*
(2017); Ootomo et al., *CAGRA* (2024); the documentation of cuVS and of FAISS.

### Week 47 — Query Execution (complete)

**Content:** columns in the memory of the GPU, bitmaps for nulls; a filter and
the copy of the rows that stay; strings; compressed columns and the link to
the host; groups with more than one aggregate; a hash join in two passes; a
full query, one operator at a time and with fused kernels.

**Tasks (8):** a filter and a sum · copy the rows that stay · copy strings ·
unpack a column · groups · a join in two passes · search in strings · the full
query

**Bonus:** a kernel that the program compiles for one query.

**Read:** Shanbhag, Madden & Yu, *A Study of the Fundamental Performance
Characteristics of GPUs and CPUs for Database Analytics* (2020); the
documentation of cuDF.

### Week 48 — More Than One GPU

**Content:** the link to the host, pinned memory, and copies during a kernel;
data larger than the memory of the GPU; two GPUs and the rows at the border;
collectives and their cost model: broadcast, all-reduce in a ring, all-to-all;
NCCL; a sort and a graph search on more than one GPU.

**Tasks (8):** copy during the kernel · a sort larger than the memory · a border
between two GPUs · a broadcast tree · all-reduce in a ring · k-means with NCCL ·
a sort on all GPUs · the cost of a collective

**Tests with one GPU:** the tasks get a list of devices. If the computer has
only one GPU, the list has it more than one time, and each part has its own
memory and its own stream. NCCL accepts this since version 2.30 with
`NCCL_MULTI_RANK_GPU_ENABLE=1`. The speed goals need two GPUs.

**Bonus:** how a large model divides its work: data, tensors and layers.

**Read:** Thakur, Rabenseifner & Gropp, *Optimization of Collective
Communication Operations in MPICH* (2005); the documentation of NCCL.

### Week 49 — Simulating a Quantum Computer (optional)

This week is an additional chapter, and no other week needs it. It is also for
physics students who work with quantum computing.

**Content:** the state of n qubits as an array of 2^n complex numbers; a gate
as a 2 × 2 matrix on pairs with the distance 2^k; small distances in one
register; all cores; blocks for the cache, and gates that become one larger
gate; the same loops on the GPU, and the limit of its memory (29 qubits with
single precision need 4.3 GB); Grover's search; the quantum Fourier transform
and its relation to the FFT; MaxCut with QAOA.

**The physics is in notes.** The chapter needs only complex numbers and
matrices of 2 × 2. Separate notes explain the physics: qubits and
superposition, Dirac notation, measurement and the Born rule, gates as unitary
operators, entanglement, and interference. A reader can go past each note
and still do all tasks.

**The chapter must say clearly:** the simulation has no quantum speedup. For N
items, Grover's search uses about √N steps on a quantum computer, but the
simulation does about N·√N work. A usual search does N.

**Tasks (8):** one gate · the gate with AVX2 · all cores · blocks and fused
gates · the gate on the GPU · Grover's search · the quantum Fourier transform,
with an FFT as the check · MaxCut with QAOA

**Tests:** the sum of all probabilities stays 1; a gate and then its inverse
give the start state again; small circuits agree with full matrices.

**Bonus:** the state on two GPUs, where a gate on the highest qubit needs an
exchange (this uses week 48).

**Read:** Grover, *A fast quantum mechanical algorithm for database search*
(1996); Farhi, Goldstone & Gutmann, *A Quantum Approximate Optimization
Algorithm* (2014); Häner & Steiger, *0.5 Petabyte Simulation of a 45-Qubit
Quantum Circuit* (2017); the documentation of cuQuantum.

### Infrastructure

One GPU node for development and a different GPU node for the grader. The
rules are the same as for the CPU grader: a sandbox, new inputs and calibrated
goals. The sandbox shows only the device files of the GPU
(`/dev/nvidia*`) and has no network. The grader runs the tests in `gpu-debug`
and in `gpu`, and then the benchmarks. A student without an NVIDIA GPU uses
the development node through SSH.

## 9. Infrastructure

### Course machine

* x86-64 on bare metal. Virtual machines frequently hide the performance
  counters, and they add noise. (The goals of Parts III–IV were calibrated on a
  shared virtual machine with 4 cores. Calibrate them again on the course
  machine with `cpp/CALIBRATION.md`.)
* AVX2 and AVX-512 (F, VL, BW, DQ; VBMI2 for byte compress), BMI2 and SSE4.2.
  Older Intel server CPUs decrease the clock for 512-bit instructions. Ice Lake
  and later, and AMD Zen 4 and 5, decrease it almost not at all.
* At least 16 physical cores for the tasks on parallel scale, and memory for
  the data sets.
* **NUMA:** Weeks 25 and 39 teach NUMA placement. A machine with one socket
  cannot show it. Use a machine with two sockets, or an AMD EPYC with NPS2 or
  NPS4, at least for the development server.
* An NVMe SSD for the I/O tasks of week 39.
* `kernel.perf_event_paranoid` set to 2. Then students can use `perf`.
* GCC 16, Clang with the OpenMP runtime of LLVM (for the `tsan` preset), Intel
  SDE and bubblewrap.
* **The queue of the grader:**
  * It reserves cores for each job and pins the threads of the job.
  * It runs `cpp/grader/grade.sh`: the sandbox, the sanitizer builds, and the
    benchmarks with new inputs, 3 runs for each goal.
  * It runs as a user without privileges, with a memory limit (cgroups).
  * For week 39, it allows `io_uring` and a scratch file on the SSD in the
    sandbox.

### Development server

Some students do not have an x86 computer with AVX2, for example students
with Apple silicon laptops (Intel SDE does not run on them). These students
use a remote x86 machine to build, to use gdb and to use `perf`. Keep this
machine separate from the machine of the grader. Then interactive work does
not change the measurements.

### Template repository

* CMake presets (`debug`, `tsan`, `fuzz`, `release`), doctest, and scripts
  that download the data.
* For each task: a skeleton and a scalar reference implementation.
* **CI** (`.github/workflows/cpp.yml`):
  * GCC 16 builds of `release` and `debug`, with warnings as errors;
  * the ThreadSanitizer build;
  * the tests that the starting code must pass (week 17, the data loaders);
  * the benchmark harness;
  * the grader in its sandbox on week 17.
* **To do:** a private CI job that sends the reference solutions through the
  grader. Then the job does a check of each change of a benchmark against them.
  GitHub-hosted runners possibly do not have AVX-512. Thus the AVX-512 tests
  run on the course machine or under Intel SDE.
* The data loaders treat each file as input. They check each number, and they
  allocate no memory from a count without a check (the tests `w18.loader` and
  `w23.loader`).

### Data sets

| Data | Weeks | Licence |
|---|---|---|
| DIMACS 9th Challenge road networks (New York; all of the USA for stress tests) | 18–20 | public domain (from US Census TIGER/Line) |
| SNAP web graphs (web-Google) | 22 | free to use, with a citation |
| English Wikipedia articles | 21, 37 | CC BY-SA |
| SIFT10K and SIFT1M (TEXMEX) | 23–24 | examine the terms |
| OpenStreetMap extract of Finland | 30 | ODbL: attribution, share-alike for derived databases |
| RouteViews and APNIC BGP tables | 29 | public |
| Synthetic key-value workloads (a generator in the style of YCSB) | 26–32 | ours |
| Tables like TPC-H from a generator (`dbgen` of DuckDB) | 36 | ours (generated) |

**To do when the course publishes the data:**

1. Put a copy of each file on a course server.
2. Pin one version of each file. (The BGP table changes each day.)
3. Add a SHA-256 check of each file to the download scripts.

Now the scripts download from the original sites over HTTP and FTP without
checks, because no course uses the template yet.

## 10. Site integration

* **Complete:**
  * the collections `_material_1`–`_material_6` with `lang: en`, and the
    Finnish original in `_osa_1` and `_osa_2`;
  * the English interface (navigation, chapter header, search, code blocks,
    zen mode, figure player);
  * chapters 1–47 with their figures;
  * a renderer for the figures that draws in a worker with WebGL 2, and an SVG
    version for browsers without it;
  * each page loads only the figure scripts of its figures, and the URL of an
    asset contains a hash of its content (`_scripts/asset-data.py`).
* **Chapter files:** each chapter is a file, for example `_material_5/33.md`:

  ```yaml
  ---
  title: 33. The CPU in Depth and How to Measure
  slug: week33
  glyph: osa14
  sections:
    - Good measurements
    - Latency distributions
  ---
  ```

* **Figures:** each chapter has a module, for example `viz-perf.js` (week 33)
  or `viz-columns.js` (week 47). Each figure registers itself.
  `_data/assets.yml` connects each figure to its module. Each chapter also has
  a glyph `c-weekNN` in `_includes/icons.html`.
* **New pages:** see section 14.

## 11. Sequence of work

1. Prepare the course machine and the grader: the queue, the sanitizers, Intel
   SDE and bubblewrap (`cpp/grader/`).
2. Calibrate the goals of weeks 17–32 again on the course machine.
3. Write Part V in sequence (complete). Week 33 was first, because it gives
   the measurement method of the part. The starting systems of the capstone
   are the reference solutions of earlier weeks.
4. Write Part VI (section 8) after Part V (weeks 41–47 are complete).
5. At the same time as steps 3–4, translate Parts I–II (section 13) and write
   the course pages (section 14). Both are complete.
6. Measure the numbers that the chapters of weeks 38–47 still need, and
   calibrate the goals of weeks 37–48, on a quiet machine.

Each week gives:

* the chapter and its figures;
* 8 tasks with skeletons, tests, reference solutions and calibrated goals;
* benchmarks that use `tira::compare_fresh` for each goal;
* at least 5 exam questions, and the questions for "Explain your `perf stat`".

## 12. Open questions

* Are the checks "Explain your `perf stat`" talks, or written answers under
  supervision? The number of students and of teaching assistants decides.
* Do students do the capstone alone or in pairs?
* Which variants does each task get (section 4)?

## 13. Translation of Parts I–II to English and C++ (complete)

Parts I–II (*Osa I–II*, weeks 1–16) are now in English and in C++. Thus the
full course uses one language and one programming language. A switch above each
code block and in each figure with code shows the Python version. All 128
tasks have starting code and tests in `cpp/week01/`–`cpp/week16/`. This was
the plan:

* **Language:** The chapters, the tasks, the exam and the pages will be in
  English. The chapters have the voice of a lecturer, as in Parts III–V
  (section 2.10). The Finnish version stays available until the English
  version has run one time.
* **C++ from week 1:** The C++ self-study chapter (section 3) becomes the
  start of Part I. The examples and the tasks change from Python to C++23.
  Where the material compares languages (lists, dictionaries, `set`), it
  compares the C++ standard library (`std::vector`, `std::unordered_map`,
  `std::set`, `std::map`) with Python. Many students know Python.
* **Code checks:** Compile and run each C++ example, as for the Python
  examples (`CORRECTIONS.md`). The outputs must agree with the text. Do not
  use outputs that depend on the implementation, for example the sequence of
  an unordered container. If such an output is necessary, put a label on it.
* **Tasks:** All 128 tasks change to C++. If a task only must give a correct
  output in a time limit, it can stay on CSES, because CSES accepts C++. Set
  the time limits again for C++. Tasks that compare speed go to the grader of
  Parts III–V.
* **Figures:** The interactive figures replay the code of the course. When an
  example changes from Python to C++, the figure must replay the new code. The
  code panels already show C++ with colours.
* **Sequence:** Part I first. Then the first students of the C++ version can
  start from week 1.

## 14. Course logistics (for Parts III–V, and later Part VI)

The English front page shows all parts, and the English course pages are
complete (`pages/`). The Finnish front page and its pages are in `fi/`. The
teachers must still give the dates, the rooms, the names, the Discord channels
and the addresses of the machines (`_data/schedule.yml` has the dates). The
teachers must also accept the rules, the points and the grades. These are the
pages:

* **Completion:** the points for each week (8), the minimum of 5 points for
  each week, the grade limits, the exam, and what each grade must have
  (section 4).
* **Schedule:** the publication date of each week, the deadline, the times of
  the lectures, and the exam dates of each part.
* **Submissions and grades:** how to submit; what the grader does (the
  sandbox, the task files that it takes, new inputs, 3 runs for each goal);
  where to see the results; and the tolerance of the goals
  (`cpp/grader/README.md`, `cpp/CALIBRATION.md`).
* **The course machine and the development server:** how a student receives access,
  the rules of use, and what to do without an x86 computer with AVX2.
* **Rules for AI and for collaboration:** what is allowed, the checks "Explain
  your `perf stat`", and what occurs if a student cannot explain the solution.
* **A Finnish–English glossary** for students from Osa I–II.
* **Contact and help:** Discord channels for Parts III–VI, and the teachers.
