/* 3D Carved Stone Labyrinth WebGL 2 Worker for Chapter 8 (maze) and Chapter 15 (maze-tree).
   Renders GPU-instanced chiseled stone walls with spring height transitions (walls sink into
   the floor as Kruskal/DFS carves doors, or toggle on click), directional PCF soft shadows,
   real-time dynamic colored bounce lighting from luminous corridor waves onto adjacent walls,
   glowing crystal Start/End beacons, volumetric path ribbon, and Kawase HDR bloom. */
"use strict";

(() => {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const PI = Math.PI;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  function matMul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  function perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov * 0.5), nf = 1 / (near - far), o = new Float32Array(16);
    o[0] = f / aspect; o[5] = f; o[10] = (far + near) * nf; o[11] = -1; o[14] = 2 * far * near * nf;
    return o;
  }
  function ortho(l, r, b, t, n, f) {
    const o = new Float32Array(16);
    o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
    o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
    return o;
  }
  function lookAt(eye, target, up) {
    const f = norm(sub(target, eye)), s = norm(cross(f, up)), u = cross(s, f);
    return new Float32Array([
      s[0], u[0], -f[0], 0,
      s[1], u[1], -f[1], 0,
      s[2], u[2], -f[2], 0,
      -dot(s, eye), -dot(u, eye), dot(f, eye), 1,
    ]);
  }
  function invert4(m) {
    const o = new Float32Array(16);
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (Math.abs(det) < 1e-12) return o;
    det = 1 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  }

  /* --------------------------------------------------------------- geometry */
  // Beveled carved stone block [-0.5..0.5] × [0..1] × [-0.5..0.5]
  function buildBlock() {
    const b = 0.08, o = 0.5, in_ = 0.5 - b, y1 = 1 - b, bn = 0.70710678;
    const verts = [], tris = [];
    const quad = (p0, p1, p2, p3, n) => {
      const k = verts.length / 6;
      for (const p of [p0, p1, p2, p3]) verts.push(p[0], p[1], p[2], n[0], n[1], n[2]);
      tris.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    quad([-in_, 1, -in_], [-in_, 1, in_], [in_, 1, in_], [in_, 1, -in_], [0, 1, 0]);
    quad([-in_, 1, in_], [-o, y1, o], [o, y1, o], [in_, 1, in_], [0, bn, bn]);
    quad([in_, 1, -in_], [o, y1, -o], [-o, y1, -o], [-in_, 1, -in_], [0, bn, -bn]);
    quad([in_, 1, in_], [o, y1, o], [o, y1, -o], [in_, 1, -in_], [bn, bn, 0]);
    quad([-in_, 1, -in_], [-o, y1, -o], [-o, y1, o], [-in_, 1, in_], [-bn, bn, 0]);
    quad([-o, y1, o], [-o, 0, o], [o, 0, o], [o, y1, o], [0, 0, 1]);
    quad([o, y1, -o], [o, 0, -o], [-o, 0, -o], [-o, y1, -o], [0, 0, -1]);
    quad([o, y1, o], [o, 0, o], [o, 0, -o], [o, y1, -o], [1, 0, 0]);
    quad([-o, y1, -o], [-o, 0, -o], [-o, 0, o], [-o, y1, o], [-1, 0, 0]);
    return { vtx: new Float32Array(verts), idx: new Uint16Array(tris) };
  }

  // Faceted diamond crystal beacon for Start / End markers
  function buildBeacon() {
    const verts = [], tris = [];
    const tri = (a, b, c) => {
      const n = norm(cross(sub(b, a), sub(c, a))), k = verts.length / 6;
      for (const p of [a, b, c]) verts.push(p[0], p[1], p[2], n[0], n[1], n[2]);
      tris.push(k, k + 1, k + 2);
    };
    const r = 0.42, top = [0, 1.35, 0], bot = [0, 0.12, 0], midY = 0.72;
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * 2 * PI, a1 = ((i + 1) / 6) * 2 * PI;
      const p0 = [r * Math.cos(a0), midY, r * Math.sin(a0)], p1 = [r * Math.cos(a1), midY, r * Math.sin(a1)];
      tri(top, p1, p0);
      tri(bot, p0, p1);
    }
    return { vtx: new Float32Array(verts), idx: new Uint16Array(tris) };
  }

  /* ---------------------------------------------------------------- shaders */
  const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;
  const COMMON_VS = `
float hash21(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(p.x * p.y); }
uniform mat4 uVP;
uniform vec2 uBoardHalf;
`;
  const COMMON = `
float sat(float x) { return clamp(x, 0., 1.); }
float hash21(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(p.x * p.y); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash21(i), hash21(i + vec2(1., 0.)), f.x), mix(hash21(i + vec2(0., 1.)), hash21(i + vec2(1., 1.)), f.x), f.y);
}
uniform sampler2DShadow uShadow;
uniform sampler2D uField; // RGBA8 per grid cell: RGB = corridor liquid color, A = emissive energy
uniform mat4 uVP, uLightVP;
uniform vec3 uSunDir, uSunCol, uSkyCol, uEye, uEdgeCol;
uniform vec2 uGrid, uBoardHalf, uSize; // uGrid = (cols, rows)
uniform float uDark, uTime;

vec2 worldToGridUV(vec2 xz) {
  return (xz + uBoardHalf) / (2. * uBoardHalf);
}
float sampleShadow(vec3 wp, vec3 n) {
  vec4 lp = uLightVP * vec4(wp + n * .018, 1.);
  vec3 sc = lp.xyz / lp.w * .5 + .5;
  if (sc.x < 0. || sc.x > 1. || sc.y < 0. || sc.y > 1. || sc.z > 1.) return 1.;
  float ang = hash21(gl_FragCoord.xy) * 6.2831853, ca = cos(ang), sa = sin(ang);
  mat2 rot = mat2(ca, -sa, sa, ca);
  float sum = 0., rad = 2.1 / 1024.;
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + .5) / 12.), th = float(i) * 2.3999632;
    sum += texture(uShadow, vec3(sc.xy + rot * (vec2(cos(th), sin(th)) * r * rad), sc.z - .0016));
  }
  return sum / 12.;
}
`;

  const SH_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=2) in vec4 aInst; // x, z, h, flash
uniform mat4 uLightVP;
uniform vec2 uCell;
void main() {
  if (aInst.z < .01) { gl_Position = vec4(2., 2., 0., 1.); return; }
  vec3 wp = vec3(aPos.x * uCell.x + aInst.x, aPos.y * aInst.z, aPos.z * uCell.y + aInst.y);
  gl_Position = uLightVP * vec4(wp, 1.);
}`;
  const SH_FS = `${HEAD}void main() {}`;

  // Instanced carved stone wall shader with live colored corridor bounce light & cycle-rejection gold flash
  const WALL_VS = `${HEAD}${COMMON_VS}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aInst; // x, z, h, flash
uniform vec2 uCell;
out vec3 vW, vN, vLoc;
flat out float vFlash, vSeed;
void main() {
  if (aInst.z < .005) { gl_Position = vec4(2., 2., 0., 1.); return; }
  vec3 s = vec3(uCell.x, aInst.z, uCell.y);
  vW = aPos * s + vec3(aInst.x, 0., aInst.y);
  vN = normalize(aNrm / vec3(1., max(aInst.z, .15), 1.));
  vLoc = aPos;
  vFlash = aInst.w;
  vSeed = hash21(aInst.xy * 13.7);
  gl_Position = uVP * vec4(vW, 1.);
}`;
  const WALL_FS = `${HEAD}${COMMON}
in vec3 vW, vN, vLoc;
flat in float vFlash, vSeed;
out vec4 o;
void main() {
  vec3 N = normalize(vN);
  float grain = noise2(vW.xz * 7.5 + vW.y * 5.2 + vSeed * 9.);
  vec3 stone = uDark > .5
    ? mix(vec3(.075, .096, .148), vec3(.135, .165, .235), grain * .7 + .3 * vSeed)
    : mix(vec3(.75, .74, .70), vec3(.86, .84, .80), grain * .65 + .35 * vSeed);
  vec3 L = normalize(uSunDir), V = normalize(uEye - vW), H = normalize(L + V);
  float sh = sampleShadow(vW, N);
  float nl = sat(dot(N, L)), nh = sat(dot(N, H));
  float ao = mix(.56, 1., smoothstep(0., .45, vLoc.y));
  float spec = pow(nh, 36.) * (uDark > .5 ? .24 : .16) * sh;
  float fres = pow(1. - sat(dot(N, V)), 3.2) * (uDark > .5 ? .16 : .08);
  vec3 ambient = stone * mix(uDark > .5 ? vec3(.22, .27, .42) : vec3(.44, .47, .54), uSkyCol, N.y * .5 + .5) * ao;
  vec3 col = ambient + stone * uSunCol * nl * sh * .82 + vec3(spec) + uSkyCol * fres;
  // Dynamic bounce light from glowing liquid in neighboring corridor cells onto wall sides
  vec2 uv = worldToGridUV(vW.xz + N.xz * (uBoardHalf / uGrid * 1.45));
  vec4 bounce = texture(uField, clamp(uv, 0., 1.));
  float sideMask = 1. - abs(N.y) * .72;
  float lowMask = exp(-vLoc.y * 2.2);
  col += bounce.rgb * bounce.a * sideMask * lowMask * (uDark > .5 ? 1.15 : .38);
  // Incandescent gold-white flash when Kruskal inspects a cycle-creating wall that stays standing
  if (vFlash > .01) {
    vec3 fc = uDark > .5 ? vec3(1.8, 1.35, .65) : vec3(1.15, .78, .18);
    col = mix(col, fc * (1.2 + .6 * N.y), vFlash * .88);
  }
  o = vec4(max(col, 0.), 1.);
}`;

  // Labyrinth floor slab + surrounding studio ground
  const FLOOR_VS = `${HEAD}${COMMON_VS}
layout(location=0) in vec2 aQuad;
out vec3 vW;
void main() {
  vW = vec3(aQuad.x * (uBoardHalf.x * 2.6), 0., aQuad.y * (uBoardHalf.y * 2.6));
  gl_Position = uVP * vec4(vW, 1.);
}`;
  const FLOOR_FS = `${HEAD}${COMMON}
in vec3 vW;
out vec4 o;
void main() {
  vec2 q = abs(vW.xz) - uBoardHalf;
  float distOut = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
  vec3 N = vec3(0., 1., 0.);
  float sh = sampleShadow(vW, N);
  vec3 L = normalize(uSunDir), V = normalize(uEye - vW), H = normalize(L + V);
  float nl = sat(dot(N, L)), nh = sat(dot(N, H));
  if (distOut <= .02) {
    vec2 uv = worldToGridUV(vW.xz);
    vec4 fld = texture(uField, clamp(uv, 0., 1.));
    float wet = smoothstep(.04, .35, fld.a);
    float ripple = sin(vW.x * 9. + uTime * 2.2) * cos(vW.z * 9. - uTime * 1.9) * .025 * wet;
    vec3 Nw = normalize(vec3(ripple, 1., ripple * .8));
    float spec = pow(sat(dot(Nw, H)), mix(24., 96., wet)) * mix(.08, .55, wet) * (.35 + .65 * sh);
    vec3 base = uDark > .5 ? vec3(.028, .038, .064) : vec3(.87, .89, .92);
    // Subtle carved stone mortar grid on corridor floor
    vec2 gCell = abs(fract(uv * uGrid) - .5);
    float seam = smoothstep(.45, .5, max(gCell.x, gCell.y)) * .14;
    base *= 1. - seam;
    vec3 lit = base * (uDark > .5 ? .45 + .55 * nl * sh : .68 + .35 * nl * sh);
    vec3 liq = fld.rgb * (uDark > .5 ? (.75 + .95 * fld.a) : (.55 + .45 * fld.a));
    vec3 col = mix(lit, liq * (.65 + .35 * sh), smoothstep(.02, .22, fld.a));
    col += fld.rgb * pow(fld.a, 2.2) * (uDark > .5 ? 1.1 : .25);
    col += vec3(spec);
    o = vec4(max(col, 0.), 1.);
  } else {
    float ao = mix(.35, 1., smoothstep(0., .75, distOut));
    vec3 base = uDark > .5 ? vec3(.018, .025, .045) : vec3(.88, .90, .94);
    vec3 col = base * (uDark > .5 ? .55 + .45 * nl * sh : .80 + .22 * nl * sh) * ao;
    vec2 scr = gl_FragCoord.xy / uSize;
    vec2 rim = min(scr, 1. - scr) * uSize / 42.;
    float inside = smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));
    float rad = 1. - smoothstep(.35, 3.6, distOut);
    col = mix(uEdgeCol, col, inside * rad);
    o = vec4(max(col, 0.), 1.);
  }
}`;

  // Glowing 3D path ribbon & spanning tree filaments
  const RIB_VS = `${HEAD}
layout(location=0) in vec2 aQuad; // x in [0,1], y in [-1,1]
layout(location=1) in vec4 aSeg;  // x0, z0, x1, z1
layout(location=2) in vec4 aStyle;// yHeight, halfW, timeStart, timeEnd
layout(location=3) in vec4 aCol;  // r, g, b, alpha
uniform mat4 uVP;
uniform float uClock;
out vec2 vUV;
flat out vec4 vCol;
flat out float vHeat;
void main() {
  float t0 = aStyle.z, t1 = aStyle.w;
  float grown = t0 < 0. ? 1. : (t1 > t0 ? clamp((uClock - t0) / (t1 - t0), 0., 1.) : step(t0, uClock));
  if (grown <= .002) { gl_Position = vec4(2., 2., 0., 1.); return; }
  vec2 A = aSeg.xy, B = mix(aSeg.xy, aSeg.zw, grown);
  vec2 d = B - A; float len = length(d);
  vec2 dir = len > 1e-4 ? d / len : vec2(1., 0.);
  vec2 perp = vec2(-dir.y, dir.x);
  float hw = aStyle.y;
  vec2 p = mix(A, B, aQuad.x) + dir * (aQuad.x * 2. - 1.) * hw * .45 + perp * (aQuad.y * hw);
  vUV = vec2(aQuad.x, aQuad.y);
  vCol = aCol;
  vHeat = t0 >= 0. ? exp(-max(uClock - t1, 0.) * 3.5) : 0.;
  gl_Position = uVP * vec4(p.x, aStyle.x, p.y, 1.);
}`;
  const RIB_FS = `${HEAD}
uniform float uDark, uTime;
in vec2 vUV;
flat in vec4 vCol;
flat in float vHeat;
out vec4 o;
void main() {
  float edge = 1. - smoothstep(.35, 1., abs(vUV.y));
  float core = exp(-abs(vUV.y) * 3.2);
  float pulse = .88 + .22 * sin(vUV.x * 6. - uTime * 6.);
  vec3 c = mix(vCol.rgb, vec3(1.6), vHeat * .65 + core * .32) * (uDark > .5 ? 1.65 : 1.05) * pulse;
  float a = (edge * .75 + core * .45) * vCol.a;
  if (a < .01) discard;
  o = vec4(c * a, a);
}`;

  // Crystal beacons (Start / End)
  const BCN_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aPosS; // x, y, z, scale
layout(location=3) in vec4 aCol;  // rgb, alpha
uniform mat4 uVP;
uniform float uTime;
out vec3 vN, vW;
flat out vec4 vCol;
void main() {
  float ang = uTime * 1.1;
  float ca = cos(ang), sa = sin(ang);
  vec3 p = vec3(aPos.x * ca - aPos.z * sa, aPos.y + .1 * sin(uTime * 2.6 + aPosS.x), aPos.x * sa + aPos.z * ca);
  vec3 n = vec3(aNrm.x * ca - aNrm.z * sa, aNrm.y, aNrm.x * sa + aNrm.z * ca);
  vW = p * aPosS.w + aPosS.xyz;
  vN = normalize(n);
  vCol = aCol;
  gl_Position = uVP * vec4(vW, 1.);
}`;
  const BCN_FS = `${HEAD}
uniform vec3 uEye;
uniform float uDark;
in vec3 vN, vW;
flat in vec4 vCol;
out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vW), L = normalize(vec3(-.4, .85, .4));
  float ndl = max(dot(N, L), 0.), fres = pow(1. - max(dot(N, V), 0.), 2.2);
  vec3 c = vCol.rgb * (.65 + .75 * ndl) + vec3(.85) * pow(max(dot(N, normalize(L + V)), 0.), 32.) + vCol.rgb * fres * (uDark > .5 ? 1.6 : .6);
  o = vec4(c * (uDark > .5 ? 1.35 : 1.0), vCol.a);
}`;

  const FULL_VS = `${HEAD}out vec2 vUV; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
  const DOWN_FS = `${HEAD}
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uThresh; in vec2 vUV; out vec4 o;
vec3 s(vec2 q) { vec3 c = texture(uTex, clamp(q, uTexel, 1. - uTexel)).rgb; return uThresh > 0. ? c * smoothstep(uThresh, uThresh * 1.8, max(max(c.r, c.g), c.b)) : c; }
void main() { o = vec4((s(vUV) * 4. + s(vUV - uTexel) + s(vUV + uTexel) + s(vUV + vec2(uTexel.x, -uTexel.y)) + s(vUV + vec2(-uTexel.x, uTexel.y))) / 8., 1.); }`;
  const UP_FS = `${HEAD}
uniform sampler2D uTex; uniform vec2 uTexel; in vec2 vUV; out vec4 o;
vec3 s(vec2 q) { return texture(uTex, clamp(q, uTexel, 1. - uTexel)).rgb; }
void main() { vec2 h = uTexel * .5;
  o = vec4((s(vUV + vec2(-h.x * 2., 0.)) + s(vUV + vec2(-h.x, h.y)) * 2. + s(vUV + vec2(0., h.y * 2.)) + s(vUV + h) * 2. + s(vUV + vec2(h.x * 2., 0.)) + s(vUV + vec2(h.x, -h.y)) * 2. + s(vUV + vec2(0., -h.y * 2.)) + s(vUV - h) * 2.) / 12., 1.); }`;
  const OUT_FS = `${HEAD}
uniform sampler2D uTex, uBloom; uniform float uBloomK, uDark; uniform vec2 uSize; in vec2 vUV; out vec4 o;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = texture(uTex, vUV).rgb;
  if (uBloomK > 0.) {
    vec2 rim = min(vUV, 1. - vUV) * uSize / 32.;
    c += texture(uBloom, vUV).rgb * uBloomK * smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));
  }
  c = uDark > .5 ? aces(c * 1.06) : clamp(c / (1. + .22 * max(c - .85, 0.)), 0., 1.);
  c = srgb(c) + (hash(gl_FragCoord.xy) - .5) / 360.;
  o = vec4(clamp(c, 0., 1.), 1.);
}`;

  /* ------------------------------------------------------------------ state */
  let canvas = null, gl = null, progs = null, bufs = null, vaos = null, fbos = null, fieldTex = null;
  let w = 780, h = 420, dpr = 1, dark = true, calm = false, visible = true, drawn = false, hdr = false;
  let edgeCol = [0.04, 0.06, 0.10], rampCols = [[0.16, 0.47, 0.84], [0.38, 0.31, 0.84], [0.75, 0.22, 0.56], [0.92, 0.41, 0.20], [0.88, 0.60, 0.0]];
  let hueCols = [[0.92, 0.41, 0.20], [0.38, 0.31, 0.84], [0.10, 0.68, 0.46], [0.88, 0.60, 0.0], [0.16, 0.47, 0.84], [0.75, 0.22, 0.56]];
  let curCol = [0.22, 0.56, 1.0], okCol = [0.16, 0.80, 0.46];

  let scene = null; // { mode, cols, rows, wallH, wallOpenT, wallFlashT, cellColor, cellWhen, way, treeSegs, beacons }
  let fieldBytes = null, wallInst = null, ribInst = null, ribCount = 0;
  let wallCurH = null;
  let clock = 0, clockFrom = 0, clockTo = 0, clockDur = 0, clockStart = 0;
  let cam = { yaw: 0, pitch: 0.96, dist: 12.2 }, goal = { yaw: 0, pitch: 0.96, dist: 12.2 };
  let lastInvVP = null, raf = 0, lastT = 0, timeSec = 0;
  const stats = { frames: 0, drawCalls: 0, cpu: [], gaps: [], lastTs: 0 };

  function sampleRamp(t) {
    const u = clamp(t, 0, 0.9999) * (rampCols.length - 1), i = Math.floor(u), f = u - i;
    const a = rampCols[i], b = rampCols[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }

  function compile(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh) || "shader error");
      gl.attachShader(p, sh);
      gl.deleteShader(sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) || "link error");
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  function makeTex(W, H, internal, fmt, type, filter, cmp) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, W, H, 0, fmt, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (cmp) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    }
    return t;
  }

  function makeTargets(W, H) {
    if (fbos) for (const f of fbos.all) { if (f.tex) gl.deleteTexture(f.tex); if (f.depth) gl.deleteRenderbuffer(f.depth); if (f.fbo) gl.deleteFramebuffer(f.fbo); }
    const intFmt = hdr ? gl.RGBA16F : gl.RGBA8, type = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const makeRT = (rw, rh, withDepth) => {
      const tex = makeTex(Math.max(1, rw), Math.max(1, rh), intFmt, gl.RGBA, type, gl.LINEAR, false);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      let depth = null;
      if (withDepth) {
        depth = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, Math.max(1, rw), Math.max(1, rh));
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      }
      return { fbo, tex, depth, w: Math.max(1, rw), h: Math.max(1, rh) };
    };
    const shTex = makeTex(1024, 1024, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.LINEAR, true);
    const shFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    const main = makeRT(W, H, true);
    const bloom = [makeRT(W >> 1, H >> 1, false), makeRT(W >> 2, H >> 2, false), makeRT(W >> 3, H >> 3, false), makeRT(W >> 4, H >> 4, false)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    fbos = { w: W, h: H, main, shadow: { fbo: shFbo, tex: shTex, w: 1024, h: 1024 }, bloom, all: [main, { fbo: shFbo, tex: shTex }, ...bloom] };
  }

  function setupGL() {
    gl = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("no WebGL 2 in labyrinth worker");
    hdr = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    if (hdr) {
      const pt = makeTex(4, 4, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR, false), pf = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, pf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pt, 0);
      hdr = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(pf); gl.deleteTexture(pt);
    }
    progs = {
      shadow: compile(SH_VS, SH_FS), wall: compile(WALL_VS, WALL_FS), floor: compile(FLOOR_VS, FLOOR_FS),
      rib: compile(RIB_VS, RIB_FS), beacon: compile(BCN_VS, BCN_FS),
      down: compile(FULL_VS, DOWN_FS), up: compile(FULL_VS, UP_FS), out: compile(FULL_VS, OUT_FS),
    };
    const blk = buildBlock(), bcn = buildBeacon();
    const mk = (d, t = gl.ARRAY_BUFFER, u = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, u); return b; };
    bufs = {
      quad: mk(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])),
      ribQuad: mk(new Float32Array([0, -1, 1, -1, 0, 1, 1, 1])),
      bV: mk(blk.vtx), bI: mk(blk.idx, gl.ELEMENT_ARRAY_BUFFER), bCount: blk.idx.length,
      cV: mk(bcn.vtx), cI: mk(bcn.idx, gl.ELEMENT_ARRAY_BUFFER), cCount: bcn.idx.length,
      wallInst: gl.createBuffer(), ribInst: gl.createBuffer(), bcnInst: gl.createBuffer(),
    };
    vaos = { wall: gl.createVertexArray(), floor: gl.createVertexArray(), rib: gl.createVertexArray(), beacon: gl.createVertexArray(), full: gl.createVertexArray() };

    gl.bindVertexArray(vaos.wall);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.bV);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.bI);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.wallInst);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(2, 1);

    gl.bindVertexArray(vaos.floor);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.quad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(vaos.rib);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.ribQuad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.ribInst);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(1 + i, 1); }

    gl.bindVertexArray(vaos.beacon);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.cV);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.cI);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.bcnInst);
    for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(2 + i); gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(2 + i, 1); }

    gl.bindVertexArray(null);
    fieldTex = makeTex(4, 4, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, false);
    resize();
  }

  function resize() {
    if (!gl || !canvas) return;
    const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; makeTargets(W, H); }
  }

  /* --------------------------------------------------------------- geometry map */
  function boardHalf() {
    if (!scene) return [5.5, 3.2];
    const aspect = scene.cols / Math.max(1, scene.rows);
    const maxW = aspect >= 1 ? 5.6 : 3.5;
    const halfW = maxW, halfD = maxW / aspect;
    return [halfW, halfD];
  }
  function defaultCam() {
    const [hw, hd] = boardHalf();
    const fit = Math.max(hw * 1.48, hd * 2.25);
    return { yaw: 0, pitch: 0.94, dist: clamp(fit * 1.18, 7.6, 15.5) };
  }
  function cellXZ(c, r) {
    const [hw, hd] = boardHalf();
    return [-hw + ((c + 0.5) / scene.cols) * 2 * hw, -hd + ((r + 0.5) / scene.rows) * 2 * hd];
  }

  function rebuildRibbons() {
    if (!scene || !gl) return;
    const [hw, hd] = boardHalf(), cw = (2 * hw) / scene.cols, ch = (2 * hd) / scene.rows, unit = Math.min(cw, ch);
    const arr = [];
    // Optional spanning-tree overlay filaments (maze-tree)
    if (scene.treeSegs && scene.treeSegs.length) {
      const s = scene.treeSegs;
      for (let i = 0; i < s.length; i += 6) {
        const [x0, z0] = cellXZ(s[i], s[i + 1]), [x1, z1] = cellXZ(s[i + 2], s[i + 3]);
        arr.push(x0, z0, x1, z1, unit * 0.52, unit * 0.14, s[i + 4], s[i + 5], dark ? 0.96 : 0.12, dark ? 0.98 : 0.16, dark ? 1.0 : 0.24, 0.85);
      }
    }
    // Glowing shortest/unique path ribbon
    if (scene.way && scene.way.length >= 2) {
      const W = scene.way, n = W.length - 1, tA = scene.wayFrom ?? -1, tB = scene.wayTo ?? -1;
      const col = scene.mode === "carve" ? (dark ? [1.0, 0.96, 0.84] : [0.12, 0.16, 0.26]) : okCol;
      for (let i = 0; i < n; i++) {
        const [x0, z0] = cellXZ(W[i] % scene.cols, Math.floor(W[i] / scene.cols));
        const [x1, z1] = cellXZ(W[i + 1] % scene.cols, Math.floor(W[i + 1] / scene.cols));
        const s0 = tA < 0 ? -1 : tA + ((tB - tA) * i) / n;
        const s1 = tA < 0 ? -1 : tA + ((tB - tA) * (i + 1)) / n;
        arr.push(x0, z0, x1, z1, unit * 0.34, unit * 0.26, s0, s1, col[0], col[1], col[2], 0.98);
      }
    }
    ribInst = new Float32Array(arr);
    ribCount = arr.length / 12;
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.ribInst);
    gl.bufferData(gl.ARRAY_BUFFER, ribInst, gl.DYNAMIC_DRAW);
  }

  function pickCell(px, py) {
    if (!lastInvVP || !scene) return null;
    const nx = (px / w) * 2 - 1, ny = 1 - (py / h) * 2;
    const unp = (z) => {
      const m = lastInvVP;
      const x = m[0] * nx + m[4] * ny + m[8] * z + m[12], y = m[1] * nx + m[5] * ny + m[9] * z + m[13];
      const zz = m[2] * nx + m[6] * ny + m[10] * z + m[14], ww = m[3] * nx + m[7] * ny + m[11] * z + m[15];
      return [x / ww, y / ww, zz / ww];
    };
    const p0 = unp(-1), p1 = unp(1), d = sub(p1, p0);
    if (Math.abs(d[1]) < 1e-5) return null;
    const t = (0.08 - p0[1]) / d[1];
    if (t < 0) return null;
    const hx = p0[0] + d[0] * t, hz = p0[2] + d[2] * t, [hw, hd] = boardHalf();
    if (Math.abs(hx) > hw || Math.abs(hz) > hd) return null;
    const c = clamp(Math.floor(((hx + hw) / (2 * hw)) * scene.cols), 0, scene.cols - 1);
    const r = clamp(Math.floor(((hz + hd) / (2 * hd)) * scene.rows), 0, scene.rows - 1);
    return { c, r, p: r * scene.cols + c };
  }

  function updateFieldAndWalls(dt) {
    if (!scene) return false;
    const { cols, rows } = scene, n = cols * rows;
    const [hw, hd] = boardHalf(), cw = (2 * hw) / cols, ch = (2 * hd) / rows;
    const maxWallH = Math.min(cw, ch) * 1.15;
    if (!fieldBytes || fieldBytes.length !== n * 4) {
      fieldBytes = new Uint8Array(n * 4);
      wallCurH = new Float32Array(n);
      wallInst = new Float32Array(n * 4);
      gl.bindTexture(gl.TEXTURE_2D, fieldTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, fieldBytes);
    }

    let moving = false;
    const gf = calm ? 1 : 1 - Math.exp(-dt * 12);
    for (const k of ["yaw", "pitch", "dist"]) {
      const d = goal[k] - cam[k];
      if (Math.abs(d) > 1e-4) { cam[k] += d * gf; moving = true; } else cam[k] = goal[k];
    }
    if (clockDur > 0 && !calm) {
      const u = clamp((performance.now() - clockStart) / (clockDur * 1000), 0, 1);
      clock = clockFrom + (clockTo - clockFrom) * u;
      if (u < 1) moving = true; else clockDur = 0;
    } else {
      clock = clockTo;
    }

    // Update floor liquid color & energy texture + wall spring heights
    const wallOpenT = scene.wallOpenT;   // -1 = always floor, 1e9 = permanent wall, >=0 = opens at moment T
    const wallFlashT = scene.wallFlashT; // >=0 = flashes gold at moment T
    const events = scene.cellEvents;     // array of [cellIndex, colorIdxOrVal, time] sorted or direct per-cell
    fieldBytes.fill(0);

    if (scene.mode === "search") {
      const when = scene.cellWhen, val = scene.cellVal;
      for (let p = 0; p < n; p++) {
        const t0 = when[p];
        if (t0 < 0 || clock < t0) continue;
        const since = clock - t0;
        const heat = Math.exp(-since * 0.22);
        const c = sampleRamp(val[p]);
        const hot = clamp(0.42 + 0.58 * heat, 0, 1);
        const i = p * 4;
        fieldBytes[i] = Math.min(255, Math.round((c[0] + heat * 0.28) * 255));
        fieldBytes[i + 1] = Math.min(255, Math.round((c[1] + heat * 0.28) * 255));
        fieldBytes[i + 2] = Math.min(255, Math.round((c[2] + heat * 0.28) * 255));
        fieldBytes[i + 3] = Math.round(hot * 255);
      }
    } else if (scene.mode === "carve") {
      // Latest color event for each cell at current clock (events packed as 3 floats per event: [p, colorCode, t])
      const ev = scene.colorEvents, m = ev ? ev.length : 0;
      const isDeep = !!scene.deep;
      for (let i = 0; i < m; i += 3) {
        const t0 = ev[i + 2];
        if (t0 > clock) continue;
        const p = ev[i] | 0, code = ev[i + 1], since = clock - t0;
        const heat = t0 >= 0 ? Math.exp(-since * 0.14) : 0;
        const c = isDeep ? sampleRamp(code) : hueCols[(code | 0) % hueCols.length];
        const o = p * 4;
        fieldBytes[o] = Math.min(255, Math.round((c[0] + heat * 0.25) * 255));
        fieldBytes[o + 1] = Math.min(255, Math.round((c[1] + heat * 0.25) * 255));
        fieldBytes[o + 2] = Math.min(255, Math.round((c[2] + heat * 0.25) * 255));
        fieldBytes[o + 3] = Math.round(clamp(0.45 + 0.55 * heat, 0, 1) * 255);
      }
    }

    gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, fieldBytes);

    // Wall instances
    let wCount = 0;
    const wf = calm ? 1 : 1 - Math.exp(-dt * 14);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p = r * cols + c;
        const ot = wallOpenT[p];
        const wantUp = ot >= 0 && clock < ot;
        const targetH = wantUp ? maxWallH : 0;
        const dh = targetH - wallCurH[p];
        if (Math.abs(dh) > 0.002) { wallCurH[p] += dh * wf; moving = true; } else wallCurH[p] = targetH;
        const curH = wallCurH[p];
        if (curH < 0.004) continue;
        let flash = 0;
        if (wallFlashT) {
          const ft = wallFlashT[p];
          if (ft >= 0 && clock >= ft) {
            const age = clock - ft;
            if (age < 38) { flash = Math.exp(-age / 14); if (clockDur > 0) moving = true; }
          }
        }
        const [wx, wz] = cellXZ(c, r);
        const k = wCount * 4;
        wallInst[k] = wx; wallInst[k + 1] = wz; wallInst[k + 2] = curH; wallInst[k + 3] = flash;
        wCount++;
      }
    }
    scene.wCount = wCount;
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.wallInst);
    gl.bufferData(gl.ARRAY_BUFFER, wallInst.subarray(0, wCount * 4), gl.DYNAMIC_DRAW);
    return moving;
  }

  function renderFrame() {
    if (!gl || !fbos || !scene) return;
    const tStart = performance.now();
    let draws = 0;
    const [hw, hd] = boardHalf(), cw = (2 * hw) / scene.cols, ch = (2 * hd) / scene.rows;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const eye = [cam.dist * sy * cp, cam.dist * sp, cam.dist * cy * cp];
    const vp = matMul(perspective(34 * PI / 180, w / Math.max(1, h), 0.3, 60), lookAt(eye, [0, 0.05, 0.15], [0, 1, 0]));
    lastInvVP = invert4(vp);

    const sunDir = norm(dark ? [-0.45, 0.85, 0.35] : [-0.48, 0.86, 0.42]);
    const sunCol = dark ? [1.75, 1.65, 1.55] : [2.1, 2.02, 1.92];
    const skyCol = dark ? [0.22, 0.34, 0.62] : [0.76, 0.84, 0.96];
    const pad = Math.max(hw, hd) * 1.45;
    const lightVP = matMul(ortho(-pad, pad, -pad, pad, 2.0, 32.0), lookAt([sunDir[0] * 14, sunDir[1] * 14, sunDir[2] * 14], [0, 0, 0], [0, 1, 0]));

    const setU = (u) => {
      if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, vp);
      if (u.uLightVP) gl.uniformMatrix4fv(u.uLightVP, false, lightVP);
      if (u.uSunDir) gl.uniform3fv(u.uSunDir, sunDir);
      if (u.uSunCol) gl.uniform3fv(u.uSunCol, sunCol);
      if (u.uSkyCol) gl.uniform3fv(u.uSkyCol, skyCol);
      if (u.uEye) gl.uniform3fv(u.uEye, eye);
      if (u.uEdgeCol) gl.uniform3fv(u.uEdgeCol, edgeCol);
      if (u.uGrid) gl.uniform2f(u.uGrid, scene.cols, scene.rows);
      if (u.uBoardHalf) gl.uniform2f(u.uBoardHalf, hw, hd);
      if (u.uSize) gl.uniform2f(u.uSize, fbos.main.w, fbos.main.h);
      if (u.uDark) gl.uniform1f(u.uDark, dark ? 1 : 0);
      if (u.uTime) gl.uniform1f(u.uTime, timeSec);
      if (u.uShadow) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbos.shadow.tex); gl.uniform1i(u.uShadow, 0); }
      if (u.uField) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fieldTex); gl.uniform1i(u.uField, 1); }
    };

    /* Pass 1: Shadow map */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.shadow.fbo);
    gl.viewport(0, 0, 1024, 1024);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if (scene.wCount) {
      gl.useProgram(progs.shadow.p);
      gl.uniformMatrix4fv(progs.shadow.u.uLightVP, false, lightVP);
      gl.uniform2f(progs.shadow.u.uCell, cw * 1.02, ch * 1.02);
      gl.bindVertexArray(vaos.wall);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.bCount, gl.UNSIGNED_SHORT, 0, scene.wCount);
      draws++;
    }

    /* Pass 2: Main HDR scene */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.main.fbo);
    gl.viewport(0, 0, fbos.main.w, fbos.main.h);
    gl.clearColor(edgeCol[0], edgeCol[1], edgeCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);

    gl.useProgram(progs.floor.p);
    setU(progs.floor.u);
    gl.bindVertexArray(vaos.floor);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    draws++;

    if (scene.wCount) {
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      gl.useProgram(progs.wall.p);
      setU(progs.wall.u);
      gl.uniform2f(progs.wall.u.uCell, cw * 1.01, ch * 1.01);
      gl.bindVertexArray(vaos.wall);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.bCount, gl.UNSIGNED_SHORT, 0, scene.wCount);
      draws++;
    }

    // Glowing ribbons (spanning tree & shortest path)
    if (ribCount) {
      gl.disable(gl.CULL_FACE);
      gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(progs.rib.p);
      gl.uniformMatrix4fv(progs.rib.u.uVP, false, vp);
      gl.uniform1f(progs.rib.u.uClock, clock);
      gl.uniform1f(progs.rib.u.uDark, dark ? 1 : 0);
      gl.uniform1f(progs.rib.u.uTime, timeSec);
      gl.bindVertexArray(vaos.rib);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ribCount);
      draws++;
      gl.depthMask(true);
    }

    // Start / End diamond crystal beacons
    if (scene.beacons && scene.beacons.length) {
      const bArr = [], unit = Math.min(cw, ch) * 1.35;
      for (const b of scene.beacons) {
        const [bx, bz] = cellXZ(b.p % scene.cols, Math.floor(b.p / scene.cols));
        const col = b.kind === "start" ? curCol : okCol;
        bArr.push(bx, unit * 0.25, bz, unit, col[0], col[1], col[2], 1);
      }
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.disable(gl.BLEND);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.bcnInst);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(bArr), gl.DYNAMIC_DRAW);
      gl.useProgram(progs.beacon.p);
      gl.uniformMatrix4fv(progs.beacon.u.uVP, false, vp);
      gl.uniform3fv(progs.beacon.u.uEye, eye);
      gl.uniform1f(progs.beacon.u.uTime, timeSec);
      gl.uniform1f(progs.beacon.u.uDark, dark ? 1 : 0);
      gl.bindVertexArray(vaos.beacon);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.cCount, gl.UNSIGNED_SHORT, 0, scene.beacons.length);
      draws++;
    }

    /* Pass 3: Kawase HDR bloom */
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(vaos.full);
    const bloomK = dark ? 0.36 : 0.10;
    if (hdr && bloomK > 0) {
      let src = fbos.main;
      gl.useProgram(progs.down.p);
      for (let i = 0; i < fbos.bloom.length; i++) {
        const dst = fbos.bloom[i];
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, dst.w, dst.h);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform1i(progs.down.u.uTex, 0);
        gl.uniform2f(progs.down.u.uTexel, 1 / src.w, 1 / src.h);
        gl.uniform1f(progs.down.u.uThresh, i === 0 ? (dark ? 0.78 : 1.15) : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        draws++;
        src = dst;
      }
      gl.useProgram(progs.up.p);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = fbos.bloom.length - 1; i > 0; i--) {
        const s0 = fbos.bloom[i], dst = fbos.bloom[i - 1];
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, dst.w, dst.h);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s0.tex);
        gl.uniform1i(progs.up.u.uTex, 0);
        gl.uniform2f(progs.up.u.uTexel, 1 / s0.w, 1 / s0.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        draws++;
      }
      gl.disable(gl.BLEND);
    }

    /* Pass 4: Output */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(progs.out.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbos.main.tex); gl.uniform1i(progs.out.u.uTex, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fbos.bloom[0].tex); gl.uniform1i(progs.out.u.uBloom, 1);
    gl.uniform1f(progs.out.u.uBloomK, hdr ? bloomK : 0);
    gl.uniform1f(progs.out.u.uDark, dark ? 1 : 0);
    gl.uniform2f(progs.out.u.uSize, canvas.width, canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;

    const now = performance.now();
    if (stats.lastTs) { stats.gaps.push(now - stats.lastTs); if (stats.gaps.length > 180) stats.gaps.shift(); }
    stats.lastTs = now;
    stats.cpu.push(now - tStart);
    if (stats.cpu.length > 180) stats.cpu.shift();
    stats.frames++; stats.drawCalls = draws;
    if (!drawn) { drawn = true; self.postMessage({ type: "drawn" }); }
  }

  function tick(ts) {
    raf = 0;
    if (!visible || !gl || gl.isContextLost() || !scene) return;
    const dt = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0.016;
    lastT = ts; timeSec += dt;
    const moving = updateFieldAndWalls(dt);
    renderFrame();
    // Keep subtle crystal beacon bob & water ripple alive when visible and not reduced-motion
    if (moving || (!calm && (ribCount > 0 || (scene.beacons && scene.beacons.length)))) raf = requestAnimationFrame(tick);
  }
  function wake() { if (!raf && visible && gl && !gl.isContextLost() && scene) { lastT = 0; raf = requestAnimationFrame(tick); } }

  self.onmessage = ({ data: m }) => {
    try {
      if (m.type === "init") {
        canvas = m.canvas;
        canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
        canvas.addEventListener("webglcontextrestored", () => { setupGL(); if (scene) { rebuildRibbons(); wake(); } });
        setupGL();
      } else if (m.type === "size") {
        w = Math.max(1, m.w); h = Math.max(1, m.h); dpr = Math.min(2, m.dpr || 1);
        resize(); wake();
      } else if (m.type === "tint") {
        dark = !!m.dark;
        if (m.edge) edgeCol = m.edge;
        if (m.ramp) rampCols = m.ramp;
        if (m.hues) hueCols = m.hues;
        if (m.cur) curCol = m.cur;
        if (m.ok) okCol = m.ok;
        rebuildRibbons(); wake();
      } else if (m.type === "calm") {
        calm = !!m.on; wake();
      } else if (m.type === "visible") {
        visible = !!m.on;
        if (visible) wake(); else { cancelAnimationFrame(raf); raf = 0; stats.lastTs = 0; }
      } else if (m.type === "scene") {
        const fresh = !scene || scene.cols !== m.cols || scene.rows !== m.rows || scene.mode !== m.mode;
        scene = { ...m };
        if (fresh) {
          goal = defaultCam(); Object.assign(cam, goal);
          wallCurH = null; fieldBytes = null;
        }
        rebuildRibbons();
        if (m.clock != null) { clock = clockFrom = clockTo = m.clock; clockDur = 0; }
        if (m.snapWalls && wallCurH) wallCurH.fill(0);
        wake();
      } else if (m.type === "clock") {
        clockFrom = clock; clockTo = m.to; clockDur = calm ? 0 : (m.seconds || 0); clockStart = performance.now();
        if (clockDur <= 0) clock = clockTo;
        wake();
      } else if (m.type === "way") {
        if (scene) {
          scene.way = m.way; scene.wayFrom = m.from; scene.wayTo = m.to;
          if (m.beacons) scene.beacons = m.beacons;
          if (m.treeSegs !== undefined) scene.treeSegs = m.treeSegs;
          rebuildRibbons(); wake();
        }
      } else if (m.type === "turn") {
        goal.yaw = clamp(goal.yaw + m.by[0], -1.1, 1.1);
        goal.pitch = clamp(goal.pitch + m.by[1], 0.42, 1.48);
        wake();
      } else if (m.type === "home") {
        goal = defaultCam(); wake();
      } else if (m.type === "pick") {
        const hit = pickCell(m.at[0], m.at[1]);
        if (hit) self.postMessage({ type: "picked", hit, tag: m.tag || "click" });
      } else if (m.type === "stats") {
        if (m.reset) { stats.frames = 0; stats.cpu = []; stats.gaps = []; stats.lastTs = 0; }
        const sorted = [...stats.gaps].sort((a, b) => a - b);
        self.postMessage({
          type: "stats", token: m.token, frames: stats.frames, drawCalls: stats.drawCalls, hdr,
          avgCpu: stats.cpu.length ? stats.cpu.reduce((a, b) => a + b, 0) / stats.cpu.length : 0,
          p50Gap: sorted.length ? sorted[sorted.length >> 1] : 0,
          p95Gap: sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0,
          gaps: stats.gaps.slice(-60),
        });
      }
    } catch (err) {
      self.postMessage({ type: "error", message: String(err && err.message || err) });
    }
  };
})();
