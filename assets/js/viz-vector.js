/* Figures for chapters 23 and 24: vector search. The points lie in the plane, but the algorithms are the ones of the
   chapters' C++ code: a k-d tree, k-means, the inverted file, product quantization and fast scan (chapter 23), and
   greedy search, beam search and HNSW on graphs (chapter 24). They run in the browser each time the reader moves the
   query. Times in nanoseconds or microseconds are measurements of the chapters. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame, reduced } = V;
  const { Board, Points, Lines, tools, rng, shuffle, ramp, facts, row, chart, curve, bracket, onView, plural, comma, range } = V.kit;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const far = (a, b) => Math.sqrt(d2(a, b));
  const pct = (v, d = 0) => `${v.toFixed(d)}\u202f%`;
  // Sets a caption only when it changes. One that stays for many steps is then read out only once.
  const captions = (ui) => { let last = null; return (text) => { if (text !== last) ui.setCaption(last = text); }; };
  // The same colour from strong (100) to pale (0), as the renderer wants it.
  const mix = (c, share, base = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${base})`;
  const KINDS = range(8, (i) => `var(--vz-c${i})`);
  const SHADES = 32, SCALE = range(SHADES, (i) => ramp(i / (SHADES - 1))), shade = (v) => clamp(Math.floor(v * SHADES), 0, SHADES - 1);

  /* Points in a box of w × h, in groups. A group is [x, y, its two spreads, its angle, its share of the points], with
     x and y from 0 to 1. A few of the points are anywhere. */
  function groups(seed, n, w, h, list, loose = 0.05, edge = 6) {
    const r = rng(seed), total = list.reduce((a, q) => a + q[5], 0), P = [];
    while (P.length < n) {
      let x, y;
      if (r() < loose) { x = r() * w; y = r() * h; } else {
        let u = r() * total, i = 0;
        while (u > list[i][5]) u -= list[i++][5];
        const [cx, cy, sa, sb, t] = list[i], a = sa * gauss(r), b = sb * gauss(r);
        x = cx * w + a * Math.cos(t) - b * Math.sin(t); y = cy * h + a * Math.sin(t) + b * Math.cos(t);
      }
      if (x > edge && x < w - edge && y > edge && y < h - edge) P.push([x, y]);
    }
    return P;
  }
  // The k nearest points, nearest first, as numbers. `dist` gives the distance of a point.
  function best(n, k, dist) {
    const heap = [];                         // sorted, the worst at the end: k is small
    for (let i = 0; i < n; i++) {
      const d = dist(i);
      if (heap.length === k && d >= heap[k - 1][0]) continue;
      let j = heap.length === k ? k - 1 : heap.length;
      while (j > 0 && heap[j - 1][0] > d) { heap[j] = heap[j - 1]; j--; }
      heap[j] = [d, i];
    }
    return heap;
  }
  // The straight borders between the cells of the points C in the box [x, y, w, h]: a list of [i, j, x1, y1, x2, y2].
  function borders(C, [bx, by, bw, bh]) {
    const out = [];
    for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
      // The line of the points with the same distance to i and j, cut by the box and by all other cells.
      const mx = (C[i][0] + C[j][0]) / 2, my = (C[i][1] + C[j][1]) / 2, dx = C[i][1] - C[j][1], dy = C[j][0] - C[i][0];
      let lo = -1e9, hi = 1e9;
      const cut = (a, b) => { if (Math.abs(b) < 1e-12) { if (a < 0) hi = -1e9; } else if (b > 0) lo = Math.max(lo, -a / b); else hi = Math.min(hi, -a / b); };    // a + b t >= 0
      cut(mx - bx, dx); cut(bx + bw - mx, -dx); cut(my - by, dy); cut(by + bh - my, -dy);
      for (let k = 0; k < C.length && lo < hi; k++) {
        if (k === i || k === j) continue;
        const ux = C[k][0] - C[i][0], uy = C[k][1] - C[i][1];
        cut((C[k][0] ** 2 + C[k][1] ** 2 - C[i][0] ** 2 - C[i][1] ** 2) / 2 - (mx * ux + my * uy), -(dx * ux + dy * uy));
      }
      if (hi - lo > 1e-9 && hi > lo) out.push([i, j, mx + lo * dx, my + lo * dy, mx + hi * dx, my + hi * dy]);
    }
    return out;
  }
  const nearest = (C, p) => { let b = 0, d = Infinity; for (let i = 0; i < C.length; i++) { const e = d2(C[i], p); if (e < d) { d = e; b = i; } } return b; };
  // The part of the line from (x, y) in the direction (dx, dy) that lies in the box, for t from `from` on.
  function within([bx, by, bw, bh], x, y, dx, dy, from = -1e9) {
    let lo = from, hi = 1e9;
    for (const [p, d, a, b] of [[x, dx, bx, bx + bw], [y, dy, by, by + bh]]) {
      if (Math.abs(d) < 1e-9) { if (p < a || p > b) return null; continue; }
      const t = [(a - p) / d, (b - p) / d];
      lo = Math.max(lo, Math.min(...t)); hi = Math.min(hi, Math.max(...t));
    }
    return hi > lo ? { x: x + lo * dx, y: y + lo * dy, x2: x + hi * dx, y2: y + hi * dy } : null;
  }
  // A circle as short lines, without the parts outside of the box.
  function hoop(k, x, y, r, c, [bx, by, bw, bh], more = {}) {
    const n = 80, at = (i) => [x + r * Math.cos((2 * Math.PI * i) / n), y + r * Math.sin((2 * Math.PI * i) / n)], out = [];
    for (let i = 0; i < n; i++) {
      const [ax, ay] = at(i), [ex, ey] = at(i + 1), dx = ex - ax, dy = ey - ay;
      let lo = 0, hi = 1;
      for (const [p, d, a, b] of [[ax, dx, bx, bx + bw], [ay, dy, by, by + bh]]) {
        if (Math.abs(d) < 1e-9) { if (p < a || p > b) hi = -1; continue; }
        const t = [(a - p) / d, (b - p) / d];
        lo = Math.max(lo, Math.min(...t)); hi = Math.min(hi, Math.max(...t));
      }
      if (hi > lo) out.push({ k: `${k}${i}`, t: "line", x: ax + lo * dx, y: ay + lo * dy, x2: ax + hi * dx, y2: ay + hi * dy, c: `is-line ${c}`, g: 0, ...more });
    }
    return out;
  }

  /* ============================================ chapter 23: which points are near? */
  register("vec-metrics", (fig) => {
    const W = 860, H = 400, BOX = [0, 0, W, H], O = [W / 2, H / 2], K = 300, R = 178, N = 4400;
    const ui = frame(fig, { title: "Three ways to be near" });
    const board = new Board(ui, W, H, { min: 600, grow: 1.15 });
    const show = facts(ui.stage);
    const plain = groups(29, N, W, H, [[0.17, 0.26, 70, 34, 0.5, 5], [0.44, 0.17, 80, 26, 0, 4], [0.76, 0.24, 62, 40, -0.4, 5], [0.9, 0.62, 40, 60, 0, 4], [0.62, 0.8, 95, 32, 0.1, 5], [0.3, 0.72, 60, 40, -0.6, 5], [0.08, 0.6, 30, 60, 0, 3], [0.55, 0.45, 60, 34, 0.7, 4]], 0.22).map(([x, y]) => [x - O[0], y - O[1]]);
    const round = plain.map(([x, y]) => { const l = Math.sqrt(x * x + y * y) || 1; return [(R * x) / l, (R * y) / l]; });
    const wave = plain.map(([x, y]) => (Math.atan2(y, x) + Math.PI) / (2 * Math.PI));
    const cloud = new Points(board, BOX, { palette: [...SCALE, "var(--vz-ok)"], size: 2.3, arc: 0.12 });
    let q = [132, -58], measure = "l2", unit = false;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = (a) => Math.sqrt(dot(a, a)) || 1e-9;
    const SCORE = { l2: (p) => d2(p, q), cos: (p) => -dot(p, q) / len(p) / len(q), ip: (p) => -dot(p, q) };

    function draw(move, instant) {
      const P = unit ? round : plain, X = (p) => p[0] + O[0], Y = (p) => p[1] + O[1], l = len(q), dir = [q[0] / l, q[1] / l];
      const order = (m) => { const score = P.map(SCORE[m]); return [range(N).sort((a, b) => score[a] - score[b]), score]; };
      const [list, score] = order(measure), rank = new Float32Array(N), near = new Set(best(N, K, (i) => d2(P[i], q)).map((e) => e[1]));
      list.forEach((i, r) => { rank[i] = r / N; });
      const top = list.slice(0, K), inTop = new Uint8Array(N);
      for (const i of top) inTop[i] = 1;
      cloud.set({ x: P.map((p) => X(p) / W), y: P.map((p) => Y(p) / H), c: rank.map((v, i) => (inTop[i] ? SHADES : shade((1 - v) ** 1.5))), size: rank.map((v, i) => (inTop[i] ? (unit ? 2.3 : 1.7) : unit ? 1.25 : 1.25 - 0.55 * v)), delay: wave }, { time: move ? 1.6 : 0.1, instant: instant || !move });

      // The shape that holds the best points: a circle, a cone, or everything behind a line.
      const shapes = [{ k: "ax", t: "line", x: 0, y: O[1], x2: W, y2: O[1], c: "is-axis is-hair", o: 0.6 }, { k: "ay", t: "line", x: O[0], y: 0, x2: O[0], y2: H, c: "is-axis is-hair", o: 0.6 }];
      const line = (k, seg, strong) => { if (seg) shapes.push({ k, t: "line", ...seg, c: `is-ok ${strong ? "is-line" : "is-hair"}`, g: strong ? 0.3 : 0 }); };
      for (const m of ["l2", "cos", "ip"]) {
        if (m !== measure && !unit) continue;
        const strong = m === measure, edge = m === measure ? score[top[K - 1]] : (([o, z]) => z[o[K - 1]])(order(m));
        if (m === "l2") shapes.push(...hoop("ring", X(q), Y(q), Math.sqrt(edge) + 2, `is-ok ${strong ? "is-bold" : "is-hair"}`, BOX, { g: strong ? 0.12 : 0 }));
        if (m === "cos") { const a = Math.atan2(q[1], q[0]), w = Math.acos(clamp(-edge, -1, 1)); [-w, w].forEach((e, i) => line(`c${i}`, within(BOX, ...O, Math.cos(a + e), Math.sin(a + e), 0), strong)); }
        if (m === "ip") line("level", within(BOX, O[0] - (dir[0] * edge) / l, O[1] - (dir[1] * edge) / l, -dir[1], dir[0]), strong);
      }
      shapes.push({ k: "arrow", t: "line", x: O[0], y: O[1], x2: X(q) - dir[0] * 13, y2: Y(q) - dir[1] * 13, c: "is-c5 is-bold", head: 10 });
      shapes.push({ k: "o", t: "dot", x: O[0], y: O[1], r: 3.5, c: "is-f is-c7", g: 0, z: 0 }, { k: "o0", t: "text", x: O[0] - 10, y: O[1] + 12, s: "0", c: "is-num", f: 12 });
      shapes.push({ k: "q", t: "dot", x: X(q), y: Y(q), r: 12, s: "q", f: 13, c: "is-f is-c5 is-grab", z: 1, g: 0.6, say: "the query q" });
      board.draw(shapes, instant || !move);
      show([["also in the Euclidean circle", `${top.filter((i) => near.has(i)).length}\u00a0of\u00a0${K}`, measure === "l2" || unit ? "is-ok" : ""]]);
      ui.setCaption(unit ? "With all vectors of length 1, the three measures agree, right down to the order of the points. The circle around q, the cone and the line all cut off the same arc."
        : measure === "l2" ? `The Euclidean distance is the familiar case: the ${K} points nearest to q (green) fill a circle around it. The other colours show how the rest compare, from yellow to blue.`
          : measure === "cos" ? `For the cosine, only the direction counts. It doesn't matter how far out a point is: the best ${K} fill a cone.`
            : `For the inner product, length counts as well. The best ${K} points lie far out in the direction of q, beyond a straight line. A point right next to q may not be one of them.`);
    }
    const tool = tools(ui);
    tool.toggle("Measure", [["l2", "Euclidean"], ["cos", "cosine"], ["ip", "inner product"]], measure, (m) => { measure = m; draw(true); });
    tool.toggle("Vectors", [["plain", "as they are"], ["unit", "all of length 1"]], "plain", (m) => { unit = m === "unit"; draw(true); });
    board.drag((key, x, y) => { q = [clamp(x, 14, W - 14) - O[0], clamp(y, 14, H - 14) - O[1]]; const l = len(q); if (l < 30) q = [(30 * q[0]) / l, (30 * q[1]) / l]; draw(false); });
    draw(false, true);
    board.follow(O[0] + q[0], true);                                   // a phone shows the part around q
  });

  /* ------------------------------------------------------------ k-means */
  register("kmeans", (fig) => {
    const W = 860, H = 400, PW = 606, BOX = [0, 0, PW, H], N = 9000, ROUNDS = 10, r = rng(77);
    const ui = frame(fig, { title: "k-means, round by round" }), caption = captions(ui);
    const board = new Board(ui, W, H, { min: 620, grow: 1.15 });
    const tell = facts(ui.stage);
    const P = groups(12, N, PW, H, [[0.15, 0.2, 44, 26, 0.6, 5], [0.42, 0.24, 34, 30, 0, 4], [0.8, 0.17, 60, 24, -0.2, 6], [0.2, 0.68, 34, 48, 0.3, 6], [0.5, 0.62, 52, 26, -0.5, 6], [0.82, 0.56, 30, 34, 0, 4], [0.68, 0.87, 62, 20, 0.1, 5], [0.36, 0.9, 34, 16, 0, 3]], 0.03);
    const xs = P.map((p) => p[0] / PW), ys = P.map((p) => p[1] / H), GREY = 8;
    const cloud = new Points(board, BOX, { palette: [...KINDS, mix("var(--vz-edge)", 80)], size: 1.95, under: true });
    let k = 6, start = null, film = null, record = {}, opening = true;
    const random = () => range(k, () => P[Math.floor(r() * N)].slice());

    // Lloyd's algorithm. The film has the centroids and the groups before and after each step.
    function lloyd(C) {
      const mean = (C, g) => P.reduce((a, p, i) => a + d2(p, C[g[i]]), 0) / N, nearestOf = (C) => Uint8Array.from(P, (p) => nearest(C, p));
      const frames = [{ C, g: null, round: 0, moved: 0, at: 0, hold: opening ? 3.5 : 1 }], loss = [];
      let g = null, moved = 0;
      for (let round = 1; round <= ROUNDS; round++) {
        const now = nearestOf(C);
        moved = g ? now.reduce((a, c, i) => a + (c !== g[i]), 0) : N;
        loss.push(mean(C, now));
        frames.push({ C, g: now, was: g, round, moved, step: "choose", at: loss.length });
        g = now;
        if (!moved) break;
        const sum = C.map(() => [0, 0, 0]);
        P.forEach((p, i) => { const s = sum[g[i]]; s[0] += p[0]; s[1] += p[1]; s[2]++; });
        const next = sum.map(([x, y, n], c) => (n ? [x / n, y / n] : C[c]));
        frames.push({ C: next, old: C, g, was: g, round, moved, step: "move", at: loss.length });
        C = next;
      }
      loss.push(mean(C, nearestOf(C)));
      frames.push({ C, g, was: g, round: loss.length - 1, moved, step: "end", at: loss.length });
      opening = false;
      return { frames, loss };
    }
    function make() {
      film = lloyd(start);
      const last = film.loss[film.loss.length - 1];
      film.before = record[k] || Infinity;                               // the best end of the earlier starts
      film.best = Math.min(last, film.before);
      return film.frames;
    }
    const show = (v) => comma(Math.round(v)), CX = PW + 52, CW = W - CX - 14;
    function draw(f, i, instant) {
      // A wave of colour goes out from each centroid.
      const reach = 230, g = f.g || new Uint8Array(N).fill(GREY), was = f.was || new Uint8Array(N).fill(GREY);
      board.clock(0, 0);
      cloud.set({ x: xs, y: ys, c: g, at: Float32Array.from(P, (p, j) => (f.step === "choose" ? 0.05 + 0.9 * Math.min(1, far(p, f.C[g[j]]) / reach) : 0)), was: { c: was } });
      board.clock(1, instant || f.step !== "choose" ? 0 : 0.8);
      const list = f.g ? borders(f.C, BOX).map(([a, b, x, y, x2, y2]) => ({ k: `e${a}-${b}`, t: "line", x, y, x2, y2, c: "is-line is-thin", o: 0.95, time: 0.8, ease: "io" })) : [];
      // The way of each centroid so far.
      for (let j = 1; j <= i; j++) { const q = film.frames[j]; if (q.step === "move") q.C.forEach((c, n) => { if (d2(c, q.old[n]) > 4) list.push({ k: `w${j}-${n}`, t: "line", x: q.old[n][0], y: q.old[n][1], x2: c[0], y2: c[1], c: `is-c${n} is-bold`, o: 0.8, start: [...q.old[n]], time: 0.8, ease: "io" }); }); }
      f.C.forEach((c, n) => list.push({ k: `c${n}`, t: "dot", x: c[0], y: c[1], r: 10.5, c: `is-f is-grab is-c${n}`, s: `${n + 1}`, f: 11.5, z: 1, g: f.step === "move" || !f.g ? 0.7 : 0.25, time: 0.8, ease: "io", say: `centroid ${n + 1}` }));
      // The mean squared distance, which never gets larger.
      const L = film.loss, top = Math.max(...L) * 1.08, C = chart({ k: "h", x: CX, y: 78, w: CW, h: 252, xs: [0, ROUNDS], ys: [0, top], xt: [0, 2, 4, 6, 8, 10], yt: [], xname: "rounds" }), pts = L.slice(0, Math.max(1, f.at)).map((v, j) => [C.X(j), C.Y(v)]);
      list.push(...C.shapes, { k: "t1", t: "text", x: CX, y: 18, s: "mean squared distance", c: "is-strong", a: "start", f: 13 });
      if (f.at) {
        const v = L[f.at - 1], before = f.at > 1 ? L[f.at - 2] : v;
        list.push({ k: "loss", t: "text", x: CX, y: 46, s: show(v), c: "is-num", f: 26, a: "start", ...(instant || f.step !== "choose" ? {} : { from: before, time: 0.8 }) });
        if (pts.length > 1) list.push(...curve("lc", pts, "is-c5 is-line is-bold"));
        pts.forEach(([x, y], j) => list.push({ k: `lp${j}`, t: "dot", x, y, r: j === pts.length - 1 ? 6 : 3.6, c: "is-f is-c5", g: j === pts.length - 1 ? 0.2 : 0, start: j ? [...pts[j - 1]] : [x, y] }));
        const lead = f.step === "end" ? film.best : film.before;
        if (film.before < Infinity) list.push({ k: "rec", t: "line", x: CX, y: C.Y(lead), x2: CX + CW, y2: C.Y(lead), c: "is-ok is-thin is-dash" }, { k: "rect", t: "text", x: CX + CW, y: C.Y(lead) + 14, s: `best so far: ${show(lead)}`, a: "end", c: "is-ok", f: 12 });
      }
      board.draw(list, instant);
      if (f.step === "end") record[k] = film.best;
      tell([["round", String(f.round)], ["points that changed colour", comma(f.moved)]]);
      const from = show(L[0]), to = show(L[L.length - 1]);
      caption(f.step !== "end" ? "The points take the colour of their nearest centroid, then the centroids move to the mean of their points. Since this may change which centroid is nearest, we start again."
        : `After ${f.round} rounds, ${f.moved ? "the" : "nothing changes any more. The"} mean squared distance ${from === to ? `is still ${to}` : `is down from ${from} to ${to}`}. ${film.before === Infinity ? "Another start might do better. You can also drag the centroids to where you'd put them yourself." : to === show(film.best) ? "None of the earlier starts did better." : `An earlier start did better, with ${show(film.best)}.`}`);
    }
    start = [[300, 60], [350, 120], [90, 90], [470, 60], [260, 300], [540, 330]];
    const player = new Player(fig, { frames: make(), interval: 1150, apply: draw });
    const again = (C, play) => { start = C; player.touched = true; player.setFrames(make()); if (play) player.play(); };
    board.drag((key, x, y, phase) => {
      const C = player.frames[player.i].C.map((c) => c.slice());
      C[+key.slice(1)] = [clamp(x, 8, PW - 8), clamp(y, 8, H - 8)];
      again(C, phase === "end");
    });
    const tool = tools(ui);
    tool.button("Another start", () => again(random(), true), "is-primary");
    tool.slider("Centroids", { min: 2, max: 8, value: k, format: String }, (v) => { k = v; again(random(), false); });
    player.playWhenVisible();
  });

  /* -------------------------------------------------- the inverted file */
  register("ivf-probe", (fig) => {
    const W = 860, H = 400, PW = 606, BOX = [0, 0, PW, H], N = 7000, LISTS = 40, K = 100, MOST = 12;
    const ui = frame(fig, { title: "Reading only the nearest lists" });
    const board = new Board(ui, W, H, { min: 620, grow: 1.15 });
    const P = groups(31, N, PW, H, [[0.16, 0.24, 46, 30, 0.5, 5], [0.47, 0.18, 60, 24, 0, 5], [0.8, 0.26, 44, 40, 0.3, 5], [0.27, 0.62, 50, 34, -0.5, 6], [0.58, 0.55, 40, 40, 0, 5], [0.86, 0.7, 36, 46, 0, 5], [0.5, 0.87, 74, 20, 0, 4], [0.1, 0.85, 30, 24, 0, 3]], 0.16);
    // The lists: some rounds of k-means, then each point goes into the list of its nearest centroid.
    const r = rng(8);
    let C = range(LISTS, () => P[Math.floor(r() * N)].slice()), list = null;
    for (let round = 0; round < 7; round++) {
      list = Uint8Array.from(P, (p) => nearest(C, p));
      const sum = C.map(() => [0, 0, 0]);
      P.forEach((p, i) => { const s = sum[list[i]]; s[0] += p[0]; s[1] += p[1]; s[2]++; });
      C = sum.map(([x, y, n], c) => (n ? [x / n, y / n] : C[c]));
    }
    list = Uint8Array.from(P, (p) => nearest(C, p));
    const members = C.map(() => []);
    P.forEach((_, i) => members[list[i]].push(i));
    const walls = borders(C, BOX), touch = C.map(() => []);
    for (const [a, b] of walls) { touch[a].push(b); touch[b].push(a); }
    // Neighbours get different colours.
    const tone = new Int8Array(LISTS).fill(-1);
    for (let c = 0; c < LISTS; c++) { const used = new Set(touch[c].map((b) => tone[b])); let t = c % 5; while (used.has([0, 1, 5, 3, 6][t])) t = (t + 1) % 5; tone[c] = [0, 1, 5, 3, 6][t]; }

    const order = (q) => range(LISTS).sort((a, b) => d2(C[a], q) - d2(C[b], q) || a - b);
    const truth = (q) => best(N, K, (i) => d2(P[i], q));
    // Recall and the share of the points that are read, on 300 queries near the points.
    const stat = range(MOST + 1, () => [0, 0]), QUERIES = 300;
    let first = null;
    for (let j = 0; j < QUERIES; j++) {
      const p = P[Math.floor(r() * N)], q = [clamp(p[0] + 12 * gauss(r), 0, PW), clamp(p[1] + 12 * gauss(r), 0, H)], o = order(q), place = new Uint8Array(LISTS);
      o.forEach((c, i) => { place[c] = i + 1; });
      const T = truth(q), found = (n) => T.filter(([, i]) => place[list[i]] <= n).length;
      let read = 0;
      if (!first && Math.abs(q[0] - PW / 2) < 160 && Math.abs(q[1] - H / 2) < 90 && found(1) < 62 && found(1) > 45 && found(3) > 90) first = q;      // a query near a border
      for (let n = 1; n <= MOST; n++) { read += members[o[n - 1]].length; stat[n][0] += found(n) / K / QUERIES; stat[n][1] += read / N / QUERIES; }
    }

    const DIM = 8, cloud = new Points(board, BOX, { palette: [...KINDS, mix("var(--vz-edge)", 60)], size: 1.9, under: true });
    const xs = P.map((p) => p[0] / PW), ys = P.map((p) => p[1] / H), CX = PW + 58, CW = W - CX - 16;
    let q = first || [329, 171], n = 1, was = new Uint8Array(N).fill(DIM), clock = 0;
    function draw(instant) {
      const o = order(q), open = new Uint8Array(LISTS);
      for (let i = 0; i < n; i++) open[o[i]] = 1;
      const T = truth(q), radius = Math.sqrt(T[K - 1][0]), hit = T.filter(([, i]) => open[list[i]]).length, reach = far(C[o[n - 1]], q) + 90, now = Uint8Array.from(list, (c) => (open[c] ? tone[c] : DIM));
      const read = o.slice(0, n).reduce((a, c) => a + members[c].length, 0);
      if (instant) { board.clock(0, 0); clock = 0; }
      cloud.set({ x: xs, y: ys, c: now, size: Float32Array.from(now, (c) => (c === DIM ? 0.95 : 1.2)), at: instant ? new Float32Array(N).fill(-1) : Float32Array.from(P, (p) => 0.9 * Math.min(1, far(p, q) / reach)), was: { c: was } });
      if (!instant) { board.clock(0, 0); clock = 1; board.clock(1, 0.7); }
      was = now;
      const L = walls.map(([a, b, x, y, x2, y2]) => ({ k: `e${a}-${b}`, t: "line", x, y, x2, y2, c: open[a] || open[b] ? "is-c5 is-thin" : "is-line is-hair", o: open[a] || open[b] ? 0.9 : 0.55, g: 0 }));
      o.slice(0, n).forEach((c) => L.push({ k: `l${c}`, t: "line", x: q[0], y: q[1], x2: C[c][0], y2: C[c][1], c: "is-c5 is-line", start: [...q], time: 0.5, ease: "out" }));
      C.forEach((c, i) => L.push({ k: `c${i}`, t: "dot", x: c[0], y: c[1], r: open[i] ? 5.5 : 3.6, c: open[i] ? "is-f is-c5" : "is-f is-c7", g: open[i] ? 0.3 : 0, z: 0.3, o: open[i] ? 1 : 0.7 }));
      L.push({ k: "near", t: "dot", x: q[0], y: q[1], r: radius + 3, c: "is-ring", g: 0, z: 0 });
      T.forEach(([, i], j) => { const ok = open[list[i]]; L.push({ k: `t${j}`, t: "dot", x: P[i][0], y: P[i][1], r: ok ? 2.4 : 3, c: `${ok ? "is-ok" : "is-bad"} is-f`, g: ok ? 0.06 : 0.14, z: 0.2 }); });
      L.push({ k: "q", t: "dot", x: q[0], y: q[1], r: 11.5, s: "q", f: 13, c: "is-f is-c5 is-grab", z: 1, g: 0.5, say: "the query q" });
      // The chart: how many lists are enough?
      const A = chart({ k: "h", x: CX, y: 90, w: CW, h: 230, xs: [1, MOST], ys: [0, 1], xt: [1, 4, 8, 12], yt: [0, 0.5, 1], yf: (v) => `${v * 100}\u202f%`, xname: "nprobe" }), line = (k) => range(MOST, (i) => [A.X(i + 1), A.Y(stat[i + 1][k])]);
      L.push(...A.shapes, ...curve("rec", line(0), "is-ok is-line is-bold", { g: 0.1 }), ...curve("read", line(1), "is-c0 is-line is-bold", { g: 0.1 }));
      L.push({ k: "tq", t: "text", x: CX - 34, y: 12, a: "start", s: `averages of ${QUERIES} queries`, f: 12.5 });
      L.push({ k: "tr", t: "text", x: CX - 34, y: 38, a: "start", s: `recall@${K}`, c: "is-ok is-strong", f: 13 }, { k: "vr", t: "text", x: W - 16, y: 38, a: "end", s: pct(100 * stat[n][0]), c: "is-ok is-num", f: 15 });
      L.push({ k: "ts", t: "text", x: CX - 34, y: 62, a: "start", s: "points read", c: "is-c0 is-strong", f: 13 }, { k: "vs", t: "text", x: W - 16, y: 62, a: "end", s: pct(100 * stat[n][1]), c: "is-c0 is-num", f: 15 });
      L.push({ k: "pr", t: "dot", x: A.X(n), y: A.Y(stat[n][0]), r: 6, c: "is-ok is-f", g: 0.3 }, { k: "ps", t: "dot", x: A.X(n), y: A.Y(stat[n][1]), r: 6, c: "is-c0 is-f", g: 0.2 });
      board.draw(L, instant);
      ui.setCaption(`We've read ${n === 1 ? "just one list" : `the ${n} nearest lists`}, with ${comma(read)} of the ${comma(N)} points, and found **${hit === K ? "all" : hit} of the ${K} nearest** (green). ${hit === K ? "There's nothing left to find in the other lists." : `The ${K - hit === 1 ? "last one (red) is" : `other ${K - hit} (red) are`} on the wrong side of a border.`}`);
    }
    board.drag((key, x, y) => { q = [clamp(x, 4, PW - 4), clamp(y, 4, H - 4)]; draw(true); });
    tools(ui).slider("nprobe", { min: 1, max: MOST, value: n, format: (v) => `${v} of ${LISTS}` }, (v) => { n = v; draw(false); });
    draw(true);
  });

  /* ------------------------------------------------------------ k-d tree */
  /* The points are coloured by their place in the array. std::nth_element puts the points of the left half into the
     left half of the array, so with each depth the colours sort themselves into smaller and smaller cells. */
  register("kdtree", (fig) => {
    const W = 860, H = 416, PH = 356, BOX = [0, 0, W, PH], N = 3000, LEAF = 12, K = 30, SY = PH + 22, SH = 20;
    const ui = frame(fig, { title: "A k-d tree at work" }), caption = captions(ui);
    const board = new Board(ui, W, H, { min: 620, grow: 1.15 });
    const show = facts(ui.stage);
    const P = groups(5, N, W, PH, [[0.2, 0.3, 90, 50, 0.4, 5], [0.55, 0.65, 110, 50, -0.3, 6], [0.84, 0.3, 60, 60, 0, 4]], 0.45, 5);
    // The tree, as in the chapter: ranges of the array, the median in the middle, x and y in turn.
    const order = range(N), nodes = [], place = [];
    let level = [{ lo: 0, hi: N, box: [...BOX], depth: 0, id: -1 }];
    const snapshot = () => { const at = new Uint16Array(N); order.forEach((p, i) => { at[p] = i; }); place.push(at); };
    snapshot();
    for (let depth = 0; level.length; depth++) {
      const next = [];
      for (const q of level) {
        if (q.hi - q.lo <= LEAF) { q.leaf = true; nodes.push(q); q.id = nodes.length - 1; continue; }
        const axis = depth % 2, mid = q.lo + ((q.hi - q.lo) >> 1), part = order.slice(q.lo, q.hi).sort((a, b) => P[a][axis] - P[b][axis] || a - b);
        part.forEach((p, i) => { order[q.lo + i] = p; });
        const v = P[order[mid]][axis], [x, y, w, h] = q.box;
        Object.assign(q, { axis, mid, v });
        nodes.push(q);
        q.id = nodes.length - 1;
        q.left = { lo: q.lo, hi: mid, depth: depth + 1, box: axis ? [x, y, w, v - y] : [x, y, v - x, h] };
        q.right = { lo: mid + 1, hi: q.hi, depth: depth + 1, box: axis ? [x, v, w, y + h - v] : [v, y, x + w - v, h] };
        next.push(q.left, q.right);
      }
      if (next.length) snapshot();
      level = next;
    }
    const root = nodes[0], DEEP = place.length - 1, inner = nodes.filter((q) => !q.leaf);
    const walls = new Lines(board, range(DEEP, (d) => [mix("var(--fg)", 84 - 9 * d), Math.max(0.7, 2.6 - 0.3 * d)]), { fade: 0.05 });
    {
      const ends = [], kind = [], from = [], to = [];
      for (const q of inner) {
        const [x, y, w, h] = q.box, c = q.axis ? P[order[q.mid]][0] : P[order[q.mid]][1];        // a line grows from its median point to both sides
        for (const e of [0, 1]) { if (q.axis) ends.push(c, q.v, e ? x + w : x, q.v); else ends.push(q.v, c, q.v, e ? y + h : y); kind.push(q.depth); from.push(q.depth + 0.1); to.push(q.depth + 0.95); }
      }
      walls.set({ ends, kind, from, to });
    }
    const DIM = SHADES, HIT = SHADES + 1, cloud = new Points(board, BOX, { palette: [...SCALE, mix("var(--vz-edge)", 46), "var(--vz-ok)"], size: 2 });
    const xs = P.map((p) => p[0] / W), ys = P.map((p) => p[1] / PH);

    // The search. Each step says what it does, and which part of the array is finished.
    function search(q) {
      const steps = [], heap = [], read = [], skipped = [], state = (extra) => steps.push({ ...extra, r: heap.length === K ? Math.sqrt(heap[K - 1][0]) : 0, read: read.slice(), skipped: skipped.slice(), top: heap.map((e) => e[1]) });
      const offer = (i) => { const p = order[i], e = [d2(P[p], q), p]; read.push(i); let j = heap.length; while (j && (heap[j - 1][0] > e[0])) j--; heap.splice(j, 0, e); if (heap.length > K) heap.pop(); };
      const worth = (d) => heap.length < K || d * d <= heap[K - 1][0];
      (function visit(n) {
        if (n.leaf) { for (let i = n.lo; i < n.hi; i++) offer(i); state({ t: "leaf", n }); return; }
        if (!heap.length) state({ t: "down", n });        // only the first way down is shown step by step
        const d = q[n.axis] - n.v, [near, away] = d < 0 ? [n.left, n.right] : [n.right, n.left];
        offer(n.mid);
        visit(near);
        if (worth(d)) { if (heap.length === K) state({ t: "other", n, away, d: Math.abs(d) }); visit(away); } else { skipped.push([away.lo, away.hi, away.box]); state({ t: "skip", n, away, d: Math.abs(d) }); }
      })(root);
      state({ t: "end", n: root });
      return steps;
    }
    let q = [352, 214], steps = search(q);
    const make = () => {                                               // the first step of each caption stays longer, so there's time to read it
      const circle = steps.find((s) => s.r);
      return [...range(DEEP + 1, (d) => ({ t: "build", d, hold: d === 0 ? 2 : d === DEEP ? 2.5 : 1 })), { t: "ask", hold: 6 }, ...steps.map((s) => (s.t === "down" ? { ...s, hold: 2 } : s === circle ? { ...s, hold: 3 } : s))];
    };

    const SW = 120, strip = range(SW), sx = (i) => (i / N) * W;
    function draw(f, i, instant) {
      const build = f.t === "build", at = build ? place[f.d] : place[DEEP], hot = new Uint8Array(N), cut = new Uint8Array(N), top = new Set(f.top || []);
      if (!build) { for (const j of f.read || []) hot[j] = 1; for (const [lo, hi] of f.skipped || []) for (let j = lo; j < hi; j++) cut[j] = 1; }
      const c = Array.from(P, (_, p) => (top.has(p) ? HIT : cut[at[p]] ? DIM : f.d === 0 ? DIM : shade(at[p] / N)));
      cloud.set({ x: xs, y: ys, c, size: Array.from(P, (_, p) => (top.has(p) ? 2 : cut[at[p]] ? 0.8 : hot[at[p]] ? 1.7 : 1.1)) }, { time: 0.1, instant: true });
      board.clock(build ? f.d : DEEP, instant ? 0 : 0.7);
      const L = [];
      // The array, in the colours of its places.
      const cuts = build ? f.d : DEEP;
      strip.forEach((j) => { const lo = Math.floor((j * N) / SW), hi = Math.floor(((j + 1) * N) / SW), gone = !build && cut.subarray(lo, hi).every((v) => v), some = !build && hot.subarray(lo, hi).some((v) => v); L.push({ k: `s${j}`, t: "cell", x: sx((lo + hi) / 2), y: SY + SH / 2, w: W / SW + 0.4, h: some ? SH + 8 : SH, r: 0, c: `bd-flat ${build && f.d === 0 ? "is-slot" : gone ? "is-done" : "is-v is-f"}`, v: j / (SW - 1), o: gone ? 0.35 : 1, g: some ? 0.25 : 0 }); });
      for (const n of inner) if (n.depth < Math.min(cuts, 5)) L.push({ k: `m${n.lo}-${n.hi}`, t: "line", x: sx(n.mid), y: SY - 7, x2: sx(n.mid), y2: SY + SH + (n.depth < 2 ? 7 : 3), c: n.depth < 2 ? "is-strong" : "is-hair" });
      L.push({ k: "an", t: "text", x: 0, y: SY - 12, a: "start", s: "array of points", f: 11.5 });
      if (!build) {
        const n = f.t === "skip" || f.t === "other" ? f.away : f.n || root, [x, y, w, h] = n.box;
        if (f.t !== "ask" && f.t !== "end") L.push({ k: "box", t: "area", x, y, w, h, r: 2, c: f.t === "skip" ? "is-bad is-soft" : "is-cur is-line", g: 0, z: 0, time: 0.45, ease: "io" }, { k: "bar", t: "area", x: sx(n.lo) - 1, y: SY - 5, w: sx(n.hi) - sx(n.lo) + 2, h: SH + 10, r: 3, c: f.t === "skip" ? "is-bad is-line" : "is-cur is-line", g: 0, z: 0, time: 0.45, ease: "io" });
        if (f.r) L.push({ k: "ring", t: "dot", x: q[0], y: q[1], r: f.r, c: "is-ok is-ring", g: 0.2, z: 0, time: 0.45 });
        if (f.t === "skip" || f.t === "other") { const m = f.n; L.push(m.axis ? { k: "gap", t: "line", x: q[0], y: q[1], x2: q[0], y2: m.v, c: f.t === "skip" ? "is-bad is-bold" : "is-ok is-bold" } : { k: "gap", t: "line", x: q[0], y: q[1], x2: m.v, y2: q[1], c: f.t === "skip" ? "is-bad is-bold" : "is-ok is-bold" }); }
        L.push({ k: "q", t: "dot", x: q[0], y: q[1], r: 11, s: "q", f: 13, c: "is-f is-c5 is-grab", z: 1, g: 0.5, say: "the query q" });
      }
      board.draw(L, instant);
      const done = (f.read || []).length;
      show(build ? [["points", comma(N)], ["depth", `${f.d}`], ["cells", comma(2 ** f.d)]] : [["distances computed", comma(done), "is-ok"], ["points skipped", comma((f.skipped || []).reduce((a, [lo, hi]) => a + hi - lo, 0))]]);
      caption(build ? `We split the points in half at the median of x, each half at the median of y, and so on, until no cell has more than ${LEAF}. The strip at the bottom is the array. Every cell is one piece of it.`
        : f.t === "end" ? `These really are the ${K} nearest points, although we've computed only ${comma(done)} of the ${comma(N)} distances. You can drag q to see how much this depends on where we search.`
          : f.r ? `The circle goes through the ${K}th best point so far. If a split lies outside, so do all points behind it and we can skip them. Otherwise we have to look there as well.`
            : `Now let's look for the ${K} points nearest to q. We go straight down to the cell of q, compute the distances to all of its points and leave the other side of every split for later.`);
    }
    const player = new Player(fig, { frames: make(), interval: 950, apply: draw });
    board.drag((key, x, y) => { q = [clamp(x, 4, W - 4), clamp(y, 4, PH - 4)]; steps = search(q); player.touched = true; player.pause(); player.setFrames(make()); player.go(player.frames.length - 1, true); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------ several accumulators */
  /* A model of one FMA unit: one FMA can start in each cycle, and its result is ready 4 cycles later. An FMA also waits
     for the FMA before it that adds to the same sum. The core has two such units, but it can't load the values fast
     enough for both. */
  register("fma-accumulators", (fig) => {
    const W = 860, H = 404, N = 16, LAT = 4, MOST = 64;
    const ui = frame(fig, { title: "Dependency chains in the FMA unit" }), caption = captions(ui);
    const board = new Board(ui, W, H, { min: 640, grow: 1.15 });
    const TONE = [0, 5, 2, 6, 1, 3, 4, 7];
    const PLANS = [[1, 524], [2, 269], [4, 162], [8, 165]].map(([k, ns]) => {
      const at = [];
      for (let i = 0; i < N; i++) at.push(Math.max(i ? at[i - 1] + 1 : 0, i >= k ? at[i - k] + LAT : 0));
      return { k, ns, at, end: at[N - 1] + LAT };
    });
    const frames = PLANS.flatMap((p, r) => range(p.end + 1, (t) => ({ r, t, hold: t === 0 ? (r ? 6 : 9) : t === p.end ? 12 : 1 })));
    const first = PLANS.map((_, r) => frames.findIndex((f) => f.r === r));

    const PX = 424, PW = 58, PY = 96, BX = 730, BW = 112, X0 = 78, CW = 9.4, RY = (r) => 251 + 42 * r;
    let tool = null;
    function draw(f, i, instant) {
      const p = PLANS[f.r], { k, at, end } = p, { t } = f, L = [], step = { time: instant ? 0 : 0.17, ease: "lin" };
      const started = at.filter((s) => s < t || (s === t && t < end)).length, per = N / k, bh = Math.min(38, 146 / k - 3), top = PY + 8 - (k * (bh + 3) - 3) / 2;
      // The unit: four steps, and a new FMA can come in while the others are still inside.
      L.push({ k: "pipe", t: "area", x: PX, y: PY - 33, w: 4 * PW, h: 66, r: 16, c: "is-c5", g: 0, z: 0.4 });
      range(3).forEach((j) => L.push({ k: `pl${j}`, t: "line", x: PX + (j + 1) * PW, y: PY - 24, x2: PX + (j + 1) * PW, y2: PY + 24, c: "is-hair is-dash" }));
      L.push({ k: "pn", t: "text", x: PX + 2 * PW, y: PY - 48, s: "FMA unit: latency 4 cycles, one start per cycle", c: "is-strong", f: 13 });
      L.push({ k: "qn", t: "text", x: 8, y: PY - 48, a: "start", s: started < N ? "remaining FMAs" : "no FMAs left", c: "is-strong", f: 13 });
      L.push({ k: "sn", t: "text", x: BX, y: 13, a: "start", s: plural(k, "sum"), c: "is-strong", f: 13 });
      // The result goes back to the entrance.
      const wait = started < N && t < end && started >= k && at[started - k] + LAT > t + 1;
      L.push({ k: "back", t: "path", d: `M${BX + BW / 2} ${PY + 85}L${BX + BW / 2} ${PY + 89}Q${BX + BW / 2} ${PY + 97} ${BX + BW / 2 - 8} ${PY + 97}L${PX - 7} ${PY + 97}Q${PX - 15} ${PY + 97} ${PX - 15} ${PY + 89}L${PX - 15} ${PY + 24}`, c: wait ? "is-bad is-dash" : "is-dash", o: wait ? 1 : 0.6, head: 9 });
      L.push({ k: "bt", t: "text", x: PX + 2, y: PY + 80, a: "start", s: "input of the next FMA in the chain", c: wait ? "is-bad" : "", f: 12.5 });
      // The sums, with a place for each of their FMAs.
      const sums = range(k, (j) => top + j * (bh + 3) + bh / 2), place = (i) => { const w = (BW - 28) / per; return [BX + 28 + (Math.floor(i / k) + 0.5) * w, sums[i % k], w - 1.5, Math.min(bh - 6, 22)]; };
      sums.forEach((y, j) => L.push({ k: `s${k}-${j}`, t: "area", x: BX - 4, y: y - bh / 2, w: BW + 6, h: bh, r: 5, c: "bd-flat is-soft is-line", g: 0, z: 0 }, { k: `sl${k}-${j}`, t: "text", x: BX + 11, y, s: `s${j}`, c: `is-code is-c${TONE[j]}`, f: Math.min(14, bh) }));
      range(N).forEach((n) => {
        const c = `is-f is-c${TONE[n % k]}`, age = t - at[n], key = `f${n}`;
        if (n >= started) L.push({ k: key, t: "cell", x: PX - 26 - 26 * (n - started), y: PY, w: 21, h: 34, r: 5, c, s: `${n}`, f: 11.5, g: 0, o: 0.92, ...step });
        else if (age < LAT) L.push({ k: key, t: "cell", x: PX + (age + 0.5) * PW, y: PY, w: 34, h: 40, r: 8, c, s: `${n}`, f: 14, g: 0.3, z: 0.8, ...step });
        else { const [x, y, w, h] = place(n); L.push({ k: key, t: "cell", x, y, w, h, r: 2, c, g: 0, z: 0.2, time: instant ? 0 : 0.34, ease: "io" }); }
      });
      // One line of cycles for each number of sums.
      L.push({ k: "h1", t: "text", x: X0, y: 216, a: "start", s: "cycles in which an FMA starts", c: "is-strong", f: 13 }, { k: "h2", t: "text", x: W - 8, y: 216, a: "end", s: "measured with 4096 values", c: "is-strong", f: 13 });
      PLANS.forEach((q, r) => {
        const y = RY(r), on = r === f.r, upto = on ? t : r < f.r ? q.end : -1;
        L.push({ k: `hit${r}`, t: "area", x: 0, y: y - 19, w: W, h: 38, r: 8, c: on ? "is-soft is-c5 is-pick" : "is-bare is-pick", g: 0, z: 0, say: plural(q.k, "sum") });
        L.push({ k: `rn${r}`, t: "text", x: 10, y, a: "start", s: plural(q.k, "sum"), c: on ? "is-strong is-c5" : "is-strong", f: 13.5 });
        L.push({ k: `base${r}`, t: "line", x: X0, y: y + 12, x2: X0 + CW * (upto < 0 ? MOST : q.end), y2: y + 12, c: "is-axis", o: upto < 0 ? 0.35 : 1 });
        q.at.forEach((s, n) => { if (s < upto || s === upto && upto < q.end) L.push({ k: `c${r}-${n}`, t: "cell", x: X0 + (s + 0.5) * CW, y, w: CW - 1.4, h: 18, r: 2, c: `is-f is-c${TONE[n % q.k]}`, g: on && s === upto ? 0.3 : 0, o: on || r < f.r ? 1 : 0.5 }); });
        if (upto >= q.end) L.push({ k: `e${r}`, t: "text", x: X0 + CW * q.end + 9, y, a: "start", s: `${q.end} cycles`, c: r >= 2 ? "is-ok is-num" : "is-num", f: 14.5 }, { k: `m${r}`, t: "text", x: W - 8, y, a: "end", s: `${q.ns} ns`, c: r >= 2 ? "is-ok is-num" : "is-num", f: 14.5 });
      });
      if (t < end) L.push({ k: "now", t: "line", x: X0 + (t + 0.5) * CW, y: RY(f.r) - 17, x2: X0 + (t + 0.5) * CW, y2: RY(f.r) + 17, c: "is-cur", g: 0.3, ...step });
      board.draw(L, instant);
      if (tool) tool.set(String(k));
      caption(["With a single sum, the 16 FMAs for 128 values form one long chain. An FMA can't start until the previous one has finished, leaving three of the four places in the unit empty.",
        "Two sums split the chain in two, with the even-numbered FMAs adding to s0 and the others to s1. Since the unit can work on both halves at once, only two places remain empty.",
        "With four sums, s0 is ready just in time for FMA 4. An FMA can start in every cycle, which keeps the unit full.",
        "Eight FMAs could now run at once, but the unit has only four places. The measured time doesn't improve either, since the core can't load enough values for its second unit."][f.r]);
    }
    const player = new Player(fig, { frames, interval: 170, apply: draw });
    const jump = (r) => { player.touched = true; player.pause(); player.go(first[r], true); player.play(); };
    board.pick((key) => { if (key.startsWith("hit")) jump(+key.slice(3)); });
    tool = tools(ui).toggle("Sums", PLANS.map((p) => [String(p.k), String(p.k)]), "1", (k) => jump(PLANS.findIndex((p) => String(p.k) === k)));
    player.playWhenVisible();
  });

  /* ------------------------------------------------ product quantization */
  register("pq-adc", (fig) => {
    const W = 860, H = 442, PARTS = 4, K = 8, N = 520, PW = 197, GAP = 24, PY = 38, PH = 150, UX = 14, UY = (UX * PH) / PW;
    const ui = frame(fig, { title: "From 8 numbers to 12 bits" }), caption = captions(ui);
    const board = new Board(ui, W, H, { min: 640, grow: 1.15 });
    const left = (j) => j * (PW + GAP), X = (j, v) => left(j) + (v / UX) * PW, Y = (v) => PY + PH - (v / UY) * PH;
    // The part of the training vectors that each plane shows, and k-means on it.
    const BLOBS = [
      [[0.2, 0.25, 1.1, 0.7, 0.4, 3], [0.7, 0.2, 1.4, 0.6, 0, 3], [0.45, 0.6, 1.0, 1.0, 0, 3], [0.85, 0.65, 0.8, 1.2, 0, 3], [0.15, 0.8, 1.0, 0.7, 0, 2]],
      [[0.3, 0.5, 2.6, 0.7, 0.8, 5], [0.75, 0.3, 1.0, 1.0, 0, 3], [0.8, 0.8, 1.2, 0.6, 0, 3], [0.15, 0.15, 0.8, 0.8, 0, 2]],
      [[0.5, 0.5, 3.0, 0.8, -0.6, 6], [0.2, 0.2, 1.0, 0.7, 0, 2], [0.82, 0.82, 0.9, 0.8, 0, 3]],
      [[0.25, 0.3, 1.2, 0.8, 0, 3], [0.6, 0.65, 1.3, 1.3, 0, 4], [0.85, 0.2, 0.9, 0.9, 0, 3], [0.2, 0.82, 1.2, 0.6, 0, 3]],
    ];
    const data = BLOBS.map((b, j) => groups(40 + j, N, UX, UY, b, 0.12, 0.35)), r = rng(91);
    const books = data.map((P) => {
      const C = [P[Math.floor(r() * N)].slice()];                          // k-means++, then Lloyd's rounds
      while (C.length < K) { const w = P.map((p) => Math.min(...C.map((c) => d2(c, p)))), all = w.reduce((a, b) => a + b, 0); let u = r() * all, i = 0; while (u > w[i]) u -= w[i++]; C.push(P[i].slice()); }
      for (let round = 0; round < 12; round++) { const sum = C.map(() => [0, 0, 0]); for (const p of P) { const s = sum[nearest(C, p)]; s[0] += p[0]; s[1] += p[1]; s[2]++; } sum.forEach(([x, y, n], c) => { if (n) C[c] = [x / n, y / n]; }); }
      return C.sort((a, b) => a[0] - b[0]);
    });
    const walls = books.map((C) => borders(C, [0, 0, UX, UY])), cell = data.map((P, j) => P.map((p) => nearest(books[j], p)));
    const cloud = new Points(board, [0, 0, W, H], { palette: [...KINDS, mix("var(--vz-edge)", 95)], size: 1.9, under: true });
    const cx = data.flatMap((P, j) => P.map((p) => X(j, p[0]) / W)), cy = data.flatMap((P) => P.map((p) => Y(p[1]) / H)), cc = cell.flat(), reach = data.flatMap((P, j) => P.map((p, i) => 0.05 + 0.9 * Math.min(1, far(p, books[j][cell[j][i]]) / 4)));

    // Six vectors: x, which the reader can move, and five others that we only know as codes.
    const vec = (seed) => { const u = rng(seed); return range(PARTS, (j) => data[j][Math.floor(u() * N)].slice()); };
    let x = [[4.4, 8.4], [9.6, 8.8], [5.1, 6.1], [10.9, 3.6]], q = [[7.4, 7.2], [8.2, 6.2], [7.6, 7.4], [8.2, 5.8]];
    const others = [3, 8, 14, 19, 27].map(vec), NAMES = ["x", "a", "b", "c", "d", "e"];
    const encode = (v) => v.map((p, j) => nearest(books[j], p)), true2 = (v) => v.reduce((a, p, j) => a + d2(p, q[j]), 0);
    const FILM = ["cut", "book", "code", "query", "sum", "more"];

    function draw(name, i, instant) {
      const L = [], code = encode(x), table = books.map((C, j) => C.map((c) => Math.round(d2(c, q[j])))), after = (s) => i >= FILM.indexOf(s), now = (s) => name === s && !instant;
      board.clock(0, 0);
      cloud.set({ x: cx, y: cy, c: after("book") ? cc : cc.map(() => 8), at: name === "book" ? reach : reach.map(() => -1), was: { c: cc.map(() => 8) } });
      board.clock(1, now("book") ? 1 : 0);
      for (let j = 0; j < PARTS; j++) {
        const x0 = left(j), C = books[j], at = [X(j, x[j][0]), Y(x[j][1])], c = code[j], w = PW / K;
        L.push({ k: `p${j}`, t: "area", x: x0, y: PY, w: PW, h: PH, r: 8, c: "is-line", g: 0, z: 0 });
        // The two numbers of the part, above its plane.
        x[j].forEach((v, e) => L.push({ k: `v${j}${e}`, t: "cell", x: x0 + PW / 2 + (e ? 27 : -27), y: 17, w: 50, h: 25, r: 5, c: after("code") ? "is-slot" : "is-c1", s: v.toFixed(1), f: 13, g: 0 }));
        if (after("book")) {
          walls[j].forEach(([a, b, p, s, u, t]) => L.push({ k: `w${j}-${a}-${b}`, t: "line", x: X(j, p), y: Y(s), x2: X(j, u), y2: Y(t), c: "is-line is-hair", o: 0.8 }));
          if (after("query")) L.push({ k: `ql${j}`, t: "line", x: X(j, q[j][0]), y: Y(q[j][1]), x2: X(j, C[c][0]), y2: Y(C[c][1]), c: `is-c${c} is-bold`, g: 0.1 });
          C.forEach((p, e) => L.push({ k: `c${j}-${e}`, t: "dot", x: X(j, p[0]), y: Y(p[1]), r: after("code") && e === c ? 10.5 : 8, c: `is-f is-c${e}`, s: `${e}`, f: 11, g: after("code") && e === c ? 0.3 : 0, z: 0.5, ...(name === "book" ? { delay: 0.05 * e } : {}) }));
        }
        if (after("code")) L.push({ k: `sn${j}`, t: "line", x: at[0], y: at[1], x2: X(j, C[c][0]), y2: Y(C[c][1]), c: "is-c1 is-dash", start: [...at] });
        L.push({ k: `x${j}`, t: "dot", x: at[0], y: at[1], r: 9, s: "x", f: 12, c: "is-f is-c1 is-grab", z: 0.9, g: after("code") ? 0 : 0.35, o: after("code") ? 0.85 : 1, say: `part ${j} of x` });
        if (after("query")) L.push({ k: `q${j}`, t: "dot", x: X(j, q[j][0]), y: Y(q[j][1]), r: 9.5, s: "q", f: 12, c: "is-f is-c5 is-grab", z: 1, g: 0.4, say: `part ${j} of the query` });
        // The code of the part, and the table of the distances from q to all of the centroids.
        if (after("code")) L.push({ k: `k${j}`, t: "cell", x: x0 + PW / 2, y: 207, w: 40, h: 27, r: 6, c: `is-f is-c${c}`, s: `${c}`, f: 15, g: name === "code" ? 0.3 : 0, ...(now("code") ? { start: [X(j, C[c][0]), Y(C[c][1]), 20, 20], delay: 0.35, time: 0.6, ease: "io" } : {}) });
        if (after("query")) table[j].forEach((v, e) => { const on = after("sum") && e === c; L.push({ k: `t${j}-${e}`, t: "cell", x: x0 + (e + 0.5) * w, y: 246, w: w - 2, h: on ? 30 : 25, r: 4, c: on || !after("sum") ? `is-f is-c${e}` : `is-c${e}`, s: `${v}`, f: v > 99 ? 10 : 12, g: on ? 0.3 : 0, o: !after("sum") || on ? 1 : 0.75, ...(now("query") ? { start: [X(j, C[e][0]), Y(C[e][1]), 16, 16], delay: 0.04 * e, time: 0.7, ease: "io" } : {}) }); });
      }
      // The six vectors in memory: first their numbers, then only their codes. A bar has one piece for each part.
      {
        const all = [x, ...others].map((v, n) => { const k = encode(v), parts = k.map((c, j) => table[j][c]); return { n, v, k, parts, sum: parts.reduce((a, b) => a + b, 0), exact: true2(v) }; });
        const list = after("more") ? all.slice().sort((a, b) => a.sum - b.sum || a.n - b.n) : all, most = Math.max(...all.map((e) => Math.max(e.sum, e.exact))), scale = 410 / Math.max(120, most), B0 = 180, rh = 25, shown = after("more") ? 6 : after("sum") ? 1 : 0;
        L.push({ k: "h0", t: "text", x: 38, y: 284, a: "start", s: after("code") ? "in memory" : "in memory: x and five other vectors", c: "is-strong", f: 12.5 });
        if (shown) L.push({ k: "h1", t: "text", x: B0, y: 284, a: "start", s: "sum of the 4 table entries (line: true squared distance)", c: "is-strong", f: 12.5 });
        list.forEach((e, row) => {
          const y = 304 + rh * row, id = NAMES[e.n], fresh = name === "sum" ? now("sum") : now("more") && e.n > 0;
          L.push({ k: `n${id}`, t: "text", x: 14, y, s: id, c: `is-strong ${e.n ? "" : "is-c1"}`, f: 14 });
          if (!after("code")) { e.v.forEach((p, j) => p.forEach((v, o) => L.push({ k: `m${id}${j}${o}`, t: "cell", x: 58 + 44 * (2 * j + o), y, w: 41, h: 20, r: 4, c: e.n ? "is-mono" : "is-c1 is-mono", s: v.toFixed(1), f: 11.5, g: 0 }))); return; }
          e.k.forEach((c, j) => L.push({ k: `o${id}${j}`, t: "cell", x: 50 + 27 * j, y, w: 24, h: 20, r: 4, c: `is-f is-c${c}`, s: `${c}`, f: 12, g: 0, ...(now("code") ? { start: [80 + 88 * j, y, 84, 20], delay: 0.8 + 0.06 * row, time: 0.6, ease: "io" } : {}) }));
          if (row >= shown && !after("more")) return;
          let s = 0;
          e.parts.forEach((v, j) => { const w = Math.max(1.5, v * scale - 1.5), at = B0 + s * scale; L.push({ k: `b${id}${j}`, t: "cell", x: at + w / 2, y, w, h: 18, r: 3, c: `is-f is-c${e.k[j]}`, s: w > 20 ? `${v}` : "", f: 11, g: 0, ...(fresh ? { start: [left(j) + (e.k[j] + 0.5) * (PW / K), 246, PW / K - 2, 25], delay: 0.12 * j + (e.n ? 0.12 * row : 0), time: 0.6, ease: "io" } : {}) }); s += v; });
          L.push({ k: `u${id}`, t: "line", x: B0 + e.exact * scale, y: y - 11, x2: B0 + e.exact * scale, y2: y + 11, c: "is-strong is-bold", ...(fresh ? { delay: 0.9 } : {}) });
          L.push({ k: `r${id}`, t: "text", x: W - 6, y, a: "end", s: `sum ${e.sum}, true ${Math.round(e.exact)}`, c: "is-num", f: 13 });
        });
        draw.list = list;
      }
      board.draw(L, instant);
      const list = draw.list, one = list.find((e) => e.n === 0);
      let swaps = 0;                                                       // pairs that the sums put into the wrong order
      list.forEach((e, n) => { for (const o of list.slice(n + 1)) swaps += e.exact > o.exact; });
      const off = one.sum - one.exact, verdict = Math.abs(off) < Math.max(3, 0.1 * one.exact) ? "quite close" : `${Math.abs(off) > 0.5 * one.exact ? "far" : "somewhat"} too ${off > 0 ? "high" : "low"}`;
      caption(name === "cut" ? "Let's cut the 8 numbers of x into 4 parts of 2, so that we can draw each part as a point in a plane. The small dots are the same parts of many other vectors."
        : name === "book" ? "Now we run k-means on these dots, with 8 centroids per plane. The result is four small codebooks."
          : name === "code" ? `We then throw the 8 numbers of x away and only keep the numbers of its nearest centroids, **${code.join(" ")}**. This code takes up just 12 bits.`
            : name === "query" ? "When a query q comes along, we compute its squared distances to all of the centroids and put them in a table (rounded here). We only have to do this once per query."
              : name === "sum" ? `To estimate the distance to x, we add up the four entries that its code points to and get **${one.sum}**. This is ${verdict}: the true squared distance is ${Math.round(one.exact)}.`
                : `The other five vectors take only four lookups each. The estimates aren't exact, ${swaps > 3 ? "and" : "but"} the order of all six is ${swaps > 3 ? "only roughly " : swaps ? "almost " : ""}right. You can drag x and q in any of the planes.`);
    }
    const HOLD = [3.2, 2, 2.7, 3, 2.8, 1];                                  // enough time for each caption
    const player = new Player(fig, { frames: FILM.map((name, n) => ({ name, hold: HOLD[n] })), interval: 3000, apply: (f, i, instant) => draw(f.name, i, instant) });
    board.drag((key, px, py) => {
      const j = +key[1], v = [clamp(((px - left(j)) / PW) * UX, 0.3, UX - 0.3), clamp(((PY + PH - py) / PH) * UY, 0.3, UY - 0.3)];
      if (key[0] === "x") x = x.map((p, n) => (n === j ? v : p)); else q = q.map((p, n) => (n === j ? v : p));
      player.touched = true; player.pause(); player.go(player.i, true);
    });
    player.playWhenVisible();
  });

  /* ---------------------------------------------------------- fast scan */
  register("fast-scan", (fig) => {
    const W = 860, H = 436, M = 4, LW = 24.4, GAP = 14, X0 = 60, BASE = 416, SCALE = 0.27;
    const ui = frame(fig, { title: "32 lookups at once" }), caption = captions(ui);
    const board = new Board(ui, W, H, { min: 680, grow: 1.15 });
    const show = facts(ui.stage);
    const r = rng(23), X = (i) => X0 + (i + 0.5) * LW + (i >= 16 ? GAP : 0);
    // The tables: distances from the query to 16 centroids, as bytes. Near vectors have small entries in all parts.
    const tables = range(M, () => shuffle(range(16, (c) => Math.min(255, Math.round(6 + 15.5 * c + 14 * r()))), r));
    const near = range(32, () => (r() < 0.22 ? 0.3 : 1)), codes = tables.map((T) => { const by = range(16).sort((a, b) => T[a] - T[b]); return near.map((s) => by[Math.min(15, Math.floor(16 * r() * s))]); });
    const value = codes.map((C, j) => C.map((c) => tables[j][c])), total = range(32, (i) => value.reduce((a, v) => a + v[i], 0)), limit = 262;
    const FILM = [{ t: "start", j: 0 }, ...range(M, (j) => ["load", "shuffle", "add"].map((t) => ({ t, j }))).flat(), { t: "compare", j: M - 1 }];
    function draw(f, step, instant) {
      const { t, j } = f, L = [], T = tables[j], loaded = t !== "start", done = t === "add" || t === "compare" ? j + 1 : j, now = (s) => t === s && !instant;
      const name = (k, y, s) => L.push({ k, t: "text", x: X0 - 12, y, a: "end", s, c: "is-strong", f: 12.5 });
      const rowC = 122, rowV = 176;
      name("n0", 40, "table"); name("n1", rowC, "codes"); if (t !== "compare") name("n2", rowV, "values"); name("n3", BASE - 40, "sums");
      // The register with the table: the same 16 bytes in both halves.
      for (const h of [0, 1]) {
        L.push({ k: `half${h}`, t: "text", x: X(16 * h + 7.5), y: 11, s: `${h ? "high" : "low"} half${loaded ? `: table of part ${j}` : " of the register"}`, f: 12 });
        T.forEach((v, c) => {
          const x = X(16 * h + c), used = t === "shuffle" && codes[j].slice(16 * h, 16 * h + 16).includes(c);
          L.push({ k: `i${h}-${c}`, t: "text", x, y: 62, s: `${c}`, c: "is-tick", f: 10 });
          L.push(loaded ? { k: `t${h}-${c}`, t: "cell", x, y: 40, w: LW - 2, h: 26, r: 4, c: "is-v is-f is-mono", v: v / 255, s: `${v}`, f: 11, g: used ? 0.25 : 0, z: used ? 0.7 : 0.2 } : { k: `t${h}-${c}`, t: "cell", x, y: 40, w: LW - 2, h: 26, r: 4, c: "is-slot", s: "" });
        });
      }
      const sums = [];                                                 // they come after the line of the limit, which stops around them
      for (let i = 0; i < 32; i++) {
        const c = codes[j][i], h = i < 16 ? 0 : 1, from = [X(16 * h + c), 40];
        L.push(loaded ? { k: `c${i}`, t: "cell", x: X(i), y: rowC, w: LW - 2, h: 24, r: 4, c: "is-mono", s: `${c}`, f: 12, g: 0 } : { k: `c${i}`, t: "cell", x: X(i), y: rowC, w: LW - 2, h: 24, r: 4, c: "is-slot", s: "" });
        if (t === "shuffle") L.push({ k: `w${i}`, t: "line", x: from[0], y: 72, x2: X(i), y2: rowC - 14, c: "is-hair", o: 0.5 });
        // The sum of a vector grows by one piece per part, as high as its value.
        let y = BASE;
        for (let p = 0; p < done; p++) { const v = value[p][i], tall = Math.max(2, v * SCALE), good = t === "compare" && total[i] < limit; L.push({ k: `v${p}-${i}`, t: "cell", x: X(i), y: y - tall / 2, w: LW - 5, h: tall - 1, r: 2, c: "is-v is-f", v: v / 255, s: "", g: good ? 0.2 : 0, o: t !== "compare" || good ? 1 : 0.32, ...(now("add") && p === j ? { time: 0.75, ease: "io" } : {}) }); y -= tall; }
        if (t === "shuffle") L.push({ k: `v${j}-${i}`, t: "cell", x: X(i), y: rowV, w: LW - 2, h: 24, r: 4, c: "is-v is-f is-mono", v: value[j][i] / 255, s: `${value[j][i]}`, f: 11, g: 0.1, z: 0.8, ...(now("shuffle") ? { start: [from[0], from[1], LW - 2, 26], time: 0.95, ease: "io", hop: 0 } : {}) });
        else if (t !== "compare") L.push({ k: `vs${i}`, t: "cell", x: X(i), y: rowV, w: LW - 2, h: 24, r: 4, c: "is-slot", s: "" });
        if (t === "compare" && total[i] < limit) sums.push({ k: `a${i}`, t: "text", x: X(i), y: y - 11, s: `${total[i]}`, c: "is-ok is-num is-over", f: 11.5 });
      }
      L.push({ k: "base", t: "line", x: X0, y: BASE, x2: X(31) + LW / 2, y2: BASE, c: "is-axis" });
      if (t === "compare") L.push({ k: "lim", t: "line", x: X0 - 4, y: BASE - limit * SCALE, x2: X(31) + LW / 2 + 4, y2: BASE - limit * SCALE, c: "is-ok is-dash is-thin", start: [X0 - 4, BASE - limit * SCALE], time: 0.6 }, { k: "lt", t: "text", x: X0 - 12, y: BASE - limit * SCALE, a: "end", s: `${limit}`, c: "is-ok is-num", f: 12.5 }, ...sums);
      board.draw(L, instant);
      const shuffles = t === "start" ? 0 : t === "load" ? j : j + 1, good = total.filter((v) => v < limit).length;
      show([["lookups", String(32 * shuffles)], ["shuffle instructions", String(shuffles), "is-ok"]]);
      caption(t === "compare" ? `Only ${good} of the 32 sums are below ${limit}, the worst result in the heap so far. We can forget about the other ${32 - good} vectors.`
        : j ? "We do the same for the other three parts, with a new table and new codes each time. A short blue piece means that the vector is close to the query in this part."
          : "There are 32 vectors, one per column. With the table of part 0 in both halves of a register, a single `vpshufb` looks up the distances for all 32 codes. We add them to the sums.");
    }
    const player = new Player(fig, { frames: FILM.map((f) => ({ ...f, hold: f.t === "start" || f.t === "compare" ? 1.6 : f.j ? 0.7 : 1.4 })), interval: 2000, apply: draw });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------- SimHash */
  register("simhash", (fig) => {
    const W = 860, H = 420, O = [196, 208], R = 176, SETS = 700, B0 = 430, BW = W - B0 - 8, SIZES = [4, 8, 16, 32, 64, 128, 256];
    const ui = frame(fig, { title: "Estimating an angle with random lines" });
    const board = new Board(ui, W, H, { min: 640, grow: 1.15 });
    const r = rng(17);
    let a = -0.42, b = -1.28, size = 3, lines = [], turn = 0;
    const lens = { a: 150, b: 138 }, fresh = () => { lines = range(256, () => r() * Math.PI); turn++; };
    fresh();
    // The bit of an arrow is 1 if it's on the positive side of the line.
    const bit = (line, v) => (Math.cos(v - line - Math.PI / 2) >= 0 ? 1 : 0);
    const angle = () => { const d = Math.abs(((a - b) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); return d; };
    // The same experiment many times: each dot is the estimate of another set of random lines.
    const cloud = new Points(board, [0, 0, W, H], { palette: ["var(--vz-bad)", mix("var(--vz-c1)", 82)], size: 2.7, arc: 0.15 });
    const luck = range(SETS, () => { const q = rng(1000 + Math.floor(r() * 1e9)); return Float32Array.from({ length: 256 }, () => q()); });
    const HX = B0, HW = BW, HY = 372, SPAN = Math.PI;
    const AX = (v) => HX + (v / SPAN) * HW;

    function draw(instant) {
      const n = SIZES[size], L = [], th = angle(), p = th / Math.PI, use = lines.slice(0, n), A = use.map((l) => bit(l, a)), B = use.map((l) => bit(l, b)), diff = A.map((v, i) => v !== B[i]), ham = diff.filter(Boolean).length, est = (Math.PI * ham) / n;
      const tip = (v, l) => [O[0] + l * Math.cos(v), O[1] + l * Math.sin(v)], deg = (v) => `${((v * 180) / Math.PI).toFixed(1)}°`, share = deg(est).replace(".0", "");
      L.push({ k: "disc", t: "dot", x: O[0], y: O[1], r: R, c: "is-ring is-hair", g: 0, z: 0, o: 0.7 });
      // The lines through the origin. A line that separates the arrows is red.
      use.forEach((l, i) => { const u = tip(l, R), v = tip(l + Math.PI, R), w = n > 64 ? "is-hair" : n > 16 ? "is-thin" : "is-line"; L.push({ k: `l${i}`, t: "line", x: u[0], y: u[1], x2: v[0], y2: v[1], c: diff[i] ? `is-bad ${n > 64 ? "is-thin" : ""}` : w, g: diff[i] && n <= 32 ? 0.15 : 0, o: diff[i] ? (n > 64 ? 0.8 : 1) : n > 64 ? 0.35 : 0.7, time: 0.9, ease: "io" }); });
      const arc = range(17, (i) => { const from = a, d = ((b - a) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI; return tip(from + (d * i) / 16, 52); });
      L.push(...curve("arc", arc, "is-strong is-line", { o: 0.9 }));
      const mid = arc[8], ml = Math.hypot(mid[0] - O[0], mid[1] - O[1]) || 1;
      for (const [k, v, c, s] of [["a", a, "is-c5", "a"], ["b", b, "is-c0", "b"]]) { const e = tip(v, lens[k] - 13), t = tip(v, lens[k]); L.push({ k: `s${k}`, t: "line", x: O[0], y: O[1], x2: e[0], y2: e[1], c: `${c} is-wide`, head: 12, g: 0.25 }); L.push({ k: `t${k}`, t: "dot", x: t[0], y: t[1], r: 12, s, f: 14, c: `is-f is-grab ${c}`, z: 1, g: 0.4, say: `arrow ${s}` }); }
      if (th > 0.55) L.push({ k: "th", t: "text", x: O[0] + ((mid[0] - O[0]) / ml) * 78, y: O[1] + ((mid[1] - O[1]) / ml) * 78, s: deg(th), c: "is-num is-strong is-over", f: 15 });
      L.push({ k: "o", t: "dot", x: O[0], y: O[1], r: 4, c: "is-f is-c7", g: 0, z: 0.2 });

      // The two hashes, one bit per line, and their difference.
      const cw = BW / n, gap = n > 64 ? 0 : 1, digits = cw > 11;
      const strip = (k, y, bits, on, off) => bits.forEach((v, i) => L.push({ k: `${k}${i}`, t: "cell", x: B0 + (i + 0.5) * cw, y, w: Math.max(0.9, cw - gap), h: 25, r: n > 64 ? 0 : 3, c: v ? on : off, s: digits ? String(+v) : "", f: Math.min(13, cw * 0.95), g: 0 }));
      const row = (k, y, s, c) => L.push({ k, t: "text", x: B0, y, a: "start", s, c: `is-strong ${c}`, f: 13 });
      row("ha", 12, "hash of a", "is-c5"); strip("A", 36, A, "is-f is-c5", "is-slot");
      row("hb", 70, "hash of b", "is-c0"); strip("B", 94, B, "is-f is-c0", "is-slot");
      row("hx", 128, `different bits: ${ham} of ${n}`, "is-bad"); strip("X", 152, diff, "is-f is-bad", "is-slot");

      // The estimates of many sets of lines, as piles of dots over the angle.
      const heap = new Map(), x = new Float32Array(SETS), y = new Float32Array(SETS), hs = luck.map((u) => { let c = 0; for (let i = 0; i < n; i++) c += u[i] < p; return c; });
      const wide = Math.max(1, Math.min(9, Math.floor(((Math.PI / n / SPAN) * HW) / 4.2))), most = Math.max(...range(n + 1, (h) => hs.filter((v) => v === h).length)), up = Math.min(4.2, 132 / Math.ceil(most / wide));
      hs.forEach((h, i) => { const c = heap.get(h) || 0; heap.set(h, c + 1); x[i] = (AX((Math.PI * h) / n) + (h === 0 ? c % wide : h === n ? -(c % wide) : (c % wide) - (wide - 1) / 2) * 4.2) / W; y[i] = (HY - 4 - Math.floor(c / wide) * up) / H; });
      cloud.set({ x, y, c: hs.map((h) => (h === ham ? 0 : 1)), delay: Float32Array.from({ length: SETS }, (_, i) => (i % 97) / 97) }, { time: instant ? 0.1 : 1, instant });
      row("hh", 204, `estimates from ${SETS} other sets of ${n} lines`, "");
      L.push({ k: "ax", t: "line", x: HX, y: HY, x2: HX + HW, y2: HY, c: "is-axis" });
      [0, 45, 90, 135, 180].forEach((d) => L.push({ k: `d${d}`, t: "text", x: AX((d * Math.PI) / 180), y: HY + 14, s: `${d}°`, c: "is-tick", a: d === 0 ? "start" : d === 180 ? "end" : "middle" }));
      L.push({ k: "true", t: "line", x: AX(th), y: 222, x2: AX(th), y2: HY + 4, c: "is-ok is-bold", g: 0.2 }, { k: "tt", t: "text", x: AX(th) + (th > 2 ? -8 : 8), y: 226, a: th > 2 ? "end" : "start", s: `true angle ${deg(th)}`, c: "is-ok is-num", f: 12.5 });
      L.push({ k: "est", t: "line", x: AX(est), y: HY + 24, x2: AX(est), y2: HY + 38, c: "is-bad is-bold", head: 0 }, { k: "et", t: "text", x: clamp(AX(est) + 8, HX, HX + HW - 90), y: HY + 33, a: "start", s: `our estimate ${share}`, c: "is-bad is-num", f: 12.5 });
      board.draw(L, instant);
      const nice = Number.isInteger((1800 * ham) / n);                     // is the estimate exact with one digit?
      ui.setCaption(`${ham ? `${ham === 1 ? `Only the red line separates the arrows and gives us a single different bit out of ${n}` : ham === n ? `All ${n} lines separate the arrows, which makes every bit different` : `The ${ham} red lines separate the arrows and give us ${ham} different bits out of ${n}`}. Our estimate is 180°\u00a0·\u00a0${ham}\u00a0/\u00a0${n}\u00a0${nice ? "=" : "≈"}\u00a0**${share}**.` : "No line separates the arrows and the two hashes are equal. Our estimate is **0°**."} ${n <= 8 ? "With so few lines, this can be far off." : n >= 128 ? "With this many lines, we're rarely far off." : "The dots on the right show other tries with new lines."}`);
    }
    const tool = tools(ui);
    tool.button("New lines", () => { fresh(); draw(false); }, "is-primary");
    tool.slider("Lines", { min: 0, max: SIZES.length - 1, value: size, format: (v) => String(SIZES[v]) }, (v) => { size = v; draw(false); });
    board.drag((key, x, y) => { const v = Math.atan2(y - O[1], x - O[0]), l = clamp(Math.hypot(x - O[0], y - O[1]), 70, R - 14); if (key === "ta") { a = v; lens.a = l; } else { b = v; lens.b = l; } draw(true); });
    draw(true);
  });

  /* ============================================ chapter 24: graph indexes */

  // Links in both directions between each point and its m nearest: of all the points, or of those that came before it.
  function linkNearest(P, m, order) {
    const links = P.map(() => []), edges = [], at = order || range(P.length), has = new Set();
    at.forEach((v, i) => {
      const pool = order ? at.slice(0, i) : at.filter((u) => u !== v);
      for (const [, k] of best(pool.length, m, (j) => d2(P[pool[j]], P[v]))) {
        const u = pool[k], key = u < v ? `${u}-${v}` : `${v}-${u}`;
        if (has.has(key)) continue;
        has.add(key); links[v].push(u); links[u].push(v); edges.push([v, u, i]);
      }
    });
    return { P, links, edges };
  }
  // Greedy search: the path of nodes, the nodes whose distance it computes, and how many there were after each step.
  function greedy({ P, links }, start, q) {
    const path = [start], seen = new Set([start]), work = [];
    for (let v = start, d = d2(P[v], q); ;) {
      let next = -1;
      for (const u of links[v]) { seen.add(u); const e = d2(P[u], q); if (e < d) { d = e; next = u; } }
      work.push(seen.size);
      if (next < 0) return { path, seen, work };
      path.push(v = next);
    }
  }
  /* Beam search, as in the chapter: the ef best nodes, nearest first. `told` hears about each node that is expanded:
     the node, its new neighbours, and copies of the candidates and the results after this step. */
  function beamSearch(P, linksOf, q, starts, ef, told) {
    const seen = new Set(starts), cand = [], res = [], put = (list, e) => { let j = list.length; while (j && list[j - 1][0] > e[0]) j--; list.splice(j, 0, e); };
    for (const v of starts) { const e = [d2(P[v], q), v]; put(cand, e); put(res, e); }
    while (cand.length) {
      const c = cand[0];
      if (res.length >= ef && c[0] > res[res.length - 1][0]) { if (told) told({ stop: true, c, fresh: [], cand: cand.slice(), res: res.slice() }); break; }
      cand.shift();
      const fresh = [];
      for (const u of linksOf(c[1])) {
        if (seen.has(u)) continue;
        seen.add(u);
        const n = [d2(P[u], q), u], good = res.length < ef || n[0] < res[res.length - 1][0];
        fresh.push([u, good]);
        if (good) { put(cand, n); put(res, n); if (res.length > ef) res.pop(); }
      }
      if (told) told({ c, fresh, cand: cand.slice(), res: res.slice() });
    }
    return { res, seen };
  }
  const TOWNS = [[0.12, 0.25, 40, 34, 0.4, 5], [0.34, 0.7, 52, 34, -0.3, 6], [0.42, 0.2, 48, 24, 0, 4], [0.62, 0.5, 40, 44, 0, 6], [0.86, 0.22, 44, 34, 0, 5], [0.84, 0.78, 50, 30, 0.2, 5], [0.1, 0.8, 34, 28, 0, 3]];

  /* HNSW, as in the chapter: a random level for each node, greedy search from the top, a beam search on each layer
     that the node is in, the heuristic that chooses the neighbours, and links in both directions. */
  class Hnsw {
    constructor(P, { m, ratio = m, ef = 40, seed = 1, simple = false }) {
      Object.assign(this, { P, m, m0: 2 * m, ef, simple, entry: -1, top: -1, links: [], level: new Int8Array(P.length), count: 0 });
      const r = rng(seed), up = 1 / Math.log(ratio);
      P.forEach((_, i) => { this.level[i] = Math.min(2, Math.floor(-Math.log(1 - r()) * up)); });
      P.forEach((_, i) => this.insert(i));
    }
    of(v, layer) { return this.links[layer] ? this.links[layer][v] || [] : []; }
    beam(q, starts, ef, layer) {
      const { res, seen } = beamSearch(this.P, (v) => this.of(v, layer), q, starts, ef);
      this.count += seen.size;
      return res;
    }
    // A candidate is kept if it is nearer to p than to all the neighbours that were kept before it.
    choose(p, list, m) {
      const kept = [];
      for (const e of list) {
        if (kept.length === m) break;
        if (this.simple || kept.every((r) => d2(this.P[r[1]], this.P[e[1]]) >= e[0])) kept.push(e);
      }
      return kept;
    }
    insert(v) {
      const p = this.P[v], L = this.level[v];
      for (let l = 0; l <= L; l++) (this.links[l] = this.links[l] || {})[v] = [];
      if (this.entry < 0) { this.entry = v; this.top = L; return; }
      let at = [this.entry];
      for (let l = this.top; l > L; l--) at = [this.beam(p, at, 1, l)[0][1]];
      for (let l = Math.min(L, this.top); l >= 0; l--) {
        const res = this.beam(p, at, this.ef, l), most = l ? this.m : this.m0;
        for (const [, u] of this.choose(p, res, this.m)) {
          this.links[l][v].push(u);
          const list = this.links[l][u];
          list.push(v);
          if (list.length > most) this.links[l][u] = this.choose(this.P[u], list.map((w) => [d2(this.P[w], this.P[u]), w]).sort((a, b) => a[0] - b[0]), most).map((e) => e[1]);
        }
        at = res.map((e) => e[1]);
      }
      if (L > this.top) { this.top = L; this.entry = v; }
    }
    // The links of a layer, each of them once: [a, b].
    edges(layer) {
      const out = [], all = this.links[layer] || {};
      for (const a of Object.keys(all)) for (const b of all[a]) if (+a < b || !(all[b] || []).includes(+a)) out.push([+a, b]);
      return out;
    }
  }

  /* -------------------------------------------------- the layers of HNSW */
  register("hnsw-layers", (fig) => {
    const W = 860, H = 430, FW = 610, FH = 330, N = 620, EF = 12, K = 8;
    const ui = frame(fig, { title: "A search through three layers" });
    const board = new Board(ui, W, H, { min: 620, grow: 1.15 });
    const show = facts(ui.stage);
    const P = groups(18, N, FW, FH, [[0.14, 0.24, 52, 34, 0.4, 5], [0.42, 0.72, 60, 34, 0, 6], [0.5, 0.2, 50, 28, 0, 5], [0.84, 0.3, 48, 40, 0, 6], [0.8, 0.82, 56, 28, 0, 5], [0.12, 0.8, 40, 30, 0, 4]], 0.14, 8);
    const G = new Hnsw(P, { m: 5, ratio: 7, ef: 40, seed: 4 });
    // Each layer is a plane in perspective: x goes to the right, and y comes to the front.
    const LAYERS = [{ y: 286, h: 126 }, { y: 154, h: 100 }, { y: 26, h: 100 }], LEFT = 96, SLANT = 118;
    const at = (p, l) => { const v = p[1] / FH, u = p[0] / FW; return [LEFT + SLANT * (1 - v) + u * 636, LAYERS[l].y + v * LAYERS[l].h]; };
    const from = (x, y) => { const v = clamp((y - LAYERS[0].y) / LAYERS[0].h, 0.02, 0.98); return [clamp((x - LEFT - SLANT * (1 - v)) / 636, 0.01, 0.99) * FW, v * FH]; };
    const inLayer = range(3, (l) => range(N).filter((v) => G.level[v] >= l));
    const web = new Lines(board, [[mix("var(--vz-edge)", 46), 0.7], [mix("var(--vz-c1)", 42), 0.9], [mix("var(--vz-c1)", 60), 1.2], [mix("var(--vz-edge)", 62), 0.7]]);
    {
      const ends = [], kind = [];
      for (const l of [0, 1, 2]) for (const [a, b] of G.edges(l)) { ends.push(...at(P[a], l), ...at(P[b], l)); kind.push(l); }
      web.set({ ends, kind });
    }
    const cloud = new Points(board, [0, 0, W, H], { palette: [mix("var(--vz-edge)", 100), "var(--vz-c5)", "var(--vz-ok)"], size: 2.5 });
    const X0 = P.map((p) => at(p, 0)[0] / W), Y0 = P.map((p) => at(p, 0)[1] / H);

    let q = [500, 262], frames = [];
    function make() {
      const F = [], path = [];
      let v = G.entry, count = 1;
      F.push({ t: "start", l: G.top, v, path: [], count });
      for (let l = G.top; l > 0; l--) {
        for (;;) {
          let next = v;
          const list = G.of(v, l);
          for (const e of list) if (d2(P[e], q) < d2(P[next], q)) next = e;
          count += list.length;
          if (next === v) break;
          path.push([l, v, next]);
          F.push({ t: "step", l, v: next, from: v, path: path.slice(), count });
          v = next;
        }
        F.push({ t: "stuck", l, v, path: path.slice(), count });
        F.push({ t: "fall", l: l - 1, v, path: path.slice(), count });
      }
      const T = new Set(best(N, K, (i) => d2(P[i], q)).map((e) => e[1]));
      const { res, seen: all } = beamSearch(P, (u) => G.of(u, 0), q, [v], EF);
      const order = [...all].sort((a, b) => d2(P[a], P[v]) - d2(P[b], P[v]));
      F.push({ t: "beam", l: 0, v, path: path.slice(), count: count + all.size, seen: order });
      const top = res.slice(0, K).map((e) => e[1]);
      F.push({ t: "end", l: 0, v: top[0], path: path.slice(), count: count + all.size, seen: order, top, hit: top.filter((i) => T.has(i)).length });
      frames = F;
      return F;
    }
    function draw(f, i, instant) {
      const seen = new Set(f.seen || []), top = new Set(f.top || []), L = [];
      const reach = f.seen && f.seen.length ? far(P[f.seen[f.seen.length - 1]], P[f.v]) + 1 : 1;
      board.clock(0, 0);
      cloud.set({ x: X0, y: Y0, c: P.map((_, v) => (top.has(v) ? 2 : seen.has(v) ? 1 : 0)), size: P.map((_, v) => (top.has(v) ? 2.1 : seen.has(v) ? 1.5 : 1)), at: P.map((p, v) => (f.t === "beam" && seen.has(v) ? 0.1 + 0.8 * Math.min(1, far(p, P[f.v]) / reach) : -1)), was: { c: new Uint8Array(N) } });
      board.clock(1, instant || f.t !== "beam" ? 0 : 0.9);
      // The planes, the highest one last, and the query as a needle through all of them.
      const A = at(q, 0), B = at(q, 2);
      L.push({ k: "needle", t: "line", x: B[0], y: B[1], x2: A[0], y2: A[1], c: "is-c0 is-dash", o: 0.55 });
      for (const l of [0, 1, 2]) {
        const c = [[0, 0], [FW, 0], [FW, FH], [0, FH]].map((p) => at(p, l)), on = f.l === l;
        c.forEach((p, j) => { const e = c[(j + 1) % 4]; L.push({ k: `p${l}${j}`, t: "line", x: p[0], y: p[1], x2: e[0], y2: e[1], c: on ? "is-c5 is-thin" : "is-line is-hair", o: on ? 0.95 : 0.6 }); });
        L.push({ k: `fl${l}`, t: "path", d: `M${c.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}Z`, c: `is-fill ${on ? "is-c5" : "is-c7"}`, o: on ? 0.55 : 0.28 });
        L.push({ k: `la${l}`, t: "text", x: 6, y: LAYERS[l].y + 22, a: "start", s: `layer ${l}`, c: on ? "is-c5 is-strong" : "is-strong", f: 13.5 }, { k: `lb${l}`, t: "text", x: 6, y: LAYERS[l].y + 41, a: "start", s: plural(inLayer[l].length, "node"), f: 12 });
      }
      const used = new Set(f.path.flatMap(([l, a, b]) => [`${l}-${a}`, `${l}-${b}`]));
      for (const l of [1, 2]) for (const v of inLayer[l]) { const [x, y] = at(P[v], l), here = f.l === l && f.v === v, was = used.has(`${l}-${v}`); L.push({ k: `n${l}-${v}`, t: "dot", x, y, r: l === 2 ? 5 : 3.4, c: `is-f ${here || was ? "is-c5" : l === 2 ? "is-c1" : "is-c7"}`, g: here ? 0.6 : 0, z: 0.3, o: here || was || l === 2 ? 1 : 0.85 }); }
      // The way so far, and the falls from one layer to the next.
      f.path.forEach(([l, a, b], j) => { const s = at(P[a], l), e = at(P[b], l); L.push({ k: `w${j}`, t: "line", x: s[0], y: s[1], x2: e[0], y2: e[1], c: "is-cur is-bold", g: 0.25, start: s, time: 0.45, ease: "io" }); });
      const fell = []; for (let j = 0; j <= i; j++) if (frames[j].t === "fall") fell.push(frames[j]);
      fell.forEach((e) => { const a = at(P[e.v], e.l + 1), b = at(P[e.v], e.l); L.push({ k: `f${e.l}`, t: "line", x: a[0], y: a[1], x2: b[0], y2: b[1], c: "is-cur is-bold is-dash", g: 0.1, start: a, time: 0.5, ease: "in" }); });
      if (f.t !== "end") { const [x, y] = at(P[f.v], f.l); L.push({ k: "me", t: "dot", x, y, r: 7.5, c: "is-cur is-f", g: 0.8, z: 1, time: f.t === "fall" ? 0.5 : 0.45, ease: f.t === "fall" ? "in" : "io" }); }
      for (const l of [2, 1]) { const [x, y] = at(q, l); L.push({ k: `q${l}`, t: "dot", x, y, r: 5, c: "is-c0 is-ring", g: 0, z: 0 }); }
      L.push({ k: "q", t: "dot", x: A[0], y: A[1], r: 12, c: "is-c0 is-ring is-grab", z: 0, g: 0.45, say: "the query q" }, { k: "qt", t: "text", x: A[0] + 22, y: A[1] + 1, s: "q", c: "is-c0 is-strong", f: 15 });
      board.draw(L, instant);
      show([["distances computed", `${f.count} of ${N}`, f.t === "end" ? "is-ok" : ""]]);
      ui.setCaption(say(f));
    }
    function say({ t, l, hit, count }) {
      if (t === "start") return `Layer 0 contains all of the ${N} nodes, but only ${inLayer[2].length} of them are on layer 2, joined by long links. The search starts at the top. The query q is at the same place on every layer.`;
      if (t === "step") return `On layer ${l}, the search moves greedily from neighbour to neighbour towards q.`;
      if (t === "stuck") return l === G.top ? `No neighbour on layer ${l} is nearer to q. This isn't the end, since there are more nodes and shorter links on the next layer.` : `On layer ${l}, the search can't get any nearer to q either.`;
      if (t === "fall") return `The search goes down to layer ${l} and continues from the same node.`;
      if (t === "beam") return `On this layer, a beam search with ef = ${EF} takes a closer look at the neighbourhood.`;
      return `With only ${count} distances, the search has found **${hit} of the ${K} nearest nodes** (green). It never looked at most of the ${N} nodes. You can drag q to another place.`;
    }
    const player = new Player(fig, { frames: make(), interval: 1250, say, apply: draw });
    board.drag((key, x, y) => { q = from(x, y); player.touched = true; player.setFrames(make()); player.go(frames.length - 1, true); });
    player.playWhenVisible();
  });

  /* -------------------------------------------------------- greedy search */
  register("greedy-graph", (fig) => {
    const W = 860, H = 400, N = 520, CELL = 10, NX = W / CELL, NY = H / CELL;
    const ui = frame(fig, { title: "A greedy search for the nearest point" });
    const board = new Board(ui, W, H, { min: 620, grow: 1.15 });
    const show = facts(ui.stage);
    const P = groups(11, N, W, H, TOWNS, 0.12, 8), start = nearest(P, [70, 210]);
    const GRAPHS = { near: linkNearest(P, 3), small: linkNearest(P, 3, shuffle(range(N), rng(4))) };
    // For each place in the plane: does a query there find its nearest point?
    const spots = range(NX * NY, (i) => [(i % NX + 0.5) * CELL, (Math.floor(i / NX) + 0.5) * CELL]);
    const truth = spots.map((q) => nearest(P, q)), paint = {};
    const painted = (g) => (paint[g] = paint[g] || (() => { const ok = spots.map((q, i) => { const { path } = greedy(GRAPHS[g], start, q); return path[path.length - 1] === truth[i]; }); return { ok, share: ok.filter(Boolean).length / ok.length }; })());

    const back = new Points(board, [0, 0, W, H], { palette: [mix("var(--vz-ok)", 50), mix("var(--vz-bad)", 42), "var(--fig)"], size: 3.4, ground: true });
    const web = new Lines(board, [[mix("var(--vz-edge)", 90), 0.9], [mix("var(--vz-c1)", 88), 1.5]], { fade: 0.02 });
    const cloud = new Points(board, [0, 0, W, H], { palette: [mix("var(--fg)", 62), "var(--vz-c5)", "var(--fg)"], size: 2.7 });
    const sx = spots.map((p) => p[0] / W), sy = spots.map((p) => p[1] / H), xs = P.map((p) => p[0] / W), ys = P.map((p) => p[1] / H);
    let kind = "near", q = [640, 250], path = [], work = [], nearestToQ = 0, held = false;

    // The links appear one after another in the order in which the points were inserted.
    function grow(instant) {
      const G = GRAPHS[kind], { ok } = painted(kind), ends = [], kinds = [], from = [], to = [];
      for (const [v, u, i] of G.edges) { const t = kind === "small" ? 0.62 * (i / N) : 0.1 + 0.4 * (P[v][0] / W); ends.push(...P[v], ...P[u]); kinds.push(far(P[v], P[u]) > 105 ? 1 : 0); from.push(t); to.push(t + 0.06); }
      board.clock(0, 0);
      web.set({ ends, kind: kinds, from, to });
      back.set({ x: sx, y: sy, c: ok.map((v) => (v ? 0 : 1)), at: spots.map((p) => 0.66 + 0.29 * Math.min(1, far(p, P[start]) / 800)), was: { c: ok.map(() => 2) } });
      board.clock(1, instant ? 0 : 2.4);
    }
    function make() {
      ({ path, work } = greedy(GRAPHS[kind], start, q));
      nearestToQ = nearest(P, q);
      return [...path.map((v, i) => ({ v, i, hold: i ? 1 : 2 })), { v: path[path.length - 1], i: path.length - 1, end: true, hold: 3 }];
    }
    function draw(f, step, instant) {
      const { v, i, end } = f, L = [], G = GRAPHS[kind], radius = far(P[v], q), inside = P.map((p) => d2(p, q) < radius * radius - 1e-9), count = inside.filter(Boolean).length, good = v === nearestToQ;
      cloud.set({ x: xs, y: ys, c: inside.map((b) => (b ? 1 : 0)), size: inside.map((b) => (b ? 1.2 : 0.9)) }, { time: 0.1, instant: true });
      if (radius > 9) L.push(...hoop("ring", q[0], q[1], radius, "is-c5 is-bold", [0, 0, W, H], { time: 0.6, ease: "io" }));
      G.links[v].forEach((u) => L.push({ k: `n${v}-${u}`, t: "line", x: P[v][0], y: P[v][1], x2: P[u][0], y2: P[u][1], c: `${end ? "is-bad" : "is-c0"} is-thin`, start: [...P[v]], time: 0.35, o: end && good ? 0 : 1 }));
      G.links[v].forEach((u) => L.push({ k: `e${u}`, t: "dot", x: P[u][0], y: P[u][1], r: 4, c: `is-f ${end && !good ? "is-bad" : "is-c0"}`, g: 0, z: 0.2 }));
      for (let j = 1; j <= i; j++) { const a = P[path[j - 1]], b = P[path[j]]; L.push({ k: `p${j}`, t: "line", x: a[0], y: a[1], x2: b[0], y2: b[1], c: "is-cur is-wide", g: 0.25, start: [...a], time: 0.5, ease: "io" }); }
      for (let j = 0; j < i; j++) L.push({ k: `v${j}`, t: "dot", x: P[path[j]][0], y: P[path[j]][1], r: 4.5, c: "is-f is-cur", g: 0, z: 0.4 });
      const S = P[start], T = P[nearestToQ];
      L.push({ k: "st", t: "text", x: S[0], y: S[1] - 17, s: "start", c: "is-strong is-over", f: 13 });
      if (end) L.push({ k: "near", t: "dot", x: T[0], y: T[1], r: 11, c: "is-ok is-ring", g: 0.4, z: 0 });
      L.push({ k: "me", t: "dot", x: P[v][0], y: P[v][1], r: 8, c: `is-f ${end ? (good ? "is-ok" : "is-bad") : "is-cur"}`, g: 0.7, z: 0.9, time: 0.5, ease: "io" });
      L.push({ k: "q", t: "dot", x: q[0], y: q[1], r: 11.5, s: "q", f: 13, c: "is-f is-c5 is-grab", z: 1, g: 0.5, say: "the query q" });
      board.draw(L, instant);
      if (!held) board.follow(end ? (P[v][0] + q[0]) / 2 : P[v][0], instant);
      const { share } = painted(kind);
      show([["steps", String(i)], ["distances", String(work[i])], ["places of q where it works", pct(100 * share), share > 0.5 ? "is-ok" : ""]]);
      ui.setCaption(say(f));
    }
    function say({ v, i, end }) {
      if (!i && !end) return "The search starts at a fixed point and always moves to the neighbour that is nearest to q. Only the points inside the circle are nearer to q than the search itself.";
      if (!end) return "Every step brings the search nearer to q, leaving fewer and fewer points inside the circle.";
      if (v === nearestToQ) return `No point lies inside the circle any more. After ${plural(i, "step")}, we've found **the nearest point**. This works for every q in the green places.`;
      const count = P.filter((p) => d2(p, q) < d2(P[v], q) - 1e-9).length;
      return `None of the neighbours lies inside the circle, and the search stops at a **local minimum**. But ${count === 1 ? "one point (blue) is" : `${count} points (blue) are`} nearer to q. The same happens to every q in the red places.`;
    }
    grow(true);
    const player = new Player(fig, { frames: make(), interval: 900, say, apply: draw });
    board.drag((key, x, y) => { q = [clamp(x, 6, W - 6), clamp(y, 6, H - 6)]; player.touched = held = true; const f = make(); player.setFrames(f); player.go(f.length - 1, true); held = false; });
    tools(ui).toggle("Links", [["near", "3 nearest"], ["small", "small world"]], kind, (k) => { kind = k; player.touched = true; player.setFrames(make()); grow(false); if (reduced.matches) player.go(player.frames.length - 1, true); else setTimeout(() => { if (player.i === 0 && !player.playing) player.play(); }, 1900); });
    player.playWhenVisible();
  });

  /* ---------------------------------------------------------- beam search */
  register("beam-search", (fig) => {
    const W = 860, H = 416, PW = 560, N = 440, MOST = 16, QUERIES = 400;
    const ui = frame(fig, { title: "A beam search and its two lists" });
    const board = new Board(ui, W, H, { min: 640, grow: 1.15 });
    const P = groups(9, N, PW, H, TOWNS.map(([a, b, c, d, t, s]) => [a, b, 0.75 * c, d, t, s]), 0.12, 8), G = linkNearest(P, 3, shuffle(range(N), rng(5))), start = nearest(P, [PW / 2, H / 2]), of = (v) => G.links[v];
    // The average over many queries near the points, for each ef.
    const r = rng(4), asked = range(QUERIES, () => { const p = P[Math.floor(r() * N)]; return [p[0] + 14 * gauss(r), p[1] + 14 * gauss(r)]; }), goal = asked.map((q) => nearest(P, q));
    const stat = range(MOST + 1, (ef) => { if (!ef) return null; let hit = 0, work = 0; asked.forEach((q, i) => { const { res, seen } = beamSearch(P, of, q, [start], ef); hit += res[0][1] === goal[i]; work += seen.size; }); return [hit / QUERIES, work / QUERIES]; });

    const web = new Lines(board, [[mix("var(--vz-edge)", 82), 0.9]]), cloud = new Points(board, [0, 0, W, H], { palette: [mix("var(--fg)", 55), "var(--vz-c5)"], size: 2.6 });
    web.set({ ends: G.edges.flatMap(([a, b]) => [...P[a], ...P[b]]) });
    const xs = P.map((p) => p[0] / W), ys = P.map((p) => p[1] / H);
    let ef = 4, q = [90, 310], frames = [], seenAll = 0, truth = 0;
    function make() {
      const from = new Map([[start, start]]), first = [d2(P[start], q), start];
      frames = [{ t: "start", c: first, fresh: [], cand: [first], res: [first], seen: 1, tree: [], hold: 1.7 }];
      const tree = [];
      let seen = 1;
      beamSearch(P, of, q, [start], ef, (e) => { for (const [u] of e.fresh) { from.set(u, e.c[1]); tree.push([e.c[1], u]); } seen += e.fresh.length; frames.push({ t: e.stop ? "stop" : "expand", ...e, seen, tree: tree.slice(), hold: e.stop ? 2 : 1 }); });
      seenAll = seen;
      truth = nearest(P, q);
      const last = frames[frames.length - 1];
      frames.push({ ...last, t: "end", hold: 3 });
      tell(frames);
      return frames;
    }
    // The first step of its kind gets a longer caption.
    function tell(F) {
      const seen = new Set(), first = (what) => !seen.has(what) && seen.add(what);
      for (const f of F) {
        const full = f.res.length === ef, good = f.fresh.filter((e) => e[1]).length;
        f.cap = f.t === "start" ? "The start is the first result (green). It's a candidate as well (orange ring), since we haven't looked at its neighbours yet."
          : f.t === "stop" ? "The nearest candidate lies outside the circle, farther away than the worst result. This is where the search stops."
          : f.t === "end" ? `${f.res[0][1] === truth ? `We've found **the nearest point** with ${plural(seenAll, "distance")}. ${ef > 1 ? "A smaller ef would get by with fewer of them, but the search would get stuck more often." : "With ef = 1, this doesn't happen often."}` : `We've **missed the nearest point** (red ring). A larger ef would look at more nodes and get stuck less often.`} The curves show the averages of ${QUERIES} queries.`
          : !f.fresh.length ? (first("none") ? "This candidate has no new neighbours. We only take it off the list." : "This candidate has no new neighbours either.")
          : !full ? (first("room") ? "We expand the nearest candidate. There's still room for all of its new neighbours in the list of results." : "There's still room for the new neighbours of the next candidate as well.")
          : first("full") ? `We expand the nearest candidate and look at its new neighbours. The list of results is ${seen.has("room") ? "now " : ""}full. The circle goes through the worst of them, and only a nearer node can still get in.`
          : !good ? "All of the new neighbours lie outside the circle, too far away for the results."
          : "Every nearer node pushes the worst one out of the results, and the circle gets smaller.";
      }
    }
    const LX = 592, RW = 122, RX2 = 738, ROW = 14.6, RY = (i) => 44 + ROW * i, dist = (e) => Math.round(Math.sqrt(e[0]));
    function draw(f, i, instant) {
      const { t, c, fresh, cand, res, tree } = f, L = [], inRes = new Set(res.map((e) => e[1])), inCand = new Set(cand.map((e) => e[1])), seen = new Set([start, ...tree.map((e) => e[1])]), worst = res[res.length - 1], full = res.length >= ef, hit = res[0][1] === truth, now = new Set(fresh.map((e) => e[0]));
      cloud.set({ x: xs, y: ys, c: P.map((_, v) => (seen.has(v) ? 1 : 0)), size: P.map((_, v) => (seen.has(v) ? 1.25 : 0.9)) }, { time: 0.1, instant: true });
      // Every node that the search has seen, with the link on which it came there.
      tree.forEach(([a, b]) => { const hot = now.has(b) && t === "expand"; L.push({ k: `w${b}`, t: "line", x: P[a][0], y: P[a][1], x2: P[b][0], y2: P[b][1], c: hot ? "is-c0 is-line" : "is-c5 is-thin", o: hot ? 1 : 0.8, start: [...P[a]], time: 0.4 }); });
      if (full) L.push(...hoop("ring", q[0], q[1], Math.sqrt(worst[0]), "is-ok is-bold", [0, 0, PW, H], { time: 0.45, ease: "io", o: 0.85 }));
      for (const v of new Set([...inRes, ...inCand])) { const p = P[v]; if (inCand.has(v)) L.push({ k: `cr${v}`, t: "dot", x: p[0], y: p[1], r: 7.5, c: "is-c0 is-ring", g: 0, z: 0 }); if (inRes.has(v)) L.push({ k: `rs${v}`, t: "dot", x: p[0], y: p[1], r: 4.6, c: "is-ok is-f", g: 0.12, z: 0.3 }); }
      if (t !== "end") L.push({ k: "me", t: "dot", x: P[c[1]][0], y: P[c[1]][1], r: 7.5, c: t === "stop" ? "is-f is-bad" : "is-f is-cur", g: 0.6, z: 0.9, time: 0.35, ease: "io" });
      else L.push({ k: "goal", t: "dot", x: P[truth][0], y: P[truth][1], r: 12, c: hit ? "is-ok is-ring" : "is-bad is-ring", g: 0.4, z: 0 });
      L.push({ k: "q", t: "dot", x: q[0], y: q[1], r: 11, s: "q", f: 13, c: "is-f is-c5 is-grab", z: 1, g: 0.5, say: "the query q" });

      // The two lists, nearest first. A row is a distance and a bar.
      const scale = (RW - 34) / Math.max(120, Math.sqrt(Math.max(...cand.map((e) => e[0]), ...res.map((e) => e[0]), c[0])));
      const list = (k, x, items, cls, most) => items.slice(0, most).forEach((e, row) => {
        const y = RY(row), w = Math.max(3, Math.sqrt(e[0]) * scale), come = now.has(e[1]) && t === "expand" && !instant ? { start: [P[e[1]][0], P[e[1]][1], 8, 8], delay: 0.35, time: 0.45, ease: "io" } : {};
        L.push({ k: `${k}b${e[1]}`, t: "cell", x: x + 32 + w / 2, y, w, h: ROW - 4, r: 2.5, c: `is-f ${cls}`, g: 0, o: 0.92, ...come }, { k: `${k}n${e[1]}`, t: "text", x: x + 26, y, a: "end", s: String(dist(e)), c: "is-num", f: 11.5, ...(come.start ? { delay: 0.7 } : {}) });
      });
      L.push({ k: "h1", t: "text", x: LX, y: 10, a: "start", s: `results: at most ${ef}`, c: "is-ok is-strong", f: 13 }, { k: "h2", t: "text", x: RX2, y: 10, a: "start", s: "candidates", c: "is-c0 is-strong", f: 13 });
      range(ef).forEach((j) => { if (j >= res.length) L.push({ k: `slot${j}`, t: "cell", x: LX + RW / 2, y: RY(j), w: RW, h: ROW - 4, r: 2.5, c: "is-slot", s: "" }); });
      if (full) L.push({ k: "worst", t: "area", x: LX - 3, y: RY(ef - 1) - ROW / 2 + 0.5, w: RW + 6, h: ROW - 1, r: 4, c: "is-ok is-line", g: 0, z: 0 });
      list("r", LX, res, "is-ok", MOST);
      list("c", RX2, cand, "is-c0", MOST);
      if (cand.length > MOST) L.push({ k: "more", t: "text", x: RX2 + 26, y: RY(MOST), a: "end", s: `and ${cand.length - MOST}`, f: 11 });

      // How the average changes with ef.
      const C = chart({ k: "h", x: LX + 32, y: 322, w: W - LX - 40, h: 58, xs: [1, MOST], ys: [0, 1], xt: [1, 4, 8, 12, 16], yt: [0, 1], yf: (v) => `${100 * v}\u202f%`, xname: "" }), line = (j, m) => range(MOST, (e) => [C.X(e + 1), C.Y(stat[e + 1][j] / m)]);
      L.push(...C.shapes, ...curve("c0", line(0, 1), "is-ok is-line is-bold"), ...curve("c1", line(1, 80), "is-c5 is-line is-bold"));
      L.push({ k: "p0", t: "dot", x: C.X(ef), y: C.Y(stat[ef][0]), r: 5.5, c: "is-ok is-f", g: 0.3 }, { k: "p1", t: "dot", x: C.X(ef), y: C.Y(stat[ef][1] / 80), r: 5.5, c: "is-c5 is-f", g: 0.2 });
      L.push({ k: "t0", t: "text", x: LX, y: 300, a: "start", s: `${pct(100 * stat[ef][0])} find the nearest`, c: "is-ok is-strong", f: 12.5 }, { k: "t1", t: "text", x: W - 6, y: 300, a: "end", s: `${Math.round(stat[ef][1])} distances`, c: "is-c5 is-strong", f: 12.5 }, { k: "tx", t: "text", x: LX, y: 394, a: "start", s: "ef", c: "is-strong", f: 12.5 });
      board.draw(L, instant);
      ui.setCaption(f.cap);
    }
    const player = new Player(fig, { frames: make(), interval: 1000, apply: draw });
    const again = () => { player.touched = true; const f = make(); player.setFrames(f); player.go(f.length - 1, true); };
    board.drag((key, x, y) => { q = [clamp(x, 6, PW - 6), clamp(y, 6, H - 6)]; again(); });
    tools(ui).slider("ef", { min: 1, max: MOST, value: ef, format: String }, (v) => { ef = v; again(); });
    player.playWhenVisible();
  });

  /* ---------------------------------------------- choosing the neighbours */
  register("select-heuristic", (fig) => {
    const W = 860, H = 408, PW = 566, BOX = [0, 0, PW, H], CAND = 30;
    const ui = frame(fig, { title: "The neighbours of a new point" });
    const board = new Board(ui, W, H, { min: 640, grow: 1.15 });
    // A dense group on the right of p, some smaller groups around it, and no two points on top of each other.
    const P = [], r = rng(12), put = (n, x, y, sx, sy, free) => { for (let got = 0, tries = 0; got < n && tries < 4000; tries++) { const q = [x + sx * gauss(r), y + sy * gauss(r)]; if (q[0] < 12 || q[0] > PW - 12 || q[1] < 12 || q[1] > H - 12 || d2(q, [262, 208]) < free ** 2 || P.some((e) => d2(e, q) < 19 ** 2)) continue; P.push(q); got++; } };
    put(20, 354, 180, 28, 32, 48); put(6, 132, 116, 24, 22, 118); put(6, 146, 314, 26, 20, 118); put(5, 296, 336, 22, 14, 118); put(4, 236, 70, 20, 12, 118); put(44, PW / 2, H / 2, 260, 180, 172);
    const N = P.length;
    const web = new Points(board, [0, 0, W, H], { palette: [mix("var(--vz-edge)", 90)], size: 3, under: true });
    let p = [262, 208], rule = "heuristic", m = 5, frames = [];
    const TONE = [2, 5, 1, 6, 3, 0, 4, 7];      // the areas lie on each other, and green with orange would be brown

    // The candidates in the order of their distance. Candidates that are skipped one after another make one step.
    function make() {
      const list = best(N, CAND, (i) => d2(P[i], p)).map((e) => e[1]), kept = [], out = [], F = [{ t: "start", kept: [], out: [], at: 0, hold: 1.6 }];
      let group = [];
      const flush = (at) => { if (group.length) { F.push({ t: "skip", kept: kept.slice(), out: out.slice(), group, at }); group = []; } };
      list.forEach((c, i) => {
        if (kept.length === m) return;
        const by = rule === "nearest" ? undefined : kept.find((k) => d2(P[k], P[c]) < d2(P[c], p));
        if (by === undefined) { flush(i); kept.push(c); F.push({ t: "keep", kept: kept.slice(), out: out.slice(), c, at: i + 1 }); } else { group.push([c, by]); out.push([c, by]); }
        if (i === list.length - 1) flush(i + 1);
      });
      F.push({ t: "end", kept: kept.slice(), out: out.slice(), at: F[F.length - 1].at, hold: 3 });
      frames = F;
      frames.list = list; tell(F, list);
      return F;
    }
    // The part of the box that is nearer to c than to p.
    function half(c) {
      const nx = c[0] - p[0], ny = c[1] - p[1], k = (c[0] ** 2 + c[1] ** 2 - p[0] ** 2 - p[1] ** 2) / 2, side = ([x, y]) => nx * x + ny * y - k, box = [[0, 0], [PW, 0], [PW, H], [0, H]], poly = [], cut = [];
      box.forEach((a, i) => { const b = box[(i + 1) % 4], u = side(a), v = side(b); if (u >= 0) poly.push(a); if ((u >= 0) !== (v >= 0)) { const t = u / (u - v), z = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; poly.push(z); cut.push(z); } });
      return { poly, cut };
    }
    const RX = 600, RECALL = [["ef = 20", 0.718, 0.969], ["ef = 160", 0.86, 1]];
    function draw(f, i, instant) {
      const L = [], list = frames.list, tone = (v) => TONE[f.kept.indexOf(v) % 8], isCand = new Set(list), far1 = f.at ? far(P[list[Math.min(f.at, list.length) - 1]], p) : 0, smart = rule === "heuristic";
      web.set({ x: P.map((q) => q[0] / W), y: P.map((q) => q[1] / H), c: P.map(() => 0), size: P.map((_, v) => (isCand.has(v) ? 0 : 1)) }, { time: 0.1, instant: true });
      if (smart) f.kept.forEach((v) => { const { poly, cut } = half(P[v]); if (poly.length > 2) L.push({ k: `h${v}-${p.map(Math.round).join("-")}`, t: "path", d: `M${poly.map((q) => q.map((z) => z.toFixed(1)).join(" ")).join("L")}Z`, c: `is-fill is-c${tone(v)}`, o: 0.75 }); if (cut.length === 2) L.push({ k: `b${v}`, t: "line", x: cut[0][0], y: cut[0][1], x2: cut[1][0], y2: cut[1][1], c: `is-c${tone(v)} is-thin is-dash`, o: 0.9 }); });
      if (far1 && f.t !== "end") L.push(...hoop("ring", p[0], p[1], far1, "is-c7", BOX, { time: 0.5, ease: "io", o: 0.8 }));
      for (const [c, by] of f.out) L.push({ k: `s${c}`, t: "line", x: P[c][0], y: P[c][1], x2: P[by][0], y2: P[by][1], c: `is-c${tone(by)} is-hair`, start: [...P[c]], o: 0.9 });
      f.kept.forEach((v) => L.push({ k: `l${v}`, t: "line", x: p[0], y: p[1], x2: P[v][0], y2: P[v][1], c: `is-c${tone(v)} is-wide`, g: 0.2, start: [...p], time: 0.45, ease: "io" }));
      const group = new Set((f.group || []).map((e) => e[0])), gone = new Map(f.out);
      list.forEach((v, rank) => { const k = f.kept.includes(v), g = gone.has(v), now = f.c === v || group.has(v); L.push({ k: `d${v}`, t: "dot", x: P[v][0], y: P[v][1], r: k ? 10.5 : now ? 8.5 : 7.5, s: k || now || rank < 9 ? `${rank + 1}` : "", f: k ? 11.5 : 9.5, c: k ? `is-f is-c${tone(v)}` : g ? `is-c${tone(gone.get(v))}` : "is-f is-c7", g: now ? 0.45 : 0, z: k ? 0.7 : 0.2, o: g ? (now ? 1 : 0.75) : 1 }); });
      L.push({ k: "p", t: "dot", x: p[0], y: p[1], r: 13, s: "p", f: 14.5, c: "is-f is-cur is-grab", z: 1, g: 0.55, say: "the new point p" });

      // The links of the new node, and what the chapter has measured with each of the two rules.
      L.push({ k: "h1", t: "text", x: RX, y: 12, a: "start", s: `links of p: ${f.kept.length} of at most ${m}`, c: "is-strong", f: 13 });
      range(m).forEach((j) => { const v = f.kept[j], x = RX + 15 + 32 * j; L.push(v == null ? { k: `slot${j}`, t: "cell", x, y: 42, w: 28, h: 28, r: 6, c: "is-slot", s: "" } : { k: `t${v}`, t: "cell", x, y: 42, w: 28, h: 28, r: 6, c: `is-f is-c${tone(v)}`, s: `${list.indexOf(v) + 1}`, f: 13, g: 0, ...(f.c === v && f.t === "keep" && !instant ? { start: [P[v][0], P[v][1], 18, 18], time: 0.6, ease: "io" } : {}) }); });
      L.push({ k: "h2", t: "text", x: RX, y: 82, a: "start", s: `skipped: ${plural(f.out.length, "candidate")}`, f: 13, o: f.out.length ? 1 : 0.6 });
      L.push({ k: "h3", t: "text", x: RX, y: 176, a: "start", s: "recall@10, measured with 100,000", c: "is-strong", f: 13 }, { k: "h4", t: "text", x: RX, y: 194, a: "start", s: "vectors and M = 16", c: "is-strong", f: 13 });
      RECALL.forEach(([name, a, b], j) => {
        const y0 = 226 + 88 * j, BW = W - RX - 66;
        L.push({ k: `rn${j}`, t: "text", x: RX, y: y0, a: "start", s: name, f: 12.5 });
        [[a, "M nearest", !smart, "is-bad"], [b, "heuristic", smart, "is-ok"]].forEach(([v, s, on, c], e) => { const y = y0 + 22 + 25 * e; L.push({ k: `rb${j}${e}`, t: "cell", x: RX + (BW * v) / 2, y, w: BW * v, h: 20, r: 4, c: on ? `is-f ${c}` : c, s, f: 12, g: 0, o: on ? 1 : 0.75 }, { k: `rv${j}${e}`, t: "text", x: W - 6, y, a: "end", s: e || j === 0 ? v.toFixed(3) : v.toFixed(2), c: `is-num ${c}`, f: 14, o: on ? 1 : 0.75 }); });
      });
      board.draw(L, instant);
      ui.setCaption(f.cap);
    }
    // The first step of its kind gets a longer caption.
    function tell(F, list) {
      const seen = new Set(), first = (what) => !seen.has(what) && seen.add(what), rank = (v) => list.indexOf(v) + 1;
      for (const f of F) {
        const n = f.group ? f.group.length : 0, who = f.group ? [...new Set(f.group.map((e) => rank(e[1])))] : [], those = n === 1 ? `candidate ${rank(f.group[0][0])}` : `the next ${n} candidates`;
        f.cap = f.t === "start" ? `A beam search has found ${CAND} candidates for the neighbours of the new point p. They're numbered by their distance from p.`
          : f.t === "end" && rule === "nearest" ? `All ${f.kept.length} links go to the nearest points, most of which lie on the same side of p. From here, a search has no direct way to the other groups.`
          : f.t === "end" ? `The ${f.kept.length} links of p go in different directions. ${f.kept.length < m ? "In the plane, there's hardly room for more than 5 such neighbours, but in 128 dimensions there is." : "You can drag p or compare this with the other rule."}`
          : rule === "nearest" ? "The obvious rule is to link p with the nearest candidates, one after another."
          : f.t === "keep" && f.kept.length === 1 ? "The nearest candidate is always kept. Everything in the coloured part of the plane is nearer to this neighbour than to p."
          : f.t === "keep" ? (first("keep") ? `Candidate ${rank(f.c)} is nearer to p than to any of the neighbours. Since it lies in another direction, we **keep** it.` : `We **keep** candidate ${rank(f.c)} as well, since none of the neighbours is nearer to it than p.`)
          : first("skip") ? `${those[0].toUpperCase()}${those.slice(1)} ${n === 1 ? "is" : "are"} nearer to ${who.length === 1 ? `neighbour ${who[0]}` : "one of the neighbours"} than to p. Since a search can get there through ${who.length === 1 ? "this neighbour" : "the neighbours"}, we **skip** ${n === 1 ? "it" : "them"}.`
          : `We **skip** ${those}, since a search can get there through ${who.length === 1 ? `neighbour ${who[0]}` : "the neighbours"}.`;
      }
    }
    const player = new Player(fig, { frames: make(), interval: 1500, apply: draw });
    const again = (play) => { player.touched = true; const f = make(); player.setFrames(f); if (play && !reduced.matches) player.play(); else player.go(f.length - 1, true); };
    board.drag((key, x, y) => { p = [clamp(x, 14, PW - 14), clamp(y, 14, H - 14)]; again(false); });
    const tool = tools(ui);
    tool.toggle("Rule", [["heuristic", "heuristic"], ["nearest", "M nearest"]], rule, (v) => { rule = v; again(true); });
    tool.slider("M", { min: 2, max: 8, value: m, format: String }, (v) => { m = v; again(false); });
    player.playWhenVisible();
  });

  /* ---------------------------------------------------- recall and speed */
  register("recall-qps", (fig) => {
    // Measured on 100,000 SIFT-like vectors with 1000 queries, one thread: ef or nprobe, recall@10, microseconds per query.
    const SERIES = [
      { name: "HNSW, efConstruction 200", c: "is-c5", knob: "ef", pts: [[10, 0.896, 7.5], [16, 0.954, 10.2], [24, 0.979, 14.4], [32, 0.990, 21.2], [48, 0.996, 26.7], [64, 0.999, 33.0], [100, 0.999, 49.1], [160, 1.0, 72.9], [320, 1.0, 122.7]] },
      { name: "HNSW, efConstruction 100", c: "is-c1", knob: "ef", pts: [[10, 0.857, 8], [20, 0.933, 12], [40, 0.967, 21], [80, 0.977, 39], [160, 0.978, 71], [320, 0.978, 145]] },
      { name: "inverted file, 316 lists", c: "is-c0", knob: "nprobe", pts: [[1, 0.650, 20], [2, 0.854, 31], [4, 0.963, 44], [8, 0.995, 87], [16, 0.999, 129], [32, 1.0, 233]] },
      { name: "brute force", c: "is-c2", knob: "", pts: [[0, 1.0, 937]] },
    ];
    const W = 860, H = 404, X0 = 62, CW = 520, Y0 = 16, CH = 330, LAST = 0.0005, PX = 624;
    const ui = frame(fig, { title: "The time for a given recall" });
    const board = new Board(ui, W, H, { min: 640, grow: 1.15 });
    // The axis is stretched near 1: each step to the right halves the share of missed neighbours or so.
    const u = (v) => Math.log(0.4 / Math.max(LAST, 1 - v)) / Math.log(0.4 / LAST), X = (v) => X0 + CW * u(v), back = (x) => 1 - 0.4 * Math.exp((-(x - X0) / CW) * Math.log(0.4 / LAST));
    const Y = (us) => Y0 + CH - (CH * Math.log(1e6 / us / 800)) / Math.log(200000 / 800);
    const STEPS = [0.6, 0.7, 0.8, 0.85, 0.9, 0.93, 0.95, 0.96, 0.97, 0.975, 0.98, 0.985, 0.99, 0.995, 0.999, 1];
    let need = 0.95, slider = null;
    function draw(instant) {
      const L = [];
      for (const [q, s] of [[1000, "1000"], [10000, "10,000"], [100000, "100,000"]]) L.push({ k: `g${q}`, t: "line", x: X0, y: Y(1e6 / q), x2: X0 + CW, y2: Y(1e6 / q), c: "is-grid is-hair" }, { k: `gt${q}`, t: "text", x: X0 - 8, y: Y(1e6 / q), a: "end", s, c: "is-tick" });
      L.push({ k: "base", t: "line", x: X0, y: Y0 + CH, x2: X0 + CW, y2: Y0 + CH, c: "is-axis" });
      for (const v of [0.6, 0.8, 0.9, 0.95, 0.98, 0.99, 0.995, 0.999, 1]) if (Math.abs(X(v) - clamp(X(need), X0 + 26, X0 + CW - 10)) > 42) L.push({ k: `x${v}`, t: "text", x: X(v), y: Y0 + CH + 15, s: v === 1 ? "1.000" : String(v), c: "is-tick" });
      L.push({ k: "xn", t: "text", x: X0 + CW, y: Y0 + CH + 35, a: "end", s: "recall@10", c: "is-strong", f: 13 }, { k: "yn", t: "text", x: X0 + 8, y: Y0 + 4, a: "start", s: "queries per second", c: "is-strong", f: 13 });
      const nx = X(need);
      L.unshift({ k: "bad", t: "area", x: X0, y: Y0 + 16, w: Math.max(1, nx - X0), h: CH - 16, r: 0, c: "is-bad is-soft", g: 0, z: 0, o: 1, time: instant ? 0 : 0.35, ease: "io" });
      const picks = SERIES.map((q) => q.pts.filter((e) => e[1] >= need - 1e-9).sort((a, b) => a[2] - b[2])[0]);
      SERIES.forEach((q, i) => {
        const pts = q.pts.map((e) => [X(e[1]), Y(e[2])]);
        if (pts.length > 1) L.push(...curve(`s${i}-`, pts, `${q.c} is-line is-bold`, { g: 0.08 }));
        q.pts.forEach((e, j) => { const on = e === picks[i]; L.push({ k: `d${i}-${j}`, t: "dot", x: pts[j][0], y: pts[j][1], r: on ? 9 : e[1] >= need - 1e-9 ? 4.5 : 3.5, c: `${q.c} is-f`, g: on ? 0.6 : 0, z: on ? 0.7 : 0.2, o: e[1] >= need - 1e-9 ? 1 : 0.6 }); });
      });
      L.push({ k: "need", t: "line", x: nx, y: Y0 + 14, x2: nx, y2: Y0 + CH, c: "is-line is-cur", g: 0.2, time: instant ? 0 : 0.35, ease: "io" });
      L.push({ k: "grip", t: "cell", x: clamp(nx, X0 + 26, X0 + CW - 10), y: Y0 + CH + 15, w: 52, h: 22, r: 11, c: "is-f is-cur is-grab", s: need === 1 ? "1.000" : need.toFixed(3), f: 12.5, z: 1, g: 0.3, say: "the recall that you need", time: instant ? 0 : 0.35, ease: "io" });
      // What the best setting of each method costs.
      L.push({ k: "h", t: "text", x: PX, y: 14, a: "start", s: "time per query, best setting", c: "is-strong", f: 13 });
      SERIES.forEach((q, i) => {
        const e = picks[i], y = 46 + 84 * i, BW = W - PX - 6, w = e ? Math.max(3, (BW * e[2]) / 937) : 3;
        L.push({ k: `n${i}`, t: "text", x: PX, y, a: "start", s: q.name, c: `is-strong ${q.c}`, f: 13 });
        L.push({ k: `v${i}`, t: "text", x: PX, y: y + 21, a: "start", s: e ? `${e[2]} µs${q.knob ? `  with ${q.knob} = ${e[0]}` : ""}` : "never gets there", c: e ? "is-num" : "is-bad", f: 13.5 });
        if (e) L.push({ k: `b${i}`, t: "cell", x: PX + w / 2, y: y + 43, w, h: 14, r: 3, c: `is-f ${q.c}`, g: 0.1 });
      });
      board.draw(L, instant);
      const [a, b, , d] = picks, fast = picks.filter(Boolean).sort((p, q) => p[2] - q[2])[0];
      ui.setCaption(`For a recall of at least ${need === 1 ? "1.000" : need}, the fastest index takes **${fast[2]} µs** per query, while brute force takes ${Math.round(d[2] / fast[2])} times as long. ${!b && a ? "The graph built with efConstruction = 100 never gets there." : "In the red part of the chart, the recall is too low. Note that its axis is stretched near 1."}`);
    }
    const set = (v) => { need = v; draw(false); };
    board.drag((key, x) => { const v = clamp(back(x), 0.6, 1), s = STEPS.reduce((a, b) => (Math.abs(u(b) - u(v)) < Math.abs(u(a) - u(v)) ? b : a)); if (slider) slider.set(STEPS.indexOf(s)); set(s); });
    slider = tools(ui).slider("Recall needed", { min: 0, max: STEPS.length - 1, value: STEPS.indexOf(need), format: (v) => (STEPS[v] === 1 ? "1.000" : String(STEPS[v])) }, (v) => set(STEPS[v]));
    draw(true);
  });

  /* ---------------------------------------------------------- prefetching */
  register("prefetch-timeline", (fig) => {
    // A model: six vectors, a load takes `lat` cycles, a distance takes 9 cycles, and one load can start in each cycle.
    const N = 6, WORK = 9, W = 860, H = 398, X0 = 14, BW = 700, ROWS = ["no prefetching", "prefetch the next vector", "prefetch all six vectors first"], TONE = [5, 0, 2, 6, 1, 3], RH = 15;
    const ui = frame(fig, { title: "Six vectors with and without prefetching" });
    const board = new Board(ui, W, H, { min: 640, grow: 1.15 });
    let lat = 40;
    const plans = () => {
      const none = [], next = [], all = [];
      let t = 0;
      for (let i = 0; i < N; i++) { none.push([t, t + lat, t + lat, t + lat + WORK]); t += lat + WORK; }
      const ready = [lat], asked = [0];
      t = 0;
      for (let i = 0; i < N; i++) { if (i + 1 < N) { asked[i + 1] = t; ready[i + 1] = t + lat; } const go = Math.max(t, ready[i]); next.push([asked[i], ready[i], go, go + WORK]); t = go + WORK; }
      t = 0;
      for (let i = 0; i < N; i++) { const go = Math.max(t, i + lat); all.push([i, i + lat, go, go + WORK]); t = go + WORK; }
      return [none, next, all].map((ops) => ({ ops, end: ops[N - 1][3] }));
    };
    const RY = (r) => 34 + 126 * r;
    let runs = 0;
    function draw(run) {
      const P = plans(), total = P[0].end, X = (c) => X0 + (c / total) * BW, L = [], T = 3.6;
      // A bar grows for as long as its part of the work takes. All of them run on the same time.
      const bar = (k, a, b, y, h, c, more) => L.push({ k: `${k}-${runs}`, t: "cell", x: (X(a) + X(b)) / 2, y, w: Math.max(1, X(b) - X(a) - 1), h, r: 2, c, ...more, ...(run ? { start: [X(a), y, 0.5, h], delay: (a / total) * T, time: Math.max(0.05, ((b - a) / total) * T), ease: "lin" } : {}) });
      if (run) runs++;
      P.forEach(({ ops, end }, r) => {
        const y0 = RY(r), first = Math.round(P[0].end / end * 10) / 10;
        L.push({ k: `r${r}`, t: "text", x: X0, y: y0 - 20, a: "start", s: ROWS[r], c: "is-strong", f: 13.5 });
        L.push({ k: `f${r}`, t: "area", x: X0 - 6, y: y0 - 8, w: BW + 12, h: N * RH + 6, r: 6, c: "", g: 0, z: 0 });
        ops.forEach(([a, b, c, d], i) => { const y = y0 + 3 + RH * i; bar(`w${r}${i}`, a, b, y, 7, "is-f is-c7", { g: 0, o: 0.5 }); bar(`d${r}${i}`, c, d, y, RH - 3, `is-f is-c${TONE[i]}`, { g: 0.12 }); });
        const late = run ? { delay: (end / total) * T } : {};
        L.push({ k: `e${r}`, t: "line", x: X(end), y: y0 - 8, x2: X(end), y2: y0 + N * RH - 2, c: r ? "is-ok is-line" : "is-bad is-line", g: 0.1, ...late });
        L.push({ k: `c${r}`, t: "text", x: W - 6, y: y0 + 26, a: "end", s: `${end} cycles`, c: `is-num ${r === 2 ? "is-ok" : ""}`, f: 16, ...late });
        if (r) L.push({ k: `s${r}`, t: "text", x: W - 6, y: y0 + 50, a: "end", s: `${first.toFixed(1)} times faster`, c: r === 2 ? "is-ok" : "", f: 13, ...late });
      });
      const mid = (RY(0) + RY(2) + N * RH - 10) / 2, tall = RY(2) - RY(0) + N * RH + 6;
      if (run) L.push({ k: `now-${runs}`, t: "cell", x: X0 + BW, y: mid, w: 1.6, h: tall, r: 0, c: "is-f is-cur", g: 0.2, start: [X0, mid, 1.6, tall], time: T, ease: "lin" });
      board.draw(L, !run);
      ui.setCaption(`Grey is waiting for a vector, and colour is computing its distance. If all six loads start first, the waits overlap and this model gets by with **${P[2].end} cycles rather than ${P[0].end}**.`);
    }
    const tool = tools(ui);
    tool.button("Run", () => draw(true), "is-primary");
    tool.slider("Memory latency", { min: 10, max: 120, step: 5, value: lat, format: (v) => `${v} cycles` }, (v) => { lat = v; draw(false); });
    draw(false);
    if (!reduced.matches) onView(fig, () => draw(true), 0.6);
  });
})();
