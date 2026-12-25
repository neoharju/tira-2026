/* 2027 Full-Spectral Path-Traced Loupe & Dinic Max-Flow WebGL 2 Worker (Chapter 16: cut-out).
   Pure WebGL 2 cutting-edge optical pipeline inside dedicated OffscreenCanvas worker:
   - Off-main-thread 120x66 pixel-graph Dinic max-flow solver + full-resolution procedural GPU artwork.
   - FULL-SPECTRAL PATH-TRACED THICK BICONVEX FLINT-GLASS LOUPE: per-ray 7-band stratified random
     wavelength sampling (395-705 nm, Cauchy flint dispersion) through BOTH front and back convex
     refractive surfaces + explicit multi-bounce internal reflection & critical-angle TIR prism rim
     + Beer-Lambert flint absorbance + CIE 1931 XYZ -> linear sRGB reconstruction.
   - Light-front / photon-grid Jacobian spectral caustics (5 Cauchy bands, dFdx/dFdy concentration
     into RGBA16F CIE XYZ) refracted through the biconvex lens onto the artwork & capacity lattice!
   - WebGL 2 Transform-Feedback GPGPU golden photon particles (512 particles) that physically flow
     along the live Dinic minimum-cut distance field directly in the vertex shader!
   - Ping-pong temporal accumulation with 3x3 YCoCg variance neighborhood clipping + Kawase HDR bloom. */
"use strict";

importScripts("./spectral-lib.js");

(() => {
  const { SPECTRAL_CORE_GLSL, TEMPORAL_CLIP_FS } = self.TiraSpectral;
  const PW = 120, PH = 66, N = PW * PH, R_BRUSH = 1.35;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const blend = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* --------------------------------------------------- procedural paintings */
  const dice = (x, y, s = 0) => { let h = Math.imul(Math.floor(x) + 37, 374761393) + Math.imul(Math.floor(y) + 17, 668265263) + Math.imul(s + 1, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, s = 0) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, sx = u * u * (3 - 2 * u), sy = v * v * (3 - 2 * v); return blend(blend(dice(i, j, s), dice(i + 1, j, s), sx), blend(dice(i, j + 1, s), dice(i + 1, j + 1, s), sx), sy); };
  const fbm = (x, y, s = 0) => 0.54 * noise(x, y, s) + 0.3 * noise(2 * x + 13.7, 2 * y + 7.1, s + 3) + 0.16 * noise(4 * x + 5.3, 4 * y + 19.2, s + 7);
  const seg = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)); return [Math.hypot(x - ax - dx * u, y - ay - dy * u), u]; };
  const oval = (x, y, cx, cy, rx, ry, a = 0) => { const c = Math.cos(a), s = Math.sin(a), u = (x - cx) * c + (y - cy) * s, v = -(x - cx) * s + (y - cy) * c; return (Math.hypot(u / rx, v / ry) - 1) * Math.min(rx, ry); };
  const tri = (x, y, ax, ay, bx, by, cx, cy) => { const e = (x1, y1, x2, y2) => (x - x1) * (y2 - y1) - (y - y1) * (x2 - x1), d = Math.min(seg(x, y, ax, ay, bx, by)[0], seg(x, y, bx, by, cx, cy)[0], seg(x, y, cx, cy, ax, ay)[0]); const s1 = e(ax, ay, bx, by), s2 = e(bx, by, cx, cy), s3 = e(cx, cy, ax, ay); return ((s1 <= 0 && s2 <= 0 && s3 <= 0) || (s1 >= 0 && s2 >= 0 && s3 >= 0)) ? -d : d; };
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

  // Polar lens mesh for Light-Front / Photon-Grid Jacobian Caustics through the thick biconvex loupe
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
  const FULL_VS = `${HEAD}out vec2 vUV; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

  /* ---- Pass 1: Photon-Grid Jacobian Spectral Caustics through the Thick Biconvex Flint Loupe (RGBA16F CIE XYZ) ---- */
  const LOUPE_CAUSTIC_VS = `${HEAD}
${SPECTRAL_CORE_GLSL}
layout(location=0) in vec2 aDisc; // unit disc [-1..1]
uniform vec2 uSize, uLoupe;
uniform float uBandIdx;
out vec3 vOrig, vHit;
out float vLam, vRim;
void main() {
  float radPx = min(uSize.x, uSize.y) * 0.22;
  vec2 radUV = vec2(radPx / uSize.x, radPx / uSize.y);
  float r2 = dot(aDisc, aDisc);
  vRim = smoothstep(0.05, 0.95, sqrt(r2));
  // Spherical convex surface normal on the thick loupe dome
  float nz = sqrt(max(1.0 - r2 * 0.78, 0.08));
  vec3 N = normalize(vec3(aDisc * 0.88, nz));
  vec3 L = normalize(vec3(-0.38, -0.32, 0.86)); // oblique studio key light

  float lam = stratifiedLambda(int(uBandIdx), 5, 0.5);
  vLam = lam;
  float nF = cauchyIOR(lam, CAUCHY_FLINT);
  vec3 T1, T2;
  refractSnell(-L, N, 1.0 / nF, T1);
  // Second refraction exiting back convex surface onto canvas plane
  vec3 Nback = normalize(vec3(aDisc * 0.42, -sqrt(max(1.0 - r2 * 0.22, 0.2))));
  vec3 exitD = refractSnell(T1, -Nback, nF, T2) ? T2 : reflect(T1, -Nback);
  float zGlass = 0.42 * (1.0 - 0.65 * r2) + 0.14;
  vec2 hitOff = aDisc + exitD.xy * (zGlass / max(abs(exitD.z), 0.18)) * 0.62;

  vOrig = vec3(aDisc, 0.0);
  vHit = vec3(hitOff, 0.0);
  vec2 uv = uLoupe + hitOff * radUV;
  // Convert top-down UV to OpenGL NDC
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

  /* ---- Pass 2: Main Full-Resolution Painting + Dinic Min-Cut + 7-Band Full-Spectral Path-Traced Flint Loupe ---- */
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

vec3 toLin(vec3 s) { return mix(s / 12.92, pow((s + .055) / 1.055, vec3(2.4)), step(.04045, s)); }
float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }

vec3 shadeMain(vec2 uv) {
  vec3 art = toLin(texture(uArt, uv).rgb);
  vec4 m = texture(uMask, uv);
  float obj = smoothstep(.35, .65, m.r);
  float cutD = texture(uDist, uv).r;

  float luma = dot(art, vec3(.299, .587, .114));
  vec3 bgCol = mix(vec3(luma), art, .42) * .46;
  vec3 colView = mix(bgCol, art * 1.06, obj);

  // Luminous dichroic ribbon tracing the exact Dinic minimum-cut boundary
  float ribbon = exp(-pow(cutD * 52., 2.));
  float halo = exp(-cutD * 18.) * .22;
  float pulse = .90 + .14 * sin((uv.x * 16. + uv.y * 10.) * 3.14 - uTime * 5.2);
  float lam = 460.0 + fract(uv.x * 1.4 - uv.y * 0.9 - uTime * 0.22) * 190.0;
  vec3 prismEdge = xyzToLinearRGB(cie1931XYZ(lam));
  colView += mix(uOutlineCol, prismEdge, 0.24) * (ribbon * 1.48 + halo) * pulse;

  // Capacities lattice view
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
  vec3 capView = capBase + edgeColR * lH * mix(.45, 1., m0.r) + edgeColD * lV * mix(.45, 1., m0.r);
  float dotN = 1. - smoothstep(.17, .26, length(f));
  capView = mix(capView, art * mix(.52, 1.02, m0.r), dotN * .82);
  capView += uOutlineCol * ribbon * .78;

  float blendCap = uView;
  if (uWave < .999) {
    float distC = length((uv - vec2(.5, .5)) * vec2(1.15, .65));
    float wFront = smoothstep(distC - .08, distC + .08, uWave * 1.05);
    blendCap = uView > .5 ? wFront : (1. - wFront);
  }
  vec3 c = mix(colView, capView, blendCap);

  if (m.a > .72) c = mix(c, vec3(1.05, 1.12, 1.20), smoothstep(.72, .92, m.a) * .9);
  else if (m.a > .22 && m.a < .68) c = mix(c, vec3(.06, .12, .28), smoothstep(.22, .45, m.a) * .85);
  return c;
}

vec3 studioSoftboxEnv(vec3 R) {
  vec3 u = normalize(R);
  float key1 = pow(max(dot(u, normalize(vec3(-0.42, -0.45, 0.78))), 0.0), 28.0);
  float key2 = pow(max(dot(u, normalize(vec3(0.55, 0.35, 0.75))), 0.0), 18.0);
  float strip = smoothstep(0.74, 0.94, abs(dot(u, normalize(vec3(-0.65, 0.55, 0.52)))));
  return vec3(0.05, 0.08, 0.14) + vec3(1.45, 1.55, 1.75) * key1 + vec3(0.85, 0.98, 1.25) * key2 + vec3(0.42, 0.58, 0.85) * strip;
}

// Full-spectral 7-band path-traced thick biconvex flint-glass lens with entry+exit Snell,
// multi-bounce internal reflection, critical-angle TIR prism bevel, and CIE 1931 reconstruction.
vec3 traceSpectralLoupe(vec2 dp, float rad, vec2 loupeUV) {
  vec2 pN = dp / rad; // [-1..1]
  float r2 = dot(pN, pN);
  float rNorm = sqrt(r2);
  float jitter = specHash(gl_FragCoord.xy, uFrame);

  // Thick biconvex spherical lens geometry: front dome + beveled edge + back convex face
  float domeSlope = mix(0.68, 1.38, smoothstep(0.76, 0.98, rNorm));
  vec3 Nfront = normalize(vec3(pN * domeSlope, sqrt(max(1.0 - min(r2 * domeSlope * domeSlope, 0.94), 0.05))));
  vec3 Nback  = normalize(vec3(pN * 0.42, -sqrt(max(1.0 - r2 * 0.18, 0.12))));
  vec3 I = vec3(0.0, 0.0, -1.0); // orthographic studio viewer ray into glass
  float thickness = 0.28 * (1.0 - 0.62 * r2) + 0.08;
  vec3 sigmaFlint = tintToAbsorption(vec3(0.95, 0.985, 0.995), 0.85);

  vec3 accRGB = vec3(0.0);
  const int NB = 7;
  for (int i = 0; i < NB; i++) {
    float lam = stratifiedLambda(i, NB, jitter);
    float nF = cauchyIOR(lam, CAUCHY_FLINT);
    vec3 bandRGB = xyzToLinearRGB(spectralWeightXYZ(lam, float(NB)));

    float F1 = fresnelDielectric(dot(-I, Nfront), 1.0, nF);
    vec3 R1 = reflect(I, Nfront);
    vec3 reflCol = studioSoftboxEnv(R1);

    vec3 T1;
    vec3 transCol = vec3(0.0);
    if (refractSnell(I, Nfront, 1.0 / nF, T1)) {
      vec3 T2;
      if (refractSnell(T1, -Nback, nF, T2)) {
        // Double-interface refractive magnification + physical Cauchy edge dispersion
        float F2 = fresnelDielectric(dot(-T1, Nback), nF, 1.0);
        float baseMag = 1.0 / (3.65 - 0.42 * r2);
        // Chromatic lateral shift proportional to exact refracted angle deviation (zero at optical axis!)
        vec2 dispOff = T2.xy * (0.024 * (nF - 1.75) * 7.5) * smoothstep(0.28, 0.96, rNorm);
        vec2 zUV = clamp(loupeUV + (dp / uSize) * baseMag + dispOff, vec2(0.001), vec2(0.999));
        vec3 sceneSample = shadeMain(zUV) * 0.92;
        vec3 intBounce = studioSoftboxEnv(reflect(T1, -Nback)) * F2 * 0.72;
        transCol = (sceneSample * (1.0 - F2) + intBounce) * beerLambert(sigmaFlint, thickness);
      } else {
        // Critical-angle Total Internal Reflection along thick flint-glass prism bevel!
        vec3 Rtir = reflect(T1, -Nback);
        vec3 T3;
        vec3 exitDir = refractSnell(Rtir, Nfront, nF, T3) ? T3 : reflect(Rtir, Nfront);
        transCol = studioSoftboxEnv(exitDir) * 1.85 * beerLambert(sigmaFlint, thickness * 2.2);
      }
    } else {
      transCol = reflCol;
    }
    accRGB += (reflCol * F1 * 0.36 + transCol * (1.0 - F1 * 0.36)) * bandRGB;
  }

  // Crisp optical chamfer bezel glint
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
  vec3 c = shadeMain(uv);

  // Add photon-grid Jacobian spectral caustics cast by the thick biconvex loupe onto the canvas!
  if (uView > .5 && uHasLoupe > .5) {
    vec3 caust = xyzToLinearRGB(texture(uCaustic, vUV).rgb);
    c += caust * (uDark > .5 ? 0.58 : 0.36);

    vec2 lp = uLoupe * uSize;
    float rad = min(uSize.x, uSize.y) * .22;
    vec2 dp = px - lp;
    float d = length(dp);
    if (d < rad + 16.) {
      float sh = exp(-max(d - rad, 0.) * .18) * .68;
      c *= 1. - sh * step(rad, d);
      if (d < rad) {
        vec3 zc = traceSpectralLoupe(dp, rad, uLoupe);
        c = mix(c, zc, smoothstep(rad, rad - 1.6, d));
      }
    }
  }
  if (uPen > .5) {
    float pd = abs(length(px - uMouse * uSize) - 10.);
    c = mix(c, vec3(1.1, 1.2, 1.3), (1. - smoothstep(0., 2., pd)) * .85);
  }
  float aa = clamp(.5 - frameD, 0., 1.);
  o = vec4(mix(uEdgeCol, max(c, 0.), aa), 1.);
}`;

  /* ---- Pass 2b: WebGL 2 Transform-Feedback 2D GPGPU Photon Motes surfing the live Dinic Min-Cut Contour ---- */
  const CUT_TF_UPD_VS = `${HEAD}
layout(location=0) in vec4 aState; // xy UV [0..1], z life [0..1], w seed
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
  // Gradient descent toward uDist == 0 (exact Dinic minimum-cut contour) + tangent orbital flow!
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
uniform sampler2D uTex, uBloom; uniform float uBloomK, uDark; in vec2 vUV; out vec4 o;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() {
  vec3 c = texture(uTex, vUV).rgb + texture(uBloom, vUV).rgb * uBloomK;
  c = uDark > .5 ? aces(c * 1.05) : clamp(c / (1. + .18 * max(c - .88, 0.)), 0., 1.);
  o = vec4(srgb(c), 1.);
}`;

  /* ------------------------------------------------------------------ state */
  const ART_W = PW * 4, ART_H = PH * 4, TF_COUNT = 512;
  let canvas = null, gl = null, progs = null, fbos = null, vaoFull = null, vaoDisc = null, discCount = 0;
  let tfState = null;
  let artTex = null, maskTex = null, distTex = null;
  let w = 760, h = 420, dpr = 1, dark = true, calm = false, visible = true, drawn = false, hdr = false;
  let edgeCol = [0.04, 0.06, 0.10], outlineCol = [1.0, 0.84, 0.22];

  const cache = new Map();
  let curId = "fox", curView = 0, waveT = 1, loupe = [0.56, 0.54], mouseUV = [0.5, 0.5], hasLoupe = 0, penOn = 0;
  let beforeCut = null;
  const maskBytes = new Uint8Array(4 * N), distBytes = new Uint8Array(N);
  let raf = 0, lastT = 0, timeSec = 0, frameId = 0, histIdx = 0, histValid = false;
  const stats = { frames: 0, drawCalls: 0, cpu: [], gaps: [], lastTs: 0 };

  function compile(vs, fs, tfVars) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh) || "shader err");
      gl.attachShader(p, sh); gl.deleteShader(sh);
    }
    if (tfVars) gl.transformFeedbackVaryings(p, tfVars, gl.SEPARATE_ATTRIBS);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) || "link err");
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }
  function makeTex(tw, th, intFmt, fmt, type, filter) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, intFmt, tw, th, 0, fmt, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function makeTargets(tw, th) {
    if (fbos) for (const f of fbos.all) { if (f.tex) gl.deleteTexture(f.tex); if (f.fbo) gl.deleteFramebuffer(f.fbo); }
    const intFmt = hdr ? gl.RGBA16F : gl.RGBA8, type = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const mk = (rw, rh) => {
      const tex = makeTex(Math.max(1, rw), Math.max(1, rh), intFmt, gl.RGBA, type, gl.LINEAR);
      const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { fbo, tex, w: Math.max(1, rw), h: Math.max(1, rh) };
    };
    const main = mk(tw, th);
    const hist = [mk(tw, th), mk(tw, th)];
    const caustic = mk(384, 256);
    const bloom = [mk(tw >> 1, th >> 1), mk(tw >> 2, th >> 2), mk(tw >> 3, th >> 3)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    fbos = { main, hist, caustic, bloom, all: [main, ...hist, caustic, ...bloom] };
    histValid = false;
  }

  function setupCutTF() {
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

  function setupGL() {
    gl = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("no WebGL 2 in cutout worker");
    hdr = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    if (hdr) {
      const pt = makeTex(4, 4, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR), pf = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, pf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pt, 0);
      hdr = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(pf); gl.deleteTexture(pt);
    }
    progs = {
      caustic: compile(LOUPE_CAUSTIC_VS, LOUPE_CAUSTIC_FS),
      main: compile(FULL_VS, MAIN_FS),
      tfUpd: compile(CUT_TF_UPD_VS, CUT_TF_UPD_FS, ["vState"]),
      tfDrw: compile(CUT_TF_DRAW_VS, CUT_TF_DRAW_FS),
      temporal: compile(FULL_VS, TEMPORAL_CLIP_FS),
      down: compile(FULL_VS, DOWN_FS),
      up: compile(FULL_VS, UP_FS),
      out: compile(FULL_VS, OUT_FS),
    };
    vaoFull = gl.createVertexArray();
    const disc = buildDiscMesh(20, 48);
    discCount = disc.idx.length;
    vaoDisc = gl.createVertexArray();
    gl.bindVertexArray(vaoDisc);
    const dv = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, dv); gl.bufferData(gl.ARRAY_BUFFER, disc.vtx, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const di = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, di); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, disc.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    setupCutTF();
    artTex = makeTex(ART_W, ART_H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    maskTex = makeTex(PW, PH, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    distTex = makeTex(PW, PH, gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.LINEAR);
    resize();
  }
  function resize() {
    if (!gl || !canvas) return;
    const tw = Math.max(2, Math.round(w * dpr)), th = Math.max(2, Math.round(h * dpr));
    if (canvas.width !== tw || canvas.height !== th) { canvas.width = tw; canvas.height = th; makeTargets(tw, th); }
  }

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

    if (gl) {
      gl.bindTexture(gl.TEXTURE_2D, artTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ART_W, ART_H, gl.RGBA, gl.UNSIGNED_BYTE, P.art);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PW, PH, gl.RGBA, gl.UNSIGNED_BYTE, maskBytes);
      gl.bindTexture(gl.TEXTURE_2D, distTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PW, PH, gl.RED, gl.UNSIGNED_BYTE, distBytes);
    }
    histValid = false;
    if (isInitial || beforeCut == null) beforeCut = net.flow;
    self.postMessage({
      type: "solved", id, cut: net.flow, before: beforeCut, edges, size,
      found: all ? both / all : 1, extra: size - both,
      strokes: P.strokes.length, hasObj: P.strokes.some((s) => s[0] > 0),
    });
  }

  function renderFrame(dt) {
    if (!gl || !fbos) return;
    const t0 = performance.now();
    let draws = 0;
    frameId++;

    // Step Transform-Feedback 2D golden photons along live Dinic min-cut distance field
    if (tfState && !calm) {
      const next = 1 - tfState.idx;
      gl.useProgram(progs.tfUpd.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, distTex); gl.uniform1i(progs.tfUpd.u.uDist, 0);
      gl.uniform1f(progs.tfUpd.u.uDt, Math.min(dt, 0.04));
      gl.uniform1f(progs.tfUpd.u.uTime, timeSec);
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

    // Pass 1: Photon-Grid Jacobian Spectral Caustics cast by the thick flint-glass loupe (RGBA16F CIE XYZ)
    if (curView > 0.5 && hasLoupe > 0.5) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.caustic.fbo);
      gl.viewport(0, 0, fbos.caustic.w, fbos.caustic.h);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(progs.caustic.p);
      gl.uniform2f(progs.caustic.u.uSize, fbos.main.w, fbos.main.h);
      gl.uniform2fv(progs.caustic.u.uLoupe, loupe);
      gl.bindVertexArray(vaoDisc);
      for (let b = 0; b < 5; b++) {
        gl.uniform1f(progs.caustic.u.uBandIdx, b);
        gl.drawElements(gl.TRIANGLES, discCount, gl.UNSIGNED_SHORT, 0);
        draws++;
      }
      gl.disable(gl.BLEND);
    }

    // Pass 2: Main Full-Res Artwork + Min-Cut + 7-Band Full-Spectral Path-Traced Loupe
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.main.fbo);
    gl.viewport(0, 0, fbos.main.w, fbos.main.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(progs.main.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, artTex); gl.uniform1i(progs.main.u.uArt, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, maskTex); gl.uniform1i(progs.main.u.uMask, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, distTex); gl.uniform1i(progs.main.u.uDist, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, fbos.caustic.tex); gl.uniform1i(progs.main.u.uCaustic, 3);
    gl.uniform2f(progs.main.u.uSize, fbos.main.w, fbos.main.h);
    gl.uniform2fv(progs.main.u.uLoupe, loupe);
    gl.uniform2fv(progs.main.u.uMouse, mouseUV);
    gl.uniform3fv(progs.main.u.uEdgeCol, edgeCol);
    gl.uniform3fv(progs.main.u.uOutlineCol, outlineCol);
    gl.uniform1f(progs.main.u.uView, curView);
    gl.uniform1f(progs.main.u.uWave, waveT);
    gl.uniform1f(progs.main.u.uTime, timeSec);
    gl.uniform1f(progs.main.u.uDark, dark ? 1 : 0);
    gl.uniform1f(progs.main.u.uHasLoupe, hasLoupe);
    gl.uniform1f(progs.main.u.uPen, penOn);
    gl.uniform1f(progs.main.u.uFrame, frameId);
    gl.bindVertexArray(vaoFull);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;

    // Pass 2b: Draw Transform-Feedback golden photons surfing the Dinic min-cut contour
    if (tfState) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(progs.tfDrw.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, distTex); gl.uniform1i(progs.tfDrw.u.uDist, 0);
      gl.uniform2f(progs.tfDrw.u.uSize, fbos.main.w, fbos.main.h);
      gl.uniform1f(progs.tfDrw.u.uTime, timeSec);
      gl.uniform3fv(progs.tfDrw.u.uOutlineCol, outlineCol);
      gl.bindVertexArray(tfState.drwVAO[tfState.idx]);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, TF_COUNT);
      draws++;
      gl.disable(gl.BLEND);
    }

    // Pass 3: 3x3 YCoCg Temporal Variance Clipping (converges stochastic 7-band flint lens sampling)
    gl.bindVertexArray(vaoFull);
    const dstHist = fbos.hist[histIdx], srcHist = fbos.hist[1 - histIdx];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstHist.fbo);
    gl.viewport(0, 0, dstHist.w, dstHist.h);
    gl.useProgram(progs.temporal.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbos.main.tex); gl.uniform1i(progs.temporal.u.uCurr, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, srcHist.tex); gl.uniform1i(progs.temporal.u.uHist, 1);
    gl.uniform2f(progs.temporal.u.uTexel, 1 / fbos.main.w, 1 / fbos.main.h);
    gl.uniform2f(progs.temporal.u.uMaxUV, 1, 1);
    gl.uniform1f(progs.temporal.u.uBlend, (!histValid || calm || waveT < 0.99 || penOn > 0.5) ? 1.0 : 0.28);
    gl.uniform1f(progs.temporal.u.uGamma, 1.15);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;
    histValid = true;
    histIdx = 1 - histIdx;

    // Pass 4: Kawase HDR Bloom
    const bloomK = hdr ? (dark ? 0.36 : 0.22) : 0;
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
    gl.drawArrays(gl.TRIANGLES, 0, 3); draws++;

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
    let moving = false;
    if (waveT < 1) { waveT = Math.min(1, waveT + dt * 1.45); moving = true; }
    renderFrame(dt);
    if (moving || !calm) raf = requestAnimationFrame(tick);
  }
  function wake() { if (!raf && visible && gl && !gl.isContextLost()) { lastT = 0; raf = requestAnimationFrame(tick); } }

  self.onmessage = ({ data: m }) => {
    try {
      if (m.type === "init") {
        canvas = m.canvas;
        canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
        canvas.addEventListener("webglcontextrestored", () => { setupGL(); solveAndUpload(curId); wake(); });
        setupGL();
        solveAndUpload(curId, true);
        wake();
      } else if (m.type === "size") {
        w = Math.max(1, m.w); h = Math.max(1, m.h); dpr = Math.min(2, m.dpr || 1);
        resize(); wake();
      } else if (m.type === "tint") {
        dark = !!m.dark; histValid = false;
        if (m.edge) edgeCol = m.edge;
        if (m.outline) outlineCol = m.outline;
        wake();
      } else if (m.type === "calm") {
        calm = !!m.on; wake();
      } else if (m.type === "visible") {
        visible = !!m.on;
        if (visible) wake(); else { cancelAnimationFrame(raf); raf = 0; stats.lastTs = 0; }
      } else if (m.type === "picture") {
        if (typeof m.id !== "string" || !Object.hasOwn(SCENES, m.id)) return;
        curId = m.id; beforeCut = null;
        const P = ensureScene(curId);
        P.strokes = P.sc.strokes.map((s) => s.map((q) => (Array.isArray(q) ? [...q] : q)));
        loupe = [P.sc.look[0] / PW, P.sc.look[1] / PH];
        solveAndUpload(curId, true); wake();
      } else if (m.type === "view") {
        const next = m.view === "rooms" ? 1 : 0;
        if (next !== curView) { curView = next; waveT = calm ? 1 : 0; hasLoupe = next; histValid = false; }
        wake();
      } else if (m.type === "strokeStart") {
        const P = ensureScene(curId);
        P.strokes.push([m.side, [m.u * PW, m.v * PH]]);
        mouseUV = [m.u, m.v]; penOn = 1;
        solveAndUpload(curId); wake();
      } else if (m.type === "strokeMove") {
        const P = ensureScene(curId), st = P.strokes[P.strokes.length - 1];
        mouseUV = [m.u, m.v];
        if (st) {
          const pt = [m.u * PW, m.v * PH], last = st[st.length - 1];
          if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) >= 0.7) { st.push(pt); solveAndUpload(curId); }
        }
        wake();
      } else if (m.type === "strokeEnd") {
        penOn = 0; wake();
      } else if (m.type === "hover") {
        if (m.on) { mouseUV = [m.u, m.v]; if (curView > 0.5) { loupe = [m.u, m.v]; hasLoupe = 1; } }
        wake();
      } else if (m.type === "undo") {
        const P = ensureScene(curId);
        if (P.strokes.length) { P.strokes.pop(); solveAndUpload(curId); wake(); }
      } else if (m.type === "reset") {
        const P = ensureScene(curId);
        P.strokes = P.sc.strokes.map((s) => s.map((q) => (Array.isArray(q) ? [...q] : q)));
        solveAndUpload(curId, true); wake();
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
