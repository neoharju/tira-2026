/* The light of the scene: the sea with its reflections, the rocks, the lighthouses, the boat, and the beams in the haze */
"use strict";
const MOON_AT = V.unit([-0.42, 0.62, 0.72]);
/* uA: a lamp (x, y, z, how bright its beam is). uB: the direction of its beam (x, y, how much it sinks, how long it is). uC: its colour, and how softly it ends (a beam that turns doesn't meet anything). uL: the colour of the lamp itself, and how bright it is */
const LIGHTS = `
uniform vec4 uA[10], uB[10], uC[10], uL[10];
vec3 along(int i) { return normalize(uB[i].xyz); }
// what a beam does to a surface that it meets
vec3 beams(vec3 p, vec3 N) {
  vec3 e = vec3(0.);
  for (int i = 0; i < 10; i++) {
    if (uA[i].w < .01) continue; vec3 d = along(i), v = p - uA[i].xyz; float s = dot(v, d); if (s < .35 || s > uB[i].w + .45) continue;
    v -= d * s; float r = .060 + .034 * s; e += uC[i].rgb * uA[i].w * exp(-dot(v, v) / (r * r)) * sat(dot(N, -d) * .92 + .08);
  }
  return e;
}
// the soft light of the haze in the beams, on something that lies at the height z under it
vec3 haze(vec3 p) {
  vec3 e = vec3(0.);
  for (int i = 0; i < 10; i++) {
    if (uA[i].w < .01) continue; vec2 v = p.xy - uA[i].xy, d = uB[i].xy; float s = dot(v, d), l = v.x * d.y - v.y * d.x, h = max(uA[i].z + uB[i].z * s - p.z, .12), on = smoothstep(-1.6, 2.0, s) * (1. - smoothstep(uB[i].w - 1.7, uB[i].w + 1.7, s));
    e += uC[i].rgb * uA[i].w * on * h * h * h / (l * l + h * h) / (l * l * 1.6 + h * h);
  }
  return e;
}`;

/* ------------------------------------------------------------- the waves: height and slope, a piece that fits to itself on all sides */
const WAVES_FS = `${HEAD}${NOISE}in vec2 vUV; out vec4 o;
void main() {
  vec3 w = vec3(0.); vec4 r = vec4(.31, .77, .13, .59);
  for (int i = 0; i < 64; i++) {
    r = fract(r * vec4(1.6180, 1.7320, 1.4142, 2.2360) + vec4(.137, .271, .619, .413)); float k = 2. + 34. * pow(r.x, 1.7), a = .55 + (r.y - .5) * 2.3; vec2 K = round(k * vec2(cos(a), sin(a))); k = max(length(K), 1.);
    float x = 6.2831853 * (dot(vUV, K) + r.z), A = pow(k, -1.45), e = exp(sin(x) - 1.); w += A * vec3(e - .37, e * cos(x) * 6.2831853 * K);
  }
  o = vec4(w.x * 1.6, w.yz * .060, 1.);
}`;

/* --------------------------------------------------------------- the sea */
const SEA_VS = `${HEAD}uniform mat4 uVP; out vec3 vPos; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1); vPos = vec3(mix(vec2(-24., -10.), vec2(24., 22.), p), 0.); gl_Position = uVP * vec4(vPos, 1.); }`;
const SEA_FS = `${HEAD}${PACK}${NOISE}${LIGHTS}
uniform sampler2D uWaves, uMirror; uniform vec3 uEye, uMoonDir, uMoon, uSky, uPage; uniform vec2 uView; uniform float uTime, uSpeed; uniform vec4 uRock[10], uBoat; in vec3 vPos; out vec4 o;
vec2 turn(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
vec3 wave(vec2 p, float f, float a, vec2 v) { vec3 w = texture(uWaves, turn(p, a) * f + v * uTime, -.6).xyz; return vec3(w.x, turn(w.yz, -a)); }
void main() {
  vec2 p = vPos.xy; vec3 E = uEye - vPos; float far = length(E); E /= far;
  vec3 a = wave(p, .095, .15, vec2(-.0100, -.0052)), b = wave(p, .26, 1.05, vec2(.0150, -.0170)), c1 = wave(p + a.yz * .10, .53, -.55, vec2(-.033, .027)); vec2 s = a.yz * .080 + b.yz * .120 + c1.yz * .110; float foam = 0.;
  // the boat pushes two waves to the sides, and the water behind it is white for a moment
  vec2 q = turn(p - uBoat.xy, -uBoat.z); float back = -q.x - .02, side = abs(q.y);
  if (uSpeed > .01 && back > 0. && back < 6.) { float arm = .30 * back + .07, w = .05 + .055 * back, k = (side - arm) / w, on = uSpeed * uBoat.w * exp(-back * .42) * smoothstep(0., .25, back); vec2 out1 = turn(vec2(.45, sign(q.y) * .9), uBoat.z); s += out1 * (-k) * exp(-k * k) * on * .60; foam += on * exp(-pow(side / (.045 + .035 * back), 2.)) * (.5 + .5 * c1.x) * .75 + on * exp(-k * k * 2.5) * .10; }
  // the sea runs up at the rocks
  float dark = 1.;
  for (int i = 0; i < 10; i++) { vec2 v = p - uRock[i].xy; float d = length(v); if (d > 2.4) continue; float R = uRock[i].z, n = texture(uWaves, v * .19 + float(i) * .31 + vec2(.004, -.006) * uTime).x, e = (d - R * (.93 + .11 * n) - .030 * sin(uTime * .8 + n * 5.)) / R; foam += .62 * exp(-pow((e - .02) / .055, 2.)) * smoothstep(-.10, .75, n * .7 + c1.x * .9) + .12 * exp(-pow((e - .15 - .05 * n) / .040, 2.)) * smoothstep(.30, 1.1, c1.x + n * .8); dark *= 1. - .62 * exp(-max(e, 0.) * 4.); }
  vec3 N = normalize(vec3(-s, 1.)), R = reflect(-E, N); float F = .030 + .97 * pow(1. - sat(dot(N, E)), 5.);
  // the night sky in the water: a little lighter above the horizon, so each wave has a light and a dark side
  vec3 c = vec3(.0012, .0048, .0112) * dark + uSky * F * (1.6 + 17. * pow(1. - sat(R.z), 2.6)) * dark;
  vec3 H = normalize(E + uMoonDir); float h = sat(dot(N, H)); c += uMoon * F * (pow(h, 420.) * 3.2 + pow(h, 120.) * 1.1) * dark;
  // the towers, the lamps and the beams in the water. The waves that are too fine to see pull their light long
  vec2 uv = gl_FragCoord.xy / uView, move = vec2(-s.x * .090, -abs(s.y) * .10); vec3 m = vec3(0.); float all = 0.;
  for (int i = -4; i <= 4; i++) { float k = float(i) / 4., w = exp(-k * k * 1.5); m += textureLod(uMirror, uv + move + vec2((c1.y * .012 + b.y * .004) * k, k * .085 - .012), 2.4).rgb * w; all += w; }
  float broken = .55 + .75 * smoothstep(-.5, .9, c1.x + .6 * b.x); c += m / all * vec3(.42, .80, 1.12) * (F * 3.6 + .030) * broken;
  // the haze over the water shines down into it, and foam catches the light
  vec3 e = haze(vPos); c += e * vec3(.0020, .027, .056) * clamp(.95 + 2.6 * s.y + 1.4 * s.x + .16 * b.x, .25, 1.9); foam = sat(foam); c = mix(c, vec3(.80, .92, 1.) * (uMoon * .12 + uSky * 1.1 + e * .16), foam * .8);
  float edge = length((p - vec2(0., .3)) / vec2(12.6, 8.8)); c = mix(c, uPage, smoothstep(.50, .97, edge)); o = pack(c);
}`;

/* ------------------------------------------------------------- the rocks. uFlip: -1 draws them as the water sees them */
const ROCK_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; uniform mat4 uVP; uniform float uFlip; out vec3 vPos, vN; void main() { vPos = aPos; vN = aNormal; gl_Position = uVP * vec4(aPos.xy, aPos.z * uFlip, 1.); }`;
const ROCK_FS = `${HEAD}${PACK}${NOISE}${GLOSS}${LIGHTS}
uniform vec3 uEye, uMoonDir, uMoon, uSky, uPage; uniform float uFlip, uTime; in vec3 vPos, vN; out vec4 o;
void main() {
  if (vPos.z < -.02) discard; vec3 N = normalize(vN), E = normalize(uEye - vPos); vec2 q = vPos.xy * 13. + vec2(vPos.z * 9., -vPos.z * 7.), e = vec2(.3, 0.); vec2 g = vec2(noise(q + e) - noise(q - e), noise(q + e.yx) - noise(q - e.yx)) * .9 + vec2(noise(q * 2.6 + e) - noise(q * 2.6 - e), noise(q * 2.6 + e.yx) - noise(q * 2.6 - e.yx)) * .7; N = normalize(N + vec3(-g * .62, 0.));
  float wet = 1. - smoothstep(.03, .15, vPos.z + .05 * noise(vPos.xy * 5.)), up = sat(N.z); vec3 k = mix(vec3(.070, .092, .122), vec3(.170, .212, .262), smoothstep(.62, .97, up) * (.45 + .55 * noise(vPos.xy * 5. + 7.))) * mix(1., .40, wet) * (.75 + .5 * noise(q * .8));
  float moon = sat(dot(N, uMoonDir)); vec3 c = k * (uMoon * moon * 1.05 + uSky * (.6 + 1.2 * up) + haze(vPos) * .30 * (.35 + .65 * up) + beams(vPos, N) * 1.2);
  c += gloss(N, E, uMoonDir, mix(.55, .26, wet), vec3(.04)) * uMoon * mix(.5, 1.6, wet); o = uFlip < 0. ? vec4(c, 1.) : pack(c);
}`;

/* -------------------------------------------------------- the lighthouses. uTower: x, y, how far it's up, how bright its lamp is */
const TOWER_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=3) in float aKind; uniform mat4 uVP; uniform vec4 uTower[10]; uniform float uFlip, uBase; out vec3 vPos, vN; out float vZ; flat out int vI; flat out float vKind;
void main() { vec4 t = uTower[gl_InstanceID]; vZ = aPos.z; vI = gl_InstanceID; vKind = aKind; vN = aNormal; vPos = vec3(aPos.xy + t.xy, aPos.z + uBase - 2.25 * (1. - t.z)); gl_Position = t.z < .001 ? vec4(0., 0., 9., 1.) : uVP * vec4(vPos.xy, vPos.z * uFlip, 1.); }`;
const TOWER_FS = `${HEAD}${PACK}${NOISE}${GLOSS}${LIGHTS}
uniform vec3 uEye, uMoonDir, uMoon, uSky; uniform vec4 uTower[10]; uniform float uFlip; in vec3 vPos, vN; in float vZ; flat in int vI; flat in float vKind; out vec4 o;
void main() {
  if (vPos.z < 0.) discard; vec3 N = normalize(vN), E = normalize(uEye - vPos), c; float lamp = uTower[vI].w; vec3 shine = uL[vI].rgb;
  float a = atan(N.y, N.x), old = noise(vec2(a * 3., vZ * 1.3) + float(vI) * 7.) * .5 + noise(vec2(a * 11., vZ * 2.6) + float(vI) * 3.) * .5;
  bool glass = vKind < .5 && vZ > 1.292 && vZ < 1.468, roof = vKind < .5 && vZ >= 1.468, steel = vKind > .5 || (vZ > 1.15 && !glass && !roof); float rough = .62; vec3 k = vec3(.60, .68, .76) * (.80 + .28 * old), f0 = vec3(.04);
  float band = smoothstep(.470, .478, vZ) * (1. - smoothstep(.735, .743, vZ)); k = mix(k, vec3(.030, .085, .150) * (.8 + .4 * old), band); if (steel) { k = vec3(.05, .065, .085); rough = .42; f0 = vec3(.10); } if (roof) { k = vec3(.045, .150, .165) * (.7 + .6 * old); rough = .40; f0 = vec3(.08); }
  float moon = sat(dot(N, uMoonDir)), up = .5 + .5 * N.z; c = k * (uMoon * moon + uSky * (.35 + 1.0 * up) + haze(vPos) * .16 + beams(vPos, N) * 2.1); c += gloss(N, E, uMoonDir, rough, f0) * uMoon;
  // the lamp shines on its own gallery, and the glass is full of light
  float near = 1. / (1. + 60. * pow(max(vZ - 1.38, 1.38 - vZ), 2.)); if (steel) c += k * shine * lamp * 5. * near; if (roof) c += k * shine * lamp * 1.2 * (1. - smoothstep(1.468, 1.52, vZ)); if (!steel && !glass && !roof) c += k * shine * lamp * .10 * smoothstep(.6, 1.15, vZ);
  if (glass) { float bars = smoothstep(.03, .07, abs(fract(a * 8. / 6.2831853) - .5)); vec3 dark2 = vec3(.012, .022, .034) + gloss(N, E, uMoonDir, .12, vec3(.05)) * uMoon * 2.; c = mix(dark2, shine * (3.0 + 3.5 * pow(sat(dot(N, E)), 3.)), lamp) * mix(.16, 1., bars); }
  o = uFlip < 0. ? vec4(c, 1.) : pack(c);
}`;

/* -------------------------------------------------------------- the boat. uBoat: x, y, its direction, how much of it is there */
const BOAT_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=3) in float aKind; uniform mat4 uVP; uniform vec4 uBoat; uniform float uFlip, uTime, uSpeed; out vec3 vPos, vN; flat out float vKind;
void main() { float c = cos(uBoat.z), s = sin(uBoat.z), roll = .035 * sin(uTime * 1.7), lift = .012 * sin(uTime * 1.1) + aPos.x * .10 * uSpeed; vec3 p = aPos; p.y += roll * p.z * 2.; p.z += lift + roll * p.y; vPos = vec3(c * p.x - s * p.y + uBoat.x, s * p.x + c * p.y + uBoat.y, p.z); vN = vec3(c * aNormal.x - s * aNormal.y, s * aNormal.x + c * aNormal.y, aNormal.z); vKind = aKind; gl_Position = uVP * vec4(vPos.xy, vPos.z * uFlip, 1.); }`;
const BOAT_FS = `${HEAD}${PACK}${NOISE}${GLOSS}${LIGHTS}
uniform vec3 uEye, uMoonDir, uMoon, uSky; uniform vec4 uBoat; uniform float uFlip; in vec3 vPos, vN; flat in float vKind; out vec4 o;
void main() {
  if (vPos.z < -.01 || hash1(gl_FragCoord.xy) > uBoat.w * 1.001) discard; vec3 N = normalize(vN), E = normalize(uEye - vPos), k = vKind < .5 ? vec3(.62, .72, .80) : vKind < 1.5 ? vec3(.10, .15, .20) : vKind < 2.5 ? vec3(.50, .60, .68) : vec3(.10, .13, .17);
  vec3 c = k * (uMoon * sat(dot(N, uMoonDir)) * 1.25 + uSky * (1.0 + 1.6 * N.z) + haze(vPos) * .42 + beams(vPos, N)) + gloss(N, E, uMoonDir, .35, vec3(.04)) * uMoon; c += k * vec3(.55, .80, 1.) * (vKind > .5 && vKind < 1.5 ? .16 : .06) * uBoat.w; if (vKind > 3.5) c = vec3(.75, .95, 1.) * 9.; if (vKind > 2.5 && vKind < 3.5) c = vec3(.16, .62, .85) * 1.1; o = uFlip < 0. ? vec4(c, 1.) : pack(c);
}`;

/* ------------------------------------------------ the beams: light in the haze, wider and weaker with the distance */
const BEAM_VS = `${HEAD}${LIGHTS}uniform mat4 uVP; uniform vec3 uEye; uniform float uFlip; out float vS, vOff; flat out int vI;
void main() { int i = gl_InstanceID, k = gl_VertexID; vec2 q = vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5); vec3 d = along(i), a = uA[i].xyz; float s = q.x * (uB[i].w + .30); vS = s; vOff = (q.y * 2. - 1.) * 3.6 * (.040 + .030 * s); vI = i;
  vec3 p = a + d * s, half2 = a + d * uB[i].w * .5; p.z *= uFlip; half2.z *= uFlip; vec3 d2 = vec3(d.xy, d.z * uFlip), w = normalize(cross(d2, uEye - half2)); gl_Position = uA[i].w < .004 ? vec4(0., 0., 9., 1.) : uVP * vec4(p + w * vOff, 1.); }`;
const BEAM_FS = `${HEAD}${LIGHTS}uniform sampler2D uWaves; uniform float uTime; uniform vec3 uEye; in float vS, vOff; flat in int vI; out vec4 o;
void main() {
  float r = .040 + .030 * vS, x = abs(vOff) / r, len = uB[vI].w, core = exp(-x * x * 1.5), wide = exp(-x * 1.25) * .46 * (1. - smoothstep(2.4, 3.6, x)), n = texture(uWaves, vec2(vS * .045 - uTime * .006, vOff * .10 + float(vI) * .37)).x, n2 = texture(uWaves, vec2(vS * .11 - uTime * .013, vOff * .22 + float(vI) * .17)).x;
  float k = (core + wide) * pow(.075 / (r + .03), .62) * (1. + .55 * n + .38 * n2) * smoothstep(.02, .16, vS), end = 1. - smoothstep(len - .06 - 2.2 * uC[vI].w, len + .10, vS);
  o = vec4(uC[vI].rgb * uA[vI].w * k * end * .43, 1.);
}`;
/* The light around a lamp: strong in the middle, with two thin rays, as in a good lens */
const GLARE_VS = `${HEAD}${LIGHTS}uniform mat4 uVP; uniform vec3 uR, uU; uniform float uFlip; out vec2 vP; flat out int vI; void main() { int i = gl_InstanceID, k = gl_VertexID; vec2 q = vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5) * 2. - 1.; vP = q; vI = i; vec3 a = uA[i].xyz; a.z *= uFlip; gl_Position = uL[i].w < .004 ? vec4(0., 0., 9., 1.) : uVP * vec4(a + (uR * q.x + uU * q.y) * 1.15, 1.); }`;
const GLARE_FS = `${HEAD}${LIGHTS}in vec2 vP; flat in int vI; out vec4 o; void main() { float r = length(vP), k = .030 / (.012 + r * r * 3.) * (1. - smoothstep(.3, 1., r)); k += .28 * exp(-abs(vP.y) * 60.) * exp(-abs(vP.x) * 5.); o = vec4(uL[vI].rgb * uL[vI].w * k * .55 * (1. - smoothstep(.75, 1., r)), 1.); }`;

/* --------------------------------------- the track of the boat: the sea glows where it was stirred up. uLong: how far the boat has come */
const TRACK_VS = `${HEAD}layout(location=0) in vec4 aAt; uniform mat4 uVP; out vec2 vP; void main() { vP = aAt.zw; gl_Position = uVP * vec4(aAt.xy, .004, 1.); }`;
const TRACK_FS = `${HEAD}uniform sampler2D uWaves; uniform float uLong, uOn, uTime; uniform vec3 uGlow; in vec2 vP; out vec4 o;
void main() { float x = abs(vP.y), n = texture(uWaves, vec2(vP.x * .13, vP.y * .035 + .3)).x, n2 = texture(uWaves, vec2(vP.x * .41 + .2, vP.y * .09)).x, w = .42 + .16 * n; float k = exp(-x * x / (w * w)) * (.75 + .45 * n + .45 * n2) + .20 * exp(-x * 2.6); k *= smoothstep(0., .5, vP.x) * (1. - smoothstep(uLong - .25, uLong - .02, vP.x)) * (1. - smoothstep(.8, 1., x)); o = vec4(uGlow * max(k, 0.) * uOn * (.62 + .9 * exp((vP.x - uLong) * .9)), 1.); }`;
