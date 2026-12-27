/* A sum over many numbers as drops that run together on a window. tree.js knows where they are. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./tree.js" + VERSION, "./look.js" + VERSION);
const LAST = 4, MOST = 1100; let tree = null, clock = 0, at = -1, size = 32, wait = 0, lights = null, wet = null, path = null, told = null, asp = 0;
const wide = () => (G.W / G.H) * 0.86;
const plant = () => (at === 0 || at === 2 ? new Tree(32, wide(), 32) : at === 1 ? new Tree(32, wide(), 1, 0.17) : at === 3 ? new Tree(256, wide(), 32) : new Tree(size, wide(), size));
function begin(i, now) { at = i; told = null; size = 32; tree = plant(); clock = i > 0 && now ? tree.end + 1 : 0; wait = 0.7; }
const WORDS = { 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine" };
function buffer(rows, sizes) { const v = gl.createVertexArray(), b = gl.createBuffer(), n = sizes.reduce((s, x) => s + x, 0); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, 4 * n * rows, gl.DYNAMIC_DRAW); let o = 0; sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, 4 * n, 4 * o); gl.vertexAttribDivisor(i, 1); o += s; }); gl.bindVertexArray(null); return { v, b, n, count: 0 }; }
function fill(B, rows) { gl.bindBuffer(gl.ARRAY_BUFFER, B.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(rows.flat())); B.count = rows.length; }
function paint(B, p, values) { gl.bindVertexArray(B.v); use(p, values); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, B.count); gl.bindVertexArray(empty); }
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); lights = buffer(260, [4, 4]); wet = buffer(MOST, [4]); path = buffer(MOST, [4, 4]); const r = random(31), rows = [], tones = [[1.0, 0.72, 0.22], [1.0, 0.80, 0.42], [0.10, 0.62, 0.78], [0.12, 0.34, 0.95], [0.75, 0.90, 1.0], [0.24, 0.72, 0.24]]; for (let i = 0; i < 230; i++) { const x = (r() - 0.5) * 4.4, high = r() * r(), y = -0.36 + high * 0.34, k = tones[Math.floor(r() * r() * 6)], b = (0.5 + 1.8 * r() * r()) * 1.5; rows.push([x, y, 0.012 + 0.016 * r(), 0, ...k.map((t) => t * b), 0]); } fill(lights, rows); asp = 0; if (at < 0) begin(G.step, true); },
  size() { if (tree) { const t = clock / tree.end; tree = plant(); clock = t * tree.end; } },
  step(i, instant) { begin(i, instant || G.calm); },
  pointer(p) { if (G.step !== LAST || !p.click) return; size = size >= 512 ? 64 : size * 2; tree = plant(); clock = 0; wait = 0.6; const n = tree.steps.length; told = size === 64 ? "There are 64 drops now, and they need six rounds. For 32 drops, it was five." : `With ${size} drops, there are ${size - 1} additions, but we only need ${WORDS[n]} rounds. Doubling the number of drops costs us a single round.`; if (G.calm) clock = tree.end + 1; },
  draw(dt) {
    let busy = false; if (at > 0) { if (wait > 0) { wait -= dt; busy = true; } else if (clock < tree.end + 0.4) { clock += dt; busy = true; } } if (told && clock >= tree.end) { postMessage({ type: "say", text: told }); told = null; }
    const W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), A = W / H, city = target("city", 1024, 512, { mips: true }), soft = target("soft", 1024, 512); if (Math.abs(asp - A) > 0.001) { asp = A; into(city); use(program("night", FULL_VS, NIGHT_FS), { uDice: dice(), uAsp: A }); full(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (const uFlip of [1, 0]) paint(lights, program("lights", LIGHT_VS, LIGHT_FS), { uAsp: A, uFlip, uSoft: 0 }); gl.disable(gl.BLEND); gl.bindTexture(gl.TEXTURE_2D, city.tex); gl.generateMipmap(gl.TEXTURE_2D); into(soft); use(program("night", FULL_VS, NIGHT_FS), { uDice: dice(), uAsp: A }); full(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (const uFlip of [1, 0]) paint(lights, program("lights", LIGHT_VS, LIGHT_FS), { uAsp: A, uFlip, uSoft: 1 }); gl.disable(gl.BLEND); }
    const now = tree.at(at === 0 ? 0 : clock), water = target("water", W, H), track = target("track", W, H); fill(wet, now.drops); fill(path, now.tracks.length ? now.tracks : [[9, 9, 9, 8, 0.01, 0, 0, 0]]);
    into(water); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); paint(wet, program("drop", DROP_VS, DROP_FS), { uAsp: A }); into(track); gl.clear(gl.COLOR_BUFFER_BIT); gl.blendEquation(gl.MAX); paint(path, program("track", TRACK_VS, TRACK_FS), { uAsp: A, uDice: dice() }); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
    const main = target("light", W, H); into(main); use(program("pane", FULL_VS, PANE_FS), { uCity: city, uSoftCity: soft, uWater: water, uTrack: track, uPix: [1.5 / W, 1.5 / H], uPage: G.c.page, uAsp: A, uDice: dice() }); full(); Kit.w = W; Kit.h = H; Kit.main = main; Kit.show({ glow: 0.09, rim: 40, still: false });
    if (at > 0) { const s = clamp(G.W / 58, 11.5, 19), n = tree.count(clock), one = tree.group === 1, word = one ? (n === 1 ? "step" : "steps") : tree.group < tree.n ? null : n === 1 ? "round" : "rounds", b = Math.log2(tree.group), text = word ? `${n} ${word}` : n > b ? `${b} rounds + ${n - b} ${n - b === 1 ? "step" : "steps"}` : `${n} ${n === 1 ? "round" : "rounds"}`; Type.put([{ s: text, x: s * 2.2, y: G.H - s * 2.2, size: s * 1.1, weight: 720, color: G.c.ink, align: "left", halo: 0.95, alpha: 1 }]); } return busy;
  },
});
