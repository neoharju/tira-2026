/* A cache with six places as six stones: a request heats its stone, and all of the others get a little colder. The heat only depends on how many requests ago a page was used the last time. So the coldest
   stone is always the least recently used page, and this is the whole rule of LRU. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./look.js" + VERSION);
const SPOT = [[-5.35, 0.35], [-3.25, -0.45], [-1.1, 0.4], [1.05, -0.5], [3.2, 0.35], [5.3, -0.4]], SIZE = [0.98, 0.90, 1.02, 0.94, 0.99, 0.92];
/* The requests of every step: [page, seconds]. The first six pages are used in the order OLD, and 8 is the oldest */
const FIRST = [3, 8, 1, 5, 9, 2], OLD = [8, 5, 1, 9, 2, 3], TALE = [[], [[5, 0.5], [8, 2.1]], [[7, 1.4]], [[3, 0.3], [6, 1.2], [3, 2.6], [5, 3.4], [4, 4.3], [3, 5.7], [5, 6.5]], Array.from({ length: 10 }, (_, i) => [21 + i, 0.4 + 0.72 * i]), []], LAST = 5;
let pool = [], clock = 0, jobs = [], hit = { x: 0, y: 0, t: 99, on: 0 }, time = 0, rest = 0, sparks = null, wisps = [], next = 41, at = -1, told = null, over = -1, made = 0;
const heatOf = (age) => 0.94 * Math.pow(0.735, age);
const stone = (page, k, used) => ({ page, k, used, id: made++, heat: spring(0, { half: 0.16 }), z: spring(0, { half: 0.1 }), r: spring(SIZE[k], { half: 0.1 }), mark: spring(0, { half: 0.1 }), turn: (page * 1.7) % 6.28, fall: null, gone: false });
const alive = () => pool.filter((s) => !s.gone), coldest = () => alive().reduce((a, b) => (a.used < b.used ? a : b));
/* A request at once: the page is in the pool, or it takes the place of the coldest one */
function ask(page) { clock++; const s = alive().find((q) => q.page === page); if (s) { s.used = clock; return { s, hit: true }; } const old = coldest(), k = old.k, fresh = stone(page, k, clock); old.gone = true; pool.push(fresh); return { s: fresh, old, hit: false }; }
const heights = (s) => (s.gone ? -1.5 : 0.52 * SIZE[s.k]);
function settle() { pool = alive(); for (const s of pool) { s.heat.set(heatOf(clock - s.used)); s.z.set(heights(s)); s.r.set(SIZE[s.k]); s.mark.set(0); s.fall = null; } jobs = []; wisps = []; hit.t = 99; }
function state(i) { clock = 0; pool = FIRST.map((p, k) => stone(p, k, 0)); for (const p of OLD) ask(p); for (const [p] of TALE.slice(0, i).flat()) ask(p); if (i === LAST) { clock = 0; pool = FIRST.map((p, k) => stone(p, k, 0)); for (const p of [...OLD, ...TALE.slice(0, 4).flat().map((q) => q[0])]) ask(p); } settle(); }
const camera = () => { const a = G.W / G.H, far = 13.5, half = Math.max(6.95, 3.4 * a); return lens({ eye: [0, -far * 0.86, far * 0.56], at: [0, 0.25, 0.42], wide: half / far, high: half / far / a, near: 3, far: 60, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }); };
function request(page) { const s = alive().find((q) => q.page === page), k = (s || coldest()).k; wisps.push({ page, k, t: 0, hit: !!s }); }
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); const r = random(5); sparks = mesh({ aSeed: { at: 0, data: new Float32Array(Array.from({ length: 4 * 130 }, r)), size: 4, each: 1 } }); if (!pool.length) state(G.step); },
  step(i, instant) { told = null; over = -1; const now = instant || G.calm; if (now) { state(i); if (i < LAST) { for (const [p] of TALE[i]) ask(p); settle(); } } else { if (at !== i - 1 || jobs.length || wisps.length || i === LAST) state(i); jobs = TALE[i].map(([p, t]) => ({ p, t })); } at = i; rest = 0; },
  pointer(p) {
    if (G.step !== LAST) return; const c = camera(); let best = -1, near = 1e9; if (p.on || p.click) for (const s of alive()) { const q = c.project([...SPOT[s.k], 0.5]), d = Math.hypot(p.x - q[0], p.y - q[1]); if (d < 1.05 * c.scale(q[2]) && d < near) { near = d; best = s.k; } } if (best !== over) { over = best; rest = 0; }
    if (p.click && wisps.length < 3) { const s = alive().find((q) => q.k === best), page = s ? s.page : next++; told = { page, hit: null }; if (G.calm) { const r = ask(page); settle(); told.hit = r.hit; told.old = r.old && r.old.page; } else request(page); rest = 0; }
  },
  draw(dt) {
    let on = false; for (const j of jobs) j.t -= dt; while (jobs.length && jobs[0].t <= 0) request(jobs.shift().p); if (jobs.length) on = true;
    for (const w of wisps) { const was = w.t; w.t += dt / 0.5; on = true; if (!w.hit && was < 0.02) { const s = coldest(); s.mark.set(1); s.leave = true; } if (w.t >= 1) { const r = ask(w.page); if (told && told.page === w.page) { told.hit = r.hit; told.old = r.old && r.old.page; } if (r.hit) { hit = { x: SPOT[r.s.k][0], y: SPOT[r.s.k][1], t: 0, on: 0.55 }; r.s.heat.v[0] += 5; } else { r.s.z.set(3.4); r.s.fall = 0; r.s.heat.set(1); } } } wisps = wisps.filter((w) => w.t < 1);
    for (const s of pool) {
      if (s.fall !== null) { s.fall += 9.8 * 1.5 * dt; const z = s.z.x - s.fall * dt; if (z <= heights(s)) { s.z.set(heights(s)); s.fall = null; hit = { x: SPOT[s.k][0], y: SPOT[s.k][1], t: 0, on: 1 }; } else s.z.set(z); on = true; } else { s.z.to = heights(s); if (s.gone) s.z.half = 0.17; if (s.z.go(dt)) on = true; }
      s.heat.to = s.gone ? 0 : s.fall !== null ? 1 : heatOf(clock - s.used); if (s.heat.go(dt)) on = true; s.mark.to = s.gone ? 0 : over === s.k ? 0.7 : s.leave ? 1 : 0; if (s.mark.go(dt)) on = true;
    }
    pool = pool.filter((s) => !s.gone || s.z.x > -1.35); if (hit.t < 1.5) { hit.t += dt; on = true; }
    if (told && !wisps.length && pool.every((s) => s.fall === null) && told.hit !== null) { const c = coldest().page; postMessage({ type: "say", text: told.hit ? `Page ${told.page} is hot again. The coldest one is now page ${c}, so it would be the next to go.` : `Page ${told.old} was the coldest one and had to make room for page ${told.page}. The next one to go would be page ${c}.` }); told = null; }
    if (on) rest = 0; else rest += dt; const live = G.calm ? 0 : 1 - smooth(5, 8, rest); time += dt * live; if (live > 0) on = true;
    const W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), c = camera(), L = pool.slice(-N_STONES), S = Array.from({ length: N_STONES }, (_, i) => (L[i] ? [...SPOT[L[i].k], L[i].z.x, L[i].r.x] : [0, 0, -9, 0])), Q = Array.from({ length: N_STONES }, (_, i) => (L[i] ? [clamp(L[i].heat.x, 0, 1), L[i].page % 13, L[i].turn, L[i].mark.x] : [0, 0, 0, 0]));
    const all = { ...c.set, uS: vec4s(S), uH: vec4s(Q), uMoonDir: V.unit([-0.55, 0.30, 0.72]), uMoon: [0.55, 0.78, 1.02], uSky: [0.045, 0.085, 0.135], uPage: G.c.page, uTime: time, uView: [W, H], uDice: dice() }, main = target("light", W, H, { depth: true }); into(main); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); use(program("stones", RAY_VS, STONE_FS), all); full();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); use(program("spark", SPARK_VS, SPARK_FS), { ...all, uHit: [hit.x, hit.y, hit.on, hit.t < 1.5 ? hit.t : -1] }); gl.bindVertexArray(sparks.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 130); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
    const say = []; for (const w of wisps) { const [x, y] = SPOT[w.k], e = w.t * w.t, p = c.project([x, y, mix(3.9, w.hit ? 1.0 : 2.7, e)]), a = smooth(0, 0.15, w.t) * (1 - 0.4 * smooth(0.85, 1, w.t)); use(program("wisp", WISP_VS, WISP_FS), { uAt: [p[0], p[1], G.W / 58, a], uSize: [G.W, G.H], uTone: V.mul(G.c.cur, 0.9) }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); say.push({ s: w.page, x: p[0], y: p[1], size: clamp(G.W / 62, 11, 19), weight: 680, color: G.c.ink, alpha: a }); }
    gl.disable(gl.BLEND); Kit.w = W; Kit.h = H; Kit.main = main; Kit.show({ glow: 0.16, rim: 70, still: false });
    for (const s of L) { if (s.z.x < 0.1) continue; const p = c.project([...SPOT[s.k], s.z.x + 0.10]), h = s.heat.x, size = clamp(G.W / 36, 13, 34); say.push({ s: s.page, x: p[0], y: p[1], size, weight: 700, color: h > 0.66 ? [0.012, 0.004, 0.004] : G.c.ink, halo: h > 0.66 ? 0 : 1, alpha: clamp((s.z.x - 0.1) * 4) }); }
    Type.put(say); return on;
  },
});
