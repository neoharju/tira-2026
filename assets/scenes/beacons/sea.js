/* The rocks, the list, and the way of the boat. This file also runs in node (ideas/beacons-lab/check.js). */
"use strict";
/* x to the right, y away from us, and the size of the rock. The first five have the lighthouses 1 to 5, and the sixth one gets the 6 */
const ROCKS = [[-3.5, -2.55, 1.0], [-6.5, 1.25, 1.06], [-0.9, 2.75, 1.0], [2.0, -1.95, 1.08], [6.4, 0.55, 1.0], [-3.1, 0.30, 0.96], [3.3, 3.05, 0.94], [5.5, -2.75, 0.98], [-0.75, -1.35, 0.86], [-6.9, -2.55, 0.9]], N = ROCKS.length;
const LAMP = 1.735, HITS = 1.27, NEAR = 0.17;                                             // the height of a lamp, where its light meets the next tower, and the radius of the tower there
const apart = (a, b) => Math.hypot(ROCKS[b][0] - ROCKS[a][0], ROCKS[b][1] - ROCKS[a][1]), towards = (a, b) => Math.atan2(ROCKS[b][1] - ROCKS[a][1], ROCKS[b][0] - ROCKS[a][0]);
/* The list in each step: the rocks in order, and the number on each of them */
const FIRST = { list: [0, 1, 2, 3, 4], names: [1, 2, 3, 4, 5, 0, 0, 0, 0, 0] }, WITH6 = { list: [0, 1, 5, 2, 3, 4], names: [1, 2, 3, 4, 5, 6, 0, 0, 0, 0] }, WITHOUT4 = { list: [0, 1, 5, 2, 4], names: [1, 2, 3, 0, 5, 6, 0, 0, 0, 0] };
/* The boat goes from rock to rock beside the light. It passes each lighthouse on the inner side of the turn and stops in front of the last one */
function route(list) {
  const P = [], C = list.map((i) => ROCKS[i]), unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, side = (i, x, y) => { const r = 0.98 * C[i][2] + 0.16, l = Math.hypot(x, y) || 1; return [C[i][0] + (r * x) / l, C[i][1] + (r * y) / l]; };
  C.forEach((c, i) => { const a = i ? unit(C[i - 1], c) : null, b = i + 1 < C.length ? unit(c, C[i + 1]) : null; if (!a) P.push(b ? side(i, b[0] * 0.75 + b[1] * 0.66 * (b[0] < 0 ? -1 : 1), b[1] * 0.75 - b[0] * 0.66 * (b[0] < 0 ? -1 : 1)) : side(i, 0.5, -1)); else if (!b) P.push(side(i, -a[0], -a[1])); else P.push(side(i, b[0] - a[0], b[1] - a[1])); });
  /* a smooth line through these points: Catmull-Rom with the tangents along the light */
  const T = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], d = unit(a, b); return d; }), L = []; if (P.length === 1) return { points: [P[0], [P[0][0] + 0.01, P[0][1]]], long: 0.01, stops: [0] };
  const stops = [0]; let long = 0; for (let i = 0; i + 1 < P.length; i++) { const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) * 0.9, m = 60; for (let j = i ? 1 : 0; j <= m; j++) { const t = j / m, a = 2 * t ** 3 - 3 * t * t + 1, b = t ** 3 - 2 * t * t + t, c = 3 * t * t - 2 * t ** 3, d = t ** 3 - t * t, q = [0, 1].map((k) => a * P[i][k] + b * l * T[i][k] + c * P[i + 1][k] + d * l * T[i + 1][k]); if (L.length) long += Math.hypot(q[0] - L[L.length - 1][0], q[1] - L[L.length - 1][1]); L.push([...q, long]); } stops.push(long); }
  return { points: L, long, stops };
}
/* Where the boat is after this distance, and where it's heading */
function sail(r, d) { const P = r.points; let i = 1; while (i < P.length - 1 && P[i][2] < d) i++; const a = P[i - 1], b = P[i], t = Math.min(1, Math.max(0, (d - a[2]) / Math.max(1e-6, b[2] - a[2]))), c = P[Math.max(0, i - 3)], e = P[Math.min(P.length - 1, i + 2)]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(e[1] - c[1], e[0] - c[0])]; }
/* The best free rock for a new element between a and b: near the click, and its light must not run past another lighthouse */
function clear(a, b, list) { let best = 9; for (const i of list) { if (i === a || i === b) continue; const p = ROCKS[i], q = ROCKS[a], d = [ROCKS[b][0] - q[0], ROCKS[b][1] - q[1]], l = d[0] ** 2 + d[1] ** 2, t = Math.min(1, Math.max(0, ((p[0] - q[0]) * d[0] + (p[1] - q[1]) * d[1]) / l)); best = Math.min(best, Math.hypot(q[0] + d[0] * t - p[0], q[1] + d[1] * t - p[1])); } return best; }
function free(a, b, list, x, y) { let best = -1, value = -1e9; for (let i = 0; i < N; i++) { if (list.includes(i)) continue; const room = Math.min(clear(a, i, list), b < 0 ? 9 : clear(i, b, list)), v = Math.min(room, 0.9) * 6 - Math.hypot(ROCKS[i][0] - x, ROCKS[i][1] - y); if (v > value) { value = v; best = i; } } return best; }
if (typeof module !== "undefined") module.exports = { ROCKS, N, FIRST, WITH6, WITHOUT4, route, sail, clear, free, apart, towards };
