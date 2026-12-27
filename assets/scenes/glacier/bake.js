/* Everything that never changes is made once, on the GPU, when the scene starts:
     fog       a cube of noise: clouds, fine clouds, cells, and thin veils. The inside of the ice is made of it
     scallops  the surface of old ice that wind and water have hollowed out: many shallow bowls with ridges between them (slope, height, fine frost)
     grain     the grains of firn and of snow (slope, tone, glint)
     firn      the beds of the thin layers (slope, how far they stick out, how clear they are)
     bubbles   air in the ice: small round bubbles, larger flat ones, strings of bubbles, and small curved breaks
     frost     the feathers on the wall of a crack, and where snow freezes
     lump      soft lumps in snow and firn (value, slope)
     rock      the bed under the glacier (slope, height, tone)
     dunes     the snow field behind the edge (slope, height, light)
     pano      the valley that the glacier comes from, very far away
     flakes    snow crystals with six arms, each one twice: as it falls, and as it is when it's frozen (slope, thickness, distance to its outline) */
"use strict";
const RND = `
uint hu(uvec3 q) { q *= uvec3(1597334677u, 3812015801u, 2798796415u); return (q.x ^ q.y ^ q.z) * 1597334677u; }
float r1(ivec3 i) { return float(hu(uvec3(i)) >> 8) / 16777216.; }
vec2 r2(ivec3 i) { uint n = hu(uvec3(i)); return vec2(uvec2(n, n * 48271u) >> 8) / 16777216.; }
vec3 r3(ivec3 i) { uint n = hu(uvec3(i)); return vec3(uvec3(n, n * 48271u, n * 69621u) >> 8) / 16777216.; }
int rep(int a, int n) { return (a + n * 64) % n; }      // % isn't defined for negative numbers, so they're lifted first
// gradient noise with a period: p from 0 to 1 is one tile with n cells
float gn(vec2 p, ivec2 n, int s) {
  p *= vec2(n); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i), u = f * f * f * (f * (f * 6. - 15.) + 10.); float v[4];
  for (int k = 0; k < 4; k++) { ivec2 c = ivec2(k & 1, k >> 1); v[k] = dot(r2(ivec3(rep(i.x + c.x, n.x), rep(i.y + c.y, n.y), s)) * 2. - 1., f - vec2(c)); }
  return mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y); }
float gn3(vec3 p, int n, int s) {
  p *= float(n); ivec3 i = ivec3(floor(p)); vec3 f = p - vec3(i), u = f * f * f * (f * (f * 6. - 15.) + 10.); float v[8];
  for (int k = 0; k < 8; k++) { ivec3 c = ivec3(k & 1, (k >> 1) & 1, k >> 2); v[k] = dot(r3(ivec3(rep(i.x + c.x, n), rep(i.y + c.y, n), rep(i.z + c.z, n)) + ivec3(0, 0, s * 101)) * 2. - 1., f - vec3(c)); }
  return mix(mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y), mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y), u.z); }
float fb(vec2 p, ivec2 n, int o, int s) { float a = 1., r = 0.; for (int i = 0; i < o; i++) { r += a * gn(p, n, s + i); n *= 2; a *= .5; } return r; }
float ridge(vec2 p, ivec2 n, int o, int s) { float a = 1., r = 0., w = 1.; for (int i = 0; i < o; i++) { float q = 1. - abs(gn(p, n, s + i)) * 2.; q *= q; r += a * q * w; w = clamp(q * 1.6, 0., 1.); n *= 2; a *= .5; } return r; }
// bowls that touch each other: the squared distance to the next centre, joined softly. 0 in the middle of a bowl, larger on the ridges
float bowls(vec2 p, ivec2 n, float k, int s) { p *= vec2(n); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i); float r = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 d = vec2(x, y) + .5 + (r2(ivec3(rep(i.x + x, n.x), rep(i.y + y, n.y), s)) - .5) * .86 - f; r += exp(-k * dot(d, d)); } return -log(r) / k; }`;

const FOG_FS = `${HEAD}${RND}in vec2 vUV; out vec4 o; uniform float uZ;
void main() {
  vec3 p = vec3(vUV, uZ), w = p + .035 * vec3(gn3(p, 5, 61), gn3(p, 5, 62), gn3(p, 5, 63));
  float a = gn3(w, 4, 1) + .5 * gn3(w, 8, 2) + .25 * gn3(w, 16, 3), b = gn3(w, 9, 11) + .5 * gn3(w, 18, 12), v = gn3(w, 5, 21) + .35 * gn3(w, 11, 22), best = 9.;
  vec3 q = p * 7.; ivec3 i = ivec3(floor(q)); vec3 f = q - vec3(i);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec3 c = i + ivec3(x, y, z); vec3 d = vec3(x, y, z) + r3(ivec3(rep(c.x, 7), rep(c.y, 7), rep(c.z, 7))) - f; best = min(best, dot(d, d)); }
  o = vec4(.5 + a * .62, .5 + b * .62, sat(sqrt(best)), pow(sat(1. - abs(v) * 2.1), 5.));
}`;

/* The front has broken off, so it's made of large flat pieces, each with its own small tilt. Then the wind has melted shallow bowls into them. */
const SCALLOP_FS = `${HEAD}${RND}in vec2 vUV; out vec4 o;
vec4 pieces(vec2 p, ivec2 n, int s) {      // the tilt of the piece, how far its edge is, a number for each piece
  p *= vec2(n); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i); float a = 9., b = 9.; vec2 at = vec2(0.); vec3 id = vec3(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 k = r3(ivec3(rep(i.x + x, n.x), rep(i.y + y, n.y), s)); vec2 r = vec2(x, y) + .5 + (k.xy - .5) * .9 - f; float d = dot(r, r); if (d < a) { b = a; a = d; id = k; } else b = min(b, d); }
  return vec4(id.yz * 2. - 1., sqrt(b) - sqrt(a), id.x); }
float h(vec2 w, vec2 p) { return bowls(w, ivec2(7, 12), 6., 1) + .30 * bowls(w + .013, ivec2(17, 29), 7., 2) * smoothstep(-.1, .3, gn(p, ivec2(5, 5), 9)) + .020 * gn(p, ivec2(41, 67), 12) + .010 * gn(p, ivec2(97, 131), 13); }
vec2 bend(vec2 p) { return p + vec2(gn(p, ivec2(4, 6), 5), gn(p, ivec2(4, 6), 6)) * .040 + vec2(gn(p, ivec2(13, 17), 7), gn(p, ivec2(13, 17), 8)) * .007; }
void main() {
  float e = 1. / 1024.; vec2 w = bend(vUV); float a = h(w, vUV); vec2 s = vec2(h(bend(vUV + vec2(e, 0.)), vUV + vec2(e, 0.)) - a, h(bend(vUV + vec2(0., e)), vUV + vec2(0., e)) - a) / e;
  vec2 W = w + .11 * vec2(gn(vUV, ivec2(2, 3), 31), gn(vUV, ivec2(3, 2), 32)); vec2 tilt = vec2(0.); float edge = 0.;
  for (int i = 0; i < 4; i++) { vec2 q = W + (vec2(i & 1, i >> 1) * 1. - .5) * mat2(.9, .44, -.44, .9) * .62 / 1024.; vec4 A = pieces(q, ivec2(5, 7), 21), B = pieces(q + .21, ivec2(9, 14), 22); float some = step(.55, A.w); tilt += (A.xy * .55 + B.xy * .30 * some) * .25; edge += min(smoothstep(.006, .026, A.z), mix(1., smoothstep(.008, .036, B.z), some * .7)) * .25; }      // four samples, so that no edge has steps
  edge = 1. - (1. - edge) * smoothstep(-.12, .34, gn(vUV, ivec2(7, 9), 34) + .4 * gn(vUV, ivec2(19, 23), 35));      // where two pieces meet, there's a bright line, but not everywhere
  o = vec4(s * .050 + tilt, edge, .5 + .5 * (fb(vUV, ivec2(37, 37), 4, 20) + .6 * gn(vUV, ivec2(190, 190), 29)));
}`;

const GRAIN_FS = `${HEAD}${RND}in vec2 vUV; out vec4 o;
float h(vec2 p) { vec2 w = p + vec2(gn(p, ivec2(23), 3), gn(p, ivec2(23), 4)) * .012; return -bowls(w, ivec2(52, 60), 9., 1) * .9 - bowls(w + .3, ivec2(97, 104), 8., 2) * .35 + .5 * gn(p, ivec2(17, 19), 5) + .35 * gn(p, ivec2(150), 6); }
void main() {
  float e = 1. / 512., a = h(vUV); vec2 s = vec2(h(vUV + vec2(e, 0.)) - a, h(vUV + vec2(0., e)) - a) / e; vec2 q = vUV * vec2(52., 60.); ivec2 i = ivec2(floor(q)); float k = r1(ivec3(i, 77));
  o = vec4(sat(s / 160. + .5), sat(.62 + a * .8), k);
}`;

/* Firn is old snow. One tile is 936 × 234 units, and that's three thin layers. Each layer is made of thin beds: hard ones stick out and catch the light, and soft
   ones have crumbled away, so that one looks into blue gaps. At the lower end of a layer the snow has gone first. (slope, how far it sticks out, how clear it is) */
const FIRN_FS = `${HEAD}${RND}in vec2 vUV; out vec4 o;
vec2 bend(vec2 p) { return vec2(p.x, p.y + gn(p, ivec2(4, 2), 1) * .030 + gn(p, ivec2(11, 5), 2) * .012 + gn(p, ivec2(37, 15), 3) * .0035); }
float beds(vec2 w) { return .66 * smoothstep(-.16, .20, gn(w, ivec2(4, 13), 4)) + .34 * smoothstep(-.14, .16, gn(w, ivec2(11, 31), 5)); }
float h(vec2 p) {
  vec2 w = bend(p); float l = fract(p.y * 3.), crumb = fb(p, ivec2(52, 14), 5, 8);
  return beds(w + vec2(0., crumb * .016)) * 3.0 + crumb * 3.4 + 4.2 * smoothstep(0., .13, l + crumb * .05) - 2.2 * smoothstep(.90, 1., l) - .65 * bowls(p + .004 * vec2(gn(p, ivec2(90, 24), 12), gn(p, ivec2(90, 24), 13)), ivec2(260, 66), 9., 11) - .35 * bowls(p, ivec2(420, 104), 9., 14); }
void main() {
  vec2 e = vec2(1. / 2048., 1. / 512.), u = vec2(936., 234.); vec2 w = bend(vUV); float l = fract(vUV.y * 3.);
  o = vec4((h(vUV + vec2(e.x, 0.)) - h(vUV - vec2(e.x, 0.))) / (2. * e.x * u.x), (h(vUV + vec2(0., e.y)) - h(vUV - vec2(0., e.y))) / (2. * e.y * u.y), sat(.30 + beds(w) * .52 + .55 * fb(vUV, ivec2(52, 14), 4, 8) + .18 * smoothstep(0., .14, l)), sat(.5 + .95 * gn(w + .13, ivec2(3, 17), 21) + .45 * gn(w, ivec2(9, 40), 22)));
}`;

/* A bubble is a small lens of air: a dark middle, a bright ring, and one glint where the light comes in. */
const BUBBLE_FS = `${HEAD}${RND}in vec2 vUV; out vec4 o;
float air(vec2 p, ivec2 n, float some, vec2 size, vec2 flat_, int s) {
  p *= vec2(n); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i); float r = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 c = ivec3(rep(i.x + x, n.x), rep(i.y + y, n.y), s); vec3 k = r3(c); float here = r1(c + ivec3(0, 0, 31)); if (here > some) continue;
    vec2 d = (vec2(x, y) + .12 + .76 * k.xy - f) * flat_; float R = mix(size.x, size.y, k.z * k.z), q = length(d) / R; if (q > 1.15) continue;
    float ring = smoothstep(1.12, .92, q) * mix(.30, 1., smoothstep(.45, .92, q)), dot_ = smoothstep(.42, .10, length(d / R + vec2(.34, .40))); r = max(r, (ring * .75 + dot_) * (.5 + .5 * here / some)); }
  return r; }
// ice breaks like glass: along a curve, with fine ripples round the place where the break began
float breaks(vec2 p, ivec2 n, int s) {
  p = (p + vec2(gn(p, ivec2(9, 9), 71), gn(p, ivec2(9, 9), 72)) * .010) * vec2(n); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i); float r = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 c = ivec3(rep(i.x + x, n.x), rep(i.y + y, n.y), s); vec3 k = r3(c), l = r3(c + ivec3(0, 0, 57)); if (l.x > .52) continue;
    vec2 d = f - vec2(x, y) - .30 - .40 * k.xy; float R = .22 + .36 * k.z, q = length(d), a = 6.2831853 * l.y, turn = dot(d / max(q, 1e-3), vec2(cos(a), sin(a))), in_ = R - q; if (in_ < -.02 || turn < .2) continue;
    float edge = smoothstep(-.008, .004, in_), fade = exp(-max(in_, 0.) / (.05 + .10 * l.z)), wave = .55 + .45 * cos(in_ * (70. + 50. * l.z)); r = max(r, edge * smoothstep(.2, .75, turn) * (.85 * fade * wave + .9 * exp(-max(in_, 0.) / .010)) * (.35 + .65 * k.x)); }
  return r; }
void main() {
  float swarm = smoothstep(-.02, .46, fb(vUV, ivec2(4, 7), 4, 40)), thin = smoothstep(.05, .45, fb(vUV + .37, ivec2(3, 7), 3, 50));
  float a = air(vUV, ivec2(61, 61), .02 + .62 * swarm, vec2(.07, .24), vec2(1.), 1), b = air(vUV, ivec2(31, 47), .02 + .34 * thin, vec2(.08, .30), vec2(.62, 1.35), 2);
  // strings of air: bubbles that rose while the water froze
  vec2 w = vec2(vUV.x + .004 * gn(vUV, ivec2(3, 9), 8), vUV.y); float line = 0.; { ivec2 n = ivec2(41, 120); vec2 p = w * vec2(n); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i); float col = r1(ivec3(rep(i.x, n.x), 5, 9)), run = gn(vec2(vUV.x, vUV.y), ivec2(41, 6), 12); vec3 k = r3(ivec3(rep(i.x, n.x), rep(i.y, n.y), 10)); vec2 d = (vec2(.5 + (col - .5) * .5, .5 + (k.x - .5) * .4) - f) * vec2(1., 41. / 120.) ; float R = .045 + .05 * k.y; if (col < .22 && run > .12) line = smoothstep(1.1, .8, length(d) / R) * smoothstep(.12, .3, run); }
  o = vec4(a, b, line, breaks(vUV, ivec2(7, 9), 70));
}`;

/* The soft lumps in snow and firn: a slice of the cube, with its slope in the last two channels. One tile is 420 × 150 units */
const LUMP_FS = `${HEAD}in vec2 vUV; out vec4 o; uniform sampler3D uFog; void main() { vec4 a = textureLod(uFog, vec3(vUV.x, .2, vUV.y), 0.); o = vec4(a.rg, textureLod(uFog, vec3(vUV.x + 6. / 420., .2, vUV.y), 0.).r - a.r, textureLod(uFog, vec3(vUV.x, .2, vUV.y + 6. / 150.), 0.).r - a.r); }`;

const FROST_FS = `${HEAD}${RND}in vec2 vUV; out vec4 o;
void main() {
  vec2 p = vUV, w = p + vec2(gn(p, ivec2(5, 5), 1), gn(p, ivec2(5, 5), 2)) * .05; float ribs = 0., a = 1.;
  for (int i = 0; i < 4; i++) { ribs += a * abs(gn(vec2(w.x * 1. + w.y * float(i % 2 == 0 ? 1 : -1), w.y), ivec2(4 << i, 9 << i), 10 + i)); a *= .6; }
  float cells = bowls(w, ivec2(14, 18), 8., 3), edge = smoothstep(.16, .42, cells); o = vec4(sat(ribs * 1.3), sat(.5 + fb(w, ivec2(4, 4), 5, 30) * .8), edge, sat(.5 + fb(p, ivec2(31, 37), 4, 40)));
}`;

/* The bed: hard stone that has broken into long flat blocks. Each block has its own height and its own small tilt, and the ice has polished their faces.
   One tile is 1400 × 175 units. */
const ROCK_FS = `${HEAD}${RND}in vec2 vUV; out vec4 o;
float block(vec2 p, ivec2 n, int s, float tilt, float high, float gap) {
  vec2 size = vec2(1400., 175.) / vec2(n); p *= vec2(n); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i), R = vec2(0.); float a = 9., b = 9.; vec3 id = vec3(.5);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 k = r3(ivec3(rep(i.x + x, n.x), rep(i.y + y, n.y), s)); vec2 r = vec2(x, y) + .5 + (k.xy - .5) * .94 - f; float d = dot(r, r); if (d < a) { b = a; a = d; id = k; R = r; } else b = min(b, d); }
  return (fract(id.z * 7.3) - .5) * high - dot(R * size, id.xy - .5) * tilt - gap * smoothstep(.075, .0, sqrt(b) - sqrt(a)); }
float h(vec2 p) {
  vec2 w = p + vec2(gn(p, ivec2(17, 4), 1) * .010, gn(p, ivec2(17, 4), 4) * .09) + vec2(gn(p, ivec2(90, 13), 2) * .0016, gn(p, ivec2(90, 13), 3) * .012);
  return block(w, ivec2(13, 3), 5, .55, 16., 5.) + block(w + vec2(.31, .17), ivec2(41, 8), 6, .42, 4.5, 2.2) * smoothstep(-.25, .25, gn(p, ivec2(8, 2), 9)) + fb(p, ivec2(9, 2), 2, 7) * 12. + fb(p, ivec2(150, 22), 4, 41) * 1.5; }
void main() { vec2 e = vec2(1400. / 2048., 0.), u = vec2(1400., 175.); float a = h(vUV); o = vec4((h(vUV + e.xy / u) - h(vUV - e.xy / u)) / (2. * e.x), (h(vUV + e.yx / u) - h(vUV - e.yx / u)) / (2. * e.x), a / 15., sat(.5 + .7 * fb(vUV, ivec2(40, 5), 5, 33))); }`;

/* The snow field. One tile is 2600 units, and the wind has made long low waves on it. The light in the last channel: how much of the low moon gets there. */
const DUNE_FS = `${HEAD}${RND}in vec2 vUV; out vec4 o;
float h(vec2 p) { vec2 w = p + vec2(gn(p, ivec2(3, 3), 1), gn(p, ivec2(3, 3), 2)) * .06; float a = fb(w, ivec2(3, 3), 2, 3) * 150.; vec2 q = w + vec2(w.y, 0.) + .05 * vec2(gn(w, ivec2(5, 5), 7), gn(w, ivec2(5, 5), 8)); float r = pow(sat(1. - abs(gn(q, ivec2(4, 5), 9)) * 2.2), 2.) * 30. * smoothstep(-.1, .3, gn(p, ivec2(3, 4), 12)), s = fb(w, ivec2(9, 13), 3, 14) * 4.; return a + r + s + fb(p, ivec2(110, 140), 3, 24) * .7; }
void main() {
  float e = 1. / 1024., a = h(vUV); vec2 s = vec2(h(vUV + vec2(e, 0.)) - a, h(vUV + vec2(0., e)) - a) / (e * 2600.); float top = -1.; vec2 d = normalize(vec2(-.62, .78)) / 2600.;
  for (int i = 1; i <= 14; i++) { float r = 8. * pow(1.42, float(i)); top = max(top, (h(vUV + d * r) - a) / r); } o = vec4(s, a, 1. - smoothstep(.10, .34, top));
}`;

/* The valley. relief is a map of the mountains (x across, y into the distance), and pano is what one sees of it from the glacier. */
const VAST = "const vec4 AREA = vec4(-15000., 5200., 30000., 19000.);";      // x, y, width and depth of the map
const RELIEF_FS = `${HEAD}${RND}${VAST}in vec2 vUV; out vec4 o;
void main() {
  vec2 p = AREA.xy + vUV * AREA.zw, w = vUV + vec2(gn(vUV, ivec2(5, 4), 1), gn(vUV, ivec2(5, 4), 2)) * .035; float turn = -900. + 2100. * sin(p.y / 7200. + .4), off = abs(p.x - turn) / (1150. + p.y * .10);
  float side = smoothstep(.55, 3.3, off), end = smoothstep(14000., 21500., p.y) * .62, r = ridge(w, ivec2(8, 5), 7, 3) * .5, low = fb(w, ivec2(4, 3), 3, 20);
  float z = (max(side, end) * (.30 + .85 * r) + .22 * side * low) * p.y * mix(.150, .118, smoothstep(9000., 22000., p.y)); z *= smoothstep(5300., 8200., p.y); o = vec4(max(z, 0.) + 26. * fb(w, ivec2(60, 40), 4, 40) * side, 0., 0., 1.);
}`;
const PANO = [-0.92, -0.02, 1.84, 0.30];                                       // the part of the view: tangents to the left, below, width, height
const PANO_FS = `${HEAD}${VAST}in vec2 vUV; out vec4 o; uniform sampler2D uRelief; uniform vec4 uPano; uniform vec3 uMoon;
float z(vec2 p) { return textureLod(uRelief, (p - AREA.xy) / AREA.zw, 0.).r; }
vec4 one(vec2 q) {
  float y = 5300., dy = 95., last = y; bool hit = false; for (int i = 0; i < 150; i++) { vec2 p = vec2(q.x * y, y); if (z(p) > 150. + q.y * y) { hit = true; break; } last = y; y += dy; dy *= 1.004; if (y > 24000.) break; } if (!hit) return vec4(0.);
  for (int i = 0; i < 6; i++) { float m = .5 * (last + y); if (z(vec2(q.x * m, m)) > 150. + q.y * m) y = m; else last = m; }
  vec2 p = vec2(q.x * y, y); float e = 34.; vec3 N = normalize(vec3(z(p - vec2(e, 0.)) - z(p + vec2(e, 0.)), z(p - vec2(0., e)) - z(p + vec2(0., e)), 2. * e)); float steep = 1. - N.z, snow = smoothstep(.70, .44, steep);
  float sun = max(0., dot(N, uMoon)), top = -1.; for (int i = 1; i < 20; i++) { float r = 60. * pow(1.24, float(i)); top = max(top, (z(p + normalize(uMoon.xy) * r) - z(p)) / r); } sun *= 1. - smoothstep(.0, .22, top - uMoon.z / length(uMoon.xy));
  vec3 c = mix(vec3(.040, .068, .110), vec3(.62, .82, 1.), snow) * (vec3(.030, .068, .128) * (.25 + .75 * N.z) + vec3(.56, .82, 1.06) * sun); float far = .60 * (1. - exp(-(y - 4000.) / 15000.));
  return vec4(mix(c, vec3(.022, .054, .102), far), 1.);
}
void main() { o = one(uPano.xy + vUV * uPano.zw); }`;

/* A snow crystal. Water freezes in hexagons, so each arm has its neighbours at 60 degrees, and its side branches run parallel to them. One arm is
   enough: the plane is folded onto it. Four kinds, and no kind means anything. */
const FLAKE_FS = `${HEAD}${RND}in vec2 vUV; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB;
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * sat(dot(p - a, d) / dot(d, d))); }
vec2 fold(vec2 p) { float a = atan(p.y, p.x); a = mod(a + PI / 6., PI / 3.) - PI / 6.; return length(p) * vec2(cos(a), abs(sin(a))); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float hex(vec2 q, float r) { return dot(q, vec2(.8660254, .5)) - r * .8660254; }                       // a hexagon with a corner on the arm
void join(inout vec2 s, float d, float w, float high) { s.x = min(s.x, d - w); s.y = max(s.y, high * sqrt(max(0., 1. - d * d / (w * w)))); }
vec2 fresh(vec2 p, int kind) {          // distance, thickness
  vec2 q = fold(p), s = vec2(hex(q, .50), 0.); const vec2 D = vec2(.5, .8660254); float r = length(p);
  s.y = .55 * smoothstep(0., .07, -s.x) + .16 * exp(-pow((s.x + .10) / .022, 2.)) + .10 * exp(-pow(q.y / .020, 2.)) * smoothstep(.36, .44, r) * step(r, .5);
  join(s, seg(q, vec2(.40, 0.), vec2(.985, 0.)), mix(.056, .034, smoothstep(.5, 1., q.x)), .95);
  for (int i = 0; i < 5; i++) {
    float f = float(i), x = .565 + .088 * f, l = 0., w = .030; vec3 k = r3(ivec3(i, kind, 5));
    if (kind == 0) l = .30 * (1. - pow(abs(f - 1.4) / 3.6, 1.4)); else if (kind == 1) l = i % 2 == 0 ? .29 - .045 * f : .11; else if (kind == 2) l = .10 + .055 * f * (f < 4. ? 1. : .35); else l = .235 - .037 * f;
    l *= .92 + .16 * k.x; l = min(l, (x - .02) * .98); vec2 a = vec2(x, 0.), b = a + D * l; join(s, seg(q, a, b), w, .74);
    if (l > .17) { vec2 c = a + D * l * .56; join(s, seg(q, c, c + vec2(1., 0.) * l * .34), .022, .55); join(s, seg(q, c, c + vec2(-.5, .8660254) * l * .22), .020, .50); }
    if (kind == 1 && i % 2 == 0) { vec2 d = q - b; join(s, length(d), .052, .66); }
  }
  if (kind == 2) { vec2 d = q - vec2(.93, 0.); float t = hex(vec2(abs(d.x), abs(d.y)), .085); s.x = min(s.x, t); s.y = max(s.y, .7 * smoothstep(0., .03, -t)); }
  if (kind == 3) { float t = hex(q - vec2(.40, 0.), .30); t = max(t, q.y - .13); t = max(t, .5 - q.x); s.x = min(s.x, t); s.y = max(s.y, .5 * smoothstep(0., .03, -t)); }
  return s; }
/* Frozen: the arms have melted back to six petals, as in the ice flowers that Tyndall found inside of clear ice. */
vec2 frozen(vec2 p, int kind) {
  vec2 q = fold(p); float r = length(p), k = float(kind), size = .47 + .012 * k, wide = .185 + .022 * mod(k, 2.) + .010 * k; vec2 c = vec2(.985 - size, 0.); float petal = (length((q - c) / vec2(size, wide)) - 1.) * wide;
  float d = smin(hex(q, .575), petal, .10), h = 1. - pow(1. - sat(-d / .17), 2.4); h = .80 * h;
  float vein = exp(-pow(q.y / .017, 2.)) * smoothstep(.50, .62, r) * smoothstep(.98, .80, r), side = pow(.5 + .5 * sin((q.x * .5 + q.y * .8660254) * 74. + k), 3.) * smoothstep(.55, .68, r) * smoothstep(0., .05, -d); h += -.20 * vein + .055 * side - .11 * exp(-pow((hex(q, .53)) / .016, 2.)) * smoothstep(.10, .16, -d); return vec2(d, h); }
void main() {
  vec2 u = vec2(vUV.x * 4., vUV.y); int kind = int(u.x); vec2 p = (vec2(fract(u.x), u.y) * 2. - 1.) * 1.10; float e = 2.2 / 256. * .7; vec2 E = vec2(e, 0.);
  vec2 a = fresh(p, kind), b = frozen(p, kind); oA = vec4(-(fresh(p + E, kind).y - fresh(p - E, kind).y) / (2. * e), -(fresh(p + E.yx, kind).y - fresh(p - E.yx, kind).y) / (2. * e), a.y, a.x);
  oB = vec4(-(frozen(p + E, kind).y - frozen(p - E, kind).y) / (2. * e), -(frozen(p + E.yx, kind).y - frozen(p - E.yx, kind).y) / (2. * e), b.y, b.x);
}`;

/* ------------------------------------------------------------------ the work */
/* Large pictures are drawn in strips, so that a small chip can do other work in between. */
function strips(t, n = 8) { gl.enable(gl.SCISSOR_TEST); for (let i = 0; i < n; i++) { const y = Math.floor((t.h * i) / n); gl.scissor(0, y, t.w, Math.floor((t.h * (i + 1)) / n) - y); full(); gl.flush(); } gl.disable(gl.SCISSOR_TEST); }
const FOG = 80, MOON = V.unit([-0.54, 0.73, 0.42]);
function bake() {
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  const one = (name, w, h, fs, o = {}, values = {}, n = 4) => { const t = target(name, w, h, { mips: true, wrap: true, format: "RGBA16F", ...o }); into(t); use(program(name, FULL_VS, fs), values); strips(t, n); t.all.forEach((_, i) => smaller(t, i)); return t; };
  const B = { scallops: one("scallops", 1024, 1024, SCALLOP_FS, {}, {}, 8), grain: one("grain", 512, 512, GRAIN_FS, { format: "RGBA8" }), bubbles: one("bubbles", 1024, 1024, BUBBLE_FS, { format: "RGBA8" }), frost: one("frost", 512, 512, FROST_FS, { format: "RGBA8" }), firn: one("firn", 2048, 512, FIRN_FS, {}, {}, 8), rock: one("rock", 2048, 256, ROCK_FS), dunes: one("dunes", 1024, 1024, DUNE_FS, {}, {}, 16), flakes: one("flakes", 1024, 256, FLAKE_FS, { count: 2 }) };
  const relief = target("relief", 1024, 640, { format: "RGBA16F" }); into(relief); use(program("relief", FULL_VS, RELIEF_FS)); strips(relief, 4);
  B.pano = target("pano", 3072, 512, { mips: true }); into(B.pano); use(program("pano", FULL_VS, PANO_FS), { uRelief: relief, uPano: PANO, uMoon: MOON }); strips(B.pano, 16); smaller(B.pano); drop(relief);
  // the cube of noise, slice by slice
  const tex = gl.createTexture(), fbo = gl.createFramebuffer(), p = program("fog", FULL_VS, FOG_FS); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, tex); gl.texStorage3D(gl.TEXTURE_3D, 5, gl.RGBA8, FOG, FOG, FOG);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, FOG, FOG); for (let z = 0; z < FOG; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z); use(p, { uZ: (z + 0.5) / FOG }); full(); if (z % 8 === 7) gl.flush(); }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, tex); gl.generateMipmap(gl.TEXTURE_3D); gl.deleteFramebuffer(fbo); B.fog = { tex, kind: gl.TEXTURE_3D }; B.lump = one("lump", 256, 256, LUMP_FS, {}, { uFog: B.fog }, 1);
  return B;
}
