# <system>: <the rate it reached at the start> → <the rate it reaches now>

<Your name or names, the date.>
<The machine: CPU, cores, memory, kernel, compiler. The build: the preset, and the archive that you hand in.>

<!--
Two pages when printed, with the tables and one figure. Write for somebody who
knows the course, but not your system. Each number says what was measured, with
which command, and how much it changed from run to run. Delete all lines in < >
and this comment. report-example.md is this template, filled in for the worked
example of the chapter.
-->

## 1. The goal

| | goal | start | now |
| --- | --- | --- | --- |
| highest rate with a p99 below the limit | | | |
| p99 at the rate of the goal | | | |
| requests that got no answer | | | |

<Two or three sentences: what the service does, what limited it at the start, and what limits it now.>

## 2. How we measured

<The commands, the length of a run, the number of runs and their seeds, and what else ran on the machine. The
smallest and the largest result of the same experiment: a change that is smaller than this difference is no result.>

## 3. The bottleneck of the starting system

<The table of the USE method for the resources that matter: cores, memory, locks, queues, the disk.>

| resource | utilization | saturation | errors |
| --- | --- | --- | --- |
| | | | |

<The profile that shows the bottleneck: a flame graph, or the lines of `--profile wall` and `--profile cpu`. Say in one
sentence what the bottleneck is. Then say which experiment would have proved you wrong, and what it gave.>

## 4. What we changed

<One line for each change, in the sequence in which you made them. Also a change that gave nothing: say that you took
it out again.>

| | hypothesis | change | expected | highest rate | p99 at the goal | counter that explains it |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | | the starting system | | | | |
| 1 | | | | | | |

## 5. What it costs

<What the new system needs more of: memory, threads, code. What it does later than before. What a user could notice.>

## 6. The next bottleneck

<What limits the service now, how you know it, what you would try next, and why you stopped here.>
