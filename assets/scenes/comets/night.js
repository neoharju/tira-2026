/* Comets over one night. Each of them can be seen from a start to an end, in twelfths of an hour, and a telescope can only follow one at a time. */
"use strict";
const NIGHT = 144, LANES = 7;
const RULES = { short: (a, b) => a.end - a.start - (b.end - b.start) || a.start - b.start, first: (a, b) => a.start - b.start, end: (a, b) => a.end - b.end };
/* The rule takes a comet, all that overlap with it are out, and then it chooses again */
function choose(comets, rule) { const taken = []; for (const c of [...comets].sort(RULES[rule])) if (taken.every((t) => t.end <= c.start || c.end <= t.start)) taken.push(c); return taken.map((c) => c.i).sort((a, b) => comets[a].start - comets[b].start); }
/* The largest number, found without a greedy rule */
function most(comets) { const s = [...comets].sort((a, b) => a.end - b.end), best = [0]; s.forEach((c, i) => { let j = i; while (j > 0 && s[j - 1].end > c.start) j--; best.push(Math.max(best[i], best[j] + 1)); }); return best[s.length]; }
function comets(seed) { const r = random(seed), a = [], free = Array(LANES).fill(2); let i = 0; for (let n = 0; n < 60 && i < 15; n++) { const lane = Math.floor(r() * LANES), long = Math.round(r() < 0.3 ? 40 + 34 * r() : 13 + 20 * r()), start = free[lane] + Math.round(r() * 24); if (start + long > NIGHT - 2) continue; a.push({ i: i++, start, end: start + long, lane }); free[lane] = start + long + 7; } return a; }
/* In this night, the three rules find 3, 2 and 5 comets */
const COMETS = comets(3880);
