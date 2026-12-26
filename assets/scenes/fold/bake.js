/* Things that are made once, at the start: the inside of the paper, the digits, and the brush stroke for the marks. */
"use strict";

/* ------------------------------------------------------------------ the digits */
/* Each number is stored as the distance to its outline, so it stays sharp at every size. EM: pixels for one letter height, BOX: the room for one number. */
const EM = 210, BOX = [320, 232];
function digitFields() {
  const w = BOX[0] * 4, h = BOX[1] * 4, x = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
  x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.font = `600 ${EM}px Geist, system-ui, sans-serif`; x.fontKerning = "normal";
  NUMBERS.forEach((n, i) => x.fillText(String(n), ((i % 4) + 0.5) * BOX[0], (Math.floor(i / 4) + 0.5) * BOX[1] + EM * 0.355));
  /* The exact distance transform of Felzenszwalb and Huttenlocher, once for the inside and once for the outside. The grey pixels at the edge give parts of a pixel. */
  const A = x.getImageData(0, 0, w, h).data, N = w * h, out = new Float64Array(N), inn = new Float64Array(N), FAR = 1e12;
  for (let i = 0; i < N; i++) { const a = A[4 * i + 3] / 255; out[i] = a >= 1 ? 0 : a <= 0 ? FAR : Math.max(0, 0.5 - a) ** 2; inn[i] = a <= 0 ? 0 : a >= 1 ? FAR : Math.max(0, a - 0.5) ** 2; }
  const n = Math.max(w, h), f = new Float64Array(n), z = new Float64Array(n + 1), v = new Int32Array(n);
  const line = (g, at, step, m) => {
    for (let q = 0; q < m; q++) f[q] = g[at + q * step];
    let k = 0; v[0] = 0; z[0] = -FAR; z[1] = FAR;
    for (let q = 1; q < m; q++) { let s; do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = FAR; }
    for (let q = 0, i = 0; q < m; q++) { while (z[i + 1] < q) i++; const r = v[i]; g[at + q * step] = f[r] + (q - r) * (q - r); }
  };
  for (const g of [out, inn]) { for (let i = 0; i < w; i++) line(g, i, w, h); for (let i = 0; i < h; i++) line(g, i * w, 1, w); }
  const D = new Float32Array(N); for (let i = 0; i < N; i++) D[i] = (Math.sqrt(inn[i]) - Math.sqrt(out[i])) / EM;
  return { w, h, D };
}

/* ------------------------------------------------------------------- the paper */
/* A sheet is a felt of fibres that dried on a sieve. So we do the same: thousands of short fibres and some hundred long ones, like in Japanese lantern paper, fall on
   each other. Where more of them lie, the paper is thicker and less light goes through. The tile is 4 x 2 cells large and repeats without a seam.
   Result: x how thick it is (0.5 is the mean), y and z how the surface tilts, w the long fibres alone. */
const TILE = [4, 2];
function bakePulp() {
  const W = 2048, H = 1024, raw = target("fibres", W, H, { format: "RGBA16F", wrap: true, mips: true }), t = target("pulp", W, H, { format: "RGBA8", mips: true, wrap: true });
  into(raw); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  const STEPS = 12, p = use(program("fibre", `${HEAD}${NOISE}
uniform float uLong; uniform vec2 uCopy; out float vSide; flat out vec2 vHeavy; out float vEnd;
void main() {
  vec2 id = vec2(float(gl_InstanceID), uLong * 77.), h = hash2(id + 3.7), k = hash2(id + 9.1), m = hash2(id + 21.3), r = hash2(id + 40.9);
  float len = uLong > .5 ? mix(.30, 1.50, k.x * k.x) : mix(.05, .28, k.x * k.x), wide = uLong > .5 ? mix(.0032, .0075, m.y * m.y) : mix(.0012, .0030, m.y), t = float(gl_VertexID >> 1) / ${STEPS}., side = float(gl_VertexID & 1) * 2. - 1.;
  float a = r.y * 6.2832, bend = (k.y - .5) * (uLong > .5 ? 1.5 : 2.2), wave = uLong > .5 ? .16 : .12; vec2 q = vec2(0), at = h * vec2(${TILE}.);
  float b = a; for (int i = 0; i < ${STEPS}; i++) { float u = (float(i) + .5) / ${STEPS}.; b = a + bend * (u - .5) + sin(u * 7. + m.x * 6.) * wave; if (u > t) break; q += vec2(cos(b), sin(b)) * len / ${STEPS}.; }
  q -= vec2(cos(a), sin(a)) * len * .5; q += at + vec2(-sin(b), cos(b)) * wide * side;
  /* a fibre at the border of the tile also comes in at the opposite one */
  q += uCopy * vec2(${TILE}.) * (1. - 2. * step(vec2(${TILE}.) * .5, at));
  vSide = side; vEnd = min(t, 1. - t); vHeavy = uLong > .5 ? vec2(0., mix(.35, 1., r.x)) : vec2(mix(.35, 1., m.x), 0.); gl_Position = vec4(q / vec2(${TILE}.) * 2. - 1., 0., 1.);
}`, `${HEAD}in float vSide; flat in vec2 vHeavy; in float vEnd; out vec4 o; void main() { float c = sqrt(max(0., 1. - vSide * vSide)) * smoothstep(0., .12, vEnd); o = vec4(vHeavy * c, 0., 1.); }`));
  gl.bindVertexArray(empty);
  for (const [long, n] of [[0, 30000], [1, 460]]) for (const X of [0, 1]) for (const Y of [0, 1]) { gl.uniform1f(p.u.uLong, long); gl.uniform2f(p.u.uCopy, X, Y); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * STEPS + 2, n); }
  gl.disable(gl.BLEND); smaller(raw); into(t);
  use(program("pulp", FULL_VS, `${HEAD}${NOISE}uniform sampler2D uRaw; in vec2 vUV; out vec4 o; const vec2 PX = 1. / vec2(${W}., ${H}.);
vec2 at(vec2 d) { return texture(uRaw, vUV + d * PX).rg; }
float cloud(vec2 p, vec2 n) { p *= n; vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f); return mix(mix(hash1(mod(i, n)), hash1(mod(i + vec2(1, 0), n)), u.x), mix(hash1(mod(i + vec2(0, 1), n)), hash1(mod(i + 1., n)), u.x), u.y); } // repeats after n fields
void main() {
  float mean = textureLod(uRaw, vec2(.5), 12.).r; vec2 c = at(vec2(0)); vec2 x = at(vec2(1, 0)) - at(vec2(-1, 0)), y = at(vec2(0, 1)) - at(vec2(0, -1));
  /* the pulp also flows together in soft clouds before it dries */
  float w = cloud(vUV, vec2(10, 5)) * .42 + cloud(vUV + .37, vec2(24, 12)) * .33 + cloud(vUV + .71, vec2(56, 28)) * .25 - .5, felt = (c.r - mean) / mean;
  o = vec4(sat(.5 + felt * .085 + w * .66 + c.g * .13), sat(.5 - (x.r / mean * .11 + x.g * .26)), sat(.5 - (y.r / mean * .11 + y.g * .26)), sat(c.g * .6));
}`), { uRaw: raw }); full(); smaller(t); drop(raw); return t;
}

/* ------------------------------------------------------------------- the brush */
/* The mark is one stroke with a round brush. Each hair of the brush draws its own line and has its own amount of ink, so the stroke gets streaks where the ink runs out.
   Result: x how much ink lies there, y when the brush came by (0 to 1). */
function bakeBrush() {
  const N = 512, raw = target("hairs", N, N, { format: "RGBA16F" }), t = target("brush", N, N, { format: "RGBA8", mips: true }), HAIRS = 110, STEPS = 110;
  into(raw); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  use(program("hair", `${HEAD}${NOISE}out float vSide, vT; flat out vec4 vHair;
/* The way of the brush: once around the number, a little like a spiral, so that the end doesn't meet the start. */
vec3 way(float t) { float a = 1.95 - t * 6.05, r = .408 + .009 * sin(a * 2. + .6) - .012 * t; return vec3(vec2(cos(a) * r, sin(a) * r * .985), a); }
void main() {
  float id = float(gl_InstanceID), t = float(gl_VertexID >> 1) / ${STEPS}., side = float(gl_VertexID & 1) * 2. - 1.; vec2 h = hash2(vec2(id, 2.3)), k = hash2(vec2(id, 7.9));
  float u = (id + .5) / ${HAIRS}. * 2. - 1.; u += (h.x - .5) * .05; vec3 w = way(t); vec2 n = vec2(cos(w.z), sin(w.z));
  float press = .037 * smoothstep(-.06, .10, t) * mix(1., .52, smoothstep(.25, 1., t)) * (1. + .10 * sin(t * 9.)), wide = mix(.0010, .0030, h.y) * (1. + .5 * sin(t * 23. + id));
  vec2 p = w.xy + n * (u * press + (noise(vec2(t * 5., id * .37)) - .5) * .008 + side * wide); vSide = side; vT = t; vHair = vec4(k, u, id + .5 * h.x); gl_Position = vec4(p * 1.92, 0., 1.);
}`, `${HEAD}${NOISE}in float vSide, vT; flat in vec4 vHair; out vec4 o;
void main() {
  float start = vHair.x * .025 + vHair.z * vHair.z * .02, stop = 1. - vHair.y * vHair.y * .16 - vHair.z * vHair.z * .03, on = smoothstep(start, start + .012, vT) * (1. - smoothstep(stop - .05, stop, vT));
  float dry = smoothstep(.30, 1., vT), ink = mix(1., smoothstep(.36, .62, noise(vec2(vT * 13., vHair.w * 1.7)) + (vHair.x - .5) * .5 + .12), dry); o = vec4(on * ink * mix(.25, 1.55, vHair.x * vHair.x) * (1. - vSide * vSide) * vec3(1., vT, 1.), 1.);
}`)); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * STEPS + 2, HAIRS); gl.disable(gl.BLEND);
  into(t); use(program("brush", FULL_VS, `${HEAD}uniform sampler2D uRaw; in vec2 vUV; out vec4 o; void main() {
  vec3 c = texture(uRaw, vUV).rgb; float when = c.y / max(c.z, 1e-4);
  /* where no hair came by, the time of the next ink counts, so that the colour can spread there later */
  if (c.z < .02) { float s = 0., g = 0.; for (int i = 0; i < 16; i++) { float a = float(i) * .3927; for (int k = 1; k < 5; k++) { vec3 q = texture(uRaw, vUV + vec2(cos(a), sin(a)) * float(k) * .014).rgb; float m = q.z / float(k * k); s += m; g += m * q.y / max(q.z, 1e-4); } } when = s > 0. ? g / s : 1.; }
  o = vec4(1. - exp(-c.x * .50), when, 0., 1.); }`), { uRaw: raw }); full(); smaller(t); drop(raw); return t;
}
