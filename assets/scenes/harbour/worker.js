/* A load as the trip of a boat. The way and the time are to scale: 30 ns take a second, and the width of the bay is 246 ns. The numbers are the measured ones from the chapter. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./look.js" + VERSION);
const LAST = 4, PACE = 30, NS = [1.8, 5, 28, 246], NAME = ["L1 cache", "L2 cache", "L3 cache", "main memory"], TIME = ["1.8 ns", "5 ns", "28 ns with 4 MB", "246 ns with 1 GB"], LANE = [0.19, 0.38, 0.575, 0.79], X0 = 0.115, X1 = 0.905;
const place = (k) => X0 + ((X1 - X0) * NS[k]) / 246;
let boats = [], jobs = [], trips = [0, 0, 0, 0], loop = [0, 0, 0, 0], glow = [], show = [], time = 0, rest = 0, at = -1, over = -1, busy = false, line = 0, spare = 0;
/* A boat: its lane, how many ns it has been under way, and what happens when it's back */
const send = (k, more = {}) => boats.push({ k, t: 0, load: false, gone: 0, ...more });
function begin(i, now) {
  boats = []; jobs = []; trips = [0, 0, 0, 0]; loop = [0, 0, 0, 0]; line = 0; busy = false; at = i; show.forEach((s, k) => (s.to = i === 0 ? (k < 2 ? 1 : 0.35) : 1));
  if (i === 0) jobs = [{ t: 0.8, k: 0 }, { t: 2.4, k: 1 }, { t: 4.2, k: 0 }, { t: 5.2, k: 1 }]; else if (i === 1) jobs = [{ t: 0.6, k: 2 }, { t: 2.2, k: 3 }]; else if (i === 2) { jobs = [0, 1, 2, 3].map((k) => ({ t: 0.7, k })); loop = [1, 1, 1, 0]; } else if (i === 3) jobs = [{ t: 0.5, k: 3, line: true }];
  if (now) { jobs = []; if (i === 2) { trips = [1.8, 5, 28, 246].map((q) => Math.ceil(246 / q)); loop = [0, 0, 0, 0]; } else if (i === 1) { trips = [0, 0, 1, 1]; } else if (i === 0) trips = [2, 2, 0, 0]; else if (i === 3) { line = 16; trips = [15, 0, 0, 1]; } show.forEach((s) => s.set(s.to)); }
}
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); if (!glow.length) { glow = NS.map(() => spring(0, { half: 0.12 })); show = NS.map(() => spring(1, { half: 0.15 })); } if (at < 0) begin(G.step, true); },
  step(i, instant) { begin(i, instant || G.calm); rest = 0; },
  pointer(p) { if (G.step !== LAST) return; let best = -1; if (p.on || p.click) LANE.forEach((y, k) => { if (Math.abs(p.y / G.H - y) < 0.095) best = k; }); if (best !== over) { over = best; rest = 0; } if (p.click && best >= 0 && boats.length < FLEET) { send(best); trips[best]++; busy = true; spare = Math.max(spare, boats.length); rest = 0; if (G.calm) { boats = []; busy = false; } } },
  draw(dt) {
    let on = false; for (const j of jobs) j.t -= dt; while (jobs.length && jobs[0].t <= 0) { const j = jobs.shift(); send(j.k, { line: j.line }); } if (jobs.length) on = true;
    const step = dt * PACE; for (const b of boats) { b.t += step; const T = NS[b.k]; if (b.t >= T / 2) b.load = true; glow[b.k].v[0] = Math.max(glow[b.k].v[0], 0); while (b.t >= T && !b.over) { if (G.step !== LAST) trips[b.k]++; if (b.line) { line = 1; jobs = Array.from({ length: 15 }, (_, i) => ({ t: 0.9 + 0.28 * i, k: 0, part: true })); b.over = true; } else if (b.k !== 3 && loop[b.k]) { b.t -= T; b.load = b.t >= T / 2; } else b.over = true; } }
    if (boats.some((b) => b.over && b.k === 3) && G.step === 2) loop = [0, 0, 0, 0];
    if (G.step === 3 && line) line = Math.min(16, 1 + trips[0]);
    boats = boats.filter((b) => !b.over); if (boats.length) on = true; else if (busy) { busy = false; const m = spare; spare = 0; if (m > 2) postMessage({ type: "say", text: "The boats don't wait for each other. When many loads are under way at once, they take little more time than a single one." }); }
    glow.forEach((g, k) => { g.to = boats.some((b) => b.k === k) ? 1 : over === k ? 0.7 : 0; if (g.go(dt)) on = true; }); for (const s of show) if (s.go(dt)) on = true;
    if (on) rest = 0; else rest += dt; const live = G.calm ? 0 : 1 - smooth(5, 8, rest); time += dt * live; if (live > 0) on = true;
    const W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), asp = H / W, size = clamp(G.W / 96, 7, 14) / G.W, B = [], way = new Float32Array(FLEET), load = new Float32Array(FLEET * 2); for (let i = 0; i < FLEET; i++) { const b = boats[i]; if (!b) { B.push([0, 0, 1, 0]); continue; } const T = NS[b.k], f = b.t / T, out = f < 0.5, u = out ? f * 2 : 2 - f * 2, x = mix(X0, place(b.k), u); B.push([x, LANE[b.k] * asp, out ? 1 : -1, 1]); way[i] = out ? x - X0 : place(b.k) - x; load[2 * i] = b.load ? 1 : 0; }
    const r = [0.020, 0.024, 0.040, 0.105], isle = vec4s(NS.map((_, k) => [place(k) + r[k] * 0.95 + size * 1.2, LANE[k] * asp, r[k], k === 3 ? 0.62 : 0.9])), all = { uView: [W, H], uDice: dice(), uPage: G.c.page, uTone: G.c.c1, uLamp: V.mix(G.c.c3, [1, 1, 1], 0.25), uTime: time, uPier: X0 - size * 1.6, uUnit: 1, uIsle: isle, uBoat: vec4s(B), uWay: way, uGlow: glow.map((g) => g.x), uLoad: load, uSize: size * W }, main = target("light", W, H);
    into(main); use(program("sea", FULL_VS, SEA_FS), all); full(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); use(program("boat", BOAT_VS, BOAT_FS), all); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, FLEET); gl.disable(gl.BLEND); Kit.w = W; Kit.h = H; Kit.main = main; Kit.show({ glow: 0.14, rim: 60, still: false });
    const say = [], big = clamp(G.W / 58, 11.5, 19); NS.forEach((_, k) => { const a = 0.25 + 0.75 * show[k].x, far = k === 3, x = far ? (place(3) - 0.02) * G.W : (place(k) + 2 * r[k] + 0.028) * G.W, y = LANE[k] * G.H, al = far ? "right" : "left"; say.push({ s: NAME[k], x, y: y - big * (far ? 2.5 : 0.62), size: big, weight: 700, color: G.c.ink, align: al, alpha: a, halo: 0.9 }, { s: TIME[k], x, y: y - big * (far ? 1.3 : -0.62), size: big * 0.88, weight: 560, color: G.c.ink2 || G.c.ink, align: al, alpha: a * 0.85, halo: 0.9 }); if (G.step === 2 || G.step === LAST) if (trips[k] || G.step === 2) say.push({ s: `${trips[k]}`, x: X0 * 0.46 * G.W, y, size: big * 1.25, weight: 720, color: G.c.c1, alpha: 1, halo: 0.9 }); });
    if (G.step === 3 && line) say.push({ s: `${line} of 16 values`, x: X0 * 0.30 * G.W, y: (LANE[0] + 0.095) * G.H, size: big, weight: 680, color: G.c.c1, align: "left", alpha: 1, halo: 0.9 }); Type.put(say); return on;
  },
});
