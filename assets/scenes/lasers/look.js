/* The light of the scene. A laser is a line, so its light on a point only depends on the distance to this line. Each queen has four of them:
   its row, its column and two diagonals. A square glows if its middle is on one of them, and this is exactly the rule of the algorithm. */
"use strict";
const SHARED = `
uniform vec4 uQ[8]; uniform vec3 uEye, uLaser, uRed, uMoonDir, uMoon, uSky, uPage; uniform float uTime, uSize, uFlip; uniform mat4 uVP; uniform vec2 uView; uniform sampler2D uMirror;
/* uQ: x, y, how far the queen is up, how strong its lasers are. ways(e): the distances to its four lines */
vec4 ways(vec2 e) { return vec4(e.y, e.x, (e.x - e.y) * .70711, (e.x + e.y) * .70711); }
uniform vec4 uBad, uNo; float blocked(vec2 c) { return max(step(abs(c.y - uBad.x), .5) * smoothstep(c.x - .5, c.x + .1, uBad.y) * uBad.z, step(distance(c, uNo.xy), .4) * uNo.z); }`;

/* ---- the squares: 64 plates of dark glass. They come up from below when the board grows */
const PLATE_VS = `${HEAD}${SHARED}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; out vec3 vPos, vN; flat out vec2 vCell; flat out float vUp;
void main() { vCell = vec2(float(gl_InstanceID % 8), float(gl_InstanceID / 8)) - 3.5; float m = max(abs(vCell.x), abs(vCell.y)); vUp = smoothstep(m + .02, m + .62, uSize); vN = aNormal; vPos = aPos + vec3(vCell, -.34 * (1. - vUp)); gl_Position = vUp < .001 ? vec4(2., 2., 2., 1.) : uVP * vec4(vPos, 1.); }`;
const PLATE_FS = `${HEAD}${PACK}${GLOSS}${DICE}${SHARED}uniform vec4 uAim; in vec3 vPos, vN; flat in vec2 vCell; flat in float vUp; out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vPos); float hit = 0., strip = 0., wide = 0., foot = 0., under = 1.;
  for (int i = 0; i < 8; i++) {
    vec4 q = uQ[i]; if (q.w + q.z < .002) continue; vec4 on = (1. - smoothstep(.16, .52, abs(ways(vCell - q.xy)))) * q.w, x = abs(ways(vPos.xy - q.xy)); hit = max(hit, max(max(on.x, on.y), max(on.z, on.w)));
    strip += dot(on, .0007 / (x * x + .0007)); wide += dot(on, exp(-x * 4.2)); vec2 e = vPos.xy - q.xy; float r = length(e); foot += q.w * exp(-max(r - .27, 0.) * 9.) * smoothstep(.20, .30, r); under *= 1. - .70 * q.z * exp(-pow(max(r - .10, 0.) / .24, 2.)); }
  vec2 b = .485 - abs(vPos.xy - vCell); float rim = min(b.x, b.y), edge = exp(-max(rim, 0.) / .026), inner = exp(-max(rim, 0.) / .13), top = smoothstep(.6, .98, N.z);
  float bad = blocked(vCell);
  /* the light in the plate: it runs along the beam, and it comes out at the edges */
  vec3 light = uLaser * (hit * (.030 + .46 * edge + .050 * inner) + .75 * (1. - exp(-.55 * strip - .085 * wide)) * top); light = mix(light, uRed * (.050 + .60 * edge + .12 * inner + .34 * (1. - exp(-.6 * strip - .1 * wide)) * top), bad);
  light += uLaser * foot * .22 * (1. - bad);
  vec2 d = abs(vPos.xy - uAim.xy); float ring = max(d.x, d.y); light += vec3(.10, .42, 1.) * uAim.z * (1. - bad) * (1.5 * exp(-pow((ring - .455) / .018, 2.)) + .05 * step(ring, .455));
  float odd = mod(vCell.x + vCell.y + 7., 2.), rough = mix(.20, .33, odd), scratch = noise(vPos.xy * 26.) * noise(vPos.xy * 7. + 4.); vec3 base = vec3(.0052, .0094, .0175) * (1. + .5 * scratch);
  float nv = sat(dot(N, V)), F = .13 + .60 * pow(1. - nv, 4.); vec2 uv = gl_FragCoord.xy / uView + N.xy * vec2(.03, -.03); vec3 back = textureLod(uMirror, uv, mix(.8, 2.4, odd)).rgb;
  vec3 c = (base * (uMoon * 2.6 * sat(dot(N, uMoonDir)) + uSky * 3.) * under + gloss(N, V, uMoonDir, rough, vec3(.05)) * uMoon * .55 * under + F * uSky * 1.1) * (1. - .9 * bad) + F * mix(back, uRed * dot(back, vec3(.2, .4, .4)), bad) * 1.25 + light * mix(.45, 1., under);
  o = pack(mix(uPage * .55, c, smoothstep(0., .8, vUp)));
}`;

/* ---- the ground around the board, and the frame where the lasers end */
const GROUND_VS = `${HEAD}${SHARED}out vec3 vPos; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vPos = vec3(p * 26., -.14); gl_Position = uVP * vec4(vPos, 1.); }`;
const GROUND_FS = `${HEAD}${PACK}${DICE}${SHARED}in vec3 vPos; out vec4 o;
void main() {
  float d = length(max(abs(vPos.xy) - uSize - .3, 0.)), light = 0.; for (int i = 0; i < 8; i++) light += uQ[i].w; vec3 V = normalize(uEye - vPos); float F = .03 + .5 * pow(1. - V.z, 4.);
  vec3 c = uPage * .62 + uLaser * light * .0032 * exp(-d * .85) * (1. + .5 * noise(vPos.xy * 3.)); vec3 m = textureLod(uMirror, gl_FragCoord.xy / uView, 3.6).rgb; c += F * dot(m, vec3(.2, .4, .4)) * vec3(.10, .55, .95) * .6; o = pack(c * mix(1., .35, exp(-d * 7.)));
}`;
const FRAME_VS = `${HEAD}${SHARED}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; out vec3 vPos, vN; flat out float vSide;
void main() { float L = uSize + .162, k = float(gl_InstanceID); vec3 p = aPos, n = aNormal; p.x += sign(p.x) * (L - 1.); p.y += uSize + .108; for (int i = 0; i < gl_InstanceID; i++) { p.xy = vec2(-p.y, p.x); n.xy = vec2(-n.y, n.x); } vSide = k; vPos = p; vN = n; vPos.z *= uFlip; vN.z *= uFlip; gl_Position = uVP * vec4(vPos, 1.); }`;
const FRAME_FS = `${HEAD}${PACK}${GLOSS}${NOISE}${SHARED}uniform vec4 uMark; in vec3 vPos, vN; flat in float vSide; out vec4 o;
void main() {
  if (vPos.z * uFlip < -.13) discard; vec3 N = normalize(vN), V = normalize(uEye - vPos); float z = vPos.z * uFlip; vec2 inward = -normalize(vSide < .5 ? vec2(0., 1.) : vSide < 1.5 ? vec2(-1., 0.) : vSide < 2.5 ? vec2(0., -1.) : vec2(1., 0.)); float face = sat(dot(N.xy, inward)), spot = 0., haze = 0.;
  for (int i = 0; i < 8; i++) { vec4 q = uQ[i]; if (q.w < .002) continue; vec4 x = abs(ways(vPos.xy - q.xy)); vec4 k = exp(-x * x / .0011) + .05 * exp(-x / .09); spot += dot(k, vec4(1.)) * q.w; }
  float h = exp(-pow((z - .046) / .036, 2.)); vec3 c = vec3(.0045, .0078, .0135) * (uMoon * 2.4 * sat(dot(N, uMoonDir)) + uSky * 3.) + gloss(N, V, uMoonDir, .24, vec3(.14)) * uMoon * 1.1 + (.03 + .3 * pow(1. - sat(dot(N, V)), 4.)) * uSky;
  c += uLaser * spot * (face * h * 3.2 + .10 * smoothstep(.7, 1., N.z));
  /* the mark at the row where the search is */
  if (vSide > .5 && vSide < 1.5 || vSide > 2.5) { float m = smoothstep(.36, .30, abs(vPos.y - uMark.x)) * smoothstep(.8, 1., N.z) * smoothstep(.034, .020, abs(abs(vPos.x) - uSize - .108)); c = mix(c, mix(vec3(.10, .42, 1.) * 1.3, uRed * .55, uMark.z), m * uMark.y); }
  o = pack(c);
}`;

/* ---- the queens: white glass, with a ring of light at the foot */
const QUEEN_VS = `${HEAD}${SHARED}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; out vec3 vPos, vN, vObj; flat out vec4 vQ;
void main() { vQ = uQ[gl_InstanceID]; vObj = aPos; vN = aNormal; vPos = vec3(vQ.xy, 0.) + aPos - vec3(0., 0., 1.06 * (1. - vQ.z)); vPos.z *= uFlip; vN.z *= uFlip; gl_Position = vQ.z < .004 ? vec4(2., 2., 2., 1.) : uVP * vec4(vPos, 1.); }`;
const QUEEN_FS = `${HEAD}${PACK}${GLOSS}${SHARED}in vec3 vPos, vN, vObj; flat in vec4 vQ; out vec4 o;
void main() {
  if (vPos.z * uFlip < -.004) discard; vec3 N = normalize(vN), V = normalize(uEye - vPos), L = uMoonDir; if (uFlip < 0.) { V = normalize(vec3(uEye.xy, uEye.z) - vPos); L.z = -L.z; }
  float z = vObj.z, rad = length(vObj.xy), cup = 1. - .72 * step(.7655, z) * step(rad, .146) * step(0., N.z * uFlip) * (1. - smoothstep(.772, .872, z)), nl = dot(N, L), wrap = sat((nl + .35) / 1.35), up = N.z * uFlip, power = vQ.w; vec3 white = vec3(.62, .74, .86);
  vec3 c = white * (uMoon * 2.3 * wrap * wrap * wrap + uSky * (.75 + .65 * up)); c += gloss(N, V, L, .20, vec3(.05)) * uMoon * 2.2; c *= cup; float side = pow(1. - sat(dot(N, V)), 3.) * cup; c += white * side * sat(.55 + .45 * N.x) * uMoon * .55;
  /* light from its own ring, and a little of it runs up inside of the glass */
  c += white * uLaser * power * (.62 * exp(-max(z - .06, 0.) / .070) * (.50 + .30 * abs(up)) + .055 * exp(-z / .30) + .006);
  /* the lasers of the others shine on it from the side */
  for (int i = 0; i < 8; i++) { vec4 q = uQ[i]; vec2 e = q.xy - vPos.xy; float r = dot(e, e); if (q.w < .01 || r < .3) continue; vec3 D = normalize(vec3(e, -.2 * uFlip)); c += white * uLaser * q.w * sat(dot(N, D) * .7 + .3) * .10 * exp(-z * 3.) / (.6 + r); }
  float ring = smoothstep(.272, .284, length(vObj.xy)) * smoothstep(.016, .026, z) * (1. - smoothstep(.056, .066, z)); c = mix(c, uLaser * (.05 + 4.2 * power), ring); o = pack(c);
}`;

/* ---- the lasers: a thin bright line and the smoke that it shines through */
const BEAM_VS = `${HEAD}${SHARED}out float vX, vS; flat out float vLong, vPower; out vec2 vAt, vUnder; out float vZ;
const vec2 CORNER[6] = vec2[6](vec2(0., 0.), vec2(1., 0.), vec2(0., 1.), vec2(1., 0.), vec2(1., 1.), vec2(0., 1.));
void main() {
  vec4 q = uQ[gl_InstanceID / 8]; float a = float(gl_InstanceID % 8) * .78539816; vec2 d = vec2(cos(a), sin(a)); vec2 u = CORNER[gl_VertexID];
  float W = uSize + .062, tx = abs(d.x) < .01 ? 99. : (W - sign(d.x) * q.x) / abs(d.x), ty = abs(d.y) < .01 ? 99. : (W - sign(d.y) * q.y) / abs(d.y), ends = min(tx, ty); vLong = ends; vPower = q.w; vS = mix(.27, ends, u.x); vX = mix(-.34, .34, u.y);
  vec3 A = vec3(q.xy, .046 * uFlip), D = vec3(d, 0.), P = A + D * vS, E = normalize(uEye - P), side = normalize(cross(D, E)); P += side * vX; vAt = P.xy; vZ = P.z; E = normalize(uEye - P); vUnder = P.xy - E.xy / E.z * P.z; vec4 c = uVP * vec4(P, 1.), n = uVP * vec4(P + E * .30, 1.); gl_Position = q.w < .004 || ends < .3 ? vec4(2., 2., 2., 1.) : vec4(c.xy, n.z / n.w * c.w, c.w);
}`;
const BEAM_FS = `${HEAD}${DICE}${SHARED}in float vX, vS; flat in float vLong, vPower; in vec2 vAt, vUnder; in float vZ; out vec4 o;
/* The side of the frame in front hides the end of a beam. over: how far above its round edge one looks at this point */
float seen() { vec2 e = normalize(uEye.yz - vec2(vAt.y, vZ)); float over = dot(vec2(e.y, -e.x), vec2(vAt.y + uSize + .068, vZ - .084)) - .014, w = fwidth(over) * .7; return uFlip > 0. ? smoothstep(-w, w, over) : 1.; }
void main() {
  float x = abs(vX), smoke = fbm(vAt * 1.7 + vec2(uTime * .10, -uTime * .06)), wisp = fbm(vAt * 4.6 + vec2(-uTime * .16, uTime * .12) + smoke * 2.); smoke = pow(smoothstep(.30, .82, smoke * .62 + wisp * .48), 1.5) * 1.6;
  float core = exp(-x * x / .000052), glow = exp(-x / .017), wide = exp(-x / .115) * smoke, ends = smoothstep(.27, .30, vS) * smoothstep(0., .02, vLong - vS), start = exp(-(vS - .27) / .10), stop = exp(-(vLong - vS) / .05);
  vec2 cell = floor(vUnder) + .5; float bad = blocked(cell) * step(max(abs(vUnder.x), abs(vUnder.y)), uSize + .02), in2 = smoothstep(uSize + .15, uSize - .02, max(abs(vAt.x), abs(vAt.y))); wide *= in2 * smoothstep(.0, .30, vLong - vS); stop = exp(-length(vec2(vX, vLong - vS)) / .035); glow *= mix(.25, 1., in2); vec3 col = mix(uLaser, uRed * .62, bad);
  vec3 c = col * (4.6 * core + .55 * glow * (.45 + 1.1 * smoke) + .34 * wide + .9 * start * glow + 1.5 * stop) + mix(vec3(.50, .58, .62), vec3(.62, .20, .20), bad) * core * 1.6; o = vec4(c * ends * seen() * vPower * (1. - smoothstep(.26, .34, x)), 1.);
}`;
