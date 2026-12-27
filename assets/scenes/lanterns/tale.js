/* The heap, its places in the sky, and the story. All of it is plain arithmetic without the GPU, so it can be tested on its own.
   The heart is Script: a list of what happens and when. shot(t) says where each lantern is at the time t, how it leans, how bright it is, and how far
   each thread has grown. It depends on nothing else. So each step can be asked for any moment, forwards or backwards, and the answer is always the same.

   The world has x to the right, y away from us and z up, and z = 0 is the ice. A lantern is TALL units high, and its place is the middle of its paper. */
"use strict";
const Tale = (() => {
  const FAR = 20, EYE = 0.85;      // the camera: its distance from the tree and its height over the ice
  const LEAF = 2.06, ROW = 1.9, LOW = 1.32, TALL = 1.4, MOST = 15, START = [1, 3, 5, 4, 5, 8, 9, 7, 8, 5], NEW = 2, MORE = [1, 6, 3, 8, 2, 7, 4, 9, 5];
  const rnd = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); }, glide = (t) => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); };

  /* ------------------------------------------------------------------ the heap */
  /* The usual code for a list of things with a value v. Both give back the swaps, as pairs of places: the lower one and the upper one for push, the upper one and the lower one for pop */
  function push(a, x) {
    const swaps = []; let i = a.length; a.push(x);
    while (i > 0) { const p = (i - 1) >> 1; if (a[i].v >= a[p].v) break; [a[i], a[p]] = [a[p], a[i]]; swaps.push([i, p]); i = p; }
    return swaps;
  }
  function pop(a) {
    const top = a[0], last = a.pop(), swaps = []; if (!a.length) return { top, last: null, swaps };
    a[0] = last; let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1].v < a[c].v) c++; if (a[c].v >= a[i].v) break; [a[i], a[c]] = [a[c], a[i]]; swaps.push([i, c]); i = c; }
    return { top, last, from: a.length, swaps };
  }

  /* ---------------------------------------------------------------- the places */
  /* Nothing hangs exactly on a grid: each place is a little nearer or farther, higher or lower. x, y, z */
  const LOOSE = [[0, 0.05, 0], [0.05, -0.35, 0.03], [-0.04, 0.4, -0.04], [-0.05, 0.3, -0.05], [0.05, -0.3, 0.04], [-0.05, 0.35, 0.02], [0.04, -0.4, -0.04], [0.03, -0.35, 0.03], [-0.04, 0.35, -0.05], [0.04, -0.05, 0.04], [-0.02, -0.4, -0.02], [0.05, 0.4, -0.05], [-0.04, -0.2, 0.04], [0.04, 0.3, -0.03], [-0.03, -0.35, 0.05]];
  const row = (i) => 31 - Math.clz32(i + 1), level = (r) => LOW + (3 - r) * ROW;
  const place = (i) => { const r = row(i), n = 1 << r, o = LOOSE[i]; return [(i + 1 - n + 0.5 - n / 2) * LEAF * (8 >> r) + o[0], o[1], level(r) + o[2]]; };
  const onIce = (i) => { const p = place(i); return [p[0], p[1], TALL / 2 + 0.02]; };      // the lantern stands on the ice below its place
  /* How a lantern is turned at a place, and that it never hangs quite straight */
  const pose = (id, i) => [id * 2.4 + 0.5 * rnd(i + 3 * id), 0.055 * (rnd(id * 7 + i) - 0.5), 0.05 * (rnd(id * 5 + i + 40) - 0.5)];

  /* A smooth way through some points. u: the share of its length */
  function through(W) {
    const at = (s) => { const n = W.length - 1, i = Math.min(n - 1, Math.floor(s * n)), t = s * n - i, b = W[i], c = W[i + 1], a = W[i - 1] || V.sub(V.mul(b, 2), c), d = W[i + 2] || V.sub(V.mul(c, 2), b); return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)); };
    const N = 72, P = Array.from({ length: N + 1 }, (_, i) => at(i / N)), L = [0]; for (let i = 1; i <= N; i++) L.push(L[i - 1] + V.len(V.sub(P[i], P[i - 1])));
    const f = (u) => { const s = clamp(u) * L[N]; let i = 1; while (i < N && L[i] < s) i++; return at((i - 1 + (s - L[i - 1]) / (L[i] - L[i - 1] || 1)) / N); }; f.long = L[N]; return f;
  }
  /* The way of the last lantern to the empty place at the top. Between the hanging ones there isn't enough room, but all places to its right in the last row are empty. So it goes below the
     others to the middle and up there, or around the outside. On all of these ways, its outline stays at least 0.3 units away from the others on the picture. x (measured in LEAF), row, z */
  const LEFT = [[-3.9, 2, -0.4], [-3.1, 1, 0], [-2.1, 0, -0.2]], UNDER = [[-0.7, 3, 0.1], [-0.2, 2, 0.2], [-0.1, 1, -0.1]], MIDDLE = [[0, 2, 0.5], [0, 1, -0.4]], AROUND = [[3, 3, -0.1], [3.8, 2, -0.4], [3.1, 1, 0.4], [1.8, 0, 0.1]], RIGHT = [[3.9, 2, 0.2], [3.1, 1, 0], [1.7, 0, -0.2]];
  const WAYS = [[], [], [], [[-3.0, 1, -0.1], [-2.1, 0, 0.08]], [[-0.8, 1, -0.6]], [[0.8, 1, -0.6]], [[3.0, 1, -0.1], [2.1, 0, 0.08]], LEFT, UNDER, UNDER, MIDDLE, MIDDLE, AROUND, AROUND, RIGHT];
  const climb = (i, end) => through([place(i), ...WAYS[i].map(([x, r, z]) => [x * LEAF, -0.65, level(r) + z]), end]);

  /* ----------------------------------------------------------------- the script */
  /* A number that changes at some moments */
  class Dial { constructor(x) { this.x = x; this.list = []; } to(a, b, x) { this.list.push([a, b, x]); } at(t) { let x = this.x; for (const [a, b, y] of this.list) { if (t <= a) break; const u = clamp((t - a) / (b - a)); x = mix(x, y, u * u * (3 - 2 * u)); } return x; } get end() { return this.list.reduce((m, e) => Math.max(m, e[1]), 0); } }

  /* A lantern doesn't follow its way like a point. It has a weight, so it starts late, goes a little too far and comes back. It leans like a pendulum when it gets faster or slower,
     and the paper at its crown follows a moment later. All three are sums over a bit more than the last second of the way:
     BODY where it is, LEAN from the changes of its speed, LAG from its speed a moment ago */
  const DT = 1 / 40, MANY = 46, sum = (a) => a.reduce((s, x) => s + x, 0), taps = (f) => Array.from({ length: MANY }, (_, k) => f((k + 0.5) * DT) * (1 - (k / MANY) ** 6)), even = (a) => { const s = sum(a); return a.map((x) => x / s); };
  const ring = (w, z) => (s) => Math.exp(-z * w * s) * Math.sin(w * Math.sqrt(1 - z * z) * s), BODY = even(taps(ring(7.6, 0.72))), LEAN = taps(ring(5.8, 0.43)).map((x) => x * 0.088), LAG = even(taps((s) => Math.exp(-(((s - 0.13) / 0.06) ** 2))));

  class Script {
    /* where: the list of the heap. null is an empty place that still has its threads */
    constructor(where) {
      this.lamps = new Map(); this.threads = Array.from({ length: MOST }, (_, i) => new Dial(i && i < where.length ? 1 : 0)); this.rows = [0, 1, 2, 3].map(() => new Dial(0)); this.beam = Array.from({ length: MOST }, () => new Dial(0)); this.calmAt = 0; this.winds = [];
      where.forEach((q, i) => { if (q) this.add(q, i, q.low ? V.add(place(i), [0, 0, -q.low]) : place(i)); });
    }
    add(q, i, from) { const lamp = { id: q.id, v: q.v, at: i, from, moves: [], light: new Dial(1), fill: new Dial(1), beats: [] }; this.lamps.set(q.id, lamp); return lamp; }
    /* From a to b the lantern goes along a way to the place `to` */
    move(q, a, b, way, to, ease = glide) { q.moves.push({ a, b, way, ease, was: q.at, to }); q.at = to; }
    beat(q, a, b, high) { q.beats.push([a, b, high]); }      // its flame is brighter or weaker for a moment
    wind(a, b) { this.winds.push([a, b]); this.calmAt = Math.max(this.calmAt, b); }
    get end() { let t = this.calmAt; for (const q of this.lamps.values()) t = Math.max(t, q.moves.length ? q.away || q.moves[q.moves.length - 1].b + MANY * DT : 0, q.light.end, q.fill.end, ...q.beats.map((b) => b[1])); for (const d of [...this.threads, ...this.rows, ...this.beam]) t = Math.max(t, d.end); return t; }

    /* ---- what can happen. Each of these says when it's over */
    /* A new lantern is lit on the ice. The warm air opens the paper, and then it rises to its place. */
    arrive(q, i, t) {
      const from = onIce(i), P = place(i), far = P[2] - from[2], b = t + 2.0 + 0.24 * far, lamp = this.add(q, i, from); lamp.light.x = lamp.fill.x = 0;
      if (i) this.threads[i].to(t, t + 0.75, 1); lamp.fill.to(t + 0.05, t + 1.15, 1); lamp.light.to(t + 0.1, t + 1.0, 1); this.beat(lamp, t + 0.45, t + 1.5, 0.35);
      this.move(lamp, t + 0.75, b, (u) => [mix(from[0], P[0], u) + 0.10 * Math.sin(2 * Math.PI * u), mix(from[1], P[1], u), mix(from[2], P[2], u)], i); return b;
    }
    /* up goes from the place c to the place p above it, and down goes the other way. They pass each other on two bows: the light one far outside and nearer to us, the heavy one
       inside and behind it. The bow to the top place is flatter, so that the lantern stays in the picture. With these numbers no lantern touches another one and no number is ever covered,
       for each pair of places */
    swap(up, c, p, down, t) {
      const C = place(c), P = place(p), A = this.raw(up, t), B = this.raw(down, t), dx = P[0] - C[0], dz = P[2] - C[2], n = Math.hypot(dx, dz), s = c & 1 ? -1 : 1, wide = 0.7 + (0.3 * Math.abs(dx)) / n, ox = (s * dz * wide) / n, oz = (-s * dx * wide) / n, T = 0.92 + 0.14 * n;
      const bow = (from, to, side, near) => (u) => { const h = Math.sin(Math.PI * clamp(u)); return [mix(from[0], to[0], u) + side * ox * h, mix(from[1], to[1], u) + near * h ** 0.8, mix(from[2], to[2], u) + side * oz * h]; };
      this.beat(up, Math.max(0, t - 0.4), t + T * 0.95, 0.42); this.beat(down, t - 0.25, t + T, -0.22);
      this.move(up, t, t + T, bow(A, P, p ? 1.32 : 0.86, -0.7), p, (u) => glide(1 - (1 - u) ** 1.08)); this.move(down, t + 0.06, t + 0.06 + T * 1.03, bow(B, C, -0.68, 0.7), c, (u) => glide(u ** 1.06)); return t + 0.06 + T * 1.03;
    }
    /* The two below a place are compared, and the lighter one gets ready */
    weigh(two, t) { two.forEach((q) => q && this.beat(q, t, t + 0.75, 0.2)); }
    /* Away into the night. This way is drawn on the picture (x and z are measured at the distance of the tree, and `far` says how much smaller the lantern looks), so that we see it whole
       until it's small and dim: it comes free, drifts to the side where the others don't move, and leaves at the top */
    fly(q, t, side = 1) {
      const A = this.raw(q, t), b = t + 3.7; this.beat(q, t - 0.2, t + 1.5, 0.4); q.light.to(t + 2.5, b - 0.05, 0);
      this.move(q, t, b, (u) => { const far = 1 + 2.7 * u ** 1.7, x = A[0] + side * 2.9 * u ** 1.5, z = A[2] + 1.7 * u ** 1.4; return [x * far, (A[1] + FAR) * far - FAR, EYE + (z - EYE) * far]; }, null, (u) => u * u * (1.7 - 0.7 * u)); q.away = b; return b;
    }
    /* The last lantern goes to the empty place at the top. low: how far it hangs below this place, because it's too heavy for it */
    lift(q, i, t, low) { const A = this.raw(q, t), way = climb(i, V.add(place(0), [0, 0, -low])), d = V.sub(A, place(i)), b = t + 1.05 + 0.17 * way.long; if (i) this.threads[i].to(t + 0.35, t + 1.0, 0); this.beat(q, t - 0.1, t + 0.9, 0.25); if (low) this.beat(q, t + 1.0, b + 0.6, -0.2); this.move(q, t, b, (u) => V.add(way(u), V.mul(d, 1 - u)), 0); return b; }
    /* A soft light goes from the last place to the top, and each row that it comes to gets bright for a moment and stays visible */
    climbLight(i, t, T) { let r = row(i), s = t; for (let j = i; ; j = (j - 1) >> 1, r--, s += T) { this.rows[r].to(s, s + 0.9, 1); for (const q of this.lamps.values()) if (q.at !== null && row(q.at) === r) this.beat(q, s, s + 1.3, q.at === j ? 0.42 : 0.24); if (!j) return s + 1.3; this.beam[j].to(s + 0.15, s + 0.15 + T, 1); } }

    /* ---- the picture at the time t */
    raw(q, t) { let m = null; for (const n of q.moves) { if (n.a > t) break; m = n; } return m ? m.way(m.ease(clamp((t - m.a) / (m.b - m.a)))) : q.from; }
    air(t) { let e = 0; for (const [a, b] of this.winds) e = Math.max(e, smooth(a, a + 1.4, t) * (1 - smooth(b - 2.2, b, t))); return e; }
    shot(t) {
      const lamps = [], air = this.air(t), fast = [];
      for (const q of this.lamps.values()) {
        if (q.away && t > q.away) continue; const M = q.moves, n = M.length, active = n && t > M[0].a && t < M[n - 1].b + MANY * DT; let pos, lean = [0, 0], lag = [0, 0, 0];
        if (active) {
          const X = []; for (let k = 0; k < MANY + 2; k++) X.push(this.raw(q, t - k * DT)); pos = [0, 0, 0];
          for (let k = 0; k < MANY; k++) for (let c = 0; c < 3; c++) { pos[c] += BODY[k] * X[k][c]; lag[c] += (LAG[k] * (X[k][c] - X[k + 1][c])) / DT; if (c < 2) lean[c] += (LEAN[k] * (X[k][c] - 2 * X[k + 1][c] + X[k + 2][c])) / DT; }
        } else pos = this.raw(q, t).slice();
        /* the pose changes on the way from one place to the next */
        let m = null; for (const o of M) { if (o.a > t) break; m = o; } const P = pose(q.id, m ? m.was ?? 0 : q.moves.length ? M[0].was : q.at), R = m && m.to !== null ? pose(q.id, m.to) : P, u = m ? m.ease(clamp((t - m.a) / (m.b - m.a))) : 0;
        let light = q.light.at(t); for (const [a, b, h] of q.beats) if (t > a && t < b) light *= 1 + h * Math.sin((Math.PI * (t - a)) / (b - a)) ** 2;
        for (const c of [0, 1]) lean[c] = 0.3 * Math.tanh(lean[c] / 0.3); const f = q.id * 1.7, speed = Math.hypot(...lag); light *= 1 + air * (0.028 * Math.sin(7.3 * t + f) + 0.022 * Math.sin(12.7 * t + 2 * f)); if (speed > 0.02) fast.push([pos, Math.min(1, speed / 2.4), q.id]);
        lamps.push({ id: q.id, v: q.v, pos, lean: [mix(P[1], R[1], u) + lean[0] + air * 0.022 * Math.sin(1.35 * t + f), mix(P[2], R[2], u) + lean[1] + air * 0.018 * Math.sin(1.1 * t + 2.3 * f)], lag, spin: mix(P[0], R[0], u) + air * 0.07 * Math.sin(0.8 * t + 1.3 * f), light, fill: q.fill.at(t), speed, at: q.at });
      }
      /* the air moves too: a lantern that passes pushes its neighbours a little to the side */
      for (const l of lamps) {
        const f = l.id * 1.7; l.pos[0] += air * 0.020 * Math.sin(0.95 * t + f); l.pos[2] += air * 0.016 * Math.sin(1.2 * t + 1.9 * f);
        for (const [p, k, id] of fast) if (id !== l.id) { const dx = l.pos[0] - p[0], dz = l.pos[2] - p[2], d2 = dx * dx + dz * dz, g = 0.10 * k * (1 - Math.min(1, l.speed / 0.5)) * Math.exp(-d2 / 2.6), d = Math.sqrt(d2) + 0.2; l.pos[0] += (g * dx) / d; l.pos[2] += (g * dz) / d; l.lean[0] += (g * 0.9 * dx) / d; }
      }
      return { lamps, threads: this.threads.map((d) => d.at(t)), rows: this.rows.map((d) => d.at(t)), beam: this.beam.map((d) => d.at(t)), air };
    }
  }

  /* ------------------------------------------------------------------ the steps */
  /* What hangs where at the beginning of each step. The heap itself computes the swaps, so the story can't say anything else than the code. */
  const first = START.map((v, id) => ({ id, v })), extra = { id: START.length, v: NEW }, pushed = first.slice(), up = push(pushed, extra), popped = pushed.slice(), down = pop(popped), HEAVY = 0.27;
  const holes = [null, ...pushed.slice(1)], lifted = [{ ...down.last, low: HEAVY }, ...pushed.slice(1, -1)], WHERE = [first, first, [...first, extra], pushed, holes, lifted, popped, popped];
  function stage(i) {
    const s = new Script(WHERE[i]), L = (q) => s.lamps.get(q.id), by = (n) => [...s.lamps.values()].find((q) => q.at === n); let t = 0.36;
    if (i === 1) s.arrive(extra, first.length, 0.15);
    if (i === 2) for (const [c, p] of up) t = s.swap(by(c), c, p, by(p), t) + 0.1;
    if (i === 3) s.fly(L(down.top), 0.35);
    if (i === 4) s.lift(L(down.last), down.from, 0.3, HEAVY);
    if (i === 5) for (const [p, c] of down.swaps) { const f = 2 * p + 1; s.weigh([by(f), by(f + 1)], t - 0.35); t = s.swap(by(c), c, p, by(p), t + 0.16) + 0.1; }
    if (i === 6) s.climbLight(popped.length - 1, 0.35, 0.62);
    s.wind(0, Math.max(4.6, s.end)); return s;
  }

  /* The free play: the same things happen, but the clicks decide about them. A click changes the heap at once, and the script gets the motion for it. */
  class Play {
    constructor(heap = popped, id = 100, n = 0) { this.heap = heap.slice(); this.next = id; this.n = n; this.script = new Script(this.heap); this.script.wind(0, 4.6); this.free = 0; this.starts = []; }
    /* When everything is still, the script can begin again, so it doesn't get longer and longer */
    fresh() { const p = new Play(this.heap, this.next, this.n); p.script.winds = []; p.script.calmAt = 0; return p; }
    /* Quick clicks wait for each other. The more of them wait, the faster the clock of the script should run. The ways stay the same then, so nothing can come too near to something else. */
    begin(t) { const a = Math.max(t + 0.05, this.free); this.starts.push(a); return a; }
    pace(t) { return Math.min(2.6, 1 + 0.5 * this.starts.filter((a) => a > t + 0.05).length); }
    by(n) { return [...this.script.lamps.values()].find((l) => l.at === n && !l.away); }
    push(t) {
      if (this.heap.length >= MOST) return false; const s = this.script, q = { id: this.next++, v: MORE[this.n++ % MORE.length] }, i = this.heap.length, from = this.begin(t); let a = s.arrive(q, i, from);
      for (const [c, p] of push(this.heap, q)) a = s.swap(this.by(c), c, p, this.by(p), a + 0.1); this.free = a + 0.2; s.wind(from, a + 2.6); return true;
    }
    pop(t) {
      if (!this.heap.length) return false; const s = this.script, from = this.begin(t), d = pop(this.heap); s.fly(s.lamps.get(d.top.id), from, d.last && place(d.from)[0] > 0 ? -1 : 1); this.free = from + 1.6;
      if (d.last) { let a = s.lift(s.lamps.get(d.last.id), d.from, from + 0.75, d.swaps.length ? HEAVY : 0); for (const [p, c] of d.swaps) { const f = 2 * p + 1; s.weigh([this.by(f), this.by(f + 1)], a - 0.2); a = s.swap(this.by(c), c, p, this.by(p), a + 0.32); } this.free = a + 0.2; }
      s.wind(from, Math.max(this.free + 2.4, from + 4)); return true;
    }
  }
  return { FAR, EYE, LEAF, ROW, LOW, TALL, MOST, START, MORE, WHERE, push, pop, row, level, place, onIce, stage, Play, Script };
})();
