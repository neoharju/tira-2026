/* Kruskal's algorithm as a landscape: the sea falls, and the ridges come out of the water in the order of their weights. This file holds the
   state (the level of the sea, the components and their colours, what is still wet) and draws the picture with land.js and sea.js. */
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "./land.js" + VERSION, "./sea.js" + VERSION);
"use strict";
const SEA = [[0], [1.35], [2.1, 2.55], [4.4], [5.4], [7.4], [7.4]], HUE = ["c0", "c1", "c2", "c3", "c6"], LAST = SEA.length - 1;
const AIR = 0.4;                 // a lake stays behind this far under the crest that closed it, also when the sea falls further
const LAKES = [{ edge: 1, nodes: [0, 1, 2] }, { edge: 4, nodes: [1, 2, 4, 3] }];
const BINS = 256, height = (i) => (i / (BINS - 1)) * 10 - 9;

let L = null, key = "", level = 0, speed = 0, plan = [], way = null, goal = null, step = 0;
let time = 40, busy = 14, flow = 0, coastKey = "", wetTex = null, digits = null, lace = null;
let drag = false, was = false, hover = false; const grab = spring(0, { half: 0.09 }), end = spring(0, { half: 0.22 }); let shine = 0;
const wetness = new Float32Array(BINS), land = [0, 1, 2, 3, 4].map((i) => ({ from: i, to: i, at: [0, 0], r: 999, light: 0 })), rings = LAKES.map(() => 99), tone = EDGES.map(() => spring(0, { half: 0.07 }));

/* ------------------------------------------------------- the algorithm */
/* The components at a level: union by size, and the first one wins if both are of the same size. */
function parts(s) {
  const root = [0, 1, 2, 3, 4], size = [1, 1, 1, 1, 1], find = (x) => { while (root[x] !== x) x = root[x]; return x; };
  for (const e of [...EDGES].sort((a, b) => a.depth - b.depth)) { if (e.depth >= s) break; let a = find(e.a), b = find(e.b); if (a === b) continue; if (size[a] < size[b]) [a, b] = [b, a]; root[b] = a; size[a] += size[b]; }
  return root.map((_, i) => find(i));
}
let owner = parts(0);
/* Everything at once in its final state */
function settle() {
  owner = parts(level); land.forEach((n, i) => { n.from = n.to = owner[i]; n.r = 999; n.light = 0; }); rings.fill(99);
  for (let i = 0; i < BINS; i++) wetness[i] = height(i) < -level ? 1 : 0; end.set(step === LAST ? 1 : 0); shine = step === LAST ? 9 : 0; EDGES.forEach((e, j) => tone[j].set(bright(e) ? 1 : 0));
}
/* The level has passed one or more crests: the new colours start to run from there, and a closed ring gets a light that runs around its lake. */
function cross(from, to) {
  if (from === to) return; const down = to > from, met = L.edges.filter((e) => e.depth >= Math.min(from, to) && e.depth < Math.max(from, to)).sort((a, b) => (a.depth - b.depth) * (down ? 1 : -1));
  for (const e of met) {
    const now = parts(e.depth + (down ? 1e-6 : -1e-6)); land.forEach((n, i) => { if (now[i] !== owner[i]) { n.from = n.to; n.to = now[i]; n.at = e.mid; n.r = 0; n.light = 1; } }); owner = now;
    LAKES.forEach((l, i) => { if (L.edges[l.edge] === e) rings[i] = down ? 0 : 99; });
  }
}
/* The sea moves from the place and the speed that it has now to a new level, without a jerk. */
function sail(to) {
  const x = level, d = to - x, T = 1.7 + 0.34 * Math.abs(d), v = speed * T; let t = 0;
  way = (dt) => { t = Math.min(1, t + dt / T); const s = t * t * t; speed = (v + 3 * (10 * d - 6 * v) * t * t + 4 * (8 * v - 15 * d) * s + 5 * (6 * d - 3 * v) * s * t) / T; return x + v * t + (10 * d - 6 * v) * s + (8 * v - 15 * d) * s * t + (6 * d - 3 * v) * s * t * t; };
  way.done = () => t >= 1;
}

/* ----------------------------------------------------------- resources */
const shapeKey = (l) => [l.tall, l.w, Math.round(l.h), G.w, G.h].join();
function make() { L = place(); key = shapeKey(L); coastKey = ""; carve(L); paint(L); look(L); L.flat = L.nodes.flatMap((n) => [...n.at, n.r, n.top]); L.mids = L.edges.flatMap((e) => [...L.to(...e.mid, -e.depth), 0, 0]); }   // mids: the numbers of the edges on the screen
function build() {
  make(); lace = target("lace", 512, 512, { format: "RGBA8", mips: true, wrap: true }); into(lace); use(program("lace", FULL_VS, LACE)); full(); smaller(lace);
  wetTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, wetTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, BINS, 1); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  digits = letters(); settle(); soak();
}
const soak = () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, wetTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BINS, 1, gl.RED, gl.FLOAT, wetness); };
/* The distance to the outline of each number */
function letters() {
  const c = new OffscreenCanvas(1280, 256), x = c.getContext("2d"); x.font = "700 196px Geist, system-ui, sans-serif"; x.textAlign = "center"; x.fillStyle = "#fff"; for (let i = 0; i < 5; i++) x.fillText(String(i), i * 256 + 128, 198);
  const ink = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ink); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  const p = pair("ink", 1280, 256, { format: "RG16F", near: true }), f = target("digits", 1280, 256, { format: "R16F" }); into(p.a); use(program("ink", FULL_VS, INK), { uT: { tex: ink } }); full();
  for (const s of [64, 32, 16, 8, 4, 2, 1]) { into(p.b); use(program("jump", FULL_VS, JUMP), { uT: p.a, uStep: s }); full(); p.swap(); }
  into(f); use(program("field", FULL_VS, FIELD), { uT: p.a, uInk: { tex: ink } }); full(); [p.a, p.b].forEach(drop); gl.deleteTexture(ink); return f;
}

/* ------------------------------------------------- the parts of a frame */
function waves() {
  const t = target("waves", 256, 256, { mips: true, wrap: true }), c = target("caustic", 320, 320, { format: "R16F", mips: true, wrap: true }); if (t.time === time) return [t, c]; t.time = time;
  const W = []; for (const w of WAVES) W.push(w.m, w.n, (w.phase - w.speed * time) % 6.2831853, w.amp); gl.disable(gl.BLEND); into(t); use(program("wave", FULL_VS, WAVE), { uW: W }); full(); smaller(t);
  into(c); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(program("caustic", CAUSTIC_VS, CAUSTIC_FS), { uT: t }); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * 181, 180); gl.disable(gl.BLEND); smaller(c); return [t, c];
}
const levels = () => [level, Math.min(level, EDGES[1].depth + AIR), Math.min(level, EDGES[4].depth + AIR), 0];
function coast() {
  const w = L.ext[0] * 0.5, h = L.ext[1] * 0.5, soft = target("coast", w, h), four = (f) => land.flatMap(f);
  const ring = LAKES.flatMap((l, i) => { const t = rings[i], c = [0, 1].map((a) => l.nodes.reduce((s, n) => s + L.nodes[n].at[a], 0) / l.nodes.length), m = L.edges[l.edge].mid; return [...c, Math.atan2(m[1] - c[1], m[0] - c[0]) / 6.2831853 + 2 + t / 2.1, smooth(0, 0.25, t) * smooth(3.4, 2.3, t)]; });
  const k = [level, ...land.flatMap((n) => [n.from, n.to, n.r, n.light]), ...ring, G.dark].join(); if (k === coastKey) return soft; coastKey = k;
  const p = pair("way", w, h, { format: "RG16F", near: true }), c = target("coastA", w, h);
  into(p.a); use(program("seed", FULL_VS, SEED), { uH: L.low, uWho: L.who, uPx: [1 / p.a.w, 1 / p.a.h], uLevel: levels() }); full();
  for (const s of [16, 8, 4, 2, 1]) { into(p.b); use(program("jump", FULL_VS, JUMP), { uT: p.a, uStep: s }); full(); p.swap(); }
  into(c); use(program("coast", FULL_VS, COAST), { uT: p.a, uH: L.low, uWho: L.who, uOrg: L.org, uExt: L.ext, uLevel: levels(), uFrom: four((n) => [...G.c[HUE[n.from]], 1]), uTo: four((n) => [...G.c[HUE[n.to]], 1]), uRun: four((n) => [...n.at, n.r, n.light]), uRing: ring }); full();
  into(soft); use(program("soft", FULL_VS, SOFT), { uT: c }); full(); return soft;
}

const LOOKS = () => (G.dark
  ? { uDay: 0, uAbs: [1.50, 0.44, 0.31], uVeil: [0.0024, 0.0090, 0.0240], uMoon: [0.42, 0.66, 0.84], uGlint: 1.6, uSkyLow: [0.05, 0.10, 0.17], uSkyHigh: [0.010, 0.026, 0.056], uFoam: [0.16, 0.42, 0.62], uMilk: [0.020, 0.110, 0.170], uCaus: 0.22, uGlow: 1 }
  : { uDay: 1, uAbs: [1.50, 0.34, 0.24], uVeil: [0.000, 0.118, 0.232], uMoon: [0.90, 1.05, 1.16], uGlint: 2.4, uSkyLow: [0.40, 0.74, 0.94], uSkyHigh: [0.08, 0.40, 0.74], uFoam: [0.94, 0.98, 1.00], uMilk: [0.42, 0.80, 0.88], uCaus: 0.50, uGlow: 1 });

/* Is the crest of a ridge brighter than its number? In the day that's so as soon as it's shallow, and in the night when the snow on it has dried. */
const bright = (e) => (G.dark ? (step !== LAST || TREE.includes(EDGES.indexOf(e))) && e.depth < level - 0.1 && wetness[Math.round(((9 - e.depth) / 10) * (BINS - 1))] < 0.45 : e.depth - level < (L.tall ? (e.w === 7 ? 1.2 : 2.2) : 3.1));
/* The state moves on by dt, and the answer is whether anything still moves. */
function live(dt) {
  let on = false; const old = level;
  if (goal !== null) { const d = goal - level; level += d * (1 - Math.exp(-dt * 10)); speed = (level - old) / Math.max(dt, 1e-3); if (Math.abs(goal - level) < 2e-3) { level = goal; goal = null; speed = 0; } on = true; }
  else if (way) { level = way(dt); if (way.done()) { way = null; speed = 0; if (plan.length) sail(plan.shift()); } on = true; }
  cross(old, level);
  if (G.calm) { land.forEach((n) => { n.from = n.to; n.r = 999; n.light = 0; }); rings.fill(99); }   // with reduced motion a new colour is there at once
  for (const n of land) if (n.r < 480) { n.r += dt * 330; n.light = 1 - smooth(200, 460, n.r); on = true; if (n.r >= 480) { n.r = 999; n.light = 0; n.from = n.to; } }
  rings.forEach((t, i) => { if (t < 4) { rings[i] = t + dt; on = true; } });
  let wet = false; for (let i = 0; i < BINS; i++) { const w = height(i) < 0.02 - level ? 1 : wetness[i] * Math.exp(-dt / 2.6), v = w < 0.004 ? 0 : w; if (v !== wetness[i]) wet = true; wetness[i] = v; } if (wet) { soak(); on = true; }
  end.to = step === LAST ? 1 : 0; if (end.go(dt)) on = true; if (step === LAST && level > 6.9 && shine < 9) { shine += dt; if (shine > 4) shine = 9; on = true; } if (step !== LAST && end.x < 0.01) shine = 0;
  EDGES.forEach((e, j) => { const s = tone[j]; s.to = bright(e) ? 1 : 0; if (s.go(dt)) on = true; });
  grab.to = hover || drag ? 1 : 0; if (grab.go(dt)) on = true;
  if (!G.calm) { busy -= dt; flow = smooth(-5, 0, busy); time += dt * flow; if (flow > 0) on = true; } return on;
}

function draw(dt) {
  const on = live(G.calm ? 0.05 : dt), [wv, ca] = waves(), co = coast(), tree = [0, 1, 2, 3].flatMap((k) => [...L.edges[TREE[k]].mid, 1.75 * smooth(0, 1, (shine - 0.25 - 0.5 * k) / 1.3), 0]); tree.vec4 = true;
  const all = { ...L.rays, uLevel: levels(), uTime: time, ...LOOKS(), uTree: tree, uDull: end.x, uNode: L.flat, uMid: L.mids, uOk: G.c.ok, uK: L.k, uFat: L.fat, uHome: L.tall ? 42 : 33, uSize: [G.W, G.H], uLobe: L.tall ? 3.2 : 1 }, calm = [0, smooth(4, 4.35, level), smooth(7, 7.35, level), 0], wt = target("water", G.w * G.q, G.h * G.q, { format: "R11F_G11F_B10F" });
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  into(wt); use(program("water", FULL_VS, WATER), { ...all, uView: L.view, uWho: L.who, uH: L.low, uGround: L.ground, uCoast: co, uWave: wv, uCaustic: ca, uLace: lace, uShape: L.shape, uCalm: calm, uL: LIGHT, uMirror: L.mirror, uTile: TILE }); full();
  into(null); use(program("picture", FULL_VS, PICTURE), { ...all, uView: L.view, uWho: L.who, uGround: L.ground, uCoast: co, uWater: wt, uWet: { tex: wetTex }, uShape: L.shape, uLace: lace, uPage: G.c.page, uRim: L.tall ? 15 : 40 * clamp(L.k, 0.4, 1), uLod: 0.2 }); full();
  signs(); return on;
}

/* The gauge and all numbers, in CSS pixels */
function signs() {
  const g = L.gauge, tall = L.tall, half = tall ? 2.6 : clamp(3.4 * L.k ** 0.5, 2.4, 3.4), px = 1 / G.dpr, y = g.y(level), box = [g.x - 30, g.y(-0.6) - 8, g.x + 30, g.y(8.7)], look = LOOKS();
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(empty);
  use(program("staff", BOX_VS, STAFF), { ...look, uTime: time, uBox: box, uSize: [G.W, G.H], uLine: g.line, uK: L.k, uX: g.x, uSea: level, uHalf: half, uGrab: grab.x, uPx: px, uWaterY: [y, 0.80], uPaint: G.dark ? [0.46, 0.62, 0.72] : [0.94, 0.96, 0.98], uSurf: G.dark ? [0.80, 0.94, 1.0] : [0.97, 0.99, 1.0] }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  const p = program("digit", BOX_VS, DIGIT), size = tall ? 30 : clamp(45 * L.k ** 0.6, 28, 45), r = (size * 128) / 196;
  L.nodes.forEach((n, i) => { const [cx, cy] = L.to(...n.at, n.top); use(p, { uT: digits, uBox: [cx - r, cy - r, cx + r, cy + r], uSize: [G.W, G.H], uN: i, uScale: (2 * r) / 256, uPx: px, uUnit: size / 45, uDay: look.uDay, uFace: G.dark ? [0.012, 0.024, 0.048] : [0.014, 0.026, 0.052], uFront: [0.002, 0.005, 0.012], uEdge: G.dark ? [0.20, 0.34, 0.46] : [0.16, 0.26, 0.40], uShade: G.dark ? [0.020, 0.045, 0.085] : [0.13, 0.22, 0.36] }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); });
  gl.disable(gl.BLEND);
  const text = [], ink = [0.010, 0.020, 0.040], pale = G.dark ? [0.62, 0.78, 0.88] : [1, 1, 1];
  /* The weight of an edge is pale under the water and strong when its ridge is out. The ink is white on dark ground and dark on bright ground, and it
     changes quickly, so that it never stays between the two. */
  L.edges.forEach((e, j) => {
    const [x, yy] = L.to(...e.mid, -e.depth), out = smooth(-0.02, -0.25, e.depth - level), one = { s: String(e.w), x, y: yy, size: tall ? 15 : clamp(19 * L.k ** 0.35, 14.5, 19), weight: 700 }, a = (0.84 + 0.16 * out) * (TREE.includes(j) ? 1 : 1 - 0.22 * end.x), t = tone[j].x;
    if (t < 0.5) text.push({ ...one, color: pale, alpha: a * (1 - 2 * t) }); else text.push({ ...one, color: ink, alpha: a * (2 * t - 1) });
  });
  for (let k = 0; k <= 8; k++) { const out = smooth(k - 0.12, k + 0.12, level); text.push({ s: String(k), x: g.x + (tall ? 15 : clamp(21 * L.k ** 0.4, 14, 21)), y: g.y(k), size: tall ? 14 : clamp(16 * L.k ** 0.2, 13.5, 16), weight: 650, align: "left", color: G.dark ? [0.86, 0.94, 1] : pale, alpha: 0.72 + 0.28 * out }); }
  Type.put(text);
}

Scene({
  build, draw,
  step(i, instant) {
    step = i; busy = 14; goal = null; const to = SEA[i], last = to[to.length - 1];
    if (instant) { way = null; plan = []; speed = 0; level = last; settle(); soak(); return; }
    plan = last > level ? to.filter((x) => x > level + 0.02) : [last]; way = null; if (plan.length && Math.abs(plan[plan.length - 1] - level) > 1e-3) sail(plan.shift());
  },
  theme() { paint(L); coastKey = ""; EDGES.forEach((e, j) => tone[j].set(bright(e) ? 1 : 0)); },
  size() { if (shapeKey(place()) !== key) make(); },
  pointer(p) {
    const g = L.gauge, near = Math.abs(p.x - g.x) < (L.tall ? 34 : 48) && p.y > g.y(0) - 36 && p.y < g.y(8) + 30;
    if (p.down && !was && near) drag = true; if (!p.down) drag = false; was = p.down; hover = p.on && near;
    if (drag) { goal = clamp(g.s(p.y), 0, 8); way = null; plan = []; busy = Math.max(busy, 10); }
  },
});
