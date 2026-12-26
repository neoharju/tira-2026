/* All shaders of the birch. bake: bark, leaf, snow and noise are drawn once into textures. branch: tubes along Bezier curves that melt into
   each other at the forks. leaf: bent leaves with light that shines through them. land: the snow. lit: the shadow of the tree on the snow. air: sky,
   hills and mist. veil: the shadow of the tree in the air. picture: all of it together in one last pass. */
"use strict";

/* ------------------------------------------------------------------- bake */
const TILE = `
float th(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec4 th4(vec2 p) { vec4 q = fract(vec4(p.xyxy) * vec4(.1031, .1030, .0973, .1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
/* noise that repeats after per cells */
float tn(vec2 p, vec2 per, float seed) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.); vec2 a = mod(i, per) + seed, b = mod(i + 1., per) + seed; return mix(mix(th(a), th(vec2(b.x, a.y)), u.x), mix(th(vec2(a.x, b.y)), th(b), u.x), u.y); }
float tf(vec2 p, vec2 per, float seed, int n) { float a = .5, s = 0., w = 0.; for (int i = 0; i < n; i++) { s += a * tn(p, per, seed + float(i) * 17.); w += a; p *= 2.; per *= 2.; a *= .5; } return s / w; }

/* the same with slopes instead of values in the corners, which has no blocks */
float gn(vec2 p, vec2 per, float seed) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.); float v[4]; for (int k = 0; k < 4; k++) { vec2 c = vec2(k & 1, k >> 1); float a = 6.2831853 * th(mod(i + c, per) + seed); v[k] = dot(vec2(cos(a), sin(a)), f - c); } return .5 + .72 * mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y); }
float gf(vec2 p, vec2 per, float seed, int n) { float a = .5, s = 0., w = 0.; for (int i = 0; i < n; i++) { s += a * gn(p, per, seed + float(i) * 17.); w += a; p *= 2.; per *= 2.; a *= .5; } return s / w; }`;

/* r: soft clouds, g: cracks, b: other clouds, a: fine grain */
const NOISE_FS = `${HEAD}${TILE}in vec2 vUV; out vec4 o; void main() {
  float r = 1.; vec2 p = vUV * 9., i = floor(p); float a = 9., b = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = i + vec2(x, y); vec4 h = th4(mod(g, 9.) + 5.); float d = length(g + .15 + .7 * h.xy - p + .35 * (tf(vUV * 16., vec2(16.), 3., 2) - .5)); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  o = vec4(gf(vUV * 4., vec2(4.), 1., 6), smoothstep(.02, .30, b - a), gf(vUV * 6., vec2(6.), 71., 5), tf(vUV * 64., vec2(64.), 31., 2));
}`;

/* The bark, once around in x and twice as long in y. It's drawn in layers, because one shader with all of them needs seconds to compile.
   r: how dark (the darkest layer counts), g: how much a layer lowers the tone, a: height (the layers add up). BARK_FS then makes the slopes. */
const REP = `const vec2 REP = vec2(1., 2.);`;
const MARKS_FS = `${HEAD}${TILE}${REP}in vec2 vUV; out vec4 o; uniform vec4 uCells, uShape; uniform vec2 uKind;
/* short horizontal marks (lenticels): cells for each unit and the longest and shortest length, thickness, which share of the cells has one, how dark */
void main() {
  vec2 p = vUV * REP, n = uCells.xy, i = floor(p * n); float ink = 0., up = 0., seed = uKind.x;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = i + vec2(x, y), w = mod(g, n * REP); vec4 h = th4(w + seed), k = th4(w + seed + 91.); if (h.x > uShape.z) continue;
    vec2 d = p - (g + .5 + (h.yz - .5) * .8) / n; float L = mix(uCells.z, uCells.w, h.w * h.w), T = mix(uShape.x, uShape.y, k.x) * (.75 + .5 * h.w), e = d.x / L; if (abs(e) > 1.35) continue;
    d.y += (k.y - .5) * .10 * d.x + (th(w + floor(p.x * 90.) * .37) - .5) * T * .5 + sin(p.x * 60. + k.z * 40.) * T * .28;
    float t = T * sqrt(max(1. - e * e, 0.)) * (.80 + .30 * sin(d.x * 210. + k.w * 30.)), m = t < .0004 ? 0. : 1. - smoothstep(t * .45, t + .0012, abs(d.y));
    ink = max(ink, m * uKind.y * (.72 + .28 * k.z)); up += (.55 * exp(-pow(max(abs(d.y) - t, 0.) / (T * 1.5), 2.)) * smoothstep(1.3, .5, abs(e)) * (1. - m) - m * .75) * uKind.y;
  }
  o = vec4(ink, 0., 0., up);
}`;
/* thin sheets of bark whose lower edge has come off and rolls up a little, and the fibres and clouds of the whole bark */
const PEEL_FS = `${HEAD}${TILE}${REP}in vec2 vUV; out vec4 o; void main() {
  vec2 p = vUV * REP, n = vec2(2., 4.5), i = floor(p * n); float ink = 0., up = 0., tone = 0., wave = .018 * (tn(p * vec2(18., 4.), vec2(18., 8.), 7.) - .5) + .007 * (tn(p * vec2(56., 6.), vec2(56., 12.), 8.) - .5);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = i + vec2(x, y), c = mod(g, n * REP); vec4 h = th4(c + 301.), k = th4(c + 377.); if (h.x > .52) continue;
    vec2 d = p - (g + .5 + (h.yz - .5) * .75) / n; float L = mix(.09, .26, h.w), e = d.x / L; if (abs(e) > 1.) continue; float ends = smoothstep(1., .55, abs(e)), s = d.y + (k.y - .5) * .16 * d.x + wave, w = .011 * ends; if (w < .0005) continue;
    up += ends * (1.5 * exp(-pow((s - w * .8) / (w * .75), 2.)) - 1.1 * exp(-pow((s + w * .8) / (w * .8), 2.))); ink = max(ink, ends * .72 * exp(-pow((s + w * .55) / (w * .42), 2.))); tone = max(tone, ends * .22 * smoothstep(-.12, 0., s) * step(s, 0.));
  }
  float fibre = tf(p * vec2(5., 120.), vec2(5., 240.), 21., 3), cloud = tf(p * vec2(3., 4.), vec2(3., 8.), 41., 5); o = vec4(ink, tone + .20 * cloud + .12 * fibre, 0., up + .30 * (fibre - .5) + .9 * (cloud - .5));
}`;
const BARK_FS = `${HEAD}uniform sampler2D uT; in vec2 vUV; out vec4 o; void main() {
  vec2 e = vec2(1. / 1024., 1. / 2048.); vec4 c = texture(uT, vUV); float x = texture(uT, vUV + vec2(e.x, 0.)).a - texture(uT, vUV - vec2(e.x, 0.)).a, y = texture(uT, vUV + vec2(0., e.y)).a - texture(uT, vUV - vec2(0., e.y)).a;
  o = vec4(sat(c.r), sat(1. - c.g * 1.6), sat(.5 - .16 * x), sat(.5 - .16 * y));
}`;

/* One birch leaf: x across, y from the stalk to the tip. r: distance to the edge, g: veins, ba: slope of the blade */
const LEAF_FS = `${HEAD}${TILE}in vec2 vUV; out vec4 o;
float saw(float x) { x = fract(x); return x < .72 ? x / .72 : (1. - x) / .28; }
float blade(vec2 p) { float t = (p.y - .15) / .83; if (t <= 0. || t >= 1.) return -.2; float w = 1.00 * pow(t, .56) * pow(1. - t, 1.32); float q = sqrt(4. * t * (1. - t)); w += q * (.034 * (saw(t * 6.5 + .1) - .45) + .012 * (saw(t * 23.) - .5)); return (w - abs(p.x)) * .85; }
float vein(vec2 p, out float puff) {
  float t = (p.y - .15) / .83, x = abs(p.x), a = 1. - smoothstep(.004, .013, x * (1. + t)), q = (t - x * 1.05 + x * x * .9 - .035) * 7.6 + (p.x > 0. ? .28 : 0.), f = abs(fract(q) - .5) * 2.; puff = 1. - pow(f, 4.); puff *= smoothstep(0., .05, x);
  float side = (1. - smoothstep(.0, .13, 1. - f)) * smoothstep(-.1, .2, q) * (1. - .6 * smoothstep(.05, .30, x)); return max(a * smoothstep(1.02, .7, t), side * .72 * step(0., t));
}
float high(vec2 p) { float u, v = vein(p, u); return u * .020 - v * .010 - abs(p.x) * .06 + .006 * tn(p * 22., vec2(99.), 4.); }
void main() {
  vec2 p = vec2(vUV.x - .5, vUV.y); float d = blade(p), stalk = (p.y > .005 && p.y < .24) ? .0170 - abs(p.x + .012 * sin(p.y * 14.)) : -.2; float u, v = vein(p, u); vec2 e = vec2(1. / 256., 0.);
  o = vec4(sat(.5 + 4. * max(d, stalk)), p.y < .15 ? 1. : v, sat(.5 - 9. * (high(p + e.xy) - high(p - e.xy))), sat(.5 - 9. * (high(p + e.yx) - high(p - e.yx))));
}`;

/* The outlines of four ranges of hills, the far ones in r. One texture for all of them, because only the direction counts. */
const HILLS_FS = `${HEAD}${TILE}in vec2 vUV; out vec4 o;
float range(float x, float f, float s) { return gf(vec2(x * f, .37 + s), vec2(97.), s, 5) - .5; }
void main() { float x = vUV.x * 3. - 1.5; o = vec4(.112 - .055 * x + .16 * range(x, 2.1, 3.), .078 - .075 * x + .13 * range(x, 2.9, 11.), .050 - .015 * x + .095 * range(x, 3.7, 23.), .018 + .030 * x + .060 * range(x, 4.3, 41.)); }`;

/* The snow: r height, gb slope, a fine relief. One tile is 14 units wide. */
const SNOW_FS = `${HEAD}${TILE}in vec2 vUV; out vec4 o;
float crest(float n) { n = 1. - abs(2. * n - 1.); return n * n * n; }
float high(vec2 p) {
  vec2 q = p + .09 * vec2(tn(p * 4., vec2(4.), 3.), tn(p * 4., vec2(4.), 9.)), w = p + .035 * vec2(tn(p * 11., vec2(11.), 13.), tn(p * 11., vec2(11.), 19.));
  float a = gf(q * vec2(4., 5.), vec2(4., 5.), 1., 2), b = gn(q * vec2(9., 13.), vec2(9., 13.), 23.), where = smoothstep(.36, .62, gn(p * vec2(5., 7.), vec2(5., 7.), 61.)), c = crest(gn(w * vec2(7., 17.), vec2(7., 17.), 71.)), d = crest(gn(w * vec2(17., 47.), vec2(17., 47.), 83.));
  return a * .92 + b * .10 + (c * .030 + d * .003) * where + tf(p * vec2(60., 90.), vec2(60., 90.), 27., 2) * .0016;
}
void main() { vec2 e = vec2(1. / 1024., 0.); float h = high(vUV); o = vec4(h, (high(vUV + e.xy) - high(vUV - e.xy)) / (2. * e.x * 14.), (high(vUV + e.yx) - high(vUV - e.yx)) / (2. * e.x * 14.), tf(vUV * vec2(90., 130.), vec2(90., 130.), 5., 3)); }`;

const VIEW = `
uniform vec4 uView, uPool; uniform vec2 uYaw;
/* The scene melts into the page on all four sides, each one on its own, so that no oval can be seen: 1 in the middle, 0 at the border. */
float pool(vec2 uv) { vec2 d = abs(uv - uPool.xy) / vec2(uPool.z, uv.y < uPool.y ? uPool.y : uPool.w), f = cos(min(d, 1.) * PI * .5); f = sat(1. - pow(1. - f * f, vec2(2.2))); return f.x * f.y; }
/* the line of sight through a point of the picture, one unit deep */
vec3 sight(vec2 uv) { vec2 q = (uv * 2. - 1.) * uView.xy + uView.zw; return vec3(q.x * uYaw.y - uYaw.x, q.y, -q.x * uYaw.x - uYaw.y); }`;

/* ------------------------------------------------------------------ light */
const LIGHT = `
uniform vec3 uEye, uSun, uSunC, uSkyE, uSnowE, uGlowE, uGlowD, uFillE, uFillD, uCur, uHot, uFar; uniform highp sampler2DShadow uShadow; uniform mat4 uSunM; uniform vec4 uLamp[10]; uniform float uLamps, uNight, uTurn;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
/* ten places in a circle, for soft shadows */
const vec2 DISC[10] = vec2[10](vec2(0.2236, 0.0000), vec2(-0.2856, 0.2616), vec2(0.0437, -0.4981), vec2(0.3600, 0.4695), vec2(-0.6606, -0.1168), vec2(0.6257, -0.3980), vec2(-0.2093, 0.7786), vec2(-0.3992, -0.7686), vec2(0.8660, 0.3163), vec2(-0.9009, 0.3719));
/* the share of the sun that reaches p, with a soft edge */
float lit(vec3 p, vec3 n, float soft) {
  vec3 q = (uSunM * vec4(p + n * .012, 1.)).xyz * .5 + .5; float a = .6 * ign(gl_FragCoord.xy) + uTurn, s = 0.; mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a)) * soft;
  for (int i = 0; i < 10; i++) s += texture(uShadow, vec3(q.xy + m * DISC[i], q.z - .0012));
  return s / 10.;
}
/* the light from everywhere else: the sky above, the snow below, the bright mist on the side of the sun, and the snow in front of the tree */
vec3 around(vec3 n) { float g = sat(.5 + .5 * dot(n, uGlowD)), f = sat(.5 + .5 * dot(n, uFillD)); return mix(uSnowE, uSkyE, .5 + .5 * n.y) + uGlowE * g * g * g + uFillE * f * f; }
/* Bright values are squeezed before the four samples of a pixel are averaged, otherwise bright edges get stairs. unsqueeze() is in the last pass. */
vec3 squeeze(vec3 c) { return c / (1. + max(c.r, max(c.g, c.b))); }
float ggx(float nh, float nl, float nv, float a) { float d = nh * nh * (a * a - 1.) + 1.; float D = a * a / (PI * d * d), k = a * .5; return D * .25 / ((nl * (1. - k) + k) * (nv * (1. - k) + k)); }
/* the points of light on the running calls shine on what is near them */
vec3 lamps(vec3 p, vec3 n, float wrap) { vec3 s = vec3(0.); int m = int(uLamps); for (int i = 0; i < 10; i++) { if (i >= m) break; vec3 d = uLamp[i].xyz - p; float q = dot(d, d); s += uCur * uLamp[i].w * (wrap + (1. - wrap) * sat(dot(n, d) / sqrt(q + 1e-5))) / (1. + q * 260. + q * q * 9000.); } return s; }`;

/* The height of the snow, with a small mound at the trunk */
const RELIEF = `
uniform sampler2D uSnow; uniform float uFlat, uMound;
float relief(vec2 q) { float rho = dot(q, q); vec4 a = textureLod(uSnow, q / 14. + .5, 2.); return (a.r - uFlat) * .92 * smoothstep(.02, 1.6, rho) + uMound * exp(-rho / .110) * (1. + .10 * sin(atan(q.y, q.x) * 2. + 4.)); }`;

/* --------------------------------------------------------------- branches */
const CURVES = `
uniform highp sampler2D uNodes; vec4 node(int n, int k) { return texelFetch(uNodes, ivec2(k, n), 0); }
vec3 bez(vec3 a, vec3 b, vec3 c, vec3 d, float t) { float u = 1. - t; return u * u * u * a + 3. * u * u * t * b + 3. * u * t * t * c + t * t * t * d; }
vec3 dbez(vec3 a, vec3 b, vec3 c, vec3 d, float t) { float u = 1. - t; return 3. * (u * u * (b - a) + 2. * u * t * (c - b) + t * t * (d - c)); }`;

/* A row of uNodes: 0 P0 and the radius there, 1 P1 and the radius at the end, 2 P2 and how long it is now, 3 P3 and the size of its bud,
   4 the full length, the scale of the bark, a random number and the length of the bud, 5 glow, how far it steps back, where the pulse is and how
   strong, 6 the branches at its start (or -1), w: how far from both ends it melts into others, 7 the ones at its end, w: where on the branch below it leaves,
   8 glow and stepping back of the branch below, so that both begin softly at the fork */
const BRANCH_VS = `${HEAD}${CURVES}
layout(location = 0) in vec2 aRing; uniform mat4 uVP; uniform float uPlain; uniform int uFirst; centroid out vec3 vP, vN, vT; out vec4 vS; out float vR; out vec2 vMood; flat out vec4 vF, vG; flat out float vR1;
/* The thickness along a branch: its own one, and near the end that of the branch which goes on from there. */
float fat(float a, float b, float t) { return mix(a * 1.03, b, smoothstep(.42, 1., t)); }
/* the distance of p to the surface of branch j, and the way out of it */
vec4 tube(int j, vec3 p, float t) {
  vec4 a = node(j, 0), b = node(j, 1), c = node(j, 2), d = node(j, 3); float end = min(c.w / node(j, 4).x, 1.); t = min(t, end);
  for (int i = 0; i < 2; i++) { vec3 q = bez(a.xyz, b.xyz, c.xyz, d.xyz, t), v = dbez(a.xyz, b.xyz, c.xyz, d.xyz, t); t = clamp(t + dot(p - q, v) / max(dot(v, v), 1e-6), 0., end); }
  vec3 w = p - bez(a.xyz, b.xyz, c.xyz, d.xyz, t); float l = length(w); return vec4(w / max(l, 1e-5), l - fat(a.w, b.w, t));
}
void main() {
  int n = gl_InstanceID + uFirst; vec4 a = node(n, 0), b = node(n, 1), c = node(n, 2), d = node(n, 3), e = node(n, 4), f = node(n, 5);
  if (e.x <= 0.) { gl_Position = vec4(0., 0., 2., 1.); return; }
  float L = e.x, len = c.w, bud = d.w, budL = e.w, cap = mix(b.w * .85, budL, bud), x = aRing.x, all = len + cap, s = all * (.5 - .5 * cos(PI * x)), t = min(s / L, min(len / L, 1.)), over = max(s - len, 0.);
  vec3 C = bez(a.xyz, b.xyz, c.xyz, d.xyz, t), T = normalize(dbez(a.xyz, b.xyz, c.xyz, d.xyz, t)); C += T * over;
  vec3 B = normalize(cross(T, vec3(0., 0., 1.))), A = cross(B, T); float th = aRing.y * 2. * PI; vec3 out1 = A * cos(th) + B * sin(th);
  /* the radius along the branch, with the round end or the bud, and with small bumps */
  float r = fat(a.w, b.w, s / max(len, 1e-3)), q = over / max(cap, 1e-4), y = sat((s - len + .08 * cap) / (1.08 * cap)), bulb = cap * .205 * pow(sin(PI * pow(y, .70)), .86); vR1 = max(cap, 1e-3);
  r *= 1. + .05 * sin(s * 31. / max(a.w * 40., 1.) + e.z * 40. + 2. * sin(th + e.z * 9.)) * step(1e-4, over + len - s); float tip = b.w * sqrt(max(1. - q * q, 0.)); r = s < len ? max(r, bulb * sat(bud * 1.6)) : mix(tip, bulb, sat(bud * 1.6));
  /* a fine scar where one call ends and the next one goes on */
  float ringA = node(n, 7).w > .985 ? exp(-pow(s / (a.w * .50), 2.)) : 0., ringB = bud < .3 && node(n, 7).x >= 0. ? exp(-pow((s - len) / (b.w * .50), 2.)) : 0., ring = max(ringA, ringB); r *= 1. + .055 * ring;
  if (n == 0) { float h = max(s - .13, 0.); r *= 1. + .34 * exp(-h / .080) + .20 * exp(-h / .30) + .13 * exp(-h / .12) * cos(th * 5. + 1.1); }
  vec3 p = C + out1 * r, m = out1; float seam = 0.;
  vec4 near0 = node(n, 6); if (uPlain < .5 && (s < floor(near0.w) * .001 || len - s < fract(near0.w) * 2.)) {
    /* Near a fork the vertex moves onto the smooth union of all branches there, so they grow out of each other without an edge. */
    bool start = s < .5 * all; vec4 near = start ? near0 : node(n, 7); float own = 1.; vec4 F = vec4(m, 0.); if (!start) near.x = -1.; if (!start && bud > .5) near = vec4(-1.);
    for (int k = 0; k < 2; k++) {
      F = vec4(m, 0.); own = 1.; if (k > 0) { vec4 g = tube(n, p, t); if (s < len) F = g; }
      for (int i = 0; i < 3; i++) { int j = int(near[i]); if (j < 0) continue; float from = start && i == 0 ? node(n, 7).w : 0.; vec4 g = tube(j, p, from); float w = 1.15 * min(fat(a.w, b.w, t), fat(node(j, 0).w, node(j, 1).w, from)) + .003, h = clamp(.5 + .5 * (g.w - F.w) / w, 0., 1.); F = vec4(normalize(mix(g.xyz, F.xyz, h) + 1e-6), mix(g.w, F.w, h) - w * h * (1. - h)); own *= h; }
      p -= F.xyz * F.w * smoothstep(.22, .46, own);
    }
    m = F.xyz; seam = 1. - own;
  }
  vP = p; vN = m; vT = T; vS = vec4(s, aRing.y, seam, r); vR = ring; vF = f; vMood = mix(node(n, 8).xy, f.xy, smoothstep(.0, .20, s)); vG = vec4(e.y, e.z, bud, len); gl_Position = uVP * vec4(p, 1.);
}`;
const BRANCH_FS = `${HEAD}${LIGHT}
${RELIEF}uniform sampler2D uBark, uNoise; uniform vec3 uWhite, uInk, uTwig, uBud, uSnowL; centroid in vec3 vP, vN, vT; in vec4 vS; in float vR; in vec2 vMood; flat in vec4 vF, vG; flat in float vR1; out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vP), T = normalize(vT - N * dot(vT, N)), S = cross(T, N); float r = vS.w, s = vS.x, along = sat((s - vG.w + .08 * vR1) / (1.08 * vR1)), bud = sat(vG.z * 2.5) * smoothstep(.0, .06, along);
  vec2 uv = vec2(vS.y + vG.y * 3.7, s * vG.x + vG.y * 5.3); vec4 k = texture(uBark, uv), nz = texture(uNoise, vec2(vS.y * 2., s * 1.3 + vG.y)), n2 = texture(uNoise, vP.xy * vec2(1.9, 1.3) + vP.z);
  float thin = smoothstep(.036, .016, r), seam = smoothstep(.16, .52, vS.z + (n2.r - .5) * .30), foot = smoothstep(.42, .0, vP.y + (nz.r - .5) * .70) * (.35 + .65 * smoothstep(.95, .35, nz.g)) * smoothstep(.40, .62, n2.b + .25 * nz.b), scar = vR * (.35 + .65 * smoothstep(.25, .75, abs(fract(s / r * 2.6) - .5) * 2.));
  N = normalize(N + (S * (k.b - .5) + T * (k.a - .5)) * mix(2.8, 1., thin) * (1. - bud) + (S * (n2.r - .5) + T * (n2.b - .5)) * .7 * max(seam, foot) * (1. - bud));
  float ink = max(max(k.r * mix(1., .50, thin), seam * mix(.78, .50, thin)), max(foot * .62, scar * mix(.52, .40, thin))) * (1. - bud); vec3 col = mix(uWhite * (1. + (k.g - .72) * .9), uTwig, thin * .72); col = mix(col, uInk, ink);
  /* The scales of a bud: three pairs that lie over each other, each one turned by a quarter. in1: how far inside its scale a point is, k: which one */
  if (bud > .01) {
    float th = vS.y * 6.2832 + vG.y * 9., in1 = 1., k = 3.; for (int i = 0; i < 3; i++) { float q = abs(fract((th + float(i) * 1.5708) / PI) - .5) * 2., top = vec3(.30, .52, .76)[i] - vec3(.20, .24, .26)[i] * q * q; if (along < top) { in1 = (top - along) / .30; k = float(i); break; } }
    float rim = exp(-in1 * in1 * 60.), under = k > .5 ? 1. - .45 * exp(-pow(max(along - vec3(.10, .28, .50)[int(k) - 1], 0.) / .07, 2.)) : 1.; vec3 leafy = mix(mix(uTwig, uBud, .68), uBud, smoothstep(0., 3., k)) * (.84 + .16 * rim) * under; col = mix(col, leafy, bud); N = normalize(N + T * (.16 * rim - .06) * bud);
  }
  float nl = dot(N, uSun), nv = max(dot(N, V), .02), sh = lit(vP, normalize(vN), .0055), ao = (1. - .45 * seam) * (.42 + .58 * smoothstep(.06, .40, vP.y)) * (1. - .25 * ink); vec3 H = normalize(V + uSun);
  vec3 c = col * (around(N) * ao + uSunC * sh * (.10 + .72 * sat(nl)) * smoothstep(-.04, .30, nl)); float F = .04 + .96 * pow(1. - sat(dot(V, H)), 5.);
  c += uSunC * sh * F * ggx(sat(dot(N, H)), max(nl, 0.), nv, mix(.32, .55, ink)) * max(nl, 0.) * .7; c += around(reflect(-V, N)) * (.02 + .26 * pow(1. - nv, 5.)) * ao * (1. - .6 * ink);
  c += uSunC * col * .40 * pow(1. - nv, 3.) * sat(.35 + .65 * dot(-V, uSun)) * sh * smoothstep(-.1, .5, nl); c += col * lamps(vP, N, .35) * 2.2;
  float line = vF.w * exp(-pow((s - vF.z) / .05, 2.)); c += uCur * line * (.30 + .5 * nv) * (1. - .6 * ink); c += uSunC * uBud * (.25 + .75 * sh) * (sat(.35 - nl) * along * .55 + uNight * (.10 + .55 * along * (1. - .55 * nv))) * bud;
  vec3 hot = (uHot * (.38 + 1.35 * nv * nv) + mix(vec3(.10), vec3(.30, .42, .46), uNight) * pow(nv, 4.)) * (1. - .78 * ink) + uHot * .5 * pow(1. - nv, 3.) * uNight; c = mix(c, hot + c * .20, vMood.x); c = mix(c, uFar, vMood.y);
  /* the snow lies against the trunk, and some of it clings to the bark */
  float deep = 1.; if (vP.y < .30) {
    float h = vP.y - relief(vP.xz) - .016 * (n2.r - .5), cling = smoothstep(.075, .010, h + .110 * (nz.b - .5) + .040 * (nz.r - .5)); vec3 M = normalize(N + vec3(0., .9, 0.)), bright = min(uSnowL, vec3(uSnowL.b));
    c = mix(c, uWhite * around(M) * (.80 + .20 * smoothstep(.0, .05, h)) + bright * sh * 1.1 * sat(dot(M, uSun)), cling * .90); deep = smoothstep(-.004, .004, h);
  }
  o = vec4(squeeze(c), 1.) * deep;
}`;

/* ------------------------------------------------------------------- snow */
/* The snow is a real surface: rows of points along the lines of sight, moved up and down by the baked relief, with a small mound at the trunk. */
const SNOW_VS = `${HEAD}${VIEW}${RELIEF}
layout(location = 0) in vec2 aAt; uniform vec3 uEye; uniform mat4 uVP; uniform float uFar1; out vec3 vP; out float vZ;
void main() {
  /* the rows and columns are close together around the trunk */
  float z0 = uFar1 * .42, k0 = log(1. / .42) / log(70. / z0), e = aAt.y - k0; e = k0 + e * (.10 + .90 * abs(e) / (e < 0. ? k0 : 1. - k0)); float z = z0 * pow(70. / z0, e), w = uView.x * 1.12, m0 = sat(.5 - .5 * uView.z / w), m = aAt.x - m0; m = m0 + m * (.22 + .78 * abs(m) / (m < 0. ? m0 : 1. - m0)); float x = (m * 2. - 1.) * w + uView.z; vec2 q = uEye.xz + vec2(x * uYaw.y - uYaw.x, -x * uYaw.x - uYaw.y) * z;
  vP = vec3(q.x, relief(q), q.y); vZ = z; gl_Position = uVP * vec4(vP, 1.);
}`;
/* What the light does on the snow without the tree. This is drawn only when the camera moves, at half the size,
   and once more at full size as soon as the camera stands still. First picture: the place, second: light of the sun and of the sky. In a, both have how much one sees through the mist. */
const LAND_FS = `${HEAD}
uniform sampler2D uSnow; uniform vec3 uEye, uSun; uniform float uFar1, uMound, uSheen; in vec3 vP; in float vZ; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o1;
void main() {
  vec2 q = vP.xz; vec4 a = texture(uSnow, q / 14. + .5), b = texture(uSnow, q / 3.3 + .2), f = texture(uSnow, q / 1.1); float rho = dot(q, q), r = sqrt(rho);
  vec2 slope = a.gb * .92 * smoothstep(.02, 1.6, rho) + b.gb * .034 + f.gb * .007 - q * uMound * exp(-rho / .110) * 2. / .110; vec3 N = normalize(vec3(-slope.x, 1., -slope.y)), V = normalize(uEye - vP), H = normalize(V + uSun);
  float nl = dot(N, uSun), ao = (1. - .62 * exp(-max(r - .15, 0.) / .085)) * (.84 + .32 * a.r), fine = .97 + .06 * f.a;
  /* snow is brighter against the light, and shines a little at a flat angle */
  float ahead = pow(sat(.5 + .5 * dot(-V, normalize(vec3(uSun.x, 0., uSun.z)))), 6.), nh = sat(dot(N, H)), d = nh * nh * (.0311 - 1.) + 1., shine = .0311 / (PI * d * d) * .25 * sat(nl) * (.04 + .96 * pow(1. - sat(dot(V, H)), 5.));
  float fog = 1. - exp(-max(vZ - uFar1 * .9, 0.) * .045 - pow(max(vZ - uFar1 * 1.15, 0.) * .050, 2.));
  o = vec4(vP, 1. - fog); o1 = vec4((pow(sat((nl + .06) / 1.06), 1.35) * 1.18 + ahead * uSheen * (.6 + .4 * sat(nl * 1.4)) + shine * 1.5) * fine, (.70 + .30 * N.y) * ao * fine, 0., 1. - fog);
}`;

/* ----------------------------------------------------------------- leaves */
const LEAF_VS = `${HEAD}
layout(location = 0) in vec2 aGrid; layout(location = 1) in vec4 aA; layout(location = 2) in vec4 aB; layout(location = 3) in vec4 aC; layout(location = 4) in vec4 aD; layout(location = 5) in vec4 aE;
/* A: where the stalk begins and the length. B: the way of the leaf and how open it is. C: its upper side and its opacity. D: phase, how much it
   flutters, glow, how far it steps back. E: kind of green, bend, shade in the tuft */
uniform mat4 uVP; uniform float uTime; out vec3 vP, vN, vD; out vec2 vUV; flat out vec4 vF, vE;
vec3 spin(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1. - c); }
void main() {
  float x = aGrid.x, y = aGrid.y, L = aA.w, f = aD.y; vec3 d = aB.xyz, n = aC.xyz; float w1 = sin(uTime * 8.3 + aD.x * 40.) + .5 * sin(uTime * 13.7 + aD.x * 71.), w2 = sin(uTime * 6.1 + aD.x * 23. + 1.);
  n = spin(n, d, w1 * f * .55); vec3 s = cross(d, n); d = spin(d, s, w2 * f * .30); n = spin(n, s, w2 * f * .30);
  float fold = mix(1.42, .20, aB.w), bend = aE.y + f * .25 * sin(uTime * 9.1 + aD.x * 57.), cf = cos(fold), sf = sin(fold), w = x * .47 * L; float yy = max(y - .15, 0.);
  vec3 p = aA.xyz + d * (y * L) + s * (w * cf) + n * (abs(w) * sf - bend * L * yy * yy); vec3 along = normalize(d - n * (2. * bend * yy));
  vP = p; vD = along; vN = normalize(cross(s * cf * sign(x + 1e-4) + n * sf, along) * sign(x + 1e-4) * -1.); if (dot(vN, n) < 0.) vN = -vN; vN = normalize(mix(vN, n, .15)); vUV = vec2(x * .47 + .5, y); vF = vec4(aC.w, aD.z, aD.w, aB.w); vE = aE; gl_Position = uVP * vec4(p, 1.);
}`;
const LEAF_CUT = `float cut(vec4 k) { float d = k.r - .5, w = max(fwidth(d), .004); return sat(d / w + .5); }`;
const LEAVES_FS = `${HEAD}${LIGHT}${LEAF_CUT}
uniform sampler2D uLeaf; uniform vec3 uThrough1, uThrough2, uGreen; in vec3 vP, vN, vD; in vec2 vUV; flat in vec4 vF, vE; out vec4 o;
void main() {
  vec4 k = texture(uLeaf, vUV); float a = cut(k) * vF.x; if (a < .01) discard;
  vec3 N = normalize(vN), V = normalize(uEye - vP), D = normalize(vD), S = cross(D, N); N = normalize(N + (S * (k.b - .5) + D * (k.a - .5)) * 1.25); if (dot(N, V) < 0.) N = -N;
  float nl = dot(N, uSun), nv = max(dot(N, V), .03), sh = lit(vP, vec3(0.), .010), ao = mix(.45, 1., vE.z); vec3 H = normalize(V + uSun);
  vec3 through = mix(uThrough1, uThrough2, vE.x) * (.86 + .55 * k.g * uNight + .40 * k.g * (1. - uNight)), green = uGreen * mix(.85, 1.2, vE.x);
  float ahead = pow(sat(dot(-V, uSun)), 3.); vec3 c = uSunC * (.30 + .70 * sh) * through * sat(-nl * .85 + .22) * (.95 + .9 * ahead) + uSunC * sh * green * sat(nl) + around(N) * green * ao + around(-N) * through * mix(.34, .62, uNight) * ao;
  float F = .04 + .96 * pow(1. - sat(dot(V, H)), 5.); c += uSunC * sh * F * ggx(sat(dot(N, H)), max(nl, 0.), nv, .22) * max(nl, 0.); c += around(reflect(-V, N)) * (.030 + .40 * pow(1. - nv, 5.)) * ao;
  c += through * lamps(vP, N, .7) * 1.6; vec3 hot = uHot * (.40 + 1.15 * sat(-nl + .25) * (.45 + .55 * sh) + .30 * abs(dot(N, V))) * mix(.62, 1., ao) + mix(uHot * .4, vec3(.24, .50, .54), uNight) * k.g * (.35 + .65 * sat(-nl + .4)); c = mix(c, hot, vF.y * .94); c = mix(c, uFar, vF.z);
  o = vec4(squeeze(c), 1.) * a;
}`;

/* How much of the sun reaches the snow. The shadow gets softer with the distance to the tree. What a leaf lets through is green, and at its edge the
   shadow is blue, because the light spreads in the snow. Drawn at half the size, and at rest with all pixels.
   uSoft: the softness right at the trunk */
const LIT_FS = `${HEAD}
const vec2 DISC[8] = vec2[8](vec2(0.2500, 0.0000), vec2(-0.3193, 0.2925), vec2(0.0489, -0.5569), vec2(0.4024, 0.5249), vec2(-0.7385, -0.1306), vec2(0.6996, -0.4450), vec2(-0.2340, 0.8705), vec2(-0.4463, -0.8593));
uniform sampler2D uLand, uCover; uniform vec3 uSun; uniform mat4 uSunM; uniform float uTexel, uWide, uTurn, uSoft; in vec2 vUV; out vec4 o;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main() {
  vec4 G = texture(uLand, vUV); o = vec4(1.); if (G.a <= .004) return;
  float away = max(dot(G.xz, -normalize(uSun.xz)), 0.), R = (uSoft + .0125 * away) * uWide, lod = max(log2(R * uTexel * .62), 0.); vec2 w = (uSunM * vec4(G.xyz, 1.)).xy * .5 + .5;
  /* a look at a coarse level says whether there's any shadow near */
  if (any(greaterThan(abs(w - .5), vec2(.5 + R))) || textureLod(uCover, w, lod + 3.6).a <= .001) return;
  vec3 loss = vec3(0.); float a = .9 * ign(gl_FragCoord.xy) + uTurn; mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a)) * R; for (int i = 0; i < 8; i++) loss += textureLod(uCover, w + m * DISC[i], lod).rgb;
  o = vec4(pow(max(1. - loss / 8., 0.), vec3(1.30, 1.02, .82)), 1.);
}`;

/* ----------------------------------------------------------------- shadow */
const DEPTH_FS = `${HEAD}out vec4 o; void main() { o = vec4(1.); }`;
const DEPTH_LEAF_FS = `${HEAD}uniform sampler2D uLeaf; in vec2 vUV; flat in vec4 vF; out vec4 o; void main() { if (texture(uLeaf, vUV).r < .5 || vF.x < .5) discard; o = vec4(1.); }`;
/* What the light loses on its way: nothing gets through a branch, and a green rest through a leaf. */
const COVER_FS = `${HEAD}in vec3 vP; out vec4 o; void main() { if (vP.y < .07) discard; o = vec4(1.); }`;
const COVER_LEAF_FS = `${HEAD}${LEAF_CUT}uniform sampler2D uLeaf; uniform vec3 uLoss; in vec2 vUV; flat in vec4 vF; out vec4 o; void main() { o = vec4(uLoss, 1.) * cut(texture(uLeaf, vUV)) * vF.x; }`;

/* The air in the shadow of the tree: from each point one looks towards the light and collects what is in the way. */
const VEIL_FS = `${HEAD}uniform sampler2D uT; uniform vec2 uLight, uAspect; uniform float uReach; in vec2 vUV; out vec4 o;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main() { vec2 d = normalize((uLight - vUV) * uAspect) / uAspect * uReach; float s = 0., j = ign(gl_FragCoord.xy); for (int i = 0; i < 16; i++) { float t = (float(i) + j) / 16.; s += texture(uT, vUV + d * t).a * (1. - t * t); } o = vec4(1. - exp(-s * .42)); }`;
const BLUR_FS = `${HEAD}uniform sampler2D uT; uniform vec2 uStep; in vec2 vUV; out vec4 o; void main() { vec4 s = texture(uT, vUV) * .2270270; s += (texture(uT, vUV + uStep * 1.3846154) + texture(uT, vUV - uStep * 1.3846154)) * .3162162; s += (texture(uT, vUV + uStep * 3.2307692) + texture(uT, vUV - uStep * 3.2307692)) * .0702703; o = s; }`;

/* ------------------------------------------------------------------- glow */
/* The first step takes the tree at full size: what is brighter than uFrom, and in a how much of the tree there is. */
const FIRST_FS = `${HEAD}uniform sampler2D uT; uniform vec2 uPix; uniform float uFrom; in vec2 vUV; out vec4 o;
vec4 take(vec2 d) { vec4 t = texture(uT, vUV + d * uPix); vec3 c = t.rgb / max(t.a, 1e-3); float l = min(max(c.r, max(c.g, c.b)), .93); l /= 1. - l; return vec4(t.rgb * (1. + l) * smoothstep(uFrom, uFrom * 2.4, l), t.a); }
void main() { o = (take(vec2(-1., -1.)) + take(vec2(1., -1.)) + take(vec2(-1., 1.)) + take(vec2(1., 1.))) * .25; }`;
const DOWN_FS = `${HEAD}uniform sampler2D uT; uniform vec2 uPix; in vec2 vUV; out vec4 o;
void main() { vec2 e = uPix; vec4 c = texture(uT, vUV) * .25; c += (texture(uT, vUV - e) + texture(uT, vUV + e) + texture(uT, vUV + vec2(e.x, -e.y)) + texture(uT, vUV + vec2(-e.x, e.y))) * .1875; o = c; }`;
const UP_FS = `${HEAD}uniform sampler2D uT; uniform vec2 uPix; uniform float uGain; in vec2 vUV; out vec4 o;
void main() { vec3 c = texture(uT, vUV).rgb * .25; vec2 e = uPix; c += (texture(uT, vUV + vec2(e.x, 0.)).rgb + texture(uT, vUV - vec2(e.x, 0.)).rgb + texture(uT, vUV + vec2(0., e.y)).rgb + texture(uT, vUV - vec2(0., e.y)).rgb) * .125; c += (texture(uT, vUV + e).rgb + texture(uT, vUV - e).rgb + texture(uT, vUV + vec2(e.x, -e.y)).rgb + texture(uT, vUV + vec2(-e.x, e.y)).rgb) * .0625; o = vec4(c * uGain, 1.); }`;
/* The points of light at the ends of the running calls */
const SPARK_VS = `${HEAD}layout(location = 0) in vec4 aS; layout(location = 1) in vec4 aT; uniform vec2 uSize; out vec2 vQ; flat out vec4 vT; void main() { vQ = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vT = aT; vec2 p = (aS.xy + vQ * aS.z) / uSize; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`;
const SPARK_FS = `${HEAD}${FILM}uniform vec3 uCur; uniform float uNight; in vec2 vQ; flat in vec4 vT; out vec4 o;
void main() { float q = length(vQ), r = q * vT.y, edge = smoothstep(1., .55, q), soft = (exp(-r * r / 2.6) * .85 + .22 * exp(-r * .42)) * edge, core = exp(-r * r / .55); vec3 c = srgb(uCur) * soft * mix(1., .95, uNight) + vec3(1.) * core; o = vec4(min(c, 1.), mix(sat(soft + core), core, uNight)) * vT.x; }`;

const COPY_FS = `${HEAD}uniform sampler2D uT; in vec2 vUV; out vec4 o; void main() { o = vec4(texture(uT, vUV).rgb, 1.); }`;

/* ---------------------------------------------------------------- picture */
/* The sky, the hills and the mist: soft, so a third of the size is enough. a: how much mist lies in front of the tree. uShade: how dark the shadow
   in the air is, how much mist lies in front of the tree, and how strong the banks of mist behind it are */
const AIR_FS = `${HEAD}${VIEW}
uniform sampler2D uNoise, uHillT; uniform vec3 uRidge, uGlowD, uGlow1, uGlow2, uHigh, uLow, uFogC; uniform vec3 uShade; uniform vec2 uGlowP, uGlowK, uHills; uniform float uTime; in vec2 vUV; out vec4 o;
void main() {
  vec3 r = sight(vUV), d = normalize(r); float h = max(d.y, 0.), g = sat(dot(normalize(vec3(d.x, h * 1.5, d.z)), uGlowD)); vec3 c = mix(uLow, uHigh, 1. - exp(-h * 7.5)); c = mix(c, uGlow1, uGlowK.x * pow(g, uGlowP.x)); c = mix(c, uGlow2, uGlowK.y * pow(g, uGlowP.y));
  /* banks of mist above the snow, slowly drifting */
  float side = atan(d.x, -d.z), nz = texture(uNoise, vec2(side * .70 + uTime * .006, h * 1.7 + uTime * .002)).r, n2 = texture(uNoise, vec2(side * 1.7 - uTime * .009, h * 4.4 + .3)).b; c = mix(c, uFogC, exp(-h * 13.) * uShade.z * (.30 + .70 * smoothstep(.30, .70, nz * .6 + n2 * .4)));
  /* Ranges of hills: the nearer, the darker, and each one sinks into the mist at its foot. */
  vec4 far = texture(uHillT, vec2(side / 3. + .5, .5)); vec3 mist = mix(uFogC, uGlow2, .55 * pow(g, uGlowP.x));
  for (int i = 0; i < 4; i++) { float k = float(i) / 3., below = far[i] - h, body = exp(-max(below, 0.) * mix(15., 26., k)); c = mix(c, mix(mist, uRidge, mix(uHills.x, uHills.y, k) * (.25 + .75 * body)), smoothstep(-.0022, .0022, below) * .96); }
  c = mix(c, mist, exp(-h * 40.) * .92);
  o = vec4(c, uShade.y * exp(-(r.y < 0. ? -r.y * 16. : r.y * 9.)) * (.35 + 1.3 * nz));
}`;
const PICTURE_FS = `${HEAD}${FILM}${VIEW}
uniform sampler2D uAir, uLand, uLit, uTree, uVeil, uBloom; uniform vec3 uSnowS, uSnowC, uAmbient, uDim, uFogC, uPage, uShade; uniform vec2 uSize; uniform float uRim, uBloomK; in vec2 vUV; out vec4 o;
void main() {
  float in1 = pool(vUV); vec4 T = texture(uTree, vUV); if (in1 <= 0. && T.a <= 0. && texture(uBloom, vUV).g < .001) { o = vec4(srgb(uPage), 1.); return; }
  vec4 air = texture(uAir, vUV), k = texture(uLand, vUV); vec3 c = air.rgb;
  if (k.a > .004) { c = mix(c, uSnowC * (uSnowS * texture(uLit, vUV).rgb * k.x + uAmbient * k.y), k.a); c = min(c, c.b * vec3(.922, .957, 1.)); }
  c *= mix(vec3(1.), uDim, texture(uVeil, vUV).r * uShade.x);
  vec3 q = T.rgb / max(T.a, 1e-3); T.rgb /= 1. - min(max(q.r, max(q.g, q.b)), .96); c = c * (1. - T.a) + T.rgb; c = mix(c, uFogC, sat(air.a) * (1. - .62 * T.a)); c += texture(uBloom, vUV).rgb * uBloomK;
  /* The background goes over into the page. The tree doesn't, so that its top stays clear. The grain of film() comes off and goes on again
     at the end, because below the soft border it would be too weak to hide the steps of 8 bits. */
  float g = grain(gl_FragCoord.xy) - .5; o = vec4(intoPage(mix(srgb(uPage), film(c) - g / 220., max(in1, T.a)), vUV, uSize, uPage, uRim) + g / 260., 1.);
}`;
