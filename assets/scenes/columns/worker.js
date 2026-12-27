/* Snapshots of a small bank. The height is the time, and every transfer gives two accounts a new layer at the same height. A report without a snapshot reads its accounts one after the other, and is wrong; a sheet
   of light at one height is a snapshot, and its sum is always right. All sums are really added up from the layers. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./look.js" + VERSION);
const LAST = 5, MOVES = [[0.75, 0, 3, 30], [1.4, 4, 1, 20], [2.22, 1, 5, 50], [2.98, 3, 0, 40], [3.62, 2, 4, 60], [4.05, 5, 2, 30]], SNAP = [1.9, 3.3], ENDS = [1.9, 3.3, 3.3, 4.4, 4.4, 4.4], FROM = [0, 1.9, 1.9, 3.3, 4.4, 4.4], TIME = [4.2, 3.6, 3.6, 3.4, 0.1, 0.1];
/* Every account: the moments of its versions and their values */
const BANK = Array.from({ length: KEYS }, (_, k) => { const v = [{ z: 0, x: 100 }]; for (const [z, a, b, m] of MOVES) if (a === k || b === k) v.push({ z, x: v[v.length - 1].x + (b === k ? m : -m) }); return v; });
const value = (k, z) => BANK[k].reduce((x, v) => (v.z <= z ? v.x : x), 0), total = (z) => BANK.reduce((s, _, k) => s + value(k, z), 0), readAt = (k) => 1.96 + 0.19 * k;
let now = 0, run = 0, sheet = [], gone = null, at = -1, time = 0, rest = 0, own = 2.6, reads = [], drag = false;
function begin(i, inst) {
  at = i; run = 0; now = inst ? ENDS[i] : FROM[i]; const on = (j, z, s) => { sheet[j].z.to = z; if (sheet[j].s.x < 0.05 || inst) sheet[j].z.set(z); sheet[j].s.to = s; if (inst) { sheet[j].s.set(s); sheet[j].w.set(s ? 5 : -5); } else if (s && sheet[j].s.x < 0.05) sheet[j].w.set(-5); sheet[j].w.to = 5; };
  on(0, SNAP[0], i === 2 || i === 3 ? 1 : 0); on(1, i === LAST ? own : SNAP[1], i >= 3 ? 1 : 0); if (i === 3 && !inst) sheet[1].s.set(0); gone.to = i === 4 ? 1 : 0; if (inst) gone.set(gone.to); reads = Array.from({ length: KEYS }, () => (i === 1 && inst ? 1 : 0));
}
const camera = () => { const a = G.W / G.H, far = 17, half = Math.max(5.65, 2.95 * a); return lens({ eye: [0, -far * 0.955, 2.25 + far * 0.24], at: [0, 0, 2.02], wide: half / far, high: half / far / a, near: 3, far: 60, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }); };
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); if (!sheet.length) { sheet = [0, 1].map(() => ({ z: spring(1, { half: 0.12 }), s: spring(0, { half: 0.14 }), w: spring(-5, { half: 0.24 }) })); gone = spring(0, { half: 0.35 }); } if (at < 0) begin(G.step, true); },
  step(i, instant) { begin(i, instant || G.calm); rest = 0; },
  pointer(p) {
    if (G.step !== LAST) return; if (!(p.down || p.click)) { if (drag) { drag = false; tell(); } return; } const c = camera(), a = c.project([0, -HALF, 0])[1], b = c.project([0, -HALF, 4.4])[1]; own = clamp((4.4 * (p.y - a)) / (b - a), 0.05, 4.35); sheet[1].z.to = own; if (G.calm) sheet[1].z.set(own); drag = p.down; rest = 0; if (p.click) tell();
  },
  draw(dt) {
    let on = false; const T = TIME[Math.max(at, 0)]; if (now < ENDS[at] - 1e-6) { now = Math.min(ENDS[at], now + ((ENDS[at] - FROM[at]) * dt) / T); on = true; } for (const s of sheet) for (const k of ["z", "s", "w"]) if (s[k].go(dt)) on = true; if (gone.go(dt)) on = true; if (at === 3 && now < SNAP[1] + 0.02) sheet[1].s.to = 1;
    if (at === 1) reads = reads.map((r, k) => (now >= readAt(k) ? Math.min(1, r + dt * 5) : 0)); if (on) rest = 0; else rest += dt; const live = G.calm ? 0 : 1 - smooth(4, 7, rest); time += dt * live; if (live > 0) on = true;
    const W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), c = camera(), main = target("light", W, H), cuts = BANK.flatMap((v) => { const q = v.slice(1).map((e) => e.z); while (q.length < CUTS) q.push(99); return [q.slice(0, 4), q.slice(4, 8)]; }), A = V.mix(G.c.c1, [0.6, 1, 1], 0.25), B = G.c.c6;
    into(main); use(program("ice", RAY_VS, ICE_FS), { ...c.set, uDice: dice(), uTone: V.mix(G.c.cur, G.c.c1, 0.35), uDeep: G.c.cur, uSheetA: A, uSheetB: B, uPage: G.c.page, uNow: now, uTime: time, uGone: gone.x, uSheet: vec4s(sheet.map((s) => [s.z.x, s.s.x, s.w.x, 0])), uCut: vec4s(cuts), uRead: vec4s(reads.map((r, k) => [readAt(k), at === 1 ? r : 0, 0, 0])) }); full(); Kit.w = W; Kit.h = H; Kit.main = main; Kit.show({ glow: 0.15, rim: 60, still: false });
    const say = [], size = clamp(G.W / 58, 11, 19), x = (k) => (k - (KEYS - 1) / 2) * GAP; BANK.forEach((v, k) => { const f = c.project([x(k), -HALF, -0.02]); say.push({ s: "ABCDEF"[k], x: f[0], y: f[1] + size * 1.05, size, weight: 700, color: G.c.ink, halo: 0.8, alpha: 0.9 }); v.forEach((e, i) => { const end = i + 1 < v.length ? Math.min(v[i + 1].z, now) : now; if (e.z > now || end - e.z < 0.2) return; const dead = gone.x * (end < now && end <= sheet[1].z.x ? 1 : 0), p = c.project([x(k), -HALF, (e.z + end) / 2]), lit = sheet.some((s) => s.s.x > 0.5 && s.w.x > x(k) && s.z.x >= e.z && s.z.x <= end) || (reads[k] > 0.5 && at === 1 && readAt(k) >= e.z && readAt(k) <= end); say.push({ s: `${e.x}`, x: p[0], y: p[1], size: size * (lit ? 1.12 : 1), weight: lit ? 760 : 600, color: G.c.ink, halo: 0.6, alpha: (lit ? 1 : 0.62) * (1 - 0.8 * dead) }); }); });
    const mark = (z, s, a, col) => { const p = c.project([5.0, -0.5, z]); say.push({ s, x: Math.min(p[0] + 8, G.W - size * 5), y: p[1], size, weight: 720, color: col, align: "left", halo: 0.9, alpha: a }); }; sheet.forEach((s, j) => { if (s.s.x > 0.05 && s.w.x > 3.5) mark(s.z.x, `sum ${total(s.z.x)}`, s.s.x, j ? B : A); }); if (at === 1 && reads[KEYS - 1] > 0.5) mark(readAt(KEYS - 1), `sum ${reads.reduce((s, _, k) => s + value(k, readAt(k)), 0)}`, 1, G.c.bad); Type.put(say); return on;
  },
});
function tell() { const n = MOVES.filter((m) => m[0] <= own).length; postMessage({ type: "say", text: `At this height, ${["no transfer has", "one transfer has", "two transfers have", "three transfers have", "four transfers have", "five transfers have", "all six transfers have"][n]} been committed. A snapshot never cuts a transfer in half, and the sum is therefore ${total(own)} again.` }); }
