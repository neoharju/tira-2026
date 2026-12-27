/* Quicksort as a sieve for stones. stones.js knows the stones, machine.js the sieves, roll.js how everything moves, story.js the steps, shape.js the bodies, look.js the light, and this file draws. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./stones.js" + VERSION, "./machine.js" + VERSION, "./roll.js" + VERSION, "./story.js" + VERSION, "./shape.js" + VERSION, "./look.js" + VERSION);
const FAR_AWAY = 60, LAMP = V.unit([0.34, 0.56, 0.76]), BEAM = [2.35, 2.85, 3.35], SKY = [0.050, 0.075, 0.110], DEEP_MAP = 24, LAST = 6, MELT = 0.42, RIM = 32;
let pebble = null, crossWires = null, longWires = null, rod = null, sheet = null, ground = null, shots = [], veil = null, now = null, step = 0, moment = 0;

/* The colours follow the numbers on the scale of the course, from blue (1) to lemon (9) */
const LEMON = linear("#fae630"), scale = (t) => { const c = [G.c.r0, G.c.r1, G.c.r2, G.c.r3, LEMON], x = clamp(t) * 4, i = Math.min(3, Math.floor(x)); return V.mix(c[i], c[i + 1], x - i); }, tintOf = (n) => scale((n - 1) / 8);

/* A pose of story.js: u is the height in the picture that lies in its middle. zoom 1: 100 pixels for one unit if the picture is 900 wide */
const pixels = (c) => 100 * c.zoom * Math.min(G.W / 900, G.H / 450), broad = () => Math.max(1, G.W / G.H / 2);
function camera(c, w, h, jitter = [0, 0]) {
  const px = pixels(c), at = [c.x, 0, c.u / Math.cos(LOOK)], eye = V.add(at, V.mul([0, -Math.cos(LOOK), Math.sin(LOOK)], FAR_AWAY)); return lens({ eye, at, wide: G.W / (2 * px * FAR_AWAY), high: G.H / (2 * px * FAR_AWAY), near: 46, far: 76, jitter, w, h });
}
/* The picture from the lamp has to hold everything that can throw a shadow, and the ground in front of it */
function lampView(S) {
  const half = (4.7 * broad()) / S.cam.zoom, f = V.mul(LAMP, -1), r = V.unit(V.cross(f, [0, 0, 1])), u = V.cross(r, f), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const x of [Math.max(S.cam.x - half, -1.2), Math.min(S.cam.x + half, S.run.m.width + 1.6)]) for (const [y, z] of [[-1.6, S.floor], [0.8, S.floor], [-0.7, 0.4], [0.75, 1.9]]) [r, u, f].forEach((a, i) => { const d = V.dot([x, y, z], a); lo[i] = Math.min(lo[i], d); hi[i] = Math.max(hi[i], d); });
  const mid = lo.map((a, i) => (a + hi[i]) / 2), size = [(hi[0] - lo[0]) / 2 + 0.05, (hi[1] - lo[1]) / 2 + 0.05]; return { size, m: sunView({ at: V.add(V.add(V.mul(r, mid[0]), V.mul(u, mid[1])), V.mul(f, mid[2])), dir: LAMP, size, deep: DEEP_MAP, up: [0, 0, 1] }) };
}
const f4 = (n) => Object.assign(new Float32Array(4 * n), { vec4: true });
function picture(S) {
  const w = Math.round(G.w * Rest.q), h = Math.round(G.h * Rest.q), cam = camera(S.cam, w, h, Kit.jitter), px = pixels(S.cam), A = f4(8), B = f4(8), C = f4(8), FA = f4(FRAMES), FB = f4(FRAMES);
  for (const s of S.stones) { A.set([s.x, s.y, s.z, RADIUS[s.k]], 4 * s.k); B.set([...tintOf(LIST[s.k]), s.glow], 4 * s.k); C.set([Math.cos(s.t), Math.sin(s.t), s.light, 0], 4 * s.k); }
  const cw = [], lw = []; S.frames.slice(0, FRAMES).forEach((f, i) => { FA.set([f.x, f.z, f.pitch, f.long], 4 * i); FB.set([f.r, f.light, Math.sin(f.lean), Math.cos(f.lean)], 4 * i); for (let k = 0; k * f.pitch <= f.long + 0.004 && cw.length < 4 * WIRES; k++) cw.push(i, 0, k, 0); for (let j = 1; j * f.pitch <= 2 * DEEP - 0.05 && lw.length < 4 * WIRES; j++) lw.push(i, 1, j, 0); });
  const rf = [], rt = []; for (const [a, b, r, light] of S.rods.slice(0, RODS)) { rf.push(...a, r); rt.push(...b, light); } const sa = [], sh = []; for (const s of S.sheets.slice(0, SHEETS)) { sa.push(...s.at, s.light); sh.push(...s.half, s.lean); }
  const steel = [cw, lw, rf, rt, sa, sh, FA, FB]; if (!Same.as("steel", crossWires, steel)) { crossWires.set("aWire", new Float32Array(cw)); longWires.set("aWire", new Float32Array(lw)); rod.set("aFrom", new Float32Array(rf)); rod.set("aTo", new Float32Array(rt)); sheet.set("aAt", new Float32Array(sa)); sheet.set("aHalf", new Float32Array(sh)); }
  /* on a slow chip, the pictures from the lamp get smaller too */
  const fine = Rest.on || G.q > 0.85 ? 1 : G.q > 0.62 ? 0.75 : 0.5, mw = 1024 * fine, mh = 700 * fine, { size, m: sun } = lampView(S), map = Kit.map(`sun${fine}`, 2 * mw, 2 * mh), pass = target(`pass${fine}`, mw, mh, { count: 2, format: ["RGBA16F", "R16F"], mips: true, depth: true }), wide = (4.5 * broad()) / S.cam.zoom, low_ = S.stones.filter((s) => s.light > 0 && s.z - S.floor < 2.3);
  const all = { uStoneA: A, uStoneB: B, uStoneC: C, uFrameA: FA, uFrameB: FB, uL: LAMP, uBeam: BEAM, uSky: SKY, uFrost: target("frost", 1024, 1024), uSlate: target("slate", 1024, 1024), uThick: 0, uFloor: S.floor, uSpot: [S.cam.x, 1 / (wide * 0.98)], uDusk: [SHELF.up - 0.2, 4.4, 5.9], uWash: S.wash, uFront: clamp((0.1 - (S.cam.u - G.H / (2 * px) - S.floor * Math.cos(LOOK)) / Math.sin(LOOK)) / 2, 0.25, 0.97), uPool: vec4s([[S.cam.x - 0.2, 0.1, wide * 0.60, 2.3]]) };
  const steelWork = (tag, only, set) => { const p = (n, v, f) => use(program(tag + n, v, only || f), set); if (cw.length) { p("wire", WIRE_VS, WIRE_FS); crossWires.draw(gl.TRIANGLES, cw.length / 4); if (lw.length) longWires.draw(gl.TRIANGLES, lw.length / 4); } if (rf.length) { p("rod", ROD_VS, ROD_FS); rod.draw(gl.TRIANGLES, rf.length / 4); } if (sa.length) { p("sheet", SHEET_VS, SHEET_FS); sheet.draw(gl.TRIANGLES, sa.length / 4); } };
  /* seen from the lamp: the shadows of the steel, and the light that the stones let through. The steel mostly stands still, so its two pictures are kept until it moves */
  const bar = target(`bars${fine}`, mw, mh, { format: "RG16F", mips: true, depth: true }), kept = Same.as("shadow", map, bar, sun, size, steel); gl.disable(gl.CULL_FACE);
  if (!kept) { Kit.into(map); gl.colorMask(false, false, false, false); steelWork("dark-", `${HEAD}void main() {}`, { ...all, uVP: sun }); gl.colorMask(true, true, true, true); Kit.done();
  into(bar); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); steelWork("bars-", BARS_FS, { ...all, uVP: sun, uThick: size[0] / mw }); smaller(bar); }
  into(pass); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); use(program("pass", PEBBLE_VS, PASS_FS), { ...all, uVP: sun }); pebble.draw(); gl.disable(gl.DEPTH_TEST); smaller(pass, 0); smaller(pass, 1);
  const set = { ...all, ...cam.set, uThick: 0.75 / (px * Math.min(1, w / G.W)), uShadow: { tex: map.tex }, uSun: sun, uSoft: 0.011 / size[0], uTurn: (Kit.n * 0.618) % 1, uBias: 0.012, uPass: { tex: pass.all[0] }, uPassFar: { tex: pass.all[1] }, uBars: bar, uPassSize: vec4s([[mw / (2 * size[0]), DEEP_MAP, 7, 0.13]]), uPixel: G.W / (px * w), uFine: Rest.on ? 1 : 0, uReach: vec4s([low_.length ? [Math.min(...low_.map((s) => s.x)) - 2.4, Math.max(...low_.map((s) => s.x)) + 2.4, -2.4, 2.4] : [1, -1, 1, -1]]) };
  /* what stands behind the stones, small and blurred: the glass shows it */
  const rear = target("rear", w / 3, h / 3, { mips: true, depth: true }), slab = () => { use(program("ground", GROUND_VS, GROUND_FS), set); ground.draw(); }; into(rear); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); steelWork("", null, set); slab(); gl.disable(gl.DEPTH_TEST); smaller(rear); set.uRear = rear;
  Kit.begin(w, h); gl.depthFunc(gl.LEQUAL); steelWork("", null, set); use(program("pebble", PEBBLE_VS, PEBBLE_FS), set); pebble.draw(); slab(); Kit.open();
  const more = Kit.show({ glow: 0.07, over: 1.0, rim: RIM, lift: 1 }); likePage();
  Type.put(S.stones.filter((s) => s.light > 0.02).map((s) => { const [x, y] = cam.project([s.x, s.y, s.z]), n = LIST[s.k]; return { s: n, x, y: y - s.up * px, size: Math.max(BIG(n) * px, 21), weight: 700, color: V.add([0.003, 0.009, 0.017], V.mul(tintOf(n), 0.012)), alpha: 0.985 * s.light }; }));
  return more;
}

/* The film of base.js makes the colour of the page a tiny bit bluer, so a dark picture would show a faint frame on the page. Here the difference is added again (it can be more or less than nothing,
   so it takes two passes), and it fades at the rim like the picture itself. Then everything that gets no light has exactly the colour of the page */
const LIKE_VS = `${HEAD}${FILM.slice(0, FILM.indexOf("vec3 film("))}uniform vec3 uPage; uniform float uSign; flat out vec3 vFix; out vec2 vUV; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUV = p; vFix = max((srgb(uPage) - srgb(clean(uPage))) * uSign, 0.); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const LIKE_FS = `${HEAD}uniform vec2 uSize; uniform float uRim; flat in vec3 vFix; in vec2 vUV; out vec4 o; void main() { vec2 q = min(vUV, 1. - vUV) * uSize; o = vec4(vFix * smoothstep(0., uRim, q.x) * smoothstep(0., uRim, q.y), 0.); }`;
function likePage() { into(null); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (const s of [1, -1]) { gl.blendEquation(s > 0 ? gl.FUNC_ADD : gl.FUNC_REVERSE_SUBTRACT); use(program("like", LIKE_VS, LIKE_FS), { uPage: G.c.page, uSign: s, uSize: [G.W, G.H], uRim: RIM }); full(); } gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); }

/* ------------------------------------------------------------------------------------- at rest, and after a jump */
/* When everything stands still, the picture is drawn 24 times in full resolution and gets better, outside of the loop of base.js, so its pace isn't measured */
const Rest = {
  on: false, wait: 0, raf: 0, get q() { return this.on ? 1 : G.q; },
  begin() { if (!this.on && !this.wait) this.wait = setTimeout(() => { this.wait = 0; this.on = true; Kit.moved(); this.go(); }, 100); },
  go() { if (this.on && !this.raf) this.raf = requestAnimationFrame(() => this.draw()); },
  end() { clearTimeout(this.wait); cancelAnimationFrame(this.raf); this.on = false; this.wait = this.raf = 0; Kit.moved(); },
  draw() { this.raf = 0; if (!this.on || gl.isContextLost()) return; const full = G.full(), more = full || picture(state()); if (!full) G.sent(); if (more) this.raf = requestAnimationFrame(() => this.draw()); },
};
/* After a jump the light goes out for a moment, and then it comes back in the new picture. So two numbers never lie on each other. Yellow would look olive in the dark, so there it gets greener */
const DIM_FS = `${HEAD}uniform sampler2D uTex; uniform vec3 uPage; uniform float uShow; in vec2 vUV; out vec4 o;
void main() { vec3 c = texture(uTex, vUV).rgb; c.r = mix(c.r, min(c.r, c.g * mix(.45, 1.1, uShow)), 1. - smoothstep(.35, .85, c.b / max(c.g, 1e-4))); o = vec4(mix(uPage, c, uShow), 1.); }`, onScreen = (x) => (x < 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
/* What's on the canvas now, as a texture. shots: the last picture before the jump, and the new one */
function grab(i) {
  let s = shots[i]; if (!s || s.w !== G.w || s.h !== G.h) { if (s) gl.deleteTexture(s.tex); const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGB8, G.w, G.h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); s = shots[i] = { tex, w: G.w, h: G.h }; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, G.w, G.h);
}
/* After a quick second click, the light goes on from where it is: if it's still going out, it just goes out, and if it's already coming back, it goes out from there. So the picture never stays dark for long */
const HALFWAY = MELT * 0.45;
function keep() { if (!now || G.calm || (veil && veil.u < HALFWAY)) return; const show = veil ? smooth(HALFWAY, MELT, veil.u) : 1; picture(now); grab(0); veil = { u: HALFWAY * (0.5 - Math.sin(Math.asin(2 * show - 1) / 3)) }; }
function melt() { if (!veil) return; const half = HALFWAY, out = veil.u < half; if (!out) grab(1); into(null); use(program("dim", FULL_VS, DIM_FS), { uTex: { tex: shots[out ? 0 : 1].tex }, uPage: G.c.page.map(onScreen), uShow: out ? 1 - smooth(0, half, veil.u) : smooth(half, MELT, veil.u) }); full(); }

/* ------------------------------------------------------------------------------- the last step, and all together */
/* said: the sentence about this run has been sent. If the step appears at once in its final state, its own caption stays until the first click. again: the context was lost, and the same run comes back */
const play = { run: null, count: 0, over: -1, said: false, again: false, start(instant) { this.count = 0; this.run = freeRun(-1, 0); this.said = instant; }, send(k) { this.count++; this.run = freeRun(k, this.count); this.said = false; } };
function state() { const S = story(step, moment, play.run, broad()); if (step === LAST && play.over >= 0) S.stones[play.over].glow += 0.45; return (now = S); }
function pick(x, y) { if (!now) return -1; const cam = camera(now.cam, G.w, G.h), px = pixels(now.cam); let best = -1, near = 1e9; for (const s of now.stones) { const [a, b] = cam.project([s.x, s.y, s.z]), d = Math.hypot(x - a, y - b); if (d < RADIUS[s.k] * px + 5 && d < near) { near = d; best = s.k; } } return best; }

Scene({
  longest: 0.12,      // the state depends on the time only, so on a slow machine a long step does no harm, and the film keeps its speed
  build() {
    play.again = !!play.run && step === LAST; Kit.start(); shots = []; veil = now = null; Rest.end(); pebble = pebbles(); crossWires = strands(30, 8, WIRES); longWires = strands(110, 8, WIRES); rod = rods(); sheet = sheets(); const q = 16; ground = mesh({ aPos: { at: 0, data: new Float32Array([-q, -q, 0, q, -q, 0, q, q, 0, -q, q, 0]), size: 3 } }, new Uint16Array([0, 1, 2, 0, 2, 3]));
    for (const [n, fs] of [["frost", FROST_FS], ["slate", SLATE_FS]]) { const t = target(n, 1024, 1024, { format: "RGBA8", mips: true, wrap: true }); into(t); use(program(n, FULL_VS, fs)); full(); smaller(t); const a = gl.getExtension("EXT_texture_filter_anisotropic"); if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 4); }
  },
  size() { if (shots[0] && (shots[0].w !== G.w || shots[0].h !== G.h)) veil = null; Rest.end(); },      // base.js calls it too when it changes G.q
  step(i, instant) { const goesOn = now && now.still && i === step + 1 && i < 5; if (now && (instant || !goesOn)) keep(); step = i; moment = instant ? 1e3 : 0; if (i === LAST) { if (!play.again) play.start(!!instant); play.over = -1; } play.again = false; Rest.end(); },
  pointer(p) {
    if (step !== LAST) return; const old = play.over; play.over = p.on ? pick(p.x, p.y) : -1; const hit = p.click ? pick(p.x, p.y) : -1;
    if (hit >= 0) { keep(); play.send(hit); moment = G.calm ? 1e3 : 0; Rest.end(); G.wake(); } else if (old !== play.over) { Kit.moved(); if (Rest.on) Rest.go(); else G.wake(); }
  },
  draw(dt) {
    if (G.calm) { moment = 1e3; veil = null; } else moment += dt;      // reduced motion can also be switched on while the stones roll
    const S = state(), quiet = S.still && !veil; if (step === LAST && S.still && !play.said) { play.said = true; postMessage({ type: "say", text: told(play.run) }); } if (quiet && Rest.on) { Rest.go(); return false; } if (!S.still || veil) Kit.moved();
    picture(S); if (veil) { veil.u += dt; melt(); if (veil.u > MELT) veil = null; return true; } if (quiet) { Rest.begin(); return false; } return true;
  },
});
