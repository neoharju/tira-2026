/* A B+ tree with pages of at most four keys, and what happens in it over time. A page is { keys, kids, x0, x1, y, r, … }: a cell with a left and a right end, a height and a radius.
   A key is a body of its own. A leaf has the keys, and the pages above the leaves only have copies of some of them. An insert is a list of moments, and at each of them the tree changes.
   Everything else (where a page or a key should be) follows from the tree, and springs bring it there. */
"use strict";
const MOST = 4, R = 0.74, GAP = 0.50, STEP = 3.7, soft = (x, half) => spring(x, { half });
let made = 0;
const Tree = {
  cells: [], keys: [], pairs: [], tops: [], jobs: [], now: 0, last: "", grown: 0, split: 0,
  cell(kids = null) { const c = { id: made++, keys: [], kids, x0: soft(0, 0.13), x1: soft(0, 0.13), y: soft(0, 0.15), r: soft(0, 0.13), link: soft(0, 0.16), hot: soft(0, 0.12), seen: soft(0, 0.10), fresh: true }; this.cells.push(c); return c; },
  key(v, copy = false) { const k = { id: made++, v, copy, x: soft(0, 0.10), y: soft(0, 0.10), r: soft(0, 0.09), home: null, path: null, seen: 1 }; this.keys.push(k); return k; },
  clear() { made = 0; this.cells = []; this.keys = []; this.pairs = []; this.jobs = []; this.tops = [this.cell()]; this.last = ""; },
  parent(c) { return this.cells.find((p) => p.kids && p.kids.includes(c)); },
  /* the way of a value from the top to its leaf */
  way(v) { const list = [this.tops[0]]; let c = list[0]; while (c.kids) { let i = 0; while (i < c.keys.length && c.keys[i].v < v) i++; c = c.kids[i]; list.push(c); } return list; },
  has(v) { return this.keys.some((k) => !k.copy && k.v === v); },
  put(c, k) { let i = 0; while (i < c.keys.length && c.keys[i].v < k.v) i++; c.keys.splice(i, 0, k); k.home = c; },
  /* A full page gets a neighbour. A leaf keeps three of its five keys and sends a copy of the largest one up. A page above the leaves keeps two, and the one in the middle goes up itself. */
  divide(c) {
    const b = this.cell(c.kids ? [] : null), p = this.parent(c), leaf = !c.kids; this.split++; let up;
    if (leaf) { b.keys = c.keys.splice(3); up = this.key(c.keys[2].v, true); up.from = c.keys[2]; } else { b.keys = c.keys.splice(3); up = c.keys.pop(); b.kids = c.kids.splice(3); }
    b.keys.forEach((k) => { k.home = b; }); if (p) p.kids.splice(p.kids.indexOf(c) + 1, 0, b); else this.tops.splice(this.tops.indexOf(c) + 1, 0, b);
    b.at = c; b.fresh = true; up.home = null; up.wait = c; this.pairs.push({ a: c, b, k: 1 }); return { up, a: c, b, p };
  },
  /* An insert at once, without any motion */
  now_(v) { const w = this.way(v), k = this.key(v); let c = w[w.length - 1]; this.put(c, k); while (c.keys.length > MOST) { const s = this.divide(c); if (!s.p) { const top = this.cell([s.a, s.b]); this.tops = [top]; this.grown++; s.p = top; } this.put(s.p, s.up); s.up.wait = null; s.b.linked = s.a.linked = true; c = s.p; } },
  /* The same insert as a film. fast: 1 is slow enough to follow every part of it */
  insert(v, at, fast = 1) {
    const T = (s) => s / fast, job = { t: at, v, list: [] }; this.jobs.push(job);
    const later = (s, f) => { job.list.push([job.t += T(s), f]); job.list.sort((a, b) => a[0] - b[0]); };
    job.list.push([at, () => {
      const w = this.way(v), k = this.key(v), top = w[0], fall = 0.62; k.x.set((top.x0.x + top.x1.x) / 2); k.y.set(top.y.x + 3.0); k.r.set(0); k.path = { way: w, t0: this.now, dt: T(fall), from: [k.x.x, k.y.x] };
      w.slice(0, -1).forEach((c, i) => later(i ? fall : fall * 0.9, () => { c.hot.v[0] += 4; }));
      later(fall * (w.length > 1 ? 1 : 0.95), () => { const c = w[w.length - 1]; k.path = null; this.put(c, k); this.last = c.keys.length > MOST ? "full" : "room"; if (c.keys.length > MOST) this.burst(c, later, T); });
    }]);
  },
  burst(c, later, T) {
    later(0.75, () => {
      const s = this.divide(c); later(0.95, () => { s.up.lift = this.now; });
      later(0.10, () => { let p = s.p; if (!p) { p = this.cell([s.a, s.b]); p.at = null; const x = (s.a.x0.x + s.b.x1.x) / 2; p.x0.set(x); p.x1.set(x); p.y.set(s.a.y.x + STEP * 0.8); this.tops = [p]; this.grown++; } s.up.wait = null; this.put(p, s.up); s.p = p; });
      later(0.45, () => { s.a.linked = s.b.linked = true; if (s.p.keys.length > MOST) this.burst(s.p, later, T); });
    });
  },
  /* The places. A page always has room for four keys, so it's as long as four of them */
  place(snap) {
    const wide = 3 + 2 * R, depth = (c) => (c.kids ? 1 + depth(c.kids[0]) : 0), H = Math.max(...this.tops.map(depth)); let x = 0; const at = new Map();
    const walk = (c, d) => { let a, b; if (c.kids && c.kids.length) { c.kids.forEach((k) => walk(k, d + 1)); const l = at.get(c.kids[0]), r = at.get(c.kids[c.kids.length - 1]); a = (l[0] + r[1]) / 2 - 1.5; b = a + 3; } else { a = x + R; b = a + 3; x += wide + GAP; } const n = c.keys.length; if (n > MOST) { a -= 0.5; b += 0.5; if (!c.kids) x += 1; } at.set(c, [a, b, (H - d) * STEP]); };
    this.tops.forEach((c) => walk(c, 0)); const all = x - GAP, move = []; const go = (s, to) => { s.to = to; if (snap) s.set(to); else move.push(s); };
    for (const [c, [a, b, y]] of at) {
      if (c.fresh) { c.fresh = false; if (c.at && !snap) { const l = c.at.keys, q = c.keys; c.x0.set(q.length ? q[0].x.x : c.at.x1.x); c.x1.set(q.length ? q[q.length - 1].x.x : c.at.x1.x); c.y.set(c.at.y.x); c.r.set(c.at.r.x); c.seen.set(1); if (l.length) c.at.x1.set(l[l.length - 1].x.x); } }
      go(c.x0, a - all / 2); go(c.x1, b - all / 2); go(c.y, y); go(c.r, c.keys.length > MOST ? R * 1.10 : R); go(c.seen, 1); go(c.hot, 0); go(c.link, c.linked ? 1 : 0);
      c.keys.forEach((k, i) => { const p = c.x0.to + i * (c.x1.to - c.x0.to) / Math.max(3, c.keys.length - 1); go(k.x, p); go(k.y, y); go(k.r, 1); });
    }
    for (const k of this.keys) if (k.path) { this.fall(k); go(k.r, 1); } else if (k.wait) { if (k.from) { if (!k.born) { k.born = 1; k.x.set(k.from.x.x); k.y.set(k.from.y.x); k.r.set(0.98); } go(k.x, k.from.x.x); go(k.y, k.lift ? k.wait.y.x + 1.25 : k.from.y.x); } else { go(k.x, (k.wait.x1.x + 0.6)); go(k.y, k.lift ? k.wait.y.x + 1.25 : k.wait.y.x); } go(k.r, 1); }
    this.wide = all; this.high = H * STEP; return move;
  },
  /* A key that is still on its way: from above to the first page, and along the thread to the next one */
  fall(k) {
    const p = k.path, t = (this.now - p.t0) / p.dt, i = Math.min(p.way.length - 1, Math.floor(Math.max(0, t - 0.9) + 1e-9) + (t > 0.9 ? 1 : 0)), u = i ? (t - 0.9 - (i - 1)) : t / 0.9; const c = p.way[i], spot = this.spot(c, k.v);
    if (!i) { const e = smooth(0, 1, u); k.x.set(mix(p.from[0], spot[0], e)); k.y.set(mix(p.from[1], c.kids ? c.y.x : c.y.x + R * 1.5, e)); } else { const [a, b] = this.thread(p.way[i - 1], c), e = smooth(0, 1, u), q = along(a, b, e), z = smooth(0.7, 1, u); k.x.set(mix(q[0], spot[0], z)); k.y.set(mix(q[1], c.kids ? c.y.x : c.y.x + R * 1.35, z)); }
  },
  spot(c, v) { const n = c.keys.length; let i = 0; while (i < n && c.keys[i].v < v) i++; const x = (j) => c.keys[j].x.x; return [n === 0 ? c.x0.x : i === 0 ? x(0) - (c.kids ? 0.5 : 0) : i === n ? x(n - 1) + (c.kids ? 0.5 : 1) : (x(i - 1) + x(i)) / 2, c.y.x]; },
  /* The thread from a page to a child begins between two of its keys */
  thread(p, c) { const i = p.kids.indexOf(c), s = 1, x = p.x0.x + (i - 0.5) * s, a = [clamp(x, p.x0.x - 0.42, p.x1.x + 0.42), p.y.x - p.r.x * 0.55], b = [(c.x0.x + c.x1.x) / 2, c.y.x + c.r.x * 0.72]; return [a, b]; },
  go(dt) {
    let on = false; this.now += dt; for (const j of this.jobs) while (j.list.length && j.list[0][0] <= this.now) j.list.shift()[1](); this.jobs = this.jobs.filter((j) => j.list.length); if (this.jobs.length) on = true;
    for (const s of this.place(false)) if (s.go(dt)) on = true; this.pairs = this.pairs.filter((p) => { const gap = p.b.x0.x - p.a.x1.x; p.k = 1 - smooth(1.15, 2 * R + GAP - 0.04, gap); return p.k > 0.004; }); return on;
  },
};
const along = (a, b, t) => { const m = (a[1] - b[1]) * 0.55, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [a[0] * (w[0] + w[1]) + b[0] * (w[2] + w[3]), a[1] * w[0] + (a[1] - m) * w[1] + (b[1] + m) * w[2] + b[1] * w[3]]; };
/* The keys of every step: [value, seconds, speed] */
const TALE = [[], [[50, 0.3, 0.8]], [[30, 0.2, 0.72]], [[70, 0.3, 0.62]], [[80, 0.2, 1.5], [90, 0.9, 1.5], [10, 3.2, 1.6], [15, 3.9, 1.6], [45, 6.0, 1.6], [55, 6.7, 1.6], [85, 8.8, 1.7], [95, 9.5, 1.7]], [[75, 0.3, 0.85]], []];
