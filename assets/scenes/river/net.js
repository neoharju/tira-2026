/* The network of the river: its graph, its landscape for a wide and for a narrow picture, its curves, and the water of each step.
   One unit of length is one unit of capacity. x goes to the right, y towards the viewer, z up. */
"use strict";
const EDGES = [[0, 1, 4], [0, 2, 6], [1, 2, 8], [1, 3, 3], [2, 4, 4], [3, 4, 5]];
/* The land between the rivers has four parts: 0 is beyond 0-1-3-4, 1 is inside 0-1-2, 2 is inside 1-3-4-2, 3 is beyond 0-2-4. Here are the parts to the
   left and to the right of each river, when we look downstream. The stream function is constant on each part, and the difference is the flow. */
const BANKS = [[0, 1], [1, 3], [2, 1], [0, 2], [2, 3], [0, 2]];
/* level: the height of each lake. Water runs downhill, so the start of an edge is always higher than its end. rim: how high the land around a lake is.
   open: the direction in which the first lake and the sea reach the edge of the picture. hills: x, y, size, height. */
const WIDE = {
  nodes: [[-45, 1], [-13, -25], [-9, 23], [25, -21], [48, 6]], lake: [8.6, 7.2, 7.4, 6.2, 8], level: [10.3, 7.5, 3.0, 3.6, 0], rim: [0.8, 1.6, 2.0, 1.4, 2.2], open: [Math.PI, 0], tall: 0,
  bend: [[[6, -15], [-16, -1]], [[6, 16], [-16, 3]], [[9, 13], [-7, -15]], [[13, -7], [-13, -3]], [[17, 7], [-10, 16]], [[13, 3], [-2, -13]]],
  label: [[0.46, -1], [0.46, 1], [0.52, -1], [0.4, -1], [0.56, 1], [0.44, -1]], cross: [0.7, 0.72, 0.3, 0.64, 0.34, 0.74], view: 124, tilt: 41, far: 150, look: [1.5, 0, 4], domain: [-88, -68, 176, 124],
  hills: [[21, 1, 11, 2.85], [-54, -44, 14, 3.35], [2, -53, 19, 4.35], [48, -52, 17, 4.85], [0, 0, 1, 0], [-56, 42, 13, 2.35], [44, 46, 15, 3.35], [12, 50, 10, 1.85]],
};
const TALL = {
  nodes: [[-1, -41], [16, -15], [-16, -7], [15, 18], [-1, 40]], lake: [7, 6.2, 6.4, 5.4, 6.8], level: [10.3, 7.5, 3.0, 3.6, 0], rim: [0.8, 1.6, 2.0, 1.4, 2.2], open: [-Math.PI / 2, Math.PI / 2], tall: 1,
  bend: [[[11, 3], [2, -11]], [[-11, 4], [-3, -12]], [[-9, 9], [12, -3]], [[5, 11], [4, -12]], [[-3, 15], [-12, -12]], [[-2, 11], [11, -7]]],
  label: [[0.46, -1], [0.46, 1], [0.5, -1], [0.47, 1], [0.56, -1], [0.44, 1]], cross: [0.74, 0.74, 0.3, 0.62, 0.32, 0.78], view: 58, tilt: 38, far: 130, look: [0, 2.6, 4], domain: [-44, -76, 88, 144],
  hills: [[1, 7, 7, 1.85], [38, -42, 12, 3.35], [-38, -36, 12, 3.35], [38, 3, 9, 2.85], [-38, 11, 9, 2.85], [36, 42, 12, 3.85], [-32, 46, 13, 3.85], [0, 0, 1, 0]],
};
const UNIT = 0.42, DROP = 0.62, FREE = 0.09, POINTS = 33, TILE = 4;      // height of a step, the least height of a waterfall, the bank above a full river
const curveOf = (L, [a, b], e) => {
  const P = L.nodes[a], Q = L.nodes[b], [s, t] = L.bend[e], C = [P, [P[0] + s[0], P[1] + s[1]], [Q[0] + t[0], Q[1] + t[1]], Q], at = (u) => { const v = 1 - u; return [0, 1].map((i) => v * v * v * C[0][i] + 3 * v * v * u * C[1][i] + 3 * v * u * u * C[2][i] + u * u * u * C[3][i]); };
  const fine = Array.from({ length: 401 }, (_, i) => at(i / 400)), s_ = [0]; for (let i = 1; i < fine.length; i++) s_.push(s_[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const len = s_[400], place = (d) => { let lo = 0, hi = 400; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s_[m] <= d) lo = m; else hi = m; } const k = (d - s_[lo]) / (s_[hi] - s_[lo] || 1); return [0, 1].map((i) => fine[lo][i] + (fine[hi][i] - fine[lo][i]) * k); };
  const c = { len, place, gate: L.lake[a] + 1, mouth: len - L.lake[b] - 0.9, points: Array.from({ length: POINTS }, (_, i) => [...place((len * i) / (POINTS - 1)), (len * i) / (POINTS - 1)]), normal(d) { const p = place(Math.max(0, d - 0.4)), q = place(Math.min(len, d + 0.4)), l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; } };
  c.turn = [a, b].map((n, i) => { const q = place(i ? len - L.lake[n] : L.lake[n]); return Math.atan2(q[1] - L.nodes[n][1], q[0] - L.nodes[n][0]); }); return c;
};
/* The brim of a bed: at its start it's as high as the lake, and at its end a full river still falls into the next lake. [start, end, height of one step]
   It doesn't move when somebody makes the bed wider. Then the steps get lower, and the land far from the bed stays as it is. */
const brimOf = (L, [a, b, first], cap) => { const top = L.level[a] + FREE, deep = first * Math.min(UNIT, (top - 0.15 - L.level[b] - DROP) / first); return [top, L.level[b] + DROP + deep + FREE, Math.min(UNIT, deep / cap)]; };
/* The same coast as in the shader, only for the choice of the tiles. */
const bumps = (t) => 1.9 * Math.sin(t * 0.11 + 1) + 1.1 * Math.sin(t * 0.23 + 4) + 0.5 * Math.sin(t * 0.53);
function coast(L, n, x, y) {
  let d = Math.hypot(x - L.nodes[n][0], y - L.nodes[n][1]) - L.lake[n];
  if (n === 0 || n === 4) { const along = L.tall ? y - L.nodes[n][1] : x - L.nodes[n][0], across = L.tall ? x : y; d = Math.min(d, (n ? -1 : 1) * along + (L.tall ? 7 : 8) + bumps(across + n * 9) + 0.01 * across * across * (L.tall ? 1.2 : 0.55)); }
  return d;
}
/* The largest flow from 0 to 4 (Edmonds and Karp), and the nodes that can still be reached from 0 afterwards. They're one side of a minimum cut. */
function maxFlow(cap) {
  const n = 5, room = EDGES.flatMap((_, e) => [cap[e], 0]);
  for (;;) {
    const from = Array(n).fill(-1), queue = [0]; from[0] = -2;
    for (const v of queue) room.forEach((r, i) => { const [a, b] = EDGES[i >> 1], [x, y] = i & 1 ? [b, a] : [a, b]; if (x === v && r > 0 && from[y] === -1) { from[y] = i; queue.push(y); } });
    if (from[4] === -1) return { flow: EDGES.map((_, e) => room[2 * e + 1]), left: from.map((f) => f !== -1) };
    const way = []; for (let v = 4; v;) { const i = from[v]; way.push(i); v = i & 1 ? EDGES[i >> 1][1] : EDGES[i >> 1][0]; }
    const add = Math.min(...way.map((i) => room[i])); for (const i of way) { room[i] -= add; room[i ^ 1] += add; }
  }
}
/* The line of a cut: from part 0 of the land to part 3, over each river that joins the two sides. It's a smooth curve with 32 points. */
function cutLine(L, curves, left) {
  const over = EDGES.map(([a, b], e) => (left[a] !== left[b] ? e : -1)).filter((e) => e >= 0), way = []; let part = 0;
  while (part !== 3) { const e = over.find((k) => !way.includes(k) && BANKS[k].includes(part)); if (e === undefined) break; way.push(e); part = BANKS[e][0] === part ? BANKS[e][1] : BANKS[e][0]; }
  const P = []; let from = 0; way.forEach((e, i) => {
    const c = curves[e], s = c.gate + (c.mouth - c.gate) * L.cross[e], p = c.place(s), n = c.normal(s), side = BANKS[e][0] === from ? 1 : -1, r = 6.5; from = side > 0 ? BANKS[e][1] : BANKS[e][0];
    if (!i) P.push([p[0] - n[0] * side * 30, p[1] - n[1] * side * 30], [p[0] - n[0] * side * 15, p[1] - n[1] * side * 15]); P.push([p[0] - n[0] * side * r, p[1] - n[1] * side * r], [p[0] + n[0] * side * r, p[1] + n[1] * side * r]);
    if (i === way.length - 1) P.push([p[0] + n[0] * side * 15, p[1] + n[1] * side * 15], [p[0] + n[0] * side * 30, p[1] + n[1] * side * 30]);
  });
  const at = (t) => { const k = Math.min(P.length - 2, Math.floor(t)), f = t - k, g = (i) => P[Math.max(0, Math.min(P.length - 1, i))]; return [0, 1].map((i) => { const [a, b, c, d] = [g(k - 1)[i], g(k)[i], g(k + 1)[i], g(k + 2)[i]]; return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }); };
  // Points at equal distances, then round corners, and equal distances again
  const even = (Q, n) => { const s = [0]; for (let i = 1; i < Q.length; i++) s.push(s[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1])); let k = 0; return Array.from({ length: n }, (_, j) => { const t = (j / (n - 1)) * s[s.length - 1]; while (k < s.length - 2 && s[k + 1] < t) k++; const f = (t - s[k]) / Math.max(1e-6, s[k + 1] - s[k]); return [0, 1].map((i) => Q[k][i] + (Q[k + 1][i] - Q[k][i]) * f); }); };
  let Q = even(Array.from({ length: 121 }, (_, i) => at((i / 120) * (P.length - 1))), 120); for (let r = 0; r < 60; r++) Q = Q.map((p, i) => (!i || i === Q.length - 1 ? p : [0, 1].map((k) => (Q[i - 1][k] + 2 * p[k] + Q[i + 1][k]) / 4)));
  return even(Q, 48);
}
