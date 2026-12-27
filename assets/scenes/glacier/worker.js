/* An LSM tree is a glacier. store.js has the store and the notes of what it does, state.js turns the notes and a time into what one sees, bake.js makes
   the textures, look.js has the shaders, and this file has the clock, the passes of a picture, and the digits. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./store.js" + VERSION, "./state.js" + VERSION, "./bake.js" + VERSION, "./look.js" + VERSION);

let B = null, tale = null, T = 0, goal = 0, step = 0, rowTex = null, cracks = null, gems = null, none = null, scene = null, first = true;
const sway = spring([0, 0], { half: 0.28 }), hint = { key: -1, now: new Float32Array(12) };      // in the free play, the key under the pointer lights up, because a click drills there

/* Where the cracks run in the thick ice: x and z of both ends (z is a share of the thickness), how far they go back, where to, and a number of their own */
const CRACKS = [[-600, 1.00, -500, 0.20, 210, 90, -14], [-330, 1.00, -262, 0.40, 230, 120, -20], [-190, 0.86, -262, 0.52, 170, -90, 10], [-30, 1.00, 60, 0.46, 230, 110, -20], [236, 1.00, 214, 0.50, 200, -110, -16], [312, 0.92, 392, 0.30, 220, 100, -14], [520, 1.00, 470, 0.36, 210, -100, -12], [640, 0.92, 590, 0.30, 180, -70, -8]];
function makeCracks() { const r = random(5), A = [], D = []; for (const [x, a, X, b, far, dx, dz] of CRACKS) { A.push(x, a, X, b); D.push(far, dx, dz, r()); } return { n: CRACKS.length, ...mesh({ aA: { at: 0, data: new Float32Array(A), size: 4, each: 1 }, aB: { at: 1, data: new Float32Array(D), size: 4, each: 1 } }) }; }
const quads = (vao, n) => { gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); };
const over = () => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); };

/* ------------------------------------------------------------ one picture
   In motion, a picture has G.q of the full resolution. As soon as everything stands still, the full resolution is collected: 24 pictures, each of them a small
   step beside the last one. A weak chip draws each of these in upright strips, one strip per frame. So a frame at rest costs no more than one in motion, and
   the picture at rest is as sharp on a weak chip as on a fast one. */
const TIMES = 24, rest = { n: 0, strip: 0, of: 1 }, look_ = { fresh: true, shown: null, fade: 0, cut: false, drawn: [], before: [] };
const moved = () => { look_.fresh = true; };
/* The light in the ice and all that lies far behind are kept for as long as what they show is the same: the layers, the eye, the light and the size */
const kept = { rows: new Float32Array(rows.length), layers: 0, map: [-1, -1], key: {} };
const eyeNow = () => [scene.eye[0] + sway.x[0] * 95, scene.eye[1] + sway.x[1] * 22];
/* All passes of one picture. w, h: its size, j: its small step in pixels, strip: only this part of the width (from 0 to 1), onto: where its light goes */
function passes(w, h, j, strip, onto) {
  const s = scene, k = P.k, wide = [G.W / k, G.H / k], px = wide[1] / h, eye = eyeNow(), size = w === G.w && h === G.h ? "Full" : "";
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
  if (rows.some((v, i) => v !== kept.rows[i])) { kept.rows.set(rows); kept.layers++; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rowTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, 8, gl.RGBA, gl.FLOAT, rows); }
  const lamps = [0, 1, 2].map((i) => s.lamps[i] || { x: 0, z: 0, y: 0, power: 0, tint: [0, 0, 0], take: 0 });
  const set = { uWin: [...wide, s.zTop, EYE], uEye: eye, uJit: [j[0] * px, j[1] * px], uSpan: [P.x0, P.span], uRows: { tex: rowTex }, uFog: B.fog, uInner: s.inner, uUp: s.ice, uLamp: vec4s(lamps.map((l) => [l.x, l.z, l.y, l.power])), uTint: vec4s(lamps.map((l) => [...l.tint, l.take])), uPx: px, uLod: Math.log2(px), uMoon: MOON, uOk: G.c.ok, uCur: G.c.cur };
  /* which layer is where */
  const small = !strip && G.q < 0.75, map = small ? target("mapSmall", 640, 480) : target("map", 1024, 768), slot = small ? 1 : 0; set.uMap = map; if (kept.map[slot] !== kept.layers) { kept.map[slot] = kept.layers; into(map); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, map.w, Math.min(map.h, Math.ceil(((Math.max(...s.surface) + 45 - MAP[0]) / MAP[1]) * map.h))); use(program("map", FULL_VS, MAP_FS), { ...set, uRef: Object.assign(Array.from(ref), { vec4: true }), uMany: s.many }); full(); gl.disable(gl.SCISSOR_TEST); }
  /* a pass reads a little beside its strip in the pass before, so that one is wider by `more` units */
  const on = (t, more = 0) => { into(t); if (strip) { const a = Math.max(0, Math.floor((strip[0] - more / wide[0]) * t.w)), b = Math.min(t.w, Math.ceil((strip[1] + more / wide[0]) * t.w)); gl.scissor(a, 0, b - a, t.h); } }; if (strip) gl.enable(gl.SCISSOR_TEST);
  const inside = target("inside" + size, w / 2, h / 2), far = target("far" + size, w, h, { depth: true }), key = strip ? "" : [kept.layers, w, h, eye, s.zTop, s.inner, s.ice, s.snap].join(); set.uInside = inside;
  if (strip || key !== kept.key[size]) {
    kept.key[size] = key;
    /* the light in the ice */
    on(inside, 40); use(program("inside", FULL_VS, INSIDE_FS), { ...set, uInside: null, uTurn: strip ? (rest.n * 0.618034) % 1 : 0, uSteps: strip ? 16 : 10 }); full();
    /* what lies behind everything */
    const grid = small ? [110, 48] : [170, 72];
    on(far, 32); gl.clear(gl.DEPTH_BUFFER_BIT); use(program("far", FULL_VS, FAR_FS), { ...set, uBubbles: B.bubbles, uPano: B.pano, uPanoBox: PANO }); full();
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); use(program("field", FIELD_VS, FIELD_FS), { ...set, uGrid: grid, uMean: s.mean, uDunes: B.dunes, uGrain: B.grain }); gl.bindVertexArray(none); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (grid[0] + 1), grid[1]); gl.disable(gl.DEPTH_TEST);
    if (s.ice > 0.01) {
      const v = { ...set, uFrost: B.frost, uCrack: s.ice, uSnap: s.snap, uThick: THICK }, p = program("crack", CRACK_VS, CRACK_FS); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(cracks.vao);
      use(p, { ...v, uLine: 0 }); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6 * 48 * 6, cracks.n); use(p, { ...v, uLine: Math.max(0.75, px * 1.1) }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 98, cracks.n); gl.disable(gl.BLEND);
    }
  }
  set.uFar = far;
  /* what lies close behind the surface */
  const near = target("near" + size, w, h); on(near, 4); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); over();
  for (const q of s.holes) { use(program("hole", QUAD_VS, HOLE_FS), { ...set, uDepth: 18, uBox: [q.x - 30, q.z - 8, q.x + 30, s.surface[P.at(q.x)] + 14], uHole: [q.x, q.z - 1, 12, q.open] }); quads(none, 1); }
  const crystals = (list) => {
    if (!list.length) return; gems.set("aA", new Float32Array(list.flatMap((c) => [c.x, c.z, c.y, c.R]))); gems.set("aB", new Float32Array(list.flatMap((c) => [c.turn, c.lean, c.kind, c.frozen]))); gems.set("aC", new Float32Array(list.flatMap((c) => [c.fresh, c.found, c.melt, c.sky])));
    use(program("crystal", CRYSTAL_VS, CRYSTAL_FS), { ...set, uFresh: { tex: B.flakes.all[0] }, uFrozen: { tex: B.flakes.all[1] }, uGrain: B.grain }); quads(gems.vao, list.length);
  };
  crystals(s.crystals.filter((c) => c.y >= 7));
  if (s.drill) { const d = s.drill; use(program("drill", QUAD_VS, DRILL_FS), { ...set, uDepth: 18, uBox: [d.x - 15, d.z - 4, d.x + 15, s.zTop + 6], uTool: [d.x, d.z, d.spin * 23, 18], uRing: [...d.tint, d.power] }); quads(none, 1); }
  crystals(s.crystals.filter((c) => c.y < 7));      // these are still in the air, in front of the drill
  if (s.dust) { const [now, a, b, top, x] = s.dust; use(program("dust", DUST_VS, DUST_FS), { ...set, uTool: [x, 0, 0, 0], uWhen: [now, a, b, 0], uTop: top }); quads(none, 260); }
  gl.disable(gl.BLEND); set.uNear = near;
  /* the surface of the cut and the bed. At rest, its light is added to that of the pictures before, and the last channel counts them */
  on(onto); if (strip) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); } use(program("face", FULL_VS, FACE_FS), { ...set, uScallops: B.scallops, uGrain: B.grain, uRock: B.rock, uFirn: B.firn, uFrost: B.frost, uLump: B.lump, uMark: Object.assign(Array.from(marks), { vec4: true }), uStep: P.step, uGap: 14, uIce: s.top, uPuff: s.puff }); full();
  gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
}
const BOTH = `${HEAD}uniform sampler2D uA, uB; uniform float uShare; in vec2 vUV; out vec4 o; void main() { vec4 a = texture(uA, vUV), b = texture(uB, vUV); o = vec4(mix(a.rgb / max(a.a, 1.), b.rgb / max(b.a, 1.), uShare), 1.); }`;      // a.a is larger than 1 where some pictures lie on top of each other
const both = (name, w, h, a, b, share) => { const t = target(name, w, h); into(t); use(program("both", FULL_VS, BOTH), { uA: a, uB: b, uShare: share }); full(); return t; };
/* A picture gets its glow and goes to the screen. After a jump, the picture from before the jump disappears in it */
function present(pic) {
  const f = look_.fade; if (f > 0) pic = both("mixed", pic.w, pic.h, pic, targets.get("before"), soft(f)); look_.shown = pic;
  Kit.w = pic.w; Kit.h = pic.h; Kit.main = pic; Kit.show({ glow: 0.10, rim: 84, still: false }); digits(f);
}
/* Returns true as long as the picture gets better */
function picture() {
  if (look_.cut) { look_.cut = false; const q = look_.shown; if (q) { both("before", q.w, q.h, q, q, 0); look_.before = look_.drawn; } }
  if (look_.fresh) { const w = Math.round(G.w * G.q), h = Math.round(G.h * G.q), t = target("light", w, h); look_.fresh = false; rest.n = rest.strip = 0; passes(w, h, [0, 0], null, t); present(t); return true; }
  const sum = target("sum", G.w, G.h); if (!rest.strip) { rest.of = Math.max(1, Math.ceil(1.2 / G.q ** 2 - 0.35)); if (!rest.n) { gl.disable(gl.SCISSOR_TEST); into(sum); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } }
  passes(G.w, G.h, HALTON[rest.n], [rest.strip / rest.of, (rest.strip + 1) / rest.of], sum); if (++rest.strip < rest.of) return true; rest.strip = 0; const n = ++rest.n;
  if (rest.of === 1 || (n > 3 && n % 2 === 0)) present(both("picture", G.w, G.h, targets.get("light"), sum, rest.of === 1 ? 1 : soft((n - 2) / 8))); return n < TIMES;
}
/* A place in the world → CSS pixels */
const project = ([x, z, y], eye, zTop) => { const f = EYE / (EYE + y), X = eye[0] + (x - eye[0]) * f, Z = eye[1] + (z - eye[1]) * f; return [G.W / 2 + X * P.k, (zTop - Z) * P.k]; };
function digits(f) {
  const s = scene, eye = eyeNow(), list = [], navy = [0.010, 0.030, 0.080], white = [0.93, 0.98, 1], deep = [0.46, 0.69, 0.95], quiet = G.c.soft;
  for (const c of s.crystals) {
    const [x, y] = project([c.x, c.z, c.y * 0.76], eye, s.zTop), a = 1 - soft(c.melt / 0.4), size = Math.round(Math.max(24, 27 * P.k) * (1 + 0.42 * c.found)), t = { s: String(c.f.value), x, y, size, weight: c.fresh > 0.5 ? 700 : 600 }, late = V.mix(deep, white, c.fresh);
    const dark = 1 - soft((c.frozen - 0.40) / 0.16), light = soft((c.frozen - 0.42) / 0.16); if (dark > 0.01) list.push({ ...t, color: navy, alpha: dark * a }); if (light > 0.01) list.push({ ...t, color: V.mix(late, [1, 1, 1], c.found), alpha: light * a, halo: 0.75 });
  }
  for (let i = 0; i < 12; i++) { const x = G.W / 2 + P.col(i) * P.k, y = (s.zTop + 41) * P.k; list.push({ s: String(i), x, y, size: Math.max(17, 18 * P.k), weight: 600, color: V.mix(quiet, V.mix(G.c.cur, [1, 1, 1], 0.25), marks[i]), alpha: 0.85 + 0.15 * marks[i] }); }
  /* After a jump, the old digits go first and the new ones come then, so there are never two on top of each other. What stays in its place just stays */
  if (f > 0) { const same = (a, b) => a.s === b.s && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 2, go = look_.before.filter((a) => !list.some((b) => same(a, b))); for (const b of list) if (!look_.before.some((a) => same(a, b))) b.alpha *= soft(1 - 2 * f); for (const a of go) list.push({ ...a, alpha: a.alpha * soft(2 * f - 1) }); }
  look_.drawn = list; Type.put(list);
}

let size_ = "", back = false;
Scene({
  build() {
    back = !!scene; Kit.start(); Object.assign(kept, { map: [-1, -1], key: {} }); kept.rows.fill(-1); Object.assign(look_, { fresh: true, shown: null, fade: 0, cut: false }); B = bake(); place(); if (!tale) tale = new Tale(); cracks = makeCracks(); none = gl.createVertexArray();
    gems = mesh({ aA: { at: 0, data: new Float32Array(4), size: 4, each: 1, dynamic: true }, aB: { at: 1, data: new Float32Array(4), size: 4, each: 1, dynamic: true }, aC: { at: 2, data: new Float32Array(4), size: 4, each: 1, dynamic: true } });
    rowTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rowTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, N, 8); const f = gl.getExtension("OES_texture_float_linear") ? gl.LINEAR : gl.NEAREST; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  },
  /* This is also called when only G.q is different, and then a picture at rest just goes on */
  size() { const now = [G.w, G.h, G.W, G.H].join(); if (now === size_) return; size_ = now; place(); scene = null; look_.shown = null; look_.fade = 0; moved(); },
  step(i, instant) {
    if (back) { back = false; moved(); return; }                                                         // the context was lost and is here again: the story goes on where it was
    if (i === 7) tale = new Tale(); const { t0, t1 } = tale.steps[i], t = instant && !(first && i === 0 && !G.calm) ? t1 : t0; if (!first && look_.shown && !G.calm && Math.abs(t - T) > 0.05) { look_.cut = true; look_.fade = 1; }
    step = i; goal = t1; T = t; first = false; hint.key = -1; hint.now.fill(0); moved();
  },
  pointer(p) { 
    sway.to = p.on && !G.calm ? [p.x / G.W - 0.5, 0.5 - p.y / G.H] : [0, 0]; if (step !== 7 || !scene) return;
    const x = (p.x - G.W / 2) / P.k, z = scene.zTop - p.y / P.k, above = z > scene.surface[P.at(x)], key = Math.round(x / P.step + 5.5), here = key >= 0 && key < 12; hint.key = p.on && !above && here ? key : -1;
    if (!p.click) return; if (above) tale.flake(T); else if (here) tale.click(key, T); goal = tale.last;
  },
  draw(dt) {
    if (step === 7) goal = Math.max(goal, tale.last); let on = false;
    if (T < goal) { const left = goal - T; T += G.calm ? left : dt * Math.min(1, 0.12 + left / 0.45); if (goal - T < 0.004) T = goal; on = true; } if (sway.go(dt)) on = true; hint.now.forEach((v, i) => { const to = i === hint.key ? 1 : 0; if (v !== to) { hint.now[i] = G.calm ? to : clamp(v + (to ? dt : -dt) / 0.16); on = true; } }); if (look_.fade > 0) { look_.fade = Math.max(0, look_.fade - dt / 0.36); on = true; }
    if (on) moved(); if (look_.fresh || !scene) { scene = look(tale, T); hint.now.forEach((v, i) => { marks[i] = Math.max(marks[i], 0.8 * soft(v)); }); } return picture() || T < goal;
  },
});
