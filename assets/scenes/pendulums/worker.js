/* Grover's search as pendulums on one bar. All of them swing equally far at the beginning. The marked one is a little longer, and swing by swing, it gets all of the motion from the others, because the bar carries
   it from one to the other. After about 1.7 √N swings we hold the bar, and if we don't, the motion goes back. swing.js calculates all of this, nothing is staged. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./swing.js" + VERSION, "./look.js" + VERSION);
const LAST = 4, BEAT = 1.25, FULL = 2.25, KEEP = 1.6;
let sw = null, plan = null, n = 16, mark = 10, old = [], grow = null, hold = null, over = -1, rest = 0, clock = 0, stop = true, told = true, many = null;
const rate = () => plan.period / BEAT;
const keepPlace = () => { old.unshift([sw.a, sw.b, sw.bar, sw.t]); if (old.length > 400) old.length = 400; };
/* m: how many, marked: the long one or none (-1) */
function start(m, marked, end) { n = m; plan = tune(m); mark = marked; sw = new Swing(m, marked < 0 ? 0.999999 : plan.r); stop = end; old = []; clock = 0; told = true; sw.go(0); for (let i = 0; i < 90; i++) old.push([sw.a * Math.cos(i * 0.0), sw.b, sw.bar, -1]); hold.set(0); grow.set(marked < 0 ? 0 : 1); }
function run(t) { const k = Math.ceil(t / 0.045), h = t / k; for (let i = 0; i < k; i++) { let d = h; if (stop && !sw.fixed && mark >= 0 && sw.t + d >= plan.t) { sw.go(plan.t - sw.t); sw.fixed = true; hold.to = 1; d = 0.001; } sw.go(d); keepPlace(); } }
const camera = () => { const a = G.W / G.H, far = 15.5, half = Math.max(5.1, 2.6 * a); return lens({ eye: [-far * 0.84, -far * 0.54, 3.1], at: [0, 0, 1.94], shift: [0.075, 0], wide: half / far, high: half / far / a, near: 3, far: 60, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }); };
function begin(i, now) {
  if (i === 0) start(16, -1, true); else if (i === 1) start(16, 10, true); else if (i === 2) start(16, 10, false); else if (i === 3) start(64, 41, true); else start(16, 4, true);
  if (now) { run(i === 0 ? 0.001 + plan.period * 4 : i === 2 ? plan.t * 2.0 : i === LAST ? 0.4 : plan.t + plan.period * 0.8); if (sw.fixed) hold.set(1); }
}
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); if (!grow) { grow = spring(0, { half: 0.2 }); hold = spring(0, { half: 0.1 }); } if (!sw) begin(G.step, true); },
  step(i, instant) { begin(i, instant || G.calm); rest = 0; },
  pointer(p) {
    if (G.step !== LAST) return; const c = camera(); let best = -1, d = 26; if (p.on || p.click) for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * (2 * WIDE / (n - 1)), a = c.project([x, 0, TOP]), b = c.project([x, 0, TOP - LONG]), t = clamp((p.y - a[1]) / (b[1] - a[1])), q = Math.abs(p.x - mix(a[0], b[0], t)) + (p.y > b[1] + 40 || p.y < a[1] - 30 ? 99 : 0); if (q < d) { d = q; best = i; } }
    if (best !== over) { over = best; rest = 0; } if (p.click && best >= 0) { start(16, best, true); told = false; rest = 0; if (G.calm) { run(plan.t + 1.5); hold.set(1); } }
  },
  draw(dt) {
    rest += dt; const live = G.calm ? 0 : 1 - smooth(26, 30, rest); let on = live > 0; if (live > 0) run(dt * rate() * live); if (grow.go(dt)) on = true; if (hold.go(dt)) on = true; clock += dt;
    if (!told && sw.fixed) { told = true; postMessage({ type: "say", text: `Number ${mark} now has nearly all of the motion. In the same way, a measurement would give us the marked number almost with certainty.` }); }
    const W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), c = camera(), path = []; { const now = sw.t, span = plan.period * 0.62; let j = 0; for (let k = 0; k < TRAIL; k++) { const t = now - (span * k) / (TRAIL - 1); while (j < old.length - 2 && old[j + 1][3] > t) j++; const A = old[j], B = old[j + 1], f = A[3] > B[3] ? clamp((A[3] - t) / (A[3] - B[3])) : 0; path.push([mix(A[0], B[0], f) * FULL, mix(A[1], B[1], f) * FULL, mix(A[2], B[2], f) * FULL, 0]); } }
    const all = { ...c.set, uDice: dice(), uTone: G.c.c1, uMark: G.c.c3, uPage: G.c.page, uView: [W, H], uN: n, uBar: path[0][2], uMarked: mark, uSize: n > 20 ? 0.105 : 0.215, uLen: 1 / plan.r, uHeat: 1 / c.high, uGrow: grow.x, uPath: vec4s(path), uOver: over };
    const wide = sw.wide.map((q) => q * FULL), bodies = (m) => {
      const s = { ...all, uMirror: m }, rod = (A, B, bend, r) => { use(program("rod", ROD_VS, ROD_FS), { ...s, uA: [...A, r], uB: [...B, r], uBend: bend, uClamp: hold.x }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 34); }, e = WIDE + 0.55; gl.enable(gl.BLEND); gl.bindVertexArray(empty); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      rod([e, 0, 0], [e, 0, TOP + 0.05], 1, 0.075); use(program("wire", WIRE_VS, WIRE_FS), s); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); rod([-e, 0, TOP], [e, 0, TOP], 0, 0.095); rod([-e, 0, 0], [-e, 0, TOP + 0.05], 1, 0.075);
      gl.blendFunc(gl.ONE, gl.ONE); use(program("arc", ARC_VS, ARC_FS), { ...s, uWide: wide }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 82, n); use(program("path", PATH_VS, PATH_FS), s); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * TRAIL, n); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); use(program("ball", BALL_VS, BALL_FS), s); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.disable(gl.BLEND);
    };
    const under = target("under", W, H), main = target("light", W, H); into(under); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); bodies(-1); into(main); use(program("floor", RAY_VS, FLOOR_FS), { ...all, uMirror: 1, uUnder: under, uPx: [1 / W, 1 / H] }); full(); bodies(1);
    Kit.w = W; Kit.h = H; Kit.main = main; Kit.show({ glow: 0.17, rim: 70, still: false });
    const words = [], place = (i) => c.project([(i - (n - 1) / 2) * ((2 * WIDE) / (n - 1)), path[0][2], TOP + 0.34]), size = clamp(G.W / 62, 12, 18);
    if (mark >= 0) { const s = Math.floor(Math.min(sw.t, sw.fixed ? plan.t : 1e9) / plan.period + 0.02); words.push({ s: `${s} ${s === 1 ? "swing" : "swings"}`, x: G.W * 0.045, y: G.H - 34, size, weight: 650, color: G.c.ink, align: "left", halo: 0.8, alpha: 1 }); }
    for (const [i, a] of [[mark, grow.x], [over === mark ? -1 : over, 0.8]]) if (i >= 0) { const p = place(i); words.push({ s: `${i}`, x: p[0], y: p[1], size, weight: 700, color: i === mark ? G.c.c3 : G.c.ink, halo: 0.6, alpha: a }); } Type.put(words);
    return on;
  },
});
