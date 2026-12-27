/* A branch as a pair of points on a railway. The times come from the table in week 33 (0.30, 3.55 and 0.54 ns for a value) and from its clock of 3.8 GHz: about 1.1 cycles for a value if the guess is right,
   25 more if it's wrong, and 2 cycles for a value without a branch. */
"use strict";
const CELLS = 20, EASY = 1.1, WRONG = 25, PLAIN = 2.0, DEEP = 0.74;
/* The counter with two bits: 2 and 3 mean that it guesses "less" */
function guesses(less) { let c = 2; return less.map((x) => { const g = c >= 2; c = clamp(c + (x ? 1 : -1), 0, 3); return g; }); }
function journey(less, branch) { const g = guesses(less), cells = []; let t = 0; less.forEach((x, i) => { const wrong = branch && g[i] !== x, from = t; t += branch ? EASY + (wrong ? WRONG : 0) : PLAIN; cells.push({ from, to: t, wrong, less: x, guess: g[i] }); }); return { cells, end: t, wrong: cells.filter((c) => c.wrong).length, branch }; }
/* The place of the train's front at the time t, in cells, and if it's on the wrong track */
function front(j, t) {
  if (t >= j.end) return { s: CELLS + (t - j.end) / (j.branch ? EASY : PLAIN), off: false, back: false }; if (t <= 0) return { s: 0, off: false, back: false };
  const i = j.cells.findIndex((c) => t < c.to), c = j.cells[i]; let u = t - c.from; if (!c.wrong) return { s: i + u / (c.to - c.from), off: false, back: false, i };
  if (u >= WRONG) return { s: i + (u - WRONG) / EASY, off: false, back: false, i, done: true }; u /= WRONG; const s = u < 0.24 ? DEEP * (1 - (1 - u / 0.24) ** 3) : u < 0.36 ? DEEP : DEEP * (1 - smooth(0.36, 0.95, u)); return { s: i + s, off: true, back: u > 0.30, i, deep: u < 0.24 ? s : DEEP };
}
const RANDOM = (() => { for (let seed = 1; ; seed++) { const r = random(seed), a = Array.from({ length: CELLS }, () => r() < 0.5); if (a.filter((x) => x).length === CELLS / 2 && journey(a, true).wrong === 9) return a; } })();
const SORTED = [...RANDOM].sort((a, b) => b - a);
