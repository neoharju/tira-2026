/* A connected component is a solar system. tale.js has the program (union–find) and says where everything is at each moment of a step, look.js has the surfaces and the light,
   and this file asks the story for the present moment, draws it, writes the numbers and takes the clicks.
   One picture: the dust with its shadows in a small picture, then coronas and bodies from the far ones to the near ones, then the lines and the sparks as light, the glow, and the numbers on top. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./tale.js" + VERSION, "./look.js" + VERSION);

const REST = 1e4, N = Tale.N;
let step = 0, time = REST, act = null, play = null, seen = null, worlds = null, grooves = null, quad = null, lines = null, cam = null, rebuilt = false, chosen = -1, near = -1;
const tempo = spring(1, { half: 0.25 }), marks = spring(Array(N).fill(0), { half: 0.10 });      // how fast the story runs (1, except when clicks are waiting), and how strongly each body is marked

/* --------------------------------------------------------------- the colours */
/* Each sun has a light of its own. The three that get a system in the story are far apart: lemon for 3, turquoise for 4, and green for 6 */
const hex = (s) => [1, 3, 5].map((i) => { const v = parseInt(s.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const TINT = ["#5b9cf0", "#3fa9e6", "#a4d64a", "#fae630", "#22c4dc", "#4fd6b8", "#34c38f", "#b9d3ee"].map(hex);
/* The same light where it's weak. Weak yellow would look brown, and weak lime would look olive, so they become cooler there */
const FAR = TINT.map((c, i) => (i === 3 ? [0.36, 0.60, 0.86] : i === 2 ? [0.20, 0.62, 0.50] : c)), MID = TINT.map((c, i) => (i === 3 ? [0.80, 0.93, 1.00] : i === 2 ? [0.42, 0.80, 0.42] : c));
/* The haze around the yellow one is a plain white */
const HAZE = (i) => (i === 3 ? { uCool: [0.52, 0.67, 0.77], uMid: [0.90, 0.95, 0.84] } : {});
/* between its own colour and white */
const PALE = TINT.map((c, i) => (i === 3 ? [0.98, 0.94, 0.20] : V.mix(c, [1, 1, 1], 0.5)));
/* and on the ground of a world, where it's mixed with white */
const SKIN = TINT.map((c, i) => (i === 3 ? [0.93, 0.97, 0.90] : V.mix(c, [1, 1, 1], i === 2 ? 0.55 : 0.34)));
const tone = (i, I) => (I < 0.62 ? V.mix(FAR[i], MID[i], smooth(0.12, 0.62, I)) : V.mix(MID[i], TINT[i], smooth(0.62, 0.92, I)));

/* ------------------------------------------------------------------ the moment */
/* When somebody goes on to the next step while something is still moving, the story runs on quickly until it's there. behind: how far we are away from the place where we should be, in seconds
   of the story, as (a + b * t) * exp(-SOON * t). So neither the place nor the speed jumps */
const SOON = 7.5, behind = { a: 0, b: 0, t: 9 }, ago = () => (behind.a + behind.b * behind.t) * Math.exp(-SOON * behind.t), late = () => behind.t * SOON < 12;
let place = 0, pace = 0;      // where we are in the story, and how fast it runs
function moment() {
  if (!play) { place = clamp(Tale.LINE[step] + clamp(time, 0, step ? act.T : 0) + (late() ? ago() : 0), 0, Tale.last(Tale.LINE)); const { act: a, t } = Tale.story(place), now = a.shot(t); now.names = Tale.labels(a, t); now.turn = place; return now; }
  const q = play.now(time), t = Math.max(0, time - q.at), now = q.act.shot(t); now.names = Tale.labels(q.act, t); now.turn = clamp(time, 0, Math.max(0, play.end)); return now;
}
/* A jump to a far step: the picture that we've seen last stays for a moment and fades away over the new one, as in a film */
const past = { from: null, tex: null, turn: 0, t: 0, long: 0.5, k: 0 };
function remember() {
  picture(past.from); past.from = null; const p = target(`past${(past.turn ^= 1)}`, G.w, G.h, { format: "RGBA8" }); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, p.fbo); gl.blitFramebuffer(0, 0, G.w, G.h, 0, 0, G.w, G.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); past.tex = p; past.t = 0; past.k = 1;
}
/* The two pictures are mixed as light, like two lamps of which one gets darker and the other one brighter. Red goes first and blue goes last, so a white sun that fades becomes ice blue.
   A plain mix of the finished colours would turn it into a grey disc */
function fade() {
  if (past.k < 0.004) return; into(null); gl.enable(gl.BLEND); const share = (x) => [0.75, 0.5, 0.38].map((e) => x ** e), up = share(1 - past.k), down = share(past.k);
  gl.blendFunc(gl.ZERO, gl.SRC_COLOR); use(program("dim", FULL_VS, `${HEAD}uniform vec3 uUp; out vec4 o; void main() { o = vec4(uUp, 1.); }`), { uUp: up }); full();
  gl.blendFunc(gl.ONE, gl.ONE); use(program("past", FULL_VS, `${HEAD}${FILM}uniform sampler2D uPast; uniform vec3 uPage, uUp, uDown; in vec2 vUV; out vec4 o; void main() { vec3 p = srgb(uPage); o = vec4(p * (1. - uUp) + (texture(uPast, vUV).rgb - p) * uDown, 0.); }`), { uPast: past.tex, uPage: G.c.page, uUp: up, uDown: down }); full(); gl.disable(gl.BLEND);
}

/* ------------------------------------------------------------------ one picture */
/* While something moves, a picture has G.q of the full resolution, as the chip can do it. As soon as everything stands still, it gets the full resolution on every chip.
   Then a picture takes longer, but this says nothing about the next motion. So G.q goes back to what it was */
let rest = false, kept = 1, known = "";
function still(on) { if (on === rest) return; rest = on; if (on) { kept = G.q; Kit.many = kept < 0.99 ? 12 : 24; Kit.moved(); } else G.q = Math.max(G.q, kept); }
const four = (list) => { const a = new Float32Array(32); list.forEach((q, i) => a.set(q, 4 * i)); a.vec4 = true; return a; };
const power = (b) => b.heat ** 1.6 * (0.62 + 0.2 * Math.log2(b.n));
const AXES = Array.from({ length: N }, (_, i) => V.unit([0.5 * Math.sin(2.4 * i + 1), 0.35 * Math.cos(1.7 * i), 1]));
const turn = (i, a) => { const Y = AXES[i], e = V.unit(V.cross(Y, [0, 1, 0.2])), f = V.cross(Y, e), X = V.add(V.mul(e, Math.cos(a)), V.mul(f, Math.sin(a))), Z = V.cross(X, Y); return new Float32Array([...X, ...Y, ...Z]); };
function picture(now) {
  const q = rest ? 1 : G.q, w = Math.round(G.w * q), h = Math.round(G.h * q), B = now.bodies; cam = Tale.camera(now.view, { jitter: Kit.jitter, w, h });
  const lit = B.map((b) => { const m = new Map(); for (const [s, k] of b.lights) m.set(s, (m.get(s) || 0) + k); const L = [...m].sort((x, y) => y[1] - x[1]).slice(0, 2); return [L[0] ? L[0][0] : 0, L[0] ? Math.min(1, L[0][1]) : 0, L[1] ? L[1][0] : 0, L[1] ? Math.min(1, L[1][1]) : 0]; });
  const set = { ...cam.set, uBody: four(B.map((b) => [...b.pos, b.r])), uStar: four(B.map((b) => [power(b), b.heat, b.n, 0])), uFar: four(FAR.map((c) => [...c, 0])), uSkin: four(SKIN.map((c) => [...c, 0])), uLit: four(lit), uPixel: (2 * cam.wide) / w };
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  const dust = target("dust", G.w / 3, G.h / 3); into(dust); use(program("dust", RAY_VS, Look.DUST_FS), { ...set, uSize: [G.W, G.H] }); full();
  const disc = four(B.map((b) => [...b.disc, 0, 0])), gap = new Float32Array(40); gap.vec4 = true; now.rings.filter((r) => r.alpha > 0.01).slice(0, 10).forEach((r, i) => gap.set([r.p, r.r, r.alpha * r.whole, 0], 4 * i));
  const pic = target("light", w, h, { depth: true }); into(pic); use(program("back", RAY_VS, Look.BACK_FS), { ...set, uDust: dust, uGroove: grooves, uSize: [G.W, G.H], uDisc: disc, uGap: gap, uUnit: 1 / (cam.S * G.dpr * q), uEdge: [210 * Tale.unit(), 150 * Tale.unit()] }); full();
  /* coronas and bodies, the far ones first */
  const rays = target("rays", 512, 8, { wrap: true }); into(rays); use(program("rays", FULL_VS, Look.RAYS_FS), { uTime: now.turn * 0.55 }); full(); into(pic);
  const deep = (b) => V.dot(V.sub(b.pos, cam.eye), cam.f), order = B.slice().sort((a, b) => deep(b) - deep(a)); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(quad);
  for (const b of order) {
    const more = { ...set, uAt: b.pos, uRadius: b.r, uOwn: TINT[b.id], uMid: MID[b.id], uCool: FAR[b.id], uPale: PALE[b.id], uTime: now.turn * 0.55, uSeed: b.id * 7.3, uMe: b.id, uPulse: now.pulse[b.id] + 1.7 * marks.x[b.id], uMark: marks.x[b.id] };
    if (b.heat > 0.02) { use(program("corona", Look.BODY_VS, Look.CORONA_FS), { ...more, ...HAZE(b.id), uGrow: 5.5, uPower: power(b), uFull: [w, h], uRays: rays }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    use(program("body", Look.BODY_VS, Look.BODY_FS), { ...more, uGrow: 1.3 + 0.5 * marks.x[b.id], uHeat: b.heat, uTurn: turn(b.id, b.spin), uAir: [0.5, 0, 0.35, 0.12, 0.9, 1, 0.3, 0][b.id], uPaint: worlds[b.id].paint, uRelief: worlds[b.id].relief }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /* now their depths, so that the lines can pass behind them */
  gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(false, false, false, false);
  for (const b of B) { use(program("depth", Look.BODY_VS, Look.DEPTH_FS), { ...set, uAt: b.pos, uRadius: b.r, uGrow: 1.1 }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  gl.colorMask(true, true, true, true); Kit.w = w; Kit.h = h; Kit.main = pic;
  Kit.add(() => { strokes(now, w, h, G.dpr * q); gl.bindVertexArray(quad); for (const m of now.beams) if (m.spark > 0.01) { use(program("spark", Look.SPARK_VS, Look.SPARK_FS), { ...set, uAt: Tale.bow(B[m.a], B[m.b], m.head), uRadius: 0.55, uOwn: [0.45, 0.75, 1].map((x) => x * m.spark) }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } });
  use(program("show"), { uDiscs: four(B.map((b) => cam.disc(b.pos, b.r))) }); const more = Kit.show({ glow: 0.12, rim: 50 * Tale.unit(), wide: 0.62, lift: 1 }); write(now); fade(); return more;
}
/* The orbits and the ways of light, as strips of a few pixels */
const STRIP = 9, ROOM = 60000, data = new Float32Array(ROOM);
function strokes(now, w, h, px) {       // px: pixels for one CSS pixel
  let n = 0; const M = cam.m, starts = [];
  const line = (P) => {           // P: [[x, y, z, light, half width in CSS pixels, colour], …]
    if (P.length < 2 || n + P.length * 2 * STRIP > ROOM) return; const C = P.map(([x, y, z]) => [0, 1, 2, 3].map((j) => M[j] * x + M[4 + j] * y + M[8 + j] * z + M[12 + j])), first = n / STRIP;
    P.forEach((p, i) => { const a = C[Math.max(0, i - 1)], b = C[Math.min(P.length - 1, i + 1)], c = C[i]; let dx = (b[0] / b[3] - a[0] / a[3]) * w, dy = (b[1] / b[3] - a[1] / a[3]) * h; const l = Math.hypot(dx, dy) || 1, half = Math.max(0.55, p[4] * px), thin = (p[4] * px) / half, k = (2 * (half + 1)) / l;      // a line can't be thinner than a pixel, so it gets darker instead
      dx *= k; dy *= k; for (const s of [-1, 1]) { data.set([c[0] - (s * dy * c[3]) / w, c[1] + (s * dx * c[3]) / h, c[2], c[3], s, half, ...p[5].map((q) => q * p[3] * thin)], n); n += STRIP; } });
    starts.push([first, n / STRIP - first]);
  };
  const colour = (r) => (I) => V.mix(tone(r.tint[0], I), tone(r.tint[1], I), r.tint[2]);
  /* a line ends softly where it comes near a body, so it never seems to grow out of one: 0 at the surface, and 1 a little away from it */
  const open = (p, own) => { let k = 1; for (const b of now.bodies) if (b.id !== own) k *= smooth(b.r + 0.02, b.r + 0.24, Math.hypot(p[0] - b.pos[0], p[1] - b.pos[1], p[2] - b.pos[2])); return k; };
  const trail = Array(N).fill(0); for (const r of now.trails) trail[r.i] = Math.max(trail[r.i], r.alpha);
  for (const r of now.rings) {
    if (r.alpha < 0.004) continue; const o = now.bodies[r.p].pos, b = now.bodies[r.i], z = b.pos[2] - o[2], me = cam.disc(b.pos, b.r), c = colour(r), P = [];
    for (let k = 0; k <= 200; k++) { const psi = (k / 200) * 2 * Math.PI, faint = (0.10 + 1.0 * Math.exp(-psi * 1.05)) * smooth(2 * Math.PI, 5.6, psi) + 0.07, q = Tale.polar(r.r, r.f - psi), at = [o[0] + q[0], o[1] + q[1], o[2] + z * Math.exp(-psi * 2)], s = cam.project(at), free = smooth(me[2] + 1, me[2] + 9, Math.hypot(s[0] - me[0], s[1] - me[1])); P.push([...at, r.alpha * faint * free * open(at, r.i) * (1 - trail[r.i] * smooth(1.5, 0.5, psi)), 0.50 + 0.45 * Math.exp(-psi * 1.4), c(1.25 * faint)]); } line(P);
  }
  for (const r of now.trails) {      // bright behind the body, and fading along the way
    const o = now.bodies[r.p].pos, b = now.bodies[r.i], me = cam.disc(b.pos, b.r), c = colour(r), Q = r.path.map(([f, l, z]) => V.add(V.add(o, Tale.polar(l, f)), [0, 0, z])), P = []; let far = 0; const all = Q.reduce((s, q, k) => (k ? s + V.len(V.sub(q, Q[k - 1])) : 0), 0);
    for (let k = Q.length - 1; k >= 0; k--) { if (k < Q.length - 1) far += V.len(V.sub(Q[k], Q[k + 1])); const s = cam.project(Q[k]), light = (0.12 + 0.98 * Math.exp(-far * 0.62)) * smooth(0, 1.6, all - far); P.push([...Q[k], r.alpha * light * smooth(me[2] + 1, me[2] + 9, Math.hypot(s[0] - me[0], s[1] - me[1])) * open(Q[k], r.i), 0.50 + 0.55 * Math.exp(-far * 0.8), c(1.25 * light)]); } line(P);
  }
  for (const m of now.beams) { const P = []; for (let k = 0; k <= 60; k++) { const u = (k / 60) * m.head; const run = m.spark * Math.exp(-(m.head - u) * 5); P.push([...Tale.bow(now.bodies[m.a], now.bodies[m.b], u), m.alpha * (0.26 + 0.74 * u * u + 0.80 * run), 0.75 + 0.45 * u + 0.5 * run, V.mix([0.36, 0.68, 1], [0.86, 0.95, 1], Math.min(1, u + run))]); } line(P); }      // brighter towards the sun, so it has a direction
  if (!n) return; gl.bindVertexArray(lines.vao); gl.bindBuffer(gl.ARRAY_BUFFER, lines.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n); use(program("line", Look.LINE_VS, Look.LINE_FS)); for (const [a, c] of starts) gl.drawArrays(gl.TRIANGLE_STRIP, a, c);
}
/* The numbers stand beside the bodies, always upright. The number of a sun is a little larger */
function write(now) { Type.put(now.bodies.map((b, i) => { const p = Tale.beside(cam.disc(b.pos, b.r), b.heat, now.names[i]); return { s: String(i), x: p[0], y: p[1], size: Math.round(Tale.digit(b.heat) * (1 + 0.14 * Math.max(0, marks.x[i]))), weight: 650, alpha: now.focus[i], halo: 0.35, color: V.mix([1, 1, 1], G.c.cur, marks.x[i]) }; })); }

/* --------------------------------------------------------------------- the scene */
/* The body at a point of the picture: on it, near it, or on its number */
function under(x, y) { let best = -1, least = 1; seen.bodies.forEach((b, i) => { const d = cam.disc(b.pos, b.r), n = Tale.beside(d, b.heat, seen.names[i]), a = Math.hypot(x - d[0], y - d[1]) / (d[2] + 14), c = Math.max(Math.abs(x - n[0]) / (n[2] + 7), Math.abs(y - n[1]) / (n[3] + 7)), k = Math.min(a, c); if (k < least) { least = k; best = i; } }); return best; }
const mark = () => { marks.to = Array.from({ length: N }, (_, i) => (i === chosen ? 1 : i === near ? 0.4 : 0)); };
Scene({
  longest: 0.12,      // the state depends on the time only, so on a slow machine a long step does no harm, and the story keeps its speed
  build() {
    Kit.start(); program("show", FULL_VS, Look.SHOW_FS); worlds = Look.bake(); grooves = target("grooves", 2048, 1, { mips: true, wrap: true }); into(grooves); use(program("groove", FULL_VS, Look.GROOVE_FS)); full(); smaller(grooves); quad = gl.createVertexArray(); const vao = gl.createVertexArray(), buffer = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    [[4, 0], [2, 16], [3, 24]].forEach(([n, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 4 * STRIP, at); }); gl.bindVertexArray(null); lines = { vao, buffer }; rebuilt = true;
  },
  size() { const k = `${G.w} ${G.h}`; if (rest && k === known) return; known = k; Kit.moved(); },      // this is also called when only G.q is different, and then a picture at rest just goes on
  theme() { Kit.moved(); },
  step(i, instant) {
    const again = rebuilt && play && i === 6 && step === 6; if (rebuilt) { past.k = 0; past.from = null; } rebuilt = false; Kit.moved(); if (again) { play.work(Math.max(0, time), Infinity); time = Math.max(time, play.end); return; }      // after a lost context the free play goes on with its own systems
    const here = !play ? place : play.fresh ? 0 : -1, way = (i === 6 ? 0 : Tale.LINE[i]) - here; step = i; chosen = near = -1; mark(); tempo.set(1); play = i === 6 ? new Tale.Play() : null; act = play ? null : Tale.stage(i); behind.t = 9;
    if (instant || !seen) { time = instant || play || !i ? REST : 0; past.k = 0; past.from = null; return; }      // no picture yet: the page asks for the beginning of this step
    if (here >= 0 && Math.abs(way) < 1e-3 && !past.from) { time = 0; if (!play) Object.assign(behind, { a: 0, b: pace - 1, t: 0 }); }      // the next step, as usual
    else if (here >= 0 && way > 0 && way < 7.5 && !play && !past.from) { time = 0; Object.assign(behind, { a: -way, b: pace - 1 - SOON * way, t: 0 }); }
    else { past.from ||= seen; past.long = play ? 0.9 : 0.55; time = -0.6 * past.long; }
  },
  pointer(p) {
    if (!play || !cam || !seen) return; near = p.on ? under(p.x, p.y) : -1; if (p.click && time > REST / 2) { time = 0; play.rewind(); }
    if (p.click && near >= 0) { postMessage({ type: "say", text: play.click(near) }); chosen = play.mark ?? -1; if (G.calm) { play.work(Math.max(0, time), Infinity); time = play.end + 1; } } mark(); if (marks.go(1e-4)) Kit.moved();
  },
  draw(dt) {
    if (past.from) remember(); if (past.k) { past.t += dt; past.k = 1 - smooth(0, past.long, past.t); }
    if (play) play.work(Math.max(0, time)); const over = time > (play ? play.end : act.T) && !past.k && !late(), was = place;
    if (!over) { tempo.to = play ? Math.min(2.6, 1 + 0.5 * play.waiting(time)) : 1; tempo.go(Math.min(dt, 0.05)); time += dt * tempo.x; behind.t += dt; Kit.moved(); } if (marks.go(Math.min(dt, 0.05))) Kit.moved(); still(over);
    seen = moment(); pace = over ? 0 : (place - was) / dt; if (play && !over && cam) { const n = G.pointer.on ? under(G.pointer.x, G.pointer.y) : -1; if (n !== near) { near = n; mark(); } }      // the bodies move under the pointer
    const more = picture(seen), left = over && Tale.prepare(8); return !over || more || left;      // while everything is still, there's time to plan the numbers of the next steps
  },
});
