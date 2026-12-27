/* The light of the scene: a floor of small glass tiles in the moonlight, walls of rough stone, and water that carries the light with it. */
"use strict";
const MOONLIGHT = V.unit([-0.42, 0.62, 0.62]), SLOPE = 0.30, HIGH = 0.52, SOFT = 0.12;
const WORLD = `const vec2 LOW = vec2(-8., -4.), SPAN = vec2(16., 8.); const float SLOPE = ${SLOPE.toFixed(3)}, SOFT = ${SOFT.toFixed(3)}, HIGH = ${HIGH.toFixed(3)};
vec2 at(vec2 p) { return (p - LOW) / SPAN; }`;
/* The floor sinks: each place is as high as its distance to t, and only the very bottom is round */
const SUNK = `uniform vec2 uT; uniform float uSink, uMid;
float hgt(vec2 p) { vec2 e = p - uT; return uSink * SLOPE * (sqrt(dot(e, e) + SOFT) - uMid); }
vec2 fall(vec2 p) { vec2 e = p - uT; return uSink * SLOPE * e / sqrt(dot(e, e) + SOFT); }`;
const BARS_GL = `uniform vec4 uBar[12]; uniform float uThick;
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * sat(dot(p - a, d) / dot(d, d))); }
float walls(vec2 p) { float m = 9.; for (int i = 0; i < 12; i++) m = min(m, seg(p, uBar[i].xy, uBar[i].zw)); return m - uThick; }`;

/* ------------------------------------------------------ the way from s to each place */
/* The same as reach() in floor.js: the shortest way bends only at corners. r: how long it is, gb: its last direction */
const FIELD_FS = `${HEAD}${WORLD}${BARS_GL}uniform vec4 uCorner[80]; uniform int uCorners; uniform vec2 uS; in vec2 vUV; out vec4 o;
float cr(vec2 a, vec2 b, vec2 c) { vec2 u = b - a, v = c - a; return u.x * v.y - u.y * v.x; }
bool open(vec2 a, vec2 b) { for (int i = 0; i < 12; i++) { vec2 p = uBar[i].xy, q = uBar[i].zw; if (cr(a, b, p) * cr(a, b, q) < 0. && cr(p, q, a) * cr(p, q, b) < 0.) return false; if (min(seg(p, a, b), seg(q, a, b)) < uThick - 2e-4) return false; } return true; }
void main() { vec2 p = LOW + vUV * SPAN; float near = 9.; vec2 n = vec2(0, 1);
  for (int i = 0; i < 12; i++) { vec2 a = uBar[i].xy, d = uBar[i].zw - a, q = a + d * sat(dot(p - a, d) / dot(d, d)); float l = length(p - q); if (l < near) { near = l; n = l > 1e-4 ? (p - q) / l : normalize(vec2(-d.y, d.x)); } }
  if (near < uThick + .012) p += n * (uThick + .012 - near);
  float best = 1e6; vec2 from = uS; if (open(uS, p)) best = length(p - uS);
  for (int i = 0; i < uCorners; i++) { vec4 c = uCorner[i]; float d = c.z + length(p - c.xy); if (d < best && open(c.xy, p)) { best = d; from = c.xy; } }
  o = vec4(best, normalize(p - from + 1e-5), 1.); }`;

/* --------------------------------------------------------------- what doesn't change */
/* r: how much of the moon arrives, g: how open the place is, b: how far the next wall is */
const PLAN_FS = `${HEAD}${WORLD}${BARS_GL}uniform vec3 uMoonDir; in vec2 vUV; out vec4 o;
float near(vec2 p) { vec2 q = SPAN * .5 - abs(p); return min(walls(p), min(q.x, q.y)); }
void main() { vec2 p = LOW + vUV * SPAN, l = normalize(uMoonDir.xy); float up = uMoonDir.z / length(uMoonDir.xy), lit = 1.;
  for (int i = 1; i <= 56; i++) { float t = float(i) * .0145, h = t * up; if (h > HIGH) break; lit = min(lit, .5 + near(p + l * t) / (.030 + t * .16)); }
  float d = near(p), open = 1.; for (int i = 0; i < 12; i++) { float a = float(i) * .5236; vec2 e = vec2(cos(a), sin(a)); for (int j = 1; j <= 3; j++) { float t = float(j) * .20; open -= step(near(p + e * t), 0.) * .028; } }
  o = vec4(smoothstep(0., 1., lit), sat(open), sat(d), 1.); }`;
/* rg: the slope of small waves, b: the net of light on the ground of a pool, a: rough stone. All of it repeats */
const WAVE_FS = `${HEAD}in vec2 vUV; out vec4 o;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float pn(vec2 p, float n) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h1(mod(i, n)), h1(mod(i + vec2(1, 0), n)), u.x), mix(h1(mod(i + vec2(0, 1), n)), h1(mod(i + 1., n)), u.x), u.y); }
float waves(vec2 p) { return pn(p * 6., 6.) * .5 + pn(p * 12. + 3., 12.) * .28 + pn(p * 24. + 7., 24.) * .14; }
float net(vec2 p) { vec2 w = p + .055 * vec2(pn(p * 5., 5.) - .5, pn(p * 5. + 2.5, 5.) - .5); w *= 7.; vec2 c = floor(w), f = w - c; float a = 9., b = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), k = mod(c + g, 7.), r = g + .5 + .42 * sin(6.283 * vec2(h1(k), h1(k + 19.))) - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return exp(-(sqrt(b) - sqrt(a)) * 5.2); }
void main() { float e = 1. / 512.; vec2 p = vUV; float s = 0., a = .5; for (int i = 0; i < 5; i++) { float n = 8. * exp2(float(i)); s += a * pn(p * n + float(i), n); a *= .55; }
  o = vec4(.5 + 2.2 * (waves(p + vec2(e, 0)) - waves(p - vec2(e, 0))), .5 + 2.2 * (waves(p + vec2(0, e)) - waves(p - vec2(0, e))), net(p), s); }`;

/* ------------------------------------------------------------------------ the water */
/* How far a place is behind the front (in units of the floor, < 0: dry). The front stands where the level is, and it never runs faster than uFar */
const WATER = `uniform sampler2D uField, uTiles; uniform float uLevel, uFar, uWay, uFall; uniform vec3 uDeep, uFront;
float arrives(float d, vec2 p) { return d + uSink * uFall * (length(p - uT) - uWay); }
float behind(vec2 p, out vec2 dir) { vec4 f = textureLod(uField, at(p), 0.); vec2 e = p - uT, g = f.gb + uSink * uFall * e / max(length(e), 1e-3); float l = length(g); dir = l > .02 ? g / l : f.gb; return min((uLevel - arrives(f.r, p)) / max(l, .16), uFar - f.r); }`;
const FLOOR_VS = `${HEAD}${WORLD}${SUNK}layout(location=0) in vec2 aPos; uniform mat4 uVP; out vec3 vPos; void main() { vPos = vec3(aPos, hgt(aPos)); gl_Position = uVP * vec4(vPos, 1.); }`;
const FLOOR_FS = `${HEAD}${PACK}${GLOSS}${WORLD}${SUNK}${WATER}uniform sampler2D uPlan, uWaves; uniform vec3 uEye, uMoonDir, uMoon, uSky, uGoal, uLine; uniform vec4 uPath[16]; uniform int uPoints; uniform float uLong, uShown, uTime, uCalm, uWater, uIn, uOut; uniform vec2 uS; in vec3 vPos; out vec4 o;
float slot(vec2 q, float r) { float k = floor((r - .055) / .078), mid = .094 + .078 * k; if (k < 0. || k > 3.) return -1.; float n = k < 1. ? 3. : 6., a = fract(atan(q.y, q.x) / 6.2831853 * n + .25) - .5; vec2 u = vec2((abs(a) - .5) * 6.2831853 * mid / n + .040, abs(r - mid) - .0); return .0195 - length(vec2(max(u.x, 0.), u.y)); }
void main() { vec2 p = vPos.xy, s = fall(p); vec3 G = normalize(vec3(-s, 1.)), E = normalize(uEye - vPos), L = uMoonDir, plan = texture(uPlan, at(p)).rgb;
  vec2 dir; float e = behind(p, dir), film = e > 0. ? 1. - pow(1. - sat(e / .17), 2.) : 0.; film *= uWater;
  /* small waves, stronger where the water is new */
  vec4 w1 = texture(uWaves, p * .23 + vec2(.021, .013) * uTime), w2 = texture(uWaves, p.yx * .31 - vec2(.017, .024) * uTime); vec2 wave = (w1.rg + w2.rg - 1.) * (.10 + .34 * uCalm + .30 * exp(-max(e, 0.) * 1.1));
  float rs = length(p - uS), rt = length(p - uT); wave += (p - uS) / max(rs, .05) * sin(rs * 22. - uTime * 9.) * .22 * uIn * exp(-rs * 1.7) + vec2(-(p - uT).y, (p - uT).x) / max(rt, .1) * sin(rt * 13. + atan((p - uT).y, (p - uT).x) * 3. + uTime * 7.) * .26 * uOut * exp(-rt * 1.5);
  vec3 Nw = normalize(G + vec3(wave + dir * 1.15 * (1. - sat(e / .17)) * step(0., e), 0.));
  /* the tiles, seen through the water */
  vec2 q = (p + (Nw.xy - G.xy) * .045 * film - LOW) / .25, id = floor(q), f = q - id - .5; float aa = .75 * max(fwidth(vPos.x), fwidth(vPos.y)) / .25; vec2 b = abs(f) - .395; float box = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - .062, tile = 1. - smoothstep(-aa, aa, box), bevel = smoothstep(-.11, 0., box);
  vec4 T = texelFetch(uTiles, clamp(ivec2(id), ivec2(0), ivec2(63, 31)), 0); vec2 mid = LOW + (id + .5) * .25, tm = mid - uT, gm = textureLod(uField, at(mid), 0.).gb + uSink * uFall * tm / max(length(tm), 1e-3); float em = min((uLevel - arrives(T.r, mid)) / max(length(gm), .16), uFar - T.r), lit = smoothstep(0., .05, em) * uWater, young = exp(-max(em, 0.) * 1.25);
  vec3 N = normalize(G + vec3(T.ba * .075 + f * bevel * .55, 0.)), base = mix(vec3(.016, .034, .062), vec3(.030, .066, .108), T.g); base = mix(vec3(.0085, .014, .024), base, tile); base = mix(base, base * vec3(.45, .95, 1.10), film);
  float moon = plan.r, open = plan.g; vec3 c = base * (uMoon * sat(dot(N, L)) * moon * mix(5.2, 2.2, film) + uSky * open * 3.2); c += gloss(N, E, L, .34, vec3(.045)) * uMoon * moon * tile * (1. - film) * 1.5;
  /* the light that the water brings: each tile that it has reached shines */
  float n1 = texture(uWaves, p * .165 + vec2(.012, .009) * uTime + wave * .05).b, n2 = texture(uWaves, p.yx * .205 - vec2(.010, .013) * uTime + .37 - wave * .05).b, net = pow(n1 * .5 + n2 * .5, 2.6) * 1.35; vec3 glow = mix(uDeep, uFront, young * .62) * (.62 + .55 * T.g) * (.52 + net * (1.25 + 1.1 * young));
  c += glow * lit * mix(.16, 1., tile) * (1. - .35 * bevel) * mix(.72, 1., open);
  /* the surface: the moon on the waves, and the bright edge of the front */
  c += (gloss(Nw, E, L, .20, vec3(.03)) * uMoon * moon * 2.6 + pow(1. - sat(dot(Nw, E)), 4.) * uSky * 6.) * film; float edge = exp(-pow((e - .035) / .032, 2.)) * uWater; c += uFront * edge * .62; c += uFront * .16 * exp(-max(-e, 0.) * 6.) * (1. - step(0., e)) * uWater * (.4 + .6 * tile);
  /* the shortest way */
  if (uLong > 0.) { float m = 9., run = 0.; for (int i = 0; i + 1 < uPoints; i++) { vec2 a = uPath[i].xy, d = uPath[i + 1].xy - a; float l = length(d), t = clamp(dot(p - a, d) / l, 0., min(l, max(uLong - run, 0.))); if (uLong > run) m = min(m, length(p - a - d / l * t)); run += l; } float k = fwidth(vPos.x); c = mix(c, uLine, (1. - smoothstep(.036 - k, .036 + k, m)) * uShown); c += vec3(.010, .17, .22) * exp(-m * 8.) * (.35 + .65 * tile) * uShown; }
  /* s: the water comes out of a hole. t: a drain with a light in it */
  float k = fwidth(vPos.x) * 1.2; if (rs < .30) { float ring = smoothstep(.255 + k, .255 - k, rs); vec2 u = (p - uS) / max(rs, .02); vec3 Ns = normalize(G + vec3(u * .7 * (smoothstep(.215, .23, rs) - smoothstep(.235, .25, rs)), 0.)), steel = vec3(.10, .15, .20) * (uMoon * 8. * moon * sat(dot(Ns, L)) + uSky * 6.) + gloss(Ns, E, L, .38, vec3(.4)) * uMoon * moon; float cut = smoothstep(-k, k, rs < .055 ? .030 - rs : slot((p - uS) * vec2(1., -1.), rs) * step(rs, .20)); c = mix(c, mix(steel, uFront * (.42 + 1.1 * uIn), cut), ring); }
  if (rt < .46) { float disk = smoothstep(.405 + k, .405 - k, rt), cut = smoothstep(-k, k, slot(p - uT, rt)); vec2 u = (p - uT) / max(rt, .02); float lip = smoothstep(.355, .375, rt) - smoothstep(.385, .405, rt); vec3 Ns = normalize(G + vec3(u * (rt > .38 ? .8 : -.25) * lip, 0.)), steel = vec3(.12, .17, .22) * (uMoon * 8. * moon * sat(dot(Ns, L)) + uSky * 6.) + gloss(Ns, E, L, .38, vec3(.4)) * uMoon * moon * 1.1; vec3 below = uGoal * (.55 + 1.3 * uOut); c = mix(c, mix(steel + uGoal * .035, below, cut), disk); }
  c += uGoal * .055 * (1. + 1.6 * uOut) * exp(-rt * 2.6) * (.3 + .7 * tile) * step(.40, rt);
  o = pack(c); }`;

/* ------------------------------------------------------------------------ the walls */
const WALL_VS = `${HEAD}${WORLD}${SUNK}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; uniform mat4 uVP; out vec3 vPos, vN; out float vH; void main() { vec2 s = fall(aPos.xy); vH = aPos.z; vPos = vec3(aPos.xy, aPos.z + hgt(clamp(aPos.xy, LOW, LOW + SPAN))); vN = vec3(aNormal.xy - s * aNormal.z, aNormal.z); gl_Position = uVP * vec4(vPos, 1.); }`;
const WALL_FS = `${HEAD}${PACK}${GLOSS}${WORLD}${SUNK}${WATER}uniform sampler2D uPlan, uWaves; uniform vec3 uEye, uMoonDir, uMoon, uSky; uniform float uWater; in vec3 vPos, vN; in float vH; out vec4 o;
void main() { vec3 N = normalize(vN), E = normalize(uEye - vPos), a = abs(N); vec2 u = a.z > .6 ? vPos.xy : a.x > a.y ? vPos.yz : vPos.xz; float g = texture(uWaves, u * .9).a, g2 = texture(uWaves, u * 3.1 + .3).a; N = normalize(N + (vec3(g2, g, g2 * g) - .42) * .16);
  vec3 base = vec3(.108, .142, .176) * mix(.72, 1.22, g) * mix(.80, 1.18, g2); float top = smoothstep(.5, .95, N.z), foot = smoothstep(-.02, .24, vH);
  vec3 c = base * (uMoon * vec3(1.12, 1., .86) * sat(dot(N, uMoonDir)) * 5.4 + uSky * mix(1.5, 4.2, top) * mix(.35, 1., foot)); c += gloss(N, E, uMoonDir, .55, vec3(.04)) * uMoon * .9;
  vec2 dir, out2 = vPos.xy + N.xy * .20; float e = behind(clamp(out2, LOW + .02, LOW + SPAN - .02), dir), wet = smoothstep(-.10, .22, e) * uWater, young = exp(-max(e, 0.) * 1.1); vec2 q = abs(out2); wet *= step(q.x, 8.) * step(q.y, 4.);
  c += base * mix(uDeep, uFront, young * .55) * wet * (1. - top) * (3.4 * exp(-max(vH, 0.) * 4.4) + .55); c += uFront * wet * exp(-pow(vH / .035, 2.)) * .16;
  o = pack(c); }`;
