/* The tree without any drawing: which calls there are, where their branches stand, how thick they are, when each one grows, and where
   its number goes. x points to the right, y up and z to the viewer, and the whole tree is about six units high. */
"use strict";
const COINS = [1, 4, 5], SUM = 8;

/* The calls in the order in which they're made. first: the first call for its sum. again: this sum was calculated before, and the call
   above it wasn't a repeated one, so with the results written down this call is only a look into the table. inside: it's on such a branch. */
const Calls = (() => {
  const list = [], first = {}, count = {};
  (function call(sum, coin, up) {
    const n = { id: list.length, sum, coin, up, kids: [], level: up ? up.level + 1 : 0, first: !(sum in first), again: false, inside: false };
    list.push(n); count[sum] = (count[sum] || 0) + 1; if (up) up.kids.push(n);
    n.again = !n.first && !up.again && !up.inside; n.inside = !n.first && !n.again; if (n.first) first[sum] = n;
    if (sum > 0) for (const c of COINS) if (sum - c >= 0) call(sum - c, c, n);
  })(SUM, 0, null);
  for (let i = list.length - 1; i >= 0; i--) { const n = list[i]; n.size = 1 + n.kids.reduce((s, k) => s + k.size, 0); }
  for (const n of list) { n.three = n.sum === 3 || !!(n.up && n.up.three); n.root = n.first ? null : n.up.first ? n : n.up.root; }
  const want = { 8: 1, 7: 1, 6: 1, 5: 1, 4: 2, 3: 4, 2: 6, 1: 8, 0: 11 };
  if (list.length !== 35 || Object.keys(want).some((k) => count[k] !== want[k])) throw new Error(`the tree has the wrong calls: ${JSON.stringify(count)}`);
  return { list, first, count, trunk: list[0], leaves: list.filter((n) => n.sum === 0), looks: list.filter((n) => n.again) };
})();

/* ----------------------------------------------------------------- vectors */
const V = {
  add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, scale: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  /* a turned by the small rotation w (its direction is the axis, its length the angle) */
  turn: (a, w) => { const c = V.cross(w, a), d = V.cross(w, c); return [a[0] + c[0] + d[0] / 2, a[1] + c[1] + d[1] / 2, a[2] + c[2] + d[2] / 2]; },
  spin: (a, k, t) => { const c = Math.cos(t), s = Math.sin(t), x = V.cross(k, a), d = V.dot(k, a) * (1 - c); return [a[0] * c + x[0] * s + k[0] * d, a[1] * c + x[1] * s + k[1] * d, a[2] * c + x[2] * s + k[2] * d]; },
  bezier: (P, t) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return [0, 1, 2].map((i) => a * P[0][i] + b * P[1][i] + c * P[2][i] + d * P[3][i]); },
  slope: (P, t) => { const u = 1 - t, a = u * u, b = 2 * u * t, c = t * t; return V.unit([0, 1, 2].map((i) => a * (P[1][i] - P[0][i]) + b * (P[2][i] - P[1][i]) + c * (P[3][i] - P[2][i]))); },
};

/* ------------------------------------------------------------------- shape */
/* The length of a branch at the side depends only on its sum, so the branches for the sum 3 there are really the same. In a wide picture they're
   longer than on a phone, so that the crown uses the width and the numbers have room. The slim tree of the last step has nine branches of
   nearly the same length. */
const Shape = (() => {
  const D = Math.PI / 180, TRUNK = { 8: 1.00, 7: 0.72, 6: 0.65, 5: 0.61, 4: 0.59, 3: 0.65, 2: 0.60, 1: 0.56, 0: 0.60 }, SHORT = { 4: 0.66, 3: 0.60, 2: 0.55, 1: 0.51, 0: 0.56 }, LONG = { 4: 1.02, 3: 0.98, 2: 0.91, 1: 0.84, 0: 0.82 }, SLIM = { 8: 0.86, 7: 0.56, 6: 0.52, 5: 0.48, 4: 0.45, 3: 0.43, 2: 0.41, 1: 0.40, 0: 0.44 };
  /* The branches at the side: sum at the fork and coin. The angle from the vertical at the start and at the end, the direction seen from
     above (0 to the right, 90 to the viewer), and how far below the fork the branch leaves. */
  const SIDE = { "8.4": [82, 50, 162, 0.17], "8.5": [78, 47, -24, 0.03], "7.4": [75, 47, 204, 0.02], "7.5": [72, 43, 30, 0.14], "6.4": [70, 44, 152, 0.12], "6.5": [66, 41, -32, 0.02], "5.4": [64, 43, 208, 0.02], "5.5": [60, 41, 36, 0.11], "4.4": [57, 41, 150, 0.03] };
  const KINK = [0, 0.06, -0.055, 0.05, -0.045, 0.055, -0.06, 0.05, -0.04];
  const dir = (a, z) => [Math.sin(a * D) * Math.cos(z * D), Math.cos(a * D), Math.sin(a * D) * Math.sin(z * D)];
  const lean = (h, k, slim) => { const f = 1 + 0.30 * slim; return [(0.105 * Math.sin(0.92 * f * h + 0.35) - 0.008 * h) * k, 1, 0.07 * Math.sin(0.8 * f * h + 2.2) * k]; };
  const mixn = (a, b, t) => a + (b - a) * t;
  /* The four control points of each branch without any wind. slim: 0 is the whole tree, 1 the tree of the last step. wide: 1 for long branches at the side */
  function rest(slim, wide, out = []) {
    let h = 0; const side = (sum) => mixn(SHORT[sum], LONG[sum], wide);
    for (const n of Calls.list) {
      const L = n.first ? mixn(TRUNK[n.sum], SLIM[n.sum], slim) : side(n.sum), k = 2.0 - 0.65 * slim, kz = 1 + 1.2 * slim; let p0, d0, d1;
      if (n.first) {
        const kink = KINK[n.level] * kz; p0 = n.up ? out[n.up.id].P[3] : [0, -0.10, 0];
        d0 = n.up ? V.unit(V.add(lean(h, k, slim), [kink, 0, kink * 0.5])) : V.unit([0.05 * k, 1, 0.03 * k]); h += L; d1 = V.unit(V.add(lean(h, k, slim), [-kink * 0.4, 0, 0]));
      } else {
        const r = n.root, [A0, A1, az, low] = SIDE[`${r.up.sum}.${r.coin}`]; let S = 0, s = 0, z = 0;
        for (let q = r; q; q = q.kids[0]) S += side(q.sum); for (let q = r; q !== n && q; q = q.kids[0]) { s += side(q.sum); z++; }
        const nod = (u) => { const t = Math.max(0, (u - 0.68) / 0.32); return t * t * (3 - 2 * t); }, ang = (x) => A1 + (A0 - A1) * (1 - x / S) ** 1.6 + 17 * nod(x / S), zig = (z % 2 ? 1 : -1) * 8;
        if (n !== r && n.coin !== 1) { const a = out[n.up.id].a1; p0 = V.bezier(out[n.up.id].P, 0.93); d0 = dir(a + 34, az + 12); d1 = dir(a + 17, az + 24); (out[n.id] ||= {}).a1 = a + 17; }
        else { p0 = n === r ? V.bezier(out[n.up.id].P, 1 - low / out[n.up.id].L) : out[n.up.id].P[3]; d0 = dir(ang(s) + (n === r ? 0 : zig * 0.9), az + zig); d1 = dir(ang(s + L) - zig * 0.4, az + zig * 0.3); (out[n.id] ||= {}).a1 = ang(s + L); }
      }
      const dm = V.unit(V.add(d0, d1)), c = [0, 1, 2].map((i) => (L * (d0[i] + 4 * dm[i] + d1[i])) / 6), p3 = V.add(p0, c), o = (out[n.id] ||= {});
      o.L = L; o.d0 = d0; o.d1 = d1; o.P = [p0, V.add(p0, d0, L * 0.35), V.add(p3, d1, -L * 0.35), p3];
      /* where on the branch below this one it leaves */
      o.at = !n.up ? 0 : n.first || (n !== n.root && n.coin === 1) ? 1 : n === n.root ? 1 - SIDE[`${n.up.sum}.${n.coin}`][3] / out[n.up.id].L : 0.93;
    }
    return out;
  }
  return { rest };
})();

/* ------------------------------------------------------------------ growth */
/* The timetable of step 2. The calls are made depth first. At the beginning each one takes long enough to follow it, then they get faster.
   Each entry: the call, when it starts and how long it grows, when it returns and how long its light needs back to the fork below. */
const Timetable = (() => {
  const T = []; let t = 0.1, k = 0; const pace = () => 0.082 + 0.40 * Math.exp(-k / 5.5);
  (function run(n) { for (const c of n.kids) { const e = { n: c, from: t, grow: pace() }; k++; t += e.grow; T.push(e); if (c.kids.length) run(c); else t += e.grow * 0.25; e.back = t; e.home = Math.max(0.30, pace() * 1.3); t += pace() * 0.30; } })(Calls.trunk);
  return { calls: T, end: t };
})();

/* ----------------------------------------------------------------- numbers */
/* Finds a place for each number next to its fork. items: { x, y, r, size, wish } in CSS pixels, dots: points on the branches with their half
   width [x, y, w], tufts: circles [x, y, r]. Each number tries many places around its fork, and the numbers take turns until nothing changes. */
function placeNumbers(items, dots, tufts, W, H) {
  const free = items.map((it) => {
    const reach = it.r + it.size * 2 + 40, close = (d) => Math.abs(d[0] - it.x) < reach && Math.abs(d[1] - it.y) < reach, near = dots.filter(close), green = tufts.filter(close), list = [], hw = it.size * 0.31 * String(it.s).length, hh = it.size * 0.38;
    for (let ring = 0; ring < 6; ring++) for (let a = 0; a < 32; a++) {
      const t = (a / 32) * 2 * Math.PI, R = it.r + it.size * 0.72 + ring * 3.2, x = it.x + Math.cos(t) * (R + hw * 0.3), y = it.y - Math.sin(t) * R; let c = ring * 0.10;
      c += 0.42 * (1 - Math.cos(t - it.wish)) ** 1.0;
      for (const d of near) { const g = Math.hypot(Math.max(0, Math.abs(d[0] - x) - hw), Math.max(0, Math.abs(d[1] - y) - hh)), need = d[2] + 4.5; if (g < need) c += 0.55 * (1 - g / need) ** 2 + 0.05; }
      for (const q of green) { const g = Math.hypot(Math.max(0, Math.abs(q[0] - x) - hw), Math.max(0, Math.abs(q[1] - y) - hh)); const need = q[2] + 8; if (g < need) c += 0.9 * (1 - g / need) + 0.16; }
      if (x < 16 || x > W - 16 || y < 18 || y > H - 18) c += 50;
      list.push({ x, y, c, hw, hh });
    }
    return list.sort((a, b) => a.c - b.c);
  });
  const at = free.map((l) => l[0]);
  for (let round = 0; round < 8; round++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      let best = null, cost = 1e9;
      for (const p of free[i]) {
        if (p.c >= cost) break; let c = p.c;
        for (let j = 0; j < items.length; j++) if (j !== i) { const o = at[j], gx = Math.max(0, Math.abs(o.x - p.x) - o.hw - p.hw), gy = Math.max(0, Math.abs(o.y - p.y) - o.hh - p.hh), g = Math.hypot(gx, gy), f = Math.hypot(items[j].x - p.x, items[j].y - p.y); if (g < 9) c += 8 * (1 - g / 9) + 1; if (f < items[i].size) c += 0.6 * (1 - f / items[i].size); }
        if (c < cost) { cost = c; best = p; }
      }
      if (best && best !== at[i]) { at[i] = best; moved = true; }
    }
    if (!moved) break;
  }
  return at.map((p, i) => [p.x - items[i].x, p.y - items[i].y]);
}
if (typeof module !== "undefined") module.exports = { Calls, COINS, SUM, V, Shape, Timetable, placeNumbers };
