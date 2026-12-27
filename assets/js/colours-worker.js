/* K-means with the colours of an image that's divided between four GPUs. The figure k-means-on-gpus (viz-devices.js) starts this worker.
   It paints an image, runs the algorithm of the chapter on it, and draws everything except the texts, so the page has nothing to
   calculate.

   The numbers are exact. Every pixel takes the nearest colour of the palette (with the smallest square of the distance, and the first one
   if two are equal). Each GPU adds up red, green and blue of its own pixels for each colour, and counts them. The new colour is
   (sum + n / 2) / n in integers, and a colour without pixels stays as it is.

   There is one clock for everything, P. A round has three parts, and P grows by one in each of them: the pixels choose their colours and
   go into the tables, the all-reduce, the new palette. The picture only depends on P, so the film can go to any place at once.

   The page sends the sizes, the colours of the theme, the image with the number of colours, and the value that P should have next. The
   worker answers when the results are ready. If a browser can't do this (no WebGL 2, or no canvas in a worker), the same functions run in
   the page and draw with a 2D canvas. */
(() => {
  "use strict";
  const { floor, round, sqrt, exp, abs, sin, cos, min, max, imul, PI } = Math;
  const W = 400, H = 300, GPUS = 4, N = W * H, ROWS = H / GPUS, PART = N / GPUS, ROUNDS = 10, MOST = 64;       // MOST: the largest palette
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), mix = (a, b, q) => a + (b - a) * q, soft = (x) => { const q = clamp(x, 0, 1); return q * q * (3 - 2 * q); }, step = (a, b, x) => soft((x - a) / (b - a));
  const blend = (a, b, q) => [mix(a[0], b[0], q), mix(a[1], b[1], q), mix(a[2], b[2], q)], times = (a, q) => [a[0] * q, a[1] * q, a[2] * q], plus = (a, b, q = 1) => [a[0] + b[0] * q, a[1] + b[1] * q, a[2] + b[2] * q];
  function rng(seed) {   // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = imul(a ^ (a >>> 15), a | 1); t = (t + imul(t ^ (t >>> 7), t | 61)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /* ================================================================ two images, painted with formulas */
  const lattice = (x, y) => { let q = imul(x, 374761393) + imul(y, 668265263); q = imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296; };
  function noise(x, y) { const i = floor(x), j = floor(y), u = soft(x - i), v = soft(y - j); return mix(mix(lattice(i, j), lattice(i + 1, j), u), mix(lattice(i, j + 1), lattice(i + 1, j + 1), u), v); }
  function clouds(x, y, n = 5) { let s = 0, a = 0.5, all = 0; for (let k = 0; k < n; k++) { s += a * noise(x, y); all += a; x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; a *= 0.5; } return s / all; }
  const far = (a, b) => sqrt(a * a + b * b);
  const along = (stops, t) => { let k = 0; while (k < stops.length - 2 && t > stops[k + 1][0]) k++; const [a, b] = [stops[k], stops[k + 1]]; return blend(a[1], b[1], soft((t - a[0]) / (b[0] - a[0]))); };

  // A bay in the evening: sky, clouds, two rows of hills, the sea with the light of the sun, and some pines.
  const SKY = [[0, [12, 34, 92]], [0.3, [22, 88, 158]], [0.54, [54, 160, 190]], [0.74, [162, 212, 170]], [0.88, [255, 218, 92]], [1, [255, 176, 48]]], CLOUD = [[0, [24, 74, 130]], [0.5, [96, 184, 204]], [0.78, [206, 226, 160]], [1, [255, 214, 90]]], SEA = 0.6, SUN = [0.655, 0.525];
  const PINES = [[0.035, 0.3, 0.05], [0.105, 0.42, 0.042], [0.165, 0.36, 0.045], [0.225, 0.52, 0.034], [0.905, 0.44, 0.042], [0.965, 0.33, 0.05]];
  function heaven(x, y, sun) {
    const t = y / SEA, d = far((x - SUN[0]) * (W / H), y - SUN[1]), near = exp(-d * 5.5);
    let c = plus(along(SKY, t), [255, 190, 70], 0.42 * near);
    const n = clouds(x * 3 + 1.2 * clouds(x * 2, y * 5, 3), y * 10 + 3, 5), m = step(0.5, 0.72, n) * step(0.02, 0.24, t) * (1 - step(0.86, 1, t));
    c = blend(c, along(CLOUD, clamp(1.7 * near + 0.55 * step(0.72, 0.56, n) + 0.25 * t, 0, 1)), 0.82 * m);
    return sun ? blend(c, [255, 250, 224], step(0.047, 0.04, d)) : c;
  }
  function bay(x, y) {
    let c;
    if (y < SEA) {
      c = heaven(x, y, true);
      const hills = SEA - 0.035 - 0.12 * clouds(x * 2.6 + 4, 1.5, 4) * step(0.62, 0.0, abs(x - 0.18)) - 0.1 * clouds(x * 3 + 9, 7.5, 4) * step(0.3, 0.02, abs(x - 0.98));
      if (y > hills) c = blend([30, 104, 156], [126, 206, 196], step(0.05, 0.6, x) * 0.7);
      const close = SEA + 0.02 - 0.17 * clouds(x * 3.4 + 21, 3.5, 5) * step(0.44, 0.02, x) - 0.13 * clouds(x * 4 + 2, 9.5, 4) * step(0.82, 1.0, x);
      if (y > close) c = blend([16, 56, 96], [34, 100, 138], step(0, 0.09, y - close) * 0.6);
    } else {
      const s = (y - SEA) / (1 - SEA), wave = noise(x * 16 + 3, y * 150) - 0.5, up = SEA * (1 - 0.86 * s) + 0.05 * wave * s, side = x + 0.02 * wave;
      c = plus(times(heaven(side, clamp(up, 0, SEA - 0.001), false), 0.96 - 0.46 * s), [0, 8, 24]);
      c = plus(c, [255, 206, 110], 0.16 * (noise(x * 30, y * 210) - 0.5) * (1 - 0.5 * s));
      const path = exp(-(((x - SUN[0]) / (0.022 + 0.11 * s)) ** 2));
      c = blend(c, [255, 220, 124], path * step(0.34, 0.62, noise(x * 22 + 7, y * 130)) * (0.95 - 0.35 * s));
    }
    // the shore, and the pines on it
    const shore = 0.9 - 0.12 * step(0.42, 0.0, x) - 0.1 * step(0.8, 1.0, x) + 0.03 * clouds(x * 14, 2.2, 3);
    let dark = y > shore;
    for (const [px, top, wide] of PINES) { const u = (y - top) / (shore + 0.02 - top); if (u > 0 && u < 1.05) { const w = wide * u * (0.62 + 0.38 * (((u * 8.5) % 1) + 0.25 * noise(px * 90, y * 70))); if (abs(x - px) < w * (0.86 + 0.3 * noise(x * 120, y * 90)) || abs(x - px) < 0.0022) dark = true; } }
    return dark ? blend([8, 20, 38], [18, 44, 66], 0.7 * clouds(x * 30, y * 40, 3) * step(shore + 0.12, shore, y)) : c;
  }

  // A still life: fruit on a painted table, with one lamp at the top left.
  const LAMP = [-0.4954, -0.6143, 0.6143];
  const FRUIT = [
    // x, y, half width, half height, the colour, a second colour, the kind, the colour of the side without light (or it only gets darker)
    [0.335, 0.6, 0.205, 0.137, [44, 92, 142], [120, 168, 200], "bowl"],
    [0.198, 0.48, 0.09, 0, [244, 126, 22], [255, 178, 58], "orange", [208, 70, 22]],
    [0.347, 0.428, 0.097, 0, [206, 30, 42], [250, 178, 66], "apple", [140, 16, 28]],
    [0.485, 0.495, 0.083, 0, [244, 130, 24], [255, 184, 62], "orange", [208, 70, 22]],
    [0.665, 0.715, 0.092, 0, [112, 172, 44], [214, 218, 92], "apple", [30, 98, 62]],
    [0.835, 0.765, 0.113, 0.098, [246, 206, 48], [255, 236, 130], "lemon", [226, 146, 20]],
    ...[[0.4, 0.846], [0.45, 0.86], [0.5, 0.85], [0.421, 0.895], [0.472, 0.907], [0.522, 0.893], [0.446, 0.944], [0.496, 0.949], [0.37, 0.882]].map(([x, y], i) => [x, y, 0.03, 0, i % 3 ? [26, 62, 138] : [34, 78, 160], [118, 168, 232], "berry"]),
  ].map((f) => [f[0], f[1], f[2], f[3] || (f[2] * W) / H, ...f.slice(4)]);
  function table(x, y) {
    let c;
    if (y < 0.56) { const l = exp(-(((x - 0.24) / 0.62) ** 2) - ((y - 0.12) / 0.55) ** 2); c = blend([38, 88, 106], [98, 166, 172], l); c = plus(c, [22, 32, 32], clouds(x * 7, y * 7, 4) - 0.5); }
    else { const v = (y - 0.56) / 0.44, plank = floor((x - 0.5) * (2.4 - 0.7 * v) * 1.6 + 20), grain = clouds((x - 0.5) * (2.4 - 0.7 * v) * 26 + plank * 9, y * 3.2 + plank * 5, 4); c = blend([42, 66, 98], [84, 114, 150], grain * 0.9 + 0.1 * lattice(plank, 3)); c = times(c, 0.62 + 0.5 * exp(-(((x - 0.36) / 0.6) ** 2)) + 0.1 * v); if (y < 0.572) c = times(c, 0.72); }
    // the shadows, which fall to the right
    let shade = 1;
    for (const [fx, fy, a, b, , , kind] of FRUIT) if (kind !== "orange" && !(kind === "apple" && fy < 0.6)) { const d = far((x - fx - 0.42 * a) / (1.25 * a), (y - fy - 0.86 * b) / (0.42 * b)); shade *= 1 - 0.55 * step(1.25, 0.35, d); }
    if (y > 0.5) c = times(c, shade);
    for (const [fx, fy, a, b, one, two, kind, dusk] of FRUIT) {
      let u = (x - fx) / a, v = (y - fy) / b;
      if (kind === "bowl" && v < 0) continue;
      if (kind === "lemon") { const q = 0.35; [u, v] = [u * cos(q) + v * sin(q), v * cos(q) - u * sin(q)]; u /= 1 + 0.16 * step(0.75, 1, abs(u)); }
      const r = far(u, v);
      if (r > 1) continue;
      const z = sqrt(1 - r * r), n = [u, v, z], bump = kind === "orange" || kind === "lemon" ? 0.5 * (noise(x * 230, y * 150) - 0.5) : 0, light = clamp(n[0] * LAMP[0] + n[1] * LAMP[1] + n[2] * LAMP[2] + 0.24 * bump, 0, 1);
      const skin = kind === "apple" ? step(0.42, 0.8, clouds(u * 2.4 + fx * 40, v * 1.2 + 3, 4) + 0.24 * v * (fy > 0.6 ? 1 : 0.7)) : kind === "bowl" ? step(0.12, 0.05, abs(v - 0.3)) * 0.9 : 0.4 * light;
      const shine = clamp((n[0] * LAMP[0] + n[1] * LAMP[1] + n[2] * (LAMP[2] + 1)) / 1.7968, 0, 1);
      c = blend(one, two, skin); c = dusk ? blend(dusk, c, clamp(1.3 * light, 0, 1)) : times(c, 0.2 + 0.98 * light);
      c = plus(c, [48, 76, 112], 0.32 * clamp(v, 0, 1) * (1 - z));                       // light from the table
      c = plus(c, [255, 250, 236], (kind === "bowl" || kind === "apple" ? 0.8 : kind === "berry" ? 0.6 : 0.3) * shine ** (kind === "orange" || kind === "lemon" ? 26 : 70));
      if (kind === "apple" && far(u, (v + 0.86) * 2.6) < 0.32) c = times(c, 0.62);
    }
    for (const [fx, fy, a, b, , , kind] of FRUIT) if (kind === "apple") { const v = (y - fy) / b, u = (x - fx) / a; if (v > -1.28 && v < -0.8 && abs(u - 0.3 * (v + 0.8) ** 2 * 3) < 0.045) c = [24, 62, 40]; }
    if (abs(y - 0.6) < 0.008 && abs(x - 0.335) < 0.19) c = blend(c, [170, 206, 226], 0.7);
    return c;
  }
  const IMAGES = [bay, table];
  // Paints the rows from y1 to y2. The numbers are red, green and blue of all pixels, one row after the other.
  function paint(which, out, y1, y2) {
    const f = IMAGES[which], rand = rng(97 * (which + 1) + y1);
    for (let y = y1, o = 3 * W * y1; y < y2; y++) for (let x = 0; x < W; x++) { const c = f((x + 0.5) / W, (y + 0.5) / H), d = 3 * (rand() - 0.5); for (let k = 0; k < 3; k++) out[o++] = clamp(round(c[k] + d), 0, 255); }
  }

  /* ================================================================ k-means
     Many pixels have the same colour. So each GPU makes a list of its different colours with their numbers, and the result is the same. */
  function prepare(pixels) {
    const place = new Uint32Array(N), parts = [];
    for (let g = 0; g < GPUS; g++) {
      const seen = new Map(), r = [], gr = [], b = [], n = [];
      for (let i = g * PART; i < (g + 1) * PART; i++) {
        const key = (pixels[3 * i] << 16) | (pixels[3 * i + 1] << 8) | pixels[3 * i + 2];
        let k = seen.get(key);
        if (k === undefined) { seen.set(key, (k = r.length)); r.push(pixels[3 * i]); gr.push(pixels[3 * i + 1]); b.push(pixels[3 * i + 2]); n.push(0); }
        n[k]++; place[i] = k;
      }
      parts.push({ r: Uint8Array.from(r), g: Uint8Array.from(gr), b: Uint8Array.from(b), n: Uint32Array.from(n) });
    }
    return { pixels, place, parts };
  }
  function solve(image, k, seed) {
    const rand = rng(1000 * k + 31 * seed + 14), { pixels, place, parts } = image, rounds = [];
    // The first palette: the colours of some pixels, all different, from dark to bright.
    const chosen = [], used = new Set(), light = (i) => 0.3 * pixels[3 * i] + 0.59 * pixels[3 * i + 1] + 0.11 * pixels[3 * i + 2];
    while (chosen.length < k) { const i = floor(rand() * N), key = (pixels[3 * i] << 16) | (pixels[3 * i + 1] << 8) | pixels[3 * i + 2]; if (!used.has(key)) { used.add(key); chosen.push(i); } }
    chosen.sort((a, b) => light(a) - light(b));
    let palette = new Uint8Array(3 * k);
    chosen.forEach((i, j) => palette.set(pixels.subarray(3 * i, 3 * i + 3), 3 * j));
    for (let q = 0; q < ROUNDS; q++) {
      const label = new Uint8Array(N), sums = [], old = palette;
      let off = 0;
      parts.forEach((p, g) => {
        const s = new Float64Array(4 * k), near = new Uint8Array(p.n.length);
        for (let c = 0; c < p.n.length; c++) {
          let best = Infinity, j = 0;
          for (let m = 0; m < k; m++) { const a = p.r[c] - old[3 * m], b = p.g[c] - old[3 * m + 1], d = p.b[c] - old[3 * m + 2], e = a * a + b * b + d * d; if (e < best) { best = e; j = m; } }
          near[c] = j; off += best * p.n[c];
          s[4 * j] += p.r[c] * p.n[c]; s[4 * j + 1] += p.g[c] * p.n[c]; s[4 * j + 2] += p.b[c] * p.n[c]; s[4 * j + 3] += p.n[c];
        }
        for (let i = g * PART; i < (g + 1) * PART; i++) label[i] = near[place[i]];
        sums.push(s);
      });
      const all = sums[0].map((_, i) => sums.reduce((a, s) => a + s[i], 0));
      palette = old.slice();
      for (let j = 0; j < k; j++) { const n = all[4 * j + 3]; if (n) for (let c = 0; c < 3; c++) palette[3 * j + c] = floor((all[4 * j + c] + floor(n / 2)) / n); }
      rounds.push({ from: old, to: palette, label, sums, all, off: off / N });
    }
    return { k, chosen, rounds };
  }
  // The table of each GPU after the first x columns of its pixels, for all x: [x][g][j][red, green, blue, number].
  function columns(run, r) {
    const { k } = run, { label } = run.rounds[r], { pixels } = run.image, wide = 16 * k, t = new Float32Array((W + 1) * wide);
    for (let i = 0; i < N; i++) { const o = ((i % W) + 1) * wide + 4 * k * floor(i / PART) + 4 * label[i]; t[o] += pixels[3 * i]; t[o + 1] += pixels[3 * i + 1]; t[o + 2] += pixels[3 * i + 2]; t[o + 3]++; }
    for (let i = wide; i < t.length; i++) t[i] += t[i - wide];
    return t;
  }
  /* ================================================================ the clock
     P = 3 * round + part. Without a slower or faster place in between, the three parts would look equally important. */
  const WEIGHT = [1, 0.92, 0.6];
  function between(a, b, f) {
    if (b <= a) return mix(a, b, soft(f));
    let all = 0, left;
    for (let i = floor(a); i < b; i++) all += WEIGHT[i % 3] * (min(b, i + 1) - max(a, i));
    left = f * all;
    for (let i = floor(a); i < b; i++) { const from = max(a, i), to = min(b, i + 1), w = WEIGHT[i % 3] * (to - from); if (left <= w) return from + ((to - from) * left) / w; left -= w; }
    return b;
  }
  // What one sees at the time P. `before` and `after` say which colour of which palette the pixels have on both sides of the line that goes over the image.
  function moment(run, P) {
    const r = clamp(Math.ceil(P / 3) - 1, 0, ROUNDS - 1), p = clamp(P - 3 * r, 0, 3), q = run.rounds[r], u = clamp(p, 0, 1), neu = soft(p - 2), palette = new Float32Array(3 * MOST), old = new Float32Array(3 * MOST);
    for (let i = 0; i < 3 * run.k; i++) { old[i] = q.from[i] / 255; palette[i] = mix(q.from[i], q.to[i], neu) / 255; }
    if (run.at !== r) { run.at = r; run.columns = columns(run, r); }
    return { r, scan: mix(u, soft(u), 0.5), together: clamp(p - 1, 0, 1), neu, before: r ? run.rounds[r - 1].label : null, after: q.label, old, palette };
  }

  /* ================================================================ the cube of all colours
     Red goes to the right, green goes up, blue goes to the back, and then everything is turned. */
  const DEPTH = 2.7, AXES = [[0.95, 0.3, 0.28], [0.18, 0.76, 0.42], [0.2, 0.55, 0.98]];
  const turned = (yaw, pitch) => { const a = cos(yaw), b = sin(yaw), c = cos(pitch), d = sin(pitch); return [a, 0, b, d * b, c, -d * a, -c * b, d, c * a]; };
  function spot(t, [cx, cy, size], r, g, b) {
    r -= 0.5; g -= 0.5; b = 0.5 - b;
    const x = t[0] * r + t[1] * g + t[2] * b, y = t[3] * r + t[4] * g + t[5] * b, z = t[6] * r + t[7] * g + t[8] * b, s = DEPTH / (DEPTH - z);
    return [cx + size * x * s, cy - size * y * s, z, s];
  }
  // A colour that would vanish on the ground of the page becomes a bit lighter or darker.
  function lift(c, dark) {
    const l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
    return dark ? blend(c, [0.4, 0.44, 0.6], 0.55 * (1 - step(0.02, 0.34, l))) : blend(c, times(c, 0.72), step(0.7, 1, l));
  }

  /* ================================================================ everything except the image and the points, as a list
     A thing has a box (x, y, w, h), its kind, a radius, the width of a line, and two colours with their opacity:
     0 a filled box, 1 the frame of a box, 2 a line from (x, y) to (w, h) with two colours, 3 a ball at (x, y) with the radius w, 4 a soft light, 5 a ring. */
  const SIZE = 16, THINGS = 5200;
  const rows = (view, k) => { const h = view.card[1] - 2 * view.pad[1], d = min(h / k, view.row); return { d, y: view.pad[1] + (h - d * k) / 2, bar: d > 3 ? 0.7 * d : 0.92 * d }; };
  function things(s) {
    const { view, tint, run, F } = s, { hues, line, card, strong } = tint, [ix, iy, iw, ih, gap] = view.image, [cw, ch] = view.card, [px] = view.pad, WHITE = [1, 1, 1];
    let n = 0;
    const put = (kind, x, y, w, h, r, thick, a, ao, b = a, bo = ao) => {
      if (n >= THINGS || (ao <= 0.003 && bo <= 0.003)) return;
      const i = SIZE * n++;
      F[i] = x; F[i + 1] = y; F[i + 2] = w; F[i + 3] = h; F[i + 4] = kind; F[i + 5] = r; F[i + 6] = thick; F[i + 7] = 0; F[i + 8] = a[0]; F[i + 9] = a[1]; F[i + 10] = a[2]; F[i + 11] = ao; F[i + 12] = b[0]; F[i + 13] = b[1]; F[i + 14] = b[2]; F[i + 15] = bo;
    };
    for (let g = 0; g < GPUS; g++) {
      const [x, y] = view.cards[g];
      put(1, ix - 3, iy + g * (ih + gap) - 3, iw + 6, ih + 6, 8, 2, hues[g], 1);
      put(0, x, y, cw, ch, 8, 0, card, 0.8); put(1, x, y, cw, ch, 8, 1.5, hues[g], 0.85);
    }
    if (!run) { s.split = s.count = n; return; }

    /* --- the tables */
    const { k } = run, { r, scan, together, neu, old, palette } = s.now, round = run.rounds[r], R = rows(view, k), c0 = px + view.chip + 7, pitch = (cw - c0 - px + 4) / 4, long = pitch - 4, colour = (a, j) => [a[3 * j], a[3 * j + 1], a[3 * j + 2]];
    let most = 1, light = 1;                                                               // the longest bar of the numbers, and the longest one of the three colours
    for (let i = 0; i < 4 * k; i++) if (i % 4 === 3) most = max(most, round.all[i]); else light = max(light, round.all[i]);
    const scale = (c) => long / (c === 3 ? most : light);
    // The part of GPU g in the row j and the column c. While the line goes over the image, the tables only have the pixels on its left side.
    const wide = 16 * k, at = scan * W, col = floor(min(at, W - 1)), rest = at - col, t = run.columns, part = (g, j, c) => { const o = col * wide + 4 * k * g + 4 * j + c; return mix(t[o], t[o + wide], rest); };
    const bars = (x, y, g, shift, alpha) => {            // the bars of one GPU in a table at (x, y); `shift` moves them behind the ones of the GPUs before it
      for (let j = 0; j < k; j++) for (let c = 0; c < 4; c++) {
        const w = part(g, j, c) * scale(c);
        if (w < 0.02) continue;
        let before = 0;
        if (shift) for (let q = 0; q < g; q++) before += part(q, j, c);
        put(0, x + c0 + c * pitch + shift * before * scale(c), y + R.y + (j + 0.5) * R.d - R.bar / 2, w, R.bar, min(1.5, R.bar / 3), 0, hues[g], alpha);
      }
    };
    const chips = (x, y) => { for (let j = 0; j < k; j++) { const grow = 1 + 0.3 * sin(PI * neu), h = min(R.d * (R.d > 3 ? 0.8 : 1), 13) * (R.d > 3 ? grow : 1), w = view.chip * grow; put(0, x + px + (view.chip - w) / 2, y + R.y + (j + 0.5) * R.d - h / 2, w, h, min(3, h / 3), 0, colour(palette, j), 1); if (R.d > 6) put(1, x + px + (view.chip - w) / 2, y + R.y + (j + 0.5) * R.d - h / 2, w, h, min(3, h / 3), 0.8, strong, 0.35); } };
    const picked = (j, o) => { if (j >= 0) for (const [x, y] of view.cards) { put(0, x + 3, y + R.y + j * R.d - 1, cw - 6, R.d + 2, 4, 0, strong, 0.13 * o); put(1, x + 3, y + R.y + j * R.d - 1, cw - 6, R.d + 2, 4, 1, strong, 0.7 * o); } };
    const mid = [0, 1].map((i) => view.cards.reduce((a, q) => a + q[i], 0) / GPUS), A = soft(together / 0.42), B = soft((together - 0.58) / 0.42);
    picked(s.pick, 1);
    // From a round to the next one, the old sums fade away while the new ones begin to grow.
    if (r && scan < 0.08) for (const [x, y] of view.cards) { const was = run.rounds[r - 1], o = 0.7 * (1 - scan / 0.08); for (let j = 0; j < k; j++) for (let c = 0; c < 4; c++) { let e = 0; for (let g = 0; g < GPUS; g++) { const w = was.sums[g][4 * j + c] * scale(c); put(0, x + c0 + c * pitch + e, y + R.y + (j + 0.5) * R.d - R.bar / 2, w, R.bar, 1, 0, hues[g], o); e += w; } } }
    view.cards.forEach(([x, y]) => chips(x, y));
    if (together <= 0) view.cards.forEach(([x, y], g) => bars(x, y, g, 0, 1));
    else if (together >= 1) for (const [x, y] of view.cards) for (let g = 0; g < GPUS; g++) bars(x, y, g, 1, 1 - 0.3 * neu);
    else {
      const on = [], open = B > 0;
      if (!open) for (let g = 0; g < GPUS; g++) on.push([mix(view.cards[g][0], mid[0], A), mix(view.cards[g][1], mid[1], A), hues[g]]); else for (let g = 0; g < GPUS; g++) on.push([mix(mid[0], view.cards[g][0], B), mix(mid[1], view.cards[g][1], B), hues[g]]);
      const glow = sin(PI * clamp((together - 0.3) / 0.4, 0, 1));
      put(4, mid[0] - 2, mid[1] - 2, cw + 4, ch + 4, 10, view.small ? 11 : 18, tint.dark ? [1, 0.86, 0.6] : [1, 0.72, 0.2], (tint.dark ? 0.34 : 0.5) * glow);
      for (const [x, y, hue] of on) { const cx = x + c0 - 6, w = cw - c0 + 4; put(0, cx, y + 2, w, ch - 4, 7, 0, card, open ? 0.96 : 0.9); put(1, cx, y + 2, w, ch - 4, 7, 1.5, hue, 1); }
      if (!open) on.forEach(([x, y], g) => bars(x, y, g, A, 1)); else for (const [x, y] of on) for (let g = 0; g < GPUS; g++) bars(x, y, g, 1, 1);
    }

    /* --- the line that goes over the image, and the pixels that were the first palette */
    if (scan > 0 && scan < 1) for (let g = 0; g < GPUS; g++) put(2, ix + iw * scan, iy + g * (ih + gap) + 1, ix + iw * scan, iy + g * (ih + gap) + ih - 1, 0, 2, WHITE, 0.95);
    if (r === 0 && scan < 0.3) run.chosen.forEach((i, j) => { const y = floor(i / W); put(3, ix + (((i % W) + 0.5) / W) * iw, iy + (y / ROWS) * ih + floor(y / ROWS) * gap, (k > 16 ? 2.6 : 4.6) * (1 - soft(scan / 0.3)), 0, 0, 0, colour(old, j), 1); });

    /* --- the cube: the edges at the back, then the points, then the rest. The three edges from the black corner show red, green and blue. */
    const T = turned(s.yaw, s.pitch), corner = (a) => [a & 1, (a >> 1) & 1, (a >> 2) & 1], front = [];
    for (let a = 0; a < 8; a++) for (let bit = 1; bit < 8; bit *= 2) if (!(a & bit)) {
      const p = corner(a), q = corner(a | bit), u = spot(T, view.cube, ...p), v = spot(T, view.cube, ...q), e = a ? [2, u[0], u[1], v[0], v[1], 0, 1.2, line, 0.4, line, 0.4] : [2, u[0], u[1], v[0], v[1], 0, 2, line, 0.5, AXES[bit >> 1], 0.95];
      if (u[2] + v[2] < 0) put(...e); else front.push(e);
    }
    s.split = n;
    for (const e of front) put(...e);
    const ball = view.small ? (k > 16 ? 3.6 : k > 8 ? 5 : 6.5) : k > 16 ? 4.6 : k > 8 ? 6.4 : 8, order = [];
    for (let j = 0; j < k; j++) {
      const here = spot(T, view.cube, ...colour(palette, j));
      // The way of a colour from its old place to the new one. It stays for a moment.
      if (neu > 0) { const a = spot(T, view.cube, ...colour(old, j)); put(2, a[0], a[1], here[0], here[1], 0, 2.2, strong, 0.1, strong, 0.9); }
      else if (r && scan < 0.4) { const f = run.rounds[r - 1].from, a = spot(T, view.cube, f[3 * j] / 255, f[3 * j + 1] / 255, f[3 * j + 2] / 255); put(2, a[0], a[1], here[0], here[1], 0, 2.2, strong, 0.1 * (1 - scan / 0.4), strong, 0.9 * (1 - scan / 0.4)); }
      order.push([here, j]);
    }
    order.sort((a, b) => a[0][2] - b[0][2]);
    for (const [q, j] of order) { put(3, q[0], q[1], ball * q[3], 0, 0, 0, colour(palette, j), 1); if (j === s.pick) put(5, q[0], q[1], ball * q[3] + 5, 0, 0, 1.8, strong, 1); }
    if (s.at) put(5, s.at[0], s.at[1], view.lens, 0, 0, 1.8, WHITE, 1);
    s.count = n;
  }

  /* ================================================================ drawing with WebGL 2 */
  const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;
const int W = ${W}, H = ${H}, ROWS = ${ROWS};
uniform sampler2D uPix; uniform usampler2D uOld, uNew;
uniform vec3 uA[${MOST}], uB[${MOST}], uGround; uniform float uScan, uDark, uPx; uniform int uFirst, uPick; uniform vec2 uBoard;
// The colour of a pixel now: its own one, or the one of the palette that it has chosen. The other pixels step back when the reader has chosen a colour.
vec3 colour(ivec2 p, bool own) {
  vec3 c = texelFetch(uPix, p, 0).rgb; bool past = float(p.x) < uScan; int j = -1;
  if (own) return c;
  if (past) { j = int(texelFetch(uNew, p, 0).r); c = uB[j]; } else if (uFirst == 0) { j = int(texelFetch(uOld, p, 0).r); c = uA[j]; }
  if (uPick >= 0 && j != uPick) c = mix(vec3(dot(c, vec3(.3, .59, .11))), uGround, .76);
  return c;
}
`;
  const IMAGE_VS = `${COMMON}
uniform vec4 uImage; uniform float uGap; out vec2 vAt; flat out int vG;      // uImage: left, top, width, height of a strip
void main() {
  vG = gl_InstanceID; vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * (uImage.zw + 2.) - 1.;
  vec2 q = uImage.xy + vec2(0., float(vG) * (uImage.w + uGap)) + vAt; gl_Position = vec4(q.x / uBoard.x * 2. - 1., 1. - q.y / uBoard.y * 2., 0., 1.);
}`;
  const IMAGE_FS = `${COMMON}
in vec2 vAt; flat in int vG; uniform vec4 uImage; uniform float uGap, uPainted; uniform vec3 uHue[${GPUS}], uLens; out vec4 o;
void main() {
  vec2 b = abs(vAt - .5 * uImage.zw) - .5 * uImage.zw + 5.; float d = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - 5., a = clamp(.5 - d / uPx, 0., 1.);
  vec2 t = clamp(vAt / uImage.zw, 0., 1.) * vec2(W, ROWS), i = floor(t - .5), f = t - .5 - i; ivec2 p = ivec2(i); int top = vG * ROWS;
  vec2 q = uImage.xy + vec2(0., float(vG) * (uImage.w + uGap)) + vAt; bool own = distance(q, uLens.xy) < uLens.z;
  #define AT(dx, dy) colour(ivec2(clamp(p.x + dx, 0, W - 1), top + clamp(p.y + dy, 0, ROWS - 1)), own)
  vec3 c = mix(mix(AT(0, 0), AT(1, 0), f.x), mix(AT(0, 1), AT(1, 1), f.x), f.y);
  // the light behind the line that goes over the image
  float e = uScan - t.x; if (!own && e > 0. && uScan < float(W)) c += mix(uHue[vG], vec3(1.), .35) * exp(-e / 17.) * .75;
  a *= smoothstep(0., 9., uPainted - float(top) - t.y);
  o = vec4(clamp(c, 0., 1.) * a, a);
}`;
  const LIFT = "vec3 lift(vec3 c) { float l = dot(c, vec3(.3, .59, .11)); return uDark > .5 ? mix(c, vec3(.4, .44, .6), .55 * (1. - smoothstep(.02, .34, l))) : mix(c, c * .72, smoothstep(.7, 1., l)); }";
  const CLOUD_VS = `${COMMON}
uniform mat3 uTurn; uniform vec3 uCube; uniform float uSize; flat out vec3 vC;
${LIFT}
void main() {
  ivec2 p = ivec2(gl_VertexID % W, gl_VertexID / W); vec3 own = texelFetch(uPix, p, 0).rgb, q = uTurn * vec3(own.rg - .5, .5 - own.b); float s = ${DEPTH.toFixed(2)} / (${DEPTH.toFixed(2)} - q.z);
  vec2 at = uCube.xy + vec2(q.x, -q.y) * uCube.z * s;
  gl_Position = vec4(at.x / uBoard.x * 2. - 1., 1. - at.y / uBoard.y * 2., -q.z * .5, 1.); gl_PointSize = uSize * s;
  vC = mix(lift(colour(p, false)), uGround, clamp(.22 - .34 * q.z, 0., .5));                              // the back is paler
}`;
  const CLOUD_FS = `#version 300 es
precision mediump float; flat in vec3 vC; out vec4 o;
void main() { vec2 q = gl_PointCoord - .5; if (dot(q, q) > .27) discard; o = vec4(vC, 1.); }`;
  const THING_VS = `#version 300 es
layout(location = 0) in vec4 aBox; layout(location = 1) in vec4 aP; layout(location = 2) in vec4 aA; layout(location = 3) in vec4 aB;
uniform vec2 uBoard; out vec2 vAt; flat out vec4 vBox, vP, vA, vB;
void main() {
  vBox = aBox; vP = aP; vA = aA; vB = aB; int kind = int(aP.x + .5); vec2 a = aBox.xy, b = aBox.xy + aBox.zw; float m = 2.;
  if (kind == 2) { a = min(aBox.xy, aBox.zw); b = max(aBox.xy, aBox.zw); m += aP.z; } else if (kind == 3 || kind == 5) { a = aBox.xy - aBox.z; b = aBox.xy + aBox.z; m += 4.; } else if (kind == 4) m += 2.2 * aP.z;
  vAt = mix(a - m, b + m, vec2(gl_VertexID & 1, gl_VertexID >> 1)); gl_Position = vec4(vAt.x / uBoard.x * 2. - 1., 1. - vAt.y / uBoard.y * 2., 0., 1.);
}`;
  const THING_FS = `#version 300 es
precision highp float; in vec2 vAt; flat in vec4 vBox, vP, vA, vB; uniform float uPx; out vec4 o;
float box(vec2 p, vec2 size, float r) { vec2 q = abs(p - .5 * size) - .5 * size + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float cover(float d) { return clamp(.5 - d / uPx, 0., 1.); }
void over(vec3 c, float a) { o = vec4(c * a, a) + o * (1. - a); }
void main() {
  int kind = int(vP.x + .5); vec2 q = vAt - vBox.xy; o = vec4(0.);
  if (kind == 0) {        // a thin bar covers only a part of a pixel, so its corners don't matter then
    vec2 a = clamp((min(q + .5 * uPx, vBox.zw) - max(q - .5 * uPx, vec2(0.))) / uPx, 0., 1.);
    over(vA.rgb, vA.a * min(a.x * a.y, vP.y > uPx ? cover(box(q, vBox.zw, vP.y)) : 1.));
  } else if (kind == 1) over(vA.rgb, vA.a * cover(abs(box(q, vBox.zw, vP.y)) - .5 * vP.z));
  else if (kind == 2) { vec2 b = vBox.zw - vBox.xy; float u = clamp(dot(q, b) / max(dot(b, b), 1e-6), 0., 1.); vec4 c = mix(vA, vB, u); over(c.rgb, c.a * cover(length(q - b * u) - .5 * vP.z)); }
  else if (kind == 3) {
    float r = vBox.z, d = length(q); vec2 e = q / r; vec3 n = vec3(e, sqrt(max(0., 1. - dot(e, e)))), l = normalize(vec3(-.45, -.62, .64)), m = normalize(l + vec3(0., 0., 1.));
    over(vec3(0.), .32 * exp(-max(d - r, 0.) * max(d - r, 0.) / 9.));
    over(vec3(1.), cover(d - r - 1.7));
    over(clamp(vA.rgb * (.62 + .5 * max(dot(n, l), 0.)) + pow(max(dot(n, m), 0.), 46.) * .55, 0., 1.), cover(d - r));
  } else if (kind == 4) { float d = max(box(q, vBox.zw, vP.y), 0.) / vP.z; over(vA.rgb, vA.a * exp(-2.4 * d * d)); }
  else { float d = abs(length(q) - vBox.z); over(vec3(0.), .4 * vA.a * cover(d - .5 * vP.z - 1.1)); over(vA.rgb, vA.a * cover(d - .5 * vP.z)); }
}`;
  class Gpu {
    constructor(canvas) {
      const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: true, stencil: false, powerPreference: "high-performance" });
      if (!gl) throw new Error("no WebGL 2");
      /* All programs are started first, and only then does ask() wait for the results. So the browser can compile them side by side. */
      const program = (vs, fs) => {
        const p = gl.createProgram();
        const parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => { const q = gl.createShader(type); gl.shaderSource(q, src); gl.compileShader(q); gl.attachShader(p, q); return q; });
        gl.linkProgram(p);
        return { p, u: {}, parts };
      };
      const ask = ({ p, u, parts }) => {
        if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(parts.map((q) => gl.getShaderInfoLog(q)).join(" ") + gl.getProgramInfoLog(p));
        for (const q of parts) gl.deleteShader(q);
        for (let i = 0, k = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < k; i++) { const { name } = gl.getActiveUniform(p, i); u[name.replace("[0]", "")] = gl.getUniformLocation(p, name); }
      };
      const texture = (inner, format) => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, inner, W, H);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        return { t, format, data: null };
      };
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      this.gl = gl; this.canvas = canvas;
      this.image = program(IMAGE_VS, IMAGE_FS); this.cloud = program(CLOUD_VS, CLOUD_FS); this.thing = program(THING_VS, THING_FS);
      [this.image, this.cloud, this.thing].forEach(ask);
      this.pix = texture(gl.RGB8, gl.RGB); this.old = texture(gl.R8UI, gl.RED_INTEGER); this.neu = texture(gl.R8UI, gl.RED_INTEGER);
      this.empty = gl.createVertexArray(); this.quads = gl.createVertexArray(); this.store = gl.createBuffer();
      gl.bindVertexArray(this.quads); gl.bindBuffer(gl.ARRAY_BUFFER, this.store); gl.bufferData(gl.ARRAY_BUFFER, 4 * SIZE * THINGS, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 4 * SIZE, 16 * i); gl.vertexAttribDivisor(i, 1); }
    }
    fill(t, data, y1 = 0, y2 = H) {
      const { gl } = this, wide = data.length / H;
      gl.bindTexture(gl.TEXTURE_2D, t.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y1, W, y2 - y1, t.format, gl.UNSIGNED_BYTE, data, y1 * wide);
      t.data = data;
    }
    pixels(data, y1, y2) { if (y2 > y1) this.fill(this.pix, data, y1, y2); }
    draw(s) {
      const { gl, canvas } = this, { view, tint, now } = s;
      if (now) { if (now.after !== this.neu.data) this.fill(this.neu, now.after); if (now.before && now.before !== this.old.data) this.fill(this.old, now.before); }
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const px = view.W / canvas.width, use = ({ p, u }) => {
        gl.useProgram(p); gl.uniform2f(u.uBoard, view.W, view.H); gl.uniform1f(u.uPx, px);
        if (!u.uPix) return u;
        [[this.pix, u.uPix], [this.old, u.uOld], [this.neu, u.uNew]].forEach(([t, where], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.uniform1i(where, i); });
        if (now) { gl.uniform3fv(u.uA, now.old); gl.uniform3fv(u.uB, now.palette); }
        gl.uniform3fv(u.uGround, tint.ground); gl.uniform1f(u.uScan, now ? now.scan * W : -1); gl.uniform1i(u.uFirst, now && now.before ? 0 : 1); gl.uniform1i(u.uPick, s.dim ? s.pick : -1); gl.uniform1f(u.uDark, tint.dark);
        return u;
      };
      const some = (from, n) => {
        if (n <= 0) return;
        use(this.thing); gl.bindVertexArray(this.quads); gl.bindBuffer(gl.ARRAY_BUFFER, this.store); gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.F, SIZE * from, SIZE * n); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      };
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      let u = use(this.image);
      const [ix, iy, iw, ih, gap] = view.image;
      gl.uniform4f(u.uImage, ix, iy, iw, ih); gl.uniform1f(u.uGap, gap); gl.uniform1f(u.uPainted, s.painted >= H ? 1e4 : s.painted); gl.uniform3fv(u.uHue, tint.hues.flat()); gl.uniform3f(u.uLens, ...(s.at || [0, 0]), s.at ? view.lens : -1);
      gl.bindVertexArray(this.empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, GPUS);
      some(0, s.split);
      if (!now) return;
      u = use(this.cloud);
      const t = turned(s.yaw, s.pitch);
      gl.uniformMatrix3fv(u.uTurn, true, t); gl.uniform3f(u.uCube, ...view.cube); gl.uniform1f(u.uSize, max(1.25, 1.5 / px));
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(this.empty); gl.drawArrays(gl.POINTS, 0, N);
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
      some(s.split, s.count - s.split);
    }
  }

  /* ================================================================ the same picture with a 2D canvas, for browsers without WebGL 2 and for paper */
  class Plain {
    constructor(canvas) {
      this.canvas = canvas; this.g = canvas.getContext("2d");
      const make = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
      this.make = make; this.sheet = make(W, H); this.data = new ImageData(W, H);
    }
    pixels(data) { this.pix = data; }
    draw(s) {
      const { g, canvas, data, sheet, pix } = this, { view, tint, now, F } = s, k = canvas.width / view.W, D = data.data, colours = new Uint8Array(3 * N), [ix, iy, iw, ih, gap] = view.image, line = now ? now.scan * W : -1, ground = tint.ground.map((v) => 255 * v);
      // the colours of all pixels now
      for (let i = 0; i < N; i++) {
        const past = i % W < line, j = past ? now.after[i] : now && now.before ? now.before[i] : -1, from = past ? now.palette : now && now.old;
        for (let c = 0; c < 3; c++) colours[3 * i + c] = j < 0 ? pix[3 * i + c] : 255 * from[3 * j + c] + 0.5;
        if (s.dim && s.pick >= 0 && j !== s.pick) { const l = 0.3 * colours[3 * i] + 0.59 * colours[3 * i + 1] + 0.11 * colours[3 * i + 2]; for (let c = 0; c < 3; c++) colours[3 * i + c] = mix(l, ground[c], 0.76); }
      }
      for (let i = 0; i < N; i++) {
        const y = floor(i / W), light = line > i % W && line < W ? 0.75 * exp(-(line - (i % W)) / 17) : 0;
        let from = colours;
        if (s.at) { const X = ix + (((i % W) + 0.5) / W) * iw, Y = iy + ((y + 0.5) / ROWS) * ih + floor(y / ROWS) * gap; if ((X - s.at[0]) ** 2 + (Y - s.at[1]) ** 2 < view.lens ** 2) from = pix; }
        for (let c = 0; c < 3; c++) D[4 * i + c] = from[3 * i + c] + 255 * light * mix(tint.hues[floor(y / ROWS)][c], 1, 0.35);
        D[4 * i + 3] = y < s.painted ? 255 : 0;
      }
      sheet.getContext("2d").putImageData(data, 0, 0);
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.setTransform(k, 0, 0, k, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
      const shape = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect && r > 0) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
      for (let i = 0; i < GPUS; i++) { const y = iy + i * (ih + gap); g.save(); shape(ix, y, iw, ih, 5); g.clip(); g.drawImage(sheet, 0, i * ROWS, W, ROWS, ix, y, iw, ih); g.restore(); }
      const css = (i, o = 1) => `rgba(${round(255 * F[i])},${round(255 * F[i + 1])},${round(255 * F[i + 2])},${(F[i + 3] * o).toFixed(3)})`;
      const some = (from, to) => {
        for (let q = from; q < to; q++) {
          const i = SIZE * q, x = F[i], y = F[i + 1], w = F[i + 2], h = F[i + 3], kind = F[i + 4], r = F[i + 5], thick = F[i + 6];
          if (kind === 0) { g.fillStyle = css(i + 8); if (r > 1) { shape(x, y, w, h, r); g.fill(); } else g.fillRect(x, y, w, h); }
          else if (kind === 1) { g.lineWidth = thick; g.strokeStyle = css(i + 8); shape(x, y, w, h, r); g.stroke(); }
          else if (kind === 2) { const a = g.createLinearGradient(x, y, w, h); a.addColorStop(0, css(i + 8)); a.addColorStop(1, css(i + 12)); g.lineWidth = thick; g.strokeStyle = far(w - x, h - y) > 0.5 ? a : css(i + 12); g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); g.lineTo(w, h); g.stroke(); }
          else if (kind === 3) { g.fillStyle = tint.paper ? "#445" : "#fff"; g.beginPath(); g.arc(x, y, w + (tint.paper ? 1 : 1.7), 0, 7); g.fill(); g.fillStyle = css(i + 8); g.beginPath(); g.arc(x, y, w, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,255,.4)"; g.beginPath(); g.arc(x - 0.36 * w, y - 0.42 * w, 0.24 * w, 0, 7); g.fill(); }
          else if (kind === 4) { g.save(); g.shadowColor = css(i + 8); g.shadowBlur = 1.6 * thick * k; g.fillStyle = css(i + 8, 0.6); shape(x, y, w, h, r); g.fill(); g.restore(); }
          else { g.lineWidth = thick + 2; g.strokeStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.arc(x, y, w, 0, 7); g.stroke(); g.lineWidth = thick; g.strokeStyle = css(i + 8); g.stroke(); }
        }
      };
      some(0, s.split);
      if (!now) return;
      this.points(s, colours, k);
      some(s.split, s.count);
    }
    // The points, with the depth of the nearest one for each pixel of the picture.
    points(s, colours, k) {
      const { view, tint } = s, [cx, cy, size] = view.cube, half = 0.9 * size, w = Math.ceil(2 * half * k), x0 = cx - half, y0 = cy - half, t = turned(s.yaw, s.pitch), depth = new Float32Array(w * w).fill(-9), out = new ImageData(w, w), D = out.data, d = max(1, round(1.4 * k)), { pix } = this;
      for (let i = 0; i < N; i++) {
        const [x, y, z] = spot(t, view.cube, pix[3 * i] / 255, pix[3 * i + 1] / 255, pix[3 * i + 2] / 255), X = floor((x - x0) * k - d / 2), Y = floor((y - y0) * k - d / 2), c = blend(lift([colours[3 * i] / 255, colours[3 * i + 1] / 255, colours[3 * i + 2] / 255], tint.dark), tint.ground, clamp(0.22 - 0.34 * z, 0, 0.5));
        for (let b = 0; b < d; b++) for (let a = 0; a < d; a++) { const o = (Y + b) * w + X + a; if (X + a >= 0 && X + a < w && o >= 0 && o < w * w && z > depth[o]) { depth[o] = z; D[4 * o] = 255 * c[0]; D[4 * o + 1] = 255 * c[1]; D[4 * o + 2] = 255 * c[2]; D[4 * o + 3] = 255; } }
      }
      const c = this.make(w, w);
      c.getContext("2d").putImageData(out, 0, 0);
      this.g.drawImage(c, x0, y0, w / k, w / k);
    }
  }

  /* ================================================================ the machine */
  const YAW = 0.62, PITCH = 0.42;
  const cache = new Map();
  function result({ image, k, seed }) { const q = cache.get(image), key = `${k} ${seed}`; if (!q.done || q.done.key !== key) q.done = Object.assign(solve(q, k, seed), { key, image: q }); return q.done; }
  function machine(canvas, painter, post) {
    const s = { F: new Float32Array(SIZE * THINGS), view: null, tint: null, run: null, now: null, painted: 0, at: null, pick: -1, dim: false, yaw: YAW, pitch: PITCH, split: 0, count: 0 };
    let want = null, pixels = null, P = 0, goal = { to: 0, seconds: 0 }, way = null, visible = false, running = false, last = 0, sway = 0, busy = 0, sharp = 1, point = null, row = null, held = false, still = false;
    const pace = { sum: 0, n: 0 };
    const next = self.requestAnimationFrame ? (f) => self.requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
    const go = () => { if (!running) { running = true; next(tick); } };
    function fit() { const { view } = s, k = max(1, view.dpr * sharp); canvas.width = max(2, round(view.w * k)); canvas.height = max(2, round(view.h * k)); }
    function ready() { s.run = result(want); s.run.at = -1; way = null; P = 0; post({ type: "ready", ...want, off: s.run.rounds.map((q) => q.off), first: s.run.chosen.length }); start(); }
    // From here to the wanted time. A long way begins later, so that only its last three parts are shown.
    function start() { const { to, seconds } = goal; if (!s.run || to === P) { way = null; return; } if (seconds > 0) { if (to - P > 3.01) P = to - 3; way = { a: P, b: to, t: 0, time: to < P ? min(0.7, seconds) : seconds }; } else { P = to; way = null; } }
    function work(ms) {
      const end = performance.now() + ms, from = s.painted;
      do { paint(want.image, pixels, s.painted, min(H, s.painted + 3)); s.painted = min(H, s.painted + 3); } while (s.painted < H && performance.now() < end);
      painter.pixels(pixels, from, s.painted);
      if (s.painted >= H) { cache.set(want.image, prepare(pixels)); ready(); }
    }
    // The pixel and the colour that the reader points at.
    function look() {
      const { view, run, now } = s;
      s.at = null; s.pick = -1; s.dim = false;
      if (!run) return;
      if (row) { const R = rows(view, run.k), j = floor((row[1] - R.y) / R.d); if (j >= 0 && j < run.k) { s.pick = j; s.dim = now.r > 0 || now.scan > 0; } }
      else if (point) {
        const [ix, iy, iw, ih, gap] = view.image, g = clamp(floor((point[1] - iy + gap / 2) / (ih + gap)), 0, GPUS - 1), x = clamp(floor(((point[0] - ix) / iw) * W), 0, W - 1), y = clamp(floor(((point[1] - iy - g * (ih + gap)) / ih) * ROWS), 0, ROWS - 1), i = (g * ROWS + y) * W + x;
        s.at = point; s.pick = x < now.scan * W ? now.after[i] : now.before ? now.before[i] : -1;
      }
    }
    function tick(time) {
      running = false;
      if (!visible || !s.view || !s.tint || !want) { last = 0; return; }
      const dt = last ? min(0.05, (time - last) / 1000) : 1 / 60;
      if (last) govern((time - last) / 1000);
      last = time;
      if (s.painted < H) work(9);
      if (way) { way.t += dt; P = between(way.a, way.b, min(1, way.t / way.time)); if (way.t >= way.time) { P = way.b; way = null; } }
      busy = way || s.painted < H ? 9 : busy - dt;
      const turn = busy > 0 && !held && !still ? 1 : 0;
      sway += (turn - sway) * (1 - exp(-dt * 2.5));
      if (sway > 0.002) s.yaw += 0.11 * dt * sway;
      s.now = s.run ? moment(s.run, P) : null;
      look(); things(s); painter.draw(s);
      if (way || s.painted < H || sway > 0.002 || turn) go();
    }
    // If a picture takes too long, the next ones have fewer pixels.
    function govern(dt) {
      if (dt > 0.2) return;
      pace.sum += dt; pace.n++;
      if (pace.n < 45) return;
      if (pace.sum / pace.n > 0.027 && canvas.width > s.view.w) { sharp = max(0.5, sharp * 0.8); fit(); }
      pace.sum = pace.n = 0;
    }
    return (m) => {
      if (m.type === "size") { s.view = m; fit(); }
      else if (m.type === "tint") s.tint = m;
      else if (m.type === "still") still = m.on;
      else if (m.type === "data") {
        const fresh = !want || want.image !== m.image;
        want = { image: m.image, k: m.k, seed: m.seed }; goal = { to: 0, seconds: 0 };
        if (fresh) { const q = cache.get(m.image); s.run = null; way = null; if (q) { pixels = q.pixels; s.painted = H; painter.pixels(pixels, 0, H); } else { pixels = new Uint8Array(3 * N); s.painted = 0; } }
        if (s.painted >= H) ready();
      }
      else if (m.type === "go") { goal = { to: m.to, seconds: m.seconds }; start(); }
      else if (m.type === "pointer") { point = m.at || null; row = m.row || null; }
      else if (m.type === "turn") { held = m.held; s.yaw += m.x || 0; s.pitch = clamp(s.pitch + (m.y || 0), -1.3, 1.3); busy = max(busy, 3); }
      else if (m.type === "visible") { visible = m.on; last = 0; }
      go();
    };
  }
  // One moment on white paper, all at once.
  function paper(canvas, view, tint, { image, k, seed, to }) {
    if (!cache.get(image)) { const pixels = new Uint8Array(3 * N); paint(image, pixels, 0, H); cache.set(image, prepare(pixels)); }
    const run = result({ image, k, seed }), painter = new Plain(canvas), s = { F: new Float32Array(SIZE * THINGS), view, tint: { ...tint, dark: 0, paper: true, card: [1, 1, 1], ground: [1, 1, 1], strong: [0.1, 0.12, 0.2] }, run, now: moment(run, to), painted: H, at: null, pick: -1, dim: false, yaw: YAW, pitch: PITCH, split: 0, count: 0 };
    canvas.width = round(view.w * view.dpr); canvas.height = round(view.h * view.dpr);
    painter.pixels(cache.get(image).pixels); things(s); painter.draw(s);
  }
  const plain = (canvas, post) => machine(canvas, new Plain(canvas), post);
  if (typeof document !== "undefined") { window.TiraColours = { plain, paper }; return; }
  if (self.test) { self.test({ W, H, N, GPUS, ROUNDS, paint, prepare, solve, columns, between }); return; }

  const post = (m) => self.postMessage(m);
  let handle = null;
  self.onmessage = ({ data: m }) => {
    try {
      if (m.type === "init") { m.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); handle = null; post({ type: "error", message: "the context is lost" }); }); handle = machine(m.canvas, new Gpu(m.canvas), post); }
      else if (handle) handle(m);
    } catch (e) { handle = null; post({ type: "error", message: String((e && e.message) || e) }); }
  };
})();
