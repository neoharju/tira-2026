/* The labyrinth: five rooms and seven corridors, the graph from chapter 8. The search in it, the way of the ball, and how fast the ball rolls. */
"use strict";
const ROOMS = [[-5.6, 2.3], [1.6, 2.3], [-5.6, -2.5], [1.6, -1.3], [6.6, 0.4]], ROOM = 0.74, HALF = 0.375, WALL = 0.5, STEP = 0.05, BALL = 0.33, FULL = 37.5;
const EDGES = [[0, 1], [0, 2], [0, 3], [1, 3], [1, 4], [2, 3], [3, 4]];
/* The bends of each corridor between its two rooms */
const BENDS = [
  [[-1.9, 2.3], [-1.9, 1.1], [0, 1.1], [0, 2.3]],
  [[-6.95, 2.3], [-6.95, -2.5]],
  [[-5.6, -0.95], [-4.4, -0.95], [-4.4, 1.1], [-3.15, 1.1], [-3.15, -0.1], [-0.6, -0.1], [-0.6, -1.3]],
  [[1.6, 1.0], [2.9, 1.0], [2.9, -0.1], [1.6, -0.1]],
  [[4.1, 2.3], [4.1, 0], [5.25, 0], [5.25, 2.3], [6.6, 2.3]],
  [[-3.2, -2.5], [-3.2, -1.4], [-1.8, -1.4], [-1.8, -2.6], [1.6, -2.6]],
  [[3.4, -1.3], [3.4, -2.6], [5.0, -2.6], [5.0, -1.2], [6.6, -1.2]],
];
/* A line with round corners, as points with the same distance from each other */
function line(P, r = 0.44) {
  const raw = [P[0]]; for (let i = 1; i + 1 < P.length; i++) { const [a, b, c] = [P[i - 1], P[i], P[i + 1]], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]], l = Math.hypot(...u), m = Math.hypot(...v), k = Math.min(r, l / 2, m / 2), s = [b[0] - (u[0] / l) * k, b[1] - (u[1] / l) * k], e = [b[0] + (v[0] / m) * k, b[1] + (v[1] / m) * k];
    const o = [s[0] + (v[0] / m) * k, s[1] + (v[1] / m) * k], a0 = Math.atan2(s[1] - o[1], s[0] - o[0]); let d = Math.atan2(e[1] - o[1], e[0] - o[0]) - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; for (let q = 0; q <= 14; q++) raw.push([o[0] + k * Math.cos(a0 + (d * q) / 14), o[1] + k * Math.sin(a0 + (d * q) / 14)]); }
  raw.push(P[P.length - 1]); const L = [0]; for (let i = 1; i < raw.length; i++) L.push(L[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1])); const long = L[L.length - 1], n = Math.round(long / STEP), out = []; let j = 1;
  for (let i = 0; i <= n; i++) { const s = (long * i) / n; while (j < raw.length - 1 && L[j] < s) j++; const t = (s - L[j - 1]) / (L[j] - L[j - 1] || 1); out.push([raw[j - 1][0] + (raw[j][0] - raw[j - 1][0]) * t, raw[j - 1][1] + (raw[j][1] - raw[j - 1][1]) * t]); }
  return { P: out, long };
}
const WAYS = EDGES.map(([a, b], e) => line([ROOMS[a], ...BENDS[e], ROOMS[b]]));
const NEXT = ROOMS.map((_, v) => EDGES.map(([a, b], e) => (a === v ? [b, e] : b === v ? [a, e] : null)).filter(Boolean).sort((p, q) => p[0] - q[0]));
/* Depth-first search from a room. Each leg is one corridor, on the way out or on the way back. */
function search(start) { const seen = new Set(), order = [], legsRaw = []; (function visit(v) { seen.add(v); order.push(v); for (const [w, e] of NEXT[v]) if (!seen.has(w)) { legsRaw.push({ from: v, to: w, e, out: true }); visit(w); legsRaw.push({ from: w, to: v, e, out: false }); } })(start); return { start, order, legsRaw }; }

/* The whole way of the ball. Each corridor that leads to a new room is one piece of thread. It doesn't begin in the middle of the room, but ARM before it, on the piece of the corridor
   that the ball came through, so the ball rolls through a room in a curve. s: how far the ball has rolled. out: how much thread is on the ground. u: the place on a piece, 0 in the middle of its first room */
const ARM = 0.42;
function journey(start) {
  const J = { ...search(start), pieces: [], X: [], legs: [], found: { [start]: 0 }, left: {} }; let s = 0;
  const way = (e, from) => (EDGES[e][0] === from ? WAYS[e].P : WAYS[e].P.slice().reverse()), cut = Math.round(ARM / STEP);
  (function visit(v, parent) {
    const kids = J.legsRaw.filter((g) => g.from === v && g.out); kids.forEach((g) => {
      const P = way(g.e, v), long = WAYS[g.e].long, ds = long / (P.length - 1); let Q;
      if (!parent) Q = P.map((p, i) => [p[0], p[1], i * ds]); else { const a = parent.Q.find((q) => q[2] >= parent.long - ARM - 1e-6), c = ROOMS[v], b = P[cut], n = 2 * cut; Q = []; for (let i = 0; i < n; i++) { const t = i / n, k = 1 - t; Q.push([k * k * a[0] + 2 * t * k * c[0] + t * t * b[0], k * k * a[1] + 2 * t * k * c[1] + t * t * b[1], -ARM + (ARM + cut * ds) * t]); } for (let i = cut; i < P.length; i++) Q.push([P[i][0], P[i][1], i * ds]); }
      const piece = { k: J.pieces.length, e: g.e, from: v, to: g.to, parent, Q, long, u0: parent ? -ARM : 0, base: parent ? parent.base + parent.long : 0, end: J.legsRaw.some((h) => h.from === g.to && h.out) ? long - ARM : long }; J.pieces.push(piece);
      const roll = (out) => { const R = Q.filter((q) => q[2] <= piece.end + 1e-6), W = out ? R : R.slice().reverse(), leg = { piece, out, s0: s }; W.forEach((q, i) => { if (i) s += Math.hypot(q[0] - W[i - 1][0], q[1] - W[i - 1][1]); if (i || !J.X.length) J.X.push({ x: q[0], y: q[1], s, u: q[2], piece }); }); leg.s1 = s; J.legs.push(leg); };
      if (parent && J.found[v] === undefined) J.found[v] = s + ARM; roll(true); if (piece.end === long) { J.found[g.to] = s; J.left[g.to] = s; } visit(g.to, piece); roll(false); if (parent) J.left[v] = s - ARM; });
  })(start, null);
  J.long = s; J.left[start] = s;
  /* the turn of the ball at each point, because it rolls and doesn't slide */
  let q = [1, 0, 0, 0]; J.X.forEach((p, i) => { p.out = Math.max(0, p.piece.base + p.u); if (i) { const a = J.X[i - 1], dx = p.x - a.x, dy = p.y - a.y, l = Math.hypot(dx, dy); if (l > 1e-9) { const h = l / size(p.out) / 2, c = Math.cos(h), d = Math.sin(h) / l, r = [c, -dy * d, dx * d]; q = [r[0] * q[0] - r[1] * q[1] - r[2] * q[2], r[0] * q[1] + r[1] * q[0] + r[2] * q[3], r[0] * q[2] - r[1] * q[3] + r[2] * q[0], r[0] * q[3] + r[1] * q[2] - r[2] * q[1]]; } } p.q = q; });
  return J;
}
/* The ball gets smaller as its thread gets longer: what's on the ground is missing in the ball */
const size = (out) => Math.cbrt(BALL ** 3 * (1 - 0.90 * Math.min(1, out / FULL)));
const spot = (J, s) => { const n = J.X.length - 1; let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (J.X[m].s <= s) a = m; else b = m; } const p = J.X[a], r = J.X[b], t = Math.max(0, Math.min(1, (s - p.s) / (r.s - p.s || 1))), w = (x, y) => x + (y - x) * t; return { x: w(p.x, r.x), y: w(p.y, r.y), out: w(p.out, r.out), q: t < 0.5 ? p.q : r.q, i: a }; };
/* For each piece: how far its track goes, and how far its thread. below u0: nothing */
const marks = (J, s) => J.pieces.map((p) => {
  const go = J.legs.find((g) => g.piece === p && g.out), home = J.legs.find((g) => g.piece === p && !g.out), at = (x) => { const n = J.X.length - 1; let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (J.X[m].s <= x) a = m; else b = m; } const t = Math.max(0, Math.min(1, (x - J.X[a].s) / (J.X[b].s - J.X[a].s || 1))), A = J.X[a], B = J.X[b]; return A.piece === p && B.piece === p ? A.u + (B.u - A.u) * t : A.piece === p ? A.u : B.piece === p ? B.u : p.end; };
  if (s <= go.s0) return { track: -9, thread: -9 }; const track = s >= go.s1 ? p.end : at(s); return { track, thread: s >= home.s1 ? -9 : s <= home.s0 && s >= go.s1 ? p.end : at(s) }; });

/* How fast the ball rolls from s = a to s = b: it starts and stops softly, it's slower in bends and in rooms, and it stops where it turns round.
   The result gives s for a time. rest: pauses in seconds, { s: seconds } */
function ride(J, a, b, { fast = 6.6, push = 9, grip = 10, most = 99, wait = 0.38 } = {}) {
  const d = b >= a ? 1 : -1, n = Math.max(2, Math.ceil(Math.abs(b - a) / STEP)), S = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n), ds = Math.abs(b - a) / n, P = S.map((s) => spot(J, s)), v = S.map((s, i) => { const p = P[Math.max(0, i - 3)], q = P[i], r = P[Math.min(n, i + 3)], u = [q.x - p.x, q.y - p.y], w = [r.x - q.x, r.y - q.y], l = Math.hypot(...u) * Math.hypot(...w); if (l < 1e-9) return fast; const bend = Math.abs(Math.atan2(u[0] * w[1] - u[1] * w[0], u[0] * w[0] + u[1] * w[1])) / (3 * STEP); return bend > 8 ? 0.4 : Math.min(fast, Math.sqrt(grip / Math.max(bend, 1e-3))); });
  Object.values(J.found).forEach((s) => S.forEach((x, i) => { v[i] = Math.min(v[i], 3.4 + 4 * Math.abs(x - s)); })); v[0] = v[n] = 0.35; for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * push * ds)); for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * push * ds));
  const T = [0]; for (let i = 1; i <= n; i++) { let t = (2 * ds) / (v[i] + v[i - 1]); if (d > 0) J.legs.forEach((g, k) => { if (!g.out && J.legs[k - 1].out && S[i - 1] < g.s0 && S[i] >= g.s0 && g.s0 < b - 0.1 && g.s0 > a + 0.1) t += wait; }); T.push(T[i - 1] + t); } const k = Math.min(1, most / T[n]);
  return { long: T[n] * k, at(t) { const x = t / k; if (x <= 0) return a; if (x >= T[n]) return b; let p = 0, q = n; while (q - p > 1) { const m = (p + q) >> 1; if (T[m] <= x) p = m; else q = m; } return S[p] + (S[q] - S[p]) * ((x - T[p]) / (T[q] - T[p] || 1)); } };
}
if (typeof module !== "undefined") module.exports = { ROOMS, EDGES, WAYS, search, journey, spot, marks, ride, size, HALF, ROOM, ARM };
