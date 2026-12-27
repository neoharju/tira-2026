/* A ring for two threads as a circle of fires. ring.js does the work, and everything we see comes from it. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./ring.js" + VERSION, "./look.js" + VERSION);
const LAST = 5; let ring = null, time = 0, rest = 0, at = -1, clock = 0, trails = [[], []], over = -1, told = "";
function begin(i, now) {
  at = i; clock = 0; told = ""; trails = [[], []];
  if (i === 0) { ring = new Ring(0, now ? 6 : 0); ring.c.go = false; ring.stop = 6; if (now) ring.p.go = false; } else if (i === 1) { ring = new Ring(now ? 9 : 0, now ? 15 : 6); if (now) ring.p.go = ring.c.go = false; } else if (i === 2) { ring = new Ring(9, now ? 25 : 15); ring.c.go = false; } else if (i === 3) { ring = new Ring(now ? 25 : 9, 25); ring.p.go = false; } else if (i === 4) { ring = new Ring(32, 32, true); ring.p.span = 0.95; ring.c.span = 0.7; if (now) { ring.tail = 33; ring.head = 33; ring.p.x = ring.c.x = 33; ring.miss[0] = 0.35; ring.p.go = ring.c.go = false; } } else { ring = new Ring(40, 46); if (now) ring.p.go = ring.c.go = G.calm ? false : true; }
}
const camera = () => { const a = G.W / G.H, far = 15, half = Math.max(6.3, 3.18 * a); return lens({ eye: [0, -far * 0.74, far * 0.68], at: [0, -0.02, 0.42], wide: half / far, high: half / far / a, near: 3, far: 60, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }); };
const spirit = (k) => { const s = k ? ring.c : ring.p, p = spot(s.x), out = k ? 0.90 : 1.07; return [p[0] * out, p[1] * out, 1.72 - 0.95 * s.dip + 0.04 * Math.sin(time * 2.2 + k * 2)]; };
Scene({
  longest: 0.04,
  build() { Kit.start(); dice(); if (at < 0) begin(G.step, true); },
  step(i, instant) { begin(i, instant || G.calm); rest = 0; },
  pointer(p) {
    if (G.step !== LAST) return; const c = camera(); let best = -1, d = p.click ? 1e9 : Math.max(34, G.W * 0.06); if (p.on || p.click) for (let k = 0; k < 2; k++) { const s = c.project(spirit(k)), e = Math.hypot(s[0] - p.x, s[1] - p.y); if (e < d) { d = e; best = k; } } if (best !== over) { over = best; rest = 0; }
    if (p.click) { const s = best ? ring.c : ring.p; s.go = !s.go; told = ""; rest = 0; if (G.calm) { for (let i = 0; i < 400; i++) ring.go(0.04); if (ring.p.go && ring.c.go) { ring.p.go = ring.c.go = false; for (let i = 0; i < 100; i++) ring.go(0.04); } } }
  },
  draw(dt) {
    let on = false; clock += dt; if (at === 0 && ring.tail >= 6) ring.p.go = false; if (at === 1 && clock > 9) ring.p.go = ring.c.go = false; if (at === 4 && ring.tail >= 35) ring.p.go = false; if (ring.go(dt)) on = true; if (on) rest = 0; else rest += dt; const live = G.calm ? 0 : 1 - smooth(7, 10, rest); time += dt * live; if (live > 0) on = true;
    if (at === LAST) { const P = ring.p, C = ring.c, now = !P.go && !C.go ? "none" : !P.go ? (ring.tail === ring.head ? "empty" : "") : !C.go ? (ring.tail - ring.head === SLOTS ? "full" : "") : ""; if (now && now !== told && !P.busy && !C.busy) { told = now; postMessage({ type: "say", text: now === "full" ? "The consumer has stopped, and the producer only gets as far as the first fire that still burns. Without a free slot, it must wait." : now === "empty" ? "The producer has stopped, and the consumer has put out every fire. Both counters are equal now: the ring is empty." : "Both threads have stopped. The fires that still burn are the values between head and tail." }); } if (P.go && C.go) told = ""; }
    const S = [0, 1].map(spirit), c = camera(), tones = [V.mix(G.c.c3, [1, 0.75, 0.35], 0.3), V.mix(G.c.c1, [0.6, 0.95, 1], 0.3)]; S.forEach((p, k) => { const t = trails[k]; t.unshift(p); if (t.length > 52) t.pop(); }); const trail = S.flatMap((p, k) => Array.from({ length: 18 }, (_, i) => { const q = trails[k][Math.min(trails[k].length - 1, i * 2)]; return i === 0 ? [...p, 1] : [...q, trails[k].length > i * 2 ? 0.95 * (1 - i / 18) : 0]; }));
    const all = { ...c.set, uDice: dice(), uPage: G.c.page, uTime: time, uFlame: [1.0, 0.44, 0.10], uBowl: vec4s(ring.fire.map((f, i) => [...spot(i), 0, f])), uSpirit: vec4s(S.map((p) => [...p, 0])), uSpiritTone: tones.flat(), uPuff: ring.puff, uMissed: ring.miss, uMiss: G.c.bad, uTrail: vec4s(trail), uWaits: [ring.p.wait > 0.5 ? 1 : 0, ring.c.wait > 0.5 ? 1 : 0] };
    Kit.begin(); gl.depthMask(false); use(program("floor", RAY_VS, FLOOR_FS.replace("out vec4 o;", `out vec4 o;${PACK}`).replace(/o = vec4\((mix\(c, uPage.*?\.92\)), 1\.\);/, "o = pack($1);")), all); full(); gl.depthMask(true); use(program("bowl", BOWL_VS, BOWL_FS), all); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36 * (PROFILE.length - 1) * 6, SLOTS); Kit.open();
    Kit.add(() => { for (const [n, vs, fs, k] of [["fire", FIRE_VS, FIRE_FS, SLOTS], ["steam", STEAM_VS, STEAM_FS, SLOTS], ["spirit", SPIRIT_VS, SPIRIT_FS, 36]]) { use(program(n, vs, fs), all); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k); } }); Kit.show({ glow: 0.16, rim: 70, still: false });
    const size = clamp(G.W / 56, 11.5, 19), say = []; [["tail", ring.tail, 0], ["head", ring.head, 1]].forEach(([name, n, k]) => { const p = spot(k ? ring.c.x : ring.p.x), out = k ? 0.70 : 1.22, q = c.project([p[0] * out, p[1] * out, k ? 0.1 : 0.55]); say.push({ s: `${name} ${n}`, x: clamp(q[0], size * 3.4, G.W - size * 3.4), y: clamp(q[1], size, G.H - size), size: size * (over === k && at === LAST ? 1.15 : 1), weight: 700, color: V.mix(tones[k], G.c.ink, 0.35), halo: 0.9, alpha: 1 }); }); Type.put(say); return on;
  },
});
