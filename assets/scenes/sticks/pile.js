/* Where the sticks lie. Each one is a straight line from its labelled end (a) to the other end (b). Exactly the wanted pairs cross, and the heights are those of real
   sticks: each one lies as low as the sticks below it let it. */
"use strict";
const R = 0.060, HALF = 2.5, GAP = 0.63;
const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
/* rows: [x, y, angle] of each stick. order: from the lowest one to the highest one. swap: sticks whose label is at the other end */
function pile(rows, order, swap, at) {
  const S = rows.map(([x, y, a], i) => { if (swap.includes(i)) a += Math.PI; a = wrap(a); const d = [Math.cos(a), Math.sin(a)]; return { x: x + at, y, a, d, on: [], under: [], z: [R, R] }; }), done = [];
  for (const i of order) {
    const s = S[i], C = [[0, R], [1, R]];                                   // the ends can't be below the ground
    for (const j of done) { const o = S[j], k = s.d[0] * o.d[1] - s.d[1] * o.d[0], dx = o.x - s.x, dy = o.y - s.y, u = (dx * o.d[1] - dy * o.d[0]) / k, v = (dx * s.d[1] - dy * s.d[0]) / k; if (Math.abs(u) < HALF && Math.abs(v) < HALF) { const su = (u + HALF) / (2 * HALF), sv = (v + HALF) / (2 * HALF); C.push([su, o.z[0] + (o.z[1] - o.z[0]) * sv + 2 * R * 1.03]); s.on.push(j); o.under.push(i); (s.at ||= {})[j] = su; (o.at ||= {})[i] = sv; } }
    let best = null; for (const [p, h] of C) for (const [q, g] of C) if (p <= 0.5 && q >= 0.5 && q > p) { const m = (g - h) / (q - p), z0 = h - m * p, z1 = z0 + m; if (C.every(([r, f]) => z0 + (z1 - z0) * r > f - 1e-6) && (!best || z0 + z1 < best[0] + best[1])) best = [z0, z1]; } s.z = best; done.push(i);
  }
  return S;
}
/* 0: the graph of the chapter. 1: a cycle. 2: a larger pile for the reader. u is on v: an edge from u to v */
const PLACE = [0, 15, 30];
const SETS = [
  pile([[-0.105, 0.203, 1.746], [-1.5, 0.794, 0.094], [-3.007, -0.403, 0.898], [-0.738, -1.076, 0.656], [-2.66, -0.281, -0.899], [-4.835, -0.243, -1.171]], [5, 2, 1, 4, 0, 3], [0], PLACE[0]),
  (() => { const side = 0.98, S = [0, 1, 2].map((k) => { const a = wrap(1.75 + (k * 2 * Math.PI) / 3), d = [Math.cos(a), Math.sin(a)], n = [-d[1], d[0]], q = (side / Math.sqrt(3)), m = R * 1.03 / side; return { x: PLACE[1] - n[0] * q, y: n[1] * -q, a, d, on: [(k + 1) % 3], under: [(k + 2) % 3], z: [R, R + 2 * HALF * m] }; }); return S; })(),
  pile([[-1.864, -0.402, 1.03], [-3.582, -0.499, 2.056], [-4.103, 1.188, 3.704], [-0.332, -1.085, -0.747], [-2.771, 0.288, 5.358], [-2.912, 0.714, 3.919], [-5.521, 0.068, 1.603], [-1.216, 1.37, -0.397], [-0.2, -0.403, 4.438]], [6, 2, 1, 0, 5, 4, 3, 7, 8], [6, 0, 5], PLACE[2]),
];
/* The order in which the sticks are taken away: Kahn's algorithm. ready: sticks with nothing on them, the first one goes first */
function take(S) { const wait = S.map((s) => s.under.length), ready = [], out = []; wait.forEach((w, i) => { if (!w) ready.push(i); }); while (ready.length) { const i = ready.shift(); out.push(i); for (const j of S[i].on.slice().sort((a, b) => a - b)) if (--wait[j] === 0) ready.push(j); } return out; }
const poseOf = (s) => ({ x: s.x, y: s.y, z: (s.z[0] + s.z[1]) / 2, a: s.a, m: (s.z[1] - s.z[0]) / 2 });
/* The place number k in the row on the right */
const slot = (set, k) => { const gap = set === 2 ? 0.425 : GAP, n = SETS[set].length; return { x: PLACE[set] + 3.98 + (k - (n - 1) / 2) * gap, y: 0.12, z: R, a: Math.PI / 2, m: 0 }; };
if (typeof module !== "undefined") module.exports = { SETS, take, poseOf, slot, R };
