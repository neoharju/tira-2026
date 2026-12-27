/* The light in the labyrinth. The walls are snow on top and ice on the sides. The ball of thread is the only lamp: how much of its light comes to a place on the ground is computed
   for the whole labyrinth in one small picture (LIGHT_FS). Light that goes through a wall isn't gone, but it gets weaker and greener with each centimetre of ice. */
"use strict";
const AREA = [-8.8, -4.4, 17.6, 8.8], MOONLIGHT = V.unit([-0.62, 0.55, 0.50]);
const PLACE = `
const vec4 AREA = vec4(-8.8, -4.4, 17.6, 8.8); const float T = .50, FOOT = .05, EDGE = .24;
vec2 at(vec2 p) { return (p - AREA.xy) / AREA.zw; }
// The height of the ground, d away from the foot of the wall (below 0: in a corridor), and how steep it is there
float wall(float d) { if (d <= 0.) return FOOT * smoothstep(-.17, 0., d); float x = 1. - sat(d / EDGE), x2 = x * x; return FOOT + (T - FOOT) * (1. - x2 * x2 * x); }
float steep(float d) { if (d <= 0.) { float x = sat((d + .17) / .17); return FOOT * 6. * x * (1. - x) / .17; } float x = 1. - sat(d / EDGE), x2 = x * x; return (T - FOOT) * 5. * x2 * x2 / EDGE; }`;

/* ------------------------------------------------- baked once: the plan */
const DIST_VS = `${HEAD}${PLACE}layout(location=0) in vec4 aLine; layout(location=1) in float aRadius; out vec2 vP; flat out vec4 vLine; flat out float vR;
void main() { vec2 a = aLine.xy, b = aLine.zw, m = vec2(aRadius + 1.45); vec2 lo = min(a, b) - m, hi = max(a, b) + m, p = mix(lo, hi, vec2(gl_VertexID & 1, gl_VertexID >> 1)); vP = p; vLine = aLine; vR = aRadius; gl_Position = vec4(at(p) * 2. - 1., 0., 1.); }`;
const DIST_FS = `${HEAD}in vec2 vP; flat in vec4 vLine; flat in float vR; out vec4 o; void main() { vec2 a = vP - vLine.xy, b = vLine.zw - vLine.xy; o = vec4(length(a - b * sat(dot(a, b) / max(dot(b, b), 1e-6))) - vR); }`;
/* r: the distance to the wall, gb: its direction, a: how much of the sky is visible */
const PLAN_FS = `${HEAD}${NOISE}${PLACE}uniform sampler2D uDist; in vec2 vUV; out vec4 o;
float far(vec2 p) { float s = texture(uDist, at(p)).r; for (int i = 0; i < 8; i++) { float a = float(i) * .7854; s += texture(uDist, at(p + .13 * vec2(cos(a), sin(a)))).r; } return s / 9. + .050 * (noise(p * 1.9 + 7.) - .5) + .016 * (noise(p * 7.) - .5); }
void main() {
  vec2 p = AREA.xy + vUV * AREA.zw, e = vec2(.014, 0.); float d = far(p); vec2 g = vec2(far(p + e.xy) - far(p - e.xy), far(p + e.yx) - far(p - e.yx)); g /= max(length(g), 1e-5);
  float h = wall(d), sky = 0.; for (int i = 0; i < 14; i++) { float a = 6.2831853 * (float(i) + hash1(gl_FragCoord.xy) * .9) / 14.; vec2 r = vec2(cos(a), sin(a)); float t = 0.; for (int k = 1; k < 9; k++) { float s = .022 * float(k * k); t = max(t, (wall(texture(uDist, at(p + r * s)).r) - h) / s); } sky += 1. - t / sqrt(1. + t * t); }
  o = vec4(d, g, sky / 14.); }`;
/* r: the light of the moon, gb: the slope of the snow, a: clouds in the ice */
const SNOW_FS = `${HEAD}${NOISE}${PLACE}uniform sampler2D uPlan; uniform vec3 uMoonDir; in vec2 vUV; out vec4 o;
float high(vec2 p) { return .30 * noise(p * vec2(.55, .85) + 3.) + .070 * noise(p * vec2(1.5, 2.1) + 9.) + .0036 * fbm(p * 5.1 + 11.) + .0009 * noise(p * 47.); }
void main() {
  vec2 p = AREA.xy + vUV * AREA.zw; float h = wall(texture(uPlan, vUV).r) + .012, open = 1.; for (int i = 1; i < 30; i++) { float t = float(i) * .026; vec2 q = p + uMoonDir.xy / uMoonDir.z * t; open = min(open, smoothstep(-.030 - t * .06, .030 + t * .06, h + t - wall(texture(uPlan, at(q)).r))); }
  float e = .010; vec2 g = vec2(high(p + vec2(e, 0.)) - high(p - vec2(e, 0.)), high(p + vec2(0., e)) - high(p - vec2(0., e))) / (2. * e);
  o = vec4(open, sat(g * .8 + .5), fbm(p * 1.3 + 20.)); }`;
/* A piece of ice, seen from the side: layers, clouds of small bubbles and a few cracks. It's repeated along the walls */
const ICE_FS = `${HEAD}${NOISE}in vec2 vUV; out vec4 o; float n2(vec2 p, vec2 k) { vec2 u = vUV, w = smoothstep(vec2(.80), vec2(1.), u); return mix(mix(fbm(p * k), fbm((p - vec2(1., 0.)) * k), w.x), mix(fbm((p - vec2(0., 1.)) * k), fbm((p - 1.) * k), w.x), w.y); }
void main() { float a = n2(vUV + 3., vec2(5., 26.)), b = n2(vUV + 9., vec2(11., 9.)), c = n2(vUV + 5., vec2(7., 7.)); float crack = exp(-abs(c - .47) * 90.); o = vec4(a, b, crack, 1.); }`;

/* -------------------------------- the light of the ball for all places */
const LIGHT_FS = `${HEAD}${PLACE}uniform sampler2D uPlan; uniform vec4 uBall; uniform vec3 uGlow; uniform float uShift; in vec2 vUV; out vec4 o;
void main() {
  vec2 p = AREA.xy + vUV * AREA.zw, to = uBall.xy - p; float D = length(to); if (D > 8.5) { o = vec4(0.); return; } vec2 r = to / max(D, 1e-4);
  float end = D * min(1., (T + .02) / uBall.z), t = .012 + .05 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uShift), cover = 0., ice = 0.;
  for (int i = 0; i < 40; i++) { if (t >= end) break; float d = texture(uPlan, at(p + r * t)).r, w = .018 + uBall.w * .9 * t / D, in1 = smoothstep(-w, w, d), st = clamp(abs(d) * .8, .045, .30); cover = max(cover, in1); ice += in1 * min(st, end - t); if (ice > .9) break; t += st; }
  vec3 through = exp(-ice * vec3(13., 4.6, 5.4)); o = vec4(uGlow * mix(vec3(1.), vec3(.35, .74, 1.12), smoothstep(.8, 5., D)) * mix(through, vec3(1.), 1. - cover) / (D * D + .40) * smoothstep(8.5, 4., D), 1.); }`;

/* --------------------------------- the track in the snow and the thread */
const TRACK_VS = `${HEAD}${PLACE}layout(location=0) in vec2 aPos; layout(location=1) in vec4 aData; out vec4 vData; void main() { vData = aData; gl_Position = vec4(at(aPos) * 2. - 1., 0., 1.); }`;
/* r: 1 in the middle of the track, g: the light of the thread */
const TRACK_FS = `${HEAD}uniform vec4 uCover[8]; uniform float uKeep; in vec4 vData; out vec4 o;
// Beyond its end, the light goes round the last point, so it has a round end
float past(float s, float lo, float hi) { return max(max(s - hi, lo - s), 0.); }
void main() { float v = vData.x, s = vData.y, w = vData.w; vec4 c = uCover[int(vData.z + .5)]; float a = past(s, c.x, c.y), b = past(s, c.z, c.w);
  o = vec4(c.x < c.y ? exp(-(v * v + a * a) / .0125) * uKeep : 0., c.z < c.w ? exp(-length(vec2(w, b)) * 6.5) : 0., 0., 1.); }`;

/* ------------------------------------------------------ snow and ice */
const LAND_VS = `${HEAD}${PLACE}layout(location=0) in vec2 aPos; uniform sampler2D uPlan; uniform mat4 uVP; out vec3 vPos;
void main() { vec2 p = aPos; vec4 q = textureLod(uPlan, at(p), 0.); if (q.r > -.027 && q.r < .23) { float l = q.r < .017 ? 0. : q.r < .053 ? .034 : q.r < .097 ? .074 : q.r < .157 ? .122 : .190; p += q.yz * (l - q.r); q.r = l; } vPos = vec3(p, wall(q.r)); gl_Position = uVP * vec4(vPos, 1.); }`;
const LAND_FS = `${HEAD}${PACK}${GLOSS}${PLACE}uniform sampler2D uPlan, uSnow, uIce, uLight, uTrack; uniform vec3 uEye, uMoonDir, uMoon, uSky, uGlow, uCord, uDone, uPage; uniform vec4 uBall; uniform float uHaze; in vec3 vPos; out vec4 o;
void main() {
  vec3 p = vPos, V = normalize(uEye - p); vec2 uv = at(p.xy); vec4 q = texture(uPlan, uv), s = texture(uSnow, uv); float d = q.r; vec3 N = normalize(vec3(-q.yz * steep(d), 1.));
  float side = smoothstep(.30, .78, 1. - N.z), low = 1. - smoothstep(-.05, .015, d), top = smoothstep(.02, .16, d); vec2 T2 = texture(uTrack, uv).rg, slope = (s.gb - .5) * 1.25 * mix(.55, 1., top) * (1. - side);
  if (low > 0. && T2.r > .008) { float e = .013; vec2 g = vec2(texture(uTrack, at(p.xy + vec2(e, 0.))).r - texture(uTrack, at(p.xy - vec2(e, 0.))).r, texture(uTrack, at(p.xy + vec2(0., e))).r - texture(uTrack, at(p.xy - vec2(0., e))).r) / (2. * e); float P = T2.r; slope += g * low * (.095 * smoothstep(.12, .5, P) - .070 * smoothstep(.0, .05, P) * (1. - smoothstep(.10, .22, P))); }
  N = normalize(N + vec3(slope, 0.) * vec3(-1.));
  vec3 way = uBall.xyz + vec3(0., 0., .10) - p; float dist = length(way); vec3 L = way / dist, ice = side > .01 ? textureLod(uIce, vec2(abs(q.y) > abs(q.z) ? p.y : p.x, p.z * 1.2) * .55, 1.).rgb : vec3(.5); ice.rg = smoothstep(vec2(.28), vec2(.68), ice.rg);
  vec3 E = texture(uLight, at(p.xy + N.xy * .075 * side)).rgb, deep = side > .01 ? texture(uLight, at(p.xy - N.xy * (.05 + .12 * ice.r) * side)).rgb : vec3(0.), round1 = textureLod(uLight, uv, 3.).rgb, wide = textureLod(uLight, uv, 5.).rgb;
  vec3 white = vec3(.80, .92, 1.), wet = mix(vec3(.30, .66, .80), vec3(.62, .88, .96), ice.g), skin = mix(white, wet, side * .82);
  float nl = sat((dot(N, L) + .28) / 1.28), up = step(T, uBall.z) * sat(L.z * 2.);
  // the ball: straight, through the skin of the walls, and thrown on by the snow around
  vec3 c = skin * E * nl * mix(1., mix(.25, 1., up), top) * mix(.37, .26 + .32 * ice.g, side);
  c += wet * deep * side * (.08 + .52 * ice.r + .5 * ice.b) + white * E * top * .24 * (1. - up);
  c += skin * (round1 * .13 + wide * .16) * mix(.45, 1., q.a);
  if (dist < 5.) c += gloss(N, V, L, mix(.62, .26, side), vec3(.05)) * E * mix(.16, .85, side) * mix(1., .3, top);
  // the moon and the sky
  c += skin * (uMoon * sat(dot(N, uMoonDir)) * s.r * mix(1., .35, low) + uSky * mix(q.a * q.a, q.a, top) * (.7 + .3 * N.z)); c += wet * uSky * side * ice.r * .7;
  // the thread on the ground, and the track that it leaves
  c += white * uCord * (T2.g * T2.g * .20 + textureLod(uTrack, at(p.xy + N.xy * .16 * side), 4.).g * .055) * (1. - top);
  c += uDone * low * (T2.r * T2.r * .085 + smoothstep(.02, .3, T2.r) * .016);
  // fine ice in the air of the corridors
  if (dist < 7.) { vec3 air = vec3(0.); float high = T + .22 - p.z; for (int i = 0; i < 3; i++) air += textureLod(uLight, at(p.xy + V.xy / V.z * high * (float(i) + .5) / 3.), 1.).rgb; c += air / 3. * high / V.z * uHaze; }
  vec2 far = pow(abs(p.xy - vec2(-.1, -.15)) / vec2(9.0, 4.75), vec2(3.2)); c = mix(c, uPage, smoothstep(.35, 1.10, far.x + far.y)); o = pack(c); }`;

/* --------------------------------------------------- thread and ball */
const CORD_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec2 aAlong; layout(location=3) in float aKind; uniform mat4 uVP; out vec3 vN; out vec3 vAt; flat out int vE;
void main() { vE = int(aKind + .5); vN = aNormal; vAt = vec3(aAlong, 0.); gl_Position = uVP * vec4(aPos, 1.); }`;
const CORD_FS = `${HEAD}${PACK}uniform vec4 uCover[8], uTint[8]; uniform vec4 uWave[8]; uniform vec3 uCord; uniform float uPulse; in vec3 vN, vAt; flat in int vE; out vec4 o;
void main() { vec4 c = uCover[vE]; float s = vAt.x; if (s < c.z || s > c.w) discard; vec3 N = normalize(vN); float twist = .5 + .5 * sin(vAt.y * 2. + s * 95.), up = .55 + .45 * N.z, w = uWave[vE].x + uWave[vE].y * s; float far = (w - uPulse) / .55, p = exp(-far * far);
  vec3 tint = mix(uCord, uTint[vE].rgb, uTint[vE].a); o = pack(tint * (.62 + .38 * twist) * up * (1.25 + 3.4 * p) + vec3(.7, 1., .9) * p * .8); }`;
const BALL_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; uniform mat4 uVP; uniform vec4 uBall; out vec3 vN, vPos; void main() { vPos = uBall.xyz + aPos * uBall.w; vN = aNormal; gl_Position = uVP * vec4(vPos, 1.); }`;
/* The thread is wound in seven directions. At each point, the bundle that lies on top is visible, and it hides the ones below. */
const BALL_FS = `${HEAD}${PACK}uniform mat3 uTurn; uniform vec3 uEye, uCord; uniform vec4 uBall; in vec3 vN, vPos; out vec4 o;
const vec3 AXIS[7] = vec3[7](vec3(.12, .20, .97), vec3(.93, .12, .35), vec3(-.45, .88, .15), vec3(.55, .60, -.58), vec3(-.70, -.30, .64), vec3(.25, -.92, .30), vec3(.72, -.55, -.42));
void main() {
  vec3 N = normalize(vN), n = N * uTurn, V = normalize(uEye - vPos); float best = -9., light = 0.; float lines = 3.4 * uBall.w / .34 + 1.4;
  for (int i = 0; i < 7; i++) { vec3 a = normalize(AXIS[i]); float c = dot(n, a), x = c * lines + float(i) * .37, f = fract(x) * 2. - 1., ridge = sqrt(max(1. - f * f, 0.)), along = atan(dot(n, normalize(cross(a, vec3(.31, .77, .55)))), dot(n, cross(a, normalize(cross(a, vec3(.31, .77, .55))))));
    float layer = .32 * sin(float(i) * 2.4 + 1.) - 3.2 * c * c + .24 * ridge + .10 * sin(along * 2. + float(i) * 1.7); if (layer > best) { best = layer; light = (.12 + .88 * ridge * ridge) * (.84 + .16 * sin(along * 24. + f * 2.4)) * (.62 + .38 * smoothstep(-1.2, .35, layer)); } }
  float nv = sat(dot(N, V)); o = pack(mix(uCord * .10, uCord * .80 + vec3(.50, .95, .80), light * light) * (.25 + 1.05 * nv)); }`;
