/* The graph, the fuses as curves of the same length on the snow, and the search. The state of everything is a function of the time t: one unit is the time in
   which the fire runs along one fuse. So each picture can be drawn from t alone, forwards and backwards. */
"use strict";
const NODES = [[-1.55, 0.25], [-4.25, 1.75], [0.45, 2.55], [0.35, -2.2], [-4.45, -1.3], [3.25, 1.35], [3.1, -1.55], [5.9, 2.3], [6.0, -0.65], [-2.1, -2.75]], N = NODES.length;
/* a, b, how the curve swings: one bow (first number) and two bows (second number), as shares */
const EDGES = [[0, 1, -1, 0.35], [0, 2, 0.25, 1], [0, 3, -0.3, 1], [1, 4, 0.2, 1], [2, 5, 1, -0.3], [3, 6, -1, 0.3], [5, 6, -1, 0.12], [5, 7, -0.2, 1], [5, 8, 0.15, -1], [6, 8, -1, -0.25], [7, 8, 1, 0.2]], M = EDGES.length;
const WALL = 0.43, LONG = 3.02, POINTS = 64;      // the radius of a lantern at the bottom, the length of each fuse from wall to wall, points of a curve
const CURVES = EDGES.map(([a, b, one, two], e) => {
  const A = NODES[a], B = NODES[b], d = [B[0] - A[0], B[1] - A[1]], l = Math.hypot(...d), t = [d[0] / l, d[1] / l], n = [-t[1], t[0]], from = [A[0] + t[0] * WALL, A[1] + t[1] * WALL], far = l - 2 * WALL, many = 400;
  const at = (u, k) => { const w = k * (one * Math.sin(Math.PI * u) + two * Math.sin(2 * Math.PI * u) * 0.62) + 0.022 * Math.sin(u * 17 + e * 2) * Math.sin(Math.PI * u), x = u * far + 0.06 * k * Math.sin(4 * Math.PI * u + e); return [from[0] + t[0] * x + n[0] * w, from[1] + t[1] * x + n[1] * w]; };
  const long = (k) => { let s = 0, p = at(0, k); for (let i = 1; i <= many; i++) { const q = at(i / many, k); s += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; } return s; };
  let lo = 0, hi = 4; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (long(m) < LONG) lo = m; else hi = m; }      // the bow is as large as the length needs it
  const P = [], step = LONG / (POINTS - 1); let s = 0, p = at(0, lo); P.push(p); for (let i = 1; i <= many * 4 && P.length < POINTS; i++) { const q = at(i / (many * 4), lo), h = Math.hypot(q[0] - p[0], q[1] - p[1]); while (s + h >= step * P.length - 1e-9 && P.length < POINTS) { const f = (step * P.length - s) / h; P.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); } s += h; p = q; }
  while (P.length < POINTS) P.push(at(1, lo)); return P;
});
const onCurve = (e, s) => { const x = Math.min(1, Math.max(0, s)) * (POINTS - 1), i = Math.min(POINTS - 2, Math.floor(x)), f = x - i, P = CURVES[e]; return [P[i][0] + (P[i + 1][0] - P[i][0]) * f, P[i][1] + (P[i + 1][1] - P[i][1]) * f]; };
/* Breadth-first search: the distance of each node from the start, Infinity if there's no way */
function search(start) { const dist = NODES.map(() => Infinity), queue = [start]; dist[start] = 0; for (const v of queue) for (const [a, b] of EDGES) { const w = a === v ? b : b === v ? a : -1; if (w >= 0 && dist[w] === Infinity) { dist[w] = dist[v] + 1; queue.push(w); } } return dist; }
/* The fires on the fuses at any time: { e, from: 0 or 1 (the end where it starts), t0, t1 }. A fuse between two nodes with the same distance has two fires, and they meet in the middle. */
function fires(dist) { const F = []; EDGES.forEach(([a, b], e) => { const p = dist[a], q = dist[b]; if (p === Infinity) return; if (p === q) F.push({ e, from: 0, t0: p, t1: p + 0.5 }, { e, from: 1, t0: p, t1: p + 0.5 }); else F.push(p < q ? { e, from: 0, t0: p, t1: p + 1 } : { e, from: 1, t0: q, t1: q + 1 }); }); return F; }
if (typeof module !== "undefined") module.exports = { NODES, EDGES, CURVES, search, fires, LONG, onCurve };
