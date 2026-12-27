/* What the graphics chip computes: the sticks as thin lamps, their light and their shadows on the ice, the reflections, and the glass. */
"use strict";
const MOST = 12, TILE = 15, MOONLIGHT = V.unit([-0.5, 0.42, 0.76]);
/* uA, uB: the two ends of each stick, uLit: the colour and strength of its light. E(p): the light of stick i at a point with the direction n */
const STICKS = `uniform vec4 uA[${MOST}], uB[${MOST}], uLit[${MOST}]; uniform int uMany;
vec3 onStick(vec3 p, int i, out float s) { vec3 a = uA[i].xyz, d = uB[i].xyz - a; s = clamp(dot(p - a, d) / dot(d, d), 0., 1.); return a + d * s; }
float line(vec3 p, vec3 n, int i, float wrap) { vec3 a = uA[i].xyz, d = uB[i].xyz - a; float l = length(d); d /= l; float t = dot(p - a, d); vec3 q = a + d * clamp(t, 0., l) - p, f = a + d * t - p; float h2 = dot(f, f) + ${(R * R).toFixed(5)}, s1 = -t, s2 = l - t; float c = (dot(n, normalize(q)) + wrap) / (1. + wrap); return sat(c) * (s2 / sqrt(s2 * s2 + h2) - s1 / sqrt(s1 * s1 + h2)) / sqrt(h2); }`;
/* ---- once: the surface of the ice. r: powder snow, gb: its small waves, a: milky clouds deep in the ice. The tile repeats like in a mirror */
const ICE_FS = `${HEAD}${NOISE}in vec2 vUV; out vec4 o;
float high(vec2 p) { vec2 q = p + .5 * vec2(noise(p * .6), noise(p * .6 + 7.)); return fbm(q * .55) + .22 * fbm(vec2(q.x * 1.1 + q.y * .6, q.y * 3.1 - q.x * .5)); }
void main() { vec2 p = vUV * ${TILE}. + 31.; float e = .02, h = high(p), snow = smoothstep(.60, .98, h) * (.55 + .45 * noise(p * 23.)); vec2 g = vec2(high(p + vec2(e, 0.)) - h, high(p + vec2(0., e)) - h) / e;
  float veins = .55 * smoothstep(.35, .85, fbm(p * .55 + 40.)) * (.6 + .4 * fbm(p * 2.3));                 // clouds of small bubbles deep in the ice
  vec2 u = vec2(noise(p * 5.) - noise(p * 5. + vec2(.2, 0.)), noise(p * 5.) - noise(p * 5. + vec2(0., .2))) * .10 + vec2(noise(p * 19.) - .5, noise(p * 19. + 3.) - .5) * .02;
  o = vec4(snow, clamp(vec2(-g) * .30 * snow + u * (1. - snow), -1., 1.) * .5 + .5, sat(veins)); }`;
/* ---- in each picture, at half of the size: the light of the sticks on the ground, with the shadow that each other stick throws. a: how much of the sky each point sees */
const POOL_FS = `${HEAD}${STICKS}uniform vec3 uEye; in vec3 vRay; out vec4 o;
void main() {
  vec3 p = uEye + vRay * (-uEye.z / min(vRay.z, -.02)); p.z = 0.; vec3 sum = vec3(0.); float sky = 1.;
  for (int i = 0; i < uMany; i++) { vec3 a = uA[i].xyz, d = uB[i].xyz - a; float s = clamp(dot(p.xy - a.xy, d.xy) / max(dot(d.xy, d.xy), 1e-4), 0., 1.); vec3 q = a + d * s; float x2 = dot(p.xy - q.xy, p.xy - q.xy), z = q.z; sky *= 1. - .85 * sat(${(R * 1.5).toFixed(4)} * z / (x2 + z * z)) ; }
  for (int i = 0; i < uMany; i++) {
    if (uLit[i].w < .004) continue; vec3 A = uA[i].xyz - p, D = uB[i].xyz - uA[i].xyz; float l = length(D), t = -dot(A, D) / l; vec3 f = A + D / l * t; float h2 = dot(f, f) + ${(R * R).toFixed(5)}, s1 = -t, s2 = l - t, all = s2 / sqrt(s2 * s2 + h2) - s1 / sqrt(s1 * s1 + h2), z = max((A + D * clamp(t / l, 0., 1.)).z, .02), E = z * all / h2, dark = 1.;
    if (E * uLit[i].w < .003) continue;
    for (int j = 0; j < uMany; j++) {                                   // the plane through this point and stick j cuts the lamp in one place, and there it's covered
      if (j == i || j == int(uA[i].w + .5)) continue; if (int(uA[j].w + .5) != j) continue; vec3 a = uA[j].xyz - p, b = uB[j].xyz - p, m = cross(a, b); float mm = length(m), k = dot(D, m); if (abs(k) < 1e-5) continue; float s = -dot(A, m) / k; vec3 c = A + D * s, e = b - a; float w = dot(cross(a, c), m) / (mm * mm), v = dot(cross(c, b), m) / (mm * mm); if (w + v <= 0.) continue;
      float u = w / (w + v); vec3 g = a + e * u; float far = length(c), near = length(g); if (dot(g, c) <= 0.) continue; float front = smoothstep(1.02, .90, near / far), inside = smoothstep(-.03, .02, u) * smoothstep(1.03, .98, u) * smoothstep(-.04, .03, s) * smoothstep(1.04, .97, s);
      float wide = ${(2 * R).toFixed(4)} * far / max(near, .05) / max(abs(k) / (mm * l), .12), r = sqrt(h2 + (s * l - t) * (s * l - t)), share = wide * h2 / (r * r * r) / max(all, 1e-3); dark *= 1. - front * inside * min(share * 1.25, .93);
    }
    sum += uLit[i].rgb * uLit[i].w * E * dark * .85;
  }
  o = vec4(min(sum, 60.), sky); }`;
const GROUND_FS = `${HEAD}${NOISE}${DEPTH}${PACK}${STICKS}uniform sampler2D uIce, uPool; uniform vec3 uEye, uMoonDir, uMoon, uSky, uPage; in vec3 vRay; in vec2 vUV; out vec4 o;
void main() {
  if (vRay.z > -.02) { gl_FragDepth = 1.; o = pack(uPage); return; } float t = -uEye.z / vRay.z; vec3 p = uEye + vRay * t, V = normalize(-vRay); gl_FragDepth = depthOf(p);
  vec4 q = texture(uIce, p.xy / ${TILE}. + .5), e = texture(uPool, vUV), wide = textureLod(uPool, vUV, 4.5) * .6 + textureLod(uPool, vUV, 6.) * .4; vec2 n2 = (q.gb * 2. - 1.) * .55; vec3 N = normalize(vec3(n2, 1.)); float snow = q.r;
  vec3 deep = vec3(.0034, .0105, .0215) * (1. + 2.4 * q.a) * mix(.35, 1., e.a), c = deep;
  c += (vec3(.007, .015, .021) + vec3(.020, .042, .056) * q.a) * e.rgb + vec3(.020, .055, .078) * wide.rgb;                                   // light that goes into the ice and spreads there
  c = mix(c, vec3(.74, .86, .96) * ((uMoon * sat(dot(N, uMoonDir)) + uSky) * e.a * .62 + e.rgb * .12 + wide.rgb * .03), snow * .60);
  vec3 I = normalize(vRay), Rf = reflect(I, normalize(vec3(n2 * .42, 1.))); float F = .035 + .90 * pow(1. - sat(dot(V, N)), 5.), rough = mix(.030, .26, snow); vec3 mir = uSky * (1. + 2. * pow(1. - sat(Rf.z), 3.)) * e.a;
  for (int i = 0; i < uMany; i++) { if (uLit[i].w < .004) continue; vec3 a = uA[i].xyz - p, d = uB[i].xyz - uA[i].xyz; float b = dot(d, Rf), dd = dot(d, d), k = dd - b * b, s = clamp((dot(a, Rf) * b - dot(a, d)) / max(k, 1e-4), 0., 1.); vec3 g = a + d * s; float w = max(dot(g, Rf), 0.); vec3 x = g - Rf * w; float v = ${(R * R * 0.5).toFixed(5)} + rough * rough * w * w, y = dot(x, x); mir += uLit[i].rgb * uLit[i].w * 6.5 * sqrt(${(R * R * 0.5).toFixed(5)} / v) * exp(-y / (2. * v)); }
  c += mir * F * mix(1., .35, snow); vec2 r2 = pow(abs(vUV * 2. - 1.), vec2(2.3)); float edge = 1. - smoothstep(.22, .98, r2.x + r2.y);
  o = pack(mix(uPage, c, edge)); }`;
/* ---- the sticks: a frosted glass rod with pointed ends */
const ROD_VS = `${HEAD}${STICKS}uniform mat4 uVP; layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; out vec3 vPos, vN; out float vS; flat out int vI;
void main() { vI = gl_InstanceID; vec3 a = uA[vI].xyz, b = uB[vI].xyz, d = normalize(b - a), s = normalize(cross(d, vec3(0., 0., 1.))), u = cross(s, d); vS = aPos.z; vPos = (a + b) * .5 + d * aPos.z + s * aPos.x + u * aPos.y; vN = d * aNormal.z + s * aNormal.x + u * aNormal.y; gl_Position = uVP * vec4(vPos, 1.); }`;
const ROD_FS = `${HEAD}${NOISE}${PACK}${GLOSS}${STICKS}uniform vec3 uEye, uMoonDir, uMoon, uSky; uniform vec4 uRun[3]; in vec3 vPos, vN; in float vS; flat in int vI; out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vPos), d = normalize(uB[vI].xyz - uA[vI].xyz); float nv = sat(dot(N, V)), across = sqrt(max(1. - nv * nv, 0.)), lit = uLit[vI].w, frost = .5 + .5 * noise(vec2(vS * 9. + float(vI) * 7., atan(N.y, N.x) * 2.)); vec3 hue = uLit[vI].rgb;
  float sky = 1.; vec3 near = vec3(0.), streak = vec3(0.), Rf = reflect(-V, N);
  for (int i = 0; i < uMany; i++) { if (i == vI || int(uA[i].w + .5) == vI) continue; float s; vec3 q = onStick(vPos, i, s), f = q - vPos; float r = length(f), c = dot(N, f / r); sky *= 1. - .75 * sat((c + .55) / 1.55) * exp(-max(r - ${R.toFixed(3)}, 0.) / .10);
    if (uLit[i].w < .004) continue; near += uLit[i].rgb * uLit[i].w * line(vPos, N, i, .55) * ${R.toFixed(3)} * 2.;
    vec3 a = uA[i].xyz - vPos, e = uB[i].xyz - uA[i].xyz; float b = dot(e, Rf), k = dot(e, e) - b * b, u = clamp((dot(a, Rf) * b - dot(a, e)) / max(k, 1e-4), 0., 1.); vec3 g = a + e * u; float w = max(dot(g, Rf), 0.); vec3 x = g - Rf * w; float v = ${(R * R * 0.5).toFixed(5)} + .020 * w * w; streak += uLit[i].rgb * uLit[i].w * 7. * sqrt(${(R * R * 0.5).toFixed(5)} / v) * exp(-dot(x, x) / (2. * v)); }
  float fr = pow(1. - nv, 3.5); vec3 cool = vec3(.60, .84, 1.);
  vec3 c = vec3(.72, .88, 1.) * 1.35 * (uSky * (1.5 + 1.6 * N.z) + uMoon * (.30 + .55 * sat(dot(N, uMoonDir)))) * sky * (.16 + .95 * across * across * across * across) * mix(.8, 1.15, frost);           // cloudy glass at night: the edges are bright
  c += vec3(.80, .92, 1.) * uMoon * 2.6 * exp(-pow((1. - dot(N, normalize(uMoonDir + V - d * dot(uMoonDir + V, d)))) / .030, 2.)) * sky + cool * uSky * 5. * fr * sky; c += cool * near * (.10 + .30 * across) + streak * (.035 + .7 * fr);
  float tip = smoothstep(${(HALF).toFixed(2)}, ${(HALF - 0.42).toFixed(2)}, abs(vS)), body = .50 + .50 * nv, core = exp(-across * across * 5.); vec3 fire = hue * vec3(.62, .90, 1.) * (.22 + .78 * pow(nv, 1.4)) * (.86 + .18 * frost) * mix(.75, 1., tip) + mix(hue, vec3(1.), .6) * exp(-across * across * 7.) * 1.1; c = mix(c, c * .25, sat(lit)) + fire * lit * 1.15;
  vec4 run = uRun[0]; for (int k = 0; k < 3; k++) if (int(uRun[k].x + .5) == vI) { float x = vS; run = uRun[k]; float on = run.y + run.z * exp(-pow((x - run.w) / .24, 2.)); on *= smoothstep(-1.02, -.94, x) * smoothstep(1.02, .94, x); c += vec3(.62, .90, 1.) * (body * .8 + core) * on; }
  o = pack(c); }`;
/* ---- the arrows of light over the row */
const ARROW_VS = `${HEAD}uniform mat4 uVP; layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec2 aAlong; layout(location=3) in float aKind; out vec3 vPos, vN; out float vS; flat out float vK; void main() { vPos = aPos; vN = aNormal; vS = aAlong.x; vK = aKind; gl_Position = uVP * vec4(aPos, 1.); }`;
const ARROW_FS = `${HEAD}${PACK}uniform float uGrow; uniform vec3 uEye; in vec3 vPos, vN; in float vS; flat in float vK; out vec4 o; void main() { float g = clamp(uGrow - vK * .16, 0., 1.); if (vS > g || g <= 0.) discard; float nv = abs(dot(normalize(vN), normalize(uEye - vPos))); o = pack(vec3(.80, .95, 1.) * (1.1 + 1.5 * nv) + vec3(.5, .8, 1.) * 4. * smoothstep(.10, 0., g - vS) * step(g, .995)); }`;
