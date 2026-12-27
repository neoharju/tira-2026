/* The shaders of the river. All that is computed lies in a plan of the landscape, seen from straight above, and only tiles near the water are computed again:

     coord    for each place: how far it is inside a bed or a lake (gap), its nearest river and its part of the land, its position across and along the river
     land     the brim of the beds between all rivers, the distance to the nearest lake, that lake, the distance to the nearest bed
     height   the ground. Its banks are steps, and each step is one unit of capacity
     surf     the ground and the height of the water, for the mesh and for the light
     wall     the ground together with the gates
     shade    the light of the sky and of the sun on the ground, from the horizon around each place
     level    the height of the water. A river with the flow f is exactly f units wide in its bed, and it falls into the next lake
     psi      the stream function of the water: constant on each bank, and between two banks it differs by the flow. In between it solves Laplace's
              equation, so the water divides at each fork in the right way, runs along the banks, and none of it gets lost
     flow     the velocity from psi, the depth, and where the water falls
     drift    what the water carries with it: streaks, foam, and small waves (height and speed) that run over the lakes */
"use strict";
const TILE_VS = `${HEAD}uniform vec4 uDomain; layout(location=0) in vec2 aTile; out vec2 vUV;
void main() { vec2 p = aTile + ${TILE}. * vec2(gl_VertexID & 1, gl_VertexID >> 1), u = (p - uDomain.xy) / uDomain.zw; vUV = vec2(u.x, 1. - u.y); gl_Position = vec4(vUV * 2. - 1., 0., 1.); }`;
const PLAN = `
uniform vec4 uDomain;                                   // left, upper, width, height of the plan
vec2 at(vec2 p) { vec2 u = (p - uDomain.xy) / uDomain.zw; return vec2(u.x, 1. - u.y); }
vec2 place(vec2 uv) { return uDomain.xy + vec2(uv.x, 1. - uv.y) * uDomain.zw; }
const float UNIT = ${UNIT}, FREE = ${FREE}, SLOPE = .92, LAYER = .84;     // the banks of a lake rise with SLOPE, and the land lies in layers
uniform vec4 uNode[5];                                  // x, y, radius, level of the lake when it's full
uniform float uTall;
float bumps(float t) { return 1.9 * sin(t * .11 + 1.) + 1.1 * sin(t * .23 + 4.) + .5 * sin(t * .53); }
/* The lakes, as a distance to their coast. The first and the last one are open to the edge of the picture: a large lake and the sea. */
float lake(int n, vec2 p) {
  vec2 q = p - uNode[n].xy; float a = atan(q.y, q.x), d = length(q) - uNode[n].z - .42 * sin(a * 2. + float(n) * 2.3) - .30 * sin(a * 3. + float(n) * 1.7) - .16 * sin(a * 5. + float(n));
  if (n == 0 || n == 4) {
    float along = uTall > .5 ? q.y : q.x, across = uTall > .5 ? p.x : p.y, s = n == 0 ? 1. : -1., open = s * along + (uTall > .5 ? 7. : 8.) + bumps(across + float(n) * 9.) + .010 * across * across * (uTall > .5 ? 1.2 : .55), k = 9.;
    float h = max(k - abs(d - open), 0.) / k; d = min(d, open) - h * h * k * .25;
  }
  return d;
}`;

const COORD_FS = `${HEAD}${PLAN}
uniform sampler2D uCurve; uniform vec4 uWay[6], uBrim[6], uEnds[6], uTurn[6], uPool[5]; uniform vec2 uOpen; in vec2 vUV; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
float turn(float a) { return a - 6.2831853 * floor(a / 6.2831853 + .5); }
void main() {
  vec2 p = place(vUV); float best = 1e3, sum = 0., all = 0.; vec3 my = vec3(0.);
  for (int e = 0; e < 6; e++) {
    vec3 a = texelFetch(uCurve, ivec2(0, e), 0).xyz; float near = 1e6; vec2 hit = vec2(0.);
    for (int i = 1; i < ${POINTS}; i++) { vec3 b = texelFetch(uCurve, ivec2(i, e), 0).xyz; vec2 v = b.xy - a.xy, w = p - a.xy; float t = sat(dot(w, v) / dot(v, v)); vec2 q = w - v * t; float m = dot(q, q); float here = mix(a.z, b.z, t), k = 1. / (m + .5), W = (b.z - a.z) * k * k; sum += W * mix(uBrim[e].x, uBrim[e].y, sat((here - uWay[e].y) / (uWay[e].z - uWay[e].y))); all += W; if (m < near) { near = m; hit = vec2(sign(v.x * w.y - v.y * w.x), here); } a = b; }
    float d = sqrt(near), g = d - uWay[e].w * .5;
    if (g < best) { best = g; my = vec3(float(e), hit.x * d, hit.y); }
  }
  float ld = 1e3; int n = 0; for (int i = 0; i < 5; i++) { float d = lake(i, p), k = max(d, 0.), w = .5 * pow(k * k + .8, -1.5) * smoothstep(0., 5., best); if (d < ld) { ld = d; n = i; } sum += w * (uNode[i].w + uPool[i].z); all += w; }
  int E = int(my.x); float brim = sum / all;
  // The part of the land. Around a lake it's the angle that decides, between the rivers that begin or end there
  float face = my.y > 0. ? uEnds[E].w : uEnds[E].z;
  if (ld < 3.) {
    vec2 q = p - uNode[n].xy; float a = atan(q.y, q.x), least = 9., t;
    for (int e = 0; e < 6; e++) { if (int(uEnds[e].x) == n) { t = turn(a - uTurn[e].x); if (abs(t) < least) { least = abs(t); face = t < 0. ? uEnds[e].z : uEnds[e].w; } } if (int(uEnds[e].y) == n) { t = turn(a - uTurn[e].y); if (abs(t) < least) { least = abs(t); face = t < 0. ? uEnds[e].w : uEnds[e].z; } } }
    if (n == 0) { t = turn(a - uOpen.x); if (abs(t) < least) face = t < 0. ? 3. : 0.; } if (n == 4) { t = turn(a - uOpen.y); if (abs(t) < least) face = t < 0. ? 0. : 3.; }
  }
  o0 = vec4(min(best, ld), my.x + 8. * face + 32. * float(n), my.y, my.z); o1 = vec4(brim, ld, pow(1.57 / all, 1. / 3.), best);
}`;

/* The ground: the brim between the rivers, some calm hills, the beds and the lakes. All of it is made of layers, as in a model of paper. */
const HEIGHT_FS = `${HEAD}${PLAN}
uniform sampler2D uCoord, uLand; uniform vec4 uHill[8], uBrim[6], uSign[6]; in vec2 vUV; out vec4 o;
float stairs(float x, float soft) { float f = fract(x); return floor(x) + smoothstep(1. - soft, 1., f); }
/* The land without its layers: the brim between the rivers with some calm hills, and it goes down to the lake z */
float even(vec2 uv, float z) {
  vec2 p = place(uv); vec4 l = texture(uLand, uv); vec2 w = p + vec2(1.7 * sin(p.y * .19 + 1.) + .8 * sin(p.y * .41 + p.x * .13), 1.7 * sin(p.x * .17 + 2.) + .8 * sin(p.x * .37 - p.y * .11 + 4.)); float k = 0.;
  for (int i = 0; i < 8; i++) { vec4 b = uHill[i]; vec2 m = (w - b.xy) / b.z; k += b.w * exp(-dot(m, m) * 1.5); } return min(l.x + k * smoothstep(3.5, 12., l.z), z + .12 + SLOPE * l.y);
}
void main() {
  vec4 l = texture(uLand, vUV); ivec2 q = ivec2(vUV * vec2(textureSize(uCoord, 0))); int code = int(texelFetch(uCoord, q, 0).y + .5), e = code & 7, n = code >> 5;
  float brim = l.x, ld = l.y, gap = l.w, u = uBrim[e].z, z = uNode[n].w, H = even(vUV, z), d = .5; vec2 s = d / uDomain.zw; float x = H / LAYER, rise = length(vec2(even(vUV + vec2(s.x, 0.), z) - even(vUV - vec2(s.x, 0.), z), even(vUV + vec2(0., s.y), z) - even(vUV - vec2(0., s.y), z))) / (2. * d * LAYER), next = (1. - fract(x)) / max(rise, 1e-4);
  float quiet = 1.; for (int i = 0; i < 6; i++) { vec2 m = (place(vUV) - uSign[i].xy) / uSign[i].zw; quiet *= smoothstep(.75, 1.9, length(m)); }      // no steps under a label
  float layer = LAYER * (floor(x) + 1. + smoothstep(.24, .0, next)), h = mix(H, layer, .42 * smoothstep(.3, 3., gap) * quiet);      // beside a bed the land is exactly as high as the brim
  if (ld < 0.) h = mix(h, z - .30 - LAYER * stairs(min(-.85 * ld, 3.74), .24), smoothstep(.0, -.26, ld));      // no edge is narrower than three cells of this plan
  if (gap < 0.) h = mix(h, min(h, min(brim, z + .12 + SLOPE * ld) - u * (.5 + stairs(min(-2. * gap, uBrim[e].w - .36), .34))), smoothstep(0., -.24, gap));      // the last step is the ground in the middle, where both banks meet
  if (ld < 0.) h = max(h, z - 3.5);
  o = vec4(h, 0., 0., 1.);
}`;
/* The gates: two plates for each river that slide apart. The gap between them is as wide as the flow. */
const GATE_VS = `${HEAD}${PLAN}
layout(location=0) in vec4 aPlace; layout(location=1) in vec4 aSize; flat out float vTop;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., t = aPlace.zw, n = vec2(-t.y, t.x), u = at(aPlace.xy + n * (aSize.x + q.x * aSize.y) + t * q.y * aSize.z); vTop = aSize.w; gl_Position = vec4(u * 2. - 1., 0., 1.); }`;
const GATE_FS = `${HEAD}flat in float vTop; out vec4 o; void main() { o = vec4(vTop, 0., 0., 1.); }`;
const WALL_FS = `${HEAD}uniform sampler2D uHeight; out vec4 o; void main() { o = vec4(texelFetch(uHeight, ivec2(gl_FragCoord.xy), 0).r, 0., 0., 1.); }`;
const SURF_FS = `${HEAD}uniform sampler2D uHeight, uLevel; in vec2 vUV; out vec4 o; void main() { o = vec4(texelFetch(uHeight, ivec2(gl_FragCoord.xy), 0).r, texture(uLevel, vUV).r, 0., 1.); }`;

/* The lowest and the highest surface within 0.8 units. Where they're far apart, the picture has to look for the surface in small steps. */
const RANGE_FS = `${HEAD}${PLAN}uniform sampler2D uSurf; in vec2 vUV; out vec4 o;
void main() { float lo = 1e3, hi = -1e3; for (int y = 0; y < 9; y++) for (int x = 0; x < 9; x++) { vec2 s = textureLod(uSurf, vUV + (vec2(x, y) - 4.) * .2 / uDomain.zw, 0.).rg; float v = max(s.r, s.g); lo = min(lo, v); hi = max(hi, v); } o = vec4(lo, hi, 0., 1.); }`;

/* The light on the ground. r: the share of the sky that's visible, g: the sun, ba: the slope. */
const SHADE_FS = `${HEAD}${PLAN}
uniform sampler2D uHeight, uWall; uniform vec3 uSun; in vec2 vUV; out vec4 o;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy), m = textureSize(uHeight, 0) - 1; vec2 per = vec2(1., -1.) / uDomain.zw, cell = 2. * uDomain.zw / vec2(m + 1);
  float h = texelFetch(uHeight, q, 0).r, l = texelFetch(uHeight, max(q - ivec2(1, 0), 0), 0).r, r = texelFetch(uHeight, min(q + ivec2(1, 0), m), 0).r, u = texelFetch(uHeight, min(q + ivec2(0, 1), m), 0).r, d = texelFetch(uHeight, max(q - ivec2(0, 1), 0), 0).r;
  vec2 slope = clamp(vec2(l - r, u - d) / cell, -4., 4.); h = max(h, max(max(l, r), max(u, d)) - .08) + .02 + .055 * min(length(slope), 3.);
  float ao = 0.; for (int a = 0; a < 12; a++) { float t = (float(a) + .37) * PI / 6.; vec2 e = vec2(cos(t), sin(t)); float hor = 0., s = .15; for (int i = 0; i < 9; i++) { float z = textureLod(uWall, vUV + e * s * per, 0.).r - h; hor = max(hor, z / sqrt(z * z + s * s)); s *= 1.62; } ao += 1. - hor * hor; }
  float tangent = uSun.z / length(uSun.xy), lit = 0.; vec2 sun = normalize(uSun.xy);
  for (int k = 0; k < 4; k++) {      // the sun has some width, otherwise its light breaks up into dots where it shines along a step
    float w = (float(k) - 1.5) * .075, top = -1., s = .12, far = s; vec2 e = sun * cos(w) + vec2(-sun.y, sun.x) * sin(w);
    for (int i = 0; i < 30; i++) { float t = (textureLod(uWall, vUV + e * s * per, 0.).r - h) / s; if (t > top) { top = t; far = s; } s *= 1.17; }
    for (int i = 1; i < 12; i++) { s = far * pow(1.17, float(i) / 6. - 1.); top = max(top, (textureLod(uWall, vUV + e * s * per, 0.).r - h) / s); }      // the edge lies between two of the samples, so we look there once more
    lit += .25 - .25 * smoothstep(tangent - .10, tangent + .10, top);
  }
  o = vec4(ao / 12., lit, slope * .125 + .5);
}`;

/* uFlow: the flow before and after a change, and how far the change has come. uWay: length, gate, mouth, capacity. uPool: level of a lake now, whether the change has come there. */
const LEVEL_FS = `${HEAD}${PLAN}
uniform sampler2D uCoord, uLand; uniform vec4 uFlow[6], uWay[6], uBrim[6], uEnds[6], uPool[5], uOld, uNew; in vec2 vUV; out vec4 o;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(uCoord, q, 0), l = texelFetch(uLand, q, 0); int code = int(c.y + .5), face = (code >> 3) & 3, e = code & 7, n = code >> 5, a = int(uEnds[e].x), b = int(uEnds[e].y);
  vec4 r = uFlow[e], w = uWay[e], m = uBrim[e]; float s = c.w, side = abs(c.z), go = smoothstep(-2.5, 1.5, r.z - s), f = mix(r.x, r.y, go), own = l.x - FREE - (w.w - f) * m.z;
  float level = l.y < .5 ? uPool[n].x : -20., fall = 0., ramp = uNode[n].w + .12 + SLOPE * l.y; bool ends = n == b && s > w.x * .5;
  if (s < w.y) { if (side < w.w * .5 + .3) level = max(level, uPool[a].x); }      // in front of the gate stands the water of the lake
  else {
    if (ends && l.y < 6. && side < w.w * .5 + .3) level = max(level, uPool[b].x);      // the next lake reaches into the mouth
    if (f > .03 && l.y > -.6 && side < f * .5 + .4) {
      float x = s - w.y, falls = max(own - (ramp - FREE - (w.w - f) * m.z), 0.), z = own - falls, top = uPool[a].x - 1.7 * x * x; if (n != a) top = -20.;
      z = max(z, mix(z, top, smoothstep(f * .5 + .15, f * .5 - .45, side))); level = max(level, z);
      fall = sat((uPool[a].x - own - .12) * 1.6) * smoothstep(0., .5, x) * smoothstep(5., 1., x) + step(r.x + .1, r.y) * smoothstep(3.2, 0., abs(r.z - s - 1.2)) * .8;
      if (ends) fall += smoothstep(.0, 1.1, falls) * smoothstep(-.5, .0, z - uPool[b].x + .3);
    }
    if (f > .03 && ends && l.y < .6) fall += smoothstep(-2.8, -.1, l.y) * smoothstep(f * .5 + 1.4, f * .5 - .9, side) * .75;
  }
  o = vec4(level, sat(fall), mix(uOld[face], uNew[face], l.y < 3. ? uPool[n].y : go), f / w.w);
}`;
/* First a guess: right in every straight river, and only a jump in the lakes. Then many steps of Jacobi, made faster with Chebyshev's weights. */
const GUESS_FS = `${HEAD}${PLAN}
uniform sampler2D uCoord, uLand, uLevel; uniform vec4 uFlow[6], uEnds[6], uOld, uNew; in vec2 vUV; out vec4 o;
void main() { ivec2 q = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(uCoord, q, 0), l = texelFetch(uLand, q, 0); int e = int(c.y + .5) & 7; float f = uFlow[e].y, v = texelFetch(uLevel, q, 0).z; if (l.w < 0. && l.y > 0. && f > .03) v = mix(uNew[int(uEnds[e].z)], uNew[int(uEnds[e].w)], sat(c.z / f + .5)); o = vec4(v, v, 0., 1.); }`;
const PSI_FS = `${HEAD}
uniform sampler2D uPsi, uLevel, uWall; uniform float uOmega; in vec2 vUV; out vec4 o;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy), m = textureSize(uPsi, 0) - 1; vec4 l = texelFetch(uLevel, q, 0); if (texture(uWall, vUV).r > l.x) { o = vec4(l.z, l.z, 0., 1.); return; }
  float s = texelFetch(uPsi, min(q + ivec2(1, 0), m), 0).r + texelFetch(uPsi, max(q - ivec2(1, 0), 0), 0).r + texelFetch(uPsi, min(q + ivec2(0, 1), m), 0).r + texelFetch(uPsi, max(q - ivec2(0, 1), 0), 0).r; vec2 c = texelFetch(uPsi, q, 0).rg;
  o = vec4(uOmega * (s * .25 - c.g) + c.g, c.r, 0., 1.);
}`;
/* psi falls from the left bank to the right one, so this is the velocity: 1 where the river is as wide as its flow. */
const FLOW_FS = `${HEAD}${PLAN}
uniform sampler2D uPsi, uLevel, uWall; in vec2 vUV; out vec4 o;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy), m = textureSize(uPsi, 0) - 1; float h = 2. * uDomain.z / float(m.x + 1), x = texelFetch(uPsi, min(q + ivec2(1, 0), m), 0).r - texelFetch(uPsi, max(q - ivec2(1, 0), 0), 0).r, y = texelFetch(uPsi, max(q - ivec2(0, 1), 0), 0).r - texelFetch(uPsi, min(q + ivec2(0, 1), m), 0).r;
  vec4 l = texelFetch(uLevel, q, 0); vec2 v = vec2(-y, x) / h; float s = length(v); v *= min(1., 1.7 / max(s, 1e-4)); o = vec4(v, l.x - texture(uWall, vUV).r, l.y);
}`;
const DRIFT_FS = `${HEAD}${NOISE}${PLAN}
uniform sampler2D uOld, uFlow; uniform float uDt, uWave, uNow, uSpeed; uniform vec4 uTouch; in vec2 vUV; out vec4 o;
float beat(vec2 p, float cell) { vec2 i = floor(p / cell), f = fract(p / cell), u = f * f * (3. - 2. * f); vec4 k; for (int n = 0; n < 4; n++) { float r = hash1(i + vec2(n & 1, n >> 1) + cell * 31.); k[n] = .5 + .5 * sin(6.2832 * (r * 7. + uNow * (.55 + .5 * fract(r * 13.)))); } return mix(mix(k.x, k.y, u.x), mix(k.z, k.w, u.x), u.y); }
void main() {
  vec4 f = texture(uFlow, vUV); float speed = length(f.xy), wet = smoothstep(-.05, .06, f.z); vec2 p = place(vUV), per = vec2(1., -1.) / uDomain.zw, back = vUV - f.xy * (1. + f.w) * uSpeed * uDt * per, e = 1. / vec2(textureSize(uOld, 0));
  vec4 old = texture(uOld, back); float wave = beat(p, .34) * .55 + beat(p + 9., .8) * .45, streak = mix(old.r, wave, 1. - exp(-uDt * mix(.9, 3.2, sat(speed))));
  float rough = f.w * 1.15 + sat(speed) * smoothstep(.22, .02, f.z) * .10, foam = old.g * exp(-uDt * mix(.85, .60, sat(speed))) + uDt * rough * (1. + 1.9 * sat(speed)) * (.45 + 1.3 * smoothstep(.4, .8, beat(p + 4., .45)));
  // small waves: the water swings back to its level, and each place pulls at its neighbours
  float n = texture(uOld, back + vec2(e.x, 0.)).b + texture(uOld, back - vec2(e.x, 0.)).b + texture(uOld, back + vec2(0., e.y)).b + texture(uOld, back - vec2(0., e.y)).b, dx = uDomain.z * e.x, c = 3.4;
  float v = old.a + uWave * (c * c / (dx * dx) * (n - 4. * old.b) - old.a * mix(.55, 2.6, sat(speed)) - old.b * 1.2) + uWave * f.w * (1. - sat(speed * .5)) * 30. * (beat(p * 1.7 + 30. + uNow * vec2(1.3, .7), .7) - .5);
  vec2 t = p - uTouch.xy; v -= uTouch.z * exp(-dot(t, t) * 2.2) * uWave; float h = clamp(old.b + uWave * v, -.6, .6);
  o = vec4(streak, min(foam, 1.7), h, clamp(v, -8., 8.)) * wet;
}`;
/* The light of the water and the mist of the falls, small and soft. */
const GLOW_FS = `${HEAD}uniform sampler2D uFlow; uniform vec3 uTint; in vec2 vUV; out vec4 o;
void main() { vec4 f = texture(uFlow, vUV); float v = sat(length(f.xy)), wet = smoothstep(0., .1, f.z); o = vec4(uTint * wet * (.20 + .47 * v) + vec3(.5, .85, 1.) * f.w * .8, f.w); }`;
/* One picture that repeats without a seam: r the height of waves, gb their slope, a a web of bright lines, for foam and for the light on the ground of the water. */
const TILE_FS = `${HEAD}${NOISE}in vec2 vUV; out vec4 o;
float web(vec2 p, float n, float seed) { vec2 i = floor(p * n), f = fract(p * n); float a = 9., b = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), r = g + .5 + .42 * sin(6.2832 * hash2(mod(i + g, n) + seed)) - f; float d = length(r); if (d < a) { b = a; a = d; } else b = min(b, d); } return 1. - smoothstep(0., .30, b - a); }
void main() {
  float h = 0.; vec2 g = vec2(0.); for (int i = 0; i < 52; i++) { vec2 r = hash2(vec2(float(i) * 3.7 + 1., 5.)); float a = r.x * 6.2831853, k = mix(4., 36., pow(r.y, 1.5)); vec2 w = floor(vec2(cos(a), sin(a)) * k + .5); float A = pow(max(length(w), 1.), -1.25), t = 6.2831853 * (dot(w, vUV) + hash1(vec2(float(i), 9.))); h += A * sin(t); g += A * cos(t) * w; }
  o = vec4(h * .6 + .5, g / 16. + .5, .62 * web(vUV + h * .010, 9., 1.) + .38 * web(vUV + h * .006, 21., 7.));
}`;
const CUT_FS = `${HEAD}${PLAN}uniform vec4 uLine[24]; in vec2 vUV; out vec4 o; vec2 dot_(int i) { vec4 v = uLine[i >> 1]; return (i & 1) == 0 ? v.xy : v.zw; }
void main() { vec2 p = place(vUV), a = dot_(0); float d = 1e3, at_ = 0., sum = 0.; for (int i = 1; i < 48; i++) { vec2 b = dot_(i), m = b - a, g = p - a; float len = length(m), k = sat(dot(g, m) / max(dot(m, m), 1e-6)), z = length(g - m * k); if (z < d) { d = z; at_ = sum + k * len; } sum += len; a = b; } o = vec4(d, at_ / sum, 0., 1.); }`;

/* --------------------------------------------------------------- the picture */
const CAMERA = `
uniform vec3 uCam, uRight, uUp, uFwd, uSun, uPage; uniform vec2 uCentre, uSize; uniform float uFocal, uDark, uCell; uniform sampler2D uSurf, uShade, uGlow, uRange;
vec2 surf(vec2 p) { return textureLod(uSurf, at(p), 0.).rg; }
float top(vec2 p) { vec2 s = surf(p); return max(s.r, s.g); }
/* The mesh has cells of a quarter of a unit, so it only knows the steps roughly. On flat land, two small corrections lead to the exact surface. Where it's
   steep, the ray starts above everything and is followed from cell to cell to the first place where it goes under the surface. d: the way along the ray for one unit of height. */
vec3 exact(vec3 P, vec3 ray) {
  vec3 d = ray / -ray.z; vec2 r = textureLod(uRange, at(P.xy), 0.).rg; if (r.g - r.r < .10) { P += d * (P.z - top(P.xy)); return P + d * (P.z - top(P.xy)); }
  float run = max(length(d.xy), .05), by = uCell * 1.3 / run, z = min(r.g + .04, P.z + .9 / run), over = z; bool hit = false;
  for (int i = 0; i < 32; i++) { if (z <= top(P.xy + d.xy * (P.z - z))) { hit = true; break; } over = z; z -= by; }
  if (hit) for (int i = 0; i < 5; i++) { float m = (over + z) * .5; if (m <= top(P.xy + d.xy * (P.z - m))) z = m; else over = m; }
  P += d * (P.z - z); if (!hit) P += d * (P.z - top(P.xy)); return P;
}
/* The ground is the material of the page itself: a flat place in full light has the colour of the page. */
vec3 earth(vec2 p, vec4 sh, float wet) {
  vec2 slope = (sh.ba - .5) * 8.; vec3 n = normalize(vec3(slope * .9, 1.)); float sun = sh.g * max(dot(n, uSun), 0.) / uSun.z, sky = sh.r * (.55 + .45 * n.z), fine = noise(p * 5.) * .6 + noise(p * 13.) * .4 - .5; vec3 c;
  if (uDark > .5) { // the moon stands low, so each step that turns to it shines, and the land behind it stays dark
    float side = max(dot(n.xy, normalize(uSun.xy)), 0.); c = (uPage * .75 + vec3(.0035, .0070, .0150)) * sky + (vec3(.0125, .0225, .0460) * sun + vec3(.150, .245, .415) * side * (.45 + .55 * side)) * sh.g; c *= 1. + .16 * fine;
  }
  else { float lit = min(sun, 1.12); c = uPage * mix(vec3(.36, .42, .50), vec3(1.), lit) * mix(sky, .60 + .40 * sky, min(lit, 1.)) * (1. + .035 * fine); }      // blue shadows, but no warm light
  return c * mix(vec3(1.), uDark > .5 ? vec3(.62, .70, .80) : vec3(.70, .78, .86), wet);
}`;
/* The landscape is a mesh: each tile has 16 x 16 cells, and its corners take their height from the ground or from the water, whatever is higher. */
const GROUND_VS = `${HEAD}${PLAN}
layout(location=0) in vec2 aCell; layout(location=1) in vec2 aTile; uniform sampler2D uSurf; uniform vec3 uCam, uRight, uUp, uFwd; uniform vec2 uCentre, uSize, uJitter; uniform float uFocal; out vec3 vP;
void main() {
  vec2 p = aTile + ${TILE}. * aCell, s = textureLod(uSurf, at(p), 0.).rg; vP = vec3(p, max(s.r, s.g)); vec3 v = vP - uCam; float z = dot(v, uFwd);
  vec2 q = uCentre + vec2(dot(v, uRight), -dot(v, uUp)) / z * uFocal - uJitter; gl_Position = vec4((q.x / uSize.x * 2. - 1.) * z, (1. - q.y / uSize.y * 2.) * z, z * 1.5 - 150., z);
}`;
/* First only the depth of the mesh is drawn. Its triangles are so small that the chip would work out most pixels two or three times, so the picture itself comes after that, once for each pixel.
   spot: the place on the mesh behind a pixel, from its depth. */
const NOTHING_FS = `${HEAD}void main() {}`;
const SPOT = `
uniform sampler2D uSpot;
vec3 spot(vec2 shift) {
  float d = texelFetch(uSpot, ivec2(gl_FragCoord.xy), 0).r; if (d == 1.) discard;
  vec2 res = vec2(textureSize(uSpot, 0)), q = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / res * uSize + shift - uCentre; return uCam + (uFwd + (uRight * q.x - uUp * q.y) / uFocal) * (75. / (1.25 - d));
}`;
/* The picture before, at the place where this point was then. Mixing with it makes the edges smooth, because each picture is shifted a little. */
const KEEP = `
uniform sampler2D uOld; uniform vec3 uCam0, uRight0, uUp0, uFwd0; uniform vec2 uJitter; uniform float uKeep;
vec4 kept(vec3 P, vec4 c) { vec3 v = P - uCam0; float z = dot(v, uFwd0); vec2 b = uCentre + vec2(dot(v, uRight0), -dot(v, uUp0)) / z * uFocal, back = vec2(b.x, uSize.y - b.y) / uSize + vec2(-uJitter.x, uJitter.y) / uSize; if (any(lessThan(back, vec2(0.))) || any(greaterThan(back, vec2(1.)))) return c; return mix(c, texture(uOld, back), uKeep); }`;
/* The land. It's drawn with a small shift each time and kept, so its edges get smooth, and when nothing changes it isn't drawn any more. a: the share of land in a pixel. */
const LAND_FS = `${HEAD}${NOISE}${PLAN}${CAMERA}${SPOT}${KEEP}
uniform sampler2D uCutLine, uCoord; uniform vec3 uCur, uOk; uniform float uCut; uniform vec4 uPick; out vec4 o;
void main() {
  vec3 vP = spot(uJitter), P = exact(vP, normalize(vP - uCam)); gl_FragDepth = texelFetch(uSpot, ivec2(gl_FragCoord.xy), 0).r; vec2 uv = at(P.xy), h = surf(P.xy); vec4 c = vec4(0.);
  if (h.r >= h.g) {
    vec4 sh = texture(uShade, uv); float gap = texture(uCoord, uv).r, wet = smoothstep(.40, .0, P.z - textureLod(uSurf, uv, 0.).g) * smoothstep(.25, -.05, gap); c = vec4(earth(P.xy, sh, wet * .8), 1.); vec2 slope = (sh.ba - .5) * 8.;
    // The water shines on its banks: from the side where it's brighter
    if (uDark > .5) { vec2 e = vec2(.9, 0.) / uDomain.zw.x, e2 = vec2(0., .9) / uDomain.zw.y; vec3 near = textureLod(uGlow, uv, .6).rgb * .8 + textureLod(uGlow, uv, 2.).rgb * .9 + textureLod(uGlow, uv, 3.6).rgb * .9; float k = 1.4; vec2 dir = vec2(textureLod(uGlow, uv + e, k).g - textureLod(uGlow, uv - e, k).g, textureLod(uGlow, uv - e2, k).g - textureLod(uGlow, uv + e2, k).g); dir /= length(dir) + .015; vec3 n = normalize(vec3(slope, 1.)); c.rgb += near * vec3(.45, .80, 1.) * (.10 + .75 * max(dot(n.xy, dir), 0.) + .16 * sh.r); }
    if (uPick.x >= 0.) { vec4 k = texelFetch(uCoord, ivec2(uv * vec2(textureSize(uCoord, 0))), 0); c.rgb = mix(c.rgb, uCur, step(abs(float(int(k.y + .5) & 7) - uPick.x), .4) * smoothstep(.55, .30, abs(k.x - .42)) * smoothstep(-.3, .3, k.w - uPick.z) * smoothstep(-.3, .3, uPick.w - k.w) * uPick.y); }
  }
  if (uCut > 0.) { vec2 d = texture(uCutLine, uv).rg; float on = smoothstep(0., .04, uCut * 1.05 - d.g), core = smoothstep(.34, .20, d.r) * on; if (h.r >= h.g) c.rgb = mix(c.rgb, uOk * (uDark > .5 ? 1.7 : 1.), core) + (uDark > .5 ? uOk * .16 * exp(-d.r * 1.1) * on : vec3(0.)); }
  o = kept(P, c);
}`;
/* The gates themselves, as boxes. They're drawn together with the land. */
const PLATE_VS = `${HEAD}layout(location=0) in vec4 aPlace; layout(location=1) in vec4 aSize; uniform vec3 uCam, uRight, uUp, uFwd; uniform vec2 uCentre, uSize, uJitter; uniform float uFocal; out vec3 vP; flat out vec3 vN;
void main() {
  int f = gl_VertexID / 6, k = gl_VertexID % 6; vec2 q = vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5) * 2. - 1.; vec3 c = f == 0 ? vec3(q, 1.) : f == 1 ? vec3(q.x, 1., q.y) : f == 2 ? vec3(q.x, -1., q.y) : f == 3 ? vec3(1., q) : vec3(-1., q);
  vec3 nn = f == 0 ? vec3(0., 0., 1.) : f == 1 ? vec3(0., 1., 0.) : f == 2 ? vec3(0., -1., 0.) : f == 3 ? vec3(1., 0., 0.) : vec3(-1., 0., 0.); vec2 t = aPlace.zw, n = vec2(-t.y, t.x);
  vP = vec3(aPlace.xy + n * (aSize.x + c.x * aSize.y) + t * c.y * aSize.z, aSize.w - (c.z > 0. ? 0. : 4.6)); vN = vec3(n * nn.x + t * nn.y, nn.z); vec3 v = vP - uCam; float z = dot(v, uFwd); vec2 s = uCentre + vec2(dot(v, uRight), -dot(v, uUp)) / z * uFocal - uJitter; gl_Position = vec4((s.x / uSize.x * 2. - 1.) * z, (1. - s.y / uSize.y * 2.) * z, z * 1.5 - 150., z);
}`;
const PLATE_FS = `${HEAD}${NOISE}${PLAN}${CAMERA}${KEEP}
in vec3 vP; flat in vec3 vN; out vec4 o;
void main() {
  float up = .55 + .45 * vN.z, sun = max(dot(vN, uSun), 0.) / uSun.z, low = smoothstep(.0, 1.1, vP.z - surf(vP.xy).r + .2); vec3 c = uDark > .5 ? vec3(.085, .135, .235) * (up * .9 + sun * .75) : vec3(.40, .50, .64) * (up * .62 + min(sun, 1.2) * .52); c *= mix(.62, 1., low);
  if (uDark > .5) c += textureLod(uGlow, at(vP.xy + vN.xy * .9), 1.6).rgb * vec3(.45, .80, 1.) * (vN.z > .5 ? .25 : .9); o = kept(vP, vec4(c, 1.));
}`;
const WATER_FS = `${HEAD}${NOISE}${PLAN}${CAMERA}${SPOT}
uniform sampler2D uLand, uFlow, uDrift, uTile, uCoord, uBeds, uCutLine; uniform vec3 uShallow, uDeep, uCur, uOk; uniform float uNow, uSpeed, uCut, uLod; out vec4 o;
vec4 tile(vec2 p, float size) { return textureLod(uTile, p / size, max(0., uLod - log2(size))); }
vec3 sky(vec3 r) { float up = max(r.z, 0.); vec2 q = r.xy / (up + .25) - vec2(-.35, -.95); float big = exp(-dot(q, q) * 2.2); return uDark > .5 ? vec3(.010, .020, .045) + vec3(.16, .30, .52) * big : vec3(.55, .70, .86) + vec3(.9) * big; }
/* A picture that moves with the water: two copies that start again in turns, so no place is ever torn far apart. */
vec4 carried(vec2 p, vec2 v, float size, float len) { float t = uNow / len + noise(p * .35) * 2.; vec2 ph = fract(vec2(t, t + .5)); vec4 a = tile(p - v * uSpeed * len * (ph.x - .5) + floor(t) * 2.7, size), b = tile(p - v * uSpeed * len * (ph.y - .5) + floor(t + .5) * 2.7 + 4., size); return mix(a, b, abs(2. * ph.x - 1.)); }
void main() {
  vec4 land = texelFetch(uLand, ivec2(gl_FragCoord.xy), 0); if (land.a > .996) discard;
  vec3 vP = spot(vec2(0.)), ray = normalize(vP - uCam), W = exact(vP, ray); vec2 h = surf(W.xy); if (h.r >= h.g) { o = vec4(land.a > .25 ? land.rgb / land.a : earth(W.xy, texture(uShade, at(W.xy)), .8) + (uDark > .5 ? textureLod(uGlow, at(W.xy), 1.).rgb * vec3(.2, .38, .5) : vec3(0.)), 1.); return; }
  vec2 uv = at(W.xy), e = vec2(1.) / vec2(textureSize(uDrift, 0)); vec4 f = texture(uFlow, uv), d = texture(uDrift, uv); vec2 v = f.xy; float speed = length(v), fall = f.w, lev = h.g;
  // The surface: the fall itself, waves of the lakes, and the fine picture that the river carries
  float k = .16; vec2 sx = surf(W.xy + vec2(k, 0.)), sx2 = surf(W.xy - vec2(k, 0.)), sy = surf(W.xy + vec2(0., k)), sy2 = surf(W.xy - vec2(0., k)); vec2 big = clamp(vec2(max(sx2.g, lev - 1.) - max(sx.g, lev - 1.), max(sy2.g, lev - 1.) - max(sy.g, lev - 1.)) / (2. * k), -2.2, 2.2);
  if (length(big) < .3) W = uCam + ray * ((uCam.z - lev) / -ray.z); vec2 wave = vec2(texture(uDrift, uv - vec2(e.x, 0.)).b - texture(uDrift, uv + vec2(e.x, 0.)).b, texture(uDrift, uv + vec2(0., e.y)).b - texture(uDrift, uv - vec2(0., e.y)).b) / (2. * uDomain.z * e.x);
  float run = sat(speed * 1.1); vec2 dir = speed > .03 ? v / speed : vec2(1., 0.), side = vec2(-dir.y, dir.x), rc = texture(uCoord, uv).zw, go = vec2(rc.y - uNow * uSpeed, rc.x), go2 = vec2(rc.y - uNow * uSpeed * 1.22, rc.x);
  float inside = run * smoothstep(.2, -.3, texture(uBeds, uv).w) * smoothstep(-2.5, -.2, texture(uBeds, uv).y); vec4 a = tile(go * vec2(.20, 1.), 7.), b = tile(go2 * vec2(.26, 1.) + 3., 4.4), l1 = tile(W.xy + uNow * vec2(.22, .15), 19.), l2 = tile(W.xy - uNow * vec2(.13, -.18) + 3.3, 13.), m1 = carried(W.xy, v, 9., 1.2);
  vec2 ga = (a.gb - .5) * vec2(.20, 1.) * .60 + (b.gb - .5) * vec2(.26, 1.) * .42, fine = (dir * ga.x + side * ga.y) * inside * 1.15 + (m1.gb - .5) * run * (1. - inside) * .6 + (l1.gb + l2.gb - 1.) * mix(.30, .08, run); vec3 n = normalize(vec3(big + wave * 1.1 + fine, 1.));
  // Through the surface down to the ground
  vec3 in_ = refract(ray, normalize(vec3(big * .3 + wave * .8 + fine * .9, 1.)), .75); float deep = max(lev - h.r, 0.); vec2 bed = W.xy + in_.xy / -in_.z * deep; float real = max(lev - surf(bed).r, 0.); bed = W.xy + in_.xy / -in_.z * real; real = max(lev - surf(bed).r, 0.);
  vec4 bs = texture(uShade, at(bed)); float web = min(tile(bed + uNow * vec2(.24, .13), 12.).a, tile(bed - uNow * vec2(.16, .20) + 1.7, 10.).a), light = 1. + (web * 1.9 - .20) * smoothstep(.05, .5, real) * exp(-real * .55);
  float path = real * 1.32; vec3 take = exp(-vec3(1.45, .27, .12) * path * 1.05), under = earth(bed, bs, 1.) * mix(1., light, bs.g);
  float F = .02 + .98 * pow(1. - max(dot(-ray, n), 0.), 5.); vec3 R = reflect(ray, n), H = normalize(uSun - ray); float nh = max(dot(n, H), 0.), glint = uDark > .5 ? pow(nh, 420.) * 1.1 : pow(nh, 700.) * 22. + pow(nh, 80.) * .5;
  // Foam: a web that the water carries. The more foam, the more of the web is closed. A fall is a veil of threads
  float web2 = mix(m1.a, max(a.a * .8, b.a), inside), cloud = noise(W.xy * 1.9 - v * uNow * 1.5) * .6 + noise(W.xy * 4.7) * .4, amount = min(d.g, 1.) * .8 + f.w * .30 + smoothstep(.12, .0, real) * .10, foam = smoothstep(.0, .66, amount * 1.18 - (1. - web2) * .55 - cloud * .42);
  float steep = smoothstep(.40, .85, length(big)); vec2 th = vec2(rc.x * 3.4, rc.y * .50 - uNow * 4.); float thread = noise(th) * .60 + noise(th * vec2(2.6, 1.6) + 7.) * .40; foam = max(foam * (1. - steep), steep * smoothstep(1.02, .30, thread + .62 - .75 * sat(f.w)) * (.35 + .65 * smoothstep(.0, .5, f.w))); n = normalize(n + vec3(side * (thread - .5) * steep * .9, 0.));
  float body = 1. - exp(-real * .85), sun = mix(.45, 1., bs.g); vec3 deepC = mix(uShallow, uDeep, 1. - exp(-real * .55)), c; vec3 mist = vec3(1.) * (textureLod(uGlow, uv, 1.6).a * .55 + textureLod(uGlow, uv, 3.).a * .4);
  if (uDark > .5) {
    float live = .30 + .80 * smoothstep(.34, .74, mix(d.r, a.r * .55 + b.r * .45, inside * .55)) + .55 * smoothstep(.35, 1., b.a) * inside; vec3 glow = mix(uCur, uShallow, .35 + .5 * run) * (.05 + .15 * (1. - run) * (.62 + .30 * smoothstep(.30, .80, l1.r * .5 + l2.r * .5) + 1.5 * web * (.35 + .65 * exp(-real * .3))) + .62 * run * live) * (.35 + .65 * body);
    under += textureLod(uGlow, uv, 1.).rgb * vec3(.30, .52, .62) * (1. - body); c = under * take * mix(1., .55, body) + deepC * body * .040 + glow + sky(R) * (F * 3. + .06) + vec3(.55, .8, 1.) * glint * .10 * bs.g; c = mix(c, vec3(.62, .90, 1.) * (.62 + .38 * bs.g), sat(foam) * .92); c += vec3(.35, .75, .95) * mist * .16;
  } else {
    c = under * take * (1. - body * .62) + deepC * body * .74 * sun; c *= 1. + (d.r - .5) * .22 * run; c = c * (1. - F) + sky(R) * F * 1.6 + vec3(1.) * glint * .5 * bs.g;
    vec3 white = vec3(.93, .97, 1.) * (.86 + .14 * bs.g) * (.90 + .16 * thread * steep + .10 * (1. - steep)); c = mix(c, white, sat(foam) * .95); c = mix(c, vec3(.96, .985, 1.), sat(mist * .30));
  }
  if (uCut > 0.) { vec2 g = texture(uCutLine, uv).rg; float on = smoothstep(0., .04, uCut * 1.05 - g.g); c = mix(c, uOk * (uDark > .5 ? 1.7 : 1.), smoothstep(.34, .20, g.r) * on) + (uDark > .5 ? uOk * .16 * exp(-g.r * 1.1) * on : vec3(0.)); }
  o = vec4(land.rgb + (1. - land.a) * c, 1.);
}`;
const DOWN_FS = `${HEAD}uniform sampler2D uTex; uniform float uOver; in vec2 vUV; out vec4 o;
void main() { vec2 e = 1. / vec2(textureSize(uTex, 0)); vec3 c = texture(uTex, vUV).rgb * 4.; for (int i = 0; i < 4; i++) c += texture(uTex, vUV + e * (vec2(i & 1, i >> 1) * 2. - 1.)).rgb; c /= 8.; float m = max(max(c.r, c.g), c.b); o = vec4(c * smoothstep(uOver, uOver * 2. + .001, m), 1.); }`;
const OUT_FS = `${HEAD}${FILM}
uniform sampler2D uTex, uB1, uB2, uB3; uniform float uBloom; uniform vec2 uSize; uniform vec3 uPage; in vec2 vUV; out vec4 o;
void main() { vec3 c = texture(uTex, vUV).rgb; if (uBloom > 0.) c += (texture(uB1, vUV).rgb * .45 + texture(uB2, vUV).rgb * .3 + texture(uB3, vUV).rgb * .25) * uBloom; o = vec4(intoPage(film(c), vUV, uSize, uPage, min(uSize.x, uSize.y) * .16), 1.); }`;
