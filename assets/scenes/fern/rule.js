/* The rule of the fern: where the side leaves are on a stem, how long they are, and when they open. It's the same on each level, here and in the shaders. Also for node. */
"use strict";
const PAIRS = 10, SIDES = 2 * PAIRS, ALL = 1 + SIDES * (1 + SIDES * (1 + SIDES)), OF1 = 1 + SIDES * (1 + SIDES), OF2 = 1 + SIDES;   // 8421, 421, 21
const LENGTH = [0.71, 0.92, 1, 0.98, 0.92, 0.82, 0.70, 0.57, 0.43, 0.29].map((x) => 0.262 * x);
/* For each pair: the place on the stem (0 to 1), the length (the stem is 1), the angle to the stem */
const RULE = LENGTH.map((l, k) => [0.14 + 0.815 * (1 - 0.87 ** k) / (1 - 0.87 ** 9), l, 1.30 - 0.66 * (k / 9) ** 1.2, 0]);
const NS = 128, NG = 96, BEND = 0.34;
/* A stem while it opens: first it's rolled up like a snail shell, and the place where it opens moves from the bottom to the tip. y, z and the angle at NS places. */
function rolled(g) {
  const out = new Float32Array(4 * NS), front = -0.06 + 1.24 * g, many = 12; let y = 0, z = 0, a = 0;
  for (let i = 0; i < NS; i++) {
    out.set([y, z, a, 0], 4 * i); const h = 1 / (NS - 1) / many;
    for (let j = 0; j < many; j++) { const s = (i + (j + 0.5) / many) / (NS - 1), x = Math.min(1, Math.max(0, (front + 0.10 - s) / 0.20)), w = x * x * (3 - 2 * x), k = w * -0.42 + (1 - w) / (0.150 * (1 - s) + 0.019); a += k * h; y += Math.cos(a) * h; z += Math.sin(a) * h; }
  }
  return out;
}
const table = () => { const t = new Float32Array(4 * NS * NG); for (let j = 0; j < NG; j++) t.set(rolled(j / (NG - 1)), 4 * NS * j); return t; };
const mixed = (a, i) => { a = Math.imul(a ^ (i + 1), 0x9E3779B1) >>> 0; a = (a ^ (a >>> 15)) >>> 0; a = Math.imul(a, 0x85EBCA77) >>> 0; return (a ^ (a >>> 13)) >>> 0; };

/* A leaf: p the foot, m = [X, Y, Z] (to the side, along the stem, up from the leaf), size, grow (0 rolled up, 1 open), turn (the bend to the side), seed */
const A3 = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit: (a) => A3.mul(a, 1 / (Math.hypot(...a) || 1)), sum: (...l) => l.reduce((s, [a, k]) => A3.add(s, A3.mul(a, k)), [0, 0, 0]) };
/* All leaves that JavaScript looks at are open, so it only needs the last row of the table */
const OPEN = rolled(1);
function stem(a, s) {
  const x = Math.min(NS - 1.001, Math.max(0, s * (NS - 1))), i = Math.floor(x), f = x - i, c = [0, 1, 2].map((k) => OPEN[4 * i + k] * (1 - f) + OPEN[4 * i + 4 + k] * f), [X, Y, Z] = a.m, q = a.turn * s, up = [Math.cos(c[2]), Math.sin(c[2])], y = A3.sum([Y, up[0]], [Z, up[1]]), z = A3.sum([Z, up[0]], [Y, -up[1]]);
  return { p: A3.add(a.p, A3.sum([Y, a.size * c[0]], [Z, a.size * c[1]], [X, a.size * a.turn * s * s * 0.5])), m: [A3.sum([X, Math.cos(q)], [y, -Math.sin(q)]), A3.sum([y, Math.cos(q)], [X, Math.sin(q)]), z] };
}
function side(a, i) {
  const [s0, l, an] = RULE[i >> 1], sd = i & 1 ? 1 : -1, h = mixed(a.seed, i), v = [h & 1023, (h >>> 10) & 1023, (h >>> 20) & 1023].map((x) => x / 1023 - 0.5), s = s0 + v[0] * 0.012, { p, m } = stem(a, s), b = an + v[1] * 0.10;
  const Y = A3.unit(A3.sum([m[0], sd * Math.sin(b)], [m[1], Math.cos(b)], [m[2], 0.10 + v[2] * 0.16])), Z = A3.unit(A3.sum([m[2], 1], [Y, -A3.dot(m[2], Y)]));
  return { p, at: s, m: [A3.cross(Y, Z), Y, Z], size: a.size * l * (1 + v[2] * 0.10), grow: 1, turn: -sd * BEND, seed: h };
}

/* Motions that keep the form: x → s·R·x + b. Between two leaves it's a spiral round the one point that doesn't move */
const onto = (m, v) => A3.sum([m[0], v[0]], [m[1], v[1]], [m[2], v[2]]), back = (m, v) => [A3.dot(m[0], v), A3.dot(m[1], v), A3.dot(m[2], v)], flip = (m) => [0, 1, 2].map((i) => [m[0][i], m[1][i], m[2][i]]), times = (a, b) => b.map((c) => onto(a, c));
function flight(C, D) {
  const s = D.size / C.size, R = times(D.m, flip(C.m)), b = A3.add(D.p, A3.mul(onto(R, C.p), -s)), M = [0, 1, 2].map((j) => A3.add([0, 1, 2].map((i) => (i === j ? 1 : 0)), A3.mul(R[j], -s)));
  const d = A3.dot(M[0], A3.cross(M[1], M[2])), x = [A3.dot(b, A3.cross(M[1], M[2])) / d, A3.dot(M[0], A3.cross(b, M[2])) / d, A3.dot(M[0], A3.cross(M[1], b)) / d];
  const w = [R[1][2] - R[2][1], R[2][0] - R[0][2], R[0][1] - R[1][0]], l = Math.hypot(...w), all = Math.atan2(l, R[0][0] + R[1][1] + R[2][2] - 1), n = l > 1e-9 ? A3.mul(w, 1 / l) : [0, 0, 1];
  return (t) => { const k = s ** t, a = all * t, c = Math.cos(a), e = Math.sin(a), Q = [0, 1, 2].map((j) => { const v = [0, 1, 2].map((i) => (i === j ? 1 : 0)); return A3.sum([v, c], [A3.cross(n, v), e], [n, n[j] * (1 - c)]); }); return (F) => ({ ...F, p: A3.add(x, A3.mul(onto(Q, A3.add(F.p, A3.mul(x, -1))), k)), m: times(Q, F.m), size: F.size * k }); };
}
/* The leaf above: the one whose side leaf i is exactly the leaf a */
function parent(a, i, seed, turn) { const c = side({ p: [0, 0, 0], m: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], size: 1, grow: 1, turn, seed }, i), m = times(a.m, flip(c.m)), size = a.size / c.size; return { p: A3.add(a.p, A3.mul(onto(m, c.p), -size)), m, size, grow: 1, turn, seed }; }

/* ------------------------------------------------------------------ the story */
const ramp = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
/* The way to the call that began last, if n calls have begun */
function way(n) { let r = Math.ceil(n) - 1; if (r < 1) return []; r -= 1; const a = Math.floor(r / OF1); r -= a * OF1; if (r < 1) return [a]; r -= 1; const b = Math.floor(r / OF2); r -= b * OF2; return r < 1 ? [a, b] : [a, b, r - 1]; }
const HERE = 1 + (1 + 12 * OF1) + (1 + 7 * OF2) + (1 + 14), FIRST = 0, SMALL = 4, LASTS = [7.6, 0.1, 9.4, 6.6, 3.8, 10.6, 0.1];
/* How many calls have begun: first one after the other, then faster and faster */
function calls(t) {
  const line = [[0.9, 0], [1.5, 1], [2.3, 2], [2.8, 3], [4.4, 23]]; if (t <= 0.9) return 0; if (t >= 4.4) return Math.min(442, 23 + 12.5 * (t - 4.4) + (419 - 12.5 * 4.8) * Math.min(1, (t - 4.4) / 4.8) ** 2.4);
  const k = line.findIndex((p) => p[0] > t); return line[k - 1][1] + (line[k][1] - line[k - 1][1]) * (t - line[k - 1][0]) / (line[k][0] - line[k - 1][0]);
}
function story(step, t) {
  const s = { grow: 1, ghost: 0, drawn: 0, open: 0, marks: 0, small: 0, deep: step === 1 ? 1 : 0, fine: step === 1 || step === 6 ? 1 : 0, sums: [0, 0, 0] };
  if (step === 0) s.grow = 0.19 + 0.81 * (t <= 0 ? 0 : t >= 7.4 ? 1 : ((x) => x * x * (3 - 2 * x) * 0.55 + x * 0.45)(t / 7.4));
  if (step === 2) { s.ghost = 1; s.open = 1; s.drawn = calls(t); s.deep = t < 6.6 ? 1 : 0; }
  if (step === 3) { s.ghost = 1; s.open = 1; s.drawn = 442 + (HERE - 442) * ramp(0.1, 5.4, t); s.marks = ramp(5.5, 6.1, t); }
  if (step === 4) { s.drawn = HERE + (ALL - HERE) * ramp(0.1, 1.9, t); s.ghost = t < 1.8 ? 1 : 0; s.small = ramp(1.7, 3.6, t); }
  if (step === 5) { s.ghost = 1; s.deep = t < 3.4 ? 2 : t < 6.7 ? 1 : 0; s.sums = [[1.7, 1.8], [4.6, 2.1], [7.9, 2.5]].map(([a, d]) => Math.min(1, Math.max(0, (t - a) / d))); }
  return s;
}
if (typeof module !== "undefined") module.exports = { PAIRS, SIDES, ALL, OF1, OF2, RULE, HERE, LASTS, FIRST, SMALL, rolled, table, mixed, side, stem, flight, parent, way, calls, story, onto, back, times, flip };
