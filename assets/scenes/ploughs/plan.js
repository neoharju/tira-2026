/* A field with 32 strips of snow and four ploughs. The time for a strip is the depth of its snow. */
"use strict";
const STRIPS = 32, PLOUGHS = 4;
/* The drift of the story: the four quarters of the field take 35, 20, 11 and 6.5 */
const drift = () => Array.from({ length: STRIPS }, (_, i) => 5.52 * Math.exp(-0.0701 * i));
/* size 0: equal parts, otherwise the ploughs take the next piece with this many strips. A job: which strip, by whom, from when to when, and whether it goes away from us */
function plan(deep, size) {
  const jobs = [], free = Array(PLOUGHS).fill(0), runs = Array(PLOUGHS).fill(0), last = Array(PLOUGHS).fill(-1); const work = (p, i) => { jobs.push({ i, p, from: free[p], to: free[p] + deep[i], away: runs[p]++ % 2 === 0, last: last[p] }); free[p] += deep[i]; last[p] = i; };
  if (!size) for (let i = 0; i < STRIPS; i++) work(Math.floor((i * PLOUGHS) / STRIPS), i); else for (let next = 0; next < STRIPS; next += size) { let p = 0; for (let k = 1; k < PLOUGHS; k++) if (free[k] < free[p] - 1e-9) p = k; for (let i = next; i < Math.min(STRIPS, next + size); i++) work(p, i); }
  return { jobs, free, end: Math.max(...free), first: Math.min(...free) };
}
