/* Depth-first search with a ball of thread. maze.js has the labyrinth and the way of the ball, look.js the light. Everything in the picture follows from one number:
   how far the ball has rolled (s). So a jump to any step gives the same picture as the way through all of them. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./maze.js" + VERSION, "./look.js" + VERSION);
const ALL = ROOMS.map((_, v) => journey(v)), MAIN = ALL[0], BACK3 = MAIN.legs.find((g) => !g.out && g.piece.to === 2).s1 - ARM, STOP = [0, MAIN.found[2], MAIN.found[2], BACK3, MAIN.long, MAIN.long, MAIN.long];
const ROLL = { fast: 7, push: 18, grip: 45 }, HOME = { fast: 9, push: 26, grip: 80 }, LONG = MAIN.pieces[2].base + MAIN.pieces[2].long, NAMES = [[-0.98, 0.62], [0, 1.02], [0.98, 0.62], [-0.98, -0.60], [1.0, 0]];
let J = MAIN, s = 0, trip = null, hop = null, keep = 1, age = 99, hover = -1, bodies = {}, tex = {}, baked = false, told = false; const over = ROOMS.map(() => spring(0, { half: 0.07 })), look = { x: spring(0, { half: 0.5 }), y: spring(0, { half: 0.5 }) };

function camera(jitter = [0, 0]) {
  const up = (64 * Math.PI) / 180, far = 21, x = 0.08 + 0.035 * look.x.x, y = -0.10 + 0.05 * look.y.x, at = [x, y, 0.1], eye = [x + 0.05 * look.x.x, y - far * Math.cos(up), far * Math.sin(up)], a = G.W / G.H, half = Math.max(8.35 / a, 3.72);
  return lens({ eye, at, wide: (half * a) / far, high: half / far, near: 12, far: 34, jitter, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) });
}
function build() {
  Kit.start(); baked = false;
  /* the ground: fine squares where the labyrinth is, and long ones around it */
  const axis = (lo, a, b, hi, fine) => { const r = [lo, (lo + a) / 2]; const n = Math.round((b - a) / fine); for (let i = 0; i <= n; i++) r.push(a + ((b - a) * i) / n); r.push((b + hi) / 2, hi); return r; }, X = axis(-13, -7.6, 7.6, 13, 0.026), Y = axis(-8, -3.4, 3.3, 9, 0.026), P = new Float32Array(X.length * Y.length * 2), I = new Uint32Array((X.length - 1) * (Y.length - 1) * 6); let k = 0;
  Y.forEach((y, j) => X.forEach((x, i) => { P[2 * (j * X.length + i)] = x; P[2 * (j * X.length + i) + 1] = y; })); for (let j = 0; j + 1 < Y.length; j++) for (let i = 0; i + 1 < X.length; i++) { const a = j * X.length + i, b = a + X.length; I[k++] = a; I[k++] = a + 1; I[k++] = b + 1; I[k++] = a; I[k++] = b + 1; I[k++] = b; }
  bodies.land = mesh({ aPos: { at: 0, data: P, size: 2 } }, I);
  /* the corridors as short lines, for the distance to the walls */
  const L = [], R = []; for (const { P: q } of WAYS) for (let i = 0; i + 1 < q.length; i += 3) { const b = q[Math.min(q.length - 1, i + 3)]; L.push(...q[i], ...b); R.push(HALF); } for (const r of ROOMS) { L.push(...r, ...r); R.push(ROOM); } bodies.lines = { ...mesh({ aLine: { at: 0, data: new Float32Array(L), size: 4, each: 1 }, aRadius: { at: 1, data: new Float32Array(R), size: 1, each: 1 } }), n: R.length };
  /* For the search from each room: a band along each piece for the track, and the thread as a tube. The first search has one more piece, the corridor from 0 to 2, and the end of the thread is a small coil */
  bodies.band = []; bodies.cords = []; ALL.forEach((run) => {
    const B = [], D = [], Q = [], tubes = [], list = run.pieces.map((p) => p); if (run === MAIN) list.push({ k: 4, Q: WAYS[1].P.map((p, i) => [p[0], p[1], (WAYS[1].long * i) / (WAYS[1].P.length - 1)]), u0: 0, end: WAYS[1].long });
    for (const { k: e, Q: q, u0, end } of list) {
      const n = q.length - 1, side = q.map((_, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(n, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }), sway = q.map(([, , u]) => (0.046 * Math.sin(u * 1.9 + e * 2.1 + run.start) + 0.020 * Math.sin(u * 4.7 + e)) * smooth(0, 0.8, u - u0) * smooth(0, 0.8, end - u));
      q.forEach((p, i) => { const at = B.length / 2; for (const w of [-0.55, 0.55]) { B.push(p[0] + side[i][0] * w, p[1] + side[i][1] * w); D.push(w, p[2], e, w - sway[i]); } if (i) Q.push(at - 2, at - 1, at, at - 1, at + 1, at); });
      /* half a unit more at an end in the middle of a room, for the light round the end */
      const more = (i, j) => { const p = q[i], r = q[j], l = Math.hypot(p[0] - r[0], p[1] - r[1]), d = [(0.55 * (p[0] - r[0])) / l, (0.55 * (p[1] - r[1])) / l], at = B.length / 2, u = p[2] + (i ? 0.55 : -0.55); for (const x of [0, 1]) for (const w of [-0.55, 0.55]) { B.push(p[0] + side[i][0] * w + d[0] * x, p[1] + side[i][1] * w + d[1] * x); D.push(w, x ? u : p[2], e, w); } Q.push(at, at + 1, at + 2, at + 1, at + 3, at + 2); }; if (u0 === 0) more(0, 1); if (Math.abs(q[n][2] - end) < 1e-3) more(n, n - 1);
      const t = tube(q.map((p, i) => [p[0] + side[i][0] * sway[i], p[1] + side[i][1] * sway[i], 0.030 + 0.008 * Math.sin(p[2] * 3.1 + e)]), 0.024, 8); for (let i = 0; i < t.S.length; i += 2) t.S[i] = q[Math.floor(i / 2 / 9)][2]; tubes.push({ ...t, k: e });
    }
    tubes.push({ ...tube(Array.from({ length: 90 }, (_, i) => { const u = i / 89, a = u * 15.7, r = 0.055 + 0.165 * u; return [ROOMS[run.start][0] + r * Math.cos(a), ROOMS[run.start][1] + r * Math.sin(a), 0.028]; }), 0.024, 8), k: 7 });
    bodies.band.push(mesh({ aPos: { at: 0, data: new Float32Array(B), size: 2 }, aData: { at: 1, data: new Float32Array(D), size: 4 } }, new Uint16Array(Q))); bodies.cords.push(body(join(tubes)));
  });
  bodies.ball = body(lathe(Array.from({ length: 41 }, (_, i) => { const a = (i / 40) * Math.PI; return [Math.sin(a), -Math.cos(a)]; }), 56));
  tex.none = gl.createVertexArray();
}
/* The snow doesn't change, so its shape, the shadows of the moon and the ice are computed once. */
function bake() {
  const w = 2048, h = 1024, dist = target("dist", w, h, { format: "R16F" }); into(dist); gl.clearColor(1.45, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.clearColor(0, 0, 0, 0); gl.enable(gl.BLEND); gl.blendEquation(gl.MIN); gl.blendFunc(gl.ONE, gl.ONE); use(program("dist", DIST_VS, DIST_FS)); gl.bindVertexArray(bodies.lines.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bodies.lines.n); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
  tex.plan = target("plan", w, h, { format: "RGBA16F" }); into(tex.plan); use(program("plan", FULL_VS, PLAN_FS), { uDist: dist }); full(); tex.snow = target("snow", w, h, { format: "RGBA8", mips: true }); into(tex.snow); use(program("snow", FULL_VS, SNOW_FS), { uPlan: tex.plan, uMoonDir: MOONLIGHT }); full(); smaller(tex.snow); drop(dist);
  tex.ice = target("ice", 512, 512, { format: "RGBA8", mips: true, wrap: true }); into(tex.ice); use(program("ice", FULL_VS, ICE_FS)); full(); smaller(tex.ice); baked = true;
}
/* Where the ball is, how large it is, and how it's turned */
function ball() {
  const p = spot(J, s), r = size(p.out); if (!hop) return { x: p.x, y: p.y, z: r + 0.035, r, q: p.q }; const u = clamp(hop.t / hop.long), m = smooth(0.06, 0.94, u), h = 4 * m * (1 - m) * 1.5;
  return { x: mix(hop.a.x, hop.b.x, m), y: mix(hop.a.y, hop.b.y, m), z: mix(hop.a.z, hop.b.z, m) + h, r: mix(hop.a.r, hop.b.r, m), q: p.q };
}
const matrix = ([w, x, y, z]) => [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
/* The ball flies over the walls into another room, and the search begins there. The old tracks disappear on the way */
function change(to, at, then) { const a = ball(); hop = { a, to, at, then, t: 0, long: 1.15, b: null }; const p = spot(to, at), r = size(p.out); hop.b = { x: p.x, y: p.y, z: r + 0.035, r }; trip = null; }
function place(to, at) { J = to; s = at; hop = null; trip = null; keep = 1; }

Scene({
  build, longest: 0.16,
  size() { Kit.moved(); },
  step(i, instant) {
    instant = instant || G.calm; const to = STOP[i]; age = instant ? 99 : 0; hover = -1; told = false; over.forEach((o) => { o.to = 0; }); Kit.moved();
    if (instant) { place(MAIN, to); return; }
    if (J !== MAIN || hop) { if (J === MAIN && !hop.then) hop = null; else { change(MAIN, to, null); return; } }
    if (Math.abs(to - s) < 1e-3) { trip = null; return; } const next = i > 0 && Math.abs(s - STOP[i - 1]) < 1e-2; trip = { r: ride(J, s, to, to < s ? { ...HOME, most: 1.5 } : next ? (i === 4 ? HOME : ROLL) : { ...HOME, most: 4.5 }), t: next ? (i === 3 ? -1.25 : -0.25) : 0 };
  },
  pointer(p) {
    if (G.step !== 6) return; const c = camera(); let best = [74 * (G.W / 1280), -1]; if (p.on) ROOMS.forEach(([x, y], v) => { const q = c.project([x, y, 0.2]), d = Math.hypot(q[0] - p.x, q[1] - p.y); if (d < best[0]) best = [d, v]; });
    if (best[1] !== hover) { hover = best[1]; over.forEach((o, v) => { o.to = v === hover ? 1 : 0; }); Kit.moved(); }
    if (p.click && best[1] >= 0) { const to = ALL[best[1]]; told = false; if (G.calm) place(to, to.long); else change(to, 0, { ...HOME, wait: 0.30 }); Kit.moved(); }
  },
  draw(dt) {
    let on = false; age += dt; for (const o of over) if (o.go(dt)) on = true;
    if (hop) { hop.t += dt; on = true; const u = hop.t / hop.long; keep = J === hop.to ? smooth(0.55, 1, u) : 1 - smooth(0, 0.45, u); if (u >= 0.5 && J !== hop.to) { J = hop.to; s = hop.at; keep = 0; } if (u >= 1) { const h = hop; hop = null; keep = 1; trip = h.then ? { r: ride(J, 0, J.long, h.then), t: -0.25 } : null; } }
    if (trip) { trip.t += dt; s = trip.r.at(trip.t); on = true; if (trip.t >= trip.r.long) { s = trip.r.at(1e9); trip = null; } }
    if (G.step === 6 && !hop && !trip && !told && J !== MAIN && s >= J.long - 1e-3) { told = true; postMessage({ type: "say", text: G.lang === "fi" ? `Kun aloitetaan huoneesta ${J.start}, järjestys on ${J.order.join(", ")}. Kokeile toista huonetta.` : `If we start at ${J.start}, the order is ${J.order.join(", ")}. Try another room.` }); }
    if (G.step === 2 && age < 5.2) on = true; if (G.step === 3 && age < 1.6) on = true; if (G.step === 5 && age < 4.2) on = true;
    const b = ball(); look.x.to = b.x; look.y.to = b.y; if (G.calm || age > 90) { look.x.set(b.x); look.y.set(b.y); if (age > 90) age = 98; } if (look.x.go(dt)) on = true; if (look.y.go(dt)) on = true; if (on) Kit.moved(); if (!baked) bake();
    /* the thread, the track, and the two ways that step 5 compares */
    const M = marks(J, s), none = [9, -9, 9, -9], fill = (a, z) => [...a, ...Array.from({ length: 7 - a.length }, () => z)], tint = Array.from({ length: 8 }, () => [0, 0, 0, 0]), cover = fill(M.map((m, k) => { const p = J.pieces[k], lo = p.parent ? p.u0 - 0.2 : 0, over = (x) => (x < -5 ? -9 : x >= p.end - 1e-3 && p.end < p.long ? x + 0.05 : x); return [m.track < -5 ? 9 : lo, over(m.track), m.thread < -5 ? 9 : lo, over(m.thread)]; }), none), wave = fill(J.pieces.map((p) => [p.base, 1, 0, 0]), none);
    let pulse = -9; const cord = [0.12, 1, 0.66]; if (G.step === 2 && age > 0.5) { const u = (age - 0.5) / 2.0; pulse = u < 2 ? (u % 1) * (LONG + 2.5) - 1 : -9; }
    if (G.step === 5 && J === MAIN) { const far = LONG * smooth(0.5, 2.3, age), w = WAYS[1].long * smooth(2.6, 3.5, age); for (const p of MAIN.pieces.slice(0, 3)) { const u = Math.min(p.end + 0.05, far - p.base); if (u > p.u0) { cover[p.k][2] = p.parent ? p.u0 - 0.2 : 0; cover[p.k][3] = u; } } if (w > 0) { cover[4] = [9, -9, 0, w]; tint[4] = [0.86, 0.80, 0.09, 1]; } }
    const out = spot(J, s).out; cover.push(out > 0.02 || hop || G.step === 5 ? [9, -9, -1, 99 * (hop ? keep : 1)] : none); wave.push([-0.3, 0, 0, 0]);
    const c = camera(Kit.jitter), glow = [0.13, 1, 0.74], light = target("light1", 640, 320, { mips: true }), track = target("track", 2048, 1024, { format: "RG16F", mips: true }), base = { ...c.set, uBall: [b.x, b.y, b.z, b.r], uGlow: glow, uShift: (Kit.n * 0.618) % 1, uPlan: tex.plan, uSnow: tex.snow, uIce: tex.ice, uCover: vec4s(cover), uTint: vec4s(tint), uWave: vec4s(wave), uPulse: pulse, uKeep: keep, uCord: cord, uDone: V.mix(G.c.done, [0.1, 1, 0.7], 0.35), uMoonDir: MOONLIGHT, uMoon: [0.040, 0.108, 0.180], uSky: [0.0050, 0.0140, 0.028], uHaze: 0.16, uPage: G.c.page, uTurn: matrix(b.q) };
    gl.disable(gl.DEPTH_TEST); into(light); use(program("light", FULL_VS, LIGHT_FS), base); full(); smaller(light);
    into(track); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); use(program("track", TRACK_VS, TRACK_FS), base); bodies.band[J.start].draw(); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); smaller(track);
    Kit.begin(); gl.depthFunc(gl.LEQUAL); Kit.once("land", LAND_VS, LAND_FS, { ...base, uLight: light, uTrack: track }, () => bodies.land.draw()); use(program("cord", CORD_VS, CORD_FS), base); bodies.cords[J.start].draw(); use(program("ball", BALL_VS, BALL_FS), base); bodies.ball.draw();
    Kit.open(); const more = Kit.show({ glow: 0.065, rim: 100, wide: 1.0 }); this.text(c, b); return on || more;
  },
  text(c, b) {
    const k = clamp(G.W / 1280, 0.85, 1.12), L = [], dim = V.mix(G.c.soft, G.c.edge, 0.25), done = V.mix(G.c.done, [0.75, 1, 0.95], 0.45); ROOMS.forEach(([x, y], v) => {
      const seen = smooth(-0.35, 0.1, s - J.found[v]) * keep, left = v === J.start ? smooth(J.long - 0.2, J.long, s) * (J.long > 0 ? 1 : 0) : smooth(-0.1, 0.4, s - J.left[v]); let pop = over[v].x * 0.5; const color = V.mix(dim, V.mix([1, 1, 1], done, left * 0.75), seen), at = v === J.start ? 0 : spot(J, J.found[v]).out;
      if (G.step === 2 && age > 0.5) { const u = (age - 0.5) / 2.0; if (u < 2 && seen > 0.5) pop = Math.exp(-((((u % 1) * (LONG + 2.5) - 1 - at) / 1.5) ** 2)); } if (G.step === 3 && age < 1.6 && (v === 0 || v === 3)) { const t = age - (v === 0 ? 0.25 : 0.70); pop = t > 0 ? Math.exp(-((t - 0.22) ** 2) / 0.022) : 0; } if (G.step === 5 && (v === 0 || v === 2)) pop = Math.max(pop, 0.45 * smooth(0.3, 0.8, age));
      const [dx, dy] = NAMES[v], p = c.project([x + dx, y + dy, 0.5]); L.push({ s: String(v), x: p[0], y: p[1], size: Math.round(31 * k * (1 + 0.34 * pop)), weight: 700, color, halo: 0.8 }); }); Type.put(L);
  },
});
