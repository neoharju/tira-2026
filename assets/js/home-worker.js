/* The picture on the front page: 16,384 points that fly from one part of the course to the next.

   Each part has a scene, and each scene is a real computation: merge sort, searches in a balanced tree, Dijkstra's
   algorithm and A* on a map, lookups in a B+ tree, the queue of a server, and the threads of a GPU. The numbers in the
   captions are the counts of these runs.

   This file runs in a worker of its own. It computes the scenes, keeps the time and draws with WebGL 2, so the picture
   moves while the page is busy. The page (home.js) only sends the size, the colours and what the reader does. A browser
   without OffscreenCanvas loads the file into the page, and the same code draws into a canvas there.

   The points have places in space: x goes to the right, y goes away from the reader, and z goes up. */
(() => {
  "use strict";
  const N = 16384;
  // The colours: 0–199 are the scale of values from blue to yellow, and the others have names.
  const QUIET = 200, INK = 201, BAD = 202, OK = 203, ACCENT = 204, DIM = 205;
  const hue = (v) => Math.round(199 * Math.max(0, Math.min(1, v)));

  function rng(seed) {   // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const fill = (v) => new Float32Array(N).fill(v);

  /* ================================================================ scenes
     A scene is a list of acts. An act begins at a moment, and it can move the points (to, c, s with delay and time),
     give them a new colour at a moment of their own (mark), and change the lines, the bright lines (trace), the names
     in the picture and the caption (say). `yaw` and `pitch` are the direction of the camera. */

  /* ------------------------------------------------ Part I: merge sort */
  function sort(seed) {
    const rand = rng(seed), W = 256, a = Uint16Array.from({ length: N }, (_, i) => i);
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    // The numbers have a normal distribution. The list is a row of rows: 64 rows of 256 numbers, and the first one is in front.
    const high = Float32Array.from({ length: N }, () => { let g = 0; for (let k = 0; k < 6; k++) g += rand() - 0.5; return g; }).sort();
    const least = high[0], most = high[N - 1], c = Float32Array.from(high, (v, i) => hue(0.35 * (v - least) / (most - least) + 0.65 * (i / N))), s = fill(0.05);
    const place = (list) => {
      const to = new Float32Array(3 * N);
      list.forEach((v, i) => { to[3 * v] = ((i % W) - 127.5) * 0.062; to[3 * v + 1] = ((i >> 8) - 31.5) * 0.105; to[3 * v + 2] = 0.06 + (3.1 * (high[v] - least)) / (most - least); });
      return to;
    };
    const acts = [{ at: 0, to: place(a), c, s, say: "sort" }];
    let from = a, to = new Uint16Array(N), compares = 0, at = 2.3;
    for (let run = 1; run < N; run *= 2) {
      for (let lo = 0; lo < N; lo += 2 * run) {
        const mid = lo + run, hi = mid + run;
        for (let k = lo, i = lo, j = mid; k < hi; k++) {
          if (i < mid && j < hi) compares++;
          to[k] = j >= hi || (i < mid && from[i] <= from[j]) ? from[i++] : from[j++];
        }
      }
      [from, to] = [to, from];
      const delay = new Float32Array(N);
      from.forEach((v, i) => { delay[v] = 0.22 * ((i % W) / W); });
      acts.push({ at, to: place(from), c, s, delay, time: 0.46, arc: 0.25 });
      at += 0.6;
    }
    acts.push({ at: at + 0.3, say: "sorted" });
    return { yaw: -0.42, pitch: 0.4, acts, seconds: at + 4.6, facts: { compares, rounds: Math.log2(N) } };
  }

  /* ------------------------------------------------ Part II: a balanced search tree */
  function tree(seed, pick) {
    const rand = rng(seed), H = 3.5, to = new Float32Array(3 * N), c = fill(DIM), s = fill(0), lines = [], parent = new Int32Array(N), depth = new Uint8Array(N);
    const high = (d) => H * (0.7 * (1 - d / 13) + (0.3 * (2 ** (-d / 2.6) - 2 ** -5)) / (1 - 2 ** -5));
    (function grow(lo, hi, d, x, y, w, h, up) {
      const m = (lo + hi) >> 1;
      to.set([x, y, 0.04 + high(d)], 3 * m); c[m] = hue(0.98 * (1 - d / 13) ** 0.8); s[m] = 0.038 + 0.15 * 2 ** (-d / 1.7); parent[m] = up; depth[m] = d;
      if (up) lines.push([...to.slice(3 * up, 3 * up + 3), x, y, to[3 * m + 2], hue(0.9 * (1 - d / 13)), d < 7 ? 1.3 : 0.7, -1, d < 9 ? 0.5 : 0.3]);
      if (lo === hi) return;
      const [dx, dy, w2, h2] = d % 2 ? [0, h / 2, w, h / 2] : [w / 2, 0, w / 2, h];
      grow(lo, m - 1, d + 1, x - dx, y - dy, w2, h2, m);
      grow(m + 1, hi, d + 1, x + dx, y + dy, w2, h2, m);
    })(1, N - 1, 0, 0, 0, 7.9, 3.7, 0);
    const acts = [{ at: 0, to, c, s, lines, say: "tree" }], search = (t, key) => {
      const path = [], mark = { at: fill(-1), c: fill(INK), s: Float32Array.from(s, (v) => v + 0.05), up: fill(0) }, trace = [];
      for (let v = key; v; v = parent[v]) path.unshift(v);
      path.forEach((v, i) => {
        mark.at[v] = t + 0.13 * i; mark.up[v] = 0.05;
        if (i) trace.push([...to.slice(3 * path[i - 1], 3 * path[i - 1] + 3), ...to.slice(3 * v, 3 * v + 3), INK, 2.6, t + 0.13 * i - 0.1, 1]);
      });
      acts.push({ at: t, mark, trace });
    };
    let t = 2.4;
    const nearest = (p) => { let best = 1, d = 1e9; for (let v = 1; v < N; v += 2) { const q = Math.hypot(to[3 * v] - p[0], to[3 * v + 1] - p[1]); if (q < d) { d = q; best = v; } } return best; };
    for (let i = 0; i < 5; i++, t += 2.3) search(t, pick && !i ? nearest(pick) : 2 * Math.floor((N / 2) * ((i * 0.382 + 0.15 + 0.1 * rand()) % 1)) + 1);
    return { yaw: 0.3, pitch: 0.3, acts, seconds: t + 0.8, facts: { keys: N - 1, levels: 14 }, picks: true };
  }

  /* ------------------------------------------------ Part III: shortest routes */
  // Smooth random heights from 0 to 1.
  function hills(rand) {
    const S = 64, g = Float32Array.from({ length: S * S }, rand), at = (i, j) => g[(((j % S) + S) % S) * S + (((i % S) + S) % S)], ease = (t) => t * t * (3 - 2 * t);
    const one = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
    return (x, y) => 0.62 * one(x, y) + 0.26 * one(2.1 * x + 9, 2.1 * y + 4) + 0.12 * one(4.3 * x + 1, 4.3 * y + 7);
  }
  class Heap {   // a binary heap of numbers with their values
    constructor() { this.k = []; this.v = []; }
    get size() { return this.k.length; }
    push(k, v) {
      let i = this.k.length;
      for (; i; ) { const p = (i - 1) >> 1; if (this.v[p] <= v) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; }
      this.k[i] = k; this.v[i] = v;
    }
    pop() {
      const top = this.k[0], k = this.k.pop(), v = this.v.pop(), n = this.k.length;
      if (n) {
        let i = 0;
        for (let j = 1; j < n; j = 2 * i + 1) { if (j + 1 < n && this.v[j + 1] < this.v[j]) j++; if (this.v[j] >= v) break; this.k[i] = this.k[j]; this.v[i] = this.v[j]; i = j; }
        this.k[i] = k; this.v[i] = v;
      }
      return top;
    }
  }
  function country(seed) {
    const rand = rng(seed), W = 270, H = 112, D = 0.0625, wet = hills(rand), coast = hills(rand), high = hills(rand);
    const id = new Int32Array(W * H).fill(-1), seen = new Uint8Array(W * H), cells = [], heap = new Heap();
    const lake = (i, j) => wet(i / 21, j / 21) > 0.665, far = (i, j) => (Math.abs((i - W / 2) / 124) ** 3 + Math.abs((j - H / 2) / 50) ** 3) ** (1 / 3) * (0.72 + 0.56 * coast(i / 17 + 5, j / 17));
    const add = (i, j) => { if (i < 0 || j < 0 || i >= W || j >= H || seen[j * W + i] || lake(i, j)) return; seen[j * W + i] = 1; heap.push(j * W + i, far(i, j)); };
    for (let r = 0; !heap.size; r++) add(W / 2 + r, H / 2);
    while (cells.length < N) { const q = heap.pop(), i = q % W, j = (q - i) / W; id[q] = cells.length; cells.push(q); add(i + 1, j); add(i - 1, j); add(i, j + 1); add(i, j - 1); }
    const to = new Float32Array(3 * N), main = new Uint8Array(N), next = Array.from({ length: N }, () => []), roads = [];
    const big = (i) => (i % 15) === (Math.floor(i / 15) * 7) % 5 + 4;
    cells.forEach((q, v) => {
      const i = q % W, j = (q - i) / W, m = (big(i) ? 1 : 0) + (big(j) ? 1 : 0), shake = m ? 0.12 : 0.5;
      main[v] = m;
      to.set([(i - W / 2 + shake * (rand() - 0.5)) * D, (j - H / 2 + shake * (rand() - 0.5)) * D, 0.03 + 1.15 * Math.max(0, high(i / 26, j / 26) - 0.46) ** 1.15 * 1.6], 3 * v);
    });
    cells.forEach((q, v) => {
      const i = q % W, j = (q - i) / W;
      for (const [u, fast] of [[i + 1 < W ? id[q + 1] : -1, big(j)], [j + 1 < H ? id[q + W] : -1, big(i)]]) {
        if (u < 0) continue;
        const len = Math.hypot(to[3 * u] - to[3 * v], to[3 * u + 1] - to[3 * v + 1]), time = fast ? len / 1.6 : len * (1 + 0.45 * rand());
        next[v].push([u, time]); next[u].push([v, time]);
        if (fast) roads.push([...to.slice(3 * v, 3 * v + 3), ...to.slice(3 * u, 3 * u + 3), QUIET, 1, -1, 0.55]);
      }
    });
    return { to, next, main, roads };
  }
  // Dijkstra's algorithm. With `bound`, it is A*: the order counts the straight line to the goal with the highest speed.
  function route(map, start, goal, bound) {
    const dist = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N), order = [], heap = new Heap(), p = map.to;
    const rest = (v) => (bound ? Math.hypot(p[3 * v] - p[3 * goal], p[3 * v + 1] - p[3 * goal + 1]) / 1.6 : 0);
    dist[start] = 0; heap.push(start, rest(start));
    while (heap.size) {
      const v = heap.pop();
      if (done[v]) continue;
      done[v] = 1; order.push(v);
      if (v === goal) break;
      for (const [u, w] of map.next[v]) if (dist[v] + w < dist[u]) { dist[u] = dist[v] + w; from[u] = v; heap.push(u, dist[u] + rest(u)); }
    }
    const path = [];
    for (let v = goal; v >= 0; v = from[v]) path.unshift(v);
    return { order, path, dist };
  }
  let land = null;
  function map(seed, pick) {
    land = land || country(7);
    const p = land.to, near = (x, y) => { let best = 0, d = 1e9; for (let v = 0; v < N; v++) { const q = Math.hypot(p[3 * v] - x, p[3 * v + 1] - y); if (q < d) { d = q; best = v; } } return best; };
    const start = near(-3, 0.3), goal = pick ? near(pick[0], pick[1]) : near(4.5, 0.8), plain = route(land, start, goal, false), quick = route(land, start, goal, true);
    const c = fill(QUIET), s = Float32Array.from(land.main, (m) => 0.03 + 0.012 * m), ends = [start, goal], end = plain.dist[goal] || 1, RATE = 4 / Math.max(4000, plain.order.length);
    const mark = (r, t) => {
      const m = { at: fill(-1), c: fill(0), s: fill(0.05), up: fill(0.3) };
      r.order.forEach((v, i) => { m.at[v] = t + RATE * i; m.c[v] = hue((0.96 * r.dist[v]) / end); m.s[v] = 0.045 + 0.012 * land.main[v]; });
      for (const v of ends) { m.c[v] = INK; m.s[v] = 0.2; }
      return m;
    };
    for (const v of ends) { c[v] = INK; s[v] = 0.2; }
    const way = (r, t) => r.path.slice(1).map((v, i) => [...lift(r.path[i]), ...lift(v), INK, 3.2, t + (1.1 * i) / r.path.length, 1]), lift = (v) => [p[3 * v], p[3 * v + 1], p[3 * v + 2] + 0.05];
    const names = [{ text: "start", p: lift(start) }, { text: "goal", p: lift(goal) }];
    const t1 = 2.3, e1 = t1 + RATE * plain.order.length, t2 = e1 + 3.4, e2 = t2 + 0.7 + RATE * quick.order.length;
    const acts = [
      { at: 0, to: p, c, s, lines: land.roads, names, say: "map" },
      { at: t1, mark: mark(plain, t1), trace: way(plain, e1 + 0.1), names },
      { at: e1, say: "dijkstra" },
      { at: t2, to: p, c, s, time: 0.6, arc: 0, names, trace: [], say: "bound" },
      { at: t2 + 0.7, mark: mark(quick, t2 + 0.7), trace: way(quick, e2 + 0.1), names },
      { at: e2, say: "astar" },
    ];
    return { yaw: -0.2, pitch: 0.66, acts, seconds: e2 + 4.4, facts: { crossings: N, dijkstra: plain.order.length, astar: quick.order.length }, picks: true };
  }

  /* ------------------------------------------------ Part IV: a B+ tree */
  function pages(seed, pick) {
    const rand = rng(seed), LEAVES = 251, INNER = 4, to = new Float32Array(3 * N), c = fill(DIM), s = fill(0.03), lines = [], centre = [];
    const STEP = 0.43, box = (p, x, y, z, d, n, v) => {       // page p: 8 × 8 entries around (x, y, z), and n of them are in use
      centre[p] = [x, y, z, d];
      for (let e = 0; e < 64; e++) { const q = 64 * p + e; to.set([x + ((e % 8) - 3.5) * d, y + ((e >> 3) - 3.5) * d, z], 3 * q); c[q] = e < n ? hue(v) : DIM; s[q] = e < n ? 0.86 * d : 0.4 * d; }
      const r = 4.45 * d, k = [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]];
      k.forEach((a, i) => lines.push([...a, z, ...k[(i + 1) % 4], z, hue(v), 1, -1, p < 5 ? 0.8 : 0.3]));
    };
    const spot = (l) => { const b = Math.floor(l / 63), i = l % 63; return [(b - 1.5) * 4.05 + ((i % 9) - 4) * STEP, (Math.floor(i / 9) - 3) * STEP]; };
    box(0, 0, 0, 2.75, 0.082, INNER, 0.95);
    for (let i = 0; i < INNER; i++) box(1 + i, (i - 1.5) * 4.05, 0, 1.45, 0.062, i < 3 ? 63 : LEAVES - 189, 0.62);
    for (let l = 0; l < LEAVES; l++) { const [x, y] = spot(l); box(1 + INNER + l, x, y, 0.05, 0.041, 64, 0.1 + 0.16 * (l / LEAVES)); }
    const point = (q) => [...to.slice(3 * q, 3 * q + 3)];
    for (let i = 0; i < INNER; i++) lines.push([...point(i), ...centre[1 + i].slice(0, 3), hue(0.85), 1.3, -1, 0.7]);
    for (let l = 0; l < LEAVES; l++) lines.push([...point(64 * (1 + Math.floor(l / 63)) + (l % 63)), ...centre[5 + l].slice(0, 3), hue(0.4), 0.7, -1, 0.26]);
    const acts = [{ at: 0, to, c, s, lines, names: [{ text: "root", p: [0.45, 0, 2.75], side: 1 }], say: "pages" }];
    const look = (t, leaf, slot, scan) => {
      const mark = { at: fill(-1), c: fill(hue(0.9)), s: Float32Array.from(s, (v) => 1.2 * v), up: fill(0) }, trace = [], inner = 1 + Math.floor(leaf / 63), path = [leaf < 63 ? 0 : leaf < 126 ? 1 : leaf < 189 ? 2 : 3, 64 * inner + (leaf % 63), 64 * (5 + leaf) + slot];
      const read = (p, when, col) => { for (let e = 0; e < 64; e++) { const q = 64 * p + e; if (c[q] === DIM) continue; mark.at[q] = when + 0.0025 * e; mark.c[q] = col; mark.up[q] = 0.1; } };
      read(0, t, hue(1)); read(inner, t + 0.6, hue(0.86)); read(5 + leaf, t + 1.2, hue(0.72));
      path.forEach((q, i) => { mark.at[q] = t + 0.6 * i + 0.3; mark.c[q] = INK; mark.s[q] = 2.1 * s[q]; mark.up[q] = 0; });
      trace.push([...point(path[0]), ...centre[inner].slice(0, 3), INK, 2.4, t + 0.42, 1], [...point(path[1]), ...centre[5 + leaf].slice(0, 3), INK, 2.4, t + 1.02, 1]);
      for (let i = 1; i <= scan && leaf + i < LEAVES; i++) read(5 + leaf + i, t + 2 + 0.07 * i, hue(0.72 - 0.34 * (i / scan)));
      acts.push({ at: t, mark, trace });
    };
    const found = (p) => { let best = 0, d = 1e9; for (let l = 0; l < LEAVES; l++) { const [x, y] = spot(l), q = Math.hypot(x - p[0], y - p[1]); if (q < d) { d = q; best = l; } } return best; };
    const list = [pick ? found(pick) : 98, 205, 31, 150];
    let t = 2.4;
    list.forEach((leaf, i) => { if (i === 1) acts.push({ at: t + 1.9, say: "scan" }); look(t, leaf, Math.floor(64 * rand()), i % 2 ? 36 : 0); t += i % 2 ? 5.4 : 2.9; });
    return { yaw: 0.16, pitch: 0.56, acts: acts.sort((a, b) => a.at - b.at), seconds: t + 0.2, facts: { records: 64 * LEAVES, pages: 256 }, picks: true };
  }

  /* ------------------------------------------------ Part V: the queue of a server */
  function queue(seed) {
    const LOADS = [0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95], R = LOADS.length, M = N / R;
    // All requests need one unit of work, and they come at random moments. A request waits for the ones before it.
    const serve = (load, n, rand, out) => { let wait = 0; for (let i = 0; i < n; i++) { out[i] = wait + 1; wait = Math.max(0, wait + 1 + Math.log(1 - rand()) / load); } return out; };
    const low = new Float32Array(3 * N), to = new Float32Array(3 * N), c = fill(0), s = fill(0.036), delay = fill(0), lines = [];
    const runs = LOADS.map((load, r) => serve(load, M + 4000, rng(seed + 31 * r), new Float32Array(M + 4000)).subarray(4000)), most = Math.max(...runs.map((a) => a.reduce((x, y) => Math.max(x, y))));
    LOADS.forEach((load, r) => {
      const warm = runs[r], y = (r - (R - 1) / 2) * 0.92;
      for (let i = 0; i < M; i++) {
        const q = r * M + i, x = (i / (M - 1) - 0.5) * 15.8, z = 0.03 + (2.9 * warm[i]) / most;
        low.set([x, y, 0.02], 3 * q); to.set([x, y, z], 3 * q); c[q] = hue(0.02 + (1.05 * warm[i]) / most); delay[q] = 3.9 * (i / M) + 0.09 * r;
        lines.push([x, y, 0, x, y, z, c[q], 1, 2.3 + delay[q] + 0.12, 0.2]);
      }
    });
    const names = [{ text: "50 % busy", short: "50 %", p: [-7.9, -3.3, 0], side: -1 }, { text: "95 % busy", short: "95 %", p: [-7.9, 3.3, 0.1], side: -1 }];
    const acts = [{ at: 0, to: low, c: fill(QUIET), s, names, say: "queue" }, { at: 2.2, lines }, { at: 2.3, to, c, s, delay, time: 0.42, arc: 0, names }, { at: 7.2, say: "tail" }];
    return { yaw: -0.22, pitch: 0.42, acts, seconds: 12.6, facts: { low: 4.34, high: 45.9 } };      // the exact 99th percentiles of this queue (M/D/1), in units of the work
  }

  /* ------------------------------------------------ Part VI: the threads of a GPU */
  function threads() {
    const MOST = 80, D = 0.0555, GAP = 0.12, low = new Float32Array(3 * N), to = new Float32Array(3 * N), c = fill(0), s = fill(0.05), time = fill(0), delay = fill(0), steps = new Uint8Array(N), STEP = 0.05;
    const X = (i) => (i - 127.5) * D + (Math.floor(i / 16) - 7.5) * GAP, Y = (j) => (j - 31.5) * D + (Math.floor(j / 16) - 1.5) * GAP;
    for (let j = 0; j < 64; j++) for (let i = 0; i < 256; i++) {
      const x = -0.66 + (i - 127.5) * 0.0113, y = (j - 31.5) * 0.0178;      // the middle of the Mandelbrot set
      let a = 0, b = 0, n = 0;
      for (; n < MOST && a * a + b * b < 4; n++) [a, b] = [a * a - b * b + x, 2 * a * b + y];
      const q = 256 * j + i, z = 0.03 + (1.75 * n) / MOST;
      steps[q] = n; low.set([X(i), Y(j), 0.03], 3 * q); to.set([X(i), Y(j), z], 3 * q); c[q] = hue(n / MOST); time[q] = Math.max(0.05, STEP * n);
    }
    const mark = { at: fill(-1), c, s: fill(0.056), up: fill(0.1) }, t = 2.4;
    let busy = 0, all = 0;
    for (let w = 0; w < N / 32; w++) {     // a warp: two rows of 16 threads
      const col = w % 16, row = Math.floor(w / 16), list = Array.from({ length: 32 }, (_, k) => 256 * (2 * row + (k >> 4)) + 16 * col + (k & 15)), end = Math.max(...list.map((q) => steps[q]));
      for (const q of list) { mark.at[q] = t + STEP * end + 0.05; busy += steps[q]; all += end; }
    }
    const lines = [];
    for (let b = 0; b < 64; b++) { const x0 = X(16 * (b % 16)) - D, x1 = X(16 * (b % 16) + 15) + D, y0 = Y(16 * (b >> 4)) - D, y1 = Y(16 * (b >> 4) + 15) + D; [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]].forEach(([p, q, u, v]) => lines.push([p, q, 0, u, v, 0, QUIET, 1, -1, 0.6])); }
    const acts = [{ at: 0, to: low, c: fill(QUIET), s, lines, say: "threads" }, { at: t, to, c: fill(QUIET), s, delay, time, arc: 0, linear: true, mark }, { at: t + STEP * MOST + 0.3, say: "warps" }];
    return { yaw: 0.3, pitch: 0.52, acts, seconds: t + STEP * MOST + 5.4, facts: { idle: Math.round(100 * (1 - busy / all)) } };
  }

  const SCENES = { sort, tree, map, pages, queue, threads };
  function buildScene(which, extra, pick) {
    switch (which) {
      case "sort": return sort(5 + extra, pick);
      case "tree": return tree(3 + extra, pick);
      case "map": return map(1 + extra, pick);
      case "pages": return pages(5 + extra, pick);
      case "queue": return queue(9 + extra, pick);
      case "threads": return threads(extra, pick);
      default: return null;
    }
  }

  /* ================================================================ camera */
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const TAN = 0.235;                                     // the tangent of half of the vertical angle: a long lens
  function camera({ yaw, pitch, at, far }, aspect) {
    const back = [Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)], eye = at.map((v, i) => v + far * back[i]);
    const f = back.map((v) => -v), r = [Math.cos(yaw), Math.sin(yaw), 0], u = cross(r, f), sx = 1 / (TAN * aspect), sy = 1 / TAN;
    return { eye, f, r, u, m: new Float32Array([sx * r[0], sy * u[0], 0, f[0], sx * r[1], sy * u[1], 0, f[1], sx * r[2], sy * u[2], 0, f[2], -sx * dot(r, eye), -sy * dot(u, eye), 0, -dot(f, eye)]) };
  }
  const project = (m, p) => { const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, w]; };
  const word = (q, w) => (w < 620 && q.short) || q.text;      // a narrow picture has the short names
  // The place of the camera from which the points of a scene fill the picture, at the beginning and at the end. A name at the side needs room, too.
  function fit(scene, w, h) {
    const aspect = w / h, tags = ((scene.acts.find((a) => a.names) || {}).names || []).filter((q) => q.side);
    const slim = Math.min(1, Math.max(0, (1.5 - aspect) / 0.9)), turn = Math.sign(scene.yaw || 1), sets = scene.acts.filter((a) => a.to).map((a) => a.to), all = [];
    for (const to of new Set([sets[0], sets[sets.length - 1]])) for (let i = 0; i < 3 * N; i += 3 * 13) all.push([to[i], to[i + 1], to[i + 2]]);
    const pose = { yaw: scene.yaw + turn * 0.5 * slim, pitch: scene.pitch + 0.12 * slim, at: [0, 0, 1], far: 30 };
    for (let k = 0; k < 14; k++) {
      const cam = camera(pose, aspect);
      let a = 9, b = -9, c = 9, d = -9;
      for (const p of all) { const [x, y] = project(cam.m, p); if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y; }
      for (const q of tags) { const x = project(cam.m, q.p)[0] + (q.side * 2 * (7.4 * word(q, w).length + 14)) / w; if (x < a) a = x; if (x > b) b = x; }
      const room = Math.max((b - a) / 1.8, (d - c) / 1.66), side = ((a + b) / 2) * pose.far * TAN * aspect, up = ((c + d) / 2 + 0.02) * pose.far * TAN;
      pose.at = pose.at.map((v, i) => v + side * cam.r[i] + up * cam.u[i]);
      pose.far *= 0.3 + 0.7 * room;
    }
    return pose;
  }

  /* =============================================================== shaders */
  const HEAD = `#version 300 es
precision highp float;
uniform mat4 uCam; uniform vec2 uSize;
uniform vec4 uLens;          // the focal length in pixels, the distance of the sharp plane, the strength of the blur, pixels per CSS pixel
uniform float uDark, uClock;
uniform sampler2D uPalette;
vec3 eye(vec3 p) { vec4 q = uCam * vec4(p, 1.); return vec3((q.xy / q.w * .5 + .5) * uSize, q.w); }
float blur(float w) { return uLens.z * abs(1. - uLens.y / w) * uLens.w; }
vec4 clip(vec2 p) { return vec4(p / uSize * 2. - 1., 0., 1.); }
vec3 ink(float c) { return texelFetch(uPalette, ivec2(int(c + .5), 0), 0).rgb; }
const vec4 NOWHERE = vec4(2., 2., 0., 1.);
`;
  /* A point is a small ball. It flies on an arc, and it is a streak from its place a moment ago to its place now. A
     point that is not at the distance of the sharp plane is a larger and paler disc. */
  const POINT_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aFrom; layout(location=2) in vec4 aTo;     // place and colour
layout(location=3) in vec4 aGo; layout(location=4) in vec4 aMark;     // delay, time, size, a random number; moment, colour and size after it, height of the wave
uniform float uT, uArc, uLinear, uMirror;
flat out vec4 vCol; flat out vec4 vCap; out vec2 vL;
float way(float u) { float k = clamp((u - aGo.x) / aGo.y, 0., 1.); return k; }
float soft(float k) { return uLinear > .5 ? k : k < .5 ? 4. * k * k * k : 1. - pow(2. - 2. * k, 3.) / 2.; }
vec3 place(float u) {
  float k = way(u), s = sin(3.14159 * k) * uArc, a = aGo.w * 6.2832 + 2.4 * k;
  return mix(aFrom.xyz, aTo.xyz, soft(k)) + s * vec3(cos(a), .7 * sin(a), .35 + .9 * fract(aGo.w * 7.13));
}
void main() {
  vec3 q = place(uT), p = place(uT - .026);
  float since = uClock - aMark.x, wave = aMark.x < 0. ? 0. : aMark.w * exp(-pow(since / .13, 2.)), heat = 0., size = aGo.z;
  vec3 c = mix(ink(aFrom.w), ink(aTo.w), soft(way(uT)));
  if (aMark.x >= 0. && since >= 0.) { heat = exp(-since / .28); c = ink(aMark.y); size = aMark.z; }
  p.z += wave; q.z += wave;
  float more = 0., pale = 1.;
  if (uMirror > .5) {
    if (uDark > .5) { pale = .2 * exp(-.9 * q.z); more = 3. + 9. * q.z; p.z = -p.z; q.z = -q.z; }       // the reflection on the floor
    else { pale = .3 / (1. + 2.2 * q.z); more = 1. + 5. * q.z; p.z = q.z = 0.; c = vec3(.45, .52, .66); }  // the shadow
  }
  if (size <= 0.) { gl_Position = NOWHERE; return; }
  vec3 A = eye(p), B = eye(q);
  if (B.z < .3 || A.z < .3) { gl_Position = NOWHERE; return; }
  vec2 d = B.xy - A.xy; float len = min(length(d), 46. * uLens.w);
  vec2 dir = len > .4 ? normalize(d) : vec2(1., 0.);
  float r = .5 * size * uLens.x / B.z * (1. + .5 * heat), thin = min(1., r / (.62 * uLens.w)); r = max(r, .62 * uLens.w);
  float coc = blur(B.z) + more * uLens.w * .5, R = sqrt(r * r + coc * coc);
  vL = vec2(aQuad.x * (len * .5 + R + 1.), aQuad.y * (R + 1.));
  vCap = vec4(len * .5, R, 1. + .8 * coc, heat);
  vCol = vec4(c, pale * thin * thin * r * r / (R * R) / (1. + .3 * len / R));
  gl_Position = vCol.a < .004 ? NOWHERE : clip(B.xy - dir * len * .5 + dir * vL.x + vec2(-dir.y, dir.x) * vL.y);
}`;
  const POINT_FS = `#version 300 es
precision highp float;
uniform float uDark;
flat in vec4 vCol; flat in vec4 vCap; in vec2 vL; out vec4 o;
void main() {
  vec2 q = vec2(sign(vL.x) * max(abs(vL.x) - vCap.x, 0.), vL.y); float d = length(q), R = vCap.y;
  float a = clamp((R + .5 - d) / vCap.z, 0., 1.);
  if (a <= 0.) discard;
  a *= vCol.a;
  vec2 u = q / R; vec3 n = vec3(u, sqrt(max(1. - dot(u, u), 0.)));
  float l = max(dot(n, normalize(vec3(-.45, .75, .7))), 0.);
  if (uDark > .5) o = vec4(vCol.rgb * (.45 + .75 * l + 2.4 * vCap.w) * a, 0.);
  else o = vec4(mix(vec3(1.), vCol.rgb * mix(.82 + .3 * l, 1.08, smoothstep(.12, .42, min(vCol.r, vCol.g) - vCol.b)), min(a * (.95 + .4 * vCap.w), 1.)), 1.);      // the light theme multiplies, like ink on paper. A yellow point has no shadow, because a dark yellow is a brown
}`;
  /* A line between two places. With a moment, it grows from its first end to the second one. */
  const LINE_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec3 aA; layout(location=2) in vec3 aB; layout(location=3) in vec4 aLook;   // colour, width, moment, strength
uniform float uShow;
flat out vec4 vCol; flat out vec2 vCap; out vec2 vL;
void main() {
  float grow = aLook.z < 0. ? 1. : clamp((uClock - aLook.z) / .12, 0., 1.), heat = aLook.z < 0. ? 0. : exp(-max(uClock - aLook.z, 0.) / .5);
  vec3 A = eye(aA), B = eye(mix(aA, aB, grow));
  if (grow <= 0. || uShow <= 0. || A.z < .3 || B.z < .3) { gl_Position = NOWHERE; return; }
  vec2 d = B.xy - A.xy; float len = length(d); vec2 dir = len > .01 ? d / len : vec2(1., 0.);
  float r = .5 * aLook.y * uLens.w, w = mix(A.z, B.z, aQuad.x * .5 + .5), coc = .7 * blur(w), R = sqrt(r * r + coc * coc);
  vL = vec2(aQuad.x * (len * .5 + R + 1.), aQuad.y * (R + 1.));
  vCap = vec2(len * .5, R);
  vCol = vec4(ink(aLook.x) * (1. + uDark * 1.6 * heat), aLook.w * uShow * r / R);
  gl_Position = clip((A.xy + B.xy) * .5 + dir * vL.x + vec2(-dir.y, dir.x) * vL.y);
}`;
  const LINE_FS = `#version 300 es
precision highp float;
uniform float uDark;
flat in vec4 vCol; flat in vec2 vCap; in vec2 vL; out vec4 o;
void main() {
  float d = length(vec2(max(abs(vL.x) - vCap.x, 0.), vL.y)), a = clamp(vCap.y + .5 - d, 0., 1.) * vCol.a;
  if (a <= 0.) discard;
  o = uDark > .5 ? vec4(vCol.rgb * a * .8, 0.) : vec4(mix(vec3(1.), vCol.rgb, a * .9), 1.);
}`;
  const FULL_VS = `#version 300 es
out vec2 vUV; void main() { vUV = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.); gl_Position = vec4(vUV * 2. - 1., 0., 1.); }`;
  /* The floor: a net of dots that goes away into the mist, and a pool of light below the points. */
  const FLOOR_FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform vec3 uEye, uF, uR, uU, uBack, uGrid, uPool; uniform vec2 uTan, uMid; uniform float uDark;
void main() {
  vec2 n = vUV * 2. - 1.; vec3 ray = uF + uR * n.x * uTan.x + uU * n.y * uTan.y, c = uBack;
  if (ray.z < -.001) {
    vec2 p = uEye.xy - ray.xy * uEye.z / ray.z, w = fwidth(p) * .75, g = (fract(p / .5) - .5) * .5, m = (p - uMid) / vec2(11., 7.);
    float mist = exp(-dot(m, m) * 1.6), r = .017;
    float a = (1. - smoothstep(.75, 1.25, length(g / (r + w)))) * r * r / ((r + w.x) * (r + w.y)) * 2.2;
    c = uDark > .5 ? c + uPool * exp(-dot(m, m) * 2.6) + uGrid * min(a, 1.) * mist : c * mix(vec3(1.), uPool, exp(-dot(m, m) * 2.6)) * mix(vec3(1.), uGrid, min(a, 1.) * mist);
  }
  o = vec4(c, 1.);
}`;
  const DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep; uniform float uFrom;
vec3 t(vec2 d) { vec3 c = texture(uTex, vUV + d * uStep).rgb; float l = max(max(c.r, c.g), c.b); return uFrom > 0. ? c * max(l - uFrom, 0.) / max(l, 1e-4) / (1. + .22 * l) : c; }
void main() { o = vec4((t(vec2(0.)) * 4. + t(vec2(-1.)) + t(vec2(1.)) + t(vec2(1., -1.)) + t(vec2(-1., 1.))) / 8., 1.); }`;
  const UP_FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep;
vec3 t(float x, float y) { return texture(uTex, vUV + vec2(x, y) * uStep).rgb; }
void main() { o = vec4((t(-2., 0.) + t(2., 0.) + t(0., -2.) + t(0., 2.) + 2. * (t(-1., 1.) + t(1., 1.) + t(1., -1.) + t(-1., -1.))) / 12., 1.); }`;
  const OUT_FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o; uniform sampler2D uTex, uBloom; uniform vec3 uBack; uniform vec2 uSize; uniform float uK, uDpr;
vec3 shoulder(vec3 x) { vec3 k = vec3(.7); return mix(x, k + (1. - k) * (1. - exp(-(x - k) / (1. - k))), step(k, x)); }
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = texture(uTex, vUV).rgb;
  if (uK > 0.) c += texture(uBloom, vUV).rgb * uK;
  vec2 rim = min(vUV, 1. - vUV) * uSize / uDpr;
  c = mix(uBack, uK > 0. ? shoulder(c) : c, smoothstep(0., 1., min(rim.x / 56., 1.)) * smoothstep(0., 1., min(rim.y / 34., 1.)));     // the picture has no edge: it goes over into the page
  o = vec4(srgb(clamp(c, 0., 1.)) + (hash(gl_FragCoord.xy) - .5) / 255., 1.);
}`;
  const NAME_VS = `#version 300 es
layout(location=0) in vec2 aQuad; uniform vec4 uBox; uniform vec2 uSize; out vec2 vUV;
void main() { vUV = aQuad * vec2(.5, -.5) + .5; gl_Position = vec4((uBox.xy + aQuad * uBox.zw) / uSize * 2. - 1., 0., 1.); }`;
  const NAME_FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform float uShow; void main() { o = texture(uTex, vUV) * uShow; }`;

  /* ================================================================ engine */
  function engine(canvas, post) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("no WebGL 2");
    let prog, quad, points, base, trace, targets = null, palette, theme = null, w = 1, h = 1, dpr = 1, share = 1;
    let scene = null, name = "", clock = 0, act = 0, moved = 0, flight = { time: 1, arc: 0, linear: false, longest: 1 }, looping = false, last = 0, visible = true, paused = false, still = false, lost = false;
    let pose = null, goal = null, show = 0, sway = 0, names = [], shown = 0, fontReady = false, told = false;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const cpu = { from: new Float32Array(4 * N), to: new Float32Array(4 * N), go: new Float32Array(4 * N), mark: new Float32Array(4 * N) };   // what the GPU has, for the next flight and for a lost context
    const slot = Int32Array.from({ length: N }, (_, i) => i);          // the place of each point of the scene in the buffers
    let lines = [], bright = [];
    const gaps = [];

    /* ------------------------------------------------------------ set up */
    /* All programs are started first, and only then does ask() wait for the results. So the browser can compile them side by side. */
    const program = (vs, fs) => {
      const p = gl.createProgram();
      const parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => { const q = gl.createShader(type); gl.shaderSource(q, src); gl.compileShader(q); gl.attachShader(p, q); return q; });
      gl.linkProgram(p);
      return { p, u: {}, parts };
    };
    const ask = ({ p, u, parts }) => {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(parts.map((q) => gl.getShaderInfoLog(q)).join(" ") + gl.getProgramInfoLog(p));
      for (const q of parts) gl.deleteShader(q);
      for (let i = 0, k = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < k; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
    };
    function lineSet() {
      const vao = gl.createVertexArray(), b = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      [[3, 0], [3, 12], [4, 24]].forEach(([n, off], i) => { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, n, gl.FLOAT, false, 40, off); gl.vertexAttribDivisor(1 + i, 1); });
      return { vao, b, n: 0 };
    }
    function setup() {
      if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) throw new Error("no float render targets");
      prog = { point: program(POINT_VS, POINT_FS), line: program(LINE_VS, LINE_FS), floor: program(FULL_VS, FLOOR_FS), down: program(FULL_VS, DOWN_FS), up: program(FULL_VS, UP_FS), out: program(FULL_VS, OUT_FS), name: program(NAME_VS, NAME_FS) };
      Object.values(prog).forEach(ask);
      quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      points = { vao: gl.createVertexArray(), full: gl.createVertexArray(), quad: gl.createVertexArray() };
      gl.bindVertexArray(points.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(points.vao); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      ["from", "to", "go", "mark"].forEach((k, i) => {
        points[k] = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, points[k]); gl.bufferData(gl.ARRAY_BUFFER, cpu[k], gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1 + i, 1);
      });
      base = lineSet(); trace = lineSet();
      gl.bindVertexArray(null);
      targets = null; palette = null;
      put(base, lines); put(trace, bright);
      if (theme) paint();
      for (const q of names) q.tex = null;
    }
    function put(set, list) {
      const d = new Float32Array(10 * list.length);
      list.forEach((q, i) => d.set(q, 10 * i));
      gl.bindBuffer(gl.ARRAY_BUFFER, set.b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
      set.n = list.length;
    }
    function paint() {
      const d = new Float32Array(4 * 256), { ramp } = theme;
      for (let i = 0; i < 200; i++) { const u = Math.min(3.9999, (i / 199) * 4), k = Math.floor(u), t = u - k; for (let j = 0; j < 3; j++) d[4 * i + j] = ramp[k][j] * (1 - t) + ramp[k + 1][j] * t; }
      [[QUIET, theme.quiet], [INK, theme.ink], [BAD, theme.bad], [OK, theme.ok], [ACCENT, theme.accent], [DIM, theme.dim]].forEach(([i, c]) => d.set(c, 4 * i));
      if (!palette) palette = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, palette);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, 1, 0, gl.RGBA, gl.FLOAT, d);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    }
    function target(tw, th) {
      const tex = gl.createTexture(), fbo = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, tw, th);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fbo, w: tw, h: th };
    }
    function size() {
      const pw = Math.max(1, Math.round(w * dpr * share)), ph = Math.max(1, Math.round(h * dpr * share));
      if (targets && targets[0].w === pw && targets[0].h === ph) return;
      if (targets) for (const t of targets) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
      canvas.width = pw; canvas.height = ph;
      targets = [1, 2, 4, 8, 16].map((k) => target(Math.max(1, Math.ceil(pw / k)), Math.max(1, Math.ceil(ph / k))));
    }

    /* -------------------------------------------------------- the points */
    const soft = (k) => (flight.linear ? k : k < 0.5 ? 4 * k * k * k : 1 - (2 - 2 * k) ** 3 / 2);
    // The places of the points now: the same formula as in the shader. A new flight begins there.
    function freeze() {
      const { from, to, go, mark } = cpu, u = clock - moved;
      for (let i = 0; i < 4 * N; i += 4) {
        const k = Math.max(0, Math.min(1, (u - go[i]) / go[i + 1])), e = soft(k), s = Math.sin(Math.PI * k) * flight.arc, a = go[i + 3] * 6.2832 + 2.4 * k, r = go[i + 3] * 7.13;
        from[i] += (to[i] - from[i]) * e + s * Math.cos(a);
        from[i + 1] += (to[i + 1] - from[i + 1]) * e + 0.7 * s * Math.sin(a);
        from[i + 2] += (to[i + 2] - from[i + 2]) * e + s * (0.35 + 0.9 * (r - Math.floor(r)));
        from[i + 3] = mark[i] >= 0 && clock >= mark[i] ? mark[i + 1] : e > 0.5 ? to[i + 3] : from[i + 3];
      }
    }
    const upload = (k) => { gl.bindBuffer(gl.ARRAY_BUFFER, points[k]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, cpu[k]); };
    function perform(a, first) {
      if (a.to) {
        if (!first) freeze();
        const time = a.time == null ? 1.35 : a.time;
        let longest = 0;
        for (let i = 0; i < N; i++) {
          const q = 4 * slot[i], seed = cpu.go[q + 3], d = a.delay ? a.delay[i] : a.time == null ? 0.55 * seed : 0, t = typeof time === "number" ? time : time[i];
          cpu.to.set([a.to[3 * i], a.to[3 * i + 1], a.to[3 * i + 2], a.c[i]], q);
          cpu.go.set([d, t, a.s[i]], q);
          if (d + t > longest) longest = d + t;
        }
        if (first && still) cpu.from.set(cpu.to);
        moved = a.at;
        flight = { arc: a.arc == null ? 1 : a.arc, linear: !!a.linear, longest };
        if (!a.mark) for (let i = 0; i < 4 * N; i += 4) cpu.mark[i] = -1;
        upload("from"); upload("to"); upload("go"); upload("mark");
      }
      if (a.mark) {
        for (let i = 0; i < N; i++) cpu.mark.set([a.mark.at[i], a.mark.c[i], a.mark.s[i], a.mark.up[i]], 4 * slot[i]);
        upload("mark");
      }
      if (a.lines) { lines = a.lines; put(base, lines); }
      if (a.trace) { bright = a.trace; put(trace, bright); }
      if (a.names) name2(a.names);
      if (a.say) post({ type: "say", scene: name, key: a.say, facts: scene.facts });
    }
    // The points keep their order from left to right, so the pictures flow into one another.
    function match(a) {
      const old = Array.from({ length: N }, (_, i) => i), now = old.slice(), { to, go } = cpu;
      old.sort((p, q) => to[4 * p] - to[4 * q] || go[4 * p + 3] - go[4 * q + 3]);
      now.sort((p, q) => a.to[3 * p] - a.to[3 * q] || a.to[3 * p + 1] - a.to[3 * q + 1]);
      for (let r = 0; r < N; r++) slot[now[r]] = old[r];
    }
    let round = 0;
    function play(which, pick) {
      const nextRound = round + 1;
      const next = buildScene(which, 100 * (pick ? nextRound : 0), pick && pick.length ? pick : null);
      if (!next) return;
      const again = which === name && pick, first = !scene;
      if (!first) freeze();
      name = which; round = nextRound;
      if (first) {
        const rand = rng(1);
        for (let i = 0; i < N; i++) { const a = rand() * 6.2832, r = 3 + 9 * rand(); cpu.go[4 * i + 3] = rand(); cpu.from.set([r * Math.cos(a), 0.6 * r * Math.sin(a), 0.5 + 4 * rand(), QUIET], 4 * i); cpu.mark[4 * i] = -1; }
        cpu.to.set(cpu.from);
      }
      match(next.acts[0]);
      scene = next; clock = 0; act = 0; moved = 0; told = false;
      if (!again) { lines = []; show = 0; put(base, lines); }
      bright = []; put(trace, bright); names = again ? names : []; shown = again ? shown : 0;
      goal = fit(scene, w, h);
      if (!pose) { pose = { ...goal, at: [...goal.at], far: goal.far * (still ? 1 : 1.5), yaw: goal.yaw + (still ? 0 : 0.7) }; }
      if (again && scene.acts[1]) {          // the points are already there: begin with the first step of the algorithm
        const skip = scene.acts[1].at - 0.35;
        scene.acts[0].time = 0.3; scene.acts[0].arc = name === "sort" ? 1 : 0;
        for (const a of scene.acts.slice(1)) shift(a, name === "sort" ? 0 : skip);
        scene.seconds -= name === "sort" ? 0 : skip;
      }
      post({ type: "play", scene: name, seconds: scene.seconds });
      if (still) { finish(); return; }
      perform(scene.acts[act++], true);
      loop();
    }
    function shift(a, by) {
      a.at -= by;
      if (a.mark) a.mark.at.forEach((v, i, m) => { if (v >= 0) m[i] = v - by; });
      for (const set of [a.trace, a.lines]) if (set) for (const q of set) if (q[8] >= 0) q[8] -= by;
    }
    // Without motion: the last state of the scene.
    function finish() {
      clock = 0;
      scene.acts.forEach((a, i) => { perform(a, i === 0); if (a.to) { cpu.from.set(cpu.to); upload("from"); } });
      act = scene.acts.length; clock = scene.seconds + 100; show = shown = 1;
      Object.assign(pose, goal, { at: [...goal.at] });
      told = true;
      loop();
    }

    /* --------------------------------------------------- names in the picture */
    function name2(list) { names = list.map((q) => { const old = names.find((n) => n.text === q.text); return { ...q, tex: old && old.tex, w: old && old.w, h: old && old.h, look: old && old.look, said: old && old.said }; }); }
    function letter(q) {
      const k = Math.min(3, Math.max(1, dpr * 1.25)), font = `650 ${13 * k}px Geist, system-ui, sans-serif`, c = typeof OffscreenCanvas === "undefined" ? document.createElement("canvas") : new OffscreenCanvas(8, 8), x = c.getContext("2d");
      q.said = word(q, w);
      x.font = font;
      c.width = Math.ceil(x.measureText(q.said).width + 12 * k); c.height = Math.ceil(24 * k);
      x.font = font; x.textBaseline = "middle"; x.lineJoin = "round";
      x.strokeStyle = theme.css.back; x.lineWidth = 5 * k; x.strokeText(q.said, 6 * k, 12.5 * k);
      x.fillStyle = theme.css.ink; x.fillText(q.said, 6 * k, 12.5 * k);
      if (q.tex) gl.deleteTexture(q.tex);
      q.tex = gl.createTexture(); q.w = c.width / k; q.h = c.height / k; q.look = theme.dark;
      gl.bindTexture(gl.TEXTURE_2D, q.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }

    /* -------------------------------------------------------------- picture */
    const view = () => camera({ ...pose, yaw: pose.yaw + sway + 0.11 * pointer.x, pitch: Math.max(0.12, Math.min(1.3, pose.pitch - 0.07 * pointer.y)) }, w / h);
    const tex = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
    const into = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height); };
    const full = () => { gl.bindVertexArray(points.full); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    function draw() {
      size();
      const cam = view(), [main] = targets, k = dpr * share, dark = theme.dark, focus = pose.far;
      const common = (p) => {
        gl.useProgram(p.p);
        gl.uniformMatrix4fv(p.u.uCam, false, cam.m); gl.uniform2f(p.u.uSize, main.w, main.h);
        gl.uniform4f(p.u.uLens, main.h / (2 * TAN), focus, 8 * Math.min(1, h / 430), k);
        gl.uniform1f(p.u.uDark, dark ? 1 : 0); gl.uniform1f(p.u.uClock, clock);
        tex(3, palette, p.u.uPalette);
      };
      // 1. the floor
      into(main);
      gl.disable(gl.BLEND);
      const f = prog.floor;
      gl.useProgram(f.p);
      gl.uniform3fv(f.u.uEye, cam.eye); gl.uniform3fv(f.u.uF, cam.f); gl.uniform3fv(f.u.uR, cam.r); gl.uniform3fv(f.u.uU, cam.u);
      gl.uniform2f(f.u.uTan, (TAN * w) / h, TAN); gl.uniform2f(f.u.uMid, 0, 0); gl.uniform1f(f.u.uDark, dark ? 1 : 0);
      gl.uniform3fv(f.u.uBack, theme.back); gl.uniform3fv(f.u.uGrid, theme.grid); gl.uniform3fv(f.u.uPool, theme.pool);
      full();
      // 2. the reflections or the shadows, the lines and the points. Adding and multiplying do not need an order.
      gl.enable(gl.BLEND);
      if (dark) gl.blendFunc(gl.ONE, gl.ONE); else gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      const cloud = (mirror) => {
        const p = prog.point;
        common(p);
        gl.uniform1f(p.u.uT, clock - moved); gl.uniform1f(p.u.uArc, flight.arc); gl.uniform1f(p.u.uLinear, flight.linear ? 1 : 0); gl.uniform1f(p.u.uMirror, mirror ? 1 : 0);
        gl.bindVertexArray(points.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N);
      };
      cloud(true);
      for (const [set, on] of [[base, show], [trace, 1]]) {
        if (!set.n) continue;
        common(prog.line);
        gl.uniform1f(prog.line.u.uShow, on);
        gl.bindVertexArray(set.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, set.n);
      }
      cloud(false);
      gl.disable(gl.BLEND);
      // 3. the glow around bright points
      if (dark) {
        const pass = (p, a, b, from) => { into(b); gl.useProgram(p.p); tex(0, a.tex, p.u.uTex); gl.uniform2f(p.u.uStep, (from == null ? 1 : 1) / a.w, 1 / a.h); if (p.u.uFrom) gl.uniform1f(p.u.uFrom, from || 0); full(); };
        for (let i = 1; i < 5; i++) pass(prog.down, targets[i - 1], targets[i], i === 1 ? 0.55 : 0);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = 4; i > 1; i--) pass(prog.up, targets[i], targets[i - 1]);
        gl.disable(gl.BLEND);
      }
      // 4. to the screen, and the names on top
      into(null);
      const p = prog.out;
      gl.useProgram(p.p);
      tex(0, main.tex, p.u.uTex); tex(1, targets[1].tex, p.u.uBloom);
      gl.uniform3fv(p.u.uBack, theme.back); gl.uniform2f(p.u.uSize, main.w, main.h); gl.uniform1f(p.u.uK, dark ? 0.42 : 0); gl.uniform1f(p.u.uDpr, k);
      full();
      if (shown > 0.01 && names.length && fontReady) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(prog.name.p); gl.bindVertexArray(points.quad); gl.uniform2f(prog.name.u.uSize, w, h); gl.uniform1f(prog.name.u.uShow, shown);
        for (const q of names) {
          if (!q.tex || q.look !== dark || q.said !== word(q, w)) letter(q);
          const at = project(cam.m, q.p), x = (at[0] * 0.5 + 0.5) * w, y = (at[1] * 0.5 + 0.5) * h, side = q.side || 0;
          const cx = Math.max(q.w / 2 + 6, Math.min(w - q.w / 2 - 6, x + side * (q.w / 2 + 6))), cy = side ? y : y + 19;
          gl.useProgram(prog.name.p); tex(0, q.tex, prog.name.u.uTex);
          gl.uniform4f(prog.name.u.uBox, Math.round(cx), Math.round(cy), q.w / 2, q.h / 2);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        gl.disable(gl.BLEND);
      }
      if (!engine.drawn) { engine.drawn = true; post({ type: "drawn" }); }
    }

    /* ----------------------------------------------------------------- time */
    // Chrome stops a worker that has four unfinished pictures, but Firefox lets the queue get longer and longer. So the loop itself waits when there are four, and the time between two frames shows how slow the GPU is.
    const pending = [];
    function behind() {
      while (pending.length && gl.clientWaitSync(pending[0], 0, 0) !== gl.TIMEOUT_EXPIRED) gl.deleteSync(pending.shift());
      return pending.length > 3;
    }
    function frame(ms) {
      looping = false;
      if (lost || !scene || !theme || !visible) { last = 0; return; }
      if (behind()) { loop(); return; }
      const dt = Math.min(0.05, last ? (ms - last) / 1000 : 0.016), run = !paused && !still;
      if (last && run) measure(ms - last);
      last = ms;
      if (run) {
        clock += dt;
        while (act < scene.acts.length && clock >= scene.acts[act].at) perform(scene.acts[act++], false);
        if (!told && clock >= scene.seconds) { told = true; post({ type: "end", scene: name }); }
        const landed = clock > 1.5 ? 1 : 0;
        show += (landed - show) * (1 - Math.exp(-dt * 5)); shown += (landed - shown) * (1 - Math.exp(-dt * 5));
        sway = 0.055 * Math.sin(ms / 5200);
      }
      let near = true;
      const f = 1 - Math.exp(-dt * 2.6), g = 1 - Math.exp(-dt * 5);
      for (const [k, t] of [["x", "tx"], ["y", "ty"]]) { const d = pointer[t] - pointer[k]; pointer[k] += d * g; if (Math.abs(d) > 0.004) near = false; }
      for (const k of ["yaw", "pitch", "far"]) { const d = goal[k] - pose[k]; pose[k] += d * f; if (Math.abs(d) > 0.002) near = false; }
      for (let i = 0; i < 3; i++) { const d = goal.at[i] - pose.at[i]; pose.at[i] += d * f; if (Math.abs(d) > 0.002) near = false; }
      draw();
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (fence) { gl.flush(); pending.push(fence); }
      if (run || !near) loop(); else last = 0;
    }
    function loop() { if (looping || lost || !visible) return; looping = true; self.requestAnimationFrame ? self.requestAnimationFrame(frame) : setTimeout(() => frame(performance.now()), 16); }
    // A slow computer gets fewer pixels: the time between two frames decides.
    function measure(gap) {
      gaps.push(gap);
      if (gaps.length < 90) return;
      const mid = [...gaps].sort((a, b) => a - b)[45];
      gaps.length = 0;
      if (mid > 21 && share > 0.5) share *= 0.82;
    }

    /* ------------------------------------------------------------- messages */
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; });
    canvas.addEventListener("webglcontextrestored", () => { lost = false; pending.length = 0; setup(); loop(); });
    setup();
    return (m) => {
      switch (m.type) {
        case "size": w = Math.max(1, m.w); h = Math.max(1, m.h); dpr = m.dpr; if (scene) { goal = fit(scene, w, h); if (still) Object.assign(pose, goal, { at: [...goal.at] }); } break;
        case "theme": theme = m.theme; paint(); break;
        case "font": fontReady = true; break;
        case "play": play(m.scene, m.again || null); break;
        case "pointer": pointer.tx = m.x; pointer.ty = m.y; break;
        case "click": {
          if (!scene) return;
          const cam = view(), nx = 2 * m.x - 1, ny = 1 - 2 * m.y, ray = cam.f.map((v, i) => v + (nx * TAN * w / h) * cam.r[i] + ny * TAN * cam.u[i]);
          const t = -cam.eye[2] / ray[2];
          play(name, scene.picks && ray[2] < 0 ? [cam.eye[0] + t * ray[0], cam.eye[1] + t * ray[1]] : []);
          return;
        }
        case "visible": visible = m.on; last = 0; break;
        case "pause": paused = m.on; last = 0; break;
        case "still": still = m.on; if (scene && still) finish(); break;
        case "stats": post({ type: "stats", token: m.token, gaps: [...gaps], share, pixels: [canvas.width, canvas.height], clock, act }); return;
        default: return;
      }
      loop();
    };
  }

  /* ------------------------------------------- a browser without WebGL 2 */
  // The last state of a scene as a drawing on a flat canvas.
  function flat(canvas, which, theme, w, h, dpr) {
    const scene = buildScene(which, 0, null);
    if (!scene) return null;
    const x = canvas.getContext("2d"), cam = camera(fit(scene, w, h), w / h), at = [], c = new Float32Array(N), s = new Float32Array(N);
    let to = null, plain = null;
    for (const a of scene.acts) { if (a.to) { to = a.to; plain = a; } if (a.to || a.mark) { c.set(plain.c); s.set(plain.s); } if (a.mark) for (let i = 0; i < N; i++) if (a.mark.at[i] >= 0) { c[i] = a.mark.c[i]; s[i] = a.mark.s[i]; } }
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = theme.css.back; x.fillRect(0, 0, w, h);
    for (let i = 0; i < N; i++) { const q = project(cam.m, [to[3 * i], to[3 * i + 1], to[3 * i + 2]]); at.push([q[2], (q[0] * 0.5 + 0.5) * w, (0.5 - q[1] * 0.5) * h, i]); }
    const name = { [QUIET]: theme.css.quiet, [INK]: theme.css.ink, [BAD]: theme.css.bad, [OK]: theme.css.ok, [ACCENT]: theme.css.accent, [DIM]: theme.css.dim };
    const tint = (v) => { const u = Math.min(3.9999, (v / 199) * 4), k = Math.floor(u); return name[v] || `rgb(${[0, 1, 2].map((j) => Math.round(theme.css.ramp[k][j] * (1 - u + k) + theme.css.ramp[k + 1][j] * (u - k))).join(",")})`; };
    const spot = (p) => { const q = project(cam.m, p); return [(q[0] * 0.5 + 0.5) * w, (0.5 - q[1] * 0.5) * h]; }, last = (k) => scene.acts.reduce((old, a) => a[k] || old, []);
    const rule = (q, share) => { x.beginPath(); x.moveTo(...spot(q.slice(0, 3))); x.lineTo(...spot(q.slice(3, 6))); x.strokeStyle = tint(Math.round(q[6])); x.globalAlpha = Math.min(1, share * q[9]); x.lineWidth = q[7]; x.stroke(); };
    x.lineCap = "round";
    for (const q of last("lines")) rule(q, 1);
    x.globalAlpha = 1;
    for (const [d, px, py, i] of at.sort((a, b) => b[0] - a[0])) {
      if (s[i] <= 0) continue;
      const r = Math.max(0.5, (0.5 * s[i] * h) / (2 * TAN) / d);
      x.fillStyle = tint(c[i]);
      x.beginPath(); x.arc(px, py, r, 0, 6.2832); x.fill();
    }
    for (const q of last("trace")) rule(q, 1);
    x.globalAlpha = 1; x.font = "650 13px Geist, system-ui, sans-serif"; x.textBaseline = "middle"; x.lineJoin = "round";
    for (const q of last("names")) {
      const text = word(q, w), wide = x.measureText(text).width, [px, py] = spot(q.p), side = q.side || 0, tx = Math.max(6, Math.min(w - wide - 6, px - wide / 2 + side * (wide / 2 + 12))), ty = side ? py : py - 19;
      x.strokeStyle = theme.css.back; x.lineWidth = 5; x.strokeText(text, tx, ty); x.fillStyle = theme.css.ink; x.fillText(text, tx, ty);
    }
    return scene;
  }

  if (typeof document !== "undefined") { self.TiraHome = { engine, flat, scenes: SCENES }; return; }
  let handle = null;
  const post = (m) => self.postMessage(m);
  self.onmessage = ({ data: m }) => {
    try {
      if (m.type === "init") {
        handle = engine(m.canvas, post);
        const face = m.font && self.FontFace ? new FontFace("Geist", `url(${m.font})`, { weight: "100 900" }) : null;
        if (face) face.load().then((q) => { self.fonts.add(q); }).catch(() => {}).then(() => handle({ type: "font" })); else handle({ type: "font" });
        return;
      }
      if (handle) handle(m);
    } catch (e) { post({ type: "error", message: String((e && e.message) || e) }); }
  };
})();
