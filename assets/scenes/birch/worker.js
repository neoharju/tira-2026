/* A recursive function as a birch. The model (tree.js) says which calls there are and where their branches stand. Each frame this file works
   out how far each branch has grown, how the wind bends it and where its leaves are, and writes that into one small texture. The rest happens
   on the GPU: tubes that melt into each other, leaves, a shadow map, the air in the shadow, the snow and the light (shaders.js). */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "./tree.js" + VERSION, "./shaders.js" + VERSION);
const MANY = Calls.list.length, THICK = 0.0185, floats = () => new Float32Array(MANY);
/* What can be seen of each call: how far its branch has grown, how far its leaves are open, how many of them the wind has taken, its number, the
   glow of step 3, how far it steps back, its point of light and where on the branch that is. */
const now = { grow: floats(), open: floats(), loose: floats(), word: floats(), hot: floats(), dim: floats(), lamp: floats(), run: floats(), ox: floats(), oy: floats(), size: floats() };
const one = { slim: 0, young: 1, thick: 1, seen: 0 };

/* ------------------------------------------------------------------ motion */
const EASE = { both: (t) => t * t * (3 - 2 * t), out: (t) => 1 - (1 - t) ** 3, in: (t) => t * t, even: (t) => t, sprout: (t) => 1 - (1 - t) ** 1.8 };
let moves = [], clock = 0, step = 0, airUntil = 0, wind = 0, drift = 0;
/* o[k] goes to a value. It starts from wherever it is at that moment, so a motion can be broken off at any time. */
const move = (o, k, to, wait = 0, time = 0.6, f = EASE.both) => moves.push({ o, k, to, at: clock + wait, time, f, from: null });
function play(dt) {
  clock += dt; if (!moves.length) return false;
  for (const m of moves) { if (clock < m.at) continue; if (m.from === null) m.from = m.o[m.k]; const x = Math.min(1, (clock - m.at) / m.time); m.o[m.k] = m.from + (m.to - m.from) * m.f(x); m.done = x >= 1; }
  moves = moves.filter((m) => !m.done); return true;
}

/* ------------------------------------------------------------------- steps */
const inStep = (i, n) => (i === 0 ? n.level === 0 : i === 1 ? n.level <= 1 : i <= 3 ? true : n.first);
const goal = (i) => Calls.list.map((n) => ({ grow: inStep(i, n) ? 1 : 0, open: n.sum === 0 && inStep(i, n) ? 1 : 0, word: inStep(i, n) && shown(i, n) ? 1 : 0, hot: i === 3 && n.three ? 1 : 0, dim: i === 3 && !n.three ? 1 : 0, lamp: i === 0 ? +(n.level === 0) : i === 1 ? +(n.level === 0 || n.sum === 7) : 0 }));
const small = () => G.W < 560; let shape = "";
/* A phone has room for the numbers along the trunk and for the ones of the large branches. */
const shown = (i, n) => !small() || i < 2 || i > 4 || n.first || n.sum >= 3;
const VIEWS = [ // what has to be visible, how far away the camera is, how high it stands and from which side it looks
  { x: [-0.8, 0.8], y: [-0.40, 1.46], D: 6.0, eye: 0.80, yaw: -0.10, out: -0.24 }, { x: [-1.25, 1.25], y: [-0.56, 2.36], D: 8.0, eye: 1.10, yaw: -0.04, out: -0.36 },
  { x: [-2.9, 2.6], y: [-1.30, 6.42], D: 11.5, eye: 1.75, yaw: 0.05, out: -0.55 }, { x: [-2.9, 2.6], y: [-1.30, 6.42], D: 11.5, eye: 1.75, yaw: 0.12, out: -0.55 },
  { x: [-2.9, 2.6], y: [-1.30, 6.42], D: 11.5, eye: 1.75, yaw: 0.08, out: -0.55 }, { x: [-1.4, 1.4], y: [-0.96, 5.02], D: 9.0, eye: 1.30, yaw: -0.06, out: -0.62 } ];
const view = (i) => { const v = VIEWS[i], half = Math.max((v.y[1] - v.y[0]) / 2, ((v.x[1] - v.x[0]) / 2) * (G.H / G.W)); return [(v.x[0] + v.x[1]) / 2 + (G.W > 1.4 * G.H ? v.out : 0), v.y[0] + half, half, v.D, v.eye]; };
const cam = spring([0, 1, 1, 7, 0.7], { half: 0.55 }), yaw = spring(0, { half: 1.5 });

function go(i, instant) {
  const from = step, to = goal(i); step = i; moves = []; cam.to = view(i); yaw.to = VIEWS[i].yaw; cam.half = i === 2 && from < 2 ? 0.95 : 0.6; airUntil = clock + (i === 2 && from < 2 ? 11 : 8);
  const single = { slim: i === 5 ? 1 : 0, young: i < 2 ? 1 : 0, thick: i === 5 ? 1.32 : 1, seen: i >= 4 ? 1 : 0 }, places = numbersAt(i);
  if (instant) {
    for (const n of Calls.list) for (const k of ["grow", "open", "word", "hot", "dim", "lamp"]) now[k][n.id] = to[n.id][k];
    now.run.fill(1); now.loose.fill(0); Object.assign(one, single); cam.set(view(i)); yaw.set(VIEWS[i].yaw); flying = []; for (const t of tufts) for (const l of t.leaves) { l.off = false; l.born = -9; }
    for (const p of places) { now.ox[p.id] = p.x; now.oy[p.id] = p.y; now.size[p.id] = p.size; } calmSway(); return;
  }
  /* The numbers move to their new places. One whose way would go across its own branch goes out and comes back on the other side, so that it never
     lies on the wood. across: from (x0, y0) to (x1, y1), seen from the fork */
  const across = (id, x0, y0, x1, y1) => {
    const q = onScreen(REST[id].P[3]), b = onScreen(V.bezier(REST[id].P, 0.6)), l = Math.hypot(b[0] - q[0], b[1] - q[1]) || 1, dx = (b[0] - q[0]) / l, dy = (b[1] - q[1]) / l, s0 = dx * y0 - dy * x0, s1 = dx * y1 - dy * x1, u = s0 / (s0 - s1);
    return s0 * s1 < 0 && (x0 + (x1 - x0) * u) * dx + (y0 + (y1 - y0) * u) * dy > -10;
  };
  const over = new Set(), late = i === 4 && (from === 2 || from === 3) ? 0.35 + 0.40 * Calls.looks.length : 0; for (const p of places) {
    const id = p.id, shows = now.word[id] > 0.02, side = shows && to[id].word && across(id, now.ox[id], now.oy[id], p.x, p.y); if (side) { over.add(id); move(now.word, id, 0, late, 0.22); move(now.word, id, 1, late + 0.55, 0.35); }
    for (const [k, v] of [["ox", p.x], ["oy", p.y], ["size", p.size]]) if (!shows) now[k][id] = v; else move(now[k], id, v, late + (side ? 0.23 : 0), side ? 0.01 : 0.9);
  }
  for (const [k, v] of Object.entries(single)) move(one, k, v, 0, i === 5 ? 1.8 : 1.4);
  for (const n of Calls.list) { move(now.hot, n.id, to[n.id].hot, 0, 0.7); move(now.dim, n.id, to[n.id].dim, 0, 0.9); }
  if (i === 2 && from < 2) return growAll();
  if (i === 4 && (from === 2 || from === 3)) return shrink();
  /* all other ways: everything goes to its place in about a second, new branches from the bottom to the top, old ones from the top down */
  for (const n of Calls.list) {
    const g = to[n.id], id = n.id, deep = n.level * 0.09, high = (8 - n.level) * 0.05;
    if (g.grow > now.grow[id]) move(now.grow, id, 1, i === 1 ? (n.level ? 0.12 + 0.22 * n.up.kids.indexOf(n) : 0) : deep, i === 1 ? 1.0 : 0.45, EASE.sprout); else if (g.grow < now.grow[id]) move(now.grow, id, 0, high, 0.4);
    move(now.open, id, g.open, g.open ? deep + 0.3 : 0, g.open ? 0.8 : 0.3); if (!over.has(id)) move(now.word, id, g.word, g.word ? (i === 1 && n.level ? 0.75 + 0.22 * n.up.kids.indexOf(n) : deep + 0.3) : 0, 0.3);
    move(now.lamp, id, g.lamp, g.lamp && !now.lamp[id] ? 0.9 : 0, 0.45); if (g.lamp) now.run[id] = 1; now.loose[id] = 0;
  }
  /* A twig that has lost leaves in step 4 gets new ones, and the leaves that still fly there disappear soon. */
  for (const t of tufts) for (const l of t.leaves) if (l.off && (to[t.id].open || now.open[t.id] < 0.01)) { l.off = false; l.born = clock; }
  for (const f of flying) f.age = Math.max(f.age, 2.6);
}

/* Step 2: the calls in the order in which the function makes them. A call lights a point at the end of its branch, and the light runs back
   down to the fork when the call returns. */
function growAll() {
  now.lamp[0] = Math.max(now.lamp[0], 0.01); move(now.lamp, 0, 1, 0, 0.2); move(now.grow, 0, 1, 0, 0.3); now.run[0] = 1; for (const t of tufts) for (const l of t.leaves) l.off = false;
  for (const { n, from, grow, back, home } of Timetable.calls) {
    const id = n.id; if (now.grow[id] < 0.99) { move(now.grow, id, 1, from, grow * 1.12, EASE.sprout); now.run[id] = 1; } else { now.run[id] = 0; move(now.run, id, 1, from, grow, EASE.both); }
    move(now.lamp, id, 1, from, 0.1); move(now.lamp, id, 0, back + home * 0.45, home * 0.6, EASE.in); move(now.run, id, 0, back, home, EASE.both);
    move(now.word, id, shown(2, n) ? 1 : 0, from + grow * 0.7, 0.3); if (n.sum === 0) move(now.open, id, 1, from + grow * 0.75, 1.5);
  }
  move(now.run, 0, 0, Timetable.end + 0.1, 0.9); move(now.lamp, 0, 0, Timetable.end + 0.45, 0.6);
}

/* Step 4: the calls whose sum is already known, in the order of the calls. Their leaves blow away, and the branches go back into their buds. */
function shrink() {
  let t = 0.35; for (const r of Calls.looks) {
    const mine = Calls.list.filter((n) => n === r || n.root === r), deep = Math.max(...mine.map((n) => n.level)); 
    for (const n of mine) { const wait = t + 0.28 + (deep - n.level) * 0.13; move(now.word, n.id, 0, t, 0.25); move(now.grow, n.id, 0, wait, n === r ? 0.62 : 0.42, EASE.both); if (n.sum === 0) move(now.loose, n.id, 1, t, 0.5, EASE.even); }
    const known = Calls.first[r.sum]; move(now.hot, known.id, 0.9, t, 0.18); move(now.hot, known.id, 0, t + 0.3, 0.6); move(now.hot, r.id, 0.9, t, 0.18); move(now.hot, r.id, 0, t + 0.45, 0.5); t += 0.40;
  }
  airUntil = clock + t + 6;
}

/* -------------------------------------------------------------------- pose */
let slimNow = -1, REST = Shape.rest(0, 1); const pose = Calls.list.map(() => ({ P: [0, 0, 0, 0].map(() => [0, 0, 0]), len: 0, r0: 0, r1: 0, bud: 0, budL: 0.1, turn: [0, 0, 0] })), sway = Calls.list.map(() => ({ x: 0, z: 0, vx: 0, vz: 0 })), rows = new Float32Array(MANY * 36), YOUNG = { 8: 5.2, 7: 2.3, 4: 1.9, 3: 1.6 }, FAT = Calls.list.map((n) => THICK * Math.sqrt(n.size)), seeds = (() => { const r = random(5); return Calls.list.map(() => r()); })();
const share = floats(), DIM = () => (G.dark ? 0.62 : 0.66);
const calmSway = () => { for (const s of sway) s.x = s.z = s.vx = s.vz = 0; gust.v = [0, 0]; gust.p = null; };
/* The thickness: the cross section of a branch is as large as the number of calls that it carries. In the first two steps the branches that
   already stand have nearly the size that they get later, otherwise the picture would begin with a straw. */
function thickness() {
  for (let i = MANY - 1; i >= 0; i--) { const n = Calls.list[i], g = now.grow[i]; let s = Math.min(1, g * 1.6) * (0.25 + 0.75 * g); for (const k of n.kids) s += share[k.id]; share[i] = n.level < 2 && g > 0 ? Math.max(s, YOUNG[n.sum] * one.young * Math.min(1, 0.25 + g)) : s; }
}
const budLength = (n, slim, young, seen = 0) => (0.112 + 0.018 * (n.first ? 1 : 0)) * mix(1 + 0.85 * seen, 2.2, slim) * (1 + 0.30 * young), CLOSED = 0.30;
function posing() {
  if (slimNow !== one.slim) { REST = Shape.rest(one.slim, small() ? 0 : 1, REST); slimNow = one.slim; } thickness();
  for (const n of Calls.list) {
    const i = n.id, q = REST[i], o = pose[i], up = n.up && pose[n.up.id], g = now.grow[i], s = sway[i], w0 = up ? up.turn : [0, 0, 0], w1 = [w0[0] + s.z, 0, w0[2] - s.x]; o.turn = w1;
    const from = up ? q.at * Math.min(1, up.len / REST[n.up.id].L) : 0, J = up ? V.bezier(up.P, from) : q.P[0], close = up && !(n.first || (n !== n.root && n.coin === 1)) ? CLOSED * (1 - smooth(0, 0.7, g)) : 0, pT = close ? V.slope(REST[n.up.id].P, from) : null; // while the branch below still grows, the bud rides on its tip
    const arm = (k, f) => { let v = V.add(q.P[k], q.P[0], -1); if (close) v = V.mix(v, V.scale(pT, Math.hypot(...v)), close); return V.add(J, V.turn(v, [w0[0] + s.z * f, 0, w0[2] - s.x * f])); }; o.P[0] = J; o.P[1] = arm(1, 0.3); o.P[2] = arm(2, 0.75); o.P[3] = arm(3, 1);
    const r = THICK * one.thick * Math.sqrt(Math.max(share[i], 0.001)), upR = up ? up.r1 : 0, first = n.first || (n !== n.root && n.coin === 1), ready = up ? smooth(0.80, 1, now.grow[n.up.id]) : 1, off = first ? upR * 0.72 + o.budL * 0.10 : upR * 1.22 + o.budL * 0.16;
    o.len = up ? mix(off, q.L, g) : q.L; o.budL = budLength(n, one.slim, one.young, one.seen); const kids = n.kids.length > 0;
    o.bud = ready * (kids ? 1 - smooth(0.82, 1, g) : 1 - smooth(0, 0.35, now.open[i]) * 0.9); o.r0 = Math.max(r * 1.03, g < 0.02 ? 0.001 : 0.006 * ready); const next = n.kids[0], rn = next ? THICK * one.thick * Math.sqrt(Math.max(share[next.id], 0.001)) : 0; o.r1 = Math.max(r * mix(0.42, kids ? 0.44 : 0.26, g), next && now.grow[next.id] > 0.01 ? rn * 1.03 : 0);
    if (up && now.grow[n.up.id] < 0.75) o.bud = 0; if (g < 0.02) o.r0 = o.r1 = Math.min(o.r1, 0.004) + 0.012 * o.bud;
    const at = i * 36, others = n.up ? n.up.kids.filter((k) => k !== n) : [], near = first ? [null, ...others] : [n.up, ...others], id = (k) => (k ? k.id : -1), lamp = now.lamp[i], melt = up ? 2.4 * Math.max(upR, ...n.up.kids.map((k) => (k === n ? 0 : pose[k.id].r0))) + 3 * o.r0 : 0, low = Math.max(0, ...n.kids.map((k) => (1 - REST[k.id].at) * q.L + 4 * pose[k.id].r0 + 2 * o.r1));
    rows.set([...o.P[0], o.r0, ...o.P[1], o.r1, ...o.P[2], o.len, ...o.P[3], o.bud, up && g < 0.02 && o.bud < 0.02 ? 0 : q.L, 1 / (4 * Math.PI * FAT[i]), seeds[i], o.budL, now.hot[i], now.dim[i] * DIM(), now.run[i] * o.len, lamp, id(near[0]), id(near[1]), id(near[2]), Math.round(melt * 1000) + Math.min(0.49, low / 2), ...[0, 1, 2].map((k) => (n.kids[k] ? n.kids[k].id : -1)), q.at, ...(n.up ? [now.hot[n.up.id], now.dim[n.up.id] * DIM()] : [now.hot[i], now.dim[i] * DIM()]), 0, 0], at);
  }
}

/* -------------------------------------------------------------------- wind */
/* Each branch is a spring that the wind bends: a thin one a lot and quickly, a thick one hardly. The pointer makes a gust where it moves. */
const gust = { p: null, v: [0, 0], x: 0, y: 0, t: 0 };
function blow(dt) {
  const target = clock < airUntil && !G.calm ? 1 : 0; wind += (target - wind) * (1 - Math.exp(-dt / (target ? 0.8 : 1.6))); if (!target && wind < 0.02) wind = 0;
  const fade = Math.exp(-dt / 0.45); gust.v[0] *= fade; gust.v[1] *= fade; if (Math.hypot(...gust.v) < 0.01) gust.v = [0, 0];
  drift += dt * wind; let still = wind === 0 && !gust.v[0] && !gust.v[1];
  for (const n of Calls.list) {
    const s = sway[n.id], p = pose[n.id].P[3], thin = 1 / Math.sqrt(Math.max(n.size, 1)), wave = 0.45 + 0.35 * Math.sin(drift * 0.9 - p[0] * 0.7) + 0.35 * Math.sin(drift * 2.3 - p[0] * 1.3 + p[1]) ; let fx = wind * wave * 0.55, fz = wind * 0.25 * Math.sin(drift * 1.7 + p[1] * 2 + p[0]);
    const d = (p[0] - gust.x) ** 2 + (p[1] - gust.y) ** 2, near = Math.exp(-d / 0.9); fx += gust.v[0] * near; fz += gust.v[1] * near * -0.35;
    const soft = 0.004 + 0.052 * thin ** 1.6, w = 3.0 + 9 * thin, tx = clamp(fx, -4, 4) * soft, tz = clamp(fz, -3, 3) * soft; for (let k = 0; k < 2; k++) { const h = dt / 2; s.vx += (-w * w * (s.x - tx) - 0.42 * w * s.vx) * h; s.vz += (-w * w * (s.z - tz) - 0.42 * w * s.vz) * h; s.x += s.vx * h; s.z += s.vz * h; }
    if (Math.abs(s.x) + Math.abs(s.z) > 2e-4 || Math.abs(s.vx) + Math.abs(s.vz) > 2e-3) still = false; else if (!wind) s.x = s.z = s.vx = s.vz = 0;
  }
  return !still;
}

/* ------------------------------------------------------------------ leaves */
const tufts = Calls.leaves.map((n, j) => {
  const r = random(n.three ? 77 : 100 + j * 13), many = n.three ? 12 : 10 + Math.floor(r() * 2.99), leaves = [];
  for (let i = 0; i < many; i++) { const t = i / (many - 1); leaves.push({ t: 0.20 + 0.80 * t ** 0.90, az: i * 2.39996 + (r() - 0.5) * 0.7 + (n.root && n.root.coin === 4 ? 2 : 0), pitch: mix(1.32, 0.42, t) + (r() - 0.5) * 0.35, L: mix(0.43, 0.30, t) * (0.86 + 0.28 * r()), phase: r(), hue: r(), bend: 0.25 + 0.45 * r(), roll: (r() - 0.5) * 0.9, tilt: [(r() - 0.4) * 0.9, r() < 0.16 ? 0.7 : (r() - 0.6) * 0.6], when: 0.5 * (1 - t), order: r(), deep: 0.45 + 0.55 * t, off: false, born: -9 }); }
  return { id: n.id, n, leaves };
});
/* Where a leaf is and how it lies: on the curve P of its twig, k = how far it's open. Its upper side looks for the light, so we see it shine through. */
function leafAt(l, P, k, slim, back, grown = 1) {
  const t = Math.min(l.t, 0.985) * grown, p = V.bezier(P, t), T = V.slope(P, t), B = V.unit(V.cross(T, [0, 0, 1])), A = V.cross(B, T), pitch = mix(0.10, l.pitch, k), side = V.add(V.scale(A, Math.cos(l.az)), B, Math.sin(l.az)); let d = V.add(V.scale(T, Math.cos(pitch)), side, Math.sin(pitch)); d = V.unit([d[0], d[1] - 0.30 * k, d[2]]);
  let up = V.add(V.add(V.scale(SUN, 0.75), side, l.tilt[0]), back, -0.55 + l.tilt[1]); up[1] += 0.25; up = V.unit(V.add(up, d, -V.dot(up, d))); return { p, d, up: V.spin(up, d, l.roll), size: l.L * mix(0.18, 1, k) * mix(1, 1.42, slim) };
}
let flying = []; const leafData = new Float32Array(260 * 20); let leafMany = 0;
function foliage(dt) {
  const list = [], b = [Math.sin(yaw.x), 0, Math.cos(yaw.x)];
  for (const { id, leaves } of tufts) {
    const o = pose[id], open = now.open[id]; if (open < 0.004) continue; const s = sway[id], shake = Math.min(1, wind * 0.32 + Math.hypot(s.vx, s.vz) * 1.6 + Math.hypot(...gust.v) * 0.10 * Math.exp(-((o.P[3][0] - gust.x) ** 2 + (o.P[3][1] - gust.y) ** 2)));
    for (const l of leaves) {
      const k = smooth(l.when, l.when + 0.5, open) * smooth(0, 0.9, clock - l.born); if (l.off || k < 0.01) continue; const { p, d, up, size } = leafAt(l, o.P, k, one.slim, b, Math.min(1, o.len / REST[id].L));
      if (now.loose[id] > l.order * 0.92 + 0.02) { l.off = true; flying.push({ p, v: [0.4, 0.3, 0], d, n: up, L: size, phase: l.phase, hue: l.hue, bend: l.bend, age: 0, w: V.unit([l.roll, l.phase - 0.5, l.hue - 0.5]), spin: 3 + 5 * l.phase, fall: 0.25 + 0.5 * l.hue }); continue; }
      list.push([...p, size, ...d, k, ...up, 1, l.phase, shake, now.hot[id], now.dim[id] * DIM(), l.hue, l.bend, l.deep, 0]);
    }
  }
  for (const f of flying) {
    f.age += dt; const a = f.age, u = [2.5 + 0.9 * Math.sin(clock * 1.7 + f.p[1] * 1.1), 0.35 - f.fall * smooth(0.1, 1.2, a) + 0.7 * Math.sin(clock * 2.6 + f.p[0] * 1.6 + f.phase * 4), -0.5 + 0.7 * Math.sin(clock * 2.1 + f.phase * 9)]; for (let i = 0; i < 3; i++) { f.v[i] += (u[i] - f.v[i]) * (1 - Math.exp(-dt * 2.2)); f.p[i] += f.v[i] * dt; }
    const turn = f.spin * dt * smooth(0, 0.4, a); f.d = V.unit(V.spin(f.d, f.w, turn)); f.n = V.spin(f.n, f.w, turn); f.n = V.unit(V.add(f.n, f.d, -V.dot(f.n, f.d))); list.push([...f.p, f.L, ...f.d, 1, ...f.n, 1 - smooth(2.3, 3.4, a), f.phase, 0.5, 0, 0, f.hue, f.bend, 0.9, 0]);
  }
  flying = flying.filter((f) => f.age < 3.4); list.sort((p, q) => (p[0] * b[0] + p[2] * b[2]) - (q[0] * b[0] + q[2] * b[2])); leafMany = Math.min(list.length, 260); for (let i = 0; i < leafMany; i++) leafData.set(list[i], i * 20);
  return flying.length > 0;
}

/* ------------------------------------------------------------------ camera */
const eye = { M: new Float32Array(16), view: [0, 0, 0, 0], yaw: [0, 1], at: [0, 0, 0] };
function camera(c, angle, o = eye) {
  const [x, y, half, D, h] = c, wide = (half * G.W) / G.H, s = Math.sin(angle), k = Math.cos(angle), cx = x, cy = y - h, n = 0.5, f = 60, A = D / wide, B = D / half, z = (f + n) / (f - n), zz = (-2 * f * n) / (f - n);
  /* depth = D - s·px - k·pz */
  o.M.set([A * k + (cx / wide) * s, (cy / half) * s, -z * s, -s, 0, B, 0, 0, -A * s + (cx / wide) * k, (cy / half) * k, -z * k, -k, (-cx / wide) * D, -B * h - (cy / half) * D, z * D + zz, D]);
  o.view = [wide / D, half / D, cx / D, cy / D]; o.yaw = [s, k]; o.at = [D * s, h, D * k]; o.D = D; return o;
}
const onScreen = (p, o = eye) => { const M = o.M, w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15]; return [((M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12]) / w * 0.5 + 0.5) * G.W, (0.5 - (M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13]) / w * 0.5) * G.H, w]; };
const AZ = 1.12, EL = 0.68, SUN = [Math.sin(AZ) * Math.cos(EL), Math.sin(EL), -Math.cos(AZ) * Math.cos(EL)], sunX = V.unit(V.cross([0, 1, 0], SUN)), sunY = V.cross(SUN, sunX), sunM = new Float32Array(16); let sunWide = 1;
/* The shadow map covers exactly the tree of this moment. */
function sunView() {
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9; const see = (p, r) => { const x = V.dot(p, sunX), y = V.dot(p, sunY); a = Math.min(a, x - r); b = Math.max(b, x + r); c = Math.min(c, y - r); d = Math.max(d, y + r); }; see([0, -0.1, 0], 0.3);
  for (const n of Calls.list) if (now.grow[n.id] > 0.01) see(pose[n.id].P[3], n.sum === 0 ? 0.2 + 0.35 * now.open[n.id] : 0.2); for (const f of flying) if (f.age < 1.6) see(f.p, 0.3);
  const S = Math.max(b - a, d - c) / 2 + 0.05, x = (a + b) / 2, y = (c + d) / 2, deep = 9; sunWide = 1 / (2 * S);
  sunM.set([sunX[0] / S, sunY[0] / S, -SUN[0] / deep, 0, sunX[1] / S, sunY[1] / S, -SUN[1] / deep, 0, sunX[2] / S, sunY[2] / S, -SUN[2] / deep, 0, -x / S, -y / S, 0.25, 1]);
}

/* ----------------------------------------------------------------- numbers */
/* The numbers get their places once for each step, for the picture without wind. alone: only the trunk is left, and they stand beside it in one column. */
let known = new Map();
function numbersAt(i) {
  const kind = i === 3 ? 2 : i, key = `${G.W}x${G.H}|${kind}`; if (known.has(key)) return known.get(key);
  const slim = kind === 5 ? 1 : 0, alone = kind > 3, S = Shape.rest(slim, small() ? 0 : 1), o = camera(view(kind), VIEWS[kind].yaw, { M: new Float32Array(16) }), k = G.H / 2 / view(kind)[2], there = Calls.list.filter((n) => inStep(kind, n)), dots = [], round = [], items = [];
  const big = small() ? 15 : 18, fat = (n) => THICK * k * (alone ? (slim ? 1.32 : 1) * Math.sqrt(n.sum + 1) : Math.sqrt(kind < 2 ? YOUNG[n.sum] : n.size));
  for (const n of there) { for (let t = 0; t <= 14; t++) { const q = onScreen(V.bezier(S[n.id].P, t / 14), o); dots.push([q[0], q[1], fat(n)]); } if (n.sum === 0) { for (const l of tufts.find((t) => t.id === n.id).leaves) { const f = leafAt(l, S[n.id].P, 1, slim, [0, 0, 1]); for (const [t, r] of [[0.34, 0.24], [0.62, 0.21], [0.92, 0.08]]) { const q = onScreen(V.add(f.p, f.d, f.size * t), o); round.push([q[0], q[1], f.size * r * k]); } } } if (kind !== 2) for (const c of n.kids) if (!there.includes(c)) { const L = budLength(c, slim, kind < 2 ? 1 : 0, +alone), d = c.first ? S[c.id].d0 : V.unit(V.mix(S[c.id].d0, V.slope(S[n.id].P, S[c.id].at), CLOSED)); for (const t of [0.15, 0.45, 0.75, 1]) { const q = onScreen(V.add(S[c.id].P[0], d, fat(n) / k + L * (t + 0.1)), o); round.push([q[0], q[1], 0.20 * L * k]); } } }
  for (const n of there) {
    if (!shown(i, n)) continue; const q = onScreen(S[n.id].P[3], o), a = onScreen(V.bezier(S[n.id].P, 0.9), o), left = n.root && n.root.coin === 4; let wish = alone ? -0.30 : n.first ? -0.35 : left ? Math.PI + 0.75 : -0.75; if (n.sum === 0 && n.first) wish = 0; else if (n.sum === 0) wish = Math.atan2(a[1] - q[1], q[0] - a[0]);
    const size = kind === 0 ? big + 9 : kind === 1 ? big + 5 : kind === 5 ? big + (small() ? 1 : 4) : n.first || n.sum >= 4 ? big : small() ? 13.5 : 16; items.push({ id: n.id, s: n.sum, x: q[0], y: q[1], r: n.sum === 0 ? (slim ? 0.44 : 0.27) * k : alone ? (slim ? 0.15 : 0.20) * k : fat(n), size, wish });
  }
  const at = placeNumbers(items, dots, round, G.W, G.H), list = items.map((it, j) => ({ id: it.id, x: at[j][0], y: at[j][1], size: it.size })); known.set(key, list); return list;
}
/* A number goes along with its fork in the wind. In the picture at rest it stands exactly on the pixels, so that it's as sharp as the text of the page. */
function numbers() {
  const list = [], weight = 640, exact = (x, off) => (still > 0 ? Math.round((x - off) * G.dpr) / G.dpr + off : x);
  for (const n of Calls.list) {
    const i = n.id, a = now.word[i], s = String(n.sum); if (a < 0.01) continue; const p = onScreen(REST[i].P[3]), q = onScreen(pose[i].P[3]), hot = now.hot[i], c = G.c.ink, size = Math.round(now.size[i] * 4) / 4 * (1 + 0.12 * hot), cell = Type.get(s, { size, weight });
    list.push({ s, x: exact(mix(p[0], q[0], 0.85) + now.ox[i], cell.w / 2), y: exact(mix(p[1], q[1], 0.85) + now.oy[i], cell.middle), size, weight, color: hot > 0 ? V.mix(c, G.dark ? [0.45, 0.93, 1] : G.c.done, hot) : c, alpha: a * (1 - 0.68 * now.dim[i]), halo: 0.75 });
  }
  Type.put(list);
}

/* -------------------------------------------------------------------- look */
const LOOK = {
  dark: { sunC: [1.35, 1.85, 2.55], skyE: [0.050, 0.095, 0.170], snowE: [0.055, 0.095, 0.150], fillE: [0.105, 0.160, 0.235], glowE: [0.13, 0.24, 0.40], low: [0.012, 0.030, 0.062], high: [0.0024, 0.0048, 0.0116], glow1: [0.042, 0.100, 0.195], glow2: [0.105, 0.225, 0.390], glowP: [16, 90], glowK: [0.72, 0.62], fog: [0.026, 0.062, 0.122], ridge: [0.0055, 0.0140, 0.0320], hills: [0.30, 0.86], sheen: 1.1, snowC: [0.116, 0.148, 0.174], snowS: [1.35, 1.85, 2.55], ambient: [0.085, 0.175, 0.335], shade: [0.42, 0.20, 0.55], white: [0.80, 0.86, 0.92], ink: [0.020, 0.032, 0.055], twig: [0.130, 0.205, 0.290], bud: [0.10, 0.42, 0.20], far: [0.012, 0.026, 0.052], through1: [0.045, 0.46, 0.24], through2: [0.17, 0.56, 0.10], green: [0.020, 0.105, 0.070], hot: "c1", loss: [0.92, 0.70, 0.80], bloom: 0.62, from: 0.55 },
  light: { sunC: [1.75, 1.76, 1.77], skyE: [0.36, 0.46, 0.60], snowE: [0.44, 0.52, 0.62], fillE: [0.22, 0.24, 0.27], glowE: [0.55, 0.60, 0.64], low: [0.55, 0.735, 0.985], high: [0.34, 0.565, 0.93], glow1: [0.92, 0.97, 1.02], glow2: [1.06, 1.08, 1.10], glowP: [16, 80], glowK: [0.55, 0.80], fog: [0.78, 0.88, 1.0], ridge: [0.20, 0.43, 0.85], hills: [0.30, 0.66], sheen: 0.30, snowC: [0.62, 0.66, 0.70], snowS: [2.10, 1.75, 1.25], ambient: [0.27, 0.46, 0.80], shade: [0.30, 0.22, 0.75], white: [0.86, 0.89, 0.92], ink: [0.030, 0.042, 0.062], twig: [0.125, 0.195, 0.27], bud: [0.13, 0.46, 0.13], far: [0.74, 0.82, 0.90], through1: [0.035, 0.50, 0.24], through2: [0.235, 0.64, 0.085], green: [0.035, 0.25, 0.115], hot: "c1", loss: [0.84, 0.66, 0.72], bloom: 0.20, from: 1.0 },
};

/* --------------------------------------------------------------------- GPU */
let tube = null, fineTube = null, ground = null, landKey = "", landFine = false, leaf = null, spark = null, nodeTex = null, depth = null, trees = [null, null], flat = 0.5; const MAP = 1024;
function build() {
  trees = [null, null]; still = 0; landKey = ""; landFine = false; known = new Map(); const tubes = (rings, sides) => { const ring = [], index = [];
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= sides; j++) { ring.push(i / rings, j / sides); if (i < rings && j < sides) { const a = i * (sides + 1) + j, b = a + sides + 1; index.push(a, b, a + 1, a + 1, b, b + 1); } }
  return mesh({ aRing: { at: 0, data: new Float32Array(ring), size: 2 } }, new Uint16Array(index)); };
  tube = tubes(28, 12); fineTube = tubes(44, 20);
  const rowsOf = 90, cols = 110, land = [], quads = []; for (let i = 0; i <= rowsOf; i++) for (let j = 0; j <= cols; j++) { land.push(j / cols, i / rowsOf); if (i < rowsOf && j < cols) { const a = i * (cols + 1) + j, b = a + cols + 1; quads.push(a, a + 1, b, a + 1, b + 1, b); } }
  ground = mesh({ aAt: { at: 0, data: new Float32Array(land), size: 2 } }, new Uint32Array(quads));
  const grid = [], cells = []; for (let i = 0; i <= 7; i++) for (let j = 0; j <= 4; j++) { grid.push(j / 2 - 1, i / 7); if (i < 7 && j < 4) { const a = i * 5 + j; cells.push(a, a + 5, a + 1, a + 1, a + 5, a + 6); } }
  /* the leaves and the points of light: one buffer with all values of an instance */
  const packed = (data, idx, many) => { const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); let first = 0; if (data) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); first = 1; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); }
    gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < many; i++) { gl.enableVertexAttribArray(first + i); gl.vertexAttribPointer(first + i, 4, gl.FLOAT, false, many * 16, i * 16); gl.vertexAttribDivisor(first + i, 1); } gl.bindVertexArray(null); return { vao, b, count: idx ? idx.length : 0, set(d) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); } }; };
  leaf = packed(new Float32Array(grid), new Uint16Array(cells), 5); spark = packed(null, null, 2);
  const texture = (w, h, format, filter, levels = 1) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  nodeTex = texture(9, MANY, gl.RGBA32F, gl.NEAREST); depth = { tex: texture(MAP, MAP, gl.DEPTH_COMPONENT24, gl.LINEAR), fbo: gl.createFramebuffer(), w: MAP, h: MAP }; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  gl.bindFramebuffer(gl.FRAMEBUFFER, depth.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth.tex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  /* what never changes is drawn once */
  const done = (t, wide = 4) => { smaller(t); const a = gl.getExtension("EXT_texture_filter_anisotropic"); if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, wide); };
  const once = (name, w, h, fs, o) => { const t = target(name, w, h, { mips: true, wrap: true, ...o }); into(t); use(program(`bake ${name}`, FULL_VS, fs)); full(); done(t, name === "noise" ? 1 : 4); };
  once("noise", 256, 256, NOISE_FS, { format: "RGBA8" }); once("hills", 2048, 1, HILLS_FS, { format: "RGBA16F", wrap: false }); once("leaf", 256, 256, LEAF_FS, { format: "RGBA8", wrap: false }); once("snow", 1024, 1024, SNOW_FS, { format: "RGBA16F" }); { const h = new Float32Array(4); into(targets.get("snow")); gl.readPixels(512, 512, 1, 1, gl.RGBA, gl.FLOAT, h); flat = h[0]; }
  const layers = target("layers", 1024, 2048, { wrap: true }); into(layers); gl.enable(gl.BLEND); gl.blendEquationSeparate(gl.MAX, gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); use(program("bake peel", FULL_VS, PEEL_FS)); full();
  for (const [cells, shape, kind] of [[[4, 17, 0.05, 0.15], [0.0030, 0.0062, 0.46, 0], [11, 1]], [[9, 34, 0.018, 0.055], [0.0020, 0.0042, 0.44, 0], [53, 0.88]], [[22, 62, 0.006, 0.017], [0.0014, 0.0026, 0.34, 0], [97, 0.7]]]) { use(program("bake marks", FULL_VS, MARKS_FS), { uCells: cells, uShape: shape, uKind: kind }); full(); }
  gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); const bark = target("bark", 1024, 2048, { format: "RGBA8", mips: true, wrap: true }); into(bark); use(program("bake bark", FULL_VS, BARK_FS), { uT: layers }); full(); done(bark); drop(layers);
}
/* The tree is drawn with four samples for each pixel. In motion its size depends on the machine, and at rest it always has all pixels. */
function treeTarget(hold) {
  const k = hold ? 1 : Math.max(0.62, G.q), w = Math.round(G.w * k), h = Math.round(G.h * k), old = trees[+hold]; if (old && old.w === w && old.h === h) return old;
  if (old) { gl.deleteFramebuffer(old.fbo); gl.deleteRenderbuffer(old.c); gl.deleteRenderbuffer(old.d); }
  const t = (trees[+hold] = { w, h, fbo: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer(), flat: null }), n = Math.min(4, ...[gl.getInternalformatParameter(gl.RENDERBUFFER, gl.SRGB8_ALPHA8, gl.SAMPLES)[0] || 0]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.bindRenderbuffer(gl.RENDERBUFFER, t.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.SRGB8_ALPHA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, t.c);
  gl.bindRenderbuffer(gl.RENDERBUFFER, t.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.d);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error("the target of the tree isn't complete");
  t.flat = target(hold ? "tree at rest" : "tree", w, h, { format: "SRGB8_ALPHA8" }); return t;
}
const leaves = (p, values) => { use(p, values); gl.bindVertexArray(leaf.vao); gl.drawElementsInstanced(gl.TRIANGLES, leaf.count, gl.UNSIGNED_SHORT, 0, leafMany); };
/* The first nine calls are the trunk, and with fine = true they get rounder tubes. */
const branches = (p, values, fine) => { use(p, values); gl.uniform1i(p.u.uFirst, 0); if (!fine) return tube.draw(gl.TRIANGLES, MANY); fineTube.draw(gl.TRIANGLES, 9); gl.uniform1i(p.u.uFirst, 9); tube.draw(gl.TRIANGLES, MANY - 9); };

/* The points of light: where each one is, and how bright. The brightest come first. */
const lampsNow = () => Calls.list.filter((n) => now.lamp[n.id] > 0.01).map((n) => { const o = pose[n.id], u = Math.min(1, (now.run[n.id] * (o.len + o.bud * o.budL * 0.6)) / REST[n.id].L); return { n, a: now.lamp[n.id], p: V.bezier(o.P, u) }; }).sort((p, q) => q.a - p.a);
/* The part of the canvas in which there is something of the tree: [x, y, width, height] as a share of it, y from below */
function box() {
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9; const pad = (0.62 * G.H) / 2 / cam.x[2], see = (p) => { const q = onScreen(p); a = Math.min(a, q[0] - pad); b = Math.max(b, q[0] + pad); c = Math.min(c, q[1] - pad); d = Math.max(d, q[1] + pad); };
  see([0, 0, 0]); for (const n of Calls.list) see(pose[n.id].P[3]); for (const f of flying) see(f.p); a = clamp(a / G.W); b = clamp(b / G.W); c = clamp(c / G.H); d = clamp(d / G.H); return [a, 1 - d, Math.max(b - a, 0), Math.max(d - c, 0)];
}
/* When nothing moves any more, the picture is drawn STILLS times, each time shifted by a part of a pixel and with other samples of the shadow, and
   the mean of all of them is shown. So a picture at rest has no stairs and no grain, and then it costs nothing. */
const STILLS = 16; let still = 0; const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r - 0.5; };
const shifted = (M, x, y) => { const N = M.slice(); for (let i = 0; i < 16; i += 4) { N[i] += x * M[i + 3]; N[i + 1] += y * M[i + 3]; } return N; };
function render(shot) {
  const L = LOOK[G.dark ? "dark" : "light"], T = (n) => targets.get(n), nodes = { tex: nodeTex }, map = { tex: depth.tex }, hot = G.c[L.hot], night = G.dark ? 1 : 0; camera(cam.x, yaw.x); sunView(); const hold = shot >= 0, jx = hold ? halton(shot + 1, 2) * 2 / G.w : 0, jy = hold ? halton(shot + 1, 3) * 2 / G.h : 0, turn = hold ? shot * 2.399963 : 0, VP = shifted(eye.M, jx, jy);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, nodeTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 9, MANY, gl.RGBA, gl.FLOAT, rows); leaf.set(leafData.subarray(0, Math.max(leafMany, 1) * 20));
  /* the tree as the sun sees it: how far each ray gets, and what is left of it on the snow */
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); into(depth); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
  branches(program("depth", BRANCH_VS, DEPTH_FS), { uNodes: nodes, uVP: sunM, uPlain: 1 }); if (leafMany) leaves(program("depth leaf", LEAF_VS, DEPTH_LEAF_FS), { uLeaf: T("leaf"), uVP: sunM, uTime: drift }); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.DEPTH_TEST);
  const cover = target("cover", MAP, MAP, { format: "RGBA8", mips: true }); into(cover); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); branches(program("cover", BRANCH_VS, COVER_FS), { uNodes: nodes, uVP: sunM, uPlain: 1 });
  if (leafMany) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE_MINUS_DST_COLOR, gl.ONE); leaves(program("cover leaf", LEAF_VS, COVER_LEAF_FS), { uLeaf: T("leaf"), uVP: sunM, uTime: drift, uLoss: L.loss }); gl.disable(gl.BLEND); } smaller(cover);
  /* the snow, when the camera has moved, and the air */
  const sightlines = { uView: eye.view, uYaw: eye.yaw, uEye: eye.at, uPool: small() ? [0.5, 0.45, 0.60, 0.63] : [0.505, 0.40, 0.505, 0.64] }, snow = { uSnow: T("snow"), uFlat: flat, uMound: 0.085 }, key = [...cam.x, yaw.x, G.w, G.h, night].map((v) => v.toFixed(4)).join(), quiet = hold || key === landKey, land = quiet ? target("land at rest", G.w, G.h, { count: 2, depth: true, near: true }) : target("land", G.w / 2, G.h / 2, { count: 2, depth: true });
  if (!quiet || !landFine || hold) { landKey = key; landFine = quiet && !hold; into(land); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); use(program("land", SNOW_VS, LAND_FS), { ...snow, ...sightlines, uVP: shifted(eye.M, jx * 2, jy * 2), uSun: SUN, uSheen: L.sheen, uFar1: eye.D }); ground.draw(); gl.disable(gl.DEPTH_TEST); }
  const air = target("air", G.w / 3, G.h / 3); into(air); use(program("air", FULL_VS, AIR_FS), { uNoise: T("noise"), uHillT: T("hills"), ...sightlines, uGlowD: V.unit([0.27, 0.13, -1]), uGlow1: L.glow1, uGlow2: L.glow2, uGlowP: L.glowP, uGlowK: L.glowK, uLow: L.low, uHigh: L.high, uShade: L.shade, uFogC: L.fog, uRidge: L.ridge, uHills: L.hills, uTime: drift }); full();
  const k = hold ? 1 : 2, lit = target(hold ? "lit at rest" : "lit", G.w / k, G.h / k, { format: "RGBA8" }); into(lit); use(program("lit", FULL_VS, LIT_FS), { uLand: land, uCover: cover, uSun: SUN, uSunM: sunM, uTexel: MAP, uWide: sunWide, uTurn: turn, uSoft: hold ? 0.006 : 0.017 }); full();
  /* the tree, only where it is */
  const t = treeTarget(hold), lampList = lampsNow(), light = { uEye: eye.at, uSun: SUN, uSunC: L.sunC, uSkyE: L.skyE, uSnowE: L.snowE, uGlowE: L.glowE, uGlowD: V.unit([0.85, 0.25, -0.45]), uCur: G.c.cur, uHot: hot, uFar: L.far, uFillE: L.fillE, uFillD: V.unit([-0.35, 0.30, 0.90]), uSunM: sunM, uNight: night, uTurn: turn };
  const lampData = new Float32Array(40); lampList.slice(0, 10).forEach((l, i) => lampData.set([...l.p, l.a * (G.dark ? 0.9 : 0.6)], i * 4)); light.uLamp = lampData; light.uLamps = Math.min(10, lampList.length);
  const [bx, by, bw, bh] = box(), x0 = Math.floor(bx * t.w), y0 = Math.floor(by * t.h), x1 = Math.min(t.w, Math.ceil((bx + bw) * t.w) + 1), y1 = Math.min(t.h, Math.ceil((by + bh) * t.h) + 1); into(t.flat); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, t.w, t.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, y0, x1 - x0, y1 - y0); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  branches(program("branch", BRANCH_VS, BRANCH_FS), { uNodes: nodes, uShadow: map, uBark: T("bark"), uNoise: T("noise"), ...snow, uVP: VP, uPlain: 0, uWhite: L.white, uInk: L.ink, uTwig: L.twig, uBud: L.bud, uSnowL: L.snowC.map((v, i) => v * L.snowS[i]), ...light }, true);
  gl.depthMask(false); if (leafMany) leaves(program("leaves", LEAF_VS, LEAVES_FS), { uShadow: map, uLeaf: T("leaf"), uVP: VP, uTime: drift, uThrough1: L.through1, uThrough2: L.through2, uGreen: L.green, ...light }); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.flat.fbo); gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
  /* the glow: smaller and smaller, and back */
  const lv = []; for (let i = 0, src = t.flat; i < 4; i++) { const s = 4 << i, b = target(`glow${i}`, G.w / s, G.h / s); into(b); use(i ? program("down", FULL_VS, DOWN_FS) : program("first", FULL_VS, FIRST_FS), { uT: src, uPix: [1 / src.w, 1 / src.h], uFrom: L.from }); full(); lv.push(b); src = b; }
  /* the shadow in the air, along the way of the light on the screen */
  const M = eye.M, far = [0, 1, 3].map((k) => M[k] * SUN[0] + M[4 + k] * SUN[1] + M[8 + k] * SUN[2]), veil = target("veil", G.w / 6, G.h / 6, { format: "R8" }), soft = target("veil2", G.w / 6, G.h / 6, { format: "R8" }); into(veil); use(program("veil", FULL_VS, VEIL_FS), { uT: lv[0], uLight: [far[0] / far[2] / 2 + 0.5, far[1] / far[2] / 2 + 0.5], uAspect: [G.W / G.H, 1], uReach: 0.80 }); full();
  into(soft); use(program("blur", FULL_VS, BLUR_FS), { uT: veil, uStep: [0.8 / veil.w, 0] }); full(); into(veil); use(program("blur", FULL_VS, BLUR_FS), { uT: soft, uStep: [0, 0.8 / veil.h] }); full();
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = 3; i > 0; i--) { into(lv[i - 1]); use(program("up", FULL_VS, UP_FS), { uT: lv[i], uPix: [1 / lv[i].w, 1 / lv[i].h], uGain: 0.85 }); full(); } gl.disable(gl.BLEND);
  const all = hold ? target("all", G.w, G.h) : null; into(all); if (shot > 0) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (shot + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); } use(program("picture", FULL_VS, PICTURE_FS), { uAir: air, uLand: { tex: land.all[1] }, uLit: lit, uTree: t.flat, uVeil: veil, uBloom: lv[0], ...sightlines, uSnowS: L.snowS, uSnowC: L.snowC, uAmbient: L.ambient, uShade: L.shade, uFogC: L.fog, uPage: G.c.page, uSize: [G.W, G.H], uDim: G.dark ? [0.25, 0.32, 0.45] : [0.62, 0.76, 0.92], uRim: small() ? 20 : 36, uBloomK: L.bloom }); full(); gl.disable(gl.BLEND);
  onTop(all, night);
}
/* What isn't part of the scene and always stays sharp: the points of light and the numbers. all: the collected picture, if there is one */
function onTop(all, night = G.dark ? 1 : 0) {
  into(null); if (all) { use(program("copy", FULL_VS, COPY_FS), { uT: all }); full(); }
  const lampList = lampsNow();
  if (lampList.length) { const d = [], zoom = G.H / 2 / cam.x[2]; for (const l of lampList) { const q = onScreen(l.p), r = clamp(zoom * 0.22, 15, 30); d.push(q[0], q[1], r, 0, l.a, 9, 0, 0); } spark.set(new Float32Array(d)); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); use(program("spark", SPARK_VS, SPARK_FS), { uSize: [G.W, G.H], uCur: G.c.cur, uNight: night }); gl.bindVertexArray(spark.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lampList.length); gl.disable(gl.BLEND); }
  numbers();
}

Scene({
  build,
  step(i, instant) { still = 0; go(i, instant); },
  theme() { still = 0; },
  draw(dt) {
    let on = play(dt); on = cam.go(dt) || on; on = yaw.go(dt) || on; on = blow(dt) || on; if (clock < airUntil && !G.calm) on = true; posing(); on = foliage(dt) || on; if (on) still = 0; else if (++still > STILLS) { onTop(targets.get("all")); return false; }
    render(still - 1); return still < STILLS;
  },
  pointer(p) {
    if (G.calm) return; const [x, y, half] = cam.x, k = G.H / 2 / half, wx = x + (p.x - G.W / 2) / k, wy = y - (p.y - G.H / 2) / k, t = performance.now() / 1000;
    if (gust.p && p.on) { const h = Math.max(0.008, t - gust.t); if (h < 0.25) { const f = 0.35; gust.v[0] += clamp((wx - gust.p[0]) / h, -9, 9) * f * 0.5; gust.v[1] += clamp((wy - gust.p[1]) / h, -9, 9) * f * 0.5; gust.v = gust.v.map((v) => clamp(v, -5, 5)); } } gust.p = p.on ? [wx, wy] : null; gust.x = wx; gust.y = wy; gust.t = t;
  },
  size() {
    /* the base also calls this when only G.q changes, and then the camera and the numbers must go on */
    const now1 = `${G.W}x${G.H}x${G.dpr}`; if (now1 === shape) return; shape = now1; still = 0; slimNow = -1; cam.set(view(step)); const list = numbersAt(step); for (const p of list) { now.ox[p.id] = p.x; now.oy[p.id] = p.y; now.size[p.id] = p.size; } for (const n of Calls.list) if (!shown(step, n)) now.word[n.id] = 0; },
});
