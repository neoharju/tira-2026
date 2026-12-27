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

importScripts("./spectral-lib.js?v=71ac0b64d2", "./stage-lib.js?v=20d1b80dbe");

(() => {
  const { SPECTRAL_CORE_GLSL, GPU_MARCHING_ISO_GLSL, FULL_VS, createTFParticles } = self.TiraSpectral;
  const {
    clamp, sub, cross, norm, matMul, perspective, ortho, lookAt, invert4,
    createTexture, createTarget, createShadowTarget, Instances, createBuffer, createVertexArray, createStage,
  } = self.TiraStage;

  // 3D tiled scalar field dimensions for GPU-only Marching Tetrahedra liquid surface
  const FGX = 44, FGY = 4, FGZ = 24, SLICES_PER_ROW = 8; // 352 x 12 float FBO, 43*3*23 = 2,967 cells
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const surfBound = (e) => { const s = smoothstep(0.04, 0.24, e); return s * (0.28 + 0.30 * e + 0.095 * Math.exp(-(((e - 0.85) * 4) ** 2)) + 0.105) - (1 - s) * 0.22; };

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
      const a0 = (i / 8) * 2 * Math.PI, a1 = ((i + 1) / 8) * 2 * Math.PI;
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
uniform vec2 uGrid, uBoardHalf, uSize; uniform float uFine;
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
layout(location=0) in vec3 aCube;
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
  int tetId = gl_VertexID / 6;
  int slot = gl_VertexID - tetId * 6;
  ivec3 base = ivec3(aCube);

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
  float cosV = dot(V, N);
  vec3 R = reflect(-V, N);
  float specBase = pow(max(dot(N, H), 0.0), 110.0);
  vec3 skyEnv = mix(uSkyCol * 0.42, vec3(0.88, 0.96, 1.12), pow(max(R.y, 0.0), 1.6));
  vec3 bodyTint = vTint * (uDark > .5 ? 0.82 : 0.48);
  vec3 xyz = vec3(0.0);
  const int NB = 5;
  for (int i = 0; i < NB; i++) {
    float lam = stratifiedLambda(i, NB, jitter);
    float nW = cauchyIOR(lam, CAUCHY_WATER);
    float F = fresnelDielectric(cosV, 1.0, nW);
    float spec = specBase * (0.55 + 0.35 * (nW - 1.33) * 24.0);
    vec3 env = skyEnv + uSunCol * spec;
    xyz += spectralWeightXYZ(lam, float(NB)) * (env * F * 0.62 + bodyTint * (1.0 - F));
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
uniform float uTime, uFrame;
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

  float lam = stratifiedLambda(gl_InstanceID, 5, 0.5);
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
    vec2 rim = min(scr, 1. - scr) * uSize / (42. * uFine);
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
  float cosV = dot(V, N);
  vec3 reflEnv = beaconEnv(reflect(I, N));
  vec3 backN = normalize(-N + vec3(0.0, -0.35, 0.0));
  vec3 attShort = beerLambert(sigma, 0.42);
  vec3 attLong = beerLambert(sigma, 0.65);
  vec3 accXYZ = vec3(0.0);
  const int NB = 5;
  for (int i = 0; i < NB; i++) {
    float lam = stratifiedLambda(i, NB, jitter);
    float nD = cauchyIOR(lam, CAUCHY_DIAMOND);
    float F = fresnelDielectric(cosV, 1.0, nD);
    vec3 T1;
    vec3 cBand = reflEnv * F;
    if (refractSnell(I, N, 1.0 / nD, T1)) {
      vec3 T2;
      vec3 trans = refractSnell(T1, -backN, nD, T2)
        ? beaconEnv(T2) * attShort
        : beaconEnv(reflect(T1, -backN)) * 1.65 * attLong; // diamond TIR fire
      cBand += trans * (1.0 - F);
    }
    accXYZ += spectralWeightXYZ(lam, float(NB)) * cBand;
  }
  vec3 c = xyzToLinearRGB(accXYZ) + vCol.rgb * (uDark > .5 ? 0.55 : 0.35);
  o = vec4(c * (uDark > .5 ? 1.25 : 1.0), vCol.a);
}`;

  /* ---------------------------------------------------------------- state */
  let dark = true, edgeCol = [0.04, 0.06, 0.10], curCol = [0.22, 0.56, 1.0], okCol = [0.16, 0.80, 0.46];
  let rampCols = [[0.16, 0.47, 0.84], [0.38, 0.31, 0.84], [0.75, 0.22, 0.56], [0.92, 0.41, 0.20], [0.88, 0.60, 0.0]];
  let hueCols = [[0.92, 0.41, 0.20], [0.38, 0.31, 0.84], [0.10, 0.68, 0.46], [0.88, 0.60, 0.0], [0.16, 0.47, 0.84], [0.75, 0.22, 0.56]];
  let scene = null, board = measure(55, 25), cells = null, wallH = null;
  let clock = 0, clockFrom = 0, clockTo = 0, clockDur = 0, clockStart = 0;
  let cam = { yaw: 0, pitch: 0.96, dist: 12.2 }, goal = { ...cam };

  let mesh = null, walls = null, ribbons = null, crystals = null, cubes = null, sparks = null, pulls = [], pull = null;
  let field = null, volume = null, caustic = null, shadow = null, frameId = 0;
  let wayOld = true, fieldOld = true, wallsOld = true, shadowOld = true, lastClock = NaN;
  const colTop = new Float32Array(FGX * FGZ);
  const proj = new Float32Array(16), view = new Float32Array(16), vp = new Float32Array(16), invVP = new Float32Array(16);

  const stage = createStage({
    name: "labyrinth", w: 780, h: 420,
    look: { levels: 4, knee: "1.8", exposure: "1.06", shoulder: [".22", ".85"], rim: "32.", clean: "all", dither: true },
    programs: {
      shadow: [SH_VS, SH_FS], volume: [FULL_VS, FIELD3D_FS], iso: [ISO_VS, ISO_FS], caustic: [CAUSTIC_VS, CAUSTIC_FS],
      wall: [WALL_VS, WALL_FS], floor: [FLOOR_VS, FLOOR_FS], rib: [RIB_VS, RIB_FS], beacon: [BCN_VS, BCN_FS],
    },
    setup, frame,
    targets: (W, H) => ({ main: createTarget(stage.gl, stage.hdr, W, H, { depth: true }) }),
    ready: () => scene !== null,
    on: {
      tint(m) {
        dark = !!m.dark;
        if (m.edge) edgeCol = m.edge;
        if (m.ramp) rampCols = m.ramp;
        if (m.hues) hueCols = m.hues;
        if (m.cur) curCol = m.cur;
        if (m.ok) okCol = m.ok;
        wayOld = fieldOld = true;
        paint();
        stage.post.forget();
        stage.wake();
      },
      scene(m) {
        const fresh = !scene || scene.cols !== m.cols || scene.rows !== m.rows || scene.mode !== m.mode;
        scene = { ...m };
        if (fresh) {
          board = measure(m.cols, m.rows);
          goal = overview();
          cam = { ...goal };
          cells = new Uint8Array(m.cols * m.rows * 4);
          wallH = new Float32Array(m.cols * m.rows);
          paint();
          stage.post.forget();
        } else if (m.snapWalls) wallH.fill(0);
        if (m.clock != null) { clock = clockFrom = clockTo = m.clock; clockDur = 0; }
        wayOld = fieldOld = wallsOld = shadowOld = true;
        stage.wake();
      },
      clock(m) {
        clockFrom = clock; clockTo = m.to; clockDur = stage.calm ? 0 : (m.seconds || 0); clockStart = performance.now();
        if (clockDur <= 0) clock = clockTo;
        fieldOld = wallsOld = true;
        stage.wake();
      },
      way(m) {
        if (!scene) return;
        Object.assign(scene, { way: m.way, wayFrom: m.from, wayTo: m.to });
        if (m.beacons) scene.beacons = m.beacons;
        if (m.treeSegs !== undefined) scene.treeSegs = m.treeSegs;
        wayOld = true;
        stage.wake();
      },
      turn(m) {
        goal.yaw = clamp(goal.yaw + m.by[0], -1.1, 1.1);
        goal.pitch = clamp(goal.pitch + m.by[1], 0.42, 1.48);
        stage.wake();
      },
      home() { goal = overview(); stage.wake(); },
      pick(m) {
        const hit = cellAt(m.at[0], m.at[1]);
        if (hit) self.postMessage({ type: "picked", hit, tag: m.tag || "click" });
      },
    },
  });

  function setup(gl) {
    const block = buildBlock(), crystal = buildBeacon(), grid = buildGridMesh(64, 40);
    const quad = (left) => createBuffer(gl, new Float32Array([left, -1, 1, -1, left, 1, 1, 1])), list = (idx) => createBuffer(gl, idx, gl.ELEMENT_ARRAY_BUFFER);
    walls = new Instances(gl, 4);
    ribbons = new Instances(gl, 12);
    crystals = new Instances(gl, 8);
    cubes = new Instances(gl, 3, (FGX - 1) * (FGY - 1) * (FGZ - 1));
    mesh = {
      wall: createVertexArray(gl, [[createBuffer(gl, block.vtx), [3, 3]], [walls, [4]]], list(block.idx)), wallCount: block.idx.length,
      floor: createVertexArray(gl, [[quad(-1), [2]]]),
      caustic: createVertexArray(gl, [[createBuffer(gl, grid.vtx), [2]]], list(grid.idx)), causticCount: grid.idx.length,
      iso: createVertexArray(gl, [[cubes, [3]]]),
      rib: createVertexArray(gl, [[quad(0), [2]], [ribbons, [4, 4, 4]]]),
      beacon: createVertexArray(gl, [[createBuffer(gl, crystal.vtx), [3, 3]], [crystals, [4, 4]]], list(crystal.idx)), beaconCount: crystal.idx.length,
    };
    field = { tex: createTexture(gl, 1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR), w: 1, h: 1 };
    volume = createTarget(gl, stage.hdr, FGX * SLICES_PER_ROW, FGY * Math.ceil(FGZ / SLICES_PER_ROW), { filter: gl.NEAREST });
    caustic = createTarget(gl, stage.hdr, 384, 256);
    shadow = createShadowTarget(gl, 1024);
    sparks = createTFParticles(gl, 768, [-5.6, 0.12, -3.6], [5.6, 1.85, 3.6]);
    wayOld = fieldOld = wallsOld = shadowOld = true;
    lastClock = NaN;
    for (const { p, u } of Object.values(stage.programs)) {
      gl.useProgram(p);
      ["uShadow", "uField", "uCaustic", "uField3D"].forEach((name, unit) => { if (u[name]) gl.uniform1i(u[name], unit); });
    }
    stage.share({ uHdr: stage.hdr ? 1 : 0 });
    paint();
  }

  /* The light and the colours of the theme, and the size of the board. */
  function paint() {
    const { gl, programs: { shadow: shade, wall } } = stage, { hw, hd, cw, ch, unit } = board, pad = Math.max(hw, hd) * 1.45;
    const sunDir = norm(dark ? [-0.45, 0.85, 0.35] : [-0.48, 0.86, 0.42]);
    stage.share({
      uDark: dark ? 1 : 0, uSunDir: sunDir, uSunCol: dark ? [1.75, 1.65, 1.55] : [2.1, 2.02, 1.92], uSkyCol: dark ? [0.22, 0.34, 0.62] : [0.76, 0.84, 0.96], uEdgeCol: edgeCol,
      uLightVP: matMul(ortho(-pad, pad, -pad, pad, 2.0, 32.0), lookAt([sunDir[0] * 14, sunDir[1] * 14, sunDir[2] * 14], [0, 0, 0], [0, 1, 0]).m),
      uBoardHalf: [hw, hd], uMaxLiquidH: unit * 0.44, uGrid: scene ? [scene.cols, scene.rows] : [1, 1],
    });
    gl.useProgram(shade.p);
    gl.uniform2f(shade.u.uCell, cw * 1.02, ch * 1.02);
    gl.useProgram(wall.p);
    gl.uniform2f(wall.u.uCell, cw * 1.01, ch * 1.01);
    shadowOld = true;
  }

  /* ---------------------------------------------------------------- geometry */
  /* The board in the world: half of its size, the size of a cell, and the shorter side of a cell. */
  function measure(cols, rows) {
    const aspect = cols / Math.max(1, rows), hw = aspect >= 1 ? 5.6 : 3.5, hd = hw / aspect, cw = (2 * hw) / cols, ch = (2 * hd) / rows;
    return { hw, hd, cw, ch, unit: Math.min(cw, ch) };
  }
  function overview() {
    const fit = Math.max(board.hw * 1.48, board.hd * 2.25);
    return { yaw: 0, pitch: 0.94, dist: clamp(fit * 1.18, 7.6, 15.5) };
  }
  const xOf = (c) => -board.hw + ((c + 0.5) / scene.cols) * 2 * board.hw;
  const zOf = (r) => -board.hd + ((r + 0.5) / scene.rows) * 2 * board.hd;

  function cellAt(px, py) {
    if (!stage.drawn) return null;
    const nx = (px / stage.w) * 2 - 1, ny = 1 - (py / stage.h) * 2, { hw, hd } = board, { cols, rows } = scene;
    const unp = (z) => {
      const m = invVP;
      const x = m[0] * nx + m[4] * ny + m[8] * z + m[12], y = m[1] * nx + m[5] * ny + m[9] * z + m[13];
      const zz = m[2] * nx + m[6] * ny + m[10] * z + m[14], ww = m[3] * nx + m[7] * ny + m[11] * z + m[15];
      return [x / ww, y / ww, zz / ww];
    };
    const p0 = unp(-1), p1 = unp(1), d = sub(p1, p0);
    if (Math.abs(d[1]) < 1e-5) return null;
    const t = (0.08 - p0[1]) / d[1];
    if (t < 0) return null;
    const hx = p0[0] + d[0] * t, hz = p0[2] + d[2] * t;
    if (Math.abs(hx) > hw || Math.abs(hz) > hd) return null;
    const c = clamp(Math.floor(((hx + hw) / (2 * hw)) * cols), 0, cols - 1);
    const r = clamp(Math.floor(((hz + hd) / (2 * hd)) * rows), 0, rows - 1);
    return { c, r, p: r * cols + c };
  }

  /* The camera and the clock. Returns true as long as one of them moves. */
  function step(dt) {
    let moving = false;
    const f = stage.calm ? 1 : 1 - Math.exp(-dt * 12);
    for (const k of ["yaw", "pitch", "dist"]) {
      const d = goal[k] - cam[k];
      if (Math.abs(d) > 1e-4) { cam[k] += d * f; moving = true; } else cam[k] = goal[k];
    }
    if (clockDur > 0 && !stage.calm) {
      const u = clamp((performance.now() - clockStart) / (clockDur * 1000));
      clock = clockFrom + (clockTo - clockFrom) * u;
      if (u < 1) moving = true; else clockDur = 0;
    } else clock = clockTo;
    return moving;
  }

  function sampleRamp(t) {
    const u = clamp(t, 0, 0.9999) * (rampCols.length - 1), i = Math.floor(u), f = u - i;
    const a = rampCols[i], b = rampCols[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }

  /* The colour of each cell, and its water in alpha. A new cell is hot, and then it cools down. */
  function colourCells() {
    const { gl } = stage, { cols, rows, mode, cellWhen, cellVal, colorEvents, deep } = scene;
    const put = (p, [r, g, b], glow, water) => {
      const i = p * 4;
      cells[i] = Math.min(255, Math.round((r + glow) * 255));
      cells[i + 1] = Math.min(255, Math.round((g + glow) * 255));
      cells[i + 2] = Math.min(255, Math.round((b + glow) * 255));
      cells[i + 3] = Math.round(clamp(water) * 255);
    };
    cells.fill(0);
    if (mode === "search") {
      for (let p = 0; p < cols * rows; p++) {
        if (cellWhen[p] < 0 || clock < cellWhen[p]) continue;
        const heat = Math.exp(-(clock - cellWhen[p]) * 0.22);
        put(p, sampleRamp(cellVal[p]), heat * 0.28, 0.42 + 0.58 * heat);
      }
    } else if (mode === "carve" && colorEvents) {
      for (let i = 0; i < colorEvents.length; i += 3) {
        const p = colorEvents[i], code = colorEvents[i + 1], t0 = colorEvents[i + 2];
        if (t0 > clock) continue;
        const heat = t0 >= 0 ? Math.exp(-(clock - t0) * 0.14) : 0;
        put(p, deep ? sampleRamp(code) : hueCols[code % hueCols.length], heat * 0.25, 0.45 + 0.55 * heat);
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, field.tex);
    if (field.w === cols && field.h === rows) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, cells);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, cells);
    field.w = cols;
    field.h = rows;

    // Conservative upper bound on the water height at each field column, so empty marching-tetrahedra cells are skipped
    for (let k = 0; k < FGZ; k++) {
      const v = k / (FGZ - 1);
      const y0 = Math.max(0, Math.floor(clamp(v - 0.025) * rows - 1.5)), y1 = Math.min(rows - 1, Math.floor(clamp(v + 0.025) * rows + 1.5));
      for (let i = 0; i < FGX; i++) {
        const u = i / (FGX - 1);
        const x0 = Math.max(0, Math.floor(clamp(u - 0.018) * cols - 1.5)), x1 = Math.min(cols - 1, Math.floor(clamp(u + 0.018) * cols + 1.5));
        let most = 0;
        for (let r = y0; r <= y1; r++) {
          let idx = (r * cols + x0) * 4 + 3;
          for (let c = x0; c <= x1; c++, idx += 4) if (cells[idx] > most) most = cells[idx];
        }
        colTop[k * FGX + i] = surfBound(Math.min(1, most / 255 + 0.01)) + 0.01;
      }
    }
    cubes.clear();
    for (let z = 0; z < FGZ - 1; z++) {
      const r0 = z * FGX, r1 = r0 + FGX;
      for (let y = 0; y < FGY - 1; y++) {
        const floorY = y / (FGY - 1);
        for (let x = 0; x < FGX - 1; x++) {
          if (colTop[r0 + x] <= floorY && colTop[r0 + x + 1] <= floorY && colTop[r1 + x] <= floorY && colTop[r1 + x + 1] <= floorY) continue;
          cubes.push(x, y, z);
        }
      }
    }
    cubes.send();
  }

  /* The walls rise and sink, and a wall that stays lights up for a moment. Returns true as long as something moves. */
  function raiseWalls(dt) {
    const { cols, rows, wallOpenT, wallFlashT } = scene, full = board.unit * 1.15, f = stage.calm ? 1 : 1 - Math.exp(-dt * 14);
    let moving = false, heightChanged = false;
    const prevCount = walls.count;
    walls.clear();
    for (let r = 0, p = 0; r < rows; r++) for (let c = 0; c < cols; c++, p++) {
      const to = wallOpenT[p] >= 0 && clock < wallOpenT[p] ? full : 0, d = to - wallH[p], was = wallH[p];
      if (Math.abs(d) > 0.002) { wallH[p] += d * f; moving = true; } else wallH[p] = to;
      if (wallH[p] !== was) heightChanged = true;
      if (wallH[p] < 0.004) continue;
      let flash = 0;
      if (wallFlashT && wallFlashT[p] >= 0 && clock >= wallFlashT[p]) {
        const age = clock - wallFlashT[p];
        if (age < 38) { flash = Math.exp(-age / 14); if (clockDur > 0) moving = true; }
      }
      walls.push(xOf(c), zOf(r), wallH[p], flash);
    }
    if (walls.send() && (heightChanged || walls.count !== prevCount)) shadowOld = true;
    return moving;
  }

  /* The tree and the way as ribbons, the crystals at the ends of the way, and what pulls the sparks. */
  function buildWay() {
    const { cols, treeSegs: tree, way, beacons, mode } = scene, { hw, hd, unit } = board;
    ribbons.clear();
    crystals.clear();
    if (tree) for (let i = 0; i < tree.length; i += 6) {
      ribbons.push(xOf(tree[i]), zOf(tree[i + 1]), xOf(tree[i + 2]), zOf(tree[i + 3]), unit * 0.54, unit * 0.14, tree[i + 4], tree[i + 5], dark ? 0.96 : 0.12, dark ? 0.98 : 0.16, dark ? 1.0 : 0.24, 0.85);
    }
    if (way && way.length >= 2) {
      const n = way.length - 1, from = scene.wayFrom ?? -1, to = scene.wayTo ?? -1;
      const [r, g, b] = mode === "carve" ? (dark ? [1.0, 0.96, 0.84] : [0.12, 0.16, 0.26]) : okCol;
      const when = (i) => (from < 0 ? -1 : from + ((to - from) * i) / n);
      for (let i = 0; i < n; i++) {
        const a = way[i], z = way[i + 1];
        ribbons.push(xOf(a % cols), zOf(Math.floor(a / cols)), xOf(z % cols), zOf(Math.floor(z / cols)), unit * 0.36, unit * 0.26, when(i), when(i + 1), r, g, b, 0.98);
      }
    }
    pulls = [];
    for (const { p, kind } of beacons || []) {
      const x = xOf(p % cols), z = zOf(Math.floor(p / cols)), size = unit * 1.38, col = kind === "start" ? curCol : okCol;
      crystals.push(x, size * 0.25, z, size, col[0], col[1], col[2], 1);
      pulls.push([x, unit * 1.2, z, 1.25]);
    }
    pull = { speed: 0.78, spread: 2.0, height: 1.5, boundsMin: [-hw, 0.1, -hd], boundsMax: [hw, 1.6, hd] };
    ribbons.send();
    crystals.send();
  }

  function frame(dt) {
    const { gl, post, time, calm, targets: { main } } = stage, { shadow: shade, volume: fill, iso, caustic: shine, wall, floor, rib, beacon } = stage.programs;
    let moving = step(dt), draws = 0;
    frameId++;
    if (clock !== lastClock) { lastClock = clock; fieldOld = wallsOld = true; }
    if (wayOld) { wayOld = false; buildWay(); }
    if (fieldOld) { fieldOld = false; colourCells(); }
    if (wallsOld) { const wallMoving = raiseWalls(dt); if (wallMoving) moving = true; else wallsOld = false; }

    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const eye = [cam.dist * sy * cp, cam.dist * sp, cam.dist * cy * cp];
    const { right, up } = lookAt(eye, [0, 0.05, 0.15], [0, 1, 0], view);
    matMul(perspective(34 * Math.PI / 180, stage.w / Math.max(1, stage.h), 0.3, 60, proj), view, vp);
    invert4(vp, invVP);
    const camera = ({ p, u }) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uVP, false, vp);
      if (u.uEye) gl.uniform3fv(u.uEye, eye);
      if (u.uTime) gl.uniform1f(u.uTime, time);
      if (u.uFrame) gl.uniform1f(u.uFrame, frameId);
    };
    const drawWalls = () => { gl.bindVertexArray(mesh.wall); gl.drawElementsInstanced(gl.TRIANGLES, mesh.wallCount, gl.UNSIGNED_SHORT, 0, walls.count); draws++; };

    // The sparks move in the GPU, around the ends of the way
    if (!calm) { sparks.step(dt, time, pulls, pull); draws++; }

    // The last passes use the first two units, so the textures need their places again
    [shadow, field, caustic, volume].forEach((t, unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex); });

    /* Pass 1: the shadow map, only when the walls or the light changed */
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    if (shadowOld) {
      shadowOld = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo);
      gl.viewport(0, 0, shadow.w, shadow.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      if (walls.count) { gl.useProgram(shade.p); drawWalls(); }
    }

    /* Pass 2: the height of the water, for the marching tetrahedra */
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    if (cubes.count) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, volume.fbo);
      gl.viewport(0, 0, volume.w, volume.h);
      gl.useProgram(fill.p);
      gl.uniform1f(fill.u.uTime, time);
      gl.bindVertexArray(post.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      draws++;
    }

    /* Pass 3: the light that the water throws on the floor, all 5 wavelengths in one instanced draw */
    gl.bindFramebuffer(gl.FRAMEBUFFER, caustic.fbo);
    gl.viewport(0, 0, caustic.w, caustic.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (cubes.count) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(shine.p);
      gl.uniform1f(shine.u.uTime, time);
      gl.bindVertexArray(mesh.caustic);
      gl.drawElementsInstanced(gl.TRIANGLES, mesh.causticCount, gl.UNSIGNED_SHORT, 0, 5);
      draws++;
    }

    /* Pass 4: the scene */
    gl.bindFramebuffer(gl.FRAMEBUFFER, main.fbo);
    gl.viewport(0, 0, main.w, main.h);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.clearColor(edgeCol[0], edgeCol[1], edgeCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    camera(floor);
    gl.uniform2f(floor.u.uSize, main.w, main.h);
    gl.bindVertexArray(mesh.floor);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    draws++;
    if (walls.count) { gl.enable(gl.CULL_FACE); camera(wall); drawWalls(); }

    // The water and the ribbons let the light through, so they do not cover each other
    gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (cubes.count) {
      camera(iso);
      gl.bindVertexArray(mesh.iso);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, cubes.count);
      draws++;
    }
    if (ribbons.count) {
      camera(rib);
      gl.uniform1f(rib.u.uClock, clock);
      gl.bindVertexArray(mesh.rib);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ribbons.count);
      draws++;
    }

    if (crystals.count) {
      gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND);
      camera(beacon);
      gl.bindVertexArray(mesh.beacon);
      gl.drawElementsInstanced(gl.TRIANGLES, mesh.beaconCount, gl.UNSIGNED_SHORT, 0, crystals.count);
      draws++;
    }

    gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    sparks.draw(vp, right, up, time, dark, curCol, okCol, 0.048);
    draws++;
    gl.depthMask(true);

    /* Passes 5 and 6: the temporal filter, then the glow and the tone mapping */
    const picture = post.accumulate(main, !moving ? 0.28 : calm ? 1.0 : 0.65);
    stage.draws = draws + post.present(picture, { glow: dark ? 0.38 : 0.12, threshold: dark ? 0.78 : 1.15, dark });
    return moving;
  }
})();
