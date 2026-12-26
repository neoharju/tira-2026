/* Topological order with pick-up sticks. pile.js has the sticks and the order, look.js the light, and this file moves the sticks and the camera. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./pile.js" + VERSION, "./look.js" + VERSION);
const ORDER = take(SETS[0]), GONE = [0, 1, 2, 6, 6, 6, 6], VIEW = [0, 0, 0, 0, 1, 2, 3];
/* The four places of the camera: [x, y, z it looks at, half of the width, half of the height that must be visible, how steep] */
const LOOK = [[-0.18, -0.12, 0.15, 6.95, 2.95, 47], [PLACE[0] + 3.98, 0.05, 0.35, 4.7, 2.62, 44], [PLACE[1], 0.02, 0.2, 4.9, 2.5, 47], [PLACE[2] - 0.18, -0.12, 0.15, 6.95, 2.95, 47]];
let sticks = [], cam = null, bodies = {}, tex = {}, age = 0, taken = [], hover = -1, shake = [], grow = 0, baked = false;
const flight = 1.55, key = (s) => `${s.set}/${s.i}`;
function fresh() { sticks = SETS.flatMap((S, set) => S.map((s, i) => { const p = poseOf(s); return { set, i, pile: p, now: { ...p }, from: p, to: p, wait: 0, at: 9, lit: spring(0, { half: 0.16 }), row: spring(0, { half: 0.35 }) }; })); }
const send = (s, to, wait, instant) => { if (s.to === to || (s.to.x === to.x && s.to.y === to.y && s.to.a === to.a)) return; s.to = to; if (instant) { s.now = { ...to }; s.from = to; s.at = 9; return; } s.from = { ...s.now }; s.at = -wait; };
/* A stick rises first, then it flies and turns, and then it comes down softly */
function fly(s, dt) {
  if (s.at >= flight) return false; s.at += dt; const u = clamp(s.at / flight), a = s.from, b = s.to, m = smooth(0.10, 0.94, u) * 0.6 + smooth(0.16, 1, u) * 0.4, up = 1.75 * smooth(0, 0.42, u) * (1 - smooth(0.60, 1, u) ** 1.2), turn = wrap(b.a - a.a);
  s.now = { x: mix(a.x, b.x, m), y: mix(a.y, b.y, m) + 0.25 * Math.sin(Math.PI * m), z: mix(a.z, b.z, m) + up, a: a.a + turn * m, m: mix(a.m, b.m, smooth(0, 0.5, u)) + 0.16 * Math.sin(Math.PI * u) * Math.sin(2 * Math.PI * u) }; if (u >= 1) { s.now = { ...b }; s.at = 9; } return true;
}
const ends = (s) => { const p = s.now, w = s.wobble || 0, c = Math.cos(p.a + w), d = Math.sin(p.a + w), k = Math.sqrt(1 - (p.m / HALF) ** 2); return [[p.x - c * HALF * k, p.y - d * HALF * k, p.z - p.m], [p.x + c * HALF * k, p.y + d * HALF * k, p.z + p.m]]; };
const away = (s) => smooth(0.05, 0.42, Math.hypot(s.now.x - s.pile.x, s.now.y - s.pile.y) * 0.6 + Math.abs(s.now.z - s.pile.z));

/* When the last stick comes down in step 3, the camera goes over to the row, because nothing is left where the pile was */
const cleared = () => G.step === 3 && sticks.every((s) => s.set !== 0 || (s.to !== s.pile && s.at > flight * 0.5));
function aim(instant) { const v = LOOK[cleared() ? 1 : VIEW[G.step]]; if (!cam || instant) cam = { now: v.slice(), from: v, to: v, at: 1, long: 1 }; else if (cam.to !== v) { const far = Math.abs(v[0] - cam.now[0]); cam = { now: cam.now, from: cam.now.slice(), to: v, at: 0, long: 1.5 + Math.min(1.1, far * 0.035) }; } }
function camera(jitter = [0, 0]) {
  const [x, y, z, wide, high, tilt] = cam.now, up = (tilt * Math.PI) / 180, far = 27, a = G.W / G.H, half = Math.max(wide / a, high), at = [x, y, z], eye = [x, y - far * Math.cos(up), z + far * Math.sin(up)];
  return lens({ eye, at, wide: (half * a) / far, high: half / far, near: 14, far: 44, jitter, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) });
}
function build() {
  Kit.start(); baked = false; const tip = Array.from({ length: 6 }, (_, i) => { const a = (i / 5) * Math.PI / 2; return [0.020 * Math.sin(a), 0.020 * (1 - Math.cos(a))]; }), P = [...tip.map(([r, z]) => [r, -HALF + z]), [0.040, -HALF + 0.18], [0.054, -HALF + 0.38], [R, -HALF + 0.62], [R, -1], [R, 0], [R, 1]]; const Q = [...P, ...P.slice(0, -3).reverse().map(([r, z]) => [r, -z])];
  bodies.rod = body(lathe(Q, 20));
  /* An arrow from each stick to the ones that it lay on, over the row */
  const parts = []; let k = 0; ORDER.forEach((v, i) => { const on = SETS[0][v].on.slice().sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)); for (const w of on) { const j = ORDER.indexOf(w), a = slot(0, i), b = slot(0, j), y = 2.05 - k * 0.42, r = (b.x - a.x) / 2, h = 0.34 + 0.30 * (j - i), top = 2 * R + 0.02, at = (t) => [mix(a.x, b.x, (1 - Math.cos(t * Math.PI)) / 2), y, top + h * Math.sin(t * Math.PI) ** 0.9], line = Array.from({ length: 41 }, (_, n) => at((n / 40) * 0.90)); const m = tube(line, 0.021, 8); for (let n = 0; n < m.S.length; n += 2) m.S[n] = (m.S[n] / m.long) * 0.9; parts.push({ ...m, k });
    const e = at(1), f = at(0.90), dir = V.unit(V.sub(e, f)), tall = V.len(V.sub(e, f)), c = lathe([[0, 0], [0.066, 0], [0.066, 0], [0.004, tall]], 12), s = V.unit(V.cross(dir, [0, 1, 0])), u = V.cross(dir, s), n = c.P.length / 3, PP = new Float32Array(3 * n), NN = new Float32Array(3 * n), S = new Float32Array(2 * n); for (let q = 0; q < n; q++) { const p = c.P.subarray(3 * q, 3 * q + 3), o = c.N.subarray(3 * q, 3 * q + 3); PP.set(V.add(f, V.add(V.add(V.mul(s, p[0]), V.mul(u, p[1])), V.mul(dir, p[2]))), 3 * q); NN.set(V.add(V.add(V.mul(s, o[0]), V.mul(u, o[1])), V.mul(dir, o[2])), 3 * q); S[2 * q] = 0.9 + 0.1 * (p[2] / tall); } parts.push({ P: PP, N: NN, S, I: c.I, k }); k++; } });
  bodies.arrows = body(join(parts));
}
function bake() { const n = 2200, t = target("ice", n, n, { format: "RGBA8", mips: true }); into(t); use(program("ice", FULL_VS, ICE_FS)); full(); smaller(t); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT); const a = gl.getExtension("EXT_texture_filter_anisotropic"); if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 8); tex.ice = t; baked = true; }
const mine = () => sticks.filter((s) => s.set === 2), isFree = (s) => SETS[s.set][s.i].under.every((j) => sticks.find((q) => q.set === s.set && q.i === j).to !== sticks.find((q) => q.set === s.set && q.i === j).pile);
fresh();

Scene({
  build,
  size() { Kit.moved(); },
  step(i, instant) {
    instant = instant || G.calm; age = instant ? 99 : 0; hover = -1;
    const out = ORDER.slice(0, GONE[i]), S = sticks.filter((s) => s.set === 0), going = out.filter((v) => S[v].to === S[v].pile), back = ORDER.filter((v) => !out.includes(v) && S[v].to !== S[v].pile).reverse();
    going.forEach((v, n) => send(S[v], slot(0, ORDER.indexOf(v)), 0.15 + n * 1.02, instant)); back.forEach((v, n) => send(S[v], S[v].pile, n * 0.14, instant));
    if (instant) for (const s of sticks) if (s.at < 9) { s.now = { ...s.to }; s.at = 9; }      // also the ones that are still in the air
    aim(instant); if (i !== 6 && taken.length) { taken = []; mine().forEach((s) => send(s, s.pile, 0, true)); } if (instant) { grow = i === 4 ? 9 : 0; this.settle(); } else if (i !== 4) grow = Math.min(grow, 1); Kit.moved();
  },
  settle() { for (const s of sticks) { s.lit.set(this.wanted(s)); s.row.set(s.to !== s.pile ? 1 : 0); } },
  wanted(s) { if (s.set === 1) return 0; const S = SETS[s.set][s.i]; let f = 1; for (const j of S.under) f = Math.min(f, away(sticks.find((q) => q.set === s.set && q.i === j))); return f; },
  pointer(p) {
    if (G.step !== 6) return; const c = camera(); let best = [30, null]; if (p.on) for (const s of mine()) { if (s.to !== s.pile) continue; const [a, b] = ends(s).map((e) => c.project(e)), d = [b[0] - a[0], b[1] - a[1]], t = clamp(((p.x - a[0]) * d[0] + (p.y - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2)), r = Math.hypot(p.x - a[0] - d[0] * t, p.y - a[1] - d[1] * t); if (r < best[0]) best = [r, s]; }
    const s = best[1]; if ((s ? s.i : -1) !== hover) { hover = s ? s.i : -1; Kit.moved(); }
    if (p.click && s) { if (isFree(s)) { send(s, slot(2, taken.length), 0, G.calm); taken.push(s.i); hover = -1; } else { s.tremble = 0.6; } Kit.moved(); }
    else if (p.click && taken.length === 9) { taken = []; mine().forEach((q, n) => send(q, q.pile, (8 - n) * 0.07, G.calm)); Kit.moved(); }
  },
  draw(dt) {
    let on = false; age += dt; if (cam.at < 1) { cam.at = Math.min(1, cam.at + dt / cam.long); const e = cam.at, u = e < 0.5 ? 4 * e * e * e : 1 - (2 - 2 * e) ** 3 / 2; cam.now = cam.from.map((x, i) => mix(x, cam.to[i], u)); on = true; }
    if (G.step === 3 && cam.to !== LOOK[1] && cleared()) aim(false); for (const s of sticks) { if (fly(s, dt)) on = true; if (s.tremble > 0) { s.tremble = Math.max(0, s.tremble - dt); s.wobble = 0.016 * Math.sin(s.tremble * 52) * smooth(0, 0.4, s.tremble); on = true; } s.lit.to = this.wanted(s); s.row.to = s.to !== s.pile && Math.hypot(s.now.x - s.to.x, s.now.y - s.to.y) < 0.5 ? 1 : 0; if (s.lit.go(dt)) on = true; if (s.row.go(dt)) on = true; }
    if (G.step === 4) { if (grow < 3) { if (cam.at >= 0.7) grow += dt * 0.9; on = true; } } else if (grow > 0) { grow = Math.max(0, grow - dt * 2.5); on = true; }
    /* the light that runs round in the cycle: two rounds, and then the ring stays weakly lit */
    const ring = G.step === 5, tour = clamp((age - 2.2) / 5.4) * 6, runs = [0, 1, 2].map(() => [-9, 0, 0, 0]); if (ring && age < 8.4) on = true; if (on) Kit.moved(); if (!baked) bake();
    const c = camera(Kit.jitter), x = cam.now[0], seen = sticks.filter((s) => Math.abs(s.now.x - x) < cam.now[3] + 3.2 && (s.set !== 0 || x < 12)).slice(0, MOST), E = seen.map(ends), cold = [0.58, 0.88, 1], done = V.mix(G.c.done, [0.2, 0.75, 1], 0.25);
    if (ring) seen.forEach((s, k) => { if (s.set !== 1) return; const q = tour - s.i, lap = [0, 3].map((n) => q - n).find((v) => v >= 0 && v < 1), still = smooth(0, 1, tour - s.i) * 0.55 * (tour > 0 ? 1 : 0); runs[s.i] = [k, still * smooth(2.4, 3.4, age), lap === undefined || tour >= 6 ? 0 : 2.6, lap === undefined ? 0 : -1.1 + 2.2 * lap]; });
    /* the ring in the cycle is a lamp too: three pieces of sticks, which aren't drawn again (own: the stick that a piece belongs to) */
    const own = seen.map((_, k) => k), P = E.map((e) => e.slice()), glow = []; if (ring) seen.forEach((s, k) => { if (s.set !== 1) return; const [a, b] = E[k], u = (q) => V.mix(a, b, (q + HALF) / (2 * HALF)); P.push([u(-0.98), u(0.98)]); own.push(k); glow.push([0.62, 0.90, 1, runs[s.i][1] * 0.55]); });
    const fill = (a, z) => vec4s([...a, ...Array.from({ length: MOST - a.length }, () => z)]), lit = seen.map((s) => { const w = s.row.x, h = V.mix(cold, done, w); return [...h, s.lit.x * mix(1, 0.62, w) * (s.set === 2 && s.i === hover && s.to === s.pile ? 1.35 : 1)]; });
    const base = { ...c.set, uA: fill(P.map((e, k) => [...e[0], own[k]]), [0, 0, -50, 0]), uB: fill(P.map((e) => [...e[1], 0]), [1, 0, -50, 0]), uLit: fill([...lit, ...glow], [0, 0, 0, 0]), uMoonDir: MOONLIGHT, uMoon: [0.024, 0.062, 0.108], uSky: [0.0075, 0.0185, 0.036], uPage: G.c.page, uRun: vec4s(runs), uIce: tex.ice };
    const set = (name, vs, fs, more = {}) => { const p = program(name, vs, fs); use(p, { ...base, ...more }); if (p.u.uMany) gl.uniform1i(p.u.uMany, P.length); return p; };
    const w = Math.round(G.w * G.q), h = Math.round(G.h * G.q), pool = target("pool", w / 2, h / 2, { mips: true }); gl.disable(gl.DEPTH_TEST); into(pool); set("pool", RAY_VS, POOL_FS); full(); smaller(pool);
    Kit.begin(w, h); gl.depthFunc(gl.LEQUAL); set("ground", RAY_VS, GROUND_FS, { uPool: pool }); full(); set("rod", ROD_VS, ROD_FS); if (seen.length) bodies.rod.draw(gl.TRIANGLES, seen.length); if (grow > 0) { set("arrow", ARROW_VS, ARROW_FS, { uGrow: grow > 2.95 ? 9 : grow }); bodies.arrows.draw(); }
    Kit.open(); const more = Kit.show({ glow: 0.10, rim: 110, wide: 1.05 }); this.text(c, seen, E, lit); return on || more;
  },
  text(c, seen, E, lit) {
    const k = clamp(G.W / 1280, 0.85, 1.12), L = []; seen.forEach((s, i) => { const [a, b] = E[i], d = V.unit(V.sub(a, b)), p = c.project(V.add(a, V.mul(d, s.set === 1 ? 0.36 : 0.30))), l = clamp(lit[i][3] * 1.6), dim = V.mix(G.c.soft, G.c.ink, 0.35); L.push({ s: String(s.i), x: p[0], y: p[1], size: Math.round((VIEW[G.step] === 1 || s.set === 1 ? 32 : 28) * k), weight: 700, color: V.mix(dim, [1, 1, 1], l), halo: 0.75 }); }); Type.put(L);
  },
});
