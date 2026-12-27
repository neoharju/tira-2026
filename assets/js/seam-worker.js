/* 2027 Spectral Optics Seam Carving & 3D Crystal Energy-Terrain WebGL 2 Worker (Chapter 10).
   Pure WebGL 2 optical pipeline inside dedicated OffscreenCanvas worker:
   - Generates 640x360 dusk Nordic lake & cabin painting + runs exact DP seam carving off main thread.
   - 2D Picture mode: animated moonlight water ripples with 5-band Cauchy spectral shimmer & prismatic DP seams.
   - Interactive 3D Energy-Terrain mode: translucent amethyst-obsidian optical crystal heightfield with
     5-band Cauchy dispersion, Beer-Lambert subsurface scattering, cached Light-Front Jacobian spectral
     caustics concentrated inside minimum-energy DP canyons (RGBA16F CIE XYZ), transform-feedback
     canyon embers (640 particles), and 3x3 YCoCg temporal variance clipping. */
"use strict";

importScripts("./spectral-lib.js?v=17a590c396", "./stage-lib.js?v=35ea41aeb8");

(() => {
  const { SPECTRAL_CORE_GLSL, FULL_VS, createTFParticles } = self.TiraSpectral;
  const {
    clamp, matMul, perspective, lookAt,
    createTexture, createTarget, createBuffer, createVertexArray, createStage,
  } = self.TiraStage;

  const W = 640, H = 360, NEXT = 8, LAST = 448, MOST = LAST + NEXT, WATER = 232, SHORE = 249, PI = Math.PI;
  const mix = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* --------------------------------------------------- procedural painting */
  function paintScene(pix, who) {
    const hash = (x, y) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
    const cloudy = (x, y, n) => { let sum = 0, a = 1, all = 0; for (let k = 0; k < n; k++) { sum += a * noise(x, y); all += a; a /= 2; x = 2 * x + 17.3; y = 2 * y + 31.7; } return sum / all; };
    const back = new Float32Array(3 * W * H), front = new Float32Array(4 * W * H), MX = 236, MY = 82, MR = 25;

    const SKY = [[0, [0.015, 0.045, 0.15]], [0.3, [0.02, 0.13, 0.33]], [0.55, [0.04, 0.32, 0.52]], [0.76, [0.16, 0.58, 0.70]], [0.92, [0.52, 0.84, 0.85]], [1, [0.80, 0.95, 0.90]]], MIST = [0.48, 0.78, 0.82];
    for (let y = 0; y < WATER; y++) {
      const q = y / (WATER - 18);
      let n = 1; while (n < SKY.length - 1 && SKY[n][0] < q) n++;
      const base = [0, 1, 2].map((c) => mix(SKY[n - 1][1][c], SKY[n][1][c], sstep(SKY[n - 1][0], SKY[n][0], q)));
      for (let x = 0; x < W; x++) {
        const i = 3 * (y * W + x), d = Math.hypot(x - MX, y - MY);
        const cloud = y > 70 ? 0.44 * sstep(0.5, 0.82, cloudy(x / 120 + 3, y / 13, 4)) * sstep(70, 130, y) : 0;
        const halo = 0.36 * Math.exp(-Math.max(0, d - MR) / 26) + 0.14 * Math.exp(-d / 90);
        const disc = sstep(MR + 0.8, MR - 0.8, d), sea = disc ? 0.94 + 0.3 * (cloudy(x / 12 + 5, y / 12, 3) - 0.5) : 0;
        for (let c = 0; c < 3; c++) back[i + c] = mix(mix(base[c], [0.72, 0.93, 0.96][c], cloud) + halo * [0.72, 0.92, 1][c], [1, 0.98, 0.93][c] * sea, disc);
        if (disc > 0.5) who[y * W + x] = 3;
      }
    }
    for (let k = 0; k < 78; k++) {
      const sx = hash(k, 7) * W, sy = 6 + 128 * hash(k, 8) ** 1.4, big = hash(k, 9) ** 3, r = 0.55 + 0.5 * big, light = (0.35 + 0.65 * big) * sstep(140, 40, sy);
      if (Math.hypot(sx - MX, sy - MY) < 58) continue;
      for (let y = Math.max(0, Math.floor(sy) - 3); y <= sy + 3; y++) for (let x = Math.max(0, Math.floor(sx) - 3); x <= Math.min(W - 1, sx + 3); x++) {
        const q = light * Math.exp(-((x - sx) ** 2 + (y - sy) ** 2) / (2 * r * r));
        for (let c = 0; c < 3; c++) back[3 * (y * W + x) + c] += q * [0.9, 0.92, 1][c];
      }
    }
    for (const [n, level, high, wide, teeth, colour, haze] of [[0, 172, 40, 150, 0, [0.16, 0.48, 0.62], 0.75], [1, 190, 32, 105, 0, [0.10, 0.34, 0.49], 0.62], [2, 206, 24, 80, 1.6, [0.05, 0.21, 0.34], 0.5], [3, 224, 14, 60, 5, [0.03, 0.10, 0.19], 0.24]]) {
      for (let x = 0; x < W; x++) {
        const ridge = level - high * (cloudy(x / wide + 11 * n, 3.7 * n, 3) - 0.42);
        const top = ridge - (teeth && teeth * (Math.abs(((x * (0.19 + 0.05 * noise(x / 23, n)) + noise(x / 7, n)) % 1) - 0.5) * 2 + noise(x / 3, 40 + n) - 0.9));
        for (let y = Math.max(0, Math.floor(top) - 1); y < WATER; y++) {
          const i = 3 * (y * W + x), cover = clamp(y + 0.5 - top), fog = clamp(haze * sstep(0, 34 - 5 * n, y - ridge) * (0.65 + 0.7 * cloudy(x / 70 + n, y / 9, 3)));
          for (let c = 0; c < 3; c++) back[i + c] = mix(back[i + c], mix(colour[c], MIST[c], fog), cover);
        }
      }
    }
    const put = (x, y, colour, a, id = 0) => {
      if (x < 0 || x >= W || y < 0 || y >= H || a <= 0) return;
      const i = 4 * (y * W + x), b = front[i + 3] * (1 - a), all = a + b;
      for (let c = 0; c < 3; c++) front[i + c] = (colour[c] * a + front[i + c] * b) / all;
      front[i + 3] = all;
      if (id && a > 0.05) who[y * W + x] = id;
    };
    const shape = (P, colour, id = 0) => {
      const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
      for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
        let hit = 0;
        for (let q = 0; q < 16; q++) {
          const px = x + ((q % 4) + 0.5) / 4, py = y + ((q >> 2) + 0.5) / 4;
          let inside = false;
          for (let a = 0, b = P.length - 1; a < P.length; b = a++) if (P[a][1] > py !== P[b][1] > py && px < ((P[b][0] - P[a][0]) * (py - P[a][1])) / (P[b][1] - P[a][1]) + P[a][0]) inside = !inside;
          hit += inside;
        }
        if (hit) put(x, y, typeof colour === "function" ? colour(x + 0.5, y + 0.5) : colour, hit / 16, id);
      }
    };
    const box = (x, y, w, h, colour, id) => shape([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], colour, id);
    const land = (x0, x1, high, seed) => {
      for (let x = x0; x < Math.min(W, x1); x++) {
        const top = SHORE - high * Math.sin((PI * (x - x0)) / (x1 - x0)) ** 0.6 * (0.8 + 0.4 * noise(x / 17, seed)) - 1.6 * noise(x / 2, seed + 4);
        for (let y = Math.floor(top); y < SHORE; y++) { const dark = sstep(0, 9, y - top), g = 0.6 + 0.8 * cloudy(x / 5, y / 3, 2); put(x, y, [mix(0.10, 0.03, dark) * g, mix(0.23, 0.08, dark) * g, mix(0.20, 0.11, dark) * g], clamp(y + 1 - top)); }
      }
    };
    const spruce = (x0, y1, high, id, seed) => {
      const wide = 0.235 * high, rows = Math.round(high / 8.5);
      for (let y = Math.floor(y1 - high); y < y1; y++) {
        const q = (y + 0.5 - (y1 - high)) / high;
        for (let x = Math.floor(x0 - wide - 4); x <= x0 + wide + 4; x++) {
          const side = x + 0.5 < x0 ? 0 : 1, d = Math.abs(x + 0.5 - x0), k = q * rows + 0.35 * side + 0.5 * noise(y / 9, seed + side), row = Math.floor(k);
          const reach = q < 0.95 ? wide * q ** 0.82 * (0.5 + 0.5 * (k - row)) * (0.82 + 0.36 * hash(row, seed + 5 * side)) + 1.6 * (noise(x / 1.7, y / 1.3 + seed) - 0.5) : 1.4, a = clamp(reach - d + 0.5);
          if (a <= 0) continue;
          const light = (side ? 0.55 : 1) * (0.62 * sstep(0.85, 0.1, k - row) + 0.5 * sstep(0.55, 0, 1 - d / (reach + 1))) * (0.15 + 1.25 * hash(x + 91 * row, (y + (x & 1)) >> 1) ** 2);
          put(x, y, [0.03 + 0.2 * light, 0.068 + 0.27 * light, 0.085 + 0.2 * light], a, id);
        }
      }
    };
    land(44, 168, 13, 1);
    for (const [x, y, high, seed] of [[76, 243, 62, 11], [132, 242, 76, 23], [103, 241, 128, 5]]) spruce(x, y, high, 1, seed);
    land(396, 660, 17, 2);
    for (const [x, y, high, seed] of [[584, 236, 104, 31], [612, 238, 78, 37], [560, 236, 66, 41], [424, 240, 54, 47]]) spruce(x, y, high, 0, seed);

    const hx = 452, hy = 237, F = 40, L = 62, T = 33, G = 27, warm = [1, 0.84, 0.36], frame = [0.88, 0.93, 0.95], part = (v) => v - Math.floor(v);
    const planks = (a, b) => (x, y) => { const q = part((x - hx) / 4), k = (q < 0.26 ? 0.5 : 1.12 - 0.34 * q) * (0.93 + 0.14 * hash(Math.floor(x), Math.floor(y / 3))); return a.map((v, c) => mix(v, b[c], (x - hx) / (F + L)) * k); };
    box(hx + 70, hy - T - G - 11, 9, G - 1, (x, y) => [0.26, 0.32, 0.38].map((v) => v * (part(y / 3) < 0.3 ? 0.7 : 1)), 2);
    box(hx + F, hy - T, L, T, planks([0.62, 0.10, 0.13], [0.46, 0.06, 0.11]), 2);
    shape([[hx, hy], [hx, hy - T], [hx + F / 2, hy - T - G], [hx + F, hy - T], [hx + F, hy]], planks([0.86, 0.17, 0.17], [0.72, 0.13, 0.15]), 2);
    shape([[hx + F / 2 - 2, hy - T - G - 4], [hx + F / 2 + L, hy - T - G - 4], [hx + F + L + 5, hy - T + 4], [hx + F + 3, hy - T + 4]], (x, y) => { const row = Math.floor((hy - y) / 4), k = (0.72 + 0.62 * hash(Math.floor(x / 3.5 + (row % 2) / 2), row)) * (1.05 - 0.4 * part((hy - y) / 4)); return [0.12 * k, 0.19 * k, 0.29 * k]; }, 2);
    shape([[hx + F / 2 - 1, hy - T - G - 5], [hx + F / 2 + 2.5, hy - T - G - 3], [hx - 3.5, hy - T + 5], [hx - 6, hy - T + 2]], [0.24, 0.32, 0.42], 2);
    shape([[hx + F / 2 - 1.5, hy - T - G - 3], [hx + F / 2 + 2, hy - T - G - 5], [hx + F + 5, hy - T + 3], [hx + F + 2, hy - T + 6]], [0.18, 0.25, 0.34], 2);
    for (const x of [hx, hx + F - 1.5, hx + F + L - 2]) box(x, hy - T + (x === hx ? 0 : 2), 2, T - (x === hx ? 0 : 2), frame, 2);
    const windows = [[hx + 12, hy - 26, 15, 14], [hx + F + 9, hy - 26, 14, 14], [hx + F + 37, hy - 26, 14, 14], [hx + F / 2 - 4, hy - T - 11, 8, 8]];
    for (const [x, y, w, h] of windows) {
      box(x - 1.6, y - 1.6, w + 3.2, h + 3.2, frame, 2);
      box(x, y, w, h, (a, b) => { const k = 0.88 + 0.2 * (1 - (b - y) / h) - (Math.abs(a - x - w / 2) < 0.8 || Math.abs(b - y - h * 0.45) < 0.7 ? 0.5 : 0); return [1.1 * warm[0] * k, 1.05 * warm[1] * k, 1.05 * warm[2] * k]; }, 2);
    }

    const wave = (x, y, d) => [(noise(x / 34 + 40, y / 1.7) - 0.5) * (1.6 + 0.09 * d), (noise(x / 48, y / 2.1 + 70) - 0.5) * (2.2 + 0.2 * d)];
    const at = (from, n, x, y, c, end) => { x = Math.max(0, Math.min(W - 1.01, x)); y = Math.max(0, Math.min(end - 1.01, y)); const i = Math.floor(x), j = Math.floor(y), k = n * (j * W + i) + c; return mix(mix(from[k], from[k + n], x - i), mix(from[k + n * W], from[k + n * W + n], x - i), y - j); };
    for (let y = WATER; y < H; y++) {
      const d = y - WATER, deep = mix(0.8, 0.52, sstep(0, 128, d));
      for (let x = 0; x < W; x++) {
        const [ax, ay] = wave(x, y, d), moon = 0.85 * Math.exp(-(((x - MX) / (7 + 0.24 * d)) ** 2)) * sstep(0.5, 0.72, noise(x / 10 + 3, y / 1.25)) * sstep(2, 16, d), line = 0.07 * sstep(0.62, 0.86, cloudy(x / 60, y / 1.6 + 5, 2)) + 0.18 * Math.exp(-d / 2.2);
        for (let c = 0; c < 3; c++) back[3 * (y * W + x) + c] = at(back, 3, x + ax, WATER - 1 - 1.12 * d + ay, c, WATER) * deep + [0.008, 0.02, 0.055][c] + moon * [0.92, 0.97, 0.94][c] + line * [0.7, 0.9, 0.95][c];
      }
    }
    const thick = front.map((v, i) => (i % 4 === 3 ? v : v * front[i - (i % 4) + 3]));
    for (let y = SHORE; y < H; y++) {
      const d = y - SHORE, row = (2 * SHORE - 1 - y) * W;
      for (let x = 0; x < W; x++) {
        const [ax, ay] = wave(x, y, d), sx = x + 1.3 * ax, sy = SHORE - 1 - d + 0.8 * ay, all = at(thick, 4, sx, sy, 3, SHORE), a = all * mix(0.86, 0.5, sstep(0, 110, d)) * sstep(-1, 2, d);
        if (a > 0) for (let c = 0; c < 3; c++) back[3 * (y * W + x) + c] = mix(back[3 * (y * W + x) + c], (0.72 * at(thick, 4, sx, sy, c, SHORE)) / all + [0.01, 0.018, 0.045][c], a);
        let id = 0;
        for (let q = -4; q < 5 && row >= 0; q++) id = id || who[row + Math.max(0, Math.min(W - 1, x + q))] % 3;
        who[y * W + x] = id;
      }
    }
    for (let y = 0; y < H; y++) {
      const up = hy - T - G - 12 - y, sx = hx + 74 + 0.42 * Math.max(0, up) + 9 * (noise(y / 19, 3) - 0.5) * sstep(0, 40, up);
      for (let x = 0; x < W; x++) {
        const i = y * W + x, a = y < SHORE ? front[4 * i + 3] : 0, dark = 1 - 0.30 * (((x / W - 0.5) * 1.7) ** 2 + ((y / H - 0.5) * 1.5) ** 2) ** 1.5;
        let smoke = 0, glow = 0;
        if (up > 0 && up < 96 && Math.abs(x - sx) < 60) smoke = 0.36 * Math.exp(-(((x - sx) / (3 + 0.16 * up)) ** 2)) * sstep(96, 20, up) * (0.55 + 0.7 * noise(x / 8, y / 9));
        if (x > hx - 60 && x < hx + F + L + 60 && y > hy - 110) for (const [wx, wy, ww, hh] of windows) {
          const dx = Math.max(0, Math.abs(x - wx - ww / 2) - ww / 2), dy = Math.max(0, Math.abs(y - wy - hh / 2) - hh / 2), low = Math.max(0, Math.abs(y - 2 * SHORE + wy + hh / 2) - hh / 2 - 5);
          glow += y < SHORE ? (dx + dy > 0 ? 0.32 * Math.exp(-Math.hypot(dx, dy) / 7) : 0) : 0.14 * Math.exp(-dx / 6 - low / 12);
        }
        for (let c = 0; c < 3; c++) pix[4 * i + c] = 255 * clamp((mix(mix(back[3 * i + c], [0.66, 0.86, 0.90][c], smoke), front[4 * i + c], a) + glow * warm[c]) * dark);
        pix[4 * i + 3] = 255;
      }
    }
  }

  /* ------------------------------------------------ dynamic programming DP */
  const apart = (a, b) => Math.abs((a & 255) - (b & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs(((a >> 16) & 255) - ((b >> 16) & 255));
  const around = (colour, w, x, y) => { const i = y * W + x; return apart(colour[x ? i - 1 : i], colour[x < w - 1 ? i + 1 : i]) + apart(colour[y ? i - W : i], colour[y < H - 1 ? i + W : i]); };
  function computeSums(cost, w, sum) {
    for (let y = H - 1; y >= 0; y--) {
      const i = y * W, j = y * (W + 2) + 1, below = j + W + 2;
      let l = 1e9, m = y < H - 1 ? sum[below] : 0;
      for (let x = 0; x < w; x++) {
        const r = y < H - 1 ? sum[below + x + 1] : 0;
        sum[j + x] = cost[i + x] + (l < m ? (l < r ? l : r) : m < r ? m : r);
        l = m; m = r;
      }
      sum[j - 1] = sum[j + w] = 1e9;
    }
  }

  function* carveGen(allColors, extra, order) {
    const colour = allColors.slice(), from = Int32Array.from({ length: W * H }, (_, i) => i);
    const cost = new Int32Array(W * H), sum = new Int32Array((W + 2) * H), seam = new Int32Array(H);
    let w = W;
    const rate = (x, y) => { cost[y * W + x] = around(colour, w, x, y) + extra[from[y * W + x]]; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rate(x, y);
    yield;
    for (; order.ready < MOST; order.ready++) {
      computeSums(cost, w, sum);
      let x = 0;
      for (let q = 1; q < w; q++) if (sum[q + 1] < sum[x + 1]) x = q;
      order.sum.push(sum[x + 1]);
      for (let y = 0; y < H; y++) {
        const i = y * W, j = y * (W + 2) + 1;
        if (y) { let nx = x; if (sum[j + x - 1] < sum[j + nx]) nx = x - 1; if (sum[j + x + 1] < sum[j + nx]) nx = x + 1; x = nx; }
        seam[y] = x;
        order.when[from[i + x]] = order.ready;
        colour.copyWithin(i + x, i + x + 1, i + w);
        from.copyWithin(i + x, i + x + 1, i + w);
        cost.copyWithin(i + x, i + x + 1, i + w);
      }
      w--;
      for (let y = 0; y < H; y++) for (let q = Math.max(0, seam[y] - 2); q <= Math.min(w - 1, seam[y] + 2); q++) rate(q, y);
      if (order.ready % 8 === 7) yield;
    }
  }

  /* --------------------------------------------------------------- shaders */
  const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

  // From dark blue to yellow, with the colours of our other maps. The brightness only goes in one direction.
  const HEAT_GLSL = `vec3 heat(float t) {
  t = clamp(t, 0., 1.);
  if (t < .13) return mix(vec3(.006, .011, .027), vec3(.007, .025, .089), t / .13);
  if (t < .29) return mix(vec3(.007, .025, .089), vec3(.011, .089, .332), (t - .13) / .16);
  if (t < .43) return mix(vec3(.011, .089, .332), vec3(.009, .270, .491), (t - .29) / .14);
  if (t < .56) return mix(vec3(.009, .270, .491), vec3(.016, .479, .262), (t - .43) / .13);
  if (t < .7) return mix(vec3(.016, .479, .262), vec3(.287, .617, .054), (t - .56) / .14);
  if (t < .84) return mix(vec3(.287, .617, .054), vec3(.973, .631, .061), (t - .7) / .14);
  return mix(vec3(.973, .631, .061), vec3(1.22, 1.19, .909), (t - .84) / .16);
}`;

  const COMP_FS = `${HEAD}
${SPECTRAL_CORE_GLSL}
uniform sampler2D uCarved, uOrig, uData;
uniform vec2 uSize;
uniform vec4 uRectL, uRectR;
uniform vec3 uEdgeCol;
uniform float uMode, uPart, uGlow, uReach, uSweep, uTime, uDark, uCalm, uHasR;
in vec2 vUV;
out vec4 o;

${HEAT_GLSL}
vec3 toLin(vec3 s) { return mix(s / 12.92, pow((s + .055) / 1.055, vec3(2.4)), step(.04045, s)); }
float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }

vec3 samplePic(sampler2D tex, vec2 uv, float xMax) {
  vec2 q = uv;
  float water = smoothstep(.645, .665, q.y);
  if (water > 0. && uCalm < .5) {
    float d = q.y - .645;
    float rip = sin(q.y * 145. - uTime * 2.4 + sin(q.x * 24. + uTime * .9)) * (.0014 + .0046 * d);
    q.x = clamp(q.x + rip * water, 0., xMax);
  }
  vec3 c = toLin(texture(tex, q).rgb);
  if (water > 0. && uCalm < .5) {
    vec3 xyz = vec3(0.0);
    float moonCol = exp(-abs(q.x / max(xMax, .01) - .37) * 7.8) * water;
    for (int i = 0; i < 5; i++) {
      float lam = stratifiedLambda(i, 5, 0.5);
      float nW = cauchyIOR(lam, CAUCHY_WATER);
      float shift = (nW - 1.333) * 18.0;
      float sp = pow(max(0., sin(q.x * 92. + uTime * 1.6 + shift) * sin(q.y * 210. - uTime * 3.1 - shift * 0.6)), 6.0);
      xyz += spectralWeightXYZ(lam, 5.0) * sp;
    }
    c += mix(vec3(.84, .95, 1.0), xyzToLinearRGB(xyz) * 1.35, 0.55) * moonCol * 0.34;
  }
  return c;
}

vec3 addSeamGlow(vec3 c, vec2 uv) {
  if (uGlow <= .005 || uv.y > uReach) return c;
  vec4 d = texture(uData, vec2(uv.x * uPart, uv.y));
  float g = d.b * uGlow;
  if (g <= .004) return c;
  float head = uReach < .999 ? exp(-(uReach - uv.y) * 14.) : 0.;
  float pulse = .86 + .18 * sin(uv.y * 22. - uTime * 6.5);
  float lam = 470.0 + fract(uv.y * 1.8 - uTime * 0.25) * 105.0;      // from blue to yellow. With red in it, the line would be pink
  vec3 prism = xyzToLinearRGB(cie1931XYZ(lam));
  vec3 seamC = mix(mix(vec3(.22, .85, 1.55), prism * 1.4, 0.28), vec3(1.4, 1.8, 2.0), d.a) * (1. + 1.35 * head) * pulse;
  return c + seamC * g * (uDark > .5 ? 1.28 : .96);
}

vec4 drawPanel(vec2 px, vec4 rect, bool isLeft) {
  vec2 r0 = rect.xy * uSize, rs = rect.zw * uSize;
  vec2 mid = r0 + rs * .5, p = px - mid;
  float d = sdRound(p, rs * .5, 10.);
  if (d > 22.) return vec4(0.);
  float sh = exp(-max(d, 0.) * .16) * (uDark > .5 ? .55 : .22);
  if (d > 0.) return vec4(0., 0., 0., sh);
  vec2 uv = clamp((px - r0) / max(rs, vec2(1.)), 0., 1.);
  vec3 col;
  if (isLeft) {
    if (uMode < .5) {
      col = samplePic(uCarved, vec2(uv.x * uPart, uv.y), uPart);
    } else {
      vec4 dat = texture(uData, vec2(uv.x * uPart, uv.y));
      float cutY = 1. - uSweep;
      float val = (uMode > 1.5 && uv.y >= cutY) ? dat.g : dat.r;
      col = heat(val);
      if (uMode > 1.5 && uSweep > .005 && uSweep < .995) {
        float line = exp(-abs(uv.y - cutY) * 260.);
        col += vec3(.55, 1.25, 1.75) * line * 1.4;
      }
    }
    col = addSeamGlow(col, uv);
  } else {
    if (uMode < .5) {
      col = samplePic(uOrig, uv, 1.);
    } else {
      col = samplePic(uCarved, vec2(uv.x * uPart, uv.y), uPart);
      col = addSeamGlow(col, uv);
    }
  }
  float border = smoothstep(-2.4, -.4, d);
  vec3 rimCol = uDark > .5 ? mix(vec3(.24, .34, .54), vec3(.48, .72, 1.0), 0.35 + 0.35 * sin(uv.x * 6.28 + uTime)) : vec3(.58, .66, .78);
  col = mix(col, rimCol, border * .52);
  float aa = clamp(.5 - d, 0., 1.);
  return vec4(col, aa);
}

void main() {
  vec2 px = vec2(vUV.x, 1. - vUV.y) * uSize;
  vec3 bg = uEdgeCol;
  vec4 pL = drawPanel(px, uRectL, true);
  vec4 pR = uHasR > .5 ? drawPanel(px, uRectR, false) : vec4(0.);
  vec3 c = bg;
  if (pR.a > 0.) c = pR.rgb * pR.a + c * (1. - pR.a);
  if (pL.a > 0.) c = pL.rgb * pL.a + c * (1. - pL.a);
  o = vec4(max(c, 0.), 1.);
}`;

  const TCAUSTIC_VS = `${HEAD}
${SPECTRAL_CORE_GLSL}
layout(location=0) in vec2 aUV;
uniform sampler2D uData;
uniform float uMode, uPart, uSweep;
out vec3 vOrig, vHit;
out float vLam;
float hAt(vec2 uv) {
  vec4 d = texture(uData, vec2(clamp(uv.x, 0., 1.) * uPart, clamp(uv.y, 0., 1.)));
  return (uMode > 1.5 && uv.y >= 1. - uSweep) ? d.g : d.r;
}
void main() {
  vec2 eps = vec2(1. / 120., 1. / 70.);
  float h = hAt(aUV);
  float hx = (hAt(aUV + vec2(eps.x, 0.)) - hAt(aUV - vec2(eps.x, 0.))) * 2.2;
  float hz = (hAt(aUV + vec2(0., eps.y)) - hAt(aUV - vec2(0., eps.y))) * 2.2;
  vec3 N = normalize(vec3(-hx, 1.0, -hz));
  vec3 L = normalize(vec3(-0.42, 0.88, 0.35));

  float lam = stratifiedLambda(gl_InstanceID, 5, 0.5);
  vLam = lam;
  float nC = cauchyIOR(lam, CAUCHY_CRYSTAL);
  vec3 T;
  refractSnell(-L, N, 1.0 / nC, T);
  float tHit = (0.25 + h * 1.15) / max(-T.y, 0.15);
  vec2 origXZ = (aUV - 0.5) * vec2(5.4 * uPart, 3.15);
  vec2 hitXZ = origXZ + T.xz * tHit;
  vOrig = vec3(origXZ.x, 0.0, origXZ.y);
  vHit = vec3(hitXZ.x, 0.0, hitXZ.y);
  vec2 ndc = hitXZ / vec2(2.7 * max(uPart, 0.08), 1.575);
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;
  const TCAUSTIC_FS = `${HEAD}
${SPECTRAL_CORE_GLSL}
in vec3 vOrig, vHit;
in float vLam;
out vec4 o;
void main() {
  float oldA = length(cross(dFdx(vOrig), dFdy(vOrig)));
  float newA = length(cross(dFdx(vHit), dFdy(vHit)));
  float jac = clamp(oldA / max(newA, 1e-6), 0.0, 5.0);
  float focus = pow(max(jac - 0.78, 0.0), 1.3);
  o = vec4(spectralWeightXYZ(vLam, 5.0) * focus * 1.1, 1.0);
}`;

  const TERRAIN_VS = `${HEAD}
layout(location=0) in vec2 aUV;
uniform sampler2D uData;
uniform mat4 uVP;
uniform float uMode, uPart, uSweep;
out vec2 vUV;
out vec3 vW;
out float vH;
float hAt(vec2 uv) {
  vec4 d = texture(uData, vec2(uv.x * uPart, uv.y));
  return (uMode > 1.5 && uv.y >= 1. - uSweep) ? d.g : d.r;
}
void main() {
  vUV = aUV;
  float h = hAt(aUV);
  vH = h;
  float spanX = 5.4 * uPart;
  vec3 wp = vec3((aUV.x - .5) * spanX, h * 1.45, (aUV.y - .5) * 3.15);
  vW = wp;
  gl_Position = uVP * vec4(wp, 1.);
}`;
  const TERRAIN_FS = `${HEAD}
${SPECTRAL_CORE_GLSL}
uniform sampler2D uData, uCarved, uCaustic;
uniform vec3 uEye, uEdgeCol;
uniform float uMode, uPart, uSweep, uGlow, uReach, uTime, uDark, uFrame;
in vec2 vUV;
in vec3 vW;
in float vH;
out vec4 o;
${HEAT_GLSL}
float hAt(vec2 uv) {
  vec4 d = texture(uData, vec2(clamp(uv.x, 0., 1.) * uPart, clamp(uv.y, 0., 1.)));
  return (uMode > 1.5 && uv.y >= 1. - uSweep) ? d.g : d.r;
}
vec3 crystalEnv(vec3 d) {
  vec3 u = normalize(d);
  float s = pow(max(dot(u, normalize(vec3(-.5, .82, .45))), 0.), 48.);
  return mix(vec3(.04, .06, .16), vec3(.55, .74, 1.0), clamp(u.y * .5 + .5, 0., 1.)) + vec3(1.85, 1.72, 1.55) * s;
}
void main() {
  vec2 eps = vec2(1. / 180., 1. / 100.);
  float hx = (hAt(vUV + vec2(eps.x, 0.)) - hAt(vUV - vec2(eps.x, 0.))) * 2.5;
  float hz = (hAt(vUV + vec2(0., eps.y)) - hAt(vUV - vec2(0., eps.y))) * 2.5;
  vec3 N = normalize(vec3(-hx, 1., -hz));
  vec3 L = normalize(vec3(-.5, .82, .45)), V = normalize(uEye - vW), I = -V, H = normalize(L + V);
  float nl = max(dot(N, L), 0.), nh = max(dot(N, H), 0.);
  float jitter = specHash(gl_FragCoord.xy, uFrame);

  // Reflection, diffuse base and absorption do not depend on the wavelength
  vec3 base = heat(vH);
  vec3 sigma = tintToAbsorption(mix(base, vec3(0.30, 0.56, 0.85), 0.25), 1.65);
  float cosV = dot(V, N);
  vec3 R = reflect(I, N);
  vec3 envR = crystalEnv(R);
  vec3 reflBand = envR * 0.58;
  vec3 fallbackRefr = envR * 0.65;
  vec3 att = beerLambert(sigma, 0.45 + vH * 1.10);
  vec3 diffBase = base * (.32 + .64 * nl);

  vec3 accXYZ = vec3(0.0);
  const int NB = 5;
  for (int i = 0; i < NB; i++) {
    float lam = stratifiedLambda(i, NB, jitter);
    float nC = cauchyIOR(lam, CAUCHY_CRYSTAL);
    float F = fresnelDielectric(cosV, 1.0, nC);
    vec3 T;
    vec3 refr = refractSnell(I, N, 1.0 / nC, T) ? crystalEnv(T) * att : fallbackRefr;
    vec3 cBand = reflBand * F + (diffBase + refr * 0.26) * (1.0 - F);
    accXYZ += spectralWeightXYZ(lam, float(NB)) * cBand;
  }
  vec3 col = xyzToLinearRGB(accXYZ) + vec3(.24, .30, .44) * pow(nh, 52.) * .42;

  vec3 caust = xyzToLinearRGB(texture(uCaustic, vUV).rgb);
  col += caust * (1.05 - 0.65 * vH) * (uDark > .5 ? 0.36 : 0.20);

  float cont = 1. - smoothstep(.02, .055, abs(fract(vH * 10.) - .5));
  col = mix(col, base * 1.32 + vec3(.10, .14, .22), cont * .18);

  if (uGlow > .005 && vUV.y <= uReach) {
    vec4 d = texture(uData, vec2(vUV.x * uPart, vUV.y));
    float g = d.b * uGlow;
    float pulse = .88 + .18 * sin(vUV.y * 24. - uTime * 6.5);
    col += mix(vec3(.25, .95, 1.85), vec3(1.5, 1.9, 2.2), d.a) * g * 1.75 * pulse;
  }
  o = vec4(max(col, 0.), 1.);
}`;

  /* ------------------------------------------------------------------ state */
  const pix = new Uint8ClampedArray(4 * W * H), allInt = new Int32Array(pix.buffer), who = new Uint8Array(W * H);
  const orders = [0, 1, 2].map(() => ({ when: new Uint16Array(W * H).fill(MOST), sum: [], ready: 0, begun: false, done: false }));
  const carvedBytes = new Uint8Array(4 * W * H), carvedInt = new Int32Array(carvedBytes.buffer);
  const dataBytes = new Uint8Array(4 * W * H), sourceIdx = new Int32Array(W * H);
  const costBuf = new Int32Array(W * H), sumBuf = new Int32Array((W + 2) * H), nextSeams = new Int16Array(NEXT * H);
  let painted = false, job = null, carvedKey = "", dataKey = "", dataVer = 0, causticKey = "", origSent = false;

  let dark = true, edgeCol = [0.04, 0.06, 0.10];
  let mode = 0, gone = 0, terrain3D = false, phone = false, seamsCount = 1;
  const now = { k: 0, glow: 0, reach: 1, sweep: 1 };
  const ways = new Map();
  let cam = { yaw: -0.26, pitch: 0.68, dist: 5.8 }, goal = { yaw: -0.26, pitch: 0.68, dist: 5.8 };
  let frameId = 0, mesh = null, caustic = null, origTex = null, carvedTex = null, dataTex = null, tfParts = null;
  const proj = new Float32Array(16), view = new Float32Array(16), vp = new Float32Array(16);
  const SPARK_OPT = { speed: 0.72, spread: 1.8, height: 1.5 };

  function buildTerrainGrid(gx, gy) {
    const vtx = new Float32Array((gx + 1) * (gy + 1) * 2);
    const idx = new Uint32Array(gx * gy * 6);
    let p = 0;
    for (let y = 0; y <= gy; y++) for (let x = 0; x <= gx; x++) { vtx[p++] = x / gx; vtx[p++] = y / gy; }
    let q = 0;
    for (let y = 0; y < gy; y++) for (let x = 0; x < gx; x++) {
      const a = y * (gx + 1) + x, b = a + 1, c = a + gx + 1, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    return { vtx, idx };
  }

  const stage = createStage({
    name: "seam", w: 860, h: 340,
    look: { levels: 3, knee: "1.8", exposure: "1.05", shoulder: [".2", ".88"], rim: "", clean: true, dither: false },
    programs: { comp: [FULL_VS, COMP_FS], tcaustic: [TCAUSTIC_VS, TCAUSTIC_FS], terrain: [TERRAIN_VS, TERRAIN_FS] },
    setup, frame,
    targets: (tw, th) => ({ main: createTarget(stage.gl, stage.hdr, tw, th, { depth: true }) }),
    on: {
      init() { ensureOrder(0); stage.wake(); },
      size(m) { phone = !!m.phone; },
      tint(m) {
        dark = !!m.dark;
        if (m.edge) edgeCol = m.edge;
        paint();
        stage.post.forget();
        stage.wake();
      },
      state(m) {
        if (m.mode != null) mode = m.mode;
        if (m.gone != null) {
          const g = Number(m.gone);
          if (Number.isInteger(g) && g >= 0 && g < orders.length) { gone = g; ensureOrder(gone); }
        }
        if (m.terrain3D != null) { terrain3D = !!m.terrain3D; stage.post.forget(); }
        if (m.seams != null) seamsCount = m.seams;
        if (m.k != null) toVal("k", m.k, m.instant ? 0 : (m.time || 0), !m.even);
        if (m.reach != null) { now.reach = m.instant || stage.calm ? 1 : 0; if (now.reach < 1) toVal("reach", 1, m.reach); } else if (m.resetReach) { ways.delete("reach"); now.reach = 1; }
        if (m.sweep != null) { now.sweep = m.instant || stage.calm ? 1 : 0; if (now.sweep < 1) toVal("sweep", 1, m.sweep); } else if (m.resetSweep) { ways.delete("sweep"); now.sweep = 1; }
        if (m.glow != null) toVal("glow", m.glow, m.instant ? 0 : (m.glowTime ?? 0.35));
        stage.wake();
      },
      turn(m) {
        goal.yaw = clamp(goal.yaw + m.by[0], -1.2, 1.2);
        goal.pitch = clamp(goal.pitch + m.by[1], 0.32, 1.38);
        stage.wake();
      },
      home() { goal = { yaw: -0.26, pitch: 0.68, dist: 5.8 }; stage.wake(); },
    },
  });

  function setup(gl) {
    const grid = buildTerrainGrid(160, 90), cgrid = buildTerrainGrid(64, 40);
    mesh = {
      terrain: createVertexArray(gl, [[createBuffer(gl, grid.vtx), [2]]], createBuffer(gl, grid.idx, gl.ELEMENT_ARRAY_BUFFER)),
      tCount: grid.idx.length,
      tcaustic: createVertexArray(gl, [[createBuffer(gl, cgrid.vtx), [2]]], createBuffer(gl, cgrid.idx, gl.ELEMENT_ARRAY_BUFFER)),
      cCount: cgrid.idx.length,
    };
    caustic = createTarget(gl, stage.hdr, 256, 160);
    origTex = createTexture(gl, W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    carvedTex = createTexture(gl, W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    dataTex = createTexture(gl, W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    tfParts = createTFParticles(gl, 640, [-2.7, 0.15, -1.6], [2.7, 1.9, 1.6]);

    const { comp, tcaustic, terrain } = stage.programs;
    gl.useProgram(comp.p);
    gl.uniform1i(comp.u.uCarved, 0); gl.uniform1i(comp.u.uOrig, 1); gl.uniform1i(comp.u.uData, 2);
    gl.useProgram(tcaustic.p);
    gl.uniform1i(tcaustic.u.uData, 0);
    gl.useProgram(terrain.p);
    gl.uniform1i(terrain.u.uData, 0); gl.uniform1i(terrain.u.uCarved, 1); gl.uniform1i(terrain.u.uCaustic, 2);

    origSent = false;
    carvedKey = "";
    dataKey = "";
    causticKey = "";
    if (painted) {
      gl.bindTexture(gl.TEXTURE_2D, origTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pix);
      origSent = true;
    }
    paint();
  }

  function paint() {
    stage.share({ uDark: dark ? 1 : 0, uEdgeCol: edgeCol });
  }

  function ensureOrder(id) {
    if (!Number.isInteger(id) || id < 0 || id >= orders.length) return;
    const ord = orders[id];
    if (ord.begun) return;
    ord.begun = true;
    const prev = job;
    job = (function* () {
      if (prev) yield* prev;
      if (!painted) {
        paintScene(pix, who);
        painted = true;
      }
      const extra = Int32Array.from(who, (q) => (id && q === id ? -4000 : 0));
      yield* carveGen(allInt, extra, ord);
      ord.done = true;
      let removedNeed = 0;
      if (id) for (let i = 0; i < W * H; i++) if (who[i] === id && ord.when[i] < MOST && ord.when[i] + 1 > removedNeed) removedNeed = ord.when[i] + 1;
      self.postMessage({ type: "ready", id, ready: ord.ready, sum0: ord.sum[0] || 0, sumEnd: ord.sum[256] || 0, need: removedNeed });
    })();
  }

  function uploadCarvedState() {
    if (!painted) return;
    const { gl } = stage;
    if (!origSent) {
      gl.bindTexture(gl.TEXTURE_2D, origTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pix);
      origSent = true;
    }
    const ord = orders[gone];
    const k = Math.min(Math.round(now.k), ord.ready);
    const cw = W - k, last = Math.min(k + NEXT, ord.ready);
    const cKey = `${gone}|${k}`;
    const dKey = `${gone}|${k}|${seamsCount}|${mode}|${last}`;
    const sendCarved = cKey !== carvedKey;
    const sendData = dKey !== dataKey;
    if (!sendCarved && !sendData) return;

    const { when } = ord;
    if (sendCarved || sendData) {
      nextSeams.fill(-1);
      if (sendCarved) {
        for (let y = 0; y < H; y++) {
          const row = y * W;
          let o = row;
          for (let i = row, end = row + W; i < end; i++) {
            const s = when[i];
            if (s < k) continue;
            if (s < last) nextSeams[NEXT * y + (s - k)] = o - row;
            carvedInt[o] = allInt[i];
            sourceIdx[o] = i;
            o++;
          }
        }
        carvedKey = cKey;
        const uploadW = Math.min(W, cw + 1);
        gl.bindTexture(gl.TEXTURE_2D, carvedTex);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, W);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, uploadW, H, gl.RGBA, gl.UNSIGNED_BYTE, carvedBytes);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      } else {
        for (let y = 0; y < H; y++) {
          const row = y * W;
          let col = 0;
          for (let i = row, end = row + W; i < end; i++) {
            const s = when[i];
            if (s < k) continue;
            if (s < last) nextSeams[NEXT * y + (s - k)] = col;
            col++;
          }
        }
      }
    }

    if (sendData) {
      dataKey = dKey;
      dataVer++;
      dataBytes.fill(0);
      if (mode > 0) {
        for (let y = 0; y < H; y++) for (let x = 0; x < cw; x++) {
          costBuf[y * W + x] = around(carvedInt, cw, x, y) + (gone && who[sourceIdx[y * W + x]] === gone ? -4000 : 0);
        }
        if (mode === 2) computeSums(costBuf, cw, sumBuf);
        for (let y = 0; y < H; y++) for (let x = 0; x < cw; x++) {
          const idx = y * W + x, o = idx * 4;
          dataBytes[o] = Math.min(255, Math.round(255 * Math.max(0, costBuf[idx] / 700) ** 0.55));
          if (mode === 2) dataBytes[o + 1] = Math.min(255, Math.round(255 * Math.max(0, sumBuf[y * (W + 2) + 1 + x] / 7200) ** 0.9));
        }
      }
      for (let y = 0; y < H; y++) {
        for (let s = 0; s < seamsCount; s++) {
          const x0 = nextSeams[NEXT * y + s];
          if (x0 < 0) continue;
          const pwr = 1 - s / (seamsCount + 1);
          for (let d = -5; d <= 5; d++) {
            const x = x0 + d;
            if (x < 0 || x >= cw) continue;
            const o = 4 * (y * W + x);
            const g = Math.min(255, Math.round(255 * pwr * (d === 0 ? 1.0 : 0.62 * Math.exp(-Math.abs(d) / 1.55))));
            if (g > dataBytes[o + 2]) dataBytes[o + 2] = g;
            if (d === 0 && s === 0) dataBytes[o + 3] = 255;
          }
        }
      }
      const uploadW = Math.min(W, cw + 1);
      gl.bindTexture(gl.TEXTURE_2D, dataTex);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, W);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, uploadW, H, gl.RGBA, gl.UNSIGNED_BYTE, dataBytes);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    }
    self.postMessage({ type: "metrics", k, w: cw, sum: ord.sum[k] != null ? ord.sum[k] : null });
  }

  function panelRects() {
    const part = (W - Math.min(Math.round(now.k), orders[gone].ready)) / W;
    if (phone) {
      const pad = 0.03, pw = (1 - 2 * pad) * part, ph = 0.43;
      return { L: [pad, 0.03, pw, ph], R: [pad, 0.52, pw, ph], hasR: 1 };
    }
    const padX = 0.025, padY = 0.06, gap = 0.028;
    const maxPanelH = 1 - 2 * padY;
    const fullW = Math.min(0.68, (maxPanelH * (stage.h / Math.max(1, stage.w))) * (16 / 9));
    const pw = fullW * part;
    const totalW = 2 * pw + gap;
    const x0 = totalW < 1 - 2 * padX ? (1 - totalW) * 0.5 : padX;
    const x1 = x0 + pw + gap;
    return { L: [x0, padY, pw, maxPanelH], R: [x1, padY, pw, maxPanelH], hasR: x1 < 0.99 ? 1 : 0 };
  }

  function toVal(name, val, dur, soft = true) {
    if (dur > 0 && !stage.calm) ways.set(name, { from: now[name], goal: val, start: performance.now(), dur: dur * 1000, soft });
    else { ways.delete(name); now[name] = val; }
  }

  function frame(dt) {
    const { gl, post, time, calm, targets: { main }, programs: { comp, tcaustic, terrain } } = stage;
    const budget = performance.now() + 6;
    while (job && performance.now() < budget) {
      if (job.next().done) job = null;
    }

    let moving = !!job;
    const curT = performance.now();
    for (const [name, w0] of ways) {
      const q = clamp((curT - w0.start) / w0.dur);
      now[name] = w0.from + (w0.goal - w0.from) * (w0.soft ? q * q * (3 - 2 * q) : q);
      if (q >= 1) ways.delete(name); else moving = true;
    }
    const cf = calm ? 1 : 1 - Math.exp(-dt * 12);
    for (const k of ["yaw", "pitch", "dist"]) {
      const d = goal[k] - cam[k];
      if (Math.abs(d) > 1e-4) { cam[k] += d * cf; moving = true; } else cam[k] = goal[k];
    }

    uploadCarvedState();
    if (!painted) return true;

    let draws = 0;
    frameId++;
    const ord = orders[gone], k = Math.min(Math.round(now.k), ord.ready), part = (W - k) / W;
    let picture = main;

    if (terrain3D && mode > 0) {
      if (tfParts && !calm) {
        const sx0 = nextSeams[NEXT * 180] >= 0 ? (nextSeams[NEXT * 180] / Math.max(1, W - k) - 0.5) * 5.4 * part : 0;
        tfParts.step(dt, time, [[sx0, 0.65, 0.0, 1.25], [sx0, 0.55, -0.8, 0.85]], SPARK_OPT);
        draws++;
      }

      /* Pass 1: 5-band terrain caustic map, only when the energy field or sweep changed */
      const cKey = `${dataVer}|${mode}|${part}|${now.sweep}`;
      if (cKey !== causticKey) {
        causticKey = cKey;
        gl.bindFramebuffer(gl.FRAMEBUFFER, caustic.fbo);
        gl.viewport(0, 0, caustic.w, caustic.h);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(tcaustic.p);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dataTex);
        gl.uniform1f(tcaustic.u.uMode, mode);
        gl.uniform1f(tcaustic.u.uPart, part);
        gl.uniform1f(tcaustic.u.uSweep, now.sweep);
        gl.bindVertexArray(mesh.tcaustic);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.cCount, gl.UNSIGNED_INT, 0, 5);
        draws++;
        gl.disable(gl.BLEND);
      }

      /* Pass 2: 3D translucent crystal energy terrain */
      gl.bindFramebuffer(gl.FRAMEBUFFER, main.fbo);
      gl.viewport(0, 0, main.w, main.h);
      gl.clearColor(edgeCol[0], edgeCol[1], edgeCol[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      const eye = [cam.dist * sy * cp, cam.dist * sp, cam.dist * cy * cp];
      const { right, up } = lookAt(eye, [0, 0.35, 0], [0, 1, 0], view);
      matMul(perspective(34 * PI / 180, stage.w / Math.max(1, stage.h), 0.2, 40, proj), view, vp);
      gl.useProgram(terrain.p);
      gl.uniformMatrix4fv(terrain.u.uVP, false, vp);
      gl.uniform3fv(terrain.u.uEye, eye);
      gl.uniform1f(terrain.u.uMode, mode);
      gl.uniform1f(terrain.u.uPart, part);
      gl.uniform1f(terrain.u.uSweep, now.sweep);
      gl.uniform1f(terrain.u.uGlow, now.glow);
      gl.uniform1f(terrain.u.uReach, now.reach);
      gl.uniform1f(terrain.u.uTime, time);
      gl.uniform1f(terrain.u.uFrame, frameId);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dataTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, carvedTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, caustic.tex);
      gl.bindVertexArray(mesh.terrain);
      gl.drawElements(gl.TRIANGLES, mesh.tCount, gl.UNSIGNED_INT, 0);
      draws++;

      if (tfParts) {
        gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        tfParts.draw(vp, right, up, time, dark, [0.28, 0.92, 1.0], [0.62, 0.86, 1.0], 0.042);
        draws++;
        gl.depthMask(true); gl.disable(gl.BLEND);
      }
      picture = post.accumulate(main, !moving ? 0.25 : calm ? 1.0 : 0.65);
    } else {
      post.forget();
      gl.bindFramebuffer(gl.FRAMEBUFFER, main.fbo);
      gl.viewport(0, 0, main.w, main.h);
      gl.clearColor(edgeCol[0], edgeCol[1], edgeCol[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const rects = panelRects();
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      gl.useProgram(comp.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, carvedTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, origTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, dataTex);
      gl.uniform2f(comp.u.uSize, gl.canvas.width, gl.canvas.height);
      gl.uniform4fv(comp.u.uRectL, rects.L);
      gl.uniform4fv(comp.u.uRectR, rects.R);
      gl.uniform1f(comp.u.uMode, mode);
      gl.uniform1f(comp.u.uPart, part);
      gl.uniform1f(comp.u.uGlow, now.glow);
      gl.uniform1f(comp.u.uReach, now.reach);
      gl.uniform1f(comp.u.uSweep, now.sweep);
      gl.uniform1f(comp.u.uTime, time);
      gl.uniform1f(comp.u.uCalm, calm ? 1 : 0);
      gl.uniform1f(comp.u.uHasR, rects.hasR);
      gl.bindVertexArray(post.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      draws++;
    }

    stage.draws = draws + post.present(picture, { glow: dark ? 0.36 : 0.22, threshold: 0.88, dark });
    return moving;
  }
})();
