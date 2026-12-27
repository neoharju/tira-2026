/* Divergence as rowing. See crew.js for the rule. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./crew.js" + VERSION, "./look.js" + VERSION);
const LAST = 4, START = 0.195, GOAL = 0.945, WAY = GOAL - LONG / 2 - START, all = (k) => Array(OARS).fill(k);
let ships = [], whirls = null, buf = null, seat = 0, time = 0, rest = 0, at = -1, over = null, mine = all(0);
const placeX = (s) => START + (WAY * s.done) / (WORK * OARS), bench = (i) => (-0.36 + (0.72 * (i >> 1)) / 15) , side = (i) => (i & 1 ? 1 : -1);
const asp = () => G.H / G.W;
function crew(i) { return i === 0 ? [new Ship(0.5, all(0))] : i === 1 ? [new Ship(0.29, all(0)), new Ship(0.70, MIXED)] : i === 2 ? [new Ship(0.29, all(0)), new Ship(0.70, all(1))] : i === 3 ? [new Ship(0.29, all(0), LOOPS), new Ship(0.70, all(0), LOOPS, true)] : [new Ship(0.5, mine)]; }
function begin(i, now) { at = i; ships = crew(i); whirls.fill(-99); if (now && (i < LAST || G.calm)) { ships.forEach((s) => s.finish()); } }
function splash(s) { const x = placeX(s); for (let i = 0; i < OARS; i++) if (s.now[i]) { whirls.set([x + bench(i) * LONG - REACH * 0.36, s.y * asp() + side(i) * (BEAM + REACH * 0.80), time, s.kind[i]], 4 * seat); seat = (seat + 1) % WHIRLS; } }
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); if (!whirls) whirls = new Float32Array(4 * WHIRLS).fill(-99); const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, whirls.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 1); gl.bindVertexArray(null); buf = { vao, b }; if (at < 0) begin(G.step, true); },
  step(i, instant) { begin(i, instant || G.calm); rest = 0; },
  pointer(p) {
    if (G.step !== LAST) return; const s = ships[0], x = placeX(s); let best = null, d = 1e9; if (p.on || p.click) for (let i = 0; i < OARS; i++) { const X = (x + bench(i) * LONG) * G.W, Y = s.y * G.H, y = p.y - Y, e = Math.abs(p.x - X) + (y * side(i) < 0 ? 999 : 0) + (Math.abs(y) > (BEAM + REACH) * G.W + 14 ? 999 : 0); if (e < d) { d = e; best = i; } } if (d > 14) best = null;
    if (best !== over) { over = best; rest = 0; } if (p.click && best !== null) { mine = mine.slice(); mine[best] = 1 - mine[best]; ships = [new Ship(0.5, mine)]; ships[0].wait = 0.7; whirls.fill(-99); tell(); rest = 0; if (G.calm) ships[0].finish(); }
  },
  draw(dt) {
    let on = false; time += dt * (G.calm ? 0 : 1 - smooth(6, 9, rest)); for (const s of ships) if (s.go(dt, splash)) on = true; if (on) rest = 0; else rest += dt; if (!G.calm && rest < 9) on = true;
    const W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), main = target("light", W, H), S = [0, 1].map((i) => { const s = ships[i]; return s ? [placeX(s), s.y * asp(), s.now ? 0.35 + (0.9 * s.now.reduce((a, b) => a + b, 0)) / OARS : 0.15 + 0.3 * Math.exp(-rest), 1] : [0, 0, 0, 0]; });
    const oars = [], oars2 = [], men = []; for (let q = 0; q < 2; q++) for (let i = 0; i < OARS; i++) { const s = ships[q]; if (!s) { oars.push([0, 0, 0, 0]); oars2.push([0, 0, 0, 0]); men.push([0, 0, 0, 0]); continue; } const [a, wet] = s.oar(i), busy = s.now ? s.now[i] : s.end ? 0.25 : 0.6, hov = at === LAST && over === i ? 0.5 : 0; oars.push([S[q][0] + bench(i) * LONG, S[q][1] + side(i) * BEAM * 0.95, a * 0.50, side(i)]); oars2.push([wet, s.kind[i], Math.min(1, busy + hov), 1]); men.push([bench(i), side(i) * 0.52, s.kind[i], Math.min(1, busy + hov) * 0.9]); }
    const all_ = { uView: [W, H], uDice: dice(), uTime: time, uNow: time, uTone: [G.c.c1, G.c.c3].flat(), uLamp: V.mix(G.c.c3, [1, 1, 1], 0.4), uShip: vec4s(S), uOar: vec4s(oars), uOar2: vec4s(oars2), uMan: vec4s(men), uBeat: [0, 1].map((i) => (ships[i] && ships[i].now ? Math.exp(-ships[i].t * 5) : 0)), uGoal: GOAL, uGoalOn: 1 };
    into(main); use(program("sea", FULL_VS, SEA_FS), all_); full(); gl.bindBuffer(gl.ARRAY_BUFFER, buf.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, whirls); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(program("whirl", WHIRL_VS, WHIRL_FS), all_); gl.bindVertexArray(buf.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, WHIRLS); gl.bindVertexArray(empty); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    use(program("oar", OAR_VS, OAR_FS), all_); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 64); use(program("hull", HULL_VS, HULL_FS), all_); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 2); gl.disable(gl.BLEND); Kit.w = W; Kit.h = H; Kit.main = main; Kit.show({ glow: 0.13, rim: 60, still: false });
    const size = clamp(G.W / 58, 11.5, 19); Type.put(ships.map((s) => ({ s: `${s.strokes} ${s.strokes === 1 ? "stroke" : "strokes"}`, x: G.W * 0.045, y: s.y * G.H - (BEAM + REACH) * G.W - size * 0.9, size, weight: 680, color: G.c.ink, align: "left", halo: 0.9, alpha: 1 }))); return on;
  },
});
function tell() {
  const n = mine.filter((k) => k).length, m = Math.min(n, OARS - n);
  postMessage({ type: "say", text: !m ? "All lanes take the same branch, and every stroke uses all 32 oars. An if that sends the whole warp the same way costs almost nothing." : m === 1 ? "A single lane is enough. The warp must now go through both branches, with 31 oars waiting during every second stroke." : `Now ${m} lanes go the other way. The warp still needs two strokes where one used to be enough, no matter how many lanes differ.` });
}
