/* Four ploughs on a field of snow. plan.js says who clears which strip, and when. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./plan.js" + VERSION, "./look.js" + VERSION);
const LAST = 4, SIZES = [1, 0, 1, 4, 1], PACE = 4.2, MARGIN = 0.60; let deep = drift(), work = null, clock = 0, at = -1, wait = 0, time = 0, rest = 0, over = -1, told = null;
function begin(i, now) { at = i; told = null; deep = drift(); work = plan(deep, SIZES[i]); clock = i > 0 && now ? work.end : 0; wait = 0.8; over = -1; }
/* Where the plough p is: x, y, direction, at work, and how much snow it moves */
function car(p) {
  const mine = work.jobs.filter((j) => j.p === p), j = mine.find((q) => clock < q.to) || mine[mine.length - 1], X = (i) => (i + 0.5) * STEP, u = clamp((clock - j.from) / (j.to - j.from), 0, 1), run = LONG + 2 * MARGIN, s = -MARGIN + u * run, y = j.away ? s : LONG - s, start = j.last < 0 ? X(at === 0 ? p * 8 + 3.5 : j.i) : X(j.last), x = mix(start, X(j.i), smooth(-MARGIN, -0.05, s)), busy = clock < work.free[p] - 1e-6 && clock > 0; return { x: at === 0 ? X(p * 8 + 3.5) : x, y: at === 0 ? -MARGIN : y, dir: j.away ? 1 : -1, on: at === 0 ? 0.5 : busy ? 1 : 0.04, dust: busy && y > 0.1 && y < LONG - 0.1 ? 0.35 + deep[j.i] * 0.22 : 0 };
}
const camera = () => { const a = G.W / G.H, far = 13, half = Math.max(6.0, 3.12 * a); return lens({ eye: [WIDE * 0.5, LONG * 0.5 - far * 0.74, far * 0.67], at: [WIDE * 0.5, LONG * 0.5 - 0.10, 0.1], wide: half / far, high: half / far / a, near: 2, far: 60, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }); };
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); if (at < 0) begin(G.step, true); },
  step(i, instant) { begin(i, instant || G.calm); rest = 0; },
  pointer(p) { if (G.step !== LAST) return; const g = camera().ground(p.x, p.y, 0.1), inside = g[0] > 0 && g[0] < WIDE && g[1] > 0 && g[1] < LONG; over = (p.on || p.click) && inside ? g[0] / STEP : -1; rest = 0; if (!p.click || !inside) return; const m = g[0] / STEP - 0.5; if (deep.reduce((s, x) => s + x, 0) > 120) deep = Array(STRIPS).fill(0.9); deep = deep.map((x, i) => Math.min(6.6, x + 4.4 * Math.exp(-(((i - m) / 2.6) ** 2)))); work = plan(deep, 1); clock = 0; wait = 0.7; const eq = plan(deep, 0).end, own = work.end; told = `With the new drift, equal parts would take a time of ${Math.round(eq)}. The ploughs that always take the next strip are done after ${Math.round(own)}.`; if (G.calm) clock = work.end; },
  draw(dt) {
    let busy = false; if (at > 0 && wait > 0) { wait -= dt; busy = true; } else if (at > 0 && clock < work.end) { clock = Math.min(work.end, clock + dt * PACE); busy = true; } if (told && clock >= work.end) { postMessage({ type: "say", text: told }); told = null; } rest = busy ? 0 : rest + dt; if (busy && !G.calm) time += dt;
    const cars = [0, 1, 2, 3].map(car), strips = deep.map((d) => [9, -9, -1, d]); if (at > 0) for (const j of work.jobs) if (clock > j.from) { const s = clamp((clock - j.from) / (j.to - j.from), 0, 1) * (LONG + 2 * MARGIN) - MARGIN + 0.31; if (s > 0) strips[j.i] = j.away ? [-1, s, j.p, deep[j.i]] : [LONG - s, LONG + 1, j.p, deep[j.i]]; }
    const W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), c = camera(), main = target("light", W, H), all = { ...c.set, uDice: dice(), uPage: G.c.page, uTime: time, uOver: over, uTones: [[0.02, 0.78, 0.80], [0.08, 0.30, 1.0], G.c.c6, G.c.c4].flat(), uStrip: vec4s(strips), uCar: vec4s(cars.map((k) => [k.x, k.y, k.dir, k.on])), uDust: vec4s([cars.map((k) => k.dust)]) };
    const map = target("map", 1536, 768); into(map); use(program("map", FULL_VS, MAP_FS), all); full(); all.uMap = map; into(main); use(program("field", RAY_VS, FIELD_FS), all); full(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(empty); use(program("dust", DUST_VS, DUST_FS), all); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 480); gl.disable(gl.BLEND); Kit.w = W; Kit.h = H; Kit.main = main; Kit.show({ glow: 0.12, rim: 60, still: false });
    if (at > 0) { const s = clamp(G.W / 58, 11.5, 19); Type.put([{ s: `time ${Math.round(clock)}`, x: G.W - s * 2, y: s * 2.2, size: s * 1.25, weight: 720, color: G.c.ink, align: "right", halo: 0.95, alpha: 1 }]); } return busy;
  },
});
