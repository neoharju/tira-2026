/* A queue without a limit, and one with a limit, as a lake behind a dam. flood.js counts the water, look.js has the light. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./flood.js" + VERSION, "./look.js" + VERSION);
let time = 0, spent = 0, at = -1, level = null, rate = null, out = null, over = null, slotOn = null, slot = null, line = null, aim = null, aimOn = null, rest = 0, play = null, first = true; const PACE = 1.35, LAST = PARTS.length - 1;
const height = (q) => FLOOR + (q / 1000) * DEEP;
function run(i, seconds) { const p = play && i === LAST ? play : PARTS[i]; Flood.go(seconds, p.plan, p.room || Infinity); }
/* The state at the beginning of step i */
function state(i) { Flood.begin(); run(0, 2); let k = i; while (k > 0 && !PARTS[k].fresh) k--; if (!PARTS[i].fresh) for (let j = k; j < i; j++) run2(j); Flood.t = 0; }
function run2(j) { Flood.t = 0; run(j, PARTS[j].time); }
function snap() { level.set(height(Flood.q)); rate.set(Flood.rate); out.set(Flood.q > 1 ? OUT : Math.min(Flood.rate, OUT)); over.set(Flood.over); slotOn.set(PARTS[G.step].room ? 1 : 0); slot.set(height((play && play.room) || PARTS[G.step].room || 500)); line.set(G.step > 1 ? 1 : 0); }
function camera() {
  const a = G.W / G.H, far = 21, half = Math.max(8.25, 3.95 * a), at_ = [0.35, 0, 0.32]; return lens({ eye: [0.35, -far, 3.1], at: at_, wide: half / far, high: half / far / a, near: 5, far: 90, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) });
}
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); if (!level) { level = spring(FLOOR, { half: 0.05 }); rate = spring(900, { half: 0.25 }); out = spring(900, { half: 0.2 }); over = spring(0, { half: 0.12 }); slotOn = spring(0, { half: 0.18 }); slot = spring(height(500), { half: 0.12 }); line = spring(0, { half: 0.2 }); aim = spring(0, { half: 0.03 }); aimOn = spring(0, { half: 0.08 }); } },
  step(i, instant) {
    play = null; const now = instant || G.calm; if (now || at < 0 || at !== i - 1 || PARTS[i].fresh) state(i); else if (spent < PARTS[at].time) { Flood.t = Math.max(Flood.t, spent); run(at, PARTS[at].time - spent); } Flood.t = 0; spent = 0; at = i; if (now) { if (PARTS[i].time) { run(i, i === 4 ? 9 : PARTS[i].time); spent = PARTS[i].time; } snap(); } rest = 0;
  },
  pointer(p) {
    if (G.step !== LAST) return; const c = camera(), d = c.ray(p.x, p.y), t = -c.eye[1] / d[1], q = V.add(c.eye, V.mul(d, t)), n = clamp(((q[2] - FLOOR) / DEEP) * 1000, 100, 2000), ok = (p.on || p.click) && q[0] > -5.4 && q[0] < 5; aimOn.to = ok ? 1 : 0; aim.to = height(n); if (aimOn.x < 0.05) aim.set(aim.to); rest = 0;
    if (p.click && ok) { const room = Math.round(n / 50) * 50; play = { room, plan: [[1, 900], [11, 1200], [LONG, 900]], time: 13 + Math.max(0, Math.min(2000, room) / 100) }; Flood.begin(); run(LAST, 0.5); Flood.t = 0; spent = 0; slot.to = height(room); play.told = false; if (G.calm) { run(LAST, play.time); spent = play.time; snap(); } }
  },
  draw(dt) {
    let on = false; const p = play || PARTS[G.step], long = p.time; if (spent < long) { const s = Math.min(dt * PACE * (G.step === 3 ? 1.6 : 1), long - spent); run(G.step, s); spent += s; on = true; }
    if (play && !play.told && spent >= Math.min(play.time, 12.5)) { play.told = true; const s = play.room / 1000, no = Math.round(Flood.lost / 100) * 100, late = Flood.tooLate; postMessage({ type: "say", text: late > 60 ? `With room for ${play.room.toLocaleString("en")} requests, the lake still rises above the line. A part of the flood comes out too late.` : `With room for ${play.room.toLocaleString("en")} requests, nobody waits for longer than ${s.toFixed(2).replace(/0$/, "")} seconds, but about ${no.toLocaleString("en")} of them get the answer “no”.` }); }
    level.to = height(Flood.q); rate.to = Flood.rate; out.to = Flood.q > 3 ? OUT : Math.min(Flood.rate, OUT); over.to = Flood.over; slotOn.to = PARTS[G.step].room ? 1 : 0; if (!play) slot.to = height(PARTS[G.step].room || 500); line.to = G.step > 1 ? 1 : 0; if (first) { snap(); first = false; }
    for (const s of [level, rate, out, over, slotOn, slot, line, aim, aimOn]) if (s.go(dt)) on = true; if (on) rest = 0; else rest += dt; const live = G.calm ? 0 : 1 - smooth(4, 7, rest); time += dt * live; if (live > 0) { on = true; if (spent >= long) { Flood.left += out.x * dt * PACE * live; if (Flood.late[0] >= 0 && Flood.left > Flood.late[1] + 400) Flood.late = [-1, -1]; } }
    const W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), c = camera(), all = { ...c.set, uDice: dice(), uMoonDir: V.unit([-0.46, -0.50, 0.74]), uMoon: [0.62, 0.86, 1.10], uSky: [0.060, 0.115, 0.180], uPage: G.c.page, uSize: [G.W, G.H] }, land = target("land", W, H, { count: 2, format: ["RGBA16F", "RGBA32F"], near: true });
    if (!Same.as("land", land, W, H)) { into(land); use(program("land", RAY_VS, LAND_FS), all); full(); }
    const main = target("light", W, H); into(main); use(program("water", RAY_VS, WATER_FS), { ...all, uLand: { tex: land.all[0] }, uPlace: { tex: land.all[1] }, uTime: time, uLevel: level.x, uLeft: Flood.left, uLate: Flood.late, uIn: rate.x, uOut: out.x, uOver: over.x, uSlot: slot.x, uSlotOn: slotOn.x, uDeep: DEEP, uFloor: FLOOR, uLine: line.x, uStripe: STRIPE, uAim: aim.x, uAimOn: aimOn.x, uGood: [0.012, 0.250, 0.300], uBad: [0.560, 0.045, 0.040], uLost: [0.300, 0.360, 0.420] }); full();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(program("lamps", RAY_VS, LAMPS_FS), all); full(); gl.disable(gl.BLEND); Kit.w = W; Kit.h = H; Kit.main = main; Kit.show({ glow: 0.09, rim: 60, still: false });
    const say = [], put = (s, x, z, more = {}) => { const q = c.project([x, 0, z]); say.push({ s, x: q[0], y: q[1], size: clamp(G.W / 66, 11, 17), weight: 600, halo: 0.8, color: G.c.ink, ...more }); }, r = Math.round(rate.x / 100) * 100;
    put(`${r.toLocaleString("en")} per second`, -6.75, 3.86); put(`${(Math.round(out.x / 100) * 100).toLocaleString("en")} per second`, 6.7, -2.35); put("one second", -4.15, height(PATIENCE) + 0.24, { color: V.mix(G.c.bad, G.c.ink, 0.25), alpha: line.x });
    if (over.x > 20) put("“no”, at once", face(slot.x) + 2.05, Math.max(slot.x - 0.1, -1.7), { alpha: slotOn.x * clamp(over.x / 100) }); Type.put(say); return on;
  },
});
const face = (z) => 3.05 + (3.35 - z) * 0.27;
