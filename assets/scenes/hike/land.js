/* The mountain. It never changes, so all of it is worked out once: a map of heights, and from that a map with the slope, the shadow of the moon and the light of the sky.
   The crest runs along y = 0, and at x = DX · k it has exactly the altitude of stop k. */
"use strict";
const LAND = { x0: -5, x1: 21, y0: -10, y1: 4, w: 1664, h: 896 };
const LAND_SET = { uLand: [LAND.x0, LAND.y0, LAND.x1, LAND.y1] }, MOON = V.unit([-0.80, -0.24, 0.47]);
/* The height at a place in the world, between four values of the map */
const HEIGHT = `uniform highp sampler2D uHigh; uniform vec4 uLand;
float high(vec2 p) { vec2 s = vec2(textureSize(uHigh, 0)), q = clamp((p - uLand.xy) / (uLand.zw - uLand.xy) * s - .5, vec2(0.), s - 1.001), f = fract(q); ivec2 i = ivec2(q); return mix(mix(texelFetch(uHigh, i, 0).r, texelFetch(uHigh, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uHigh, i + ivec2(0, 1), 0).r, texelFetch(uHigh, i + ivec2(1, 1), 0).r, f.x), f.y); }`;
const HEIGHT_FS = `${HEAD}${NOISE}uniform vec4 uLand; uniform float uAlt[9]; in vec2 vUV; out vec4 o;
float crest(float x) {
  if (x < 0.) return .30 * x + (noise(vec2(x * 1.7, 4.)) - .5) * .5 * min(1., -x) - .05 * x * x;
  if (x > ${(8 * DX).toFixed(1)}) { float d = x - ${(8 * DX).toFixed(1)}; return uAlt[8] * ${HZ} - .62 * d - .12 * d * d + (noise(vec2(x * 1.9, 9.)) - .5) * .7 * min(1., d); }
  float k = x / ${DX.toFixed(1)}; int i = int(min(floor(k), 7.)); float f = k - float(i), room = 4. * f * (1. - f);
  return mix(uAlt[i], uAlt[i + 1], f) * ${HZ} + room * ((noise(vec2(x * 2.4, 7.)) - .5) * .060 + (noise(vec2(x * 7., 3.)) - .5) * .034);
}
/* The big shape: steep near the crest and flatter below, with ribs that grow on the way down */
float shape(vec2 p) {
  float d = abs(p.y), side = step(0., p.y), bend = (noise(vec2(p.x * .5, d * .35 + side * 9.)) - .5) * 1.6 * smoothstep(0., 3., d), x = p.x + bend;
  float rib = 1. - abs(2. * noise(vec2(x * .62 + side * 31., d * .10 + 2.)) - 1.), rib2 = 1. - abs(2. * noise(vec2(x * 1.55 + side * 17., d * .22 + 8.)) - 1.);
  float fall = (1.02 + .35 * (noise(vec2(p.x * .4, 21. + side)) - .5)) * d + .34 * (1. - exp(-d * 2.2)) - .036 * d * d;
  return mix(crest(p.x), crest(p.x + bend * .7), smoothstep(0., 2., d)) - fall + (rib * rib - .42) * .60 * d * exp(-d * .10) + (rib2 * rib2 - .42) * .22 * min(d, 2.5);
}
/* Channels that run down the slope: stripes across the direction of the steepest way, in many small cells */
vec3 channel(vec2 p, vec2 across) {
  vec2 cell = floor(p), f = fract(p); vec3 sum = vec3(0.); float all = 0.;
  for (int i = -2; i <= 1; i++) for (int j = -2; j <= 1; j++) { vec2 e = vec2(i, j), q = f + e - hash2(cell - e) * .5; float w = exp(-dot(q, q) * 2.), a = dot(q, across) * 6.2831853; all += w; sum += w * vec3(cos(a), -sin(a) * across); }
  return sum / all;
}
void main() {
  vec2 p = mix(uLand.xy, uLand.zw, vUV); float e = .05, z = shape(p), d = abs(p.y); vec2 g = vec2(shape(p + vec2(e, 0.)) - shape(p - vec2(e, 0.)), shape(p + vec2(0., e)) - shape(p - vec2(0., e))) / (2. * e);
  vec2 across = vec2(g.y, -g.x) * min(1., 1.05 / max(length(g), .01)); vec3 c = vec3(0.); float a = .34, f = 1.05, low = smoothstep(2., 6., d);
  for (int i = 0; i < 6; i++) { c += channel(p * f + float(i) * 7.3, across + vec2(c.z, -c.y) * .75) * a * vec3(1., f, f); a *= mix(.45, .27, low); f *= 2.03; }
  float free = smoothstep(.02, 1.3, d); z += (c.x - .10) * free * mix(.85, .55, low) + (fbm(p * 2.2) - .5) * .30 * free; o = vec4(z, 0., 0., 1.);
}`;
const SLOPE_FS = `${HEAD}${HEIGHT}uniform vec3 uMoonDir; in vec2 vUV; out vec4 o;
void main() {
  vec2 p = mix(uLand.xy, uLand.zw, vUV), e = (uLand.zw - uLand.xy) / vec2(textureSize(uHigh, 0)); float z = high(p); vec2 g = vec2(high(p + vec2(e.x, 0.)) - high(p - vec2(e.x, 0.)), high(p + vec2(0., e.y)) - high(p - vec2(0., e.y))) / (2. * e);
  float sun = 1., t = .03; for (int i = 0; i < 56; i++) { vec3 q = vec3(p, z + .012) + uMoonDir * t; if (q.z > 8.) break; sun = min(sun, .5 + (q.z - high(q.xy)) / (t * .10 + .010) * .5); t += .02 + t * .085; }
  float open = 0.; for (int i = 0; i < 12; i++) { float a = float(i) * .5236 + .2; vec2 d = vec2(cos(a), sin(a)); float up = 0.; for (int k = 0; k < 6; k++) { float r = .05 * pow(1.9, float(k)); up = max(up, (high(p + d * r) - z) / r); } open += 1. - up / sqrt(1. + up * up); }
  o = vec4(g, clamp(sun, 0., 1.), open / 12.);
}`;
/* The ground for the mesh: its cells are wider than the finest gullies, so it takes a mean of the heights. On the crest it stays exact. */
const GROUND_FS = `${HEAD}${HEIGHT}in vec2 vUV; out vec4 o;
void main() { vec2 p = mix(uLand.xy, uLand.zw, vUV); float sum = 0., all = 0.; for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) { vec2 e = vec2(x, y); float w = exp(-dot(e, e) * .22); sum += w * high(p + e * .016); all += w; } o = vec4(mix(high(p), sum / all, smoothstep(.03, .40, abs(p.y))), 0., 0., 1.); }`;
/* Soft round clouds that repeat after 8 cells, for the top of the fog */
const PUFF_FS = `${HEAD}${NOISE}in vec2 vUV; out vec4 o;
float puff(vec2 p, float n) { vec2 i = floor(p), f = fract(p); float d = 9.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 c = vec2(x, y), q = c + hash2(mod(i + c, n) + n * 3.) * .9 - f; d = min(d, dot(q, q)); } return 1. - sat(d * 1.15); }
void main() { vec2 p = vUV * 8.; float a = puff(p, 8.), b = puff(p * 2. + 3., 16.), c = puff(p * 5. + 1., 40.), d = puff(p * 11., 88.); o = vec4(a * .58 + b * .27 + c * .11 + d * .04, a, b, c); }`;
function bake() {
  const high = target("high", LAND.w, LAND.h, { format: "R32F", near: true }); into(high); use(program("height", FULL_VS, HEIGHT_FS), LAND_SET); gl.uniform1fv(program("height").u.uAlt, new Float32Array(SUMS)); full();
  const slope = target("slope", LAND.w, LAND.h, { mips: true }); into(slope); use(program("slope", FULL_VS, SLOPE_FS), { ...LAND_SET, uHigh: high, uMoonDir: MOON }); full(); smaller(slope);
  const ground = target("ground", LAND.w / 2, LAND.h / 2, { format: "R32F", near: true }); into(ground); use(program("ground", FULL_VS, GROUND_FS), { ...LAND_SET, uHigh: high }); full();
  /* The same heights for the line that measures */
  const w = LAND.w / 2, h = LAND.h / 2, all = new Float32Array(4 * w * h), down = new Float32Array(w * h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, all); for (let i = 0; i < w * h; i++) down[i] = all[4 * i];
  const puff = target("puff", 512, 512, { mips: true, wrap: true }); into(puff); use(program("puff", FULL_VS, PUFF_FS)); full(); smaller(puff);
  /* The fog asks for the first of these four values ninety times for each pixel, and alone it's read faster */
  const heap = target("heap", 512, 512, { format: "R16F", mips: true, wrap: true }); into(heap); use(program("heap", FULL_VS, `${HEAD}uniform sampler2D uTex; out vec4 o; void main() { o = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); }`), { uTex: puff }); full(); smaller(heap);
  /* The mean height of the clouds, so that the fog lies exactly at its altitude */
  const dot1 = target("mean", 1, 1), px = new Float32Array(4); into(dot1); use(program("mean", FULL_VS, `${HEAD}uniform sampler2D uTex; out vec4 o; void main() { o = textureLod(uTex, vec2(.5), 20.); }`), { uTex: puff }); full(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px); return { high, ground, slope, puff, heap, down, mean: px[0] };
}
const heightAt = (down, x, y) => { const w = LAND.w / 2, h = LAND.h / 2, u = Math.min(w - 1.001, Math.max(0, ((x - LAND.x0) / (LAND.x1 - LAND.x0)) * w - 0.5)), v = Math.min(h - 1.001, Math.max(0, ((y - LAND.y0) / (LAND.y1 - LAND.y0)) * h - 0.5)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, at = (a, b) => down[(j + b) * w + i + a]; return (at(0, 0) * (1 - f) + at(1, 0) * f) * (1 - g) + (at(0, 1) * (1 - f) + at(1, 1) * f) * g; };
/* The rock that the camera sees straight below the crest at x0. The answer is a function: the first place on the way down that has the height z */
function below(down, eye, x0) {
  const n = 260, P = []; for (let i = 0; i <= n; i++) { const y = -9.6 * (i / n) ** 1.4, x = eye[0] + (x0 - eye[0]) * (1 - y / eye[1]); P.push([x, y, heightAt(down, x, y)]); }
  return (z) => { for (let i = 1; i <= n; i++) if (P[i][2] <= z) { const a = P[i - 1], b = P[i], f = Math.min(1, Math.max(0, (a[2] - z) / (a[2] - b[2] || 1))); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, z]; } return [P[n][0], P[n][1], z]; };
}
