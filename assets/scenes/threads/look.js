/* A meadow at night with a drop of dew on every blade. The drops are the points, and four glass balls hang over them. An elastic thread goes from every drop to a ball. */
"use strict";
const POINTS = 190, BALLS = 4, HIGH = 0.95, RB = 0.40;
const COMMON = `uniform vec4 uB[${BALLS}]; uniform vec3 uTone[${BALLS}]; uniform vec3 uEye, uMoonDir, uMoon, uSky, uPage; uniform float uTime, uCells;
/* The drop on the blade p, and its radius in pixels */
vec3 drop(vec4 p) { return vec3(p.x + .03 * sin(uTime * 1.1 + p.w * 40. + p.x), p.yz); }
float size(vec4 p, vec2 view) { return (3. + p.w) * view.x / 1000.; }`;
const FIELD_FS = `${HEAD}${GLOSS}${DICE}${COMMON}in vec3 vRay; in vec2 vUV; out vec4 o;
void main() {
  vec3 d = normalize(vRay), c = uPage * .5; float t = d.z < 0. ? -uEye.z / d.z : 1e4; if (t < 200.) {
    vec3 P = uEye + d * t; vec2 q = P.xy; float a = 1e9, b = 1e9; int who = 0; for (int i = 0; i < ${BALLS}; i++) { vec2 e = q - uB[i].xy; float r = dot(e, e); if (r < a) { b = a; a = r; who = i; } else if (r < b) b = r; }
    float blades = noise(q * vec2(9., 3.5) + noise(q * 2.) * 2.) * .6 + noise(q * vec2(26., 9.)) * .4, soft = fbm(q * .55 + 3.); vec3 base = vec3(.012, .024, .030) * (.35 + 1.3 * blades * blades + .6 * soft); c = base * (uMoon * .55 + uSky);
    for (int i = 0; i < ${BALLS}; i++) { vec3 e = vec3(uB[i].xy, ${HIGH.toFixed(2)}) - P; float r2 = dot(e, e); c += base * uTone[i] * 5.5 * e.z / sqrt(r2) / (r2 + .25) + uTone[i] * .010 * exp(-r2 * .55); }
    /* the border between two balls: where both of them are equally far away */
    float line = (sqrt(b) - sqrt(a)); c += uTone[who] * uCells * (.0085 * (.6 + .8 * blades) + .055 * exp(-line * 9.) + .16 * exp(-line * line * 900.)); c = mix(c, uPage * .5, smoothstep(6.5, 12., length(q * vec2(.8, 1.))));
  } o = vec4(c, 1.);
}`;
/* aP: place of the drop, how high, a random number. aT: the ball of the new thread, how far it has grown, the ball of the old one, how much of it is left */
const BLADE_VS = `${HEAD}${COMMON}uniform mat4 uVP; uniform vec2 uView; layout(location=0) in vec4 aP; layout(location=1) in vec4 aT; out vec2 vQ; flat out vec3 vC; flat out float vKind;
void main() {
  int k = gl_VertexID / 6, j = gl_VertexID % 6; vec2 q = vec2[6](vec2(-1., 0.), vec2(1., 0.), vec2(-1., 1.), vec2(1., 0.), vec2(1., 1.), vec2(-1., 1.))[j]; vec3 top = drop(aP); vKind = float(k); vC = mix(vec3(.10, .17, .22), uTone[int(aT.x)], aT.y);
  if (k == 0) { vec3 p = mix(vec3(aP.xy, 0.), top, q.y); vec4 c = uVP * vec4(p, 1.); c.x += q.x * mix(1.5, .7, q.y) / uView.x * 2. * c.w; vQ = q; gl_Position = c; }
  else { vec4 c = uVP * vec4(top, 1.); vQ = vec2(q.x, q.y * 2. - 1.) * 3.; c.xy += vQ * size(aP, uView) / uView * 2. * c.w; gl_Position = c; }
}`;
/* uDeep: for the depths, only the stem and the drop without its light */
const BLADE_FS = `${HEAD}uniform float uDeep; in vec2 vQ; flat in vec3 vC; flat in float vKind; out vec4 o; void main() { if (uDeep > .5 && vKind > .5 && dot(vQ, vQ) > 1.) discard;
  if (vKind < .5) { o = vec4(vec3(.012, .030, .034) + vC * .10 * vQ.y * vQ.y, .85); return; } float r = length(vQ), a = smoothstep(1.12, .85, r), hi = exp(-dot(vQ - vec2(-.35, .38), vQ - vec2(-.35, .38)) * 14.); o = vec4(a * (vC * (.45 + .75 * r * r) + vec3(.8, .95, 1.) * hi * .9) + vC * .10 * exp(-max(r - 1., 0.) * 2.2) * smoothstep(3., 1.8, r), a); }`;
const THREAD_VS = `${HEAD}${COMMON}uniform mat4 uVP; uniform vec2 uView; uniform float uOld; layout(location=0) in vec4 aP; layout(location=1) in vec4 aT; out vec3 vQ; flat out vec3 vC; flat out float vLight;
vec3 at(float u, vec3 A, vec3 B, float shake) { vec3 p = mix(A, B, u); p.z += sin(PI * u) * (shake * sin(uTime * 31. + aP.w * 60.) - .015 * length(B - A)); return p; }
void main() {
  vec4 ball = uB[int(uOld > .5 ? aT.z : aT.x)]; float g = uOld > .5 ? aT.w : aT.y, u = float(gl_VertexID / 2) / 14., side = float(gl_VertexID & 1) * 2. - 1.; vec3 A = vec3(ball.xy, ${HIGH.toFixed(2)}), D = drop(aP), B = D; if (uOld < .5) B = mix(A, B, g); else A = mix(B, A, g);
  vec4 a = uVP * vec4(at(u, A, B, ball.z), 1.), b = uVP * vec4(at(u + .02, A, B, ball.z), 1.), d = uVP * vec4(D, 1.); vec2 t = normalize((b.xy / b.w - a.xy / a.w) * uView), n = vec2(-t.y, t.x); vQ = vec3(side, u, .5 * length((a.xy / a.w - d.xy / d.w) * uView) / size(aP, uView)); a.xy += n * side * 3.2 * max(1., uView.x / 1100.) / uView * 2. * a.w; vC = uTone[int(uOld > .5 ? aT.z : aT.x)]; vLight = smoothstep(0., .05, g) * (uOld > .5 ? g : 1.); gl_Position = vLight < .01 ? vec4(2., 2., 2., 1.) : a;
}`;
/* vQ: across the thread, along it, and how far from the middle of its own drop, in radii. The thread ends at the edge of the drop */
const THREAD_FS = `${HEAD}in vec3 vQ; flat in vec3 vC; flat in float vLight; out vec4 o; void main() { float x = abs(vQ.x); o = vec4(vC * vLight * (.60 * exp(-x * x * 26.) + .05 * (1. - x)) * mix(1.25, .75, vQ.y) * smoothstep(.8, 1.1, vQ.z), 1.); }`;
/* A ball of glass with a light in it */
const BALL_VS = `${HEAD}${COMMON}uniform mat4 uVP; uniform vec3 uR, uU; uniform vec4 uOrder; out vec2 vQ; flat out int vI; void main() { vI = int(uOrder[gl_InstanceID] + .5); vQ = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * 2.6; vec4 b = uB[vI]; gl_Position = uVP * vec4(vec3(b.xy, ${HIGH.toFixed(2)}) + (uR * vQ.x + uU * vQ.y) * ${RB.toFixed(2)}, 1.); }`;
const BALL_FS = `${HEAD}${DICE}${COMMON}uniform vec3 uR, uU, uFwd; in vec2 vQ; flat in int vI; out vec4 o;
void main() {
  float r = length(vQ), px = fwidth(r), a = smoothstep(1. + px, 1. - px, r), z = sqrt(max(1. - r * r, 0.)); vec3 T = uTone[vI], N = normalize(uR * vQ.x + uU * vQ.y - normalize(uFwd) * z), H = normalize(uMoonDir - normalize(uFwd)); float hot = uB[vI].w;
  float core = exp(-r * r * 7.), inner = noise(vQ * 2.2 + uTime * .25 + float(vI) * 7.), rim = pow(1. - z, 2.6), wet = pow(sat(dot(N, H)), 90.); vec3 c = T * (.10 + .30 * inner * z + 1.5 * core + .95 * rim * (.55 + .45 * N.z)) + vec3(.85, .96, 1.) * (wet * 1.4 + core * .30) + vec3(.35, .62, 1.) * hot * rim * 1.2;
  vec3 halo = T * exp(-max(r - 1., 0.) * 2.6) * smoothstep(2.6, 1.4, r) * (1. - a) * .22; o = vec4(c * a + halo, a * .94);
}`;
