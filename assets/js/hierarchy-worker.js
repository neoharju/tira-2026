/* The pictures of chapter 20 in three dimensions. A road map lies on the ground, and an important node carries a high tower. This
   worker owns the canvas of one figure and draws it with WebGL 2, so a film goes on while the page is busy. The page
   (viz-hierarchy.js) runs the algorithms and only says which moment of the film comes next. Only the cells of ch-cells are
   computed here, because that takes longer.

   A picture:
     1. shadow   a depth map that is seen from the lamp
     2. light    RGBA16F, small, seen from above: what the bright lines shine onto the map and the towers
     3. scene    RGBA16F with 4 samples and a depth buffer: map, towers, walls, lines, points
     4. bloom    RGBA16F, a chain of smaller pictures, only in the dark theme
     5. output   the tone curve, and the texts in the pixels of the screen

   Without WebGL 2, painter() draws the same scenes with the 2D context. paper() draws one moment for the printer, in the page.

   The world: x goes to the right, y upwards, and z towards the reader. The middle of the map is the origin. All colours are linear. */
if (self.importScripts)
  importScripts("./spectral-lib.js?v=71ac0b64d2");
(() => {
  "use strict";
  const { sin, cos, min, max, abs, hypot, round, floor, ceil, exp, sqrt, PI } = Math;
  const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), mix = (a, b, t) => a + (b - a) * t, part = (x, a, b) => clamp((x - a) / (b - a));
  const foot = (rise) => clamp(rise / 20);      // towers that sink into the ground get thinner at the end
  const soft = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, io = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), out = (t) => 1 - (1 - t) ** 3;
  const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), lin = (c) => c.map(linear), blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), times = (c, k) => c.map((v) => v * k);

  /* ================================================================ camera */
  // cam: the point that it looks at, yaw, pitch, half the width of the picture at this point, and its distance from it.
  function lens(cam, W, H) {
    const { x, y, z, yaw, pitch, half, far, dx = 0, dy = 0 } = cam, sy = sin(yaw), cy = cos(yaw), sp = sin(pitch), cp = cos(pitch), k = W / H;
    const r = [cy, 0, -sy], u = [-sp * sy, cp, -sp * cy], f = [sy * cp, sp, cy * cp], o = [x, y, z], dot = (a) => -(a[0] * o[0] + a[1] * o[1] + a[2] * o[2]);
    // the rows of the matrix: clip x, clip y, depth, w
    const w = [-f[0] / far, -f[1] / far, -f[2] / far, 1 - dot(f) / far], a = [r[0] / half, r[1] / half, r[2] / half, dot(r) / half], b = [(u[0] * k) / half, (u[1] * k) / half, (u[2] * k) / half, (dot(u) * k) / half];
    const near = 0.12, X = a.map((v, i) => v + dx * w[i]), Y = b.map((v, i) => v + dy * w[i]), Z = w.map((v, i) => v * 1.0002 - (i === 3 ? 2 * near : 0));
    const m = new Float32Array([X[0], Y[0], Z[0], w[0], X[1], Y[1], Z[1], w[1], X[2], Y[2], Z[2], w[2], X[3], Y[3], Z[3], w[3]]);
    const row = (q, p) => q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3];
    return {
      m, eye: [x + f[0] * far, y + f[1] * far, z + f[2] * far], unit: W / 2 / half,
      see(px, py, pz) { const p = [px, py, pz], d = row(w, p); return [((row(X, p) / d + 1) / 2) * W, ((1 - row(Y, p) / d) / 2) * H, 1 / d]; },
      // the point of the ground [x, z] at a place of the picture
      floor(px, py) {
        const A = ((2 * px) / W - 1 - dx) * half, B = ((1 - (2 * py) / H - dy) * half) / k, d = r.map((v, i) => A * v + B * u[i] - far * f[i]), e = y + f[1] * far;
        return d[1] > -1e-6 ? null : [x + f[0] * far - (e / d[1]) * d[0], z + f[2] * far - (e / d[1]) * d[2]];
      },
    };
  }

  /* ================================================================ shaders */
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
uniform mat4 uView; uniform vec4 uPix;      // two pixels in clip units, the pixels of a unit, and the width of a unit of the world in pixels
uniform float uDark;
float sat(float x) { return clamp(x, 0., 1.); }
uniform vec4 uField; uniform vec3 uRamp[5];     // the height of the plane, the largest value that is shown, the strength of the colours, and 1 if there are values
vec3 ramp(float v) { float u = clamp(v, 0., 1.) * 4.; int i = int(min(u, 3.)); return mix(uRamp[i], uRamp[i + 1], u - float(i)); }
// The colour of a value, and in alpha how much of it we see: nothing above the limit, and nothing as long as the plane is higher.
vec4 valued(float v, float h) { float here = smoothstep(-.012, .004, h - uField.x) * step(0., v) * uField.w, in_ = smoothstep(.006, -.006, v - uField.y); return vec4(ramp(v) * uField.z, here * mix(.12, 1., in_)); }
float haze(float w) { return smoothstep(1.03, 1.42, w); }      // w is 1 in the middle of the map, and larger behind it
`;
  // What light arrives at a point: a soft sky, the lamp with its shadow, and the light of the bright lines nearby.
  const LIGHT = `
uniform sampler2DShadow uShade; uniform mat4 uSun; uniform vec3 uLamp; uniform sampler2D uSpill; uniform vec4 uBounds; uniform float uShadow;
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float shade(vec3 p, vec3 n) {
  if (uShadow <= 0.) return 1.;
  vec3 q = (uSun * vec4(p + n * .9, 1.)).xyz * .5 + .5;
  float a = 6.2831853 * noise(gl_FragCoord.xy), sum = 0.;
  for (int i = 0; i < 9; i++) { float r = sqrt((float(i) + .5) / 9.) * 3.4 / 2048., t = a + 2.399963 * float(i); sum += texture(uShade, vec3(q.xy + r * vec2(cos(t), sin(t)), q.z - .0006)); }
  return mix(1., sum / 9., uShadow);
}
vec3 spill(vec3 p) { return texture(uSpill, (p.xz - uBounds.xy) / uBounds.zw).rgb * exp(-max(p.y, 0.) / 46.); }
`;
  // uPart: how much of the picture that it reads is in use (see `fine`). vAt goes from 0 to 1.
  const FULL = `${HEAD}uniform vec2 uPart; out vec2 vUv, vAt; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; vAt = p * .5 + .5; vUv = vAt * uPart; gl_Position = vec4(p, 0., 1.); }`;

  const GROUND_VS = `${HEAD}uniform vec4 uBox; out vec2 vP; out float vW; void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vP = mix(uBox.xy, uBox.zw, q); gl_Position = uView * vec4(vP.x, 0., vP.y, 1.); vW = gl_Position.w; }`;
  // The map: land and water. In the picture uCoast, four rows have the radius of each lake for 256 directions, and the last one has the middle of the river.
  const GROUND_FS = `${HEAD}${LIGHT}
uniform sampler2D uCoast; uniform vec2 uLake[4], uBanks; uniform float uFar[4]; uniform vec4 uSize; uniform vec3 uLand, uWater, uShore; uniform float uWet, uShow, uMirror, uMask;
in vec2 vP; in float vW; out vec4 o;
const float T = 6.2831853;
void main() {
  vec2 half_ = uSize.xy * .5, q = vP + half_;
  float px = max(fwidth(q.x) + fwidth(q.y), 1e-4) * .6, near = .35 + 4. * max(.9, px), d = 1e6;
  if (uWet > .5) {      // far from the water, nothing depends on the distance to it
    for (int i = 0; i < 4; i++) { vec2 p = vP - uLake[i]; float l = length(p); if (l < uFar[i] + near) d = min(d, l - textureLod(uCoast, vec2(atan(p.y, p.x) / T, (float(i) + .5) / 5.), 0.).r); }
    if (abs(vP.x - uBanks.x) < uBanks.y + near) d = min(d, abs(vP.x - textureLod(uCoast, vec2(clamp(q.y / uSize.y, .002, .998), .9), 0.).r) - uSize.z);
  }
  float wet = uWet * smoothstep(px, -px, d), coast = uWet * exp(-pow(max(abs(d) - .35, 0.) / max(.9, px), 2.));
  if (uMask > .5) { if (wet < .5) discard; o = vec4(0.); return; }
  vec2 b = abs(vP) - half_ - uSize.w; float rim = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - 6., inside = smoothstep(px, -px, rim);
  vec3 p = vec3(vP.x, 0., vP.y), glow = spill(p);
  float day = shade(p, vec3(0., 1., 0.)), wave = .5 + .5 * sin(q.y * 1.35 + 1.7 * sin(q.x * .045)), most = max(glow.r, max(glow.g, glow.b));
  vec3 c = mix(uLand, uWater * mix(1., .8 + .4 * wave, uDark), wet) * mix(.52 + .48 * day, .7 + .3 * day, uDark) + uShore * coast;
  c = uDark > .5 ? c + glow * mix(.55, 1.2, wet) : c * mix(vec3(1.), .45 + .55 * glow / max(most, 1e-4), sat(most * 2.) * .6);
  vec4 line = vec4(uShore * exp(-pow(rim / max(.7, px), 2.)) * 1.4, 0.);                     // the edge of the sheet
  // Calm water is a mirror: the towers upside down are already there, and the water covers them only in part.
  float over = 1. - uMirror * wet * (.62 - .16 * wave);
  o = (vec4(c * over, over) * inside + line) * uShow * (1. - .75 * haze(vW));
}`;

  // A line between two points of the world. Its width is in pixels of the page, and it gets a bit thinner far away.
  const LINE_VS = `${HEAD}
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec4 aInkA; layout(location=3) in vec4 aInkB; layout(location=4) in vec4 aHow; layout(location=5) in vec4 aData;   // width, light, dashes, softness; value and height of both ends
uniform float uBias, uThin, uFaint, uGrow;
out vec2 vQ; flat out vec4 vHow; out vec4 vInk; flat out float vLen;
void main() {
  vec4 a = uView * vec4(aA, 1.), b = uView * vec4(mix(aA, aB, uGrow), 1.);
  vec2 p = a.xy / a.w / uPix.xy, q = b.xy / b.w / uPix.xy, d = q - p;
  float len = length(d); d = len > 1e-3 ? d / len : vec2(1., 0.);
  float s = float(gl_VertexID & 1), t = float(gl_VertexID >> 1) * 2. - 1., w = aHow.x * uPix.z * mix(1., mix(1. / a.w, 1. / b.w, s), uThin), wide = max(w, 1.) * .5 * (1. + 3. * aHow.w) + 1.;
  vec2 at = mix(p, q, s) + d * (s * 2. - 1.) * wide + vec2(-d.y, d.x) * t * wide;
  vQ = vec2(s * len + (s * 2. - 1.) * wide, t * wide); vLen = len;
  vHow = vec4(w, aHow.yzw); vInk = mix(aInkA, aInkB, s);
  if (uField.w > 0.) { vec4 c = mix(valued(aData.x, aData.y), valued(aData.z, aData.w), s); vInk = mix(vInk, vec4(c.rgb, min(1., aInkA.a * 2.2)), c.a); }
  vInk.a *= min(1., w) * uFaint * (1. - .75 * haze(mix(a.w, b.w, s)));
  float z = mix(a.z / a.w, b.z / b.w, s) - uBias;
  gl_Position = vec4(at * uPix.xy, z, 1.);
}`;
  const LINE_FS = `${HEAD}
in vec2 vQ; flat in vec4 vHow; in vec4 vInk; flat in float vLen; out vec4 o;
void main() {
  float d = length(vec2(max(max(-vQ.x, vQ.x - vLen), 0.), vQ.y)), h = max(vHow.x, 1.) * .5;
  float a = vHow.w > 0. ? exp(-pow(max(d - h * .4, 0.) / (h * 1.5), 2.)) : sat(h - d + .5);
  if (vHow.z > 0.) { float q = mod(vQ.x, 2. * vHow.z) - vHow.z * .5; a *= sat(vHow.z * .5 - abs(q) + .5); }
  if (vHow.w <= 0. && vHow.y > 1.5) { float core = sat(1. - d / h); o = vec4(vInk.rgb * vHow.y * (.5 + .9 * core * core), 1.) * vInk.a * a; return; }     // a tube of light
  o = vec4(vInk.rgb * vHow.y, vHow.w > 0. ? 0. : 1.) * vInk.a * a;
}`;

  const TOWER_VS = `${HEAD}
layout(location=0) in vec4 aCube;                                                    // a corner of the unit cube, and the number of its side
layout(location=1) in vec4 aPlace; layout(location=2) in vec4 aInk; layout(location=3) in vec3 aMore;   // x, z, half its width, height; colour, light; the light of its rim, opacity, value
uniform mat4 uSun; uniform float uFrom, uFlip, uRise, uFoot;                          // uFrom 1: seen from the lamp, uFlip -1: the mirror image, uRise and uFoot: factors for all heights and widths
out vec3 vP; out vec2 vC; out float vW; flat out vec3 vN; flat out vec4 vInk; flat out vec4 vBox; flat out vec3 vMore;
void main() {
  vec4 place = aPlace * vec4(1., 1., uFoot, uRise); vec3 p = vec3(place.x + aCube.x * place.z, aCube.y * place.w, place.y + aCube.z * place.z);
  int f = int(aCube.w); vN = f == 0 ? vec3(0., 1., 0.) : f == 1 ? vec3(1., 0., 0.) : f == 2 ? vec3(-1., 0., 0.) : f == 3 ? vec3(0., 0., 1.) : vec3(0., 0., -1.);
  vC = f == 0 ? aCube.xz : vec2(f < 3 ? aCube.z : aCube.x, aCube.y); vP = p; vInk = aInk; vBox = place; vMore = aMore;
  if (uField.w > 0.) { vec4 c = valued(aMore.z, aPlace.w); vInk = mix(vInk, vec4(c.rgb, uDark > .5 ? .9 : .05), c.a); vMore.x = mix(vMore.x, .8, c.a); }
  gl_Position = uFrom > .5 ? uSun * vec4(p, 1.) : uView * vec4(p * vec3(1., uFlip, 1.), 1.); vW = gl_Position.w;
  if (place.w <= .01 || aMore.y <= .003) gl_Position = vec4(2., 2., 2., 1.);
}`;
  const TOWER_FS = `${HEAD}${LIGHT}
uniform vec3 uEye, uSky, uKey; uniform float uFlip;
in vec3 vP; in vec2 vC; in float vW; flat in vec3 vN; flat in vec4 vInk; flat in vec4 vBox; flat in vec3 vMore; out vec4 o;
void main() {
  bool top = vN.y > .5; float up = vP.y / max(vBox.w, .001), key = max(dot(vN, uLamp), 0.), day = key > 0. ? shade(vP, vN) : 0.;
  vec3 c;
  if (uDark > .5) {
    // glass at night: dark at the foot, brighter towards the top, with a glint of the sky on the sides that we see at a flat angle
    vec3 v = normalize(uEye - vP); float sky = pow(1. - abs(dot(v, vN)), 3.), climb = top ? 1. : mix(.16, 1., up * up);
    c = vInk.rgb * (uSky * (top ? 1.5 : .7) + uKey * key * (.35 + .65 * day)) * climb + vInk.rgb * vInk.a * climb * (top ? 1.7 : 1.) + vec3(.02, .035, .085) * sky * climb + vInk.rgb * spill(vP) * 5.;
  } else c = vInk.rgb * (uSky * (top ? 1. : .8 + .1 * vN.z) + uKey * key * day * 1.15) * mix(.6, 1., smoothstep(0., 26., vP.y));
  // a rim around the top
  float px = top ? fwidth(max(abs(vC.x), abs(vC.y))) : fwidth(vP.y), rim = top ? smoothstep(1. - 1.6 * px, 1. - .4 * px, max(abs(vC.x), abs(vC.y))) * step(px, .5) : smoothstep(vBox.w - 1.8 * px, vBox.w - .6 * px, vP.y);
  c = uDark > .5 ? c + (vInk.rgb * 1.5 + vec3(.015, .03, .07)) * rim * (.5 + vMore.x) : mix(c, vec3(1.), rim * .5);
  o = vec4(c, 1.) * vMore.y * (1. - .75 * haze(vW)); if (uFlip < 0.) o.rgb *= exp(-vP.y / 60.);
}`;

  // A wall between the ground and a line in the air. It's clear at the bottom, and its colour gets denser towards the top.
  const WALL_VS = `${HEAD}
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec4 aInkA; layout(location=3) in vec4 aInkB; layout(location=4) in vec4 aHow;
out vec4 vInk; out vec2 vUp;
void main() { float s = float(gl_VertexID & 1), t = float(gl_VertexID >> 1); vec3 p = mix(aA, aB, s); float low = mix(aHow.x, aHow.y, s), y = mix(low, p.y, t); vUp = vec2(p.y - y, p.y); vInk = mix(aInkA, aInkB, s); gl_Position = uView * vec4(p.x, y, p.z, 1.); }`;
  const WALL_FS = `${HEAD}
in vec4 vInk; in vec2 vUp; out vec4 o;
void main() { float t = sat(1. - vUp.x / max(vUp.y, 1.)), a = vInk.a * mix(.12, 1., t * sqrt(t)); o = vec4(vInk.rgb * a, a * (uDark > .5 ? .55 : 1.)); }`;

  // A round point that always looks at the reader. how: radius, the kind (0 ball, 1 ring, 2 light), the width of a ring, light
  const DOT_VS = `${HEAD}
layout(location=0) in vec4 aAt; layout(location=1) in vec4 aInk; layout(location=2) in vec4 aEdge; layout(location=3) in vec3 aHow;
uniform float uBias, uThin; out vec2 vQ; flat out vec4 vInk; flat out vec4 vEdge; flat out vec4 vHow;
void main() {
  vec4 c = uView * vec4(aAt.xyz, 1.); float r = aAt.w * uPix.z * mix(1., 1. / c.w, uThin); vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vQ = q * (r + 1.5); vInk = aInk; vEdge = aEdge; vHow = vec4(r, aHow); gl_Position = vec4(c.xy / c.w + vQ * uPix.xy, c.z / c.w - uBias, 1.);
}`;
  const DOT_FS = `${HEAD}
in vec2 vQ; flat in vec4 vInk; flat in vec4 vEdge; flat in vec4 vHow; out vec4 o;
void main() {
  float d = length(vQ), r = vHow.x, a = sat(r - d + .5), w = vHow.z * uPix.z;
  if (vHow.y > 1.5) { float g = exp(-4.5 * d * d / (r * r)) - .011; o = vec4(vInk.rgb * vHow.w * max(g, 0.) * vInk.a, 0.); return; }
  if (vHow.y > .5) { a *= sat(d - r + w + .5); o = vec4(vInk.rgb * vHow.w, 1.) * vInk.a * a; return; }
  vec2 n = vQ / r; float z = sqrt(max(0., 1. - dot(n, n))), lit = .74 + .34 * dot(vec3(n, z), normalize(vec3(-.4, .62, .66)));
  vec3 c = mix(vInk.rgb * lit * vHow.w, vEdge.rgb, vEdge.a * sat(d - r + w + .5));
  o = vec4(c, 1.) * vInk.a * a;
}`;

  // A sheet of light at one height, with a bright border and fine lines.
  const SHEET_VS = `${HEAD}uniform vec4 uBox; uniform float uAt; out vec2 vP; void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vP = mix(uBox.xy, uBox.zw, q); gl_Position = uView * vec4(vP.x, uAt, vP.y, 1.); }`;
  const SHEET_FS = `${HEAD}uniform vec4 uBox; uniform vec4 uInk; in vec2 vP; out vec4 o;
void main() { vec2 g = abs(fract(vP / 40.) - .5) * 40., px = fwidth(vP); float grid = max(smoothstep(px.x, 0., 20. - g.x), smoothstep(px.y, 0., 20. - g.y)); vec2 e = min(vP - uBox.xy, uBox.zw - vP); float glow = exp(-min(e.x, e.y) / 26.); float a = uInk.a * (.5 + .5 * glow + .55 * grid); o = vec4(uInk.rgb * a, a * (uDark > .5 ? .4 : 1.)); }`;

  // The ground around some nodes. Each corner knows the cell of its node on each level, and the picture shows one cell.
  const TILE_VS = `${HEAD}
layout(location=0) in vec2 aAt; layout(location=1) in vec3 aCell; uniform vec2 uCell;
void main() { float c = uCell.x < .5 ? aCell.x : uCell.x < 1.5 ? aCell.y : aCell.z; gl_Position = abs(c - uCell.y) < .5 ? uView * vec4(aAt.x, .2, aAt.y, 1.) : vec4(2., 2., 2., 1.); }`;
  const TILE_FS = `${HEAD}uniform vec4 uInk; out vec4 o; void main() { o = vec4(uInk.rgb * uInk.a, uInk.a * (uDark > .5 ? .5 : 1.)); }`;

  // The texts come from a sheet with two channels: red is the text, and green is a wider form of it, which keeps the ground away.
  const TEXT_VS = `${HEAD}
layout(location=0) in vec4 aRect; layout(location=1) in vec4 aUv; layout(location=2) in vec4 aInk; layout(location=3) in vec4 aBack; out vec2 vUv; flat out vec4 vInk; flat out vec4 vBack;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1), p = aRect.xy + q * aRect.zw; vUv = mix(aUv.xy, aUv.zw, q); vInk = aInk; vBack = aBack; gl_Position = vec4(p.x * uPix.x - 1., 1. - p.y * uPix.y, 0., 1.); }`;
  const TEXT_FS = `${HEAD}uniform sampler2D uSheet; in vec2 vUv; flat in vec4 vInk; flat in vec4 vBack; out vec4 o;
void main() { vec2 t = texture(uSheet, vUv).rg; vec4 back = vec4(vBack.rgb, 1.) * vBack.a * t.g, ink = vec4(vInk.rgb, 1.) * vInk.a * t.r; o = ink + back * (1. - ink.a); }`;

  const SPILL_VS = `${HEAD}
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec4 aInkA; layout(location=3) in vec4 aInkB; layout(location=4) in vec4 aHow; uniform vec4 uBounds; out vec3 vC; out vec2 vQ; flat out float vLen;
void main() { vec2 p = aA.xz, q = aB.xz, d = q - p; float len = length(d); d = len > .001 ? d / len : vec2(1., 0.); float s = float(gl_VertexID & 1), t = float(gl_VertexID >> 1) * 2. - 1., w = 5.; vec2 at = mix(p, q, s) + d * (s * 2. - 1.) * w + vec2(-d.y, d.x) * t * w; vQ = vec2(s * len + (s * 2. - 1.) * w, t * w); vLen = len; vec4 ink = mix(aInkA, aInkB, s); vC = ink.rgb * ink.a * step(1.01, aHow.y) * exp(-mix(aA.y, aB.y, s) / 90.); gl_Position = vec4((at - uBounds.xy) / uBounds.zw * 2. - 1., 0., 1.); }`;
  const SPILL_FS = `${HEAD}in vec3 vC; in vec2 vQ; flat in float vLen; out vec4 o; void main() { float d = length(vec2(max(max(-vQ.x, vQ.x - vLen), 0.), vQ.y)); o = vec4(vC * sat(1. - d / 5.), 0.); }`;
  const BLUR = `${HEAD}uniform sampler2D uTex; uniform vec2 uStep; in vec2 vUv; out vec4 o;
void main() { vec3 c = texture(uTex, vUv).rgb * .1964826; const float a[4] = float[4](1.411764, 3.294117, 5.176470, 7.058823), w[4] = float[4](.2969069, .0944703, .0103813, .0002596); for (int i = 0; i < 4; i++) c += (texture(uTex, vUv + uStep * a[i]).rgb + texture(uTex, vUv - uStep * a[i]).rgb) * w[i]; o = vec4(c, 1.); }`;
  const DOWN = `${HEAD}uniform sampler2D uTex; uniform vec2 uStep, uMost; uniform float uKnee; in vec2 vUv; out vec4 o;
vec3 tap(vec2 d) { vec3 c = min(texture(uTex, min(vUv + d * uStep, uMost)).rgb, vec3(24.)); if (uKnee > 0.) { float l = max(c.r, max(c.g, c.b)); c *= max(l - uKnee, 0.) / max(l, 1e-4); } return c; }
void main() { o = vec4(tap(vec2(0.)) * .25 + (tap(vec2(-1., -1.)) + tap(vec2(1., -1.)) + tap(vec2(-1., 1.)) + tap(vec2(1., 1.))) * .125 + (tap(vec2(-2., 0.)) + tap(vec2(2., 0.)) + tap(vec2(0., -2.)) + tap(vec2(0., 2.))) * .0625, 1.); }`;
  const UP = `${HEAD}uniform sampler2D uTex; uniform vec2 uStep, uMost; uniform float uGain; in vec2 vUv; out vec4 o;
vec3 at(vec2 d) { return texture(uTex, min(vUv + d * uStep, uMost)).rgb; }
void main() { vec3 c = at(vec2(0.)) * 4.; for (int i = 0; i < 4; i++) { vec2 d = vec2(i & 1, i >> 1) * 2. - 1.; c += at(d) * 2.; c += at((i < 2 ? vec2(d.x, 0.) : vec2(0., d.x)) * 1.4); } o = vec4(c / 16. * uGain, 0.); }`;
  const LAST = `${HEAD}uniform sampler2D uTex, uBloom; uniform float uGlow; uniform vec4 uRim; uniform vec3 uCard; uniform vec2 uGlowPart; in vec2 vUv, vAt; out vec4 o;
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-6)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() {
  vec4 s = texture(uTex, vUv);
  vec2 p = vAt / uPix.xy * 2., e = min(p, 2. / uPix.xy - p); float rim = smoothstep(0., uRim.x, e.x) * smoothstep(0., uRim.y, e.y);
  vec3 c = s.rgb + uCard * (1. - sat(s.a));
  if (uDark > .5) {
    c += texture(uBloom, vAt * uGlowPart).rgb * uGlow;
    float l = max(c.r, max(c.g, c.b)), t = l < .6 ? l : .6 + .4 * (1. - exp(-(l - .6) / .4)); c = mix(c * (t / max(l, 1e-5)), vec3(t), .72 * smoothstep(1., 5., l));     // a bright light turns white, as in a film
  }
  c = srgb(mix(uCard, c, rim)) + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
  o = vec4(clamp(c, 0., 1.), 1.);
}`;

  /* ================================================================ engine */
  // Numbers for many equal shapes. The room grows when it has to, and it's used again in the next picture.
  class List {
    constructor(size) { this.size = size; this.a = new Float32Array(size * 256); this.n = 0; }
    add(...v) { if ((this.n + 1) * this.size > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } this.a.set(v, this.n++ * this.size); }
  }

  // What a scene draws goes into the lists M. A colour is [r, g, b], and `light` over 1 makes a line glow.
  const brush = (M, now) => ({
    line(to, a, b, c, { o = 1, w = 2, light = 1, dash = 0, haze = 0, end = c, endO = o, data } = {}) { to.list.add(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], o, end[0], end[1], end[2], endO, w, light, dash, haze, ...(data || [])); },
    wall(a, b, c, { o = 0.4, low = 0, lowTo = low, end = c } = {}) { M.walls.list.add(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], o, end[0], end[1], end[2], o, low, lowTo, 0, 0); },
    tower(x, z, half, height, c, light = 0, top = 0, o = 1, to = M.towers, value = -1) { to.list.add(x, z, half, height, c[0], c[1], c[2], light, top, o, value); },
    dot(p, r, c, { o = 1, kind = 0, w = 1.5, light = 1, edge = c, edgeO = 0 } = {}) { M.dots.list.add(p[0], p[1], p[2], r, c[0], c[1], c[2], o, edge[0], edge[1], edge[2], edgeO, kind, w, light); },
    see: (p) => now().view.see(...p), size: () => now().size,
  });
  // These lists stay as they are until a scene writes them again: streets, the towers of the city, webs, and the ground of each node.
  const STATIC = new Set(["roads", "sky", "web1", "web2", "web3", "tiles"]);

  function engine(canvas) {
    const gl = canvas.getContext && canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("no WebGL 2");
    if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no float textures");
    /* All programs are started first, and only then does ask() wait for the results. So the browser can compile them side by side. */
    const program = (vs, fs) => {
      const p = gl.createProgram();
      const parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => { const q = gl.createShader(type); gl.shaderSource(q, src); gl.compileShader(q); gl.attachShader(p, q); return q; });
      gl.linkProgram(p);
      return { p, u: {}, parts };
    };
    const ask = ({ p, u, parts }) => {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(parts.map((q) => gl.getShaderInfoLog(q)).join(" ") + gl.getProgramInfoLog(p));
      for (const q of parts) gl.deleteShader(q);
      for (let i = 0, k = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < k; i++) { const { name } = gl.getActiveUniform(p, i); u[name.replace("[0]", "")] = gl.getUniformLocation(p, name); }
    };
    const P = {
      ground: program(GROUND_VS, GROUND_FS), line: program(LINE_VS, LINE_FS), tower: program(TOWER_VS, TOWER_FS), shade: program(TOWER_VS, `${HEAD}out vec4 o; void main() { o = vec4(1.); }`), wall: program(WALL_VS, WALL_FS), dot: program(DOT_VS, DOT_FS),
      sheet: program(SHEET_VS, SHEET_FS), tile: program(TILE_VS, TILE_FS), text: program(TEXT_VS, TEXT_FS), spill: program(SPILL_VS, SPILL_FS), blur: program(FULL, BLUR), down: program(FULL, DOWN), up: program(FULL, UP), last: program(FULL, LAST),
    };
    Object.values(P).forEach(ask);
    gl.useProgram(P.blur.p); gl.uniform2f(P.blur.u.uPart, 1, 1);
    /* --- buffers and pictures */
    const texture = (w, h, inner, format, type, filter, more) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], ...(more || [])]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    };
    const target = (w, h) => { const t = texture(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
    const CUBE = (() => { const v = [], face = (f, q) => { for (const i of [0, 1, 2, 2, 1, 3]) v.push(...q[i], f); }; face(0, [[-1, 1, -1], [-1, 1, 1], [1, 1, -1], [1, 1, 1]]); face(1, [[1, 0, -1], [1, 1, -1], [1, 0, 1], [1, 1, 1]]); face(2, [[-1, 0, 1], [-1, 1, 1], [-1, 0, -1], [-1, 1, -1]]); face(3, [[1, 0, 1], [1, 1, 1], [-1, 0, 1], [-1, 1, 1]]); face(4, [[-1, 0, -1], [-1, 1, -1], [1, 0, -1], [1, 1, -1]]); return new Float32Array(v); })();
    const cube = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cube); gl.bufferData(gl.ARRAY_BUFFER, CUBE, gl.STATIC_DRAW);
    // A list on the GPU: [numbers of each attribute], and the corners of a cube for the towers.
    const mesh = (sizes, solid) => {
      const vao = gl.createVertexArray(), b = gl.createBuffer(), stride = sizes.reduce((s, q) => s + q, 0);
      gl.bindVertexArray(vao);
      if (solid) { gl.bindBuffer(gl.ARRAY_BUFFER, cube); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); }
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      let at = 0; sizes.forEach((q, i) => { const j = i + (solid ? 1 : 0); gl.enableVertexAttribArray(j); gl.vertexAttribPointer(j, q, gl.FLOAT, false, 4 * stride, 4 * at); gl.vertexAttribDivisor(j, 1); at += q; });
      gl.bindVertexArray(null);
      const list = new List(stride);
      return { list, vao, b, room: 0, n: 0, send() { this.n = list.n; if (!list.n) return; gl.bindBuffer(gl.ARRAY_BUFFER, b); const size = list.n * stride; if (size > this.room) { this.room = list.a.length; gl.bufferData(gl.ARRAY_BUFFER, 4 * this.room, gl.DYNAMIC_DRAW); } gl.bufferSubData(gl.ARRAY_BUFFER, 0, list.a, 0, size); }, draw() { if (!this.n) return; gl.bindVertexArray(vao); if (solid) gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, this.n); else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n); } };
    };
    // Triangles on the ground: x, z, and the cell of the node on three levels.
    const ground = () => { const q = mesh([2, 3]); gl.bindVertexArray(q.vao); gl.vertexAttribDivisor(0, 0); gl.vertexAttribDivisor(1, 0); gl.bindVertexArray(null); q.draw = function () { if (this.n) { gl.bindVertexArray(this.vao); gl.drawArrays(gl.TRIANGLES, 0, this.n); } }; return q; };
    const LINE = [3, 3, 4, 4, 4], M = { tiles: ground(), web1: mesh(LINE), web2: mesh(LINE), web3: mesh(LINE), roads: mesh([...LINE, 4]), under: mesh(LINE), lines: mesh(LINE), walls: mesh(LINE), towers: mesh([4, 4, 3], true), sky: mesh([4, 4, 3], true), dots: mesh([4, 4, 4, 3]), text: mesh([4, 4, 4, 4]) };
    const none = gl.createVertexArray(), FIELD = [-360, -240, 720, 480];
    const spill = [target(240, 160), target(240, 160)];
    const SUN = 2048;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const shores = texture(1, 1, gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR, [[gl.TEXTURE_WRAP_S, gl.REPEAT]]);
    let size = null, S = null, tint = null, view = null, coast = null, water = null, field = [0, 1, 1, 0], lamp = 1, fine = 1;
    function free() {
      if (!S) return;
      for (const f of [S.many, S.sun.f, S.scene.f, ...S.chain.map((q) => q.f)]) gl.deleteFramebuffer(f);
      for (const q of [S.sun.t, S.scene.t, ...S.chain.map((c) => c.t)]) gl.deleteTexture(q);
      gl.deleteRenderbuffer(S.colour); gl.deleteRenderbuffer(S.depth); S = null;
    }
    /* The pictures for the size of now. In a motion, the scene has `fine` times as many pixels in each direction as the canvas (see Pace), and
       it fills only a corner of them, [pw, ph]. So the number of pixels can change in every picture. The texts always have all of them. */
    function room() {
      const w = max(2, round(size.w * size.dpr)), h = max(2, round(size.h * size.dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (!S || S.w !== w || S.h !== h) { free(); build(w, h); }
      let from = S.scene; from.pw = min(w, max(2, round(w * fine))); from.ph = min(h, max(2, round(h * fine)));
      for (const q of S.chain) { q.pw = min(q.w, max(2, ceil(from.pw / 2))); q.ph = min(q.h, max(2, ceil(from.ph / 2))); from = q; }
    }
    function build(w, h) {
      const most = min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)[0] || 0), store = (f) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, most, f, w, h); return r; };
      const many = gl.createFramebuffer(), colour = store(gl.RGBA16F), depth = store(gl.DEPTH24_STENCIL8), chain = [];
      gl.bindFramebuffer(gl.FRAMEBUFFER, many); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth);
      const sun = { t: texture(SUN, SUN, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.LINEAR, [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]), f: gl.createFramebuffer() };
      gl.bindFramebuffer(gl.FRAMEBUFFER, sun.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sun.t, 0); gl.drawBuffers([gl.NONE]);
      for (let i = 0, a = w, b = h; i < 5; i++) { a = max(2, a >> 1); b = max(2, b >> 1); chain.push(target(a, b)); }
      S = { w, h, many, colour, depth, sun, scene: target(w, h), chain };
    }

    /* --- the texts */
    const SHEET = 1024, paper = self.OffscreenCanvas ? new OffscreenCanvas(900, 90) : Object.assign(document.createElement("canvas"), { width: 900, height: 90 }), ink = paper.getContext("2d", { willReadFrequently: true });
    const words = texture(SHEET, SHEET, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, gl.LINEAR);
    let known = new Map(), pen = [0, 0, 0];
    const forget = () => { known = new Map(); pen = [0, 0, 0]; };
    function word(s, px, weight) {
      const k = size.dpr * size.unit, key = `${s}|${px}|${weight}`;
      let q = known.get(key);
      if (q) return q;
      const font = `${weight} ${px * k}px "Geist", system-ui, sans-serif`;
      ink.font = font;
      const wide = ink.measureText(s).width, pad = ceil(3.2 * k), w = ceil(wide) + 2 * pad, h = ceil(px * k * 1.32) + 2 * pad;
      if (w > paper.width || h > paper.height) { paper.width = max(w, paper.width); paper.height = max(h, paper.height); ink.font = font; }
      if (pen[0] + w > SHEET) pen = [0, pen[1] + pen[2] + 1, 0];
      if (pen[1] + h > SHEET) { forget(); return word(s, px, weight); }
      const [x, y] = pen, line = pad + round(px * k);
      ink.globalCompositeOperation = "source-over"; ink.fillStyle = "#000"; ink.fillRect(0, 0, w, h);
      ink.globalCompositeOperation = "lighter"; ink.lineJoin = "round"; ink.lineWidth = 5 * k; ink.strokeStyle = ink.fillStyle = "#0f0"; ink.strokeText(s, pad, line); ink.fillText(s, pad, line); ink.fillStyle = "#f00"; ink.fillText(s, pad, line);
      const from = ink.getImageData(0, 0, w, h).data, to = new Uint8Array(2 * w * h);
      for (let i = 0; i < w * h; i++) { to[2 * i] = from[4 * i]; to[2 * i + 1] = from[4 * i + 1]; }
      gl.bindTexture(gl.TEXTURE_2D, words); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RG, gl.UNSIGNED_BYTE, to);
      q = { uv: [x / SHEET, y / SHEET, (x + w) / SHEET, (y + h) / SHEET], w, h, wide, pad, rise: line - px * k * 0.36 };
      known.set(key, q); pen = [x + w + 1, y, max(pen[2], h)];
      return q;
    }

    /* --- what a scene can draw */
    const D = {
      ...brush(M, () => ({ view, size })),
      // A text at a point of the world, moved by [dx, dy] pixels. The colour is one of the page, as it is on the screen.
      text(s, p, { dx = 0, dy = 0, size: px = 12, weight = 500, a = "middle", c = tint.fg, o = 1, back = 0.85, flat = false } = {}) {
        if (o <= 0.01) return;
        const q = word(String(s), px, weight), k = size.dpr, [x, y] = flat ? p : view.see(...p);
        const left = (x + dx * size.unit) * k - (a === "middle" ? q.wide / 2 : a === "end" ? q.wide : 0) - q.pad, top = (y + dy * size.unit) * k - q.rise;
        M.text.list.add(round(left), round(top), q.w, q.h, ...q.uv, ...c, o, ...tint.card, back * o);
      },
    };

    /* --- one picture */
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
    function use(q, f, w, h) {
      gl.useProgram(q.p); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h);
      const u = q.u;
      if (u.uView) gl.uniformMatrix4fv(u.uView, false, view.m);
      if (u.uPix) { const k = size.dpr * (f ? fine : 1); gl.uniform4f(u.uPix, 2 / w, 2 / h, k * size.unit, k * view.unit); }
      if (u.uDark) gl.uniform1f(u.uDark, tint.dark);
      if (u.uField) { gl.uniform4f(u.uField, ...field); gl.uniform3fv(u.uRamp, tint.ramp); }
      return u;
    }
    const source = (u, q) => { bind(0, q.t); gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uPart, q.pw / q.w, q.ph / q.h); if (u.uStep) gl.uniform2f(u.uStep, 1 / q.w, 1 / q.h); if (u.uMost) gl.uniform2f(u.uMost, (q.pw - 0.5) / q.w, (q.ph - 0.5) / q.h); };
    const full = () => { gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3); }, quad = () => { gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    // The lamp stands on the left behind the reader, and its picture covers the whole map.
    const LAMP = (() => { const v = [-0.52, 0.72, 0.46], l = hypot(...v); return v.map((q) => q / l); })();
    const SUNVIEW = (() => { const f = LAMP, r = (() => { const v = [f[2], 0, -f[0]], l = hypot(...v); return v.map((q) => q / l); })(), u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]], s = 1 / 400; return new Float32Array([r[0] * s, u[0] * s, -f[0] * s * 0.8, 0, r[1] * s, u[1] * s, -f[1] * s * 0.8, 0, r[2] * s, u[2] * s, -f[2] * s * 0.8, 0, 0, 0, 0, 1]); })();
    // How far the water goes: the largest radius of each lake, the river as [middle, half its width with all its bends], and the boxes around them.
    function around({ coast, lakes, river }) {
      const row = (i) => coast.subarray(256 * i, 256 * i + 256), far = [0, 1, 2, 3].map((i) => max(...row(i))), low = min(...row(4)), high = max(...row(4)), wide = (high - low) / 2 + river, mid = (low + high) / 2;
      return { far, banks: [mid, wide], boxes: [...far.map((r, i) => { const x = lakes[2 * i], z = lakes[2 * i + 1], a = r + 1; return [x - a, z - a, x + a, z + a]; }), [mid - wide - 1, null, mid + wide + 1, null]] };
    }
    function light(u) {
      if (u.uShade) { gl.uniform1i(u.uShade, 1); bind(1, S.sun.t); gl.uniformMatrix4fv(u.uSun, false, SUNVIEW); gl.uniform1f(u.uShadow, (tint.dark ? 0.55 : 1) * lamp); }
      if (u.uLamp) gl.uniform3f(u.uLamp, ...LAMP);
      if (u.uSpill) { gl.uniform1i(u.uSpill, 2); bind(2, spill[0].t); gl.uniform4f(u.uBounds, ...FIELD); }
      if (u.uEye) gl.uniform3f(u.uEye, ...view.eye);
    }
    function render(scene, state) {
      if (!size || !tint || gl.isContextLost()) return;
      room();
      view = lens(scene.camera(state, size), size.w, size.h);
      for (const k in M) if (!STATIC.has(k)) M[k].list.n = 0;
      scene.draw(D, state, M, tint, size);
      for (const k in M) if (!STATIC.has(k)) M[k].send();
      gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      field = scene.field ? scene.field(state, tint) : [0, 1, 1, 0]; lamp = scene.lamp == null ? 1 : scene.lamp;
      const stand = (q) => { gl.uniform1f(q.uRise, 1); gl.uniform1f(q.uFoot, 1); M.towers.draw(); const rise = scene.rise ? scene.rise(state) : 0; if (rise > 0.01) { gl.uniform1f(q.uRise, rise); gl.uniform1f(q.uFoot, foot(rise)); M.sky.draw(); } };
      // 1. what the lamp sees
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
      let u = use(P.shade, S.sun.f, SUN, SUN);
      gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(u.uSun, false, SUNVIEW); gl.uniform1f(u.uFrom, 1); gl.uniform1f(u.uFlip, 1);
      stand(u);
      gl.disable(gl.DEPTH_TEST);
      // 2. the light of the lines, seen from above
      u = use(P.spill, spill[0].f, spill[0].w, spill[0].h);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform4f(u.uBounds, ...FIELD);
      M.lines.draw(); M.under.draw(); gl.disable(gl.BLEND);
      for (let i = 0; i < 2; i++) for (const [a, b, dx, dy] of [[0, 1, 1, 0], [1, 0, 0, 1]]) { u = use(P.blur, spill[b].f, spill[b].w, spill[b].h); bind(0, spill[a].t); gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uStep, (dx * (1 + i)) / spill[b].w, (dy * (1 + i)) / spill[b].h); full(); }
      // 3. the scene
      const g = scene.ground(state, tint);
      const { pw, ph } = S.scene, on = (q) => use(q, S.many, pw, ph);
      gl.bindFramebuffer(gl.FRAMEBUFFER, S.many); gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const lines = (m, { bias = 0, faint = 1, grow = 1 } = {}) => { if (!m.n) return; const q = on(P.line); gl.uniform1f(q.uBias, bias); gl.uniform1f(q.uThin, 1); gl.uniform1f(q.uFaint, faint); gl.uniform1f(q.uGrow, grow); m.draw(); };
      const towers = (flip) => { const q = on(P.tower); light(q); gl.uniform1f(q.uFrom, 0); gl.uniform1f(q.uFlip, flip); gl.uniform3f(q.uSky, ...tint.sky); gl.uniform3f(q.uKey, ...tint.key); stand(q); };
      if (g.show > 0.004) {
        u = on(P.ground);
        light(u);
        const [w, h] = g.size, box = [-w / 2 - g.edge - 9, -h / 2 - g.edge - 9, w / 2 + g.edge + 9, h / 2 + g.edge + 9];
        gl.uniform4f(u.uSize, w, h, g.river || 0, g.edge); gl.uniform1f(u.uWet, g.wet ? 1 : 0); gl.uniform1f(u.uMirror, g.wet ? 1 : 0); gl.uniform1f(u.uShow, g.show);
        if (g.wet) { if (coast !== g.coast) { coast = g.coast; water = around(g); gl.bindTexture(gl.TEXTURE_2D, shores); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 256, 5, 0, gl.RED, gl.FLOAT, coast); } gl.uniform2fv(u.uLake, g.lakes); gl.uniform1fv(u.uFar, water.far); gl.uniform2f(u.uBanks, ...water.banks); }
        gl.uniform1i(u.uCoast, 3); bind(3, shores);
        gl.uniform3f(u.uLand, ...g.land); gl.uniform3f(u.uWater, ...g.water); gl.uniform3f(u.uShore, ...g.shore);
        if (g.wet) {      // the water marks its place, and the towers upside down are drawn only there
          gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.ALWAYS, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.uniform1f(u.uMask, 1); gl.colorMask(false, false, false, false);
          for (const [a, b, c, d] of water.boxes) { gl.uniform4f(u.uBox, a, b ?? box[1], c, d ?? box[3]); quad(); }
          gl.colorMask(true, true, true, true);
          gl.stencilFunc(gl.EQUAL, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.enable(gl.DEPTH_TEST); towers(-1);
          gl.disable(gl.STENCIL_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST);
          on(P.ground); light(u); gl.uniform1i(u.uCoast, 3); bind(3, shores);
        }
        gl.uniform1f(u.uMask, 0); gl.uniform4f(u.uBox, ...box);
        quad();
        for (const q of (scene.tiles && scene.tiles(state, tint)) || []) { u = on(P.tile); gl.uniform2f(u.uCell, q.level, q.cell); gl.uniform4f(u.uInk, ...q.ink); M.tiles.draw(); }
        lines(M.roads, { faint: g.show });
      }
      lines(M.under);
      gl.enable(gl.DEPTH_TEST);
      towers(1);
      gl.depthMask(false);
      if (M.walls.n) { on(P.wall); M.walls.draw(); }
      for (const q of (scene.webs && scene.webs(state, tint)) || []) lines(M[q.web], { bias: 0.0006, faint: q.o, grow: q.grow });
      // Behind a tower, a line is still there, but faint.
      gl.depthFunc(gl.GREATER); lines(M.lines, { bias: 0.0012, faint: 0.3 }); gl.depthFunc(gl.LEQUAL); lines(M.lines, { bias: 0.0012 });
      const sheet = scene.sheet && scene.sheet(state, tint);
      if (sheet && sheet.ink[3] > 0.003) { u = on(P.sheet); gl.uniform4f(u.uBox, ...sheet.box); gl.uniform1f(u.uAt, sheet.at); gl.uniform4f(u.uInk, ...sheet.ink); quad(); }
      gl.disable(gl.DEPTH_TEST);
      if (M.dots.n) { u = on(P.dot); gl.uniform1f(u.uBias, 0); gl.uniform1f(u.uThin, scene.thin == null ? 0.6 : scene.thin); M.dots.draw(); }
      gl.depthMask(true);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, S.many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, S.scene.f);
      gl.blitFramebuffer(0, 0, pw, ph, 0, 0, pw, ph, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_STENCIL_ATTACHMENT]);
      // 4. bloom
      gl.disable(gl.BLEND);
      if (tint.dark) {
        let from = S.scene;
        S.chain.forEach((q, i) => { u = use(P.down, q.f, q.pw, q.ph); source(u, from); gl.uniform1f(u.uKnee, i ? 0 : 0.75); full(); from = q; });
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = S.chain.length - 1; i > 0; i--) { const a = S.chain[i], b = S.chain[i - 1]; u = use(P.up, b.f, b.pw, b.ph); source(u, a); gl.uniform1f(u.uGain, 0.92); full(); }
        gl.disable(gl.BLEND);
      }
      // 5. the output
      u = use(P.last, null, canvas.width, canvas.height);
      const glow = S.chain[0]; bind(1, glow.t); gl.uniform1i(u.uBloom, 1); gl.uniform2f(u.uGlowPart, glow.pw / glow.w, glow.ph / glow.h); source(u, S.scene); gl.uniform1f(u.uGlow, tint.dark ? 0.2 : 0);
      const rim = min(scene.rim || 26, 0.04 * size.w) * size.dpr; gl.uniform4f(u.uRim, rim, rim * 0.7, 0, 0); gl.uniform3f(u.uCard, ...tint.L.card);
      full();
      if (M.text.n) {
        u = use(P.text, null, canvas.width, canvas.height);
        bind(0, words); gl.uniform1i(u.uSheet, 0);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); M.text.draw(); gl.disable(gl.BLEND);
      }
    }
    return {
      gl, render, free, forget, view: () => view, fine(v) { fine = v; },
      resize(m) { const again = !size || size.dpr !== m.dpr || size.unit !== m.unit; size = m; if (again) forget(); },
      paint(m) { tint = colours(m); },
    };
  }

  // The colours of the page (from 0 to 1, as on the screen) and the same ones in linear light (L).
  const colours = (m) => ({ ...m, dark: m.dark ? 1 : 0, ramp: new Float32Array(m.ramp.flatMap((q) => lin(q))), L: Object.fromEntries(["cur", "fwd", "back", "jump", "ok", "bad", "fast", "fg", "mute", "card", "edge"].map((k) => [k, lin(m[k])])), sky: m.dark ? [0.5, 0.62, 0.95] : [0.78, 0.8, 0.84], key: m.dark ? [0.62, 0.7, 0.95] : [0.34, 0.33, 0.31] });
  // A colour for a value from 0 to 1.
  const tone = (t, v) => { const u = clamp(v) * 4, i = min(3, floor(u)); return [0, 1, 2].map((q) => mix(t.ramp[3 * i + q], t.ramp[3 * i + 3 + q], u - i)); };

  /* ================================================================ the same scenes without WebGL 2 */
  /* It paints the lists from the back to the front. There are no shadows, no glow and no mirror, but everything that has a meaning is there. */
  function painter(canvas) {
    const g = canvas.getContext("2d"), list = (n) => ({ list: new List(n), n: 0, send() { this.n = this.list.n; }, each(f) { for (let i = 0; i < this.n; i++) f(this.list.a, i * n); } });
    if (!g) throw new Error("no 2D context");
    const M = { tiles: list(5), web1: list(18), web2: list(18), web3: list(18), roads: list(22), under: list(18), lines: list(18), walls: list(18), towers: list(11), sky: list(11), dots: list(15) };
    let size = null, tint = null, view = null, words = [], field = [0, 1, 1, 0];
    const D = { ...brush(M, () => ({ view, size })), text(...q) { words.push(q); } };
    const code = (v) => round(255 * clamp(v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)), css = ([r, y, b], o = 1) => `rgb(${code(r)} ${code(y)} ${code(b)} / ${clamp(o).toFixed(3)})`;
    const trace = (list) => { list.forEach((p, i) => { const [x, y] = view.see(...p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); }, shape = (list, fill) => { g.beginPath(); trace(list); g.closePath(); g.fillStyle = fill; g.fill(); };
    // The same as valued() in the shaders.
    const valued = (v, h) => (field[3] && v >= 0 ? clamp((h - field[0] + 0.012) / 0.016) * (v <= field[1] ? 1 : 0.12) : 0);
    function strokes(m, { faint = 1, grow = 1, values } = {}) {      // lines of the same colour and width are one path
      const all = new Map(), U = size.unit;
      m.each((a, i) => {
        const p = view.see(a[i], a[i + 1], a[i + 2]), q = grow < 1 ? view.see(mix(a[i], a[i + 3], grow), mix(a[i + 1], a[i + 4], grow), mix(a[i + 2], a[i + 5], grow)) : view.see(a[i + 3], a[i + 4], a[i + 5]);
        let c = [0, 1, 2].map((k) => (a[i + 6 + k] + a[i + 10 + k]) / 2), o = ((a[i + 9] + a[i + 13]) / 2) * faint;
        if (values) { const s = (valued(a[i + 18], a[i + 19]) + valued(a[i + 20], a[i + 21])) / 2; if (s > 0) { c = blend(c, tone(tint, round(12 * (a[i + 18] + a[i + 20])) / 24), s); o = mix(o, min(1, o * 2.2), s); } }
        const w = max(0.4, round(4 * a[i + 14] * U * (p[2] + q[2]) * 0.5) / 4), key = `${css(c, o)}|${w}|${a[i + 16] / size.dpr}`;
        if (!all.has(key)) all.set(key, []); all.get(key).push(p, q);
      });
      g.lineCap = "round";
      for (const [key, pts] of all) { const [c, w, dash] = key.split("|"); g.strokeStyle = c; g.lineWidth = +w; g.setLineDash(+dash ? [+dash, +dash] : []); g.beginPath(); for (let i = 0; i < pts.length; i += 2) { g.moveTo(pts[i][0], pts[i][1]); g.lineTo(pts[i + 1][0], pts[i + 1][1]); } g.stroke(); }
      g.setLineDash([]);
    }
    function towers(scene, state) {
      const all = [], { eye } = view, dark = tint.dark, rise = scene.rise ? scene.rise(state) : 0;
      for (const [m, k] of [[M.towers, 1], [M.sky, rise]]) if (k > 0.01) m.each((a, i) => { if (a[i + 3] * k > 0.01 && a[i + 9] > 0.003) all.push([1 / view.see(a[i], 0, a[i + 1])[2], a, i, a[i + 3] * k, m === M.sky ? foot(rise) : 1]); });
      all.sort((p, q) => q[0] - p[0]);
      for (const [, a, i, y, k] of all) {
        const x = a[i], z = a[i + 1], r = a[i + 2] * k, s = valued(a[i + 10], a[i + 3]), c = blend([a[i + 4], a[i + 5], a[i + 6]], tone(tint, max(0, a[i + 10])), s), light = mix(a[i + 7], 0.9, s), top = times(c, dark ? 1.3 + 1.6 * light : 1), side = times(c, dark ? 0.6 + 0.7 * light : 0.82), o = a[i + 9];
        const wall = (x1, z1, x2, z2, k) => shape([[x1, 0, z1], [x2, 0, z2], [x2, y, z2], [x1, y, z1]], css(times(side, k), o));
        if (eye[0] > x + r) wall(x + r, z - r, x + r, z + r, 0.8); else if (eye[0] < x - r) wall(x - r, z - r, x - r, z + r, 0.8);
        if (eye[2] > z + r) wall(x - r, z + r, x + r, z + r, 1); else if (eye[2] < z - r) wall(x - r, z - r, x + r, z - r, 1);
        if (eye[1] > y) shape([[x - r, y, z - r], [x + r, y, z - r], [x + r, y, z + r], [x - r, y, z + r]], css(top, o));
      }
    }
    function map(q) {
      const [w, h] = q.size, a = w / 2 + q.edge, b = h / 2 + q.edge, N = 64;
      shape([[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b]], css(q.land, q.show)); g.lineWidth = 1.2 * size.unit; g.strokeStyle = css(tint.L.edge, 0.7 * q.show); g.stroke();
      if (!q.wet) return;
      const blue = css(q.water, q.show), row = (j) => q.coast[4 * 256 + min(255, floor((256 * j) / N))], at = (j) => (j / N - 0.5) * h;
      for (let i = 0; i < 4; i++) shape(Array.from({ length: N }, (_, j) => { const r = q.coast[i * 256 + (256 * j) / N], t = (2 * PI * j) / N; return [q.lakes[2 * i] + r * cos(t), 0, q.lakes[2 * i + 1] + r * sin(t)]; }), blue);
      shape([...Array.from({ length: N + 1 }, (_, j) => [row(j) - q.river, 0, at(j)]), ...Array.from({ length: N + 1 }, (_, j) => [row(N - j) + q.river, 0, at(N - j)])], blue);
    }
    function write([s, p, { dx = 0, dy = 0, size: px = 12, weight = 500, a = "middle", c = tint.fg, o = 1, back = 0.85, flat = false } = {}]) {
      if (o <= 0.01) return;
      const U = size.unit, [x, y] = flat ? p : view.see(...p), X = x + dx * U, Y = y + (dy + 0.36 * px) * U, ink = (q, k) => `rgb(${q.map((v) => round(255 * v)).join(" ")} / ${k.toFixed(3)})`;
      g.font = `${weight} ${px * U}px "Geist", system-ui, sans-serif`; g.textAlign = a === "middle" ? "center" : a === "end" ? "right" : "left";
      if (back) { g.lineJoin = "round"; g.lineWidth = 5 * U; g.strokeStyle = ink(tint.card, back * o); g.strokeText(s, X, Y); }
      g.fillStyle = ink(c, o); g.fillText(s, X, Y);
    }
    function render(scene, state) {
      if (!size || !tint) return;
      const W = max(2, round(size.w * size.dpr)), H = max(2, round(size.h * size.dpr));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      view = lens(scene.camera(state, size), size.w, size.h); words = [];
      for (const k in M) if (!STATIC.has(k)) M[k].list.n = 0;
      scene.draw(D, state, M, tint, size);
      for (const k in M) if (!STATIC.has(k)) M[k].send();
      field = scene.field ? scene.field(state, tint) : [0, 1, 1, 0];
      g.setTransform(size.dpr, 0, 0, size.dpr, 0, 0); g.fillStyle = css(tint.L.card); g.fillRect(0, 0, size.w, size.h);
      const q = scene.ground(state, tint);
      if (q.show > 0.004) {
        map(q);
        for (const { level, cell, ink } of (scene.tiles && scene.tiles(state, tint)) || []) { g.beginPath(); M.tiles.each((a, i) => { if (i % 15 === 0 && a[i + 2 + level] === cell) trace([[a[i], 0, a[i + 1]], [a[i + 5], 0, a[i + 6]], [a[i + 10], 0, a[i + 11]]]); }); g.fillStyle = css(ink, ink[3]); g.fill(); }
        strokes(M.roads, { faint: q.show, values: field[3] });
      }
      strokes(M.under); towers(scene, state);
      for (const w of (scene.webs && scene.webs(state, tint)) || []) if (w.o > 0.01 && w.grow > 0.01) strokes(M[w.web], { faint: w.o, grow: w.grow });
      M.walls.each((a, i) => {
        const p = [a[i], a[i + 1], a[i + 2]], r = [a[i + 3], a[i + 4], a[i + 5]], t0 = view.see(p[0], (p[1] + r[1]) / 2, p[2]), t1 = view.see(p[0], 0, p[2]), c = [a[i + 6], a[i + 7], a[i + 8]], fill = g.createLinearGradient(0, t0[1], 0, t1[1]);
        fill.addColorStop(0, css(c, a[i + 9])); fill.addColorStop(1, css(c, 0.12 * a[i + 9])); shape([p, r, [r[0], a[i + 15], r[2]], [p[0], a[i + 14], p[2]]], fill);
      });
      const sheet = scene.sheet && scene.sheet(state, tint);
      if (sheet && sheet.ink[3] > 0.003) { const [a, b, c, d] = sheet.box, y = sheet.at; shape([[a, y, b], [c, y, b], [c, y, d], [a, y, d]], css(sheet.ink, sheet.ink[3])); g.strokeStyle = css(sheet.ink, min(1, 3 * sheet.ink[3])); g.lineWidth = 1.2 * size.unit; g.stroke(); }
      strokes(M.lines);
      const thin = scene.thin == null ? 0.6 : scene.thin;
      M.dots.each((a, i) => {
        const kind = a[i + 12], [x, y, k] = view.see(a[i], a[i + 1], a[i + 2]), r = a[i + 3] * size.unit * mix(1, k, thin); if (kind > 1.5) return;
        const c = css([a[i + 4], a[i + 5], a[i + 6]], a[i + 7]), w = a[i + 13] * size.unit; g.beginPath(); g.arc(x, y, max(0.3, kind > 0.5 ? r - w / 2 : r), 0, 2 * PI);
        if (kind > 0.5) { g.strokeStyle = c; g.lineWidth = w; g.stroke(); } else { g.fillStyle = c; g.fill(); }
      });
      words.forEach(write);
    }
    return { render, free() {}, forget() {}, view: () => view, fine() {}, resize(m) { size = m; }, paint(m) { tint = colours(m); } };
  }

  /* ================================================================ the cells of a road network */
  class Heap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    get top() { return this.a.length ? floor(this.a[0] / 65536) : Infinity; }
    push(d, v) { const a = this.a, key = d * 65536 + v; let i = a.length; a.push(key); while (i > 0) { const p = (i - 1) >> 1; if (a[p] <= key) break; a[i] = a[p]; i = p; } a[i] = key; }
    pop() { const a = this.a, top = a[0], last = a.pop(), n = a.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && a[c + 1] < a[c]) c++; if (a[c] >= last) break; a[i] = a[c]; i = c; } a[i] = last; } return [floor(top / 65536), top % 65536]; }
  }
  /* Multi-level Dijkstra, as in the chapter: partition, customise, query. The city is cut into halves six times. After two cuts there are the
     4 cells of level 3, after four cuts the 16 cells of level 2, and after six cuts the 64 cells of level 1. id[v] is the cell of v on
     level 1, and without its last two bits it's the cell on the next level. */
  class Regions {
    constructor(c, g) {
      const n = c.n, m = c.roads.length / 3, rev = Array.from({ length: n }, () => []), out = Array.from({ length: n }, () => []);
      this.c = c; this.id = new Uint8Array(n); this.near = Array.from({ length: n }, () => []); this.out = out; this.into = rev;
      for (let e = 0; e < m; e++) { const a = c.roads[3 * e], b = c.roads[3 * e + 1]; this.near[a].push([b, e, 1]); this.near[b].push([a, e, -1]); }
      for (let v = 0; v < n; v++) for (let e = g.offset[v]; e < g.offset[v + 1]; e++) { const arc = { from: v, to: g.target[e], w: g.weight[e], free: g.weight[e] }; out[v].push(arc); rev[arc.to].push(arc); }
      this.work = { side: new Uint8Array(n), via: new Int32Array(n), flow: new Int8Array(m) };
      this.web = [null, new Map(), new Map(), new Map()]; this.back = [null, new Map(), new Map(), new Map()];      // the distances from and to the other boundary nodes of the cell
    }
    of(L, v) { return this.id[v] >> (2 * L - 2); }
    /* Inertial flow. We sort the nodes along a line. The first quarter of them is the source and the last quarter is the sink, and a maximum
       flow finds the smallest number of roads between the two. There are 8 lines to choose from. */
    halve(nodes) {
      const { x, z, roads } = this.c, { side, via, flow } = this.work, n = nodes.length, few = max(1, n >> 2);
      let best = null;
      for (let k = 0; k < 8; k++) {
        const dx = cos((k * PI) / 8), dz = sin((k * PI) / 8), line = nodes.slice().sort((a, b) => (x[a] - x[b]) * dx + (z[a] - z[b]) * dz);
        side.fill(0); flow.fill(0); line.forEach((v, i) => { side[v] = i < few ? 2 : i >= n - few ? 3 : 1; });
        for (let much = 0; ; ) {
          const todo = line.slice(0, few); let end = -1;
          via.fill(-2); for (const v of todo) via[v] = -1;
          for (let i = 0; i < todo.length && end < 0; i++) for (const [w, e, dir] of this.near[todo[i]]) if (side[w] && via[w] === -2 && flow[e] * dir < 1) { via[w] = 2 * e + (dir > 0 ? 1 : 0); if (side[w] === 3) { end = w; break; } todo.push(w); }
          if (end < 0) { best = { much, half: new Set(todo) }; break; }      // the nodes that the source still reaches are one half
          if (++much >= (best ? best.much : Infinity)) break;
          for (let v = end; via[v] !== -1; ) { const e = via[v] >> 1, on = via[v] & 1; flow[e] += on ? 1 : -1; v = roads[3 * e + (on ? 0 : 1)]; }
        }
      }
      return [nodes.filter((v) => best.half.has(v)), nodes.filter((v) => !best.half.has(v))];
    }
    *partition() {
      let cells = [Array.from({ length: this.c.n }, (_, v) => v)];
      for (let d = 0; d < 6; d++) { const next = []; for (const q of cells) { next.push(...this.halve(q)); yield; } cells = next; }
      cells.forEach((q, i) => { for (const v of q) this.id[v] = i; });
      // gate[v]: the highest level on which v is a boundary node, so one of its roads leads to another cell. 0 if there's no such level.
      const { roads, n } = this.c, gate = (this.gate = new Uint8Array(n));
      this.cut = [0, 0, 0, 0]; this.first = 0;
      for (let i = 0; i < roads.length; i += 3) { const a = roads[i], b = roads[i + 1], top = this.apart(a, b); for (let L = 1; L <= top; L++) this.cut[L]++; if (this.id[a] >> 5 !== this.id[b] >> 5) this.first++; gate[a] = max(gate[a], top); gate[b] = max(gate[b], top); }
      this.border = [null, ...[1, 2, 3].map((L) => { const list = Array.from({ length: 4 ** (4 - L) }, () => []); gate.forEach((q, v) => { if (q >= L) list[this.of(L, v)].push(v); }); return list; })];
    }
    // The highest level on which two nodes are in different cells.
    apart(a, b) { return this.of(3, a) !== this.of(3, b) ? 3 : this.of(2, a) !== this.of(2, b) ? 2 : this.of(1, a) !== this.of(1, b) ? 1 : 0; }
    /* The distances between the boundary nodes of one cell, on ways inside the cell. A cell of level 1 uses its roads. A larger cell uses the
       distances in the smaller cells inside it, and the roads between them. */
    customise(L, cell) {
      const list = this.border[L][cell];
      for (const v of list) this.back[L].set(v, []);
      for (const s of list) {
        const dist = new Map([[s, 0]]), heap = new Heap(), done = new Set(), go = (v, d) => { if (!(dist.get(v) <= d)) { dist.set(v, d); heap.push(d, v); } };
        heap.push(0, s);
        while (heap.size) {
          const [d, v] = heap.pop();
          if (done.has(v)) continue;
          done.add(v);
          if (L > 1) for (const [w, q] of this.web[L - 1].get(v)) go(w, d + q);
          for (const a of this.out[v]) if (this.of(L, a.to) === cell && (L === 1 || this.of(L - 1, a.to) !== this.of(L - 1, v))) go(a.to, d + a.w);
        }
        this.web[L].set(s, list.filter((v) => v !== s && dist.has(v)).map((v) => [v, dist.get(v)]));
      }
      for (const s of list) for (const [v, d] of this.web[L].get(s)) this.back[L].get(v).push([s, d]);
    }
    *all() { for (let L = 1; L <= 3; L++) for (let q = 0; q < this.border[L].length; q++) { this.customise(L, q); yield; } }
    // The level of a node in a query: the largest cell around it that has neither s nor t in it.
    level(v, s, t) { for (let L = 3; L; L--) { const q = this.of(L, v); if (q !== this.of(L, s) && q !== this.of(L, t)) return L; } return 0; }
    // Bidirectional Dijkstra. Near s and t it uses the roads. In any other cell, it jumps from one boundary node to another one.
    query(s, t) {
      const dist = [new Map([[s, 0]]), new Map([[t, 0]])], from = [new Map(), new Map()], heap = [new Heap(), new Heap()], done = [new Set(), new Set()], order = [], graph = [this.out, this.into], jump = [this.web, this.back];
      let mu = Infinity, top = -1;
      heap[0].push(0, s); heap[1].push(0, t);
      for (let dir = 0; heap[0].top + heap[1].top < mu; dir ^= 1) {
        const [d, v] = heap[dir].pop();
        if (done[dir].has(v)) continue;
        done[dir].add(v);
        const L = this.level(v, s, t), other = dist[1 - dir].get(v), go = (w, q, k) => { if (!(dist[dir].get(w) <= q)) { dist[dir].set(w, q); from[dir].set(w, [v, k]); heap[dir].push(q, w); } };
        order.push({ v, dir, L, from: from[dir].has(v) ? from[dir].get(v)[0] : -1 });
        if (d + other < mu) { mu = d + other; top = v; }
        if (L) for (const [w, q] of jump[dir][L].get(v)) go(w, d + q, L);
        for (const a of graph[dir][v]) { const w = dir ? a.from : a.to; if (!L || this.of(L, w) !== this.of(L, v)) go(w, d + a.w, 0); }
      }
      // The hops of the route: [from, to, level of the cell, or 0 for a road].
      const hops = [];
      for (let v = top; from[0].has(v); ) { const [u, k] = from[0].get(v); hops.unshift([u, v, k, 0]); v = u; }
      for (let v = top; from[1].has(v); ) { const [w, k] = from[1].get(v); hops.push([v, w, k, 1]); v = w; }
      return { order, length: mu, top, hops, roads: hops.flatMap(([a, b, k]) => (k ? this.inside(k, a, b) : [[a, b]])) };
    }
    // The roads from a to b inside a cell of level L.
    inside(L, a, b) {
      const cell = this.of(L, a), dist = new Map([[a, 0]]), from = new Map(), heap = new Heap(); heap.push(0, a);
      while (heap.size) { const [d, v] = heap.pop(); if (v === b) break; if (d > dist.get(v)) continue; for (const q of this.out[v]) if (this.of(L, q.to) === cell && !(dist.get(q.to) <= d + q.w)) { dist.set(q.to, d + q.w); from.set(q.to, v); heap.push(d + q.w, q.to); } }
      const way = []; for (let v = b; v !== a; v = from.get(v)) way.unshift([from.get(v), v]);
      return way;
    }
    // Dijkstra's algorithm on the roads, for comparison: [length, number of settled nodes].
    plain(s, t) { const dist = new Map([[s, 0]]), heap = new Heap(), done = new Set(); heap.push(0, s); while (heap.size) { const [d, v] = heap.pop(); if (done.has(v)) continue; done.add(v); if (v === t) return [d, done.size]; for (const a of this.out[v]) if (!(dist.get(a.to) <= d + a.w)) { dist.set(a.to, d + a.w); heap.push(d + a.w, a.to); } } return [Infinity, done.size]; }
    // Other travel times for some roads [a, b]. It gives back the cells whose distances have to be computed again: [level, cell].
    traffic(jams, times) {
      const old = new Set(), slow = new Set(jams.map(([a, b]) => `${min(a, b)}-${max(a, b)}`));
      for (const list of this.out) for (const a of list) { const w = slow.has(`${min(a.from, a.to)}-${max(a.from, a.to)}`) ? a.free * times : a.free; if (w === a.w) continue; a.w = w; for (let L = this.apart(a.from, a.to) + 1; L <= 3; L++) old.add(8 ** 3 * L + this.of(L, a.from)); }
      const cells = [...old].sort((p, q) => p - q).map((q) => [q >> 9, q & 511]);
      for (const [L, q] of cells) this.customise(L, q);
      return cells;
    }
  }
  /* The ground of each node: all places that are closer to it than to another node (its Voronoi cell). A corner [x, z, v] begins a side, and
     behind this side is the ground of v, or the edge of the map (-1). */
  function plots(c) {
    const W = c.W / 2 + c.edge + 5, H = c.H / 2 + c.edge + 5, step = 14, nx = ceil((2 * W) / step), nz = ceil((2 * H) / step), grid = Array.from({ length: nx * nz }, () => []), box = (x, w, n) => clamp(floor((x + w) / step), 0, n - 1);
    for (let v = 0; v < c.n; v++) grid[box(c.z[v], H, nz) * nx + box(c.x[v], W, nx)].push(v);
    return Array.from({ length: c.n }, (_, a) => {
      const X = c.x[a], Z = c.z[a], gx = box(X, W, nx), gz = box(Z, H, nz);
      let P = [[-W, -H, -1], [W, -H, -1], [W, H, -1], [-W, H, -1]];
      for (let r = 0; r < nx && (r - 1) * step < 2 * max(...P.map(([x, z]) => hypot(x - X, z - Z))); r++)
        for (let j = max(0, gz - r); j <= min(nz - 1, gz + r); j++) for (let i = max(0, gx - r); i <= min(nx - 1, gx + r); i++) if (max(abs(i - gx), abs(j - gz)) === r) for (const b of grid[j * nx + i]) {
          if (b === a) continue;
          const dx = c.x[b] - X, dz = c.z[b] - Z, half = (dx * (c.x[b] + X) + dz * (c.z[b] + Z)) / 2, off = P.map(([x, z]) => x * dx + z * dz - half);
          if (off.every((q) => q <= 0)) continue;
          const Q = [];
          P.forEach(([x, z, v], k) => { const m = (k + 1) % P.length, [x2, z2] = P[m], f = off[k] / (off[k] - off[m]), cross = [x + (x2 - x) * f, z + (z2 - z) * f]; if (off[k] <= 0) { Q.push([x, z, v]); if (off[m] > 0) Q.push([...cross, b]); } else if (off[m] <= 0) Q.push([...cross, v]); });
          P = Q;
        }
      return P;
    });
  }

  /* ================================================================ scenes */
  // The colours of the map in both themes: land, water, and what the coast adds to it. Then colour, opacity and width of the three kinds of roads.
  const land = (t) => (t.dark ? { land: [0.0068, 0.0118, 0.029], water: [0.0035, 0.015, 0.05], shore: [0.02, 0.066, 0.18] } : { land: [0.9, 0.915, 0.94], water: [0.67, 0.79, 0.93], shore: [-0.14, -0.1, -0.05] });
  const STREET = [[[[0.36, 0.44, 0.58], 0.28, 0.75], [[0.3, 0.38, 0.52], 0.55, 1.4], [[0.88, 0.5, 0.02], 0.8, 2.4]], [[[0.1, 0.17, 0.34], 0.2, 0.7], [[0.16, 0.27, 0.52], 0.46, 1.3], [[0.95, 0.6, 0.12], 0.55, 2.2]]];
  // The streets lie on the ground, and they never change.
  function streets(D, M, c, dark, value, grey = !!value) {
    M.roads.list.n = 0;
    for (let i = 0; i < c.roads.length; i += 3) {
      const u = c.roads[i], v = c.roads[i + 1], kind = c.roads[i + 2], [ink, o, w] = STREET[dark][kind];
      D.line(M.roads, [c.x[u], 0, c.z[u]], [c.x[v], 0, c.z[v]], grey && kind === 2 ? STREET[dark][1][0] : ink, { o, w: w * (c.wide || 1), data: value ? [value[u], c.h[u], value[v], c.h[v]] : [-1, 0, -1, 0] });      // if the colours are travel times, a motorway isn't yellow
    }
    M.roads.send();
  }

  // The towers of a city, with the height 1 for the top. A tower gets brighter with its height, and a node that isn't among the most important ones
  // has none. They stay on the GPU, and rise() of a scene is their real height.
  function skyline(D, M, c, dark, { but, value, least = 0.12 } = {}) {
    const low = dark ? [0.016, 0.03, 0.075] : [0.87, 0.89, 0.92], high = dark ? [0.1, 0.2, 0.52] : [0.62, 0.7, 0.84];
    M.sky.list.n = 0;
    for (let v = 0; v < c.n; v++) { const h = c.h[v]; if (h > least && !(but && but.has(v))) D.tower(c.x[v], c.z[v], c.foot * (0.36 + 0.95 * h), h, blend(low, high, h * sqrt(h)), dark ? 0.9 * h : 0, 0.6 * h * h, 1, M.sky, value ? value[v] : -1); }
    M.sky.send();
  }

  /* The route of a query. Its nodes stand on towers, and a line goes over their tops. First the route lies on the map. Then it's
     pulled straight like a wire, and we see it from the side: travel time to the right, importance upwards. Each step pulls the
     line tight over its lowest valley, either to a shortcut or to the way of a witness.
       city    { W, H, n, x, z, h, roads, lakes, … }, all places are already those of the world, and h is from 0 to 1
       nodes   { id, x, z, h, at, name, born, dies, near: [u, w] }   `at` is the travel time from the start
       paths   the nodes of the route after 0, 1, 2, … steps         kinds   "a-b" → "jump" or "ok", if it isn't a road
       steps   { u, x, w, to: [u, …, w], text, len }                 total   the length of the route
       marks   [height, text, pixels above it] for the scale on the left              ticks   [travel time, text] for the one below
       small   true for the small map, whose nodes have numbers      weights [a, b, w] of its roads
     The state: k steps are done, side 0 … 1, the part x0 … x1 of the route that we see and the height y1 at the top of the picture,
     names 0 … 1 for the letters u, x and w, and two 0 … 1 for the colours of the two searches. */
  class Valleys {
    constructor(data) {
      Object.assign(this, data);
      this.peak = max(...this.nodes.map((q) => q.h));
      this.first = { k: 0, side: 0, x0: 0, x1: 1, y1: this.peak, names: 0, two: 0 };
      this.steady = ["k"];
      const p = this.paths[0].map((v) => this.nodes[v]), turn = [], long = [];
      for (let i = 0, last = 0; i + 1 < p.length; i++) { const dx = p[i + 1].x - p[i].x, dz = p[i + 1].z - p[i].z; let a = Math.atan2(dz, dx); while (a - last > PI) a -= 2 * PI; while (a - last < -PI) a += 2 * PI; turn.push(a); last = a; long.push(hypot(dx, dz)); }
      const mean = (key) => p.reduce((s, q) => s + q[key], 0) / p.length;
      this.wire = { turn, long, x: mean("x"), z: mean("z"), at: mean("at") / this.total - 0.5 };
      this.onRoute = new Set(this.nodes.map((q) => q.id));
      const end = this.paths[this.paths.length - 1]; this.top = end.reduce((a, v) => (this.nodes[v].h > this.nodes[a].h ? v : a), end[0]);
    }
    // Where do the nodes stand when the wire is straightened by `a` (0: on the map, 1: straight)?
    places(a) {
      if (this.bent === a) return this.at;
      const { nodes, wide, total, wire } = this, p = this.paths[0], at = nodes.map((q) => [q.x, q.z]);
      if (a > 0) {
        const q = [[0, 0]]; let x = 0, z = 0;
        wire.turn.forEach((t, i) => { const l = mix(wire.long[i], ((nodes[p[i + 1]].at - nodes[p[i]].at) / total) * wide, a); x += l * cos(t * (1 - a)); z += l * sin(t * (1 - a)); q.push([x, z]); });
        const dx = mix(wire.x, wire.at * wide, a) - q.reduce((s, v) => s + v[0], 0) / q.length, dz = mix(wire.z, 0, a) - q.reduce((s, v) => s + v[1], 0) / q.length;
        p.forEach((v, i) => { at[v] = [q[i][0] + dx, q[i][1] + dz]; });
        // A node of a witness moves with the two nodes that it's between.
        nodes.forEach((n, v) => { if (!n.near) return; const [u, w] = n.near, A = nodes[u], B = nodes[w], f = (n.at - A.at) / (B.at - A.at); at[v] = [mix(at[u][0], at[w][0], f) + (1 - a) * (n.x - mix(A.x, B.x, f)), mix(at[u][1], at[w][1], f) + (1 - a) * (n.z - mix(A.z, B.z, f))]; });
      }
      this.bent = a;
      return (this.at = at);
    }
    // Seen from the side, the picture has room for texts at its borders: the route and the highest tower fit between them.
    camera(s, size) {
      const a = soft(s.side), U = size.unit, thin = size.w < 520, M = (this.room = { left: (thin ? (this.small ? 46 : 74) : 74) * U, right: (thin ? 22 : 34) * U, top: 30 * U, bottom: 38 * U }), map = outlook(this, s, size), W = size.w, H = size.h;
      const half = ((this.wide / 2) * (s.x1 - s.x0) * W) / (W - M.left - M.right), unit = W / 2 / half, near = map.half;
      this.tall = mix(map.tall, (H - M.top - M.bottom) / unit / s.y1, a);
      const side = { x: ((s.x0 + s.x1) / 2 - 0.5) * this.wide, y: (H / 2 - M.bottom) / unit, z: 0, yaw: s.yaw || 0, pitch: clamp(0.045 + (s.pitch || 0), 0.02, 1.45), half, far: 12 * half, dx: (M.left - M.right) / W }, cam = {};
      for (const q of ["x", "y", "z", "yaw", "pitch"]) cam[q] = mix(map[q], side[q], a);
      cam.half = exp(mix(Math.log(near), Math.log(side.half), a)); cam.far = exp(mix(Math.log(map.far), Math.log(side.far), a)); cam.dx = side.dx * a;
      return cam;
    }
    ground(s, t) { const c = this.city; return { size: [c.W, c.H], edge: c.edge, show: 1 - soft(part(s.side, 0.3, 0.9)), wet: !!c.lakes, lakes: c.lakes, coast: c.coast, river: c.river, ...land(t) }; }
    rise(s) { return this.tall * (1 - soft(part(s.side, 0.02, 0.75))); }
    pick(view, at, s) { return s.side < 0.1 ? nodeAt(view, this.city, this.tall, at) : -1; }
    // The height of the lowest valley, as far as it has been bridged.
    level(k) { const j = min(floor(k), this.steps.length), h = (i) => (i < 0 ? 0 : this.nodes[this.steps[i].x].h); return j < this.steps.length ? mix(h(j - 1), h(j), io(part(k - j, 0, 0.35))) : h(j - 1); }
    draw(D, s, M, t) {
      const c = this.city, { nodes, steps, tall, small } = this, a = soft(s.side), L = t.L, dark = t.dark, at = this.places(a), k = s.k, j = min(floor(k), steps.length), step = steps[j], move = k - j;
      if (this.inked !== dark) { this.inked = dark; streets(D, M, c, dark); skyline(D, M, c, dark, { but: this.onRoute, least: small ? 0.004 : 0.12 }); }
      const spot = (v) => [at[v][0], nodes[v].h * tall, at[v][1]], INK = { road: L.fwd, jump: L.jump, ok: L.ok };
      // The towers of the route. When a valley has a bridge, its tower gets dark.
      const foot = mix(c.foot * (small ? 1 : 1.15), this.foot * (s.x1 - s.x0) ** 0.55, a), rest = dark ? [0.03, 0.05, 0.115] : [0.76, 0.79, 0.85], alive = (n) => (n.born == null ? 1 : soft(part(k, n.born + 0.5, n.born + 0.95))), used = (n) => (n.dies == null ? 1 : 1 - soft(part(k, n.dies + 0.4, n.dies + 0.85)));
      nodes.forEach((n, v) => { const here = alive(n), on = here * used(n); if (here > 0.01) D.tower(at[v][0], at[v][1], foot, max(small ? 0.7 : 0.4, n.h * tall) * here, blend(rest, n.born == null ? L.fwd : L.ok, on * (dark ? 0.55 : 0.6)), dark ? 0.75 * on : 0, on); });
      // The line over the tops, with a wall below it. In the end, it has the colours of the two searches.
      const route = this.paths[j], open = step && move > 0.35, turnAt = route.indexOf(this.top), rope = (p, q, ink) => { D.wall(p, q, ink, { o: dark ? 0.42 : 0.26 }); D.line(M.lines, p, q, ink, { w: this.rope, light: dark ? 2.3 : 1.01 }); };
      for (let i = 0; i + 1 < route.length; i++) { const u = route[i], v = route[i + 1]; if (!open || (u !== step.x && v !== step.x)) rope(spot(u), spot(v), blend(INK[this.kinds[`${u}-${v}`] || "road"], i < turnAt ? L.fwd : L.back, step ? 0 : s.two)); }
      if (open) {
        // u, x, w is pulled tight, until it's the new edge or the way of the witness.
        const grow = io(part(move, 0.35, 1)), old = [step.u, step.x, step.w], time = (v) => nodes[v].at, cuts = [...new Set([...old, ...step.to].map(time))].sort((p, q) => p - q);
        const over = (list, T) => { let i = 0; while (i + 2 < list.length && time(list[i + 1]) <= T) i++; const p = spot(list[i]), q = spot(list[i + 1]), f = clamp((T - time(list[i])) / (time(list[i + 1]) - time(list[i]))); return [p.map((v, z) => mix(v, q[z], f)), INK[this.kinds[`${list[i]}-${list[i + 1]}`] || "road"]]; };
        const dots = cuts.map((T) => { const p = over(old, T)[0], q = over(step.to, T)[0]; return p.map((v, z) => mix(v, q[z], grow)); });
        for (let i = 0; i + 1 < cuts.length; i++) { const T = (cuts[i] + cuts[i + 1]) / 2; rope(dots[i], dots[i + 1], blend(over(old, T)[1], over(step.to, T)[1], soft(grow * 1.8))); }
      }
      this.words(D, s, t, { spot, a, j, step, move, route, open });
    }
    sheet(s, t) { const W = (this.wide * 1.03) / 2, H = 26 * (s.x1 - s.x0); return { box: [-W, -H, W, H], at: this.level(s.k) * this.tall, ink: [...times(t.L.cur, t.dark ? 1 : 1), (t.dark ? 0.24 : 0.16) * part(s.k, 0, 0.3) * soft(part(s.side, 0.55, 1))] }; }
    words(D, s, t, { spot, a, j, step, move, route, open }) {
      const { nodes, tall, room, wide, small } = this, k = s.k, o = soft(part(a, 0.75, 1)), { w: W, unit: U } = D.size(), X = (T) => D.see([(T / this.total - 0.5) * wide, 0, 0])[0], Y = (h) => D.see([0, h * tall, 0])[1], inside = (x) => soft(part(x, room.left - 14, room.left)) * soft(part(W - x, 4, 14));
      if (o > 0.01) {
        for (const [h, text, above = 0] of this.marks) { const y = Y(h) - above * U; if (y > 12 * U) D.text(text, [room.left - 16 * U, y], { flat: true, a: "end", size: 12, c: t.mute, o: o * part(s.x1 - s.x0, 0.7, 1) }); }
        for (const [T, text, strong] of this.ticks) { const x = X(T); if (x > room.left - 20 * U && x < W - 6 * U) D.text(text, [x, Y(0)], { flat: true, dy: small ? 25 : 22, size: 11.5, weight: strong ? 650 : 500, c: strong ? t.fg : t.mute, o }); }
        const now = this.steps[step && move > 0 ? j : j - 1];
        if (now && now.text && s.names < 0.99) D.text(now.text, [W - room.right + 6 * U, Y(this.level(k))], { flat: true, dy: -11, a: "end", size: 11.5, weight: 600, c: t.cur, o: o * (1 - s.names) });
      }
      if (small) {
        // The weights: on the map those of the roads, and along the line those of its edges.
        if (o < 0.99) for (const [u, v, w] of this.weights) { const c = this.city; D.text(w, [(c.x[u] + c.x[v]) / 2, 0, (c.z[u] + c.z[v]) / 2], { size: 11, c: t.mute, o: 1 - soft(a * 2.5) }); }
        for (let i = 0; i + 1 < route.length; i++) { const u = route[i], v = route[i + 1], kind = this.kinds[`${u}-${v}`]; if (open && (u === step.x || v === step.x)) continue; const p = spot(u), q = spot(v); D.text(nodes[v].at - nodes[u].at, p.map((x, z) => (x + q[z]) / 2), { dy: -13, dx: q[1] > p[1] ? -7 : 7, size: 12, weight: 600, c: kind ? t[kind] : t.fg, o }); }
        if (open) { const p = spot(step.u), q = spot(step.w), g = part(move, 0.75, 1); D.text(nodes[step.w].at - nodes[step.u].at, p.map((x, z) => (x + q[z]) / 2), { dy: -13, dx: q[1] > p[1] ? -7 : 7, size: 12, weight: 600, c: t[step.kind], o: o * g }); }
        nodes.forEach((n, v) => { const p = spot(v), on = n.dies == null || k < n.dies + 0.6; D.dot(p, 10.5, on ? t.L.fwd : t.dark ? [0.03, 0.045, 0.09] : [0.55, 0.6, 0.69], { edge: t.L.card, edgeO: 0 }); D.text(n.name, p, { size: 11.5, weight: 650, c: on || !t.dark ? t.on : t.mute, back: 0 }); });
      } else for (const [v, name, ink] of [[this.paths[0][0], "s", t.L.fwd], [this.paths[0][this.paths[0].length - 1], "t", t.L.back]]) { const p = spot(v); if (o > 0.5 && !(inside(D.see(p)[0]) > 0.5)) continue; D.dot(p, 9.5, ink); D.text(name, p, { size: 12.5, weight: 700, c: t.on, back: 0 }); }
      if (step && s.names > 0.01) for (const [v, name] of [[step.u, "u"], [step.x, "x"], [step.w, "w"]]) { const dy = name === "x" ? 20 : -20; D.text(name, spot(v), { dy, size: 15, weight: 650, o: s.names * o }); if (!small) D.text(nodes[v].rank, spot(v), { dy: dy + (name === "x" ? 16 : -16), size: 11.5, c: t.mute, o: s.names * o }); }
    }
  }
  // The node that the reader means: the one whose tower ends near this place of the picture, or else the nearest one on the ground.
  function nodeAt(view, c, tall, [px, py]) {
    let best = -1, least = 13;
    for (let v = 0; v < c.n; v++) if (c.h[v] > 0.12) { const [x, y] = view.see(c.x[v], c.h[v] * tall, c.z[v]), d = hypot(x - px, y - py); if (d < least) { least = d; best = v; } }
    const q = best < 0 && view.floor(px, py);
    if (!q || abs(q[0]) > c.W / 2 + 12 || abs(q[1]) > c.H / 2 + 12) return best;
    least = Infinity;
    for (let v = 0; v < c.n; v++) { const d = hypot(c.x[v] - q[0], c.z[v] - q[1]); if (d < least) { least = d; best = v; } }
    return best;
  }

  // The place of the camera. On a narrow screen, a map can have another one, and higher towers.
  const aim = (scene, size) => {
    scene.maps = scene.maps || scene.map;
    const map = size.w < 520 && scene.maps.thin ? { ...scene.maps, ...scene.maps.thin } : scene.maps;
    if (map.tall !== scene.map.tall) scene.inked = null;
    return (scene.map = map);
  };
  // The camera goes back as far as it has to, so that the whole map stays in the picture, and with `lid` also a plane that lies at the height `tall`.
  const fit = (cam, c, tall, size, lid) => {
    const view = lens(cam, size.w, size.h), W = size.w / 2, H = size.h / 2; let most = 1;
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const X = a * (c.W / 2 + c.edge), Z = b * (c.H / 2 + c.edge), [x, y] = view.see(X, 0, Z), top = view.see(X, tall, Z); most = max(most, abs(x - W) / (W - 5), (y - H) / (H - 7), (H - top[1]) / (H - 3), lid ? abs(top[0] - W) / (W - 5) : 0); }
    return { ...cam, half: cam.half * most };
  };
  // The place of the camera when the reader has turned the picture.
  const outlook = (scene, s, size) => { const map = aim(scene, size); return fit({ ...map, yaw: map.yaw + (s.yaw || 0), pitch: clamp(map.pitch + (s.pitch || 0), 0.12, 1.5) }, scene.city, (scene.lid ? 1 : 0.7) * map.tall, size, scene.lid); };
  const plain = (c, t) => ({ size: [c.W, c.H], edge: c.edge, show: 1, wet: !!c.lakes, lakes: c.lakes, coast: c.coast, river: c.river, ...land(t) });

  /* A search that only goes up, from the top of one tower to the top of the next one.
       nodes   { v, born, kind, text }      kind: "ok" (the shortest distance), "late" (a detour), "stop" (stalled)
       edges   { a, b, born, kind }         kind: "ok", "late", or "down" for an edge that shows the detour
     The state: k nodes are settled. */
  class Climb {
    constructor(data) { Object.assign(this, data); this.first = { k: 0 }; this.steady = ["k"]; this.mine = new Set(this.nodes.map((q) => q.v)); }
    camera(s, size) { return outlook(this, s, size); }
    ground(s, t) { return plain(this.city, t); }
    rise() { return this.map.tall; }
    pick(view, at) { return nodeAt(view, this.city, this.map.tall, at); }
    draw(D, s, M, t) {
      const c = this.city, { small, map } = this, dark = t.dark, L = t.L, k = s.k, tall = map.tall, top = (v) => [c.x[v], c.h[v] * tall, c.z[v]], INK = { ok: L.fwd, late: L.bad, stop: L.bad, down: L.ok }, glow = dark ? 2.3 : 1.01;
      if (this.inked !== dark) { this.inked = dark; streets(D, M, c, dark, null, this.grey); skyline(D, M, c, dark, { least: small ? 0.004 : 0.12 }); }
      if (small && this.weights) for (const [u, v, w] of this.weights) D.text(w, [(c.x[u] + c.x[v]) / 2, 0, (c.z[u] + c.z[v]) / 2], { size: 11, c: t.mute });
      const slow = small ? 0.8 : 5;
      for (const e of this.edges) {
        const g = io(part(k, e.born, e.born + slow)); if (g <= 0) continue;
        const p = top(e.a), q = top(e.b), ink = INK[e.kind], to = p.map((v, i) => mix(v, q[i], g));
        D.line(M.lines, p, to, ink, { w: small ? 4 : e.kind === "down" ? 1.6 : 2.3, light: glow, dash: e.kind === "down" && small ? 5 * D.size().dpr : 0 });
        if (small && e.kind !== "down") D.wall(p, to, ink, { o: dark ? 0.2 : 0.12 });
      }
      for (const n of this.nodes) {
        const g = soft(part(k, n.born, n.born + (small ? 0.5 : 3))); if (g <= 0) continue;
        const h = c.h[n.v], ink = INK[n.kind];
        D.tower(c.x[n.v], c.z[n.v], c.foot * (small ? 1.12 : 0.5 + 0.95 * h), max(0.6, h * tall) + 0.4, blend(dark ? [0.03, 0.06, 0.15] : [0.8, 0.83, 0.88], ink, g * (dark ? 0.6 : 0.7)), dark ? 0.8 * g : 0, g);
        if (!small && n.kind === "stop") { D.dot(top(n.v), 4.2, ink, { o: g }); D.dot(top(n.v), 4.2, L.card, { o: g, kind: 1, w: 1.3 }); }
      }
      if (small) for (let v = 0; v < c.n; v++) {
        const n = this.nodes.find((q) => q.v === v), on = n && k > n.born + 0.1, p = top(v);
        D.dot(p, 10.5, on ? INK[n.kind] : dark ? [0.045, 0.065, 0.13] : [0.5, 0.56, 0.66]); D.text(this.names[v], p, { size: 12.5, weight: 650, c: on || !dark ? t.on : t.fg, back: 0 });
        const d = this.reach && this.reach.filter((q) => q.v === v && k >= q.born + 0.5).pop(); if (d) D.text(d.text, p, { dy: -21, size: 13, weight: 650, c: d.kind === "late" ? t.bad : t.fwd, o: soft(part(k, d.born + 0.5, d.born + 0.8)) });
      } else if (this.s >= 0) { const p = top(this.s); D.dot(p, 9.5, L.fwd); D.text("s", p, { size: 12.5, weight: 700, c: t.on, back: 0 }); }
    }
  }

  /* One sweep from the most important node to the least important one. A plane sinks through the city, and a node has its final distance
     as soon as the plane has passed the top of its tower.
       value   the travel time of each node as a number from 0 to 1        parent  the node above it that gave it this time, or -1
       edges   { a, b, born } of the upward search                        order   the nodes from the highest to the lowest
     The state: `up` nodes of the upward search are settled, the plane is at the height `at`, `flat` 0 … 1 turns the city into a map that
     we see from above, and only values up to `limit` have a colour. */
  class Sweep {
    constructor(data) { Object.assign(this, data); this.first = { up: 0, at: 1.04, flat: 0, limit: 1.01 }; this.steady = ["up", "at"]; this.lid = true; }
    camera(s, size) {
      const a = soft(s.flat), c = outlook(this, s, size), top = fit({ x: 0, y: 0, z: 0, yaw: s.yaw || 0, pitch: clamp(1.38 + (s.pitch || 0), 0.3, 1.5), half: 330, far: 2200 }, this.city, 0, size);
      return Object.fromEntries(Object.entries(top).map(([q, v]) => [q, mix(c[q], v, a)]));
    }
    ground(s, t) { return plain(this.city, t); }
    rise(s) { return this.map.tall * (1 - soft(s.flat)); }
    pick(view, at, s) { return nodeAt(view, this.city, this.rise(s), at); }
    field(s, t) { return [s.at, s.limit, t.dark ? mix(1.15, 1.75, soft(s.flat)) : 1, 1]; }
    draw(D, s, M, t) {
      const c = this.city, dark = t.dark, L = t.L, tall = this.rise(s), top = (v) => [c.x[v], c.h[v] * tall, c.z[v]], fade = 1 - soft(part(s.flat, 0, 0.5));
      if (this.inked !== dark) { this.inked = dark; streets(D, M, c, dark, this.value); skyline(D, M, c, dark, { value: this.value }); }
      // The upward search. Its edges fade as soon as the plane has passed them.
      for (const e of this.edges) { const g = io(part(s.up, e.born, e.born + 5)), o = fade * (1 - soft(part(c.h[e.a] - s.at, -0.02, 0.1)) * 0.86); if (g > 0 && o > 0.01) { const p = top(e.a), q = top(e.b); D.line(M.lines, p, p.map((v, i) => mix(v, q[i], g)), L.fwd, { w: 2.2, light: dark ? 2.2 : 1.01, o }); } }
      // Where the distances of the nodes at the plane come from: from above.
      const wake = 0.05, n = c.n, from = max(0, ceil(n ** (1 - min(1, s.at + wake)) - 1)), to = min(n, floor(n ** (1 - clamp(s.at))));
      if (s.at < 1 && fade > 0.01) for (let i = from; i < to; i++) {
        const v = this.order[i], u = this.parent[v]; if (u < 0) continue;
        const age = (c.h[v] - s.at) / wake, o = fade * clamp(1 - age) * min(1, 260 / (to - from + 1)); if (o < 0.02) continue;
        const ink = tone(t, this.value[v]); D.line(M.lines, top(u), top(v), ink, { w: 1.8, light: dark ? 2 : 1.01, o });
      }
      const p = top(this.s); D.dot([p[0], p[1] + 2, p[2]], 9.5, L.fwd); D.text("s", [p[0], p[1] + 2, p[2]], { size: 12.5, weight: 700, c: t.on, back: 0 });
    }
    sheet(s, t) { const W = this.city.W / 2 + 6, H = this.city.H / 2 + 6; return { box: [-W, -H, W, H], at: clamp(s.at) * this.rise(s), ink: [...times(t.L.cur, 1), (t.dark ? 0.2 : 0.16) * part(1.03 - s.at, 0, 0.03) * part(s.at, 0, 0.02) * (1 - s.flat)] }; }
  }
  /* The cells of multi-level Dijkstra. Each border between two cells is a wall, and it's as high as the largest cells that it separates. A boundary
     node has a tower of the same height. A query goes over small cells near s and t, and over larger and higher ones far away from them.
       city, graph    the map, and its arcs with the travel times          s, t      the ends of the route
     The state: cut 0 … 3 (the walls of the 4, 16 and 64 cells have risen), w1, w2 and w3 0 … 1 (the distances inside the cells of a level), web (how
     strong we see them), k settled nodes, way 0 … 1 for the route, road 0 … 1 for its real streets, and jam 0 … 1 for the cells that are computed again. */
  const HIGH = [0, 0.24, 0.56, 1];
  class Cells {
    constructor(data, post, go) {
      Object.assign(this, data);
      this.first = { cut: 0, w1: 0, w2: 0, w3: 0, web: 1, k: 0, way: 0, road: 0, jam: 0 };
      this.steady = ["k", "way"];
      this.lamp = 0.35;      // the shadows of so many towers would cover the map
      this.R = new Regions(this.city, this.graph); this.post = post; this.go = go; this.ready = false; this.again = []; this.jams = this.jams || [];
      this.work = this.prepare();
      if (go) this.step();
    }
    *prepare() {
      const { R, city: c } = this;
      yield* R.partition();
      const P = plots(c);
      this.borders = []; this.ground_ = P;
      P.forEach((side, a) => side.forEach(([x, z, b], i) => { if (b < a) return; const L = R.apart(a, b); if (L) { const [x2, z2] = side[(i + 1) % side.length]; this.borders.push([x, z, x2, z2, L, R.id[a] >> 5 !== R.id[b] >> 5]); } }));
      yield;
      yield* R.all();
      if (this.jams.length) this.again = R.traffic(this.jams, 10);
      this.ask();
      this.ready = true; this.inked = null;
    }
    step() { const end = performance.now() + 12; let q; do q = this.work.next(); while (!q.done && performance.now() < end); if (q.done) this.tell(); else setTimeout(() => this.step(), 0); }
    now() { while (!this.work.next().done); }      // for the printer
    // The query, and for each point of its route the place on the ground and the place on the way over the cells.
    ask() {
      const { R, s, t, city: c } = this, q = (this.run = R.query(s, t)), at = (v) => [c.x[v], c.z[v]], lv = (v) => R.level(v, s, t);
      this.plain = R.plain(s, t);
      this.line = [];
      for (const [a, b, k, dir] of q.hops) {
        const inner = k ? R.inside(k, a, b) : [[a, b]], long = inner.map(([p, r]) => hypot(c.x[p] - c.x[r], c.z[p] - c.z[r])), all = long.reduce((x, y) => x + y, 0), A = at(a), B = at(b), ha = HIGH[lv(a)], hb = HIGH[lv(b)];
        let f = 0;
        inner.forEach(([p, r], i) => { const g = f + long[i] / all, P = at(p), Q = at(r); this.line.push({ from: [P[0], P[1], mix(A[0], B[0], f), mix(A[1], B[1], f), mix(ha, hb, f)], to: [Q[0], Q[1], mix(A[0], B[0], g), mix(A[1], B[1], g), mix(ha, hb, g)], dir, last: i === inner.length - 1 }); f = g; });
      }
    }
    tell(asked = 0) {
      const { R, run } = this;
      this.post({ type: "cells", asked, jams: this.jams, first: R.first, cut: R.cut.slice(1), border: [1, 2, 3].map((L) => R.gate.reduce((n, q) => n + (q >= L), 0)), pairs: [1, 2, 3].map((L) => [...R.web[L].values()].reduce((n, q) => n + q.length, 0)), length: run.length, settled: run.order.length, plain: this.plain[1], right: this.plain[0] === run.length, hops: run.hops.length, over: run.hops.map((q) => q[2]).filter((L) => L), again: this.again });
      this.go();
    }
    /* A traffic jam on the road with this number, or on a road in the middle of the route. The road is free again if there's already a jam.
       With `none`, all roads are free. */
    told(m) {
      if (m.type !== "jam" || !this.ready) return;
      const { R, run, city: c } = this, has = (a, b) => this.jams.findIndex(([p, q]) => (p === a && q === b) || (p === b && q === a));
      let asked = 1;
      if (m.none) { this.jams = []; asked = -1; }
      else {
        const road = m.road != null ? [c.roads[3 * m.road], c.roads[3 * m.road + 1]] : run.roads.map((q, i) => [q, abs(i - run.roads.length / 2)]).filter(([[a, b]]) => !R.apart(a, b) && has(a, b) < 0).sort((p, q) => p[1] - q[1]).map((q) => q[0])[0], i = road ? has(...road) : -1;
        if (i >= 0) { this.jams = this.jams.filter((_, j) => j !== i); asked = -1; } else if (road) this.jams = [...this.jams, road];
      }
      this.again = R.traffic(this.jams, 10); this.ask(); this.tell(asked);
    }
    pick(view, at) {      // the road next to a place on the map, where the route and the wide roads are easier to hit
      const q = view.floor(...at), c = this.city, way = new Set(this.run ? this.run.roads.flatMap(([a, b]) => [`${a}-${b}`, `${b}-${a}`]) : []); let best = -1, least = 9;
      if (q) for (let i = 0; i < c.roads.length; i += 3) { const a = c.roads[i], b = c.roads[i + 1], dx = c.x[b] - c.x[a], dz = c.z[b] - c.z[a], f = clamp(((q[0] - c.x[a]) * dx + (q[1] - c.z[a]) * dz) / (dx * dx + dz * dz || 1)), d = hypot(c.x[a] + f * dx - q[0], c.z[a] + f * dz - q[1]) - 1.5 * c.roads[i + 2] - (way.has(`${a}-${b}`) ? 5 : 0); if (d < least) { least = d; best = i / 3; } }
      return best;
    }
    camera(s, size) { return outlook(this, s, size); }
    ground(s, t) { return plain(this.city, t); }
    webs(s) { return this.ready ? [1, 2, 3].map((L) => ({ web: `web${L}`, grow: io(s[`w${L}`]), o: s.web * (s[`w${L}`] > 0 ? 1 : 0) * (L < 3 ? 1 - 0.9 * s[`w${L + 1}`] : 1) })) : []; }      // the level of now is brighter than the ones before it
    tiles(s, t) { return s.jam > 0.01 ? this.again.map(([L, q]) => ({ level: L - 1, cell: q, ink: [...times(t.L.cur, t.dark ? 0.8 : 1), [0, 0.5, 0.2, 0.1][L] * s.jam] })) : []; }
    // What stays: the streets, the ground of the cells, and the lines between the boundary nodes of each cell.
    net(D, M, t) {
      const { R, city: c, map } = this;
      M.tiles.list.n = 0;
      this.ground_.forEach((p, v) => { for (let i = 1; i + 1 < p.length; i++) for (const q of [p[0], p[i], p[i + 1]]) M.tiles.list.add(q[0], q[1], R.of(1, v), R.of(2, v), R.of(3, v)); });
      M.tiles.send();
      for (const L of [1, 2, 3]) {
        const m = M[`web${L}`], y = HIGH[L] * map.tall; m.list.n = 0;
        R.web[L].forEach((list, a) => { for (const [b] of list) if (a < b || !R.web[L].get(b).some(([q]) => q === a)) D.line(m, [c.x[a], y, c.z[a]], [c.x[b], y, c.z[b]], t.L.jump, { w: [0, 0.8, 0.9, 1.1][L], o: [0, 0.34, 0.22, 0.32][L], light: t.dark ? 1.5 : 1.01 }); });
        m.send();
      }
    }
    draw(D, s, M, t) {
      const c = this.city, { R, run } = this, dark = t.dark, L = t.L, { tall } = this.map, glow = dark ? 2.3 : 1.01;
      if (this.inked !== dark) { this.inked = dark; streets(D, M, c, dark); if (this.ready) this.net(D, M, t); }
      if (!this.ready) return;
      const up = [0, io(part(s.cut, 2, 3)), io(part(s.cut, 1, 2)), io(part(s.cut, 0.5, 1))], river = io(part(s.cut, 0, 0.5)), stone = dark ? [0.13, 0.27, 0.62] : [0.4, 0.5, 0.66], still = 1 - 0.62 * max(part(s.k, 0, 20), s.way);
      for (const [x, z, x2, z2, q, first] of this.borders) {
        const g = first ? river : up[q]; if (g <= 0) continue;
        const y = tall * HIGH[q] * g, a = [x, y, z], b = [x2, y, z2];
        D.wall(a, b, stone, { o: (dark ? 0.34 : 0.3) * still }); D.line(M.lines, a, b, stone, { w: [0, 0.9, 1.3, 1.9][q], light: dark ? 1.9 : 1.01, o: still });
      }
      const low = dark ? [0.03, 0.055, 0.14] : [0.8, 0.83, 0.88], high = dark ? [0.1, 0.2, 0.52] : [0.6, 0.68, 0.83];
      R.gate.forEach((q, v) => { if (!q) return; const g = up[q]; if (g > 0) D.tower(c.x[v], c.z[v], [0, 0.75, 1.05, 1.5][q], tall * HIGH[q] * g, blend(low, high, HIGH[q] * mix(0.4, 1, still)), dark ? 0.8 * HIGH[q] * still : 0, 0.5 * HIGH[q] * still); });
      // While the walls of a level rise, the roads through them are bright.
      for (let i = 0; i < c.roads.length; i += 3) { const a = c.roads[i], b = c.roads[i + 1], q = R.apart(a, b); if (!q) continue; const first = q === 3 && R.id[a] >> 5 !== R.id[b] >> 5, from = first ? 0 : [0, 2, 1, 0.5][q], o = part(s.cut, from, from + 0.3) * (1 - part(s.cut, from + 1, from + 1.4)) * (1 - part(s.w1, 0, 0.4)); if (o > 0.01) D.line(M.lines, [c.x[a], 0.6, c.z[a]], [c.x[b], 0.6, c.z[b]], L.fg, { w: 2.4, light: dark ? 1.6 : 1.01, o }); }
      // The cells that are computed again, and the traffic jam.
      if (s.jam > 0.01) for (const [q, cell] of this.again) { const y = HIGH[q] * tall, g = io(part(s.jam, 0.3, 1)); for (const a of R.border[q][cell]) for (const [b] of R.web[q].get(a)) if (a < b) D.line(M.lines, [c.x[a], y, c.z[a]], [mix(c.x[a], c.x[b], g), y, mix(c.z[a], c.z[b], g)], L.cur, { w: 1, light: dark ? 1.8 : 1.01, o: 0.6 * s.jam }); }
      for (const [a, b] of this.jams) { D.line(M.lines, [c.x[a], 1, c.z[a]], [c.x[b], 1, c.z[b]], L.bad, { w: 7, light: dark ? 2 : 1.01 }); D.text("traffic jam", [(c.x[a] + c.x[b]) / 2, 0, (c.z[a] + c.z[b]) / 2], { dy: -16, size: 12.5, weight: 650, c: t.bad }); }
      // The two searches. They fade when the route is there.
      const INK = [L.fwd, L.back], spot = (v, q) => [c.x[v], max(0.8, HIGH[q] * tall), c.z[v]], pale = 1 - 0.75 * part(s.way, 0, 1);
      for (let i = 0; i < min(run.order.length, ceil(s.k)); i++) {
        const o = run.order[i], g = io(part(s.k, i, i + 6)), p = spot(o.v, o.L), ink = INK[o.dir];
        if (o.from >= 0) { const a = spot(o.from, R.level(o.from, this.s, this.t)); D.line(M.lines, a, a.map((v, j) => mix(v, p[j], g)), ink, { w: 1.7, light: dark ? 1.9 : 1.01, o: pale }); }
        D.dot(p, 2.7, ink, { o: g * pale });
      }
      // The route goes over the cells, and then it sinks to the streets.
      const n = this.line.length, sink = io(s.road), at = (q) => [mix(q[2], q[0], sink), max(1, q[4] * tall) * (1 - sink) + 1.2 * sink, mix(q[3], q[1], sink)];
      if (s.way > 0) this.line.forEach((q, i) => {
        const g = part(s.way * n, i, i + 1); if (g <= 0) return;
        const a = at(q.from), e = at(q.to), b = a.map((v, j) => mix(v, e[j], g)), ink = blend(INK[q.dir], L.ok, sink);
        if (sink < 0.99) D.wall(a, b, ink, { o: (dark ? 0.4 : 0.26) * (1 - sink) });
        D.line(M.lines, a, b, ink, { w: 4, light: glow });
        if (q.last && g >= 1 && sink < 0.6 && b[1] > 2) D.dot(b, 3.4, INK[q.dir], { o: 1 - sink / 0.6 });
      });
      if (s.k > 0 || s.way > 0) for (const [v, name, ink] of [[this.s, "s", L.fwd], [this.t, "t", L.back]]) { const p = [c.x[v], 1, c.z[v]]; D.dot(p, 9.5, ink); D.text(name, p, { size: 12.5, weight: 700, c: t.on, back: 0 }); }
    }
  }
  function sceneOf(name, ...rest) {
    switch (name) {
      case "Valleys": return new Valleys(...rest);
      case "Climb": return new Climb(...rest);
      case "Sweep": return new Sweep(...rest);
      case "Cells": return new Cells(...rest);
      default: return null;
    }
  }

  /* ================================================================ the film */
  // One canvas and its film. It returns a function for the messages of the page. `plain`: without WebGL 2.
  function show(canvas, post, plain) {
    const next = self.requestAnimationFrame ? (f) => self.requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16), kept = {};
    let E = plain ? painter(canvas) : engine(canvas), scene = null, state = null, from = null, to = null, begin = 0, long = 0, visible = false, calm = false, dirty = true, busy = false, gone = 0;
    let turn = [0, 0], want = [0, 0], last = 0;
    const { Pace, Clock } = self.TiraSpectral || {}, pace = Pace && !plain ? new Pace(13) : null, watch = () => (pace ? new Clock(E.gl, (ms, fine, sure) => { if (fine === pace.fine) pace.add(ms, 1, sure); }) : null);
    let clock = watch();
    function move(now) {
      if (!to) return;
      const t = long > 0 ? clamp((now - begin) / long) : 1;
      for (const key in to) state[key] = from[key] + (to[key] - from[key]) * (scene.steady.includes(key) ? t : io(min(1, t * max(1, long / 1700))));      // a camera doesn't need longer than 1.7 seconds
      if (t >= 1) to = null;
    }
    function tick(now) {
      busy = false;
      if (!visible || !scene || gone || !kept.size || !kept.tint) return;
      if (clock && clock.behind) { go(); return; }
      const moving = to || abs(want[0] - turn[0]) + abs(want[1] - turn[1]) > 0.0005, dt = now - last, gap = last ? dt : 0, timed = clock && moving;
      if (clock) clock.ask();
      last = moving ? now : 0;
      move(now);
      const k = calm ? 1 : 1 - exp(-min(100, max(0, dt)) / 70); turn = turn.map((v, i) => v + (want[i] - v) * k);
      // On a slow chip, the pictures of a motion have fewer pixels. Its last picture always has all of them.
      const fine = timed ? pace.fine : 1;
      E.fine(fine);
      if (timed) clock.begin(fine);
      E.render(scene, { ...state, yaw: turn[0], pitch: turn[1] });
      if (timed) clock.end(gap);
      if (dirty) { dirty = false; post({ type: "drawn" }); }
      if (moving) go();
    }
    const go = () => { if (!busy) { busy = true; next(tick); } };
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); gone = setTimeout(() => post({ type: "error", message: "the context is lost" }), 4000); });
    canvas.addEventListener("webglcontextrestored", () => { clearTimeout(gone); gone = 0; E = engine(canvas); if (clock) clock.stop(); clock = watch(); E.resize(kept.size); E.paint(kept.tint); if (scene) scene.inked = null; go(); });
    return (m) => {
      if (m.type === "size") { kept.size = m; E.resize(m); if (pace) pace.forget(); }
      else if (m.type === "tint") { kept.tint = m; E.paint(m); }
      else if (m.type === "fonts") E.forget();
      else if (m.type === "calm") calm = m.on;
      else if (m.type === "visible") { visible = m.on; last = 0; if (!visible) { E.free(); if (to) { Object.assign(state, to); to = null; } } }
      else if (m.type === "scene") { const fresh = sceneOf(m.name, m.data, post, go); if (!fresh) return; scene = fresh; state = { ...scene.first, ...m.state }; to = null; if (!m.keep) turn = want = [0, 0]; }
      else if (m.type === "go") { from = { ...state }; to = { ...m.to }; begin = performance.now(); long = calm ? 0 : m.ms; last = 0; }
      else if (m.type === "turn") want = [clamp(want[0] + m.by[0], -1.3, 1.3), clamp(want[1] + m.by[1], -0.5, 0.9)];
      else if (m.type === "home") want = [0, 0];
      else if (m.type === "pick") { const v = scene && scene.pick && E.view() ? scene.pick(E.view(), m.at, state, kept.size) : -1; if (v >= 0) post({ type: "picked", v }); return; }
      else if (scene && scene.told) scene.told(m);
      else return;
      dirty = true;
      go();
    };
  }

  // One moment of a scene for the printer, drawn at once in the page. All figures share one renderer for this.
  let press = null;
  function paper(canvas, size, tint, name, data, state) {
    const fresh = () => document.createElement("canvas"), scene = sceneOf(name, data);
    if (!press) { let c = fresh(), E; try { E = engine(c); } catch { c = fresh(); E = painter(c); } press = { c, E }; }
    const { c, E } = press;
    if (scene.now) scene.now();      // what is usually computed step by step
    E.resize(size); E.paint(tint); E.forget(); E.render(scene, { ...scene.first, ...state });
    canvas.width = c.width; canvas.height = c.height; canvas.getContext("2d").drawImage(c, 0, 0);
    E.free();
  }

  if (typeof document !== "undefined") { window.TiraHierarchy = { show, paper }; return; }
  const post = (m) => self.postMessage(m);
  let handle = null;
  self.onmessage = ({ data: m }) => {
    try {
      if (m.type === "init") {
        handle = show(m.canvas, post, m.plain);
        if (self.FontFace && m.font) new FontFace("Geist", `url(${m.font})`, { weight: "100 900" }).load().then((f) => { self.fonts.add(f); if (handle) handle({ type: "fonts" }); }, () => {});
      } else if (handle) handle(m);
    } catch (e) { handle = null; post({ type: "error", message: String((e && e.message) || e) }); }
  };
})();
