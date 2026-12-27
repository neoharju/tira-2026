/* Pages of a B+ tree as cells. tree.js has the tree and its motion, look.js has the light. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./tree.js" + VERSION, "./look.js" + VERSION);
let keyBox = null, time = 0, rest = 0, view = null, queue = [], told = null, at = -1, wait = 0; const ROOM = 20;
const tone = (v) => { const u = clamp(v / 100) * 3.999, i = Math.floor(u); return V.mix(G.c[`r${i}`], G.c[`r${i + 1}`], u - i); };
/* The tree at the beginning of step i: every insert before it, at once */
function set(i) { Tree.clear(); for (const v of [20, 40, 60, ...TALE.slice(0, i).flat().map((q) => q[0])]) Tree.now_(v); Tree.pairs = []; Tree.place(true); }
function camera(snap, dt) {
  const w = Math.max(Tree.wide, 9.5) + 1.1, h = Tree.high + 3.6, s = Math.min(G.W / w, G.H / h, 92), to = [0, Tree.high / 2 + 0.2, s]; if (!view || snap) { view = spring(to, { half: 0.42 }); return false; } view.to = to; return view.go(dt);
}
/* A click drops a new key into the water. Its value fits between the two keys that are nearest to the click */
function fresh(px) {
  const [cx, , s] = view.x, x = (px - G.W / 2) / s + cx, L = Tree.keys.filter((k) => !k.copy && k.home).sort((a, b) => a.v - b.v); let i = 0; while (i < L.length && L[i].x.x < x) i++;
  const lo = i ? L[i - 1].v : 0, hi = i < L.length ? L[i].v : 100, used = new Set([...L.map((k) => k.v), ...queue, ...Tree.keys.map((k) => k.v)]), free = []; for (let v = lo + 1; v < hi; v++) if (!used.has(v)) free.push(v); if (free.length) return free[Math.floor(free.length / 2)]; for (let d = 1; d < 100; d++) for (const v of [lo + d, lo - d]) if (v > 0 && v < 100 && !used.has(v)) return v; return null;
}
const COPY_FS = `${HEAD}uniform sampler2D uTex; in vec2 vUV; out vec4 o; void main() { o = vec4(textureLod(uTex, vUV, 0.).rgb, 1.); }`;
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); keyBox = null; if (!Tree.cells.length) set(G.step); },
  step(i, instant) {
    queue = []; told = null; const now = instant || G.calm; if (now) { set(Math.min(i + 1, TALE.length)); view = null; at = i; return; }
    if (at !== i - 1 || Tree.jobs.length || i === 0) { set(i); if (at !== i - 1) view = null; } at = i; for (const [v, t, f] of TALE[i]) Tree.insert(v, Tree.now + t, f);
  },
  pointer(p) { if (G.step !== TALE.length - 1 || !p.click || !view || queue.length > 5) return; const v = fresh(p.x); if (v !== null) queue.push(v); },
  draw(dt) {
    let on = false; if (queue.length && !Tree.jobs.length) {
      if (Tree.keys.filter((k) => !k.copy).length >= ROOM + 4) { set(1); queue = []; postMessage({ type: "say", text: "The tree no longer fits into the picture. Let's start again with a single page." }); }
      else { const v = queue.shift(), split = Tree.split, grown = Tree.grown; if (G.calm) { Tree.now_(v); Tree.pairs = []; Tree.place(true); } else Tree.insert(v, Tree.now, 1.25); told = { v, split, grown }; }
    }
    if (Tree.go(dt)) on = true; if (told && !Tree.jobs.length) { const n = Tree.split - told.split, up = Tree.grown > told.grown; postMessage({ type: "say", text: n === 0 ? `There was still room for ${told.v}, so no other page had to change.` : up ? `This time the splits went all the way up to the root, which makes the tree one level taller.` : n > 1 ? `The page was full and so was its parent. Both of them had to split.` : `There was no room left for ${told.v}, so the page split and its parent got another key.` }); told = null; }
    if (camera(false, dt)) on = true; if (on) rest = 0; else rest += dt; const live = G.calm ? 0 : 1 - smooth(1.6, 4.2, rest); time += dt * live; if (live > 0) on = true;
    const W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), [cx, cy, s] = view.x, all = { uCam: [cx, cy, s, 0], uSize: [G.W, G.H], uDice: dice(), uPage: G.c.page, uTime: time }, back = target("back", W, H, { mips: true }), main = target("light", W, H);
    const water = target("water", W / 2, H / 2); into(water); use(program("water", FULL_VS, WATER_FS), all); full(); into(back); use(program("copy", FULL_VS, COPY_FS), { uTex: water }); full(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(empty);
    const skin = V.mix(G.c.c5, G.c.c1, 0.45), thread = (ab, light, grow, flat = 0) => { if (light < 0.01) return; use(program("thread", THREAD_VS, THREAD_FS), { ...all, uAB: ab, uGrow: grow, uFlat: flat, uLight: light, uTone: V.mul(skin, flat ? 0.55 : 0.8) }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 66); };
    const leaves = Tree.cells.filter((c) => !c.kids).sort((a, b) => a.x0.x - b.x0.x); leaves.forEach((c, i) => { const n = leaves[i + 1], p = n && Tree.pairs.find((q) => q.a === c && q.b === n); if (n) thread([c.x1.x + c.r.x * 0.9, c.y.x, n.x0.x - n.r.x * 0.9, n.y.x], p ? clamp(1 - p.k * 2) : 1, 1, 1); });
    for (const c of Tree.cells) if (c.kids) for (const k of c.kids) { const [a, b] = Tree.thread(c, k), g = clamp(k.link.x); thread([...a, ...b], clamp(g * 3) * clamp(c.r.x / R), g); }
    gl.disable(gl.BLEND); smaller(back); into(main); use(program("copy", FULL_VS, COPY_FS), { uTex: back }); full();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(empty); const twins = new Map(Tree.pairs.map((p) => [p.b, p])), firsts = new Map(Tree.pairs.map((p) => [p.a, p]));
    for (const c of Tree.cells) {
      if (twins.has(c) || c.r.x < 0.02) continue; const p = firsts.get(c), both = p ? [c, p.b] : [c], A = both.map((q) => [q.x0.x, q.x1.x, q.y.x, q.r.x]), keys = Tree.keys.filter((k) => both.includes(k.home) || (k.wait && both.includes(k.wait) && !k.lift)).slice(0, 12), m = 0.95, full = both.some((q) => q.keys.length > MOST) ? 1 : 0; c.warm = (c.warm || 0) + ((p ? p.k : full) - (c.warm || 0)) * (1 - Math.exp(-dt * 7)); if (Math.abs((p ? p.k : full) - c.warm) > 0.01) on = true;
      use(program("cell", CELL_VS, CELL_FS), { ...all, uBox: [Math.min(...A.map((a) => a[0] - a[3])) - m, Math.min(...A.map((a) => a[2] - a[3])) - m, Math.max(...A.map((a) => a[1] + a[3])) + m, Math.max(...A.map((a) => a[2] + a[3])) + m], uA: vec4s([A[0], A[1] || A[0]]), uTwo: p ? 1 : 0, uK: p ? p.k : 0, uKeys: vec4s([...keys.map((k) => [k.x.x, k.y.x, k.r.x, k.copy ? 0.45 : 1]), ...Array(12 - keys.length).fill([0, 0, 0, 0])]), uTones: [...keys.flatMap((k) => tone(k.v)), ...Array(3 * (12 - keys.length)).fill(0)], uN: keys.length, uSeed: (c.id * 3.7) % 50, uHot: clamp(c.hot.x * 1.4, 0, 1), uFull: c.warm, uSplit: p ? p.k : 0, uCool: skin, uRim: V.mix(skin, V.mix(G.c.c3, G.c.c0, 0.35), clamp(c.warm * 1.3)), uBack: back }); gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    const K = Tree.keys.filter((k) => k.r.x > 0.02 && !(k.wait && k.from && !k.lift));
    if (!keyBox) { const vao = gl.createVertexArray(), A = gl.createBuffer(), B = gl.createBuffer(); gl.bindVertexArray(vao); [A, B].forEach((q, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(i, 1); }); keyBox = { vao, A, B }; }
    const keys = (L) => { gl.bindBuffer(gl.ARRAY_BUFFER, keyBox.A); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L.flatMap((k) => [k.x.x, k.y.x, k.r.x, k.id % 17])), gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, keyBox.B); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L.flatMap((k) => [...tone(k.v), k.copy ? 1 : 0])), gl.DYNAMIC_DRAW); use(program("key", KEY_VS, KEY_FS), all); gl.bindVertexArray(keyBox.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, L.length); };
    keys(K); gl.disable(gl.BLEND); Kit.w = W; Kit.h = H; Kit.main = main; Kit.show({ glow: 0.06, rim: 70, still: false });
    /* A key on its way passes in front of the others, and so does the newest one while it takes its place. They hide the numbers behind them */
    const newest = K.findLastIndex((k) => !k.copy), front = K.filter((k, i) => !k.copy && (k.path || i === newest)); let cover = null; if (front.some((q) => K.some((k) => k !== q && Math.hypot(k.x.x - q.x.x, k.y.x - q.y.x) < 0.85))) { cover = target("cover", W, H, { format: "RGBA8" }); into(cover); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); keys(front); gl.bindVertexArray(empty); }
    Type.put(K.map((k, i) => ({ s: k.v, x: (k.x.x - cx) * s + G.W / 2, y: G.H / 2 - (k.y.x - cy) * s, size: Math.max(8, 0.37 * s * Math.min(1, k.r.x)), weight: 680, color: k.copy ? G.c.ink : [0.004, 0.008, 0.016], alpha: clamp(k.r.x * 1.6 - 0.6) * (k.wait && k.from && !k.lift ? 0 : 1), under: i < newest && !front.includes(k) })), cover);
    return on;
  },
});
