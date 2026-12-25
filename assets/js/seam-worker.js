/* 2027 Spectral Optics Seam Carving & 3D Crystal Energy-Terrain WebGL 2 Worker (Chapter 10).
   Pure WebGL 2 cutting-edge optical pipeline inside dedicated OffscreenCanvas worker:
   - Generates 640x360 dusk Nordic lake & cabin painting + runs exact DP seam carving 100% off main thread.
   - 2D Picture mode: animated moonlight water ripples with 5-band Cauchy spectral shimmer & prismatic DP seams.
   - Interactive 3D Energy-Terrain mode: translucent amethyst-obsidian optical crystal heightfield with
     5-band Cauchy dispersion, Beer-Lambert subsurface scattering, Light-Front / Photon-Grid Jacobian
     spectral caustics concentrated inside minimum-energy DP canyons (RGBA16F CIE XYZ), WebGL 2
     Transform-Feedback GPGPU glowing canyon embers (640 particles), and 3x3 YCoCg temporal variance clipping. */
"use strict";

importScripts("./spectral-lib.js");

(() => {
  const { SPECTRAL_CORE_GLSL, TEMPORAL_CLIP_FS, createTFParticles } = self.TiraSpectral;
  const W = 640, H = 360, NEXT = 8, LAST = 448, MOST = LAST + NEXT, WATER = 232, SHORE = 249;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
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
  function lookAt(eye, target, up) {
    const f = norm(sub(target, eye)), s = norm(cross(f, up)), u = cross(s, f);
    return {
      m: new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1]),
      right: s,
      up: u,
    };
  }

  /* --------------------------------------------------- procedural painting */
  function paintScene(pix, who) {
    const hash = (x, y) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
    const cloudy = (x, y, n) => { let sum = 0, a = 1, all = 0; for (let k = 0; k < n; k++) { sum += a * noise(x, y); all += a; a /= 2; x = 2 * x + 17.3; y = 2 * y + 31.7; } return sum / all; };
    const back = new Float32Array(3 * W * H), front = new Float32Array(4 * W * H), MX = 236, MY = 82, MR = 25;

    const SKY = [[0, [0.032, 0.048, 0.175]], [0.3, [0.105, 0.095, 0.325]], [0.55, [0.33, 0.18, 0.45]], [0.76, [0.78, 0.36, 0.47]], [0.92, [0.98, 0.62, 0.45]], [1, [1, 0.78, 0.55]]], MIST = [0.93, 0.62, 0.58];
    for (let y = 0; y < WATER; y++) {
      const q = y / (WATER - 18);
      let n = 1; while (n < SKY.length - 1 && SKY[n][0] < q) n++;
      const base = [0, 1, 2].map((c) => mix(SKY[n - 1][1][c], SKY[n][1][c], sstep(SKY[n - 1][0], SKY[n][0], q)));
      for (let x = 0; x < W; x++) {
        const i = 3 * (y * W + x), d = Math.hypot(x - MX, y - MY);
        const cloud = y > 70 ? 0.44 * sstep(0.5, 0.82, cloudy(x / 120 + 3, y / 13, 4)) * sstep(70, 130, y) : 0;
        const halo = 0.36 * Math.exp(-Math.max(0, d - MR) / 26) + 0.14 * Math.exp(-d / 90);
        const disc = sstep(MR + 0.8, MR - 0.8, d), sea = disc ? 0.94 + 0.3 * (cloudy(x / 12 + 5, y / 12, 3) - 0.5) : 0;
        for (let c = 0; c < 3; c++) back[i + c] = mix(mix(base[c], [1, 0.66, 0.56][c], cloud) + halo * [1, 0.8, 0.62][c], [1, 0.95, 0.86][c] * sea, disc);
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
    for (const [n, level, high, wide, teeth, colour, haze] of [[0, 172, 40, 150, 0, [0.6, 0.34, 0.5], 0.75], [1, 190, 32, 105, 0, [0.42, 0.25, 0.45], 0.62], [2, 206, 24, 80, 1.6, [0.23, 0.17, 0.36], 0.5], [3, 224, 14, 60, 5, [0.075, 0.09, 0.2], 0.24]]) {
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
        for (let y = Math.floor(top); y < SHORE; y++) { const dark = sstep(0, 9, y - top), g = 0.6 + 0.8 * cloudy(x / 5, y / 3, 2); put(x, y, [mix(0.2, 0.07, dark) * g, mix(0.21, 0.075, dark) * g, mix(0.17, 0.11, dark) * g], clamp(y + 1 - top)); }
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

    const hx = 452, hy = 237, F = 40, L = 62, T = 33, G = 27, warm = [1, 0.76, 0.36], frame = [0.8, 0.72, 0.68], part = (v) => v - Math.floor(v);
    const planks = (a, b) => (x, y) => { const q = part((x - hx) / 4), k = (q < 0.26 ? 0.5 : 1.12 - 0.34 * q) * (0.93 + 0.14 * hash(Math.floor(x), Math.floor(y / 3))); return a.map((v, c) => mix(v, b[c], (x - hx) / (F + L)) * k); };
    box(hx + 70, hy - T - G - 11, 9, G - 1, (x, y) => [0.36, 0.24, 0.25].map((v) => v * (part(y / 3) < 0.3 ? 0.7 : 1)), 2);
    box(hx + F, hy - T, L, T, planks([0.42, 0.13, 0.13], [0.3, 0.09, 0.12]), 2);
    shape([[hx, hy], [hx, hy - T], [hx + F / 2, hy - T - G], [hx + F, hy - T], [hx + F, hy]], planks([0.62, 0.19, 0.16], [0.5, 0.15, 0.15]), 2);
    shape([[hx + F / 2 - 2, hy - T - G - 4], [hx + F / 2 + L, hy - T - G - 4], [hx + F + L + 5, hy - T + 4], [hx + F + 3, hy - T + 4]], (x, y) => { const row = Math.floor((hy - y) / 4), k = (0.72 + 0.62 * hash(Math.floor(x / 3.5 + (row % 2) / 2), row)) * (1.05 - 0.4 * part((hy - y) / 4)); return [0.2 * k, 0.175 * k, 0.27 * k]; }, 2);
    shape([[hx + F / 2 - 1, hy - T - G - 5], [hx + F / 2 + 2.5, hy - T - G - 3], [hx - 3.5, hy - T + 5], [hx - 6, hy - T + 2]], [0.34, 0.26, 0.34], 2);
    shape([[hx + F / 2 - 1.5, hy - T - G - 3], [hx + F / 2 + 2, hy - T - G - 5], [hx + F + 5, hy - T + 3], [hx + F + 2, hy - T + 6]], [0.27, 0.21, 0.3], 2);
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
        for (let c = 0; c < 3; c++) back[3 * (y * W + x) + c] = at(back, 3, x + ax, WATER - 1 - 1.12 * d + ay, c, WATER) * deep + [0.008, 0.02, 0.055][c] + moon * [1, 0.84, 0.6][c] + line * [0.9, 0.75, 0.8][c];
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
        for (let c = 0; c < 3; c++) pix[4 * i + c] = 255 * clamp((mix(mix(back[3 * i + c], [0.86, 0.6, 0.66][c], smoke), front[4 * i + c], a) + glow * warm[c]) * dark);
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
  const FULL_VS = `${HEAD}out vec2 vUV; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

  // 2D Side-by-side HDR compositor with 5-band Cauchy moonlight water dispersion + prismatic glowing DP seams
  const COMP_FS = `${HEAD}
${SPECTRAL_CORE_GLSL}
uniform sampler2D uCarved, uOrig, uData;
uniform vec2 uSize;
uniform vec4 uRectL, uRectR;
uniform vec3 uEdgeCol;
uniform float uMode, uPart, uGlow, uReach, uSweep, uTime, uDark, uCalm, uHasR;
in vec2 vUV;
out vec4 o;

vec3 magma(float t) {
  t = clamp(t, 0., 1.);
  vec3 c0 = vec3(.018, .024, .09), c1 = vec3(.14, .08, .36), c2 = vec3(.52, .16, .66), c3 = vec3(.95, .36, .44), c4 = vec3(1.05, .74, .28), c5 = vec3(1.25, 1.15, .88);
  if (t < .22) return mix(c0, c1, t / .22);
  if (t < .45) return mix(c1, c2, (t - .22) / .23);
  if (t < .68) return mix(c2, c3, (t - .45) / .23);
  if (t < .86) return mix(c3, c4, (t - .68) / .18);
  return mix(c4, c5, (t - .86) / .14);
}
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
    // 5-band Cauchy spectral moonlight micro-caustics across lake ripples
    vec3 xyz = vec3(0.0);
    float moonCol = exp(-abs(q.x / max(xMax, .01) - .37) * 7.8) * water;
    for (int i = 0; i < 5; i++) {
      float lam = stratifiedLambda(i, 5, 0.5);
      float nW = cauchyIOR(lam, CAUCHY_WATER);
      float shift = (nW - 1.333) * 18.0;
      float sp = pow(max(0., sin(q.x * 92. + uTime * 1.6 + shift) * sin(q.y * 210. - uTime * 3.1 - shift * 0.6)), 6.0);
      xyz += spectralWeightXYZ(lam, 5.0) * sp;
    }
    c += mix(vec3(1.0, .82, .56), xyzToLinearRGB(xyz) * 1.35, 0.55) * moonCol * 0.34;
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
  float lam = 450.0 + fract(uv.y * 1.8 - uTime * 0.25) * 185.0;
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
      col = magma(val);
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
  // Dichroic optical glass bevel rim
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

  /* ---- 3D Terrain Light-Front / Photon-Grid Jacobian Spectral Caustics (RGBA16F CIE XYZ) ---- */
  const TCAUSTIC_VS = `${HEAD}
${SPECTRAL_CORE_GLSL}
layout(location=0) in vec2 aUV;
uniform sampler2D uData;
uniform float uMode, uPart, uSweep, uBandIdx;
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

  float lam = stratifiedLambda(int(uBandIdx), 5, 0.5);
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

  // 3D Translucent Dispersive Amethyst-Obsidian Crystal Energy-Terrain Relief Shader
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
vec3 magma(float t) {
  t = clamp(t, 0., 1.);
  vec3 c0 = vec3(.02, .03, .11), c1 = vec3(.14, .09, .38), c2 = vec3(.54, .16, .68), c3 = vec3(.96, .36, .45), c4 = vec3(1.08, .75, .28), c5 = vec3(1.3, 1.18, .9);
  if (t < .22) return mix(c0, c1, t / .22);
  if (t < .45) return mix(c1, c2, (t - .22) / .23);
  if (t < .68) return mix(c2, c3, (t - .45) / .23);
  if (t < .86) return mix(c3, c4, (t - .68) / .18);
  return mix(c4, c5, (t - .86) / .14);
}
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

  // 5-band Cauchy translucent volcanic-amethyst crystal shading + Beer-Lambert elevation absorption
  vec3 base = magma(vH);
  vec3 sigma = tintToAbsorption(mix(base, vec3(0.62, 0.34, 0.85), 0.25), 1.65);
  vec3 accXYZ = vec3(0.0);
  const int NB = 5;
  for (int i = 0; i < NB; i++) {
    float lam = stratifiedLambda(i, NB, jitter);
    float nC = cauchyIOR(lam, CAUCHY_CRYSTAL);
    float F = fresnelDielectric(dot(V, N), 1.0, nC);
    vec3 R = reflect(I, N);
    vec3 T;
    vec3 refr = refractSnell(I, N, 1.0 / nC, T)
      ? crystalEnv(T) * beerLambert(sigma, 0.45 + vH * 1.10)
      : crystalEnv(R) * 0.65;
    vec3 cBand = crystalEnv(R) * F * 0.58 + (base * (.32 + .64 * nl) + refr * 0.26) * (1.0 - F);
    accXYZ += spectralWeightXYZ(lam, float(NB)) * cBand;
  }
  vec3 col = xyzToLinearRGB(accXYZ) + vec3(.24, .30, .44) * pow(nh, 52.) * .42;

  // Refracted light-front Jacobian spectral caustics focused inside the low-energy valleys!
  vec3 caust = xyzToLinearRGB(texture(uCaustic, vUV).rgb);
  col += caust * (1.05 - 0.65 * vH) * (uDark > .5 ? 0.36 : 0.20);

  // Iridescent contour lines every 0.1 elevation
  float cont = 1. - smoothstep(.02, .055, abs(fract(vH * 10.) - .5));
  col = mix(col, base * 1.32 + vec3(.10, .14, .22), cont * .18);

  // Glowing cyan-diamond minimum-energy seam river flowing down the canyon
  if (uGlow > .005 && vUV.y <= uReach) {
    vec4 d = texture(uData, vec2(vUV.x * uPart, vUV.y));
    float g = d.b * uGlow;
    float pulse = .88 + .18 * sin(vUV.y * 24. - uTime * 6.5);
    col += mix(vec3(.25, .95, 1.85), vec3(1.5, 1.9, 2.2), d.a) * g * 1.75 * pulse;
  }
  o = vec4(max(col, 0.), 1.);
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
  c = uDark > .5 ? aces(c * 1.05) : clamp(c / (1. + .2 * max(c - .88, 0.)), 0., 1.);
  o = vec4(srgb(c), 1.);
}`;

  /* ------------------------------------------------------------------ state */
  let canvas = null, gl = null, progs = null, fbos = null, vaos = null, bufs = null, tfParts = null;
  let origTex = null, carvedTex = null, dataTex = null;
  let w = 860, h = 340, dpr = 1, dark = true, calm = false, visible = true, drawn = false, hdr = false;
  let edgeCol = [0.04, 0.06, 0.10];

  const pix = new Uint8ClampedArray(4 * W * H), allInt = new Int32Array(pix.buffer), who = new Uint8Array(W * H);
  const orders = [0, 1, 2].map(() => ({ when: new Uint16Array(W * H).fill(MOST), sum: [], ready: 0, begun: false, done: false }));
  const carvedBytes = new Uint8Array(4 * W * H), carvedInt = new Int32Array(carvedBytes.buffer);
  const dataBytes = new Uint8Array(4 * W * H), sourceIdx = new Int32Array(W * H);
  const costBuf = new Int32Array(W * H), sumBuf = new Int32Array((W + 2) * H), nextSeams = new Int16Array(NEXT * H);
  let painted = false, job = null, lastUploadedKey = "";

  let mode = 0, gone = 0, terrain3D = false, phone = false, seamsCount = 1;
  const now = { k: 0, glow: 0, reach: 1, sweep: 1 };
  const ways = new Map();
  let cam = { yaw: -0.26, pitch: 0.68, dist: 5.8 }, goal = { yaw: -0.26, pitch: 0.68, dist: 5.8 };
  let raf = 0, lastT = 0, timeSec = 0, frameId = 0, histIdx = 0, histValid = false;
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
  function makeTex(tw, th, intFmt, fmt, type, filter, data = null) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, intFmt, tw, th, 0, fmt, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function makeTargets(tw, th) {
    if (fbos) for (const f of fbos.all) { if (f.tex) gl.deleteTexture(f.tex); if (f.depth) gl.deleteRenderbuffer(f.depth); if (f.fbo) gl.deleteFramebuffer(f.fbo); }
    const intFmt = hdr ? gl.RGBA16F : gl.RGBA8, type = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const mk = (rw, rh, dep) => {
      const tex = makeTex(Math.max(1, rw), Math.max(1, rh), intFmt, gl.RGBA, type, gl.LINEAR);
      const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      let depth = null;
      if (dep) { depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, Math.max(1, rw), Math.max(1, rh)); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); }
      return { fbo, tex, depth, w: Math.max(1, rw), h: Math.max(1, rh) };
    };
    const main = mk(tw, th, true);
    const hist = [mk(tw, th, false), mk(tw, th, false)];
    const caustic = mk(256, 160, false);
    const bloom = [mk(tw >> 1, th >> 1, false), mk(tw >> 2, th >> 2, false), mk(tw >> 3, th >> 3, false)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    fbos = { main, hist, caustic, bloom, all: [main, ...hist, caustic, ...bloom] };
    histValid = false;
  }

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

  function setupGL() {
    gl = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("no WebGL 2 in seam worker");
    hdr = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    if (hdr) {
      const pt = makeTex(4, 4, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR), pf = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, pf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pt, 0);
      hdr = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(pf); gl.deleteTexture(pt);
    }
    progs = {
      comp: compile(FULL_VS, COMP_FS),
      tcaustic: compile(TCAUSTIC_VS, TCAUSTIC_FS),
      terrain: compile(TERRAIN_VS, TERRAIN_FS),
      temporal: compile(FULL_VS, TEMPORAL_CLIP_FS),
      down: compile(FULL_VS, DOWN_FS),
      up: compile(FULL_VS, UP_FS),
      out: compile(FULL_VS, OUT_FS),
    };
    const grid = buildTerrainGrid(160, 90);
    const cgrid = buildTerrainGrid(64, 40);
    const mk = (d, t = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, gl.STATIC_DRAW); return b; };
    bufs = {
      tV: mk(grid.vtx), tI: mk(grid.idx, gl.ELEMENT_ARRAY_BUFFER), tCount: grid.idx.length,
      cV: mk(cgrid.vtx), cI: mk(cgrid.idx, gl.ELEMENT_ARRAY_BUFFER), cCount: cgrid.idx.length,
    };
    vaos = { full: gl.createVertexArray(), terrain: gl.createVertexArray(), tcaustic: gl.createVertexArray() };
    gl.bindVertexArray(vaos.terrain);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.tV); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.tI);

    gl.bindVertexArray(vaos.tcaustic);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.cV); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.cI);
    gl.bindVertexArray(null);

    origTex = makeTex(W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    carvedTex = makeTex(W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    dataTex = makeTex(W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    if (tfParts) tfParts.dispose();
    tfParts = createTFParticles(gl, 640, [-2.7, 0.15, -1.6], [2.7, 1.9, 1.6]);
    resize();
  }
  function resize() {
    if (!gl || !canvas) return;
    const tw = Math.max(2, Math.round(w * dpr)), th = Math.max(2, Math.round(h * dpr));
    if (canvas.width !== tw || canvas.height !== th) { canvas.width = tw; canvas.height = th; makeTargets(tw, th); }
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
        gl.bindTexture(gl.TEXTURE_2D, origTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pix);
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
    const ord = orders[gone];
    const k = Math.min(Math.round(now.k), ord.ready);
    const key = `${gone}|${k}|${seamsCount}|${mode > 0 ? 1 : 0}|${Math.min(ord.ready, k + NEXT)}`;
    if (key === lastUploadedKey) return;
    lastUploadedKey = key;

    const cw = W - k, last = Math.min(k + NEXT, ord.ready), { when } = ord;
    nextSeams.fill(-1);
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
    gl.bindTexture(gl.TEXTURE_2D, carvedTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, carvedBytes);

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
    gl.bindTexture(gl.TEXTURE_2D, dataTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, dataBytes);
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
    const fullW = Math.min(0.68, (maxPanelH * (h / Math.max(1, w))) * (16 / 9));
    const pw = fullW * part;
    const totalW = 2 * pw + gap;
    const x0 = totalW < 1 - 2 * padX ? (1 - totalW) * 0.5 : padX;
    const x1 = x0 + pw + gap;
    return { L: [x0, padY, pw, maxPanelH], R: [x1, padY, pw, maxPanelH], hasR: x1 < 0.99 ? 1 : 0 };
  }

  function renderFrame(dt, moving) {
    if (!gl || !fbos || !painted) return;
    const t0 = performance.now();
    let draws = 0;
    frameId++;
    const ord = orders[gone], k = Math.min(Math.round(now.k), ord.ready), part = (W - k) / W;

    let finalTex = fbos.main.tex;
    if (terrain3D && mode > 0) {
      // Step Transform-Feedback canyon embers
      if (tfParts && !calm) {
        const sx0 = nextSeams[NEXT * 180] >= 0 ? (nextSeams[NEXT * 180] / Math.max(1, W - k) - 0.5) * 5.4 * part : 0;
        tfParts.step(dt, timeSec, [[sx0, 0.65, 0.0, 1.25], [sx0, 0.55, -0.8, 0.85]], { speed: 0.72, spread: 1.8, height: 1.5 });
        draws++;
      }

      // Pass 1: 5-Band Light-Front Jacobian Spectral Caustics through Energy-Terrain relief (additive CIE XYZ)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.caustic.fbo);
      gl.viewport(0, 0, fbos.caustic.w, fbos.caustic.h);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(progs.tcaustic.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dataTex); gl.uniform1i(progs.tcaustic.u.uData, 0);
      gl.uniform1f(progs.tcaustic.u.uMode, mode);
      gl.uniform1f(progs.tcaustic.u.uPart, part);
      gl.uniform1f(progs.tcaustic.u.uSweep, now.sweep);
      gl.bindVertexArray(vaos.tcaustic);
      for (let b = 0; b < 5; b++) {
        gl.uniform1f(progs.tcaustic.u.uBandIdx, b);
        gl.drawElements(gl.TRIANGLES, bufs.cCount, gl.UNSIGNED_INT, 0);
        draws++;
      }
      gl.disable(gl.BLEND);

      // Pass 2: 3D Translucent Dispersive Crystal Energy-Terrain Relief
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.main.fbo);
      gl.viewport(0, 0, fbos.main.w, fbos.main.h);
      gl.clearColor(edgeCol[0], edgeCol[1], edgeCol[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      const eye = [cam.dist * sy * cp, cam.dist * sp, cam.dist * cy * cp];
      const camBasis = lookAt(eye, [0, 0.35, 0], [0, 1, 0]);
      const vp = matMul(perspective(34 * PI / 180, w / Math.max(1, h), 0.2, 40), camBasis.m);
      gl.useProgram(progs.terrain.p);
      gl.uniformMatrix4fv(progs.terrain.u.uVP, false, vp);
      gl.uniform3fv(progs.terrain.u.uEye, eye);
      gl.uniform3fv(progs.terrain.u.uEdgeCol, edgeCol);
      gl.uniform1f(progs.terrain.u.uMode, mode);
      gl.uniform1f(progs.terrain.u.uPart, part);
      gl.uniform1f(progs.terrain.u.uSweep, now.sweep);
      gl.uniform1f(progs.terrain.u.uGlow, now.glow);
      gl.uniform1f(progs.terrain.u.uReach, now.reach);
      gl.uniform1f(progs.terrain.u.uTime, timeSec);
      gl.uniform1f(progs.terrain.u.uDark, dark ? 1 : 0);
      gl.uniform1f(progs.terrain.u.uFrame, frameId);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dataTex); gl.uniform1i(progs.terrain.u.uData, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, carvedTex); gl.uniform1i(progs.terrain.u.uCarved, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fbos.caustic.tex); gl.uniform1i(progs.terrain.u.uCaustic, 2);
      gl.bindVertexArray(vaos.terrain);
      gl.drawElements(gl.TRIANGLES, bufs.tCount, gl.UNSIGNED_INT, 0);
      draws++;

      if (tfParts) {
        gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        tfParts.draw(vp, camBasis.right, camBasis.up, timeSec, dark, [0.28, 0.92, 1.0], [0.95, 0.52, 0.88], 0.042);
        draws++;
        gl.depthMask(true); gl.disable(gl.BLEND);
      }
      gl.disable(gl.DEPTH_TEST);

      // Pass 3: 3x3 YCoCg Temporal Variance Clipping
      const dstHist = fbos.hist[histIdx], srcHist = fbos.hist[1 - histIdx];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dstHist.fbo);
      gl.viewport(0, 0, dstHist.w, dstHist.h);
      gl.useProgram(progs.temporal.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbos.main.tex); gl.uniform1i(progs.temporal.u.uCurr, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, srcHist.tex); gl.uniform1i(progs.temporal.u.uHist, 1);
      gl.uniform2f(progs.temporal.u.uTexel, 1 / fbos.main.w, 1 / fbos.main.h);
      gl.uniform2f(progs.temporal.u.uMaxUV, 1, 1);
      gl.uniform1f(progs.temporal.u.uBlend, (!histValid || calm) ? 1.0 : (moving ? 0.65 : 0.25));
      gl.uniform1f(progs.temporal.u.uGamma, 1.15);
      gl.bindVertexArray(vaos.full);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      draws++;
      histValid = true;
      histIdx = 1 - histIdx;
      finalTex = dstHist.tex;
    } else {
      histValid = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbos.main.fbo);
      gl.viewport(0, 0, fbos.main.w, fbos.main.h);
      gl.clearColor(edgeCol[0], edgeCol[1], edgeCol[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const rects = panelRects();
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.useProgram(progs.comp.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, carvedTex); gl.uniform1i(progs.comp.u.uCarved, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, origTex); gl.uniform1i(progs.comp.u.uOrig, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, dataTex); gl.uniform1i(progs.comp.u.uData, 2);
      gl.uniform2f(progs.comp.u.uSize, fbos.main.w, fbos.main.h);
      gl.uniform4fv(progs.comp.u.uRectL, rects.L);
      gl.uniform4fv(progs.comp.u.uRectR, rects.R);
      gl.uniform3fv(progs.comp.u.uEdgeCol, edgeCol);
      gl.uniform1f(progs.comp.u.uMode, mode);
      gl.uniform1f(progs.comp.u.uPart, part);
      gl.uniform1f(progs.comp.u.uGlow, now.glow);
      gl.uniform1f(progs.comp.u.uReach, now.reach);
      gl.uniform1f(progs.comp.u.uSweep, now.sweep);
      gl.uniform1f(progs.comp.u.uTime, timeSec);
      gl.uniform1f(progs.comp.u.uDark, dark ? 1 : 0);
      gl.uniform1f(progs.comp.u.uCalm, calm ? 1 : 0);
      gl.uniform1f(progs.comp.u.uHasR, rects.hasR);
      gl.bindVertexArray(vaos.full);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      draws++;
    }

    // Kawase bloom
    gl.bindVertexArray(vaos.full);
    const bloomK = hdr ? (dark ? 0.36 : 0.22) : 0;
    if (bloomK > 0) {
      let srcTex = finalTex, srcW = fbos.main.w, srcH = fbos.main.h;
      gl.useProgram(progs.down.p);
      for (let i = 0; i < fbos.bloom.length; i++) {
        const dst = fbos.bloom[i];
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, dst.w, dst.h);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.uniform1i(progs.down.u.uTex, 0);
        gl.uniform2f(progs.down.u.uTexel, 1 / srcW, 1 / srcH);
        gl.uniform1f(progs.down.u.uThresh, i === 0 ? 0.88 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        draws++;
        srcTex = dst.tex; srcW = dst.w; srcH = dst.h;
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

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(progs.out.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, finalTex); gl.uniform1i(progs.out.u.uTex, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fbos.bloom[0].tex); gl.uniform1i(progs.out.u.uBloom, 1);
    gl.uniform1f(progs.out.u.uBloomK, bloomK);
    gl.uniform1f(progs.out.u.uDark, dark ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;

    const ts = performance.now();
    if (stats.lastTs) { stats.gaps.push(ts - stats.lastTs); if (stats.gaps.length > 180) stats.gaps.shift(); }
    stats.lastTs = ts;
    stats.cpu.push(ts - t0);
    if (stats.cpu.length > 180) stats.cpu.shift();
    stats.frames++; stats.drawCalls = draws;
    if (!drawn) { drawn = true; self.postMessage({ type: "drawn" }); }
  }

  function toVal(name, val, dur, soft = true) {
    if (dur > 0 && !calm) ways.set(name, { from: now[name], goal: val, start: performance.now(), dur: dur * 1000, soft });
    else { ways.delete(name); now[name] = val; }
  }

  function tick(ts) {
    raf = 0;
    if (!visible || !gl || gl.isContextLost()) return;
    const dt = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0.016;
    lastT = ts; timeSec += dt;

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
    renderFrame(dt, moving);
    if (moving || !calm) raf = requestAnimationFrame(tick);
  }
  function wake() { if (!raf && visible && gl && !gl.isContextLost()) { lastT = 0; raf = requestAnimationFrame(tick); } }

  self.onmessage = ({ data: m }) => {
    try {
      if (m.type === "init") {
        canvas = m.canvas;
        canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
        canvas.addEventListener("webglcontextrestored", () => { setupGL(); lastUploadedKey = ""; if (painted) { gl.bindTexture(gl.TEXTURE_2D, origTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pix); } wake(); });
        setupGL();
        ensureOrder(0);
        wake();
      } else if (m.type === "size") {
        w = Math.max(1, m.w); h = Math.max(1, m.h); dpr = Math.min(2, m.dpr || 1); phone = !!m.phone;
        resize(); wake();
      } else if (m.type === "tint") {
        dark = !!m.dark; histValid = false; if (m.edge) edgeCol = m.edge; wake();
      } else if (m.type === "calm") {
        calm = !!m.on; wake();
      } else if (m.type === "visible") {
        visible = !!m.on;
        if (visible) wake(); else { cancelAnimationFrame(raf); raf = 0; stats.lastTs = 0; }
      } else if (m.type === "state") {
        if (m.mode != null) mode = m.mode;
        if (m.gone != null) {
          const g = Number(m.gone);
          if (Number.isInteger(g) && g >= 0 && g < orders.length) { gone = g; ensureOrder(gone); }
        }
        if (m.terrain3D != null) { terrain3D = !!m.terrain3D; histValid = false; }
        if (m.seams != null) seamsCount = m.seams;
        if (m.k != null) toVal("k", m.k, m.instant ? 0 : (m.time || 0), !m.even);
        if (m.reach != null) { now.reach = m.instant || calm ? 1 : 0; if (now.reach < 1) toVal("reach", 1, m.reach); } else if (m.resetReach) { ways.delete("reach"); now.reach = 1; }
        if (m.sweep != null) { now.sweep = m.instant || calm ? 1 : 0; if (now.sweep < 1) toVal("sweep", 1, m.sweep); } else if (m.resetSweep) { ways.delete("sweep"); now.sweep = 1; }
        if (m.glow != null) toVal("glow", m.glow, m.instant ? 0 : (m.glowTime ?? 0.35));
        wake();
      } else if (m.type === "turn") {
        goal.yaw = clamp(goal.yaw + m.by[0], -1.2, 1.2);
        goal.pitch = clamp(goal.pitch + m.by[1], 0.32, 1.38);
        wake();
      } else if (m.type === "home") {
        goal = { yaw: -0.26, pitch: 0.68, dist: 5.8 }; wake();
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
