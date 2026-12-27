/* The base of all scenes. Each scene has one worker, one canvas and one WebGL 2 context, and the page only sends it small messages.
   A scene worker starts with   importScripts("../base.js" + VERSION);   and ends with   Scene({ build, step, draw, … });

     build()            makes all resources of the GPU. It runs at the start and again after a lost context
     step(i, instant)   the scene goes to step i. instant: without a motion (reduced motion, jumps, the first picture if the page doesn't ask for its beginning)
     draw(dt)           draws one picture and returns true as long as something moves. A scene that is still costs nothing
     longest            the longest dt in seconds, 0.05 if it's missing. A scene that can bear a long step keeps its speed on a slow machine
     pointer(p)         p = { x, y, on, down, click } in CSS pixels, optional
     size(), theme()    after a change of the size or of the theme, optional
     free()             optional

   G holds what everybody needs: gl, W and H (CSS pixels), w and h (pixels of the canvas), dpr, q (the share of the resolution that
   this machine can carry, for expensive passes), dark, calm (reduced motion), speed, lang (of the page: en or fi), now (seconds), c (the colours of the project, linear).
   A scene that also draws in a loop of its own asks G.full() before each picture and waits if the answer is yes, and it calls G.sent() after each picture.
   A second worker plays the scene too, without drawing anything (see rehearse). So whatever a scene does has to stay in its worker. */
"use strict";
const G = { gl: null, canvas: null, W: 0, H: 0, w: 0, h: 0, dpr: 1, q: 1, dark: true, calm: false, lang: "en", speed: 1, now: 0, frame: 0, step: 0, c: {}, pointer: { x: 0, y: 0, on: false, down: false } };
const note = (...m) => postMessage({ type: "note", message: m.join(" ") });

/* ----------------------------------------------------------------- colours */
/* These are the colours of the course (assets/css/viz.css), and there are no others. cur: where we are, ok: found or finished,
   bad: wrong. c0 to c6: categories. r0 to r4: a scale of values. page: the colour around the canvas. */
const TOKENS = {
  dark: { page: "#0a0f1a", panel: "#0f1523", ink: "#e2e8f0", soft: "#94a3b8", edge: "#4b5a78", cur: "#60a5fa", ok: "#4ade80", bad: "#f87171", done: "#22b8cf", c0: "#f2814f", c1: "#22b8cf", c2: "#34c38f", c3: "#f2b632", c4: "#f06a69", c5: "#5b9cf0", c6: "#8fc43f", c7: "#a3b0c2", r0: "#4f9cf9", r1: "#22b8cf", r2: "#34c38f", r3: "#8fc43f", r4: "#f7c548" },
  light: { page: "#f0f4f9", panel: "#f6f9fc", ink: "#0f172a", soft: "#64748b", edge: "#b4bfcf", cur: "#2563eb", ok: "#15803d", bad: "#dc2626", done: "#02798a", c0: "#eb6834", c1: "#22b8cf", c2: "#1baf7a", c3: "#eda100", c4: "#e34948", c5: "#2a78d6", c6: "#8fc43f", c7: "#64748b", r0: "#2a78d6", r1: "#22b8cf", r2: "#1baf7a", r3: "#8fc43f", r4: "#f7c548" },
};
const linear = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const COLOURS = Object.fromEntries(Object.entries(TOKENS).map(([k, t]) => [k, Object.fromEntries(Object.entries(t).map(([n, v]) => [n, linear(v)]))]));

/* ------------------------------------------------------- pieces for shaders */
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DArray;
#define PI 3.14159265
#define sat(x) clamp(x, 0., 1.)
`;
const FULL_VS = `${HEAD}out vec2 vUV; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
/* film(c): the last step of every picture, from linear light to the screen. A strong light keeps its hue, no pixel is purple, a weak warm
   light becomes cool (it would be brown), and a fine grain hides the steps of 8 bits. Text is drawn after it. */
const FILM = `
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
vec3 clean(vec3 c) {
  vec3 q = pow(max(mat3(.4122214708, .2119034982, .0883024619, .5363325363, .6806995451, .2817188376, .0514459929, .1073969566, .6299787005) * c, 0.), vec3(1. / 3.));
  float L = dot(q, vec3(.2104542553, .7936177850, -.0040720468)); vec2 h = vec2(dot(q, vec3(1.9779984951, -2.4285922050, .4505937099)), dot(q, vec3(.0259040371, .7827717662, -.8086757660)));
  float C = length(h); if (C < 1e-4) return c;
  float night = 1. - smoothstep(.32, .50, L);
  if (h.x > 0. || h.y > 0. || L > .58) {      // nothing of this changes a dark blue
  h = mix(h, vec2(-.23, -.97) * min(C, .036) * night, .94 * smoothstep(.02, .17, h.x / C) * smoothstep(.10, .28, -h.y / C));
  float C2 = max(length(h), 1e-5); h.x = mix(h.x, min(h.x, -.32 * C2), smoothstep(.55, .85, -h.y / C2) * smoothstep(.58, .78, L));
  float turn = h.y / C2, brown = smoothstep(.55, .68, turn) * smoothstep(-.52, -.36, h.x / C2) * (1. - smoothstep(.55, .66, L));
  h = mix(h, vec2(-.05, -.22) * min(C2, .10), brown);
  float side = h.x / C2, olive = step(0., h.y) * smoothstep(.34, .46, -side) * (1. - smoothstep(.80, .87, -side)) * (1. - smoothstep(.50, .64, L)), ember = step(0., h.x) * smoothstep(.28, .38, turn) * (1. - smoothstep(.58, .68, turn)) * (1. - smoothstep(.40, .56, L));
  h = mix(mix(h, vec2(-.866, .5) * C2, olive), vec2(.97, .24) * C2, ember);
  }
  h = mix(h, vec2(-.0075, -.032), night * (1. - smoothstep(.012, .05, length(h))));
  q = vec3(L) + vec3(.3963377774 * h.x + .2158037573 * h.y, -.1055613458 * h.x - .0638541728 * h.y, -.0894841775 * h.x - 1.2914855480 * h.y);
  return max(mat3(4.0767416621, -1.2684380046, -.0041960863, -3.3077115913, 2.6097574011, -.7034186147, .2309699292, -.3413193965, 1.7076147010) * (q * q * q), 0.);
}
vec3 film(vec3 c) {
  float hi = max(max(c.r, c.g), c.b), k = .80, s = hi < k ? hi : k + (1. - k) * (1. - exp(-(hi - k) / (1. - k)));
  c *= s / max(hi, 1e-4); c = mix(c, vec3(1.), .35 * smoothstep(1.2, 4., hi));
  return srgb(clean(c)) + (grain(gl_FragCoord.xy) - .5) / 220.;
}
// The outer rim (in CSS pixels) fades into the colour of the page, so that the picture has no visible frame. screen: the result of film(), page: G.c.page
vec3 intoPage(vec3 screen, vec2 uv, vec2 size, vec3 page, float rim) { vec2 q = min(uv, 1. - uv) * size; return mix(srgb(page), screen, smoothstep(0., rim, q.x) * smoothstep(0., rim, q.y)); }`;
/* Noise without textures. hash and value noise are cheap, fbm has five octaves. */
const NOISE = `
float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(hash1(i), hash1(i + vec2(1, 0)), u.x), mix(hash1(i + vec2(0, 1)), hash1(i + 1.), u.x), u.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }`;
/* The same noise() and fbm() for shaders that ask for them many times in each picture: the values of hash1 come from a table (uDice: dice()), and the chip mixes the four neighbours while it reads. Not
   for heights that are turned into slopes later, because the chip mixes in 256 steps */
const DICE = NOISE.replace(/float noise\(vec2 p\) \{.*\n/, "uniform sampler2D uDice; float noise(vec2 p) { vec2 i = floor(p), f = p - i; return textureLod(uDice, (i + f * f * f * (f * (f * 6. - 15.) + 10.) + .5) / 1024. + .5, 0.).r; }\n");
const dice = () => { let t = targets.get("dice"); if (!t) { t = target("dice", 1024, 1024, { format: "R16F", wrap: true }); into(t); use(program("dice", FULL_VS, `${HEAD}${NOISE}out vec4 o; void main() { o = vec4(hash1(floor(gl_FragCoord.xy) - 512.)); }`)); full(); } return t; };

/* ------------------------------------------------------------------ WebGL */
let gl = null, programs = new Map(), targets = new Map(), empty = null, parallel = null, heard = null;
/* program(name, vs, fs): compiled once. Its uniforms are in .u, and a missing one is null, which WebGL ignores.
   The driver compiles many programs side by side, as long as nobody asks for the result. All pages of the browser share one process for the graphics, and with this question it stands still until
   the answer is there. So a program asks when it's used for the first time, and Scene() makes sure that it's finished by then: it learns in advance which programs a scene needs (see rehearse). */
function program(name, vs, fs, { varyings = null } = {}) {
  let p = programs.get(name); if (p && p.early && vs) { if (p.vs !== vs || p.fs !== fs) p = null; else Object.assign(p, { vs, fs, early: false }); }
  if (!p) { if (heard) heard.push([name, vs, fs, varyings]); programs.set(name, (p = heard ? { name, p: {}, u: {}, types: {} } : new Program(name, vs, fs, varyings))); }
  return p;
}
class Program {
  constructor(name, vs, fs, varyings, early = false) {
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    Object.assign(this, { name, vs, fs, early, known: null, p: gl.createProgram(), parts: [make(gl.VERTEX_SHADER, vs), make(gl.FRAGMENT_SHADER, fs)] });
    for (const s of this.parts) gl.attachShader(this.p, s); if (varyings) gl.transformFeedbackVaryings(this.p, varyings, gl.INTERLEAVED_ATTRIBS); gl.linkProgram(this.p);
  }
  get done() { return !!this.known || !parallel || gl.getProgramParameter(this.p, parallel.COMPLETION_STATUS_KHR); }
  get u() { return (this.known || this.ask()).u; }
  get types() { return (this.known || this.ask()).types; }
  ask() {
    const o = this.p, [a, b] = this.parts, u = {}, types = {};
    if (!gl.getProgramParameter(o, gl.LINK_STATUS) && !gl.isContextLost()) {
      for (const [s, src] of [[a, this.vs], [b, this.fs]]) { const log = gl.getShaderInfoLog(s) || ""; const l = /ERROR: \d+:(\d+)/.exec(log); if (log) throw new Error(`${this.name}: ${log.trim()}${l ? ` | ${src.split("\n")[l[1] - 1].trim()}` : ""}`); }
      throw new Error(`${this.name}: ${gl.getProgramInfoLog(o)}`);
    }
    for (let i = 0, n = gl.getProgramParameter(o, gl.ACTIVE_UNIFORMS); i < n; i++) { const q = gl.getActiveUniform(o, i), k = q.name.replace(/\[0\]$/, ""); u[k] = gl.getUniformLocation(o, k); types[k] = q.type; }
    gl.deleteShader(a); gl.deleteShader(b); return (this.known = { u, types });
  }
}
/* use(program, values): numbers, booleans, textures as { tex, kind }, and arrays. The program knows if an array is one vector, a list of vectors or a matrix. */
function use(p, values = {}) {
  const { u, types } = p; let unit = 0; gl.useProgram(p.p);
  for (const [k, v] of Object.entries(values)) {
    const at = u[k]; if (!at) { if (v && v.tex) unit++; continue; }
    if (v.tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(v.kind || gl.TEXTURE_2D, v.tex); gl.uniform1i(at, unit++); continue; }
    const type = types[k];
    if (v.length === undefined) { if (type === gl.INT || type === gl.BOOL) gl.uniform1i(at, v); else gl.uniform1f(at, v); continue; }
    switch (type) {
      case gl.FLOAT: gl.uniform1fv(at, v); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(at, v); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(at, v); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(at, v); break;
      case gl.FLOAT_MAT3: gl.uniformMatrix3fv(at, false, v); break;
      case gl.FLOAT_MAT4: gl.uniformMatrix4fv(at, false, v); break;
      default: gl.uniform1iv(at, v);
    }
  }
  return p;
}
/* target(name, w, h, {…}): a texture to draw into. Asked again with another size, it's made again. count: several pictures at once (.all). depth: "map" makes a depth that shaders can read too (.deep). With count 0 there's only that one, and it's .tex */
function target(name, w, h, { format = "RGBA16F", mips = false, wrap = false, near = false, depth = false, count = 1 } = {}) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); const old = targets.get(name); if (old && old.w === w && old.h === h) return old; if (old) drop(old);
  const all = [], fbo = gl.createFramebuffer(), f = near ? gl.NEAREST : gl.LINEAR, r = wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  for (let i = 0; i < count; i++) {
    const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, gl[Array.isArray(format) ? format[i] : format], w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, r], [gl.TEXTURE_WRAP_T, r]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex, 0); all.push(tex);
  }
  let rb = null, deep = null; if (depth === "map") {
    deep = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, deep); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, r], [gl.TEXTURE_WRAP_T, r]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, deep, 0);
  } else if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
  gl.drawBuffers(count ? all.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear((count ? gl.COLOR_BUFFER_BIT : 0) | (depth ? gl.DEPTH_BUFFER_BIT : 0));
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error(`target ${name}: not complete`);
  const t = { name, w, h, tex: all[0] || deep, all, deep, fbo, rb }; targets.set(name, t); return t;
}
const drop = (t) => { [...t.all, t.deep].forEach((x) => x && gl.deleteTexture(x)); gl.deleteFramebuffer(t.fbo); if (t.rb) gl.deleteRenderbuffer(t.rb); targets.delete(t.name); };
const into = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : G.w, t ? t.h : G.h); };
const full = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
const smaller = (t, i = 0) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.all[i]); gl.generateMipmap(gl.TEXTURE_2D); };
/* Two targets that take turns: read from .a, draw into .b, then swap() */
/* A pass that would get exactly the same values as last time gives the same picture again, so it can be left out: if (!Same.as("land", picture, …values)) { draw it }.
   The values can be numbers, textures, and arrays or objects of them. A new picture (another size, a lost context) is never the same, and other colours start again too */
const Same = {
  kept: new Map(), old: null, now: 0, same: false,
  walk(x) {
    if (x !== null && typeof x === "object" && !(typeof WebGLTexture !== "undefined" && x instanceof WebGLTexture)) {
      if (x.tex) return this.walk(x.tex); const list = Array.isArray(x) || ArrayBuffer.isView(x) ? x : Object.values(x); this.walk(list.length); for (let i = 0; i < list.length; i++) this.walk(list[i]); return;
    }
    if (this.old[this.now] !== x) { this.old[this.now] = x; this.same = false; } this.now++;
  },
  as(name, picture, ...values) {
    let k = this.kept.get(name); this.same = !!k && k.picture === picture; if (!k) this.kept.set(name, (k = { picture, list: [] })); k.picture = picture; this.old = k.list; this.now = 0; this.walk(values);
    if (k.list.length !== this.now) { k.list.length = this.now; this.same = false; } return this.same;
  },
};
function pair(name, w, h, o) { const p = { a: target(`${name}A`, w, h, o), b: target(`${name}B`, w, h, o), swap() { [p.a, p.b] = [p.b, p.a]; } }; return p; }
/* mesh({ aPos: { at: 0, data, size: 3, each: 0 } … }, index): each = 1 is one value for each instance. .set(name, data) replaces the data.
   .side = gl.BACK or gl.FRONT leaves out the triangles that turn this side to us: for closed bodies, where we never see the inside. */
function mesh(parts, index = null) {
  const vao = gl.createVertexArray(), buffers = {}; gl.bindVertexArray(vao);
  for (const [k, { at, data, size, each = 0, dynamic = false }] of Object.entries(parts)) { const b = (buffers[k] = gl.createBuffer()); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(at, each); }
  if (index) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); }
  gl.bindVertexArray(null);
  return { vao, count: index ? index.length : 0, set(k, data) { gl.bindBuffer(gl.ARRAY_BUFFER, buffers[k]); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); }, side: 0,
    draw(mode = gl.TRIANGLES, n = null) { if (this.side) { gl.enable(gl.CULL_FACE); gl.cullFace(this.side); } gl.bindVertexArray(vao); const t = index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT; if (n == null) gl.drawElements(mode, index.length, t, 0); else gl.drawElementsInstanced(mode, index.length, t, 0, n); if (this.side) gl.disable(gl.CULL_FACE); } };
}

/* ------------------------------------------------------------------- text */
/* Letters come from a 2D canvas: once for each text, size and weight, and as sharp as the screen needs them.
     Type.put([{ s, x, y, size, color, align: "center" | "left" | "right", weight, mono, alpha, halo, under }], cover)   on the screen, in CSS pixels, after film()
     Type.get(s, { size, weight, mono, scale })   → { tex, w, h, u0, v0, u1, v1, width }   for own geometry: scale 2 or 3 gives room for a camera
   color is linear, as in G.c. halo: a soft edge in the colour of the page, for letters over a busy ground.
   cover: a picture of the things in front of the letters. The words with under: true are cut away where it isn't clear, so a thing that passes in front of a number hides it */
const Type = {
  size: 2048, room: 256, cells: new Map(), x: 0, y: 0, row: 0, tex: null, ctx: null, sheet: [], fresh: [], top: 0, whole: false, epoch: 0, vao: null, buffer: null,
  start() {
    const c = new OffscreenCanvas(this.size, this.room), n = this.size; this.ctx = c.getContext("2d", { willReadFrequently: true }); this.sheet = [0, 1, 2, 3, 4].map((k) => new Uint8Array((n >> k) ** 2));
    this.cells.clear(); this.x = this.y = this.row = this.top = 0; this.fresh = []; this.whole = false;
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texStorage2D(gl.TEXTURE_2D, 5, gl.R8, n, n);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const a = gl.getExtension("EXT_texture_filter_anisotropic"); if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    this.vao = gl.createVertexArray(); this.buffer = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    [4, 4, 4, 4].forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 64, i * 16); gl.vertexAttribDivisor(i, 1); }); gl.bindVertexArray(null);
  },
  get(s, { size = 16, weight = 600, mono = false, scale = 1 } = {}) {
    const px = Math.round(size * G.dpr * scale), key = `${s}|${px}|${weight}|${mono}`; let c = this.cells.get(key); if (c) return c;
    const x = this.ctx, font = `${weight} ${px}px ${mono ? "'Geist Mono', ui-monospace, monospace" : "Geist, system-ui, sans-serif"}`; x.font = font; const m = x.measureText(s), pad = Math.ceil(px * 0.16) + 2, w = Math.ceil(m.width) + 2 * pad, h = Math.ceil(px * 1.1) + 2 * pad;
    if (this.x + w > this.size) { this.x = 0; this.y += this.row; this.row = 0; }
    if (this.y + h > this.size) { this.wipe(); this.sheet.forEach((q) => q.fill(0)); this.cells.clear(); this.x = this.y = this.row = 0; this.whole = true; this.epoch++; }      // full: it starts again
    if (this.fresh.length && this.y + h - this.top > this.room) this.send();
    if (!this.fresh.length) { this.top = this.y; if (h > this.room) x.canvas.height = this.room = h; }
    const line = this.fresh.at(-1); if (line && line.y === this.y) { line.x1 = this.x + w; line.h = Math.max(line.h, h); } else this.fresh.push({ x0: this.x, x1: this.x + w, y: this.y, h });
    x.font = font; x.fillStyle = "#fff"; x.textBaseline = "alphabetic"; x.fillText(s, this.x + pad, this.y - this.top + pad + px * 0.90);
    c = { x: this.x, y: this.y, u0: this.x / this.size, v0: this.y / this.size, u1: (this.x + w) / this.size, v1: (this.y + h) / this.size, w: w / G.dpr / scale, h: h / G.dpr / scale, width: m.width / G.dpr / scale, base: (pad + px * 0.90) / G.dpr / scale, middle: (pad + px * 0.545) / G.dpr / scale, tex: this.tex };
    this.x += w + 2; this.row = Math.max(this.row, h + 2); this.cells.set(key, c); return c;
  },
  /* After the last get() and before a draw call with its texture. */
  ready() { if (this.fresh.length) this.send(); return this.tex; },
  wipe(x = 0, w = this.size, h = this.room) { this.ctx.clearRect(x, 0, w, h); this.fresh = []; },
  /* The new words wait in a strip, and all of them are read and sent at once. `sheet` has the whole texture in five sizes, each half as wide as the one before, so only the places of the new words
     are made and sent again, and not 2048 x 2048 pixels for one new digit. */
  send() {
    const { size, sheet, fresh, top } = this, last = fresh.at(-1), left = Math.min(...fresh.map((q) => q.x0)), wide = Math.max(...fresh.map((q) => q.x1)) - left, px = this.ctx.getImageData(left, 0, wide, last.y + last.h - top).data;
    for (const q of fresh) for (let y = 0; y < q.h; y++) for (let x = q.x0, i = 4 * ((q.y - top + y) * wide + x - left) + 3, o = (q.y + y) * size + x; x < q.x1; x++, i += 4) sheet[0][o++] = px[i];
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const q of this.whole ? [{ x0: 0, x1: size, y: 0, h: size }] : fresh) {
      let a = q.x0, b = q.x1, c = q.y, d = q.y + q.h;
      for (let k = 0, n = size; k < sheet.length; k++) {
        if (k) { const from = sheet[k - 1], to = sheet[k], m = n; n >>= 1; a >>= 1; c >>= 1; b = Math.min(n, (b + 1) >> 1); d = Math.min(n, (d + 1) >> 1); for (let y = c; y < d; y++) for (let x = a, i = 2 * (y * m + x), o = y * n + x; x < b; x++, i += 2) to[o++] = (from[i] + from[i + 1] + from[i + m] + from[i + m + 1] + 2) >> 2; }
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, n); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, a); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, c); gl.texSubImage2D(gl.TEXTURE_2D, k, a, c, b - a, d - c, gl.RED, gl.UNSIGNED_BYTE, sheet[k]);
      }
    }
    for (const k of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS]) gl.pixelStorei(k, 0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); this.whole = false; this.wipe(left, wide, last.y + last.h - top);
  },
  put(list, cover = null) {
    const D = []; let e, tries = 0; do { e = this.epoch; D.length = 0; for (const t of list) { if ((t.alpha ?? 1) < 0.004 || !t.s) continue; const c = this.get(String(t.s), t), x = t.x - (t.align === "left" ? (c.w - c.width) / 2 : t.align === "right" ? c.w - (c.w - c.width) / 2 : c.w / 2); D.push(x, t.y - c.middle, c.w, c.h, c.u0, c.v0, c.u1, c.v1, ...(t.color || G.c.ink), t.alpha ?? 1, t.halo ?? 0, cover && t.under ? 1 : 0, 0, 0); } } while (e !== this.epoch && ++tries < 3);
    if (!D.length) return; this.ready(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.DYNAMIC_DRAW);
    const p = program("type", `${HEAD}layout(location=0) in vec4 aBox; layout(location=1) in vec4 aUV; layout(location=2) in vec4 aColor; layout(location=3) in vec4 aMore; uniform vec2 uSize; out vec2 vUV, vAt; flat out vec4 vColor; flat out vec2 vMore;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vUV = mix(aUV.xy, aUV.zw, q); vColor = aColor; vMore = aMore.xy; vec2 p = (aBox.xy + aBox.zw * q) / uSize; vAt = vec2(p.x, 1. - p.y); gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`,
    `${HEAD}uniform sampler2D uTex, uCover; uniform vec3 uPage; in vec2 vUV, vAt; flat in vec4 vColor; flat in vec2 vMore; out vec4 o;
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() { float a = texture(uTex, vUV).r, h = vMore.x > 0. ? sat(textureLod(uTex, vUV, 2.).r * .9 + textureLod(uTex, vUV, 3.).r * 1.2) * vMore.x : 0.; float all = a + h * (1. - a); o = vec4((srgb(vColor.rgb) * a + srgb(uPage) * h * (1. - a)), all) * vColor.a; if (vMore.y > 0.) o *= 1. - textureLod(uCover, vAt, 0.).a; if (o.a < .003) discard; }`);
    into(null); use(p, { uTex: { tex: this.tex }, uCover: cover || { tex: this.tex }, uSize: [G.W, G.H], uPage: G.c.page }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, D.length / 16); gl.disable(gl.BLEND);
  },
};

/* ------------------------------------------------------------------ motion */
const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/* A spring for a value or an array: s = spring(3); s.to = 5; s.go(dt) moves it and says whether it still moves. half: seconds to half of the way. */
function spring(x, { half = 0.12, bounce = 0 } = {}) {
  const n = Array.isArray(x), v = n ? x.slice() : [x], s = { v: v.map(() => 0), to: n ? x.slice() : x, half, get x() { return n ? v : v[0]; }, set(y) { (n ? y : [y]).forEach((q, i) => { v[i] = q; s.v[i] = 0; }); s.to = n ? y.slice() : y; },
    go(dt) { const w = 1.678 / s.half, z = 1 - bounce; let still = true; for (let k = 0; k < 2; k++) for (let i = 0; i < v.length; i++) { const T = n ? s.to[i] : s.to, d = v[i] - T, h = dt / 2; const a = -w * w * d - 2 * z * w * s.v[i]; s.v[i] = (s.v[i] + a * h) / (1 + 0.5 * h * h * w * w); v[i] += s.v[i] * h; if (Math.abs(v[i] - T) > 1e-3 * (1 + Math.abs(T)) || Math.abs(s.v[i]) > 1e-2 * (1 + Math.abs(T))) still = false; } if (still) for (let i = 0; i < v.length; i++) { v[i] = n ? s.to[i] : s.to; s.v[i] = 0; } return !still; } };
  return s;
}
/* The same random numbers in each run. */
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* ------------------------------------------------------------ the rehearsal */
/* A context that only listens: everything can be called, and nothing is drawn. */
const deaf = () => {
  const K = self.WebGL2RenderingContext, nothing = () => undefined, say = { checkFramebufferStatus: () => K.FRAMEBUFFER_COMPLETE, getParameter: () => 8, getExtension: () => ({}), getSupportedExtensions: () => [], getInternalformatParameter: () => [4], isContextLost: () => false, getError: () => 0, clientWaitSync: () => K.ALREADY_SIGNALED };
  return new Proxy({}, { get: (_, k) => (typeof K[k] === "number" ? K[k] : k in say ? say[k] : k === "drawingBufferWidth" ? G.w : k === "drawingBufferHeight" ? G.h : !(k in K.prototype) ? undefined : /^(create|fence)/.test(k) ? () => ({}) : nothing) });
};
/* A scene needs ten to forty programs, and nobody has to keep a list of them: a second worker with the same files plays the scene to a deaf context and tells us every program that it was asked
   for. It has a state of its own, so the real scene doesn't notice anything of it. First it plays three pictures, because the real scene waits for their programs. When that one has its first picture on
   the screen, the second worker plays all steps, first with their motion and then at rest, for at most 1.5 seconds. */
async function rehearse(scene, m) {
  const tell = postMessage.bind(self), dt = scene.longest || 0.05;
  const play = (i, instant, seconds) => {
    try { G.step = i; scene.step(i, instant); for (let t = 0; t < seconds; t += dt) { G.frame++; G.now += dt; if (!scene.draw(dt) && t > 2 * dt) break; } } catch { /* a program that we miss here is compiled when it's needed */ }
  };
  self.postMessage = () => {}; self.setTimeout = self.setInterval = self.requestAnimationFrame = () => 0; heard = []; gl = G.gl = deaf(); G.full = () => false; G.sent = G.wake = () => {}; Type.size = 512;
  try { empty = {}; Type.start(); scene.build(); } catch { /* the same */ }
  play(m.step, m.instant, 3 * dt); tell(heard.splice(0)); await new Promise((go) => { onmessage = go; }); const began = performance.now();
  for (let i = 0; i < m.steps && performance.now() - began < 1500; i++) { play(i, false, 5); play(i, true, 1.5); tell(heard.splice(0)); }
  close();
}

/* -------------------------------------------------------------- the machine */
function Scene(scene) {
  let raf = 0, last = 0, seen = false, lost = false, told = false, timer = null, query = null, spent = [], skip = 5, fast = 0, kill = null, max = 1, broken = false;
  const fail = (e) => { broken = true; postMessage({ type: "error", message: String((e && e.message) || e) }); };
  const wake = () => { if (!raf && seen && !lost && !broken && gl) { last = 0; raf = requestAnimationFrame(frame); } };
  G.wake = wake;
  /* The time that the GPU needs decides about G.q. A chip that's far too slow gets less work after four pictures already, and a small difference waits for a good measurement. */
  function measure(ms) {
    if (skip > 0) { skip--; return; } spent.push(ms); const n = spent.length, t = spent.slice().sort((a, b) => a - b)[n >> 1]; if (n < 24 && !(n >= 4 && t > 34) && !(n >= 9 && t > 19)) return; spent = []; G.ms = t;
    if (t > 11.5 && G.q > 0.45) { fast = 0; G.q = Math.max(0.45, G.q * Math.max(0.62, Math.min(0.9, Math.sqrt(10.5 / t)))); if (t > 19) max = G.q * 1.1; skip = 3; scene.size && scene.size(); }
    else if (t < 5 && G.q < Math.min(1, max)) { if (++fast > 4) { fast = 0; G.q = Math.min(1, max, G.q * 1.12); skip = 3; scene.size && scene.size(); } }
    else if (t < 5 && max < 1) { if (++fast > 8) { fast = 0; max = Math.min(1, max * 1.15); } } else fast = 0; // after a slow spell, the limit goes up again bit by bit
  }
  /* Firefox and Safari don't have such a timer. There, a fence after each picture tells us when the GPU is done with it. Firefox needs the fences for another reason too: it takes new pictures from us
     even if the GPU is far behind, and then the whole page shows everything seconds too late. So a new picture has to wait while two are still under way.
     gap: the distance to the picture before. As long as the pictures come as fast as the screen shows them, there's no need for less work. 5: Firefox tells us a little late that a picture is done */
  const away = []; let look = 0, free = 0; // the pictures that aren't done yet, and when the GPU was done with the last one
  function landed() {
    look = 0; if (lost) return; const now = performance.now(); let n = 0, from = 0, gap = 0;
    while (away.length && (gl.clientWaitSync(away[0].sync, gl.SYNC_FLUSH_COMMANDS_BIT, 0) !== gl.TIMEOUT_EXPIRED || now - away[0].at > 2000)) { const p = away.shift(); gl.deleteSync(p.sync); if (!n++) from = Math.max(p.at + 5, free); gap = p.gap; if (p.first) requestAnimationFrame(() => postMessage({ type: "ready" })); }
    if (n) free = now; if (away.length) look = setTimeout(landed, 2); const q = G.q; if (gap) measure(Math.min(gap, Math.max(0, now - from) / n)); if (G.q !== q) wake(); // a scene at rest shows its picture in the new resolution
  }
  G.full = () => !timer && away.length > 1;
  G.sent = (gap = 0, first = false) => { const sync = timer ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!sync) return; gl.flush(); away.push({ sync, at: performance.now(), gap, first }); if (!look) look = setTimeout(landed, 2); };
  function frame(ms) {
    raf = 0; if (!seen || lost || broken) return; if (G.full()) { raf = requestAnimationFrame(frame); return; }
    const gap = last ? (ms - last) * 0.62 : 0, dt = last ? Math.min(scene.longest || 0.05, (G.speed * (ms - last)) / 1000) : 1 / 60; last = ms; G.now += dt; G.frame++;
    if (query && gl.getQueryParameter(query.q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) measure(gl.getQueryParameter(query.q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(query.q); query = null; }
    let mine = false, on = false; if (timer && !query && (G.frame % 3 === 0 || spent.length < 9)) { query = { q: gl.createQuery() }; gl.beginQuery(timer.TIME_ELAPSED_EXT, query.q); mine = true; }
    try { on = scene.draw(dt); } catch (e) { fail(e); }
    if (mine) gl.endQuery(timer.TIME_ELAPSED_EXT);
    G.sent(gap, !told); if (!told) { told = true; if (twin) twin.postMessage("more"); if (timer) requestAnimationFrame(() => postMessage({ type: "ready" })); } // one picture later, because only then the first one is on the screen
    if (on) raf = requestAnimationFrame(frame); else last = 0;
  }
  /* All programs of the scene, from the second worker: [name, vs, fs, varyings]. If there's no answer, the programs are compiled one after the other, when the scene asks for them. */
  let list = [], twin = null;
  const make = (some) => { for (const [name, vs, fs, varyings] of some) if (!programs.has(name)) programs.set(name, new Program(name, vs, fs, varyings, true)); };
  const learn = (m, instant) => new Promise((done) => {
    const end = () => { clearTimeout(late); done(); }, late = setTimeout(end, 5000);
    try { twin = new Worker(self.location.href); } catch { end(); return; }
    twin.onerror = (e) => { e.preventDefault(); twin = null; end(); };
    twin.onmessage = ({ data }) => { list.push(...data); if (!broken && !gl.isContextLost()) make(data); end(); };
    twin.postMessage({ type: "rehearse", w: m.w, h: m.h, dpr: m.dpr, theme: m.theme, lang: G.lang, calm: G.calm, step: G.step, steps: m.steps || 0, instant });
  });
  /* The start, also after a lost context: first all programs, and then the scene. The waiting doesn't block anything. Until the end, the scene counts as lost, so no message reaches it. */
  let round = 0;
  async function open(instant, m) {
    const mine = ++round; lost = true; begin(); if (parallel && m && self.Worker && self.WebGL2RenderingContext) await learn(m, instant); if (mine !== round || gl.isContextLost()) return;
    if (parallel) { make(list); for (const p of programs.values()) while (!p.done && !gl.isContextLost()) await new Promise((r) => setTimeout(r, 10)); } if (mine !== round || gl.isContextLost()) return;      // lost again: the next one begins when it's back
    empty = gl.createVertexArray(); Type.start(); scene.build(); scene.step(G.step, instant); lost = told = false;
  }
  function begin() {
    gl = G.gl = G.canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false }); if (!gl) throw new Error("no WebGL 2");
    for (const e of ["EXT_color_buffer_float", "EXT_color_buffer_half_float", "OES_texture_float_linear", "EXT_float_blend"]) gl.getExtension(e);
    timer = gl.getExtension("EXT_disjoint_timer_query_webgl2"); kill = gl.getExtension("WEBGL_lose_context"); programs.clear(); targets.clear(); Same.kept.clear(); query = null; clearTimeout(look); away.length = look = free = 0; parallel = gl.getExtension("KHR_parallel_shader_compile");
  }
  const sized = (m) => { G.W = m.w; G.H = m.h; G.dpr = m.dpr; G.w = Math.round(m.w * m.dpr); G.h = Math.round(m.h * m.dpr); G.canvas.width = G.w; G.canvas.height = G.h; }, themed = (t) => { G.dark = t !== "light"; G.c = COLOURS[G.dark ? "dark" : "light"]; Same.kept.clear(); };
  let ready = null;
  onmessage = async ({ data: m }) => {
    try {
      if (m.type === "rehearse") { G.canvas = {}; G.calm = m.calm; G.lang = m.lang; G.step = m.step; sized(m); themed(m.theme); if (scene.load) await scene.load(); await rehearse(scene, m); return; }
      if (m.type === "init") {
        G.canvas = m.canvas; G.calm = !!m.calm; G.lang = m.lang === "fi" ? "fi" : "en"; sized(m); themed(m.theme); G.step = m.step || 0;
        ready = (async () => { await Promise.all((m.fonts || []).map(async (f) => { try { const q = new FontFace(f.family, `url(${f.url})`, { weight: "100 900" }); await q.load(); self.fonts.add(q); } catch { /* the letters of the system */ } })); if (scene.load) await scene.load(); await open(G.calm || !m.begin, m); })();
        G.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; postMessage({ type: "lost" }); });
        G.canvas.addEventListener("webglcontextrestored", () => { ready = open(true).then(wake, fail); });
        await ready; wake(); return;
      }
      await ready; if (broken) return;
      if (m.type === "visible") { seen = m.on; if (seen) wake(); }
      else if (m.type === "step") { G.step = m.index; if (!lost) scene.step(m.index, m.instant || G.calm); wake(); }
      else if (m.type === "size") { sized(m); if (!lost && scene.size) scene.size(); wake(); }
      else if (m.type === "theme") { themed(m.theme); if (!lost && scene.theme) scene.theme(); wake(); }
      else if (m.type === "calm") { G.calm = m.on; wake(); }
      else if (m.type === "speed") G.speed = Math.min(4, Math.max(0.25, +m.k || 1)); // 0.5: the scene moves half as fast
      else if (m.type === "pointer") { Object.assign(G.pointer, m.p); if (!lost && told && scene.pointer) scene.pointer(m.p); wake(); }      // told: many scenes only know where their things are when they've drawn them once
      else if (m.type === "lose") { kill.loseContext(); setTimeout(() => kill.restoreContext(), 400); }
      else if (m.type === "ask") postMessage({ type: "told", w: G.W, h: G.H, q: G.q, ms: G.ms || 0, frame: G.frame, moving: !!raf });
      else if (m.type === "free") { scene.free && scene.free(); cancelAnimationFrame(raf); kill && kill.loseContext(); close(); }
    } catch (e) { fail(e); }
  };
}
