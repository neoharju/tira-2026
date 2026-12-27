/* 192 water lilies in 24 boxes of 8, packed by Sort-Tile-Recursive, and the best-first search for the 10 nearest ones. The queue is ordered by the distance, and so is a wave on the water: it reaches everything at its distance. */
"use strict";
const LILIES = 192, ROOM = 8, WANT = 10;
const POND = (() => {
  const r = random(12), P = []; while (P.length < LILIES) { let best = null, far = -1; for (let k = 0; k < 6; k++) { const q = [(r() * 2 - 1) * 6.7, -2.95 + 6.35 * r()], d = P.reduce((m, p) => Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1])), 9); if (d > far) { far = d; best = q; } } P.push(best); }
  P.sort((a, b) => a[0] - b[0]); const out = [], B = []; for (let s = 0; s < LILIES; s += 4 * ROOM) { const S = P.slice(s, s + 4 * ROOM).sort((a, b) => a[1] - b[1]); for (let k = 0; k < S.length; k += ROOM) { const g = S.slice(k, k + ROOM); B.push([Math.min(...g.map((p) => p[0])), Math.min(...g.map((p) => p[1])), Math.max(...g.map((p) => p[0])), Math.max(...g.map((p) => p[1]))]); out.push(...g); } } return { P: out, B };
})();
const toBox = (b, q) => Math.hypot(Math.max(b[0] - q[0], 0, q[0] - b[2]), Math.max(b[1] - q[1], 0, q[1] - b[3]));
/* [the distance at which it leaves the queue, box or lily, its number] for everything that leaves the queue before the search is done */
function nearestOf(q) { const Q = POND.B.map((b, i) => [toBox(b, q), 0, i]), out = []; let n = 0; while (Q.length && n < WANT) { Q.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]); const e = Q.shift(); out.push(e); if (e[1]) n++; else for (let i = 0; i < ROOM; i++) { const p = POND.P[e[2] * ROOM + i]; Q.push([Math.hypot(p[0] - q[0], p[1] - q[1]), 1, e[2] * ROOM + i]); } } return out; }
