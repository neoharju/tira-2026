/* The land is made once, at the start, as two large pictures seen from straight above:
     land    the light of the moon and the sky on snow and rock, and in the last channel the height
     shore   how far it is to the next shore (below 0: on a lake), and how much rock there is
   It's a land that ice and water have worked on for a long time: flat hills with sharp crests, valleys with a smooth floor, and the lakes in the deepest places.
   Snow lies everywhere, only the wind keeps the crests and the steep sides free. The moon is low, so every hill has a bright side and a long shadow. */
"use strict";
const LAND = [-9.6, -4.5, 20.2, 9.5], LAND_SIZE = [3072, 1445], MOON = V.unit([-0.62, 0.68, 0.42]), LOW_MOON = V.unit([-0.62, 0.68, 0.44]);
const LAKE_GLSL = `
uniform vec4 uLakes[18];
/* The distance to the shore of the next lake, below 0 on the water */
float shoreOf(vec2 p) {
  float best = 1e3; for (int i = 0; i < 6; i++) { vec4 l = uLakes[3 * i], a = uLakes[3 * i + 1], b = uLakes[3 * i + 2]; vec2 q = p - l.xy; float r = length(q), w = atan(q.y, q.x), R = 1., D = 0.; for (int j = 0; j < 4; j++) { float n = float(j + 2); R += a[j] * cos(n * w - b[j]); D -= n * a[j] * sin(n * w - b[j]); } R *= l.z; D *= l.z; best = min(best, (r - R) / sqrt(1. + D * D / max(R * R, 1e-3))); } return best;
}`;
const ON_LAND = `const vec4 LAND = vec4(${LAND.map((v) => v.toFixed(2)).join(", ")}); vec2 landAt(vec2 p) { return (p - LAND.xy) / LAND.zw; }
`;
/* How far it is to the next route. The birds follow the valleys, so the hills keep away from their ways */
const ROAD_FS = `${HEAD}${ON_LAND}in vec2 vUV; out vec4 o; uniform sampler2D uWays;
void main() {
  vec2 p = LAND.xy + vUV * LAND.zw; float best = 9.; for (int i = 0; i < 10; i++) { vec4 a = texelFetch(uWays, ivec2(0, i), 0), b = texelFetch(uWays, ivec2(1, i), 0); vec2 last = a.xy; for (int k = 1; k <= 14; k++) { float s = float(k) / 14., q = 1. - s; vec2 c = a.xy * q * q * q + a.zw * 3. * q * q * s + b.xy * 3. * q * s * s + b.zw * s * s * s, e = c - last, f = p - last; best = min(best, length(f - e * sat(dot(f, e) / dot(e, e)))); last = c; } } o = vec4(best);
}`;
const RELIEF_FS = `${HEAD}${NOISE}${LAKE_GLSL}${ON_LAND}in vec2 vUV; out vec4 o; uniform sampler2D uRoad;
vec3 noised(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.), v = 30. * f * f * (f * (f - 2.) + 1.); float a = hash1(i), b = hash1(i + vec2(1, 0)), c = hash1(i + vec2(0, 1)), d = hash1(i + 1.), k = a - b - c + d; return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, v * (vec2(b - a, c - a) + k * u.yx)); }
/* Each finer layer is weaker where the ground is steep already. That's how water shapes a land: sharp crests, and smooth valleys */
float worn(vec2 p, int n) { float h = 0., a = 1.; vec2 s = vec2(0.); for (int i = 0; i < n; i++) { vec3 q = noised(p); s += q.yz; h += a * q.x / (1. + dot(s, s)); a *= .5; p = mat2(1.6, -1.2, 1.2, 1.6) * p; } return h; }
void main() {
  vec2 p = LAND.xy + vUV * LAND.zw, q = mat2(.87, .50, -.50, .87) * p, w = vec2(fbm(q * .5 + 4.), fbm(q * .5 + 23.)) - .5;
  float d = shoreOf(p) + (fbm(p * 2.3 + 7.) - .5) * .20 + (noise(p * 9.) - .5) * .030 + (noise(p * 23.) - .5) * .012;
  float road = texture(uRoad, vUV).r + (fbm(p * 1.7 + 3.) - .5) * .30, calm = smoothstep(.12, .85, road), far = smoothstep(.05, 1.5, d) * mix(.10, 1., calm), h = worn(vec2(q.x * .52, q.y * .80) + w * 1.1 + 17.4, 10), low = worn(q * 1.7 + w * .8 + 5., 8);
  float hill = (.60 * max(h - .30, 0.) + .16 * (fbm(q * .55 + w + 31.) - .3)) * far + .075 * low * smoothstep(.02, .9, d) * mix(.30, 1., calm);
  o = vec4(d < 0. ? max(d * .5, -.2) : .010 + .030 * smoothstep(0., .10, d) + hill, d, 0., 1.);
}`;
/* A soft copy, in two passes */
const BLUR_FS = `${HEAD}in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep; void main() { vec4 s = vec4(0.); float n = 0.; for (int i = -9; i <= 9; i++) { float k = exp(-float(i * i) / 32.); s += max(texture(uTex, vUV + uStep * float(i)), 0.) * k; n += k; } o = s / n; }`;
/* The snow fills the hollows and lies thin on the crests. Where nothing is left of it, there's rock */
const GROUND_FS = `${HEAD}${NOISE}${ON_LAND}in vec2 vUV; out vec4 o; uniform sampler2D uRelief, uSoft, uWide; uniform vec2 uPixel;
void main() {
  vec2 p = LAND.xy + vUV * LAND.zw, e = uPixel * 2.; vec4 r = texture(uRelief, vUV); float s = texture(uSoft, vUV).r, wide = texture(uWide, vUV).r;
  vec2 g = vec2(texture(uRelief, vUV + vec2(e.x, 0.)).r - texture(uRelief, vUV - vec2(e.x, 0.)).r, texture(uRelief, vUV + vec2(0., e.y)).r - texture(uRelief, vUV - vec2(0., e.y)).r) / (2. * e * LAND.zw);
  vec2 q = mat2(.62, .78, -.78, .62) * p; float drift = (fbm(vec2(q.x * 2.6, q.y * 9.)) - .5) * .010 + (fbm(vec2(q.x * 8., q.y * 30.)) - .5) * .0032;      // the wind draws fine lines into the snow
  float deep = .010 + (s - r.r) * 1.15 + (wide - r.r) * .10 - .016 * smoothstep(.35, .95, length(g)) + (fbm(p * 7.) - .5) * .014, rock = smoothstep(.004, -.004, deep) * smoothstep(.10, .30, r.g);
  float h = r.r + max(deep, 0.) + drift * (1. - rock); o = vec4(r.g < 0. ? min(r.r, 0.) : h, rock, r.g, 1.);
}`;
/* How much of the moon and of the sky arrives at each place */
const SHADE_FS = `${HEAD}${ON_LAND}in vec2 vUV; out vec4 o; uniform sampler2D uGround, uSoft, uWide; uniform vec3 uMoon;
void main() {
  vec2 p = LAND.xy + vUV * LAND.zw; float h = max(texture(uGround, vUV).r, 0.), light = 1.; vec2 d = normalize(uMoon.xy); float up = uMoon.z / length(uMoon.xy), j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))));
  for (int i = 0; i < 64; i++) { float t = .010 + (float(i) + j) * .019, z = h + .002 + t * up, g = max(texture(uGround, landAt(p + d * t)).r, 0.); light = min(light, 1. - sat((g - z) / (t * .26 + .004))); if (light < .01) break; }
  float open = sat(.80 + (h - max(texture(uSoft, vUV).r, 0.)) * 9. + (h - max(texture(uWide, vUV).r, 0.)) * 2.2); o = vec4(light, open, 0., 1.);
}`;
const LAND_FS = `${HEAD}${NOISE}${ON_LAND}in vec2 vUV; out vec4 o; uniform sampler2D uGround, uShade; uniform vec3 uMoon; uniform vec2 uPixel;
void main() {
  vec2 p = LAND.xy + vUV * LAND.zw, e = uPixel; vec4 g = texture(uGround, vUV); vec2 sh = texture(uShade, vUV).rg;
  vec2 s = vec2(texture(uGround, vUV - vec2(e.x, 0.)).r - texture(uGround, vUV + vec2(e.x, 0.)).r, texture(uGround, vUV - vec2(0., e.y)).r - texture(uGround, vUV + vec2(0., e.y)).r) / (2. * e * LAND.zw); vec3 N = normalize(vec3(s, 1.));
  float grain = noise(p * 58.) * .5 + noise(p * 121.) * .5, nl = sat(dot(N, uMoon)), sky = .55 + .45 * N.z;
  vec3 snow = vec3(.80, .88, .97) * (.95 + .10 * grain), rock = vec3(.110, .134, .163) * (.55 + .90 * grain), c = mix(snow, rock, g.g);
  float gap = smoothstep(.30, .72, fbm(p * vec2(.26, .34) + 6.2));      // the moon shines through gaps between the clouds
  c *= vec3(.0950, .1235, .1640) * nl * sh.r * mix(.42, 1.12, gap) + vec3(.0016, .0046, .0112) * sky * sh.g * 1.35;
  float light = dot(c, vec3(.25, .6, .15)); c *= clamp(pow(light / .030, .42), .45, 1.9); o = vec4(c, max(g.r, 0.));      // deeper shadows, brighter crests
}`;
const SHORE_FS = `${HEAD}in vec2 vUV; out vec4 o; uniform sampler2D uGround; void main() { vec4 g = texture(uGround, vUV); o = vec4(g.b, g.g, 0., 1.); }`;
/* Clouds for the sky in the lakes, and small waves (two slopes). Both repeat */
const SKY_FS = `${HEAD}in vec2 vUV; out vec4 o;
float h(vec2 p, float n) { p = mod(p, n); vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float v(vec2 p, float n) { p *= n; vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h(i, n), h(i + vec2(1, 0), n), f.x), mix(h(i + vec2(0, 1), n), h(i + 1., n), f.x), f.y); }
float c(vec2 p) { float s = 0., a = .5, n = 4.; for (int i = 0; i < 6; i++) { s += a * v(p + float(i) * .37, n); a *= .52; n *= 2.; } return s; }
float w(vec2 p) { return v(p, 14.) * .5 + v(p + .3, 29.) * .3 + v(p + .7, 61.) * .16; }
void main() { vec2 e = vec2(1. / 512., 0.); vec2 q = vUV + .10 * (vec2(c(vUV), c(vUV + .5)) - .5); o = vec4(c(q), c(vUV + .25), (w(vUV - e.xy) - w(vUV + e.xy)), (w(vUV - e.yx) - w(vUV + e.yx))); }`;
function bakeLand() {
  const [w, h] = LAND_SIZE, pixel = [1 / w, 1 / h], run = (name, fs, t, u) => { into(t); use(program(name, FULL_VS, fs), u); full(); return t; }, soft_ = (name, from, k, r) => { const a = target(name + "A", w / k, h / k, { format: "R32F" }), b = target(name, w / k, h / k, { format: "R32F" }); run("blur", BLUR_FS, a, { uTex: from, uStep: [r / LAND[2] / 9, 0] }); return run("blur", BLUR_FS, b, { uTex: a, uStep: [0, r / LAND[3] / 9] }); };
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST);
  const road = run("road", ROAD_FS, target("road", w / 8, h / 8, { format: "R32F" }), { uWays: { tex: ways } }), relief = run("relief", RELIEF_FS, target("relief", w, h, { format: "RG32F" }), { uLakes: lakeData(), uRoad: road }), near = soft_("softNear", relief, 2, 0.13), wide = soft_("softWide", near, 8, 0.75), ground = run("ground", GROUND_FS, target("ground", w, h, { format: "RGBA32F" }), { uRelief: relief, uSoft: near, uWide: wide, uPixel: pixel }); drop(relief);
  const near2 = soft_("softNear", ground, 2, 0.13), wide2 = soft_("softWide", near2, 8, 0.75), shade = run("shade", SHADE_FS, target("shade", w / 2, h / 2, { format: "RG16F" }), { uGround: ground, uSoft: near2, uWide: wide2, uMoon: LOW_MOON });
  const land = run("land", LAND_FS, target("land", w, h, { mips: true }), { uGround: ground, uShade: shade, uMoon: LOW_MOON, uPixel: pixel }), shore = run("shore", SHORE_FS, target("shore", w, h, { format: "RG16F" }), { uGround: ground });
  const sky = run("sky", SKY_FS, target("sky", 512, 512, { mips: true, wrap: true }), {}); smaller(sky); smaller(land); for (const n of ["road", "ground", "shade", "softNear", "softNearA", "softWide", "softWideA"]) if (targets.has(n)) drop(targets.get(n)); return { land, shore, sky };
}
