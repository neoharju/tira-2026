/* Cuckoo hashing with eggs and nests. hash.js moves the eggs, and here we only see it. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./hash.js" + VERSION, "./look.js" + VERSION);
const LAST = 5, SIZE = 0.195, ORDER = ["a", "b", "c", "d", "e", "f"], MOST = 24;
let table = null, eggs = [], jobs = [], time = 0, rest = 0, at = -1, reeds = null, kicks = 0, count = false, fail = false, pick = -1, over = -1, hot = null, after = null;
const tones = () => [G.c.c1, G.c.c3, G.c.c6, G.c.cur, [0.72, 0.80, 0.84]];
const seat = (n, s, room) => { const p = PLACE[n]; return room === 1 ? [p[0], p[1], p[2] + 0.02] : [p[0] + (s ? 0.21 : -0.21), p[1] + (s ? 0.04 : -0.05), p[2] + 0.03]; };
const above = (pair) => { const a = PLACE[pair[0]], b = PLACE[pair[1]]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 3.0]; };
function lay(pair, i, p) { return { pair, p: p.slice(), from: p.slice(), to: p.slice(), t: 1, nest: -1, slot: 0, turn: [i * 2.4, 1.25 + 0.25 * Math.sin(i * 5)], glow: 0 }; }
function sit(m) { const [e, n, s] = m, q = eggs[e]; q.nest = n; q.slot = s; q.p = seat(n, s, table.room); q.to = q.p; q.t = 1; }
/* Everything that happened before step i */
function before(i) { table = new Table(i === 4 ? 2 : 1); eggs = []; const story = i === 4 ? Object.keys(PAIRS) : [...ORDER, ...(i >= 2 && i <= 3 ? ["g"] : []), ...(i === 3 ? ["x"] : [])]; for (const k of story) { const r = table.insert(PAIRS[k]); eggs.push(lay(PAIRS[k], eggs.length, [0, 0, 0])); r.moves.forEach(sit); } jobs = []; kicks = 0; count = i === 2 || i === 3; fail = false; pick = -1; after = null; }
/* A new egg waits above its two nests, and then the moves come one after the other */
function add(pair, wait = 1.1, quick = 1) { const r = table.insert(pair), e = eggs.length, p = above(pair); eggs.push(lay(pair, e, [p[0], p[1], 6.4])); jobs.push({ e, p, wait: 0, long: 0.8 * quick }); r.moves.forEach(([q, n, s], i) => jobs.push({ e: q, n, s, wait: i ? 0 : wait * quick, long: Math.max(0.36, 0.80 - 0.035 * i) * quick, kick: i > 0 })); if (!r.ok) jobs.push({ e: r.out, p: [...above(eggs[r.out].pair).slice(0, 2), 2.5], wait: 0, long: 0.6, kick: true, out: true }); return r; }
function jump() { while (jobs.length) end(jobs.shift()); }
function end(j) { const q = eggs[j.e]; if (j.kick && !j.counted) kicks++; if (j.p) { q.p = j.p.slice(); q.nest = -1; if (j.out) fail = true; } else { q.nest = j.n; q.slot = j.s; q.p = seat(j.n, j.s, table.room); } q.fly = false; }
function begin(i, now) { before(i); at = i; if (i === 1) add(PAIRS.g); if (i === 2) add(PAIRS.x); if (i === 3) add(PAIRS.h); if (i === 4) MORE.forEach((p, k) => add(p, 0.25, 0.62)); if (now) jump(); }
const camera = () => { const a = G.W / G.H, far = 16, half = Math.max(6.75, 3.05 * a); return lens({ eye: [0, -far * 0.82, far * 0.60], at: [0, 0.10, 1.0], wide: half / far, high: half / far / a, near: 3, far: 60, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }); };
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); if (!hot) hot = PLACE.map(() => spring(0, { half: 0.10 })); const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, STRANDS, gl.STATIC_DRAW); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, 16 * i); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); reeds = vao; if (at < 0) begin(G.step, true); },
  step(i, instant) { begin(i, instant || G.calm); rest = 0; },
  pointer(p) {
    if (G.step !== LAST) return; const c = camera(); let best = -1, d = 1e9; if (p.on || p.click) PLACE.forEach((q, i) => { const s = c.project(q), e = Math.hypot(s[0] - p.x, (s[1] - p.y) * 1.3) / c.scale(s[2]); if (e < d) { d = e; best = i; } }); if (d > 0.95) best = -1; if (best !== over) { over = best; rest = 0; }
    if (!p.click || best < 0 || jobs.length) return; rest = 0; if (fail) { before(LAST); pick = best; return; } if (pick < 0) { pick = best; return; } if (pick === best) { pick = -1; return; }
    const pair = [pick, best]; pick = -1; kicks = 0; count = true; const r = add(pair, 0.35), full = table.at.filter((q) => q[0] !== undefined).length;
    after = !r.ok ? "The eggs only throw each other out in a circle, and one of them stays without a nest. The table must grow now. Click on a nest to begin again." : r.kicks === 0 ? `One of the two nests was free. Now ${full} of the 10 nests are taken.` : `The new egg needed ${r.kicks} ${r.kicks === 1 ? "kick" : "kicks"}, and every egg still lies in one of its own two nests. Now ${full} of the 10 nests are taken.`; if (G.calm) jump();
  },
  draw(dt) {
    let on = false; if (jobs.length) { const j = jobs[0], q = eggs[j.e]; on = true; if (j.wait > 0) j.wait -= dt; else { if (!q.fly) { q.fly = true; q.from = q.p.slice(); j.t = 0; if (j.kick) { kicks++; j.counted = true; } } j.t += dt / j.long; const to = j.p || seat(j.n, j.s, table.room), t = Math.min(1, j.t), k = j.p ? 1 - (1 - t) ** 3 : smooth(0, 1, t), lift = j.p ? 0 : 1.15 * Math.sin(Math.PI * Math.min(1, t)) * (q.from[2] < 2 ? 1 : 0.25); q.p = V.mix(q.from, to, k); q.p[2] += lift; if (t >= 1) { end(j); jobs.shift(); } } } else if (after) { postMessage({ type: "say", text: after }); after = null; }
    hot.forEach((h, i) => { h.to = i === pick ? 1 : at === LAST && over === i && !jobs.length ? 0.45 : 0; if (h.go(dt)) on = true; }); for (const [i, q] of eggs.entries()) { const w = q.fly || q.nest < 0 ? 1 : 0; if (Math.abs(q.glow - w) > 0.004) { q.glow += (w - q.glow) * (1 - Math.exp(-dt * 7)); on = true; } } if (on) rest = 0; else rest += dt; const live = G.calm ? 0 : 1 - smooth(5, 8, rest); time += dt * live; if (live > 0) on = true;
    const c = camera(), Q = tones(), pad = (a) => { while (a.length < MOST) a.push([0, 0, 0, 0]); return vec4s(a); }, E = pad(eggs.map((q) => [...q.p, SIZE])), T = pad(eggs.map((q) => [...q.turn, 0, 0])), C = pad(eggs.map((q, i) => [...Q[i % 5], q.glow])), from = [], to = []; for (let i = 0; i < MOST; i++) for (let k = 0; k < 2; k++) { const q = eggs[i]; if (!q || q.p[2] > 5) { from.push([0, 0, 0, 0]); to.push([0, 0, 0, 0]); continue; } const n = q.pair[k], mine = q.nest === n && !q.fly, dim = (eggs.length > 10 ? 0.35 : 0.6) + 0.7 * q.glow; from.push([...q.p, mine ? 0 : dim]); const g = PLACE[n]; to.push([g[0], g[1], g[2] + 0.10, 0]); }
    const all = { ...c.set, uDice: dice(), uPage: G.c.page, uTime: time, uThin: 0.42 / c.scale(1) , uPixel: 1 / c.scale(1), uEgg: E, uTurn: T, uTone: C, uHot: vec4s(PLACE.map((p, i) => [...p, hot[i].x])), uHotTone: G.c.c1, uFrom: vec4s(from), uTo: vec4s(to) };
    Kit.begin(); use(program("water", RAY_VS, WATER_FS), all); gl.depthMask(false); full(); gl.depthMask(true); for (const f of [-1, 1]) { use(program("strand", STRAND_VS, STRAND_FS), { ...all, uFlip: f }); gl.bindVertexArray(reeds); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (BITS + 1), STRANDS.length / 12); gl.bindVertexArray(empty); use(program("egg", EGG_VS, EGG_FS), { ...all, uFlip: f }); gl.drawArraysInstanced(gl.TRIANGLES, 0, 26 * 16 * 6, Math.min(MOST, eggs.length)); if (f < 0) gl.clear(gl.DEPTH_BUFFER_BIT); }
    Kit.open(); Kit.add(() => { use(program("beam", BEAM_VS, BEAM_FS), all); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 50, 48); }); Kit.show({ glow: 0.14, rim: 70, still: false });
    const size = clamp(G.W / 58, 11.5, 19); Type.put(count ? [{ s: `${kicks} ${kicks === 1 ? "kick" : "kicks"}`, x: G.W * 0.05, y: G.H * 0.10, size: size * 1.1, weight: 700, color: fail ? G.c.bad : G.c.ink, align: "left", halo: 0.9, alpha: 1 }] : []); return on;
  },
});
