/* True 3D Multi-Storey Architectural Glass Pavilion WebGL 2 Worker for Chapter 14 (two-floors).
   Replaces the main-thread rAF fake-3D SVG projection loop with an off-main-thread WebGL 2
   renderer: 1–4 translucent frosted-glass storeys, steel columns, 3D cylindrical glass pipes
   carrying Dijkstra's luminous liquid wavefront, ascending golden zero-cost voucher staircases,
   PBR metallic node spheres, billboarded crisp 3D glyph labels, PCF soft shadows, and HDR bloom. */
"use strict";
importScripts("./spectral-lib.js?v=2");

(() => {
  const { SPECTRAL_CORE_GLSL, NEWTON_SSR_GLSL, TEMPORAL_CLIP_FS, createTFParticles, CLEAN_GLSL } = self.TiraSpectral;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const PI = Math.PI, TAU = 2 * PI;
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
  function lookAt(eye, target, up) {
    const f = norm(sub(target, eye)), s = norm(cross(f, up)), u = cross(s, f);
    return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1]);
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
  function buildSphere(lat = 14, lon = 22) {
    const v = [], idx = [];
    for (let j = 0; j <= lat; j++) {
      const th = (j / lat) * PI, st = Math.sin(th), ct = Math.cos(th);
      for (let i = 0; i <= lon; i++) {
        const ph = (i / lon) * TAU, x = st * Math.cos(ph), y = ct, z = st * Math.sin(ph);
        v.push(x, y, z, x, y, z);
      }
    }
    const stride = lon + 1;
    for (let j = 0; j < lat; j++) for (let i = 0; i < lon; i++) {
      const a = j * stride + i, b = a + 1, c = a + stride, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    return { vtx: new Float32Array(v), idx: new Uint16Array(idx) };
  }

  // Unit cylinder along +X from x=0 to x=1, radius=1
  function buildCyl(segs = 14) {
    const v = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU, ny = Math.cos(a), nz = Math.sin(a);
      v.push(0, ny, nz, 0, ny, nz, 1, ny, nz, 0, ny, nz);
    }
    for (let i = 0; i < segs; i++) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    return { vtx: new Float32Array(v), idx: new Uint16Array(idx) };
  }

  // Unit beveled slab [-0.5..0.5] × [0..1] × [-0.5..0.5]
  function buildSlab() {
    const b = 0.02, o = 0.5, in_ = 0.5 - b, v = [], idx = [];
    const quad = (p0, p1, p2, p3, n) => {
      const k = v.length / 6;
      for (const p of [p0, p1, p2, p3]) v.push(p[0], p[1], p[2], n[0], n[1], n[2]);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    quad([-o, 1, -o], [-o, 1, o], [o, 1, o], [o, 1, -o], [0, 1, 0]);
    quad([-o, 0, o], [-o, 0, -o], [o, 0, -o], [o, 0, o], [0, -1, 0]);
    quad([-o, 1, o], [-o, 0, o], [o, 0, o], [o, 1, o], [0, 0, 1]);
    quad([o, 1, -o], [o, 0, -o], [-o, 0, -o], [-o, 1, -o], [0, 0, -1]);
    quad([o, 1, o], [o, 0, o], [o, 0, -o], [o, 1, -o], [1, 0, 0]);
    quad([-o, 1, -o], [-o, 0, -o], [-o, 0, o], [-o, 1, o], [-1, 0, 0]);
    return { vtx: new Float32Array(v), idx: new Uint16Array(idx) };
  }

  /* ---------------------------------------------------------------- shaders */
  const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

  // MRT Opaque columns + golden stair treads + JCGT 2026 Newton-Refined Refractive Glass Storeys
  const SLAB_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aI0; // x, y, z, sx
layout(location=3) in vec4 aI1; // sy, sz, kind (0 glass floor, 1 column, 2 stair tread), glow
layout(location=4) in vec4 aI2; // r, g, b, alpha
uniform mat4 uVP, uView;
out vec3 vW, vN, vLoc, vViewPos, vViewNrm;
flat out vec4 vMeta, vCol;
void main() {
  vec3 s = vec3(aI0.w, aI1.x, aI1.y);
  vW = aPos * s + aI0.xyz;
  vN = normalize(aNrm);
  vViewPos = (uView * vec4(vW, 1.)).xyz;
  vViewNrm = normalize(mat3(uView) * vN);
  vLoc = aPos;
  vMeta = vec4(aI1.z, aI1.w, aI0.w, aI1.y);
  vCol = aI2;
  gl_Position = uVP * vec4(vW, 1.);
}`;
  // Opaque MRT shader for columns & stair treads (writes Color + ViewNormal/LinearDepth)
  const SLAB_OPAQUE_FS = `${HEAD}
uniform vec3 uEye, uSunDir;
uniform float uDark, uTime;
in vec3 vW, vN, vLoc, vViewPos, vViewNrm;
flat in vec4 vMeta, vCol;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oDepthNorm;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vW), L = normalize(uSunDir), H = normalize(L + V);
  float kind = vMeta.x, glow = vMeta.y;
  float nl = max(dot(N, L), 0.), nh = max(dot(N, H), 0.);
  vec3 c;
  if (kind < 1.5) {
    vec3 steel = uDark > .5 ? vec3(.32, .38, .50) : vec3(.52, .56, .64);
    c = steel * (.42 + .65 * nl) + vec3(.85) * pow(nh, 48.) * .6;
  } else {
    float pulse = .88 + .16 * sin(uTime * 4.5 + vW.y * 5.);
    c = vCol.rgb * (.65 + .65 * nl + glow * (uDark > .5 ? 1.55 : .48) * pulse) + vec3(.75) * pow(nh, 42.) * .48;
  }
  oColor = vec4(c * vCol.a, vCol.a);
  oDepthNorm = vec4(normalize(vViewNrm), -vViewPos.z);
}`;
  // JCGT 2026 Newton-Refined Spectral Glass Floor Slabs (5-band Cauchy refraction + caustics + Beer-Lambert)
  const SLAB_GLASS_FS = `${HEAD}${SPECTRAL_CORE_GLSL}${NEWTON_SSR_GLSL}
uniform sampler2D uSceneCol, uSceneDN;
uniform mat4 uProj, uInvProj;
uniform vec3 uEye, uSunDir;
uniform vec2 uSize;
uniform vec4 uCaustSrc[6]; // xyz glowing node above, w intensity
uniform float uDark, uTime, uFrame;
in vec3 vW, vN, vLoc, vViewPos, vViewNrm;
flat in vec4 vMeta, vCol;
out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vW), L = normalize(uSunDir), H = normalize(L + V);
  vec3 Nv = normalize(vViewNrm);
  if (dot(Nv, -normalize(vViewPos)) < 0.) Nv = -Nv;
  vec3 Iv = normalize(vViewPos);
  float nl = max(dot(N, L), 0.), nh = max(dot(N, H), 0.);
  vec2 uv = vLoc.xz + .5;
  vec2 g = abs(fract(uv * vec2(10., 6.)) - .5);
  float grid = (1. - smoothstep(.015, .04, min(g.x, g.y))) * step(.5, abs(N.y));
  float border = smoothstep(.465, .498, max(abs(vLoc.x), abs(vLoc.z)));
  float side = 1. - abs(N.y);
  // Subtle micro-bevel normal perturbation along slab perimeter & etched metric lines
  vec3 pertN = normalize(Nv + vec3((vLoc.x * border * 1.4), 0., (vLoc.z * border * 1.4)) * 0.35);

  float jitter = specHash(gl_FragCoord.xy, uFrame);
  vec3 rgbRefr = vec3(0.);
  float fresAvg = 0., hitAvg = 0.;
  for (int i = 0; i < 5; i++) {
    float lam = stratifiedLambda(i, 5, jitter);
    float ior = cauchyIOR(lam, CAUCHY_CRYSTAL);
    fresAvg += fresnelDielectric(max(dot(-Iv, pertN), 0.01), 1.0, ior);
    vec3 refrDir;
    refractSnell(Iv, pertN, 1.0 / ior, refrDir);
    float hitD = 0.25, valid = 0.;
    // JCGT 2026 Newton tangent-plane intersection over G-buffer depth + normals
    vec2 rUV = newtonRefineRefraction(vViewPos, refrDir, 0.28 + 0.35 * border, uSceneDN, uProj, uInvProj, hitD, valid);
    vec2 screenUV = gl_FragCoord.xy / uSize;
    vec2 sampleUV = mix(screenUV, rUV, valid * (0.55 + 0.45 * border + 0.25 * side));
    vec3 sc = texture(uSceneCol, sampleUV).rgb;
    vec3 bandRGB = xyzToLinearRGB(spectralWeightXYZ(lam, 5.0));
    rgbRefr += sc * bandRGB;
    hitAvg += hitD;
  }
  fresAvg *= 0.2; hitAvg *= 0.2;
  vec3 refrCol = rgbRefr;
  vec3 glassTint = uDark > .5 ? vec3(.52, .74, .98) : vec3(.66, .78, .92);
  vec3 absorbed = refrCol * beerLambert(tintToAbsorption(glassTint, uDark > .5 ? 0.45 : 0.92), 0.24 + 0.42 * side);

  // Projected multi-band spectral caustics from glowing crystal nodes & wavefronts above this glass slab
  vec3 caust = vec3(0.);
  for (int k = 0; k < 6; k++) {
    if (uCaustSrc[k].w < 0.01) continue;
    vec3 d = vW - uCaustSrc[k].xyz;
    float r2 = dot(d.xz, d.xz);
    float ring = exp(-pow((sqrt(r2) - 0.36 - 0.08 * abs(d.y)) * 4.4, 2.)) * 0.72 + exp(-r2 * 5.2) * 0.55;
    float lamC = 455. + 175. * fract(sqrt(r2) * 0.65 + uTime * 0.04 + float(k) * 0.19);
    vec3 specTint = mix(vec3(0.75, 0.92, 1.15), xyzToLinearRGB(spectralWeightXYZ(lamC, 1.)), 0.36);
    caust += specTint * ring * uCaustSrc[k].w * (uDark > .5 ? 0.34 : 0.14);
  }

  vec3 rimTint = uDark > .5 ? vec3(.45, .72, 1.08) : vec3(.22, .36, .58);
  vec3 gridTint = uDark > .5 ? glassTint : vec3(.32, .44, .62);
  float spec = pow(nh, 96.) * (uDark > .5 ? .75 : .35);
  vec3 c = uDark > .5
    ? (absorbed + rimTint * (border * .58 + side * .52 + fresAvg * .68 + spec) + gridTint * grid * .24 + caust)
    : mix(absorbed, rimTint, clamp(border * .62 + side * .58 + grid * .24, 0., .82)) + vec3(spec * .45) + caust;
  float a = clamp(vCol.a * ((uDark > .5 ? .30 : .42) + .32 * fresAvg + .45 * border + .52 * side + .20 * grid), 0., .94);
  o = vec4(c * a, a);
}`;

  // 3D Oriented Glass Pipes carrying Dijkstra's animated wavefront
  const PIPE_VS = `${HEAD}
layout(location=0) in vec3 aPos; // x in [0,1], y,z unit circle
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aP0;  // x0, y0, z0, radius
layout(location=3) in vec4 aP1;  // x1, y1, z1, fillFrac (0..1)
layout(location=4) in vec4 aCol; // r, g, b, glow
layout(location=5) in vec4 aExt; // weight, alpha, mode (0 glass shell, 1 inner fluid), seed
uniform mat4 uVP, uView;
out vec3 vW, vN, vViewPos, vViewNrm;
out float vU;
flat out vec4 vCol, vExt;
flat out float vFill;
void main() {
  vec3 A = aP0.xyz, B = aP1.xyz;
  vec3 dir = B - A; float len = max(length(dir), 1e-4); vec3 X = dir / len;
  vec3 up = abs(X.y) < .92 ? vec3(0., 1., 0.) : vec3(1., 0., 0.);
  vec3 Z = normalize(cross(X, up)), Y = cross(Z, X);
  float uEnd = aExt.z > .5 ? aP1.w : 1.;
  if (aExt.z > .5 && uEnd <= .002) { gl_Position = vec4(2., 2., 0., 1.); return; }
  float r = aP0.w * (aExt.z > .5 ? .68 : 1.);
  float t = aPos.x * uEnd;
  vec3 wp = A + X * (t * len) + (Y * aPos.y + Z * aPos.z) * r;
  vW = wp;
  vN = normalize(Y * aNrm.y + Z * aNrm.z);
  vViewPos = (uView * vec4(wp, 1.)).xyz;
  vViewNrm = normalize(mat3(uView) * vN);
  vU = t;
  vCol = aCol; vExt = aExt; vFill = aP1.w;
  gl_Position = uVP * vec4(wp, 1.);
}`;
  const PIPE_FLUID_FS = `${HEAD}${SPECTRAL_CORE_GLSL}
uniform vec3 uEye, uSunDir;
uniform float uDark, uTime;
in vec3 vW, vN, vViewPos, vViewNrm;
in float vU;
flat in vec4 vCol, vExt;
flat in float vFill;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oDepthNorm;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vW), L = normalize(uSunDir), H = normalize(L + V);
  float nl = max(dot(N, L), 0.), nh = max(dot(N, H), 0.), fres = pow(1. - abs(dot(N, V)), 2.5);
  float head = vFill < .999 ? exp(-max(vFill - vU, 0.) * 16.) : 0.;
  float pulse = .86 + .22 * sin(vU * 14. - uTime * 6.5);
  vec3 prism = xyzToLinearRGB(spectralWeightXYZ(430. + 220. * fract(vU * 1.5 - uTime * .35), 1.)) * fres * 0.45;
  vec3 c = vCol.rgb * (.65 + .6 * nl + vCol.a * (uDark > .5 ? 1.45 : .45)) * pulse + prism + vec3(head * 1.65 + pow(nh, 42.) * .48);
  oColor = vec4(c * vExt.y, vExt.y);
  oDepthNorm = vec4(normalize(vViewNrm), -vViewPos.z);
}`;
  const PIPE_GLASS_FS = `${HEAD}${SPECTRAL_CORE_GLSL}
uniform vec3 uEye, uSunDir;
uniform float uDark, uTime;
in vec3 vW, vN, vViewPos, vViewNrm;
in float vU;
flat in vec4 vCol, vExt;
flat in float vFill;
out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vW), L = normalize(uSunDir), H = normalize(L + V);
  float nl = max(dot(N, L), 0.), nh = max(dot(N, H), 0.);
  float fres = fresnelDielectric(abs(dot(N, V)), 1.0, 1.54);
  float tick = exp(-pow((fract(vU * max(vExt.x, 1.)) - .5) * 26., 2.)) * .36;
  vec3 prism = xyzToLinearRGB(spectralWeightXYZ(420. + 250. * clamp(dot(N, H) * .5 + .5, 0., 1.), 1.));
  vec3 shell = uDark > .5 ? vec3(.34, .48, .76) : vec3(.48, .58, .72);
  vec3 c = shell * (.45 + .55 * nl) + mix(vec3(1.), prism, .42) * (pow(nh, 84.) * .95 + fres * .85) + shell * tick;
  float a = clamp(vExt.y * (.22 + .52 * fres + .26 * tick), 0., .88);
  o = vec4(c * a, a);
}`;

  // Optical Crystal Node Spheres (MRT Color + ViewNormal/LinearDepth with Cauchy dispersion & TIR)
  const NODE_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aI0; // x, y, z, r
layout(location=3) in vec4 aI1; // r, g, b, glow
uniform mat4 uVP, uView;
out vec3 vW, vN, vViewPos, vViewNrm;
flat out vec4 vCol;
void main() {
  vW = aPos * aI0.w + aI0.xyz;
  vN = normalize(aNrm);
  vViewPos = (uView * vec4(vW, 1.)).xyz;
  vViewNrm = normalize(mat3(uView) * vN);
  vCol = aI1;
  gl_Position = uVP * vec4(vW, 1.);
}`;
  const NODE_FS = `${HEAD}${SPECTRAL_CORE_GLSL}
uniform vec3 uEye, uSunDir;
uniform float uDark, uFrame;
in vec3 vW, vN, vViewPos, vViewNrm;
flat in vec4 vCol;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oDepthNorm;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vW), L = normalize(uSunDir), H = normalize(L + V);
  float nl = max(dot(N, L), 0.), nh = max(dot(N, H), 0.), nv = max(dot(N, V), 0.01);
  float jitter = specHash(gl_FragCoord.xy, uFrame);
  vec3 xyz = vec3(0.);
  for (int i = 0; i < 5; i++) {
    float lam = stratifiedLambda(i, 5, jitter);
    float ior = cauchyIOR(lam, CAUCHY_DIAMOND);
    float F = fresnelDielectric(nv, 1.0, ior);
    vec3 T1;
    refractSnell(-V, N, 1.0 / ior, T1);
    vec3 T2;
    bool outOk = refractSnell(T1, N, ior, T2);
    float glint = pow(max(dot(outOk ? T2 : reflect(T1, -N), L), 0.), 24.) * (outOk ? 1.1 : 2.1);
    xyz += spectralWeightXYZ(lam, 5.0) * (F * 0.9 + (1. - F) * (0.45 + glint));
  }
  vec3 crystal = xyzToLinearRGB(xyz) * beerLambert(tintToAbsorption(max(vCol.rgb, vec3(.08)), 0.85), 0.65);
  vec3 base = vCol.rgb * (.38 + .62 * nl) + vec3(.85) * pow(nh, 76.) * .68;
  vec3 c = mix(base, crystal * 0.96, uDark > .5 ? 0.56 : 0.42);
  c += vCol.rgb * (pow(1. - nv, 2.8) * (uDark > .5 ? 0.95 : .32) + vCol.a * (uDark > .5 ? .48 : .14));
  oColor = vec4(max(c, 0.), 1.);
  oDepthNorm = vec4(normalize(vViewNrm), -vViewPos.z);
}`;

  // Optical-Depth Volumetric Light Shafts rising through active zero-cost voucher staircases
  const SHAFT_VS = `${HEAD}
layout(location=0) in vec2 aQuad; // x in [-1,1], y in [0,1]
layout(location=1) in vec4 aP0;   // bottom xyz, radius
layout(location=2) in vec4 aP1;   // top xyz, intensity
layout(location=3) in vec4 aCol;  // rgb, alpha
uniform mat4 uVP;
uniform vec3 uEye;
out vec2 vUV;
out vec3 vW;
flat out vec4 vCol;
flat out float vInt;
void main() {
  vec3 A = aP0.xyz, B = aP1.xyz;
  vec3 axis = normalize(B - A);
  vec3 mid = mix(A, B, aQuad.y);
  vec3 side = normalize(cross(axis, normalize(uEye - mid)));
  vW = mid + side * (aQuad.x * aP0.w);
  vUV = aQuad;
  vCol = aCol;
  vInt = aP1.w;
  gl_Position = uVP * vec4(vW, 1.);
}`;
  const SHAFT_FS = `${HEAD}${SPECTRAL_CORE_GLSL}
uniform vec3 uEye, uSunDir;
uniform float uTime, uDark;
in vec2 vUV;
in vec3 vW;
flat in vec4 vCol;
flat in float vInt;
out vec4 o;
void main() {
  float radial = exp(-vUV.x * vUV.x * 4.5);
  float vertical = smoothstep(0.0, 0.16, vUV.y) * smoothstep(1.0, 0.72, vUV.y);
  float phase = hgPhase(dot(normalize(uEye - vW), normalize(uSunDir)), 0.45) * 1.8;
  float shimmer = 0.85 + 0.15 * sin(vUV.y * 12. - uTime * 3.5);
  float a = radial * vertical * vInt * vCol.a * shimmer * (uDark > .5 ? 0.42 : 0.18);
  vec3 c = vCol.rgb * (0.9 + phase) * (uDark > .5 ? 1.55 : 0.75);
  o = vec4(c * a, a);
}`;

  // Billboarded crisp 3D labels from an OffscreenCanvas glyph atlas
  const TXT_VS = `${HEAD}
layout(location=0) in vec2 aQuad; // -1..1
layout(location=1) in vec4 aPosS; // world xyz, heightPx
layout(location=2) in vec4 aUV;   // u0, v0, u1, v1
layout(location=3) in vec4 aCol;  // rgb, aspect(w/h)
uniform mat4 uVP;
uniform vec2 uSize;
out vec2 vUV;
flat out vec3 vCol;
void main() {
  vec4 cp = uVP * vec4(aPosS.xyz, 1.);
  vec2 q = aQuad * .5 + .5;
  vUV = mix(aUV.xy, aUV.zw, q);
  vCol = aCol.rgb;
  vec2 px = vec2(aPosS.w * aCol.a, aPosS.w) / uSize * 2.;
  gl_Position = vec4(cp.xy + aQuad * px * .5 * cp.w, cp.z - .002 * cp.w, cp.w);
}`;
  const TXT_FS = `${HEAD}
uniform sampler2D uAtlas;
in vec2 vUV;
flat in vec3 vCol;
out vec4 o;
void main() {
  vec4 t = texture(uAtlas, vUV);
  if (t.a < .02) discard;
  o = vec4(t.rgb * vCol, t.a);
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
${CLEAN_GLSL}void main() {
  vec3 c = texture(uTex, vUV).rgb;
  if (uBloomK > 0.) {
    vec2 rim = min(vUV, 1. - vUV) * uSize / 32.;
    c += texture(uBloom, vUV).rgb * uBloomK * smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));
  }
  c = uDark > .5 ? aces(c * 1.06) : clamp(c / (1. + .22 * max(c - .85, 0.)), 0., 1.);
  o = vec4(srgb(clean(c)), 1.);
}`;

  /* --------------------------------------------------------- glyph atlas */
  class BadgeAtlas {
    constructor() {
      this.W = 512; this.H = 512;
      this.cv = new OffscreenCanvas(this.W, this.H);
      this.cx = this.cv.getContext("2d");
      this.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.W, this.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.reset();
    }
    reset() { this.map = new Map(); this.x = 2; this.y = 2; this.rowH = 0; this.dirty = false; this.cx.clearRect(0, 0, this.W, this.H); }
    get(text, pillBg, fg) {
      const key = `${text}|${pillBg}|${fg}`;
      let g = this.map.get(key);
      if (g) return g;
      const cx = this.cx;
      cx.font = '700 28px system-ui, -apple-system, "Segoe UI", sans-serif';
      const tw = Math.ceil(cx.measureText(text).width);
      const pw = Math.max(40, tw + 24), ph = 40;
      if (this.x + pw + 2 > this.W) { this.x = 2; this.y += this.rowH + 4; this.rowH = 0; }
      if (this.y + ph + 2 > this.H) { this.reset(); return this.get(text, pillBg, fg); }
      const x = this.x, y = this.y;
      if (pillBg) {
        cx.fillStyle = pillBg;
        const r = ph * 0.48;
        cx.beginPath();
        cx.moveTo(x + r, y); cx.lineTo(x + pw - r, y); cx.arcTo(x + pw, y, x + pw, y + r, r);
        cx.lineTo(x + pw, y + ph - r); cx.arcTo(x + pw, y + ph, x + pw - r, y + ph, r);
        cx.lineTo(x + r, y + ph); cx.arcTo(x, y + ph, x, y + ph - r, r);
        cx.lineTo(x, y + r); cx.arcTo(x, y, x + r, y, r); cx.closePath();
        cx.fill();
      }
      cx.fillStyle = fg;
      cx.textAlign = "center"; cx.textBaseline = "middle";
      cx.fillText(text, x + pw * 0.5, y + ph * 0.52);
      g = { u0: x / this.W, v0: (y + ph) / this.H, u1: (x + pw) / this.W, v1: y / this.H, aspect: pw / ph };
      this.x += pw + 4; this.rowH = Math.max(this.rowH, ph); this.dirty = true;
      this.map.set(key, g);
      return g;
    }
    flush() {
      if (!this.dirty) return;
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.cv);
      this.dirty = false;
    }
  }

  /* ------------------------------------------------------------------ state */
  const PLACE = [[0.10, 0.16], [0.55, 0.16], [0.10, 0.84], [0.55, 0.84], [0.90, 0.50]];
  const EDGES = [[0, 1], [0, 2], [1, 2], [1, 3], [1, 4], [2, 3], [3, 4]];
  const N = 5, STAIR = 0.3;

  let canvas = null, gl = null, progs = null, bufs = null, vaos = null, fbos = null, atlas = null, particles = null;
  let w = 780, h = 430, dpr = 1, dark = true, calm = false, visible = true, drawn = false, hdr = false;
  let edgeCol = [0.04, 0.06, 0.10], curCol = [0.22, 0.58, 1.0], okCol = [0.16, 0.84, 0.48], c0Col = [0.95, 0.45, 0.18], goldCol = [0.98, 0.74, 0.20];

  let scene = { vouchers: 1, to: 4, weights: [4, 1, 2, 3, 5, 2, 3], at: [], price: [], w0: [], w1: [], end: false, endT: 10, fi: false, labels: [] };
  let clock = 0, clockFrom = 0, clockTo = 0, clockDur = 0, clockStart = 0;
  let cam = { yaw: -0.22, pitch: 0.46, dist: 9.2, top: 1 }, goal = { yaw: -0.22, pitch: 0.46, dist: 9.2, top: 1 };
  let lastVP = null, lastEye = [0, 4, 8], nodeScreen = [], frameIdx = 0, histIdx = 0, histValid = false, prevCam = [0, 0, 0, 0];
  let raf = 0, lastT = 0, timeSec = 0;
  const stats = { frames: 0, drawCalls: 0, cpu: [], gaps: [], lastTs: 0 };

  function compile(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh) || "shader err");
      gl.attachShader(p, sh); gl.deleteShader(sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) || "link err");
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }
  function makeTex(W, H, intFmt, fmt, type, filter) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, intFmt, W, H, 0, fmt, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function makeTargets(W, H) {
    if (fbos) for (const f of fbos.all) { if (f.tex) gl.deleteTexture(f.tex); if (f.texDN) gl.deleteTexture(f.texDN); if (f.depth) gl.deleteRenderbuffer(f.depth); if (f.fbo) gl.deleteFramebuffer(f.fbo); }
    const intFmt = hdr ? gl.RGBA16F : gl.RGBA8, type = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const mk = (rw, rh, dep, mrt = false) => {
      const tex = makeTex(Math.max(1, rw), Math.max(1, rh), intFmt, gl.RGBA, type, gl.LINEAR);
      const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      let texDN = null, depth = null;
      if (mrt) {
        texDN = makeTex(Math.max(1, rw), Math.max(1, rh), intFmt, gl.RGBA, type, gl.NEAREST);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, texDN, 0);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      }
      if (dep) { depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, Math.max(1, rw), Math.max(1, rh)); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); }
      return { fbo, tex, texDN, depth, w: Math.max(1, rw), h: Math.max(1, rh) };
    };
    const gbuf = mk(W, H, true, true);
    const main = mk(W, H, true, false);
    const hist = [mk(W, H, false), mk(W, H, false)];
    const bloom = [mk(W >> 1, H >> 1, false), mk(W >> 2, H >> 2, false), mk(W >> 3, H >> 3, false)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    histValid = false;
    fbos = { gbuf, main, hist, bloom, all: [gbuf, main, ...hist, ...bloom] };
  }

  function setupGL() {
    gl = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("no WebGL 2 in floors worker");
    hdr = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    if (hdr) {
      const pt = makeTex(4, 4, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR), pf = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, pf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pt, 0);
      hdr = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(pf); gl.deleteTexture(pt);
    }
    progs = {
      slabOp: compile(SLAB_VS, SLAB_OPAQUE_FS), slabGlass: compile(SLAB_VS, SLAB_GLASS_FS),
      pipeFluid: compile(PIPE_VS, PIPE_FLUID_FS), pipeGlass: compile(PIPE_VS, PIPE_GLASS_FS),
      node: compile(NODE_VS, NODE_FS), shaft: compile(SHAFT_VS, SHAFT_FS),
      txt: compile(TXT_VS, TXT_FS), temporal: compile(FULL_VS, TEMPORAL_CLIP_FS),
      down: compile(FULL_VS, DOWN_FS), up: compile(FULL_VS, UP_FS), out: compile(FULL_VS, OUT_FS),
    };
    const sl = buildSlab(), cy = buildCyl(), sp = buildSphere();
    const mk = (d, t = gl.ARRAY_BUFFER, u = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, u); return b; };
    bufs = {
      quad: mk(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])),
      shaftQuad: mk(new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1])),
      sV: mk(sl.vtx), sI: mk(sl.idx, gl.ELEMENT_ARRAY_BUFFER), sCount: sl.idx.length,
      cV: mk(cy.vtx), cI: mk(cy.idx, gl.ELEMENT_ARRAY_BUFFER), cCount: cy.idx.length,
      nV: mk(sp.vtx), nI: mk(sp.idx, gl.ELEMENT_ARRAY_BUFFER), nCount: sp.idx.length,
      slabInst: gl.createBuffer(), pipeInst: gl.createBuffer(), nodeInst: gl.createBuffer(), shaftInst: gl.createBuffer(), txtInst: gl.createBuffer(),
    };
    const mkV = (vB, iB, instB, nVec4) => {
      const v = gl.createVertexArray(); gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, vB);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iB);
      gl.bindBuffer(gl.ARRAY_BUFFER, instB);
      for (let i = 0; i < nVec4; i++) { gl.enableVertexAttribArray(2 + i); gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, nVec4 * 16, i * 16); gl.vertexAttribDivisor(2 + i, 1); }
      return v;
    };
    vaos = {
      slab: mkV(bufs.sV, bufs.sI, bufs.slabInst, 3),
      pipe: mkV(bufs.cV, bufs.cI, bufs.pipeInst, 4),
      node: mkV(bufs.nV, bufs.nI, bufs.nodeInst, 2),
      shaft: gl.createVertexArray(), txt: gl.createVertexArray(), full: gl.createVertexArray(),
    };
    gl.bindVertexArray(vaos.shaft);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.shaftQuad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.shaftInst);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
    gl.bindVertexArray(vaos.txt);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.quad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.txtInst);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
    gl.bindVertexArray(null);
    particles = createTFParticles(gl, 640, [-2.5, -1.8, -1.6], [2.5, 1.8, 1.6]);
    atlas = new BadgeAtlas();
    resize();
  }
  function resize() {
    if (!gl || !canvas) return;
    const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; makeTargets(W, H); }
  }

  function floorY(j) {
    const gap = cam.top > 1.5 ? 1.15 : 1.55;
    return (Math.min(j, cam.top) - cam.top * 0.5) * gap;
  }
  function nodePos(floor, v) {
    const [u, vv] = PLACE[v];
    return [(u - 0.5) * 4.6, floorY(floor) + 0.14, (vv - 0.5) * 2.8];
  }
  function defaultGoal(vouchers) {
    const dist = [8.2, 9.4, 10.6, 11.8][vouchers] || 9.4;
    const pitch = [0.64, 0.48, 0.38, 0.30][vouchers] || 0.46;
    return { yaw: -0.20, pitch, dist, top: vouchers };
  }

  function stepPhysics(dt) {
    let moving = false;
    const f = calm ? 1 : 1 - Math.exp(-dt * 10);
    for (const k of ["yaw", "pitch", "dist", "top"]) {
      const d = goal[k] - cam[k];
      if (Math.abs(d) > 1e-4) { cam[k] += d * f; moving = true; } else cam[k] = goal[k];
    }
    if (clockDur > 0 && !calm) {
      const u = clamp((performance.now() - clockStart) / (clockDur * 1000), 0, 1);
      clock = clockFrom + (clockTo - clockFrom) * u;
      if (u < 1) moving = true; else clockDur = 0;
    } else clock = clockTo;
    return moving;
  }

  function projectToPx(vp, p) {
    const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
    const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
    const w0 = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
    if (w0 <= 0.01) return null;
    return [(x / w0 * 0.5 + 0.5) * w, (0.5 - y / w0 * 0.5) * h];
  }

  function renderFrame(dt = 0.016) {
    if (!gl || !fbos) return;
    const t0 = performance.now();
    let draws = 0;
    const floors = Math.ceil(cam.top - 0.004) + 1;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const eye = [cam.dist * sy * cp, cam.dist * sp, cam.dist * cy * cp];
    const view = lookAt(eye, [0, 0.05, 0], [0, 1, 0]);
    const proj = perspective(34 * PI / 180, w / Math.max(1, h), 0.25, 50);
    const invProj = invert4(proj);
    const vp = matMul(proj, view);
    lastVP = vp; lastEye = eye;
    const sunDir = norm([-0.42, 0.88, 0.45]);

    const opaqueSlabs = [], glassSlabs = [], pipeShells = [], pipeFluids = [], nodeData = [], shaftData = [], txtData = [], caustSrc = [], tfAtt = [];
    const { weights, at, price, w0, w1, end, endT, to, fi } = scene;
    const stepIn = (P, a, b) => P && P.some((q, i) => q === a && P[i + 1] === b);
    const nameOf = (idx) => String(fi ? idx + 1 : idx);

    // Corner architectural steel columns spanning floors
    if (floors > 1) {
      const yBot = floorY(0), yTop = floorY(floors - 1), hCol = yTop - yBot;
      for (const cx of [-2.42, 2.42]) for (const cz of [-1.52, 1.52]) {
        opaqueSlabs.push(cx, yBot, cz, 0.06, hCol, 0.06, 1, 0, 0.7, 0.75, 0.85, 0.95);
      }
    }
    // Translucent frosted glass storey slabs
    for (let j = 0; j < floors; j++) {
      glassSlabs.push(0, floorY(j) - 0.065, 0, 5.1, 0.07, 3.3, 0, 0, 0.3, 0.5, 0.85, 0.85);
    }

    // Pipes on each floor + golden voucher staircases between storeys
    for (let j = 0; j < floors; j++) {
      EDGES.forEach(([a, b], e) => {
        const i = j * N + a, k = j * N + b;
        const A = nodePos(j, a), B = nodePos(j, b), wt = weights[e];
        const startT = at[i] ?? Infinity;
        const on0 = end && stepIn(w0, i, k), on1 = end && stepIn(w1, i, k);
        const fill = end ? (on0 || on1 ? 1 : 0.15) : startT < Infinity ? clamp((clock - startT) / Math.max(0.01, wt), 0, 1) : 0;
        const fCol = on1 ? okCol : on0 ? c0Col : curCol;
        const fGlow = (on0 || on1) ? 1.0 : fill > 0 ? 0.65 : 0;
        pipeShells.push(A[0], A[1], A[2], 0.072, B[0], B[1], B[2], 1, 0.6, 0.7, 0.9, 0, wt, end && !on0 && !on1 ? 0.35 : 0.85, 0, e);
        if (fill > 0.002) {
          pipeFluids.push(A[0], A[1], A[2], 0.072, B[0], B[1], B[2], fill, fCol[0], fCol[1], fCol[2], fGlow, wt, end && !on0 && !on1 ? 0.25 : 0.96, 1, e);
        }
        // Edge weight badge on bottom floor
        if (j === 0) {
          const mid = [(A[0] + B[0]) * 0.5, A[1] + 0.22, (A[2] + B[2]) * 0.5];
          const g = atlas.get(String(wt), dark ? "rgba(18,26,44,0.88)" : "rgba(255,255,255,0.92)", dark ? "#e2e8f0" : "#0f172a");
          txtData.push(mid[0], mid[1], mid[2], 21 * dpr, g.u0, g.v0, g.u1, g.v1, 1, 1, 1, g.aspect);
        }
        // Voucher staircases ascending from floor j to floor j+1
        if (j + 1 < floors) {
          const Bup = nodePos(j + 1, b);
          const freeUsed = end && stepIn(w1, i, k + N);
          const active = !end && startT < Infinity && clock >= startT;
          const steps = 6;
          for (let s = 1; s < steps; s++) {
            const u = s / steps;
            const px = A[0] + (Bup[0] - A[0]) * u, py = A[1] + (Bup[1] - A[1]) * u, pz = A[2] + (Bup[2] - A[2]) * u;
            const col = freeUsed ? okCol : active ? goldCol : (dark ? [0.28, 0.35, 0.52] : [0.55, 0.62, 0.74]);
            const al = freeUsed ? 0.96 : active ? 0.72 : 0.26;
            const sz = freeUsed ? 0.16 : 0.11;
            opaqueSlabs.push(px, py, pz, sz, 0.032, sz * 1.4, 2, freeUsed ? 1.0 : active ? 0.45 : 0, col[0], col[1], col[2], al);
          }
          if (freeUsed) {
            const mid = [(A[0] + Bup[0]) * 0.5, (A[1] + Bup[1]) * 0.5 + 0.16, (A[2] + Bup[2]) * 0.5];
            const g = atlas.get("0", "#16a34a", "#ffffff");
            txtData.push(mid[0], mid[1], mid[2], 22 * dpr, g.u0, g.v0, g.u1, g.v1, 1, 1, 1, g.aspect);
            // Volumetric voucher light shaft ascending along the free edge
            shaftData.push(A[0], A[1], A[2], 0.34, Bup[0], Bup[1], Bup[2], 1.15, okCol[0], okCol[1], okCol[2], 1.0);
            if (tfAtt.length < 4) tfAtt.push([mid[0], mid[1], mid[2], 1.1]);
          } else if (active) {
            shaftData.push(A[0], A[1], A[2], 0.22, Bup[0], Bup[1], Bup[2], 0.55, goldCol[0], goldCol[1], goldCol[2], 0.85);
          }
        }
      });
    }

    // 3D Metallic Node Spheres + Floating Node Labels
    nodeScreen = [];
    for (let j = 0; j < floors; j++) {
      for (let v = 0; v < N; v++) {
        const i = j * N + v, P = nodePos(j, v);
        const first = i === 0, on0 = end && w0 && w0.includes(i), on1 = end && w1 && w1.includes(i);
        const reached = (at[i] ?? Infinity) <= clock;
        const isDest = end && v === to && (on0 || on1);
        let col = dark ? [0.24, 0.30, 0.44] : [0.70, 0.74, 0.82], glow = 0;
        if (first) { col = curCol; glow = 0.8; }
        else if (end) {
          if (on1) { col = okCol; glow = isDest ? 1.1 : 0.55; }
          else if (on0) { col = c0Col; glow = isDest ? 1.0 : 0.5; }
        } else if (reached) { col = curCol; glow = 0.5; }
        const rad = isDest || first ? 0.21 : 0.175;
        nodeData.push(P[0], P[1], P[2], rad, col[0], col[1], col[2], glow);
        if (glow > 0.35 && caustSrc.length < 6) caustSrc.push([P[0], P[1], P[2], glow]);
        if (glow > 0.55 && tfAtt.length < 4) tfAtt.push([P[0], P[1], P[2], 0.85]);

        const bg = first ? "#2563eb" : isDest ? (on1 ? "#15803d" : "#ea580c") : (dark ? "rgba(15,23,42,0.88)" : "rgba(255,255,255,0.92)");
        const fg = (first || isDest) ? "#ffffff" : (dark ? "#f1f5f9" : "#0f172a");
        const g = atlas.get(nameOf(i), bg, fg);
        txtData.push(P[0], P[1] + 0.32, P[2], 23 * dpr, g.u0, g.v0, g.u1, g.v1, 1, 1, 1, g.aspect);

        const sp2 = projectToPx(vp, P);
        if (sp2) nodeScreen.push({ v, i, x: sp2[0], y: sp2[1] });
      }
      // Floor label neatly inside front-right edge so it never clips
      if (scene.labels && scene.labels[j]) {
        const lp = [1.42, floorY(j) + 0.08, 1.66];
        const g = atlas.get(scene.labels[j], dark ? "rgba(15,23,42,0.88)" : "rgba(255,255,255,0.92)", dark ? "#cbd5e1" : "#334155");
        txtData.push(lp[0], lp[1], lp[2], 18 * dpr, g.u0, g.v0, g.u1, g.v1, 1, 1, 1, g.aspect);
      }
    }
    atlas.flush();

    /* ---- Pass 1: MRT Opaque G-Buffer (Color + ViewNormal/LinearDepth) ---- */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.gbuf.fbo);
    gl.viewport(0, 0, fbos.gbuf.w, fbos.gbuf.h);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.clearBufferfv(gl.COLOR, 0, new Float32Array([edgeCol[0], edgeCol[1], edgeCol[2], 1]));
    gl.clearBufferfv(gl.COLOR, 1, new Float32Array([0, 0, 1, 99.0]));
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);

    // 1a. Opaque columns + glowing stair treads
    if (opaqueSlabs.length) {
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.disable(gl.BLEND);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.slabInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(opaqueSlabs), gl.DYNAMIC_DRAW);
      gl.useProgram(progs.slabOp.p);
      gl.uniformMatrix4fv(progs.slabOp.u.uVP, false, vp); gl.uniformMatrix4fv(progs.slabOp.u.uView, false, view);
      gl.uniform3fv(progs.slabOp.u.uEye, eye); gl.uniform3fv(progs.slabOp.u.uSunDir, sunDir);
      gl.uniform1f(progs.slabOp.u.uDark, dark ? 1 : 0); gl.uniform1f(progs.slabOp.u.uTime, timeSec);
      gl.bindVertexArray(vaos.slab);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.sCount, gl.UNSIGNED_SHORT, 0, opaqueSlabs.length / 12);
      draws++;
    }
    // 1b. Inner Dijkstra liquid pipes
    if (pipeFluids.length) {
      gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.pipeInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pipeFluids), gl.DYNAMIC_DRAW);
      gl.useProgram(progs.pipeFluid.p);
      gl.uniformMatrix4fv(progs.pipeFluid.u.uVP, false, vp); gl.uniformMatrix4fv(progs.pipeFluid.u.uView, false, view);
      gl.uniform3fv(progs.pipeFluid.u.uEye, eye); gl.uniform3fv(progs.pipeFluid.u.uSunDir, sunDir);
      gl.uniform1f(progs.pipeFluid.u.uDark, dark ? 1 : 0); gl.uniform1f(progs.pipeFluid.u.uTime, timeSec);
      gl.bindVertexArray(vaos.pipe);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.cCount, gl.UNSIGNED_SHORT, 0, pipeFluids.length / 16);
      draws++;
    }
    // 1c. Optical Crystal Node Spheres
    if (nodeData.length) {
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.disable(gl.BLEND);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.nodeInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(nodeData), gl.DYNAMIC_DRAW);
      gl.useProgram(progs.node.p);
      gl.uniformMatrix4fv(progs.node.u.uVP, false, vp); gl.uniformMatrix4fv(progs.node.u.uView, false, view);
      gl.uniform3fv(progs.node.u.uEye, eye); gl.uniform3fv(progs.node.u.uSunDir, sunDir);
      gl.uniform1f(progs.node.u.uDark, dark ? 1 : 0); gl.uniform1f(progs.node.u.uFrame, frameIdx);
      gl.bindVertexArray(vaos.node);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.nCount, gl.UNSIGNED_SHORT, 0, nodeData.length / 8);
      draws++;
    }

    // Blit opaque color + depth into fbos.main so glass storeys can sample fbos.gbuf via JCGT 2026 Newton SSR
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbos.gbuf.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbos.main.fbo);
    gl.blitFramebuffer(0, 0, fbos.gbuf.w, fbos.gbuf.h, 0, 0, fbos.main.w, fbos.main.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.main.fbo);
    gl.viewport(0, 0, fbos.main.w, fbos.main.h);

    /* ---- Pass 2: JCGT 2026 Newton-Refined Spectral Glass Storeys + Pipe Shells ---- */
    gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (glassSlabs.length) {
      const csFlat = new Float32Array(24);
      caustSrc.forEach((v, idx) => csFlat.set(v, idx * 4));
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.slabInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(glassSlabs), gl.DYNAMIC_DRAW);
      gl.useProgram(progs.slabGlass.p);
      gl.uniformMatrix4fv(progs.slabGlass.u.uVP, false, vp); gl.uniformMatrix4fv(progs.slabGlass.u.uView, false, view);
      gl.uniformMatrix4fv(progs.slabGlass.u.uProj, false, proj); gl.uniformMatrix4fv(progs.slabGlass.u.uInvProj, false, invProj);
      gl.uniform3fv(progs.slabGlass.u.uEye, eye); gl.uniform3fv(progs.slabGlass.u.uSunDir, sunDir);
      gl.uniform2f(progs.slabGlass.u.uSize, fbos.main.w, fbos.main.h);
      gl.uniform4fv(progs.slabGlass.u.uCaustSrc, csFlat);
      gl.uniform1f(progs.slabGlass.u.uDark, dark ? 1 : 0); gl.uniform1f(progs.slabGlass.u.uTime, timeSec); gl.uniform1f(progs.slabGlass.u.uFrame, frameIdx);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbos.gbuf.tex); gl.uniform1i(progs.slabGlass.u.uSceneCol, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fbos.gbuf.texDN); gl.uniform1i(progs.slabGlass.u.uSceneDN, 1);
      gl.bindVertexArray(vaos.slab);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.sCount, gl.UNSIGNED_SHORT, 0, glassSlabs.length / 12);
      draws++;
    }
    if (pipeShells.length) {
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.pipeInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pipeShells), gl.DYNAMIC_DRAW);
      gl.useProgram(progs.pipeGlass.p);
      gl.uniformMatrix4fv(progs.pipeGlass.u.uVP, false, vp); gl.uniformMatrix4fv(progs.pipeGlass.u.uView, false, view);
      gl.uniform3fv(progs.pipeGlass.u.uEye, eye); gl.uniform3fv(progs.pipeGlass.u.uSunDir, sunDir);
      gl.uniform1f(progs.pipeGlass.u.uDark, dark ? 1 : 0); gl.uniform1f(progs.pipeGlass.u.uTime, timeSec);
      gl.bindVertexArray(vaos.pipe);
      gl.drawElementsInstanced(gl.TRIANGLES, bufs.cCount, gl.UNSIGNED_SHORT, 0, pipeShells.length / 16);
      draws++;
    }
    // Pass 3: Optical-depth Volumetric Voucher Light Shafts
    if (shaftData.length) {
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.shaftInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(shaftData), gl.DYNAMIC_DRAW);
      gl.useProgram(progs.shaft.p);
      gl.uniformMatrix4fv(progs.shaft.u.uVP, false, vp); gl.uniform3fv(progs.shaft.u.uEye, eye); gl.uniform3fv(progs.shaft.u.uSunDir, sunDir);
      gl.uniform1f(progs.shaft.u.uTime, timeSec); gl.uniform1f(progs.shaft.u.uDark, dark ? 1 : 0);
      gl.bindVertexArray(vaos.shaft);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shaftData.length / 12);
      draws++;
    }
    // Pass 4: Transform-Feedback GPGPU Curl-Noise Photon Particles
    if (particles && !calm) {
      particles.step(dt, timeSec, tfAtt, { speed: 0.85, spread: 1.8, height: 2.0 });
      const camRight = [view[0], view[4], view[8]], camUp = [view[1], view[5], view[9]];
      gl.blendFunc(gl.ONE, gl.ONE);
      particles.draw(vp, camRight, camUp, timeSec, dark, curCol, okCol, 0.044);
      draws++;
    }
    gl.depthMask(true);

    // Pass 5: Temporal Accumulation with 3×3 YCoCg Variance Clipping
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(vaos.full);
    const camMoved = Math.abs(cam.yaw - prevCam[0]) + Math.abs(cam.pitch - prevCam[1]) + Math.abs(cam.dist - prevCam[2]) + Math.abs(cam.top - prevCam[3]) > 1e-4;
    prevCam = [cam.yaw, cam.pitch, cam.dist, cam.top];
    const nextHist = 1 - histIdx, dstHist = fbos.hist[nextHist], prevHist = fbos.hist[histIdx];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstHist.fbo); gl.viewport(0, 0, dstHist.w, dstHist.h);
    gl.useProgram(progs.temporal.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbos.main.tex); gl.uniform1i(progs.temporal.u.uCurr, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, prevHist.tex); gl.uniform1i(progs.temporal.u.uHist, 1);
    gl.uniform2f(progs.temporal.u.uTexel, 1 / fbos.main.w, 1 / fbos.main.h);
    gl.uniform2f(progs.temporal.u.uMaxUV, 1, 1);
    gl.uniform1f(progs.temporal.u.uBlend, (!histValid || camMoved) ? 1.0 : 0.28);
    gl.uniform1f(progs.temporal.u.uGamma, 1.15);
    gl.drawArrays(gl.TRIANGLES, 0, 3); draws++;
    histIdx = nextHist; histValid = true; frameIdx++;

    // Pass 6: Kawase HDR bloom + ACES tone map
    const bloomK = hdr ? (dark ? 0.42 : 0.14) : 0;
    if (bloomK > 0) {
      let src = dstHist;
      gl.useProgram(progs.down.p);
      for (let i = 0; i < fbos.bloom.length; i++) {
        const dst = fbos.bloom[i];
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo); gl.viewport(0, 0, dst.w, dst.h);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform1i(progs.down.u.uTex, 0); gl.uniform2f(progs.down.u.uTexel, 1 / src.w, 1 / src.h);
        gl.uniform1f(progs.down.u.uThresh, i === 0 ? 0.85 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3); draws++; src = dst;
      }
      gl.useProgram(progs.up.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = fbos.bloom.length - 1; i > 0; i--) {
        const s0 = fbos.bloom[i], dst = fbos.bloom[i - 1];
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo); gl.viewport(0, 0, dst.w, dst.h);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s0.tex);
        gl.uniform1i(progs.up.u.uTex, 0); gl.uniform2f(progs.up.u.uTexel, 1 / s0.w, 1 / s0.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3); draws++;
      }
      gl.disable(gl.BLEND);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(progs.out.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dstHist.tex); gl.uniform1i(progs.out.u.uTex, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fbos.bloom[0].tex); gl.uniform1i(progs.out.u.uBloom, 1);
    gl.uniform1f(progs.out.u.uBloomK, bloomK); gl.uniform1f(progs.out.u.uDark, dark ? 1 : 0);
    gl.uniform2f(progs.out.u.uSize, canvas.width, canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3); draws++;

    // Pass 7: Crisp 3D billboarded node/weight/floor badges drawn AFTER bloom & temporal (zero blur!)
    if (txtData.length) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.txtInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(txtData), gl.DYNAMIC_DRAW);
      gl.useProgram(progs.txt.p);
      gl.uniformMatrix4fv(progs.txt.u.uVP, false, vp); gl.uniform2f(progs.txt.u.uSize, canvas.width, canvas.height);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlas.tex); gl.uniform1i(progs.txt.u.uAtlas, 0);
      gl.bindVertexArray(vaos.txt);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, txtData.length / 12);
      gl.disable(gl.BLEND);
      draws++;
    }

    const ts = performance.now();
    if (stats.lastTs) { stats.gaps.push(ts - stats.lastTs); if (stats.gaps.length > 180) stats.gaps.shift(); }
    stats.lastTs = ts; stats.cpu.push(ts - t0); if (stats.cpu.length > 180) stats.cpu.shift();
    stats.frames++; stats.drawCalls = draws;
    if (!drawn) { drawn = true; self.postMessage({ type: "drawn" }); }
  }

  function tick(ts) {
    raf = 0;
    if (!visible || !gl || gl.isContextLost()) return;
    const dt = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0.016;
    lastT = ts; timeSec += dt;
    const moving = stepPhysics(dt);
    renderFrame(dt);
    if (moving || !calm) raf = requestAnimationFrame(tick);
  }
  function wake() { if (!raf && visible && gl && !gl.isContextLost()) { lastT = 0; raf = requestAnimationFrame(tick); } }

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
        if (m.edge) edgeCol = m.edge; if (m.cur) curCol = m.cur; if (m.ok) okCol = m.ok; if (m.c0) c0Col = m.c0; if (m.gold) goldCol = m.gold;
        if (atlas) atlas.reset();
        wake();
      } else if (m.type === "calm") {
        calm = !!m.on; wake();
      } else if (m.type === "visible") {
        visible = !!m.on;
        if (visible) wake(); else { cancelAnimationFrame(raf); raf = 0; stats.lastTs = 0; }
      } else if (m.type === "scene") {
        const vChanged = scene.vouchers !== m.scene.vouchers;
        scene = { ...m.scene };
        if (vChanged || !drawn) {
          goal = defaultGoal(scene.vouchers);
          if (!drawn || m.instant) Object.assign(cam, goal);
        }
        clockFrom = m.from != null ? m.from : clock;
        clockTo = m.to != null ? m.to : clock;
        clockDur = m.instant || calm ? 0 : (m.seconds || 0);
        clockStart = performance.now();
        if (clockDur <= 0) clock = clockTo;
        wake();
      } else if (m.type === "turn") {
        goal.yaw = clamp(goal.yaw + m.by[0], -1.25, 1.25);
        goal.pitch = clamp(goal.pitch + m.by[1], 0.14, 1.22);
        wake();
      } else if (m.type === "lean") {
        const base = defaultGoal(scene.vouchers);
        goal.yaw = base.yaw + m.x * 0.18;
        goal.pitch = base.pitch - m.y * 0.08;
        wake();
      } else if (m.type === "home") {
        goal = defaultGoal(scene.vouchers); wake();
      } else if (m.type === "pick") {
        let best = null, least = 32;
        for (const n of nodeScreen) {
          const d = Math.hypot(n.x - m.at[0], n.y - m.at[1]);
          if (d < least) { least = d; best = n; }
        }
        if (best) self.postMessage({ type: "picked", v: best.v });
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
