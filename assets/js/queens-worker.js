/* 3D Marble & Obsidian Chessboard WebGL 2 Worker for Chapter 7 (queens).
   Renders twin 4×4 architectural boards with a frosted glass mirror plane (Two solutions)
   or an interactive 4×4..8×8 board with lathe-turned optical crystal PBR 3D queens, PCF soft
   shadows, multi-band photon-grid Jacobian caustics, volumetric HDR laser threat rays,
   transform-feedback sparkles, temporal variance clipping, and Kawase dual-filter bloom. */
"use strict";

importScripts("./spectral-lib.js?v=111838c35d", "./stage-lib.js?v=783ebb9b8e");

(() => {
  const { SPECTRAL_CORE_GLSL, FULL_VS, createTFParticles } = self.TiraSpectral;
  const {
    clamp, sub, dot, cross, norm, matMul, perspective, ortho, lookAt, invert4,
    createTarget, createShadowTarget, Instances, createBuffer, createVertexArray, createStage,
  } = self.TiraStage;
  const PI = Math.PI, TAU = 2 * PI;

  /* --------------------------------------------------------------- geometry */
  // Sculpted modern architectural chess Queen via smooth surface of revolution + scalloped coronet.
  function buildQueenMesh() {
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

  const SUN = { dark: norm([-0.46, 0.86, 0.42]), light: norm([-0.42, 0.90, 0.46]) };

  /* How strong is the light that each triangle of a queen throws onto the board? A strong light is small and sharp. A weak one covers
     so much of the board that all of them together would fill the map 35 times, with a veil that has no details. So a triangle goes
     into the smallest of four maps that can still show it (LAYERS). The light goes the same way here as in CAUSTIC_VS, for both
     themes, for a small and a large queen, and for the heights of a queen that falls. */
  const LAYERS = [[64, 0.0003], [128, 0.001], [256, 0.004], [512, Infinity]];      // [the side of the map, the strongest light in it]
  function splitLight({ vtx, idx }) {
    const most = new Float32Array(idx.length / 3), P = [], H = [];
    const along = (a, b, k) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], area = (Q, i, j, m) => { const c = cross(sub(Q[j], Q[i]), sub(Q[m], Q[i])); return Math.hypot(c[0], c[1], c[2]); };
    const bend = (I, N, eta) => {
      const c = clamp(-dot(I, N), -1, 1), k = 1 - eta * eta * (1 - c * c);
      return k < 0 ? null : norm([0, 1, 2].map((q) => eta * I[q] + (eta * c - Math.sqrt(k)) * N[q]));
    };
    for (const sun of Object.values(SUN)) for (const scale of [0.5, 0.9]) for (const y0 of [0.14, 0.5, 1.15]) for (const lambda of [395, 705]) {
      const I = sun.map((v) => -v), m2 = (lambda / 1000) ** 2, ior = 2.375 + 0.0285 / m2 + 0.0038 / (m2 * m2);      // CAUCHY_DIAMOND
      for (let v = 0, i = 0; v < vtx.length; v += 6, i++) {
        const p = [vtx[v] * scale, vtx[v + 1] * scale + y0, vtx[v + 2] * scale], N = norm([vtx[v + 3], vtx[v + 4], vtx[v + 5]]);
        const T = bend(I, dot(I, N) < 0 ? N : N.map((q) => -q), 1 / ior), out = bend(T, norm([-0.65 * N[0], -0.55, -0.65 * N[2]]), ior) || norm([T[0], T[1] - 0.5, T[2]]);
        P[i] = p; H[i] = along(p, out, Math.min(3.8, Math.max(0, (0.14 - p[1]) / Math.min(out[1], -0.18))));
      }
      for (let t = 0; t < most.length; t++) { const i = idx[3 * t], j = idx[3 * t + 1], m = idx[3 * t + 2]; most[t] = Math.max(most[t], area(P, i, j, m) / Math.max(area(H, i, j, m), 1e-4)); }
    }
    // Inside a layer the triangles keep their order, so neighbours still share their corners.
    const layer = (c) => LAYERS.findIndex(([, top]) => c < top), of = Array.from(most, layer), list = [...most.keys()].sort((a, b) => of[a] - of[b]);
    const ends = LAYERS.map((_, i) => 3 * of.filter((l) => l <= i).length);
    return { idx: new Uint16Array(list.flatMap((t) => [idx[3 * t], idx[3 * t + 1], idx[3 * t + 2]])), parts: ends.map((end, i) => [i ? ends[i - 1] : 0, end]) };
  }

  // Unit beveled box [-0.5, 0.5] in X/Z, [0, 1] in Y with chamfered top rim for crisp specular catchlights.
  function buildBevelBox() {
    const b = 0.045, y0 = 0, y1 = 1 - b, y2 = 1;
    const o = 0.5, in_ = 0.5 - b, bn = 0.70710678;
    const verts = [], tris = [];
    const quad = (p0, p1, p2, p3, n) => {
      const base = verts.length / 6;
      for (const p of [p0, p1, p2, p3]) verts.push(p[0], p[1], p[2], n[0], n[1], n[2]);
      tris.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    quad([-in_, y2, -in_], [-in_, y2, in_], [in_, y2, in_], [in_, y2, -in_], [0, 1, 0]);
    quad([-in_, y2, in_], [-o, y1, o], [o, y1, o], [in_, y2, in_], [0, bn, bn]);
    quad([in_, y2, -in_], [o, y1, -o], [-o, y1, -o], [-in_, y2, -in_], [0, bn, -bn]);
    quad([in_, y2, in_], [o, y1, o], [o, y1, -o], [in_, y2, -in_], [bn, bn, 0]);
    quad([-in_, y2, -in_], [-o, y1, -o], [-o, y1, o], [-in_, y2, in_], [-bn, bn, 0]);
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

vec3 envLight(vec3 R, float rough) {
  float h = clamp(R.y * .5 + .5, 0., 1.);
  vec3 base = mix(uGroundCol, uSkyCol, smoothstep(.2, .85, h));
  float box1 = smoothstep(.74 - .38 * rough, .96, dot(R, normalize(vec3(-.38, .86, .34))));
  float box2 = smoothstep(.78 - .40 * rough, .97, dot(R, normalize(vec3(.55, .68, -.48))));
  float band = exp(-abs(R.y - .16) * mix(9., 2.2, rough)) * .38;
  vec3 warm = uDark > .5 ? vec3(1.15, .98, .82) : vec3(1.15, 1.12, 1.06);
  vec3 cool = uDark > .5 ? vec3(.52, .72, 1.15) : vec3(.78, .88, 1.05);
  return base + warm * box1 * (uDark > .5 ? 1.55 : 1.1) + cool * box2 * (uDark > .5 ? .95 : .7) + cool * band * .5;
}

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
  vec3 L2 = normalize(vec3(-.62, .48, -.62));
  float nl2 = sat(dot(N, L2));
  vec3 fill = (kd * albedo / PI) * uSkyCol * nl2 * .42;
  vec3 R = reflect(-V, N);
  vec3 F_env = F_Schlick(nv, F0);
  vec3 iblDiff = (1. - F_env) * (1. - metal) * albedo * mix(uGroundCol, uSkyCol, N.y * .5 + .5) * .68;
  vec3 iblSpec = F_env * envLight(R, rough) * (1. - rough * .55);
  return (direct + fill + (iblDiff + iblSpec) * ao);
}
`;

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
  float conc = clamp(oldArea / max(newArea, 1e-4), 0.0, 5.5);
  float energy = conc * (0.28 + 0.52 * vInfo.x + 0.25 * vInfo.w) * vInfo.z;
  vec3 xyz = spectralWeightXYZ(uLambdaNm, uBands) * energy * (uDark > .5 ? 1.45 : 0.85);
  o = vec4(xyz, 0.0);
}`;

  const SPREAD_FS = `${HEAD}
uniform sampler2D uTex;
in vec2 vUV;
out vec4 o;
void main() { o = texture(uTex, vUV); }`;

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

  const BOX_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aInst0;
layout(location=3) in vec4 aInst1;
layout(location=4) in vec4 aInst2;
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
    float vein = sin(uv.x * 3.8 + uv.y * 2.1 + 4.2 * fbm(uv * 1.7));
    float v2 = smoothstep(.78, .98, abs(vein));
    vec3 base = uDark > .5 ? vec3(.22, .27, .37) : vec3(.90, .89, .86);
    vec3 streak = uDark > .5 ? vec3(.33, .40, .54) : vec3(.74, .75, .78);
    albedo = mix(base, streak, v2 * .52);
    rough = mix(.18, .28, v2);
  } else if (kind < 1.5) {
    float grain = fbm(uv * 3.4);
    albedo = uDark > .5 ? mix(vec3(.048, .062, .105), vec3(.085, .108, .165), grain) : mix(vec3(.24, .28, .35), vec3(.30, .35, .43), grain);
    rough = mix(.14, .24, grain);
  } else {
    float br = noise2(vec2(vW.x * 38., vW.z * 38.));
    albedo = uDark > .5 ? mix(vec3(.42, .34, .20), vec3(.54, .44, .27), br) : mix(vec3(.50, .44, .34), vec3(.62, .56, .45), br);
    metal = .82; rough = .30;
  }
  albedo *= mix(1., uDark > .5 ? .42 : .72, dim);
  float sh = sampleShadow(vW, N);
  float edgeAO = mix(.82, 1., smoothstep(0., .16, vLocal.y));
  vec3 col = shadePBR(vW, N, albedo, metal, rough, edgeAO, sh);
  float topMask = smoothstep(.45, .95, N.y);
  vec3 caust = sampleBoardCaustic(vW) * topMask * mix(1., .35, dim);
  col += caust * (uDark > .5 ? 1.15 : .58);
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

  const QUEEN_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aInst0;
layout(location=3) in vec4 aInst1;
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

  vec3 glassTint = uDark > .5 ? vec3(.98, .82, .44) : vec3(.92, .74, .34);
  if (state > 0.5 && state < 1.5) glassTint = vec3(.48, .84, 1.0);
  else if (state > 1.5 && state < 2.5) glassTint = vec3(1.0, .28, .26);
  else if (state > 2.5) glassTint = vec3(.34, .96, .62);

  vec3 sigma = tintToAbsorption(glassTint, uDark > .5 ? 0.92 : 1.15);
  float jitter = specHash(gl_FragCoord.xy, uFrame);

  // Surface reflection, highlight and second-bounce normal do not depend on the wavelength
  float cosV = max(dot(N, V), 0.001);
  vec3 R0 = reflect(-V, N);
  float reflLum = dot(envLight(R0, 0.06), vec3(.299, .587, .114)) + pow(sat(dot(R0, L)), 140.0) * 3.8 * sh;
  vec3 backN2 = normalize(vec3(N.z, -0.35, -N.x));
  float floorBase = uDark > .5 ? 0.45 : 0.92;
  float sunWeight = 3.2 * (0.4 + 0.6 * sh);
  vec3 xyzAcc = vec3(0.);

  for (int i = 0; i < 5; i++) {
    float lam = stratifiedLambda(i, 5, jitter);
    float ior = cauchyIOR(lam, CAUCHY_DIAMOND);
    float F1 = fresnelDielectric(cosV, 1.0, ior);
    vec3 wXYZ = spectralWeightXYZ(lam, 5.0);
    xyzAcc += wXYZ * F1 * reflLum;

    vec3 T1;
    refractSnell(-V, N, 1.0 / ior, T1);
    vec3 backN = normalize(vec3(-N.x * 0.92 - T1.x * 0.25, -N.y * 0.42 + 0.22, -N.z * 0.92 - T1.z * 0.25));
    vec3 T2;
    bool exit1 = refractSnell(T1, -backN, ior, T2);
    vec3 finalDir = T2;

    if (!exit1) {
      vec3 B1 = reflect(T1, backN);
      vec3 T3;
      finalDir = refractSnell(B1, -backN2, ior, T3) ? T3 : reflect(B1, backN2);
    }
    vec3 envIn = envLight(finalDir, 0.10);
    float sunFire = pow(sat(dot(finalDir, L)), 48.0) * sunWeight;
    float floorHit = smoothstep(0.05, -0.65, finalDir.y);
    float radI = mix(dot(envIn, vec3(.299, .587, .114)) * 1.15 + sunFire, floorBase, floorHit * 0.55);
    if (!exit1) radI *= 1.55;
    xyzAcc += wXYZ * (1.0 - F1) * radI;
  }

  vec3 spectralCrystal = xyzToLinearRGB(xyzAcc) * beerLambert(sigma, 0.52) * hAO;
  vec3 baseMetal = shadePBR(vW, N, glassTint, 0.65, 0.14, hAO, sh);
  vec3 col = mix(baseMetal, spectralCrystal, uDark > .5 ? 0.78 : 0.68);
  vec3 H = normalize(V + L);
  float spec = pow(sat(dot(N, H)), 180.0) * 1.8 * sh;
  float fres = pow(1. - sat(dot(N, V)), 3.0);
  vec3 rimCol = state > 1.5 && state < 2.5 ? vec3(1.5, .28, .24) : state > 2.5 ? vec3(.25, 1.3, .65) : vec3(.55, .92, 1.6);
  col += vec3(spec) + rimCol * fres * (0.25 + glow * 1.45 + hov * .9) * (uDark > .5 ? 1.25 : .55);
  col += glassTint * glow * (uDark > .5 ? .26 : .08);
  o = vec4(max(col, 0.), op);
}`;

  const FLOOR_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
uniform mat4 uVP;
out vec3 vW;
void main() {
  vW = vec3(aQuad.x * 18., 0., aQuad.y * 14.);
  gl_Position = uVP * vec4(vW, 1.);
}`;
  const FLOOR_FS = `${HEAD}${PBR_LIB}
uniform vec4 uBoardRect[2];
uniform int uBoards;
uniform vec2 uSize; uniform float uFine;
in vec3 vW;
out vec4 o;
void main() {
  vec3 N = vec3(0., 1., 0.);
  float sh = sampleShadow(vW, N);
  float ao = 1.;
  for (int i = 0; i < 2; i++) {
    if (i >= uBoards) break;
    vec2 q = abs(vW.xz - uBoardRect[i].xy) - uBoardRect[i].zw;
    float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
    ao *= mix(.26, 1., smoothstep(-.08, .55, d));
  }
  vec3 base = uDark > .5 ? vec3(.018, .026, .048) : vec3(.86, .89, .93);
  vec3 col = shadePBR(vW, N, base, .05, .36, ao, sh);
  vec2 cell = abs(fract(vW.xz * 1.6 + .5) - .5);
  float dotA = (1. - smoothstep(.03, .065, length(cell))) * (uDark > .5 ? .18 : .14);
  col += (uDark > .5 ? vec3(.08, .12, .22) : vec3(-.06, -.06, -.05)) * dotA * ao;
  vec2 scr = gl_FragCoord.xy / uSize;
  vec2 rim = min(scr, 1. - scr) * uSize / (46. * uFine);
  float inside = smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));
  float rad = 1. - smoothstep(4.5, 11.5, length(vW.xz * vec2(.65, 1.)));
  col = mix(uEdgeCol, col, inside * rad);
  o = vec4(max(col, 0.), 1.);
}`;

  const BEAM_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aStart;
layout(location=2) in vec4 aEnd;
layout(location=3) in vec4 aCol;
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
  float sheen = exp(-pow((vUV.x * .72 + vUV.y * .48 - .60 - .08 * sin(uTime * .9)) * 6.5, 2.)) * .48;
  float shaft = hgPhase(dot(V, normalize(uSunDir)), .52) * smoothstep(0., .4, vUV.y) * smoothstep(1., .2, vUV.y) * .85;
  vec3 prism = xyzToLinearRGB(spectralWeightXYZ(420. + 260. * fract(vUV.x * 1.4 + vUV.y * .6 + uTime * .04), 1.));
  vec3 tint = uDark > .5 ? vec3(.46, .62, 1.15) : vec3(.38, .48, .92);
  float a = uRise * (.15 + .36 * fres + .52 * border + sheen * .45);
  vec3 c = tint * (.55 + 1.45 * border) + prism * (border * 1.1 + sheen * 1.25 + shaft * .65) * (uDark > .5 ? 1.25 : .55);
  o = vec4(c * a, a);
}`;

  /* ------------------------------------------------------------------ state */
  let dark = true;
  let edgeCol = [0.04, 0.06, 0.10], accentCur = [0.22, 0.56, 1.0], accentBad = [0.95, 0.24, 0.24], accentOk = [0.16, 0.80, 0.45], accentGold = [0.98, 0.72, 0.18];
  let scene = { mode: "two", n: 4, boards: [], mirror: 0, hover: null, phone: false };
  let cam = { yaw: 0, pitch: 0.74, dist: 10.6, tx: 0, tz: 0.2 };
  let goal = { yaw: 0, pitch: 0.74, dist: 10.6, tx: 0, tz: 0.2 };
  let mirrorVal = 0, frameIdx = 0;
  let prevCam = [0, 0, 0, 0, 0];
  const queenSprings = new Map(), tileGlows = new Map(), seen = new Set(), tileMap = new Map();
  const boardRects = new Float32Array(8), proj = new Float32Array(16), view = new Float32Array(16), vp = new Float32Array(16), invVP = new Float32Array(16);
  let hasInvVP = false, settled = false, shadowOld = true;
  let mesh = null, boxes = null, queens = null, beams = null, shadow = null, caustic = null, rays = null, particles = null, lit = 0;
  const LIGHTS = 32;      // at rest the map takes in the light of so many pictures, and then it's done until something moves
  let lastBoxGeom = new Float32Array(0), lastBoxN = 0, lastQueenGeom = new Float32Array(0), lastQueenN = 0;
  const SPARK_OPT = { speed: 0.75, spread: 1.4, height: 1.5 };

  const stage = createStage({
    name: "queens", w: 860, h: 376,
    look: { levels: 4, knee: "1.85", exposure: "1.08", shoulder: [".22", ".85"], rim: "34.", clean: "all", dither: true },
    programs: {
      shadow: [SH_VS, SH_FS], caustic: [CAUSTIC_VS, CAUSTIC_FS], spread: [FULL_VS, SPREAD_FS], box: [BOX_VS, BOX_FS],
      queen: [QUEEN_VS, QUEEN_FS], floor: [FLOOR_VS, FLOOR_FS], beam: [BEAM_VS, BEAM_FS], mirror: [MIRROR_VS, MIRROR_FS],
    },
    setup, frame,
    targets: (W, H) => ({ main: createTarget(stage.gl, stage.hdr, W, H, { depth: true }) }),
    on: {
      tint(m) {
        dark = !!m.dark;
        if (m.edge) edgeCol = m.edge;
        if (m.cur) accentCur = m.cur;
        if (m.bad) accentBad = m.bad;
        if (m.ok) accentOk = m.ok;
        if (m.gold) accentGold = m.gold;
        paint();
        stage.post.forget();
        stage.wake();
      },
      scene(m) {
        const modeChanged = scene.mode !== m.scene.mode || scene.phone !== m.scene.phone;
        scene = { ...m.scene, hover: scene.hover };
        if (modeChanged) {
          goal = defaultCam();
          if (m.instant || !stage.drawn) Object.assign(cam, goal);
        }
        settled = false;
        if (m.instant) { stepPhysics(1); mirrorVal = scene.mirror || 0; stage.post.forget(); }
        stage.wake();
      },
      turn(m) {
        goal.yaw = clamp(goal.yaw + m.by[0], -1.15, 1.15);
        goal.pitch = clamp(goal.pitch + m.by[1], 0.36, 1.38);
        stage.wake();
      },
      home() { goal = defaultCam(); stage.wake(); },
      hover(m) {
        const hit = m.at ? pickAt(m.at[0], m.at[1]) : null;
        const same = (!hit && !scene.hover) || (hit && scene.hover && hit.b === scene.hover.b && hit.r === scene.hover.r && hit.c === scene.hover.c);
        if (!same) {
          scene.hover = hit;
          settled = false;
          self.postMessage({ type: "hovered", hit });
          stage.wake();
        }
      },
      pick(m) {
        const hit = pickAt(m.at[0], m.at[1]);
        if (hit) self.postMessage({ type: "picked", hit });
      },
    },
  });

  function setup(gl) {
    const qMesh = buildQueenMesh(), bMesh = buildBevelBox();
    boxes = new Instances(gl, 12, 96);
    queens = new Instances(gl, 8, 16);
    beams = new Instances(gl, 12, 32);
    const quad = createBuffer(gl, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), body = createBuffer(gl, qMesh.vtx), light = splitLight(qMesh);
    const beamQuad = createBuffer(gl, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]));
    mesh = {
      box: createVertexArray(gl, [[createBuffer(gl, bMesh.vtx), [3, 3]], [boxes, [4, 4, 4]]], createBuffer(gl, bMesh.idx, gl.ELEMENT_ARRAY_BUFFER)),
      bCount: bMesh.idx.length,
      queen: createVertexArray(gl, [[body, [3, 3]], [queens, [4, 4]]], createBuffer(gl, qMesh.idx, gl.ELEMENT_ARRAY_BUFFER)),
      qCount: qMesh.idx.length,
      light: createVertexArray(gl, [[body, [3, 3]], [queens, [4, 4]]], createBuffer(gl, light.idx, gl.ELEMENT_ARRAY_BUFFER)),
      parts: light.parts,
      floor: createVertexArray(gl, [[quad, [2]]]),
      beam: createVertexArray(gl, [[beamQuad, [2]], [beams, [4, 4, 4]]]),
    };
    shadow = createShadowTarget(gl, 1024);
    caustic = createTarget(gl, stage.hdr, 512, 512);
    rays = LAYERS.map(([side]) => createTarget(gl, stage.hdr, side, side));
    particles = createTFParticles(gl, 768, [-4.5, 0.22, -2.5], [4.5, 2.3, 2.5]);
    for (const { p, u } of Object.values(stage.programs)) {
      gl.useProgram(p);
      if (u.uShadow) gl.uniform1i(u.uShadow, 0);
      if (u.uCausticMap) gl.uniform1i(u.uCausticMap, 1);
    }
    lastBoxN = lastQueenN = 0;
    paint();
  }

  function paint() {
    const sunDir = dark ? SUN.dark : SUN.light;
    stage.share({
      uDark: dark ? 1 : 0, uSunDir: sunDir,
      uSunCol: dark ? [2.15, 1.98, 1.82] : [2.35, 2.28, 2.16],
      uSkyCol: dark ? [0.18, 0.28, 0.52] : [0.74, 0.82, 0.94],
      uGroundCol: dark ? [0.05, 0.06, 0.10] : [0.46, 0.44, 0.42],
      uEdgeCol: edgeCol, uBands: 5,
      uLightVP: matMul(ortho(-6.8, 6.8, -5.2, 5.2, 2.0, 26.0), lookAt([sunDir[0] * 12, sunDir[1] * 12, sunDir[2] * 12], [0, 0.2, 0], [0, 1, 0]).m),
    });
    settled = false;
    shadowOld = true;
  }

  /* ------------------------------------------------------------ layout/scene */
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
    if (!hasInvVP) return null;
    const nx = (px / stage.w) * 2 - 1, ny = 1 - (py / stage.h) * 2;
    const unproj = (z) => {
      const m = invVP;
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

  function stepPhysics(dt) {
    let moving = false, springsActive = false;
    const calm = stage.calm, f = calm ? 1 : 1 - Math.exp(-dt * 11);
    for (const k of ["yaw", "pitch", "dist", "tx", "tz"]) {
      const d = goal[k] - cam[k];
      if (Math.abs(d) > 1e-4) { cam[k] += d * f; moving = true; } else cam[k] = goal[k];
    }
    const md = (scene.mirror || 0) - mirrorVal;
    if (Math.abs(md) > 1e-3) { mirrorVal += md * (calm ? 1 : 1 - Math.exp(-dt * 7)); moving = true; } else mirrorVal = scene.mirror || 0;

    const layouts = boardLayouts(), boards = scene.boards || [];
    seen.clear();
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
    const fx = 1 - Math.exp(-dt * 14), fo = 1 - Math.exp(-dt * 12), fg = 1 - Math.exp(-dt * 10);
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
        sp.x += (sp.tx - sp.x) * fx;
        sp.z += (sp.tz - sp.z) * fx;
        sp.op += (top - sp.op) * fo;
        sp.glow += (sp.tGlow - sp.glow) * fg;
        if (Math.abs(ty - sp.y) > 0.002 || Math.abs(sp.vy) > 0.01 || Math.abs(top - sp.op) > 0.01 || Math.abs(sp.tGlow - sp.glow) > 0.01) moving = true;
        if (Math.abs(ty - sp.y) > 1e-5 || Math.abs(sp.vy) > 1e-5 || Math.abs(sp.tx - sp.x) > 1e-5 || Math.abs(sp.tz - sp.z) > 1e-5 || Math.abs(top - sp.op) > 1e-5 || Math.abs(sp.tGlow - sp.glow) > 1e-5) {
          springsActive = true;
        } else {
          sp.y = ty; sp.vy = 0; sp.x = sp.tx; sp.z = sp.tz; sp.op = top; sp.glow = sp.tGlow;
        }
      }
      if (!sp.alive && sp.op < 0.02) { queenSprings.delete(key); springsActive = true; }
    }
    return { moving, springsActive };
  }

  /* Compares only the geometry fields that cast shadows, so an easing glow does not redraw the shadow map. */
  function shadowMoved() {
    let changed = boxes.count !== lastBoxN || queens.count !== lastQueenN;
    const bNeed = boxes.count * 6, qNeed = queens.count * 4;
    if (lastBoxGeom.length < bNeed) { lastBoxGeom = new Float32Array(bNeed); changed = true; }
    if (lastQueenGeom.length < qNeed) { lastQueenGeom = new Float32Array(qNeed); changed = true; }
    for (let i = 0; i < boxes.count; i++) {
      const s = i * 12, d = i * 6;
      for (let k = 0; k < 6; k++) if (lastBoxGeom[d + k] !== boxes.data[s + k]) { lastBoxGeom[d + k] = boxes.data[s + k]; changed = true; }
    }
    for (let i = 0; i < queens.count; i++) {
      const s = i * 8, d = i * 4;
      for (let k = 0; k < 4; k++) if (lastQueenGeom[d + k] !== queens.data[s + k]) { lastQueenGeom[d + k] = queens.data[s + k]; changed = true; }
    }
    lastBoxN = boxes.count;
    lastQueenN = queens.count;
    return changed;
  }

  function build(dt, layouts) {
    const boards = scene.boards || [], gf = stage.calm ? 1 : 1 - Math.exp(-dt * 12);
    let glowsActive = false;
    boxes.clear();
    queens.clear();
    beams.clear();
    for (let bi = 0; bi < layouts.length; bi++) {
      const L = layouts[bi], B = boards[bi] || { n: L.n, tiles: [], rays: [], pairs: [], dim: 0 };
      const rim = L.size + 0.26;
      boardRects[bi * 4] = L.cx; boardRects[bi * 4 + 1] = L.cz; boardRects[bi * 4 + 2] = rim * 0.5; boardRects[bi * 4 + 3] = rim * 0.5;
      boxes.push(L.cx, 0.0, L.cz, rim, 0.125, rim, 2, B.dim || 0, 0, 0, 0, 0);

      tileMap.clear();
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
            if (Math.abs(tr - cur[0]) > 1e-4 || Math.abs(tg - cur[1]) > 1e-4 || Math.abs(tb - cur[2]) > 1e-4 || Math.abs(ta - cur[3]) > 1e-4) {
              glowsActive = true;
            } else {
              cur[0] = tr; cur[1] = tg; cur[2] = tb; cur[3] = ta;
            }
          }
          const gap = L.cell * 0.945;
          boxes.push(tx, 0.03, tz, gap, 0.11, gap, (r + c) & 1, dim, cur[0], cur[1], cur[2], cur[3]);
        }
      }

      for (const ray of B.rays || []) {
        const [x0, z0] = squareCenter(L, ray.r0, ray.c0);
        const [x1, z1] = squareCenter(L, ray.r1, ray.c1);
        const y = 0.14 + L.cell * 0.62;
        const [cr, cg, cb] = ray.bad ? accentBad : accentCur;
        beams.push(x0, y, z0, L.cell * 0.12, x1, y, z1, 0.0, cr, cg, cb, 0.92);
      }
      for (const [a, b] of B.pairs || []) {
        const [x0, z0] = squareCenter(L, a[0], a[1]);
        const [x1, z1] = squareCenter(L, b[0], b[1]);
        const y = 0.14 + L.cell * 0.95;
        const dist = Math.hypot(x1 - x0, z1 - z0);
        beams.push(x0, y, z0, L.cell * 0.14, x1, y, z1, 0.25 + dist * 0.18, accentBad[0], accentBad[1], accentBad[2], 1.0);
      }
    }

    for (const sp of queenSprings.values()) {
      if (sp.op < 0.01) continue;
      queens.push(sp.x, sp.y, sp.z, sp.scale, sp.glow, sp.state, sp.op, sp.hover);
    }

    boxes.send();
    queens.send();
    beams.send();
    if (shadowMoved()) shadowOld = true;
    return glowsActive;
  }

  function frame(dt) {
    const { gl, post, time, calm, targets: { main } } = stage;
    const { shadow: shade, caustic: shine, spread, box, queen, floor, beam, mirror } = stage.programs;
    const { moving, springsActive } = stepPhysics(dt);
    const layouts = boardLayouts();
    let draws = 0;

    if (springsActive || !settled) {
      const glowsActive = build(dt, layouts);
      settled = !springsActive && !glowsActive;
      lit = 0;
    }

    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const eye = [cam.tx + cam.dist * sy * cp, cam.dist * sp, cam.tz + cam.dist * cy * cp];
    const { right, up } = lookAt(eye, [cam.tx, 0.25, cam.tz], [0, 1, 0], view);
    matMul(perspective(34 * PI / 180, stage.w / Math.max(1, stage.h), 0.3, 45, proj), view, vp);
    invert4(vp, invVP);
    hasInvVP = true;

    const camera = ({ p, u }) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uVP, false, vp);
      if (u.uEye) gl.uniform3fv(u.uEye, eye);
      if (u.uTime) gl.uniform1f(u.uTime, time);
      if (u.uFrame) gl.uniform1f(u.uFrame, frameIdx);
    };

    /* Pass 1: directional shadow map, only when casters or the light changed */
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    if (shadowOld) {
      shadowOld = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo);
      gl.viewport(0, 0, shadow.w, shadow.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(shade.p);
      if (boxes.count) {
        gl.uniform1f(shade.u.uUniformScale, 0);
        gl.bindVertexArray(mesh.box);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.bCount, gl.UNSIGNED_SHORT, 0, boxes.count);
        draws++;
      }
      if (queens.count) {
        gl.uniform1f(shade.u.uUniformScale, 1);
        gl.bindVertexArray(mesh.queen);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.qCount, gl.UNSIGNED_SHORT, 0, queens.count);
        draws++;
      }
    }

    /* Pass 1b: multi-band spectral photon-grid Jacobian caustics. The wavelengths are a bit different in each picture. While the queens
       move, the map shows the light of the newest picture. At rest it becomes the average of more and more pictures, up to LIGHTS. */
    if (lit < LIGHTS) {
      const jit = (frameIdx * 0.6180339887) % 1, full = rays[rays.length - 1];
      const into = (target) => { gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo); gl.viewport(0, 0, target.w, target.h); };
      const add = ({ tex }) => { gl.bindTexture(gl.TEXTURE_2D, tex); gl.drawArrays(gl.TRIANGLES, 0, 3); draws++; };
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.clearColor(0, 0, 0, 0);
      gl.useProgram(shine.p); gl.bindVertexArray(mesh.light);
      rays.forEach((map, i) => {
        const [from, to] = mesh.parts[i];
        into(map); gl.clear(gl.COLOR_BUFFER_BIT);
        for (let b = 0; b < 5 && queens.count; b++) {
          gl.uniform1f(shine.u.uLambdaNm, 395 + (b + jit) * (310 / 5));
          gl.drawElementsInstanced(gl.TRIANGLES, to - from, gl.UNSIGNED_SHORT, 2 * from, queens.count);
          draws++;
        }
      });
      gl.useProgram(spread.p); gl.bindVertexArray(post.vao); gl.activeTexture(gl.TEXTURE0);
      for (const map of rays) if (map !== full) add(map);
      gl.blendColor(0, 0, 0, 1 / ++lit); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      into(caustic); add(full);
      gl.disable(gl.BLEND);
    }

    /* Pass 2: main HDR scene */
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shadow.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, caustic.tex);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, main.fbo);
    gl.viewport(0, 0, main.w, main.h);
    gl.clearColor(edgeCol[0], edgeCol[1], edgeCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);

    camera(floor);
    gl.uniform4fv(floor.u.uBoardRect, boardRects);
    gl.uniform1i(floor.u.uBoards, layouts.length);
    gl.uniform2f(floor.u.uSize, main.w, main.h);
    gl.bindVertexArray(mesh.floor);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    draws++;

    if (boxes.count) {
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      camera(box);
      gl.bindVertexArray(mesh.box);
      gl.drawElementsInstanced(gl.TRIANGLES, mesh.bCount, gl.UNSIGNED_SHORT, 0, boxes.count);
      draws++;
    }

    if (queens.count) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      camera(queen);
      gl.bindVertexArray(mesh.queen);
      gl.drawElementsInstanced(gl.TRIANGLES, mesh.qCount, gl.UNSIGNED_SHORT, 0, queens.count);
      draws++;
    }

    if (beams.count) {
      gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      camera(beam);
      gl.bindVertexArray(mesh.beam);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, beams.count);
      draws++;
    }

    if (scene.mode === "two" && mirrorVal > 0.01) {
      gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      camera(mirror);
      gl.uniform1f(mirror.u.uRise, mirrorVal);
      gl.bindVertexArray(mesh.floor);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      draws++;
    }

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
      particles.step(dt, time, atts, SPARK_OPT);
      gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      particles.draw(vp, right, up, time, dark, accentGold, accentCur, 0.042);
      draws++;
    }
    gl.depthMask(true);

    /* Passes 3 and 4: temporal filter, then glow and tone mapping */
    const camMoved = Math.abs(cam.yaw - prevCam[0]) + Math.abs(cam.pitch - prevCam[1]) + Math.abs(cam.dist - prevCam[2]) + Math.abs(cam.tx - prevCam[3]) + Math.abs(cam.tz - prevCam[4]) > 1e-4;
    prevCam = [cam.yaw, cam.pitch, cam.dist, cam.tx, cam.tz];
    const picture = post.accumulate(main, camMoved ? 1.0 : 0.24);
    frameIdx++;
    stage.draws = draws + post.present(picture, { glow: dark ? 0.44 : 0.16, threshold: dark ? 0.85 : 1.15, dark });
    return moving || lit < LIGHTS;
  }
})();
