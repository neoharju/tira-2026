# links: …<!--?links-v0-max--> → …<!--?links-v5-max--> requests per second

The teacher of the course, week 40.
Intel Core i7-10875H (8 cores, 16 threads), 64 GB, Linux 7.0, GCC 16.2. Preset `release`, folder `cpp/week40/links`.

## 1. The goal

| | goal | start (v0) | now (v5) |
| --- | --- | --- | --- |
| highest rate with a p99 below 2 ms | 200,000/s | …<!--?links-v0-max-->/s | …<!--?links-v5-max-->/s |
| p99 at 200,000/s | 2 ms | …<!--?links-v0-p99-goal--> | …<!--?links-v5-p99-goal--> |
| requests without an answer at 200,000/s | 0.1 % | …<!--?links-v0-lost-goal--> | …<!--?links-v5-lost-goal--> |

The service sends a visitor from a short link to its long address, counts the click, and writes a line into a log. At the
start, one lock protected all of this, and the worker with the lock made a system call for nearly every request.
Now the limit is …<!--?links-v5-limit-->.

## 2. How we measured

`w40_sweep links:0 links:1 links:2 links:3 links:4 links:5` for the highest rates, and `w40_bench links:N --rate 200000
--use` for the rest: 5 seconds for each run, 3 runs with the seeds of `TIRA_SEED=random`, nothing else on the machine.
The same version gave highest rates between …<!--?links-spread-lo--> and …<!--?links-spread-hi-->, so we do not call a
change of less than …<!--?links-spread--> a result.

## 3. The bottleneck of the starting system

At …<!--?links-v0-use-rate--> requests per second, just below the point where v0 falls behind:

| resource | utilization | saturation | errors |
| --- | --- | --- | --- |
| cores | …<!--?links-v0-use-cores--> of 8 | …<!--?links-v0-use-ready--> waiting for a core | 0 |
| the lock of the service | …<!--?links-v0-use-lock--> of the time | …<!--?links-v0-use-lock-queue--> workers wait for it | 0 |
| the queue of the dispatcher | | …<!--?links-v0-use-queue--> requests | 0 rejected: it has no limit |

`--profile cpu` shows where the cores work, and most of them do not work at all. `--profile wall` shows where the threads
are: …<!--?links-v0-wall-lock--> of the time of the workers is the wait for the lock, and …<!--?links-v0-wall-write--> is
the system call `write` for the line of the log, which happens with the lock. So the bottleneck is the lock, and what makes
it slow is the log.

The experiment that could prove us wrong: with the log in `/dev/null`, the system call is still there, but the file system
is not. If the disk were the problem, the service would now be fast. It gave …<!--?links-v0-devnull-->.

## 4. What we changed

| | hypothesis | change | expected | highest rate | p99 at the goal | counter that explains it |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | | the starting system | | …<!--?links-v0-max--> | …<!--?links-v0-p99-goal--> | |
| 1 | a system call for each click, with the lock | the log has a buffer and its own thread | the lock is short, so the rate grows by a factor of …<!--?links-v1-expected--> | …<!--?links-v1-max--> | …<!--?links-v1-p99-goal--> | `write` calls per second, at 20,000/s: …<!--?links-v0-writes--> before, …<!--?links-v1-writes--> after |
| 2 | each request wakes a sleeping worker | a worker takes its share of all requests that wait, and looks at the queue for 50 µs before it sleeps | fewer sleeps, and a higher latency at high rates | …<!--?links-v2-max--> | …<!--?links-v2-p99-goal--> | sleeps per request, at 20,000/s: …<!--?links-v1-sleeps--> before, …<!--?links-v2-sleeps--> after |
| 3 | all workers want the same lock | 64 parts with 64 locks | the workers seldom meet | …<!--?links-v3-max--> | …<!--?links-v3-p99-goal--> | the part of the time that the workers wait for a lock: …<!--?links-v2-wall-lock--> before, …<!--?links-v3-wall-lock--> after |
| 4 | the page with the top ten holds up a worker and its batch | a thread makes the page 4 times per second | the tail gets shorter, the rate stays | …<!--?links-v4-max--> | …<!--?links-v4-p99-goal--> | p99.9 at 20,000/s: …<!--?links-v3-p999--> before, …<!--?links-v4-p999--> after |
| 5 | above the limit, the queue grows for ever | a queue with room for 2,000 requests | nothing changes at the goal. Above it, the others keep their latency | …<!--?links-v5-max--> | …<!--?links-v5-p99-goal--> | rejected at twice the highest rate: …<!--?links-v5-rejected--> |

## 5. What it costs

The lines of the log arrive up to 10 ms later. If the service crashes, the lines of the last 10 ms are lost, because they
are still in its buffer. (If the computer loses its power, v0 and v5 both lose more than that: `write` only copies the
lines into the page cache.) The page with the top ten is up to a quarter of a second old. The workers look at an empty
queue for 50 µs before they sleep, so the service uses …<!--?links-v5-idle-cores--> cores at a low rate, where v0 used
…<!--?links-v0-idle-cores-->. The new parts have about 200 lines, and one of them, the dispatcher, is not easy to read.

## 6. The next bottleneck

Now …<!--?links-v5-limit--> is the limit. We stopped here, because the service has reached its goal with
…<!--?links-v5-room--> to spare.
