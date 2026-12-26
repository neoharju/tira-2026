/* 3D Marble & Obsidian Chessboard WebGL 2 Worker for Chapter 7 (queens).
   Renders twin 4×4 architectural boards with a frosted glass mirror plane (Two solutions)
   or an interactive 4×4..8×8 board with lathe-turned metallic PBR 3D queens, PCF soft shadows,
   volumetric HDR laser threat rays, Kawase dual-filter bloom, and worker-side spring physics.
   Zero main-thread per-frame work; gracefully falls back to SVG when WebGL 2 is unavailable. */
"use strict";
importScripts("./spectral-lib.js?v=2");

(() => {
  const { SPECTRAL_CORE_GLSL, TEMPORAL_CLIP_FS, createTFParticles, CLEAN_GLSL } = self.TiraSpectral;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const PI = Math.PI, TAU = 2 * PI;

  /* ------------------------------------------------------------------- math */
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
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  }

  /* --------------------------------------------------------------- geometry */
  // Sculpted modern architectural chess Queen via smooth surface of revolution + scalloped coronet.
  function buildQueenMesh() {
    // [radius, height] profile from base (y=0) to finial orb (y=1.62)
    const prof = [
      [0.00, 0.00], [0.39, 0.00], [0.40, 0.04], [0.37, 0.09], [0.35, 0.14],
      [0.37, 0.18], [0.32, 0.24], [0.27, 0.34], [0.22, 0.50], [0.185, 0.70],
      [0.175, 0.86], [0.23, 0.94], [0.27, 0.98], [0.22, 1.03], [0.24, 1.12],
      [0.31, 1.24], [0.345, 1.38], [0.31, 1.43], [0.23, 1.38], [0.15, 1.36],
      [0.10, 1.42], [0.125, 1.49], [0.11, 1.56], [0.06, 1.61], [0.00, 1.63],
    ];
    const segs = 32, rings = prof.length;
    const pos = [], nrm = [], idx = [];
    for (let j = 0; j < rings; j++) {
      const [r0, y0] = prof[j];
      const crown = j >= 15 && j <= 18;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * TAU;
        const flute = j >= 7 && j <= 10 ? 1 + 0.032 * Math.cos(12 * a) : 1;
        const scallop = crown ? 0.042 * Math.pow(0.5 + 0.5 * Math.cos(8 * a), 2.2) : 0;
        const r = r0 * flute + (j === 16 ? 0.015 * Math.cos(8 * a) : 0);
        const y = y0 + scallop;
        pos.push(r * Math.cos(a), y, r * Math.sin(a));
        nrm.push(0, 1, 0);
      }
    }
    const stride = segs + 1;
    for (let j = 0; j < rings - 1; j++) {
      for (let i = 0; i < segs; i++) {
        const a = j * stride + i, b = a + 1, c = a + stride, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    // Accumulate smooth area-weighted vertex normals
    const acc = new Float32Array(pos.length);
    for (let k = 0; k < idx.length; k += 3) {
      const i0 = idx[k] * 3, i1 = idx[k + 1] * 3, i2 = idx[k + 2] * 3;
      const e1x = pos[i1] - pos[i0], e1y = pos[i1 + 1] - pos[i0 + 1], e1z = pos[i1 + 2] - pos[i0 + 2];
      const e2x = pos[i2] - pos[i0], e2y = pos[i2 + 1] - pos[i0 + 1], e2z = pos[i2 + 2] - pos[i0 + 2];
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      for (const q of [i0, i1, i2]) { acc[q] += nx; acc[q + 1] += ny; acc[q + 2] += nz; }
    }
    for (let i = 0; i < pos.length; i += 3) {
      const l = Math.hypot(acc[i], acc[i + 1], acc[i + 2]) || 1;
      nrm[i] = acc[i] / l; nrm[i + 1] = acc[i + 1] / l; nrm[i + 2] = acc[i + 2] / l;
    }
    // Weld seam normals
    for (let j = 0; j < rings; j++) {
      const a = (j * stride) * 3, b = (j * stride + segs) * 3;
      const nx = nrm[a] + nrm[b], ny = nrm[a + 1] + nrm[b + 1], nz = nrm[a + 2] + nrm[b + 2], l = Math.hypot(nx, ny, nz) || 1;
      nrm[a] = nrm[b] = nx / l; nrm[a + 1] = nrm[b + 1] = ny / l; nrm[a + 2] = nrm[b + 2] = nz / l;
    }
    const vtx = new Float32Array((pos.length / 3) * 6);
    for (let i = 0, p = 0; i < pos.length; i += 3, p += 6) {
      vtx[p] = pos[i]; vtx[p + 1] = pos[i + 1]; vtx[p + 2] = pos[i + 2];
      vtx[p + 3] = nrm[i]; vtx[p + 4] = nrm[i + 1]; vtx[p + 5] = nrm[i + 2];
    }
    return { vtx, idx: new Uint16Array(idx) };
  }

  // Unit beveled box [-0.5, 0.5] in X/Z, [0, 1] in Y with chamfered top rim for crisp specular catchlights.
  function buildBevelBox() {
    const b = 0.045, y0 = 0, y1 = 1 - b, y2 = 1;
    const o = 0.5, in_ = 0.5 - b;
    const verts = [], tris = [];
    const quad = (p0, p1, p2, p3, n) => {
      const base = verts.length / 6;
      for (const p of [p0, p1, p2, p3]) verts.push(p[0], p[1], p[2], n[0], n[1], n[2]);
      tris.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    // Top face
    quad([-in_, y2, -in_], [-in_, y2, in_], [in_, y2, in_], [in_, y2, -in_], [0, 1, 0]);
    // 4 chamfered bevel strips
    const bn = 0.70710678;
    quad([-in_, y2, in_], [-o, y1, o], [o, y1, o], [in_, y2, in_], [0, bn, bn]);
    quad([in_, y2, -in_], [o, y1, -o], [-o, y1, -o], [-in_, y2, -in_], [0, bn, -bn]);
    quad([in_, y2, in_], [o, y1, o], [o, y1, -o], [in_, y2, -in_], [bn, bn, 0]);
    quad([-in_, y2, -in_], [-o, y1, -o], [-o, y1, o], [-in_, y2, in_], [-bn, bn, 0]);
    // 4 vertical walls
    quad([-o, y1, o], [-o, y0, o], [o, y0, o], [o, y1, o], [0, 0, 1]);
    quad([o, y1, -o], [o, y0, -o], [-o, y0, -o], [-o, y1, -o], [0, 0, -1]);
    quad([o, y1, o], [o, y0, o], [o, y0, -o], [o, y1, -o], [1, 0, 0]);
    quad([-o, y1, -o], [-o, y0, -o], [-o, y0, o], [-o, y1, o], [-1, 0, 0]);
    return { vtx: new Float32Array(verts), idx: new Uint16Array(tris) };
  }

  /* ---------------------------------------------------------------- shaders */
  const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;
  const PBR_LIB = `${SPECTRAL_CORE_GLSL}
const float PI = 3.14159265;
float sat(float x) { return clamp(x, 0., 1.); }
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash21(i), hash21(i + vec2(1., 0.)), f.x), mix(hash21(i + vec2(0., 1.)), hash21(i + vec2(1., 1.)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0., a = .5;
  for (int i = 0; i < 4; i++) { s += a * noise2(p); p = mat2(.8, .6, -.6, .8) * p * 2.04 + 7.1; a *= .5; }
  return s;
}
float D_GGX(float nh, float r) { float a = r * r, a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / max(PI * d * d, 1e-5); }
float G_Smith(float nv, float nl, float r) { float k = (r + 1.) * (r + 1.) * .125; return (nv / (nv * (1. - k) + k)) * (nl / (nl * (1. - k) + k)); }
vec3 F_Schlick(float ct, vec3 F0) { return F0 + (1. - F0) * pow(sat(1. - ct), 5.); }

uniform sampler2DShadow uShadow;
uniform sampler2D uCausticMap;
uniform mat4 uLightVP;
uniform vec3 uSunDir, uSunCol, uSkyCol, uGroundCol, uEye, uEdgeCol;
uniform float uDark, uTime, uFrame;

vec3 sampleBoardCaustic(vec3 wp) {
  vec2 uv = wp.xz / vec2(10.8, 7.2) + 0.5;
  if (uv.x < 0.002 || uv.x > 0.998 || uv.y < 0.002 || uv.y > 0.998) return vec3(0.);
  vec3 xyz = texture(uCausticMap, uv).rgb;
  return xyzToLinearRGB(xyz);
}

// Analytical studio IBL reflection (overhead softbox + horizon studio bands)
vec3 envLight(vec3 R, float rough) {
  float h = clamp(R.y * .5 + .5, 0., 1.);
  vec3 base = mix(uGroundCol, uSkyCol, smoothstep(.2, .85, h));
  // Overhead architectural studio softboxes
  float box1 = smoothstep(.74 - .38 * rough, .96, dot(R, normalize(vec3(-.38, .86, .34))));
  float box2 = smoothstep(.78 - .40 * rough, .97, dot(R, normalize(vec3(.55, .68, -.48))));
  float band = exp(-abs(R.y - .16) * mix(9., 2.2, rough)) * .38;
  vec3 warm = uDark > .5 ? vec3(1.15, .98, .82) : vec3(1.15, 1.12, 1.06);
  vec3 cool = uDark > .5 ? vec3(.52, .72, 1.15) : vec3(.78, .88, 1.05);
  return base + warm * box1 * (uDark > .5 ? 1.55 : 1.1) + cool * box2 * (uDark > .5 ? .95 : .7) + cool * band * .5;
}

// 16-tap rotated Vogel-disk PCF soft shadow
float sampleShadow(vec3 wp, vec3 n) {
  vec4 lp = uLightVP * vec4(wp + n * .018, 1.);
  vec3 sc = lp.xyz / lp.w * .5 + .5;
  if (sc.x < 0. || sc.x > 1. || sc.y < 0. || sc.y > 1. || sc.z > 1.) return 1.;
  float ang = hash21(gl_FragCoord.xy) * 6.2831853, ca = cos(ang), sa = sin(ang);
  mat2 rot = mat2(ca, -sa, sa, ca);
  float sum = 0., rad = 2.6 / 1024.;
  for (int i = 0; i < 16; i++) {
    float r = sqrt((float(i) + .5) / 16.), th = float(i) * 2.3999632;
    vec2 off = rot * (vec2(cos(th), sin(th)) * r * rad);
    sum += texture(uShadow, vec3(sc.xy + off, sc.z - .0014));
  }
  return sum / 16.;
}

vec3 shadePBR(vec3 wp, vec3 N, vec3 albedo, float metal, float rough, float ao, float sh) {
  vec3 V = normalize(uEye - wp);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(V + L);
  float nv = max(dot(N, V), .001), nl = sat(dot(N, L)), nh = sat(dot(N, H)), hv = sat(dot(H, V));
  vec3 F0 = mix(vec3(.04), albedo, metal);
  vec3 F = F_Schlick(hv, F0);
  float D = D_GGX(nh, rough), G = G_Smith(nv, nl, rough);
  vec3 spec = (D * G * F) / max(4. * nv * nl, .001);
  vec3 kd = (1. - F) * (1. - metal);
  vec3 direct = (kd * albedo / PI + spec) * uSunCol * nl * sh;
  // Rim / fill light from opposite side
  vec3 L2 = normalize(vec3(-.62, .48, -.62));
  float nl2 = sat(dot(N, L2));
  vec3 fill = (kd * albedo / PI) * uSkyCol * nl2 * .42;
  // Studio IBL
  vec3 R = reflect(-V, N);
  vec3 F_env = F_Schlick(nv, F0);
  vec3 iblDiff = (1. - F_env) * (1. - metal) * albedo * mix(uGroundCol, uSkyCol, N.y * .5 + .5) * .68;
  vec3 iblSpec = F_env * envLight(R, rough) * (1. - rough * .55);
  return (direct + fill + (iblDiff + iblSpec) * ao);
}
`;

  // Multi-Band Photon-Grid Jacobian Caustics Pass:
  // Refracts light rays through the 3D lathe crystal queens per wavelength (Cauchy n(λ)),
  // projects exit points onto the chessboard plane y=0.14, computes Jacobian area concentration
  // via dFdx/dFdy, and additively splats CIE 1931 XYZ energy into an RGBA16F caustic texture.
  const CAUSTIC_VS = `${HEAD}${SPECTRAL_CORE_GLSL}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aInst0; // pos.xyz, scale
layout(location=3) in vec4 aInst1; // glow, state, opacity, hover
uniform vec3 uSunDir;
uniform float uLambdaNm;
out vec3 vOrigPos;
out vec3 vHitPos;
flat out vec4 vInfo;
void main() {
  vec3 wp = aPos * aInst0.w + aInst0.xyz;
  vec3 N = normalize(aNrm);
  vec3 I = normalize(-uSunDir);
  float ior = cauchyIOR(uLambdaNm, CAUCHY_DIAMOND);
  // Entry refraction + simulated second-interface bend through curved lathe cross-section
  vec3 T1;
  refractSnell(I, dot(I, N) < 0. ? N : -N, 1.0 / ior, T1);
  vec3 exitN = normalize(vec3(-N.x * .65, -0.55, -N.z * .65));
  vec3 T2;
  if (!refractSnell(T1, exitN, ior, T2)) T2 = normalize(T1 + vec3(0., -0.5, 0.));
  float tHit = max((0.14 - wp.y) / min(T2.y, -0.18), 0.0);
  vec3 hit = wp + T2 * min(tHit, 3.8);
  vOrigPos = wp;
  vHitPos = hit;
  vInfo = aInst1;
  vec2 ndc = (hit.xz / vec2(5.4, 3.6));
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;
  const CAUSTIC_FS = `${HEAD}${SPECTRAL_CORE_GLSL}
uniform float uLambdaNm, uBands, uDark;
in vec3 vOrigPos;
in vec3 vHitPos;
flat in vec4 vInfo;
out vec4 o;
void main() {
  float oldArea = length(cross(dFdx(vOrigPos), dFdy(vOrigPos)));
  float newArea = length(cross(dFdx(vHitPos), dFdy(vHitPos)));
  // Explicit photon-grid Jacobian concentration ratio (incident area / exit area)
  float conc = clamp(oldArea / max(newArea, 1e-4), 0.0, 5.5);
  float energy = conc * (0.28 + 0.52 * vInfo.x + 0.25 * vInfo.w) * vInfo.z;
  vec3 xyz = spectralWeightXYZ(uLambdaNm, uBands) * energy * (uDark > .5 ? 1.45 : 0.85);
  o = vec4(xyz, 0.0);
}`;

  // Shadow depth shader (supports instanced boxes and instanced queens)
  const SH_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=2) in vec4 aInst0; // pos.xyz, scaleX/uniformScale
layout(location=3) in vec4 aInst1; // scaleY, scaleZ, flags, extra
uniform mat4 uLightVP;
uniform float uUniformScale;
void main() {
  vec3 s = uUniformScale > .5 ? vec3(aInst0.w) : vec3(aInst0.w, aInst1.x, aInst1.y);
  vec3 wp = aPos * s + aInst0.xyz;
  gl_Position = uLightVP * vec4(wp, 1.);
}`;
  const SH_FS = `${HEAD}void main() {}`;

  // Instanced beveled box shader (tiles + architectural frames)
  const BOX_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aInst0; // pos.xyz, sx
layout(location=3) in vec4 aInst1; // sy, sz, kind (0 light tile, 1 dark tile, 2 frame, 3 pedestal), dim
layout(location=4) in vec4 aInst2; // glowRGB, glowAmt
uniform mat4 uVP;
out vec3 vW, vN, vLocal;
flat out vec4 vMeta, vGlow;
void main() {
  vec3 s = vec3(aInst0.w, aInst1.x, aInst1.y);
  vW = aPos * s + aInst0.xyz;
  vN = normalize(aNrm / s);
  vLocal = aPos;
  vMeta = vec4(aInst1.z, aInst1.w, aInst0.x, aInst0.z);
  vGlow = aInst2;
  gl_Position = uVP * vec4(vW, 1.);
}`;
  const BOX_FS = `${HEAD}${PBR_LIB}
in vec3 vW, vN, vLocal;
flat in vec4 vMeta, vGlow;
out vec4 o;
void main() {
  float kind = vMeta.x, dim = vMeta.y;
  vec3 N = normalize(vN);
  vec3 albedo; float metal = 0., rough = .26;
  vec2 uv = vW.xz * 1.45 + vMeta.zw * .37;
  if (kind < .5) {
    // Light tile: veined marble (alabaster in light theme, cool moonstone slate-ivory in dark theme)
    float vein = sin(uv.x * 3.8 + uv.y * 2.1 + 4.2 * fbm(uv * 1.7));
    float v2 = smoothstep(.78, .98, abs(vein));
    vec3 base = uDark > .5 ? vec3(.22, .27, .37) : vec3(.90, .89, .86);
    vec3 streak = uDark > .5 ? vec3(.33, .40, .54) : vec3(.74, .75, .78);
    albedo = mix(base, streak, v2 * .52);
    rough = mix(.18, .28, v2);
  } else if (kind < 1.5) {
    // Dark tile: polished volcanic obsidian / dark slate
    float grain = fbm(uv * 3.4);
    albedo = uDark > .5 ? mix(vec3(.048, .062, .105), vec3(.085, .108, .165), grain) : mix(vec3(.24, .28, .35), vec3(.30, .35, .43), grain);
    rough = mix(.14, .24, grain);
  } else {
    // Architectural brushed brass / anodized bronze board frame
    float br = noise2(vec2(vW.x * 38., vW.z * 38.));
    albedo = uDark > .5 ? mix(vec3(.42, .34, .20), vec3(.54, .44, .27), br) : mix(vec3(.50, .44, .34), vec3(.62, .56, .45), br);
    metal = .82; rough = .30;
  }
  albedo *= mix(1., uDark > .5 ? .42 : .72, dim);
  float sh = sampleShadow(vW, N);
  float edgeAO = mix(.82, 1., smoothstep(0., .16, vLocal.y));
  vec3 col = shadePBR(vW, N, albedo, metal, rough, edgeAO, sh);
  // Physically ordered multi-band spectral caustics projected from crystal queens onto marble/obsidian tiles
  float topMask = smoothstep(.45, .95, N.y);
  vec3 caust = sampleBoardCaustic(vW) * topMask * mix(1., .35, dim);
  col += caust * (uDark > .5 ? 1.15 : .58);
  // Luminous backlit tile glow (threat / hover / conflict / solution)
  float rim = smoothstep(.18, .48, max(abs(vLocal.x), abs(vLocal.z)));
  float gAmt = vGlow.a;
  if (gAmt > .005) {
    vec3 gCol = vGlow.rgb;
    float pulse = .92 + .08 * sin(uTime * 3.5);
    col = mix(col, col * .45 + gCol * (uDark > .5 ? .82 : .56), gAmt * topMask * .72);
    col += gCol * gAmt * (topMask * (.35 + 1.15 * rim) + .22 * (1. - topMask)) * (uDark > .5 ? 1.55 : .55) * pulse;
  }
  o = vec4(max(col, 0.), 1.);
}`;

  // Instanced 3D lathe-turned PBR Queen shader
  const QUEEN_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aInst0; // pos.xyz, scale
layout(location=3) in vec4 aInst1; // glow, state (0 normal, 1 active, 2 conflict, 3 win), opacity, hover
uniform mat4 uVP;
out vec3 vW, vN;
flat out vec4 vInfo;
void main() {
  vW = aPos * aInst0.w + aInst0.xyz;
  vN = normalize(aNrm);
  vInfo = aInst1;
  gl_Position = uVP * vec4(vW, 1.);
}`;
  const QUEEN_FS = `${HEAD}${PBR_LIB}
in vec3 vW, vN;
flat in vec4 vInfo;
out vec4 o;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uEye - vW);
  vec3 L = normalize(uSunDir);
  float glow = vInfo.x, state = vInfo.y, op = vInfo.z, hov = vInfo.w;
  float sh = sampleShadow(vW, N);
  float hAO = mix(.66, 1., smoothstep(0., .55, vW.y));

  // Optical Crystal / Champagne-Gold Diamond Queens:
  // Full stratified spectral Cauchy dispersion (395-705 nm -> CIE 1931 XYZ)
  // + explicit 2-bounce internal reflection + critical-angle TIR + Beer-Lambert absorbance
  vec3 glassTint = uDark > .5 ? vec3(.98, .82, .44) : vec3(.92, .74, .34);
  if (state > 0.5 && state < 1.5) glassTint = vec3(.48, .84, 1.0);       // active sapphire crystal
  else if (state > 1.5 && state < 2.5) glassTint = vec3(1.0, .28, .26);  // conflict ruby crystal
  else if (state > 2.5) glassTint = vec3(.34, .96, .62);                 // victory emerald crystal

  vec3 sigma = tintToAbsorption(glassTint, uDark > .5 ? 0.92 : 1.15);
  float jitter = specHash(gl_FragCoord.xy, uFrame);
  vec3 xyzAcc = vec3(0.);
  vec3 reflSpec = vec3(0.);

  for (int i = 0; i < 5; i++) {
    float lam = stratifiedLambda(i, 5, jitter);
    float ior = cauchyIOR(lam, CAUCHY_DIAMOND);
    float F1 = fresnelDielectric(max(dot(N, V), 0.001), 1.0, ior);
    vec3 wXYZ = spectralWeightXYZ(lam, 5.0);

    // Primary surface specular reflection (diamond dispersion sparkle)
    vec3 R0 = reflect(-V, N);
    vec3 env0 = envLight(R0, 0.06);
    float sunSpec0 = pow(sat(dot(R0, L)), 140.0) * 3.8 * sh;
    xyzAcc += wXYZ * F1 * (dot(env0, vec3(.299, .587, .114)) + sunSpec0);

    // Entry refraction into sculpted lathe volume
    vec3 T1;
    refractSnell(-V, N, 1.0 / ior, T1);
    // Approximate chord length across lathe cross-section + opposite facet normal
    float chord = 0.22 + 0.36 * (1.0 - abs(N.y));
    vec3 backN = normalize(vec3(-N.x * 0.92 - T1.x * 0.25, -N.y * 0.42 + 0.22, -N.z * 0.92 - T1.z * 0.25));
    vec3 T2;
    bool exit1 = refractSnell(T1, -backN, ior, T2);
    float pathLen = chord;
    vec3 finalDir = T2;

    if (!exit1) {
      // Explicit Total Internal Reflection (TIR) bounce #1 inside the crystal!
      vec3 B1 = reflect(T1, backN);
      pathLen += chord * 0.85;
      vec3 backN2 = normalize(vec3(N.z, -0.35, -N.x));
      vec3 T3;
      if (!refractSnell(B1, -backN2, ior, T3)) {
        // Bounce #2 TIR: deep internal diamond fire catching overhead softboxes
        finalDir = reflect(B1, backN2);
        pathLen += chord * 0.65;
      } else {
        finalDir = T3;
      }
    }
    vec3 envIn = envLight(finalDir, 0.10);
    float sunFire = pow(sat(dot(finalDir, L)), 48.0) * 3.2 * (0.4 + 0.6 * sh);
    // Floor bounce when refracted ray aims downward onto the marble board
    float floorHit = smoothstep(0.05, -0.65, finalDir.y);
    float radI = mix(dot(envIn, vec3(.299, .587, .114)) * 1.15 + sunFire, (uDark > .5 ? 0.45 : 0.92), floorHit * 0.55);
    if (!exit1) radI *= 1.55; // TIR facets blaze with prismatic fire
    xyzAcc += wXYZ * (1.0 - F1) * radI;
  }

  vec3 spectralCrystal = xyzToLinearRGB(xyzAcc) * beerLambert(sigma, 0.52) * hAO;
  // Blend crystal interior with subtle satin gold filigree base so silhouette reads crisply in both themes
  vec3 baseMetal = shadePBR(vW, N, glassTint, 0.65, 0.14, hAO, sh);
  vec3 col = mix(baseMetal, spectralCrystal, uDark > .5 ? 0.78 : 0.68);
  // Add crisp GGX crown specular highlight + Fresnel spectral rim
  vec3 H = normalize(V + L);
  float spec = pow(sat(dot(N, H)), 180.0) * 1.8 * sh;
  float fres = pow(1. - sat(dot(N, V)), 3.0);
  vec3 rimCol = state > 1.5 && state < 2.5 ? vec3(1.5, .28, .24) : state > 2.5 ? vec3(.25, 1.3, .65) : vec3(.55, .92, 1.6);
  col += vec3(spec) + rimCol * fres * (0.25 + glow * 1.45 + hov * .9) * (uDark > .5 ? 1.25 : .55);
  col += glassTint * glow * (uDark > .5 ? .26 : .08);
  o = vec4(max(col, 0.), op);
}`;

  // Reflective studio floor with radial fade into page card (--fig) and soft board contact shadows
  const FLOOR_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
uniform mat4 uVP;
out vec3 vW;
void main() {
  vW = vec3(aQuad.x * 18., 0., aQuad.y * 14.);
  gl_Position = uVP * vec4(vW, 1.);
}`;
  const FLOOR_FS = `${HEAD}${PBR_LIB}
uniform vec4 uBoardRect[2]; // cx, cz, halfW, halfD
uniform int uBoards;
uniform vec2 uSize;
in vec3 vW;
out vec4 o;
void main() {
  vec3 N = vec3(0., 1., 0.);
  float sh = sampleShadow(vW, N);
  // Soft architectural contact shadow under each board slab
  float ao = 1.;
  for (int i = 0; i < 2; i++) {
    if (i >= uBoards) break;
    vec2 q = abs(vW.xz - uBoardRect[i].xy) - uBoardRect[i].zw;
    float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
    ao *= mix(.26, 1., smoothstep(-.08, .55, d));
  }
  vec3 base = uDark > .5 ? vec3(.018, .026, .048) : vec3(.86, .89, .93);
  vec3 col = shadePBR(vW, N, base, .05, .36, ao, sh);
  // Subtle micro dot grid on studio floor
  vec2 cell = abs(fract(vW.xz * 1.6 + .5) - .5);
  float dotA = (1. - smoothstep(.03, .065, length(cell))) * (uDark > .5 ? .18 : .14);
  col += (uDark > .5 ? vec3(.08, .12, .22) : vec3(-.06, -.06, -.05)) * dotA * ao;
  // Smooth fade near canvas borders into --fig
  vec2 scr = gl_FragCoord.xy / uSize;
  vec2 rim = min(scr, 1. - scr) * uSize / 46.;
  float inside = smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));
  float rad = 1. - smoothstep(4.5, 11.5, length(vW.xz * vec2(.65, 1.)));
  col = mix(uEdgeCol, col, inside * rad);
  o = vec4(max(col, 0.), 1.);
}`;

  // Volumetric HDR attack rays & conflict arcs (additive glowing ribbons in 3D space)
  const BEAM_VS = `${HEAD}
layout(location=0) in vec2 aQuad; // x in [0,1] along beam, y in [-1,1] across
layout(location=1) in vec4 aStart; // xyz, width
layout(location=2) in vec4 aEnd;   // xyz, arcHeight
layout(location=3) in vec4 aCol;   // rgb, alpha
uniform mat4 uVP;
uniform vec3 uEye;
out vec2 vUV;
flat out vec4 vCol;
void main() {
  float t = aQuad.x;
  vec3 p = mix(aStart.xyz, aEnd.xyz, t);
  p.y += aEnd.w * 4. * t * (1. - t);
  vec3 tang = normalize(aEnd.xyz - aStart.xyz + vec3(0., aEnd.w * 4. * (1. - 2. * t), 0.));
  vec3 view = normalize(uEye - p);
  vec3 side = normalize(cross(tang, view));
  vec3 wp = p + side * (aQuad.y * aStart.w);
  vUV = vec2(t, aQuad.y);
  vCol = aCol;
  gl_Position = uVP * vec4(wp, 1.);
}`;
  const BEAM_FS = `${HEAD}
uniform float uTime, uDark;
in vec2 vUV;
flat in vec4 vCol;
out vec4 o;
void main() {
  float core = exp(-abs(vUV.y) * 5.2);
  float halo = exp(-abs(vUV.y) * 1.9) * .45;
  float ends = smoothstep(0., .06, vUV.x) * smoothstep(1., .92, vUV.x);
  float wave = .78 + .32 * sin(vUV.x * 16. - uTime * 7.5);
  float k = (core + halo) * ends * wave * vCol.a;
  if (k < .004) discard;
  vec3 c = vCol.rgb * (uDark > .5 ? 2.1 : 1.05) + vec3(core * .55);
  o = vec4(c * k, k);
}`;

  // Frosted refractive vertical glass mirror divider between the twin 4×4 solutions
  const MIRROR_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
uniform mat4 uVP;
uniform float uRise;
out vec2 vUV;
out vec3 vW;
void main() {
  vec2 q = aQuad * .5 + .5;
  vUV = q;
  vW = vec3(0., mix(.02, 2.05 * uRise, q.y), mix(-2.15, 2.15, q.x));
  gl_Position = uVP * vec4(vW, 1.);
}`;
  const MIRROR_FS = `${HEAD}${SPECTRAL_CORE_GLSL}
uniform vec3 uEye, uSunDir;
uniform float uDark, uRise, uTime;
in vec2 vUV;
in vec3 vW;
out vec4 o;
void main() {
  if (uRise < .01) discard;
  vec3 V = normalize(uEye - vW);
  float fres = fresnelDielectric(abs(V.x), 1.0, 1.58);
  float border = smoothstep(.445, .50, max(abs(vUV.x - .5), abs(vUV.y - .5)));
  // Volumetric caustic light shaft & Cauchy prismatic sheen across the glass prism mirror
  float sheen = exp(-pow((vUV.x * .72 + vUV.y * .48 - .60 - .08 * sin(uTime * .9)) * 6.5, 2.)) * .48;
  float shaft = hgPhase(dot(V, normalize(uSunDir)), .52) * smoothstep(0., .4, vUV.y) * smoothstep(1., .2, vUV.y) * .85;
  vec3 prism = xyzToLinearRGB(spectralWeightXYZ(420. + 260. * fract(vUV.x * 1.4 + vUV.y * .6 + uTime * .04), 1.));
  vec3 tint = uDark > .5 ? vec3(.46, .62, 1.15) : vec3(.38, .48, .92);
  float a = uRise * (.15 + .36 * fres + .52 * border + sheen * .45);
  vec3 c = tint * (.55 + 1.45 * border) + prism * (border * 1.1 + sheen * 1.25 + shaft * .65) * (uDark > .5 ? 1.25 : .55);
  o = vec4(c * a, a);
}`;

  // Fullscreen triangle + Kawase dual-filter bloom + ACES filmic tone map
  const FULL_VS = `${HEAD}
out vec2 vUV;
void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
  const DOWN_FS = `${HEAD}
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uThresh; in vec2 vUV; out vec4 o;
vec3 s(vec2 q) { vec3 c = texture(uTex, clamp(q, uTexel, 1. - uTexel)).rgb; return uThresh > 0. ? c * smoothstep(uThresh, uThresh * 1.85, max(max(c.r, c.g), c.b)) : c; }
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
    vec2 rim = min(vUV, 1. - vUV) * uSize / 34.;
    c += texture(uBloom, vUV).rgb * uBloomK * smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));
  }
  c = uDark > .5 ? aces(c * 1.08) : clamp(c / (1. + .22 * max(c - .85, 0.)), 0., 1.);
  c = srgb(clean(c)) + (hash(gl_FragCoord.xy) - .5) / 360.;
  o = vec4(clamp(c, 0., 1.), 1.);
}`;

  /* ------------------------------------------------------------------ state */
  let canvas = null, gl = null, progs = null, meshes = null, bufs = null, vaos = null, fbos = null, particles = null;
  let w = 860, h = 376, dpr = 1, dark = true, calm = false, visible = true, drawn = false, hdr = false;
  let edgeCol = [0.04, 0.06, 0.10], accentCur = [0.22, 0.56, 1.0], accentBad = [0.95, 0.24, 0.24], accentOk = [0.16, 0.80, 0.45], accentGold = [0.98, 0.72, 0.18];
  let scene = { mode: "two", n: 4, boards: [], mirror: 0, hover: null, phone: false };
  let cam = { yaw: 0, pitch: 0.74, dist: 10.6, tx: 0, tz: 0.2 };
  let goal = { yaw: 0, pitch: 0.74, dist: 10.6, tx: 0, tz: 0.2 };
  let mirrorVal = 0, frameIdx = 0, histIdx = 0, histValid = false;
  let prevCam = [0, 0, 0, 0, 0];
  let queenSprings = new Map(); // key -> { y, vy, glow, x, z, op }
  let tileGlows = new Map();    // key -> [r, g, b, a]
  let lastVP = null, lastInvVP = null, lastEye = [0, 7, 8];
  let raf = 0, lastT = 0, timeSec = 0;
  const stats = { frames: 0, drawCalls: 0, cpu: [], gaps: [], lastTs: 0 };

  function compile(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(sh) || "shader compile error");
      }
      gl.attachShader(p, sh);
      gl.deleteShader(sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(p) || "program link error");
    }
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
    if (fbos) {
      for (const f of fbos.all) {
        if (f.tex) gl.deleteTexture(f.tex);
        if (f.depth) gl.deleteRenderbuffer(f.depth);
        if (f.fbo) gl.deleteFramebuffer(f.fbo);
      }
    }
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
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);

    const main = makeRT(W, H, true);
    const caustic = makeRT(512, 512, false);
    const hist = [makeRT(W, H, false), makeRT(W, H, false)];
    const bloom = [makeRT(W >> 1, H >> 1, false), makeRT(W >> 2, H >> 2, false), makeRT(W >> 3, H >> 3, false), makeRT(W >> 4, H >> 4, false)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    histValid = false;
    fbos = { w: W, h: H, main, caustic, hist, shadow: { fbo: shFbo, tex: shTex, w: 1024, h: 1024 }, bloom, all: [main, caustic, ...hist, { fbo: shFbo, tex: shTex }, ...bloom] };
  }

  function setupGL() {
    gl = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("no WebGL 2 in queens worker");
    hdr = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    if (hdr) {
      const probeTex = makeTex(4, 4, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR, false);
      const probeFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, probeFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, probeTex, 0);
      hdr = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(probeFbo);
      gl.deleteTexture(probeTex);
    }
    progs = {
      shadow: compile(SH_VS, SH_FS),
      caustic: compile(CAUSTIC_VS, CAUSTIC_FS),
      box: compile(BOX_VS, BOX_FS),
      queen: compile(QUEEN_VS, QUEEN_FS),
      floor: compile(FLOOR_VS, FLOOR_FS),
      beam: compile(BEAM_VS, BEAM_FS),
      mirror: compile(MIRROR_VS, MIRROR_FS),
      temporal: compile(FULL_VS, TEMPORAL_CLIP_FS),
      down: compile(FULL_VS, DOWN_FS),
      up: compile(FULL_VS, UP_FS),
      out: compile(FULL_VS, OUT_FS),
    };
    particles = createTFParticles(gl, 768, [-4.5, 0.22, -2.5], [4.5, 2.3, 2.5]);
    const qMesh = buildQueenMesh(), bMesh = buildBevelBox();
    const mkBuf = (data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b; };
    bufs = {
      quad: mkBuf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])),
      beamQuad: mkBuf(new Float32Array([0, -1, 1, -1, 0, 1, 1, 1])),
      qV: mkBuf(qMesh.vtx), qI: mkBuf(qMesh.idx, gl.ELEMENT_ARRAY_BUFFER), qCount: qMesh.idx.length,
      bV: mkBuf(bMesh.vtx), bI: mkBuf(bMesh.idx, gl.ELEMENT_ARRAY_BUFFER), bCount: bMesh.idx.length,
      boxInst: gl.createBuffer(), queenInst: gl.createBuffer(), beamInst: gl.createBuffer(),
    };
    const setupMeshInst = (vBuf, iBuf, instBuf, vec4Count) => {
      const v = gl.createVertexArray();
      gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, vBuf);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuf);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      for (let i = 0; i < vec4Count; i++) {
        gl.enableVertexAttribArray(2 + i);
        gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, vec4Count * 16, i * 16);
        gl.vertexAttribDivisor(2 + i, 1);
      }
      return v;
    };
    vaos = {
      box: setupMeshInst(bufs.bV, bufs.bI, bufs.boxInst, 3),
      queen: setupMeshInst(bufs.qV, bufs.qI, bufs.queenInst, 2),
      floor: gl.createVertexArray(),
      beam: gl.createVertexArray(),
      full: gl.createVertexArray(),
    };
    gl.bindVertexArray(vaos.floor);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.quad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(vaos.beam);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.beamQuad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.beamInst);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
    resize();
  }

  function resize() {
    if (!gl || !canvas) return;
    const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W; canvas.height = H;
      makeTargets(W, H);
    }
  }

  /* ------------------------------------------------------------ layout/scene */
  // Board placement in 3D world space: returns array of { cx, cz, size, n, cell }
  function boardLayouts() {
    if (scene.mode === "two") {
      const gap = scene.phone ? 2.15 : 2.38, size = scene.phone ? 3.55 : 3.80;
      return [
        { cx: -gap, cz: 0, size, n: 4, cell: size / 4 },
        { cx: gap, cz: 0, size, n: 4, cell: size / 4 },
      ];
    }
    const size = scene.phone ? 4.4 : 4.65;
    return [{ cx: 0, cz: 0, size, n: scene.n || 8, cell: size / (scene.n || 8) }];
  }

  function defaultCam() {
    if (scene.mode === "two") {
      return scene.phone
        ? { yaw: 0, pitch: 0.92, dist: 12.2, tx: 0, tz: 0.15 }
        : { yaw: 0, pitch: 0.72, dist: 9.8, tx: 0, tz: 0.18 };
    }
    return scene.phone
      ? { yaw: -0.14, pitch: 0.80, dist: 9.4, tx: 0, tz: 0.12 }
      : { yaw: -0.18, pitch: 0.74, dist: 8.8, tx: 0, tz: 0.12 };
  }

  function squareCenter(L, r, c) {
    return [L.cx + (c - (L.n - 1) * 0.5) * L.cell, L.cz + (r - (L.n - 1) * 0.5) * L.cell];
  }

  function pickAt(px, py) {
    if (!lastInvVP) return null;
    const nx = (px / w) * 2 - 1, ny = 1 - (py / h) * 2;
    const unproj = (z) => {
      const m = lastInvVP;
      const x = m[0] * nx + m[4] * ny + m[8] * z + m[12];
      const y = m[1] * nx + m[5] * ny + m[9] * z + m[13];
      const zz = m[2] * nx + m[6] * ny + m[10] * z + m[14];
      const ww = m[3] * nx + m[7] * ny + m[11] * z + m[15];
      return [x / ww, y / ww, zz / ww];
    };
    const p0 = unproj(-1), p1 = unproj(1), d = sub(p1, p0);
    if (Math.abs(d[1]) < 1e-5) return null;
    const t = (0.14 - p0[1]) / d[1];
    if (t < 0) return null;
    const hx = p0[0] + d[0] * t, hz = p0[2] + d[2] * t;
    const layouts = boardLayouts();
    for (let bi = 0; bi < layouts.length; bi++) {
      const L = layouts[bi], half = L.size * 0.5;
      if (Math.abs(hx - L.cx) <= half && Math.abs(hz - L.cz) <= half) {
        const c = clamp(Math.floor((hx - (L.cx - half)) / L.cell), 0, L.n - 1);
        const r = clamp(Math.floor((hz - (L.cz - half)) / L.cell), 0, L.n - 1);
        return { b: bi, r, c };
      }
    }
    return null;
  }

  /* --------------------------------------------------------------- rendering */
  function setCommonUniforms(u, vp, lightVP, eye) {
    const sunDir = norm(dark ? [-0.46, 0.86, 0.42] : [-0.42, 0.90, 0.46]);
    const sunCol = dark ? [2.15, 1.98, 1.82] : [2.35, 2.28, 2.16];
    const skyCol = dark ? [0.18, 0.28, 0.52] : [0.74, 0.82, 0.94];
    const groundCol = dark ? [0.05, 0.06, 0.10] : [0.46, 0.44, 0.42];
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, vp);
    if (u.uLightVP) gl.uniformMatrix4fv(u.uLightVP, false, lightVP);
    if (u.uSunDir) gl.uniform3fv(u.uSunDir, sunDir);
    if (u.uSunCol) gl.uniform3fv(u.uSunCol, sunCol);
    if (u.uSkyCol) gl.uniform3fv(u.uSkyCol, skyCol);
    if (u.uGroundCol) gl.uniform3fv(u.uGroundCol, groundCol);
    if (u.uEye) gl.uniform3fv(u.uEye, eye);
    if (u.uEdgeCol) gl.uniform3fv(u.uEdgeCol, edgeCol);
    if (u.uDark) gl.uniform1f(u.uDark, dark ? 1 : 0);
    if (u.uTime) gl.uniform1f(u.uTime, timeSec);
    if (u.uFrame) gl.uniform1f(u.uFrame, frameIdx);
    if (u.uShadow) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbos.shadow.tex); gl.uniform1i(u.uShadow, 0); }
    if (u.uCausticMap) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fbos.caustic.tex); gl.uniform1i(u.uCausticMap, 1); }
  }

  function stepPhysics(dt) {
    let moving = false;
    const f = calm ? 1 : 1 - Math.exp(-dt * 11);
    for (const k of ["yaw", "pitch", "dist", "tx", "tz"]) {
      const d = goal[k] - cam[k];
      if (Math.abs(d) > 1e-4) { cam[k] += d * f; moving = true; } else cam[k] = goal[k];
    }
    const md = (scene.mirror || 0) - mirrorVal;
    if (Math.abs(md) > 1e-3) { mirrorVal += md * (calm ? 1 : 1 - Math.exp(-dt * 7)); moving = true; } else mirrorVal = scene.mirror || 0;

    // Collect active queens
    const layouts = boardLayouts();
    const seen = new Set();
    const boards = scene.boards || [];
    for (let bi = 0; bi < boards.length && bi < layouts.length; bi++) {
      const L = layouts[bi], B = boards[bi];
      for (const q of B.queens || []) {
        const key = `${bi}:${q.r},${q.c}`;
        seen.add(key);
        const [tx, tz] = squareCenter(L, q.r, q.c);
        let sp = queenSprings.get(key);
        if (!sp) {
          sp = { x: tx, z: tz, y: calm ? 0.14 : 1.15, vy: 0, glow: q.glow || 0, op: calm ? 1 : 0, state: q.state || 0, hover: q.hover || 0, scale: L.cell * 0.92, alive: true };
          queenSprings.set(key, sp);
        }
        sp.tx = tx; sp.tz = tz; sp.tGlow = q.glow || 0; sp.state = q.state || 0; sp.hover = q.hover || 0;
        sp.scale = L.cell * 0.92; sp.alive = true; sp.dim = q.dim || 0;
      }
    }
    for (const [key, sp] of queenSprings) {
      if (!seen.has(key)) sp.alive = false;
      const ty = sp.alive ? 0.14 : 0.85;
      const top = sp.alive ? (sp.dim ? 0.55 : 1) : 0;
      if (calm) {
        sp.y = ty; sp.vy = 0; sp.op = top; sp.x = sp.tx; sp.z = sp.tz; sp.glow = sp.tGlow;
      } else {
        const subSteps = 3, hdt = dt / subSteps;
        for (let s = 0; s < subSteps; s++) {
          sp.vy += ((ty - sp.y) * 260 - sp.vy * 22) * hdt;
          sp.y += sp.vy * hdt;
        }
        sp.x += (sp.tx - sp.x) * (1 - Math.exp(-dt * 14));
        sp.z += (sp.tz - sp.z) * (1 - Math.exp(-dt * 14));
        sp.op += (top - sp.op) * (1 - Math.exp(-dt * 12));
        sp.glow += (sp.tGlow - sp.glow) * (1 - Math.exp(-dt * 10));
        if (Math.abs(ty - sp.y) > 0.002 || Math.abs(sp.vy) > 0.01 || Math.abs(top - sp.op) > 0.01 || Math.abs(sp.tGlow - sp.glow) > 0.01) moving = true;
      }
      if (!sp.alive && sp.op < 0.02) queenSprings.delete(key);
    }
    return moving;
  }

  function renderFrame(dt) {
    if (!gl || !fbos) return;
    const tStart = performance.now();
    let draws = 0;
    const layouts = boardLayouts(), boards = scene.boards || [];

    // Camera matrices
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const eye = [cam.tx + cam.dist * sy * cp, cam.dist * sp, cam.tz + cam.dist * cy * cp];
    const target = [cam.tx, 0.25, cam.tz];
    const view = lookAt(eye, target, [0, 1, 0]);
    const proj = perspective(34 * PI / 180, w / Math.max(1, h), 0.3, 45);
    const vp = matMul(proj, view);
    lastVP = vp; lastInvVP = invert4(vp); lastEye = eye;

    const sunDir = norm(dark ? [-0.46, 0.86, 0.42] : [-0.42, 0.90, 0.46]);
    const lightEye = [sunDir[0] * 12, sunDir[1] * 12, sunDir[2] * 12];
    const lightVP = matMul(ortho(-6.8, 6.8, -5.2, 5.2, 2.0, 26.0), lookAt(lightEye, [0, 0.2, 0], [0, 1, 0]));

    // Build instance buffers: boxes (board frames + tiles), queens, beams
    const boxData = [], queenData = [], beamData = [];
    const boardRects = new Float32Array(8);
    const gf = calm ? 1 : 1 - Math.exp(-dt * 12);

    for (let bi = 0; bi < layouts.length; bi++) {
      const L = layouts[bi], B = boards[bi] || { n: L.n, tiles: [], rays: [], pairs: [], dim: 0 };
      const rim = L.size + 0.26;
      boardRects.set([L.cx, L.cz, rim * 0.5, rim * 0.5], bi * 4);
      // Architectural metallic frame plinth
      boxData.push(L.cx, 0.0, L.cz, rim, 0.125, rim, 2, B.dim || 0, 0, 0, 0, 0);

      const tileMap = new Map();
      for (const t of B.tiles || []) tileMap.set(`${t.r},${t.c}`, t);

      for (let r = 0; r < L.n; r++) {
        for (let c = 0; c < L.n; c++) {
          const [tx, tz] = squareCenter(L, r, c);
          const tk = `${bi}:${r},${c}`;
          const spec = tileMap.get(`${r},${c}`);
          const isHov = scene.hover && scene.hover.b === bi && scene.hover.r === r && scene.hover.c === c;
          let tr = 0, tg = 0, tb = 0, ta = 0, dim = B.dim || 0;
          if (spec) {
            if (spec.kind === "cur") { [tr, tg, tb] = accentCur; ta = 0.88; }
            else if (spec.kind === "gold") { [tr, tg, tb] = accentGold; ta = 0.92; }
            else if (spec.kind === "bad") { [tr, tg, tb] = accentBad; ta = 1.0; }
            else if (spec.kind === "ok") { [tr, tg, tb] = accentOk; ta = 0.92; }
            if (spec.dim) dim = Math.max(dim, spec.dim);
          }
          if (isHov && ta < 0.5) { [tr, tg, tb] = accentCur; ta = 0.42; }
          let cur = tileGlows.get(tk);
          if (!cur) { cur = [tr, tg, tb, ta]; tileGlows.set(tk, cur); }
          else {
            cur[0] += (tr - cur[0]) * gf; cur[1] += (tg - cur[1]) * gf;
            cur[2] += (tb - cur[2]) * gf; cur[3] += (ta - cur[3]) * gf;
          }
          const gap = L.cell * 0.945;
          boxData.push(tx, 0.03, tz, gap, 0.11, gap, (r + c) & 1, dim, cur[0], cur[1], cur[2], cur[3]);
        }
      }

      // Attack laser rays from highlighted queen
      for (const ray of B.rays || []) {
        const [x0, z0] = squareCenter(L, ray.r0, ray.c0);
        const [x1, z1] = squareCenter(L, ray.r1, ray.c1);
        const y = 0.14 + L.cell * 0.62;
        const [cr, cg, cb] = ray.bad ? accentBad : accentCur;
        beamData.push(x0, y, z0, L.cell * 0.12, x1, y, z1, 0.0, cr, cg, cb, 0.92);
      }
      // Elevated crimson conflict arcs between attacking queens
      for (const [a, b] of B.pairs || []) {
        const [x0, z0] = squareCenter(L, a[0], a[1]);
        const [x1, z1] = squareCenter(L, b[0], b[1]);
        const y = 0.14 + L.cell * 0.95;
        const dist = Math.hypot(x1 - x0, z1 - z0);
        beamData.push(x0, y, z0, L.cell * 0.14, x1, y, z1, 0.25 + dist * 0.18, accentBad[0], accentBad[1], accentBad[2], 1.0);
      }
    }

    for (const sp of queenSprings.values()) {
      if (sp.op < 0.01) continue;
      queenData.push(sp.x, sp.y, sp.z, sp.scale, sp.glow, sp.state, sp.op, sp.hover);
    }

    const boxArr = new Float32Array(boxData), boxN = boxData.length / 12;
    const queenArr = new Float32Array(queenData), queenN = queenData.length / 8;
    const beamArr = new Float32Array(beamData), beamN = beamData.length / 12;

    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.boxInst); gl.bufferData(gl.ARRAY_BUFFER, boxArr, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.queenInst); gl.bufferData(gl.ARRAY_BUFFER, queenArr, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.beamInst); gl.bufferData(gl.ARRAY_BUFFER, beamArr, gl.DYNAMIC_DRAW);

    /* ---- Pass 1: Directional Shadow Map ---- */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.shadow.fbo);
    gl.viewport(0, 0, 1024, 1024);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(progs.shadow.p);
    gl.uniformMatrix4fv(progs.shadow.u.uLightVP, false, lightVP);
    if (boxN) {
      gl.uniform1f(progs.shadow.u.uUniformScale, 0);
      gl.bindVertexArray(vaos.box);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.bCount, gl.UNSIGNED_SHORT, 0, boxN);
      draws++;
    }
    if (queenN) {
      gl.uniform1f(progs.shadow.u.uUniformScale, 1);
      gl.bindVertexArray(vaos.queen);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.qCount, gl.UNSIGNED_SHORT, 0, queenN);
      draws++;
    }

    /* ---- Pass 1b: Multi-Band Spectral Photon-Grid Jacobian Caustics (RGBA16F XYZ) ---- */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.caustic.fbo);
    gl.viewport(0, 0, fbos.caustic.w, fbos.caustic.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (queenN) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(progs.caustic.p);
      gl.uniform3fv(progs.caustic.u.uSunDir, sunDir);
      gl.uniform1f(progs.caustic.u.uBands, 5);
      gl.uniform1f(progs.caustic.u.uDark, dark ? 1 : 0);
      gl.bindVertexArray(vaos.queen);
      const jit = ((frameIdx * 0.6180339887) % 1);
      for (let b = 0; b < 5; b++) {
        gl.uniform1f(progs.caustic.u.uLambdaNm, 395 + (b + jit) * (310 / 5));
        gl.drawElementsInstanced(gl.TRIANGLES, bufs.qCount, gl.UNSIGNED_SHORT, 0, queenN);
        draws++;
      }
      gl.disable(gl.BLEND);
    }
    gl.enable(gl.DEPTH_TEST);

    /* ---- Pass 2: Main HDR Scene ---- */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.main.fbo);
    gl.viewport(0, 0, fbos.main.w, fbos.main.h);
    gl.clearColor(edgeCol[0], edgeCol[1], edgeCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);

    // Studio floor
    gl.useProgram(progs.floor.p);
    setCommonUniforms(progs.floor.u, vp, lightVP, eye);
    gl.uniform4fv(progs.floor.u.uBoardRect, boardRects);
    gl.uniform1i(progs.floor.u.uBoards, layouts.length);
    gl.uniform2f(progs.floor.u.uSize, fbos.main.w, fbos.main.h);
    gl.bindVertexArray(vaos.floor);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    draws++;

    // Board frames & beveled marble/obsidian tiles
    if (boxN) {
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      gl.useProgram(progs.box.p);
      setCommonUniforms(progs.box.u, vp, lightVP, eye);
      gl.bindVertexArray(vaos.box);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.bCount, gl.UNSIGNED_SHORT, 0, boxN);
      draws++;
    }

    // Lathe-turned PBR 3D Queens
    if (queenN) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(progs.queen.p);
      setCommonUniforms(progs.queen.u, vp, lightVP, eye);
      gl.bindVertexArray(vaos.queen);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.qCount, gl.UNSIGNED_SHORT, 0, queenN);
      draws++;
    }

    // Volumetric HDR attack rays & conflict arcs
    if (beamN) {
      gl.disable(gl.CULL_FACE);
      gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(progs.beam.p);
      gl.uniformMatrix4fv(progs.beam.u.uVP, false, vp);
      gl.uniform3fv(progs.beam.u.uEye, eye);
      gl.uniform1f(progs.beam.u.uTime, timeSec);
      gl.uniform1f(progs.beam.u.uDark, dark ? 1 : 0);
      gl.bindVertexArray(vaos.beam);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, beamN);
      draws++;
    }

    // Frosted glass prism mirror plane (Two solutions mode)
    if (scene.mode === "two" && mirrorVal > 0.01) {
      gl.disable(gl.CULL_FACE);
      gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(progs.mirror.p);
      gl.uniformMatrix4fv(progs.mirror.u.uVP, false, vp);
      gl.uniform3fv(progs.mirror.u.uEye, eye);
      gl.uniform3fv(progs.mirror.u.uSunDir, sunDir);
      gl.uniform1f(progs.mirror.u.uDark, dark ? 1 : 0);
      gl.uniform1f(progs.mirror.u.uRise, mirrorVal);
      gl.uniform1f(progs.mirror.u.uTime, timeSec);
      gl.bindVertexArray(vaos.floor);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      draws++;
    }

    // Transform-Feedback GPGPU Curl-Noise Diamond Sparkles orbiting active queens
    if (particles && !calm) {
      const atts = [];
      for (const sp of queenSprings.values()) {
        if (sp.op > 0.2 && (sp.glow > 0.25 || sp.hover > 0.1 || sp.state > 0)) {
          atts.push([sp.x, sp.y + 0.72, sp.z, 0.75 + sp.glow]);
          if (atts.length === 4) break;
        }
      }
      if (!atts.length) {
        for (const sp of queenSprings.values()) {
          if (sp.op > 0.3) { atts.push([sp.x, sp.y + 0.65, sp.z, 0.35]); if (atts.length === 4) break; }
        }
      }
      particles.step(dt, timeSec, atts, { speed: 0.75, spread: 1.4, height: 1.5 });
      const camRight = [view[0], view[4], view[8]], camUp = [view[1], view[5], view[9]];
      gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      particles.draw(vp, camRight, camUp, timeSec, dark, accentGold, accentCur, 0.042);
      draws++;
    }

    /* ---- Pass 2b: Temporal Accumulation with 3×3 YCoCg Variance Clipping ---- */
    gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(vaos.full);
    const camMoved = Math.abs(cam.yaw - prevCam[0]) + Math.abs(cam.pitch - prevCam[1]) + Math.abs(cam.dist - prevCam[2]) + Math.abs(cam.tx - prevCam[3]) + Math.abs(cam.tz - prevCam[4]) > 1e-4;
    prevCam = [cam.yaw, cam.pitch, cam.dist, cam.tx, cam.tz];
    const nextHist = 1 - histIdx;
    const dstHist = fbos.hist[nextHist], prevHist = fbos.hist[histIdx];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstHist.fbo);
    gl.viewport(0, 0, dstHist.w, dstHist.h);
    gl.useProgram(progs.temporal.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbos.main.tex); gl.uniform1i(progs.temporal.u.uCurr, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, prevHist.tex); gl.uniform1i(progs.temporal.u.uHist, 1);
    gl.uniform2f(progs.temporal.u.uTexel, 1 / fbos.main.w, 1 / fbos.main.h);
    gl.uniform2f(progs.temporal.u.uMaxUV, 1, 1);
    gl.uniform1f(progs.temporal.u.uBlend, (!histValid || camMoved) ? 1.0 : 0.24);
    gl.uniform1f(progs.temporal.u.uGamma, 1.15);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;
    histIdx = nextHist; histValid = true; frameIdx++;

    /* ---- Pass 3: Kawase Dual-Filter HDR Bloom ---- */
    const bloomK = dark ? 0.44 : 0.16;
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
        gl.uniform1f(progs.down.u.uThresh, i === 0 ? (dark ? 0.85 : 1.15) : 0);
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

    /* ---- Pass 4: ACES Filmic Tone Mapping + sRGB Output ---- */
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

    // Record telemetry
    const cpuMs = performance.now() - tStart;
    const now = performance.now();
    if (stats.lastTs) {
      stats.gaps.push(now - stats.lastTs);
      if (stats.gaps.length > 180) stats.gaps.shift();
    }
    stats.lastTs = now;
    stats.cpu.push(cpuMs);
    if (stats.cpu.length > 180) stats.cpu.shift();
    stats.frames++;
    stats.drawCalls = draws;

    if (!drawn) { drawn = true; self.postMessage({ type: "drawn" }); }
  }

  function hasLiveFX() {
    if (calm) return false;
    return true; // Continuous stochastic spectral convergence + GPU curl-noise sparkles
  }

  function tick(ts) {
    raf = 0;
    if (!visible || !gl || gl.isContextLost()) return;
    const dt = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0.016;
    lastT = ts;
    timeSec += dt;
    const moving = stepPhysics(dt);
    renderFrame(dt);
    if (moving || hasLiveFX()) raf = requestAnimationFrame(tick);
  }
  function wake() {
    if (!raf && visible && gl && !gl.isContextLost()) { lastT = 0; raf = requestAnimationFrame(tick); }
  }

  /* --------------------------------------------------------------- messages */
  self.onmessage = ({ data: m }) => {
    try {
      if (m.type === "init") {
        canvas = m.canvas;
        canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
        canvas.addEventListener("webglcontextrestored", () => { setupGL(); wake(); });
        setupGL();
      } else if (m.type === "size") {
        w = Math.max(1, m.w); h = Math.max(1, m.h); dpr = Math.min(2, m.dpr || 1);
        resize(); wake();
      } else if (m.type === "tint") {
        dark = !!m.dark;
        if (m.edge) edgeCol = m.edge;
        if (m.cur) accentCur = m.cur;
        if (m.bad) accentBad = m.bad;
        if (m.ok) accentOk = m.ok;
        if (m.gold) accentGold = m.gold;
        wake();
      } else if (m.type === "calm") {
        calm = !!m.on; wake();
      } else if (m.type === "visible") {
        visible = !!m.on;
        if (visible) wake(); else { cancelAnimationFrame(raf); raf = 0; stats.lastTs = 0; }
      } else if (m.type === "scene") {
        const modeChanged = scene.mode !== m.scene.mode || scene.phone !== m.scene.phone;
        scene = { ...m.scene, hover: scene.hover };
        if (modeChanged) {
          goal = defaultCam();
          if (m.instant || !drawn) Object.assign(cam, goal);
        }
        if (m.instant) { stepPhysics(1); mirrorVal = scene.mirror || 0; }
        wake();
      } else if (m.type === "turn") {
        goal.yaw = clamp(goal.yaw + m.by[0], -1.15, 1.15);
        goal.pitch = clamp(goal.pitch + m.by[1], 0.36, 1.38);
        wake();
      } else if (m.type === "home") {
        goal = defaultCam(); wake();
      } else if (m.type === "hover") {
        const hit = m.at ? pickAt(m.at[0], m.at[1]) : null;
        const same = (!hit && !scene.hover) || (hit && scene.hover && hit.b === scene.hover.b && hit.r === scene.hover.r && hit.c === scene.hover.c);
        if (!same) {
          scene.hover = hit;
          self.postMessage({ type: "hovered", hit });
          wake();
        }
      } else if (m.type === "pick") {
        const hit = pickAt(m.at[0], m.at[1]);
        if (hit) self.postMessage({ type: "picked", hit });
      } else if (m.type === "stats") {
        if (m.reset) { stats.frames = 0; stats.cpu = []; stats.gaps = []; stats.lastTs = 0; }
        const sorted = [...stats.gaps].sort((a, b) => a - b);
        const p50 = sorted.length ? sorted[sorted.length >> 1] : 0;
        const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;
        const avgCpu = stats.cpu.length ? stats.cpu.reduce((a, b) => a + b, 0) / stats.cpu.length : 0;
        self.postMessage({ type: "stats", token: m.token, frames: stats.frames, drawCalls: stats.drawCalls, hdr, avgCpu, p50Gap: p50, p95Gap: p95, gaps: stats.gaps.slice(-60) });
      }
    } catch (err) {
      self.postMessage({ type: "error", message: String(err && err.message || err) });
    }
  };
})();
