/* A heap of sky lanterns. tale.js has the heap and says where everything is at each moment of a step, look.js has the paper, the haze and the ice, and this file asks the
   story for the present moment, draws it, writes the numbers and takes the clicks.
   One picture: the haze in a small picture, sky and ice behind everything, the lanterns as bodies, then the threads as light, the glow, the soft edge, and the numbers on top of it. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./tale.js" + VERSION, "./look.js" + VERSION);

const { FAR, EYE } = Tale, REST = 1e4, INK = [0.0035, 0.0065, 0.016];
let step = 0, time = REST, script = null, play = null, seen = null, made = null, bodies = null, threads = null, ink = null, cam = null, rebuilt = false;
const hover = spring(0, { half: 0.12 }), tempo = spring(1, { half: 0.25 });      // how fast the story runs. It's 1, except when clicks are waiting in the free play

/* --------------------------------------------------------------- the colours */
/* Blue, turquoise, green and lime of the course for 1 to 7, and it ends with a clear lemon yellow for 9 (amber would look brown on dim paper). Mixed as the eye sees it (OKLab) */
const LEMON = [250, 230, 48].map((x) => ((x / 255 + 0.055) / 1.055) ** 2.4);
const lab = (c) => { const q = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]].map((r) => Math.cbrt(V.dot(r, c))); return [V.dot([0.2104542553, 0.793617785, -0.0040720468], q), V.dot([1.9779984951, -2.428592205, 0.4505937099], q), V.dot([0.0259040371, 0.7827717662, -0.808675766], q)]; };
const unlab = ([L, a, b]) => { const q = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((x) => x ** 3); return [[4.0767416621, -3.3077115913, 0.2309699292], [-1.2684380046, 2.6097574011, -0.3413193965], [-0.0041960863, -0.7034186147, 1.707614701]].map((r) => Math.max(0.004, V.dot(r, q))); };
const tones = new Map(), tone = (v) => { if (!tones.has(v)) { const s = ((v - 1) / 8) * 4, i = Math.min(3, Math.floor(s)), at = [G.c.r0, G.c.r1, G.c.r2, G.c.r3, LEMON]; tones.set(v, unlab(V.mix(lab(at[i]), lab(at[i + 1]), s - i))); } return tones.get(v); };
/* The same colour as light in the haze and on the ice. Weak yellow light would be brown there, so there it's a cool white. The last number says how yellow a lantern is, and the shaders do the rest */
const shine = (v) => { const c = tone(v), m = Math.max(...c); return [...V.mix(c.map((x) => x / m), [0.45, 0.70, 1], 0.2), smooth(0, 0.4, c[0] - c[2])]; };

/* ----------------------------------------------------------------- the camera */
/* It stands close to the ice and looks straight ahead. The lens is shifted, so vertical things stay vertical although we look up at the lanterns. */
function look(jitter) {
  const S = Math.min(G.W / 19.2, G.H / 10), foot = (3.07 - Tale.LOW + EYE) * S + 0.45 * (G.H - 10 * S);
  return Object.assign(lens({ eye: [0, -FAR, EYE], at: [0, 0, EYE], wide: G.W / 2 / S / FAR, high: G.H / 2 / S / FAR, shift: [0, 1 - (2 * (G.H - foot)) / G.H], near: 5, far: 110, jitter, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }), { S });
}

/* ------------------------------------------------------------------ the moment */
/* When a step begins while something is still moving, or after a jump, the picture must not cut. So what we saw a moment ago is kept as a difference to the story, and this difference goes
   away within a second, like a body on a soft spring that starts with the speed it had. The story itself never knows about it, so it can't get anything wrong. */
const soft = { t: 9, lamps: new Map(), old: null, ghosts: [] }, fade = (d, v, t, w = 6.5) => (d + (v + w * d) * t) * Math.exp(-w * t);
const OUT = { up: [1.5, 9, 8.6], down: (i) => V.sub(Tale.onIce(i), Tale.place(i)) };
function soften(old, now) {
  soft.t = 0; soft.lamps.clear(); soft.ghosts = []; const N = new Map(now.lamps.map((l) => [l.id, l])), O = new Map(old.lamps.map((l) => [l.id, l]));
  for (const l of now.lamps) { const o = O.get(l.id); if (o) soft.lamps.set(l.id, { d: V.sub(o.pos, l.pos), v: o.vel || [0, 0, 0], light: o.light - l.light, fill: o.fill - l.fill, spin: o.spin - l.spin, lean: o.lean.map((x, k) => x - l.lean[k]) }); else if (l.fill > 0) soft.lamps.set(l.id, { d: l.id === 0 ? OUT.up : OUT.down(10), v: [0, 0, 0], light: -l.light, fill: l.id === 0 ? 0 : -l.fill, spin: 0, lean: [0, 0] }); }
  for (const l of old.lamps) if (!N.has(l.id) && l.light > 0.02) soft.ghosts.push({ ...l, vel: l.vel || [0, 0, 0], up: l.id !== 10 });
  soft.old = ["threads", "rows", "beam"].map((k) => old[k].map((x, i) => x - now[k][i])); if (soft.old.every((a) => a.every((x) => Math.abs(x) < 1e-3)) && !soft.ghosts.length && [...soft.lamps.values()].every((s) => V.len(s.d) < 1e-3 && V.len(s.v) < 1e-2 && Math.abs(s.light) < 1e-3)) soft.t = 9;
  return soft.t < 9 ? Math.max(0, ...[...soft.lamps.values()].map((s) => V.len(s.d) + 0.12 * V.len(s.v) + Math.abs(s.light)), soft.ghosts.length) : 0;
}
function moment(dt) {
  const now = script.shot(Math.max(0, time));
  if (soft.t < 1.6) {
    const t = (soft.t += dt); for (const l of now.lamps) { const s = soft.lamps.get(l.id); if (!s) continue; l.pos = l.pos.map((x, k) => x + fade(s.d[k], s.v[k], t)); l.light = Math.max(0, l.light + fade(s.light, 0, t)); l.fill = clamp(l.fill + fade(s.fill, 0, t)); l.spin += fade(s.spin, 0, t); l.lean = l.lean.map((x, k) => x + fade(s.lean[k], 0, t)); }
    ["threads", "rows", "beam"].forEach((k, j) => { now[k] = now[k].map((x, i) => clamp(x + fade(soft.old[j][i], 0, t))); });
    for (const g of soft.ghosts) if (t < 0.9) { const k = 1 - smooth(0, 0.85, t); now.lamps.push({ ...g, pos: g.pos.map((x, c) => x + g.vel[c] * t * Math.exp(-2 * t) + (g.up ? [0.5, 5, 7][c] * t * t : [0, 0, -2.2][c] * t * t)), light: g.light * k, fill: g.up ? 1 : k * g.fill }); }
  }
  if (seen && dt > 0) { const O = new Map(seen.lamps.map((l) => [l.id, l])); for (const l of now.lamps) { const o = O.get(l.id); l.vel = o ? V.mul(V.sub(l.pos, o.pos), 1 / dt) : [0, 0, 0]; } }
  return now;
}

/* ------------------------------------------------------------------ one picture */
const four = (list) => { const a = new Float32Array(4 * Look.LAMPS); list.slice(0, Look.LAMPS).forEach((q, i) => a.set(q, 4 * i)); return a; };
function picture(now) {
  const c = G.c, w = Math.round(G.w * G.q), h = Math.round(G.h * G.q), lamps = now.lamps.filter((l) => l.fill > 0.004).sort((a, b) => a.pos[1] - b.pos[1]).slice(0, Look.LAMPS); cam = look(Kit.jitter);
  /* far away the lantern is seen through more air */
  const dim = (l) => Math.exp(-Math.max(0, l.pos[1] - 1) * 0.030), lit = lamps.filter((l) => l.light > 0.004), light = { uLamp: four(lit.map((l) => [l.pos[0], l.pos[1], l.pos[2] - 0.12, l.light * dim(l)])), uTone: four(lit.map((l) => shine(l.v))), uMany: lit.length };
  const set = { ...cam.set, ...light, uSize: [G.W, G.H] }, haze = target("haze", G.w / 5, G.h / 5, { count: 2 }); into(haze); use(program("haze", RAY_VS, Look.HAZE_FS), { ...set, uMist: made.mist, uRows: now.rows, uLevels: [0, 1, 2, 3].map(Tale.level) }); full();
  const floor = target("floor", w, h, { format: "RGBA8", near: true }); if (floor !== made.floor) { made.floor = floor; into(floor); use(program("floor", RAY_VS, Look.FLOOR_FS), { ...look([0, 0]).set, uIce: made.ice }); full(); }
  Kit.begin(w, h); gl.depthFunc(gl.LEQUAL); use(program("ground", RAY_VS, Look.GROUND_FS), { ...set, uHaze: haze, uPool: { tex: haze.all[1] }, uFloor: floor, uMist: made.mist, uPage: c.page }); full();
  bodies.set("iPlace", new Float32Array(lamps.flatMap((l) => [...l.pos, 1]))); bodies.set("iTurn", new Float32Array(lamps.flatMap((l) => [l.spin, l.lean[0], l.lean[1] + 0.07, (l.id * 0.618) % 1]))); bodies.set("iLag", new Float32Array(lamps.flatMap((l) => [...V.mul(l.lag, -0.045), l.fill]))); bodies.set("iLight", new Float32Array(lamps.flatMap((l) => [...tone(l.v), l.light * dim(l)])));
  if (lamps.length) { use(program("lantern", Look.LANTERN_VS, Look.LANTERN_FS), { ...set, uPaper: made.paper, uMist: made.mist, uHaze: haze, uView: [w, h] }); bodies.draw(gl.TRIANGLES, lamps.length); }
  Kit.open();
  /* A thread goes from the ring of the upper place to the crown of the lower one. It's tied to the lantern that hangs there, so it follows it a little: it sways with it, and a heavy lantern
     pulls it down. When the lantern leaves, the thread goes back to its place. If other threads hang below an empty place, a quiet vertical piece holds them. */
  const A = [], B = [], M = [], half = Tale.TALL / 2, held = Array.from({ length: Tale.MOST }, (_, i) => { const p = Tale.place(i); let o = [0, 0, 0, 0], best = 0; for (const l of lamps) { const d = V.sub(l.pos, p), k = smooth(0.75, 0.3, V.len(d)) * smooth(0.6, 1, l.fill); if (k > best) { best = k; o = [...V.mul(d, k), k * Math.sin(l.lean[0]) * half]; } } return o; });
  const tie = (i) => { const p = Tale.place(i), o = held[i]; return [p[0] + o[0] - o[3], p[1] + o[1], p[2] + o[2] - half - 0.05]; }, crown = (i) => { const p = Tale.place(i), o = held[i]; return [p[0] + o[0] + o[3], p[1] + o[1], p[2] + o[2] + half + 0.05]; };
  const bare = (i) => 1 - lamps.reduce((m, l) => Math.max(m, smooth(1.5, 0.5, V.len(V.sub(l.pos, Tale.place(i)))) * smooth(0.3, 0.8, l.fill)), 0);
  for (let i = 0; i < Tale.MOST; i++) {
    const below = Math.max(now.threads[2 * i + 1] || 0, now.threads[2 * i + 2] || 0), g = i ? now.threads[i] : below, p = (i - 1) >> 1; if (g < 0.004) continue; const empty = bare(i) * below, b = Math.max(now.beam[i], 0);
    if (i) { const a = tie(p), q = crown(i); A.push(...a, Math.min(1, g * 1.25)); B.push(...q, 0.03 + 0.028 * Math.abs(q[0] - a[0])); M.push(b, 1, 0, 0); }
    if (empty > 0.01) { A.push(...tie(i), g); B.push(...crown(i), 0); M.push(b, 0.55 * empty, 0, i ? 0 : 1); }      // at the top place it fades out upwards
  }
  threads.set("iA", new Float32Array(A)); threads.set("iB", new Float32Array(B)); threads.set("iMore", new Float32Array(M));
  if (A.length) Kit.add(() => { use(program("thread", Look.THREAD_VS, Look.THREAD_FS), { ...set, uThick: Math.max(1.9, 0.037 * cam.S) }); gl.bindVertexArray(threads.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * Look.PARTS + 2, A.length / 4); });
  const more = Kit.show({ glow: 0.12, rim: 1 }); mask(lamps); write(lamps); return more;
}
function mask(lamps) {
  const near = lamps.map((l) => { const q = cam.project(l.pos), k = (cam.S * FAR) / q[2]; return [q[0], q[1], 0.62 * k, 0.80 * k]; }), glow = new Float32Array(20); glow.vec4 = true; lamps.forEach((l, i) => { glow[i] = smooth(0.15, 0.8, l.light * l.fill); }); const small = target("mask", G.w / 6, G.h / 6); into(small); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); use(program("mask", FULL_VS, Look.MASK_FS), { uSize: [G.W, G.H], uNear: four(near), uGlow: glow, uMany: near.length }); full();
  into(null); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); use(program("edge", FULL_VS, Look.EDGE_FS), { uMask: small, uPage: G.c.page }); full(); gl.disable(gl.BLEND);
}
/* The numbers, each in the middle of its paper. They're printed on it, so while a paper opens its number unfolds with it. Also in a low window they're at least 24 px high */
function write(lamps) {
  const D = [], S = cam.S, front = [], tall = lamps.map((l) => mix(0.06, 1, l.fill)), at = lamps.map((l, i) => cam.project([l.pos[0], l.pos[1], l.pos[2] + 0.015 - 0.5 * Tale.TALL * (1 - tall[i])])); lamps.forEach((l, i) => { const k = FAR / at[i][2]; front.push([at[i][0], at[i][1], 0.55 * S * k, 0.72 * S * k * tall[i]]); });
  lamps.forEach((l, i) => {
    const z = FAR / at[i][2], alpha = 0.94 * smooth(0.05, 0.35, l.light) * smooth(0.10, 0.30, l.fill) * smooth(0.30, 0.46, z); if (alpha < 0.004) return; const c = Type.get(String(l.v), { size: Math.max(0.72 * S, 34), weight: 700, scale: 1.15 }), high = z * tall[i];
    D.push(at[i][0] - (c.w / 2) * z, at[i][1] - c.middle * high, c.w * z, c.h * high, c.u0, c.v0, c.u1, c.v1, ...INK, alpha, i, 0, 0, 0);
  });
  if (!D.length) return; Type.ready(); into(null); gl.bindBuffer(gl.ARRAY_BUFFER, ink.buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.DYNAMIC_DRAW); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
  use(program("ink", Look.INK_VS, Look.INK_FS), { uTex: { tex: Type.tex }, uSize: [G.W, G.H], uFront: four(front) }); gl.bindVertexArray(ink.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, D.length / 16); gl.disable(gl.BLEND);
}

/* --------------------------------------------------------------------- the scene */
function buffers() {
  const n = new Float32Array(4 * Look.LAMPS), each = (at, size = 4) => ({ at, data: n, size, each: 1, dynamic: true }); bodies = body(Look.lantern(), { iPlace: each(4), iTurn: each(5), iLag: each(6), iLight: each(7) }); threads = mesh({ iA: each(0), iB: each(1), iMore: each(2) });
  const vao = gl.createVertexArray(), buffer = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, 16 * i); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); ink = { vao, buffer };
}
Scene({
  build() { Kit.start(); buffers(); made = Look.bake(); rebuilt = true; },
  size() { Kit.moved(); },
  theme() { tones.clear(); Kit.moved(); },
  step(i, instant) {
    const again = rebuilt && play && i === 7 && step === 7; rebuilt = false; step = i; Kit.moved(); hover.to = 0; tempo.set(1);
    if (again) { play = play.fresh(); script = play.script; time = REST; return; }      // after a lost context the free play goes on with its own heap
    play = i === 7 ? new Tale.Play() : null; script = play ? play.script : Tale.stage(i);
    /* The first picture is the end of its step. Only the first step has nothing to miss, so there the lanterns sway from the beginning */
    if (instant) { time = i || G.calm ? REST : 0; soft.t = 9; if (play) time = script.end + 1; return; }
    time = seen ? -0.5 * smooth(0.15, 1, soften(seen, script.shot(0))) : 0;
  },
  pointer(p) {
    if (!play || !cam) { hover.to = 0; return; }
    const q = cam.project(Tale.place(0)), near = p.on && Math.hypot(p.x - q[0], (p.y - q[1]) * 0.8) < 0.72 * cam.S && play.heap.length > 0; hover.to = near ? 1 : 0; if (!p.click) return;
    if (script.end < time) { const f = play.fresh(); play = f; script = f.script; time = 0; }
    if (near) play.pop(time); else play.push(time); if (G.calm) time = script.end + 1;
  },
  draw(dt) {
    const over = time > script.end && soft.t > 1.6; if (!over) { tempo.to = play ? play.pace(time) : 1; tempo.go(dt); time += dt * tempo.x; Kit.moved(); } if (hover.go(dt)) Kit.moved();
    const now = moment(over ? 0 : dt); if (play && hover.x > 0.002) { const top = now.lamps.find((l) => l.id === (play.heap[0] || {}).id); if (top) { top.light *= 1 + 0.22 * hover.x; top.pos = V.add(top.pos, [0, 0, 0.05 * hover.x]); } }
    seen = now; const more = picture(now); return !over || more;
  },
});
