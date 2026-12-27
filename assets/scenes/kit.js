/* What the scenes with real bodies share: a camera, meshes, a shadow map, a picture with smooth edges and the full range of light, its glow,
   and a picture that gets better while nothing moves. It comes after base.js:   importScripts("../base.js", "../kit.js");
   The world has x to the right, y away from us and z up. One picture:
     Kit.begin(w, h)          the picture with 4 samples for each pixel. The shaders of bodies write  o = pack(light)
     … the bodies …          a body with very small triangles comes with Kit.once() instead of use() and draw()
     Kit.open()               joins the samples. After it, light can be added (flames, haze) with Kit.add(), and it's hidden by the bodies.
                              If the bodies are the same as last time (look at Same in base.js), leave them out with begin(): Kit.open(true) takes them again
     Kit.show({ … })          collects pictures while nothing moves, adds the glow, and brings all of it to the screen */
"use strict";
const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => Math.hypot(a[0], a[1], a[2]), unit: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix: (a, b, t) => a.map((x, i) => x + (b[i] - x) * t),
};
const vec4s = (a) => Object.assign(a.flat(), { vec4: true });
const HALTON = Array.from({ length: 32 }, (_, i) => [2, 3].map((b) => { let f = 1, r = 0, k = i + 1; while (k) { f /= b; r += f * (k % b); k = Math.floor(k / b); } return r - 0.5; }));

/* ------------------------------------------------------------------ camera */
/* wide, high: the tangent of half of the angle. shift: moves the picture without turning the camera, in halves of the picture. jitter: in pixels of the canvas */
function lens({ eye, at, up = [0, 0, 1], wide, high, near = 1, far = 80, shift = [0, 0], jitter = [0, 0], w = G.w, h = G.h }) {
  const f = V.unit(V.sub(at, eye)), r = V.unit(V.cross(f, up)), u = V.cross(r, f), jx = shift[0] + (2 * jitter[0]) / w, jy = shift[1] + (2 * jitter[1]) / h, A = (far + near) / (far - near), B = (-2 * far * near) / (far - near);
  const rows = [V.add(V.mul(r, 1 / wide), V.mul(f, jx)), V.add(V.mul(u, 1 / high), V.mul(f, jy)), V.mul(f, A), f], m = new Float32Array(16); rows.forEach((q, j) => { for (let i = 0; i < 3; i++) m[4 * i + j] = q[i]; m[12 + j] = -V.dot(q, eye) + (j === 2 ? B : 0); });
  const c = { eye, f, r, u, m, wide, high, shift, project: (p) => { const q = V.sub(p, eye), d = V.dot(q, f); return [(V.dot(q, r) / d / wide + shift[0] + 1) * 0.5 * G.W, (1 - V.dot(q, u) / d / high - shift[1]) * 0.5 * G.H, d]; },
    ray: (x, y) => V.unit(V.add(f, V.add(V.mul(r, ((2 * x) / G.W - 1 - shift[0]) * wide), V.mul(u, (1 - (2 * y) / G.H - shift[1]) * high)))), scale: (d) => G.W / (2 * wide * d) };
  c.ground = (x, y, z = 0) => { const q = c.ray(x, y), t = (z - eye[2]) / q[2]; return V.add(eye, V.mul(q, t)); };
  c.set = { uVP: m, uEye: eye, uFwd: V.sub(f, V.add(V.mul(r, jx * wide), V.mul(u, jy * high))), uRight: V.mul(r, wide), uUp: V.mul(u, high), uR: r, uU: u, uOnceZ: [A, B] };
  return c;
}
/* A light far away, or a spot: the same matrix as a camera, for the shadow map */
function sunView({ at, dir, size, deep = 40, up = [0, 1, 0.01] }) {
  const f = V.unit(V.mul(dir, -1)), r = V.unit(V.cross(f, up)), u = V.cross(r, f), eye = V.sub(at, V.mul(f, deep / 2)), m = new Float32Array(16), s = Array.isArray(size) ? size : [size, size];
  [V.mul(r, 1 / s[0]), V.mul(u, 1 / s[1]), V.mul(f, 2 / deep)].forEach((q, j) => { for (let i = 0; i < 3; i++) m[4 * i + j] = q[i]; m[12 + j] = -V.dot(q, eye) - (j === 2 ? 1 : 0); }); m[15] = 1; return m;
}

/* ----------------------------------------------------------- pieces of GLSL */
/* pack: a very bright point next to a dark one has a smooth edge too, because the samples are joined in this form */
const PACK = `
vec4 pack(vec3 c) { c = max(c, 0.); return vec4(c / (1. + max(c.r, max(c.g, c.b))), 1.); }
vec3 unpack(vec3 c) { return c / max(1. - max(c.r, max(c.g, c.b)), 1e-3); }`;
/* gloss: the light of a rough surface (GGX, Smith, Schlick) times N·L. f0: 0.04 for stone and glass, the colour of the metal for metals */
const GLOSS = `
float d_ggx(float nh, float a) { float a2 = a * a, d = (nh * a2 - nh) * nh + 1.; return a2 / (PI * d * d + 1e-7); }
vec3 fresnel(vec3 f0, float c) { float k = 1. - c, k2 = k * k; return f0 + (1. - f0) * k2 * k2 * k; }
vec3 gloss(vec3 N, vec3 V, vec3 L, float rough, vec3 f0) {
  vec3 H = normalize(V + L); float a = rough * rough, nl = sat(dot(N, L)), nv = sat(dot(N, V)) + 1e-4, nh = sat(dot(N, H)), k = a * .5, vis = .25 / ((nl * (1. - k) + k) * (nv * (1. - k) + k) + 1e-5);
  return fresnel(f0, sat(dot(V, H))) * min(d_ggx(nh, a) * vis, 60.) * nl; }`;
/* shade(p, N): how much of the light arrives. uShadow is the depth seen from the light, uSun its matrix, uSoft the radius of the blur (share of the map), uTurn turns the samples */
const SHADE = `
uniform highp sampler2DShadow uShadow; uniform mat4 uSun; uniform float uSoft, uTurn, uBias;
const vec2 DISK[12] = vec2[12](vec2(-.326, -.406), vec2(-.840, -.074), vec2(-.696, .457), vec2(-.203, .621), vec2(.962, -.195), vec2(.473, -.480), vec2(.519, .767), vec2(.185, -.893), vec2(.507, .064), vec2(.896, .412), vec2(-.322, -.933), vec2(-.792, -.598));
float shade(vec3 p, vec3 N) {
  vec4 q = uSun * vec4(p + N * uBias, 1.); vec3 s = q.xyz * .5 + .5; if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1. || s.z > 1.) return 1.;
  float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uTurn), c = cos(a), d = sin(a), sum = 0.; mat2 R = mat2(c, d, -d, c);
  for (int i = 0; i < 12; i++) sum += texture(uShadow, vec3(s.xy + R * DISK[i] * uSoft, s.z)); return sum / 12.; }`;
const BODY_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; uniform mat4 uVP; out vec3 vPos, vN; void main() { vPos = aPos; vN = aNormal; gl_Position = uVP * vec4(aPos, 1.); }`;
/* A ray for each pixel, without any mesh: vRay, and gl_FragDepth from depthOf(p) */
const RAY_VS = `${HEAD}uniform vec3 uFwd, uRight, uUp; out vec3 vRay; out vec2 vUV; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUV = p; p = p * 2. - 1.; vRay = uFwd + uRight * p.x + uUp * p.y; gl_Position = vec4(p, .99999, 1.); }`;
const DEPTH = `uniform mat4 uVP; float depthOf(vec3 p) { vec4 q = uVP * vec4(p, 1.); return clamp(q.z / q.w * .5 + .5, 0., 1.); }`;

/* ------------------------------------------------------------------ meshes */
/* A body that turns round the z axis. profile: [[radius, height], …] from the bottom to the top. A corner is sharp if a point stands there twice. */
function lathe(profile, n = 48) {
  const P = [], N = [], I = [], m = profile.length, nr = profile.map((p, i) => { const same = (a, b) => a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6; let a = profile[i - 1], b = profile[i + 1]; if (!a || same(a, p)) a = p; if (!b || same(b, p)) b = p; const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d) || 1; return [d[1] / l, -d[0] / l]; });
  for (let i = 0; i < m; i++) for (let j = 0; j <= n; j++) { const a = (j / n) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); P.push(profile[i][0] * c, profile[i][0] * s, profile[i][1]); N.push(nr[i][0] * c, nr[i][0] * s, nr[i][1]); }
  for (let i = 0; i + 1 < m; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j; I.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); }
  return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint16Array(I) };
}
/* A tube along points. Each vertex also has: the length up to it, and the angle round the tube */
function tube(points, radius, n = 10) {
  const P = [], N = [], S = [], I = []; let along = 0, side = null; const m = points.length;
  points.forEach((p, i) => {
    const t = V.unit(V.sub(points[Math.min(i + 1, m - 1)], points[Math.max(i - 1, 0)])); if (i) along += V.len(V.sub(p, points[i - 1])); side = V.unit(side ? V.sub(side, V.mul(t, V.dot(side, t))) : V.cross(t, Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])); const up = V.cross(side, t), r = typeof radius === "function" ? radius(i / (m - 1)) : radius;
    for (let j = 0; j <= n; j++) { const a = (j / n) * 2 * Math.PI, q = V.add(V.mul(side, Math.cos(a)), V.mul(up, Math.sin(a))); P.push(...V.add(p, V.mul(q, r))); N.push(...q); S.push(along, a); }
    if (i) for (let j = 0; j < n; j++) { const a = (i - 1) * (n + 1) + j; I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  });
  return { P: new Float32Array(P), N: new Float32Array(N), S: new Float32Array(S), I: P.length / 3 > 65000 ? new Uint32Array(I) : new Uint16Array(I), long: along };
}
/* Several meshes as one. more: one extra number for each mesh, repeated for its vertices */
function join(parts) {
  const n = parts.reduce((s, p) => s + p.P.length / 3, 0), big = n > 65000, out = { P: new Float32Array(3 * n), N: new Float32Array(3 * n), S: new Float32Array(2 * n), K: new Float32Array(n) }, I = []; let at = 0;
  parts.forEach((p, k) => { const c = p.P.length / 3; out.P.set(p.P, 3 * at); out.N.set(p.N, 3 * at); if (p.S) out.S.set(p.S, 2 * at); out.K.fill(p.k ?? k, at, at + c); for (const i of p.I) I.push(i + at); at += c; }); out.I = big ? new Uint32Array(I) : new Uint16Array(I); return out;
}
/* A box with rounded edges, middle at c, half sizes s */
function box(c, s, r = 0.05, n = 3) {
  const P = [], N = [], I = []; for (let f = 0; f < 6; f++) { const a = f >> 1, b = (a + 1) % 3, d = (a + 2) % 3, sg = f & 1 ? 1 : -1, g = []; for (const [k, h] of [[b, s[b]], [d, s[d]]]) { const t = [-h]; for (let i = 1; i <= n; i++) t.push(-h + r * (1 - Math.cos((i / n) * Math.PI / 2)) ); g.push([...t, ...t.slice().reverse().map((x) => -x)]); } const at = P.length / 3, w = g[0].length, hh = g[1].length;
    for (let i = 0; i < w; i++) for (let j = 0; j < hh; j++) { const p = [0, 0, 0]; p[a] = sg * s[a]; p[b] = g[0][i]; p[d] = g[1][j]; const q = p.map((x, k) => clamp(x, -s[k] + r, s[k] - r)), e = V.unit(V.sub(p, q)); const nn = V.len(V.sub(p, q)) < 1e-9 ? [0, 1, 2].map((k) => (k === a ? sg : 0)) : e; P.push(...V.add(c, V.add(q, V.mul(nn, r)))); N.push(...nn); }
    for (let i = 0; i + 1 < w; i++) for (let j = 0; j + 1 < hh; j++) { const k = at + i * hh + j, t = [k, k + hh, k + hh + 1, k, k + hh + 1, k + 1]; I.push(...(sg > 0 ? t : t.reverse())); } }
  return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint16Array(I) };
}
const body = (m, more = {}) => mesh({ aPos: { at: 0, data: m.P, size: 3 }, aNormal: { at: 1, data: m.N, size: 3 }, ...(m.S ? { aAlong: { at: 2, data: m.S, size: 2 } } : {}), ...(m.K ? { aKind: { at: 3, data: m.K, size: 1 } } : {}), ...more }, m.I);

/* ------------------------------------------------------------- the picture */
const Kit = {
  solids: new Map(), maps: new Map(), n: 0, w: 0, h: 0, turn: 0, many: 24,
  start() { this.solids.clear(); this.maps.clear(); this.n = 0; },                   // in build(): after a lost context everything is made again
  /* Pictures are collected while nothing moves. A scene calls Kit.moved() in each picture in which something is different, and then the collection begins again */
  moved() { this.n = 0; this.fresh = true; }, get jitter() { return this.n ? HALTON[(this.n - 1) % 32] : [0, 0]; }, get resting() { return this.n < this.many; },
  solid(name, w, h, n = 4) {
    const old = this.solids.get(name); if (old && old.w === w && old.h === h) return old; if (old) { gl.deleteFramebuffer(old.fbo); old.all.forEach((b) => gl.deleteRenderbuffer(b)); }
    const most = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || [0], k = Math.min(n, most[0] || 0), fbo = gl.createFramebuffer(), all = [gl.RGBA16F, gl.DEPTH_COMPONENT24].map((f, i) => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, k, f, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, i ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, b); return b; });
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error(`solid ${name}: not complete`); const t = { fbo, w, h, all }; this.solids.set(name, t); return t;
  },
  /* A map of depths for shadows: Kit.map(name, size), then draw the bodies into it with the matrix of the light */
  map(name, w, h = w) {
    let m = this.maps.get(name); if (m && m.w === w && m.h === h) return m; const tex = gl.createTexture(), fbo = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); m = { tex, fbo, w, h }; this.maps.set(name, m); return m;
  },
  into(map) { gl.bindFramebuffer(gl.FRAMEBUFFER, map.fbo); gl.viewport(0, 0, map.w, map.h); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); },
  done() { gl.disable(gl.POLYGON_OFFSET_FILL); },
  /* A smaller copy of a map, for fog that asks at scattered places: there the chip has to fetch almost every value of a large map from the memory */
  less(from, to) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo); gl.blitFramebuffer(0, 0, from.w, from.h, 0, 0, to.w, to.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST); },
  begin(w = Math.round(G.w * G.q), h = Math.round(G.h * G.q)) { const s = (this.now = this.solid("main", w, h)); this.w = w; this.h = h; gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo); gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); },
  /* A body with triangles of only a few pixels. A graphics chip shades blocks of 2 x 2 pixels, and each triangle on its own, so it would work out each pixel of such a body several times. Here the
     body first gives only its depth, and then each pixel is worked out once, from its place vPos. That's the only value from vs that fs may use. Where the depth jumps from one pixel to the next, the
     body is drawn as usual, with all samples. The depth test keeps that one away from the other pixels: they're done already, and the body is pushed back a little (polygonOffset). edge: a jump, in pixels */
  once(name, vs, fs, values, draw, edge = 1.5) {
    const { w, h } = this, deep = target("first", w, h, { count: 0, depth: "map" }); into(deep); gl.clear(gl.DEPTH_BUFFER_BIT); use(program(`${name}-first`, vs, `${HEAD}void main() {}`), values); draw();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.now.fbo); use(program(`${name}-once`, FULL_VS, Kit.placed(fs)), { ...values, uOnceDepth: deep, uOnceEdge: (edge * 2 * V.len(values.uRight)) / w }); full();
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 2); gl.depthFunc(gl.LESS); use(program(name, vs, fs), values); draw(); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthFunc(gl.LEQUAL);
  },
  /* fs, but its place comes from the depth. A flat surface has a depth that changes by the same amount from pixel to pixel, so a pixel is at an edge if the change isn't the same on both sides. Such a
     pixel is only left out at the end, because its neighbours need it for fwidth() and for the size of the pixels in a texture */
  placed: (fs) => `${fs.replace(/\bin vec3 vPos;/, "vec3 vPos;").replace(/void main\(\)/, "void body()")}
uniform sampler2D uOnceDepth; uniform vec2 uOnceZ; uniform float uOnceEdge; ${["uEye", "uFwd", "uRight", "uUp"].filter((k) => !new RegExp(`uniform[^;]*\\b${k}\\b`).test(fs)).map((k) => `uniform vec3 ${k};`).join(" ")}
float onceAt(ivec2 q) { return texelFetch(uOnceDepth, clamp(q, ivec2(0), textureSize(uOnceDepth, 0) - 1), 0).r; }
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy), r = q ^ 1; float d = onceAt(q); if (d == 1. && onceAt(r) == 1. && onceAt(ivec2(r.x, q.y)) == 1. && onceAt(ivec2(q.x, r.y)) == 1.) discard;
  float z = uOnceZ.y / (d * 2. - 1. - uOnceZ.x), most = 0.; for (int i = 0; i < 4; i++) { ivec2 e = ivec2[4](ivec2(1, 0), ivec2(0, 1), ivec2(1, 1), ivec2(1, -1))[i]; most = max(most, abs(onceAt(q + e) + onceAt(q - e) - 2. * d)); }
  vec2 p = gl_FragCoord.xy / vec2(textureSize(uOnceDepth, 0)) * 2. - 1.; vPos = uEye + (uFwd + uRight * p.x + uUp * p.y) * z; gl_FragDepth = d;
  body(); if (d == 1. || most * 2. * z > uOnceEdge * abs(uOnceZ.y)) discard;
}`,
  open(again = false) {
    const { w, h } = this, a = target("joined", w, h, { near: true }), b = (this.main = target("light", w, h, { depth: true })); gl.disable(gl.DEPTH_TEST);
    if (!again) this.join(a, b, w, h);
    into(b); use(program("unpack", FULL_VS, `${HEAD}${PACK}uniform sampler2D uTex; in vec2 vUV; out vec4 o; void main() { o = vec4(unpack(texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).rgb), 1.); }`), { uTex: a }); full();
  },
  join(a, b, w, h) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.now.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, a.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
  },
  /* Light is added to the open picture. test: false for light that shines through everything */
  add(f, test = true) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); if (test) { gl.enable(gl.DEPTH_TEST); gl.depthMask(false); } else gl.disable(gl.DEPTH_TEST); f(); gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); },
  /* glow: the share of light that spreads. over: only light above it spreads. rim: the width of the edge that fades into the page. Returns true as long as the picture gets better */
  show({ glow = 0.12, over = 0, rim = 90, still = true, wide = 1, lift = 0 } = {}) {
    const { w, h } = this; let pic = this.main;
    if (still && !this.fresh) { this.turn ^= 1; const p = [target("keptA", w, h), target("keptB", w, h)], a = p[this.turn], b = p[1 - this.turn]; into(b); use(program("keep", FULL_VS, `${HEAD}uniform sampler2D uNew, uOld; uniform float uKeep; in vec2 vUV; out vec4 o; void main() { ivec2 q = ivec2(gl_FragCoord.xy); o = vec4(mix(texelFetch(uNew, q, 0).rgb, texelFetch(uOld, q, 0).rgb, uKeep), 1.); }`), { uNew: this.main, uOld: a, uKeep: this.n / (this.n + 1) }); full(); pic = b; this.n++; } else this.n = 0; this.fresh = false;
    const B = []; for (let i = 0; i < 6; i++) { const k = 2 ** (i + 1); if (Math.min(w, h) / k < 6) break; B.push(target(`glow${i}`, w / k, h / k)); }
    B.forEach((t, i) => { into(t); const s = i ? B[i - 1] : pic; use(program("glowdown", FULL_VS, `${HEAD}uniform sampler2D uTex; uniform vec2 uPixel; uniform float uOver; in vec2 vUV; out vec4 o;
vec3 g(vec2 d) { vec3 c = texture(uTex, vUV + d * uPixel).rgb; float m = max(c.r, max(c.g, c.b)); return min(c * (uOver > 0. ? smoothstep(uOver * .5, uOver * 1.5, m) : 1.), 40.); }
void main() { o = vec4(g(vec2(0)) * .25 + (g(vec2(-1, -1)) + g(vec2(1, -1)) + g(vec2(-1, 1)) + g(vec2(1, 1))) * .125 + (g(vec2(-2, 0)) + g(vec2(2, 0)) + g(vec2(0, -2)) + g(vec2(0, 2))) * .0625, 1.); }`), { uTex: s, uPixel: [1 / s.w, 1 / s.h], uOver: i ? 0 : over }); full(); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = B.length - 2; i >= 0; i--) { into(B[i]); use(program("glowup", FULL_VS, `${HEAD}uniform sampler2D uTex; uniform vec2 uPixel; uniform float uShare; in vec2 vUV; out vec4 o; vec3 g(vec2 d) { return texture(uTex, vUV + d * uPixel).rgb; }
void main() { o = vec4(((g(vec2(-1, -1)) + g(vec2(1, -1)) + g(vec2(-1, 1)) + g(vec2(1, 1))) * .0625 + (g(vec2(-1, 0)) + g(vec2(1, 0)) + g(vec2(0, -1)) + g(vec2(0, 1))) * .125 + g(vec2(0)) * .25) * uShare, 1.); }`), { uTex: B[i + 1], uPixel: [1 / B[i + 1].w, 1 / B[i + 1].h], uShare: wide }); full(); } gl.disable(gl.BLEND);
    into(null); use(program("show", FULL_VS, `${HEAD}${FILM}uniform sampler2D uTex, uGlow; uniform float uShare, uRim, uLift; uniform vec2 uSize; uniform vec3 uPage; in vec2 vUV; out vec4 o;
void main() { vec3 c = texture(uTex, vUV).rgb + texture(uGlow, vUV).rgb * uShare; o = vec4(intoPage(film(c + uLift * uPage), vUV, uSize, uPage, uRim), 1.); }`), { uTex: pic, uGlow: B[0], uShare: glow, uRim: rim, uLift: lift, uSize: [G.W, G.H], uPage: G.c.page }); full();
    return !!still && this.n < this.many;
  },
};
