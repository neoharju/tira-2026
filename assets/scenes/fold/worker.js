/* Binary search as a strip of paper. paper.js has the shape, story.js what happens in each step, look.js the light and the materials, and bake.js what is made at the start.
   This file has the camera and draws. The passes of one picture:

     strip   the light on the back of the paper, a small map           mirror  the paper upside down at half size, blurred, for its picture in the table
     pool    the light on the table, a small map                       paper   with 4 samples for each pixel          bloom  small          last  all together, film

   When everything stands still, some slightly shifted pictures of the paper are collected, and then nothing is drawn any more. */
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "./paper.js" + VERSION, "./story.js" + VERSION, "./bake.js" + VERSION, "./look.js" + VERSION);

const many4 = (list) => Object.assign(Float32Array.from(list), { vec4: true }), dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const SHOTS = 24, data = new Float32Array(COUNT * 12), arc = new Float64Array(COUNT), sway = spring([0, 0], { half: 0.3 });
let L = null, tall = false, high = 2, cam = null, light = null, panels = null, origin = [0, 0, 0], moved = true, still = 0;
let profile = null, skin = null, digits = null, pulp = null, brush = null, fields = null, strip = null, samples = new Map();
let DEBUG = 0;

/* ------------------------------------------------------------------------------------------------------------------------ the camera */
/* One place for each number of folds. size: CSS pixels for one cell, foot: where the paper touches the table in the picture (part of the height),
   up: how steeply we look down on the upper edge of the paper, side: how far we stand to the side. */
const SHOT = {
  wide: { across: [0.925, 0.80, 0.60, 0.46, 0.40], share: [0.5, 0.48, 0.52, 0.58, 0.62], foot: [0.62, 0.68, 0.75, 0.81, 0.845], up: [0.30, 0.31, 0.34, 0.38, 0.42], side: [-0.04, -0.06, 0.08, -0.12, -0.16] },
  tall: { across: [0.5, 0.5, 0.58, 0.68, 0.76], share: [0.925, 0.86, 0.80, 0.62, 0.5], foot: [0.966, 0.95, 0.93, 0.80, 0.70], up: [0.10, 0.14, 0.20, 0.30, 0.40], side: [-0.2, -0.2, -0.2, -0.2, -0.2] },
};
const LENS = 2.35;       // the distance of the camera is this times the height of the picture: a long lens
function shot(k) {
  const { W, H } = G, cells = CELLS >> k, s = SHOT[tall ? "tall" : "wide"], [w, h] = tall ? [high, cells] : [cells, high];
  return { size: Math.min((W * s.across[k]) / w, (H * s.share[k]) / h), top: h, foot: H * s.foot[k], up: s.up[k], side: s.side[k] };
}
function camera() {
  const a = shot(Story.level), b = shot(Story.level + 1), t = ease(0.12, 0.98, Story.p), T = Story.turn.x, q = (k) => blend(a[k], b[k], t), f = LENS * G.H, s = sway.x;
  const size = Math.exp(blend(Math.log(a.size), Math.log(b.size), t)) * (1 - 0.14 * T), D = f / size, up = q("up") + 0.34 * T - s[1] * 0.05, side = q("side") + s[0] * 0.10, foot = q("foot") + T * G.H * 0.015, at = tall ? [0, 0, 0] : [shape.mid, 0, 0];
  const eye = [at[0] + D * side, q("top") + D * up, at[2] + D];
  return { size, D, f, eye, at, right: [1, 0, 0], fwd: [0, 0, -1], cx: G.W / 2 + f * side, cy: foot - size * eye[1], foot, top: q("top"), middle: foot - size * q("top") * 0.5 };
}
const toScreen = (c, p) => { const d = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]], z = dot3(d, c.fwd); return [c.cx + (c.f * dot3(d, c.right)) / z, c.cy - (c.f * d[1]) / z]; };

/* ------------------------------------------------------------------------------------------------------------------ the shape on the GPU */
const axes = () => (tall ? [0, -1, 0, 0, 0, 1, 1, 0, 0] : [1, 0, 0, 0, 0, 1, 0, 1, 0]);      // where a, b and v go in the room: on a phone the strip stands on its end
const inRoom = (a, b, v) => (tall ? [origin[0] + v, origin[1] - a, b] : [a, v, b]);
const indexIn = (x) => { const c = Math.min(CELLS - 1, Math.floor(x)), f = x - c; return c * PER + (f < CREASE ? (f / CREASE) * ZONE : f < 1 - CREASE ? ZONE + ((f - CREASE) / (1 - 2 * CREASE)) * INNER : ZONE + INNER + ((f - 1 + CREASE) / CREASE) * ZONE); };
function reshape() {
  const S = Story, gap = GAP * (1 + 0.75 * S.air.x), s = shapeOf({ goal: S.goal, level: S.level, p: S.p, back: S.back.x, wave: S.wave(), kinks: S.kinks, gap, turn: S.turn.x * -0.62 }), { fold, S: K } = s, n = COUNT * 4;
  let low = -1e9;
  /* A thick packet has a round back, and the front layer is longer there than on the plan. The fibres follow the real length, or they would look stretched. */
  const first = S.goal * PER + PER / 2, along = (i) => Math.hypot(C.a[i + 1] - C.a[i], C.b[i + 1] - C.b[i]); arc[first] = AT[first]; for (let i = first; i < s.to; i++) arc[i + 1] = arc[i] + along(i); for (let i = first - 1; i >= s.from; i--) arc[i] = arc[i + 1] - along(i);
  for (let i = 0; i < COUNT; i++) {
    const x = AT[K.base[i]], j = Math.min(s.to, Math.max(s.from, i));
    data.set([s.a[i], s.b[i], s.dir[i], x], 4 * i); data.set([AT[i], K.layer[i], K.up[i], K.base[i] === i ? arc[i] : AT[i]], n + 4 * i); data.set([C.a[j], C.b[j], C.dir[j], 0], 2 * n + 4 * i); low = Math.max(low, s.a[i]);
  }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, profile); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, COUNT, 3, gl.RGBA, gl.FLOAT, data);
  origin = tall ? [-high / 2, low, 0] : [0, 0, 0];      // it always touches the table
  /* The panels: up to 8 for each half, along the inner side of the packet for the light in the paper, and along its middle for the table */
  const P = [], X = [], T = [], H = [], deep = (K.layers - 1) * gap;
  const add = (x0, x1, part) => {
    const i = Math.round(indexIn(x0)), j = Math.round(indexIn(x1)), at = (q, d) => [C.a[q] + d * Math.sin(C.dir[q]), C.b[q] - d * Math.cos(C.dir[q])], a = at(i, deep / 2), b = at(j, deep / 2);
    P.push(...at(i, deep), ...at(j, deep)); X.push((x0 + x1) / 2);
    if (tall) { const m = (a[1] + b[1]) / 2; T.push(-high / 2, m, high / 2, m); H.push(low - Math.max(a[0], b[0]), low - Math.min(a[0], b[0]), part, Math.cos((C.dir[i] + C.dir[j]) / 2) > 0 ? 1 : -1); } else { T.push(...a, ...b); H.push(0, high, part, 1); }
  };
  const { kept } = s, m = Math.min(8, fold.half), far = fold.side > 0 ? fold.hi : fold.lo;
  for (let i = 0; i < m; i++) add(kept[0] + (i * fold.half) / m, kept[0] + ((i + 1) * fold.half) / m, 0);
  for (let i = 0; i < 8; i++) { const a = blend(fold.c, far, i / 8), b = blend(fold.c, far, (i + 1) / 8); add(Math.min(a, b), Math.max(a, b), 1); }
  const fill = (l, n) => many4([...l, ...Array(n - l.length).fill(0)]);
  panels = { count: X.length, P: fill(P, 64), T: fill(T, 64), H: fill(H, 64), X: fill(X, 16), gap, fold: [fold.c, fold.side, K.layers, 1], range: [fold.lo, fold.hi - fold.lo], long: [fold.half / m, fold.half / 8], shut: ease(0.25, 0.6, S.p) };
}

/* ------------------------------------------------------------------------------------------------------------------ the paper as triangles */
/* Each point of the strip gives 8 corners, and the shader puts them in place: front, back, upper and lower edge, and the two ends. */
function buildSkin() {
  const I = []; for (let i = 0; i + 1 < COUNT; i++) for (let f = 0; f < 4; f++) { const a = 8 * i + 2 * f, b = a + 8; I.push(a, a + 1, b, b, a + 1, b + 1); }
  for (const i of [0, COUNT - 1]) { const a = 8 * i; I.push(a + 2, a + 3, a, a, a + 3, a + 1); }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, n: I.length };
}
/* A target with 4 samples for each pixel, for clean edges. It's resolved into a texture afterwards. */
function sampled(name, w, h) {
  const old = samples.get(name); if (old && old.w === w && old.h === h) return old; if (old) { gl.deleteFramebuffer(old.fbo); old.rb.forEach((r) => gl.deleteRenderbuffer(r)); }
  const fbo = gl.createFramebuffer(), rb = [gl.RGBA16F, gl.DEPTH_COMPONENT24].map((format, i) => {
    const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), format, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, i ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, r); return r;
  });
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error("the samples don't fit together");
  const s = { fbo, rb, w, h }; samples.set(name, s); return s;
}

/* ------------------------------------------------------------------------------------------------------------------------- the passes */
function lights() {
  const plan = (d) => { const l = Math.hypot(d[0], d[1]); return [[d[0] / l, d[1] / l], d[2] / l]; }, turned = (d) => (tall ? [-d[1], d[2], d[0]] : [d[0], d[2], d[1]]), [k, ks] = plan(turned(L.key)), [f, fs] = plan(turned(L.fill)), [r, rs] = plan([L.key[0], L.key[2], L.key[1]]);
  const wide = G.W / cam.size, reach = L.lamp[1] * wide;
  const all = { uFillAt: L.lamp[1], uKey: L.key, uKeyC: L.keyC, uFill: L.fill, uFillC: L.fillC, uSky: L.sky, uGround: L.ground, uBounceF: L.bounce[0], uBounceB: L.bounce[1], uThrough: L.through, uWindow: L.window };
  return { paper: { ...all, uKey2: k, uFill2: f, uSlope: [ks, fs], uLamp: tall ? [shape.mid - 0.08 * G.H / cam.size, 0, 1 / (0.42 * G.H / cam.size), L.lamp[0]] : [cam.at[0] - 0.06 * wide, 0, 1 / reach, L.lamp[0]] }, table: { ...all, uKey2: r, uSlope1: rs, uLamp: [cam.at[0] - 0.06 * wide, 0, 1 / reach, G.dark ? 1 : 0] } };
}
/* The light goes to and fro between the parts of the paper, and each pass is one more way. While the paper moves, it goes on from the picture before. */
function lightPasses(times) {
  strip ||= pair("strip", 256, 32, { count: 4 }); const spread = target("spread", 256, 32, { count: 2 }), far = panels.fold[2] * panels.gap * 0.24;
  const more = { uProfile: { tex: profile }, uFold: panels.fold, uRange: panels.range, uGap: panels.gap, uPan: panels.P, uPanX: panels.X, uPanL: panels.long, uCount: panels.count, uHigh: high, uAxes: axes(), uUp: tall ? [origin[1], -1] : [0, 0] };
  for (let i = 0; i < times; i++) { into(strip.b); use(program("strip", FULL_VS, STRIP_FS), { ...light.paper, ...more, uOld: { tex: strip.a.all[2] } }); full(); strip.swap(); }
  into(spread); use(program("spread", FULL_VS, SPREAD_FS), { uA: { tex: strip.a.all[0] }, uB: { tex: strip.a.all[1] }, uStep: [far / panels.range[1], (far * 1.6) / high] }); full();
  const w = (G.W / cam.size) * 1.36, rect = [cam.at[0] - w / 2, -cam.D * 0.46, w, cam.D * 0.84], pool = target("pool", 256, 160); into(pool);
  use(program("pool", FULL_VS, POOL_FS), { ...light.table, uPan: panels.T, uPanH: panels.H, uPanX: panels.X, uCount: panels.count, uRange: panels.range, uRect: rect, uGlow: L.glow, uOuter: { tex: strip.a.all[3] }, uInner: { tex: strip.a.all[2] } }); full(); pool.rect = rect;
}
function drawPaper(mirror, shake) {
  const marks = many4(Story.marks.flatMap((m) => [m.hover ? 1 : m.cur.wet, Math.max(m.cur.full, 0.24 * m.hover), m.ok.wet, m.ok.full])), p = use(program("paper", PAPER_VS, PAPER_FS), {
    ...light.paper, uProfile: { tex: profile }, uFold: panels.fold, uRange: panels.range, uGap: panels.gap, uEye: [...cam.eye, cam.D], uLens: [cam.cx, cam.cy, cam.f, 0], uRight: cam.right, uFwd: cam.fwd, uOrigin: origin, uAxes: axes(), uHigh: high, uMirror: mirror, uSize: [G.W, G.H], uShake: shake, uUp: tall ? [origin[1], -1] : [0, 0],
    uStrip0: { tex: target("spread", 256, 32, { count: 2 }).all[0] }, uStrip1: { tex: target("spread", 256, 32, { count: 2 }).all[1] }, uPulp: pulp, uDigits: { tex: digits }, uBrush: brush, uWhite: L.white, uInk: L.ink, uFelt: L.felt, uCur: G.c.cur, uOk: G.c.ok, uMark: marks, uShine: L.shine, uTall: cam.top, uText: [tall ? 0.68 : 0.545, BOX[0] / EM, BOX[1] / EM, tall ? 1 : 0], uRing: tall ? [0.76, 0.96] : [0.96, 0.96],
  });
  gl.uniform1fv(p.u.uCreases, Float32Array.from(Story.kinks, (k) => k / 0.13)); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(skin.vao); gl.drawElements(gl.TRIANGLES, skin.n, gl.UNSIGNED_SHORT, 0); gl.disable(gl.DEPTH_TEST);
}
/* Which number is at a place of the picture? -1 if there is none. Of two halves behind each other the front one counts. */
function cellAt(x, y) {
  let best = -1, front = -1e9; const { from, to } = shape, side = ([ax, ay], [bx, by]) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  for (let i = from; i < to; i += PER) {
    if (Math.cos(C.dir[i + PER / 2]) < 0.35) continue; const q = [[i, 0], [i + PER, 0], [i + PER, high], [i, high]].map(([j, v]) => toScreen(cam, inRoom(C.a[j], C.b[j], v))), s = q.map((p, k) => side(p, q[(k + 1) % 4]));
    if ((s.every((k) => k >= 0) || s.every((k) => k <= 0)) && C.b[i + PER / 2] > front) { front = C.b[i + PER / 2]; best = i / PER; }
  }
  return best;
}
/* The paper is only a part of the picture, so the samples are only cleared and resolved there. */
function bounds(k) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < COUNT; i += 4) for (const v of [0, high]) { const [x, y] = toScreen(cam, inRoom(shape.a[i], shape.b[i], v)); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const l = Math.max(0, Math.floor((x0 - 4) * k)), b = Math.max(0, Math.floor((G.H - y1 - 4) * k)); return [l, b, Math.max(1, Math.min(Math.ceil(G.W * k), Math.ceil((x1 + 4) * k)) - l), Math.max(1, Math.min(Math.ceil(G.H * k), Math.ceil((G.H - y0 + 4) * k)) - b)];
}
const MIRROR = 0.4;
function mirrorPass() {
  const w = G.W * MIRROR, h = G.H * MIRROR, format = ["RGBA16F", "R16F"], a = target("mirror", w, h, { count: 2, format, depth: true, mips: true }), b = target("mirrorV", w, h, { count: 2, format, mips: true }), c = target("mirrorH", w, h, { count: 2, format });
  into(a); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); drawPaper(3 / cam.size, [0, 0]); smaller(a, 0);
  const wide = L.rough * high * cam.size * MIRROR, soft = (from, to, dir, much) => { const step = Math.max(1, wide * much * 0.32); into(to); use(program("soft", FULL_VS, MIRROR_FS), { uTex: { tex: from.all[0] }, uTall: { tex: from.all[1] }, uStep: [(dir[0] * step) / a.w, (dir[1] * step) / a.h], uSpread: (L.rough * cam.size * MIRROR * much) / step, uFine: Math.log2(step) }); full(); };
  soft(a, b, [0, 1], 1); smaller(b, 0); soft(b, c, [1, 0], 0.5);
}
let ground = null;
function tablePass(share) {
  const pool = target("pool", 256, 160), m = targets.get("mirrorH"); into((ground = target(`ground${share}`, G.W * share, G.H * share)));
  use(program("table", FULL_VS, TABLE_FS), { ...light.table, uPan: panels.T, uPanH: panels.H, uCount: panels.count, uShut: panels.shut, uMirrorT: { tex: m.all[0] }, uPool: pool, uEye: [...cam.eye, cam.D], uLens: [cam.cx, cam.cy, cam.f, 0], uRect: pool.rect, uRight: cam.right, uFwd: cam.fwd, uTable: L.table, uShadow: L.shadow, uShade: L.shade, uCoat: L.coat, uPageIn: pageIn(), uSize: [G.W, G.H], uView: [G.W / 2, cam.middle], uTop: [L.sheen, L.gloss], uDark: G.dark }); full();
}
/* The soft halo that every lens has: the paper in smaller and smaller pictures, added up from the smallest one */
function halo(paper) {
  const T = [4, 8, 16, 32, 64].map((k, i) => target(`halo${i}d`, G.W / k, G.H / k)); T.forEach((t, i) => { const from = i ? T[i - 1] : paper; into(t); use(program("down", FULL_VS, DOWN_FS), { uTex: from, uStep: [1 / from.w, 1 / from.h] }); full(); });
  let last = T[4]; for (let i = 3; i >= 0; i--) { const t = target(`halo${i}`, T[i].w, T[i].h); into(t); use(program("join", FULL_VS, JOIN_FS), { uTex: T[i], uMore: last, uShare: i ? 0.62 : 0.8, uStep: [1 / last.w, 1 / last.h] }); full(); last = t; }
}
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r - 0.5; };
const pageIn = () => { const c = G.c.page, hi = Math.max(...c), x = hi < 0.8 ? hi : 0.8 - 0.2 * Math.log(1 - (hi - 0.8) / 0.2); return c.map((v) => (v * x) / hi); };   // the light that film() turns into the colour of the page

function draw(dt) {
  let on = Story.run(dt); if (on) moved = true; if (sway.go(dt)) on = true; if (on || moved) still = 0;
  if (moved) reshape(); if (still === 0) { cam = camera(); light = lights(); lightPasses(on && !G.calm && strip ? 2 : 24); mirrorPass(); tablePass(on ? 0.5 : 1); } moved = false;
  /* ---- the paper. While it moves, a weak machine gets fewer pixels, and as soon as it rests, all of them. */
  const quick = on, q = quick ? Math.max(0.6, G.q) : 1, w = Math.round(G.w * q), h = Math.round(G.h * q); let paper = target(quick ? "flatQ" : "flat", w, h);
  if (still < SHOTS) {
    const s = sampled(quick ? "Q" : "", w, h), shake = still === 0 ? [0, 0] : [halton(still, 2) / G.dpr, halton(still, 3) / G.dpr], [x, y, bw, bh] = bounds((G.dpr * w) / G.w);
    into(paper); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo); gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, bw, bh); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); drawPaper(0, shake); gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, paper.fbo); gl.blitFramebuffer(x, y, x + bw, y + bh, x, y, x + bw, y + bh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    if (!quick) { into(target("sum", w, h)); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (still + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); use(program("copy", FULL_VS, `${HEAD}uniform sampler2D uTex; out vec4 o; void main() { o = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); }`), { uTex: paper }); full(); gl.disable(gl.BLEND); still++; }
  }
  if (!quick) paper = target("sum", w, h);
  if (still <= 1) halo(paper);
  /* ---- all together */
  into(null); use(program("last", LAST_VS, LAST_FS), { uPageIn: pageIn(), uPaper: paper, uGround: ground, uHalo: target("halo0", G.W / 4, G.H / 4), uPage: G.c.page, uSize: [G.W, G.H], uRim: G.W < 560 ? 22 : 56, uBloom: L.bloom }); full();
  if (DEBUG) { const T = [null, strip.a.all[0], strip.a.all[1], strip.a.all[2], strip.a.all[3], targets.get('pool').tex, pulp.tex, targets.get('mirrorH').tex, brush.tex][DEBUG]; into(null); use(program("debug", FULL_VS, `${HEAD}uniform sampler2D uTex; uniform vec4 uAt; in vec2 vUV; out vec4 o; void main() { vec4 c = texture(uTex, uAt.xy + vUV * uAt.zw); o = vec4(uAt.z < .5 ? c.rrr : c.rgb * .7, 1.); }`), { uTex: { tex: T }, uAt: DEBUG === 6 ? [0, 0, 0.49, 0.49] : [0, 0, 1, 1] }); full(); }
  return on || still < SHOTS;
}

Scene({
  longest: 0.1,
  build() {
    L = LOOKS[G.dark ? "dark" : "light"]; tall = G.W < 560; high = tall ? 1.9 : 2; samples.clear(); strip = null; fields ||= digitFields(); skin = buildSkin(); pulp = bakePulp(); brush = bakeBrush();
    const texture = (format, w, h, filter) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; };
    digits = texture(gl.R16F, fields.w, fields.h, gl.LINEAR); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, fields.w, fields.h, gl.RED, gl.FLOAT, fields.D); profile = texture(gl.RGBA32F, COUNT, 3, gl.NEAREST); moved = true; still = 0;
  },
  size() { tall = G.W < 560; high = tall ? 1.9 : 2; moved = true; still = 0; }, theme() { L = LOOKS[G.dark ? "dark" : "light"]; moved = true; still = 0; },
  step(i, instant) { Story.go(i, instant); moved = true; still = 0; },
  pointer(p) {
    if (p.set) { DEBUG = p.debug ?? DEBUG; for (const [k, v] of Object.entries(p.set)) if (k in L) L[k] = v; for (const [k, v] of Object.entries(p.shot || {})) SHOT[tall ? "tall" : "wide"][k] = v; if (p.story) Object.assign(Story, p.story); moved = true; still = 0; return; }
    sway.to = p.on && !G.calm ? [p.x / G.W - 0.5, p.y / G.H - 0.5] : [0, 0]; if (G.step !== 6 || !cam) return;
    const cell = p.on || p.click ? cellAt(p.x, p.y) : -1; Story.over = p.on ? cell : -1; if (p.click) { Story.click(cell); if (G.calm) Story.jump(); moved = true; }
  },
  draw,
});
