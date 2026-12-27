/* Prefix sums as the altitudes of a hike. path.js says what is where at each time, land.js makes the mountain once, look.js has the light, and this file brings them together. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./path.js" + VERSION, "./land.js" + VERSION, "./look.js" + VERSION);
let land = null, grid = null, strokes = null, age = 99, time = 3, calmness = 0, snap = true, play = null, cam = null, S = null, over = -1;
const AZ = [-0.13, -0.06, 0.02, 0.07, 0.03], FAR = 58;
const settle = () => { S = { fog: spring(0, { half: 0.10 }), az: spring(AZ[0], { half: 0.9 }), el: spring(0.072, { half: 0.5 }), pick0: spring(0, { half: 0.10 }), pick1: spring(8, { half: 0.10 }), pick: spring(0, { half: 0.14 }), lines: spring(1, { half: 0.18 }), list: LIST.map(() => spring(0, { half: 0.09 })), alts: SUMS.map(() => spring(0, { half: 0.09 })), poles: SUMS.map(() => spring(0, { half: 0.09 })), ruler: LIST.map(() => spring(0, { half: 0.12 })), side: spring(1, { half: 0.16 }), rule: spring(0, { half: 0.07 }) }; };

/* ------------------------------------------------------------------ camera: far away with a long lens, so that equal altitudes look equal */
function camera(az, jitter = [0, 0], EL = 0.072) {
  const at = [8, 0, 2.5], dir = [Math.sin(az) * Math.cos(EL), -Math.cos(az) * Math.cos(EL), Math.sin(EL)], a = G.W / G.H, half = 9.5, o = { eye: V.add(at, V.mul(dir, FAR)), at, wide: (half * a) / 2 / FAR, high: half / 2 / FAR, near: FAR - 22, far: FAR + 60, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }, c = lens(o); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  for (const q of [[-1.1, 0, 0], [17.1, 0, 6], [16, 0, SUMS[8] * HZ + 0.98], [14, -5.5, -0.35], [0, -3, -0.6]]) { const p = c.project(q), u = (2 * p[0]) / G.W - 1, v = 1 - (2 * p[1]) / G.H; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  const k = Math.max((x1 - x0) / 2 / 0.95, (y1 - y0) / 2 / 0.95); return lens({ ...o, wide: o.wide * k, high: o.high * k, shift: [-(x0 + x1) / 2 / k, -(y0 + y1) / 2 / k], jitter });
}
const stop = (k, up = 0) => cam.project([DX * k, 0, SUMS[k] * HZ + up]), onPath = (u, up = 0) => cam.project([DX * u, 0, altitude(u) * HZ + up]);

/* The ruler of number i. It stands on the screen right below the path, and it's exactly as long as the path rises there: at the end of a piece that goes up, and at the
   beginning of a piece that goes down. At a summit both would stand in the same place, so they step aside. The number stands where the path leaves room for it. */
function ruler(i) {
  const x = LIST[i], up = x > 0, k = up ? i + 1 : i, off = up ? (LIST[i + 1] < 0 ? -7 : 0) : LIST[i - 1] > 0 ? 7 : 0, at = (z) => { const p = cam.project([DX * k, 0, z * HZ]); return [p[0] + off, p[1]]; }, top = at(Math.max(SUMS[i], SUMS[i + 1])), base = at(Math.min(SUMS[i], SUMS[i + 1]));
  const run = Math.abs(stop(i + 1)[0] - stop(i)[0]), rise = base[1] - top[1], wide = signed(x).length * 16, left = up && (LIST[i + 1] < 0 || i === 7), gap = 13, under = left || !up ? (rise * (gap + wide)) / run + 20 : Math.max(rise / 2, 20);
  return { up, at, n: Math.abs(x), from: SUMS[i], word: [top[0] + (left ? -1 : 1) * (gap + wide / 2), top[1] + under] };
}

function build() {
  Kit.start(); land = bake(); const n = GRID.nx, m = GRID.front + GRID.back + 1, I = new Uint32Array((n - 1) * (m - 1) * 6); let k = 0; for (let j = 0; j + 1 < m; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i; I[k++] = a; I[k++] = a + 1; I[k++] = a + n + 1; I[k++] = a; I[k++] = a + n + 1; I[k++] = a + n; }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null); grid = { draw() { gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, I.length, gl.UNSIGNED_INT, 0); } };
  strokes = { vao: gl.createVertexArray(), buffer: gl.createBuffer() }; gl.bindVertexArray(strokes.vao); gl.bindBuffer(gl.ARRAY_BUFFER, strokes.buffer); [0, 1, 2].forEach((i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); }); gl.bindVertexArray(null);
}
function drawStrokes(list, dark = false) { if (!list.length) return; gl.bindBuffer(gl.ARRAY_BUFFER, strokes.buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list.flatMap((s) => [s.a[0], s.a[1], s.b[0], s.b[1], ...V.mul(s.c, s.k ?? 1), 1, s.w, s.glow ?? 0, 0, 0])), gl.DYNAMIC_DRAW); use(dark ? program("shade", STROKE_VS, SHADE_FS) : program("stroke", STROKE_VS, STROKE_FS), { uSize: [G.W, G.H] }); gl.bindVertexArray(strokes.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length); }

const words = (a, b) => `This part of the path begins at ${SUMS[a]} and ends at ${SUMS[b]}. The sum is therefore ${SUMS[b]} − ${SUMS[a]} = ${signed(SUMS[b] - SUMS[a])}.`;
Scene({
  build() { build(); if (!S) settle(); snap = true; }, longest: 0.06, size() { Kit.moved(); },
  step(i, instant) { Kit.moved(); over = -1; play = i === 4 ? { from: 2, to: 6, t: 99 } : null; if (instant || G.calm) { age = 99; snap = true; } else age = 0; },
  pointer(p) {
    if (G.step !== 4 || !play || !cam) return; let k = -1, near = G.W / 14; for (let i = 0; i < 9; i++) { const d = Math.abs(stop(i)[0] - p.x); if (d < near) { near = d; k = i; } } if (!p.on && !p.click) k = -1; if (k !== over) { over = k; Kit.moved(); } if (!p.click || k < 0) return;
    if (play.to != null) { play = { from: k, to: null, t: 0 }; postMessage({ type: "say", text: `The walk starts at an altitude of ${SUMS[k]}. Now click on the stop where it ends.` }); }
    else if (k !== play.from) { const a = Math.min(k, play.from), b = Math.max(k, play.from); play = { from: a, to: b, t: G.calm ? 99 : 0 }; postMessage({ type: "say", text: words(a, b) }); }
    Kit.moved(); if (G.calm) snap = true;
  },
  draw(dt) {
    let on = false; if (age < LASTS[G.step] + 0.05) { age += dt; on = true; } if (play && play.t < 4) { play.t += dt; on = true; } const w = story(G.step, age, play), go = (s, to) => { s.to = to; if (snap) s.set(to); else if (s.go(dt)) on = true; return s.x; };
    const fog = go(S.fog, w.fog), az = go(S.az, AZ[G.step]), el = go(S.el, w.above), pick = [go(S.pick0, w.pick[0]), go(S.pick1, w.pick[1]), go(S.pick, w.pick[2])], lines = go(S.lines, w.lines), list = S.list.map((s, i) => go(s, w.list[i])), alts = S.alts.map((s, i) => go(s, Math.max(w.alts[i], over === i ? 0.7 : 0))), poles = S.poles.map((s, i) => go(s, w.poles[i])), rule = go(S.rule, w.rule ? w.rule.on : 0), bars = S.ruler.map((s, i) => go(s, w.ruler[i])), side = go(S.side, w.side); snap = false;
    calmness = G.calm ? 0 : clamp(calmness + (on ? dt / 0.4 : -dt / 2.4)); if (calmness > 0) on = true; time += on ? dt * smooth(0, 1, calmness) : 0; if (on) Kit.moved();
    cam = camera(az, [0, 0], el); const c = camera(az, Kit.jitter, el), W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), lamp = w.light, u = lamp[0];
    const all = { ...c.set, ...LAND_SET, uHigh: land.high, uF: c.f, uMoonDir: MOON, uMoon: [0.44, 0.565, 0.745], uSky: [0.013, 0.027, 0.052], uGlow: [0.04, 0.60, 1.0], uPage: G.c.page, uLit: [w.lit[0] * DX, w.lit[1] * DX, 0, 0], uPick: [pick[0] * DX, pick[1] * DX, pick[2], 0], uLamp: [u * DX, altitude(u) * HZ, lamp[1], 0], uFogZ: fog * HZ, uShine: 0.060, uSize: [G.W, G.H] };
    /* the land is the same as long as only the fog and the lines move */
    const same = Same.as("land", target("joined", W, H, { near: true }), target("light", W, H, { depth: true }), all, w.level, lines); if (!same) { Kit.begin(W, H); gl.disable(gl.DEPTH_TEST); use(program("night", RAY_VS, NIGHT_FS), all); full(); gl.enable(gl.DEPTH_TEST); use(program("land", LAND_VS, LAND_FS), { ...all, uHigh: land.ground, uSlope: land.slope, uPuff: land.puff, uLevel: [w.level[0], w.level[1], 0, 0], uLines: lines }); grid.draw(); } Kit.open(same);
    const pic = target("joined", W, H, { near: true }), rough = target("rough", Math.ceil(W / 2), Math.ceil(H / 2)), haze = target("fog", rough.w, rough.h); gl.disable(gl.DEPTH_TEST); into(rough); use(program("fog", RAY_VS, FOG_FS), { ...all, uPic: pic, uHeap: land.heap, uTime: time, uTurn: G.frame % 32, uMean: land.mean }); full(); into(haze); use(program("fogsoft", FULL_VS, FOG_SOFT_FS), { uPic: pic, uFog: rough }); full(); into(Kit.main);
    Kit.add(() => { gl.blendFunc(gl.ONE, gl.SRC_ALPHA); use(program("fogup", FULL_VS, FOG_UP_FS), { uPic: pic, uFog: haze }); full(); }, false);
    Kit.add(() => { gl.blendFunc(gl.ONE, gl.SRC_ALPHA); use(program("fall", FULL_VS, FALL_FS), { uPage: G.c.page, uPuff: land.puff, uMean: land.mean, uTime: time }); full(); }, false);
    Kit.add(() => { use(program("path", PATH_VS, PATH_FS), { ...all, uFog: haze, uWide: 16 }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 2 * PATH); });
    /* the stops, the light of the one who walks, and the line that measures */
    const L = [], ice = [0.55, 0.85, 1.15]; SUMS.forEach((_, k) => { const a = poles[k]; if (a > 0.02) L.push({ a: stop(k, 0.05), b: stop(k, 0.05 + 0.40 * a), w: 1.6, c: ice, k: a * (0.16 + 1.3 * alts[k] ** 2) }); });
    const R = LIST.map((_, i) => ruler(i)), dark = [];
    R.forEach((r, i) => {
      const n = r.n * w.rise[i], k = bars[i], sign = r.up ? 1 : -1; if (k < 0.02 || n < 0.02) return; const foot = r.at(r.from), end = r.at(r.from + sign * n); dark.push({ a: foot, b: end, w: 9, c: [0.62, 0, 0], k });
      L.push({ a: foot, b: end, w: 2.4, glow: 8, c: ice, k: 1.25 * k }); for (let j = 0; j <= n + 1e-6; j++) { const p = r.at(r.from + sign * j), h = j === 0 || j === r.n ? 7 : 4; if (r.up && j === r.n) continue; L.push({ a: [p[0] - h, p[1]], b: [p[0] + h, p[1]], w: 1.7, c: ice, k: 1.1 * k }); }
    });
    if (dark.length) Kit.add(() => { gl.blendFunc(gl.ZERO, gl.SRC_ALPHA); drawStrokes(dark, true); }, false);
    if (lamp[1] > 0.01) { const p = onPath(u, 0.12); L.push({ a: p, b: p, w: 3.6, glow: 20, c: [0.80, 1.0, 1.15], k: 3.4 * lamp[1] }, { a: p, b: p, w: -2, glow: 64, c: [0.45, 0.80, 1.1], k: 0.55 * lamp[1] }); }
    let mark = null; if (w.rule && rule > 0.01) {
      const { a, b, n } = w.rule, up = SUMS[b] >= SUMS[a], rock = up ? below(land.down, cam.eye, DX * b) : (z) => [DX * b, 0, z], place = (z) => cam.project(rock(z * HZ)), zs = up ? (i) => SUMS[a] + i : (i) => SUMS[a] - i, green = V.mul(G.c.ok, 1.6 * rule); let last = place(zs(0)); L.push({ a: [last[0] - 15, last[1]], b: [last[0] + 15, last[1]], w: 2, glow: 9, c: green });
      for (let i = 1; i <= Math.ceil(n); i++) { const p = place(zs(Math.min(i, n))); L.push({ a: last, b: p, w: 2.6, glow: 12, c: green }); if (i <= n) L.push({ a: [p[0] - (i === w.rule.all ? 15 : 8), p[1]], b: [p[0] + (i === w.rule.all ? 15 : 8), p[1]], w: 1.8, c: green }); last = p; }
      const lo = place(zs(0)), hi = place(zs(w.rule.all)); mark = { x: hi[0] + (hi[0] > G.W * 0.88 ? -52 : 50), y: (lo[1] + hi[1]) / 2, s: signed((up ? 1 : -1) * Math.floor(n + 1e-6)) };
    }
    Kit.add(() => drawStrokes(L), false); const rest = Kit.show({ glow: 0.075, rim: 70 });
    /* the numbers */
    const T = []; LIST.forEach((x, i) => { const p = onPath(i + 0.5), f = w.fly[i], home = V.mix([p[0] + (x < 0 ? -10 : 12), p[1] + 36], R[i].word, side), q = [mix(G.W * 0.27 + (i - 3.5) * 56, home[0], f), mix(74, home[1], f) - Math.sin(Math.PI * f) * 26]; T.push({ s: signed(x), x: q[0], y: q[1], size: mix(31, 27, f), weight: 700, color: [0.42, 0.86, 1.0], alpha: list[i], halo: 0.9 }); });
    SUMS.forEach((x, k) => { const p = stop(k, 0.45); T.push({ s: signed(x), x: p[0], y: p[1] - 17, size: 25, weight: 650, color: G.c.ink, alpha: alts[k], halo: 0.75 }); });
    if (w.add) { const p = onPath(w.add.u, 0.45); T.push({ s: w.add.text, x: p[0], y: p[1] - 24, size: 38, weight: 700, color: w.add.end ? G.c.ok : [0.75, 0.95, 1.0], halo: 0.9 }); }
    if (mark && +mark.s.replace("−", "") > 0) T.push({ s: mark.s, x: mark.x, y: mark.y, size: 38, weight: 700, color: G.c.ok, alpha: rule, halo: 0.95 }); Type.put(T); return on || rest;
  },
});
