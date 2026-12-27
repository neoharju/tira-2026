/* A small HNSW graph of towns: 620 of them, on three layers with M = 6. All links are chosen among the nearest towns of the same layer with the usual rule: a link stays if the new town is nearer to us than to every town that we already have. */
"use strict";
const TOWNS = 620, X = 7.2, Y0 = -3.1, Y1 = 3.7;
/* The lake: below 0 is water */
const shore = (x, y) => { const u = (x - 0.5) / 2.35, v = (y - 0.55 - 0.18 * Math.sin(x * 1.4)) / 1.18, a = Math.atan2(v, u); return Math.hypot(u, v) - 1 + 0.13 * Math.sin(3 * a + 1) + 0.08 * Math.sin(5 * a + 2.2); };
const LAND = (() => {
  const r = random(8), P = []; while (P.length < TOWNS) { let best = null, far = -1; for (let k = 0; k < 7; k++) { const q = [(r() * 2 - 1) * X, Y0 + (Y1 - Y0) * r()]; if (shore(...q) < 0.05) continue; let d = 1e9; for (const p of P) d = Math.min(d, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2); if (d > far) { far = d; best = q; } } if (best) P.push(best); }
  const level = P.map(() => Math.min(2, Math.floor(-Math.log(1 - r()) / Math.log(6)))), D = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]);
  const links = [0, 1, 2].map((l) => { const L = P.map((_, i) => i).filter((i) => level[i] >= l), N = P.map(() => new Set()), most = l ? 6 : 8; for (const i of L) { const near = L.filter((j) => j !== i).sort((a, b) => D(i, a) - D(i, b)).slice(0, l ? 14 : 12), have = []; for (const j of near) { if (have.length >= most) break; if (have.every((h) => D(j, h) > D(j, i))) have.push(j); } for (const j of have) { N[i].add(j); N[j].add(i); } } return N.map((s) => [...s]); });
  return { P, level, links, tops: P.map((_, i) => i).filter((i) => level[i] === 2) };
})();
const reach = (i, q) => Math.hypot(LAND.P[i][0] - q[0], LAND.P[i][1] - q[1]);
/* Greedy: go to the best neighbour as long as it's nearer to q. The answer is the list of towns */
function walk(from, q, l) { const way = [from]; let at = from; for (;;) { let best = at; for (const j of LAND.links[l][at]) if (reach(j, q) < reach(best, q)) best = j; if (best === at) return way; way.push((at = best)); } }
const nearest = (q) => LAND.P.reduce((b, _, i) => (reach(i, q) < reach(b, q) ? i : b), 0);
function search(from, q) { const legs = []; let at = from; for (const l of [2, 1, 0]) { const way = walk(at, q, l); legs.push({ l, way }); at = way[way.length - 1]; } return { legs, end: at }; }
