/* What the graphics chip computes: the snow (baked once), the ice of the lanterns, the fuses, the sparks and their light. */
"use strict";
const DOMAIN = [-10.5, -7, 23, 14.6], DENSE = 116, BAND = 0.5, MOON = V.unit([-0.66, 0.5, 0.42]), HIGH = 0.84;
const RECT = `uniform vec4 uDomain; vec2 inDomain(vec2 p) { return (p - uDomain.xy) / uDomain.zw; }`;
/* time(e, s): how long ago the fire was at the place s of the fuse e (negative: it hasn't come yet), and how many fuses away from the start this place is */
const BURN = `uniform vec4 uBurn[${M}]; uniform float uT; uniform vec3 uRamp[5]; uniform float uSpread;
vec2 burnt(int e, float s) { vec4 b = uBurn[e]; vec2 r = vec2(-9., 0.); if (s <= b.z) r = vec2(uT - b.x - s, b.x + s); if (1. - s <= b.w && uT - b.y - 1. + s > r.x) r = vec2(uT - b.y - 1. + s, b.y + 1. - s); return r; }
vec3 tint(float k) { k = clamp(k * uSpread, 0., 3.999); int i = int(k); return mix(uRamp[i], uRamp[i + 1], k - float(i)); }`;

/* ---- once: the fuses as a map (distance, place, number), the height of the snow, its normals, and the shadows of the moon */
const RIBBON_VS = `${HEAD}${RECT}layout(location=0) in vec2 aPos; layout(location=1) in vec3 aData; out vec3 vData; void main() { vData = aData; gl_Position = vec4(inDomain(aPos) * 2. - 1., 0., 1.); }`;
const RIBBON_FS = `${HEAD}in vec3 vData; out vec4 o; void main() { float d = abs(vData.x) * ${BAND}; o = vec4(d, vData.y, vData.z, 1.); gl_FragDepth = d; }`;
const HEIGHT_FS = `${HEAD}${NOISE}${RECT}uniform sampler2D uCords; uniform vec4 uNode[${N}]; in vec2 vUV; out vec4 o;
void main() { vec2 p = uDomain.xy + vUV * uDomain.zw; vec2 q = p + .35 * vec2(noise(p * .7), noise(p * .7 + 9.));
  float h = .16 * fbm(q * .38) + .030 * fbm(vec2(q.x * .8 + q.y * .5, q.y * 2.6 - q.x * .3)) + .0065 * noise(p * 7.) + .0022 * noise(p * 19.) + .0009 * noise(p * 47.);
  vec4 c = texture(uCords, vUV); float d = c.a > .5 ? c.x : 9.;
  h += .017 * exp(-pow((d - .135) / .05, 2.)) * (.5 + noise(p * 9.)) - .036 * exp(-pow(d / .078, 2.));
  for (int i = 0; i < ${N}; i++) { vec2 v = p - uNode[i].xy; float r = length(v); if (r > 1.6) continue; h += .05 * exp(-pow((r - .62) / .11, 2.)) * (.35 + noise(v / r * 2.4 + float(i) * 7.)) - .05 * smoothstep(.56, .42, r); }
  o = vec4(h, 0., 0., 1.); }`;
const NORMAL_FS = `${HEAD}${NOISE}${RECT}uniform sampler2D uHeight, uCords; uniform vec2 uPixel; uniform vec4 uNode[${N}]; in vec2 vUV; out vec4 o;
float h(vec2 d) { return texture(uHeight, vUV + d * uPixel).r; }
void main() { vec2 p = uDomain.xy + vUV * uDomain.zw, cell = uDomain.zw * uPixel; vec3 n = normalize(vec3((h(vec2(-1, 0)) - h(vec2(1, 0))) / (2. * cell.x), (h(vec2(0, -1)) - h(vec2(0, 1))) / (2. * cell.y), 1.));
  float d = texture(uCords, vUV).a > .5 ? texture(uCords, vUV).x : 9., ao = 1. - .5 * exp(-pow(d / .085, 2.)), near = 1e3, streak = 1.;
  for (int i = 0; i < ${N}; i++) { vec2 v = p - uNode[i].xy; float r = length(v); if (r < near) { near = r; vec2 a = v / r; float g = noise(a * 1.7 + float(i) * 5.3) * .5 + noise(a * 5.1 + r * .35 + float(i) * 3.1) * .32 + noise(a * 13. + r * .5) * .18; streak = mix(1., mix(.42, 1.75, smoothstep(.30, .72, g)), smoothstep(1.32, .70, r)); } ao *= 1. - .62 * exp(-max(r - .42, 0.) / .10); }
  float wide = (h(vec2(-9, 0)) + h(vec2(9, 0)) + h(vec2(0, -9)) + h(vec2(0, 9))) * .25 - h(vec2(0)); ao *= clamp(1. - wide * 9., .55, 1.12);
  o = vec4(n.xy * .5 + .5, sat(ao / 1.12), streak / 2.); }`;
const MOON_FS = `${HEAD}${RECT}uniform highp sampler2DShadow uShadow; uniform mat4 uSun; in vec2 vUV; out vec4 o;
void main() { vec2 p = uDomain.xy + vUV * uDomain.zw; vec4 q = uSun * vec4(p, .012, 1.); vec3 s = q.xyz * .5 + .5; float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), near = 0., sum = 0.;
  for (int i = 0; i < 40; i++) { float k = (float(i) + .5) / 40., b = a + float(i) * 2.39996; sum += texture(uShadow, vec3(s.xy + vec2(cos(b), sin(b)) * sqrt(k) * vec2(.0036, .0058), s.z - .0012)); } o = vec4(sum / 40.); }`;
const DEPTH_FS = `${HEAD}void main() {}`;

/* ---- the light of the fires and of the lanterns on any point */
const LAMPS = `uniform vec4 uLamp[${N}], uFire[10], uEnds[10]; uniform vec3 uLampTint[${N}], uFireTint[10]; uniform int uFires;
vec3 lamps(vec3 p, vec3 N, float streak, float wrap, float open) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < ${N}; i++) { float k = uLamp[i].z; if (k < .002) continue; vec3 L = vec3(uLamp[i].xy, .36) - p; float r2 = dot(L.xy, L.xy); if (r2 > 30.) continue; float nl = (dot(N, L / sqrt(r2 + L.z * L.z)) + wrap) / (1. + wrap); float r = sqrt(r2); sum += uLampTint[i] * k * 1.2 * sat(nl) * exp(-r * .58) / (r2 * 1.15 + .20) * mix(1., streak, exp(-max(r - .7, 0.) * .55)); }
  for (int i = 0; i < uFires; i++) {
    vec3 L = uFire[i].xyz - p; float r2 = dot(L, L); if (r2 > 16.) continue; float nl = (dot(N, L / sqrt(r2 + 1e-4)) + wrap) / (1. + wrap), s = 1.;
    vec2 m = L.xy; float mm = max(dot(m, m), 1e-4); for (int j = 0; j < 2; j++) { vec2 c = (j == 0 ? uEnds[i].xy : uEnds[i].zw) - p.xy; float u = clamp(dot(c, m) / mm, 0., 1.), w = .05 + .30 * smoothstep(.4, 2.2, length(c)); s *= mix(.10, 1., smoothstep(.40 - w, .42 + w * .8, length(m * u - c))); }
    float e = sat(1. - r2 / 16.); sum += uFireTint[i] * uFire[i].w * sat(nl) * mix(1., s, open) * e * e / (r2 + .045);
  } return sum; }`;

/* ---- in each picture: the ground */
const GROUND_FS = `${HEAD}${NOISE}${DEPTH}${PACK}${RECT}${BURN}${LAMPS}uniform sampler2D uSnow, uShade, uCords; uniform vec3 uEye, uMoonDir, uMoon, uSky, uPage; uniform vec2 uMiddle; in vec3 vRay; in vec2 vUV; out vec4 o;
void main() {
  float t = -uEye.z / vRay.z; vec3 p = uEye + vRay * t; vec2 q = inDomain(p.xy); gl_FragDepth = depthOf(p); if (vRay.z > -.02) { o = vec4(0., 0., 0., 1.); return; }
  vec4 a = texture(uSnow, q); vec2 n2 = (a.xy * 2. - 1.) * 1.15; vec3 N = normalize(vec3(n2, sqrt(max(1. - dot(n2, n2), .05)))), base = vec3(.80, .88, .96), V = normalize(-vRay); float ao = a.z * 1.12, moon = texture(uShade, q).r; vec2 e2 = abs(vUV * 2. - 1.); e2 = pow(e2, vec2(2.6)); float edge = 1. - smoothstep(.42, 1.0, e2.x + e2.y + .10 * (noise(p.xy * .9) - .5));
  vec4 c = texelFetch(uCords, clamp(ivec2(q * vec2(textureSize(uCords, 0))), ivec2(0), textureSize(uCords, 0) - 1), 0); vec3 glow = vec3(0.);
  if (c.a > .5 && c.x < .3) { vec2 b = burnt(int(c.z + .5), c.y); if (b.x > 0.) { float on = smoothstep(0., .03, b.x), w = exp(-pow(c.x / .06, 2.)); base *= mix(1., .30, on * w); vec3 h = tint(b.y); glow = h * on * (exp(-pow(c.x / .035, 2.)) * (.10 + 2.6 * exp(-b.x * 7.)) + exp(-c.x / .055) * (.035 + .5 * exp(-b.x * 8.))); } }
  vec2 m = (p.xy - uMiddle) / vec2(8.2, 5.2); float far = exp(-dot(m, m) * 1.15);      // the moon is behind thin clouds, so the snow gets dark towards the edges
  float side = pow(1. - sat(dot(N, V)), 3.);
  vec3 light = uSky * ao * (.75 + .25 * N.y) + uMoon * moon * sat((dot(N, uMoonDir) + .08) / 1.08) * ao + uMoon * .16 * side;
  o = pack(mix(uPage, base * (light * far + lamps(p, N, a.w * 2., .22, 1.) * mix(ao, 1., .3)) + glow, edge));
}`;

/* ---- the fuses: a twisted cord. Behind the fire it's thin and black, and it glows for a moment */
const CORD_VS = `${HEAD}${BURN}uniform mat4 uVP; layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec2 aAlong; layout(location=3) in float aKind; out vec3 vPos, vN; out vec2 vS; flat out int vE; out vec2 vB;
void main() { vE = int(aKind + .5); float s = aAlong.x / ${LONG.toFixed(4)}; vB = burnt(vE, clamp(s, 0., 1.)); float thin = smoothstep(-.004, .02, vB.x); vPos = aPos - aNormal * thin * .024 - vec3(0., 0., thin * .018); vN = aNormal; vS = aAlong; gl_Position = uVP * vec4(vPos, 1.); }`;
const CORD_FS = `${HEAD}${NOISE}${PACK}${GLOSS}${BURN}${LAMPS}uniform vec3 uEye, uMoonDir, uMoon, uSky; uniform sampler2D uShade; uniform vec4 uDomain; uniform vec2 uMiddle; in vec3 vPos, vN; in vec2 vS; flat in int vE; in vec2 vB; out vec4 o;
void main() {
  float turn = vS.x * 46. + vS.y, strand = sin(turn * 1.5), groove = smoothstep(-.95, -.2, strand); vec3 N = normalize(vN), V = normalize(uEye - vPos), T = normalize(cross(N, vec3(N.y, -N.x, .2))); N = normalize(N + T * cos(turn * 1.5) * .42);
  float b = smoothstep(-.004, .012, vB.x); vec3 base = mix(vec3(.74, .84, .95) * mix(.32, 1., groove), vec3(.018, .022, .032), b); vec2 m = (vPos.xy - uMiddle) / vec2(8.2, 5.2); float far = exp(-dot(m, m) * 1.15), moon = texture(uShade, (vPos.xy - uDomain.xy) / uDomain.zw).r;
  vec3 light = uSky * (.55 + .45 * N.z) * 1.25 + uMoon * sat(dot(N, uMoonDir) * .8 + .2) * mix(.35, 1., moon); vec3 c = base * (light * far * 1.35 + lamps(vPos, N, 1., .15, 0.));
  if (vB.x > 0.) { float n = noise(vec2(vS.x * 38., vS.y * 1.6)); vec3 h = tint(vB.y); c += h * (.05 + (.6 + n) * 7. * exp(-vB.x * 13.)) * mix(.5, 1., N.z) + vec3(1.) * 26. * exp(-vB.x * 120.); }
  o = pack(c);
}`;

/* ---- the lanterns: light that goes through cloudy ice. The ray goes into the ice and collects what the flame gives to each point */
const ICE_VS = `${HEAD}uniform mat4 uVP; layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=4) in vec4 aAt; out vec3 vP, vPos, vN; flat out int vI;
void main() { float c = cos(aAt.z), s = sin(aAt.z), a = atan(aPos.y, aPos.x), r = length(aPos.xy); vec3 p = aPos; p.xy *= 1. + .018 * sin(3. * a + aAt.z * 5.) + .010 * sin(7. * a + aAt.z * 9.); p.z += (.022 * sin(2. * a + aAt.z * 3.) + .012 * sin(5. * a + aAt.z)) * smoothstep(.4, .84, aPos.z);
  vP = p; vI = int(aAt.w + .5); vPos = vec3(aAt.xy + mat2(c, s, -s, c) * p.xy, p.z - .03); vN = vec3(mat2(c, s, -s, c) * aNormal.xy, aNormal.z); gl_Position = uVP * vec4(vPos, 1.); }`;
const ICE_FS = `${HEAD}${PACK}${GLOSS}${LAMPS}uniform highp sampler3D uCloud; uniform vec3 uEye, uMoonDir, uMoon, uSky; uniform vec4 uAt[${N}]; uniform vec2 uMiddle; uniform float uT, uShift; in vec3 vP, vPos, vN; flat in int vI; out vec4 o;
float soft(vec3 p) { return texture(uCloud, p * .22).r * .5 + texture(uCloud, p * .55 + .3).r * .33 + texture(uCloud, p * 1.35 + .7).r * .17; }
float skin(vec3 p) { return texture(uCloud, p * .34).r * .7 + texture(uCloud, p * .85 + .2).r * .3; }
void main() {
  vec4 at = uAt[vI]; float cs = cos(at.z), sn = sin(at.z); mat2 R = mat2(cs, -sn, sn, cs);      // from the world into the lantern
  vec3 V = normalize(uEye - vPos), N = normalize(vN), seed = vec3(at.w * .37, at.w * .53, at.w * .11), sp = vP + seed; float n0 = skin(sp); vec3 g = vec3(skin(sp + vec3(.02, 0., 0.)), skin(sp + vec3(0., .02, 0.)), skin(sp + vec3(0., 0., .02))) - n0; g.xy = g.xy * R; N = normalize(N - g * 2.6); if (dot(N, V) < .06) N = normalize(N + V * (.06 - dot(N, V)));
  float lit = uLamp[vI].z; vec3 hue = uLampTint[vI], deep = hue * hue * (3. - 2. * hue), rd = refract(-V, N, .77), md = vec3(R * uMoonDir.xy, uMoonDir.z); rd.xy = R * rd.xy;
  vec3 p = vP + rd * (.006 + .046 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uShift)), fire = vec3(0.), cold = vec3(0.); float T = 1., dt = .046;
  for (int i = 0; i < 18; i++) {
    float r = length(p.xy), z = p.z; if (z < 0. || z > .87 || r > .478) break; float hr = mix(.235, .30, z / .84);
    if (r < hr && z > .145) { p += rd * dt; continue; }                                             // air inside of the lantern
    float c = soft(sp - vP + p), v = texture(uCloud, (p + seed.yzx) * .30).r, vein = pow(1. - min(abs(v - .5) * 5., 1.), 14.), bub = smoothstep(.70, .86, texture(uCloud, (p + seed.zxy) * vec3(1.9, 1.9, .42)).r) * smoothstep(.10, .5, z);
    float den = 1.3 + 4.2 * smoothstep(.42, .66, c) + 7. * vein + 5. * bub; vec3 f = p - vec3(0., 0., clamp(z, .22, .44)); float d = length(f), ice = max(r - hr, 0.) * d / max(r, .05) + max(.145 - z, 0.);
    vec3 warm = mix(mix(vec3(1.), hue, .72), hue, smoothstep(.0, .08, ice)); warm = mix(warm, deep, smoothstep(.10, .34, ice)); fire += T * den * dt * warm * exp(-ice * 5.2) / (d * d * 7. + .16);
    float out1 = .46 - r, up = .86 - z; cold += T * den * dt * (uMoon * exp(-min(out1 / max(md.z * .2 + .5 * sat(dot(p.xy / max(r, .05), md.xy)) + .1, .1), up * 1.2) * 4.) * 1.5 + uSky * (.35 + .9 * exp(-min(out1, up) * 7.)));
    T *= exp(-den * dt * .85); p += rd * dt;
  }
  vec2 m = (vPos.xy - uMiddle) / vec2(8.2, 5.2); float far = exp(-dot(m, m) * 1.0); vec3 c = fire * lit * 1.05 + vec3(.62, .84, 1.) * cold * far * 3.2 * (1. - .72 * sat(lit));
  vec3 near = lamps(vPos, N, 1., .7, 0.) * (1. - .85 * sat(lit)); c += vec3(.62, .84, 1.) * near * (.16 + .22 * (1. - T));                          // light of the others that goes into the ice
  float fr = pow(1. - sat(dot(N, V)), 4.5); vec3 Rf = reflect(-V, N); c += (uSky * 3.4 * smoothstep(-.1, .9, Rf.z) * far + near * .22) * (.035 + .75 * fr) + gloss(N, V, uMoonDir, .24, vec3(.035)) * uMoon * 13. * far;
  o = pack(c);
}`;

/* ---- light that's added: the haze around each light, the flames, the sparks */
const HAZE_VS = `${HEAD}uniform mat4 uVP; uniform vec3 uR, uU; layout(location=0) in vec4 aAt; layout(location=1) in vec4 aTint; out vec2 q; flat out vec4 vTint; void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vTint = aTint; gl_Position = uVP * vec4(aAt.xyz + (uR * q.x + uU * q.y) * aAt.w, 1.); }`;
const HAZE_FS = `${HEAD}in vec2 q; flat in vec4 vTint; out vec4 o; void main() { float r2 = dot(q, q); if (r2 > 1.) discard; float r = sqrt(r2), f = vTint.a > .5 ? exp(-r2 * 9.) * (1. - r) * (1. - r) : (1. - r) * (1. - r) / (1. + 26. * r2); o = vec4(vTint.rgb * f, 0.); }`;
const FLAME_VS = `${HEAD}uniform mat4 uVP; uniform vec3 uR; uniform vec4 uLamp[${N}]; uniform vec3 uLampTint[${N}]; uniform float uT; out vec2 q; flat out vec4 vTint; void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1); int i = gl_InstanceID; float k = uLamp[i].z; vTint = vec4(uLampTint[i], k); float sway = .02 * sin(uT * 31. + float(i) * 4.) * q.y; vec3 p = vec3(uLamp[i].xy, .16) + uR * ((q.x - .5) * .22 + sway) + vec3(0., 0., q.y * .44 * mix(.5, 1., sat(k))); gl_Position = uVP * vec4(p, 1.); }`;
const FLAME_FS = `${HEAD}in vec2 q; flat in vec4 vTint; out vec4 o; void main() { float y = q.y, w = .30 * pow(max(y, 0.), .45) * pow(max(1. - y, 0.), .95) * 1.7, d = abs(q.x - .5) / max(w, .001), a = exp(-d * d * 2.2) * smoothstep(0., .1, y); o = vec4((vec3(1.) * 7. * exp(-d * d * 5.) + vTint.rgb * 4.) * a * vTint.a, 0.); }`;
/* A spark is born where the fire was at its time of birth, flies with drag and weight, falls on the snow and dies. The second half of them are born where a spark of the first half ends: a small star. */
const SPARK_VS = `${HEAD}${BURN}uniform mat4 uVP; uniform sampler2D uCurve; uniform vec4 uRun[14]; uniform vec2 uSize; uniform float uPx; out vec2 q; flat out vec3 vC;
float h(float n) { return fract(sin(n) * 43758.5453); }
vec3 on(int e, float s) { float x = clamp(s, 0., 1.) * ${(POINTS - 1).toFixed(1)}; int i = min(int(x), ${POINTS - 2}); return vec3(mix(texelFetch(uCurve, ivec2(i, e), 0).xy, texelFetch(uCurve, ivec2(i + 1, e), 0).xy, x - float(i)), .07); }
vec3 dir(float a, float b) { float z = 1. - b * 1.35, r = sqrt(max(1. - z * z, 0.)); return vec3(cos(a) * r, sin(a) * r, z); }
vec3 fly(vec3 p, vec3 v, float a, float drag) { float g = (1. - exp(-drag * a)) / drag; vec3 x = p + v * g; x.z -= 9. * a * a; if (x.z < .03) x.z = .03 + abs(x.z - .03) * .22; return x; }
void main() {
  const float N = 360.; float id = float(gl_InstanceID); int k = int(id / N); float i = mod(id, N), kid = step(N * .42, i); vec4 run = uRun[k]; q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; gl_Position = vec4(2., 2., 2., 1.); vC = vec3(0.); if (run.x < -.5) return;
  float mom = kid > .5 ? floor(h(i * 7.31) * N * .42) : i, sd = mom + float(k) * 91.7, life = mix(.06, .19, h(sd * 1.7) * h(sd * 2.9)), all = life + .075, phase = h(sd * 3.3) * all, cyc = floor((uT + phase) / all), born = cyc * all - phase, age = uT - born, z = sd * 1.13 + cyc * 17.77;
  if (born < run.z || born > run.w) return; float gone = born - run.z; vec3 p0 = on(int(run.x + .5), run.y < .5 ? gone : 1. - gone);
  vec3 v = dir(h(z) * 6.2832, h(z + 1.1)) * mix(5., 21., pow(h(z + 2.3), 1.6)); float drag = 9., a = age, fade; vec3 p, o0;
  float cut = min(.030, age * .8);
  if (kid < .5) { if (age > life) return; p = fly(p0, v, a, drag); o0 = fly(p0, v, max(a - cut, 0.), drag); fade = pow(1. - a / life, .6); }
  else { a = age - life; if (a < 0. || h(z + i * .37) > .62) return; vec3 e = fly(p0, v, life, drag), w = dir(h(z + i * 1.9) * 6.2832, h(z + i * 2.7)) * mix(2., 6.5, h(z + i * 3.1)); p = fly(e, w, a, 14.); o0 = fly(e, w, max(a - .013, 0.), 14.); fade = pow(max(1. - a / .075, 0.), 1.2) * .8; }
  vec4 A = uVP * vec4(o0, 1.), B = uVP * vec4(p, 1.); vec2 sa = A.xy / A.w * uSize, sb = B.xy / B.w * uSize, d = sb - sa; float l = length(d); d = l > .01 ? d / l : vec2(1., 0.); float w = uPx * mix(.8, 1.25, h(z + 5.)) * mix(1., .8, kid); vec2 s = (q.y < 0. ? sa - d * w : sb + d * w) + vec2(-d.y, d.x) * q.x * w;
  gl_Position = vec4(s / uSize, B.z / B.w, 1.); vec3 hue = tint(run.y < .5 ? uBurn[int(run.x + .5)].x + gone : uBurn[int(run.x + .5)].y + gone); vC = mix(hue * 2.2, vec3(.86, 1., 1.) * 2.6, .35 + .5 * fade) * fade * 5.5;
}`;
const SPARK_FS = `${HEAD}in vec2 q; flat in vec3 vC; out vec4 o; void main() { float y = q.y * .5 + .5, w = mix(.25, 1., y), e = max(1. - q.x * q.x / (w * w), 0.); o = vec4(vC * e * y * y * smoothstep(1., .93, y), 0.); }`;
/* Smoke: it rises from the place where the fire was, spreads, and gets its light from the fires and lanterns around it */
const SMOKE_VS = `${HEAD}${LAMPS}uniform mat4 uVP; uniform vec3 uR, uU; uniform sampler2D uCurve; uniform vec4 uRun[14]; uniform float uT; out vec2 q; flat out vec4 vC; flat out vec3 vS;
float h(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  int k = gl_InstanceID / 16, i = gl_InstanceID % 16; vec4 run = uRun[k]; q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; gl_Position = vec4(2., 2., 2., 1.); vC = vec4(0.); vS = vec3(0.); if (run.x < -.5) return;
  float every = .058, born = run.z + (floor((uT - run.z) / every) - float(i)) * every, age = uT - born, life = .86, sd = born * 91.7 + run.x * 7.3 + run.y * 3.1; if (born < run.z - .001 || born > run.w + .001 || age < 0. || age > life) return;
  float g = born - run.z, x = clamp(run.y < .5 ? g : 1. - g, 0., 1.) * ${(POINTS - 1).toFixed(1)}; int c = min(int(x), ${POINTS - 2}); vec2 s = mix(texelFetch(uCurve, ivec2(c, int(run.x + .5)), 0).xy, texelFetch(uCurve, ivec2(c + 1, int(run.x + .5)), 0).xy, x - float(c));
  float u = age / life; vec3 p = vec3(s, .10) + vec3(.34 * u + (h(sd) - .5) * .5 * u, (h(sd + 1.) - .5) * .4 * u, 1.05 * (1. - exp(-u * 1.7))); float size = .13 + .52 * u;
  vC = vec4(lamps(p, vec3(0., 0., 1.), 1., 3., 0.), smoothstep(0., .08, u) * pow(1. - u, 1.6)); vS = vec3(h(sd + 2.) * 40., h(sd + 3.) * 40., h(sd + 4.) * 6.28 + u * 1.4); gl_Position = uVP * vec4(p + (uR * q.x + uU * q.y) * size, 1.); }`;
const SMOKE_FS = `${HEAD}${NOISE}in vec2 q; flat in vec4 vC; flat in vec3 vS; out vec4 o; void main() { float r2 = dot(q, q); if (r2 > 1.) discard; float c = cos(vS.z), s = sin(vS.z); vec2 p = mat2(c, s, -s, c) * q * 1.5 + vS.xy; p += .55 * vec2(noise(p * 1.4 + 3.), noise(p * 1.4 + 11.)); float n = noise(p * 1.7) * .62 + noise(p * 4.1) * .38; o = vec4(vC.rgb * vec3(.78, .96, 1.) * vC.a * pow(1. - r2, 1.5) * smoothstep(.30, .78, n) * .75, 0.); }`;
