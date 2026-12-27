/* A sort network as a braid of light. network.js says which values change places. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./network.js" + VERSION, "./look.js" + VERSION);
const LAST = 4, END = LONG / 2, SPEED = 1.55; let values = shuffled(8), run = send(values), head = -END, goal = -END, at = -1, wait = 0, time = 0, rest = 0, over = -1, told = null, seed = 40, two = false;
const ZERO_ONE = shuffled(21).map((v) => (v >= 9 ? 1 : 0));
function begin(i, now) { const was = at; at = i; told = null; over = -1; two = i === 3; values = i === 3 ? ZERO_ONE : shuffled(i === 2 ? 3 : i === LAST ? 21 : 8); run = send(values); goal = i === 0 ? xAt(0) + 0.05 : END + 1; if (!(i === 1 && was === 0 && !now)) head = -END - 0.2; if (now) head = goal; wait = i === 1 ? 0.2 : 0.4; }
const camera = () => { const a = G.W / G.H, far = 15, half = Math.max(7.25, 3.45 * a); return lens({ eye: [0, -far * 0.62, far * 0.79], at: [0, -0.05, 0.3], wide: half / far, high: half / far / a, near: 3, far: 60, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }); };
const tone = (t) => { const S = [[0.05, 0.26, 1.0], [0.02, 0.72, 0.86], [0.26, 0.86, 0.22], [1.0, 0.78, 0.08]], k = Math.min(2, Math.floor(t * 3)); return V.mix(S[k], S[k + 1], t * 3 - k); };
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); if (at < 0) begin(G.step, true); },
  step(i, instant) { begin(i, instant || G.calm); rest = 0; },
  pointer(p) { if (G.step !== LAST) return; const g = camera().ground(p.x, p.y, 0.5), s = clamp(Math.floor((g[0] - xAt(0)) / (xAt(1) - xAt(0)) + 0.1), 0, 10), lane = Math.round(7.5 - g[1] / APART); let who = -1; if ((p.on || p.click) && lane >= 0 && lane < LANES) who = run.lanes.findIndex((l) => l[s] === lane); if (who !== over) { over = who; rest = 0; } if (!p.click) return; values = shuffled(seed++); run = send(values); head = G.calm ? goal : -END - 0.2; wait = 0.2; over = -1; rest = 0; told = `This time, ${run.count} of the 80 pairs changed places. It's always the same pairs that are compared, though, and the values are sorted once more.`; },
  draw(dt) {
    let busy = false; if (wait > 0) { wait -= dt; busy = true; } else if (head < goal) { head = Math.min(goal, head + dt * SPEED * (at === 0 ? 2 : 1)); busy = true; } if (told && head >= goal) { postMessage({ type: "say", text: told }); told = null; } rest = busy ? 0 : rest + dt; const live = G.calm ? 0 : 1 - smooth(4, 7, rest); time += dt * live; if (live > 0) busy = true;
    const lanes = run.lanes.flat(), wide = (xAt(1) - xAt(0)) * 0.72, gates = NETWORK.flatMap((step, s) => { const far = Math.max(...step.map(([a, b]) => b - a)), cross = far > 1; return step.map(([a, b], g) => { const low = step.filter(([c]) => Math.floor(c / (2 * far)) === Math.floor(a / (2 * far))), k = low.findIndex(([c]) => c === a), n = low.length, x = xAt(s) + (xAt(1) - xAt(0)) * 0.56 + (cross && far > 1 ? ((k + 0.5) / n - 0.5) * wide * 0.8 : 0); return [x, a, b, head < x ? 0 : run.swaps[s][g] ? 2 : 1]; }); });
    const c = camera(), all = { ...c.set, uDice: dice(), uPage: G.c.page, uTime: time, uHead: head, uOver: over + 1, uLane: vec4s(Array.from({ length: 44 }, (_, i) => lanes.slice(4 * i, 4 * i + 4))), uTones: values.flatMap((v) => (two ? (v ? tone(1) : [0.05, 0.22, 0.80]) : tone(v / 15))), uGate: vec4s(gates), uYes: [0.75, 0.95, 1.0] };
    Kit.begin(); gl.bindVertexArray(empty); gl.depthMask(false); use(program("water", RAY_VS, WATER_FS), all); full(); gl.depthMask(true); const ribbon = program("ribbon", RIBBON_VS, RIBBON_FS); gl.disable(gl.DEPTH_TEST); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(empty); use(ribbon, { ...all, uFlip: 1 }); gl.drawArraysInstanced(gl.TRIANGLES, 0, SEGMENTS * SIDES * 6, LANES); Kit.open(); Kit.show({ glow: 0.16, rim: 60, still: false });
    const s = clamp(G.W / 58, 11.5, 19), n = NETWORK.filter((_, k) => head > xAt(k) + 0.2).length; if (at > 0) Type.put([{ s: `step ${n} of 10`, x: G.W - s * 2, y: s * 2.1, size: s * 1.1, weight: 720, color: G.c.ink, align: "right", halo: 0.95, alpha: 1 }]); else Type.put([]); return busy;
  },
});
