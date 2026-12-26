/* 2027 GPU-Only Marching Tetrahedra Fluid + Spectral Caustics Labyrinth WebGL 2 Worker (Chapters 8 & 15).
   Pure WebGL 2 cutting-edge optical pipeline inside dedicated OffscreenCanvas worker:
   - GPU-ONLY MARCHING TETRAHEDRA ISOSURFACE EXTRACTION: writes animated 3D corridor liquid scalar
     field into a tiled 2D float texture, then extracts the smooth 3D undulating refractive meniscus
     100% inside the vertex shader using watertight 6-tetrahedra Kuhn decomposition (0 CPU meshing!).
   - Light-front / photon-grid Jacobian spectral water caustics (5-band Cauchy water dispersion,
     dFdx/dFdy area concentration into RGBA16F CIE 1931 XYZ buffer) projected on submerged stone
     corridor floors and bouncing up chiseled stone walls.
   - 5-band Cauchy diamond crystal Start/End beacons with internal reflection + TIR.
   - WebGL 2 Transform-Feedback GPGPU bioluminescent curl-noise sparks (768 particles).
   - 3x3 YCoCg temporal variance clipping + Kawase HDR bloom + PCF soft shadows. */
"use strict";

importScripts("./spectral-lib.js?v=2");

(() => {
  const { SPECTRAL_CORE_GLSL, GPU_MARCHING_ISO_GLSL, TEMPORAL_CLIP_FS, createTFParticles, CLEAN_GLSL } = self.TiraSpectral;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const PI = Math.PI;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  // 3D tiled scalar field dimensions for GPU-only Marching Tetrahedra liquid surface
  const FGX = 44, FGY = 4, FGZ = 24, SLICES_PER_ROW = 8; // 352 x 12 float FBO, 43*3*23 = 2,967 cells * 36 = 106,812 verts
  const ISO_VERTS = (FGX - 1) * (FGY - 1) * (FGZ - 1) * 36;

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
    return {
      m: new Float32Array([
        s[0], u[0], -f[0], 0,
        s[1], u[1], -f[1], 0,
        s[2], u[2], -f[2], 0,
        -dot(s, eye), -dot(u, eye), dot(f, eye), 1,
      ]),
      right: s,
      up: u,
    };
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

  function buildBeacon() {
    const verts = [], tris = [];
    const tri = (a, b, c) => {
      const n = norm(cross(sub(b, a), sub(c, a))), k = verts.length / 6;
      for (const p of [a, b, c]) verts.push(p[0], p[1], p[2], n[0], n[1], n[2]);
      tris.push(k, k + 1, k + 2);
    };
    const r = 0.44, top = [0, 1.38, 0], bot = [0, 0.10, 0], midY = 0.72;
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * 2 * PI, a1 = ((i + 1) / 8) * 2 * PI;
      const p0 = [r * Math.cos(a0), midY, r * Math.sin(a0)], p1 = [r * Math.cos(a1), midY, r * Math.sin(a1)];
      tri(top, p1, p0);
      tri(bot, p0, p1);
    }
    return { vtx: new Float32Array(verts), idx: new Uint16Array(tris) };
  }

  // Dense photon-grid mesh for Jacobian water caustics
  function buildGridMesh(nx, nz) {
    const v = new Float32Array((nx + 1) * (nz + 1) * 2);
    const idx = new Uint16Array(nx * nz * 6);
    let p = 0;
    for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) { v[p++] = x / nx; v[p++] = z / nz; }
    let q = 0;
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
      const a = z * (nx + 1) + x, b = a + 1, c = a + nx + 1, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    return { vtx: v, idx };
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
${SPECTRAL_CORE_GLSL}
float sat(float x) { return clamp(x, 0., 1.); }
float hash21(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(p.x * p.y); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash21(i), hash21(i + vec2(1., 0.)), f.x), mix(hash21(i + vec2(0., 1.)), hash21(i + vec2(1., 1.)), f.x), f.y);
}
uniform sampler2DShadow uShadow;
uniform sampler2D uField;
uniform sampler2D uCaustic;
uniform mat4 uVP, uLightVP;
uniform vec3 uSunDir, uSunCol, uSkyCol, uEye, uEdgeCol;
uniform vec2 uGrid, uBoardHalf, uSize;
uniform float uDark, uTime, uFrame;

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
layout(location=2) in vec4 aInst;
uniform mat4 uLightVP;
uniform vec2 uCell;
void main() {
  if (aInst.z < .01) { gl_Position = vec4(2., 2., 0., 1.); return; }
  vec3 wp = vec3(aPos.x * uCell.x + aInst.x, aPos.y * aInst.z, aPos.z * uCell.y + aInst.y);
  gl_Position = uLightVP * vec4(wp, 1.);
}`;
  const SH_FS = `${HEAD}void main() {}`;

  /* ---- Pass A: GPU-Only 3D Scalar Field Generator (tiled 2D texture for Marching Tetrahedra) ---- */
  const FIELD3D_FS = `${HEAD}
uniform sampler2D uField;
uniform vec2 uBoardHalf;
uniform float uTime, uHdr;
in vec2 vUV;
out vec4 o;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  int vx = px.x % ${FGX};
  int sx = px.x / ${FGX};
  int vy = px.y % ${FGY};
  int sy = px.y / ${FGY};
  int vz = sy * ${SLICES_PER_ROW} + sx;
  if (vz >= ${FGZ}) { o = vec4(-1.0, 0.0, 0.0, 1.0); return; }

  vec2 uv = vec2(float(vx) / float(${FGX - 1}), float(vz) / float(${FGZ - 1}));
  vec2 wxz = (uv * 2.0 - 1.0) * uBoardHalf;

  // Smoothly sample corridor fluid field + 4-neighbor metaball blend
  vec2 eps = vec2(0.018, 0.025);
  vec4 f0 = texture(uField, uv);
  vec4 f1 = texture(uField, clamp(uv + vec2(eps.x, 0.0), 0.0, 1.0));
  vec4 f2 = texture(uField, clamp(uv - vec2(eps.x, 0.0), 0.0, 1.0));
  vec4 f3 = texture(uField, clamp(uv + vec2(0.0, eps.y), 0.0, 1.0));
  vec4 f4 = texture(uField, clamp(uv - vec2(0.0, eps.y), 0.0, 1.0));
  float eAvg = (f0.a * 2.0 + f1.a + f2.a + f3.a + f4.a) / 6.0;
  vec3 cAvg = (f0.rgb * f0.a * 2.0 + f1.rgb * f1.a + f2.rgb * f2.a + f3.rgb * f3.a + f4.rgb * f4.a) / max(eAvg * 6.0, 1e-4);

  // Undulating 3D fluid meniscus heightfield driven by algorithm wavefront energy
  float swell = smoothstep(0.04, 0.24, eAvg);
  float crest = 0.095 * exp(-pow((eAvg - 0.85) * 4.0, 2.0));
  float ripples = 0.065 * sin(wxz.x * 3.8 + uTime * 2.5) * cos(wxz.y * 3.8 - uTime * 2.1)
                + 0.040 * sin((wxz.x - wxz.y) * 5.6 - uTime * 3.2);
  float surfY = swell * (0.28 + 0.30 * eAvg + crest + ripples) - (1.0 - swell) * 0.22;
  float yNorm = float(vy) / float(${FGY - 1}); // [0 .. 1]
  float phi = surfY - yNorm;
  // Keep top/bottom slices neatly bounded so the fluid forms a smooth elevated ribbon meniscus
  if (vy == ${FGY - 1}) phi = min(phi, -0.05);
  float enc = uHdr > 0.5 ? phi : clamp(phi * 0.5 + 0.5, 0.0, 1.0);
  o = vec4(enc, cAvg);
}`;

  /* ---- Pass B: GPU-Only Marching Tetrahedra Vertex-Shader Isosurface Extraction ---- */
  const ISO_VS = `${HEAD}
${GPU_MARCHING_ISO_GLSL}
uniform sampler2D uField3D;
uniform mat4 uVP;
uniform vec2 uBoardHalf;
uniform float uMaxLiquidH, uHdr;
out vec3 vW, vN, vTint;

float readPhi(ivec3 p) {
  float r = sampleTiled3D(uField3D, p, ivec3(${FGX}, ${FGY}, ${FGZ}), ${SLICES_PER_ROW});
  return uHdr > 0.5 ? r : (r * 2.0 - 1.0);
}

vec3 readTint(ivec3 p) {
  ivec3 c = clamp(p, ivec3(0), ivec3(${FGX - 1}, ${FGY - 1}, ${FGZ - 1}));
  int sx = c.z % ${SLICES_PER_ROW};
  int sy = c.z / ${SLICES_PER_ROW};
  return texelFetch(uField3D, ivec2(sx * ${FGX} + c.x, sy * ${FGY} + c.y), 0).gba;
}

vec3 gradPhi(ivec3 p) {
  float gx = readPhi(p + ivec3(1,0,0)) - readPhi(p - ivec3(1,0,0));
  float gy = readPhi(p + ivec3(0,1,0)) - readPhi(p - ivec3(0,1,0));
  float gz = readPhi(p + ivec3(0,0,1)) - readPhi(p - ivec3(0,0,1));
  return vec3(gx, gy, gz);
}

void main() {
  int cubeId = gl_VertexID / 36;
  int rem = gl_VertexID - cubeId * 36;
  int tetId = rem / 6;
  int slot = rem - tetId * 6;

  int cx = cubeId % ${FGX - 1};
  int cy = (cubeId / ${FGX - 1}) % ${FGY - 1};
  int cz = cubeId / ${(FGX - 1) * (FGY - 1)};
  ivec3 base = ivec3(cx, cy, cz);

  ivec4 tet = MC_TETS[tetId];
  ivec3 p0 = base + MC_CORNERS[tet.x];
  ivec3 p1 = base + MC_CORNERS[tet.y];
  ivec3 p2 = base + MC_CORNERS[tet.z];
  ivec3 p3 = base + MC_CORNERS[tet.w];
  float v0 = readPhi(p0), v1 = readPhi(p1), v2 = readPhi(p2), v3 = readPhi(p3);

  int mask = (v0 > 0.0 ? 1 : 0) | (v1 > 0.0 ? 2 : 0) | (v2 > 0.0 ? 4 : 0) | (v3 > 0.0 ? 8 : 0);
  int edge = TET_TRIS[mask * 6 + slot];
  if (edge < 0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vW = vec3(0.0); vN = vec3(0.0, 1.0, 0.0); vTint = vec3(0.0);
    return;
  }

  ivec2 ep = TET_EDGES[edge];
  ivec3 cA = (ep.x == 0) ? p0 : (ep.x == 1) ? p1 : (ep.x == 2) ? p2 : p3;
  ivec3 cB = (ep.y == 0) ? p0 : (ep.y == 1) ? p1 : (ep.y == 2) ? p2 : p3;
  float fA = (ep.x == 0) ? v0 : (ep.x == 1) ? v1 : (ep.x == 2) ? v2 : v3;
  float fB = (ep.y == 0) ? v0 : (ep.y == 1) ? v1 : (ep.y == 2) ? v2 : v3;
  float denom = fB - fA;
  float t = clamp(-fA / (abs(denom) > 1e-6 ? denom : 1e-6), 0.0, 1.0);

  vec3 gridP = mix(vec3(cA), vec3(cB), t);
  vec3 uvw = gridP / vec3(float(${FGX - 1}), float(${FGY - 1}), float(${FGZ - 1}));
  vec3 wp = vec3((uvw.x * 2.0 - 1.0) * uBoardHalf.x, 0.015 + uvw.y * uMaxLiquidH, (uvw.z * 2.0 - 1.0) * uBoardHalf.y);
  vec3 g = mix(gradPhi(cA), gradPhi(cB), t);
  vec3 nScale = vec3(1.0 / (2.0 * uBoardHalf.x / float(${FGX - 1})), 1.0 / (uMaxLiquidH / float(${FGY - 1})), 1.0 / (2.0 * uBoardHalf.y / float(${FGZ - 1})));
  vN = normalize(-g * nScale + vec3(0.0, 0.001, 0.0));
  vTint = mix(readTint(cA), readTint(cB), t);
  vW = wp;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

  const ISO_FS = `${HEAD}
${SPECTRAL_CORE_GLSL}
uniform vec3 uEye, uSunDir, uSunCol, uSkyCol;
uniform float uDark, uTime, uFrame;
in vec3 vW, vN, vTint;
out vec4 o;
void main() {
  vec3 N = normalize(vN);
  if (N.y < 0.0) N = -N;
  vec3 V = normalize(uEye - vW), L = normalize(uSunDir), H = normalize(L + V);
  float jitter = specHash(gl_FragCoord.xy, uFrame);

  // 5-band Cauchy water spectral Fresnel & dispersion sheen over the GPU-extracted fluid meniscus
  vec3 xyz = vec3(0.0);
  const int NB = 5;
  for (int i = 0; i < NB; i++) {
    float lam = stratifiedLambda(i, NB, jitter);
    float nW = cauchyIOR(lam, CAUCHY_WATER);
    float F = fresnelDielectric(dot(V, N), 1.0, nW);
    vec3 R = reflect(-V, N);
    float spec = pow(max(dot(N, H), 0.0), 110.0) * (0.55 + 0.35 * (nW - 1.33) * 24.0);
    vec3 env = mix(uSkyCol * 0.42, vec3(0.88, 0.96, 1.12), pow(max(R.y, 0.0), 1.6)) + uSunCol * spec;
    xyz += spectralWeightXYZ(lam, float(NB)) * (env * F * 0.62 + vTint * (1.0 - F) * (uDark > .5 ? 0.82 : 0.48));
  }
  vec3 col = xyzToLinearRGB(xyz);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  col += vTint * rim * (uDark > .5 ? 0.62 : 0.28);
  float a = clamp(0.24 + 0.44 * rim, 0.14, 0.72);
  o = vec4(col * a, a);
}`;

  /* ---- Pass C: Light-Front / Photon-Grid Jacobian Spectral Water Caustics (RGBA16F CIE XYZ) ---- */
  const CAUSTIC_VS = `${HEAD}
${SPECTRAL_CORE_GLSL}
layout(location=0) in vec2 aUV;
uniform sampler2D uField;
uniform vec2 uBoardHalf;
uniform vec3 uSunDir;
uniform float uTime, uBandIdx, uFrame;
out vec3 vOrig, vHit;
out float vLam, vEnergy;
void main() {
  vec2 wxz = (aUV * 2.0 - 1.0) * uBoardHalf;
  vec4 fld = texture(uField, aUV);
  float e = fld.a;
  vEnergy = smoothstep(0.05, 0.28, e);
  float h = 0.08 + 0.14 * e + 0.032 * sin(wxz.x * 4.4 + uTime * 2.4) * cos(wxz.y * 4.4 - uTime * 2.0);
  // Analytic wave slope normal matching the Marching Tetrahedra fluid waves
  float dx = 0.14 * cos(wxz.x * 4.4 + uTime * 2.4) * cos(wxz.y * 4.4 - uTime * 2.0) + 0.08 * cos((wxz.x - wxz.y) * 5.6 - uTime * 3.2);
  float dz = -0.14 * sin(wxz.x * 4.4 + uTime * 2.4) * sin(wxz.y * 4.4 - uTime * 2.0) - 0.08 * cos((wxz.x - wxz.y) * 5.6 - uTime * 3.2);
  vec3 N = normalize(vec3(-dx * vEnergy, 1.0, -dz * vEnergy));

  float lam = stratifiedLambda(int(uBandIdx), 5, 0.5);
  vLam = lam;
  float nW = cauchyIOR(lam, CAUCHY_WATER);
  vec3 T;
  refractSnell(-normalize(uSunDir), N, 1.0 / nW, T);
  float tHit = h / max(-T.y, 0.12);
  vec3 hit = vec3(wxz.x, h, wxz.y) + T * tHit;
  vOrig = vec3(wxz.x, 0.0, wxz.y);
  vHit = vec3(hit.x, 0.0, hit.z);
  vec2 ndc = hit.xz / uBoardHalf;
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;
  const CAUSTIC_FS = `${HEAD}
${SPECTRAL_CORE_GLSL}
in vec3 vOrig, vHit;
in float vLam, vEnergy;
out vec4 o;
void main() {
  if (vEnergy < 0.01) discard;
  float oldArea = length(cross(dFdx(vOrig), dFdy(vOrig)));
  float newArea = length(cross(dFdx(vHit), dFdy(vHit)));
  float jac = clamp(oldArea / max(newArea, 1e-6), 0.0, 4.5);
  float focus = pow(max(jac - 0.72, 0.0), 1.35) * vEnergy;
  vec3 xyz = spectralWeightXYZ(vLam, 5.0) * focus * 1.15;
  o = vec4(xyz, 1.0);
}`;

  // Instanced carved stone wall shader with live colored corridor bounce + spectral water caustic bounce!
  const WALL_VS = `${HEAD}${COMMON_VS}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aInst;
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
    ? mix(vec3(.072, .094, .148), vec3(.135, .165, .238), grain * .7 + .3 * vSeed)
    : mix(vec3(.44, .47, .52), vec3(.56, .59, .64), grain * .65 + .35 * vSeed);
  vec3 L = normalize(uSunDir), V = normalize(uEye - vW), H = normalize(L + V);
  float sh = sampleShadow(vW, N);
  float nl = sat(dot(N, L)), nh = sat(dot(N, H));
  float ao = mix(.54, 1., smoothstep(0., .45, vLoc.y));
  float spec = pow(nh, 36.) * (uDark > .5 ? .24 : .12) * sh;
  float fres = pow(1. - sat(dot(N, V)), 3.2) * (uDark > .5 ? .18 : .06);
  vec3 ambient = stone * mix(uDark > .5 ? vec3(.22, .27, .42) : vec3(.34, .37, .44), uSkyCol * (uDark > .5 ? 1.0 : 0.65), N.y * .5 + .5) * ao;
  vec3 col = ambient + stone * uSunCol * nl * sh * (uDark > .5 ? .82 : .52) + vec3(spec) + uSkyCol * fres;

  // Dynamic bounce light + refracted spectral water caustics dancing up lower stone wall faces!
  vec2 uv = worldToGridUV(vW.xz + N.xz * (uBoardHalf / uGrid * 1.45));
  vec4 bounce = texture(uField, clamp(uv, 0., 1.));
  vec3 caust = xyzToLinearRGB(texture(uCaustic, clamp(uv, 0., 1.)).rgb);
  float sideMask = 1. - abs(N.y) * .72;
  float lowMask = exp(-vLoc.y * 2.1);
  col += bounce.rgb * bounce.a * sideMask * lowMask * (uDark > .5 ? 1.15 : .38);
  col += caust * (0.45 + 0.55 * bounce.rgb) * sideMask * lowMask * (uDark > .5 ? 0.95 : 0.30);

  if (vFlash > .01) {
    vec3 fc = uDark > .5 ? vec3(1.85, 1.38, .68) : vec3(1.15, .78, .18);
    col = mix(col, fc * (1.2 + .6 * N.y), vFlash * .88);
  }
  o = vec4(max(col, 0.), 1.);
}`;

  // Labyrinth floor slab receiving real Jacobian spectral water caustics (reconstructed from CIE XYZ)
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
    vec3 caustRGB = xyzToLinearRGB(texture(uCaustic, clamp(uv, 0., 1.)).rgb);
    float wet = smoothstep(.04, .35, fld.a);
    float ripple = sin(vW.x * 9. + uTime * 2.2) * cos(vW.z * 9. - uTime * 1.9) * .025 * wet;
    vec3 Nw = normalize(vec3(ripple, 1., ripple * .8));
    float spec = pow(sat(dot(Nw, H)), mix(24., 96., wet)) * mix(.08, .55, wet) * (.35 + .65 * sh);
    vec3 base = uDark > .5 ? vec3(.026, .036, .062) : vec3(.87, .89, .92);
    vec2 gCell = abs(fract(uv * uGrid) - .5);
    float seam = smoothstep(.45, .5, max(gCell.x, gCell.y)) * .14;
    base *= 1. - seam;
    vec3 lit = base * (uDark > .5 ? .45 + .55 * nl * sh : .68 + .35 * nl * sh);
    float hot = uDark > .5 ? 0. : smoothstep(.12, .45, fld.r - fld.b) * smoothstep(-.02, .06, fld.r - fld.g);      // orange and yellow in a shadow would be brown
    vec3 liq = fld.rgb * (uDark > .5 ? (.72 + .88 * fld.a) : mix(.55 + .45 * fld.a, 1.12, hot));
    vec3 col = mix(lit, liq * mix(.65 + .35 * sh, 1., .8 * hot), smoothstep(.02, .22, fld.a));
    col += fld.rgb * pow(fld.a, 2.2) * (uDark > .5 ? 1.05 : .24);
    // Add photon-grid Jacobian spectral water caustics onto the submerged corridor stone floor
    col += caustRGB * mix(vec3(1.0), fld.rgb + 0.35, 0.45) * (uDark > .5 ? 1.15 : 0.42) * (.45 + .55 * sh);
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

  const RIB_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aSeg;
layout(location=2) in vec4 aStyle;
layout(location=3) in vec4 aCol;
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

  // 5-Band Cauchy Diamond Crystal Beacons (Start / End) with internal reflection + TIR
  const BCN_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aPosS;
layout(location=3) in vec4 aCol;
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
${SPECTRAL_CORE_GLSL}
uniform vec3 uEye;
uniform float uDark, uFrame;
in vec3 vN, vW;
flat in vec4 vCol;
out vec4 o;
vec3 beaconEnv(vec3 d) {
  float s = pow(max(dot(normalize(d), normalize(vec3(-.4, .85, .4))), 0.), 36.);
  return mix(vec3(.08, .12, .26), vec3(.75, .86, 1.0), clamp(d.y * .5 + .5, 0., 1.)) + vec3(1.8) * s;
}
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vW), I = -V;
  float jitter = specHash(gl_FragCoord.xy, uFrame);
  vec3 sigma = tintToAbsorption(vCol.rgb, 1.45);
  vec3 accXYZ = vec3(0.0);
  const int NB = 5;
  for (int i = 0; i < NB; i++) {
    float lam = stratifiedLambda(i, NB, jitter);
    float nD = cauchyIOR(lam, CAUCHY_DIAMOND);
    float F = fresnelDielectric(dot(V, N), 1.0, nD);
    vec3 R = reflect(I, N);
    vec3 T1;
    vec3 cBand = beaconEnv(R) * F;
    if (refractSnell(I, N, 1.0 / nD, T1)) {
      vec3 backN = normalize(-N + vec3(0.0, -0.35, 0.0));
      vec3 T2;
      vec3 trans = refractSnell(T1, -backN, nD, T2)
        ? beaconEnv(T2) * beerLambert(sigma, 0.42)
        : beaconEnv(reflect(T1, -backN)) * 1.65 * beerLambert(sigma, 0.65); // diamond TIR fire
      cBand += trans * (1.0 - F);
    }
    accXYZ += spectralWeightXYZ(lam, float(NB)) * cBand;
  }
  vec3 c = xyzToLinearRGB(accXYZ) + vCol.rgb * (uDark > .5 ? 0.55 : 0.35);
  o = vec4(c * (uDark > .5 ? 1.25 : 1.0), vCol.a);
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
${CLEAN_GLSL}void main() {
  vec3 c = texture(uTex, vUV).rgb;
  if (uBloomK > 0.) {
    vec2 rim = min(vUV, 1. - vUV) * uSize / 32.;
    c += texture(uBloom, vUV).rgb * uBloomK * smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));
  }
  c = uDark > .5 ? aces(c * 1.06) : clamp(c / (1. + .22 * max(c - .85, 0.)), 0., 1.);
  c = srgb(clean(c)) + (hash(gl_FragCoord.xy) - .5) / 360.;
  o = vec4(clamp(c, 0., 1.), 1.);
}`;

  /* ------------------------------------------------------------------ state */
  let canvas = null, gl = null, progs = null, bufs = null, vaos = null, fbos = null, fieldTex = null, tfParts = null;
  let w = 780, h = 420, dpr = 1, dark = true, calm = false, visible = true, drawn = false, hdr = false;
  let edgeCol = [0.04, 0.06, 0.10], rampCols = [[0.16, 0.47, 0.84], [0.38, 0.31, 0.84], [0.75, 0.22, 0.56], [0.92, 0.41, 0.20], [0.88, 0.60, 0.0]];
  let hueCols = [[0.92, 0.41, 0.20], [0.38, 0.31, 0.84], [0.10, 0.68, 0.46], [0.88, 0.60, 0.0], [0.16, 0.47, 0.84], [0.75, 0.22, 0.56]];
  let curCol = [0.22, 0.56, 1.0], okCol = [0.16, 0.80, 0.46];

  let scene = null;
  let fieldBytes = null, wallInst = null, ribInst = null, ribCount = 0;
  let wallCurH = null;
  let clock = 0, clockFrom = 0, clockTo = 0, clockDur = 0, clockStart = 0;
  let cam = { yaw: 0, pitch: 0.96, dist: 12.2 }, goal = { yaw: 0, pitch: 0.96, dist: 12.2 };
  let lastInvVP = null, raf = 0, lastT = 0, timeSec = 0, frameId = 0, histIdx = 0, histValid = false;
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
    const makeRT = (rw, rh, withDepth, filter = gl.LINEAR) => {
      const tex = makeTex(Math.max(1, rw), Math.max(1, rh), intFmt, gl.RGBA, type, filter, false);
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

    const f3dW = FGX * SLICES_PER_ROW, f3dH = FGY * Math.ceil(FGZ / SLICES_PER_ROW);
    const field3d = makeRT(f3dW, f3dH, false, gl.NEAREST);
    const caustic = makeRT(384, 256, false, gl.LINEAR);
    const main = makeRT(W, H, true);
    const hist = [makeRT(W, H, false), makeRT(W, H, false)];
    const bloom = [makeRT(W >> 1, H >> 1, false), makeRT(W >> 2, H >> 2, false), makeRT(W >> 3, H >> 3, false), makeRT(W >> 4, H >> 4, false)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    fbos = {
      w: W, h: H, main, hist, field3d, caustic,
      shadow: { fbo: shFbo, tex: shTex, w: 1024, h: 1024 },
      bloom,
      all: [main, ...hist, field3d, caustic, { fbo: shFbo, tex: shTex }, ...bloom],
    };
    histValid = false;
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
      shadow: compile(SH_VS, SH_FS),
      field3d: compile(FULL_VS, FIELD3D_FS),
      iso: compile(ISO_VS, ISO_FS),
      caustic: compile(CAUSTIC_VS, CAUSTIC_FS),
      wall: compile(WALL_VS, WALL_FS),
      floor: compile(FLOOR_VS, FLOOR_FS),
      rib: compile(RIB_VS, RIB_FS),
      beacon: compile(BCN_VS, BCN_FS),
      temporal: compile(FULL_VS, TEMPORAL_CLIP_FS),
      down: compile(FULL_VS, DOWN_FS),
      up: compile(FULL_VS, UP_FS),
      out: compile(FULL_VS, OUT_FS),
    };
    const blk = buildBlock(), bcn = buildBeacon(), cGrid = buildGridMesh(64, 40);
    const mk = (d, t = gl.ARRAY_BUFFER, u = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, u); return b; };
    bufs = {
      quad: mk(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])),
      ribQuad: mk(new Float32Array([0, -1, 1, -1, 0, 1, 1, 1])),
      bV: mk(blk.vtx), bI: mk(blk.idx, gl.ELEMENT_ARRAY_BUFFER), bCount: blk.idx.length,
      cV: mk(bcn.vtx), cI: mk(bcn.idx, gl.ELEMENT_ARRAY_BUFFER), cCount: bcn.idx.length,
      cgV: mk(cGrid.vtx), cgI: mk(cGrid.idx, gl.ELEMENT_ARRAY_BUFFER), cgCount: cGrid.idx.length,
      wallInst: gl.createBuffer(), ribInst: gl.createBuffer(), bcnInst: gl.createBuffer(),
    };
    vaos = {
      wall: gl.createVertexArray(), floor: gl.createVertexArray(), rib: gl.createVertexArray(),
      beacon: gl.createVertexArray(), caustic: gl.createVertexArray(), full: gl.createVertexArray(),
    };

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

    gl.bindVertexArray(vaos.caustic);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.cgV);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.cgI);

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
    if (tfParts) tfParts.dispose();
    tfParts = createTFParticles(gl, 768, [-5.6, 0.12, -3.6], [5.6, 1.85, 3.6]);
    resize();
  }

  function resize() {
    if (!gl || !canvas) return;
    const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; makeTargets(W, H); }
  }

  function boardHalf() {
    if (!scene) return [5.5, 3.2];
    const aspect = scene.cols / Math.max(1, scene.rows);
    const maxW = aspect >= 1 ? 5.6 : 3.5;
    return [maxW, maxW / aspect];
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
    if (scene.treeSegs && scene.treeSegs.length) {
      const s = scene.treeSegs;
      for (let i = 0; i < s.length; i += 6) {
        const [x0, z0] = cellXZ(s[i], s[i + 1]), [x1, z1] = cellXZ(s[i + 2], s[i + 3]);
        arr.push(x0, z0, x1, z1, unit * 0.54, unit * 0.14, s[i + 4], s[i + 5], dark ? 0.96 : 0.12, dark ? 0.98 : 0.16, dark ? 1.0 : 0.24, 0.85);
      }
    }
    if (scene.way && scene.way.length >= 2) {
      const W = scene.way, n = W.length - 1, tA = scene.wayFrom ?? -1, tB = scene.wayTo ?? -1;
      const col = scene.mode === "carve" ? (dark ? [1.0, 0.96, 0.84] : [0.12, 0.16, 0.26]) : okCol;
      for (let i = 0; i < n; i++) {
        const [x0, z0] = cellXZ(W[i] % scene.cols, Math.floor(W[i] / scene.cols));
        const [x1, z1] = cellXZ(W[i + 1] % scene.cols, Math.floor(W[i + 1] / scene.cols));
        const s0 = tA < 0 ? -1 : tA + ((tB - tA) * i) / n;
        const s1 = tA < 0 ? -1 : tA + ((tB - tA) * (i + 1)) / n;
        arr.push(x0, z0, x1, z1, unit * 0.36, unit * 0.26, s0, s1, col[0], col[1], col[2], 0.98);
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

    const wallOpenT = scene.wallOpenT;
    const wallFlashT = scene.wallFlashT;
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

  function renderFrame(dt, moving) {
    if (!gl || !fbos || !scene) return;
    const tStart = performance.now();
    let draws = 0;
    frameId++;
    const [hw, hd] = boardHalf(), cw = (2 * hw) / scene.cols, ch = (2 * hd) / scene.rows;
    const unit = Math.min(cw, ch);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const eye = [cam.dist * sy * cp, cam.dist * sp, cam.dist * cy * cp];
    const camBasis = lookAt(eye, [0, 0.05, 0.15], [0, 1, 0]);
    const vp = matMul(perspective(34 * PI / 180, w / Math.max(1, h), 0.3, 60), camBasis.m);
    lastInvVP = invert4(vp);

    const sunDir = norm(dark ? [-0.45, 0.85, 0.35] : [-0.48, 0.86, 0.42]);
    const sunCol = dark ? [1.75, 1.65, 1.55] : [2.1, 2.02, 1.92];
    const skyCol = dark ? [0.22, 0.34, 0.62] : [0.76, 0.84, 0.96];
    const pad = Math.max(hw, hd) * 1.45;
    const lightVP = matMul(ortho(-pad, pad, -pad, pad, 2.0, 32.0), lookAt([sunDir[0] * 14, sunDir[1] * 14, sunDir[2] * 14], [0, 0, 0], [0, 1, 0]).m);

    // Step Transform-Feedback GPGPU bioluminescent sparks around active beacons
    if (tfParts && !calm) {
      const atts = [];
      if (scene.beacons) {
        for (const b of scene.beacons) {
          const [bx, bz] = cellXZ(b.p % scene.cols, Math.floor(b.p / scene.cols));
          atts.push([bx, unit * 1.2, bz, 1.25]);
        }
      }
      tfParts.step(dt, timeSec, atts, { speed: 0.78, spread: 2.0, height: 1.5, boundsMin: [-hw, 0.1, -hd], boundsMax: [hw, 1.6, hd] });
      draws++;
    }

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

    /* Pass 1b: GPU-Only 3D Scalar Field into tiled 2D float texture */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.field3d.fbo);
    gl.viewport(0, 0, fbos.field3d.w, fbos.field3d.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.useProgram(progs.field3d.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fieldTex); gl.uniform1i(progs.field3d.u.uField, 0);
    gl.uniform2f(progs.field3d.u.uBoardHalf, hw, hd);
    gl.uniform1f(progs.field3d.u.uTime, timeSec);
    gl.uniform1f(progs.field3d.u.uHdr, hdr ? 1 : 0);
    gl.bindVertexArray(vaos.full);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;

    /* Pass 1c: 5-Band Light-Front / Photon-Grid Jacobian Spectral Water Caustics (additive CIE XYZ) */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.caustic.fbo);
    gl.viewport(0, 0, fbos.caustic.w, fbos.caustic.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(progs.caustic.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fieldTex); gl.uniform1i(progs.caustic.u.uField, 0);
    gl.uniform2f(progs.caustic.u.uBoardHalf, hw, hd);
    gl.uniform3fv(progs.caustic.u.uSunDir, sunDir);
    gl.uniform1f(progs.caustic.u.uTime, timeSec);
    gl.uniform1f(progs.caustic.u.uFrame, frameId);
    gl.bindVertexArray(vaos.caustic);
    for (let b = 0; b < 5; b++) {
      gl.uniform1f(progs.caustic.u.uBandIdx, b);
      gl.drawElements(gl.TRIANGLES, bufs.cgCount, gl.UNSIGNED_SHORT, 0);
      draws++;
    }
    gl.disable(gl.BLEND);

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
      if (u.uFrame) gl.uniform1f(u.uFrame, frameId);
      if (u.uShadow) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbos.shadow.tex); gl.uniform1i(u.uShadow, 0); }
      if (u.uField) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fieldTex); gl.uniform1i(u.uField, 1); }
      if (u.uCaustic) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fbos.caustic.tex); gl.uniform1i(u.uCaustic, 2); }
    };

    /* Pass 2: Main HDR scene */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.main.fbo);
    gl.viewport(0, 0, fbos.main.w, fbos.main.h);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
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

    /* Pass 2b: GPU-Only Marching Tetrahedra Refractive Fluid Isosurface (extracted in vertex shader!) */
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(progs.iso.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbos.field3d.tex); gl.uniform1i(progs.iso.u.uField3D, 0);
    gl.uniformMatrix4fv(progs.iso.u.uVP, false, vp);
    gl.uniform2f(progs.iso.u.uBoardHalf, hw, hd);
    gl.uniform1f(progs.iso.u.uMaxLiquidH, unit * 0.44);
    gl.uniform1f(progs.iso.u.uHdr, hdr ? 1 : 0);
    gl.uniform3fv(progs.iso.u.uEye, eye);
    gl.uniform3fv(progs.iso.u.uSunDir, sunDir);
    gl.uniform3fv(progs.iso.u.uSunCol, sunCol);
    gl.uniform3fv(progs.iso.u.uSkyCol, skyCol);
    gl.uniform1f(progs.iso.u.uDark, dark ? 1 : 0);
    gl.uniform1f(progs.iso.u.uTime, timeSec);
    gl.uniform1f(progs.iso.u.uFrame, frameId);
    gl.bindVertexArray(vaos.full);
    gl.drawArrays(gl.TRIANGLES, 0, ISO_VERTS);
    draws++;
    gl.depthMask(true);

    // Glowing path & spanning tree ribbons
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

    // 5-band Cauchy diamond Start / End beacons
    if (scene.beacons && scene.beacons.length) {
      const bArr = [], bUnit = unit * 1.38;
      for (const b of scene.beacons) {
        const [bx, bz] = cellXZ(b.p % scene.cols, Math.floor(b.p / scene.cols));
        const col = b.kind === "start" ? curCol : okCol;
        bArr.push(bx, bUnit * 0.25, bz, bUnit, col[0], col[1], col[2], 1);
      }
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.disable(gl.BLEND);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.bcnInst);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(bArr), gl.DYNAMIC_DRAW);
      gl.useProgram(progs.beacon.p);
      gl.uniformMatrix4fv(progs.beacon.u.uVP, false, vp);
      gl.uniform3fv(progs.beacon.u.uEye, eye);
      gl.uniform1f(progs.beacon.u.uTime, timeSec);
      gl.uniform1f(progs.beacon.u.uDark, dark ? 1 : 0);
      gl.uniform1f(progs.beacon.u.uFrame, frameId);
      gl.bindVertexArray(vaos.beacon);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.cCount, gl.UNSIGNED_SHORT, 0, scene.beacons.length);
      draws++;
    }

    // Transform-Feedback GPGPU bioluminescent sparks
    if (tfParts) {
      gl.disable(gl.CULL_FACE); gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      tfParts.draw(vp, camBasis.right, camBasis.up, timeSec, dark, curCol, okCol, 0.048);
      draws++;
      gl.depthMask(true); gl.disable(gl.BLEND);
    }

    /* Pass 3: Temporal accumulation with 3x3 YCoCg variance clipping */
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(vaos.full);
    const dstHist = fbos.hist[histIdx], srcHist = fbos.hist[1 - histIdx];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstHist.fbo);
    gl.viewport(0, 0, dstHist.w, dstHist.h);
    gl.useProgram(progs.temporal.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbos.main.tex); gl.uniform1i(progs.temporal.u.uCurr, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, srcHist.tex); gl.uniform1i(progs.temporal.u.uHist, 1);
    gl.uniform2f(progs.temporal.u.uTexel, 1 / fbos.main.w, 1 / fbos.main.h);
    gl.uniform2f(progs.temporal.u.uMaxUV, 1, 1);
    gl.uniform1f(progs.temporal.u.uBlend, (!histValid || calm) ? 1.0 : (moving ? 0.65 : 0.28));
    gl.uniform1f(progs.temporal.u.uGamma, 1.15);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;
    histValid = true;
    histIdx = 1 - histIdx;

    /* Pass 4: Kawase HDR bloom */
    const bloomK = dark ? 0.38 : 0.12;
    if (hdr && bloomK > 0) {
      let src = dstHist;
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

    /* Pass 5: Output */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(progs.out.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dstHist.tex); gl.uniform1i(progs.out.u.uTex, 0);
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
    renderFrame(dt, moving);
    if (moving || !calm) raf = requestAnimationFrame(tick);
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
        dark = !!m.dark; histValid = false;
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
          wallCurH = null; fieldBytes = null; histValid = false;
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
