/* A mutex as a lock on a canal. story.js says what happens, world.js has the bodies, water.js the water, look.js the materials. This file draws:
     1. the plan of the water, its waves and the light in it     2. the world upside down, once for each height of the water, for what the water mirrors
     3. the world, and the water on top     4. the light in the air     5. the letters, sharp in every size
   When nothing moves any more, the picture is collected a few times with small shifts and then stays as it is. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./story.js" + VERSION, "./world.js" + VERSION, "./water.js" + VERSION, "./look.js" + VERSION);
const LENS = 0.112, NEAR = [14, 95], FAR = 40, REST = 5.5, MELT = 0.6, MOON = V.unit([-0.50, 0.50, 0.82]);
const SIGNALS = [[0, -1], [1, -1], [2, -1], [2, 1], [3, -1], [3, 1], [4, -1], [4, 1]].map(([n, side]) => ({ n, side, at: [GATES[n] + side * 0.72, INNER - 0.12, [0, 0, 1, 2, 3][n] * LIFT + 2.12] }));
let R = null, step = 0, t = 0, clock = 0, melt = 0, start = 1, old = 1, before = [], shown = [], last = null, lastPlace = -1, rest = false, share = 1, kept = 1;

/* A jump: the light of the old picture falls until it's dark, and only then the new one rises, so no two numbers ever lie on each other. melt goes from start to 0, and
   at 0.5 it's dark, and the clock of the new step starts. old: how bright the picture was in which the jump began. A dark picture needs less time, so somebody who clicks quickly still sees each step for a moment. */
const fall = (m) => Math.min(1, smooth(0.5, 1, m) / smooth(0.5, 1, start)), rise = (m) => smooth(0.5, 0.06, m);

/* ------------------------------------------------------------------ the camera */
function camera(s) {
  const v = s.view, wide = Math.max(v.wide, (8.7 * G.W) / G.H), half = wide / 2 / FAR, at = [v.x, 0.62, 0.86 + v.z], c = Math.cos(PITCH), eye = V.add(at, V.mul([-Math.sin(YAW) * c, -Math.cos(YAW) * c, Math.sin(PITCH)], FAR));
  const w = Math.round(G.w * share), h = Math.round(G.h * share), cam = lens({ eye, at, wide: half, high: (half * G.H) / G.W, near: NEAR[0], far: NEAR[1], jitter: Kit.jitter, w, h }); cam.w = w; cam.h = h; cam.span = wide; cam.px = G.W / wide; cam.still = lens({ eye, at, wide: half, high: (half * G.H) / G.W, near: NEAR[0], far: NEAR[1], w, h }).m; return cam;
}
/* The same camera, seen in water at the height z */
const flipped = (m, z) => { const o = m.slice(); for (let i = 0; i < 4; i++) { o[12 + i] = m[12 + i] + 2 * z * m[8 + i]; o[8 + i] = -m[8 + i]; } return o; };

/* ------------------------------------------------------------------ bodies that are only here */
function seaMesh() {
  const X = [-70, ...GATES, SECOND + 70], P = [], I = [], rows = [-OUTER - 0.3, -INNER - 0.1, 0, INNER + 0.1, OUTER + 0.3], vee = (n, y) => (n < 1 || n > 5 ? X[n] : X[n] + Math.tan(CLOSED) * Math.max(0, INNER + 0.1 - Math.abs(y)));
  for (let k = 0; k < 6; k++) { const a = P.length / 3; rows.forEach((y, i) => { P.push(vee(k, y), y, k, vee(k + 1, y), y, k); if (i) { const b = a + 2 * i; I.push(b - 2, b - 1, b + 1, b - 2, b + 1, b); } }); }
  const m = mesh({ aPos: { at: 0, data: new Float32Array(P), size: 3 } }, new Uint16Array(I)); m.part = (k) => { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, 24, gl.UNSIGNED_SHORT, k * 48); }; return m;
}
/* A signal: a slim dark plate that leans towards us, with two flat lenses. The upper light is red, the lower one green */
function signalMesh() {
  const parts = [], c = Math.cos(0.45), q = Math.sin(0.45), put = (m, k) => { const P = m.P.slice(), N = m.N.slice(); for (const [A, off] of [[P, 1], [N, 0]]) for (let j = 0; j < A.length; j += 3) { const y = A[j + 1], z = A[j + 2]; A[j + 1] = y * c + z * q - (off ? 0.02 : 0); A[j + 2] = z * c - y * q; } parts.push({ P, N, I: m.I, k }); }, disc = (m, z) => { const P = m.P.slice(), N = m.N.slice(); for (let j = 0; j < P.length; j += 3) { P[j + 1] = -m.P[j + 2]; P[j + 2] = m.P[j + 1] + z; N[j + 1] = -m.N[j + 2]; N[j + 2] = m.N[j + 1]; } return { P, N, I: m.I }; };
  put(box([0, 0.03, 0], [0.125, 0.030, 0.245], 0.022, 2), 0); for (const [i, z] of [LENS, -LENS].entries()) { put(disc(lathe([[0.094, 0], [0.096, 0.018], [0.096, 0.018], [0.080, 0.018], [0.080, 0.018], [0.078, 0.004]], 30), z), 0); put(disc(lathe([[0, 0.016], [0.045, 0.013], [0.079, 0.004]], 30), z), 1 + i); }
  return body(join(parts));
}
const SIGNAL_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=3) in float aKind; uniform mat4 uVP; uniform vec4 uAt; out vec3 vPos, vN; flat out float vK; void main() { vPos = uAt.xyz + aPos; vN = aNormal; vK = aKind; gl_Position = uVP * vec4(vPos, 1.); }`;
const SIGNAL_BODY = `${HEAD}${LIGHTS}uniform vec3 uRed, uGreen; uniform vec4 uOn; in vec3 vPos, vN; flat in float vK; out vec4 o;
void main() { CUT_OFF(vPos); vec3 V = normalize(uEye - vPos), N = normalize(vN); if (vK > .5) { vec3 c = vK < 1.5 ? uRed * uOn.x : uGreen * uOn.y; o = give(c * .92 + vec3(.003, .006, .009), vPos); return; } vec3 base = vec3(.030, .040, .052); float h = max(vPos.z - seaAt(vPos.x), 0.);
  o = give(base * (uMoon * max(dot(N, uMoonDir), 0.) + uSky * (.5 + .5 * N.z)) * stage(vPos.xy) + base * 3. * below(vPos, N, vec2(0., -1.), h) + lamps(vPos, N, V, base, .5, 0.), vPos); }`;

/* ------------------------------------------------------------------ one picture */
const DIGIT = () => [0.80, 0.93, 1.0], LEMON = linear("#fae224"), INK = linear("#0a2c50"), PALE = linear("#93c3e8"), tintOf = (k) => (k === B ? LEMON : k === "c7" ? PALE : G.c[k]);      // boat B is lemon yellow. A grey deck would look pink between all the blue, so it's as pale as ice
/* All lamps that shine on other things: the boats and the flying numbers. A signal shines only on the stone around it, that's in the shader of the stone */
function lights(s, cam) {
  const P = [], C = [], D = [], near = (x) => Math.abs(x - s.view.x) < cam.span / 2 + 4, put = (p, r, tint, k, to = [0, 0, 0, 0]) => { if (P.length < 14 && k > 0.004) { P.push([...p, r]); C.push([...tint.map((v) => v * k), 0]); D.push(to); } };
  for (const b of s.boats) if (near(b.x)) put([b.x + Math.cos(b.turn) * BAR[0], b.y + Math.sin(b.turn) * BAR[0], b.z + BAR[2] + 0.02 + BAR[0] * b.pitch], 8.5, [0.36, 0.68, 1.0], 4.6, [Math.cos(b.turn), Math.sin(b.turn), -0.13, 1]);
  const w = s.wall, ice = DIGIT(); if (near(0)) put([0, INNER - 0.55, WALL[2] + 0.35], 3.4, ice, 0.30 * Math.abs(1 - 2 * w.k) * (w.k > 0.5 ? 1 - w.red : 1)); s.own.forEach(([, k], i) => { const x = (GATES[i + 2] + GATES[i + 3]) / 2; if (near(x)) put([x, INNER - 0.55, (BLOCKS[i + 1][2] + BLOCKS[i + 1][3]) / 2 + 0.35], 3.4, ice, 0.12 + 0.10 * k); });
  for (const n of s.carry) put([n.p[0], n.p[1] - 0.1, n.p[2]], 3.2, DIGIT(), 0.30 * n.light); return [P, C, D];
}
const lit = (s, g) => { const o = s.gates[g.n]; return [1 - smooth(0.50, 0.75, o), smooth(0.72, 0.97, o)]; };
/* The numbers on the big stones: what they show now, and what comes next. The number of a lock fills from below with the colour of the boat that has the lock */
const levelOf = (k) => mix(-0.66, 0.74, k);
function numbers(s) {
  const c = G.c, w = s.wall, ice = DIGIT(), red = (k) => ice.map((v, i) => mix(v, c.bad[i] * 1.25, k)), N = BLOCKS.map(([x0, x1, z0, z1], n) => [(n ? (GATES[n + 1] + GATES[n + 2]) / 2 : 0), (z0 + z1) / 2 - 0.02, 1, 0]), one = (g, a, b, k, sa = a, sb = b, fill = 0) => ({ g: [...g, fill], a: [...a, 0], b: [...b, 0], sa: [...sa, 0], sb: [...sb, 0], k });
  const list = [one([letterOf(w.a), letterOf(w.b), w.k], ice, red(w.red), 1 + 0.9 * w.pulse), ...s.own.map(([who, k], i) => { const idle = ice.map((v) => v * 0.55), own = tintOf(who).map((v) => v * (who === B ? 1.1 : 1.35) + (who === B ? 0 : 0.05)); return one([letterOf(i + 1), letterOf(i + 1), k], idle, own, 0.75 + 0.35 * k, idle, who === B ? ice.map((v) => v * 0.8) : own, 1); })]; list.forEach((q, i) => (N[i][3] = q.k)); return { N, list };
}

function world(s, cam, set, flip) {      // the bodies. flip: the height of the water in which they're seen upside down, or null
  const near = (x, m = 3) => Math.abs(x - s.view.x) < cam.span / 2 + m;
  use(program("stone", STONE_VS, STONE_BODY), set); R.stone.draw(); use(program("snow", STONE_VS, SNOW_BODY), set); (flip === null ? R.snow : R.lips).draw();
  const L = use(program("leaf", LEAF_VS, LEAF_BODY), set); GATES.forEach((x, n) => { if (!near(x)) return; const a = mix(CLOSED, Math.PI / 2, s.gates[n]), top = [1, 1, 2, 3, 3][n] * LIFT + RISE; for (const side of [1, -1]) { gl.uniform4f(L.u.uHinge, x, side * (INNER + 0.1), top, 0); gl.uniform4f(L.u.uTurnTo, Math.sin(a), -side * Math.cos(a), side, 0); gl.uniform4f(L.u.uSides, s.levels[n], s.levels[n + 1], USUAL[n], 0); R.leaf.draw(); } });
  const Q = use(program("signal", SIGNAL_VS, SIGNAL_BODY), { ...set, uRed: G.c.bad, uGreen: G.c.ok }); for (const g of SIGNALS) if (near(g.at[0])) { gl.uniform4f(Q.u.uAt, ...g.at, 0); gl.uniform4f(Q.u.uOn, ...lit(s, g), 0, 0); R.signal.draw(); }
  const Q2 = use(program("boat", BOAT_VS, BOAT_BODY), set); for (const b of s.boats) if (near(b.x)) { if (flip !== null && Math.abs(b.z - flip) > 0.01) continue; gl.uniform4f(Q2.u.uAt, b.x, b.y, b.z, 0); gl.uniform4f(Q2.u.uHead, Math.cos(b.turn), Math.sin(b.turn), b.pitch, 0); gl.uniform3fv(Q2.u.uTint, tintOf(b.tint)); gl.uniform1f(Q2.u.uLampOn, 1); if (flip === null) gl.uniform1f(Q2.u.uClip, b.z); R.boat.draw(); }
}
/* What the water mirrors. Each part of the canal has its own height, so each gets its own picture, and a stencil keeps them apart */
function mirror(s, cam, set) {
  const w = Math.max(2, cam.w >> 1), h = Math.max(2, cam.h >> 1), T = target("mirror", w, h, { mips: true }); if (!R.stencil || R.stencil.w !== w || R.stencil.h !== h) { if (R.stencil) gl.deleteRenderbuffer(R.stencil.b); const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, w, h); R.stencil = { b, w, h }; }
  if (Same.as("mirror", T, R.stencil.b, s, cam.m, cam.eye, cam.span, set.uPhase, set.uPt, set.uPtC, set.uPtD)) return T;
  into(T); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, R.stencil.b); gl.depthMask(true); gl.clearColor(0.0030, 0.0075, 0.0170, 5); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.enable(gl.STENCIL_TEST);
  const X = [-70, ...GATES, SECOND + 70], a = s.view.x - cam.span / 2 - 1, b = s.view.x + cam.span / 2 + 1;
  for (let k = 0; k < 6; k++) {
    if (X[k + 1] + 0.7 < a || X[k] > b) continue; const z = s.levels[k], m = flipped(cam.m, z), eye = [cam.eye[0], cam.eye[1], 2 * z - cam.eye[2]]; gl.stencilFunc(gl.ALWAYS, k + 1, 255); gl.stencilOp(gl.REPLACE, gl.REPLACE, gl.REPLACE); gl.colorMask(false, false, false, false); gl.disable(gl.DEPTH_TEST);
    use(program("part", SEA_VS, `${HEAD}out vec4 o; void main() { o = vec4(0.); }`), { uVP: cam.m, uLevel: set.uLevel }); R.sea.part(k); gl.colorMask(true, true, true, true); gl.stencilFunc(gl.EQUAL, k + 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); world(s, cam, { ...set, uVP: m, uEye: eye, uFlip: 1, uClip: z }, z);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false); sparks(s, cam, { uVP: m, uR: cam.r, uU: [cam.u[0], cam.u[1], -cam.u[2]] }, z); gl.disable(gl.BLEND); gl.depthMask(true);
  }
  gl.disable(gl.STENCIL_TEST); gl.disable(gl.DEPTH_TEST); smaller(T); return T;
}
/* The haze is drawn at half size, and only where the view goes through the air over the water */
function haze(s, cam, set) {
  const w = Math.max(2, cam.w >> 1), h = Math.max(2, cam.h >> 1), T = target("haze", w, h); if (!R.deep || R.deep.w !== w || R.deep.h !== h) { if (R.deep) { gl.deleteTexture(R.deep.tex); gl.deleteFramebuffer(R.deep.fbo); } const tex = gl.createTexture(), fbo = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); R.deep = { tex, fbo, w, h }; }
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, Kit.main.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, R.deep.fbo); gl.blitFramebuffer(0, 0, cam.w, cam.h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  const n = NEAR[0], f = NEAR[1], num = set.uNum; gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); into(T); use(program("haze", RAY_VS, HAZE_FS), { ...set, ...cam.set, uDepth: { tex: R.deep.tex }, uNear: [(f + n) / (f - n), (-2 * f * n) / (f - n), Math.max(...s.levels.filter((_, k) => Math.abs([-6, 0, 20, 42.5, 49.5, 58][k] - s.view.x) < cam.span / 2 + 4)) + 1.5, Math.min(...s.levels)], uGlowAt: [s.view.x > 20 ? 42.5 : 0, INNER - 0.2, WALL[2]], uGlowOf: s.view.x > 20 ? [0, 0, 0] : DIGIT().map((v) => v * 0.8 * Math.abs(1 - 2 * s.wall.k)), uAir: clock }); full();
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.SRC_ALPHA); into(Kit.main); use(program("hazeon", FULL_VS, `${HEAD}uniform sampler2D uTex; in vec2 vUV; out vec4 o; void main() { o = texture(uTex, vUV); }`), { uTex: T }); full(); gl.disable(gl.BLEND);
}
function sparks(s, cam, set, only = null) {
  const sign = [];
  const near = (x) => Math.abs(x - s.view.x) < cam.span / 2 + 3, p = use(program("spark", SPARK_VS, SPARK_FS), set); gl.bindVertexArray(empty); const put = (x, y, z, r, tint, k, core) => { if (k < 0.004) return; gl.uniform4f(p.u.uAt, x, y, z, r); gl.uniform3f(p.u.uTint, ...tint.map((v) => v * k)); gl.uniform1f(p.u.uCore, core); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  if (only === null) for (const g of SIGNALS) if (near(g.at[0])) sign.push([g.at, ...lit(s, g)]);
  if (sign.length) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const n = use(program("sign", SPARK_VS, SIGN_FS), set); for (const [at, r, e] of sign) for (const [k, dz, tint] of [[r, 0.115, G.c.bad], [e, -0.115, G.c.ok]]) if (k > 0.01) { gl.uniform4f(n.u.uAt, at[0], at[1] - 0.05 + dz * 0.43, at[2] + dz * 0.90 + 0.02, 0.27 * Math.sqrt(k)); gl.uniform3f(n.u.uTint, ...tint.map((v) => v * k)); gl.uniform1f(n.u.uCore, 50); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } gl.blendFunc(gl.ONE, gl.ONE); }
  if (s.carry.length) { const h = use(program("halo", SPARK_VS, HALO_FS), { ...set, uLetters: { tex: R.letters } }); for (const n of s.carry) { gl.uniform4f(h.u.uAt, ...n.p, 1.9 * n.size); gl.uniform3f(h.u.uTint, ...DIGIT()); gl.uniform4f(h.u.uG, letterOf(n.from), letterOf(n.to), n.roll, n.light * 1.1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
}
/* The letters lie on the finished picture, so they're as sharp as the screen. Each one is kept as its camera sees it, so that the letters of an old picture melt away where they were */
function marks(s, cam, num) {
  const m = cam.still, M = [], seen = (p, w) => [0, 1, 2, 3].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i] * w), near = (x) => Math.abs(x - s.view.x) < cam.span / 2 + 3, put = (at, right, up, g, color, alpha, dark = 0, level = 0, side = 0) => { if (alpha > 0.004) M.push([...seen(at, 1), ...seen(right, 0), ...seen(up, 0), letterOf(g), dark, level, side, ...color, alpha]); };
  for (const b of s.boats) if (near(b.x)) { const x = b.x + Math.cos(b.turn) * 1.02, y = b.y + Math.sin(b.turn) * 1.02, size = Math.max(0.60, 19 / cam.px), at = [x, y, b.z + sheer(0.73) - 0.03 + 1.02 * b.pitch], v = V.sub(at, cam.eye), F = V.dot(v, cam.f), a = V.dot(v, cam.r) / F, c = V.dot(v, cam.u) / F, up = [-(cam.r[1] - a * cam.f[1]) / (cam.r[0] - a * cam.f[0]), 1, 0]; put(at, [size, 0, 0], V.mul(up, size / (V.dot(up, cam.u) - c * V.dot(up, cam.f))), b.name, INK, 1); }
  num.list.forEach((q, i) => { const [x, z, k] = num.N[i]; if (!near(x, 2)) return; const at = [x, INNER - 0.012, z], up = [0, 0, k * UPRIGHT], w = q.g[2]; if (q.g[3]) { const l = levelOf(w); put(at, [k, 0, 0], up, LETTERS[q.g[0]], q.a.slice(0, 3), l < 0.55 ? 1 : 0, 0, l, -1); put(at, [k, 0, 0], up, LETTERS[q.g[1]], q.b.slice(0, 3).map((v) => Math.min(1, v * 1.1)), l > -0.55 ? 1 : 0, 0, l, 1); return; } put(at, [k, 0, 0], up, LETTERS[q.g[w > 0.5 ? 1 : 0]], (w > 0.5 ? q.b : q.a).slice(0, 3).map((v) => Math.min(1, v * 1.1)), Math.abs(1 - 2 * w)); });
  /* A carried number rolls like a counter: the old one rises and goes out, and only then the next one rises into its place */
  for (const n of s.carry) { const e = n.size, r = V.mix(cam.r, [1, 0, 0], n.lies).map((v) => v * e), u = V.mix(cam.u, [0, 0, UPRIGHT], n.lies).map((v) => v * e), next = n.roll > 0.5, x = Math.abs(1 - 2 * n.roll); put(V.add(n.p, V.mul(u, (next ? -0.34 : 0.34) * (1 - x))), r, u, next ? n.to : n.from, [0.93, 0.98, 1], n.alpha * x, 0.5); } return M;
}
/* The darkest places of the picture get the colour of the page. The film makes weak light a little bluer than the page, and one could see that as a dark frame. */
const even = (lift, rim) => { into(null); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(program("even", FULL_VS, `${HEAD}${FILM}uniform float uLift, uRim; uniform vec2 uSize; uniform vec3 uPage; in vec2 vUV; out vec4 o; void main() { vec2 q = min(vUV, 1. - vUV) * uSize; o = vec4(max(srgb(uPage) - srgb(clean(uLift * uPage)), 0.) * smoothstep(0., uRim, q.x) * smoothstep(0., uRim, q.y), 0.); }`), { uLift: lift, uRim: rim, uSize: [G.W, G.H], uPage: G.c.page }); full(); gl.disable(gl.BLEND); };
function write(M) {
  if (!M.length) return; const D = new Float32Array(M.flat()); gl.bindBuffer(gl.ARRAY_BUFFER, R.marks.b); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW); into(null); use(program("mark", MARK_VS, MARK_FS), { uLetters: { tex: R.letters } }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(R.marks.v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, M.length); gl.disable(gl.BLEND);
}

Scene({
  build() {
    Kit.start(); Water.start(); lastPlace = -1; melt = 0; last = null; rest = false; const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 80, i * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
    R = { stone: stones(), ...snows(), leaf: leaf(), boat: vessel(), sea: seaMesh(), signal: signalMesh(), letters: letters(), ripples: ripples(), rock: tile("rock", STONE_FS, 1024, 8.5), drift: tile("drift", SNOW_FS, 512, 9), marks: { v, b }, stencil: null };
  },
  size() { if (!rest || R.w !== G.w || R.h !== G.h) Kit.moved(); R.w = G.w; R.h = G.h; },
  longest: 0.1,
  step(i, instant) {
    const jump = !instant && !(follows(step, i) && t >= END[step]); if (jump && Kit.main) { const a = Kit.main, b = (R.before = target("before", a.w, a.h)); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, a.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b.fbo); gl.blitFramebuffer(0, 0, a.w, a.h, 0, 0, b.w, b.h, gl.COLOR_BUFFER_BIT, gl.LINEAR); old = melt > 0 ? Math.min(1, old * fall(melt) + rise(melt)) : 1; melt = start = Math.max(0.53, 0.5 + 0.5 * old ** 1.5); before = shown; } else melt = 0;
    if (jump || instant) { Water.waves = null; last = null; } step = i; t = instant ? END[i] + REST : 0; Kit.moved();
  },
  draw(dt) {
    const end = END[step] + REST, moving = t < end || melt > 0;
    /* In motion the picture has as many pixels as this machine can carry. When everything stands still there's time, so the picture is collected in full size, on a slow machine from fewer pictures */
    if (rest === moving) { rest = !moving; if (rest) { kept = G.q; Kit.many = kept < 0.99 ? 10 : 24; Kit.moved(); } else G.q = Math.max(G.q, kept); } share = rest ? 1 : G.q; if (moving) { if (melt < 0.5) t = Math.min(end, t + dt); melt = Math.max(0, melt - dt / MELT); Kit.moved(); } const s = story(step, t), calm = smooth(END[step] + 1.5, end - 0.6, t), place = s.view.x > SECOND / 2 ? 1 : 0; clock += moving ? dt * (1 - calm) : 0;
    if (moving || !Water.waves || place !== lastPlace) { if (place !== lastPlace) Water.waves = null; lastPlace = place; Water.lay(s, place, last, dt); if (moving && !G.calm) Water.run(dt, s, calm, clock); else if (!Water.waves) Water.flat(); last = s; }
    const cam = camera(s), num = numbers(s), [P, C, D] = lights(s, cam); while (P.length < 14) { P.push([0, 0, 0, 0]); C.push([0, 0, 0, 0]); D.push([0, 0, 0, 0]); }
    const lamp = LAMPS[place].slice(); while (lamp.length < 12) lamp.push([0, 0, 0, 0]); const eight = (a) => Object.assign([a[0], a[1], a[2], a[3], a[4], a[5], 0, 0], { vec4: true });
    const set = { uVP: cam.m, uEye: cam.eye, uField: Water.uv, uMoonDir: MOON, uMoon: [0.115, 0.205, 0.365], uSky: [0.0150, 0.0270, 0.0520], uLevel: eight(s.levels), uLow: eight([0, 0, LIFT, LIFT, 2 * LIFT, 3 * LIFT]), uPt: vec4s(P), uPtC: vec4s(C), uPtD: vec4s(D), uPts: P.filter((p) => p[3] > 0).length, uFocus: [s.view.x, 0.5, cam.span * 0.55, 6.6], uLight: Water.light, uPlan: Water.plan, uRipples: R.ripples, uPhase: clock / LOOP, uFlip: 0, uClip: 0, uWide: cam.w, uGlow: 1.4 * (1 - 0.48 * s.stuck),
      uStone: R.rock, uSnow: R.drift, uLetters: { tex: R.letters }, uNum: vec4s(num.N), uNumG: vec4s(num.list.map((q) => q.g)), uNumA: vec4s(num.list.map((q) => q.a)), uNumB: vec4s(num.list.map((q) => q.b)), uShineA: vec4s(num.list.map((q) => q.sa)), uShineB: vec4s(num.list.map((q) => q.sb)), uSig: vec4s(SIGNALS.map((g) => [g.at[0], g.at[2], ...lit(s, g)])), uRed: G.c.bad, uGreen: G.c.ok };
    const M = mirror(s, cam, set); Kit.begin(cam.w, cam.h); gl.depthFunc(gl.LEQUAL); world(s, cam, set, null);
    use(program("sea", SEA_VS, SEA_BODY), { ...set, uWaves: Water.waves.a, uMirror: M, uTake: TAKE, uDeep: [0.0008, 0.0020, 0.0042], uLamp: vec4s(lamp), uMirrorLod: 0.4 }); R.sea.draw();
    Kit.open(); haze(s, cam, set); Kit.add(() => sparks(s, cam, cam.set));
    if (melt > 0) { const b = R.before; gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, rise(melt)); gl.blendFuncSeparate(gl.ONE, gl.CONSTANT_ALPHA, gl.ZERO, gl.ONE); into(Kit.main); use(program("melt", FULL_VS, `${HEAD}uniform sampler2D uTex; uniform float uK; in vec2 vUV; out vec4 o; void main() { o = vec4(texture(uTex, vUV).rgb * uK, 0.); }`), { uTex: b, uK: fall(melt) }); full(); gl.disable(gl.BLEND); }
    const more = Kit.show({ glow: 0.13, over: 1.0, rim: 70, lift: 0.85 }), fade = (l, a) => l.map((m) => [...m.slice(0, 19), m[19] * a]); shown = [...fade(melt > 0 ? before : [], fall(melt) ** 2), ...fade(marks(s, cam, num), melt > 0 ? rise(melt) ** 2 : 1)]; even(0.85, 70); write(shown); return moving || more;
  },
});
