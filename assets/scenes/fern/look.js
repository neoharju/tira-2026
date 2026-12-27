/* The fern on the graphics chip. A side leaf is worked out from its stem by one function, side(), and the next level calls it with its own result. No level is stored anywhere. */
"use strict";
const LEAVES = `
uniform highp sampler2D uCurve; uniform vec4 uAway; uniform vec3 uFrom; uniform vec4 uRule[${PAIRS}]; uniform vec3 uFoot, uX, uY, uZ; uniform vec4 uRoot; uniform vec2 uSeed;
struct Leaf { vec3 p; mat3 m; float size, grow, turn; uint seed; };
Leaf root() { return Leaf(uFoot, mat3(uX, uY, uZ), uRoot.x, uRoot.y, uRoot.z, uint(uSeed.x) | (uint(uSeed.y) << 16)); }
uint mixed(uint a, uint i) { a = (a ^ (i + 1u)) * 2654435761u; a ^= a >> 15; a *= 2246822519u; return a ^ (a >> 13); }
vec3 curve(float s, float g) { vec2 q = vec2(sat(s) * ${NS - 1}., sat(g) * ${NG - 1}.); ivec2 i = min(ivec2(q), ivec2(${NS - 2}, ${NG - 2})); vec2 f = q - vec2(i);
  return mix(mix(texelFetch(uCurve, i, 0).xyz, texelFetch(uCurve, i + ivec2(1, 0), 0).xyz, f.x), mix(texelFetch(uCurve, i + ivec2(0, 1), 0).xyz, texelFetch(uCurve, i + ivec2(1, 1), 0).xyz, f.x), f.y); }
/* The leaves above the one that we look at go back into the distance, more and more with the way from its foot. Seen from the camera, nothing moves by that */
vec3 away(vec3 p) { float d = distance(p.xz, uAway.xz); return uFrom + (p - uFrom) * (1. + uAway.w * smoothstep(.4, 4.5, d)); }
/* A place on the stem of a leaf, and the directions there */
vec3 stem(Leaf a, float s, out mat3 m) {
  vec3 c = curve(s, a.grow), y = a.m[1] * cos(c.z) + a.m[2] * sin(c.z); float q = a.turn * max(s, 0.); m[0] = a.m[0] * cos(q) - y * sin(q); m[1] = y * cos(q) + a.m[0] * sin(q); m[2] = a.m[2] * cos(c.z) - a.m[1] * sin(c.z);
  return a.p + a.size * (a.m[1] * (c.x + min(s, 0.)) + a.m[2] * c.y + a.m[0] * a.turn * s * abs(s) * .5 * step(0., s));
}
/* Side leaf i of a leaf. It's a leaf too, only smaller, and it opens a little later */
Leaf side(Leaf a, int i) {
  vec4 r = uRule[i >> 1]; float sd = (i & 1) == 1 ? 1. : -1.; uint h = mixed(a.seed, uint(i)); vec3 v = vec3(h & 1023u, (h >> 10) & 1023u, (h >> 20) & 1023u) / 1023. - .5; mat3 m; float s = r.x + v.x * .012, b = r.z + v.y * .10, late = (s + .08) / 1.24, g = sat((a.grow - late) / min(.30, 1. - late)); vec3 p = stem(a, s, m);
  vec3 Y = normalize(m[0] * sd * sin(b) + m[1] * cos(b) + m[2] * (.10 + v.z * .16 + .8 * (1. - g))), Z = normalize(m[2] - Y * dot(m[2], Y)); return Leaf(p, mat3(cross(Y, Z), Y, Z), a.size * r.y * (1. + v.z * .10) * mix(.58, 1., g * (2. - g)), g, -sd * ${BEND.toFixed(2)}, h);
}`;
/* What is lit. uGhost: only the leaves that are drawn already, or the ones that have answered. uCall: the number of the call for the whole part, and how many calls its side leaves and small leaves need. */
const STATE = `
uniform mat4 uVP; uniform float uGhost, uDrawn, uQuick, uSkip, uFirst, uFine, uDeep, uSmall, uPick, uPickK, uReal; uniform vec3 uCall, uAnswer, uOwn; uniform vec2 uWho;
float lit(float call, float along, float answer) { return mix(1., max(smoothstep(call + along * .9, call + along * .9 + .1 + uQuick, uDrawn), answer), uGhost); }
/* What isn't drawn yet lies behind everything else, also if it's nearer */
vec4 place(vec3 p, float light) { vec4 q = uVP * vec4(p, 1.); q.z += (1. - light) * uGhost * .06 * q.w; return q; }`;
const STEM_VS = `${HEAD}${LEAVES}${STATE}layout(location=0) in vec2 aTube; uniform float uLevel, uStalk; out vec3 vPos, vN; flat out float vPick; out vec2 vLit;
void main() {
  int l = int(uLevel), id = gl_InstanceID, i1 = l == 2 ? int(uFirst) + id / ${SIDES} : id, i2 = id % ${SIDES}; Leaf a = root(); float call = uCall.x; if (l > 0 && float(i1) == uSkip) { gl_Position = vec4(2., 2., 2., 1.); return; }
  if (l > 0) { a = side(a, i1); call += 1. + uCall.y * float(i1); } if (l > 1) { a = side(a, i2); call += 1. + uCall.z * float(i2); }
  float s = aTube.x < 0. ? aTube.x * uStalk : aTube.x, u = max(s, 0.); mat3 m; vec3 c = stem(a, s, m), n = m[0] * cos(aTube.y) + m[2] * sin(aTube.y); float r = a.size * (.0062 + .0030 * uLevel) * (1. - .82 * u) * (1. + 1.1 * exp(-u * 16.)) * mix(2.1, 1., smoothstep(.1, .9, a.grow)) * (uLevel > uReal - .5 ? .35 + .65 * uFine : 1.);
  vPos = away(c + n * r); vN = n; float one = float(float(i1) == uWho.x), two = one * float(float(i2) == uWho.y); vLit = vec2(lit(call, u, l == 0 ? uOwn.x : max(uAnswer.x, one * (l == 1 ? uOwn.y : max(uAnswer.y, two * uOwn.z)))), aTube.x); vPick = l > 0 && float(i1) == uPick ? uPickK : 0.; gl_Position = place(vPos, vLit.x);
}`;
/* The smallest leaves: a blade with a fold along its middle, a little bent. If we go deeper, each of them becomes a stem with 20 blades of its own */
const BLADE_VS = `${HEAD}${LEAVES}${STATE}layout(location=0) in vec2 aLeaf; out vec3 vPos, vN; out vec2 vLeaf; flat out vec4 vState;
void main() {
  bool three = uDeep > 2.5; int id = gl_InstanceID, n = three ? ${SIDES} : 1, k = uDeep > 1.5 ? ${SIDES} : 1, i3 = id % n, i2 = (id / n) % k, i1 = int(uFirst) + id / n / k; if (float(i1) == uSkip) { gl_Position = vec4(2., 2., 2., 1.); return; }
  Leaf a = side(root(), i1); float call = uCall.x + 1. + uCall.y * float(i1), one = float(float(i1) == uWho.x), two = one * float(float(i2) == uWho.y); if (k > 1) { a = side(a, i2); call += 1. + uCall.z * float(i2); } if (three) { a = side(a, i3); call += 1. + float(i3); }
  float t = aLeaf.y, w = .27 * pow(max(sin(PI * pow(t * .97 + .015, .66)), 0.), .85) * (three ? 1. : 1. - uFine), fold = mix(2.4, .34, a.grow), x = aLeaf.x * w; a.size *= 1.12 * (three ? uFine : 1.);
  mat3 m; vec3 c = stem(a, t, m); vPos = away(c + m * vec3(x, 0., abs(x) * fold) * a.size); vN = m * normalize(vec3(-fold * aLeaf.x, 0., 1.)); vLeaf = vec2(aLeaf.x, t); vState = vec4(lit(call, 0., max(uAnswer.x, one * max(k > 1 ? uAnswer.y : 0., two * uAnswer.z))), sat((uSmall * ${ALL}. * 1.2 - call) / ${ALL}. * 6.), float(i1) == uPick ? uPickK : 0., float((a.seed >> 7) & 255u) / 255.); gl_Position = place(vPos, vState.x);
}`;
/* The calls that are open: a thin line of light in the stems, always equally wide on the screen */
const LINE_VS = `${HEAD}${LEAVES}layout(location=0) in vec2 aLine; uniform mat4 uVP; uniform vec2 uSize; uniform vec3 uLine; uniform float uStalk; out vec2 vLine;
void main() { Leaf a = root(); mat3 m; float s = mix(-uStalk, uLine.x, aLine.x); vec4 p = uVP * vec4(away(stem(a, s, m)), 1.), q = uVP * vec4(away(stem(a, s + .01, m)), 1.); vec2 d = normalize((q.xy / q.w - p.xy / p.w) * uSize + 1e-5); p.xy += vec2(-d.y, d.x) * aLine.y * uLine.y / uSize * 2. * p.w; vLine = aLine; gl_Position = p; }`;
const LINE_FS = `${HEAD}uniform vec3 uLine; in vec2 vLine; out vec4 o; void main() { float x = vLine.y * vLine.y, core = exp(-x * 26.), soft = exp(-x * 5.) - .0067; o = vec4((vec3(.30, .72, 1.) * core * 1.5 + vec3(.04, .24, .62) * max(soft, 0.) * .55) * uLine.z, 1.); }`;
const DARK_FS = `${HEAD}out vec4 o; void main() { o = vec4(1.); }`;
/* The moon shines through the trees far behind: a slow pattern across the direction of the light. It never changes, and each picture asks for it millions of times, so it's worked out once into a texture */
const BEAMS = { w: 1024, h: 896, far: [16, 14] }, BEAMS_FS = `${HEAD}${NOISE}in vec2 vUV; out vec4 o; void main() { vec2 q = (vUV * 2. - 1.) * vec2(${BEAMS.far}); float n = noise(q * .50 + vec2(3.7, 8.2)) * .62 + noise(q * 1.45 + 11.) * .38; o = vec4(.30 + 1.35 * smoothstep(.30, .70, n)); }`;
const BEAM = `uniform sampler2D uBeams; float beam(vec3 p) { return texture(uBeams, vec2(dot(p, vec3(.812, -.584, 0.)), dot(p, vec3(-.356, -.495, .793))) / vec2(${BEAMS.far}) * .5 + .5).r; }`;
/* Light that has gone through one leaf is weaker and green, so a shadow isn't black */
const LIGHT = `${NOISE}${BEAM}uniform vec3 uEye, uF, uSunDir, uSunCol, uFill, uSky; uniform float uDim, uSmall;
vec3 sunAt(vec3 p, float off) { float s = uDim < .3 ? 1. : shade(p + uSunDir * off, vec3(0.)); return uSunCol * beam(p) * mix(vec3(.10, .34, .20), vec3(1.), s); }`;
/* A leaf is thin: light that falls on its back shines through and becomes green */
const BLADE_FS = `${HEAD}${PACK}${GLOSS}${SHADE}${LIGHT}in vec3 vPos, vN; in vec2 vLeaf; flat in vec4 vState; out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vPos); if (dot(N, V) < 0.) N = -N; float nl = dot(N, uSunDir), x = abs(vLeaf.x), mid = exp(-x * x * 70.), q = vLeaf.y * 8. - x * 1.35, fine = sat(1. - fwidth(q) * 2.2), vein = smoothstep(.10, .0, abs(fract(q) - .5)) * fine * smoothstep(1., .7, x), net = (noise(vec2(q * 3., x * 9.) + vState.w * 40.) - .5) * fine, ribs = 1. - vein * .8 + net * .5, old = vState.w;
  vec3 top = mix(vec3(.022, .165, .082), vec3(.040, .235, .105), old) * (1. + .5 * mid), thru = mix(vec3(.050, .52, .215), vec3(.105, .66, .245), old) * (.74 + .26 * ribs) * (1. - .45 * mid) * mix(.60, 1., smoothstep(0., .7, vLeaf.y));
  vec3 c = sunAt(vPos, .035) * (sat(nl) * top + sat(-nl) * thru + gloss(N, V, uSunDir, .42, vec3(.04)) * 1.4); c += uFill * sat(dot(N, normalize(vec3(-.45, -.80, .40))) * .7 + .3) * top + uSky * (top + thru * .35) * (.55 + .45 * N.z) * mix(.55, 1., vLeaf.y); c += pow(1. - sat(dot(N, V)), 4.) * uSky * .8;
  c *= mix(.05, 1., vState.x) * uDim * (1. + .9 * vState.z); c += uDim * vec3(.04, .62, .34) * vState.y * step(1e-3, uSmall) * (.03 + .26 * mid + .30 * smoothstep(.45, 1., vLeaf.y)) + vec3(.003, .009, .016) * (1. - vState.x); o = pack(c); o.a = dot(vPos - uEye, uF);
}`;
const STEM_FS = `${HEAD}${PACK}${GLOSS}${SHADE}${LIGHT}in vec3 vPos, vN; in vec2 vLit; flat in float vPick; out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vPos); float nl = dot(N, uSunDir), edge = pow(1. - sat(dot(N, V)), 2.5); vec3 skin = vec3(.060, .260, .130);
  vec3 c = sunAt(vPos, .05) * (skin * (sat(nl) + .30 * sat(.5 - nl)) + gloss(N, V, uSunDir, .40, vec3(.04)) * 1.2 + vec3(.20, .62, .40) * edge * sat(nl * .7 + .5)) + uFill * skin * sat(dot(N, normalize(vec3(-.45, -.80, .40))) * .7 + .3) + uSky * skin * (.6 + .4 * N.z);
  c *= mix(.10, 1., vLit.x) * uDim * (1. + .9 * vPick) * (1. - .45 * uSmall); o = pack(c); o.a = dot(vPos - uEye, uF);
}`;
/* The night behind the fern: the moon is behind the leaves on the right, and other plants are far out of focus */
const NIGHT_FS = `${HEAD}${PACK}${NOISE}uniform vec3 uPage; uniform vec2 uSize, uGlow; in vec2 vUV; in vec3 vRay; out vec4 o;
void main() {
  vec2 p = vec2(vUV.x * uSize.x / uSize.y, vUV.y), q = (vUV - uGlow - vec2(.20, .24)) * vec2(1.3, 1.1); float moon = exp(-dot(q, q) * 3.2), n = noise(p * 3.1 + 7.) * .6 + noise(p * 6.3 + 2.) * .4, m = noise(p * 2.2 + 31.);
  vec2 e = (vUV - .5) * 2.; float w = smoothstep(1.02, .30, length(e * vec2(.97, 1.0)) + (n - .5) * .35); vec3 c = uPage + (vec3(.0045, .0200, .0250) * moon * (.35 + 1.1 * n) + vec3(.0008, .0068, .0058) * smoothstep(.42, .85, n) * (.35 + m)) * w; o = pack(c); o.a = 300.;
}`;
/* Light in the damp air: each ray looks up at 14 places whether the moon gets there, between the leaves */
const AIR_FS = `${HEAD}${BEAM}uniform sampler2D uPic; uniform highp sampler2DShadow uShadow; uniform mat4 uSun; uniform vec3 uEye, uSunDir, uSunCol; uniform vec2 uGlow; uniform float uTurn; in vec3 vRay; in vec2 vUV; out vec4 o;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * 2; float depth = texelFetch(uPic, min(at, textureSize(uPic, 0) - 1), 0).a, a = (-5. - uEye.y) / vRay.y, b = min((7. - uEye.y) / vRay.y, depth), sum = 0., dt = max(b - a, 0.) / 14.; vec2 e = (vUV - uGlow) * 2.; float near = smoothstep(1.05, .15, length(e * vec2(.92, .98))); if (dt <= 0. || near <= 0.) { o = vec4(0., 0., 0., 1.); return; }
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uTurn); for (int i = 0; i < 14; i++) { vec3 at3 = uEye + vRay * (a + dt * (float(i) + j)); vec4 q = uSun * vec4(at3, 1.); vec3 s = q.xyz * .5 + .5; sum += ((s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1.) ? 1. : texture(uShadow, s)) * max(beam(at3) - .30, 0.); }
  float c = dot(normalize(vRay), uSunDir), g = .55, phase = (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5); o = vec4(uSunCol * vec3(.50, 1., 1.) * sum * dt * phase * near, 1.);
}`;
const AIR_UP_FS = `${HEAD}uniform sampler2D uAir; uniform vec2 uPixel; uniform float uShare; in vec2 vUV; out vec4 o; void main() { vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture(uAir, vUV + vec2(x, y) * uPixel * 1.4).rgb; o = vec4(c / 9. * uShare, 1.); }`;
