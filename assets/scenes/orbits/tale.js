/* Union–find, the places in space, and the story. All of it is plain arithmetic without the GPU, so it can be tested on its own.

   Union is the program of the chapter. Sky adds the places to it: how far each body is away from the one that it circles around, and where it stands when
   everything is at rest. Act is one motion from one Sky to the next. Its shot(t) says where everything is at the time t and depends on nothing else,
   so each step can be asked for any moment, forwards or backwards, and the answer is always the same.

   All bodies move in one plane, z = 0. It has x to the right and y away from us, and seen from above they circle against the clock. */
"use strict";
const Tale = (() => {
  const N = 8, TAU = 2 * Math.PI, rad = (d) => (d * Math.PI) / 180, polar = (r, a) => [r * Math.cos(a), r * Math.sin(a), 0], last = (a) => a[a.length - 1];
  const glide = (t) => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); };

  /* ----------------------------------------------------------------- the program */
  class Union {
    constructor(n = N) { this.link = Array.from({ length: n }, (_, i) => i); this.size = Array(n).fill(1); }
    copy() { const u = new Union(0); u.link = this.link.slice(); u.size = this.size.slice(); return u; }
    /* The way from x along the links to its representative. The last one is the representative, and it has a link to itself */
    find(x) { const way = [x]; while (this.link[x] !== x) { x = this.link[x]; way.push(x); } return way; }
    /* Joins two components. Gives back [small, large], or null if they were already the same */
    join(a, b) {
      let small = last(this.find(a)), large = last(this.find(b)); if (small === large) return null;
      if (this.size[small] > this.size[large]) [small, large] = [large, small];
      this.link[small] = large; this.size[large] += this.size[small]; return [small, large];
    }
    /* Path compression: each node on the way gets a link directly to the representative */
    shorten(x) { const way = this.find(x); for (const q of way) this.link[q] = last(way); return way; }
  }

  /* ------------------------------------------------------------------ the places */
  /* The size of a body is an amount: it shows how many bodies belong to it, with itself. The disc that one sees has an area that's proportional to this number, so a sun with three bodies covers
     three times as many pixels as a single one (see also grow in the camera). AIR: the room between a sun and its first orbit, NEAR: the same for a world, GAP: the room between two orbits */
  const SIZE = (n) => 0.28 * Math.sqrt(n), AIR = 0.36, NEAR = 0.24, GAP = 0.16;

  class Sky {
    constructor(homes) { this.u = new Union(); this.kids = Array.from({ length: N }, () => []); this.orbit = Array(N).fill(0); this.angle = Array(N).fill(0); this.home = homes.map((h) => h.slice()); this.view = { x: 0, y: 0, s: 84, turn: 0 }; this.traces = []; this.spin = Array.from({ length: N }, (_, i) => 2.1 * i); }
    copy() { const s = Object.create(Sky.prototype); s.u = this.u.copy(); s.kids = this.kids.map((k) => k.slice()); s.orbit = this.orbit.slice(); s.angle = this.angle.slice(); s.home = this.home.map((h) => h.slice()); s.view = { ...this.view }; s.traces = []; s.spin = this.spin.slice(); return s; }
    isSun(i) { return this.u.link[i] === i; }
    root(i) { return last(this.u.find(i)); }
    get suns() { return this.u.link.filter((p, i) => p === i); }
    /* The number of bodies that belong to i, with itself */
    weight(i) { return this.kids[i].reduce((n, c) => n + this.weight(c), 1); }
    radius(i) { return SIZE(this.weight(i)); }
    /* The radius of the circle that a body needs together with everything that circles around it. kids: from the inside to the outside */
    reach(i) { const k = this.kids[i]; return k.length ? this.orbit[last(k)] + this.reach(last(k)) : this.radius(i); }
    /* Every orbit leaves room for the whole system that runs on it. So nothing can meet, no matter at which angles the bodies are */
    pack(i) { let r = this.radius(i) + (this.isSun(i) ? AIR : NEAR); for (const c of this.kids[i]) { this.pack(c); const q = this.reach(c); this.orbit[c] = r + q; r += 2 * q + GAP; } }
    /* The program joins two components, and the lighter sun gets the outermost orbit around the heavier one. The heavier one gets larger, so its orbits become a little wider */
    join(a, b) {
      const ways = [this.u.find(a), this.u.find(b)], pair = this.u.join(a, b); if (!pair) return { ways, pair };
      const [s, l] = pair; this.kids[l].push(s); this.pack(l); return { ways, pair };
    }
    /* Path compression. A body that leaves its planet takes the inner part of the ring in which the two were running, and everything else stays where it is */
    shorten(x) {
      const way = this.u.find(x), r = last(way), b = way[way.length - 2], moved = way.slice(0, -2); if (!moved.length) return { way, moved };
      let edge = this.orbit[b] - this.reach(b); this.u.shorten(x); moved.forEach((q, j) => { this.kids[way[j + 1]] = this.kids[way[j + 1]].filter((c) => c !== q); }); way.slice(0, -1).forEach((q) => this.pack(q));
      this.kids[r].splice(this.kids[r].indexOf(b), 0, ...moved); for (const q of moved) { const w = this.reach(q); this.orbit[q] = edge + w; edge += 2 * w + GAP; } return { way, moved };
    }
    place(i) { if (this.isSun(i)) return [...this.home[i], 0]; return V.add(this.place(this.u.link[i]), polar(this.orbit[i], this.angle[i])); }
  }

  /* ------------------------------------------------------------------ the camera */
  /* It looks down onto the plane at an angle, so a circle becomes an ellipse. In a low window it goes down a little, and then the bodies don't have to shrink so much.
     view: x, y is the point in the middle of the picture, s the number of pixels for one unit there, and turn moves the camera round it.
     unit(): how large the picture is, compared with the one of 1280 x 640 pixels for which everything is composed. In a chapter it's about 0.7. px(): the same for the numbers, but they don't get smaller than 0.7 */
  const FAR = 40, HIGH = rad(32), flat = () => clamp(G.W / 1280 / (G.H / 640), 1, 1.15), unit = () => Math.min(G.W / 1280, (G.H / 640) * flat()), px = () => Math.max(0.7, unit());
  function camera(view, o = {}) {
    const S = view.s * unit(), e = Math.asin(Math.sin(HIGH) / flat()), a = view.turn;
    const eye = [view.x + FAR * Math.sin(a) * Math.cos(e), view.y - FAR * Math.cos(a) * Math.cos(e), FAR * Math.sin(e)];
    const c = lens({ eye, at: [view.x, view.y, 0], wide: G.W / 2 / S / FAR, high: G.H / 2 / S / FAR, near: 20, far: 80, ...o }); c.S = S; c.tilt = e; c.disc = (p, r) => { const q = c.project(p); return [q[0], q[1], (r * c.S * FAR) / q[2], q[2]]; };
    c.grow = (p) => c.project(p)[2] / FAR; return c;      // what's farther away looks smaller, and then one couldn't compare two suns any more. So the radius of a body grows by this factor
  }

  /* ------------------------------------------------------------------- one motion */
  /* The time of the planets. It starts to flow softly at a, and it stops softly at b. 0 to 1 */
  const ramp = (x) => { x = clamp(x); return x * x * x * (1 - 0.5 * x); };
  const flow = (t, a, b, up = 0.9, down = 2.0) => { const k = Math.min(1, (b - a) / (up + down)); up *= k; down *= k; const mid = b - a - up - down; return (up * ramp((t - a) / up) + clamp(t - a - up, 0, mid) + down * (0.5 - ramp((b - t) / down))) / (0.5 * (up + down) + mid); };

  /* The way of a light from one body to another one: a bow above the plane, from surface to surface. RISE: how high it is, as a share of the distance. At both ends it goes up at the angle
     whose tangent is 4 * RISE, and this gives the place where it leaves the ball and where it arrives */
  const RISE = 0.30, SLOPE = Math.hypot(1, 4 * RISE);
  function bow(a, b, u) { const d = V.sub(b.pos, a.pos), D = V.len(d), v = mix((0.97 * a.r) / (SLOPE * D), 1 - (0.97 * b.r) / (SLOPE * D), u); return V.add(V.add(a.pos, V.mul(d, v)), [0, 0, RISE * D * 4 * v * (1 - v)]); }

  class Act {
    /* win: for each body that gets a new link, when its motion begins and ends. asks: { way, t, hop }, a light that jumps from body to body along a way. run: when the planets move.
       move: when the suns move. pan: when the camera moves. edge: how much more room at the edge of the picture the bodies need for their numbers in the middle of the motion. keep: the ways of light that stay visible at the end */
    constructor(from, to, { T = 5, win = {}, asks = [], run = [0, T], move = [0.2, T - 0.8], pan = move, keep = [], focus = null, before = null, bend = {}, side = 140, lead = 0.25, back = 0, late = 1, lean = [0, 0], edge = 0, still = false } = {}) { Object.assign(this, { from, to, T, win, asks, run, move, pan, keep, focus, before, bend, side, lead, back, late, lean, edge }); to.traces = keep; to.spin = from.spin.map((s, i) => s + (still ? 0 : i in win ? 0.7 : 0.9)); this.table = {}; this.crowd = []; }
    /* The heat of a body: 1 is a sun, and 0 is a world */
    heat(i, t) { const a = this.from.isSun(i) ? 1 : 0, b = this.to.isSun(i) ? 1 : 0; if (a === b) return a; const [s, e] = this.win[i], x = clamp((t - s - 0.18 * (e - s)) / (0.74 * (e - s))); return a > b ? 1 - x * x * (3 - 2 * x) : x * x * (3 - 2 * x); }
    /* How far a new link has come: 0 is the old one, 1 the new one */
    share(i, t) { const w = this.win[i]; return w ? smooth(w[0] + 0.30 * (w[1] - w[0]), w[0] + 0.92 * (w[1] - w[0]), t) : 1; }
    /* The number of bodies that belong to i just now. It grows when a system arrives, and it gets smaller when a moon leaves. crowd: how many of them stay all the time, and for each other one whether
       it leaves and which of the links on its way are new */
    weight(i, t) {
      const c = (this.crowd[i] ||= (() => { let n = 0; const go = []; for (let j = 0; j < N; j++) { const a = this.from.u.find(j), b = this.to.u.find(j), x = a.indexOf(i), y = b.indexOf(i); if (x >= 0 && y >= 0) n++; else if (x >= 0 || y >= 0) go.push([x >= 0, (x >= 0 ? a.slice(0, x) : b.slice(0, y)).filter((q) => this.win[q])]); } return { n, go }; })());
      return c.go.reduce((n, [leaves, way]) => n + way.reduce((p, q) => p * (leaves ? 1 - this.share(q, t) : this.share(q, t)), 1), c.n);
    }
    /* The polar coordinates of a sun that's caught, seen from its new sun. It falls towards it, and while it falls, it keeps its angular momentum. So it turns slowly as long as it's far away,
       and faster and faster when it comes near (the angle grows with 1 / r²). In the last two seconds, all of it slows down softly, like everything else */
    fall(i, t) {
      const { from: A, to: B } = this, l = B.u.link[i], w = this.win[i], a = B.orbit[i], x = this.bend[i] || {};
      const T = (this.table[i] ||= (() => {
        const d = V.sub(A.place(i), A.place(l)), r0 = V.len(d); let f0 = Math.atan2(d[1], d[0]); const f1 = B.angle[i]; while (f0 > f1) f0 -= TAU; while (f1 - f0 > TAU) f0 += TAU;
        const M = 240, R = (s) => mix(r0, a, glide(clamp((s - w[0]) / (w[1] - w[0])) ** (x.fall ?? 0.8))), sum = [0], at = (k) => mix(w[0], this.T, k / M); for (let k = 1; k <= M; k++) { const s = at(k - 0.5); sum.push(sum[k - 1] + (smooth(w[0], w[0] + 0.8, s) * smooth(this.T, this.T - 2.0, s)) / R(s) ** (x.swing ?? 1.6)); }
        return { r0, f0, R, F: (s) => { const k = clamp((s - w[0]) / (this.T - w[0])) * M, j = Math.min(M - 1, Math.floor(k)); return f0 + ((f1 - f0) * mix(sum[j], sum[j + 1], k - j)) / sum[M]; } };
      })());
      const u = clamp((t - w[0]) / (w[1] - w[0])); return { r: T.R(t), f: T.F(t), a, z: (x.lift || 0) * (x.soon ? smooth(0, 0.42, u) * smooth(1, 0.5, u) : Math.sin(Math.PI * smooth(0, 1, u)) ** 2) };
    }
    /* Where the body i is at the time t, as x, y, z. P collects what is already known, because each body needs the one that it circles around */
    where(i, t, P) {
      if (P[i]) return P[i]; const { from: A, to: B } = this, a = A.u.link[i], b = B.u.link[i], q = flow(t, ...this.run); let p;
      if (a === i && b === i) p = [...V.mix([...A.home[i], 0], [...B.home[i], 0], glide((t - this.move[0]) / (this.move[1] - this.move[0])))];
      else if (a === i) { const { r, f, z } = this.fall(i, t); p = V.add(this.where(b, t, P), polar(r, f)); p[2] += z; }
      else if (a === b) p = V.add(this.where(a, t, P), polar(this.radiusOf(i, t), mix(A.angle[i], B.angle[i], q)));
      else {      // on its way it never comes nearer to the old planet than its old orbit was. When something is in its way, it makes a bow over it or under it (lift)
        const h = this.hang(i, t), o = this.where(a, t, P), w = this.win[i]; p = V.mix(V.add(o, polar(h.r0, h.f0)), V.add(this.where(b, t, P), polar(h.r1, h.f1)), h.k); p[2] += (this.bend[i]?.lift || 0) * Math.sin(Math.PI * smooth(w[0], w[1], t)) ** 2;
        const d = V.sub(p, o), l = V.len(d), far = 0.5 * (l + h.r0 + Math.sqrt((l - h.r0) ** 2 + 0.004)); p = V.add(o, V.mul(d, mix(1, far / l, smooth(w[0], w[0] + 0.3, t) * smooth(w[1], w[1] - 0.3, t))));
      }
      return (P[i] = p);
    }
    /* The orbit of a moon gets smaller while its sun becomes a world */
    radiusOf(i, t) { const p = this.to.u.link[i], w = this.win[p]; return mix(this.from.orbit[i], this.to.orbit[i], !w ? glide((t - this.move[0]) / (this.move[1] - this.move[0])) : this.from.isSun(p) ? 1 - this.heat(p, t) : smooth(w[0], w[1], t)); }
    /* A body leaves its planet and gets an orbit of its own around the sun. Its old way and its new way both go on all the time. The moon runs ahead of the planet and then to the side
       of the sun, and there the two ways come together. This is the moment m, and around it the body changes from one to the other. On the new way it starts softly */
    hang(i, t) {
      const { from: A, to: B } = this, w = this.win[i], m = mix(w[0], w[1], 0.5), q = (s) => flow(s, ...this.run), s = (x) => flow(x, w[0] - 0.2, this.T, 1.6, 1.9), p = this.where(A.u.link[i], m, []), sun = this.where(B.u.link[i], m, []), dir = (a, b) => Math.atan2(a[1] - b[1], a[0] - b[0]), later = (a, b, least) => b + TAU * Math.ceil((a + least - b) / TAU);
      const leave = this.side === null ? A.angle[i] + 0.9 : later(A.angle[i], dir(p, sun) + rad(this.side), 0.7), meet = dir(V.add(p, polar(A.orbit[i], leave)), sun) + this.lead, end = later(meet, B.angle[i], 0.15);
      return { r0: A.orbit[i], f0: mix(A.angle[i], leave, q(t) / q(m)), r1: B.orbit[i], f1: meet + ((end - meet) * (s(t) - s(m))) / (1 - s(m)), k: glide((t - w[0]) / (w[1] - w[0])), meet };
    }
    places(t) { const P = [], c = camera(this.look(t)); return Array.from({ length: N }, (_, i) => { const pos = this.where(i, t, P); return { pos, r: SIZE(this.weight(i, t)) * c.grow(pos) }; }); }
    /* The camera. In the middle of a long flight, or a little later (late), it can move back (back) and lean towards the flying system (lean, in units), so that everything stays in the picture */
    look(t) { const a = this.from.view, b = this.to.view, m = glide((t - this.pan[0]) / (this.pan[1] - this.pan[0])), k = this.away(t); return { x: mix(a.x, b.x, m) + k * this.lean[0], y: mix(a.y, b.y, m) + k * this.lean[1], s: mix(a.s, b.s, m) * (1 - this.back * k), turn: mix(a.turn, b.turn, m) }; }
    away(t) { return Math.sin(Math.PI * smooth(0, 1, clamp((t - 0.3) / (this.T - 0.6))) ** this.late) ** 2; }
    shot(t) {
      const { from: A, to: B } = this, P = [], bodies = [], rings = [], trails = [], q = flow(t, ...this.run), view = this.look(t), c = camera(view);
      for (let i = 0; i < N; i++) {
        const heat = this.heat(i, t), n = this.weight(i, t), a = A.u.link[i], b = B.u.link[i], ra = A.root(i), rb = B.root(i), pos = this.where(i, t, P);
        /* whose light it gets, and how much of it. When a system is caught, its bodies get the light of the new sun little by little */
        const head = A.u.find(i).find((x) => this.win[x]), k = ra === rb ? 1 : this.share(head ?? i, t), lights = ra === rb ? (rb === i ? [] : [[rb, 1]]) : [...(ra === i ? [] : [[ra, 1]]), [rb, k]];
        bodies.push({ id: i, pos, r: SIZE(n) * c.grow(pos), heat, n, lights, spin: mix(A.spin[i], B.spin[i], q), disc: this.disc(i, t) });
        if (a !== i && a === b) rings.push({ i, p: a, r: this.radiusOf(i, t), f: mix(A.angle[i], B.angle[i], q), alpha: 1, whole: 1, tint: [ra, rb, k] });
        else if (a === i && b !== i) {      // it leaves a trail on its real way, and when the way has become a circle, this circle is its orbit
          const w = this.win[i], g = this.fall(i, t), tint = [i, rb, k]; if (t <= w[0]) continue; const gone = 1 - smooth(w[1] - 0.5, this.T, t); if (gone > 0.003) trails.push({ i, p: b, path: this.path(i, t), alpha: smooth(w[0], w[0] + 0.4, t) * gone, tint });
          const here = smooth(w[0] + 0.62 * (w[1] - w[0]), this.T - 0.1, t); if (here > 0.003) rings.push({ i, p: b, r: g.r, f: g.f, alpha: here, whole: here, tint });
        }
        else if (a !== b) { const h = this.hang(i, t), w = this.win[i]; rings.push({ i, p: a, r: h.r0, f: h.f0, alpha: 1 - smooth(w[0], w[0] + 0.7 * (w[1] - w[0]), t), whole: 1, tint: [rb, rb, 1] }); if (t > w[0]) rings.push({ i, p: b, r: h.r1, f: h.f1, alpha: smooth(w[0] + 0.25 * (w[1] - w[0]), w[1], t), whole: smooth(w[1] - 0.2, w[1] + 1.2, t), tint: [rb, rb, 1], begin: h.meet - 0.35, path: null }); }
      }
      return { bodies, rings, trails, beams: this.beams(t), view, focus: this.light(t), pulse: this.pulse(t), clock: q };
    }
    /* The disc of dust around a body: its radius and how dense it is (0 to 1). It's as large as the system. So it's small around a single sun, and it grows when a new body arrives */
    disc(i, t) {
      const { from: A, to: B } = this, edge = (s, c) => s.orbit[c] + 0.62 * s.reach(c), a = A.kids[i], b = B.kids[i]; let r = a.length ? edge(A, last(a)) : ALONE, k = a.length ? 1 : A.isSun(i) ? 0.55 : 0;
      for (const c of b.filter((x) => !a.includes(x)).sort((x, y) => this.win[x][1] - this.win[y][1])) { const w = this.win[c], m = smooth(mix(w[0], w[1], 0.45), w[1] + 0.3, t); r = k ? mix(r, edge(B, c), m) : edge(B, c); k = Math.max(k, m); }
      if (a.length && b.length) r = mix(r, edge(B, last(b)), glide((t - this.move[0]) / (this.move[1] - this.move[0]))); if (!b.length && !B.isSun(i)) { const w = this.win[i] || this.win[a[0]] || this.move; k *= 1 - smooth(mix(w[0], w[1], 0.15), mix(w[0], w[1], 0.8), t); } return [r, k];
    }
    /* The way of a sun that's caught, from its beginning up to now, as a list of angles, radii and heights */
    path(i, t) { const w = this.win[i][0], n = 90; return Array.from({ length: n + 1 }, (_, k) => { const g = this.fall(i, mix(w, t, k / n)); return [g.f, g.r, g.z]; }); }
    /* The jumps of light: from the body `a` to the body `b`. head: where the light is just now, 0 to 1. tail: where its trace begins. alpha: how bright the trace is */
    beams(t) {
      const L = []; for (const [a, b] of this.from.traces) { const k = 1 - smooth(0.0, 0.5, t); if (k > 0.003) L.push({ a, b, head: 1, tail: 0, alpha: k, spark: 0 }); }
      for (const { way, t: s, hop, keep = false, gone = 0.9 } of this.asks) for (let j = 0; j + 1 < way.length; j++) {
        const x = s + j * hop, end = s + (way.length - 1) * hop; if (t < x) continue; const u = clamp((t - x) / (0.86 * hop)), head = smooth(0, 1, u), k = keep ? 1 : 1 - smooth(end + 0.1, end + 0.1 + gone, t); if (k < 0.003) continue;
        if (L.some((m) => m.a === way[j] && m.b === way[j + 1] && Math.abs(m.head - head) + Math.abs(m.alpha - k) < 1e-6)) continue;      // two lights on the same link are one light from there on
        L.push({ a: way[j], b: way[j + 1], head, tail: 0, alpha: k, spark: u < 1 ? smooth(0, 0.30, u) : 1 - smooth(0, 0.35, t - x - 0.86 * hop) });
      }
      return L;
    }
    /* A sun shines brighter for a moment when a light arrives */
    pulse(t) { const p = Array(N).fill(0); for (const { way, t: s, hop } of this.asks) way.slice(1).forEach((x, j) => { const a = s + (j + 0.80) * hop; if (t > a) p[x] = Math.max(p[x], smooth(0, 0.18, t - a) * (1 - smooth(0.2, 1.0, t - a)) * (j === way.length - 2 ? 1 : 0.5) * (1 - smooth(this.T - 0.5, this.T, t))); }); return p; }
    /* Which numbers matter at the moment: 1 is full, and the others step back a little */
    light(t) { return Array.from({ length: N }, (_, i) => { const f = (s) => (s ? (s.includes(i) ? 1 : 0.55) : 1); return mix(f(this.before), f(this.focus), smooth(0, 0.6, t)); }); }
  }
  /* The radius of the disc of dust around a single sun */
  const ALONE = 0.95;
  /* How far a body runs in one step, as an angle. The inner ones are faster (the third law of Kepler) */
  const kepler = (r, moon) => rad((moon ? 165 : 300) * r ** -1.5);

  /* ------------------------------------------------------------------- the numbers */
  /* A number stands beside its body, in one of WAYS directions, and never on a body or on another number. When everything is at rest, each number takes the direction that is the most free
     (rest). During a motion, it needs a way from the old direction to the new one on which it stays free all the time (track). This is a shortest path: the columns are the moments, the
     rows are the directions, and a direction that is covered costs a lot. All of it is measured in pixels on the picture */
  const WAYS = 40, STEP = TAU / WAYS, digit = (heat) => mix(36, 42, heat) * px(), WIDE = 0.60, TALL = 0.72, NEXT = 7;
  const beside = (d, heat, a) => { const s = digit(heat), c = Math.cos(a), n = Math.sin(a), r = d[2] + (NEXT + 2 * heat) * px(); return [d[0] + c * r + c * s * WIDE * 0.5, d[1] + n * r + n * s * TALL * 0.5, s * WIDE * 0.5, s * TALL * 0.5]; };
  /* How far a box is away from a disc, and from another box. Less than 0: they overlap */
  const toDisc = (b, d) => Math.hypot(Math.max(0, Math.abs(b[0] - d[0]) - b[2]), Math.max(0, Math.abs(b[1] - d[1]) - b[3])) - d[2], toBox = (a, b) => Math.max(Math.abs(a[0] - b[0]) - a[2] - b[2], Math.abs(a[1] - b[1]) - a[3] - b[3]), few = (x, k) => (x < k ? ((k - x) / k) ** 2 : 0);
  /* What the picture looks like for the numbers at one moment: the discs of the bodies, the directions away from the middle of their orbits, and points on the lines (only at rest) */
  function scene(shot, still) {
    const c = camera(shot.view), D = shot.bodies.map((b) => c.disc(b.pos, b.r)), out = shot.bodies.map(() => null), L = [];
    for (const r of shot.rings) if (r.alpha > 0.4) { const o = shot.bodies[r.p].pos, q = c.project(o); out[r.i] = Math.atan2(D[r.i][1] - q[1], D[r.i][0] - q[0]); if (still) for (let k = 0; k < 56; k++) { const p = c.project(V.add(o, polar(r.r, (k / 56) * TAU))); L.push([p[0], p[1], r.i]); } }
    if (still) for (const b of shot.beams) for (let k = 1; k < 16; k++) { const p = c.project(bow(shot.bodies[b.a], shot.bodies[b.b], k / 16)); L.push([p[0], p[1], -1]); }
    return { D, out, L, heat: shot.bodies.map((b) => b.heat), k: px() };
  }
  function cost(s, i, a, still) {
    const [bx, by, bw, bh] = beside(s.D[i], s.heat[i], a), W = G.W, H = G.H, u1 = s.k; let x = 0;
    for (let k = 0; k < N; k++) if (k !== i) { const d = s.D[k], u = Math.max(0, Math.abs(bx - d[0]) - bw), v = Math.max(0, Math.abs(by - d[1]) - bh), g = Math.sqrt(u * u + v * v) - d[2]; if (g < 18 * u1) x += 9 * few(g, (5 + 9 * s.heat[k]) * u1) + (still ? 1.2 * few(g, 18 * u1) : 0) + (g < 0 ? 20 : 0); }
    x += 30 * (few(bx - bw - 8 * u1, 12 * u1) + few(W - bx - bw - 8 * u1, 12 * u1) + few(by - bh - 8 * u1, 12 * u1) + few(H - by - bh - 8 * u1, 12 * u1));
    if (still) { let n = 0; for (const p of s.L) n = Math.max(n, (p[2] === i ? 0.5 : 1) * few(Math.hypot(Math.max(0, Math.abs(p[0] - bx) - bw), Math.max(0, Math.abs(p[1] - by) - bh)), 7 * u1)); x += 0.9 * n; }
    return x + (s.out[i] === null ? 0.10 * (1 - Math.cos(a - 0.9)) : 0.22 * (1 - Math.cos(a - s.out[i])));
  }
  const clash = (g, u) => (g < 8 * u ? 12 * few(g, 8 * u) + (g < 0 ? 20 : 0) : 0), both = (s, i, a, k, b) => clash(toBox(beside(s.D[i], s.heat[i], a), beside(s.D[k], s.heat[k], b)), s.k);
  /* The directions at rest. hint: directions that the story asks for */
  function rest(shot, hint = {}) {
    const s = scene(shot, true), A = Array(N).fill(0), own = Array.from({ length: N }, (_, i) => Array.from({ length: WAYS }, (_, k) => cost(s, i, k * STEP, true) + (hint[i] === undefined ? 0 : 6 * (1 - Math.cos(k * STEP - rad(hint[i])))))); own.forEach((c, i) => { A[i] = c.indexOf(Math.min(...c)); });
    for (let n = 0; n < 6; n++) for (let i = 0; i < N; i++) { let best = 1e9, at = 0; for (let k = 0; k < WAYS; k++) { let c = own[i][k]; if (c < best) for (let j = 0; j < N; j++) if (j !== i) c += both(s, i, k * STEP, j, A[j] * STEP); if (c < best - 1e-9) { best = c; at = k; } } A[i] = at; } return A.map((k) => k * STEP);
  }
  /* This is work for more than one picture, so it stops after each piece (yield) and goes on later */
  function* track(act, from, to) {
    const M = Math.max(12, Math.round(act.T / 0.1)), S = [], own = Array.from({ length: N }, () => []), T = from.map((a, i) => { const d = Math.atan2(Math.sin(to[i] - a), Math.cos(to[i] - a)); return Array.from({ length: M + 1 }, (_, j) => a + d * smooth(0, M, j)); });
    for (let j = 0; j <= M; j++) { const s = scene(act.shot((j / M) * act.T), false); S.push(s); for (let i = 0; i < N; i++) own[i].push(Float32Array.from({ length: WAYS }, (_, k) => cost(s, i, k * STEP, false))); if (j % 6 === 5) yield; }
    const order = Array.from({ length: N }, (_, i) => i).sort((a, b) => act.to.u.size[b] - act.to.u.size[a]);
    for (let round = 0; round < 2; round++) for (const i of order) {
      const start = Math.round(from[i] / STEP), end = Math.round(to[i] / STEP); let C = Float32Array.from({ length: WAYS }, (_, k) => (((k - start) % WAYS) === 0 ? 0 : 1e6)); const back = [];
      for (let j = 1; j <= M; j++) {
        const s = S[j], n = new Float32Array(WAYS), w = new Int8Array(WAYS), here = own[i][j], others = []; for (let q = 0; q < N; q++) if (q !== i) others.push(beside(s.D[q], s.heat[q], T[q][j]));
        for (let k = 0; k < WAYS; k++) { let best = 1e9, at = 0; for (let d = -4; d <= 4; d++) { const c = C[(k + d + WAYS) % WAYS] + 0.028 * d * d; if (c < best) { best = c; at = d; } } let x = here[k]; const b = beside(s.D[i], s.heat[i], k * STEP); for (const o of others) x += clash(toBox(b, o), s.k); n[k] = best + x * 0.5; w[k] = at; } back.push(w); C = n;
      }
      let k = ((end % WAYS) + WAYS) % WAYS, u = 0; const P = [0]; for (let j = M - 1; j >= 0; j--) { const d = back[j][k]; k = (k + d + WAYS) % WAYS; u += d; P.push(u); } P.reverse(); const first = P[0]; let Q = P.map((x) => from[i] + (x - first) * STEP); const miss = to[i] - Q[M]; Q[M] += miss - TAU * Math.round(miss / TAU);
      for (let n = 0; n < 4; n++) Q = Q.map((x, j) => (j && j < M ? (Q[j - 1] + 2 * x + Q[j + 1]) / 4 : x)); T[i] = Q; yield;
    }
    return { M, T };
  }
  /* The directions of all numbers at the time t. They're planned once for each motion and each size of the picture */
  const key = () => `${G.W} ${G.H}`;
  function* plan(act) { const k = key(), a = rest(act.shot(0), act.from.hint), b = act.from === act.to ? a : rest(act.shot(act.T), act.to.hint); yield; act.names = act.from === act.to ? { M: 1, T: a.map((x) => [x, x]) } : yield* track(act, a, b); act.key = k; }
  const finish = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
  function labels(act, t) {
    if (act.key !== key()) finish(plan(act));
    const { M, T } = act.names, x = clamp(t / act.T) * M, j = Math.min(M - 1, Math.floor(x)); return T.map((q) => mix(q[j], q[j + 1], x - j));
  }

  /* -------------------------------------------------------------------- the story */
  /* The program computes who circles around whom. Only the places at the end of each step are composed: where the suns stand, at which angle (in degrees) each body stops, and where we
     look from. Each angle comes out of the speed of the body, turned by a little so that nothing is covered. */
  const FIRST = { x: 0, y: 0, s: 122, turn: 0 }, THREE = { x: 0, y: 0, s: 118, turn: 0 }, TWO = { x: 0, y: 0, s: 96, turn: 0 }, ONE = { x: 0, y: 0, s: 99.5, turn: 0 };
  const HOMES = [[-4.15, -0.35], [1.8, -3.0], [0.6, 3.95], [-3.3, 3.2], [-0.75, -0.8], [-2.4, -3.1], [3.6, -0.4], [4.6, 3.7]];
  const PLAN = [
    { view: FIRST },
    { join: [[0, 3], [1, 4], [4, 5], [2, 6], [6, 7]], home: { 3: [-3.55, 1.75], 4: [-0.25, -1.75], 6: [3.15, 1.75] }, angle: { 0: 13, 1: 164, 5: 11, 2: 7, 7: 165 }, view: THREE,
      act: { T: 5, win: { 0: [0.3, 2.7], 1: [0.8, 3.2], 5: [1.2, 3.9], 2: [1.7, 4.2], 7: [2.0, 4.7] }, run: [0.2, 5], move: [2.2, 4.8], pan: [0.6, 3.6], bend: { 7: { fall: 0.8, swing: 1.4 } } } },
    { angle: { 0: 35, 1: 186, 5: 24, 2: 27, 7: 178 }, view: THREE,
      act: { T: 3.2, asks: [{ way: [1, 4], t: 0.4, hop: 1.1, keep: true }, { way: [5, 4], t: 0.4, hop: 1.1, keep: true }], run: [0, 3.2], keep: [[1, 4], [5, 4]], focus: [1, 5, 4] } },
    { join: [[0, 1]], home: { 4: [-1.95, -0.25], 6: [3.75, 1.85] }, angle: { 3: 342, 0: 213, 1: 20, 5: 150, 2: 190, 7: 58 }, view: TWO,
      act: { T: 5, win: { 3: [0.95, 4.7] }, run: [0.5, 5], move: [0.9, 4.1], pan: [0.6, 2.8], lean: [0, -0.25], bend: { 3: { fall: 0.45, swing: 2.3 } }, before: [1, 5, 4] } },
    { join: [[5, 7]], home: { 4: [0.25, 0.5] }, orbit: { 6: 5.4, 7: 1.92 }, angle: { 6: 136, 2: 355, 7: 178, 3: 25, 0: 151, 1: 172, 5: 290 }, view: ONE,
      act: { T: 5, win: { 6: [1.0, 4.7] }, run: [0.5, 5], move: [1.65, 4.8], pan: [1.7, 4.7], lean: [0, 0.9], bend: { 6: { fall: 0.45, swing: 2.4 } } } },
    { shorten: 0, angle: { 0: 196, 3: 62, 6: 149, 2: 204, 7: 289, 1: 340, 5: 36 }, view: ONE,
      act: { T: 5, side: 160, lead: 0.4, win: { 0: [1.5, 2.95] }, asks: [{ way: [0, 3, 4], t: 0.2, hop: 0.68 }, { way: [0, 4], t: 3.4, hop: 0.9, keep: true }], run: [0.4, 5], keep: [[0, 4]], focus: [0, 3, 4] } },
  ];
  /* The Sky at the end of each step, one after the other */
  const SKIES = [], ACTS = [];
  PLAN.forEach((p, n) => {
    if (!n) { const s = new Sky(HOMES); s.view = p.view; s.hint = p.hint || {}; SKIES.push(s); ACTS.push(new Act(s, s, { T: 1 })); return; }
    const from = SKIES[n - 1], to = from.copy(), asks = [...(p.act.asks || [])]; for (const [a, b] of p.join || []) { const { ways } = to.join(a, b); if (p.join.length === 1) ways.forEach((way) => asks.push({ way, t: 0.2, hop: 0.8 })); } if (p.shorten !== undefined) to.shorten(p.shorten);
    for (const [i, h] of Object.entries(p.home || {})) to.home[i] = h; for (const [i, a] of Object.entries(p.angle)) { const first = from.isSun(+i) || from.u.link[i] !== to.u.link[i], x = rad(a); to.angle[i] = first ? x : x + TAU * Math.ceil((from.angle[i] - x) / TAU); }
    for (const [i, r] of Object.entries(p.orbit || {})) to.orbit[i] = r; to.view = p.view; to.hint = p.hint || {}; SKIES.push(to); ACTS.push(new Act(from, to, { ...p.act, asks }));
  });
  const stage = (i) => ACTS[Math.min(i, ACTS.length - 1)];
  /* All steps lie one after the other on one line of time. LINE: where each step begins. story(p): the motion at the place p of this line, and the time in it */
  const LINE = [0, 0]; for (let i = 1; i < ACTS.length; i++) LINE.push(LINE[i] + ACTS[i].T);
  function story(p) { let i = 1; while (i < ACTS.length - 1 && p >= LINE[i + 1]) i++; return { act: ACTS[i], t: clamp(p - LINE[i], 0, ACTS[i].T) }; }
  /* Plans the numbers of the whole story for at most ms milliseconds. Gives back true as long as there's something left to do */
  let job = null;
  function prepare(ms = 4) { const stop = performance.now() + ms; while (performance.now() < stop) { if (!job) { const a = ACTS.find((x) => x.key !== key()); if (!a) return false; job = plan(a); } if (job.next().done) job = null; } return true; }

  /* ------------------------------------------------------------------- the free play */
  /* A click changes the program at once. Then a new Sky is composed for it, and a new Act goes there from the last one. So the picture can only show what the program has done.
     The order of the clicks is free, and nobody has composed these places by hand. So they're looked for: where the systems stand (settle), at which angles the bodies stop (compose),
     and on which way a system flies to its new sun (choose). All of this stops after each small piece (yield), and Play.work goes on with it between two pictures */

  /* The systems share the picture. They push each other and the edges away, a near one more than a far one, until all of them stand still. If the room isn't enough, the camera moves back */
  const push = (g) => (g > 0 ? 1 / (g + 0.25) : 4 - 16 * g + 60 * g * g);
  function* settle(sky, guest = -1) {
    const suns = sky.suns, R = suns.map((i) => sky.reach(i) + 0.32), start = suns.map((i) => sky.home[i].slice()), k = suns.length; let s = k > 1 ? FIRST.s : ONE.s;
    for (let n = 0; n < 14; n++, s *= 0.94) {
      /* how far a system is away from the left, the right, the upper and the lower edge, in units */
      const c = camera({ x: 0, y: 0, s, turn: 0 }), S = c.S, co = Math.cos(c.tilt) / FAR, si = Math.sin(c.tilt), H = start.map((h) => h.slice()), u = unit(), w = (G.W / 2 - 8 * u) / S, h1 = (G.H / 2 - 14 * u) / S;
      const wall = (x, y, r) => { const d = 1 + y * co, up = h1 - 0.14; return [w + (x - r) / d, w - (x + r) / d, 1.6 * (up - ((y + r) * si) / (1 + (y + r) * co)), 1.6 * (up + ((y - r) * si) / (1 + (y - r) * co))]; };
      /* and the heavier a system is, the more it counts for the middle of all of them, which should be the middle of the picture */
      const all = R.reduce((a, r) => a + r * r, 0), off = (i, x, y) => { let a = 0, b = 0; for (let j = 0; j < k; j++) { const m = R[j] * R[j]; a += m * (j === i ? x : H[j][0]); b += m * (j === i ? y : H[j][1]); } return (a * a + 2 * b * b) / (all * all); };
      const force = (i, x, y) => { let e = k > 1 ? 0.25 * off(i, x, y) : 0; for (let j = 0; j < k; j++) if (j !== i) e += push(Math.hypot(x - H[j][0], y - H[j][1]) - R[i] - R[j]); for (const g of wall(x, y, R[i] + (suns[i] === guest ? 0.22 : 0))) e += (k > 1 ? 0.8 : 3) * push(g); return e + (k > 1 ? 0.008 * ((x - start[i][0]) ** 2 + (y - start[i][1]) ** 2) : 0); };
      for (let m = 0; m < 170; m++) { const step = 0.22 * (1 - m / 170) + 0.004; for (let i = 0; i < k; i++) { const [x, y] = H[i], d = 0.02, gx = (force(i, x + d, y) - force(i, x - d, y)) / (2 * d), gy = (force(i, x, y + d) - force(i, x, y - d)) / (2 * d), l = 1 + Math.hypot(gx, gy); H[i] = [x - (step * gx) / l, y - (step * gy) / l]; } if (m % 40 === 39) yield; }
      let room = 9; for (let i = 0; i < k; i++) { for (const g of wall(...H[i], R[i])) room = Math.min(room, g + 0.1); for (let j = 0; j < i; j++) room = Math.min(room, Math.hypot(H[i][0] - H[j][0], H[i][1] - H[j][1]) - R[i] - R[j]); }
      if (room > 0 || n === 13) { suns.forEach((q, i) => { sky.home[q] = H[i]; }); sky.view = { x: 0, y: 0, s, turn: 0 }; return; }
    }
  }
  /* At which angles the bodies stop. Each one runs about as far as its speed says. From all angles near that one it takes the best: no body covers another one, all numbers find room,
     nobody stands in the shadow of another one, and one sees as much as possible of its day */
  function* compose(from, to, bound) {
    const cam = camera(to.view), size = cam.S * FAR, u = unit(), co = Math.cos(cam.tilt), si = Math.sin(cam.tilt), link = to.u.link, R = link.map((_, i) => to.radius(i)), hot = link.map((p, i) => (p === i ? 1 : 0)), root = link.map((_, i) => to.root(i)), deep = link.map((_, i) => i).sort((a, b) => to.u.find(a).length - to.u.find(b).length), P = link.map(() => [0, 0]), D = link.map(() => [0, 0, 0, 0]);
    const order = bound.slice().sort((a, b) => to.u.size[b] - to.u.size[a]), first = {}, pick = [], away = (a, b) => { const d = V.sub(from.place(a), from.place(b)); return Math.atan2(d[1], d[0]); };
    for (const i of bound) {
      const p = link[i], K = kepler(to.orbit[i], !to.isSun(p)), wide = Math.min(1, 2.7 / to.orbit[i]), L = [];      // on a wide orbit, the same angle is a longer way. A moon is so fast that it may run a full circle
      if (from.isSun(i)) for (let k = 0; k <= 20; k++) L.push([away(i, p) + rad(mix(60, 85, wide) + 7.5 * k * wide), 0.4 * Math.abs(k - 8) / 12]);
      else if (from.u.link[i] !== p) for (let k = 0; k <= 18; k++) L.push([away(from.u.link[i], p) + rad(mix(50, 65, wide) + 6 * k * wide), 0.4 * Math.abs(k - 7) / 13]);
      else for (let k = 0; k <= (to.isSun(p) ? 22 : 31); k++) L.push([from.angle[i] + Math.max(0.05, mix(0.5, 1.7, k / 22) * K + rad(14) * (k / 22 - 0.4)), 0.5 * Math.abs(k - 9) / 13]);
      first[i] = L;
    }
    const put = () => { for (const i of deep) { const p = link[i], x = p === i ? to.home[i][0] : P[p][0] + to.orbit[i] * Math.cos(to.angle[i]), y = p === i ? to.home[i][1] : P[p][1] + to.orbit[i] * Math.sin(to.angle[i]), q = size / (FAR + y * co); P[i][0] = x; P[i][1] = y; D[i][0] = G.W / 2 + x * q; D[i][1] = G.H / 2 - y * si * q; D[i][2] = R[i] * cam.S; } };
    const bodies = () => {
      let x = 0; for (let i = 0; i < N; i++) for (let k = 0; k < i; k++) { const g = Math.hypot(D[i][0] - D[k][0], D[i][1] - D[k][1]) - D[i][2] - D[k][2] - 4 * u * (hot[i] + hot[k]); if (g < 16 * u) x += 5 * few(g, 16 * u) + (g < 4 * u ? 8 : 0); }
      for (let i = 0; i < N; i++) if (!hot[i]) { const S = P[root[i]], ax = P[i][0] - S[0], ay = P[i][1] - S[1], da = Math.hypot(ax, ay); for (let k = 0; k < N; k++) if (k !== i && !hot[k] && root[k] === root[i]) { const bx = P[k][0] - S[0], by = P[k][1] - S[1], t = (ax * bx + ay * by) / da; if (t > 0 && t < da) x += 1.6 * few(Math.hypot(bx - (ax * t) / da, by - (ay * t) / da) - R[i] * 0.5 - R[k], 0.3); } x += 0.6 * smooth(0.45, -0.9, ay / da); }
      return x;
    }, scenery = { D, heat: hot, out: link.map(() => null), L: [], k: px() };
    const numbers = () => { let x = 0; for (let i = 0; i < N; i++) { let best = 9; for (let k = 0; k < 16; k++) best = Math.min(best, cost(scenery, i, (k / 16) * TAU, false)); x += 0.8 * best; } return x; };
    /* One body after the other gets its best angle, three times. This can get stuck, and then two bodies are still too near to each other (8 or more). So it begins again with other angles, and the best result counts */
    let least = 1e9, kept = []; const take = (i, k) => { pick[i] = k; to.angle[i] = first[i][k][0]; }; for (const start of [0.42, 0.8, 0.1, 0.6, 0.25]) {
      for (const i of bound) take(i, Math.floor(Math.min(23, first[i].length) * start)); for (let n = 0; n < 3; n++) for (const i of order) {      // the room for the numbers takes longer, so only the best seven angles are asked for it
        const list = first[i].map(([a, c], k) => { to.angle[i] = a; put(); return [bodies() + c, k]; }).sort((a, b) => a[0] - b[0]).slice(0, 7); let best = 1e9; for (const [c, k] of list) { to.angle[i] = first[i][k][0]; put(); const x = c + numbers(); if (x < best - 1e-9) { best = x; pick[i] = k; } } take(i, pick[i]); yield;
      }
      put(); const x = bodies() + numbers(); if (x < least) { least = x; kept = pick.slice(); } if (bodies() < 8) break;
    }
    for (const i of bound) take(i, kept[i]);
  }
  /* When only one sun is left, no other system has to fly in any more, and the camera comes as near as it can: all orbits with the bodies on them fill the picture */
  function* close(sky) {
    if (sky.suns.length > 1) return; const u = unit(), P = sky.u.link.map((_, i) => sky.place(i));
    for (let n = 0; n < 5; n++) {
      const v = sky.view, c = camera(v), x = [], y = [], see = (p, r) => { const d = c.disc(p, r); x.push(d[0] - d[2], d[0] + d[2]); y.push(d[1] - d[2], d[1] + d[2]); };
      sky.u.link.forEach((p, i) => { see(P[i], sky.radius(i) * c.grow(P[i])); if (p !== i) for (let k = 0; k < 36; k++) see(V.add(P[p], polar(sky.orbit[i], (k / 36) * TAU)), 0); });
      const l = Math.min(...x), r = Math.max(...x), a = Math.min(...y), b = Math.max(...y), k = Math.min((G.W - 76 * u) / (r - l), (G.H - 60 * u) / (b - a));
      sky.view = { x: v.x + ((l + r) / 2 - G.W / 2) / c.S, y: v.y - ((a + b) / 2 - G.H / 2) / (c.S * Math.sin(c.tilt)), s: Math.min(ONE.s, v.s * k), turn: 0 }; yield;
    }
  }
  /* How far a flying system reaches over the edge of the picture, with its orbits and its trail. Gives back the share that the camera has to move back for it, but not more than most */
  function wide(act, most = 0.12) {
    let back = 0; act.back = 0; for (let k = 0; k <= 24; k++) {
      const t = (k / 24) * act.T, w = act.away(t); if (w < 0.1) continue; const c = camera(act.look(t)), P = [], see = (p) => { const q = c.project(p), m = 8 * unit(), keep = Math.min((G.W / 2 - m) / Math.abs(q[0] - G.W / 2), (G.H / 2 - m) / Math.abs(q[1] - G.H / 2)); if (keep < 1) back = Math.max(back, (1 - keep) / w); };
      for (const i of Object.keys(act.win).map(Number)) { if (!act.from.isSun(i)) continue; const o = act.where(act.to.u.link[i], t, P), me = act.where(i, t, P), R = act.from.kids[i].length ? mix(act.from.reach(i), act.to.reach(i), act.share(i, t)) : 0; for (let j = 0; j < 12; j++) see(V.add(me, polar(R, (j / 12) * TAU))); if (t > act.win[i][0]) act.path(i, t).forEach(([f, r, z], j) => { if (j % 9 === 0) see(V.add(V.add(o, polar(r, f)), [0, 0, z])); }); }
    } return Math.min(most, back);
  }
  /* How good a motion is: how near two bodies come to each other, how fast the fastest one is, and how far the camera has to move back so that everything stays in the picture.
     Two bodies that keep their orbits around the same one don't count. When one overtakes the other, there's always the same gap between them, and no other way can change that */
  function survey(act) {
    const a = act.from.u.link, z = act.to.u.link, pairs = []; for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) if (!(a[i] === a[j] && z[i] === a[i] && z[j] === a[i] && a[i] !== i && a[j] !== j)) pairs.push([i, j]);
    let old = null, room = 9, fast = 0; act.back = 0; const n = 80, need = [];
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * act.T, m = (13 + act.edge * act.away(t)) * unit(), B = act.places(t), c = camera(act.look(t)); for (const [i, j] of pairs) room = Math.min(room, V.len(V.sub(B[i].pos, B[j].pos)) - B[i].r - B[j].r); for (let i = 0; i < N; i++) { if (old) fast = Math.max(fast, V.len(V.sub(B[i].pos, old[i].pos)) / (act.T / n)); } old = B;
      /* the share of its size that the picture may keep at this moment, and how much of the way back the camera has gone by then */
      let keep = 1; for (const b of B) { const d = c.disc(b.pos, b.r); keep = Math.min(keep, (G.W / 2 - m) / (Math.abs(d[0] - G.W / 2) + d[2]), (G.H / 2 - m) / (Math.abs(d[1] - G.H / 2) + d[2])); } need.push([keep, act.away(t)]);
    }
    for (const [keep, w] of need) if (keep < 1) act.back = Math.max(act.back, w > 0.05 ? Math.min(0.4, (1 - keep) / w) : 0.4); const must = act.back; act.back = Math.max(must, wide(act)); return { room, fast, back: must };
  }
  function* choose(make, options, top = 6.5) { let best = null, most = 1e9; for (const [n, o] of options.entries()) { if (most < 0.3) break; const act = make(o), s = survey(act), x = 16 * few(s.room, 0.15) + (s.room < 0.06 ? 50 : 0) + 8 * s.back + Math.max(0, s.fast - top) + 0.02 * n; if (x < most) { most = x; best = act; } yield; } return best; }

  /* What the free play says about a click, all of it in one place. Another language only needs a second list with the same names (G.lang says which one the page has).
     a and b are the bodies that were clicked, s is the lighter sun and l the heavier one, and n is the number of bodies in both systems */
  const WORDS = {
    en: {
      sun: (a) => `${a} is the sun itself.`,
      near: (a) => `From ${a} it's only one step to the sun.`,
      two: (a) => `From ${a} it was two steps to the sun. Now it's only one.`,
      three: (a, b) => `From ${a} it was three steps to the sun. Now ${a} and ${b} both need only one.`,
      first: (a) => `You've chosen ${a}. Click on another body to join the two.`,
      drop: (a) => `${a} isn't chosen any more. Click on two bodies to join them.`,
      same: (a, b) => `${a} and ${b} already have the same sun. Nothing changes.`,
      flat: () => `Now there's only one sun left, with all the others circling directly around it.`,
      moons: () => `Now there's only one sun left. Click on a moon to link it directly to the sun.`,
      lighter: (s, l) => `Since the system of ${s} is lighter, the ${s} circles around ${l} from now on.`,
      single: (s, l) => `Both are equally heavy, and it doesn't matter which one moves. We let ${s} circle around ${l}.`,
      equal: (s, l, n) => `Both systems have ${n} bodies, and it doesn't matter which one moves. We let ${s} circle around ${l}.`,
    },
    fi: {
      sun: (a) => `${a} on itse aurinko.`,
      near: (a) => `Alkiosta ${a} on vain yksi askel aurinkoon.`,
      two: (a) => `Alkiosta ${a} oli kaksi askelta aurinkoon. Nyt riittää yksi.`,
      three: (a, b) => `Alkiosta ${a} oli kolme askelta aurinkoon. Nyt alkioista ${a} ja ${b} riittää yksi.`,
      first: (a) => `Valitsit alkion ${a}. Klikkaa toista kappaletta, niin ne yhdistetään.`,
      drop: (a) => `Alkio ${a} ei ole enää valittuna. Klikkaa kahta kappaletta, niin ne yhdistetään.`,
      same: (a, b) => `Alkioilla ${a} ja ${b} on jo sama aurinko, joten mikään ei muutu.`,
      flat: () => `Nyt jäljellä on vain yksi aurinko, ja kaikki muut kiertävät suoraan sitä.`,
      moons: () => `Nyt jäljellä on vain yksi aurinko. Klikkaa kuuta, niin se alkaa viitata suoraan aurinkoon.`,
      lighter: (s, l) => `Alkion ${s} järjestelmä on kevyempi, joten ${s} kiertää tästä lähtien alkiota ${l}.`,
      single: (s, l) => `Kumpikin on yhtä raskas, joten ei ole väliä, kumpi liikkuu. Annetaan alkion ${s} kiertää alkiota ${l}.`,
      equal: (s, l, n) => `Kummassakin järjestelmässä on ${n} kappaletta, joten ei ole väliä, kumpi liikkuu. Annetaan alkion ${s} kiertää alkiota ${l}.`,
    },
  };
  const words = (name, ...x) => (WORDS[G.lang] || WORDS.en)[name](...x);

  class Play {
    /* u: the program. sky: the places after everything that's planned already. acts: the motions one after the other, and when each begins. jobs: what still has to be planned */
    constructor() { this.u = new Union(); this.sky = SKIES[0].copy(); this.acts = [{ act: new Act(this.sky, this.sky, { T: 0.01, still: true }), at: -1 }]; this.jobs = []; this.mark = null; }
    /* Has nothing been joined yet? */
    get fresh() { return this.u.link.every((p, i) => p === i); }
    /* What runs at the time t, and since when */
    now(t) { let q = this.acts[0]; for (const a of this.acts) if (a.at <= t) q = a; return q; }
    /* When everything is still, the clock can begin again */
    rewind() { const q = last(this.acts); this.acts = [{ act: q.act, at: -q.act.T - 0.01 }]; }
    get end() { const q = last(this.acts); return this.jobs.length ? Infinity : q.at + q.act.T; }
    waiting(t) { return this.jobs.length + this.acts.filter((a) => a.at > t).length; }
    /* Plans for at most ms milliseconds. A motion that's ready begins at the time t, or after the last one */
    work(t, ms = 5) {
      const stop = performance.now() + ms; while (this.jobs.length && performance.now() < stop) {
        const r = this.jobs[0].next(); if (!r.done) continue; const q = last(this.acts), act = r.value; this.jobs.shift();
        this.acts = this.acts.filter((a, i) => i >= this.acts.length - 1 || a.at + a.act.T > t); this.acts.push({ act, at: Math.max(t, q.at + q.act.T) }); this.sky = act.to;
      }
    }
    /* A click on the body i. The program changes at once, and we get a sentence about it */
    click(i) {
      const { u } = this, root = last(u.find(i));
      if (u.size[root] === N) { const way = u.shorten(i); this.jobs.push(this.hang(i)); return words(["sun", "near", "two", "three"][way.length - 1], i, way[1]); }
      if (this.mark === null) { this.mark = i; return words("first", i); }
      const a = this.mark; this.mark = null; if (a === i) return words("drop", i);
      const n = [a, i].map((x) => u.size[last(u.find(x))]), pair = u.join(a, i); this.jobs.push(this.fly(a, i)); if (!pair) return words("same", a, i);
      const [s, l] = pair; if (u.size[l] === N) return words(u.link.every((p) => p === l) ? "flat" : "moons");
      return n[0] !== n[1] ? words("lighter", s, l) : words(n[0] > 1 ? "equal" : "single", s, l, n[0]);
    }
    /* Two lights ask for the suns of a and b and arrive there together. Then the lighter system flies to the heavier one */
    *fly(a, b) {
      const from = this.sky, to = from.copy(), { ways, pair } = to.join(a, b), hop = 0.6, most = Math.max(...ways.map((w) => w.length)), F = 0.1 + hop * (most - 1), asks = ways.filter((w) => w.length > 1).map((way) => ({ way, t: 0.1 + hop * (most - way.length), hop })); let act;
      if (!pair) act = new Act(from, to, { T: F + 1.3, asks, still: true });
      else {
        const [s, l] = pair, D = (from.u.size[s] > 1 ? 3.6 : 2.9) + 0.18 * Math.max(0, V.len(V.sub(from.place(s), from.place(l))) - 4.5); yield* settle(to, l); yield* compose(from, to, to.u.link.map((p, i) => (p === i ? -1 : i)).filter((i) => i >= 0)); yield* close(to);
        /* fall: how early it comes near. swing: how much faster it turns there. lift: a bow above the plane, or below it. soon: the bow rises right at the start. wait: a later start. more: a longer flight. late: the camera goes back later */
        act = yield* choose(({ wait = 0, late = 1, more = 0, ...o }) => { const E = F + wait + D + more; return new Act(from, to, { T: E + 0.3, asks, win: { [s]: [F + wait, E] }, run: [F * 0.6, E + 0.3], move: [F, E - D * 0.2], bend: { [s]: o }, late }); },
          [{ fall: 0.8 }, { fall: 0.4, swing: 3 }, { fall: 0.62 }, { fall: 1 }, { fall: 0.4, swing: 3, wait: 0.35 }, { fall: 0.4, swing: 3, wait: 0.7 }, { fall: 0.8, swing: 1 }, { fall: 0.8, lift: 1.3 }, { fall: 0.4, swing: 1.6, lift: 1.4, soon: 1 }, { fall: 0.8, lift: 1.4, soon: 1 }, { fall: 0.8, lift: -1.4, soon: 1 }, { fall: 0.4, swing: 3, lift: -1.4, soon: 1 }, { fall: 0.4, swing: 3, lift: 2.4, wait: 0.7 }, { fall: 1, lift: 2.1 }, { fall: 0.62, lift: 1.7, late: 1.7 }, { fall: 0.5, swing: 2.2, late: 1.7 }, { fall: 0.8, late: 1.7, wait: 0.35 }, { fall: 0.8, lift: -1.3 }, { fall: 1, lift: -2 }, { fall: 0.62, lift: -1.4, late: 1.7 }, { fall: 0.4, swing: 3, lift: -1.7, wait: 0.35 }, { fall: 0.4, swing: 3, lift: 2.4 }, { fall: 0.4, swing: 3, lift: -2.8 }, { fall: 0.62, swing: 3, lift: 2.4, more: 0.6 }, { fall: 0.4, swing: 3, lift: -2.8, wait: 0.7 }]);
      }
      yield* plan(act); return act;
    }
    /* Only one sun is left. A light asks for the way from i to it. Then all bodies on this way get an orbit of their own, one after the other, and the next light needs only one jump */
    *hang(i) {
      const from = this.sky, to = from.copy(), { way, moved } = to.shorten(i), hop = 0.7, F = 0.1 + hop * (way.length - 1), T = F + 4.1, n = moved.length; let act;
      if (!n) act = new Act(from, to, { T: F + 1.3, asks: way.length > 1 ? [{ way, t: 0.1, hop }] : [], still: true });
      else {
        yield* settle(to); yield* compose(from, to, to.u.link.map((p, k) => (p === k ? -1 : k)).filter((k) => k >= 0)); yield* close(to); const win = (more) => Object.fromEntries(moved.map((q, j) => [q, [F - 0.1 + 0.5 * (n - 1 - j), F + 1.3 + more + 0.5 * (n - 1 - j)]]));
        act = yield* choose(([side, lead, more, lift = 0]) => new Act(from, to, { T: T + more, win: win(more), bend: Object.fromEntries(moved.map((q) => [q, { lift }])), asks: [{ way, t: 0.1, hop }, { way: [i, last(way)], t: T + more - 1.6, hop: 0.9, keep: true }], keep: [[i, last(way)]], run: [F * 0.5, T + more], move: [F, T + more - 0.6], side, lead, edge: 21 }), [[140, 0.25, 0], [120, 0.35, 0], [160, 0.25, 0], [100, 0.4, 0], [180, 0.2, 0], [140, 0.25, 0.9], [100, 0.4, 0.9], [180, 0.2, 0.9], [80, 0.5, 0.9], [140, 0.25, 1.8], [100, 0.4, 1.8], [180, 0.2, 1.8], [140, 0.25, 0.4, 1.3], [140, 0.25, 0.4, -1.3], [100, 0.4, 0.9, 1.6], [100, 0.4, 0.9, -1.6], [180, 0.2, 1.8, 1.9], [180, 0.2, 1.8, -1.9], [null, 0.25, 0.4], [null, 0.25, 0.9, 1.5], [null, 0.25, 0.9, -1.5], [null, 0.3, 1.8, 2], [null, 0.3, 1.8, -2]], 5);      // which side of the planet the moon leaves from (null: from where it is), how much longer it takes, and its bow
      }
      yield* plan(act); return act;
    }
  }

  return { N, Union, Sky, Act, Play, camera, unit, SIZE, AIR, NEAR, GAP, FAR, HIGH, HOMES, PLAN, SKIES, kepler, flow, glide, rad, polar, last, stage, LINE, story, prepare, bow, labels, beside, toDisc, toBox, digit, settle, compose, close, survey, wide, finish, plan };
})();
