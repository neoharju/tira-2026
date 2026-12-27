/* A linked list as a chain of lighthouses. sea.js has the list and the way of the boat, look.js has the light, and this file moves them. The picture follows from the step and the time in it. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./sea.js" + VERSION, "./look.js" + VERSION);
const ROUTES = [route(FIRST.list), route(WITHOUT4.list.slice(0, 4))], BASE = 0.35, TOP = 2.38, KEYS = ["up", "lamp", "beam", "ang", "len", "mark", "found", "soft"];
let bodies = {}, tex = {}, baked = false, age = 99, time = 0, calmness = 0, jump = null, now = null, play = null, hover = -1;
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); }, turnTo = (a, b, u) => a + (((((b - a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI) * u;

/* Everything about a list at rest: for each rock how far its tower is up, its lamp, its beam, where the beam goes, and how it's marked */
function rest({ list }) {
  const s = Object.fromEntries(KEYS.map((k) => [k, Array(N).fill(0)])); s.len.fill(3); list.forEach((i, k) => { const j = list[k + 1]; s.up[i] = s.lamp[i] = 1; if (j !== undefined) { s.beam[i] = 1; s.ang[i] = towards(i, j); s.len[i] = apart(i, j) - NEAR; } }); s.boat = { r: 0, d: 0, on: 1, long: 0, track: 0, speed: 0 }; return s;
}
const copy = (s) => ({ ...Object.fromEntries(KEYS.map((k) => [k, s[k].slice()])), boat: { ...s.boat } });
const same = (a, b) => KEYS.every((k) => a[k].every((v, i) => Math.abs(v - b[k][i]) < 1e-3));
/* A new lighthouse x that shows to b, built from t on; then the light of a turns to it. A lighthouse that's taken out */
function insert(s, x, b, t) { const w = towards(x, b); s.up[x] = ease(0.2, 1.7, t); s.lamp[x] = smooth(1.7, 2.0, t); s.beam[x] = smooth(1.9, 2.3, t); s.ang[x] = w - 1.7 * (1 - ease(2.1, 3.5, t)); s.len[x] = mix(4.2, apart(x, b) - NEAR, ease(2.5, 3.5, t)); s.soft[x] = 1 - ease(2.6, 3.5, t); }
function swing(s, a, from, to, t0, t) { const u = ease(t0, t0 + 1.7, t); s.ang[a] = turnTo(towards(a, from), towards(a, to), u); s.len[a] = mix(apart(a, from), apart(a, to), u) - NEAR; s.soft[a] = smooth(0, 0.12, u) * (1 - smooth(0.88, 1, u)); }

function story(i, t) {
  if (i === 6) return play ? play.state(t) : rest(WITHOUT4); let s;
  if (i === 0) { s = rest(FIRST); FIRST.list.forEach((r, k) => { s.lamp[r] = smooth(0.2 + 0.42 * k, 0.5 + 0.42 * k, t); s.beam[r] *= smooth(0.3 + 0.42 * k, 0.75 + 0.42 * k, t); }); s.boat.on = 1; }
  if (i === 1) { s = rest(FIRST); const r = ROUTES[0], u = ease(0, 6.4, t) * 0.5 + 0.5 * smooth(0.1, 6.3, t); Object.assign(s.boat, { r: 0, d: r.long * u, long: r.long * u, track: 1, speed: smooth(0.2, 1.4, t) * (1 - smooth(5.2, 6.4, t)) }); }
  if (i === 2) { s = rest(FIRST); insert(s, 5, 2, t); s.mark[5] = 1; const r = ROUTES[0], off = t < 0.5; Object.assign(s.boat, { r: 0, d: off ? r.long : 0, on: off ? 1 - smooth(0, 0.45, t) : smooth(0.55, 1.1, t), long: r.long, track: 1 - smooth(0, 0.8, t) }); }
  if (i === 3) { s = rest(FIRST); insert(s, 5, 2, 99); s.mark[5] = 1; swing(s, 1, 2, 5, 0.3, t); s.mark[1] = smooth(0.1, 0.6, t); }
  if (i === 4) { s = rest(WITH6); s.mark[5] = s.mark[1] = 1 - smooth(0, 0.5, t); swing(s, 2, 3, 4, 0.4, t); s.mark[2] = smooth(0.1, 0.6, t); s.lamp[3] = 1 - smooth(2.2, 2.9, t); s.beam[3] = 1 - smooth(2.1, 2.7, t); s.gone = smooth(2.3, 2.9, t); }
  if (i === 5) { s = rest(WITHOUT4); s.up[3] = 1; s.gone = 1; s.ang[3] = towards(3, 4); s.mark[2] = 1 - smooth(0, 0.5, t); const r = ROUTES[1], u = ease(0.2, 4.6, t) * 0.5 + 0.5 * smooth(0.3, 4.5, t); Object.assign(s.boat, { r: 1, d: r.long * u, long: r.long * u, track: 1, speed: smooth(0.4, 1.4, t) * (1 - smooth(3.5, 4.6, t)) }); s.found[2] = smooth(4.4, 4.9, t); }
  return s;
}
const LASTS = [2.8, 6.5, 3.6, 2.2, 3.0, 5.0, 0.1];
/* From any other step: the lights turn at once, and the boat goes out here and comes back there */
function blend(a, b, u) {
  const e = ease(0, 1, u), s = {}; for (const k of KEYS) s[k] = a[k].map((v, i) => (k === "ang" ? turnTo(v, b[k][i], a.beam[i] < 0.02 ? 1 : b.beam[i] < 0.02 ? 0 : e) : k === "len" ? mix(a.beam[i] < 0.02 ? b[k][i] : v, b[k][i], e) : mix(v, b[k][i], e)));
  const first = u < 0.5, near = Math.abs(a.boat.d - b.boat.d) < 0.05 && a.boat.r === b.boat.r; s.boat = near ? { ...b.boat, track: mix(a.boat.track, b.boat.track, e) } : { ...(first ? a : b).boat, on: (first ? a : b).boat.on * Math.abs(2 * u - 1), track: (first ? a : b).boat.track * Math.abs(2 * u - 1), speed: 0 }; s.gone = mix(a.gone || 0, b.gone || 0, e); s.names = b.names; return s;
}

/* The free play: the list, the numbers, and the last change with its time */
function begin() {
  const list = WITHOUT4.list.slice(), names = WITHOUT4.names.slice(); let next = 7, from = null, change = null, t0 = 0; const target = () => { const s = rest({ list }); s.boat.d = 0; return s; };
  const at = (t) => { if (!change) return target(); const s = copy(target()), { kind, x, a, b, c } = change; from.up.forEach((v, i) => { if (!list.includes(i) && i !== x) { s.up[i] = v * (1 - ease(0, 0.8, t)); } });
    if (kind === "in") { insert(s, x, b, t); s.mark[x] = 1; if (a >= 0) { swing(s, a, b, x, 3.3, t); s.mark[a] = smooth(3.2, 3.6, t); } }
    else { if (a >= 0 && b >= 0) { swing(s, a, x, b, 0.2, t); s.mark[a] = 1; } else if (a >= 0) { s.beam[a] = 1 - smooth(0.2, 0.9, t); s.ang[a] = towards(a, x); s.len[a] = apart(a, x) - NEAR; } s.lamp[x] = 1 - smooth(1.7, 2.3, t); s.beam[x] = b >= 0 ? 1 - smooth(1.6, 2.2, t) : 0; if (b >= 0) { s.ang[x] = towards(x, b); s.len[x] = apart(x, b) - NEAR; } s.up[x] = 1 - ease(2.2, 3.4, t); s.gone2 = [x, change.name]; }
    /* a quick second click: what was still moving goes on from where it is */
    if (change.soft) { const u = ease(0, 0.6, t); for (const k of KEYS) s[k] = s[k].map((v, i) => (k === "ang" ? turnTo(from[k][i], v, from.beam[i] < 0.02 ? 1 : u) : mix(from[k][i], v, u))); } return s; };
  return { list, names, lasts: 0, state: at, shown: () => names,
    row: () => list.map((i) => names[i]).join(", "),
    insert(x, a, b, was, moving) { from = copy(was); list.splice(list.indexOf(a) + 1, 0, x); names[x] = next++; change = { kind: "in", x, a, b, soft: moving }; this.lasts = 5.1; this.text = G.lang === "fi" ? `Lista on nyt ${this.row()}. Yksi valo syttyi ja toinen kääntyi, eikä mikään muu muuttunut.` : `The list is now ${this.row()}. We've switched on one light and turned another one, and nothing else had to change.`; },
    remove(x, was, moving) { from = copy(was); const k = list.indexOf(x), a = k ? list[k - 1] : -1, b = k + 1 < list.length ? list[k + 1] : -1, name = names[x]; list.splice(k, 1); change = { kind: "out", x, a, b, name, soft: moving }; names[x] = 0; this.lasts = 3.6; this.text = G.lang === "fi" ? `Lista on nyt ${this.row()}. ${a < 0 ? `Se alkaa alkiosta ${names[b]}, eikä yhdenkään valon tarvinnut kääntyä.` : b < 0 ? `Alkion ${names[a]} jälkeen ei tule enää mitään, joten sen valo sammuu.` : "Yhden valon piti kääntyä, ja siinä kaikki."}` : `The list is now ${this.row()}. ${a < 0 ? `It begins at ${names[b]}, and no light had to turn.` : b < 0 ? `Nothing comes after ${names[a]} any more, so its light goes out.` : "One light had to turn, and that's all."}`; },
  };
}

/* ------------------------------------------------------------------ bodies */
function rock(i) {
  const [x0, y0, size] = ROCKS[i], R = random(31 + 7 * i), G2 = Float32Array.from({ length: 4096 }, () => R()), at = (x, y) => G2[((y & 63) << 6) | (x & 63)], flat = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return mix(mix(at(a, b), at(a + 1, b), s), mix(at(a, b + 1), at(a + 1, b + 1), s), t); }, ridge = (x, y) => 1 - Math.abs(2 * flat(x, y) - 1), turn = R() * 6.28, C = Math.cos(turn), S = Math.sin(turn);
  /* cliffs and ledges: ridges that run in one direction, and steps in the height */
  const h = (x, y) => {
    const u = C * x - S * y, v = S * x + C * y, r = Math.hypot(x, y), out = 0.80 + 0.34 * flat(1.7 * u + 20, 1.7 * v + 20) + 0.13 * flat(4.3 * u + 7, 4.3 * v + 7), q = r / out, rough = smooth(0.36, 0.60, r) * (1 - smooth(1.0, 1.35, q)); let z = 0.40 * (1 - smooth(0.46, 1.06, q)) - 0.05 - 0.16 * smooth(0.9, 1.4, q);
    z += rough * (0.20 * (ridge(2.1 * u + 3, 4.6 * v + 9) - 0.62) + 0.10 * (ridge(4.8 * u + 11, 9.5 * v + 5) - 0.6)); const step = 0.085, k = Math.floor(z / step), f = z / step - k; z = mix(z, (k + smooth(0.55, 1, f)) * step, 0.62 * rough); return mix(z, BASE, 1 - smooth(0.33, 0.42, r)); };
  const n = 120, m = 34, P = [], Q = [], I = [], e = 0.010; for (let j = 0; j <= m; j++) for (let k = 0; k <= n; k++) { const r = 1.36 * (j / m) ** 0.9, a = (k / n) * 2 * Math.PI, x = r * Math.cos(a), y = r * Math.sin(a); P.push(x0 + x * size, y0 + y * size, h(x, y)); Q.push(...V.unit([-(h(x + e, y) - h(x - e, y)) / (2 * e * size), -(h(x, y + e) - h(x, y - e)) / (2 * e * size), 1])); }
  for (let j = 0; j < m; j++) for (let k = 0; k < n; k++) { const a = j * (n + 1) + k, b = a + n + 1; I.push(a, b, b + 1, a, b + 1, a + 1); } return { P: new Float32Array(P), N: new Float32Array(Q), I: new Uint16Array(I) };
}
function tower() {
  const shell = lathe([[0.31, -0.04], [0.31, 0.055], [0.31, 0.055], [0.265, 0.07], [0.265, 0.07], ...Array.from({ length: 12 }, (_, k) => { const u = k / 11; return [0.238 - 0.095 * u + 0.022 * (1 - u) ** 3, 0.07 + 1.06 * u]; }), [0.15, 1.15], [0.235, 1.205], [0.235, 1.205], [0.235, 1.238], [0.235, 1.238], [0.118, 1.238], [0.118, 1.238], [0.118, 1.29], [0.118, 1.29], [0.110, 1.293], [0.110, 1.467], [0.110, 1.467], [0.150, 1.470], [0.150, 1.470], [0.150, 1.492], [0.150, 1.492], [0.128, 1.530], [0.095, 1.575], [0.050, 1.612], [0.016, 1.628], [0.016, 1.628], [0.012, 1.74], [0, 1.75]], 44), parts = [{ ...shell, k: 0 }];
  for (const [r, z, w] of [[0.226, 1.345, 0.0075], [0.226, 1.292, 0.005]]) parts.push({ ...tube(Array.from({ length: 41 }, (_, k) => [r * Math.cos((k / 40) * 2 * Math.PI), r * Math.sin((k / 40) * 2 * Math.PI), z]), w, 5), k: 1 });
  for (let k = 0; k < 12; k++) { const a = (k / 12) * 2 * Math.PI; parts.push({ ...tube([[0.226 * Math.cos(a), 0.226 * Math.sin(a), 1.235], [0.226 * Math.cos(a), 0.226 * Math.sin(a), 1.345]], 0.006, 4), k: 1 }); }
  /* a door and three small windows on the side of the boat */
  parts.push({ ...box([0.0, -0.238, 0.175], [0.045, 0.02, 0.085], 0.01, 2), k: 1 }, { ...box([0.0, -0.196, 0.62], [0.024, 0.012, 0.038], 0.008, 2), k: 1 }, { ...box([0.0, -0.170, 0.92], [0.022, 0.012, 0.034], 0.008, 2), k: 1 }); return join(parts);
}
function boat() {
  const P = [], Q = [], I = [], m = 18, S = []; for (let i = 0; i <= m; i++) { const u = i / m, x = -0.40 + 0.84 * u, w = 0.140 * (1 - u ** 3.4) ** 0.8 * (0.88 + 0.12 * Math.min(1, u * 3)), d = 0.115 + 0.055 * u * u, k = -0.05 + 0.10 * u ** 5; S.push([[x, -w, d], [x, -w * 0.96, d * 0.45], [x, -w * 0.74, 0.0 + 0.03 * u ** 3], [x, 0, k], [x, w * 0.74, 0.0 + 0.03 * u ** 3], [x, w * 0.96, d * 0.45], [x, w, d]]); }
  const face = (a, b, c, d) => { const n = V.unit(V.cross(V.sub(b, a), V.sub(d, a))), at = P.length / 3; for (const p of [a, b, c, d]) { P.push(...p); Q.push(...n); } I.push(at, at + 1, at + 2, at, at + 2, at + 3); };
  for (let i = 0; i < m; i++) for (let j = 0; j < 6; j++) face(S[i][j], S[i + 1][j], S[i + 1][j + 1], S[i][j + 1]); for (let j = 1; j < 3; j++) face(S[0][j - 1], S[0][j], S[0][6 - j], S[0][7 - j]); const hull = { P: new Float32Array(P), N: new Float32Array(Q), I: new Uint16Array(I), k: 0 }; P.length = Q.length = I.length = 0;
  for (let i = 0; i < m; i++) face([S[i][0][0], S[i][0][1] * 0.93, S[i][0][2] - 0.012], [S[i + 1][0][0], S[i + 1][0][1] * 0.93, S[i + 1][0][2] - 0.012], [S[i + 1][6][0], S[i + 1][6][1] * 0.93, S[i + 1][6][2] - 0.012], [S[i][6][0], S[i][6][1] * 0.93, S[i][6][2] - 0.012]); const deck = { P: new Float32Array(P), N: new Float32Array(Q), I: new Uint16Array(I), k: 1 };
  return join([hull, deck, { ...box([-0.05, 0, 0.165], [0.125, 0.082, 0.060], 0.018, 2), k: 2 }, { ...box([-0.05, 0, 0.180], [0.128, 0.085, 0.022], 0.006, 2), k: 3 }, { ...box([-0.05, 0, 0.232], [0.140, 0.092, 0.008], 0.006, 2), k: 1 }, { ...tube([[-0.10, 0, 0.23], [-0.10, 0, 0.40]], 0.006, 5), k: 1 }, { ...box([-0.10, 0, 0.405], [0.013, 0.013, 0.013], 0.006, 2), k: 4 }]);
}
/* The track of the boat as a band on the water */
function band(r) { const A = [], I = [], w = 0.20; for (let i = 0; i < r.points.length; i++) { const a = r.points[Math.max(0, i - 1)], b = r.points[Math.min(r.points.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], p = r.points[i]; for (const k of [-1, 1]) A.push(p[0] + n[0] * w * k, p[1] + n[1] * w * k, p[2], k); if (i) { const v = 2 * i; I.push(v - 2, v - 1, v + 1, v - 2, v + 1, v); } } return mesh({ aAt: { at: 0, data: new Float32Array(A), size: 4 } }, new Uint16Array(I)); }

function build() { Kit.start(); dice(); baked = false; bodies.rocks = body(join(ROCKS.map((_, i) => rock(i)))); bodies.tower = body(tower()); bodies.boat = body(boat()); bodies.track = ROUTES.map(band); }
function bake() { tex.waves = target("waves", 512, 512, { mips: true, wrap: true }); into(tex.waves); use(program("waves", FULL_VS, WAVES_FS)); full(); smaller(tex.waves); const a = gl.getExtension("EXT_texture_filter_anisotropic"); if (a) { gl.bindTexture(gl.TEXTURE_2D, tex.waves.tex); gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 8); } baked = true; }

/* ------------------------------------------------------------------ camera: all rocks with their towers and numbers are in the picture */
const SEEN = ROCKS.flatMap(([x, y, s]) => [[x - 1.15 * s, y, 0], [x + 1.15 * s, y, 0], [x, y - 1.15 * s, 0], [x, y, TOP + 0.42]]);
function camera(jitter = [0, 0]) {
  const up = (40 * Math.PI) / 180, far = 36, a = G.W / G.H, half = 4.6, at = [0, 0.2, 0.5], eye = [at[0], at[1] - far * Math.cos(up), at[2] + far * Math.sin(up)], o = { eye, at, wide: (half * a) / far, high: half / far, near: 20, far: 70, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }, c = lens(o); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  for (const q of SEEN) { const p = c.project(q), u = (2 * p[0]) / G.W - 1, v = 1 - (2 * p[1]) / G.H; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  const k = Math.max((x1 - x0) / 2 / 0.93, (y1 - y0) / 2 / 0.93); return lens({ ...o, wide: o.wide * k, high: o.high * k, shift: [-(x0 + x1) / 2 / k, -(y0 + y1) / 2 / k], jitter });
}

/* What lies under the pointer: a lighthouse, a light, or a free rock */
function under(x, y) {
  if (!play) return null; const c = camera(), L = play.list, off = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l = d[0] ** 2 + d[1] ** 2 || 1, t = clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l); return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t); }; let best = { d: 1e9 };
  for (const i of L) { const [u, v] = ROCKS[i], d = off([x, y], c.project([u, v, 0]), c.project([u, v, TOP])) - 26; if (d < 0 && d < best.d) best = { d, tower: i }; } if (best.tower !== undefined) return best; const g = c.ground(x, y, 0);
  for (let i = 0; i < N; i++) if (!L.includes(i) && Math.hypot(ROCKS[i][0] - g[0], ROCKS[i][1] - g[1]) < 1.1 * ROCKS[i][2]) { let k = 0, near = 1e9; L.slice(1).forEach((b, j) => { const a = L[j], d = off(g, ROCKS[a], ROCKS[b]); if (d < near) { near = d; k = j; } }); return { d: 0, rock: i, beam: k, at: g }; }
  L.slice(1).forEach((b, k) => { const a = L[k], d = off([x, y], c.project([ROCKS[a][0], ROCKS[a][1], LAMP]), c.project([ROCKS[b][0], ROCKS[b][1], HITS])); if (d < 52 && d < best.d) best = { d, beam: k, at: c.ground(x, y, 1.4) }; }); return best.d < 1e9 ? best : null;
}

Scene({
  build, longest: 0.1,
  size() { Kit.moved(); },
  step(i, instant) {
    instant = instant || G.calm; const before = this.at; this.at = i; hover = -1; Kit.moved(); if (i === 6) { play = begin(); this.told = false; } else play = null; if (instant) { jump = null; age = 99; now = story(i, 99); return; }
    if (before !== undefined && i === before + 1 && !jump && i !== 6) { age = 0; return; } jump = { from: now || story(i, 99), t: 0 }; age = 99;
  },
  pointer(p) {
    if (G.step !== 6 || !play) return; const q = p.on || p.click ? under(p.x, p.y) : null, h = q ? (q.tower !== undefined ? 100 + q.tower : q.beam) : -1; if (h !== hover) { hover = h; Kit.moved(); } if (!p.click || !q) return; const moving = age < play.lasts, L = play.list, was = now || play.state(age); if (jump) jump = null;
    if (q.tower !== undefined) { if (L.length < 3) { postMessage({ type: "say", text: G.lang === "fi" ? "Nämä kaksi jätetään paikoilleen. Klikkaa valoa, niin siihen kohtaan tulee uusi alkio." : "Let's keep these two. Click on the light to put a new element there." }); return; } play.remove(q.tower, was, moving); }
    else { const a = L[q.beam], b = L[q.beam + 1], x = q.rock ?? free(a, b, L, q.at[0], q.at[1]); if (x < 0) { postMessage({ type: "say", text: G.lang === "fi" ? "Kaikki luodot ovat käytössä. Klikkaa majakkaa, niin se poistuu listasta." : "All of the rocks are taken. Click on a lighthouse to take it out." }); return; } play.insert(x, a, b, was, moving); }
    age = G.calm ? 99 : 0; this.told = false; Kit.moved();
  },
  draw(dt) {
    let on = false; const lasts = G.step === 6 && play ? play.lasts : LASTS[G.step]; if (age < lasts + 0.1) { age += dt; on = true; } let s = story(G.step, age); if (jump) { jump.t += dt / 1.3; on = true; if (jump.t >= 1) jump = null; else s = blend(jump.from, s, jump.t); } now = s;
    if (G.step === 6 && play && play.text && !on && !this.told) { this.told = true; postMessage({ type: "say", text: play.text }); }
    calmness = G.calm ? 0 : clamp(calmness + (on ? dt / 0.5 : -dt / 2.4)); if (calmness > 0) on = true; time += on ? dt * (0.15 + 0.85 * smooth(0, 1, calmness)) : 0; if (on) Kit.moved(); if (!baked) bake();
    const c = camera(Kit.jitter), b = s.boat, r = ROUTES[b.r], first = G.step === 6 && play ? play.list[0] : 0, home = first ? route([first, play.list[1]]) : r, at = first ? sail(home, 0) : sail(r, b.d), white = [0.70, 0.93, 1.06], ice = [0.62, 0.90, 1.08], green = V.mul(V.mix(G.c.ok, [0.10, 1, 0.55], 0.35), 1.15);
    const A = [], B = [], C = [], D = [], T = []; for (let i = 0; i < N; i++) { const [x, y] = ROCKS[i], rise = 2.25 * (1 - s.up[i]), d = Math.max(0.3, s.len[i]), glow = Math.max(s.mark[i], 0), col = V.mix(white, green, glow), lit = hover >= 0 && hover < 100 && play && play.list[hover] === i ? 1.35 : 1; A.push([x, y, LAMP - rise, 1.35 * s.beam[i] * lit * (i === 3 && s.gone ? 1 - s.gone : 1)]); B.push([Math.cos(s.ang[i]), Math.sin(s.ang[i]), -(LAMP - HITS) / d, d]); C.push([...col, s.soft[i]]); D.push([...V.mix(col, green, s.found[i]), s.lamp[i] * (1 + 0.9 * s.found[i])]); T.push([x, y, s.up[i], s.lamp[i] * (1 + 0.6 * s.found[i])]); }
    const lights = { uA: vec4s(A), uB: vec4s(B), uC: vec4s(C), uL: vec4s(D) }, scene = { ...c.set, ...lights, uMoonDir: MOON_AT, uMoon: [0.135, 0.225, 0.345], uSky: [0.0155, 0.0315, 0.0560], uPage: G.c.page, uTime: time, uDice: dice(), uWaves: tex.waves, uTower: vec4s(T), uBase: BASE, uBoat: [at[0], at[1], at[2], b.on], uSpeed: b.speed };
    const solids = (flip) => { const f = { ...scene, uFlip: flip }; bodies.rocks.side = flip > 0 ? gl.BACK : 0; bodies.tower.side = flip > 0 ? gl.BACK : gl.FRONT; use(program("rock", ROCK_VS, ROCK_FS), f); bodies.rocks.draw(); use(program("tower", TOWER_VS, TOWER_FS), f); bodies.tower.draw(gl.TRIANGLES, N); if (b.on > 0.01) { use(program("boat", BOAT_VS, BOAT_FS), f); bodies.boat.draw(); } };
    const light = (flip) => { const f = { ...scene, uFlip: flip }; gl.bindVertexArray(empty); use(program("beam", BEAM_VS, BEAM_FS), f); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, N); use(program("glare", GLARE_VS, GLARE_FS), f); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, N); };
    /* the sea sees everything upside down */
    const w = Math.round(G.w * G.q), h = Math.round(G.h * G.q), mirror = target("mirror", w / 2, h / 2, { depth: true, mips: true }); into(mirror); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); solids(-1); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); light(-1); gl.disable(gl.BLEND); gl.depthMask(true); smaller(mirror);
    Kit.begin(w, h); gl.clearColor(...G.c.page.map((v) => v / (1 + Math.max(...G.c.page))), 1); gl.clear(gl.COLOR_BUFFER_BIT); solids(1); use(program("sea", SEA_VS, SEA_FS), { ...scene, uMirror: mirror, uView: [w, h], uRock: vec4s(ROCKS.map((q) => [...q, 0])) }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    Kit.open(); Kit.add(() => { if (b.track > 0.01 && b.long > 0.05) { use(program("track", TRACK_VS, TRACK_FS), { ...scene, uLong: b.long, uOn: b.track, uGlow: [0.030, 0.36, 0.42] }); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); bodies.track[b.r].draw(); gl.disable(gl.POLYGON_OFFSET_FILL); } light(1); });
    const more = Kit.show({ glow: 0.11, rim: 70, wide: 1 }); this.text(c, s); return on || more;
  },
  text(c, s) {
    const k = clamp(G.W / 1280, 0.85, 1.12), names = G.step === 6 && play ? play.names : [1, 2, 3, 4, 5, 6, 0, 0, 0, 0], L = []; for (let i = 0; i < N; i++) { let n = names[i], a = smooth(0.55, 0.95, s.up[i]); if (i === 3 && s.gone && G.step !== 6) a *= 1 - s.gone; if (s.gone2 && s.gone2[0] === i) { n = s.gone2[1]; a *= smooth(0.3, 0.9, s.lamp[i]); } if (!n || a < 0.01) continue; const p = c.project([ROCKS[i][0], ROCKS[i][1], TOP - 2.25 * (1 - s.up[i])]), g = Math.max(s.found[i], 0); L.push({ s: String(n), x: p[0], y: p[1], size: Math.round(34 * k), weight: 700, color: V.mix([1, 1, 1], V.mix(G.c.ok, [1, 1, 1], 0.12), g), alpha: a, halo: 0.9 }); } Type.put(L);
  },
});
