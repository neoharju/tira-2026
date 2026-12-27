/* What happens on the rivers, and nothing about how it looks.
     plan(W, H)          where the brooks, the rivers and the gates are, for a canvas of this size
     drift(P, …)         one run of the rivers: the current, the floe in front and the gate say how far each floe can go. It's computed once and kept
     story(P, step, t)   where everything is, t seconds after the beginning of the step
   All lengths are in units of the plan: one unit is P.k CSS pixels, x goes to the right and y down. */
"use strict";
const LIST = [5, 1, 2, 9, 7, 5, 4, 2], STEPS = 7;
/* The width of a floe is its number, 11 units for each one: so a 6 is exactly one and a half times as wide as a 4, on the screen too. The width of a gap is measured with the same units.
   All floes are equally long, along the river, so the area of the ice is right as well. */
const wide = (n) => 11 * n, high = (n) => 46, FULL = wide(9) + 1.5;
const POWER = 4;                 // the outline of a floe stays inside of |x / a| ^ 4 + |y / b| ^ 4 = 1
const ARM = 4;                   // half of the breadth of an arm, along the river
const room = (n) => Math.max(15.5, wide(n) / 2 + 7.5), ACROSS = 33, SLIM_ = 28.5;      // half of the breadth of a river: where it runs down it depends on its widest floe, where it runs across it doesn't. A brook is a little slimmer there

/* ------------------------------------------------------------------ the plan */
/* From one point to another, straight down at both ends: a bend, a straight part and the bend back, both with the radius r */
function swing(a, b, r) {
  const dx = Math.abs(b[0] - a[0]), dy = b[1] - a[1], side = Math.sign(b[0] - a[0]), wide = (q) => 2 * r * (1 - Math.cos(q)) + Math.tan(q) * (dy - 2 * r * Math.sin(q)); r = Math.min(r, dy / 2 - 1);
  let lo = 0, hi = Math.PI / 2 - 1e-4; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (wide(m) < dx) lo = m; else hi = m; } const q = lo, out = [];
  for (let i = 0; i <= 24; i++) { const u = (q * i) / 24; out.push([a[0] + side * r * (1 - Math.cos(u)), a[1] + r * Math.sin(u)]); } const back = out.map((p) => [a[0] + b[0] - p[0], a[1] + b[1] - p[1]]).reverse(); return [...out, ...line(out[24], back[0]).slice(1, -1), ...back]; }
const line = (a, b) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]); };
/* The same way with a point in each unit of its length */
function evenly(points) {
  const X = [], Y = []; let rest = 0, last = points[0]; X.push(last[0]); Y.push(last[1]);
  for (let i = 1; i < points.length; i++) { const p = points[i], l = Math.hypot(p[0] - last[0], p[1] - last[1]); let at = 1 - rest; while (at <= l) { X.push(last[0] + ((p[0] - last[0]) * at) / l); Y.push(last[1] + ((p[1] - last[1]) * at) / l); at += 1; } rest = l - (at - 1); last = p; }
  return { X: Float64Array.from(X), Y: Float64Array.from(Y), n: X.length };
}
const placeOn = (r, s) => { const u = Math.min(r.n - 1.001, Math.max(0, s)), i = Math.floor(u), f = u - i; return [r.X[i] + (r.X[i + 1] - r.X[i]) * f, r.Y[i] + (r.Y[i + 1] - r.Y[i]) * f]; };

/* Half of the breadth of a river at each point of its way. It only has to be as broad as its floes need it in this direction. R: the room that they need where it runs down, A: where it runs across */
function breadths(P, R, A) {
  const n = P.length, r = P.map((_, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return Math.pow(Math.pow((R[i] * Math.abs(y)) / l, 4 / 3) + Math.pow((A[i] * Math.abs(x)) / l, 4 / 3), 0.75); });
  return P.map((q, i) => { let s = 0, m = 0; for (let k = -9; k <= 9; k++) { const j = Math.min(n - 1, Math.max(0, i + k)), w = 10 - Math.abs(k); s += r[j] * w; m += w; } return [q[0], q[1], Math.max(s / m, r[i] - 1)]; });
}
/* A little softer: every point becomes the middle of its neighbours, so the bends begin and end gently */
function soften(P, m = 16) { const r = evenly(P), n = r.n, out = []; for (let i = 0; i < n; i += 2) { let x = 0, y = 0, w = 0; const k = Math.min(m, i, n - 1 - i); for (let j = -k; j <= k; j++) { const q = k + 1 - Math.abs(j); x += r.X[i + j] * q; y += r.Y[i + j] * q; w += q; } out.push([x / w, y / w]); } out.push([r.X[n - 1], r.Y[n - 1]]); return out; }
/* A river that isn't quite straight: it swings by so many units to one side and then to the other */
const sway = (P, by) => { const n = P.length - 1, L = [0]; for (let i = 1; i <= n; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1, u = L[i] / L[n], k = by * Math.sin(2 * Math.PI * u) * Math.sin(Math.PI * u) ** 2; return [p[0] - (y / l) * k, p[1] + (x / l) * k]; }); };
function plan(W, H) {
  const k = Math.max(Math.min(W / 1280, H / 640), Math.min(W / 1280, H / 560, 0.82)), w = W / k, h = H / k, e = Math.min(1, Math.max(0, (640 - h) / 80)), pitch = Math.min(139 + (w - 1280) * 0.09, 180), c = w / 2 + 6;
  const y0 = 46 - 3 * e, y1 = 174 - 17 * e, y2 = 332 - 44 * e, y3 = 492 - 67 * e, y4 = h - 57 + 3 * e, x3 = c + 40 + (w - 1280) * 0.1;
  const gates = [...[0, 1, 2, 3].map((j) => ({ level: 1, x: c + (2 * j - 3) * pitch, y: y1 })), { level: 2, x: c - 2 * pitch + 10, y: y2 }, { level: 2, x: c + 2 * pitch + 12, y: y2 }, { level: 3, x: x3, y: y3 }];
  const UP = 25, DOWN = 19, PAIR = 0.42, l = gates[6], r = Math.min(74, y4 - l.y - DOWN - 2);      // UP, DOWN: so far a river runs straight in front of a gate and behind it
  /* The last river turns to the left and swings a little */
  const swell = (x) => 2 + 3.4 * Math.sin((l.x - r - x) / 118) * Math.min(1, (l.x - r - x) / 90), row = [...Array.from({ length: 25 }, (_, i) => { const q = (i / 24) * (Math.PI / 2); return [l.x - r * (1 - Math.cos(q)), y4 - 2 - r + r * Math.sin(q)]; }), ...Array.from({ length: 80 }, (_, i) => { const x = l.x - r + ((-120 - l.x + r) * (i + 1)) / 80; return [x, y4 - 2 + swell(x)]; })];
  /* The whole way of each floe, from its brook to the last river */
  const routes = Array.from({ length: 8 }, (_, i) => {
    const x = gates[i >> 1].x + (i & 1 ? 1 : -1) * PAIR * pitch, own = [gates[i >> 1], gates[4 + (i >> 2)], l], from0 = [x, y0 + 21], side = [-1, 1, -0.4, 0.6, -0.8, 1, 0.3, -0.7][i], way = Array.from({ length: 45 }, (_, j) => { const y = -120 + ((from0[1] + 120) * j) / 44, u = Math.max(0, y0 - 8 - y) / 100; return [x + side * 26 * u * u, y]; }); let from = from0;
    for (const [q, g] of own.entries()) { way.push(...sway(swing(from, [g.x, g.y - UP], [34, 38, 36][q]), [0, [7, -6, 8, -7][i >> 1], [11, -9][i >> 2]][q]).slice(1), [g.x, g.y + DOWN]); from = [g.x, g.y + DOWN]; }
    const o = evenly(soften([...way, ...row])); o.gate = own.map((g) => { let best = 0, d = 1e9; for (let s = 0; s < o.n; s++) { const q = Math.abs(o.X[s] - g.x) + Math.abs(o.Y[s] - g.y); if (q < d) { d = q; best = s; } } return best; }); let s0 = 0; while (o.Y[s0] < y0) s0++; o.start = s0; return o; });
  return { W, H, k, w, h, pitch, gates, routes, y4, first: 74, runs: new Map() };
}
/* The whole way of each floe with half of the breadth of the water, [x, y, r] for each unit of its length. A river that carries a 9 is broader than one that only carries a 1 and a 5 */
function courses(P, nums) {
  const most = (i, n) => Math.max(...nums.slice(i - (i % n), i - (i % n) + n));
  return P.routes.map((o, i) => { const R = [1, 2, 4, 8].map((n) => room(most(i, n))), at = (k) => o.gate.filter((s) => k > s).length; return breadths(Array.from(o.X, (x, k) => [x, o.Y[k]]), Array.from(o.X, (_, k) => R[at(k)]), Array.from(o.X, (_, k) => SLIM_ + (ACROSS - SLIM_) * Math.min(1, Math.max(0, (k - o.gate[0] - 10) / 60)))); });
}
/* The rivers for these numbers: 8 brooks, 4 rivers, 2 rivers, the last river, each as points [x, y, half of the breadth] */
function rivers(P, nums) {
  const g = P.routes.map((o) => o.gate), full = courses(P, nums), piece = (i, a, b) => full[i].slice(a, b + 1).filter((_, k) => k % 4 === 0);
  return [...g.map((q, i) => piece(i, 0, q[0])), ...[0, 2, 4, 6].map((i) => piece(i, g[i][0], g[i][1])), ...[0, 4].map((i) => piece(i, g[i][1], g[i][2])), piece(0, g[0][2], full[0].length)];
}

/* ------------------------------------------------------------------ the rules */
/* The merge step of the chapter. If two are equal, the one from the left goes first. */
function merge(a, b, nums) { const out = []; let i = 0, j = 0; while (i < a.length || j < b.length) out.push(j >= b.length || (i < a.length && nums[a[i]] <= nums[b[j]]) ? a[i++] : b[j++]); return out; }
/* So far from the middle of a gate a floe is held back when the gap is still too narrow for it: its front lies between the tips of the arms */
const held = (n, gap) => { const q = gap / wide(n); return q >= 1 ? -1e6 : ARM + 1 + (high(n) / 2) * Math.pow(1 - Math.pow(Math.max(0, q), POWER), 1 / POWER); };
/* 1 or more: the two floes don't touch, and there are m units of water between them */
const apart = (dx, dy, n, k, m) => { const x = dx / ((wide(n) + wide(k)) / 2 + m), y = dy / ((high(n) + high(k)) / 2 + m); return x * x * x * x + y * y * y * y; };

/* How fast a gate opens on each of the three levels, in units per second: slowly enough that every floe has time to pass while the gap is as wide as it is */
const RATES = [18.5, 17.5, 14.5], PLAY = [30, 27, 18], LEVEL = [[0, 1, 2, 3], [4, 5], [6]];
const TICK = 1 / 240, KEEP = 2, SPEED = 138, LAST = 172, PUSH = 380, BRAKE = 780, CLOSE = 0.75, GAPS = 7;
/* So much water stays between two floes in a queue. Two narrow ones keep a larger distance, because a 2 beside a 1 would look like a 21 */
const between = (n, k) => 5 + 10 * Math.min(1, Math.max(0, 1 - (n + k - 3) / 8));
/* One run. nums: the numbers of the eight floes. from: null, or the two queues that wait at the last gate. enter: the floes come in over the top edge.
   phases, one after the other: { gates that open, rates: how fast, wait: after so many seconds, together: they don't wait for the floes, stop: the widest gap, look: only the front floes shine, arrive: the floes stay at their first places }
   It's a generator, so it can be computed bit by bit between two pictures, and what's there already can be shown. */
function* flow(P, nums, phases, { from = null, enter = false } = {}) {
  const N = 8, s = new Float64Array(N), v = new Float64Array(N), turn = new Float64Array(N), spin = new Float64Array(N), next = new Int8Array(N), R = P.routes;
  const G = P.gates.map(() => ({ in: [[], []], order: [], n: 0, t0: Infinity, gap: 0, end: null, was: 0, stop: Infinity }));
  /* Who comes to which gate, and in what order. The floes don't need this, but nobody has to wait for a floe that's still far away */
  if (from) { G[6].in = from.map((q) => q.slice()); from.forEach((q, side) => q.forEach((i, k) => { next[i] = 2; s[i] = R[i].gate[1] + 40 - 70 * k; })); }
  else { for (let i = 0; i < N; i++) { G[i >> 1].in[i & 1].push(i); s[i] = enter ? R[i].start - 118 - 46 * ((i * 3) % 8) / 8 : R[i].start; } for (let g = 0; g < 7; g++) { G[g].order = merge(...G[g].in, nums); if (g < 6) G[g < 4 ? 4 + (g >> 1) : 6].in[g & 1] = G[g].order.slice(); } }
  if (from) G[6].order = merge(...G[6].in, nums);
  /* In the last river the floes lie a little apart. If all of them are wide, there's less room between them */
  const spread = Math.max(5, Math.min(16, (P.gates[6].x - 20 - P.first - nums.reduce((a, n) => a + wide(n), 0)) / 7));
  const gateOf = (i) => (next[i] > 2 ? -1 : [i >> 1, 4 + (i >> 2), 6][next[i]]);
  /* As far as f can go without touching e, and how fast this place moves on. If way is true, e comes from the other river, and then its whole way through the gate stays free too, so f waits beside it.
     The floes only move on, so this place does too, and the search goes on where it was. */
  const places = new Map(), behind = (f, e, m, way, l) => {
    const key = `${f}|${e}|${way ? l : 9}`, a = R[f], b = R[e]; let o = places.get(key); if (o && o.at === ticks) return o;
    const T = [placeOn(b, s[e])]; if (way) for (let u = Math.max(s[e] + 5, b.gate[l] - 130); u < b.gate[l] + 70; u += 5) T.push(placeOn(b, u));
    const ok = (u) => { const [x, y] = placeOn(a, u); for (const p of T) if (apart(p[0] - x, p[1] - y, nums[f], nums[e], m) < 1) return false; return true; };
    let q = o ? o.q : way ? a.gate[l] - 200 : s[f]; if (!o) while (!ok(q)) q -= 1;
    const far = way ? a.gate[l] - 20 : s[f] + 120; while (q < far && ok(q + 0.5)) q += 0.5; if (q < far) { let step = 0.25; for (let k = 0; k < 4; k++) { if (ok(q + step)) q += step; step /= 2; } }
    if (!o) places.set(key, (o = { q, v: 0, at: ticks })); else { o.v += (Math.min(LAST, (q - o.q) / TICK) - o.v) * 0.14; o.q = q; o.at = ticks; } return o; };
  const X = [], Y = [], A = [], L = [], light = new Float64Array(N).fill(1), last = new Float64Array(N).fill(-9), gaps = [], ends = [], passed = [], out = { nums: nums.slice(), X, Y, A, L, gaps, ends, passed, order: G.map((q) => q.order), long: 0, frames: 1, done: false }; let t = 0, ticks = 0, phase = 0, began = 0, calm = 0;
  const open = (p, t) => { for (const g of p.gates) if (G[g].t0 === Infinity && (p.together || G[g].in.flat().every((i) => next[i] === P.gates[g].level - 1) || (G[g].in.every((q) => next[q[0]] === P.gates[g].level - 1) && G[g].in.flat().every((i) => v[i] < 1)))) G[g].t0 = t + (p.wait ?? 0.35); };
  const save = () => { for (let i = 0; i < N; i++) { const [x, y] = placeOn(R[i], s[i]); X.push(x); Y.push(y); A.push(turn[i]); L.push(light[i]); } for (let g = 0; g < 7; g++) gaps.push(G[g].gap); };
  save(); yield out;
  while (phase < phases.length && t < 60) {
    const p = phases[phase]; open(p, t); t += TICK; ticks++; if (ticks % 40 === 0) { out.frames = X.length / N; yield out; }
    for (let g = 0; g < 7; g++) {
      const q = G[g]; if (q.end !== null) { const u = Math.min(1, (t - q.end) / CLOSE); q.gap = q.was * (1 - u * u * u * (u * (6 * u - 15) + 10)); }
      else if (t > q.t0) { const stop = p.stop ?? FULL, to = p.rates[P.gates[g].level - 1] * (t - q.t0), soft = 5; q.gap = to < stop - soft ? to : stop - soft * Math.exp(-(to - stop + soft) / soft); }      // it opens evenly, and near its last width it stops softly
    }
    for (let i = 0; i < N; i++) {
      const g = gateOf(i), l = next[i], r = R[i], speed = p.arrive ? 96 : g < 0 ? LAST : SPEED; let want = speed; const limit = (q, w = 0) => { want = Math.min(want, w + 4.6 * (q - s[i])); }, after = (o) => limit(o.q, o.v);      // each limit asks for its own speed, so nobody brakes too late
      if (g < 0) { light[i] += (1 - light[i]) * TICK * 5.5; const order = G[6].order, k = order.indexOf(i); if (k === 0) { const end = P.first + wide(nums[i]) / 2; let u = r.n - 1; while (r.X[u] < end) u--; limit(u); } else after(behind(i, order[k - 1], spread)); }
      else {
        const q = G[g], side = q.in[0].includes(i) ? 0 : 1, other = q.in[1 - side], k = q.in[side].indexOf(i), rank = q.order.indexOf(i), before = rank ? q.order[rank - 1] : -1;
        if (k > 0) after(behind(i, q.in[side][k - 1], between(nums[i], nums[q.in[side][k - 1]])));
        if (before >= 0 && next[before] > l) after(behind(i, before, between(nums[i], nums[before])));
        for (const e of other) if (next[e] <= l && (q.order.indexOf(e) < rank || (t < q.t0 && e === other.find((x) => next[x] <= l)))) after(behind(i, e, between(nums[i], nums[e]), true, l));      // before the gate opens, both front floes leave room for the other one
        if (p.arrive) limit(r.start); limit(r.gate[l] - (t < q.t0 && !other.length ? 60 : held(nums[i], q.gap)));
        const shines = !p.look || t < last[i] + 0.7 || q.in[side].find((x) => next[x] <= l) === i; light[i] += ((shines ? 1 : 0) - light[i]) * TICK * (shines ? 5.5 : 3.2);      // it shines when it's the first one of its river
      }
      const a = Math.min(PUSH, Math.max(want < 0 ? -2 * BRAKE : -BRAKE, (want - v[i]) * 18)); v[i] = Math.max(0, v[i] + a * TICK); s[i] += v[i] * TICK;
      /* A floe turns a little with the current, a narrow one more than a wide one, and the tips of the arms turn it straight again */
      const [x0, y0] = placeOn(r, s[i] - 4), [x1, y1] = placeOn(r, s[i] + 4), side = (x1 - x0) / 8, near = g < 0 ? 0 : Math.min(1, Math.max(0, 2.6 - Math.abs(s[i] - r.gate[l]) / 36)), lean = ((((i * 37) % 11) / 5 - 1) * 1.6 + side * (v[i] / SPEED) * 3.4) * Math.min(1.5, 42 / wide(nums[i])); spin[i] += ((30 + 130 * near) * (lean * (1 - near) - turn[i]) - (8 + 14 * near) * spin[i]) * TICK; turn[i] += spin[i] * TICK;
      if (g >= 0 && placeOn(r, s[i])[1] > P.gates[g].y + 5) {      // its middle is through the gate, so it belongs to the next queue
        const q = G[g]; passed.push({ t, g, i, gap: q.gap }); q.n++; next[i]++; last[i] = t;
      }
    }
    for (let g = 0; g < 7; g++) { const q = G[g]; if (q.end === null && q.n && q.n === q.order.length) { const i = q.order[q.n - 1]; if (placeOn(R[i], s[i])[1] > P.gates[g].y + ARM + high(nums[i]) / 2 + 3) { q.end = t; q.was = q.gap; } } }      // the last one is all through, so the gate closes
    if (ticks % KEEP === 0) save();
    const still = v.every((q) => q < 0.5) && spin.every((q) => Math.abs(q) < 0.4) && G.every((q) => (q.end !== null ? t > q.end + CLOSE : t < q.t0 || q.gap > (p.stop ?? FULL) - 0.05)) && p.gates.every((g) => t > G[g].t0 + 1) && (!p.look || light.every((q) => q < 0.01 || q > 0.99)); calm = still ? calm + TICK : 0;
    if (t - began > 0.5 && calm > 0.06) { ends.push(t); phase++; began = t; calm = 0; }
  }
  while (ends.length < phases.length) ends.push(t);      // it never comes to that, see the test
  return Object.assign(out, { X: Float32Array.from(X), Y: Float32Array.from(Y), A: Float32Array.from(A), L: Float32Array.from(L), gaps: Float32Array.from(gaps), long: t, frames: X.length / N, done: true });
}
const drift = (...a) => { const g = flow(...a); let r; do r = g.next(); while (!r.done); return r.value; };
/* The same, bit by bit: until(r, test, ms) goes on until the test is true for what's there, or for at most ms milliseconds */
const started = (...a) => { const gen = flow(...a); return { gen, out: gen.next().value }; };
function until(r, test, ms = Infinity) { const end = performance.now() + ms; while (!r.out.done && !test(r.out) && performance.now() < end) r.gen.next(); return r.out; }
/* A moment of a run */
function moment(run, t) { const u = Math.min(run.frames - 1, Math.max(0, t / (TICK * KEEP))), a = Math.floor(u), b = Math.min(run.frames - 1, a + 1), f = u - a, at = (F, n, i) => F[a * n + i] + (F[b * n + i] - F[a * n + i]) * f; return { floes: run.nums.map((n, i) => ({ i, n, x: at(run.X, 8, i), y: at(run.Y, 8, i), turn: at(run.A, 8, i), light: at(run.L, 8, i) })), gaps: Array.from({ length: GAPS }, (_, g) => at(run.gaps, GAPS, g)) }; }

/* ------------------------------------------------------------------ the story */
/* Steps 0 to 3 are one run: the floes come in, then the three levels. Step 4 has its own: in the left river the 9 is in front, and the last gate stops as soon as the 7 is through */
const RIVER = [{ gates: [], arrive: true }, ...LEVEL.map((gates, l) => ({ gates, rates: RATES, together: true, wait: l ? 0.5 : 0.95, look: l > 0 }))];
const WRONG = [{ gates: [] }, { gates: [6], rates: [0, 0, 15.5], together: true, wait: 0.55, stop: wide(8) }], QUEUES = [[3, 1, 2, 0], [7, 6, 5, 4]];
const FREE = [{ gates: [0, 1, 2, 3, 4, 5, 6], rates: PLAY, wait: 0.5 }];
const kept = (P, name, make) => { let r = P.runs.get(name); if (!r) P.runs.set(name, (r = make())); return r; };
const RUNS = { river: [RIVER, { enter: true }], wrong: [WRONG, { from: QUEUES }] }, running = (P, name) => kept(P, name, () => started(P, LIST, ...RUNS[name])), river = (P) => until(running(P, "river"), () => false), wrong = (P) => until(running(P, "wrong"), () => false);
/* How long each step moves, and what it shows after t seconds. trace: in step 5, so many of the three levels have their lines of light. lamp: the red light at the last gate */
const TRACE = 5.4, lasts = (P, step) => (step < 4 ? river(P).ends[step] - (step ? river(P).ends[step - 1] : 0) : step === 4 ? wrong(P).ends[1] - wrong(P).ends[0] : step === 5 ? TRACE : 0);
const eased = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function story(P, step, t) {
  const s = { trace: 0, lamp: 0 }, u = Math.min(t, lasts(P, step));
  if (step < 4) { const r = river(P); return { ...s, ...moment(r, (step ? r.ends[step - 1] : 0) + u) }; }
  if (step === 4) { const r = wrong(P), m = moment(r, r.ends[0] + u), stuck = r.passed[r.passed.length - 1].t - r.ends[0]; return { ...s, ...m, lamp: eased(stuck + 1.1, stuck + 1.7, t) }; }
  if (step === 5) { const r = river(P); return { ...s, ...moment(r, r.ends[3]), trace: Math.min(3, (3 * u) / TRACE) }; }
  return { ...s, ...moment(river(P), river(P).ends[0]) };
}

if (typeof module !== "undefined") module.exports = { LIST, STEPS, courses, running, until, RATES, PLAY, LEVEL, RIVER, WRONG, FREE, wide, high, FULL, POWER, ARM, plan, merge, held, apart, drift, flow, rivers, room, moment, placeOn, lasts, story, river, wrong, TICK, KEEP };
