/* Full-spectral path-traced loupe and Dinic max-flow WebGL 2 worker (Chapter 16: cut-out).
   Runs the 120x66 pixel-graph Dinic solver off the main thread and renders the painting,
   capacities lattice, 7-band flint-glass loupe, Jacobian spectral caustics, and
   transform-feedback contour photons via the shared stage pipeline. */
"use strict";

importScripts("./spectral-lib.js?v=111838c35d", "./stage-lib.js?v=783ebb9b8e");

(() => {
  const { SPECTRAL_CORE_GLSL, FULL_VS } = self.TiraSpectral;
  const { clamp, createTexture, createTarget, createBuffer, createVertexArray, createStage } = self.TiraStage;

  const PW = 120, PH = 66, N = PW * PH, R_BRUSH = 1.35;
  const ART_W = PW * 4, ART_H = PH * 4, TF_COUNT = 512;
  const blend = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* --------------------------------------------------- procedural paintings */
  const dice = (x, y, s = 0) => {
    let h = Math.imul(Math.floor(x) + 37, 374761393) + Math.imul(Math.floor(y) + 17, 668265263) + Math.imul(s + 1, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x, y, s = 0) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    const sx = u * u * (3 - 2 * u), sy = v * v * (3 - 2 * v);
    return blend(blend(dice(i, j, s), dice(i + 1, j, s), sx), blend(dice(i, j + 1, s), dice(i + 1, j + 1, s), sx), sy);
  };
  const fbm = (x, y, s = 0) => 0.54 * noise(x, y, s) + 0.3 * noise(2 * x + 13.7, 2 * y + 7.1, s + 3) + 0.16 * noise(4 * x + 5.3, 4 * y + 19.2, s + 7);
  const seg = (x, y, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay, u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
    return [Math.hypot(x - ax - dx * u, y - ay - dy * u), u];
  };
  const oval = (x, y, cx, cy, rx, ry, a = 0) => {
    const c = Math.cos(a), s = Math.sin(a), u = (x - cx) * c + (y - cy) * s, v = -(x - cx) * s + (y - cy) * c;
    return (Math.hypot(u / rx, v / ry) - 1) * Math.min(rx, ry);
  };
  const tri = (x, y, ax, ay, bx, by, cx, cy) => {
    const e = (x1, y1, x2, y2) => (x - x1) * (y2 - y1) - (y - y1) * (x2 - x1);
    const d = Math.min(seg(x, y, ax, ay, bx, by)[0], seg(x, y, bx, by, cx, cy)[0], seg(x, y, cx, cy, ax, ay)[0]);
    const s1 = e(ax, ay, bx, by), s2 = e(bx, by, cx, cy), s3 = e(cx, cy, ax, ay);
    return ((s1 <= 0 && s2 <= 0 && s3 <= 0) || (s1 >= 0 && s2 >= 0 && s3 >= 0)) ? -d : d;
  };
  const smoothMin = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k); return blend(b, a, h) - k * h * (1 - h); };

  const SCENES = {
    fox: {
      strokes: [[1, [34, 25.4], [44, 23], [51, 25], [56, 38], [66, 48], [76, 55], [88, 57.5]]],
      look: [67.5, 36], least: 0.93,
      inside(x, y) {
        const head = oval(x, y, 42, 23, 12.2, 9.2, -0.06);
        const snout = tri(x, y, 22, 27.5, 39, 17, 39, 31);
        const ear1 = tri(x, y, 42, 16, 48, 5.5, 53, 17);
        const ear2 = tri(x, y, 36, 17, 40, 7.5, 45, 16);
        const body = oval(x, y, 64, 43, 21.5, 13.5, 0.22);
        const neck = oval(x, y, 51, 32, 10.5, 9.5, 0.45);
        const tail = oval(x, y, 86, 53, 18.5, 8.2, 0.34);
        const leg1 = oval(x, y, 52, 54, 4.2, 8.8, 0.08);
        const leg2 = oval(x, y, 60, 56, 4.0, 7.5, -0.04);
        return smoothMin(smoothMin(smoothMin(head, snout, 3.2), Math.min(ear1, ear2), 1.6), smoothMin(smoothMin(body, neck, 4.5), smoothMin(tail, Math.min(leg1, leg2), 2.5), 3.8), 3.2);
      },
      paint(x, y) {
        const d = this.inside(x, y);
        const sky = y < 44;
        const n1 = fbm(x * 0.06, y * 0.06, 1);
        let bg = sky
          ? [blend(0.11, 0.24, y / 44) + 0.04 * n1, blend(0.18, 0.34, y / 44) + 0.05 * n1, blend(0.32, 0.50, y / 44) + 0.06 * n1]
          : [blend(0.76, 0.88, (y - 44) / 22) + 0.05 * n1, blend(0.82, 0.92, (y - 44) / 22) + 0.04 * n1, blend(0.90, 0.96, (y - 44) / 22)];
        if (sky) {
          const ridge = 34 + 5 * Math.sin(x * 0.09) + 4 * n1;
          if (y > ridge) bg = [0.16, 0.24, 0.36];
        }
        if (d > 0.6) return bg;
        const fur = fbm(x * 0.35, y * 0.35, 11);
        let fg = [0.82 + 0.14 * fur, 0.36 + 0.10 * fur, 0.11 + 0.05 * fur];
        if (x > 89 && y > 47) { const t = sstep(89, 95, x); fg = fg.map((v, i) => blend(v, [0.90, 0.92, 0.95][i], t)); }
        const chest = sstep(9, 1, Math.hypot(x - 44, (y - 36) * 0.7));
        const cheek = sstep(7, 1, Math.hypot(x - 36, y - 27));
        const cream = Math.max(chest * 0.85, cheek * 0.78);
        fg = fg.map((v, i) => blend(v, [0.95, 0.91, 0.85][i], cream));
        if (Math.hypot(x - 23.5, y - 27.2) < 2.2) fg = [0.09, 0.08, 0.10];
        if (Math.hypot(x - 37.5, y - 22.0) < 1.8) fg = [0.07, 0.06, 0.08];
        if (y < 11.5 && x > 38 && x < 52) fg = [0.18, 0.12, 0.10];
        if (y > 57 && x > 47 && x < 65) fg = [0.15, 0.11, 0.10];
        const a = sstep(0.6, -0.6, d);
        return bg.map((v, i) => blend(v, fg[i], a));
      },
    },
    bird: {
      strokes: [[1, [46.5, 25], [52, 25], [60, 35], [72, 35], [88, 28]]],
      look: [72.5, 45], least: 0.80,
      inside(x, y) {
        const body = oval(x, y, 63, 33, 18, 11.5, -0.22);
        const head = oval(x, y, 47, 23, 9.2, 8.2, 0);
        const beak = tri(x, y, 27, 24, 41, 20.5, 41, 26);
        const tail = tri(x, y, 76, 30, 99, 21, 95, 32);
        return smoothMin(smoothMin(body, head, 3.0), Math.min(beak, tail), 1.8);
      },
      paint(x, y) {
        const n1 = fbm(x * 0.05, y * 0.05, 5);
        let bg = [0.16 + 0.12 * n1, 0.28 + 0.16 * n1, 0.22 + 0.10 * n1];
        const [bd] = seg(x, y, 10, 56, 112, 40);
        if (bd < 4.5 + 1.2 * n1) bg = [0.16 + 0.06 * n1, 0.12 + 0.04 * n1, 0.10 + 0.03 * n1];
        const d = this.inside(x, y);
        if (d > 0.6) return bg;
        const fe = fbm(x * 0.4, y * 0.4, 17);
        let fg = [0.09 + 0.08 * fe, 0.34 + 0.22 * fe, 0.68 + 0.18 * fe];
        const belly = sstep(29, 39, y) * sstep(82, 52, x);
        fg = fg.map((v, i) => blend(v, [0.88, 0.48, 0.14][i], belly * 0.85));
        if (x < 41) fg = [0.22, 0.20, 0.24];
        if (Math.hypot(x - 45.5, y - 21.8) < 1.8) fg = [0.05, 0.05, 0.07];
        const a = sstep(0.6, -0.6, d);
        return bg.map((v, i) => blend(v, fg[i], a));
      },
    },
    fish: {
      strokes: [[1, [24, 34], [70, 33]]],
      look: [78.5, 30.5], least: 0.93,
      inside(x, y) {
        const body = oval(x, y, 47, 33, 27, 13.5, 0.04);
        const tail = tri(x, y, 71, 33, 98, 17, 96, 49);
        const fin1 = tri(x, y, 40, 21, 56, 11, 62, 22);
        const fin2 = tri(x, y, 44, 44, 58, 53, 62, 43);
        return smoothMin(smoothMin(body, tail, 3.0), Math.min(fin1, fin2), 2.2);
      },
      paint(x, y) {
        const n1 = fbm(x * 0.08, y * 0.08, 9);
        const caustic = Math.pow(Math.max(0, Math.sin(x * 0.24 + n1 * 4) * Math.cos(y * 0.26 - n1 * 4)), 4) * 0.16;
        let bg = [0.04 + caustic * 0.3, 0.14 + 0.08 * n1 + caustic * 0.7, 0.22 + 0.12 * n1 + caustic];
        const d = this.inside(x, y);
        if (d > 0.6) return bg;
        const sc = 0.5 + 0.5 * Math.sin(x * 1.6) * Math.cos(y * 1.8);
        let fg = [0.92 + 0.06 * sc, 0.42 + 0.18 * sc, 0.08 + 0.06 * sc];
        if (x > 74) { const t = sstep(74, 88, x); fg = fg.map((v, i) => blend(v, [0.32, 0.46, 0.56][i], t * 0.78)); }
        const spot = sstep(0.55, 0.72, fbm(x * 0.13, y * 0.13, 31));
        fg = fg.map((v, i) => blend(v, [0.96, 0.94, 0.90][i], spot * 0.72));
        if (Math.hypot(x - 27.5, y - 29.5) < 2.2) fg = [0.06, 0.06, 0.08];
        const a = sstep(0.6, -0.6, d);
        return bg.map((v, i) => blend(v, fg[i], a));
      },
    },
  };

  /* ------------------------------------------------ Dinic max-flow solver */
  class PixelCut {
    constructor(capFn) {
      this.cap = [new Uint16Array(N), new Uint16Array(N), new Uint16Array(N), new Uint16Array(N)];
      this.room = [new Uint16Array(N), new Uint16Array(N), new Uint16Array(N), new Uint16Array(N)];
      this.way = [1, PW, -1, -PW];
      this.side = new Int8Array(N);
      this.level = new Int32Array(N);
      this.next = new Uint8Array(N);
      this.queue = new Int32Array(N);
      this.path = new Int32Array(N);
      for (let p = 0; p < N; p++) {
        if (p % PW < PW - 1) this.cap[0][p] = this.cap[2][p + 1] = capFn(p, p + 1);
        if (p + PW < N) this.cap[1][p] = this.cap[3][p + PW] = capFn(p, p + PW);
      }
      this.start();
    }
    start() {
      for (let k = 0; k < 4; k++) this.room[k].set(this.cap[k]);
      this.flow = 0;
    }
    solve() {
      const { level, next, queue, side, room, way, path } = this;
      for (;;) {
        level.fill(-1);
        let end = 0, last = -1;
        for (let p = 0; p < N; p++) if (side[p] > 0) { level[p] = 0; queue[end++] = p; }
        for (let i = 0; i < end; i++) {
          const p = queue[i];
          if (last >= 0 && level[p] >= last) break;
          for (let k = 0; k < 4; k++) {
            if (!room[k][p]) continue;
            const q = p + way[k];
            if (level[q] >= 0) continue;
            level[q] = level[p] + 1;
            if (side[q] < 0) last = level[q]; else queue[end++] = q;
          }
        }
        if (last < 0) break;
        next.fill(0);
        for (let at = 0; at < end; at++) {
          const s = queue[at];
          if (level[s] !== 0) break;
          for (;;) {
            let p = s, depth = 0, found = false;
            for (;;) {
              if (side[p] < 0) { found = true; break; }
              let k = next[p];
              for (; k < 4; k++) if (room[k][p] && level[p + way[k]] === level[p] + 1) break;
              next[p] = k;
              if (k < 4) { path[depth++] = p; p += way[k]; continue; }
              if (!depth) break;
              p = path[--depth]; next[p]++;
            }
            if (!found) break;
            let least = 1e9;
            for (let i = 0; i < depth; i++) least = Math.min(least, room[next[path[i]]][path[i]]);
            for (let i = 0; i < depth; i++) { const a = path[i], k = next[a]; room[k][a] -= least; room[k ^ 2][a + way[k]] += least; }
            this.flow += least;
          }
        }
      }
      return Uint8Array.from(level, (l) => (l >= 0 ? 1 : 0));
    }
  }

  /* Polar disc mesh for the 5-band photon-grid Jacobian caustics through the loupe. */
  function buildDiscMesh(rings, segs) {
    const v = [], idx = [];
    for (let r = 0; r <= rings; r++) {
      const rn = r / rings;
      for (let s = 0; s <= segs; s++) {
        const ang = (s / segs) * Math.PI * 2;
        v.push(rn * Math.cos(ang), rn * Math.sin(ang));
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * stride + s, b = a + 1, c = a + stride, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    return { vtx: new Float32Array(v), idx: new Uint16Array(idx) };
  }

  /* --------------------------------------------------------------- shaders */
  const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

  /* Pass 1: all 5 Cauchy spectral bands drawn in one instanced call (band = gl_InstanceID). */
  const LOUPE_CAUSTIC_VS = `${HEAD}
${SPECTRAL_CORE_GLSL}
layout(location=0) in vec2 aDisc;
uniform vec2 uSize, uLoupe;
out vec3 vOrig, vHit;
out float vLam, vRim;
void main() {
  float radPx = min(uSize.x, uSize.y) * 0.22;
  vec2 radUV = vec2(radPx / uSize.x, radPx / uSize.y);
  float r2 = dot(aDisc, aDisc);
  vRim = smoothstep(0.05, 0.95, sqrt(r2));
  float nz = sqrt(max(1.0 - r2 * 0.78, 0.08));
  vec3 N = normalize(vec3(aDisc * 0.88, nz));
  const vec3 L = normalize(vec3(-0.38, -0.32, 0.86));

  float lam = stratifiedLambda(gl_InstanceID, 5, 0.5);
  vLam = lam;
  float nF = cauchyIOR(lam, CAUCHY_FLINT);
  vec3 T1, T2;
  refractSnell(-L, N, 1.0 / nF, T1);
  vec3 Nback = normalize(vec3(aDisc * 0.42, -sqrt(max(1.0 - r2 * 0.22, 0.2))));
  vec3 exitD = refractSnell(T1, -Nback, nF, T2) ? T2 : reflect(T1, -Nback);
  float zGlass = 0.42 * (1.0 - 0.65 * r2) + 0.14;
  vec2 hitOff = aDisc + exitD.xy * (zGlass / max(abs(exitD.z), 0.18)) * 0.62;

  vOrig = vec3(aDisc, 0.0);
  vHit = vec3(hitOff, 0.0);
  vec2 uv = uLoupe + hitOff * radUV;
  vec2 ndc = vec2(uv.x * 2.0 - 1.0, (1.0 - uv.y) * 2.0 - 1.0);
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;
  const LOUPE_CAUSTIC_FS = `${HEAD}
${SPECTRAL_CORE_GLSL}
in vec3 vOrig, vHit;
in float vLam, vRim;
out vec4 o;
void main() {
  float oldA = length(cross(dFdx(vOrig), dFdy(vOrig)));
  float newA = length(cross(dFdx(vHit), dFdy(vHit)));
  float jac = clamp(oldA / max(newA, 1e-6), 0.0, 6.0);
  float focus = pow(max(jac - 0.85, 0.0), 1.25) * (0.35 + 0.65 * vRim);
  o = vec4(spectralWeightXYZ(vLam, 5.0) * focus * 0.88, 1.0);
}`;

  /* Pass 2: painting, capacities lattice, min-cut ribbon, and 7-band flint-glass loupe. */
  const MAIN_FS = `${HEAD}
${SPECTRAL_CORE_GLSL}
uniform sampler2D uArt;
uniform sampler2D uMask;
uniform sampler2D uDist;
uniform sampler2D uCaustic;
uniform vec2 uSize, uLoupe, uMouse;
uniform vec3 uEdgeCol, uOutlineCol;
uniform float uView, uWave, uTime, uDark, uHasLoupe, uPen, uFrame;
in vec2 vUV;
out vec4 o;

const vec3 KEY1_DIR = normalize(vec3(-0.42, -0.45, 0.78));
const vec3 KEY2_DIR = normalize(vec3(0.55, 0.35, 0.75));
const vec3 STRIP_DIR = normalize(vec3(-0.65, 0.55, 0.52));

vec3 toLin(vec3 s) { return mix(s / 12.92, pow((s + .055) / 1.055, vec3(2.4)), step(.04045, s)); }
float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }

vec3 shadeMain(vec2 uv) {
  vec3 art = toLin(texture(uArt, uv).rgb);
  vec4 m = texture(uMask, uv);
  float cutD = texture(uDist, uv).r;
  float ribbon = exp(-pow(cutD * 52., 2.));

  float blendCap = uView;
  if (uWave < .999) {
    float distC = length((uv - vec2(.5, .5)) * vec2(1.15, .65));
    float wFront = smoothstep(distC - .08, distC + .08, uWave * 1.05);
    blendCap = uView > .5 ? wFront : (1. - wFront);
  }

  vec3 colView = vec3(0.);
  if (blendCap < .999) {
    float obj = smoothstep(.35, .65, m.r);
    float luma = dot(art, vec3(.299, .587, .114));
    vec3 bgCol = mix(vec3(luma), art, .42) * .46;
    colView = mix(bgCol, art * 1.06, obj);
    float halo = exp(-cutD * 18.) * .22;
    float pulse = .90 + .14 * sin((uv.x * 16. + uv.y * 10.) * 3.14 - uTime * 5.2);
    float lam = 460.0 + fract(uv.x * 1.4 - uv.y * 0.9 - uTime * 0.22) * 190.0;
    vec3 prismEdge = xyzToLinearRGB(cie1931XYZ(lam));
    colView += mix(uOutlineCol, prismEdge, 0.24) * (ribbon * 1.48 + halo) * pulse;
  }

  vec3 capView = vec3(0.);
  if (blendCap > .001) {
    vec2 gp = uv * vec2(${PW}., ${PH}.);
    vec2 f = fract(gp) - .5;
    ivec2 ci = ivec2(clamp(floor(gp), vec2(0.), vec2(${PW - 1}., ${PH - 1}.)));
    vec4 m0 = texelFetch(uMask, ci, 0);
    vec4 mR = texelFetch(uMask, min(ci + ivec2(1, 0), ivec2(${PW - 1}, ${PH - 1})), 0);
    vec4 mD = texelFetch(uMask, min(ci + ivec2(0, 1), ivec2(${PW - 1}, ${PH - 1})), 0);
    float capR = m0.g, capD = m0.b;
    float cutR = abs(m0.r - mR.r), cutD2 = abs(m0.r - mD.r);
    float dH = abs(f.y) - (.05 + .14 * sqrt(capR));
    float dV = abs(f.x) - (.05 + .14 * sqrt(capD));
    float lH = (1. - smoothstep(-.025, .045, dH)) * step(0., f.x);
    float lV = (1. - smoothstep(-.025, .045, dV)) * step(0., f.y);
    vec3 capBase = vec3(.010, .018, .040);
    vec3 edgeColR = mix(vec3(.22, .68, 1.05) * (.18 + 1.05 * capR), uOutlineCol * 1.55, cutR);
    vec3 edgeColD = mix(vec3(.22, .68, 1.05) * (.18 + 1.05 * capD), uOutlineCol * 1.55, cutD2);
    capView = capBase + edgeColR * lH * mix(.45, 1., m0.r) + edgeColD * lV * mix(.45, 1., m0.r);
    float dotN = 1. - smoothstep(.17, .26, length(f));
    capView = mix(capView, art * mix(.52, 1.02, m0.r), dotN * .82);
    capView += uOutlineCol * ribbon * .78;
  }

  vec3 c = blendCap <= .001 ? colView : (blendCap >= .999 ? capView : mix(colView, capView, blendCap));
  if (m.a > .72) c = mix(c, vec3(1.05, 1.12, 1.20), smoothstep(.72, .92, m.a) * .9);
  else if (m.a > .22 && m.a < .68) c = mix(c, vec3(.06, .12, .28), smoothstep(.22, .45, m.a) * .85);
  return c;
}

vec3 studioSoftboxEnv(vec3 R) {
  vec3 u = normalize(R);
  float key1 = pow(max(dot(u, KEY1_DIR), 0.0), 28.0);
  float key2 = pow(max(dot(u, KEY2_DIR), 0.0), 18.0);
  float strip = smoothstep(0.74, 0.94, abs(dot(u, STRIP_DIR)));
  return vec3(0.05, 0.08, 0.14) + vec3(1.45, 1.55, 1.75) * key1 + vec3(0.85, 0.98, 1.25) * key2 + vec3(0.42, 0.58, 0.85) * strip;
}

/* 7-band stratified spectral trace through the thick biconvex flint-glass lens.
   Geometry, entry reflection, absorption, and base magnification do not vary with wavelength. */
vec3 traceSpectralLoupe(vec2 dp, float rad, vec2 loupeUV) {
  vec2 pN = dp / rad;
  float r2 = dot(pN, pN);
  float rNorm = sqrt(r2);
  float jitter = specHash(gl_FragCoord.xy, uFrame);

  float domeSlope = mix(0.68, 1.38, smoothstep(0.76, 0.98, rNorm));
  vec3 Nfront = normalize(vec3(pN * domeSlope, sqrt(max(1.0 - min(r2 * domeSlope * domeSlope, 0.94), 0.05))));
  vec3 Nback  = normalize(vec3(pN * 0.42, -sqrt(max(1.0 - r2 * 0.18, 0.12))));
  vec3 I = vec3(0.0, 0.0, -1.0);
  float thickness = 0.28 * (1.0 - 0.62 * r2) + 0.08;
  vec3 sigmaFlint = tintToAbsorption(vec3(0.95, 0.985, 0.995), 0.85);

  float cosV = dot(-I, Nfront);
  vec3 R1 = reflect(I, Nfront);
  vec3 reflCol = studioSoftboxEnv(R1);
  vec3 att1 = beerLambert(sigmaFlint, thickness);
  vec3 att2 = beerLambert(sigmaFlint, thickness * 2.2);
  float baseMag = 1.0 / (3.65 - 0.42 * r2);
  vec2 baseUV = loupeUV + (dp / uSize) * baseMag;
  float edgeDisp = (0.024 * 7.5) * smoothstep(0.28, 0.96, rNorm);

  vec3 accRGB = vec3(0.0);
  const int NB = 7;
  for (int i = 0; i < NB; i++) {
    float lam = stratifiedLambda(i, NB, jitter);
    float nF = cauchyIOR(lam, CAUCHY_FLINT);
    vec3 bandRGB = xyzToLinearRGB(spectralWeightXYZ(lam, float(NB)));

    float F1 = fresnelDielectric(cosV, 1.0, nF);
    vec3 T1;
    vec3 transCol = vec3(0.0);
    if (refractSnell(I, Nfront, 1.0 / nF, T1)) {
      vec3 T2;
      if (refractSnell(T1, -Nback, nF, T2)) {
        float F2 = fresnelDielectric(dot(-T1, Nback), nF, 1.0);
        vec2 dispOff = T2.xy * ((nF - 1.75) * edgeDisp);
        vec2 zUV = clamp(baseUV + dispOff, vec2(0.001), vec2(0.999));
        vec3 sceneSample = shadeMain(zUV) * 0.92;
        vec3 intBounce = studioSoftboxEnv(reflect(T1, -Nback)) * F2 * 0.72;
        transCol = (sceneSample * (1.0 - F2) + intBounce) * att1;
      } else {
        vec3 Rtir = reflect(T1, -Nback);
        vec3 T3;
        vec3 exitDir = refractSnell(Rtir, Nfront, nF, T3) ? T3 : reflect(Rtir, Nfront);
        transCol = studioSoftboxEnv(exitDir) * 1.85 * att2;
      }
    } else {
      transCol = reflCol;
    }
    accRGB += (reflCol * F1 * 0.36 + transCol * (1.0 - F1 * 0.36)) * bandRGB;
  }

  float rim = smoothstep(0.91, 0.99, rNorm);
  float sheen = exp(-pow(length(pN - vec2(-0.34, -0.36)) * 3.8, 2.0)) * 0.14;
  accRGB += vec3(0.75, 0.88, 1.0) * (sheen + rim * 0.42);
  return accRGB;
}

void main() {
  vec2 uv = vec2(vUV.x, 1. - vUV.y);
  vec2 px = uv * uSize;
  float frameD = sdRound(px - uSize * .5, uSize * .5 - vec2(4.), 10.);
  if (frameD > 1.) { o = vec4(uEdgeCol, 1.); return; }

  vec3 c;
  if (uView > .5 && uHasLoupe > .5) {
    vec2 lp = uLoupe * uSize;
    float rad = min(uSize.x, uSize.y) * .22;
    vec2 dp = px - lp;
    float d = length(dp);
    if (d <= rad - 1.6) {
      c = traceSpectralLoupe(dp, rad, uLoupe);
    } else {
      c = shadeMain(uv) + xyzToLinearRGB(texture(uCaustic, vUV).rgb) * (uDark > .5 ? 0.58 : 0.36);
      if (d < rad + 16.) {
        float sh = exp(-max(d - rad, 0.) * .18) * .68;
        c *= 1. - sh * step(rad, d);
        if (d < rad) {
          vec3 zc = traceSpectralLoupe(dp, rad, uLoupe);
          c = mix(c, zc, smoothstep(rad, rad - 1.6, d));
        }
      }
    }
  } else {
    c = shadeMain(uv);
  }

  if (uPen > .5) {
    float pd = abs(length(px - uMouse * uSize) - 10.);
    c = mix(c, vec3(1.1, 1.2, 1.3), (1. - smoothstep(0., 2., pd)) * .85);
  }
  float aa = clamp(.5 - frameD, 0., 1.);
  o = vec4(mix(uEdgeCol, max(c, 0.), aa), 1.);
}`;

  /* Pass 2b: 2D transform-feedback photons orbiting the Dinic min-cut contour. */
  const CUT_TF_UPD_VS = `${HEAD}
layout(location=0) in vec4 aState;
uniform sampler2D uDist;
uniform float uDt, uTime;
out vec4 vState;

float h21(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(p.x * p.y); }
void main() {
  vec2 uv = aState.xy;
  float life = aState.z - uDt * (0.22 + 0.18 * aState.w);
  float seed = aState.w;
  if (life <= 0.0 || uv.x < 0.01 || uv.x > 0.99 || uv.y < 0.01 || uv.y > 0.99) {
    float r1 = h21(vec2(float(gl_VertexID) * 0.17, uTime * 1.13 + seed * 7.0));
    float r2 = h21(vec2(float(gl_VertexID) * 0.31, uTime * 0.79 + seed * 13.0));
    uv = vec2(0.10 + 0.80 * r1, 0.10 + 0.80 * r2);
    life = 0.65 + 0.35 * r1;
  }
  vec2 eps = vec2(1.0 / ${PW}.0, 1.0 / ${PH}.0);
  float dC = texture(uDist, uv).r;
  float dx = texture(uDist, uv + vec2(eps.x, 0.0)).r - texture(uDist, uv - vec2(eps.x, 0.0)).r;
  float dy = texture(uDist, uv + vec2(0.0, eps.y)).r - texture(uDist, uv - vec2(0.0, eps.y)).r;
  vec2 grad = vec2(dx, dy);
  float gl2 = length(grad) + 1e-4;
  vec2 nrm = grad / gl2;
  vec2 tang = vec2(-nrm.y, nrm.x) * (seed > 0.5 ? 1.0 : -1.0);
  vec2 vel = -nrm * (0.28 * smoothstep(0.01, 0.25, dC)) + tang * (0.045 + 0.04 * seed);
  uv = clamp(uv + vel * uDt, vec2(0.01), vec2(0.99));
  vState = vec4(uv, life, seed);
  gl_Position = vec4(0.0);
}`;
  const CUT_TF_UPD_FS = `${HEAD}out vec4 o; void main() { o = vec4(0.0); }`;

  const CUT_TF_DRAW_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aState;
uniform sampler2D uDist;
uniform vec2 uSize;
uniform float uTime;
out vec2 vQ;
out float vAlpha, vSpec;
void main() {
  float dC = texture(uDist, aState.xy).r;
  float nearCut = exp(-dC * 16.0);
  float fade = smoothstep(0.0, 0.15, aState.z) * smoothstep(1.0, 0.75, aState.z);
  float radPx = (2.2 + 2.6 * aState.w) * (0.6 + 0.75 * nearCut);
  vec2 centerNDC = vec2(aState.x * 2.0 - 1.0, (1.0 - aState.y) * 2.0 - 1.0);
  vec2 offNDC = aQuad * (radPx * 2.0 / max(uSize, vec2(1.0)));
  vQ = aQuad;
  vAlpha = fade * nearCut * 0.82;
  vSpec = fract(aState.w + uTime * 0.12);
  gl_Position = vec4(centerNDC + offNDC, 0.0, 1.0);
}`;
  const CUT_TF_DRAW_FS = `${HEAD}
${SPECTRAL_CORE_GLSL}
uniform vec3 uOutlineCol;
in vec2 vQ;
in float vAlpha, vSpec;
out vec4 o;
void main() {
  float r = length(vQ);
  if (r > 1.0 || vAlpha < 0.01) discard;
  float g = exp(-r * r * 5.2);
  float lam = 430.0 + vSpec * 260.0;
  vec3 prism = xyzToLinearRGB(cie1931XYZ(lam)) * 1.4;
  vec3 c = mix(uOutlineCol * 1.45, prism, 0.38);
  float a = g * vAlpha;
  o = vec4(c * a, a);
}`;

  /* ------------------------------------------------------------------ state */
  const cache = new Map();
  let vaoDisc = null, discCount = 0, tfState = null;
  let artTex = null, maskTex = null, distTex = null;
  let dark = true, edgeCol = [0.04, 0.06, 0.10], outlineCol = [1.0, 0.84, 0.22];
  let curId = "fox", curView = 0, waveT = 1, loupe = [0.56, 0.54], mouseUV = [0.5, 0.5], hasLoupe = 0, penOn = 0;
  let beforeCut = null, frameId = 0, hasSolved = false, uploadedArtId = "", causticKey = "";
  const maskBytes = new Uint8Array(4 * N), distBytes = new Uint8Array(N);

  function ensureScene(id) {
    const key = typeof id === "string" && Object.hasOwn(SCENES, id) ? id : "fox";
    if (!cache.has(key)) {
      const sc = SCENES[key];
      const art = new Uint8Array(4 * ART_W * ART_H);
      for (let y = 0; y < ART_H; y++) for (let x = 0; x < ART_W; x++) {
        const c = sc.paint((x + 0.5) / 4, (y + 0.5) / 4), o = 4 * (y * ART_W + x);
        art[o] = clamp(c[0]) * 255; art[o + 1] = clamp(c[1]) * 255; art[o + 2] = clamp(c[2]) * 255; art[o + 3] = 255;
      }
      const px = new Float32Array(3 * N), real = new Uint8Array(N);
      for (let p = 0; p < N; p++) {
        const x = p % PW, y = Math.floor(p / PW), c = sc.paint(x + 0.5, y + 0.5);
        px.set(c, 3 * p);
        real[p] = sc.inside(x + 0.5, y + 0.5) < 0 ? 1 : 0;
      }
      const far = (p, q) => Math.min(9, Math.round(8 * Math.hypot(px[3 * p] - px[3 * q], px[3 * p + 1] - px[3 * q + 1], px[3 * p + 2] - px[3 * q + 2])));
      const net = new PixelCut((p, q) => Math.floor(100 / (1 + far(p, q) ** 2)));
      cache.set(key, { sc, art, real, net, strokes: sc.strokes.map((s) => s.map((q) => (Array.isArray(q) ? [...q] : q))) });
    }
    return cache.get(key);
  }

  const isRim = (p) => p < PW || p >= PW * (PH - 1) || p % PW === 0 || p % PW === PW - 1;
  function markSeg(net, s, [ax, ay], [bx, by]) {
    const dx = bx - ax, dy = by - ay, m = dx * dx + dy * dy;
    for (let y = Math.max(1, Math.floor(Math.min(ay, by) - R_BRUSH)); y <= Math.min(PH - 2, Math.max(ay, by) + R_BRUSH); y++) {
      for (let x = Math.max(1, Math.floor(Math.min(ax, bx) - R_BRUSH)); x <= Math.min(PW - 2, Math.max(ax, bx) + R_BRUSH); x++) {
        const u = m ? clamp(((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / m) : 0;
        if (Math.hypot(x + 0.5 - ax - dx * u, y + 0.5 - ay - dy * u) < R_BRUSH) net.side[y * PW + x] = s;
      }
    }
  }

  function uploadTextures(gl, id, P) {
    if (!gl) return;
    if (uploadedArtId !== id) {
      gl.bindTexture(gl.TEXTURE_2D, artTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ART_W, ART_H, gl.RGBA, gl.UNSIGNED_BYTE, P.art);
      uploadedArtId = id;
    }
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PW, PH, gl.RGBA, gl.UNSIGNED_BYTE, maskBytes);
    gl.bindTexture(gl.TEXTURE_2D, distTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PW, PH, gl.RED, gl.UNSIGNED_BYTE, distBytes);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }

  function solveAndUpload(id, isInitial = false) {
    const P = ensureScene(id), { net, real } = P;
    net.side.fill(0);
    for (let p = 0; p < N; p++) if (isRim(p)) net.side[p] = -1;
    for (const [s, ...pts] of P.strokes) pts.forEach((q, i) => markSeg(net, s, pts[Math.max(0, i - 1)], q));
    net.start();
    const on = net.solve();

    let edges = 0, size = 0, both = 0, all = 0;
    const dist = new Uint8Array(N).fill(255), q = [];
    for (let p = 0; p < N; p++) {
      size += on[p]; all += real[p]; both += on[p] && real[p];
      let cutHere = false;
      if (p % PW < PW - 1 && on[p] !== on[p + 1]) { edges++; cutHere = true; }
      if (p + PW < N && on[p] !== on[p + PW]) { edges++; cutHere = true; }
      if (p % PW > 0 && on[p] !== on[p - 1]) cutHere = true;
      if (p >= PW && on[p] !== on[p - PW]) cutHere = true;
      if (cutHere) { dist[p] = 0; q.push(p); }
      const o = 4 * p;
      maskBytes[o] = on[p] ? 255 : 0;
      maskBytes[o + 1] = Math.round((net.cap[0][p] / 100) * 255);
      maskBytes[o + 2] = Math.round((net.cap[1][p] / 100) * 255);
      maskBytes[o + 3] = isRim(p) ? 0 : net.side[p] > 0 ? 255 : net.side[p] < 0 ? 115 : 0;
    }
    for (let i = 0; i < q.length; i++) {
      const p = q[i], d = dist[p];
      if (d >= 16) continue;
      const x = p % PW;
      for (const dp of [x > 0 ? -1 : 0, x < PW - 1 ? 1 : 0, p >= PW ? -PW : 0, p + PW < N ? PW : 0]) {
        if (!dp) continue;
        const r = p + dp;
        if (dist[r] > d + 1) { dist[r] = d + 1; q.push(r); }
      }
    }
    for (let p = 0; p < N; p++) distBytes[p] = Math.min(255, dist[p] * 16);

    hasSolved = true;
    uploadTextures(stage.gl, id, P);
    stage.post?.forget();
    if (isInitial || beforeCut == null) beforeCut = net.flow;
    self.postMessage({
      type: "solved", id, cut: net.flow, before: beforeCut, edges, size,
      found: all ? both / all : 1, extra: size - both,
      strokes: P.strokes.length, hasObj: P.strokes.some((s) => s[0] > 0),
    });
  }

  function setupCutTF(gl) {
    const init = new Float32Array(TF_COUNT * 4);
    let s = 4242;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < TF_COUNT; i++) {
      init[i * 4 + 0] = 0.1 + 0.8 * rnd();
      init[i * 4 + 1] = 0.1 + 0.8 * rnd();
      init[i * 4 + 2] = rnd();
      init[i * 4 + 3] = rnd();
    }
    const mkB = (d, u = gl.DYNAMIC_COPY) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, u); return b; };
    const quad = mkB(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const bufs = [mkB(init), mkB(init)];
    const tf = gl.createTransformFeedback();
    const updVAO = [gl.createVertexArray(), gl.createVertexArray()];
    const drwVAO = [gl.createVertexArray(), gl.createVertexArray()];
    for (let k = 0; k < 2; k++) {
      gl.bindVertexArray(updVAO[k]);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs[k]);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

      gl.bindVertexArray(drwVAO[k]);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs[k]);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
    }
    gl.bindVertexArray(null);
    tfState = { bufs, quad, tf, updVAO, drwVAO, idx: 0 };
  }

  function pushTheme() {
    stage.share({ uEdgeCol: edgeCol, uOutlineCol: outlineCol, uDark: dark ? 1 : 0 });
  }

  const stage = createStage({
    name: "cutout",
    w: 760,
    h: 420,
    antialias: true,
    look: { levels: 3, knee: "1.8", exposure: "1.05", shoulder: [".18", ".88"], rim: "", clean: true, dither: false },
    programs: {
      caustic: [LOUPE_CAUSTIC_VS, LOUPE_CAUSTIC_FS],
      main: [FULL_VS, MAIN_FS],
      tfUpd: [CUT_TF_UPD_VS, CUT_TF_UPD_FS, ["vState"]],
      tfDrw: [CUT_TF_DRAW_VS, CUT_TF_DRAW_FS],
    },
    setup(gl) {
      const disc = buildDiscMesh(20, 48);
      discCount = disc.idx.length;
      vaoDisc = createVertexArray(gl, [[createBuffer(gl, disc.vtx), [2]]], createBuffer(gl, disc.idx, gl.ELEMENT_ARRAY_BUFFER));
      setupCutTF(gl);
      artTex = createTexture(gl, ART_W, ART_H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      maskTex = createTexture(gl, PW, PH, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      distTex = createTexture(gl, PW, PH, gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.LINEAR);

      const { main, tfUpd, tfDrw } = stage.programs;
      gl.useProgram(main.p);
      gl.uniform1i(main.u.uArt, 0);
      gl.uniform1i(main.u.uMask, 1);
      gl.uniform1i(main.u.uDist, 2);
      gl.uniform1i(main.u.uCaustic, 3);
      gl.useProgram(tfUpd.p);
      gl.uniform1i(tfUpd.u.uDist, 0);
      gl.useProgram(tfDrw.p);
      gl.uniform1i(tfDrw.u.uDist, 0);

      uploadedArtId = "";
      causticKey = "";
      pushTheme();
      if (hasSolved) uploadTextures(gl, curId, ensureScene(curId));
    },
    targets(W, H) {
      causticKey = "";
      return {
        main: createTarget(stage.gl, stage.hdr, W, H),
        caustic: createTarget(stage.gl, stage.hdr, 384, 256),
      };
    },
    frame(dt) {
      const { gl, programs: progs, targets: T, post } = stage;
      let moving = false;
      if (waveT < 1) { waveT = Math.min(1, waveT + dt * 1.45); moving = true; }
      let draws = 0;
      frameId++;

      if (tfState && !stage.calm) {
        const next = 1 - tfState.idx;
        gl.useProgram(progs.tfUpd.p);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, distTex);
        gl.uniform1f(progs.tfUpd.u.uDt, Math.min(dt, 0.04));
        gl.uniform1f(progs.tfUpd.u.uTime, stage.time);
        gl.bindVertexArray(tfState.updVAO[tfState.idx]);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tfState.tf);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, tfState.bufs[next]);
        gl.enable(gl.RASTERIZER_DISCARD);
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS, 0, TF_COUNT);
        gl.endTransformFeedback();
        gl.disable(gl.RASTERIZER_DISCARD);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
        gl.bindVertexArray(null);
        tfState.idx = next;
        draws++;
      }

      /* The caustic map depends only on loupe position and canvas size. */
      if (curView > 0.5 && hasLoupe > 0.5) {
        const nextKey = `${loupe[0]}|${loupe[1]}|${T.main.w}|${T.main.h}`;
        if (nextKey !== causticKey) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, T.caustic.fbo);
          gl.viewport(0, 0, T.caustic.w, T.caustic.h);
          gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
          gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
          gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
          gl.useProgram(progs.caustic.p);
          gl.uniform2f(progs.caustic.u.uSize, T.main.w, T.main.h);
          gl.uniform2fv(progs.caustic.u.uLoupe, loupe);
          gl.bindVertexArray(vaoDisc);
          gl.drawElementsInstanced(gl.TRIANGLES, discCount, gl.UNSIGNED_SHORT, 0, 5);
          gl.disable(gl.BLEND);
          causticKey = nextKey;
          draws++;
        }
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, T.main.fbo);
      gl.viewport(0, 0, T.main.w, T.main.h);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.useProgram(progs.main.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, artTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, maskTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, distTex);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, T.caustic.tex);
      gl.uniform2f(progs.main.u.uSize, gl.canvas.width, gl.canvas.height);
      gl.uniform2fv(progs.main.u.uLoupe, loupe);
      gl.uniform2fv(progs.main.u.uMouse, mouseUV);
      gl.uniform1f(progs.main.u.uView, curView);
      gl.uniform1f(progs.main.u.uWave, waveT);
      gl.uniform1f(progs.main.u.uTime, stage.time);
      gl.uniform1f(progs.main.u.uHasLoupe, hasLoupe);
      gl.uniform1f(progs.main.u.uPen, penOn);
      gl.uniform1f(progs.main.u.uFrame, frameId);
      gl.bindVertexArray(post.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      draws++;

      if (tfState) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(progs.tfDrw.p);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, distTex);
        gl.uniform2f(progs.tfDrw.u.uSize, gl.canvas.width, gl.canvas.height);
        gl.uniform1f(progs.tfDrw.u.uTime, stage.time);
        gl.bindVertexArray(tfState.drwVAO[tfState.idx]);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, TF_COUNT);
        gl.disable(gl.BLEND);
        draws++;
      }

      const out = post.accumulate(T.main, (stage.calm || waveT < 0.99 || penOn > 0.5) ? 1.0 : 0.28);
      stage.draws = draws + post.present(out, { glow: dark ? 0.36 : 0.22, threshold: 0.85, dark });
      return moving;
    },
    on: {
      init() {
        solveAndUpload(curId, true);
        stage.wake();
      },
      tint(m) {
        dark = !!m.dark;
        if (m.edge) edgeCol = m.edge;
        if (m.outline) outlineCol = m.outline;
        pushTheme();
        stage.post.forget();
        stage.wake();
      },
      picture(m) {
        if (typeof m.id !== "string" || !Object.hasOwn(SCENES, m.id)) return;
        curId = m.id;
        beforeCut = null;
        const P = ensureScene(curId);
        P.strokes = P.sc.strokes.map((s) => s.map((q) => (Array.isArray(q) ? [...q] : q)));
        loupe = [P.sc.look[0] / PW, P.sc.look[1] / PH];
        solveAndUpload(curId, true);
        stage.wake();
      },
      view(m) {
        const next = m.view === "rooms" ? 1 : 0;
        if (next !== curView) {
          curView = next;
          waveT = stage.calm ? 1 : 0;
          hasLoupe = next;
          stage.post.forget();
        }
        stage.wake();
      },
      strokeStart(m) {
        const P = ensureScene(curId);
        P.strokes.push([m.side, [m.u * PW, m.v * PH]]);
        mouseUV = [m.u, m.v];
        penOn = 1;
        solveAndUpload(curId);
        stage.wake();
      },
      strokeMove(m) {
        const P = ensureScene(curId), st = P.strokes[P.strokes.length - 1];
        mouseUV = [m.u, m.v];
        if (st) {
          const pt = [m.u * PW, m.v * PH], last = st[st.length - 1];
          if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) >= 0.7) { st.push(pt); solveAndUpload(curId); }
        }
        stage.wake();
      },
      strokeEnd() {
        penOn = 0;
        stage.wake();
      },
      hover(m) {
        if (m.on) {
          mouseUV = [m.u, m.v];
          if (curView > 0.5) { loupe = [m.u, m.v]; hasLoupe = 1; }
        }
        stage.wake();
      },
      undo() {
        const P = ensureScene(curId);
        if (P.strokes.length) { P.strokes.pop(); solveAndUpload(curId); stage.wake(); }
      },
      reset() {
        const P = ensureScene(curId);
        P.strokes = P.sc.strokes.map((s) => s.map((q) => (Array.isArray(q) ? [...q] : q)));
        solveAndUpload(curId, true);
        stage.wake();
      },
    },
  });
})();
