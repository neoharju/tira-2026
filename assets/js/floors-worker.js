/* True 3D Multi-Storey Architectural Glass Pavilion WebGL 2 Worker for Chapter 14 (two-floors):
   1–4 translucent frosted-glass storeys, steel columns, 3D cylindrical glass pipes carrying Dijkstra's
   luminous liquid wavefront, ascending golden zero-cost voucher staircases, optical crystal node spheres,
   billboarded crisp 3D glyph labels, and HDR bloom. */
"use strict";

importScripts("./spectral-lib.js?v=17a590c396", "./stage-lib.js?v=1ba27a50a9");

(() => {
  const { SPECTRAL_CORE_GLSL, NEWTON_SSR_GLSL, createTFParticles } = self.TiraSpectral;
  const {
    clamp, norm, matMul, perspective, lookAt, invert4,
    createTexture, createTarget, Instances, createBuffer, createVertexArray, createStage,
  } = self.TiraStage;
  const PI = Math.PI, TAU = 2 * PI;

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

  /* ---------------------------------------------------------------- the texts
     All texts are in one texture. Each one is drawn when it is needed for the first time. */
  class BadgeAtlas {
    constructor(gl) {
      this.gl = gl;
      this.W = 512; this.H = 512;
      this.cv = new OffscreenCanvas(this.W, this.H);
      this.cx = this.cv.getContext("2d");
      this.tex = createTexture(gl, this.W, this.H, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      this.starts = 0;      // how many times it began again, because then all places are new
      this.reset();
    }
    reset() { this.map = new Map(); this.x = 2; this.y = 2; this.rowH = 0; this.dirty = false; this.starts++; this.cx.clearRect(0, 0, this.W, this.H); }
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
      const x = this.x, y = this.y, r = ph * 0.48;
      cx.fillStyle = pillBg;
      cx.beginPath();
      cx.moveTo(x + r, y); cx.lineTo(x + pw - r, y); cx.arcTo(x + pw, y, x + pw, y + r, r);
      cx.lineTo(x + pw, y + ph - r); cx.arcTo(x + pw, y + ph, x + pw - r, y + ph, r);
      cx.lineTo(x + r, y + ph); cx.arcTo(x, y + ph, x, y + ph - r, r);
      cx.lineTo(x, y + r); cx.arcTo(x, y, x + r, y, r); cx.closePath();
      cx.fill();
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
      const { gl } = this;
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.cv);
      this.dirty = false;
    }
  }

  /* ---------------------------------------------------------------- state */
  const PLACE = [[0.10, 0.16], [0.55, 0.16], [0.10, 0.84], [0.55, 0.84], [0.90, 0.50]];
  const EDGES = [[0, 1], [0, 2], [1, 2], [1, 3], [1, 4], [2, 3], [3, 4]];
  const N = PLACE.length, AXES = ["yaw", "pitch", "dist", "top"], SUN = norm([-0.42, 0.88, 0.45]), PULL = { speed: 0.85, spread: 1.8, height: 2.0 };
  let dark = true, curCol = [0.22, 0.58, 1.0], okCol = [0.16, 0.84, 0.48], c0Col = [0.95, 0.45, 0.18], goldCol = [0.98, 0.74, 0.20];
  let scene = { vouchers: 1, to: 4, weights: [4, 1, 2, 3, 5, 2, 3], at: [], w0: [], w1: [], end: false, fi: false, labels: [] };
  let clock = 0, clockFrom = 0, clockTo = 0, clockDur = 0, clockStart = 0;
  const cam = { yaw: -0.22, pitch: 0.46, dist: 9.2, top: 1 };
  let goal = { ...cam };

  const shown = { yaw: 0, pitch: 0, dist: 0, top: 0, clock: 0, w: 0, h: 0, dpr: 0 };      // what the last picture shows
  let stale = true, places = [], pulls = [], parts = null, atlas = null, sparks = null, camera = null, frames = 0;
  const ground = new Float32Array([0.04, 0.06, 0.10, 1]), FAR = new Float32Array([0, 0, 1, 99]), caustics = new Float32Array(24);
  const proj = new Float32Array(16), invProj = new Float32Array(16), view = new Float32Array(16), vp = new Float32Array(16);

  const stage = createStage({
    name: "floors", w: 780, h: 430, antialias: true, smooth: false,
    look: { levels: 3, knee: "1.8", exposure: "1.06", shoulder: [".22", ".85"], rim: "32.", clean: "all", dither: false },
    programs: {
      solid: [SLAB_VS, SLAB_OPAQUE_FS], glass: [SLAB_VS, SLAB_GLASS_FS], fluid: [PIPE_VS, PIPE_FLUID_FS], shell: [PIPE_VS, PIPE_GLASS_FS],
      node: [NODE_VS, NODE_FS], shaft: [SHAFT_VS, SHAFT_FS], text: [TXT_VS, TXT_FS],
    },
    setup, frame,
    targets(W, H) {
      const { gl, hdr } = stage;
      stage.share({ uSize: [W, H] });
      return { solid: createTarget(gl, hdr, W, H, { depth: true, second: true }), main: createTarget(gl, hdr, W, H, { depth: true }) };
    },
    on: {
      tint(m) {
        dark = !!m.dark;
        if (m.edge) ground.set(m.edge);
        if (m.cur) curCol = m.cur;
        if (m.ok) okCol = m.ok;
        if (m.c0) c0Col = m.c0;
        if (m.gold) goldCol = m.gold;
        paint();
        stage.wake();
      },
      scene(m) {
        const { vouchers } = scene;
        scene = { ...m.scene };
        if (scene.vouchers !== vouchers || !stage.drawn) {
          goal = home();
          if (!stage.drawn || m.instant) Object.assign(cam, goal);
        }
        clockFrom = m.from ?? clock;
        clockTo = m.to ?? clock;
        clockDur = m.instant || stage.calm ? 0 : m.seconds || 0;
        clockStart = performance.now();
        if (clockDur <= 0) clock = clockTo;
        stale = true;
        stage.wake();
      },
      turn(m) {
        goal.yaw = clamp(goal.yaw + m.by[0], -1.25, 1.25);
        goal.pitch = clamp(goal.pitch + m.by[1], 0.14, 1.22);
        stage.wake();
      },
      lean(m) {
        const { yaw, pitch } = home();
        goal.yaw = yaw + m.x * 0.18;
        goal.pitch = pitch - m.y * 0.08;
        stage.wake();
      },
      home() { goal = home(); stage.wake(); },
      pick(m) {
        let best = -1, least = 32;
        places.forEach((place, i) => {
          const at = onScreen(place), far = at ? Math.hypot(at[0] - m.at[0], at[1] - m.at[1]) : Infinity;
          if (far < least) { least = far; best = i % N; }
        });
        if (best >= 0) self.postMessage({ type: "picked", v: best });
      },
    },
  });

  function setup(gl) {
    const mesh = ({ vtx, idx }) => ({ from: [createBuffer(gl, vtx), [3, 3]], indices: createBuffer(gl, idx, gl.ELEMENT_ARRAY_BUFFER), count: idx.length });
    const quad = (...corners) => ({ from: [createBuffer(gl, new Float32Array(corners)), [2]], indices: null, count: 4 });
    // Two parts can have the same mesh, but each has copies of its own, so that they can stay in the GPU
    const part = ({ from, indices, count }, size, room) => {
      const copies = new Instances(gl, size, room);
      return { copies, indices, count, vao: createVertexArray(gl, [from, [copies, Array(size / 4).fill(4)]], indices) };
    };
    const slab = mesh(buildSlab()), pipe = mesh(buildCyl());
    parts = {
      solid: part(slab, 12, 128), glass: part(slab, 12), fluid: part(pipe, 16), shell: part(pipe, 16), node: part(mesh(buildSphere()), 8),
      shaft: part(quad(-1, 0, 1, 0, -1, 1, 1, 1), 12), text: part(quad(-1, -1, 1, -1, -1, 1, 1, 1), 12),
    };
    sparks = createTFParticles(gl, 640, [-2.5, -1.8, -1.6], [2.5, 1.8, 1.6]);
    atlas = new BadgeAtlas(gl);
    const { glass } = stage.programs;
    gl.useProgram(glass.p);
    gl.uniform1i(glass.u.uSceneDN, 1);      // the other textures have the unit 0
    stage.share({ uSunDir: SUN });
    paint();
    shown.w = 0;      // the new programs have no camera yet
  }

  /* The theme. The colours of the texts belong to it too. */
  function paint() {
    stage.share({ uDark: dark ? 1 : 0 });
    atlas.reset();
    stale = true;
  }

  /* Where the camera looks from when nobody moves it. A higher building needs more distance. */
  function home() {
    const { vouchers } = scene;
    return { yaw: -0.20, pitch: [0.64, 0.48, 0.38, 0.30][vouchers] || 0.46, dist: [8.2, 9.4, 10.6, 11.8][vouchers] || 9.4, top: vouchers };
  }

  function step(dt) {
    let moving = false;
    const f = stage.calm ? 1 : 1 - Math.exp(-dt * 10);
    for (const k of AXES) {
      const d = goal[k] - cam[k];
      if (Math.abs(d) > 1e-4) { cam[k] += d * f; moving = true; } else cam[k] = goal[k];
    }
    if (clockDur > 0 && !stage.calm) {
      const u = clamp((performance.now() - clockStart) / (clockDur * 1000), 0, 1);
      clock = clockFrom + (clockTo - clockFrom) * u;
      if (u < 1) moving = true; else clockDur = 0;
    } else clock = clockTo;
    return moving;
  }

  /* Where a point of the last picture is on the page, or null if it is behind the camera. */
  function onScreen([x, y, z]) {
    const row = (r) => vp[r] * x + vp[4 + r] * y + vp[8 + r] * z + vp[12 + r], depth = row(3);
    return depth > 0.01 ? [(row(0) / depth * 0.5 + 0.5) * shown.w, (0.5 - row(1) / depth * 0.5) * shown.h] : null;
  }

  /* Tells all programs where the camera is. They keep that until it moves. */
  function aim() {
    const { w, h } = stage, { yaw, pitch, dist } = cam, cp = Math.cos(pitch);
    const eye = [dist * Math.sin(yaw) * cp, dist * Math.sin(pitch), dist * Math.cos(yaw) * cp];
    camera = lookAt(eye, [0, 0.05, 0], [0, 1, 0], view);
    perspective(34 * PI / 180, w / Math.max(1, h), 0.25, 50, proj);
    matMul(proj, view, vp);
    stage.share({ uVP: vp, uView: view, uProj: proj, uInvProj: invert4(proj, invProj), uEye: eye });
    Object.assign(shown, cam, { w, h });
  }

  /* ---------------------------------------------------------------- the building
     The floors of glass, the pipes with the light in them, the stairs between the floors, the nodes, and all texts. */
  function build() {
    const { weights, at, w0, w1, end, to, fi, labels } = scene, { gl, programs } = stage, { top } = cam, dpr = stage.dpr * stage.fine;
    const [solid, glass, fluid, shell, node, shaft, text] = Object.values(parts).map(({ copies }) => { copies.clear(); return copies; });
    const floors = Math.ceil(top - 0.004) + 1, gap = top > 1.5 ? 1.15 : 1.55;
    const floorY = (j) => (Math.min(j, top) - top * 0.5) * gap, { starts } = atlas;
    const goes = (way, i, k) => way && way.some((q, n) => q === i && way[n + 1] === k);
    const back = dark ? "rgba(15,23,42,0.88)" : "rgba(255,255,255,0.92)";
    const write = (what, x, y, z, high, pill, ink) => {
      const g = atlas.get(what, pill, ink);
      text.push(x, y, z, high * dpr, g.u0, g.v0, g.u1, g.v1, 1, 1, 1, g.aspect);
    };
    let sources = 0;
    caustics.fill(0);
    pulls = [];
    places = Array.from({ length: floors * N }, (_, i) => { const [u, v] = PLACE[i % N]; return [(u - 0.5) * 4.6, floorY(Math.floor(i / N)) + 0.14, (v - 0.5) * 2.8]; });

    if (floors > 1) {      // steel columns in the corners
      const low = floorY(0), high = floorY(floors - 1) - low;
      for (const x of [-2.42, 2.42]) for (const z of [-1.52, 1.52]) solid.push(x, low, z, 0.06, high, 0.06, 1, 0, 0.7, 0.75, 0.85, 0.95);
    }
    for (let j = 0; j < floors; j++) glass.push(0, floorY(j) - 0.065, 0, 5.1, 0.07, 3.3, 0, 0, 0.3, 0.5, 0.85, 0.85);

    for (let j = 0; j < floors; j++) EDGES.forEach(([a, b], e) => {
      const i = j * N + a, k = j * N + b, A = places[i], B = places[k], weight = weights[e], start = at[i] ?? Infinity;
      const on0 = end && goes(w0, i, k), on1 = end && goes(w1, i, k), off = end && !on0 && !on1;
      const full = end ? (off ? 0.15 : 1) : start < Infinity ? clamp((clock - start) / Math.max(0.01, weight), 0, 1) : 0;
      const light = on1 ? okCol : on0 ? c0Col : curCol;
      shell.push(A[0], A[1], A[2], 0.072, B[0], B[1], B[2], 1, 0.6, 0.7, 0.9, 0, weight, off ? 0.35 : 0.85, 0, e);
      if (full > 0.002) fluid.push(A[0], A[1], A[2], 0.072, B[0], B[1], B[2], full, light[0], light[1], light[2], on0 || on1 ? 1 : 0.65, weight, off ? 0.25 : 0.96, 1, e);
      if (j === 0) write(String(weight), (A[0] + B[0]) * 0.5, A[1] + 0.22, (A[2] + B[2]) * 0.5, 21, dark ? "rgba(18,26,44,0.88)" : "rgba(255,255,255,0.92)", dark ? "#e2e8f0" : "#0f172a");
      if (j + 1 === floors) return;

      // The stair to the next floor costs nothing, but it takes a voucher
      const C = places[k + N], free = end && goes(w1, i, k + N), open = !end && start < Infinity && clock >= start;
      const color = free ? okCol : open ? goldCol : dark ? [0.28, 0.35, 0.52] : [0.55, 0.62, 0.74], size = free ? 0.16 : 0.11;
      for (let s = 1; s < 6; s++) {
        const u = s / 6;
        solid.push(A[0] + (C[0] - A[0]) * u, A[1] + (C[1] - A[1]) * u, A[2] + (C[2] - A[2]) * u, size, 0.032, size * 1.4, 2, free ? 1 : open ? 0.45 : 0, color[0], color[1], color[2], free ? 0.96 : open ? 0.72 : 0.26);
      }
      if (free) {
        const x = (A[0] + C[0]) * 0.5, y = (A[1] + C[1]) * 0.5 + 0.16, z = (A[2] + C[2]) * 0.5;
        write("0", x, y, z, 22, "#16a34a", "#ffffff");
        shaft.push(A[0], A[1], A[2], 0.34, C[0], C[1], C[2], 1.15, okCol[0], okCol[1], okCol[2], 1);
        if (pulls.length < 4) pulls.push([x, y, z, 1.1]);
      } else if (open) shaft.push(A[0], A[1], A[2], 0.22, C[0], C[1], C[2], 0.55, goldCol[0], goldCol[1], goldCol[2], 0.85);
    });

    for (let j = 0; j < floors; j++) {
      for (let v = 0; v < N; v++) {
        const i = j * N + v, [x, y, z] = places[i], first = i === 0;
        const on0 = end && w0 && w0.includes(i), on1 = end && w1 && w1.includes(i), last = v === to && (on0 || on1);
        let color = dark ? [0.24, 0.30, 0.44] : [0.70, 0.74, 0.82], glow = 0;
        if (first) { color = curCol; glow = 0.8; }
        else if (on1) { color = okCol; glow = last ? 1.1 : 0.55; }
        else if (on0) { color = c0Col; glow = last ? 1.0 : 0.5; }
        else if (!end && (at[i] ?? Infinity) <= clock) { color = curCol; glow = 0.5; }
        node.push(x, y, z, last || first ? 0.21 : 0.175, color[0], color[1], color[2], glow);
        if (glow > 0.35 && sources < 6) caustics.set([x, y, z, glow], 4 * sources++);
        if (glow > 0.55 && pulls.length < 4) pulls.push([x, y, z, 0.85]);
        write(String(fi ? i + 1 : i), x, y + 0.32, z, 23, first ? "#2563eb" : last ? (on1 ? "#15803d" : "#ea580c") : back, first || last ? "#ffffff" : dark ? "#f1f5f9" : "#0f172a");
      }
      if (labels?.[j]) write(labels[j], 1.42, floorY(j) + 0.08, 1.66, 18, back, dark ? "#cbd5e1" : "#334155");
    }

    for (const { copies } of Object.values(parts)) copies.send();
    atlas.flush();
    gl.useProgram(programs.glass.p);
    gl.uniform4fv(programs.glass.u.uCaustSrc, caustics);
    Object.assign(shown, { top, clock, dpr });
    stale = atlas.starts !== starts;      // the texts before the new start have lost their places
  }

  function frame(dt) {
    const { gl, post, time, calm, programs, targets: { solid, main } } = stage;
    const moving = step(dt), number = frames++;
    const jump = AXES.reduce((sum, k) => sum + Math.abs(cam[k] - shown[k]), 0);      // how far the camera went since the last picture
    let draws = 0;
    if (stale || cam.top !== shown.top || clock !== shown.clock || stage.dpr * stage.fine !== shown.dpr) build();
    if (jump > 0 || stage.w !== shown.w || stage.h !== shown.h) aim();

    const draw = (name) => {
      const { p, u } = programs[name], { vao, copies, indices, count } = parts[name];
      if (!copies.count) return;
      gl.useProgram(p);
      if (u.uTime) gl.uniform1f(u.uTime, time);
      if (u.uFrame) gl.uniform1f(u.uFrame, number);
      gl.bindVertexArray(vao);
      if (indices) gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0, copies.count);
      else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, count, copies.count);
      draws++;
    };

    // The sparks move in the GPU, towards the bright nodes and the free stairs
    if (!calm) sparks.step(dt, time, pulls, PULL);

    /* Pass 1: everything that is not clear. The glass also needs its normals and its depth, so they go into a second texture */
    gl.bindFramebuffer(gl.FRAMEBUFFER, solid.fbo);
    gl.viewport(0, 0, solid.w, solid.h);
    gl.clearBufferfv(gl.COLOR, 0, ground);
    gl.clearBufferfv(gl.COLOR, 1, FAR);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    draw("solid");
    gl.disable(gl.CULL_FACE);
    draw("fluid");
    gl.enable(gl.CULL_FACE);
    draw("node");

    /* Pass 2: the glass. It reads the picture of pass 1, so it is drawn onto a copy of it */
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, main.fbo);
    gl.blitFramebuffer(0, 0, solid.w, solid.h, 0, 0, main.w, main.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, solid.second);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, solid.tex);
    gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    draw("glass");
    draw("shell");

    // Light without a surface: over the stairs, and the sparks
    gl.blendFunc(gl.ONE, gl.ONE);
    draw("shaft");
    if (!calm) { sparks.draw(vp, camera.right, camera.up, time, dark, curCol, okCol, 0.044); draws++; }
    gl.depthMask(true);

    /* Passes 3 and 4: the temporal filter, then the glow and the tone mapping */
    const picture = post.accumulate(main, jump > 1e-4 ? 1 : 0.28);
    draws += post.present(picture, { glow: dark ? 0.42 : 0.14, threshold: 0.85, dark });

    // The texts come last, onto the canvas itself, so that no filter makes them soft
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlas.tex);
    draw("text");
    stage.draws = draws;
    return moving;
  }
})();
