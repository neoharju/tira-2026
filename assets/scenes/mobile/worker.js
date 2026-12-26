/* A balanced tree is a balanced mobile. tree.js moves it, look.js has the lights and the shaders, shapes.js the outlines. This file draws.

   The passes of one picture:  shade (half size: both shadows)  →  glow (small: the light of the marks on the wall)  →  front (full size, linear
   light: rods, wires, plates with smooth edges)  →  bloom (quarter)  →  last (wall, shadows, front, film)  →  the signs with the heights.
   The wall is drawn once for each size and theme. When nothing moves, nothing is drawn. */
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "./shapes.js" + VERSION, "./tree.js" + VERSION, "./look.js" + VERSION);

const LENS = 2600, HERE = [0, 225]; // the distance of the camera, and the middle of the mobile in the world
const ARM = 14, LOOP = 17, HALF = 9, EYE = 11, WIRE = 5, EYELET = 7, NODE = LOOP + ARM + HALF + ARM + LOOP + EYE + WIRE + EYELET + HALF + EYELET, THREADS = 5, THREAD = WIRE + EYE, POINTS = 7 * NODE + THREADS * THREAD;
const data = new Float32Array(POINTS * 32), loops = new Float32Array(7 * 3 * 10), glows = { at: new Float32Array(192), colour: new Float32Array(192), n: 0 };
let shapes, softs, digits, tubes, look, wallOld = true, fields = null, last = null, U = {}, paints = {};

/* ------------------------------------------------------------ made at the start */
function layers(n, count, format) { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, format, n, n, count); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); return { tex: t, kind: gl.TEXTURE_2D_ARRAY }; }
function build() {
  if (!Mobile.list) Mobile.start(); Mobile.lively = !G.calm; wallOld = true; seen = "";
  const fbo = gl.createFramebuffer(), draw = (t, n, layer) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t.tex, 0, layer); gl.viewport(0, 0, n, n); full(); };
  shapes = layers(SHAPE, 7, gl.RGBA16F); softs = layers(SOFTNESS, 56, gl.R16F); digits = layers(DIGIT, 7, gl.R16F); gl.disable(gl.BLEND);
  VALUES.forEach((v, i) => { use(program("shape", FULL_VS, SHAPE_FS), { uP: Float32Array.from(outlineOf(v).flat()) }); draw(shapes, SHAPE, i); });
  VALUES.forEach((v, i) => BLUR.forEach((r, k) => { use(program("soft", FULL_VS, SOFT_FS), { uShape: shapes, uLayer: i, uR: r }); draw(softs, SOFTNESS, i * 8 + k); }));
  gl.deleteFramebuffer(fbo); fields ||= VALUES.map(digitField); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, digits.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); fields.forEach((f, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, DIGIT, DIGIT, 1, gl.RED, gl.FLOAT, f));
  makeTubes(); size();
}
/* Each node has the same number of points, so the triangles between them are made once. A strip is a row of points. */
function makeTubes() {
  const tri = (I, row) => { for (let i = 0; i + 1 < row.length; i++) { const a = 2 * row[i], b = 2 * row[i + 1]; I.push(a, a + 1, b, b, a + 1, b + 1); } }, row = (from, n) => Array.from({ length: n }, (_, i) => from + i), I = []; look = { back: [], front: [], thread: [], wire: [], arms: [] };
  const part = (rows) => { const at = I.length; rows.forEach((r) => tri(I, r)); return [I.length - at, at * 2]; };
  for (let i = 0; i < 7; i++) { const o = i * NODE, B = LOOP + ARM + HALF, C = B + ARM + LOOP, F = C + EYE + WIRE + EYELET; look.back.push(part([row(o, B), row(o + B, ARM + LOOP), row(o + C, EYE), row(o + C + EYE, WIRE), row(o + C + EYE + WIRE, EYELET)])); look.front.push(part([row(o + F, HALF), row(o + F + HALF, EYELET)])); look.wire.push(part([row(o + C + EYE, WIRE)])); look.arms.push(part([row(o + LOOP, ARM), row(o + B, ARM)])); }
  for (let i = 0; i < THREADS; i++) { const o = 7 * NODE + i * THREAD; look.thread.push(part([row(o, WIRE), row(o + WIRE, EYE)])); }
  look.shade = part([...Array.from({ length: 7 }, (_, i) => { const o = i * NODE, B = LOOP + ARM + HALF, C = B + ARM + LOOP; return [[...row(o + LOOP, ARM), ...row(o + B, ARM)], row(o + C + EYE, WIRE)]; }).flat(), ...Array.from({ length: THREADS }, (_, i) => row(7 * NODE + i * THREAD, WIRE))]);
  const vao = gl.createVertexArray(), buffer = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16); }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW);
  const ring = gl.createVertexArray(), more = gl.createBuffer(); gl.bindVertexArray(ring); gl.bindBuffer(gl.ARRAY_BUFFER, more); gl.bufferData(gl.ARRAY_BUFFER, loops.byteLength, gl.DYNAMIC_DRAW); [4, 2, 4].forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, [0, 16, 24][i]); gl.vertexAttribDivisor(i, 1); }); gl.bindVertexArray(null);
  tubes = { vao, buffer, ring, more };
}
let seen = "";
function size() { const now = `${G.W} ${G.H} ${G.dpr}`; if (now === seen) return; seen = now; Mobile.size(G.W, G.H); wallOld = true; if (Mobile.tree) { if (Mobile.quiet) Mobile.set(Mobile.step); else Mobile.look(Mobile.tree, 0); } theme(); }
function theme() { wallOld = true; for (const v of VALUES) paints[v] = paintOf(v); }

/* ----------------------------------------------------------------- the tubes */
let at = 0; // the next point
function point(x, y, z, half, tx, ty, tz, e, alpha, kind, u0, u1) { for (let side = -1; side < 2; side += 2) { const i = at * 32 + (side > 0 ? 16 : 0); data[i] = x; data[i + 1] = y; data[i + 2] = z; data[i + 3] = half; data[i + 4] = tx; data[i + 5] = ty; data[i + 6] = tz; data[i + 7] = side; data[i + 8] = e[0]; data[i + 9] = e[1]; data[i + 10] = e[2]; data[i + 11] = e[3]; data[i + 12] = alpha; data[i + 13] = kind; data[i + 14] = u0; data[i + 15] = u1; } at++; }
/* A small lamp on a glowing piece, for its light on the wall */
function shine(x, y, z, colour, power) { if (glows.n >= 48 || power < 0.004) return; const i = 4 * glows.n++, v = Mobile.view, k = 1 / (1 + U.L.wall * v.s.x / LENS), X = (v.x.x + x * v.s.x - G.W / 2) * k + G.W / 2, Y = (v.y.x + y * v.s.x - G.H / 2) * k + G.H / 2; glows.at.set([X, Y, ((U.L.wall * 0.36 + z * 0.4) * v.s.x) ** 2, power], i); glows.colour.set(colour, i); }
/* The light of a rod itself. q: from 0 in its middle to 1 at the plate below, side: which arm */
const NONE = [0, 0, 0, 0], MINE = [0, 0, 0, 0];
function own(n, side, q) {
  const from = Math.max(n.way[0].a.x * Math.min(1, n.way[0].p.x * 9), n.way[1].a.x * Math.min(1, n.way[1].p.x * 9)), w = side < 0 ? null : n.way[side], run = w ? w.p.x * 1.1 : 0, l = w ? Math.max(w.a.x * (1 - smooth(run - 0.09, run, q)), q < 0.004 ? from : 0) : from, b = n.bad.x, k = n.level.x, top = Math.max(l, b, k), a = smooth(0.26, 0.74, 2 * top - l - b - k); if (a < 0.003) return NONE;
  // two colours never mix, because blue and red would give violet: the first one goes out, and then the other one comes. A weak red on steel would be brown, so the change is quick
  const c = top === l ? G.c.cur : top === b ? G.c.bad : G.c.ok; for (let i = 0; i < 3; i++) MINE[i] = c[i]; MINE[3] = a; return MINE;
}
/* Long rods are a little thicker */
const thick = (n) => 1.28 + 0.0011 * (n.arm[0].x + n.arm[1].x);
function rod(n) {
  const [al, ar] = [n.arm[0].x, n.arm[1].x], c = Math.cos(n.th), s = Math.sin(n.th), ce = Math.cos(n.eta), se = Math.sin(n.eta), half = thick(n), on = n.on.x, B = n.B, R = SIZE.mid, E = SIZE.end, below = [n.kids[0], n.kids[1]].map((v) => (v ? Mobile.N[v].len.x : 0));
  const put = (X, Y, U, V, e, u0 = 1, u1 = 1) => { const a = X * c - Y * s, b = U * c - V * s; point(B.x + a * ce, B.y + X * s + Y * c, B.z + a * se, half, b * ce, U * s + V * c, b * se, e, on, 0, u0, u1); };
  const drops = [al, ar].map((a) => 1.5 + 0.035 * a), slopes = [al, ar].map((a, i) => Math.atan(2 * drops[i] / a));
  const ring = (k) => { const g = slopes[k], q = k ? 1 : -1, a = k ? ar : al, X = q * (a - E * Math.sin(g)), Y = 2 * R + drops[k] + E * Math.cos(g), e = own(n, k, a / (a + below[k] + 1)); for (let i = 0; i < LOOP; i++) { const t = i / (LOOP - 1), b = k ? g + 5.75 * t : -g - 5.75 * (1 - t); put(X + E * Math.sin(b), Y - E * Math.cos(b), Math.cos(b), Math.sin(b), e); } };
  const arm = (k) => { const a = k ? ar : al; for (let i = 0; i < ARM; i++) { const t = i / (ARM - 1), x = k ? t : 1 - t, X = (k ? 1 : -1) * x * a, V = (k ? 1 : -1) * 2 * drops[k] * x / a, l = Math.hypot(1, V), e = own(n, k, x * a / (a + below[k] + 1)); put(X, 2 * R + drops[k] * x * x, 1 / l, V / l, e, X + al, ar - X); if (e[3] > 0.01 && i % 3 === 1 && n.bad.x < 0.01) shine(B.x + X * c * ce, B.y + X * s + 14, B.z, e, e[3] * on * a / 260); } };
  const mid = (from) => { const e = own(n, -1, 0); for (let i = 0; i < HALF; i++) { const b = from - Math.PI * i / (HALF - 1); put(R * Math.sin(b), R - R * Math.cos(b), -Math.cos(b), -Math.sin(b), e); } };
  ring(0); arm(0); mid(Math.PI); arm(1); ring(1); return () => mid(0);
}
/* The wire goes from the end of the rod straight to the plate, also while the plate is still on its way to a new rod: so the wire pulls it there */
function wire(n) {
  const p = n.par, end = p && (n.side ? p.R : p.L), on = n.on.x * n.line.x, H = p ? { x: end.x, y: end.y + SIZE.end, z: end.z } : n.H, T = n.T, L = Math.hypot(T.x - H.x, T.y - H.y) || 1, dx = (T.x - H.x) / L, dy = (T.y - H.y) / L, half = 0.62, r = 5.4, near = 1 - smooth(8, 60, Math.hypot(n.ox.x, n.oy.x)), low = L - 10; // on its way to a new rod, a wire is plain steel
  const e = (q) => { if (!p || near <= 0) return NONE; const c = own(p, n.side, (p.arm[n.side].x + q * L) / (p.arm[n.side].x + L + 1)); if (near < 1 && c !== NONE) c[3] *= near; return c; };
  const circle = (x, y, z, r, from, to, count, e, alpha) => { for (let i = 0; i < count; i++) { const b = from + (to - from) * i / (count - 1), s = Math.sin(b), c = Math.cos(b); point(x + r * (dy * s - dx * c), y + r * (-dx * s - dy * c), z, half, dy * c + dx * s, -dx * c + dy * s, 0, e, alpha, 1, 1, 1); } };
  circle(H.x, H.y, H.z, 2.7, Math.PI, 3 * Math.PI, EYE, e(0), p ? on : 0);
  const a = p ? 2.7 : 0; for (let i = 0; i < WIRE; i++) { const q = a + (low - a) * i / (WIRE - 1); point(H.x + dx * q, H.y + dy * q, mix(H.z, T.z, q / L), half, dx, dy, 0, e(q / L), on, 1, q - a, low - q); }
  const X = T.x - dx * 4.6, Y = T.y - dy * 4.6; circle(X, Y, T.z, r, 0, Math.PI, EYELET, e(1), on); return () => circle(X, Y, T.z, r, Math.PI, 2 * Math.PI, EYELET, e(1), on);
}
function gather() {
  at = 0; glows.n = 0; let m = 0;
  Mobile.list.forEach((n, i) => {
    at = i * NODE; if (!n.here || n.on.x < 0.003) { data.fill(0, at * 32, (at + NODE) * 32); loops.fill(0, m, (m += 30)); return; }
    const a = rod(n), b = wire(n); a(); b(); const half = thick(n), s = Math.sin(n.th), c = Math.cos(n.th);
    const loop = (x, y, z, r, side) => { const a = side < 0 ? 0 : n.arm[side].x, k = side < 0 ? 0 : n.kids[side], e = own(n, side, a / (a + (k ? Mobile.N[k].len.x : 0) + 1)); loops[m] = x; loops[m + 1] = y; loops[m + 2] = z; loops[m + 3] = r; loops[m + 4] = half; loops[m + 5] = n.on.x; loops.set(e, m + 6); m += 10; };
    loop(n.B.x - SIZE.mid * s, n.B.y + SIZE.mid * c, n.B.z, SIZE.mid, -1); loop(n.L.x, n.L.y, n.L.z, SIZE.end, 0); loop(n.R.x, n.R.y, n.R.z, SIZE.end, 1);
    const mark = Math.max(n.cur.x, n.ok.x); if (mark > 0.01) { const col = [0, 1, 2].map((k) => G.c.cur[k] * n.cur.x + G.c.ok[k] * n.ok.x).concat(1); for (const [x, y] of [[-46, 0], [46, 0], [0, -34], [0, 34]]) shine(n.C.x + x, n.C.y + y, n.C.z, col, 0.20 * n.on.x); }
  });
  for (let i = 0; i < THREADS; i++) {
    at = 7 * NODE + i * THREAD; const w = Mobile.threads[i]; if (!w) { data.fill(0, at * 32, (at + THREAD) * 32); continue; } const y0 = w.short ? w.from : SIZE.ceiling, a = w.a.x, L = Math.hypot(w.x - w.top, w.y - y0) || 1, dx = (w.x - w.top) / L, dy = (w.y - y0) / L;
    for (let k = 0; k < WIRE; k++) { const q = Math.max(0, L - 10) * k / (WIRE - 1); point(w.top + dx * q, y0 + dy * q, w.z, 0.62, dx, dy, 0, NONE, a, 1, q, L - 10 - q); }
    for (let k = 0; k < EYE; k++) { const b = 2 * Math.PI * k / (EYE - 1); point(w.x - dx * 4.6 + 5.4 * Math.sin(b), w.y - dy * 4.6 - 5.4 * Math.cos(b), w.z, 0.62, Math.cos(b), Math.sin(b), 0, NONE, a, 1, 1, 1); }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, tubes.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); gl.bindBuffer(gl.ARRAY_BUFFER, tubes.more); gl.bufferSubData(gl.ARRAY_BUFFER, 0, loops);
}

/* --------------------------------------------------------------- the picture */
const day = (s) => (G.dark ? s : s.replace(HEAD, `${HEAD}#define DAY\n`)), prog = (n, v, f) => program(`${n}${G.dark ? "" : "-day"}`, v, day(f));
const quad = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
function axes(n) { const roll = n.psi, yaw = 14 * DEG * Math.tanh(n.chi / (14 * DEG)), c = Math.cos(roll), s = Math.sin(roll), a = Math.cos(yaw), b = Math.sin(yaw); return [[c * a, -s * a, b], [s, c, 0]]; }
function uniforms() {
  const L = LIGHTS[G.dark ? "dark" : "light"], v = Mobile.view, near = (p) => [p[0] + HERE[0], p[1] + HERE[1], p[2]], k = Mobile.k;
  U = { L, common: { uView: [v.s.x, v.x.x, v.y.x, LENS], uSize: [G.W, G.H, G.dpr] },
    light: { uKeyAt: near(L.key), uSideAt: near(L.side), uIrrKey: L.irrKey, uIrrSide: L.irrSide, uIrrAir: L.irrAir, uBoxKey: L.boxKey, uBoxSide: L.boxSide, uSky: L.sky, uGround: L.ground, uBack: L.back, uPool: [G.W * mix(0.47, 0.455, k), G.H * mix(0.45, 0.47, k), ...(k > 0.5 ? [G.W * 0.50, G.H * 0.56] : [G.H * 0.56, G.W * (G.dark ? 0.56 : 0.80)])], uTurn: [Math.cos(mix(66, 11, k) * DEG), Math.sin(mix(66, 11, k) * DEG)] },
    lamps: [{ uLamp: near(L.key), uDeep: [L.lamp[0], L.wall], uWhich: 0 }, { uLamp: near(L.side), uDeep: [L.lamp[1], L.wall], uWhich: 1 }] };
}
/* The light that film() turns into the colour of the page: above 0.8 it takes back the shoulder of the film */
const pageIn = () => { const c = G.c.page, hi = Math.max(...c), x = hi < 0.8 ? hi : 0.8 - 0.2 * Math.log(1 - (hi - 0.8) / 0.2); return c.map((v) => v * x / hi); };
/* The wall is a little larger than the picture, because the camera moves */
const MORE = 0.12, wallTarget = () => target("wall", G.w * (1 + 2 * MORE) * 0.8, G.h * (1 + 2 * MORE) * 0.8);
function wallPass() {
  const t = wallTarget(); if (!wallOld) return t; wallOld = false; into(t); gl.disable(gl.BLEND);
  use(prog("wall", FULL_VS, WALL_FS), { ...U.light, uRect: [-MORE * G.W, -MORE * G.H, G.W * (1 + MORE), G.H * (1 + MORE)], uSide: [G.W * mix(0.56, 0.545, Mobile.k), G.H * mix(0.56, 0.575, Mobile.k), G.W * mix(0.54, 0.485, Mobile.k), G.H * mix(0.50, 0.57, Mobile.k)], uDark: G.dark }); full(); return t;
}
function shadePass(nodes) {
  const q = 0.5 * clamp(G.q * 1.15, 0.5, 1), t = target("shade", G.w * q, G.h * q); into(t); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.SRC_ALPHA);
  for (const lamp of U.lamps) {
    const p = use(program("shade-plate", SHADE_PLATE_VS, SHADE_PLATE_FS), { ...U.common, ...lamp, uSoft: softs }); gl.uniform4fv(p.u.uBlur, BLUR);
    for (const n of nodes) { const [X, Y] = axes(n); gl.uniform3f(p.u.uC, n.C.x, n.C.y, n.C.z); gl.uniform3fv(p.u.uX, X); gl.uniform3fv(p.u.uY, Y); gl.uniform1f(p.u.uLayer, VALUES.indexOf(n.v)); gl.uniform1f(p.u.uAlpha, n.on.x); gl.uniform3fv(p.u.uTrace, paints[n.v].map((c, i) => 0.02 + U.L.trace * c * (n.v === 9 ? [0.66, 1.02, 1.5][i] : 1))); quad(); } // the trace of yellow leans to green, so that its shadow isn't warm
    use(program("shade-tube", SHADE_TUBE_VS, SHADE_TUBE_FS), { ...U.common, ...lamp }); gl.bindVertexArray(tubes.vao); gl.drawElements(gl.TRIANGLES, look.shade[0], gl.UNSIGNED_SHORT, look.shade[1]);
    use(program("shade-loop", SHADE_LOOP_VS, SHADE_LOOP_FS), { ...U.common, ...lamp }); gl.bindVertexArray(tubes.ring); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 21);
  }
  gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); return t;
}
function glowPass() { const t = target("glow", G.w / 8, G.h / 8); into(t); use(program("glow", FULL_VS, GLOW_FS), { uSize: U.common.uSize, uE: glows.at, uEC: glows.colour, uCount: glows.n, uPower: U.L.glow }); full(); return t; }
/* Each sheet is rolled a little, and each one in another direction: x and y of this direction, a weak bend across it, and a small wave */
const BEND = [[0.17, 0.15, 0.05, 0.04], [0.22, 0.10, 0.05, -0.04], [0.15, 0.17, 0.04, 0.04], [0.20, 0.13, 0.05, -0.03], [0.16, 0.19, 0.05, 0.03], [0.19, 0.14, 0.04, -0.04], [0.23, 0.10, 0.05, 0.03]];
function frontPass(nodes) {
  const t = target("front", G.w, G.h, { near: true }), L = U.L, plate = prog("plate", PLATE_VS, PLATE_FS), tube = prog("tube", TUBE_VS, TUBE_FS); into(t); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  use(tube, { ...U.common, ...U.light, uSteel: L.steel, uWire: L.wire, uShine: L.shine }); use(plate, { ...U.common, ...U.light, uShape: shapes, uDigit: digits, uInk: L.ink, uPx: 1 / (U.common.uView[0] * G.dpr), uShine: L.shine, uCur: G.c.cur, uOk: G.c.ok });
  // first the halo of the glowing rods, so that it's behind everything
  gl.useProgram(tube.p); gl.uniform1f(tube.u.uHalo, 15); gl.uniform1f(tube.u.uCore, L.core); gl.bindVertexArray(tubes.vao); gl.blendEquation(gl.MAX);
  for (const n of nodes) if (n.bad.x + n.level.x + n.way[0].a.x + n.way[1].a.x > 0.01) { const part = look.arms[VALUES.indexOf(n.v)]; gl.drawElements(gl.TRIANGLES, part[0], gl.UNSIGNED_SHORT, part[1]); for (const k of [0, 1]) if (n.kids[k]) { const q = look.wire[VALUES.indexOf(n.kids[k])]; gl.drawElements(gl.TRIANGLES, q[0], gl.UNSIGNED_SHORT, q[1]); } }
  gl.uniform1f(tube.u.uHalo, 0); use(prog("halo-loop", HALO_LOOP_VS, HALO_LOOP_FS), { ...U.common, uHalo: 15, uShine: L.shine }); gl.bindVertexArray(tubes.ring); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 21); gl.blendEquation(gl.FUNC_ADD);
  const lines = (part) => { gl.useProgram(tube.p); gl.bindVertexArray(tubes.vao); gl.drawElements(gl.TRIANGLES, part[0], gl.UNSIGNED_SHORT, part[1]); };
  for (const n of [...nodes].sort((a, b) => a.C.z - b.C.z)) {
    const i = VALUES.indexOf(n.v), [X, Y] = axes(n); lines(look.back[i]); gl.useProgram(plate.p); const u = plate.u, marked = n.cur.x + n.ok.x > 0.003;
    gl.uniform3f(u.uC, n.C.x, n.C.y, n.C.z); gl.uniform3fv(u.uX, X); gl.uniform3fv(u.uY, Y); gl.uniform4f(u.uPaint, ...paints[n.v], n.on.x); gl.uniform4f(u.uMark, n.cur.x, n.ok.x, 0, 0); gl.uniform4fv(u.uBend, BEND[i]); gl.uniform1f(u.uKeep, smooth(6.2, 9, n.v) * 0.85); gl.uniform2f(u.uLayer, i, i); gl.uniform1f(u.uReach, marked ? 101 : 80); quad(); lines(look.front[i]);
  }
  for (let i = 0; i < Math.min(THREADS, Mobile.threads.length); i++) lines(look.thread[i]); gl.disable(gl.BLEND); return t;
}
function bloomPass(front) {
  const a = target("bloomA", G.w / 4, G.h / 4), b = target("bloomB", G.w / 4, G.h / 4), blur = program("blur", FULL_VS, BLUR_FS); into(b); use(program("down", FULL_VS, DOWN_FS), { uT: { tex: front.tex }, uStep: [1 / front.w, 1 / front.h] }); full();
  for (const k of [1, 2.2]) { into(a); use(blur, { uT: b, uStep: [k / a.w, 0] }); full(); into(b); use(blur, { uT: a, uStep: [0, k / a.h] }); full(); } return b;
}
/* The heights of both subtrees, below the middle of the rod: the point is below the loop, and each number is on its own side */
function signs(nodes) {
  const v = Mobile.view, big = Mobile.k > 0.5 ? 15 : 13, list = [], calm = G.dark ? G.c.soft.map((c, i) => mix(c, G.c.ink[i], 0.42)) : G.c.soft; // on the lit wall, the soft grey needs a little more light
  for (const n of nodes) {
    const a = n.sign.x * n.on.x; if (a < 0.01) continue; const k = 1 / (1 - n.B.z * v.s.x / LENS), x = G.W / 2 + (v.x.x + n.B.x * v.s.x - G.W / 2) * k, y = G.H / 2 + (v.y.x + (n.B.y + 2 * SIZE.mid) * v.s.x - G.H / 2) * k + big * 0.98, [l, r] = n.heights, bad = Math.abs(l - r) > 1, o = { size: big, weight: bad ? 680 : 590, color: bad ? G.c.bad : calm, alpha: bad ? smooth(0.3, 0.7, a) : a, halo: 0.6 };
    list.push({ ...o, s: String(l), x: x - big * 0.36, y, align: "right" }, { ...o, s: "·", x, y }, { ...o, s: String(r), x: x + big * 0.36, y, align: "left" });
  }
  Type.put(list);
}
function draw(dt) {
  if (Mobile.lively === G.calm) { Mobile.lively = !G.calm; if (G.calm) { Mobile.air = 0; Mobile.airTime = 99; Mobile.set(Mobile.step); } else Mobile.breath(); }
  const on = Mobile.run(dt), nodes = Mobile.list.filter((n) => n.here && n.on.x > 0.003); uniforms(); const wall = wallPass(); gather(); const shade = shadePass(nodes), glow = glowPass(), front = frontPass(nodes), bloom = bloomPass(front), L = U.L, v = Mobile.view, b = Mobile.base, zoom = 1 + 0.5 * (b.s / v.s.x - 1), m = 1 / (1 + 2 * MORE);
  into(null); use(prog("last", FULL_VS, LAST_FS), { ...U.common, uWall: wall, uShade: shade, uGlow: glow, uFront: front, uBloom: bloom, uWallKey: L.wallKey, uWallSide: L.wallSide, uWallAir: L.wallAir, uPage: G.c.page, uPageIn: pageIn(), uWallAt: [m * zoom, 0, 0.5 * (v.y.x - b.y) / G.H * m, 0], uRim: G.dark ? [2.6, mix(0.74, 0.70, Mobile.k)] : [mix(5, 4, Mobile.k), 0.81], uMore: [mix(8, 10, Mobile.k), L.bloom]}); full();
  signs(nodes); return on;
}
function pointer(p) {
  const v = Mobile.view, x = (p.x - v.x.x) / v.s.x, y = (p.y - v.y.x) / v.s.x, now = performance.now(); if (G.calm || !p.on) { last = null; return; }
  if (last) { const d = Math.hypot(x - last[0], y - last[1]), k = Math.max(1, Math.ceil(d / 40)), q = 16.7 / clamp(now - last[2], 6, 80); let hit = false; // q: the way in 1/60 of a second, so a faster screen makes no other wind
    for (let i = 1; i <= k; i++) hit = Mobile.breeze(mix(last[0], x, i / k), mix(last[1], y, i / k), (x - last[0]) * q, (y - last[1]) * q) || hit; if (hit) Mobile.airTime = Math.min(Mobile.airTime, 3.2); } last = [x, y, now];
}
Scene({ build, draw, size, theme, pointer, step: (i, instant) => Mobile.go(i, instant) });
