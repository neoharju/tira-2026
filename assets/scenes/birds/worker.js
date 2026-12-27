/* PageRank is where the birds are. web.js has the exact shares and the life of the birds, place.js the lakes and the camera, story.js says what one sees at each
   moment, land.js makes the land, birds.js the birds, look.js has the other shaders, and this file has the clock, the passes of a picture, and the letters. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./web.js" + VERSION, "./place.js" + VERSION, "./story.js" + VERSION, "./land.js" + VERSION, "./look.js" + VERSION, "./birds.js" + VERSION);

let B = null, play = null, T = 0, goal = 0, step = 0, scene = null, first = true, none = null, ways = null, size_ = "", back = false;
/* ------------------------------------------------------------ one picture
   In motion, a picture has G.q of the full resolution. As soon as everything stands still, the full resolution is collected: 24 pictures, each of them a small
   step beside the last one. A weak chip draws each of these in upright strips, one strip per frame, so a frame at rest costs no more than one in motion. */
const TIMES = 24, rest = { n: 0, strip: 0, of: 1 }, look_ = { fresh: true, shown: null, fade: 0, cut: false, drawn: [], before: [] }, kept = {};
const moved = () => { look_.fresh = true; };
const COPY = `${HEAD}uniform sampler2D uTex; in vec2 vUV; out vec4 o; void main() { o = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); }`, ribbon = (n, m) => { gl.bindVertexArray(none); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, n, m); };
/* Where all birds are. That's the same for all pictures that are collected at rest, so it's worked out only once */
function state() { const s = scene; if (s.flock) Flock.run(s.flock, !!s.hero); if (s.hero) Flock.put(single(s.hero)); }
/* All passes of one picture. w, h: its size, j: its small step in pixels, strip: only this part of the width (from 0 to 1), onto: where its light goes */
function passes(w, h, j, strip, onto) {
  const s = scene, size = w === G.w && h === G.h ? "Full" : "", cam = camera(s.near, j, w, h), set = { ...cam.set, uMoon: MOON, uLand: B.land, uShore: B.shore, uSky: B.sky, uWays: { tex: ways }, uCur: G.c.cur, uPage: G.c.page, uSize: SIZE * slowly(-0.3, 0.85, 1.15), uLod: Math.max(0, Math.log2(((LAND_SIZE[0] / LAND[2]) * cam.wide) / w) - (strip ? 1 : 0.4)) };
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); if (strip) { const a = Math.floor(strip[0] * w), b = Math.ceil(strip[1] * w); gl.enable(gl.SCISSOR_TEST); gl.scissor(a, 0, b - a, h); }
  const earth = target("earth" + size, w, h), key = strip ? "" : [w, h, s.near, G.W, G.H].join(); if (strip || kept[size] !== key) { kept[size] = key; into(earth); use(program("earth", RAY_VS, GROUND_LOOK), set); full(); }
  /* the ground with everything that lies on it */
  const floor = target("floor" + size, w, h); into(floor); use(program("copy", FULL_VS, COPY), { uTex: earth }); full(); gl.enable(gl.BLEND);
  const birds = (name, vs, fs, u, draw) => { const p = program(name, vs, fs); if (s.flock) { use(p, { ...set, ...u, uFine: 0 }); draw(Flock.many, BIRDS); } if (s.hero) { use(p, { ...set, ...u, uFine: 1 }); draw(Flock.single, 1); } };
  gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); birds("shadow", SHADOW_VS, SHADOW_FS, {}, (m, n) => { gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); });
  gl.blendFunc(gl.ONE, gl.ONE); birds("mirror", MIRROR_VS, MIRROR_FS, {}, (m, n) => m.draw(n));
  use(program("route", ROUTE_VS, ROUTE_FS), { ...set, uPhase: s.phase, uRoute: vec4s(s.routes.map((r) => [r.grow, r.power, 0, 0])), uMore: vec4s(s.routes.map((r) => [Math.hypot(0.014, 1.2 * r.wide), r.mark, r.open, 0])), uPart: vec4s(WAYS.slice(0, 10).map((q) => [q.from, q.to, (q.to - q.from) * q.long, 0])) }); ribbon(98, 10);
  if (s.rings.length) { use(program("ring", RING_VS, RING_FS), { ...set, uRings: vec4s(s.rings.slice(0, 6)) }); ribbon(4, Math.min(6, s.rings.length)); }
  const lines = s.trace.map((q) => [q.w, q.to, q.a, q.dash ? 1 : 0]); if (s.fan && s.fan.gone < 1) for (const v of SIX) lines.push([bored(0, v), soft(s.fan.u), 0.6 * (1 - s.fan.gone), 1]);
  if (lines.length) { use(program("line", LINE_VS, LINE_FS), { ...set, uView: [w, h], uThick: 0.65 * h / G.H, uLine: vec4s(lines) }); ribbon(192, lines.length); } gl.disable(gl.BLEND);
  /* the birds. In motion, each pixel has four samples. At rest, many pictures lie on top of each other, and one sample is enough */
  const air = strip ? target("airFull", w, h, { depth: true }) : Kit.solid("air", w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, air.fbo); gl.viewport(0, 0, w, h); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); use(program("copy", FULL_VS, COPY), { uTex: floor }); full();
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); birds("bird", BIRD_VS, BIRD_FS, {}, (m, n) => m.draw(n)); gl.disable(gl.DEPTH_TEST);
  if (!strip) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, air.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, onto.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); return; }
  into(onto); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(program("last", FULL_VS, `${HEAD}uniform sampler2D uTex; in vec2 vUV; out vec4 o; void main() { o = vec4(texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).rgb, 1.); }`), { uTex: air }); full(); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
}
const BOTH = `${HEAD}uniform sampler2D uA, uB; uniform float uShare; in vec2 vUV; out vec4 o; void main() { vec4 a = texture(uA, vUV), b = texture(uB, vUV); o = vec4(mix(a.rgb / max(a.a, 1.), b.rgb / max(b.a, 1.), uShare), 1.); }`;      // a.a is larger than 1 where some pictures lie on top of each other
const both = (name, w, h, a, b, share) => { const t = target(name, w, h); into(t); use(program("both", FULL_VS, BOTH), { uA: a, uB: b, uShare: share }); full(); return t; };
function present(pic) {
  const f = look_.fade; if (f > 0) pic = both("mixed", pic.w, pic.h, pic, targets.get("before"), soft(f)); look_.shown = pic;
  Kit.w = pic.w; Kit.h = pic.h; Kit.main = pic; Kit.show({ glow: 0.075, rim: Math.min(64, G.H * 0.1), still: false }); letters(f);
}
/* Returns true as long as the picture gets better */
function picture() {
  if (look_.cut) { look_.cut = false; const q = look_.shown; if (q) { both("before", q.w, q.h, q, q, 0); look_.before = look_.drawn; } }
  if (look_.fresh) { const w = Math.round(G.w * G.q), h = Math.round(G.h * G.q), t = target("light", w, h); look_.fresh = false; rest.n = rest.strip = 0; state(); passes(w, h, [0, 0], null, t); present(t); return true; }
  const sum = target("sum", G.w, G.h); if (!rest.strip) { rest.of = Math.max(1, Math.ceil(1.2 / G.q ** 2 - 0.35)); if (!rest.n) { gl.disable(gl.SCISSOR_TEST); into(sum); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } }
  passes(G.w, G.h, HALTON[rest.n], [rest.strip / rest.of, (rest.strip + 1) / rest.of], sum); if (++rest.strip < rest.of) return true; rest.strip = 0; const n = ++rest.n;
  if (rest.of === 1 || (n > 3 && n % 2 === 0)) present(both("picture", G.w, G.h, targets.get("light"), sum, rest.of === 1 ? 1 : soft((n - 2) / 8))); return n < TIMES;
}
function letters(f) {
  const s = scene, cam = camera(s.near), list = [], white = [0.90, 0.95, 1], { letter, share } = letterSizes(), up = Math.round(0.395 * letter), down = Math.round(0.447 * letter); s.labels.forEach((l, v) => {
    const still = s.near === 0 || s.near === 1, [x, y] = cam.project([LAKES[v].x + LABELS[v][0], LAKES[v].y + LABELS[v][1], 0]).map((q) => (still ? Math.round(q) : q)), a = 1 - 0.5 * l.dim, seen = l.seen; list.push({ s: NAMES[v], x, y: seen === 1 ? y - up : y - up * seen, size: letter, weight: 700, color: white, alpha: a, halo: 0.5 });
    /* A number is always there: a new one comes at the moment when the old one is darkest */
    if (seen > 0.01) { const dark = l.from === l.to ? 0 : soft(l.u / 0.15) * (1 - soft((l.u - 0.15) / 0.25)); list.push({ s: `${l.u < 0.15 ? l.from : l.to} %`, x, y: y + down, size: share, weight: 600, color: V.mix(V.mix(white, G.c.soft, 0.25), G.c.ok, l.done), alpha: a * seen * (1 - 0.6 * dark), halo: 0.5 }); }
  });
  /* At a jump, a letter that's in both pictures glides to its new place, and the others fade */
  if (f > 0) {
    const k = soft(f), left = look_.before.slice(); for (const b of list) { const i = left.findIndex((a) => a.s === b.s && Math.hypot(a.x - b.x, a.y - b.y) < 60); if (i < 0) { b.alpha *= soft(1 - 2 * f); continue; } const [a] = left.splice(i, 1); b.x = mix(b.x, a.x, k); b.y = mix(b.y, a.y, k); b.alpha = mix(b.alpha, a.alpha, k); b.color = V.mix(b.color, a.color, k); }
    for (const a of left) list.push({ ...a, alpha: a.alpha * soft(2 * f - 1) });
  }
  look_.drawn = list; Type.put(list);
}
/* ----------------------------------------------------------- the free play
   The route under the pointer lights up, because a click closes it or opens it again */
const hint = { w: -1, now: ROUTES.map(() => 0) };
function routeAt(x, y) {
  const cam = camera(scene.near); let best = 30, found = -1; WAYS.slice(0, 10).forEach((q, w) => { let a = null; for (let k = 0; k <= 16; k++) { const b = cam.project([...curve(q.P, mix(q.from, q.to, k / 16)), 0.03]); if (a) { const dx = b[0] - a[0], dy = b[1] - a[1], u = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)), d = Math.hypot(x - a[0] - dx * u, y - a[1] - dy * u); if (d < best) { best = d; found = w; } } a = b; } }); return found;
}
/* What the birds have done goes to the page as a sentence. Only the newest one counts */
function tell() { let now = null; for (const q of play.say) if (!q.told && T >= q.t) { q.told = true; now = q; } if (now) postMessage({ type: "say", text: now.text }); }
Scene({
  longest: 0.16,      // the picture depends on the time alone, so on a slow machine a long step does no harm, and the birds keep their speed
  build() {
    ways = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ways); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 3, 64); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, 64, gl.RGBA, gl.FLOAT, wayData()); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    back = !!scene; Kit.start(); for (const k in kept) delete kept[k]; Object.assign(look_, { fresh: true, shown: null, fade: 0, cut: false }); B = bakeLand(); none = gl.createVertexArray(); Flock.start(); if (!play) play = new Play();
  },
  size() { const now = [G.w, G.h, G.W, G.H].join(); if (now === size_) return; size_ = now; scene = null; look_.shown = null; look_.fade = 0; moved(); },
  step(i, instant) {
    if (back) { back = false; moved(); return; }
    if (i === 6) play = new Play(); const { start, end } = TIMES_, t = instant ? end[i] : start[i]; if (!first && !G.calm && Math.abs(t - T) > 0.05) { look_.cut = true; look_.fade = 1; }
    step = i; goal = end[i]; T = t; first = false; hint.w = -1; hint.now.fill(0); moved();
  },
  pointer(p) { if (step !== 6 || !scene) return; hint.w = p.on ? routeAt(p.x, p.y) : -1; if (p.click && hint.w >= 0) { play.click(hint.w, T); if (G.calm) play.finish(); goal = play.end; } },
  draw(dt) {
    if (step === 6) { play.go(T); goal = play.end; } let on = false; if (T < goal) { const left = goal - T; T += G.calm ? left : dt * Math.min(1, 0.12 + left / 0.45); if (goal - T < 0.004) T = goal; on = true; } if (look_.fade > 0) { look_.fade = Math.max(0, look_.fade - dt / 0.36); on = true; }
    hint.now.forEach((v, i) => { const to = i === hint.w ? 1 : 0; if (v !== to) { hint.now[i] = G.calm ? to : clamp(v + (to ? dt : -dt) / 0.18); on = true; } }); if (step === 6) tell();
    if (on) moved(); if (look_.fresh || !scene) { scene = look(T, step === 6 ? play : null); hint.now.forEach((v, i) => { const r = scene.routes[i]; r.mark = Math.max(r.mark, soft(v)); }); } const more = picture() || T < goal; return prepare(on ? 3 : 8) || more;
  },
});
