/* The light of the hike: the moon on snow and rock, lines of altitude, the glowing path, and a sea of fog that's marched through at half of the resolution. */
"use strict";
const GRID = { x0: -4.6, step: 0.04, nx: 626, front: 170, back: 26 }, PATH = 401;
const SEEN = `uniform vec3 uEye, uF, uMoonDir, uMoon, uSky, uGlow; uniform vec4 uLit, uPick, uLamp; uniform float uFogZ, uShine;
/* The light that the glowing part of the path between two places sends to p: a straight lamp with its real falloff */
float ofPath(vec3 p, float top) { float r = sqrt(p.y * p.y + (p.z - top - .10) * (p.z - top - .10) + .016); vec2 a = uLit.xy, b = clamp(uPick.xy, a.x, a.y); float all = max(0., atan((a.y - p.x) / r) - atan((a.x - p.x) / r)), part = max(0., atan((b.y - p.x) / r) - atan((b.x - p.x) / r)); return (all * mix(1., .16, uPick.z) + part * mix(0., 1.1, uPick.z)) / r; }`;
const LAND_VS = `${HEAD}${HEIGHT}uniform mat4 uVP; out vec3 vPos; out vec2 vMap;
void main() { int i = gl_VertexID % ${GRID.nx}, j = gl_VertexID / ${GRID.nx}; float f = float(j), n = ${GRID.front}.; vec2 p = vec2(${GRID.x0} + ${GRID.step} * float(i), f <= n ? -9.6 * pow(1. - f / n, 1.7) : 2.6 * pow((f - n) / ${GRID.back}., 1.4)); vPos = vec3(p, high(p)); vMap = (p - uLand.xy) / (uLand.zw - uLand.xy); gl_Position = uVP * vec4(vPos, 1.); }`;
const LAND_FS = `${HEAD}${PACK}${HEIGHT}${SEEN}uniform sampler2D uSlope, uPuff; uniform vec4 uLevel; uniform float uLines; in vec3 vPos; in vec2 vMap; out vec4 o;
void main() {
  vec4 m = texture(uSlope, vMap); vec2 way = vec2(vPos.x + vPos.y * .15, (vPos.z - abs(vPos.y)) * .85); vec4 n1 = texture(uPuff, way * .21), n2 = texture(uPuff, way * .83 + .37), n3 = texture(uPuff, way * 2.9 + .11); vec2 g = m.xy + (vec2(n2.g, n2.b) - .5) * .26 + (vec2(n1.b, n1.a) - .5) * .22 + (vec2(n3.r, n3.a) - .5) * .34; vec3 N = normalize(vec3(-g, 1.)), V = normalize(uEye - vPos);
  float steep = N.z + (n1.r - .5) * .20 + (n2.r - .5) * .16 + (n3.r - .5) * .10, snow = smoothstep(.44, .57, steep), nl = dot(N, uMoonDir), top = high(vec2(vPos.x, 0.));
  vec3 white = mix(vec3(.030, .050, .078) * (.6 + .9 * n3.r), vec3(.66, .76, .87), snow); float sun = m.z * mix(sat(nl), sat(nl * .82 + .18), snow);
  vec3 c = white * (uMoon * sun + uSky * m.w * (.55 + .45 * N.z)); c += (1. - snow) * uMoon * m.z * .05 * pow(sat(dot(reflect(-uMoonDir, N), V)), 12.);
  /* the light of the path and of the one who walks */
  vec3 q = vec3(clamp(vPos.x, uLit.x, uLit.y), 0., top + .16) - vPos; c += white * uGlow * ofPath(vPos, top) * uShine * sat(dot(N, normalize(q)) * .6 + .45) * mix(.6, 1., m.w);
  vec3 w = vec3(uLamp.x, -.16, uLamp.y + .30) - vPos; float r2 = dot(w, w); c += white * vec3(.62, .86, 1.) * uLamp.z * .34 * sat(dot(N, w / sqrt(r2)) * .7 + .3) / (r2 + .05);
  /* the lines of altitude: one for each unit, and a stronger one for each five */
  float a = vPos.z / ${HZ}, s = max(fwidth(a), 1e-4), near = abs(fract(a + .5) - .5) / s, five = step(abs(mod(a + 2.5, 5.) - 2.5), .3), line = smoothstep(1.15, .35, near) * smoothstep(.55, .16, s) * step(.35, a);
  c += vec3(.20, .50, .78) * line * uLines * mix(.26, .80, five) * (.35 + .65 * m.w);
  float at = (a - uLevel.x) / s; c += vec3(.12, .80, 1.10) * uLevel.y * (1.3 * exp(-at * at * .55) + .16 * exp(-abs(at) * .16));
  o = pack(c); o.a = dot(vPos - uEye, uF);
}`;
const NIGHT_FS = `${HEAD}${PACK}uniform vec3 uPage; in vec3 vRay; in vec2 vUV; out vec4 o; void main() { o = pack(uPage * .62 + vec3(.0036, .0088, .0180) * exp(-dot((vUV - vec2(.36, .44)) * vec2(2.3, 2.5), (vUV - vec2(.36, .44)) * vec2(2.3, 2.5)))); o.a = 400.; }`;
/* The fog: a soft surface that waves a little at the height uFogZ. Each ray takes 15 steps from the surface to the ground, or until it's too thick to see more. */
const FOG_FS = `${HEAD}${HEIGHT}${SEEN}uniform sampler2D uPic, uHeap; uniform float uTime, uTurn, uMean; in vec3 vRay; in vec2 vUV; out vec4 o;
/* The heaps touch the height of the fog from below, so that the fog ends on the rock exactly there. Near the rock the surface is calm. */
float topOf(vec2 p, float wild) { float lod = clamp(p.y * .12, 0., 5.); float a = textureLod(uHeap, p * vec2(.036, .060) + vec2(uTime * .0035, 0.), lod).r, b = textureLod(uHeap, p * vec2(.110, .19) + vec2(-uTime * .006, uTime * .004), lod).r, c = textureLod(uHeap, p * vec2(.29, .47) + vec2(uTime * .011, uTime * .003), lod).r; float x = (a - uMean) * 1.30 + (b - uMean) * .62 + (c - uMean) * .20; return uFogZ + .03 + wild * (.10 - log(1. + exp((.10 - x) * 9.)) / 9.); }
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * 2; float depth = texelFetch(uPic, min(at, textureSize(uPic, 0) - 1), 0).a, from = (uFogZ + .12 - uEye.z) / vRay.z; vec3 sum = vec3(0.); float T = 1.;
  if (vRay.z < -.004 && depth > from) {
    float dt = clamp((depth - from) / 15., .02, .52), t = from + dt * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uTurn * .618);
    for (int i = 0; i < 15; i++) {
      if (t > depth || T < .015) break; vec3 p = uEye + vRay * t; float wild = mix(.16, .85, smoothstep(.5, 5., depth - t)) * (1. - .8 * smoothstep(8., 26., p.y)), h = topOf(p.xy, wild) - p.z;
      if (h > 0.) {
        float k = 1. - exp(-3.6 * smoothstep(0., .42, h) * dt * exp(-max(p.y - 9., 0.) * .075)), over = max(0., topOf(p.xy + uMoonDir.xy * .60, wild) - p.z - uMoonDir.z * .32), sun = exp(-over * 5.5) * exp(-h * 1.5), away = exp(-max(p.y - .5, 0.) * .085);
        vec3 c = (uMoon * vec3(.50, .60, .70) * sun + uSky * (.80 - .45 * sat(h))) * away; float top = high(vec2(clamp(p.x, uLand.x + .1, uLand.z - .1), 0.)); c += uGlow * ofPath(p, top) * uShine * .55 * exp(-h * .3); vec3 w = vec3(uLamp.x, 0., uLamp.y + .2) - p; c += vec3(.62, .86, 1.) * uLamp.z * .10 / (dot(w, w) + .12);
        sum += T * k * c; T *= 1. - k;
      }
      t += dt;
    }
    
  }
  o = vec4(sum, T);
}`;
/* The rays start at different places in neighbouring pixels. The mean of nine neighbours at the same distance takes this pattern away again */
const FOG_SOFT_FS = `${HEAD}uniform sampler2D uPic, uFog; out vec4 o;
void main() { ivec2 at = ivec2(gl_FragCoord.xy), size = textureSize(uFog, 0), most = textureSize(uPic, 0) - 1; float depth = texelFetch(uPic, min(at * 2, most), 0).a, all = 0.; vec4 sum = vec4(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 j = clamp(at + ivec2(x, y), ivec2(0), size - 1); float d = texelFetch(uPic, min(j * 2, most), 0).a, w = exp(-(d - depth) * (d - depth) * .4); sum += w * texelFetch(uFog, j, 0); all += w; } o = sum / all; }`;
/* From half of the resolution to all of it: of the four nearest results, the ones at the same distance count */
const FOG_UP_FS = `${HEAD}uniform sampler2D uPic, uFog; in vec2 vUV; out vec4 o;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), size = textureSize(uFog, 0); float depth = texelFetch(uPic, at, 0).a; vec2 q = gl_FragCoord.xy * .5 - .5, f = fract(q); ivec2 i = ivec2(floor(q)); vec4 sum = vec4(0.); float all = 0.;
  for (int k = 0; k < 4; k++) { ivec2 e = ivec2(k & 1, k >> 1), j = clamp(i + e, ivec2(0), size - 1); float d = texelFetch(uPic, min(j * 2, textureSize(uPic, 0) - 1), 0).a, w = (e.x == 1 ? f.x : 1. - f.x) * (e.y == 1 ? f.y : 1. - f.y) * (exp(-(d - depth) * (d - depth) * .4) + 1e-4); sum += w * texelFetch(uFog, j, 0); all += w; }
  o = sum / max(all, 1e-5);
}`;
/* The path: a ribbon that keeps its width on the screen */
const PATH_VS = `${HEAD}${HEIGHT}uniform mat4 uVP; uniform vec2 uSize; uniform float uWide; out float vSide, vX;
vec4 at(int k) { float x = ${(8 * DX).toFixed(1)} * float(clamp(k, 0, ${PATH - 1})) / ${PATH - 1}.; return uVP * vec4(x, -.05, high(vec2(x, 0.)) + .045, 1.); }
void main() { int k = gl_VertexID >> 1; vec4 p = at(k), a = at(k - 2), b = at(k + 2); vec2 t = normalize((b.xy / b.w - a.xy / a.w) * uSize), n = vec2(-t.y, t.x); vSide = float(gl_VertexID & 1) * 2. - 1.; vX = ${(8 * DX).toFixed(1)} * float(k) / ${PATH - 1}.; p.xy += n * vSide * uWide / uSize * 2. * p.w; p.z -= .0030 * p.w; gl_Position = p; }`;
const PATH_FS = `${HEAD}${SEEN}uniform sampler2D uFog; uniform vec2 uSize; uniform float uWide; in float vSide, vX; out vec4 o;
void main() {
  float x = abs(vSide) * uWide, on = smoothstep(uLit.x - .02, uLit.x + .02, vX) * smoothstep(uLit.y + .03, uLit.y - .03, vX), pick = smoothstep(uPick.x - .05, uPick.x + .05, vX) * smoothstep(uPick.y + .05, uPick.y - .05, vX), k = on * mix(1., mix(.20, 1.5, pick), uPick.z), T = texture(uFog, gl_FragCoord.xy / vec2(textureSize(uFog, 0)) * .5).a; k *= smoothstep(-.6, 1.6, vX) * .6 + .4;
  o = vec4((uGlow * (2.6 * exp(-x * x / 1.7) + .42 * exp(-x / 3.6)) + vec3(.8, .95, 1.) * 1.5 * exp(-x * x / .9)) * k * mix(.10, 1., T), 1.);
}`;
/* Straight strokes of light on the screen: the stops, the line that measures, and its marks. Two values for each end, then the width and the power, and the colour */
const STROKE_VS = `${HEAD}layout(location=0) in vec4 aLine; layout(location=1) in vec4 aColor; layout(location=2) in vec4 aMore; uniform vec2 uSize; out vec2 vAt; flat out float vLong, vWide; flat out vec4 vColor;
void main() { vec2 a = aLine.xy, b = aLine.zw, t = b - a; float l = length(t); t = l > 0. ? t / l : vec2(1., 0.); vec2 n = vec2(-t.y, t.x), q = vec2(gl_VertexID & 1, gl_VertexID >> 1); float r = aMore.x * 1.2 + aMore.y; vAt = vec2(mix(-r, l + r, q.x), mix(-r, r, q.y)); vLong = l; vWide = aMore.x; vColor = vec4(aColor.rgb, aMore.y); vec2 p = (a + t * vAt.x + n * vAt.y) / uSize; gl_Position = vec4(p.x * 2. - 1., 1. - 2. * p.y, 0., 1.); }`;
const STROKE_FS = `${HEAD}in vec2 vAt; flat in float vLong, vWide; flat in vec4 vColor; out vec4 o;
void main() { float d = length(vec2(max(max(-vAt.x, vAt.x - vLong), 0.), vAt.y)); o = vec4(vColor.rgb * (smoothstep(vWide * .5 + .6, vWide * .5 - .6, d) + (vColor.a > 0. ? .16 * exp(-d / (vColor.a * .30)) * smoothstep(vColor.a, vColor.a * .5, d) : 0.)), 1.); }`;
/* A soft dark line behind a stroke, so that its light can be seen on the snow, too */
const SHADE_FS = `${HEAD}in vec2 vAt; flat in float vLong, vWide; flat in vec4 vColor; out vec4 o; void main() { float d = length(vec2(max(max(-vAt.x, vAt.x - vLong), 0.), vAt.y)); o = vec4(0., 0., 0., 1. - vColor.r * smoothstep(vWide, 0., d)); }`;
/* The moon lights the middle, and the night takes the rest, so that the picture has no frame */
const FALL_FS = `${HEAD}uniform vec3 uPage; uniform sampler2D uPuff; uniform float uMean, uTime; in vec2 vUV; out vec4 o; void main() { float x = abs(vUV.x * 2. - 1.), y = max(0., .46 - vUV.y) / .46, r = pow(pow(x, 5.) + pow(y, 2.6), .4); r += (texture(uPuff, vUV * vec2(.62, .30) + vec2(uTime * .002, .1)).r - uMean) * .62 * smoothstep(.25, .8, r); float k = 1. - smoothstep(.30, .98, r); o = vec4(uPage * (1. - k), k); }`;
