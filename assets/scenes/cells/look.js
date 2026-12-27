/* Cells under a microscope, with the light from the side: the water is dark, and every skin catches the light. A page is a capsule. Its height over the plane follows from the distance to its skin,
   so it's bent like a drop, breaks the light of the background and has a bright rim. Two pages that divide are one shape as long as they are close to each other (smin). */
"use strict";
const PLANE = `uniform vec4 uCam; uniform vec2 uSize; vec4 onScreen(vec2 p) { return vec4((p - uCam.xy) * uCam.z / uSize * 2., 0., 1.); }`;      // uCam: the middle, and CSS pixels per unit
const CORNERS = `const vec2 CORNER[6] = vec2[6](vec2(0., 0.), vec2(1., 0.), vec2(0., 1.), vec2(1., 0.), vec2(1., 1.), vec2(0., 1.));`;

/* ---- the water: other cells far out of focus, and dust that drifts */
const WATER_FS = `${HEAD}${DICE}uniform vec4 uCam; uniform vec2 uSize; uniform vec3 uPage; uniform float uTime; in vec2 vUV; out vec4 o;
void main() {
  vec2 p = (vUV - .5) * uSize / 110. + uCam.xy * .12; float haze = fbm(p * .30 + vec2(uTime * .012, 3.)), far = 0., rim = 0.;
  for (int k = 0; k < 3; k++) { vec2 g = p * .24 + float(k) * 5.7 + vec2(uTime * .010, 0.), id = floor(g), h = hash2(id + float(k) * 13.), e = (fract(g) - .35 - .3 * h) * vec2(1., 1.7 + h.y); float d = length(e), on = step(.45, h.x); far += on * smoothstep(.34, .16, d); rim += on * exp(-pow((d - .25) / .05, 2.)); }
  vec3 c = uPage * .36 + vec3(.0020, .0100, .0220) * haze + vec3(.0014, .0110, .0190) * far + vec3(.0010, .0130, .0170) * rim;
  for (int k = 0; k < 2; k++) { float s = 1.7 + 1.5 * float(k); vec2 g = p * s + vec2(uTime * .03 * (1. + float(k)), uTime * .02) + float(k) * 7.3, id = floor(g), h = hash2(id + float(k) * 31.); float d = length(fract(g) - .28 - .44 * h); c += vec3(.012, .070, .095) * smoothstep(.11, .0, d) * step(.80, h.y) * .8; }
  vec2 q = vUV - .5; o = vec4(c * (1. - 1.1 * dot(q, q)), 1.);
}`;

/* ---- the threads from a page to its children, and the short ones between two leaves */
const THREAD_VS = `${HEAD}${PLANE}uniform vec4 uAB; uniform float uGrow, uFlat; out vec2 vS;
void main() {
  float t = float(gl_VertexID / 2) / 32., side = float(gl_VertexID & 1) * 2. - 1.; vec2 a = uAB.xy, b = uAB.zw; float m = (a.y - b.y) * .55, u = t * uGrow, v = 1. - u;
  vec2 p, d; if (uFlat > .5) { p = mix(a, b, u); d = b - a; } else { vec2 c1 = a - vec2(0., m), c2 = b + vec2(0., m); p = v * v * v * a + 3. * v * v * u * c1 + 3. * v * u * u * c2 + u * u * u * b; d = v * v * (c1 - a) + 2. * v * u * (c2 - c1) + u * u * (b - c2); }
  vec2 n = normalize(vec2(-d.y, d.x)); vS = vec2(side * .30, u); gl_Position = onScreen(p + n * side * .30);
}`;
const THREAD_FS = `${HEAD}uniform float uTime, uLight, uFlat; uniform vec3 uTone; in vec2 vS; out vec4 o;
void main() {
  float w = uFlat > .5 ? .034 : mix(.105, .050, smoothstep(0., .22, vS.y)) + .05 * smoothstep(.86, 1., vS.y), x = vS.x / w, a = abs(x), px = fwidth(x), in1 = smoothstep(1. + px, 1. - px, a), z = sqrt(max(1. - x * x, 0.));
  vec3 c = uTone * in1 * (.10 + .95 * pow(1. - z, 1.6) + .55 * exp(-pow((x + .45) / .20, 2.))) + uTone * .10 * exp(-a * .9); o = vec4(c * uLight, .55 * in1 * uLight);
}`;

/* ---- the pages */
const CELL_VS = `${HEAD}${PLANE}${CORNERS}uniform vec4 uBox; out vec2 vP; void main() { vP = mix(uBox.xy, uBox.zw, CORNER[gl_VertexID]); gl_Position = onScreen(vP); }`;
/* The skin is uneven, and fibres run along it: they follow the lines of the same depth. Around every key, they bend to it. */
const CELL_FS = `${HEAD}${DICE}uniform vec4 uA[2], uKeys[12]; uniform vec3 uTones[12], uRim, uCool; uniform int uN; uniform float uK, uTwo, uTime, uSeed, uHot, uFull, uSplit; uniform vec4 uCam; uniform vec2 uSize; uniform sampler2D uBack; in vec2 vP; out vec4 o;
float wave(vec2 p) { vec2 q = p + vec2(uSeed * 1.7, uSeed); return (noise(q * .62 + uTime * .05) - .5) * .42 + (noise(q * 1.7 - uTime * .07) - .5) * .20 + (noise(q * 5.1) - .5) * .045; }
float cap(vec2 p, vec4 a, float w) { return length(p - vec2(clamp(p.x, a.x, a.y), a.z)) - a.w * (1. + w * (1. + .5 * uFull)); }
float skin(vec2 p, float w) { float a = cap(p, uA[0], w); if (uTwo < .5) return a; float b = cap(p, uA[1], w), k = 1.75 * uK + .001, h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * h * k / 6.; }
float ridge(vec2 p) { float n = noise(p); n = 1. - abs(2. * n - 1.); n *= n; return n * n * n; }
void main() {
  float w = wave(vP), d = skin(vP, w), e = .03, px = 1.2 / uCam.z; vec2 g = vec2(skin(vP + vec2(e, 0.), wave(vP + vec2(e, 0.))), skin(vP + vec2(0., e), wave(vP + vec2(0., e)))) - d; g /= max(length(g), 1e-5);
  float R = uA[0].w, fuzz = noise(vP * 11. + uSeed) * .030, a = smoothstep(.020 + px, -.030 - px, d - fuzz), t = clamp(-d / R, 0., 1.), z = sqrt(max(1. - (1. - t) * (1. - t), 0.)); vec3 N = normalize(vec3(g * (1. - t), z + .02)); vec2 uv = ((vP - uCam.xy) * uCam.z / uSize) + .5;
  /* fibres in two layers. d - w … : how deep, and x: how far along */
  float bend = 0.; for (int i = 0; i < uN; i++) { vec2 q = vP - uKeys[i].xy; bend += uKeys[i].z * exp(-dot(q, q) * 4.5); }
  float depth = d * (1. - .25 * bend) + .10 * (noise(vP * 1.3 + uSeed) - .5); vec2 f1 = vec2(vP.x * .9 + uSeed + g.y * .6, depth * 9.5), f2 = vec2(vP.x * 1.5 - uSeed * 2. + g.y, depth * 17. + 4.);
  float fibre = ridge(f1) * 1.0 + ridge(f2) * .65, cross_ = ridge(vec2(vP.x * 5.2 + depth * 2.4 + uSeed, vP.y * 1.3)) * .38, body = fbm(vP * 2.6 + uSeed), clots = smoothstep(.55, .80, fbm(vP * 6.5 - uSeed));
  vec3 cool = mix(vec3(.012, .120, .330), vec3(.008, .260, .300), smoothstep(.3, .7, noise(vP * .7 + uSeed * 3.))), line = mix(uCool, vec3(.10, .72, .70), .35 * body), shell = mix(line, uRim, step(.01, uFull));
  vec3 L = normalize(vec3(-.50, .66, .56)); float light = sat(dot(N, L)), under = sat(dot(N, normalize(vec3(.5, -.75, .25)))), wet = pow(sat(dot(N, normalize(L + vec3(0., 0., 1.)))), 34.);
  vec3 c = textureLod(uBack, uv - N.xy * vec2(.035, .07), 2.).rgb * .8;
  c += cool * (.060 + .30 * body * body) * (.35 + 1.1 * light) + cool * clots * .16 * t + line * (fibre + cross_ * t) * (.16 + .30 * (1. - z) + .22 * light) * smoothstep(0., .12, t);
  c += shell * (1. + .7 * uFull) * (.55 * exp(-pow((d + .055) / .034, 2.)) * (.20 + 1.0 * light + .30 * under) * (.55 + .9 * noise(vP * 4. + uSeed))) + vec3(.45, .80, .90) * wet * (.05 + .16 * noise(vP * 7. + uSeed));
  /* bubbles in the jelly */
  { vec2 q = vP * 2.3 + uSeed, id = floor(q), h = hash2(id + 3.); float r = length(fract(q) - .3 - .4 * h), s = .07 + .10 * h.x; float on = step(.62, h.y) * smoothstep(.25, .55, t) * (1. - sat(bend * 1.6)); c *= 1. - .45 * on * smoothstep(s, s - .05, r); c += line * on * .22 * exp(-pow((r - s) / .028, 2.)); }
  for (int i = 0; i < uN; i++) { vec2 q = vP - uKeys[i].xy; float r = length(q); c *= 1. - .30 * uKeys[i].z * smoothstep(.62, .40, r); c += uTones[i] * uKeys[i].z * uKeys[i].w * (.26 * exp(-r * r * 4.2)) * (.35 + .65 * z) * (.6 + .8 * body); }
  if (uTwo > .5 && uSplit > .01) { vec2 A = vec2(uA[0].y, uA[0].z), B = vec2(uA[1].x, uA[1].z), D = B - A; float l = length(D), s = dot(vP - A, D) / (l * l), y = (vP.y - A.y) + .03 * (noise(vP * 6.) - .5), f = 0.; if (s > -.1 && s < 1.1) { float arch = sin(PI * clamp((s + .1) / 1.2, 0., 1.)); for (int i = -4; i <= 4; i++) f += exp(-pow((y - float(i) * .125 * arch) / .014, 2.)); f *= smoothstep(-.1, .1, s) * smoothstep(1.1, .9, s); } c += vec3(.35, .85, .55) * f * uSplit * .55 * t; }
  c += uCool * uHot * (.05 + .30 * fibre);
  float halo = exp(-max(d, 0.) * 5.) * (1. - a) * smoothstep(.85, .2, d); o = vec4(c * a + uRim * halo * (.016 + .04 * uHot), a * .96);
}`;

/* ---- the keys: solid ones in the leaves, and rings of glass for the copies above them */
const KEY_VS = `${HEAD}${PLANE}${CORNERS}layout(location=0) in vec4 aAt; layout(location=1) in vec4 aTone; out vec2 vQ; flat out vec4 vAt, vTone; void main() { vQ = (CORNER[gl_VertexID] * 2. - 1.) * 2.4; vAt = aAt; vTone = aTone; gl_Position = onScreen(aAt.xy + vQ * .37 * aAt.z); }`;
const KEY_FS = `${HEAD}${DICE}uniform vec4 uCam; in vec2 vQ; flat in vec4 vAt, vTone; out vec4 o;
void main() {
  float turn = atan(vQ.y, vQ.x), s = vAt.w * 5.3, r = length(vQ) / (1. + .07 * sin(turn * 2. + s) + .045 * sin(turn * 3. - s * 2.) + .03 * (noise(vQ * 3. + s) - .5)), px = 1.3 / (uCam.z * .37 * max(vAt.z, .05)), a = smoothstep(1. + px, 1. - px, r), z = sqrt(max(1. - r * r, 0.)); vec3 N = normalize(vec3(vQ * r / max(length(vQ), 1e-4), z + .03)), L = normalize(vec3(-.50, .66, .56)), T = vTone.rgb; float copy = vTone.w;
  float spots = fbm(vQ * 2.6 + s), fine = noise(vQ * 8. + s), light = sat(dot(N, L) * .62 + .38), wet = pow(sat(dot(N, normalize(L + vec3(0., 0., 1.)))), 40.), edge = smoothstep(.72, .96, r) * (1. - smoothstep(.96, 1.05, r));
  vec3 solid = T * (.26 + .95 * light) * (.62 + .62 * spots + .20 * fine) + T * edge * .30 + vec3(.7, .95, 1.) * wet * .16; solid = mix(solid, vec3(dot(solid, vec3(.33))), .08);
  vec3 glass = T * (.045 + .10 * light) * (.6 + spots) + T * 1.05 * smoothstep(.76, .92, r) * (.35 + .8 * light) * (.7 + .6 * fine) + vec3(.7, .95, 1.) * wet * .12; float hold = mix(1., .72, copy);
  vec3 halo = T * exp(-max(r - 1., 0.) * 4.2) * (1. - a) * mix(.13, .07, copy) * smoothstep(2.4, 1.6, length(vQ)); o = vec4(mix(solid, glass, copy) * a + halo, a * hold);
}`;
