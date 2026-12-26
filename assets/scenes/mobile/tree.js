/* The mobile itself: the trees, how they hang at rest, how they swing, and what happens in each step. There is no WebGL in this file,
   so it also runs in a test without a browser.

   World: x to the right, y down, z towards the viewer. One unit is one CSS pixel when the camera has the scale 1, and a plate is about
   104 units wide. y = 0 is the upper hole of the uppermost plate at rest. All angles are in radians.

   A node is a plate on a wire, with a rod below it. Its wire hangs from an end of the parent's rod, or from the ceiling (par = null).
   Each piece is a damped pendulum, and it feels only how the thing above it moves. So a movement passes on from the parent to its children.
   The rest position of a rod is given by the heights of the two subtrees. */
"use strict";
const DEG = Math.PI / 180, VALUES = [2, 3, 5, 6, 7, 8, 9];
/* value: [left, right], and 0 is an empty place. The first one is the root. */
const TREES = {
  A: [3, { 3: [2, 7], 7: [5, 8] }],
  B: [3, { 3: [2, 7], 7: [5, 8], 8: [0, 9] }],
  C: [7, { 7: [3, 8], 3: [2, 5], 8: [0, 9] }],
  D: [3, { 3: [2, 7], 7: [5, 8], 5: [0, 6] }],
  E: [3, { 3: [2, 5], 5: [0, 7], 7: [6, 8] }],
  F: [5, { 5: [3, 7], 3: [2, 0], 7: [6, 8] }],
};
/* What is lit at the end of each step. way: [node, side] for each arm that is lit, together with the wire below it */
const STEPS = [
  { tree: "A" },
  { tree: "B", cur: [3, 7, 8], way: [[3, 1], [7, 1], [8, 1]], ok: [9] },
  { tree: "B", bad: [3] },
  { tree: "C" },
  { tree: "C", level: [7] },
  { tree: "D", cur: [3, 7, 5], way: [[3, 1], [7, 0], [5, 1]], ok: [6] },
  { tree: "D", bad: [3], cur: [7, 5, 6], way: [[7, 0], [5, 1]] },
  { tree: "F", level: [5] },
];
/* hole: from the middle of a plate to its two holes. mid, end: radius of the loops of a rod. stub: length of an arm without a subtree.
   tilt: the angle of a rod for a difference of 0, 1 and 2. ceiling: where the long wires begin, far above the picture */
const SIZE = { plate: 104, hole: 32, mid: 5.6, end: 5.2, stub: 31, tilt: [0, 6 * DEG, 20 * DEG], ceiling: -330, gravity: 2400 };
const NEW = 0.42; // a new plate flashes, and this much of its light stays
/* How far each plate reaches to the left and to the right of its wire: the outlines in shapes.js have a tip on one side */
const REACHES = { 2: [66, 62], 3: [55, 75], 5: [59, 53], 6: [67, 61], 7: [54, 76], 8: [75, 53], 9: [58, 66] };
/* Each node has its own small turns at rest, so that the mobile has a depth: the plate around its wire, and the rod around its loop */
const TURN = { 2: [-5, 9], 3: [4, 9], 5: [6, -10], 6: [-4, 9], 7: [-3, -11], 8: [5, 10], 9: [-6, -8] };

/* A value on its way to an aim. The speed at the start is kept, so an aim can change at any time. */
class Move {
  constructor(x) { this.set(x); }
  set(x) { this.x = this.b = x; this.v = 0; this.t = this.T = 1; return this; }
  to(b, T = 1) { if (T <= 0) return this.set(b); const D = b - this.x, V = this.v * T; this.a = this.x; this.b = b; this.t = 0; this.T = T; this.k = [V, 10 * D - 6 * V, 8 * V - 15 * D, 6 * D - 3 * V]; return this; }
  go(h) {
    if (this.t >= this.T) return false; this.t = Math.min(this.T, this.t + h); const s = this.t / this.T, k = this.k;
    if (this.t >= this.T) { this.x = this.b; this.v = 0; return true; }
    this.x = this.a + s * (k[0] + s * s * (k[1] + s * (k[2] + s * k[3]))); this.v = (k[0] + s * s * (3 * k[1] + s * (4 * k[2] + s * 5 * k[3]))) / this.T; return true;
  }
}

/* The plan of a tree: the column of each node (its place in the order), its parent, the lengths of the two arms, the heights and the tilt.
   With a second tree, the columns come from that one, so there is already room for a node that isn't here yet. */
function planOf(name, columns = name, dx = 130) {
  const [root, kids] = TREES[name], [wide, theirs] = TREES[columns], col = {}, P = {}; let c = 0;
  (function walk(v) { if (!v) return; const [l, r] = theirs[v] || [0, 0]; walk(l); col[v] = c++; walk(r); })(wide);
  const height = (v) => (v ? 1 + Math.max(...(kids[v] || [0, 0]).map(height)) : 0);
  (function walk(v, par, side) {
    if (!v) return; const k = kids[v] || [0, 0], h = k.map(height), d = h[1] - h[0];
    P[v] = { par, side, kids: k, heights: h, tilt: Math.sign(d) * SIZE.tilt[Math.min(2, Math.abs(d))], col: col[v], arm: k.map((q, s) => { const other = q || (theirs[v] || [0, 0])[s]; return other ? Math.abs(col[other] - col[v]) * dx / Math.cos(TURN[v][1] * DEG) : SIZE.stub; }) };
    walk(k[0], v, 0); walk(k[1], v, 1);
  })(root, 0, 0);
  return { name, root, nodes: P, columns: c };
}
/* The middle of the loop at one end of a rod, seen from the lower hole of the plate. side: 0 left, 1 right. th: tilt, eta: turn */
function rodEnd(side, arm, th, eta, o) {
  const drop = 1.5 + 0.035 * arm, slope = Math.atan(2 * drop / arm), X = (side ? 1 : -1) * (arm - SIZE.end * Math.sin(slope)), Y = 2 * SIZE.mid + drop + SIZE.end * Math.cos(slope), c = Math.cos(th), s = Math.sin(th), a = X * c - Y * s;
  o.x = a * Math.cos(eta); o.y = X * s + Y * c; o.z = a * Math.sin(eta); return o;
}

const Mobile = {
  N: {}, order: [], threads: [], script: [], clock: 0, time: 0, air: 0, airTime: 99, gust: 0, tree: "", step: -1, dx: 130, wire: 40, W: 1280, H: 640, view: { s: new Move(1), x: new Move(640), y: new Move(60) }, base: null, quiet: true,

  /* ------------------------------------------------------------ the space */
  /* The proportions follow the shape of the picture: a phone has narrow columns and longer wires. */
  size(W, H) { const k = smooth(0.95, 1.8, W / H); this.W = W; this.H = H; this.k = k; this.dx = mix(90, 127, k); this.wire = mix(47, 39, k); this.base = this.camera("A"); },
  plan(name, columns) { return planOf(name, columns, this.dx); },
  /* Where all plates hang when nothing moves, with the root at x = 0 */
  rest(P) {
    const R = {}, e = {}; (function walk(M, v, x, y, z) {
      const p = P.nodes[v], eta = TURN[v][1] * DEG, b = y + 2 * SIZE.hole; R[v] = { x, y, z, low: b };
      p.arm.forEach((a, s) => { rodEnd(s, a, p.tilt, eta, e); const q = { x: x + e.x, y: b + e.y + SIZE.end, z: z + e.z }; R[v].low = Math.max(R[v].low, q.y); (R[v].hook ||= [])[s] = q; });
      p.kids.forEach((k, s) => { if (k) walk(M, k, R[v].hook[s].x, R[v].hook[s].y + M.wire, R[v].hook[s].z); });
    })(this, P.root, 0, 0, 0); return R;
  },
  box(R) { const q = Object.entries(R); return { l: Math.min(...q.map(([v, p]) => p.x - REACHES[v][0])), r: Math.max(...q.map(([v, p]) => p.x + REACHES[v][1])), low: Math.max(...q.map(([, p]) => p.low)) }; },
  /* The camera of a tree: the whole mobile fills the picture, and the signs below the lowest rods have room. */
  camera(name) {
    const b = this.box(this.rest(this.plan(name))), k = this.k, side = mix(9, 60, k), top = mix(48, 56, k), low = mix(26, 27, k) + (name === "E" ? 16 : 0), s = Math.min(mix(0.80, 1.17, k), (this.W - 2 * side) / (b.r - b.l), (this.H - top - low) / b.low);
    return { s, x: this.W * mix(0.5, 0.485, k), y: top + (this.H - top - low - b.low * s) * mix(0.42, 0.30, k) };
  },
  /* back: smaller than 1 is a step back, as long as the mobile swings */
  look(name, T, back = 1) { const c = this.camera(name), v = this.view, mine = (this.looks = (this.looks || 0) + 1); c.s *= back; if (T > 0) { v.s.to(c.s, T); v.x.to(c.x, T); v.y.to(c.y, T); } else { v.s.set(c.s); v.x.set(c.x); v.y.set(c.y); } return mine; },
  /* The place of the root, so that the whole tree is in the middle */
  middle(P) { const b = this.box(this.rest(P)); return -(b.l + b.r) / 2; },

  /* ------------------------------------------------------------ the nodes */
  start() {
    for (const v of VALUES) this.N[v] = {
      v, here: false, par: null, side: 0, kids: [0, 0], heights: [0, 0], tilt: 0, turn: TURN[v][0] * DEG, yaw: TURN[v][1] * DEG, seed: v * 2.399,
      on: new Move(0), ax: new Move(0), len: new Move(40), ox: new Move(0), oy: new Move(0), oz: new Move(0), arm: [new Move(SIZE.stub), new Move(SIZE.stub)], line: new Move(1), sign: new Move(0),
      cur: new Move(0), ok: new Move(0), bad: new Move(0), level: new Move(0), way: [0, 1].map(() => ({ p: new Move(0), a: new Move(0) })),
      phi: 0, vphi: 0, psi: 0, vpsi: 0, th: 0, vth: 0, eta: 0, veta: 0, chi: 0, vchi: 0, fresh: 3, pull: [0, 0, 0],
      H: { x: 0, y: 0, z: 0, vx: 0, vy: 0 }, T: { x: 0, y: 0, z: 0, vx: 0, vy: 0 }, B: { x: 0, y: 0, z: 0, vx: 0 }, C: { x: 0, y: 0, z: 0 }, L: { x: 0, y: 0, z: 0, vx: 0, vy: 0 }, R: { x: 0, y: 0, z: 0, vx: 0, vy: 0 },
    };
    this.list = VALUES.map((v) => this.N[v]); this.moves = [this.view.s, this.view.x, this.view.y];
    for (const n of this.list) this.moves.push(n.on, n.ax, n.len, n.ox, n.oy, n.oz, ...n.arm, n.line, n.sign, n.cur, n.ok, n.bad, n.level, ...n.way.flatMap((w) => [w.p, w.a]));
  },
  sort() { const o = []; const add = (n) => { o.push(n); for (const q of this.list) if (q.par === n && q.here) add(q); }; for (const n of this.list) if (n.here && !n.par) add(n); this.order = o; },
  /* Hangs a node up at another place, and nothing jumps: the plate stays where it is, and the difference is gone after T seconds.
     par: a value or 0 for the ceiling */
  hang(v, par, side, T, { x = null, len = null } = {}) {
    const n = this.N[v], p = par ? this.N[par] : null, t = n.T; n.par = p; n.side = side; n.fresh = 3; const sn = Math.sin(n.phi), cs = Math.cos(n.phi);
    if (p) {
      const r = side ? p.R : p.L, L = Math.max(5, (t.y - r.y - SIZE.end) / cs);
      n.len.set(L).to(this.wire, T); n.ox.set(t.x - r.x - L * sn); n.oy.set(t.y - r.y - SIZE.end - L * cs); n.oz.set(t.z - r.z); n.ox.v = clamp(t.vx - r.vx, -900, 900); n.oy.v = clamp(t.vy - r.vy, -900, 900);
      for (const o of [n.ox, n.oy, n.oz]) o.to(0, T);
    } else { const L = (t.y - SIZE.ceiling) / cs; n.len.set(L); n.len.v = clamp(t.vy, -900, 900); n.ax.set(t.x - L * sn); n.ax.v = clamp(t.vx, -900, 900); n.ox.set(0); n.oy.set(0); n.oz.set(t.z); if (len != null) n.len.to(len - SIZE.ceiling, T); if (x != null) n.ax.to(x, T); n.oz.to(0, Math.max(0.5, T)); }
    this.sort();
  },
  /* The positions of all pieces, from the angles */
  place(n, h) {
    const p = n.par, H = n.H; let x, y, z; if (p) { const r = n.side ? p.R : p.L; x = r.x + n.ox.x; y = r.y + SIZE.end + n.oy.x; z = r.z + n.oz.x; } else { x = n.ax.x; y = SIZE.ceiling; z = n.oz.x; }
    const move = (o, x, y, z, k, len, share) => { // the new place, and how much its movement pulls at the pendulum below it
      if (!h) { o.x = x; o.y = y; o.z = z; o.vx = o.vy = 0; if (k >= 0) n.pull[k] = 0; return; } const vx = (x - o.x) / h, a = n.fresh > 0 ? 0 : clamp((vx - o.vx) / h, -3200, 3200);
      if (k >= 0) n.pull[k] += (a / len * share - n.pull[k]) * 0.16; o.vy = (y - o.y) / h; o.vx = vx; o.x = x; o.y = y; o.z = z;
    };
    const L = Math.max(4, n.len.x); move(H, x, y, z, 0, L + SIZE.hole, p ? 0.34 : 0.17);
    const t = n.T; move(t, x + L * Math.sin(n.phi), y + L * Math.cos(n.phi), z, 1, 62, 0.42);
    const s = Math.sin(n.psi), c = Math.cos(n.psi); n.C.x = t.x + SIZE.hole * s; n.C.y = t.y + SIZE.hole * c; n.C.z = z;
    move(n.B, t.x + 2 * SIZE.hole * s, t.y + 2 * SIZE.hole * c, z, 2, 150, 0.34 * (1 - 0.78 * this.gust)); // in a gust of the pointer, the plates swing and the rods only nod
    const e = this.e || (this.e = {}); for (let k = 0; k < 2; k++) { rodEnd(k, n.arm[k].x, n.th, n.eta, e); move(k ? n.R : n.L, n.B.x + e.x, n.B.y + e.y, n.B.z + e.z, -1); }
    if (n.fresh > 0) n.fresh--;
  },
  swing(n, h) {
    const g = SIZE.gravity, t = this.time, air = this.air, s = n.seed, Lw = Math.max(4, n.len.x) + SIZE.hole, soft = (x, lim) => x * (1 + 5 * (x / lim) ** 2), w1 = Math.sqrt(g / Lw), w2 = Math.sqrt(g / 62), arms = n.arm[0].x + n.arm[1].x, w3 = 2 * Math.PI / (1.05 + 0.0028 * arms), z3 = 0.33 + 0.00034 * arms;
    n.vphi += (-w1 * w1 * soft(n.phi, 0.4) - 2 * (n.par ? 0.24 : 0.46) * w1 * n.vphi - n.pull[0] * Math.cos(n.phi) + air * 0.10 * Math.sin(t * 1.3 + s)) * h; n.phi += n.vphi * h;
    n.vpsi += (-w2 * w2 * soft(n.psi, 0.42) - 2 * 0.27 * w2 * n.vpsi - n.pull[1] * Math.cos(n.psi)) * h; n.psi += n.vpsi * h;
    n.vth += (-w3 * w3 * soft(n.th - n.tilt, 0.5) - 2 * z3 * w3 * n.vth - n.pull[2] + air * 0.022 * Math.sin(t * 0.83 + 2.1 * s)) * h; n.th += n.vth * h;
    n.veta += (-1.7 * (n.eta - n.yaw) - 1.15 * n.veta + air * 0.10 * Math.sin(t * 0.41 + 1.7 * s)) * h; n.eta += n.veta * h;
    n.vchi += (-3.4 * (n.chi - n.turn) - 1.25 * n.vchi + 0.55 * n.vpsi * w2 * (n.v % 2 ? 1 : -1) * 0.35 + air * 0.42 * (Math.sin(t * 0.62 + s) + 0.6 * Math.sin(t * 1.07 + 2.3 * s))) * h; n.chi += n.vchi * h;
  },

  /* ------------------------------------------------------------- the time */
  at(t, f) { this.script.push({ t, f }); this.script.sort((a, b) => a.t - b.t); },
  tick(h) {
    this.clock += h; this.time += h; while (this.script.length && this.script[0].t <= this.clock) this.script.shift().f();
    for (const m of this.moves) m.go(h); this.airTime += h; const blows = this.airTime < 4.2; this.air += ((blows ? 1 : 0) - this.air) * h * (blows ? 1.6 : 0.95); if (!blows && this.air < 0.012) this.air = 0; this.gust *= 1 - 0.55 * h;
    for (const n of this.order) { this.swing(n, h); this.place(n, h); }
    for (const w of this.threads) { w.p.go(h); w.a.go(h); w.move(w); } this.threads = this.threads.filter((w) => !w.end || w.p.t < w.p.T);
  },
  /* true as long as something moves */
  run(dt) {
    let left = Math.min(dt, 0.05); const h = 1 / 240; this.rest0 = (this.rest0 || 0) + left; while (this.rest0 >= h) { this.tick(h); this.rest0 -= h; }
    if (this.air || this.script.length || this.threads.some((w) => w.p.t < w.p.T) || this.moves.some((m) => m.t < m.T)) return !(this.quiet = false);
    const big = Math.max(...this.order.map((n) => Math.max(Math.abs(n.phi), Math.abs(n.psi), Math.abs(n.th - n.tilt), 0.25 * Math.abs(n.eta - n.yaw), 0.25 * Math.abs(n.chi - n.turn), 0.2 * Math.abs(n.vphi), 0.2 * Math.abs(n.vpsi), 0.3 * Math.abs(n.vth), 0.1 * Math.abs(n.vchi), 0.1 * Math.abs(n.veta))));
    if (big > 5e-4) return !(this.quiet = false); this.quiet = true; this.still(); return false;
  },
  still() { for (const n of this.order) { n.phi = n.psi = n.vphi = n.vpsi = n.vth = n.veta = n.vchi = 0; n.th = n.tilt; n.eta = n.yaw; n.chi = n.turn; n.pull = [0, 0, 0]; } for (const n of this.order) this.place(n, 0); },
  breath() { this.airTime = 0; },

  /* ---------------------------------------------------------- wires above */
  /* A wire from above that holds nothing: it flies from one plate to another, comes down to a plate, or goes away */
  thread(T, move, a = 1) { const w = { p: new Move(0).to(1, T), a: new Move(a), move, end: true, x: 0, y: SIZE.ceiling, z: 0, top: 0 }; move(w); this.threads.push(w); return w; },
  flies(from, to, T) { const a = this.N[from], b = this.N[to], x0 = a.T.x, y0 = a.T.y; this.thread(T, (w) => { const q = w.p.x, e = smooth(0, 0.82, q), d = smooth(0.16, 1, q); w.x = mix(x0, b.T.x, e); w.y = mix(y0 - 13 * smooth(0, 0.2, q), b.T.y, d); w.top = mix(x0, b.T.x, smooth(0.04, 0.92, q)); w.z = b.T.z * e + a.T.z * (1 - e) + 26 * Math.sin(Math.PI * q); }); },
  comes(to, T) { const b = this.N[to]; this.thread(T, (w) => { w.x = w.top = b.T.x; w.z = b.T.z; w.y = mix(-190, b.T.y, w.p.x); }); },
  leaves(x, y, z, T = 0.7) { const w = this.thread(T, (w) => { w.y = mix(y, -200, w.p.x); w.x = w.top = x; w.z = z; }); w.a.to(0, T); w.gone = true; },

  /* ---------------------------------------------------------------- lights */
  marks(s, T = 0.5) {
    const has = (l, v) => (l && l.includes(v) ? 1 : 0); for (const n of this.list) { for (const k of ["cur", "ok", "bad", "level"]) n[k].to(has(s[k], n.v) * (k === "ok" ? NEW : 1), T); n.way.forEach((w, i) => { const on = (s.way || []).some(([v, q]) => v === n.v && q === i); if (on) { if (T <= 0) w.p.set(1); else if (w.a.b < 1) { w.p.set(0); w.p.to(1, T); } w.a.to(1, Math.min(T, 0.2)); } else w.a.to(0, T); }); }
  },
  light(v, side, T) { const n = this.N[v]; n.cur.to(1, 0.3); if (side != null) { const w = n.way[side]; w.p.set(0).to(1, T); w.a.set(1); } },
  dark(T = 0.6) { this.marks({}, T); },

  /* ---------------------------------------------------------- the changes */
  /* Everything at once, without a motion */
  set(i) {
    this.script = []; this.threads = []; this.clock = 0; const S = STEPS[i], P = this.plan(S.tree); this.tree = S.tree;
    for (const n of this.list) {
      const p = P.nodes[n.v]; n.here = !!p; for (const m of [n.ox, n.oy, n.oz]) m.set(0); n.line.set(1); n.on.set(p ? 1 : 0); n.sign.set(p ? 1 : 0); n.par = null; n.fresh = 3; if (!p) { n.th = n.phi = n.psi = 0; n.tilt = 0; n.heights = [0, 0]; n.arm.forEach((a) => a.set(SIZE.stub)); continue; }
      n.par = p.par ? this.N[p.par] : null; n.side = p.side; n.kids = p.kids; n.heights = p.heights; n.tilt = p.tilt; n.arm.forEach((a, k) => a.set(p.arm[k])); n.len.set(p.par ? this.wire : -SIZE.ceiling); if (!p.par) n.ax.set(this.middle(P));
    }
    this.sort(); this.marks(S, 0); this.look(S.tree, 0); this.still();
  },
  /* From any position to a tree, all nodes at the same time. For jumps, for steps back, and when somebody is faster than the motion */
  turnInto(name, T = 1.15) {
    const P = this.plan(name); this.tree = name; for (const w of this.threads) { w.a.to(0, 0.3); w.p.T = Math.min(w.p.T, w.p.t + 0.3); }
    for (const n of this.list) {
      const p = P.nodes[n.v]; if (n.here && !p) { const y = n.T.y; if (n.par) this.leaves(n.T.x, n.T.y - 4, n.T.z, 0.01); this.hang(n.v, 0, 0, T * 0.85, { len: y - 170 }); n.line.set(0).to(1, 0.2); n.oz.to(80, 0.4); n.on.to(0, T * 0.6); n.sign.to(0, 0.2); const q = n; this.at(this.clock + T * 0.86, () => { if (q.on.b === 0) { q.here = false; this.sort(); } }); }
    }
    const goes = (v) => { const n = this.N[v], p = P.nodes[v], par = p.par, fresh = !n.here || n.on.b === 0;
      if (!n.here) { const r = this.N[par], e = p.side ? r.R : r.L; n.here = true; n.par = r; n.side = p.side; n.phi = n.psi = n.vphi = n.vpsi = n.vth = 0; n.th = p.tilt; n.eta = n.yaw; n.chi = n.turn; n.len.set(this.wire); n.ox.set(0); n.oz.set(0); n.oy.set(-46).to(0, T); n.arm.forEach((a, k) => a.set(p.arm[k])); n.line.set(1); n.T.x = e.x; n.T.y = e.y; n.fresh = 3; this.sort(); }
      else if ((n.par ? n.par.v : 0) !== par || (par && n.side !== p.side) || fresh) { if (!n.par && par) this.leaves(n.T.x, n.T.y, n.T.z, 0.5); this.hang(v, par, p.side, T); n.line.set(0).to(1, 0.22); }
      else if (par) for (const [m, to] of [[n.ox, 0], [n.oy, 0], [n.oz, 0], [n.len, this.wire]]) if (m.b !== to || m.x !== to) m.to(to, T);
      if (!par) { n.len.to(-SIZE.ceiling, T); n.ax.to(this.middle(P), T); n.oz.to(0, T); }
      if (fresh) n.on.to(1, T * 0.7); n.sign.to(1, T); n.kids = p.kids; n.heights = p.heights; n.tilt = p.tilt; n.arm.forEach((a, k) => a.to(p.arm[k], T)); p.kids.forEach((k) => k && goes(k)); };
    goes(P.root); const deep = name === "B" || name === "D", mine = this.look(name, T * (deep ? 0.66 : 1.1), deep ? 0.93 : 1); if (deep) this.at(this.clock + T + 1.3, () => { if (this.looks === mine) this.look(name, 2.2); });
  },
  /* If the mobile isn't in the form that a motion begins with, it goes there first. The answer is the time that this needs. */
  first(name, T = 0.8) { const P = this.plan(name), good = this.tree === name && this.list.every((n) => { const p = P.nodes[n.v]; return p ? n.here && (n.par ? n.par.v : 0) === p.par && n.on.b === 1 : !n.here; }); if (good && this.threads.every((w) => w.gone)) return 0; this.turnInto(name, T); return T * 0.95; },

  /* A new plate comes down along its way and is hung up. way: [[node, side] …] from the root to the new place */
  add(v, way, from, to, t0) {
    const P = this.plan(from, to), R = this.rest(P), mx = this.middle(this.plan(to)), n = this.N[v], [last, lastSide] = way[way.length - 1], at = (x, y, T) => { n.ax.to(x, T); n.len.to(y - SIZE.ceiling, T); };
    const gap = Math.max(SIZE.plate * 1.07, this.dx * 0.95), far = 4 + Math.max(...Object.values(this.rest(this.plan(to))).map((p) => p.x)), beside = ([q, s]) => [Math.min(far, R[q].x + (s ? gap : -gap)) + mx, R[q].y - 5]; // next to a plate, and not outside of the picture
    this.at(t0, () => { // the plate is above the picture, and the tree makes room for it
      const [x, y] = beside(way[0]); n.here = true; n.par = null; n.on.set(1); n.sign.set(0); n.kids = [0, 0]; n.heights = [0, 0]; n.tilt = 0; n.phi = n.psi = n.th = n.vphi = n.vpsi = n.vth = 0; n.eta = n.yaw; n.chi = n.turn; n.arm.forEach((a) => a.set(SIZE.stub)); n.ox.set(0); n.oy.set(0); n.oz.set(128); n.line.set(1); n.fresh = 3;
      n.ax.set(x + 26); n.len.set(-SIZE.ceiling - 215); at(x, y, 0.95); this.sort(); this.N[TREES[from][0]].ax.to(mx, 0.95); this.look(to, 1.5, 0.945);
    });
    const grow = (T) => { for (const q of this.list) if (P.nodes[q.v]) q.arm.forEach((a, k) => a.to(P.nodes[q.v].arm[k], T)); };
    let t = t0 + 0.62; way.forEach(([q, s], i) => {
      this.at(t, () => this.light(q, null)); if (i === (from === "A" && to === "D" ? 0 : 1)) this.at(t, () => grow(0.95));
      if (i < way.length - 1) { this.at(t + 0.40, () => { this.light(q, s, 0.5); at(...beside(way[i + 1]), 0.78); }); t += 0.86; } else t += 0.42;
    });
    this.at(t, () => { this.light(last, lastSide, 0.5); const h = R[last].hook[lastSide]; at(h.x + mx, h.y + this.wire, 0.72); n.oz.to(h.z, 0.7); });
    this.at(t + 0.72, () => { // it's hung up, and the heights change from the bottom to the top
      const p = this.N[last], r = lastSide ? p.R : p.L; this.leaves(r.x, r.y, r.z, 0.75); this.hang(v, last, lastSide, 0.3); this.tree = to; p.vth += (lastSide ? 1 : -1) * 0.7; n.ok.to(1, 0.12); this.at(this.clock + 1.1, () => n.ok.to(NEW, 1.5)); n.sign.to(1, 0.4); this.breath();
      const Q = this.plan(to); let up = last, k = 0; while (up) { const m = this.N[up], q = Q.nodes[up]; this.at(this.clock + 0.06 + 0.30 * k++, () => { m.kids = q.kids; m.heights = q.heights; m.tilt = q.tilt; }); up = q.par; }
      this.at(this.clock + 1.5, () => this.look(to, 2.4)); // calm again: the camera comes back
    });
    return t + 0.72;
  },
  /* The rotation in step 3 (and the second one in step 7): `up` is hung up where `down` hung, at the main wire. The node between them, if
     there is one, changes over at the moment when both rods are at the same height and their ends meet. */
  lift(down, up, between, to, t0) {
    const D = this.N[down], U = this.N[up], s = up > down ? 1 : 0, Q = this.plan(to), q = Q.nodes, dx = this.dx, R = this.rest(Q), mx = this.middle(Q), xD = mx + R[down].x, xU = mx, level = -SIZE.ceiling, arm = (n, cols) => cols * dx / Math.cos(n.yaw), cols = Math.abs(q[up].col - q[down].col), half = between ? Math.abs(q[between].col - q[down].col) : cols / 2, meet = 0.46 * R[down].y;
    this.at(t0, () => { this.flies(down, up, 0.95); D.sign.to(0, 0.4); U.sign.to(0, 0.4); this.breath(); });
    let t = t0 + 0.95;
    this.at(t, () => { this.hang(up, 0, 0, 1.12, { x: xU, len: meet }); D.kids = [...D.kids]; D.kids[s] = 0; D.arm[s].to(arm(D, half), 0.85); D.tilt = 0; U.tilt = 0; D.bad.to(0, 0.7); U.bad.to(0, 0.7); D.ax.to(xD, 1.1); D.len.to(level + meet, 1.12); this.look(to, 2.6); });
    if (!between) this.at(t, () => U.arm[1 - s].to(arm(U, cols - half), 0.95));
    t += 1.22;
    if (between) this.at(t, () => { this.hang(between, down, s, 0.3); D.kids[s] = between; U.kids = [...U.kids]; U.kids[1 - s] = 0; });
    this.at(t + 0.12, () => { U.len.to(level, 0.95); D.len.to(level + R[down].y, 0.95); if (!between) D.arm[s].to(q[down].arm[s], 0.8); });
    this.at(t + 0.36, () => U.arm[1 - s].to(q[up].arm[1 - s], 0.86));
    t += 1.24;
    this.at(t, () => { const r = s ? U.L : U.R; this.leaves(r.x, r.y, r.z, 0.8); this.hang(down, up, 1 - s, 0.35); this.tree = to; for (const n of [D, U]) { const p = q[n.v]; n.kids = p.kids; n.heights = p.heights; n.tilt = p.tilt; n.sign.to(1, 0.5); } U.vth += (s ? -1 : 1) * 0.42; D.vth += (s ? 1 : -1) * 0.3; this.breath(); });
    return t;
  },
  /* The first rotation in step 7: 5 moves up over 7, both below the rod of 3. A second wire holds 7 while the rod of 3 takes the 5. */
  liftBelow(t0) {
    const [three, five, six, seven] = [3, 5, 6, 7].map((v) => this.N[v]), Q = this.plan("E"), q = Q.nodes, dx = this.dx, arm = (n, cols) => cols * dx / Math.cos(n.yaw), level = -SIZE.ceiling, mx = this.middle(this.plan("D")), pitch = this.rest(this.plan("C"))[3].y, x3 = mx, x7 = mx + 3 * dx, meet = 1.42 * pitch;
    this.at(t0, () => { this.comes(7, 0.6); for (const n of [three, five, seven]) n.sign.to(0, 0.35); this.breath(); });
    let t = t0 + 0.6;
    this.at(t, () => { this.hang(7, 0, 0, 0.9, { x: x7 }); three.kids = [2, 0]; three.tilt = 0; seven.tilt = 0; three.bad.to(0, 0.5); three.arm[1].to(arm(three, 1), 0.85); three.ax.to(x3, 0.8); });
    t += 0.8;
    this.at(t, () => { const w = this.thread(0.3, (w) => { w.x = w.top = three.R.x; w.z = three.R.z; w.from = three.R.y + SIZE.end; w.y = mix(w.from, five.T.y, w.p.x); }); w.short = true; });
    t += 0.3;
    this.at(t, () => { this.hang(5, 3, 1, 1.0); five.len.to(meet - (three.R.y + SIZE.end), 1.0); three.kids = [2, 5]; five.tilt = 0; seven.kids = [0, 8]; seven.arm[0].to(arm(seven, 1), 0.7); seven.len.to(level + meet, 1.0); });
    t += 1.08;
    this.at(t, () => { this.hang(6, 7, 0, 0.28); five.kids = [0, 0]; seven.kids = [6, 8]; five.len.to(this.wire, 0.85); seven.len.to(level + 2 * pitch, 0.85); });
    this.at(t + 0.3, () => five.arm[1].to(q[5].arm[1], 0.8)); this.at(t - 0.25, () => this.look("E", 1.6, 0.94)); // the camera is there before the tree gets deeper
    t += 1.12;
    this.at(t, () => { this.leaves(five.R.x, five.R.y, five.R.z, 0.7); this.hang(7, 5, 1, 0.35); this.tree = "E"; for (const n of [three, five, seven]) { const p = q[n.v]; n.kids = p.kids; if (n !== three) { n.heights = p.heights; n.tilt = p.tilt; n.sign.to(1, 0.35); } } five.vth += 0.3; five.bad.to(1, 0.4); this.at(this.clock + 0.28, () => { three.heights = q[3].heights; three.tilt = q[3].tilt; three.sign.to(1, 0.35); three.bad.to(1, 0.4); }); three.ax.to(this.middle(Q), 1.1); this.breath(); });
    return t;
  },

  /* One step. A step forward shows its motion, and any other change goes there directly. */
  go(i, instant) {
    const next = i === this.step + 1; this.step = i; if (instant) { this.set(i); if (this.lively) this.breath(); return; }
    const S = STEPS[i]; this.script = []; this.clock = 0; this.gust = 0; this.breath();
    if (!next) { this.first(S.tree, 1.15); this.marks(S, 0.7); return; }
    if (i === 1) { this.dark(); const t = this.first("A"); this.add(9, S.way, "A", "B", t + 0.05); }
    else if (i === 2) { this.first("B"); this.marks(S, 0.8); }
    else if (i === 3) { const t = this.first("B"); this.marks({ bad: [3] }, 0.3); this.lift(3, 7, 5, "C", t + 0.12); }
    else if (i === 4) { this.first("C"); this.marks(S, 0.9); }
    else if (i === 5) { this.dark(0.4); const t = this.first("A", 1.25); this.add(6, S.way, "A", "D", Math.max(0.05, t - 0.35)); }
    else if (i === 6) { this.first("D"); this.marks({ bad: [3] }, 0.5); this.at(0.35, () => this.light(7, 0, 0.55)); this.at(0.9, () => this.light(5, 1, 0.55)); this.at(1.45, () => this.light(6, null)); }
    else if (i === 7) { const t = this.first("D"); this.marks({ bad: [3] }, 0.4); const t1 = this.liftBelow(t + 0.12), t2 = this.lift(3, 5, 0, "F", t1 + 0.85); this.at(t2 + 0.9, () => this.marks(S, 0.8)); }
  },
  /* The pointer is a breeze: it pushes the plates that it passes. (x, y) is its place and (dx, dy) its way in 1/60 of a second, both in the
     world. The wind pulls the speed of a plate towards its own speed. So a plate never gets faster than the wind. When the mobile already
     swings a lot, the wind fades. So the order from left to right holds and all plates stay in the picture, also when the pointer goes to and
     fro many times. */
  breeze(x, y, dx, dy) {
    const pull = (v, aim, k) => (aim > 0 ? Math.max(v, mix(v, aim, k)) : aim < 0 ? Math.min(v, mix(v, aim, k)) : v), far = Math.max(...this.order.map((n) => Math.max(Math.abs(n.th - n.tilt) / 0.050, Math.abs(n.phi) / 0.150))), force = clamp(1.5 - far, 0, 1), much = mix(0.42, 1, this.k), sx = clamp(dx / 26, -1, 1) * much, sy = clamp(dy / 26, -1, 1) * much; let hit = 0;
    for (const n of this.order) {
      const w = Math.exp(-((n.C.x - x) ** 2 + (n.C.y - y) ** 2) / 5200), k = 0.42 * w * force; if (w < 0.03) continue; hit = Math.max(hit, w); this.gust = Math.max(this.gust, Math.min(1, 2 * w));
      n.vphi = pull(n.vphi, 0.95 * sx, k); n.vpsi = pull(n.vpsi, 0.80 * sx, k); n.vchi = pull(n.vchi, 0.75 * sx * (y > n.C.y ? 1 : -0.35), k); n.vth = pull(n.vth, -0.08 * sx, k); if (n.par) n.par.vth = pull(n.par.vth, 0.10 * sy * (n.side ? 1 : -1), k);
    }
    return hit > 0.03;
  },
};
