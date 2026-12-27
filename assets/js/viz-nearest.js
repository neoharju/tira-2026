/* Figures for chapter 46: vector search on a GPU. The chapter is only in English, and its code is only C++.
   The colours are the ones of the product in chapter 45: queries are blue, vectors are orange, and their distances and the results are
   green. A neighbour that a search doesn't find is red. On a map, the vectors are pale points, and each list (a cell) has its own hue.
   The points of the maps lie in the plane, but the algorithms are the ones of the chapter, and they run in the browser again when
   the reader changes something. If two distances are equal, the smaller number wins, as in the chapter. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, reduced } = V;
  const { Board, Points, Lines, tools, facts, film, swap, plural, comma, fixed, nb, range, rng, shuffle, ramp, curve } = V.kit;
  // In a caption, a number and its unit stay on the same line.
  const frame = (...a) => { const ui = V.frame(...a), say = ui.setCaption; ui.setCaption = (s) => say(s.replace(/(\d) (?=ms\b|%|KB\b|million\b)/g, "$1\u00a0")); return ui; };

  /* All times and speeds of this chapter that the figures show. THEY ARE PROVISIONAL, like the marked numbers in the text of the
     chapter: we'll measure them again, and then only this table has to change. */
  const MEASURED = {
    memory: 264,             // provisional: GB in a second from the memory of the GPU
    units: 43,               // provisional: the matrix units with bytes, in 10^12 multiply-adds in a second
    // provisional: ms for 10,240 queries and a million vectors. For the lists, these are the times for the centroids and for the lists.
    exact: 53.25,
    lists1024: [[1.11, 2.87], [1.20, 4.09], [1.35, 4.48], [1.55, 5.00], [1.86, 5.55], [2.31, 6.05]],      // 1, 2, 4, 8, 16, 32 lists for each query
    lists4096: [[1.49, 2.45], [1.90, 3.49], [2.35, 4.42], [2.90, 4.67], [3.87, 5.25], [4.77, 5.96]],
    graph: [2.96, 3.93, 4.56, 5.21, 6.49, 12.77, 16.83],                                                  // a list with 10, 16, 20, 24, 32, 48, 64 places
    // provisional: ms for a batch with 32, 96, 320, 1,024, 3,200 and 10,240 queries
    batches: { exact: [1.12, 1.18, 2.07, 5.04, 16.19, 53.25], lists: [0.89, 1.08, 1.55, 2.41, 3.33, 6.77], graph: [0.09, 0.11, 0.18, 0.53, 1.47, 4.65] },
  };

  const narrow = (fig) => fig.clientWidth < 560;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const BLUE = "var(--vz-c5)", ORANGE = "var(--vz-c0)", GREEN = "var(--vz-c2)";
  const mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`;
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const word = (n, big) => { const s = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][n] || comma(n); return big ? s[0].toUpperCase() + s.slice(1) : s; };
  // Another film after a change by the reader. The shapes that both films have move to their new places, and the new film plays.
  function change(player, frames, i = 0) {
    player.touched = true;
    player.soft = true;
    player.i = i;
    player.setFrames(frames, true);
    player.soft = false;
    if (reduced.matches) player.go(frames.length - 1, true); else player.play();
  }
  // A grip that only has some places. The pointer moves it to the nearest one, and an arrow key to the next one.
  function stops(board, count, at, now, set) {
    let from = 0;
    return (x, y, phase) => {
      if (!board.held) { set(range(count).reduce((a, i) => (Math.abs(at(i) - x) < Math.abs(at(a) - x) ? i : a), 0)); return; }
      if (phase !== "move") { from = x; return; }
      const i = clamp(now() + Math.sign(x - from), 0, count - 1);
      from = at(i); board.held = [from, y];
      set(i);
    };
  }

  /* -------------------------------------------------------- batch-distances */
  /* A table of distances with a row for each query and a column for each vector. The same number of distances is calculated with
     batches of different sizes. An orange strip is a vector that comes from the memory, and it's as long as there are queries that
     use it. With 256 queries, the table falls apart into the tables of 8 warps, which have the same vectors but other queries. */
  register("batch-distances", (fig) => {
    const BATCH = [1, 8, 32, 256], ROWS = 32, QUERIES = 10240, VECTORS = 1e6, BYTES = 128;
    const ui = frame(fig, { title: "Distances from a single load" });
    const small = narrow(fig), W = small ? 430 : 860, COLS = small ? 64 : 128, P = small ? 5.6 : 5.85, GX = small ? 62 : 104, TOP = 26, BAR = 22, GY = TOP + BAR + 11, TALL = ROWS * P, SPLIT = small ? 9 : 12, NARROW = P - (7 * SPLIT) / COLS;
    const n = ROWS * COLS, RULER = GY + TALL + (small ? 78 : 76), H = RULER + 82, board = new Board(ui, W, H), show = facts(ui.stage);
    const cells = new Points(board, [0, 0, W, H], { palette: [mix("var(--vz-edge)", 50), GREEN], size: 0.74 * P, arc: 0 });
    const colX = (c, q) => (q < 256 ? GX + (c + 0.5) * P : GX + (c + 0.5) * NARROW + Math.floor((8 * c) / COLS) * SPLIT), rowY = (r) => GY + (r + 0.5) * P;
    // A load takes 32 vectors for `tall` queries. With one query for each block, four blocks do this at the same time.
    const tall = (q) => Math.min(q, 32), blocks = (q) => (q === 1 ? 4 : 1), groups = (q) => (q < 256 ? COLS / 32 : 1), steps = (q) => (32 / (tall(q) * blocks(q))) * groups(q);
    const stepOf = (r, c, q) => Math.floor(r / (tall(q) * blocks(q))) * groups(q) + (q < 256 ? c >> 5 : 0), loaded = (q, step) => step * blocks(q) * (q < 256 ? 32 : COLS / 8);
    const memory = (q) => (1e3 * (QUERIES / q) * VECTORS * BYTES) / (1e9 * MEASURED.memory), units = (1e3 * QUERIES * VECTORS * BYTES) / (1e12 * MEASURED.units);
    const flat = { c: new Float32Array(n), full: new Float32Array(n).fill(1) }, look = new Map(BATCH.map((q) => {
      const x = new Float32Array(n), y = new Float32Array(n), at = new Float32Array(n);
      for (let r = 0, i = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++, i++) { x[i] = colX(c, q) / W; y[i] = rowY(r) / H; at[i] = stepOf(r, c, q) + 0.8; }
      return [q, { x, y, at }];
    }));
    let timed = 0, tool = null;

    // The steps for one size of the batch: the empty table, single loads, and then all others together.
    function part(q) {
      const last = steps(q), first = Math.min(q === 1 ? groups(q) : q === 8 ? 2 : last, last), one = q === 256 ? 1.5 : 0.75;
      return [{ q, step: 0, hold: 3.4 }, ...range(first, (i) => ({ q, step: i + 1, from: i, time: one, hold: i ? 1.1 : q === 256 ? 5 : 4.2, paper: q === 32 && !i })), last > first && { q, step: last, from: first, time: 0.12 * (last - first), fast: true, hold: 7 }, q > 8 && { q, step: last, from: last, done: true, hold: 5 }].filter(Boolean);
    }
    const tour = [1, 32, 256].flatMap(part);

    function strips(f, L) {
      const { q } = f, t = tall(q), b = blocks(q), g = groups(q);
      if (f.fast) for (let s = f.from; s < f.step; s++) for (let i = 0; i < b; i++) {
        const row = Math.floor(s / g) * t * b + i * t, x = GX + ((s % g) + 0.5) * 32 * P, delay = 0.12 * (s + 0.8 - f.from) - 0.4;
        L.push({ k: `s${s}-${i}`, t: "cell", x, y: rowY(row + (t - 1) / 2), w: 32 * P - 3, h: 0.5, r: 0, c: "is-c0 is-f is-thin", g: 0, start: [x, TOP + BAR / 2, 32 * P - 3, BAR], delay: Math.max(0, delay), time: Math.min(0.4, 0.4 + delay), ease: "in" });
      } else for (let i = 0; i < b; i++) for (let c = 0; c < COLS; c++) {
        if (stepOf(i * t, c, q) !== f.from % g) continue;
        const row = Math.floor(f.from / g) * t * b + i * t, own = q < 256 || c < COLS / 8, home = own ? c : c % (COLS / 8), y = rowY(row + (t - 1) / 2);
        L.push({ k: `s${f.from}-${i}-${c}`, t: "cell", x: colX(c, q), y, w: 0.62 * P, h: t * P - 1, r: 1, c: "is-c0 is-f is-thin", g: 0, o: own ? 1 : 0.5, start: own ? [colX(c, q), TOP + BAR / 2, 0.62 * P, BAR] : [colX(home, q), y, 0.62 * P, t * P - 1], delay: own ? 0.04 * i : 0.6, time: own ? 0.5 : 0.55, ease: "io" });
      }
    }
    function ruler(q, L) {
      const x0 = small ? 84 : 160, x1 = W - 40, X = (ms) => x0 + ((x1 - x0) * Math.log10(ms / 10)) / 3, M = RULER, U = RULER + 34, F = small ? 12.5 : 13, m = memory(q), limit = Math.max(m, units);
      for (const v of [10, 100, 1000, 10000]) L.push({ k: `t${v}`, t: "line", x: X(v), y: M - 10, x2: X(v), y2: U + 14, c: "is-hair is-grid" }, { k: `tl${v}`, t: "text", x: X(v), y: U + 28, s: nb(`${comma(v)} ms`), f: F, c: "is-tick" });
      L.push({ k: "lm", t: "text", x: 4, y: M, s: "the memory", a: "start", f: F, c: m > units ? "is-strong" : "" }, { k: "lu", t: "text", x: 4, y: U, s: "the units", a: "start", f: F, c: m > units ? "" : "is-strong" });
      L.push({ k: "am", t: "line", x: x0, y: M, x2: x1, y2: M, c: "is-axis" }, { k: "au", t: "line", x: x0, y: U, x2: X(units), y2: U, c: "is-axis" }, { k: "av", t: "line", x: X(units) + (small ? 60 : 66), y: U, x2: x1, y2: U, c: "is-axis" });
      BATCH.forEach((b) => L.push({ k: `g${b}`, t: "dot", x: X(memory(b)), y: M, r: 4, c: "is-f is-c7", g: 0, o: 0.8 }, { k: `gl${b}`, t: "text", x: X(memory(b)), y: M + 15, s: String(b), f: F, c: b === q ? "is-c5 is-strong" : "" }));
      L.push({ k: "lb", t: "text", x: x0 - 12, y: M + 15, s: "batch", a: "end", f: F });
      L.push({ k: "lim", t: "line", x: X(limit), y: m > units ? M + 24 : M - 10, x2: X(limit), y2: U + (m > units ? 10 : -8), c: `is-dash ${m > units ? "is-c0" : "is-c2"}`, g: 0 });
      L.push({ k: "lt", t: "text", x: x0, y: M - (small ? 37 : 39), s: "time for 10,240 queries and a million vectors", a: "start", f: F });
      L.push({ k: "dm", t: "dot", x: X(m), y: M, r: 7.5, c: "is-c0 is-f", g: m > units ? 0.35 : 0 }, { k: "vm", t: "text", x: X(m), y: M - 18, s: nb(`${comma(m)} ms`), f: small ? 13 : 14.5, c: "is-num is-c0" });
      L.push({ k: "du", t: "dot", x: X(units), y: U, r: 7.5, c: "is-c2 is-f", g: m > units ? 0 : 0.35 }, { k: "vu", t: "text", x: X(units) + 14, y: U, a: "start", s: nb(`${comma(units)} ms`), f: small ? 13 : 14.5, c: "is-num is-c2 is-over" });
    }
    function draw(f, instant) {
      const { q, step } = f, L = [], F = small ? 12.5 : 13, { x, y, at } = look.get(q);
      if (!step) { cells.set({ x, y, c: flat.c }, { time: 0.9, instant }); board.clock(0, 0); timed = 0; } else {
        if (timed !== q) { board.clock(f.from, 0); cells.set({ x, y, c: flat.full, at, was: { c: flat.c } }, { instant: true }); timed = q; }
        board.clock(step, instant ? 0 : f.time);
      }
      const now = step && !f.done ? f.from : step, busy = (r) => (f.fast || f.done ? true : Math.floor(r / (tall(q) * blocks(q))) === Math.floor(Math.min(now, steps(q) - 1) / groups(q)));
      // The queries on the left, and at the top the vectors.
      for (let r = 0; r < ROWS; r++) L.push({ k: `q${r}`, t: "cell", x: GX - (small ? 15 : 25), y: rowY(r), w: small ? 16 : 32, h: 0.62 * P, r: 1.6, c: "is-c5 is-f is-thin", g: 0, o: busy(r) ? 1 : 0.32 });
      if (q === 256) range(7, (j) => range(ROWS, (r) => L.push({ k: `q${j + 1}-${r}`, t: "cell", x: colX(((j + 1) * COLS) / 8, q) - NARROW / 2 - SPLIT / 2, y: rowY(r), w: SPLIT - 5, h: 0.62 * P, r: 1.2, c: "is-c5 is-f is-thin", g: 0, start: [GX - (small ? 15 : 25), rowY(r)], time: 0.7, ease: "io" })));
      for (let c = 0; c < COLS; c++) L.push({ k: `v${c}`, t: "cell", x: colX(c, q), y: TOP + BAR / 2, w: 0.62 * P, h: BAR, r: 1.6, c: "is-c0 is-f is-thin", g: 0, o: q === 256 ? (c < COLS / 8 ? 1 : 0.4) : f.fast || f.done || !step || c >> 5 === f.from % groups(q) ? 1 : 0.4 });
      L.push({ k: "lv", t: "text", x: GX - 9, y: TOP + BAR / 2, s: "vectors", a: "end", f: F, c: "is-c0" }, { k: "lq", t: "text", x: GX - 9, y: GY + TALL + 13, s: "queries", a: "end", f: F, c: "is-c5" });
      if (q === 256) L.push({ k: "fm", t: "text", x: colX(COLS / 16 - 0.5, q), y: 11, s: "memory", f: F }, { k: "fl", t: "text", x: colX((COLS * 9) / 16 - 0.5, q), y: 11, s: "the same vectors from the L1 cache", f: F });
      if (step && !f.done && !(instant && f.fast)) strips(f, L);
      ruler(q, L);
      board.draw(L, instant);
      const many = loaded(q, step), all = (n * step) / steps(q);
      show([["distances", comma(all)], ["vectors loaded", comma(many)], ["bytes per distance", String(BYTES / q)]]);
      if (tool) tool.set(q);
      ui.setCaption(say(f));
    }
    function say({ q, step, done }) {
      const all = step === steps(q), times = Math.round(memory(q) / units);
      if (q === 1) return !step ? "A row of this table belongs to a query, a column to a vector, and a point stands for their distance. **Four blocks** start at once, all of them with just one query."
        : !all ? "All four blocks need the same 32 vectors, and yet every one of them loads these vectors for itself. A vector that we load therefore gives us **only one distance**."
        : `We've loaded a vector again for every distance in the table. At this rate, the memory takes **${comma(times)} times** as long as the units.`;
      if (q === 8) return !step ? "This time, a warp keeps eight queries in its registers rather than one."
        : !all ? "The 32 vectors that we've just loaded meet all eight queries at once. This gives us eight distances for every vector."
        : `Every vector now serves eight queries, which leaves us with an eighth of the loads. The memory still takes **${times} times** as long as the units.`;
      if (q === 32) return !step ? "A warp has enough registers for **32 queries**. They stay there while the vectors come and go."
        : !done ? "The warp loads 32 vectors and compares all of them with its 32 queries, which makes **1,024 distances** at once."
        : `Every vector now serves 32 queries. We're getting closer, but the memory still takes **${times} times** as long as the units.`;
      return !step ? "A block consists of eight warps, all with 32 queries of their own. The table falls apart into eight smaller ones, but they share **the same vectors**."
        : !done ? "Only the first warp loads these vectors from the memory. The other seven find them in the **L1 cache** of their SM."
        : "A vector from the memory now gives us 256 distances. For the first time, the memory is done before the units, meaning that **the units are the limit**.";
    }
    const player = film(fig, tour, 700, draw, say);
    tool = tools(ui).toggle("Queries in a batch", BATCH.map((q) => [q, comma(q)]), 1, (q) => change(player, part(q)));
    if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- any-order */
  /* The dot product of a query and a vector, which have 32 words each. In a step, each of the four lanes multiplies one word of the
     query by one word of the vector. An order says which word a lane has in which step, so it's a list with 4 rows and 8 columns.
     Here, the numbers in the words are from 0 to 3, so that the products stay small. */
  register("any-order", (fig) => {
    const ui = frame(fig, { title: "A better order for the words" });
    const small = narrow(fig), W = small ? 430 : 860, PER = small ? 16 : 32, P = small ? 23.5 : 24.4, GX = small ? 52 : 74, CH = small ? 20 : 24, QY = small ? 14 : 16, VY = small ? 78 : 62, NEXT = small ? 29 : 0;
    const TOP = small ? 160 : 132, CW = small ? 47 : 79, RH = small ? 46 : 58, H = TOP + 4 * RH + (small ? 34 : 6), F = small ? 12.5 : 13, board = new Board(ui, W, H), show = facts(ui.stage);
    const LANE = ["#4f8df5", "#e34948", "#e0a522", "#2fb4d8"], r = rng(9), fill = () => range(32, () => range(4, () => Math.floor(r() * 4))), Q = fill(), X = fill();
    const dot = (a, b) => sum(range(4, (e) => Q[a][e] * X[b][e])), RIGHT = sum(range(32, (i) => dot(i, i)));
    const ORDER = { unit: range(4, (t) => range(8, (e) => 4 * e + t)), near: range(4, (t) => range(8, (e) => 16 * (e >> 2) + 4 * t + (e & 3))), random: null };
    const another = () => { const all = shuffle(range(32), r); ORDER.random = range(4, (t) => all.slice(8 * t, 8 * t + 8)); };
    another();
    let order = "unit", only = false, picked = null, tool = null;
    const word = (i, y) => [GX + ((i % PER) + 0.5) * P, y + Math.floor(i / PER) * NEXT + CH / 2], place = (t, e) => [GX + (e + 0.5) * CW, TOP + (t + 0.5) * RH];
    // The lane of each word, and the loads of a lane: four words next to each other are one load if the lane needs all of them.
    const laneOf = (o) => { const lane = []; o.forEach((row, t) => row.forEach((i) => { lane[i] = t; })); return lane; }, whole = (lane, i) => range(4, (d) => lane[(i & ~3) + d]).every((t) => t === lane[i]);
    const loads = (o) => { const lane = laneOf(o); return Math.max(...range(4, (t) => sum(o[t].map((i) => (whole(lane, i) ? 1 / 4 : 1))))); };

    const scenes = () => [
      { o: "unit", done: 0, hold: 4.4 }, { o: "unit", done: 1, hold: 4.6 }, { o: "unit", done: 2, from: 1, hold: 1.6 }, { o: "unit", done: 8, from: 2, hold: 6 },
      { o: "near", done: 8, hold: 7, paper: true }, { o: "near", only: true, done: 8, hold: 5.4 }, { o: "random", done: 8, hold: 5 },
    ];
    function draw(f, instant) {
      const L = [], a = ORDER[f.o], b = f.only ? ORDER.unit : a, text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m });
      order = f.o; only = !!f.only;
      if (tool) { tool.order.set(order); tool.only.set(only); }
      [["q", "query", QY, a, "is-c5"], ["v", "vector", VY, b, "is-c0"]].forEach(([k, name, y, o, c]) => {
        const lane = laneOf(o);
        text(`l${k}`, GX - 9, y + CH / 2, name, { a: "end", c });
        for (let i = 0; i < 32; i++) {
          const [x, my] = word(i, y), all = whole(lane, i), left = all && i % 4 ? P / 2 : P / 2 - 2, right = all && i % 4 < 3 ? P / 2 : P / 2 - 2;
          L.push({ k: `m${k}${i}`, t: "cell", x, y: my, w: P - 2.4, h: CH, r: 4, s: String(i), f: F, c, g: 0 }, { k: `u${k}${i}`, t: "line", x: x - left, y: my + CH / 2 + 6, x2: x + right, y2: my + CH / 2 + 6, w: 4, c: "is-c1", tone: LANE[lane[i]], g: 0 });
        }
      });
      // The steps. A pair is a word of the query and a word of the vector.
      range(4, (t) => {
        L.push({ k: `r${t}`, t: "area", x: GX, y: TOP + t * RH + 2, w: 8 * CW, h: RH - 4, r: 8, c: "is-soft is-c1", tone: LANE[t] });
        L.push({ k: `ls${t}`, t: "cell", x: GX - (small ? 7 : 10), y: TOP + (t + 0.5) * RH, w: 5, h: RH - 10, r: 2, c: "is-c1 is-f is-thin", tone: LANE[t], g: 0 });
        text(`ln${t}`, GX - (small ? 14 : 18), TOP + (t + 0.5) * RH, small ? `lane\u00a0${t}` : `lane ${t}`, { a: "end" });
      });
      range(8, (e) => text(`st${e}`, GX + (e + 0.5) * CW, TOP - 10, small ? (e ? String(e) : "step 0") : `step ${e}`, { a: "middle" }));
      let total = 0, before = 0, wrong = 0;
      const dx = small ? 10.4 : 14, up = small ? 9 : 12, bw = small ? 19.6 : 26;
      for (let e = 0; e < f.done; e++) for (let t = 0; t < 4; t++) {
        const i = a[t][e], j = b[t][e], [x, y] = place(t, e), p = dot(i, j), fresh = f.from == null ? f.done === 1 : e >= f.from, delay = fresh ? 0.28 * (e - (f.from || 0)) + 0.07 * t : 0;
        total += p; if (!fresh) before += p; if (i !== j) wrong++;
        L.push({ k: `b${t}-${e}`, t: "area", x: x - 2 * dx - (small ? 1.5 : 4), y: y - up - CH / 2 - 3, w: 4 * dx + (small ? 3 : 8), h: CH + 6, r: 7, c: "is-bad", o: i === j ? 0 : 1 });
        L.push({ k: `q${i}`, t: "cell", x: x - dx, y: y - up, w: bw, h: CH, r: 5, s: String(i), f: F, c: "is-c5 is-f", g: 0, start: word(i, QY), delay, time: 0.55, ease: "io" });
        L.push({ k: `v${j}`, t: "cell", x: x + dx, y: y - up, w: bw, h: CH, r: 5, s: String(j), f: F, c: "is-c0 is-f", g: 0, start: word(j, VY), delay, time: 0.55, ease: "io" });
        L.push({ k: `p${i}`, t: "text", x, y: y + CH / 2 + (small ? 3 : 5), s: String(p), f: small ? 13 : 15, c: `is-num ${i === j ? "is-ok" : "is-bad"}`, start: [x, y - up], delay: delay + 0.5, time: 0.3 });
      }
      range(4, (t) => range(8, (e) => L.push({ k: `h${t}-${e}`, t: "area", x: GX + e * CW + 1, y: TOP + t * RH + 2, w: CW - 2, h: RH - 4, c: `is-soft${e < f.done ? " is-pick" : ""}`, o: 0.01, say: e < f.done ? `lane ${t}, step ${e}: the words ${a[t][e]} and ${b[t][e]}, product ${dot(a[t][e], b[t][e])}` : "" })));
      if (picked) { const [x, y] = place(...picked); L.push({ k: "pick", t: "area", x: x - CW / 2 + 1, y: y - RH / 2 + 2, w: CW - 2, h: RH - 4, r: 7, c: "is-line is-cur" }); }
      const tx = small ? GX + 8 * CW : 784, ty = small ? H - 13 : TOP + 2 * RH - 24, tone = wrong ? "is-bad" : "is-ok", move = f.done === 1 || f.from != null ? { from: before, delay: 0.5, time: Math.max(0.3, 0.28 * (f.done - (f.from || 0))) } : {};
      text("tt", small ? tx - 62 : tx, ty, "sum of all products", { a: small ? "end" : "middle" });
      L.push({ k: "to", t: "text", x: tx, y: small ? ty : ty + 32, s: String(total), a: small ? "end" : "middle", f: small ? 19 : 32, c: `is-num ${f.done ? tone : ""}`, ...move });
      if (!small) text("tr", tx, ty + 62, wrong ? `the right one is ${RIGHT}` : "", { a: "middle", c: "is-ok" });
      board.draw(L, instant);
      const la = loads(a), lb = loads(b);
      show([["loads of a lane", small ? `${la} + ${lb}` : `${la} for the query, ${lb} for the vector`], ["wrong pairs", wrong]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const a = ORDER[f.o], b = f.only ? ORDER.unit : a, pairs = range(32, (i) => [a[i >> 3][i & 7], b[i >> 3][i & 7]]);
      if (picked) { const [t, s] = picked, i = a[t][s], j = b[t][s]; return `In step ${s}, lane ${t} multiplies word ${i} of the query by word ${j} of the vector: ${nb(range(4, (e) => `${Q[i][e]} · ${X[j][e]}`).join(" + "))} = **${dot(i, j)}**.${i === j ? "" : " But these two words don't belong together."}`; }
      if (!f.done) return "The query and the vector consist of 32 words with four numbers each. **Four lanes** share them, and the line under a word has the colour of its lane. An unbroken line is one load.";
      if (f.done < 8) return "A lane multiplies one word of the query by the matching word of the vector in every step. The first step covers words 0 to 3, the next one words 4 to 7.";
      if (pairs.some(([i, j]) => i !== j)) return `We've changed the order of the query but not that of the vector. Words now meet that don't belong together, and the sum is **${sum(pairs.map(([i, j]) => dot(i, j))) === RIGHT ? "only right by chance" : "wrong"}**.`;
      if (f.o === "unit") return "The sum is right, but the words of a lane never lie next to each other in memory. Every one of them therefore takes **a load of its own**.";
      if (f.o === "near") return "Now a lane takes four neighbouring words at a time, for which **two loads** are enough. The pairs meet in a different order, but they're still the same pairs with the same sum.";
      return "Even a random order works. As long as the query and the vector are shuffled **in the same way**, every word still meets its partner.";
    }
    const player = film(fig, scenes(), 700, draw, say), ui2 = tools(ui), mine = () => { picked = null; swap(player, [{ o: order, only, done: 8 }]); };
    tool = {
      order: ui2.toggle("Order", [["unit", "every fourth word"], ["near", "next to each other"], ["random", "random"]], order, (o) => { if (o === "random") another(); order = o; mine(); }),
      only: ui2.toggle("New order for", [[false, "both"], [true, "only the query"]], only, (v) => { only = v; mine(); }),
    };
    board.pick((k) => { const m = /^h(\d)-(\d)$/.exec(k); if (!m) return; const p = [+m[1], +m[2]]; player.pause(); picked = picked && picked[0] === p[0] && picked[1] === p[1] ? null : p; draw(player.frames[player.i], false); });
    if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.playWhenVisible();
  });

  /* ---------------------------------------------------------- bound-stages */
  /* The k best of 16,384 vectors for one query, in stages. Only the vectors that are better than the bound go to the list, and the
     k-th best of the list is the bound of the next stage. If the vectors are sorted, too many of them are better, and a list with few
     places is full. Then we take a better bound from the ones that have a place, and repeat the stage with the list from before. */
  register("bound-stages", (fig) => {
    let view = "any", k = 10, factor = 4, room = 32, F = null, bars = 1, player = null, shown = "";
    const ui = frame(fig, { title: "Vectors that get past the bound", tabs: [["any", "Random order"], ["sorted", "Sorted vectors"]], tab: view, onTab: (v) => { view = v; const any = v === "any"; ks.el.hidden = fs.el.hidden = !any; rs.el.hidden = any; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, X0 = small ? 67 : 78, X1 = W - 10, Y0 = 48, TALL = small ? 200 : 218, BASE = Y0 + TALL + (small ? 116 : 112), H = BASE + 8, T = small ? 12.5 : 13, N = 16384, FIRST = 64, TEN = 10, HIGH = 2.4, LOW = -10.4;
    const board = new Board(ui, W, H), show = facts(ui.stage), cloud = new Points(board, [0, 0, W, H], { palette: [mix("var(--vz-edge)", 38), mix("var(--vz-edge)", 95), GREEN, "var(--vz-bad)"], size: 1, arc: 0, ground: true });
    // The place of the vector i from left to right: each stage from m to 4m has the same width.
    const across = (i) => X0 + ((X1 - X0) / 5) * (i < FIRST ? i / FIRST : 1 + Math.log(i / FIRST) / Math.log(4)), down = (d) => Y0 + (TALL * (HIGH - d)) / (HIGH - LOW), tall = (d) => 3 + (60 * (d - LOW)) / (HIGH - LOW);
    const r = rng(339), random = Float64Array.from({ length: N }, () => Math.log(-Math.log(1 - r()))), sorted = Float64Array.from({ length: N }, (_, i) => HIGH - 0.4 - (0.8 * (HIGH - LOW) * (across(i + 0.5) - X0)) / (X1 - X0));
    const xs = Float32Array.from({ length: N }, (_, i) => across(i + 0.5) / W), ys = (D) => Float32Array.from(D, (d) => down(d) / H), Y = { any: ys(random), sorted: ys(sorted) }, large = Float32Array.from({ length: N }, (_, i) => [3.2, 2.8, 2.2, 1.7, 1.35][i < FIRST ? 0 : Math.min(4, 1 + Math.floor(Math.log(i / FIRST) / Math.log(4)))]);
    const pale = new Float32Array(N);

    // The stages with vectors in a random order. Each step has the numbers of the vectors in the list.
    function stages() {
      const out = [], D = random;
      let kept = [], bound = Infinity;
      for (let begin = 0, end = FIRST, s = 0; begin < N; begin = end, end = Math.min(N, end * factor), s++) {
        const cand = [];
        for (let i = begin; i < end; i++) if (D[i] < bound) cand.push(i);
        const list = [...kept, ...cand], order = list.slice().sort((a, b) => D[a] - D[b]), next = D[order[k - 1]], q = { s, begin, end, cand, old: kept, bound, next, expected: begin ? (k * (end - begin)) / begin : end };
        out.push({ ...q, phase: "scan", list }, { ...q, phase: "cut", list: order });
        kept = order.slice(0, k); bound = next;
      }
      return out;
    }
    // The rounds with sorted vectors, always for the ten best: a list needs more places than that, or no other vector ever finds one.
    // The threads work on all parts of a stage at the same time, so the ones that find a place are from everywhere.
    function rounds() {
      const out = [], D = sorted, turn = rng(5);
      let kept = [], bound = Infinity;
      for (let begin = 0, end = FIRST, s = 0; begin < N; begin = end, end = Math.min(N, end * 4), s++) for (let round = 0, done = false; !done; round++) {
        const cand = [];
        for (let i = begin; i < end; i++) if (D[i] <= bound) cand.push(i);
        const fit = shuffle(cand.slice(), turn).slice(0, room - kept.length), list = [...kept, ...fit], order = list.slice().sort((a, b) => D[a] - D[b]), next = D[order[TEN - 1]];
        done = fit.length === cand.length;
        out.push({ s, begin, end, round, cand, fit, old: kept, bound, next, list, order, done });
        bound = next;
        if (done) kept = order.slice(0, TEN);
      }
      return out;
    }
    function scenes() {
      shown = "";
      if (view === "any") {
        F = stages();
        bars = Math.max(...F.map((q) => q.list.length));
        const all = F.filter((q) => q.phase === "scan");
        F.forEach((q) => { q.all = all; q.last = q === F[F.length - 1]; });
        return F.map((q, i) => ({ ...q, hold: i < 3 ? [4, 3.4, 3.4][i] : q.last ? 5 : q.phase === "scan" ? 2.2 : 1.3, time: 1.1, paper: q.last }));
      }
      F = rounds(); bars = room;
      const again = (i) => F.slice(0, i + 1).filter((q) => !q.done).length, times = (i) => range(5, (s) => F.slice(0, i + 1).filter((q) => q.s === s && !q.done).length);
      return F.map((q, i) => ({ ...q, again: again(i), times: times(i), last: i === F.length - 1, hold: q.s === 0 ? 4.6 : q.s === 1 ? (q.round < 2 ? 3.6 : 1.4) : i === F.length - 1 ? 5 : 0.9, paper: q.s === 3 && q.round === 1 }));
    }
    function draw(f, instant) {
      const L = [], any = view === "any", stay = any ? k : TEN, D = any ? random : sorted, text = (key, x, y, s, m) => L.push({ k: key, t: "text", x, y, s, a: "end", f: T, ...m }), PW = Math.min(small ? 5.6 : 12, (X1 - X0) / bars) * (any ? 1 : Math.max(1, Math.min(2, (X1 - X0) / bars / (small ? 5.6 : 12)))), barX = (i) => X0 + (i + 0.5) * PW;
      if (any) {
        if (shown !== "any") {      // one drawing of the cloud for the whole film: each point gets its colour when the clock passes by
          const c = new Float32Array(N).fill(1), at = new Float32Array(N), size = large.slice(), was = { c: pale, size: large.map((v) => 0.8 * v) };
          for (const q of f.all) { for (let i = q.begin; i < q.end; i++) at[i] = q.s + 0.02 + (0.85 * (i - q.begin)) / (q.end - q.begin); for (const i of q.cand) { c[i] = 2; size[i] = 3.6; } }
          board.clock(0, 0);
          cloud.set({ x: xs, y: Y.any, c, size, at, was }, { instant: true });
          shown = "any";
        }
        if (f.phase === "scan" && !instant) board.clock(f.s, 0);
        board.clock(f.s + (f.phase === "scan" ? 0.95 : 1), instant || f.phase !== "scan" ? 0 : f.time);
      } else {
        const c = new Float32Array(N), size = large.map((v) => 2 * v);
        for (let i = 0; i < f.begin; i++) c[i] = 1;
        for (const i of f.cand) c[i] = 3;
                cloud.set({ x: xs, y: Y.sorted, c, size }, { instant: instant || shown === "sorted", time: 0.8 });
        shown = "sorted";
      }
      // The frame of the chart, and the numbers of each stage above it.
      text("far", X0 - 10, Y0 + 8, "far"); text("near", X0 - 10, Y0 + TALL - 8, "near");
      for (const v of [64, 256, 1024, 4096, 16384]) { const x = across(v); L.push({ k: `g${v}`, t: "line", x, y: Y0, x2: x, y2: Y0 + TALL, c: "is-hair is-grid" }); text(`t${v}`, v === N ? x + 6 : x + (small ? 14 : 16), Y0 + TALL + 14, comma(v), { c: "is-tick" }); }
      L.push({ k: "base", t: "line", x: X0, y: Y0 + TALL, x2: X1, y2: Y0 + TALL, c: "is-axis" });
      if (any) {
        text("lf", X0 - 10, 10, "found", { c: "is-strong is-ok" }); text("le", X0 - 10, 29, "expected");
        f.all.forEach((q) => {
          const mid = (across(q.begin) + across(q.end)) / 2;
          L.push({ k: `e${q.s}`, t: "line", x: across(q.end), y: 2, x2: across(q.end), y2: Y0 + TALL, c: "is-hair is-grid" });
          text(`n${q.s}`, mid, 29, comma(q.expected), { a: "middle" });
          if (q.s <= f.s) text(`f${q.s}`, mid, 10, String(q.cand.length), { a: "middle", f: small ? 14 : 16, c: "is-num is-ok", ...(q.s === f.s && f.phase === "scan" ? { from: 0, time: 1 } : {}) });
          if (q.s && q.s <= f.s) L.push({ k: `b${q.s}`, t: "line", x: across(q.begin), y: down(q.bound), x2: across(q.end), y2: down(q.bound), w: 2.4, c: "is-ok", g: 0, o: 0.55 });
        });
      }
      else {
        text("lf", X0 - 10, 10, "repeats", { c: "is-strong is-bad" }); text("le", X0 - 10, 29, "vectors");
        range(5, (s) => {
          const begin = s ? FIRST * 4 ** (s - 1) : 0, end = FIRST * 4 ** s, mid = (across(begin) + across(end)) / 2;
          L.push({ k: `e${s}`, t: "line", x: across(end), y: 2, x2: across(end), y2: Y0 + TALL, c: "is-hair is-grid" });
          text(`n${s}`, mid, 29, comma(end - begin), { a: "middle" });
          if (s <= f.s) text(`f${s}`, mid, 10, String(f.times[s]), { a: "middle", f: small ? 14 : 16, c: `is-num ${f.times[s] ? "is-bad" : ""}` });
        });
        if (f.bound < Infinity) L.push({ k: `b${f.s}`, t: "line", x: across(f.begin), y: down(f.bound), x2: X1, y2: down(f.bound), w: 1.6, c: "is-ok", g: 0, o: 0.5 });
        for (const v of f.fit) L.push({ k: `d${v}`, t: "dot", x: across(v + 0.5), y: down(D[v]), r: small ? 2.8 : 3.4, c: "is-c2 is-f is-thin", g: 0, z: 0.1 });
      }
      // The bound now: a line from the present stage to the right.
      const cut = any ? f.phase === "cut" : true, line = cut ? f.next : f.bound, from = across(any && cut ? f.end : f.begin);
      if (line < Infinity && !(any && f.last && cut)) L.push({ k: "bound", t: "line", x: Math.min(from, X1 - 30), y: down(line), x2: X1, y2: down(line), w: 3, c: "is-ok", g: 0.25, delay: any ? 0 : 0.7 });
      if (line < Infinity && !(any && f.last)) text("bt", X1 - 2, down(line) + (down(line) > Y0 + TALL - 22 ? -12 : 14), "bound", { c: "is-ok is-strong is-over", delay: any ? 0 : 0.7 });
      // The list: the height of a bar is the distance, as in the chart.
      text("ll", X0 - 10, BASE - 26, "the list");
      if (!any) for (let i = 0; i < room; i++) L.push({ k: `s${i}`, t: "cell", x: barX(i), y: BASE - 34, w: PW - 2, h: 68, r: 3, c: "is-slot", g: 0 });
      L.push({ k: "lb", t: "line", x: X0, y: BASE, x2: X1, y2: BASE, c: "is-axis" });
      const list = any ? f.list : f.order, fresh = new Set(any ? (f.phase === "scan" ? f.cand : []) : f.fit), arrive = new Map((any ? f.cand : f.fit).map((v, i) => [v, i]));
      list.forEach((v, i) => {
        const h = tall(D[v]), keep = (any && f.phase === "scan") || i < stay, w = Math.max(0.8, PW - (PW > 4 ? 2 : PW > 2 ? 0.7 : 0.2)), when = any ? 0.1 + (0.94 * (v - f.begin)) / (f.end - f.begin) : 0.012 * arrive.get(v);
        L.push({ k: `c${v}`, t: "cell", x: barX(i), y: BASE - h / 2 - 1, w, h, r: Math.min(3, w / 3), c: keep ? "is-c2 is-f is-thin" : "is-c7 is-f is-thin", o: keep ? 1 : 0.45, g: 0, ...(fresh.has(v) ? { start: [across(v + 0.5), down(D[v]), 5, 5], delay: when, time: 0.5, ease: "io" } : {}) });
      });
      const at = Math.min(stay, list.length) - 1;
      if (cut && at >= 0) { const x = barX(at) + PW / 2; L.push({ k: "kl", t: "line", x, y: BASE - 86, x2: x, y2: BASE + 4, c: "is-ok", w: 1.6, g: 0 }); text("kt", x + 6, BASE - 80, stay === 1 ? "the best one stays" : `the ${stay} best stay`, { a: "start", c: "is-ok is-strong" }); }
      board.draw(L, instant);
      const lost = any ? 0 : f.cand.length - f.fit.length;
      if (any) { const sofar = f.all.slice(0, f.s + 1); show([["stages", `${f.s + 1} of ${f.all.length}`], ["vectors that got through", comma(sum(sofar.map((q) => q.cand.length)))], ["expected", comma(sum(sofar.map((q) => q.expected)))]]); } else show([["stage", `${f.s + 1} of 5`], ["better than the bound", comma(f.cand.length)], ["without a place", comma(lost)], ["repeats", f.again]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (view === "any") {
        const best = k === 1 ? "the best one" : `the best ${k}`;
        if (f.last && f.phase === "cut") return `If the bound comes from m vectors, any other vector beats it with a probability of about ${k} / m. In a stage from m to ${factor}m, we can therefore expect **roughly ${(factor - 1) * k}** of them to get through.`;
        if (!f.s) return f.phase === "scan" ? "A point is a vector, and the lower it lies, the nearer it is to the query. Since we don't have a bound yet, the whole first stage goes to the list." : `We sort the list and keep only ${best}. ${k === 1 ? "Its distance" : "The distance of the last one"} is our **bound**: from now on, only vectors under this line are of interest.`;
        if (!f.cand.length) return "Nothing in this stage is better than the bound. The list simply stays as it is.";
        return f.s === 1 ? `Only the vectors under the bound go to the list. We sort it again and keep ${best}, which gives us **a better bound** for the next stage.` : `Every stage is ${factor} times as large as the one before, but the bound gets better as well. Roughly the same number of vectors **gets past it** every time.`;
      }
      const lost = f.cand.length > f.fit.length;
      if (f.last) return "All five stages are done, although some of them had to be repeated. The result is exact in any case, and a longer list would merely save us some of **these repeats**.";
      if (!f.s && !f.round) return `What if every vector is better than all the ones before it? ${lost ? "The list is full at once, and the red ones of the first stage find no place in it." : "The first stage still fits into the list, but the next one won't."}`;
      if (f.s > 1 || f.round > 1) return "The remaining stages work in the same way. We repeat them until the list has a place for **every vector** that beats the bound.";
      return lost ? "The red vectors beat the bound but found no place in the list. However, the ten best in this list give us **a better bound**, with which we simply repeat the stage." : "This time, the list has a place for every vector that beats the bound. The stage is finished.";
    }
    player = film(fig, scenes(), 700, draw, say);
    const ui2 = tools(ui), ks = ui2.toggle("k", [[1, "1"], [10, "10"], [32, "32"]], k, (v) => { k = v; change(player, scenes()); }), fs = ui2.toggle("Each stage", [[2, "2 times as many"], [4, "4 times"], [16, "16 times"]], factor, (v) => { factor = v; change(player, scenes()); });
    const rs = ui2.toggle("Places in the list", [[32, "32"], [64, "64"], [128, "128"]], room, (v) => { room = v; change(player, scenes()); });
    rs.el.hidden = true;
    if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- sum-lists */
  /* The sums for the new centroids, with 64 vectors. In the first view, eight lanes add their vectors at the same time, and if two of
     them need the same sum, one has to wait. In the second view, the vectors are sorted by their centroid, and each of four warps goes
     through 16 of them. It adds up in its registers, and only when the centroid changes, it adds the result to the sum. */
  register("sum-lists", (fig) => {
    let view = "atomic", many = 8, seed = 4, own = null, order = null, player = null;
    const ui = frame(fig, { title: "Atomic additions for new centroids", tabs: [["atomic", "One per vector"], ["sort", "After a sort"]], tab: view, onTab: (v) => { view = v; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, P = small ? 25.4 : 25, X0 = small ? 12 : 16, T = small ? 12.5 : 13, ROW = small ? [38, 98, 158, 218] : [48, 122], BASE = small ? 386 : 340, H = BASE + 50, SQ = 22, HOT = BASE - (small ? 136 : 162);
    const board = new Board(ui, W, H), show = facts(ui.stage);
    const KIND = [["is-c5"], ["is-c0"], ["is-c2"], ["is-c6"], ["is-c3"], ["is-c1"], ["is-c4"], ["is-c7"]], look = (c) => ({ c: `${KIND[c % 8][0]}${c < 8 ? " is-f" : ""}`, tone: KIND[c % 8][1], g: 0 });
    const spot = (i) => [X0 + (small ? 0 : ((i >> 4) % 2) * (16 * P + 28)) + ((i & 15) + 0.5) * P, ROW[small ? i >> 4 : i >> 5]];
    function mix64() {
      const r = rng(1000 * many + seed);
      own = range(64, () => Math.floor(r() * many));
      order = range(64).sort((a, b) => own[a] - own[b] || a - b);
    }
    const colX = (c) => { const gap = Math.min(small ? 96 : 104, (W - 2 * X0) / many); return W / 2 + (c - (many - 1) / 2) * gap; }, colW = () => Math.min(small ? 60 : 64, (W - 2 * X0) / many - (small ? 4 : 8));
    const totals = (n) => { const t = Array(many).fill(0); for (let i = 0; i < n; i++) t[own[i]]++; return t; };
    // The runs of equal centroids in the pieces of the four warps. `before` is what the sum has already when the result of the run arrives.
    function runs() {
      const out = [], have = Array(many).fill(0);
      for (let w = 0; w < 4; w++) for (let i = 0; i < 16;) { const c = own[order[16 * w + i]]; let m = 1; while (i + m < 16 && own[order[16 * w + i + m]] === c) m++; out.push({ w, i, m, c }); i += m; }
      out.slice().sort((a, b) => a.i + a.m - b.i - b.m || a.w - b.w).forEach((q) => { q.before = have[q.c]; have[q.c] += q.m; });
      return out;
    }
    function scenes() {
      mix64();
      if (view === "atomic") {
        const out = [{ done: 0, hold: 3.6 }];
        for (let g = 0; g < 8; g++) {
          const count = Array(many).fill(0), rank = range(8, (j) => count[own[8 * g + j]]++), wait = rank.filter((x) => x).length;
          out.push({ done: 8 * g, group: g, rank, phase: 0, hold: g === 0 ? 5 : g === 1 ? 2.2 : 0.9 });
          if (wait) out.push({ done: 8 * g, group: g, rank, phase: 1, hold: g === 0 ? 3 : g === 1 ? 1.8 : 0.9 });
        }
        return [...out, { done: 64, end: true, hold: 5 }].map((f) => ({ ...f, first: f.group === out.find((q) => q.phase === 1)?.group }));
      }
      const all = runs();
      return [{ sorted: false, step: 0, hold: 2.4 }, { sorted: true, step: 0, hold: 3.6 }, ...range(16, (i) => ({ sorted: true, step: i + 1, hold: i < 3 ? 1.8 : 0.8 })), { sorted: true, step: 17, hold: 6, paper: true }].map((f) => ({ ...f, all }));
    }
    function draw(f, instant) {
      const L = [], sort = view === "sort", full = totals(64), U = Math.min(9, (BASE - HOT) / Math.max(...full)), cw = colW(), text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, f: T, ...m });
      const sorted = sort && f.sorted, land = Array(many).fill(0);
      let atomics = 0, waited = 0, inside = 0;
      // The vectors. The ones that have been added are pale.
      range(64, (p) => {
        const v = sorted ? order[p] : p, [x, y] = spot(p), used = sort ? f.step && (p & 15) < f.step : p < f.done || (f.group != null && p >> 3 === f.group);
        L.push({ k: `v${v}`, t: "cell", x, y, w: SQ, h: SQ, r: 5, s: String(own[v]), f: T, ...look(own[v]), o: used ? 0.3 : 1 });
      });
      for (let c = 0; c < many; c++) {
        const x = colX(c);
        L.push({ k: `t${c}`, t: "area", x: x - cw / 2, y: HOT - 6, w: cw, h: BASE - HOT + 6, r: 5, c: "is-soft" }, { k: `b${c}`, t: "line", x: x - cw / 2, y: BASE, x2: x + cw / 2, y2: BASE, c: "is-axis" });
        L.push({ k: `n${c}`, t: "cell", x, y: BASE + 15, w: SQ, h: 20, r: 5, s: String(c), f: T, ...look(c) });
      }
      if (sort) {
        for (const q of f.all) {
          const [x, y] = spot(16 * q.w + q.i), have = clamp(f.step - q.i, 0, q.m), gone = f.step > q.i + q.m, kind = look(q.c);
          if (!have) continue;
          if (gone) { atomics++; land[q.c] += q.m; L.push({ k: `r${q.w}-${q.i}`, t: "cell", x: colX(q.c), y: BASE - (q.before + q.m / 2) * U, w: cw, h: q.m * U - 1, r: 3, s: q.m * U > 13 ? String(q.m) : "", f: T, ...kind, time: 0.55, ease: "io" }); } else {
            inside++;
            L.push({ k: `r${q.w}-${q.i}`, t: "cell", x: x + ((have - 1) * P) / 2, y: y - 21.5, w: SQ + (have - 1) * P, h: 15, r: 4, s: String(have), f: T, ...kind, g: 0.12, start: [x, y, SQ, SQ] });
          }
        }
        range(4, (w) => text(`w${w}`, spot(16 * w)[0] - SQ / 2, spot(16 * w)[1] - (small ? 22 : 40), `warp ${w}`, { a: "start", o: small && f.step ? 0 : 1 }));
      } else {
        for (let i = 0; i < f.done; i++) { const c = own[i]; L.push({ k: `a${i}`, t: "cell", x: colX(c), y: BASE - (land[c]++ + 0.5) * U, w: cw, h: U - 1, r: 2, ...look(c) }); }
        atomics = f.done;
        for (let g = 0; g < Math.min(8, f.done >> 3); g++) waited += 8 - new Set(own.slice(8 * g, 8 * g + 8)).size;
        if (f.group != null) {
          const a = spot(8 * f.group), b = spot(8 * f.group + 7);
          L.push({ k: "g", t: "area", x: a[0] - SQ / 2 - 3, y: a[1] - SQ / 2 - 3, w: b[0] - a[0] + SQ + 6, h: SQ + 6, r: 8, c: "is-line is-cur" });
          text("gt", a[0] - SQ / 2 - 2, a[1] - 23, "8 lanes", { a: "start", c: "is-cur is-strong" });
          const base = land.slice();
          f.rank.forEach((rank, j) => {
            const i = 8 * f.group + j, c = own[i], down = !rank || f.phase === 1, first = base[c] + 1;
            if (rank) waited++;
            if (down) { atomics++; land[c]++; }
            L.push({ k: `a${i}`, t: "cell", x: colX(c), y: down ? BASE - (base[c] + rank + 0.5) * U : BASE - first * U - 16 - 22 * (rank - 1), w: down ? cw : 18, h: down ? U - 1 : 18, r: down ? 2 : 4, ...look(c), start: [...spot(i), SQ, SQ], delay: f.phase ? 0.28 * (rank - 1) : 0.02 * j, time: f.phase ? 0.25 : 0.6, ease: "io", z: 0.3 });
            if (!down) L.push({ k: `x${i}`, t: "cell", x: colX(c), y: BASE - first * U - 16 - 22 * (rank - 1), w: 24, h: 24, r: 7, c: "is-ring is-bad", g: 0.15, start: [...spot(i), 24, 24], delay: 0.02 * j, time: 0.6, ease: "io" });
          });
        }
      }
      for (let c = 0; c < many; c++) text(`s${c}`, colX(c), BASE + 37, String(land[c]), { c: "is-num", f: small ? 13 : 14.5 });
      board.draw(L, instant);
      show(sort ? [["atomic additions", atomics], ["vectors added in registers", Math.min(64, 4 * f.step)]] : [["atomic additions", atomics], ["had to wait", waited]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (view === "sort") return !f.sorted ? "These are the 64 vectors of the first view, still in their old order. The number on a square is the nearest centroid."
        : !f.step ? "We sort them by their centroid, which puts vectors that belong together next to each other. **Four warps** share them, with 16 vectors for each."
        : f.step < 17 ? "A warp adds up its vectors in its own registers. It only touches a sum in the memory **when the number changes**, or when it reaches the end of its piece."
        : `The sums are the same as before, but ${f.all.length} atomic additions were enough. For the million vectors of the chapter, we get by with about 254,000 rather than 128 million.`;
      if (f.end) return "That took an atomic addition for every vector, and some of them had to wait. A real vector makes this much worse: with 128 numbers, it requires **128 atomic additions**.";
      if (f.group == null) return "A square is a vector, and its number is the nearest centroid. To find the means, we first add up the vectors of every centroid in **a sum of its own**.";
      return f.phase === 0 || !f.first ? "Eight lanes add their vectors at the same time. If several of them need **the same sum**, only one can add while the others must wait (red)." : "The others follow one after the other. The more lanes share a centroid, the longer this takes.";
    }
    player = film(fig, scenes(), 700, draw, say);
    const ui2 = tools(ui);
    ui2.toggle("Centroids", [2, 4, 8, 16].map((n) => [n, String(n)]), many, (n) => { many = n; change(player, scenes()); });
    ui2.button("New order", () => { seed++; change(player, scenes()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ list-sizes */
  /* The real sizes of the 1,024 lists of the chapter, from the longest to the shortest one. After the first size, there's one character
     for each step down (0 to 9, a to z and A to Z are 0 to 61), and "~" stands before a larger step with two digits in base 36. */
  const REAL_SIZES = "3705|~2g~34L~bpM6r~46UO0sf~49evS2~30g2H42s1ci444j2d4a1f97L75H585836c24r151sha2c06193aa1m673g9m79523171b3016b434441299892233263k5216243316444d221480652839302342244413504424045220304130118120971224230065021042601720703210120221311111011133142232005300011731111222011010120034311032121101150030004102221332110101010311013122221003101403420430130020211021311010012003120111133004000010231200102111000100110001002100010011002010111220102011120212110211114201300211110111101030112012101110010201011021010111011120101122001201002001020100042103020310010101200111200121101621201300202211101111110220101000220002014001100110111021100011014501012211111030101102113110010114301101100121111110010301211110010010402002110110210102020240215140101111111101110010000100402111111111131201021010010441101000112010012032024010211202020101121122013100110021021150050116211001251002011100141001010100240031011311011001115114216115024230011103120101213104034110310120011401311120100510206190117105103432331a2520322651105220131a7317210365q014h3g1ek56365jb39nA4I51";
  const SIZES = (([first, steps]) => { const D = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"; let s = +first; return [s, ...[...steps.matchAll(/~(..)|(.)/g)].map((m) => (s -= m[1] ? parseInt(m[1], 36) : D.indexOf(m[2])))]; })(REAL_SIZES.split("|"));
  register("list-sizes", (fig) => {
    let view = "all", lists = 256, mark = 0, player = null, tool = null, slider = null, shown = "";
    const ui = frame(fig, { title: "Lists of very different sizes", tabs: [["all", "All lists"], ["groups", "Groups of 32"]], tab: view, onTab: (v) => { view = v; slider.el.hidden = v !== "all"; tool.el.hidden = v === "all"; mark = 0; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 378 : 398, T = small ? 12.5 : 13, X0 = small ? 46 : 60, X1 = W - 8, TOP = 16, BASE = H - 34, MOST = 3900, N = SIZES.length, ALL = sum(SIZES), MEAN = ALL / N, SEEN = sum(SIZES.map((s) => s * s)) / ALL, QUERIES = 10240;
    const board = new Board(ui, W, H), show = facts(ui.stage), CELL = ["var(--vz-c1)", "var(--vz-c2)", "var(--vz-c3)"], light = (c) => mix(c, 88);
    const X = (list) => X0 + ((X1 - X0) * list) / N, Yv = (v) => BASE - ((BASE - TOP) * v) / MOST;
    const columns = new Lines(board, [[mix(ORANGE, 46), ((X1 - X0) / N) * 1.25], [ORANGE, 2.2]], { light: 0 }), cloud = new Points(board, [0, 0, W, H], { palette: [BLUE, ...CELL.map(light), "var(--vz-bad)"], size: 1, arc: 0 });
    // Each query is near one of the million vectors. This vector is a place in the area of all columns, and its column is the list.
    const start = [0]; for (const s of SIZES) start.push(start[start.length - 1] + s);
    const r = rng(162), listOf = (v) => { let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (start[m] <= v) a = m; else b = m; } return a; }, vector = range(QUERIES, () => Math.floor(r() * ALL)), goes = vector.map(listOf), hits = new Uint16Array(N);
    for (const c of goes) hits[c]++;
    const mean = (n) => sum(goes.slice(0, n).map((c) => SIZES[c])) / n, qx = goes.map((c) => X(c + 0.5) / W), qy = vector.map((v, i) => Yv(v - start[goes[i]] + 0.5) / H), wait = goes.map(() => r());
    /* Some lists with together VEC vectors, if a million vectors are in `count` lists. Their sizes come from the real ones. The lists lie one
       after the other in columns, and each list begins with a new group. */
    const VEC = small ? 5860 : 11720, COLS = small ? 4 : 7, DOT = small ? 3 : 3.4, GAP = 2.6, WIDE = (W - 12 + 2) / COLS, AT = 14, choices = [256, 1024, 4096, 16384], REAL = sum(SIZES.map((v) => (32 - (v % 32)) % 32)), share = (count) => { const none = count === 1024 ? REAL : 15.5 * count; return none / (1e6 + none); };      // the empty places: counted for the real lists, 15.5 for each list for the others
    const pictures = new Map(choices.map((count) => {
      const q = rng((small ? 63 : 40) + count), m = Math.round((VEC * count) / 1e6), raw = range(m, (i) => SIZES[Math.floor(((i + 0.5) / m) * N)] * (0.94 + 0.12 * q())), f = VEC / sum(raw), size = shuffle(raw.map((x) => Math.max(1, Math.round(x * f))), q);
      size[size.indexOf(Math.max(...size))] += VEC - sum(size);
      const high = (sum(size.map((s) => Math.ceil(s / 32))) * DOT + m * GAP) / COLS + DOT, x = [], y = [], c = [], ex = [], ey = [];
      let col = 0, at = 0;
      size.forEach((s, l) => {
        for (let g = 0; g < s; g += 32) {
          if (at + DOT > high && col < COLS - 1) { col++; at = 0; }
          for (let p = 0; p < 32; p++) { const [a, b] = [(6 + col * WIDE + (p + 0.5) * DOT) / W, (AT + at + DOT / 2) / H]; if (g + p < s) { x.push(a); y.push(b); c.push(1 + (l % CELL.length)); } else { ex.push(a); ey.push(b); } }
          at += DOT;
        }
        at += GAP;
      });
      return [count, { size, x, y, c, ex, ey, groups: (VEC + ex.length) / 32 }];
    })), most = Math.max(...[...pictures.values()].map((p) => p.ex.length));
    const HAVE = [0, 10, 100, 1000, QUERIES], scenes = () => (view === "all" ? HAVE.map((n, i) => ({ n, hold: [4, 5, 3, 3, 6][i] })) : choices.map((count) => ({ count, hold: 5 })));

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: T, ...m });
      if (view === "all") {
        const { n } = f, now = n ? mean(n) : 0, big = { 0: 5, 10: 7, 100: 4.4, 1000: 2.9 }[n] || 1.7;
        if (shown !== "all") columns.set({ ends: SIZES.flatMap((s, c) => [X(c + 0.5), BASE, X(c + 0.5), Yv(s)]) });
        const first = shown !== "all" || instant;
        if (first) cloud.set({ x: qx, y: qx.map(() => -0.05), c: qx.map(() => 0), size: qx.map(() => 0) }, { instant: true });
        cloud.set({ x: qx, y: qy.map((y, i) => (i < n ? y : -0.05)), c: qx.map(() => 0), size: qx.map((_, i) => (i < n ? big : 0)), delay: wait }, { instant, time: 1.1 });
        shown = "all";
        for (const v of [1000, 2000, 3000]) { L.push({ k: `g${v}`, t: "line", x: X0, y: Yv(v), x2: X1, y2: Yv(v), c: "is-hair is-grid" }); text(`t${v}`, X0 - 7, Yv(v), comma(v), { a: "end", c: "is-tick" }); }
        L.push({ k: "base", t: "line", x: X0, y: BASE, x2: X1, y2: BASE, c: "is-axis" });
        text("ay", X0 + 90, TOP + 2, "vectors in the list"); text("ax", X1, BASE + 16, small ? "the 1,024 lists, sorted by their size" : "the 1,024 lists, from the longest one to the shortest one", { a: "end" });
        L.push({ k: "mean", t: "line", x: X0, y: Yv(MEAN), x2: X1, y2: Yv(MEAN), c: "is-strong is-dash", g: 0 });
        if (n) { L.push({ k: "seen", t: "line", x: X0, y: Yv(now), x2: X1, y2: Yv(now), w: 2.4, c: "is-c5", g: 0.15, start: [X0, Yv(now)] }); }
        if (mark) {
          const c = mark - 1, x = X(mark - 0.5), y = Yv(SIZES[c]), right = x < W * (small ? 0.5 : 0.7), high = Math.min(y - 10, Yv(SEEN) - 36);
          L.push({ k: "mk", t: "line", x, y: BASE, x2: x, y2: y, w: 2.4, c: "is-c0", g: 0.2 }, { k: "md", t: "dot", x, y, r: 5.5, c: "is-c0 is-f", g: 0.3 });
          if (high < y - 12) L.push({ k: "mh", t: "line", x, y: y - 6, x2: x, y2: high - 6, c: "is-c0 is-hair", g: 0 });
          text("mt", x + (right ? 11 : -11), high, `list ${comma(mark)}: ${plural(SIZES[c], "vector")}`, { a: right ? "start" : "end", c: "is-c0 is-strong", f: T + 1 });
        }
        // The thin line of the marked list goes behind these words.
        text("tm", X1, Yv(MEAN) + 12, `average of all lists: ${comma(MEAN)}`, { a: "end", c: "is-strong is-over" });
        if (n) text("ts", X1, Yv(now) - 12, `average for ${n === 10 ? "these" : "the"} queries: ${comma(now)}`, { a: "end", c: "is-c5 is-strong is-over" });
        show(mark ? [["vectors in this list", comma(SIZES[mark - 1])], ["queries", hits[mark - 1]], ["queries per list on average", fixed(QUERIES / N, 0)]] : [["queries", comma(n)], ["average of all lists", comma(MEAN)], ["average for a query", n ? comma(now) : "–"]]);
        ui.setCaption(say(f));
      } else {
        const { count } = f, p = pictures.get(count), extra = most - p.ex.length, x = [...p.x, ...p.ex, ...Array(extra).fill(p.ex[0])], y = [...p.y, ...p.ey, ...Array(extra).fill(p.ey[0])], c = [...p.c, ...Array(most).fill(4)], size = [...p.x.map(() => 0.82 * DOT), ...p.ex.map(() => 0.74 * DOT), ...Array(extra).fill(0)];
        if (shown !== "groups") columns.set({ ends: [-9, -9, -9, -9] });
        cloud.set({ x, y, c, size }, { instant: instant || shown !== "groups", time: 1.2 });
        shown = "groups"; lists = count;
        if (tool) tool.set(count);
        const y0 = small ? H - 66 : H - 26, w = small ? 206 : 204;
        choices.forEach((n, i) => {
          const bx = 8 + (small ? i % 2 : i) * (w + (small ? 4 : 10)), by = y0 + (small ? Math.floor(i / 2) * 40 : 0), on = n === count, full = w - 22, s = share(n);
          text(`bn${n}`, bx, by - 13, `${comma(n)} lists`, { c: on ? "is-strong" : "" }); text(`bs${n}`, bx + full, by - 13, `${fixed(100 * s, s < 0.1 ? 1 : 0)} %`, { a: "end", c: on ? "is-num is-bad" : "is-num", f: small ? 13 : 14.5, o: on ? 1 : 0.7 });
          L.push({ k: `bt${n}`, t: "area", x: bx, y: by, w: full, h: 9, r: 4, c: "is-soft" }, { k: `bb${n}`, t: "area", x: bx, y: by, w: Math.max(2, full * s * 4), h: 9, r: 3, c: "is-bad bd-solid", o: on ? 1 : 0.4 });
        });
        show([["lists in the picture", p.size.length], ["vectors", comma(VEC)], ["empty places", `${comma(p.ex.length)} of ${comma(32 * p.groups)}`]]);
        ui.setCaption(say(f));
      }
      board.draw(L, instant);
    }
    function say(f) {
      if (view === "groups") return f.count === 256 ? "Every colour is a list, and every row is a **group** with 32 places, one for each lane. Only the last group of a list has empty places (red). With lists this long, there are hardly any."
        : f.count === 1024 ? "The same vectors are now in more lists. The last group of a list has about 15 empty places on average, no matter how long the list is. That's still just **1.5 %** of all places."
        : f.count === 4096 ? "With 4,096 lists, we look at fewer vectors that are far from the query. In return, **6 %** of the places are empty, and a warp calculates distances for these as well."
        : `With 16,384 lists, an average list has only ${fixed(1e6 / f.count, 0)} vectors left. The empty places now make up **${fixed(100 * share(f.count), 0)} %** of all places, and their distances are wasted work.`;
      if (mark) {
        const times = SIZES[mark - 1] / MEAN, hit = hits[mark - 1], hope = (QUERIES / N) * times, many = fixed(hope, hope < 1 ? 1 : 0), name = `List ${comma(mark)}`, expect = `We'd therefore expect about ${many} ${many === "1" ? "query" : "queries"} here, and ${hit ? comma(hit) : "none"} landed in it.`;
        if (times < 0.01) return `${name} contains only **${plural(SIZES[mark - 1], "vector")}**. With so little area, it's ${hit ? `almost a surprise that ${hit === 1 ? "a query" : `${hit} queries`} landed in it` : "no surprise that not a single query landed in it"}.`;
        if (times < 0.95) return `${name} contains only **${fixed(100 * times, 0)} %** as many vectors as an average list. ${expect}`;
        if (times < 1.05) return `${name} is about as long as the average list. ${expect}`;
        return `${name} contains **${fixed(times, 1)} times** as many vectors as an average list. This costs us twice: we expect about ${many} queries rather than ${fixed(QUERIES / N, 0)}, and all of them must look at more vectors.`;
      }
      if (!f.n) return `These are the sizes of our 1,024 lists. An average list contains ${comma(MEAN)} vectors, but the longest one has nearly four times as many.`;
      if (f.n === 10) return "A query lies near some vector and looks into the list of this vector. Since the columns together represent all million vectors, a query can land **anywhere in their area**.";
      return f.n < QUERIES ? "A longer list takes up more of this area, which means that more queries land in it." : `The average list of a query is longer than the average of all lists. We therefore look at **${fixed(100 * (SEEN / MEAN - 1), 0)} % more vectors** than with lists of equal size.`;
    }
    player = film(fig, scenes(), 700, draw, say);
    const ui2 = tools(ui);
    slider = ui2.slider("List", { min: 0, max: N, value: 0, format: (v) => (v ? comma(v) : "none") }, (v) => { mark = v; player.pause(); player.touched = true; if (player.i < HAVE.length - 1) player.go(HAVE.length - 1, false); else draw(player.frames[player.i], false); });
    tool = ui2.toggle("Lists", choices.map((n) => [n, comma(n)]), lists, (n) => { player.pause(); player.touched = true; player.go(choices.indexOf(n), false); });
    tool.el.hidden = true;
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ---------------------------------------------- maps with clustered vectors */
  const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  /* Points in a box of w × h, in groups. A group is [x, y, its two spreads, its angle, its share of the points], with x and y from 0 to 1.
     Some of the points are anywhere. */
  function groups(r, n, w, h, list, loose = 0.05, edge = 6) {
    const total = sum(list.map((q) => q[5])), P = [];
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
  // The k nearest points of P, nearest first, as [squared distance, number].
  function best(P, q, k) {
    const list = [];
    for (let i = 0; i < P.length; i++) {
      const d = d2(P[i], q);
      if (list.length === k && d >= list[k - 1][0]) continue;
      let j = list.length === k ? k - 1 : list.length;
      while (j > 0 && list[j - 1][0] > d) { list[j] = list[j - 1]; j--; }
      list[j] = [d, i];
    }
    return list;
  }
  // The lists of k-means: { C: the centroids, of: the list of each point, members }.
  function lists(P, count, r, rounds = 8) {
    let C = range(count, () => P[Math.floor(r() * P.length)].slice()), of = null;
    const assign = () => { of = P.map((p) => best(C, p, 1)[0][1]); };
    for (let round = 0; round < rounds; round++) {
      assign();
      const s = C.map(() => [0, 0, 0]);
      P.forEach((p, i) => { const t = s[of[i]]; t[0] += p[0]; t[1] += p[1]; t[2]++; });
      C = s.map(([x, y, n], c) => (n ? [x / n, y / n] : C[c]));
    }
    assign();
    const members = C.map(() => []);
    of.forEach((c, i) => members[c].push(i));
    return { C, of, members };
  }
  // The straight borders between the cells of the points C in a box: [i, j, x1, y1, x2, y2].
  function borders(C, [bx, by, bw, bh]) {
    const out = [];
    for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
      const mx = (C[i][0] + C[j][0]) / 2, my = (C[i][1] + C[j][1]) / 2, dx = C[i][1] - C[j][1], dy = C[j][0] - C[i][0];
      let lo = -1e9, hi = 1e9;
      const cut = (a, b) => { if (Math.abs(b) < 1e-12) { if (a < 0) hi = -1e9; } else if (b > 0) lo = Math.max(lo, -a / b); else hi = Math.min(hi, -a / b); };    // a + b t >= 0
      cut(mx - bx, dx); cut(bx + bw - mx, -dx); cut(my - by, dy); cut(by + bh - my, -dy);
      for (let k = 0; k < C.length && lo < hi; k++) {
        if (k === i || k === j) continue;
        const ux = C[k][0] - C[i][0], uy = C[k][1] - C[i][1];
        cut((C[k][0] ** 2 + C[k][1] ** 2 - C[i][0] ** 2 - C[i][1] ** 2) / 2 - (mx * ux + my * uy), -(dx * ux + dy * uy));
      }
      if (hi - lo > 1e-9) out.push([i, j, mx + lo * dx, my + lo * dy, mx + hi * dx, my + hi * dy]);
    }
    return out;
  }
  // A hue for each cell. Cells with a common border get different ones.
  const HUES = ["var(--vz-c1)", "var(--vz-c2)", "var(--vz-c3)", "var(--vz-c4)", "var(--vz-c6)", "var(--vz-c0)"];
  function hues(count, walls) {
    const hue = Array(count).fill(-1);
    for (let c = 0; c < count; c++) { const used = new Set(walls.flatMap(([a, b]) => (a === c ? [hue[b]] : b === c ? [hue[a]] : []))); let t = c % 5; for (let i = 0; i < 6 && used.has(t); i++) t = (t + 1) % 6; hue[c] = t; }
    return hue;
  }

  /* ---------------------------------------------------------- turned-lists */
  /* 24 queries look into their nearest lists. In the table, a row is a query and a column a list, as wide as its number of vectors, so a
     piece is a pair of both. Four blocks work at the same time, and the time of a piece is the number of its vectors. In the first
     view, a block takes a row and loads each of its lists alone. In the second one, the pairs are sorted by the list. */
  register("turned-lists", (fig) => {
    let view = "rows", probes = 3, player = null, held = -1;
    const ui = frame(fig, { title: "Two ways to share the lists", tabs: [["rows", "A block per query"], ["columns", "A block per list"]], tab: view, onTab: (v) => { view = v; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, MW = small ? 430 : 396, MH = small ? 270 : 380, TX = small ? 34 : 440, TY = small ? 316 : 40, TW = W - TX - 6, R = small ? 8.6 : 11.7, H = small ? TY + 24 * R + 66 : 396, T = small ? 12.5 : 13, N = 2500, LISTS = 16, QUERIES = 24;
    const board = new Board(ui, W, H), show = facts(ui.stage), r = rng(21);
    const P = groups(r, N, MW, MH, [[0.2, 0.2, 34, 22, 0.4, 5], [0.55, 0.16, 40, 18, -0.2, 4], [0.84, 0.3, 24, 34, 0.2, 4], [0.24, 0.55, 30, 40, 0.5, 6], [0.58, 0.5, 34, 30, 0, 6], [0.82, 0.72, 30, 34, -0.4, 4], [0.48, 0.84, 44, 18, 0.1, 5], [0.14, 0.86, 22, 20, 0, 2]].map(([x, y, a, b, t, s]) => [x, y, small ? 1.05 * a : a, small ? 0.75 * b : b, t, s]), 0.08);
    const { C, of, members } = lists(P, LISTS, r), walls = borders(C, [0, 0, MW, MH]), hue = hues(LISTS, walls), size = members.map((m) => m.length);
    const Q = range(QUERIES, () => { const p = P[Math.floor(r() * N)]; return [clamp(p[0] + 7 * gauss(r), 9, MW - 9), clamp(p[1] + 7 * gauss(r), 9, MH - 9)]; });
    const left = [0]; for (const s of size) left.push(left[left.length - 1] + s);
    const U = TW / N, colX = (c) => TX + U * left[c], colW = (c) => U * size[c] - 1.5, rowY = (i) => TY + (i + 0.5) * R;
    new Points(board, [0, 0, MW, MH], { palette: HUES.map((h) => mix(h, 58)), size: small ? 2.2 : 2.3, arc: 0, ground: true }).set({ x: P.map((p) => p[0] / MW), y: P.map((p) => p[1] / MH), c: of.map((c) => hue[c]) }, { instant: true });
    new Lines(board, [[mix("var(--vz-edge)", 62), 1]], { light: 0 }).set({ ends: walls.flatMap((w) => w.slice(2)) });

    // The work of the four blocks: each one takes the next row or the next column when it has finished.
    let near = [], pairs = [], jobs = [], total = 0;
    function plan() {
      near = Q.map((q) => best(C, q, probes).map(([, c]) => c));
      const place = Array(LISTS).fill(0);
      pairs = near.flatMap((list, q) => list.map((c) => ({ q, c, at: place[c]++ })));
      const free = [0, 0, 0, 0];
      jobs = [];
      const take = (work) => { const b = free.indexOf(Math.min(...free)); for (const w of work) { jobs.push({ ...w, b, from: free[b], to: free[b] + size[w.c] }); free[b] += size[w.c]; } };
      if (view === "rows") near.forEach((list, q) => take(list.map((c) => ({ c, q })))); else range(LISTS).filter((c) => place[c]).forEach((c) => take([{ c, many: place[c] }]));
      total = Math.max(...free);
    }
    const loads = () => [sum(pairs.map((p) => size[p.c])), sum(size.filter((_, c) => pairs.some((p) => p.c === c)))];
    function scenes() {
      plan();
      const out = view === "rows" ? [{ at: 0, hold: 4.6 }] : [{ at: 0, hold: 2.6 }, { at: 0, stacked: true, hold: 3.6 }], step = 230 * (probes / 3);
      for (let t = step, i = 0; ; t += step, i++) { const end = t >= total; out.push({ from: t - step, at: end ? total : t, stacked: view !== "rows", hold: end ? 6 : i ? 1.2 : 1.6, time: 0.8, end }); if (end) break; }
      return out;
    }
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: T, ...m }), stacked = f.stacked, span = f.at - f.from, rowsView = view === "rows";
      // The map: the centroids, and the queries with lines to their lists.
      Q.forEach((q, i) => near[i].forEach((c) => L.push({ k: `m${i}-${c}`, t: "line", x: q[0], y: q[1], x2: C[c][0], y2: C[c][1], c: "is-c5", w: held === i ? 2.4 : 1.1, o: held === i ? 1 : 0.42, g: 0 })));
      C.forEach((c, i) => L.push({ k: `c${i}`, t: "dot", x: c[0], y: c[1], r: 6, c: "is-c1 is-f", tone: HUES[hue[i]], g: 0 }));
      Q.forEach((q, i) => L.push({ k: `q${i}`, t: "dot", x: q[0], y: q[1], r: held === i ? 7 : 5.4, c: "is-c5 is-f is-grab", g: held === i ? 0.3 : 0.06, z: 0.4, say: `query ${i}, which looks into ${plural(probes, "list")}` }));
      // The table: the lists at the top, a row for each query, and a piece for each pair.
      const active = new Set(jobs.filter((j) => f.at && j.from < f.at && j.to > (f.end ? f.from : f.at - 1)).map((j) => j.c));
      text("lv", TX, TY - (small ? 30 : 32), "lists, as wide as their number of vectors", { c: "is-c0" });
      size.forEach((_, c) => L.push({ k: `h${c}`, t: "cell", x: colX(c) + colW(c) / 2, y: TY - 13, w: colW(c), h: 13, r: 3, c: "is-c0 is-f is-thin", g: 0, o: !f.at || active.has(c) ? 1 : 0.35 }));
      L.push({ k: "bg", t: "area", x: TX - 1, y: TY - 1, w: TW + 1, h: 24 * R + 2, r: 4, c: "is-soft" });
      if (!stacked) Q.forEach((_, i) => L.push({ k: `t${i}`, t: "cell", x: TX - 10, y: rowY(i), w: 12, h: R * 0.6, r: 2, c: "is-c5 is-f is-thin", g: 0, o: held < 0 || held === i ? 1 : 0.35 }));
      for (const p of pairs) {
        const j = jobs.find((w) => w.c === p.c && (w.q == null || w.q === p.q)), x = colX(p.c), y = rowY(stacked ? p.at : p.q), w = colW(p.c), h = R - 2.2, tone = HUES[hue[p.c]], on = held < 0 || held === p.q;
        L.push({ k: `p${p.q}-${p.c}`, t: "cell", x: x + w / 2, y, w, h, r: 2, c: "is-c1 is-f is-thin", tone, g: 0, o: on ? 0.36 : 0.16 });
        const u0 = f.from == null ? 0 : clamp((f.from - j.from) / size[p.c], 0, 1), u1 = clamp((f.at - j.from) / size[p.c], 0, 1);
        if (u1 > 0) {
          const wait = u0 ? 0 : Math.max(0, (j.from - (f.from ?? 0)) / (span || 1)) * f.time, run = Math.max(0.08, ((Math.min(j.to, f.at) - Math.max(j.from, f.from ?? 0)) / (span || 1)) * f.time);
          L.push({ k: `f${p.q}-${p.c}`, t: "cell", x: x + (w * u1) / 2, y, w: w * u1, h, r: 2, c: "is-c1 is-f is-thin", tone, g: u1 < 1 ? 0.12 : 0, o: on ? 1 : 0.4, start: [x, y, 0.5, h], delay: wait, time: run });
          if (u1 < 1 || u0 < 1) L.push({ k: `l${p.q}-${p.c}`, t: "cell", x: x + w * u1, y, w: 2.5, h: R, r: 1, c: "is-c0 is-f is-thin", g: 0.15, o: u1 < 1 ? 1 : 0, start: [x, TY - 13, 2.5, 13], delay: Math.max(0, wait - 0.1), time: run + 0.1 });
        }
        L.push({ k: `b${p.q}-${p.c}`, t: "cell", x: x + 1.2, y, w: 2.4, h, r: 1, c: "is-c5 is-f is-thin", g: 0, o: on ? 1 : 0.3 });
      }
      // How many vectors come from the memory: the present view so far, and the other one in the end.
      const all = loads(), now = sum(jobs.map((j) => clamp(f.at - j.from, 0, size[j.c]))), BY = TY + 24 * R + (small ? 35 : 36), x0 = small ? 147 : TX + 148, full = W - x0 - (small ? 56 : 60), scale = full / Math.max(all[0], 1);
      text("bh", x0, BY - (small ? 17 : 18), "vectors loaded", { c: "is-c0" });
      [["a block per query", 0], ["a block per list", 1]].forEach(([name, i]) => {
        const mine = (i === 0) === rowsView, v = mine ? now : all[i], y = BY + i * (small ? 20 : 19);
        text(`bn${i}`, x0 - 10, y, name, { a: "end", c: mine ? "is-strong" : "" });
        L.push({ k: `bt${i}`, t: "area", x: x0, y: y - 5, w: full, h: 10, r: 4, c: "is-soft" }, { k: `bb${i}`, t: "cell", x: x0 + Math.max(1, v * scale) / 2, y, w: Math.max(1, v * scale), h: 10, r: 3, c: "is-c0 is-f is-thin", g: 0, o: mine ? 1 : 0.35, time: f.time || 0.4 });
        text(`bv${i}`, x0 + Math.max(1, v * scale) + 7, y, comma(v), { c: mine ? "is-num is-c0" : "is-num", f: small ? 12.5 : 14, time: f.time || 0.4 });
      });
      board.draw(L, instant);
      show([["pairs", pairs.length], ["vectors", comma(N)], ["loaded", comma(now)]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const all = loads();
      if (view === "rows") return held >= 0 ? `You've moved query ${held}. With a block for every query, we now load ${comma(all[0])} vectors in all, compared to ${comma(all[1])} if we load every list only once.`
        : !f.at ? `The 24 queries (blue) all look into their ${probes === 1 ? "nearest list" : `${word(probes)} nearest lists`}. A row of the table is a query and a column is a list, which makes every piece **a pair of the two**.`
        : !f.end ? "A block takes one query and loads the vectors of all its lists, just for this query. Meanwhile, another block may well be loading **the same list**."
        : `We've loaded **${fixed(all[0] / N, 1)} times** as many vectors as there are, since a list was loaded again for every one of its queries.`;
      return !f.stacked ? "These are the same pairs of a query and a list, still in the order of the queries."
        : !f.at ? "Now we **sort the pairs by their list**. All queries of a list end up together, and the blue edges show how many there are."
        : !f.end ? "A block takes a whole list along with all its queries. The vectors of this list come from the memory **only once**."
        : `No list was loaded twice this time. A block for every query would load ${fixed(all[0] / all[1], 1)} times as much. In the chapter, the gap is far wider, with **80 queries** for a list on average.`;
    }
    player = film(fig, scenes(), 700, draw, say);
    tools(ui).slider("Lists per query", { min: 1, max: 6, value: probes }, (v) => { probes = v; held = -1; change(player, scenes(), 0); });
    board.drag((k, x, y, phase) => {
      const i = +k.slice(1);
      if (phase === "end") { held = -1; swap(player, scenes()); return; }
      Q[i] = [clamp(x, 9, MW - 9), clamp(y, 9, MH - 9)]; held = i;
      player.pause(); player.touched = true;
      const F = scenes();
      draw(F[F.length - 1], true);
    });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ two-tables */
  /* The distance from a query to the vector that a code stands for. In the first view, each query has a table with the distances from its
     16 parts to all centroids. In the second one, all queries use the codebook, and the code becomes a vector in the registers. The
     codebook and the queries are random, with numbers from 0 to 15. Each place of a table is drawn with 8 points, and each point of
     the codebook is one of the 8 numbers of a centroid. */
  register("two-tables", (fig) => {
    let view = "tables", many = 32, player = null, shown = "";
    const ui = frame(fig, { title: "Look-ups for the code of a vector", tabs: [["tables", "A table per query"], ["book", "One codebook for all"]], tab: view, onTab: (v) => { view = v; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, T = small ? 12.5 : 13, PARTS = 16, CENTROIDS = 256, RH = small ? 14 : 15, Y0 = small ? 36 : 38, TX = small ? 34 : 66, CW = small ? 1.04 : 2.14, TW = CENTROIDS * CW, PX = TX + TW + (small ? 7 : 18), SQ = small ? 5 : 7, QX = small ? 366 : 742, BY = Y0 + PARTS * RH + 62, H = BY + 38;
    const board = new Board(ui, W, H), show = facts(ui.stage), LEVELS = 16, shades = (c) => range(LEVELS, (i) => mix(c, 10 + (90 * i) / (LEVELS - 1), c === ORANGE ? "#f1f5f9" : "var(--vz-node)")), cloud = new Points(board, [TX, Y0, TW, PARTS * RH], { palette: [...shades(GREEN), ...shades(ORANGE)], size: small ? 1.25 : 2.05, arc: 0, ground: true });
    const r = rng(12), wave = range(PARTS * 8, () => [1 + Math.floor(3 * r()), 2 * Math.PI * r(), 3 + 4 * r()]), book = range(PARTS, (p) => range(CENTROIDS, (c) => range(8, (d) => { const [f, a, s] = wave[8 * p + d]; return clamp(Math.round(7.5 + s * Math.sin((2 * Math.PI * f * c) / CENTROIDS + a) + 1.6 * gauss(r)), 0, 15); })));
    const queries = range(32, () => range(PARTS, () => range(8, () => Math.floor(16 * r())))), code = range(PARTS, () => Math.floor(CENTROIDS * r()));
    const entry = (q, p, c) => sum(book[p][c].map((x, d) => (x - queries[q][p][d]) ** 2)), distance = (q) => sum(code.map((c, p) => entry(q, p, c)));
    const n = PARTS * CENTROIDS * 8, xs = new Float32Array(n), ys = new Float32Array(n), rowY = (p) => Y0 + (p + 0.5) * RH, pickX = (p) => TX + (code[p] + 0.5) * CW;
    for (let p = 0, i = 0; p < PARTS; p++) for (let c = 0; c < CENTROIDS; c++) for (let d = 0; d < 8; d++, i++) { xs[i] = (c + 0.5) / CENTROIDS; ys[i] = (p + (0.9 + d * (RH - 1.8) / 7) / RH) / PARTS; }
    function colours(what) {      // the table of the query `what`, or the codebook
      const c = new Float32Array(n);
      for (let p = 0, i = 0; p < PARTS; p++) for (let k = 0; k < CENTROIDS; k++) { const near = what === "book" ? 0 : clamp(Math.floor(LEVELS * (1 - Math.sqrt(entry(what, p, k) / 820))), 0, LEVELS - 1); for (let d = 0; d < 8; d++, i++) c[i] = what === "book" ? LEVELS + book[p][k][d] : near; }
      return c;
    }
    const clocks = (q) => [1, 2 / q + 128 / 800];      // 16 look-ups with 16 lanes, or 2 clocks for the 128 bytes and the products
    const scenes = () => (view === "tables" ? [{ q: 0, step: 0, hold: 5 }, { q: 0, step: 1, hold: 5 }, ...(many > 1 ? [{ q: 1, step: 0, hold: 1.6 }, { q: 1, step: 1, hold: 3.6 }] : []), ...range(Math.ceil((many - 2) / 5), (i) => ({ q: Math.min(many, 5 * i + 7) - 1, from: 5 * i + 2, step: 1, hold: 1.3 }))].map((f, i, all) => ({ ...f, last: i === all.length - 1, hold: i === all.length - 1 ? 6 : f.hold }))
      : [{ step: 0, hold: 5 }, { step: 1, hold: 4.4 }, { step: 2, hold: 6.5, last: true }]);
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: T, ...m }), tables = view === "tables", want = tables ? `t${f.q}` : "book", ended = !tables && f.step === 2, done = tables ? f.q + f.step : ended ? many : 0;
      if (shown !== want) { cloud.set({ x: xs, y: ys, c: colours(tables ? f.q : "book") }, { instant: true }); shown = want; }
      // Behind the table, the ones of the other queries.
      if (tables) for (let i = Math.min(many, small ? 4 : 5) - 1; i > 0; i--) L.push({ k: `s${i}`, t: "area", x: TX - 2 + 4 * i, y: Y0 - 2 - 4 * i, w: TW + 4, h: PARTS * RH + 4, r: 4, c: "is-line is-c2", o: 0.75 - 0.14 * i });
      L.push({ k: "tf", t: "area", x: TX - 2, y: Y0 - 2, w: TW + 4, h: PARTS * RH + 4, r: 4, c: `is-line ${tables ? "is-c2" : "is-c0"}` });
      const top = small ? 11 : 9, low = Y0 + PARTS * RH + 14;
      text("hc", small ? 2 : 20, top, "code", { c: "is-c0" });
      text("ht", TX, low, tables ? (small ? `table of query ${f.q + 1}: 16 · 256 distances` : `table of query ${f.q + 1}: 256 distances for each part`) : small ? "codebook: 256 centroids for each part" : "codebook: 256 centroids with 8 numbers for each part", { c: tables ? "is-c2" : "is-c0" });
      const values = tables ? code.map((c, p) => entry(f.q, p, c)) : [];
      for (let p = 0; p < PARTS; p++) {
        const y = rowY(p), x = pickX(p);
        L.push({ k: `c${p}`, t: "cell", x: small ? 15 : 36, y, w: small ? 27 : 34, h: RH - 2, r: 3, s: String(code[p]), f: small ? 12.5 : 12.5, c: "is-c0", g: 0 });
        if (f.step) L.push({ k: `r${p}`, t: "cell", x, y, w: small ? 5 : 6, h: RH, r: 2, c: "is-cur is-ring", g: 0.1, start: [small ? 15 : 36, y, 6, RH], time: 0.35, ease: "io" });
        if (tables && f.step) L.push({ k: `v${f.q}-${p}`, t: "cell", x: PX + (small ? 18 : 22), y, w: small ? 36 : 44, h: RH - 2, r: 3, s: comma(values[p]), f: small ? 12.5 : 12.5, c: "is-c2 is-mono", g: 0, start: [x, y, 3, RH - 3], delay: f.from == null ? 0.35 + 0.012 * p : 0.1, time: f.from == null ? 0.45 : 0.3, ease: "io" });
        if (!tables && f.step) for (let d = 0; d < 8; d++) L.push({ k: `x${p}-${d}`, t: "cell", x: PX + (d + 0.5) * SQ, y, w: SQ - 0.8, h: RH - 2, r: 1, c: "is-c0 is-f is-thin", tone: mix(ORANGE, 14 + (86 * book[p][code[p]][d]) / 15, "#f1f5f9"), g: 0, start: [x, y + (d - 3.5) * (RH / 8), CW, RH / 8], delay: 0.35 + 0.012 * p, time: 0.5, ease: "io" });
      }
      if (tables) { text("hp", PX + (small ? 18 : 22), top, small ? "16 picks" : "16 look-ups", { a: "middle" }); if (f.step) text("su", PX + (small ? 36 : 44), low, `= ${comma(distance(f.q))}`, { a: "end", c: "is-num is-c2", f: small ? 12.5 : 14.5, start: [PX + 20, rowY(8)], delay: f.from == null ? 0.8 : 0.3, time: 0.3 }); }
      else text("hp", PX + 4 * SQ, top, "vector", { a: "middle", c: "is-c0" });
      // The queries of the batch, and a distance for each of them.
      const rh = (PARTS * RH) / 32, qw = small ? 14 : 26, dw = small ? 36 : 66, qy = (j) => Y0 + (j + 0.5) * rh;
      text("hq", QX + qw + (small ? 2 : 1), top, small ? "q" : "queries", { a: "end", c: "is-c5" }); text("hd", QX + qw + 6, top, small ? "dist." : "distances", { c: "is-c2" });
      for (let j = 0; j < many; j++) {
        const on = tables ? j === f.q : f.step === 2;
        L.push({ k: `q${j}`, t: "cell", x: QX + qw / 2, y: qy(j), w: qw, h: rh - 2, r: 1.5, c: "is-c5 is-f is-thin", g: on ? 0.1 : 0, o: on ? 1 : 0.45 });
        L.push({ k: `d${j}`, t: "cell", x: QX + qw + 6 + dw / 2, y: qy(j), w: dw, h: rh - 2, r: 1.5, c: "is-slot", g: 0 });
        if (j < done) { const w = Math.max(3, (dw * distance(j)) / 8600); L.push({ k: `e${j}`, t: "cell", x: QX + qw + 6 + w / 2, y: qy(j), w, h: rh - 2, r: 1.5, c: "is-c2 is-f is-thin", g: on ? 0.12 : 0, start: tables ? [PX + 20, low, 20, 6] : [QX + qw + 6, qy(j), 1, rh - 2], delay: tables ? (j < (f.from ?? f.q) ? 0 : 1.05 - (f.from == null ? 0 : 0.75 - 0.08 * (j - f.from))) : 0.5, time: 0.4, ease: "io" }); }
      }
      if (ended) for (let j = 0; j < many; j++) L.push({ k: `w${j}`, t: "line", x: PX + 8 * SQ + 3, y: Y0 + (PARTS * RH) / 2 + (qy(j) - Y0 - (PARTS * RH) / 2) * 0.85, x2: QX - 4, y2: qy(j), c: "is-c5", w: 1.1, o: 0.6, g: 0, start: [PX + 8 * SQ + 3, Y0 + (PARTS * RH) / 2], time: 0.4 });
      // The limits: clocks of an SM for each distance.
      const v = clocks(many), x0 = small ? 146 : 176, unit = (W - x0 - (small ? 44 : 60)) / 2.2;
      text("bh", x0, BY - 17, small ? "clocks per distance (calculated)" : "clocks of an SM per distance (calculated)");
      ["a table per query", "one codebook for all"].forEach((name, i) => {
        const y = BY + 2 + i * 21, w = unit * v[i], mine = (i === 0) === tables, better = v[i] <= v[1 - i];
        text(`bn${i}`, x0 - 10, y, name, { a: "end", c: mine ? "is-strong" : "" });
        L.push({ k: `bt${i}`, t: "area", x: x0, y: y - 6, w: unit * 2.2, h: 12, r: 4, c: "is-soft" }, { k: `bb${i}`, t: "cell", x: x0 + w / 2, y, w, h: 12, r: 3, c: `${i ? "is-c0" : "is-c2"} is-f is-thin`, g: better ? 0.12 : 0, o: better ? 1 : 0.5 });
        text(`bv${i}`, x0 + w + 8, y, fixed(v[i], 2), { c: "is-num", f: small ? 12.5 : 14 });
      });
      board.draw(L, instant);
      const looks = tables ? 16 * done : f.step ? 16 : 0;
      show([["queries", many], ["look-ups", comma(looks)], ["in the shared memory", tables ? `${comma(16 * many)} KB for the tables` : "32 KB for the codebook"]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const v = clocks(many), times = v[0] / v[1];
      if (view === "tables") {
        if (f.last && f.step) return `The shared memory gives us 16 numbers in a clock, which is just enough for one distance. ${times > 1 ? `With one codebook for all ${many} queries, we could get **${fixed(times, 1)} times** as many at best.` : "One codebook for all only pays off if there are more queries."}`;
        if (f.q) return "The next query has a table of its own. The code picks the same places, but the entries are different ones, which costs us **16 more look-ups**.";
        return f.step ? "Every number of the code picks one place in its row. The sum of these 16 entries is the distance." : "The code of a vector has 16 numbers, one for each part. The table of a query holds the distances from its parts to all centroids, with a strong green for **the near ones**.";
      }
      if (!f.step) return "The codebook contains the centroids themselves, with 8 numbers for each. None of this depends on the query, which means that **all queries can share it**.";
      if (f.step === 1) return "The code picks 16 centroids. Next to each other, they form a whole vector with 128 numbers, which is now in the registers.";
      return `The matrix unit multiplies this vector by ${many === 1 ? "the query" : many === 2 ? "both queries" : `all ${many} queries`} without any further look-ups. ${times > 1 ? `At best, this gives us **${fixed(times, 1)} times** as many distances in the same time.` : "With so few queries, loading the vector still costs more than it saves."}`;
    }
    player = film(fig, scenes(), 700, draw, say);
    tools(ui).slider("Queries", { min: 1, max: 32, value: many }, (v) => { many = v; swap(player, scenes()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------- the graph of the chapter */
  // The nearest neighbours of each point, nearest first.
  const neighbours = (P, many) => P.map((p, v) => best(P, p, many + 1).map(([, w]) => w).filter((w) => w !== v).slice(0, many));
  // The detours of the edges of v: for each rank r, the points z with a smaller rank that also have this neighbour, again with a rank smaller than r.
  function detours(near, v) {
    const rank = new Map(near[v].map((y, r) => [y, r])), out = near[v].map(() => []);
    near[v].forEach((z, a) => near[z].forEach((y, b) => { const r = rank.get(y); if (r > a && r > b) out[r].push(z); }));
    return out;
  }
  // The edges with the fewest detours, and with equal numbers the ones with the smaller rank.
  const fewest = (near, v, keep) => { const d = detours(near, v).map((z) => z.length); return range(near[v].length).sort((a, b) => d[a] - d[b] || a - b).slice(0, keep).map((r) => near[v][r]); };
  // The first half of these edges, then the reversed edges, ordered by the place of v at w and then by w, and then the other half.
  function reversed(own, keep) {
    const back = own.map(() => []);
    range(own[0].length, (place) => own.forEach((list, w) => back[list[place]].push(w)));
    return own.map((list, v) => {
      const out = list.slice(0, keep / 2);
      for (const w of [...back[v], ...list.slice(keep / 2)]) if (out.length < keep && !out.includes(w)) out.push(w);
      return out;
    });
  }
  // The parts of a graph without any edges between them: the number of the part of each point.
  function parts(graph) {
    const of = graph.map((_, v) => v), top = (v) => { while (of[v] !== v) v = of[v] = of[of[v]]; return v; };
    graph.forEach((list, v) => list.forEach((w) => { of[top(v)] = top(w); }));
    return graph.map((_, v) => top(v));
  }
  // Groups of points with a clear border, so that the nearest neighbours of a point are always in its own group. The groups are written as in groups(),
  // and two points are never nearer to each other than `apart`.
  function islands(r, n, w, h, list, apart, edge = 9) {
    const total = sum(list.map((q) => q[5])), P = [];
    while (P.length < n) {
      let u = r() * total, i = 0, a, b;
      while (u > list[i][5]) u -= list[i++][5];
      do { a = gauss(r); b = gauss(r); } while (a * a + b * b > 4);
      const [cx, cy, sa, sb, t] = list[i], x = cx * w + a * sa * Math.cos(t) - b * sb * Math.sin(t), y = cy * h + a * sa * Math.sin(t) + b * sb * Math.cos(t);
      if (x > edge && x < w - edge && y > edge && y < h - edge && P.every((p) => d2(p, [x, y]) > apart * apart)) P.push([x, y]);
    }
    return P;
  }
  // The cell of the centroid c: the part of a box that is nearer to it than to all others.
  function cell(C, c, [bx, by, bw, bh]) {
    let poly = [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]];
    C.forEach((o, i) => {
      if (i === c) return;
      const side = (p) => d2(p, o) - d2(p, C[c]), out = [];
      poly.forEach((p, j) => { const n = poly[(j + 1) % poly.length], a = side(p), b = side(n); if (a >= 0) out.push(p); if ((a >= 0) !== (b >= 0)) out.push([p[0] + ((n[0] - p[0]) * a) / (a - b), p[1] + ((n[1] - p[1]) * a) / (a - b)]); });
      poly = out;
    });
    return `M${poly.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}Z`;
  }
  // Both graphs below have the same groups, as [x, y, two spreads, an angle, a share of the points].
  const WIDE = [[0.1, 0.27, 41, 27, 0.35, 6], [0.37, 0.21, 47, 23, -0.1, 6], [0.635, 0.25, 38, 28, 0.2, 5], [0.895, 0.27, 37, 31, -0.5, 6], [0.225, 0.78, 43, 25, -0.15, 6], [0.5, 0.77, 45, 26, 0.1, 7], [0.77, 0.79, 43, 23, 0.15, 5]];
  const SLIM = [[0.2, 0.2, 30, 24, 0.4, 5], [0.72, 0.17, 41, 18, -0.05, 5], [0.2, 0.71, 28, 30, 0.2, 5], [0.69, 0.72, 43, 26, 0.2, 7]];

  /* -------------------------------------------------------------- warp-walk */
  /* The search in a graph (task 6), with 8 edges for each point, 8 vectors at the beginning, and 5 results. A bar of the list is a
     distance. It's hollow as long as the vector hasn't been expanded. The groups are so far from each other that the graph falls
     into parts, like the real one of the chapter. */
  register("warp-walk", (fig) => {
    let from = "list", places = 16, player = null;
    const ui = frame(fig, { title: "The start of a search" });
    const small = narrow(fig), W = small ? 430 : 860, MH = small ? 290 : 300, N = small ? 210 : 420, T = small ? 12.5 : 13, K = 5, FIRST = 8, QUERIES = 400, FULL = small ? 90 : 120, BASE = MH + 98, HIGH = 54, H = BASE + 6;
    const board = new Board(ui, W, H), show = facts(ui.stage), P = islands(rng(small ? 6 : 11), N, W, MH, small ? SLIM : WIDE, small ? 9 : 10.4), near = neighbours(P, 16), G = reversed(P.map((_, v) => fewest(near, v, 8)), 8), part = parts(G), { C, members } = lists(P, small ? 12 : 20, rng(small ? 7 : 12));
    let q = small ? [330, 57] : [406, 249], luck = small ? 8 : 2;
    const web = new Map();
    G.forEach((list, v) => list.forEach((w) => web.set(Math.min(v, w) * N + Math.max(v, w), [...P[v], ...P[w]])));
    new Lines(board, [[mix("var(--vz-edge)", 54), 0.9]], { light: 0 }).set({ ends: [...web.values()].flat() });
    const xs = P.map((p) => p[0] / W), ys = P.map((p) => p[1] / H), cloud = new Points(board, [0, 0, W, H], { palette: [mix("var(--fg)", 44), mix(ORANGE, 88)], size: small ? 2.6 : 3, arc: 0, under: true });
    const order = (a, b) => a[0] - b[0] || a[1] - b[1], of = (v, at) => [d2(P[v], at), v];
    const spread = (m) => range(Math.min(FIRST, m.length), (i) => m[Math.floor((i * m.length) / FIRST)]), random = (r) => { const s = new Set(); while (s.size < FIRST) s.add(Math.floor(r() * N)); return [...s]; };
    // Calls step(expanded vector, list, new neighbours, number of the known ones) after each step, and returns the list at the end.
    function walk(at, starts, size, step) {
      const seen = new Map(starts.map((v) => [v, -1])), done = new Set();
      let list = starts.map((v) => of(v, at)).sort(order).slice(0, size);
      for (;;) {
        const e = list.find((x) => !done.has(x[1]));
        if (!e) return { list, seen, done };
        const fresh = G[e[1]].filter((w) => !seen.has(w));
        done.add(e[1]);
        fresh.forEach((w) => seen.set(w, e[1]));
        list = [...list, ...fresh.map((w) => of(w, at))].sort(order).slice(0, size);
        if (step) step(e[1], list, fresh, seen.size, done.size);
      }
    }
    // How many of the five nearest vectors are found on average, for 400 queries near the vectors.
    const known = new Map();
    function average() {
      const key = `${from}${places}`;
      if (!known.has(key)) {
        const r = rng(5);
        let hit = 0;
        for (let i = 0; i < QUERIES; i++) { const p = P[Math.floor(r() * N)], at = [p[0] + 4 * gauss(r), p[1] + 4 * gauss(r)], goal = new Set(best(P, at, K).map((e) => e[1])); hit += walk(at, from === "list" ? spread(members[best(C, at, 1)[0][1]]) : random(r), places).list.slice(0, K).filter((e) => goal.has(e[1])).length; }
        known.set(key, hit / (K * QUERIES));
      }
      return known.get(key);
    }
    function scenes() {
      const c = best(C, q, 1)[0][1], starts = from === "list" ? spread(members[c]) : random(rng(luck)), out = [], base = { c, starts, goal: best(P, q, K).map((e) => e[1]) };
      let old = 0;
      const first = starts.map((v) => of(v, q)).sort(order).slice(0, places), end = walk(q, starts, places, (at, list, fresh, seen, done) => { old += G[at].length - fresh.length; out.push({ ...base, at, list, fresh, seen, done, old }); });
      out.unshift({ ...base, at: -1, list: first, fresh: starts, seen: starts.length, done: 0, old: 0, hold: 5.2 });
      const quick = clamp(19 / out.length, 0.62, 1.3);
      out.forEach((f, i) => { f.hold ??= [0, 5, 4.2][i] || quick; f.tempo = Math.min(1, f.hold / 1.25); f.tree = end.seen; f.way = end.done; f.step = i; });
      out.push({ ...out[out.length - 1], at: -1, fresh: [], end: true, hold: 7 });
      return out;
    }
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: T, ...m }), s = f.tempo, place = new Map(f.list.map((e, i) => [e[1], i])), seen = [...f.tree].slice(0, f.seen), done = new Set([...f.way].slice(0, f.done)), now = new Set(f.fresh), met = new Set(seen.map((e) => e[0]));
      cloud.set({ x: xs, y: ys, c: P.map((_, v) => (met.has(v) ? 1 : 0)), size: P.map((_, v) => (met.has(v) ? 1.25 : 1)) }, { time: 0.1, instant: true });
      if (from === "list") { const d = cell(C, f.c, [1, 1, W - 2, MH - 2]); L.push({ k: "cf", t: "path", d, c: "is-c1 is-fill", g: 0 }, { k: "cb", t: "path", d, c: "is-c1 is-hair", g: 0 }, { k: "cc", t: "dot", x: C[f.c][0], y: C[f.c][1], r: 5, c: "is-c1 is-f", g: 0.1 }); }
      // The edges on which the search came to the vectors, and the edges of the vector that is expanded now.
      seen.forEach(([v, by]) => { if (by >= 0 && !(now.has(v) && f.at >= 0)) L.push({ k: `t${v}`, t: "line", x: P[by][0], y: P[by][1], x2: P[v][0], y2: P[v][1], c: "is-c0", w: 1.2, o: 0.55, g: 0 }); });
      if (f.at >= 0) {
        const p = P[f.at];
        for (const w of G[f.at]) L.push(now.has(w) ? { k: `t${w}`, t: "line", x: p[0], y: p[1], x2: P[w][0], y2: P[w][1], c: "is-c2", w: 2.4, g: 0.2, start: [...p], time: 0.28 * s } : { k: `o${w}`, t: "line", x: p[0], y: p[1], x2: P[w][0], y2: P[w][1], c: "is-strong", w: 1.6, o: 0.55, g: 0, start: [...p], time: 0.28 * s });
        L.push({ k: "me", t: "dot", x: p[0], y: p[1], r: 7, c: "is-c2 is-f", g: 0.7, z: 0.8, time: 0.25 * s, ease: "io" });
      }
      f.list.forEach(([, v]) => { const p = P[v]; L.push({ k: `d${v}`, t: "dot", x: p[0], y: p[1], r: done.has(v) ? 4.4 : 5, c: done.has(v) ? "is-c2 is-f" : "is-c2 is-ring", g: 0.05, z: 0.2 }); });
      if (f.end) f.goal.forEach((v) => L.push({ k: `g${v}`, t: "dot", x: P[v][0], y: P[v][1], r: 8.5, c: place.get(v) < K ? "is-c2 is-ring" : "is-bad is-ring", g: 0.35, z: 0.1 }));
      L.push({ k: "q", t: "dot", x: q[0], y: q[1], r: 6.5, c: "is-f is-c5 is-grab", z: 1, g: 0.4, say: "the query" });

      // The list of the warp: a place for each lane, best first.
      const slot = (W - 2) / Math.max(16, places), wide = slot - (slot < 20 ? 2.5 : 5), X = (i) => 1 + slot * (i + 0.5), TOP = MH + 17;
      text("lt", 2, TOP, small ? `list of the warp: ${places} places` : `the list of the warp has ${places} places, one in each lane`, { c: "is-strong" });
      if (f.end) L.push({ k: "best", t: "area", x: 0, y: BASE - HIGH - 3, w: slot * K + 0.5, h: HIGH + 6, r: 5, c: "is-c2 is-line", g: 0 });
      text("lb", W - 2, TOP, small ? "filled: expanded" : "a filled bar has been expanded", { a: "end", c: "is-c2" });
      range(places, (i) => L.push({ k: `s${i}`, t: "cell", x: X(i), y: BASE - HIGH / 2, w: wide, h: HIGH, r: 3, c: "is-slot", g: 0 }));
      f.list.forEach(([d, v], i) => {
        const far = Math.sqrt(d), bar = 4 + (HIGH - 24) * Math.min(1, far / FULL), come = now.has(v) && !f.end ? { start: [P[v][0], P[v][1], 7, 7], delay: 0.3 * s, time: 0.45 * s, ease: "io" } : { delay: 0.3 * s, time: 0.35 * s, ease: "io" };
        L.push({ k: `b${v}`, t: "cell", x: X(i), y: BASE - 2 - bar / 2, w: wide - 4, h: bar, r: 2, c: done.has(v) ? "is-c2 is-f is-thin" : "is-c2 is-ring", g: v === f.at ? 0.15 : 0, ...come });
        if (slot > 20) L.push({ k: `n${v}`, t: "text", x: X(i), y: BASE - 2 - bar - 8, a: "middle", s: fixed(far, 0), f: small ? 12.5 : 12.5, ...come });
      });
      board.draw(L, instant);
      show([["steps", f.done], ["distances", f.seen], ["seen before", f.old], [`recall@5 for ${QUERIES} queries`, f.end ? fixed(average(), 2) : "–"]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (!f.step) return `${from === "list" ? `The warp starts from ${word(f.starts.length)} vectors in the list of the nearest centroid (turquoise).` : "Now the warp starts from **eight random vectors**."} Their distances to the query (blue) decide on their order in the warp's own list.`;
      if (!f.end) return f.step === 1 ? "The best vector in the list is **expanded**: the warp looks at its 8 neighbours, calculates the distances of the new ones and puts the best of them into the list." : "The warp goes on with the best vector that hasn't been expanded yet. The grey edges lead to neighbours that it **has already seen**, which saves us their distances.";
      const five = new Set(f.list.slice(0, K).map((e) => e[1])), lost = f.goal.filter((v) => !five.has(v)), found = K - lost.length, seen = new Set([...f.tree].slice(0, f.seen).map((e) => part[e[0]])), apart = lost.every((v) => !seen.has(part[v]));
      if (!lost.length) return from === "random" ? `This time we were lucky: one of the random vectors lay in the right part of the graph. The recall for ${QUERIES} queries shows that this **often isn't the case**.`
        : places === 8 ? "In the plane, 8 places are enough to find **all five nearest vectors**. With the 128 numbers of the chapter, the recall rises from 0.953 with 16 places to 0.988 with 32."
        : places === 32 ? "We've found **all five nearest vectors**, but in the plane 16 places would do as well. With the 128 numbers of the chapter, the longer list raises the recall from 0.953 to 0.988."
        : "Every vector in the list has been expanded, which ends the search. It found **all five nearest vectors** without looking at most of the others.";
      if (apart && from === "random") return `The random vectors missed the part of the graph ${found ? "with the red ones" : "in which the right ones lie (red)"}, and **no edge leads there**. In the chapter, the right part has just 3.2 % of all vectors on average.`;
      return `The search has found ${found ? `only ${word(found)}` : "none"} of the five nearest vectors. ${apart ? `The ${found ? "others" : "right ones"} (red) lie in another part of the graph, and **no edge leads there**.` : `It never came across the ${found ? "others" : "right ones"} (red), although it did visit their part of the graph.`}`;
    }
    player = film(fig, scenes(), 700, draw, say);
    const ui2 = tools(ui);
    ui2.toggle("Begin with", [["list", "the nearest list"], ["random", "random vectors"]], from, (v) => { if (v === from && v === "random") luck++; from = v; change(player, scenes()); });
    ui2.toggle("Places", [8, 16, 32].map((n) => [n, String(n)]), places, (n) => { places = n; change(player, scenes()); });
    board.drag((k, x, y, phase) => {
      if (phase === "end") { swap(player, scenes()); return; }
      q = [clamp(x, 9, W - 9), clamp(y, 9, MH - 9)];
      player.pause(); player.touched = true;
      const F = scenes();
      draw(F[F.length - 1], true);
    });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ---------------------------------------------------------- register-list */
  /* The function insert() of the chapter: each lane of a warp has one place of the sorted list. On a phone, the picture has 16 lanes.
     The film inserts four results, and then the reader can insert others. The table at the bottom shows what one lane calculates. */
  register("register-list", (fig) => {
    let player = null, look = -1, value = 50, ids = 0;
    const ui = frame(fig, { title: "A sorted list in the registers" });
    const small = narrow(fig), LANES = small ? 16 : 32, W = small ? 430 : 860, T = small ? 12.5 : 13, X0 = small ? 36 : 56, SLOT = (W - X0 - (small ? 8 : 18)) / LANES, BASE = small ? 134 : 166, TALL = small ? 122 : 154, H = BASE + 142, board = new Board(ui, W, H), show = facts(ui.stage);
    const steps = shuffle(range(LANES - 1, (i) => (small ? 5 + (i % 5 > 1) + (i % 5 > 3) : 2 + (i % 9 > 3) + (i % 9 > 6))), rng(4)), X = (i) => X0 + SLOT * (i + 0.5), high = (d) => 3 + ((TALL - 9) * d) / 99, RX = small ? 14 : 24;
    let d = 9;
    const first = [d, ...steps.map((s) => (d += s))].map((v) => ({ id: ids++, d: v }));
    // The steps of one insertion: all lanes compare, they send their numbers, and they take the new ones.
    function insertion(list, v, n, own) {
      const at = list.findIndex((e) => e.d > v), it = { id: ids++, d: v }, base = { old: list, at, it, n, own, moved: at < 0 ? 0 : LANES - at };
      return at < 0 ? [{ ...base, kind: "compare", list, hold: own ? 1.6 : 4 }, { ...base, kind: "out", list, hold: 6 }] : [{ ...base, kind: "compare", list, hold: own ? 1.4 : n === 1 ? 5.4 : 4 }, { ...base, kind: "send", list, hold: own ? 1.5 : n === 1 ? 5 : 1.6 }, { ...base, kind: "new", list: [...list.slice(0, at), it, ...list.slice(at, LANES - 1)], out: list[LANES - 1], hold: n === 1 ? 6 : 4, paper: n === 1 && !own }];
    }
    function scenes() {
      const out = [], now = () => out[out.length - 1].list, last = (list) => list[LANES - 1].d;
      ids = LANES;
      out.push(...insertion(first, first[Math.round(0.4 * LANES)].d - 1, 1));
      out.push(...insertion(now(), first[0].d - 4, 2));
      out.push(...insertion(now(), last(now()) - 1, 3));
      out.push(...insertion(now(), Math.min(99, last(now()) + 6), 4));
      let sum = 0;
      for (const f of out) { if (f.kind === "new") sum += f.moved; f.all = sum; }
      return out;
    }
    function draw(f, instant) {
      const L = [], { at, it, kind, old } = f, text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "middle", f: T, ...m }), none = at < 0, i = look >= 0 ? look : none ? LANES - 1 : at, after = kind === "new";
      const kindOf = (lane) => (none || lane < at ? "stay" : lane === at ? "take" : "move"), LOOK = { stay: ["is-c2", mix(GREEN, 46, "var(--vz-node)")], take: ["is-c2", GREEN], move: ["is-c3", "var(--vz-c3)"] };
      range(LANES, (lane) => {
        const case_ = kindOf(lane), on = lane === i;
        L.push({ k: `w${lane}`, t: "cell", x: X(lane), y: BASE - TALL / 2, w: SLOT - 2, h: TALL, r: 3, c: "is-slot is-pick", g: 0, say: `lane ${lane} with the number ${f.list[lane].d}` });
        text(`l${lane}`, X(lane), BASE + 43, String(lane), { c: on ? "is-strong" : "is-tick" });
        if (kind === "send" && lane) { const used = case_ === "move"; L.push({ k: `a${lane}`, t: "line", x: X(lane - 1) + 2, y: BASE + 28, x2: X(lane) - 1, y2: BASE + 28, head: used ? 8 : 5, c: used ? "is-c3" : "", w: used ? 2.2 : 1, o: used ? 1 : 0.5, g: used ? 0.1 : 0, start: [X(lane - 1) + 2, BASE + 28], time: 0.45 }); }
      });
      f.list.forEach((e, lane) => {
        const mine = e === it, was = after ? (mine ? "take" : lane > at ? "move" : "stay") : kindOf(lane), h = high(e.d), move = after ? { time: mine ? 0.8 : 0.55, delay: mine ? 0.15 : 0, ease: "io", ...(mine ? { hop: 34 } : {}) } : {};
        L.push({ k: `b${e.id}`, t: "cell", x: X(lane), y: BASE - 1 - h / 2, w: SLOT - 6, h, r: 2.5, c: `${LOOK[was][0]} is-f is-thin`, tone: LOOK[was][1], g: mine ? 0.45 : 0, z: mine ? 0.8 : 0.1, ...move });
        text(`n${e.id}`, X(lane), BASE + 13, String(e.d), { c: mine ? "is-c2 is-strong" : "is-strong", ...move, hop: 0 });
      });
      if (after) { const h = high(f.out.d); L.push({ k: `b${f.out.id}`, t: "cell", x: X(LANES) + 6, y: BASE + 30 - h / 2, w: SLOT - 6, h, r: 2.5, c: "is-c3 is-f is-thin", g: 0, o: 0, time: 0.6 }); }
      else {
        const h = high(it.d), y = BASE - 1 - h, gone = kind === "out";
        L.push({ k: `b${it.id}`, t: "cell", x: RX, y: BASE - 1 - h / 2, w: SLOT - 6, h, r: 2.5, c: "is-c2 is-f is-thin", o: gone ? 0.25 : 1, g: gone ? 0 : 0.35, z: 0.8, start: [RX, BASE - 40 - h / 2, SLOT - 6, h] });
        text(`n${it.id}`, RX, BASE + 13, String(it.d), { c: "is-c2 is-strong", o: gone ? 0.5 : 1 });
        text("rl", RX, y - 11, "r", { c: "is-c2 is-strong", f: T + 2, o: gone ? 0.5 : 1 });
        L.push({ k: "cut", t: "line", x: RX + SLOT / 2, y, x2: W - 4, y2: y, c: "is-c2 is-dash", w: 1.8, o: gone ? 0.3 : 1, g: gone ? 0 : 0.1, z: 1, start: [RX + SLOT / 2, y], delay: 0.35, time: 0.6 });
      }
      text("nl", RX, BASE + 43, "lane", { c: "is-tick" });
      L.push({ k: "on", t: "area", x: X(i) - SLOT / 2, y: BASE - TALL - 3, w: SLOT, h: TALL + 57, r: 5, c: "is-line is-strong", g: 0 });
      // Below the lanes: which of them do the same.
      const group = (k, a, b, s, c) => { if (b <= a) return; const xa = X0 + a * SLOT + 3, xb = X0 + b * SLOT - 3, wide = s.length * T * 0.5; L.push({ k: `g${k}`, t: "line", x: xa, y: BASE + 57, x2: xb, y2: BASE + 57, c: c.replace(" is-strong", ""), w: 3, g: 0 }); if (xb - xa > wide - (b - a === 1 ? 60 : 0)) text(`gt${k}`, clamp((xa + xb) / 2, wide / 2, W - wide / 2), BASE + 71, s, { c }); };
      if (none) group("s", 0, LANES, small ? "no larger number, no change" : "no lane has a larger number, and nothing changes", "is-c2");
      else { group("s", 0, at, small ? (at < 2 ? "stays" : "they stay") : "smaller than r: they stay", "is-c2"); group("r", at, at + 1, small ? "r" : "takes r", "is-c2 is-strong"); group("m", at + 1, LANES, small ? "take the one on the left" : "larger than r: they take the number of their left neighbour", "is-c3"); }
      // What the chosen lane calculates.
      const mine = old[i].d, before = i ? old[i - 1].d : null, larger = mine > it.d, room = i > 0 && before > it.d, next = larger ? (room ? before : it.d) : mine, yes = (b) => (b ? "yes" : "no"), COLS = [["before", before ?? "–", "is-c3"], ["mine", mine, ""], ["r", it.d, "is-c2"], ["mine > r", yes(larger), ""], ["before > r", i ? yes(room) : "–", ""], [small ? "new" : "new number", next, larger && room ? "is-c3" : "is-c2"]], AT = small ? [94, 146, 188, 244, 322, 394] : [232, 318, 392, 486, 612, 752];
      text("tl", small ? 4 : 56, BASE + 124, `lane ${i}`, { a: "start", c: "is-strong", f: T + 2 });
      COLS.forEach(([name, v, c], j) => { const wide = small ? (j < 3 ? 34 : 46) : 62; text(`h${j}`, AT[j], BASE + 101, name, { c: "is-num", f: T }); L.push({ k: `v${j}`, t: "cell", x: AT[j], y: BASE + 124, w: wide, h: small ? 21 : 24, r: 5, s: String(v), f: small ? 12.5 : 14.5, c: j === 5 ? `${c} is-f` : c, g: j === 5 ? 0.1 : 0 }); });
      board.draw(L, instant);
      show([["insertions", after ? f.n : f.n - 1], ["lanes that changed", f.all ?? (after ? f.moved : 0)]]);
      ui.setCaption(say(f));
    }
    function say({ at, kind, n, own, moved }) {
      const rest = LANES - 1 - at;
      if (own && at < 0) return "All lanes have a smaller number, or the same one. **Nothing changes**, and the result is left out.";
      if (own && kind !== "new") return `Lane ${at} is the first one with a larger number, which means that it will take r.${rest > 1 ? " All lanes after it will take the number of their left neighbour." : rest ? " The last lane will take the number of its left neighbour." : ""}`;
      if (own) return `Lane ${at} now has r${rest ? `, and ${rest > 1 ? "all lanes after it have" : "the last lane has"} the number from the left` : ""}. The last number dropped out, and all of this took **one step**.`;
      if (n === 1) return kind === "compare" ? `Every lane has one place of the sorted list${small ? " (16 lanes here, 32 in a real warp)" : ""}. A new result r arrives, and **all lanes compare it** with their own number at once.`
        : kind === "send" ? "The lanes with a larger number (yellow) must make room for r. With `__shfl_sync`, every lane gets the number of its left neighbour."
        : `The first of these lanes takes r and the others the number from their left, with the last one dropping out. A single thread would write ${moved} numbers for this. A warp needs **only one step**.`;
      if (n === 2) return "This result beats the whole list. It goes to lane 0 and all other numbers move to the right, which is still **only one step**.";
      if (n === 3) return "This one merely beats the last number in the list. A single lane changes, and its old number drops out.";
      return "This result is worse than the whole list, as is the case for most vectors. A warp therefore asks with `__ballot_sync` first whether any lane has a larger number.";
    }
    player = film(fig, scenes(), 700, draw, say);
    const ui2 = tools(ui), here = () => player.frames[player.i].list, again = () => draw(player.frames[player.i], true);
    ui2.slider("r", { min: 1, max: 99, value }, (v) => { value = v; look = -1; player.pause(); player.touched = true; swap(player, insertion(here(), v, 1, true), 0); });
    ui2.button("Insert r", () => { look = -1; change(player, insertion(here(), value, 1, true), 0); if (player.frames.length > 1 && !reduced.matches) player.go(1, false); });
    // A lane is chosen with the mouse, with a finger, or with the arrow keys.
    const choose = (lane) => { if (lane >= 0 && lane < LANES && lane !== look) { look = lane; again(); } }, point = (e) => { const [x, y] = board.at(e); if (y > BASE - TALL && y < BASE + 54) choose(Math.floor((x - X0) / SLOT)); };
    board.svg.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") point(e); });
    board.svg.addEventListener("click", point);
    board.hover((k, real = true) => { if (real) choose(+k.slice(1)); });
    board.pick((k) => choose(+k.slice(1)));
    if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.playWhenVisible();
  });

  /* ---------------------------------------------------------------- detours */
  /* The first rule of task 7 for one point v, with 16 neighbours and 8 edges that stay. All points of the picture have their own 16 nearest
     neighbours, so the ranks are the real ones. v is the first point, then comes a dense group next to it, and the others are far from
     each other. A row of the table (on a phone: a column) is a neighbour, and each small tile is a detour. */
  register("detours", (fig) => {
    let rule = "fewest", look = -1, player = null;
    const ui = frame(fig, { title: "Edges with a detour" });
    const small = narrow(fig), MW = small ? 430 : 560, MH = small ? 306 : 392, W = small ? 430 : 860, H = small ? 462 : 392, T = small ? 12.5 : 13, MANY = 16, KEEP = 8, board = new Board(ui, W, H), show = facts(ui.stage), NEAR = small ? 60 : 65, CROWD = small ? 6 : 4;
    // The picture is made in a smaller box, and then it's enlarged.
    const [bw, bh, vx, vy, cx, cy, radius, dense, all, gap, apart, seed] = small ? [374, 266, 144, 134, 230, 128, 58, 19, 35, 20.5, 38, 2598] : [448, 314, 172, 160, 274, 152, 72, 23, 42, 24, 44, 1621], r = rng(seed), P = [[vx, vy]], free = (p, d) => P.every((o) => d2(o, p) > d * d);
    while (P.length <= dense) { const a = 2 * Math.PI * r(), q = radius * Math.sqrt(r()), p = [cx + q * Math.cos(a), cy + 1.05 * q * Math.sin(a)]; if (free(p, gap)) P.push(p); }
    while (P.length < all) { const p = [14 + (bw - 28) * r(), 14 + (bh - 28) * r()]; if (d2(p, [cx, cy]) > (radius + 34) ** 2 && d2(p, P[0]) > 74 * 74 && free(p, apart)) P.push(p); }
    for (const p of P) { p[0] *= MW / bw; p[1] *= MH / bh; }
    let near, ways, rank, most;      // the neighbours of all points, the detours of the 16 edges of v, the rank of each point at v, and the edge with the most detours
    function plan() {
      near = neighbours(P, MANY); ways = detours(near, 0);
      rank = new Map(near[0].map((y, i) => [y, i]));
      most = ways.reduce((a, z, i) => (z.length > ways[a].length ? i : a), 0);
    }
    const chosen = () => new Set(rule === "nearest" ? range(KEEP) : range(MANY).sort((a, b) => ways[a].length - ways[b].length || a - b).slice(0, KEEP)), crowded = (y) => P.filter((p) => d2(p, P[y]) < NEAR * NEAR).length >= CROWD;
    function scenes() {
      plan();
      // The film begins with the detour that is farthest away from the direct edge, so that the way can be seen.
      const n = ways[most].length, v = P[0], y = P[near[0][most]], away = (z) => Math.abs((y[0] - v[0]) * (P[z][1] - v[1]) - (y[1] - v[1]) * (P[z][0] - v[0])), wide = ways[most].reduce((a, z) => (away(z) > away(a) ? z : a), ways[most][0]), tour = [wide, ...ways[most].filter((z) => z !== wide)];
      return [{ kind: "near", hold: rule === "fewest" ? 5 : 3 }, ...(rule === "fewest" ? [...range(n, (j) => ({ kind: "way", at: most, over: tour.slice(0, j + 1), upto: j + 1, hold: !j ? 7 : j === n - 1 ? 4 : 1.1 })), { kind: "all", hold: 5 }] : []), { kind: "keep", hold: 8 }];
    }
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "middle", f: T, ...m }), end = f.kind === "keep", at = end ? look : f.at ?? -1, over = at < 0 ? [] : f.over || ways[at], keep = end ? chosen() : null, v = P[0], RV = small ? 12 : 16, RN = small ? 9.6 : 12.4;
      const edge = (k, a, b, ra, rb, m) => { const d = Math.sqrt(d2(a, b)) || 1, ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d; L.push({ k, t: "line", x: a[0] + ux * ra, y: a[1] + uy * ra, x2: b[0] - ux * (rb + 1.5), y2: b[1] - uy * (rb + 1.5), head: 7, g: 0, ...m }); };
      near[0].forEach((y, i) => {
        const stays = keep ? keep.has(i) : true, hot = at === i, dim = at >= 0 && !hot;
        edge(`e${i}`, v, P[y], RV, RN, hot ? { c: "is-c0", w: 3.4, head: 10, g: 0.25 } : dim ? { c: stays && end ? "is-c0" : "", w: 1.2, o: 0.35 } : end ? (stays ? { c: "is-c0", w: 2.8, head: 9, g: 0.12 } : { c: "is-dash", w: 1.2, o: 0.45 }) : { c: "is-c0", w: 1.6, o: 0.75 });
      });
      over.forEach((z, j) => {
        const now = f.kind === "way" ? j === over.length - 1 : true, m = { c: "is-c2", w: now ? 3 : 1.4, head: now ? 10 : 6, o: now ? 1 : 0.5, g: now ? 0.2 : 0 };
        edge(`a${z}`, v, P[z], RV, RN, { ...m, start: [...v], time: 0.3 });
        edge(`b${z}`, P[z], P[near[0][at]], RN, RN, { ...m, start: [...P[z]], delay: 0.25, time: 0.3 });
      });
      const via = new Set(over.map((z) => rank.get(z)));
      P.forEach((p, i) => {
        if (!i) return;
        const q = rank.get(i);
        if (q == null) { L.push({ k: `p${i}`, t: "dot", x: p[0], y: p[1], r: small ? 4.4 : 5.4, c: "is-grab", g: 0, say: "a point that isn't a neighbour of v" }); return; }
        const on = q === at || (at < 0 && (!end || keep.has(q)));
        L.push({ k: `p${i}`, t: "dot", x: p[0], y: p[1], r: RN, s: String(q), f: small ? 12.5 : 14, c: `is-grab ${via.has(q) ? "is-c2" : on ? "is-c0" : ""}${q === at ? " is-f" : ""}`, g: q === at ? 0.3 : 0, z: 0.3, o: on || via.has(q) ? 1 : 0.7, say: `the neighbour ${q}, with ${plural(ways[q].length, "detour")}` });
      });
      L.push({ k: "v", t: "dot", x: v[0], y: v[1], r: RV, s: "v", f: small ? 14 : 17, c: "is-c0 is-f is-grab", g: 0.3, z: 0.6, say: "the point v" });

      // The table: a neighbour with its rank, and a tile for each detour.
      const big = Math.max(8, ...ways.map((z) => z.length)), unit = small ? Math.min(9.5, 88 / big) : Math.min(21, 206 / big), RX = (i) => (small ? 24 + 25.4 * i : 612), RY = (i) => (small ? 340 : 38 + 22.6 * i);
      if (small) text("t1", 12, 319, "neighbours of v, and their detours", { a: "start" }); else { text("t1", 596, 14, "neighbour", { a: "start" }); text("t2", 672, 14, "detours", { a: "start", c: "is-c2" }); }
      range(MANY, (i) => {
        const known_ = f.kind === "all" || end ? ways[i].length : i === at ? over.length : 0, stays = !end || keep.has(i), hot = i === at, x = RX(i), y = RY(i), o = hot || (at < 0 && stays) ? 1 : 0.45;
        L.push({ k: `r${i}`, t: "cell", x: small ? x : 726, y: small ? y + 54 : y, w: small ? 24 : 260, h: small ? 128 : 21.5, r: 5, c: `is-pick ${hot ? "is-c0" : "is-slot"}`, o: hot ? 1 : 0.55, g: 0, say: `the neighbour ${i}, with ${plural(ways[i].length, "detour")}` });
        L.push({ k: `n${i}`, t: "dot", x, y, r: small ? 9 : 9.8, s: String(i), f: T, c: hot ? "is-c0 is-f" : stays ? "is-c0" : "", o, g: 0 });
        range(known_, (j) => L.push(small ? { k: `d${i}-${j}`, t: "cell", x, y: y + 18 + unit * j, w: 16, h: unit - 2, r: 1.5, c: "is-c2 is-f is-thin", o, g: 0 } : { k: `d${i}-${j}`, t: "cell", x: 642 + unit * j, y, w: unit - 3, h: 12, r: 2, c: "is-c2 is-f is-thin", o, g: 0, start: f.kind === "way" ? [P[over[j]][0], P[over[j]][1], 8, 8] : [636, y, 2, 12], delay: f.kind === "way" ? 0.5 : 0.03 * i, time: 0.35 }));
        if (f.kind === "all" || end || known_) text(`c${i}`, small ? x : 642 + unit * known_ - unit / 2 + 4, small ? y + 18 + unit * known_ - unit / 2 + 8 : y, String(known_), { a: small ? "middle" : "start", c: "is-num", f: small ? 12.5 : 14, o });
      });
      board.draw(L, instant);
      show([["edges of v", MANY], ["detours", f.kind === "near" ? 0 : at >= 0 ? over.length : sum(ways.map((z) => z.length))], ["edges that stay", end ? KEEP : "–"]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const end = f.kind === "keep", at = end ? look : f.at ?? -1, v = P[0];
      if (f.kind === "near") return `These are the ${MANY} nearest neighbours of v, numbered by their **rank** from the nearest one on. We only want to keep ${KEEP} of these edges, but which ones?`;
      if (f.kind === "way") {
        const z = f.over[0], r = rank.get(z);
        return f.upto === 1 ? `Do we need the edge to neighbour ${at}? We could also go over neighbour ${r}, where the first edge has rank ${r} and the second one rank ${near[z].indexOf(near[0][at])}. Both are smaller than ${at}, which makes this **a detour**.` : `There are ${word(ways[at].length)} of these detours. A search can easily get to this neighbour **without the direct edge**.`;
      }
      if (f.kind === "all") return `We count the detours of all ${MANY} edges in this way. The nearest neighbour never has one, since no other edge of v is shorter.`;
      const keep = chosen();
      if (at >= 0) {
        const over = ways[at].map((q) => rank.get(q)), n = over.length, names = n > 1 ? `neighbours ${over.slice(0, -1).join(", ")} and ${over[n - 1]}` : `neighbour ${over[0]}`;
        return `The edge to neighbour ${at} has ${n ? `${plural(n, "detour")}, over ${names}` : `**no detour**: ${at ? "no way over a nearer neighbour has two shorter edges" : "it's the shortest one of all"}`}.${keep.has(at) ? " We keep it." : rule === "nearest" ? ` It isn't among the ${KEEP} nearest.` : " We leave it out, since eight other edges have fewer."}`;
      }
      const inside = [...keep].filter((i) => crowded(near[0][i])).length, far = KEEP - inside;
      if (rule === "nearest") return `These are simply the ${KEEP} nearest neighbours. ${far ? `${word(inside, true)} of them ${inside === 1 ? "lies" : "lie"} in the dense group.` : "All of them lie in the dense group, and **no edge leads to the other sides**."}`;
      // The other edges go to other sides if none of them has the direction of the dense group.
      const lone = [...keep].map((i) => P[near[0][i]]).filter((_, j) => !crowded(near[0][[...keep][j]])), mid = near[0].filter(crowded).map((y) => P[y]), gx = sum(mid.map((p) => p[0] - v[0])), gy = sum(mid.map((p) => p[1] - v[1])), side = lone.every((p) => (p[0] - v[0]) * gx + (p[1] - v[1]) * gy < 0.5 * Math.sqrt(d2(p, v)) * Math.hypot(gx, gy)) ? "side" : "place";
      return `We keep the ${KEEP} edges with the fewest detours. ${!inside ? "None of them leads into the dense group" : !far ? "All of them lead into the dense group" : `Only ${word(inside)} of them ${inside === 1 ? "leads" : "lead"} into the dense group, while **${far === 1 ? `one leads to another ${side}` : `${word(far)} lead to other ${side}s`}**`}.`;
    }
    player = film(fig, scenes(), 700, draw, say);
    tools(ui).toggle("Keep", [["fewest", "the 8 with the fewest detours"], ["nearest", "the 8 nearest"]], rule, (v) => { rule = v; look = -1; player.pause(); player.touched = true; swap(player, scenes()); });
    const last = () => player.frames.length - 1, choose = (i) => { look = look === i && player.i === last() ? -1 : i; player.pause(); player.touched = true; player.go(last(), false); };
    let from = null;
    board.drag((k, x, y, phase) => {
      const i = k === "v" ? 0 : +k.slice(1);
      if (phase === "start") { from = [x, y]; return; }
      if (from && Math.hypot(x - from[0], y - from[1]) < 3) { if (phase === "end" && rank.has(i)) choose(rank.get(i)); return; }
      from = null;
      if (phase === "end") { swap(player, scenes()); return; }
      P[i] = [clamp(x, 12, MW - 12), clamp(y, 12, MH - 12)]; look = -1;
      player.pause(); player.touched = true;
      const F = scenes();
      draw(F[F.length - 1], true);
    });
    board.pick((k) => { if (k[0] === "r") choose(+k.slice(1)); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------- both-directions */
  /* Three graphs with the same points and 6 edges for each of them, made with the rules of task 7. Each group has a few lonely points around it,
     and all their neighbours are in this group. So no edge goes from one group to another, as in the graph of the chapter, which has 40 parts.
     The wave is a breadth-first search over the directed edges: it finds everything that a search could find from its start. */
  register("both-directions", (fig) => {
    const VIEWS = [["near", "The nearest"], ["few", "Fewest detours"], ["both", "Both directions"]], REAL = { near: 6306, few: 1622, both: 0 }, EDGES = 6, TONES = 12;
    let view = "near", player = null, shown = "";
    const ui = frame(fig, { title: "The points that a search can reach", tabs: VIEWS, tab: view, onTab: (v) => { view = v; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, MH = 300, H = MH + (small ? 84 : 76), T = small ? 12.5 : 13, board = new Board(ui, W, H), show = facts(ui.stage);
    const [dense, lonely, shrink, apart, far, gap, space, seed] = small ? [450, 34, 0.78, 4.1, 3.3, 10, 21, 11] : [940, 60, 0.82, 4.4, 3, 9, 22, 11], ISLES = (small ? SLIM : WIDE).map(([x, y, a, b, t, s]) => [x, y, a * shrink, b * shrink, t, s]), r = rng(seed), P = islands(r, dense, W, MH, ISLES, apart, 7), home = parts(neighbours(P, 12));
    while (P.length < dense + lonely) {
      const [cx, cy, sa, sb, turn] = ISLES[Math.floor(r() * ISLES.length)], t = 2 * Math.PI * r(), q = 2.25 + (far - 2.25) * r(), a = q * sa * Math.cos(t), b = q * sb * Math.sin(t), p = [cx * W + a * Math.cos(turn) - b * Math.sin(turn), cy * MH + a * Math.sin(turn) + b * Math.cos(turn)];
      if (p[0] < 7 || p[0] > W - 7 || p[1] < 7 || p[1] > MH - 7 || P.some((o, i) => d2(o, p) < (i < dense ? gap : space) ** 2)) continue;
      const around = new Set(best(P, p, 14).map((e) => home[e[1]]));
      if (around.size === 1) { P.push(p); home.push([...around][0]); }
    }
    const N = P.length, near = neighbours(P, 12), few = P.map((_, v) => fewest(near, v, EDGES)), GRAPH = { near: near.map((l) => l.slice(0, EDGES)), few, both: reversed(few, EDGES) }, ALONE = {}, PART = {};
    for (const [v] of VIEWS) { const to = new Uint8Array(N); GRAPH[v].forEach((l) => l.forEach((w) => { to[w] = 1; })); ALONE[v] = range(N).filter((x) => !to[x]); PART[v] = parts(GRAPH[v]); }
    const web = new Lines(board, [[mix("var(--vz-edge)", 42), 0.7]], { light: 0 }), tones = range(TONES, (k) => ramp(0.06 + (0.94 * k) / (TONES - 1))), flow = new Lines(board, tones.map((c) => [c, small ? 1 : 1.2]), { light: 0.35 }), cloud = new Points(board, [0, 0, W, H], { palette: [mix("var(--fg)", 46), ...tones], size: small ? 2.1 : 2.4, arc: 0, under: true });
    const xs = P.map((p) => p[0] / W), ys = P.map((p) => p[1] / H), middle = (list) => { const m = [0, 1].map((d) => sum(list.map((v) => P[v][d])) / list.length); return list[best(list.map((v) => P[v]), m, 1)[0][1]]; }, isles = [...new Set(PART.near)].map((c) => range(N).filter((v) => PART.near[v] === c)).sort((a, b) => { const [p, q] = [a, b].map(middle); return (P[p][1] < MH / 2 ? 0 : 1e4) + P[p][0] - (P[q][1] < MH / 2 ? 0 : 1e4) - P[q][0]; });
    let start = best(P, small ? [298, 217] : [430, 230], 1)[0][1], wave = null;
    function spread() {
      const round = new Int16Array(N).fill(-1), count = [1];
      let front = [start];
      round[start] = 0;
      for (;;) {
        const next = [];
        for (const u of front) for (const w of GRAPH[view][u]) if (round[w] < 0) { round[w] = count.length; next.push(w); }
        if (!next.length) break;
        count.push(count[count.length - 1] + next.length); front = next;
      }
      return { round, count, last: count.length - 1, size: PART[view].filter((c) => c === PART[view][start]).length };
    }
    function scenes() {
      wave = spread();
      return [{ kind: "edges", at: -1, hold: 5 }, { kind: "alone", at: -1, hold: 6 }, ...range(wave.last + 1, (i) => ({ kind: "wave", at: i, hold: i ? 0.95 : 1.4 })), { kind: "end", at: wave.last, hold: 9 }];
    }
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: T, ...m }), { round, count, last, size } = wave, STEP = 1 / (last + 2), tone = (i) => 1 + Math.min(TONES - 1, i);
      if (shown !== `${view}${start}`) {
        const pairs = new Map(), ends = [], kind = [], from = [], to = [];
        GRAPH[view].forEach((l, v) => l.forEach((w) => {
          pairs.set(Math.min(v, w) * N + Math.max(v, w), [...P[v].slice(0, 2), ...P[w].slice(0, 2)]);
          if (round[v] >= 0) { ends.push(P[v][0], P[v][1], P[w][0], P[w][1]); kind.push(tone(round[v]) - 1); from.push((round[v] + 1) * STEP); to.push((round[v] + 2) * STEP); }
        }));
        web.set({ ends: [...pairs.values()].flat() });
        flow.set({ ends, kind, from, to });
        cloud.set({ x: xs, y: ys, c: P.map((_, v) => (round[v] < 0 ? 0 : tone(round[v]))), at: P.map((_, v) => (round[v] < 0 ? -1 : (round[v] + 1) * STEP)), was: { c: P.map(() => 0), size: P.map(() => 1) }, size: P.map((_, v) => (round[v] < 0 ? 1 : 1.35)) }, { instant: true });
        shown = `${view}${start}`;
      }
      board.clock(f.at < 0 ? 0 : f.kind === "end" ? 1.05 : (f.at + 1.04) * STEP, instant ? 0 : 0.55 / (player ? player.speeds[player.speedIdx] : 1));
      isles.forEach((list, i) => { const x = list.map((v) => P[v][0]), y = list.map((v) => P[v][1]); L.push({ k: `g${i}`, t: "area", x: Math.min(...x) - 5, y: Math.min(...y) - 5, w: Math.max(...x) - Math.min(...x) + 10, h: Math.max(...y) - Math.min(...y) + 10, r: 8, c: "is-soft is-pick", o: 0.01, say: `a start in the group ${i + 1} of ${isles.length}` }); });
      if (f.kind !== "edges") for (const v of ALONE[view]) L.push({ k: `a${v}`, t: "dot", x: P[v][0], y: P[v][1], r: small ? 5 : 6, c: "is-bad is-ring", g: f.kind === "alone" ? 0.3 : 0.1, z: 0.2, start: [P[v][0], P[v][1]] });
      if (f.at >= 0) L.push({ k: "start", t: "dot", x: P[start][0], y: P[start][1], r: small ? 4.6 : 5.4, c: "is-c5 is-f", g: 0.4, z: 0.5 });
      // The number of points without an edge to them, in the picture and in the graph of the chapter.
      const most = ALONE.near.length;
      text("hd", 4, MH + 14, "points without an edge to them", { c: "is-bad" });
      if (small) text("hr", W - 4, MH + 14, "of a million", { a: "end" });
      VIEWS.forEach(([v, name], i) => {
        const n = ALONE[v].length, on = v === view, x = small ? 116 : 4 + 290 * i, y = small ? MH + 34 + 20 * i : MH + 50, full = small ? 200 : 270, w = (full * n) / most;
        text(`bn${v}`, small ? 4 : x, small ? y : MH + 35, name.toLowerCase(), { c: on ? "is-strong" : "", o: on ? 1 : 0.8 });
        L.push({ k: `bt${v}`, t: "area", x, y: y - 5, w: full, h: 10, r: 4, c: "is-soft" });
        if (n) L.push({ k: `bb${v}`, t: "cell", x: x + w / 2, y, w, h: 10, r: 3, c: "is-bad is-f is-thin", o: on ? 1 : 0.5, g: on ? 0.1 : 0 });
        text(`bv${v}`, small ? x + w + 7 : x + full, small ? y : MH + 35, String(n), { a: small ? "start" : "end", c: "is-num", f: small ? 12.5 : 14.5, o: on ? 1 : 0.8 });
        text(`br${v}`, small ? W - 4 : x, small ? y : MH + 68, small ? comma(REAL[v]) : `in the real graph: ${comma(REAL[v])} of a million`, { a: small ? "end" : "start", c: small ? "is-num" : "", f: small ? 12.5 : T, o: on ? 1 : 0.8 });
      });
      board.draw(L, instant);
      show([["round", f.at < 0 ? 0 : f.at], ["reached", f.at < 0 ? 0 : comma(count[f.at])], ["points", comma(N)], ["groups", isles.length]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.kind === "edges") return { near: `Every point has edges to its ${EDGES} nearest neighbours. No edge leads from one group to another.`, few: `Now every point has the ${EDGES} edges with the fewest detours among its 12 nearest neighbours.`, both: "The first half of a point's edges are its own best ones. These are followed by **reversed edges**: if v is one of the best neighbours of w, then v also gets an edge to w." }[view];
      if (f.kind === "alone") return { near: `**No edge leads to the red points**, since all points around them have ${EDGES} others that are nearer. A search can only find such a point if it starts there.`, few: "Far fewer points are left without an edge to them. But a search still can't find these unless it starts there.", both: "Now there's an edge to **every single point**." }[view];
      if (f.kind === "wave") return "How far can a search get at best? To find out, we send a wave from one point across the edges, one edge further in every round.";
      const { count, last, size } = wave, begun = ALONE[view].includes(start), red = ALONE[view].filter((v) => PART[view][v] === PART[view][start] && v !== start).length, here = `The wave has reached ${count[last] === size ? `all ${size}` : `${count[last]} of the ${size}`} points in this group.`;
      if (view === "both") return `${here} It still can't get to **another group**, since there are no edges between them that we could reverse. The graph of the chapter has 40 such parts.`;
      return `${here} ${red ? `The ${begun ? "other " : ""}red ${red === 1 ? "one is" : "ones are"} out of reach, and so is every other group.` : begun ? "That's only possible because it started at the red one." : "Every other group is out of reach."}`;
    }
    player = film(fig, scenes(), 700, draw, say);
    // A click begins at the nearest point. With the keyboard, it's the middle of a group.
    board.pick((k, e) => {
      const at = e && e.clientX != null && e.detail ? board.at(e) : null;
      start = at ? best(P, at, 1)[0][1] : middle(isles[+k.slice(1)]);
      change(player, scenes(), 2);
    });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- recall-speed */
  /* The recall and the numbers of vectors are exact counts for a million vectors and 10,240 queries. All times are in MEASURED. */
  register("recall-speed", (fig) => {
    const M = 1e6, BATCH = 10240, add = (list) => list.map(([a, b]) => a + b), rate = (ms, n = BATCH) => (1000 * n) / ms, say = (q) => (q < 5e5 ? comma(Math.round(q / 1e4) * 1e4) : `${fixed(q / M, 1)} million`), r3 = (v) => (v === 1 ? "1.000" : fixed(v, 3)), need3 = (v) => (v === 1 ? "1" : String(v));
    const points = (settings, recall, vectors, ms, more = []) => settings.map((s, i) => ({ s, recall: recall[i], vectors: vectors[i], ms: ms[i], q: rate(ms[i]), ...(more[i] ? { steps: more[i] } : {}) }));
    const WAYS = [
      { id: "graph", name: "graph", c: "is-c5", pts: points([10, 16, 20, 24, 32, 48, 64], [0.9130, 0.9527, 0.9671, 0.9761, 0.9877, 0.9945, 0.9974], [301, 388, 442, 492, 588, 773, 945], MEASURED.graph, [12.1, 17.7, 21.5, 25.3, 33.1, 48.8, 64.7]), of: (e) => `the graph with ${e.s} places in the list`, short: (e) => `${e.s} places, ${comma(e.vectors)} vectors` },
      { id: "few", name: "1,024 lists", c: "is-c0", pts: points([1, 2, 4, 8, 16, 32], [0.6793, 0.8318, 0.9327, 0.9810, 0.9970, 0.99999], [1220, 2514, 5101, 9686, 17181, 32485], add(MEASURED.lists1024)), of: (e) => `the search in ${e.s} of 1,024 lists`, short: (e) => `${plural(e.s, "list")}, ${comma(e.vectors)} vectors` },
      { id: "many", name: "4,096 lists", c: "is-c3", pts: points([1, 2, 4, 8, 16, 32], [0.5480, 0.7425, 0.8694, 0.9485, 0.9859, 0.9970], [301, 606, 1236, 2501, 4959, 9575], add(MEASURED.lists4096)), of: (e) => `the search in ${e.s} of 4,096 lists`, short: (e) => `${plural(e.s, "list")}, ${comma(e.vectors)} vectors` },
      { id: "exact", name: "exact search", c: "is-c2", pts: points([0], [1], [M], [MEASURED.exact]), of: () => "the exact search", short: () => "all vectors" },
    ];
    const SIZES_ = [32, 96, 320, 1024, 3200, 10240], NEEDS = [0.6, 0.7, 0.8, 0.85, 0.9, 0.93, 0.95, 0.96, 0.97, 0.98, 0.985, 0.99, 0.995, 0.997, 0.999, 1], LAST = 0.0005;
    const LINES = [{ id: "graph", c: "is-c5", name: "graph, 20 places, recall 0.967" }, { id: "lists", c: "is-c0", name: "8 of 1,024 lists, recall 0.981" }, { id: "exact", c: "is-c2", name: "exact search, recall 1" }];
    let view = "recall", need = 0.95, batch = 5, pick = null, player = null, slide = null, sizes = null;
    const ui = frame(fig, { title: "The speed of our searches", tabs: [["recall", "The recall"], ["batch", "The size of the batch"]], tab: view, onTab: (v) => { view = v; pick = null; slide.el.hidden = v !== "recall"; sizes.el.hidden = v === "recall"; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 462 : 404, T = small ? 12.5 : 13, board = new Board(ui, W, H), show = facts(ui.stage), X0 = small ? 26 : 34, CW = small ? 390 : 560, Y0 = 26, CH = small ? 236 : 324, BASE = Y0 + CH, PX = 632, clampX = (x, a, b) => clamp(x, X0 + a, X0 + CW - b);
    // The axis is stretched near 1, as in chapter 24.
    const u = (v) => Math.log(0.5 / Math.max(LAST, 1 - v)) / Math.log(0.5 / LAST), X = (v) => X0 + CW * u(v), back = (x) => 1 - 0.5 * Math.exp((-(x - X0) / CW) * Math.log(0.5 / LAST)), Y = (q) => BASE - (CH * q) / (3.8 * M);
    // The second view: both axes are logarithmic.
    const BX0 = small ? 72 : 74, BW = W - BX0 - (small ? 14 : 30), BX = (n) => BX0 + (BW * Math.log(n / 26)) / Math.log(12500 / 26), BY = (q) => BASE - (CH * Math.log(q / 2e4)) / Math.log(4e6 / 2e4);
    // The best setting of a method for a recall of at least v, and the fastest one of these.
    const reaches = (w, e, v) => (v === 1 ? w.id === "exact" : e.recall >= v - 1e-9), choose = (w, v) => w.pts.filter((e) => reaches(w, e, v)).sort((a, b) => b.q - a.q)[0], fastest = (picks) => picks.reduce((a, e, i) => (e && (a < 0 || e.q > picks[a].q) ? i : a), -1);
    const TOUR = [0.9, 0.95, 0.98, 0.99, 0.999, 1], scenes = () => (view === "recall" ? TOUR.map((v, i) => ({ need: v, hold: i === TOUR.length - 1 ? 9 : 7, paper: v === 0.95 })) : SIZES_.map((_, i) => ({ batch: i, hold: i === 5 || !i ? 8 : 4 })));

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: T, ...m }), move = instant ? {} : { time: 0.5, ease: "io" };
      if (view === "recall") {
        if (f.need != null) { need = f.need; slide.set(NEEDS.indexOf(need)); }
        const nx = X(need), grip = clampX(nx, small ? 20 : 26, small ? 14 : 18), picks = WAYS.map((w) => choose(w, need)), top = fastest(picks);
        L.push({ k: "bad", t: "area", x: X0, y: Y0 - 4, w: Math.max(1, nx - X0), h: CH + 4, r: 0, c: "is-bad is-soft", g: 0, ...move });
        for (const q of [1, 2, 3]) { L.push({ k: `g${q}`, t: "line", x: X0, y: Y(q * M), x2: X0 + CW, y2: Y(q * M), c: "is-grid is-hair" }); text(`gt${q}`, X0 - 8, Y(q * M), String(q), { a: "end", c: "is-tick" }); }
        L.push({ k: "base", t: "line", x: X0, y: BASE, x2: X0 + CW, y2: BASE, c: "is-axis" });
        text("yn", small ? 2 : 6, 9, "million queries in a second", { c: "is-strong" });
        for (const v of [0.5, 0.8, 0.9, 0.95, 0.99, 0.999, 1]) if (Math.abs(clampX(X(v), 0, 0) - grip) > (small ? 36 : 42)) text(`x${v}`, X(v), BASE + 16, String(v), { a: "middle", c: "is-tick" });
        text("xn", X0 + CW, BASE + (small ? 37 : 38), "recall@10", { a: "end", c: "is-strong" });
        WAYS.forEach((w, i) => {
          const pts = w.pts.map((e) => [X(e.recall), Y(e.q)]);
          if (pts.length > 1) L.push(...curve(`s${w.id}`, pts, `${w.c} is-bold`, { g: 0.06 }));
          w.pts.forEach((e, j) => { const best_ = e === picks[i], on = pick ? pick === e : best_ && i === top, ok = reaches(w, e, need); L.push({ k: `d${w.id}-${j}`, t: "dot", x: pts[j][0], y: pts[j][1], r: on ? 9 : best_ && !pick ? 7 : 5, c: `${w.c} is-f is-pick`, g: on ? 0.6 : 0, z: on ? 0.7 : 0.2, o: ok || on ? 1 : 0.55, say: `${w.of(e)}, recall ${r3(e.recall)}` }); });
        });
        L.push({ k: "need", t: "line", x: nx, y: Y0 - 4, x2: nx, y2: BASE, c: "is-cur", w: 2, g: 0.2, ...move }, { k: "grip", t: "cell", x: grip, y: BASE + 16, w: small ? 44 : 52, h: small ? 21 : 22, r: 11, c: "is-f is-cur is-grab", s: need3(need), f: small ? 12.5 : 13, z: 1, g: 0.3, say: `the recall that we need is ${need3(need)}`, ...move });
        // The names stand between two stops of the cursor, so that it never crosses them. The last one makes way.
        const nameAt = X(0.997) + (small ? 12.5 : 14);
        text("nlfew", nameAt, Y(1.36 * M) - (small ? 11 : 13), small ? "1,024" : "1,024 lists", { c: "is-c0 is-strong" });
        text("nlmany", nameAt, Y(0.95 * M) + 6, small ? "4,096" : "4,096 lists", { c: "is-c3 is-strong" });
        text("nlgraph", nameAt + (small ? 8 : 10), Y(0.61 * M) + 4, "graph", { c: "is-c5 is-strong" });
        text("nlexact", small && need === 0.999 ? nx - 7 : X(1) - 13, Y(0.19 * M), "exact", { c: "is-c2 is-strong", a: "end", ...move });
        const PW = small ? 422 : W - PX - 6;
        if (!small) text("ph", PX, 9, "the best setting of each method", { c: "is-strong" });
        WAYS.forEach((w, i) => {
          const e = picks[i], y = small ? 324 + 35 * i : 42 + 87 * i, full = PW, x = small ? 4 : PX, on = i === top, wide = e ? Math.max(4, (full * e.q) / WAYS[0].pts[0].q) : 0;
          if (on) L.push({ k: "win", t: "area", x: x - (small ? 3 : 9), y: y - (small ? 11 : 16), w: PW + (small ? 6 : 15), h: small ? 33 : 78, r: 8, c: "is-line is-cur", g: 0, ...move });
          text(`n${w.id}`, x, y, w.name, { c: `is-strong ${w.c}`, f: small ? 12.5 : 14 });
          text(`v${w.id}`, small ? x + full : x, small ? y : y + 21, e ? say(e.q) : need === 1 ? "sometimes misses one" : "never gets there", { a: small ? "end" : "start", c: e ? "is-num" : "is-bad", f: small ? 12.5 : 14.5 });
          if (small) text(`o${w.id}`, 104, y, e ? w.short(e) : "", {});
          L.push({ k: `t${w.id}`, t: "area", x, y: small ? y + 10 : y + 32, w: full, h: small ? 7 : 9, r: 3, c: "is-soft" });
          if (e) { L.push({ k: `b${w.id}`, t: "cell", x: x + wide / 2, y: small ? y + 13.5 : y + 36.5, w: wide, h: small ? 7 : 9, r: 3, c: `is-f is-thin ${w.c}`, g: on ? 0.15 : 0, o: on ? 1 : 0.55, ...move }); }
          if (!small) text(`o${w.id}`, x, y + 53, e ? w.short(e) : "", {});
        });
        board.draw(L, instant);
        const q = pick || picks[top];
        show([["recall", q.recall > 0.9999 ? "1.000" : r3(q.recall)], ["vectors per query", comma(q.vectors)], ["queries in a second", say(q.q)]]);
        ui.setCaption(words(f));
      } else {
        if (f.batch != null) { batch = f.batch; sizes.set(batch); }
        const n = SIZES_[batch], nx = BX(n);
        for (const [q, s] of [[1e5, "100,000"], [1e6, "1 million"]].concat(small ? [] : [[3e5, "300,000"], [3e6, "3 million"], [3e4, "30,000"]])) { L.push({ k: `h${q}`, t: "line", x: BX0, y: BY(q), x2: BX0 + BW, y2: BY(q), c: "is-grid is-hair" }); text(`ht${q}`, BX0 - 8, BY(q), small ? { 1e5: "100,000", 1e6: "1 million" }[q] : s, { a: "end", c: "is-tick", f: small ? 12.5 : 13 }); }
        L.push({ k: "base", t: "line", x: BX0, y: BASE, x2: BX0 + BW, y2: BASE, c: "is-axis" });
        text("yn", small ? 2 : 6, 9, "queries in a second", { c: "is-strong" });
        SIZES_.forEach((s, i) => { if (i !== batch) text(`z${s}`, BX(s), BASE + 16, comma(s), { a: "middle", c: "is-tick" }); });
        text("xn", BX0 + BW, BASE + (small ? 37 : 38), "queries in a batch", { a: "end", c: "is-strong" });
        LINES.forEach((w) => {
          const ms = MEASURED.batches[w.id], pts = ms.map((t, i) => [BX(SIZES_[i]), BY(rate(t, SIZES_[i]))]);
          L.push(...curve(`c${w.id}`, pts, `${w.c} is-bold`, { g: 0.06 }));
          pts.forEach(([x, y], i) => L.push({ k: `e${w.id}-${i}`, t: "dot", x, y, r: i === batch ? 9 : 4.5, c: `${w.c} is-f`, g: i === batch ? 0.5 : 0, z: i === batch ? 0.6 : 0.2 }));
        });
        // Two lines for each curve, between two stops of the cursor.
        const label = (k, a, b, y, [name, more]) => { const x = (BX(a) + BX(b)) / 2, w = LINES[k]; text(`l${k}`, x, y, name, { c: `${w.c} is-strong`, a: "middle" }); if (more) text(`m${k}`, x, y + 15, more, { a: "middle" }); };
        label(0, 96, 320, BY(1.25e6) + (small ? 24 : 32), small ? ["graph"] : ["graph, 20 places", "recall 0.967"]);
        label(1, 3200, 10240, BY(1.2e6) + (small ? 26 : 30), small ? ["lists"] : ["8 of 1,024 lists", "recall 0.981"]);
        label(2, 1024, 3200, BY(2e5) + (small ? 16 : 18), small ? ["exact"] : ["exact search", "recall 1"]);
        L.push({ k: "size", t: "line", x: nx, y: Y0 - 4, x2: nx, y2: BASE, c: "is-cur", w: 2, g: 0.2, o: 0.8, ...move }, { k: "grip", t: "cell", x: clamp(nx, BX0 + 20, W - 30), y: BASE + 16, w: small ? 48 : 58, h: small ? 21 : 22, r: 11, c: "is-f is-cur is-grab", s: comma(n), f: small ? 12.5 : 13, z: 1, g: 0.3, say: `${comma(n)} queries in a batch`, ...move });
        const t = Object.fromEntries(LINES.map((w) => [w.id, MEASURED.batches[w.id][batch]])), per = (8 * n) / 1024;
        // The three times of this batch as bars.
        if (small) {
          text("th", 4, 318, `time for ${comma(n)} queries`, { c: "is-strong" });
          LINES.forEach((w, i) => {
            const y = 342 + 40 * i, wide = Math.max(3, (422 * t[w.id]) / t.exact);
            text(`tn${w.id}`, 4, y, w.name, { c: `is-strong ${w.c}` });
            L.push({ k: `tt${w.id}`, t: "area", x: 4, y: y + 10, w: 422, h: 9, r: 4, c: "is-soft" }, { k: `tb${w.id}`, t: "cell", x: 4 + wide / 2, y: y + 14.5, w: wide, h: 9, r: 3, c: `is-f is-thin ${w.c}`, g: 0, ...move });
            text(`tv${w.id}`, 426, y, `${fixed(t[w.id], 2)} ms`, { a: "end", c: "is-num", f: 12.5 });
          });
        }
        board.draw(L, instant);
        show([...(small ? [] : [["exact search", `${fixed(t.exact, 2)} ms`], ["lists", `${fixed(t.lists, 2)} ms`], ["graph", `${fixed(t.graph, 2)} ms`]]), ["queries per list", fixed(per, per < 1 ? 2 : per < 8 ? 1 : 0)]]);
        ui.setCaption(words(f));
      }
    }
    function words(f) {
      if (view === "batch") {
        const i = f.batch ?? batch, t = Object.fromEntries(LINES.map((w) => [w.id, MEASURED.batches[w.id][i]]));
        return i < 2 ? "With so few queries, hardly two of them need the same list. The search in lists is barely faster than the exact one, while **the graph** is already far ahead: one query per warp is all it requires."
          : i < 5 ? "The larger the batch, the more queries share a list. A vector that we load once then serves all of them, and the search in lists **pulls ahead** of the exact one."
          : `With 80 queries for a list on average, the search in lists is **${fixed(t.exact / t.lists, 1)} times** as fast as the exact one. The graph still leads, but only by a factor of ${fixed(t.lists / t.graph, 1)}.`;
      }
      if (pick) { const name = WAYS.find((a) => a.pts.includes(pick)).of(pick); return `${name[0].toUpperCase() + name.slice(1)} takes **${fixed(pick.ms, 2)} ms** for 10,240 queries. ${pick.vectors === M ? "It compares every query with all vectors." : `A query is compared with ${comma(pick.vectors)} vectors on average${pick.steps ? `, in ${fixed(pick.steps, 1)} steps` : ""}.`}`; }
      const v = f.need ?? need, picks = WAYS.map((w) => choose(w, v)), top = fastest(picks), best_ = picks[top], lists = [picks[1], picks[2]].filter(Boolean).sort((a, b) => b.q - a.q)[0];
      if (v === 1) return `Only the exact search is certain to find every neighbour. In our test, 32 of 1,024 lists reached a recall of 1.000 as well, ${fixed(WAYS[1].pts[5].q / best_.q, 1)} times as fast, but without any **guarantee**.`;
      if (top === 0) { const times = fixed(best_.q / lists.q, 1); return `If we require a recall of at least ${v}, **the graph** is the fastest. The search in lists looks at many more vectors, but it ${times === "1.0" ? "takes nearly the same time" : `only takes ${times === "2.0" ? "twice" : `${times} times`} as long`}.`; }
      return `If we require a recall of at least ${v}, **the lists** are the fastest. ${picks[0] ? `The graph still looks at far fewer vectors, but these are scattered all over the memory. It therefore takes ${fixed(best_.q / picks[0].q, 1)} times as long.` : "The graph never gets there, not even with 64 places in its list."}`;
    }
    // The reader's choice stays, until the film begins again.
    const mine = () => { player.pause(); player.touched = true; draw({}, false); };
    const ui2 = tools(ui);
    slide = ui2.slider("Recall that we need", { min: 0, max: NEEDS.length - 1, value: NEEDS.indexOf(TOUR[0]), format: (i) => need3(NEEDS[i]) }, (i) => { need = NEEDS[i]; pick = null; mine(); });
    sizes = ui2.slider("Queries in a batch", { min: 0, max: SIZES_.length - 1, value: 0, format: (i) => comma(SIZES_[i]) }, (i) => { batch = i; mine(); });
    sizes.el.hidden = true;
    player = film(fig, scenes(), 700, draw, words);
    const alongRecall = stops(board, NEEDS.length, (i) => X(NEEDS[i]), () => NEEDS.indexOf(need), (i) => { need = NEEDS[i]; pick = null; slide.set(i); mine(); }), alongBatch = stops(board, SIZES_.length, (i) => BX(SIZES_[i]), () => batch, (i) => { batch = i; sizes.set(i); mine(); });
    board.drag((k, x, y, phase) => (view === "recall" ? alongRecall : alongBatch)(x, y, phase));
    board.pick((k) => { const [id, j] = k.slice(1).split("-"), e = WAYS.find((w) => w.id === id).pts[+j]; pick = pick === e ? null : e; mine(); });
    if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- cube-corners */
  /* Three groups of vectors in space. A point on the sphere is the direction from a centroid to a vector. With one centroid for all of them,
     each group is a narrow bundle, and with a centroid in each group, the directions go to all sides. The code of a point is the nearest corner
     of a cube: the signs of its three numbers, measured along the edges of the cube. All positions of the cube are random rotations, and
     the estimate is the one of the chapter: s · q / (|x1| + |x2| + |x3|), because x has the length 1. The second view has exact counts. */
  register("cube-corners", (fig) => {
    const EACH = 270, N = 3 * EACH, SPREAD = 0.13, SHADES = 5, FAR = 5.2, ROOT = Math.sqrt(3);
    const TINT = [6, 0, 1, 3, 2, 4, 5, 7].map((i) => ["#4f8df5", "#2fb4d8", "#2fbf8a", "#8fc43f", "#eab42c", "#f0853a", "#e34948", "#94a3b8"][i]);      // neighbouring corners have very different hues
    const KS = [10, 20, 30, 50, 100, 200, 300, 1000];
    const CODES = [
      { id: "bits", name: "bits of the differences", c: "is-c1", v: [0.544, 0.754, 0.853, 0.933, 0.983, 0.996, 0.999, 1] },
      { id: "near", name: "product codes of the differences", c: "is-c0", v: [0.502, 0.715, 0.812, 0.905, 0.973, 0.994, 0.998, 1] },
      { id: "whole", name: "product codes of the vectors", c: "is-c0 is-dash", v: [0.239, 0.367, 0.448, 0.557, 0.706, 0.825, 0.878, 0.97] },
      { id: "far", name: "bits, with one centroid for all", c: "is-c1 is-dash", v: [0.036, 0.065, 0.086, 0.127, 0.2, 0.299, 0.368, 0.624] },
    ];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
    const signs = (c) => [4, 2, 1].map((b) => (c & b ? "+" : "−")).join("");
    // A random rotation (four numbers), the three edges of the cube after it, and a rotation between two of them.
    const spin = (r) => { const u = r(), v = 2 * Math.PI * r(), w = 2 * Math.PI * r(), a = Math.sqrt(1 - u), b = Math.sqrt(u); return [b * Math.cos(w), a * Math.sin(v), a * Math.cos(v), b * Math.sin(w)]; };
    const axes = ([w, x, y, z]) => [[1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)], [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)], [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]];
    const between = (p, q, u) => { const d = p.reduce((s, x, i) => s + x * q[i], 0), g = d < 0 ? -1 : 1, t = Math.acos(Math.min(1, Math.abs(d))); return t < 1e-4 ? q : p.map((x, i) => (Math.sin((1 - u) * t) * x + g * Math.sin(u * t) * q[i]) / Math.sin(t)); };

    const DIRS = [[1, 1, 1], [-1, -0.62, 0.9], [0.55, -1, 0.75]].map(norm), r = rng(7), NOISE = range(N, () => [gauss(r), gauss(r), gauss(r)]), at0 = (i, own) => { const D = DIRS[Math.floor(i / EACH)], w = (1 - own) ** 2, n = NOISE[i]; return norm([D[0] * w + SPREAD * n[0], D[1] * w + SPREAD * n[1], D[2] * w + SPREAD * n[2]]); };
    const code = (p, A) => (dot(p, A[0]) > 0 ? 4 : 0) + (dot(p, A[1]) > 0 ? 2 : 0) + (dot(p, A[2]) > 0 ? 1 : 0), corner = (c, A) => [0, 1, 2].map((d) => sum(A.map((a, i) => (c & (4 >> i) ? a[d] : -a[d]))) / ROOT);
    const t = rng(5), TURNS = range(26, () => spin(t)), SPINS = [[1, 0, 0, 0], TURNS[8], TURNS[9], ...TURNS.slice(11, 20), TURNS[10]], free = rng(77);

    let view = "cube", player = null, now = null, pose = null, me = 0, raf = 0, held = null, turned = null, best_ = 0, T = null;
    const ui = frame(fig, { title: "A single bit for every number", tabs: [["cube", "Corners"], ["find", "What we find"]], tab: view, onTab: (v) => { view = v; tell(); change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 592 : 392, F = small ? 12.5 : 13, board = new Board(ui, W, H), show = facts(ui.stage), CX = small ? 215 : 208, CY = small ? 152 : 197, U = small ? 116 : 154, PX = small ? 6 : 452, PW = small ? 418 : 400, PY = small ? 300 : 0;
    const cloud = new Points(board, [0, 0, W, H], { palette: TINT.flatMap((c) => range(SHADES, (d) => mix(c, 34 + (66 * d) / (SHADES - 1)))), size: small ? 2.3 : 2.7, arc: 0, under: true });

    // The chosen vector and the query. Both have the length 1, so their product is the cosine of their angle.
    const QUERY = norm([0.05, 0.72, 0.62]), estimate = (p, A) => { let a = 0, b = 0; for (const e of A) { const x = dot(p, e), y = dot(QUERY, e); a += x > 0 ? y : -y; b += Math.abs(x); } return a / b; };
    me = best(range(EACH, (i) => at0(EACH + i, 1)), norm([0.77, 0.57, 0.3]), 1)[0][1] + EACH;

    const VIEWS_ = { one: [-0.46, 0.32], corner: [-0.18, 0.32], turn: [-0.27, 0.34], own: [-0.26, 0.33], x: [-0.12, 0.21], q: [-0.12, 0.21] };
    const scenes = () => (view === "find" ? KS.map((_, i) => ({ find: i, hold: [0, 2, 4, 7].includes(i) ? 7 : 3 })) : [
      { k: "one", hold: 7 }, { k: "corner", hold: 9 }, { k: "turn", spins: [1], hold: 8 }, { k: "own", spins: [1], own: 1, hold: 8, time: 2.6 }, { k: "x", spins: [1], own: 1, see: 1, hold: 8 }, { k: "q", spins: [1], own: 1, see: 1, ask: 1, hold: 10 },
      ...range(11, (i) => ({ k: "more", spins: range(i + 2, (j) => j + 1), own: 1, see: 1, ask: 1, hold: i ? 1.1 : 1.6, time: 0.6 })), { k: "end", spins: range(12, (j) => j + 1), own: 1, see: 1, ask: 1, hold: 10 },
    ]);
    const full = (f) => ({ own: 0, see: 0, ask: 0, spins: [0], ...f });

    // From the space into the picture: x goes to the right, y goes up, and z comes to us.
    function lens({ yaw, pitch }) {
      const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      return (p, r_ = 1) => { const X = r_ * (p[0] * c + p[2] * s), Z = r_ * (p[2] * c - p[0] * s), Y = r_ * p[1] * cp - Z * sp, D = r_ * p[1] * sp + Z * cp, k = (U * FAR) / (FAR - D); return [CX + X * k, CY - Y * k, D]; };
    }
    // Where the names of the corners stand: in the largest gap between the three edges of a corner, so that no edge goes through a name.
    function around(view_, turn) {
      const to = lens(view_), A = axes(turn), C = range(8, (m) => to(corner(m, A)));
      return C.map((p, m) => {
        const e = [4, 2, 1].map((b) => Math.atan2(C[m ^ b][1] - p[1], C[m ^ b][0] - p[0])).sort((a, b) => a - b), gaps = e.map((a, i) => (i < 2 ? e[i + 1] - a : e[0] + 2 * Math.PI - a)), i = gaps.indexOf(Math.max(...gaps));
        return e[i] + gaps[i] / 2;
      });
    }
    function paint() {
      const { own, see, ask, turn } = pose, A = axes(turn), to = lens(pose), names = pose.names || around(pose, turn), L = [], text = (k, x, y, s_, m) => L.push({ k, t: "text", x, y, s: s_, a: "start", f: F, ...m });
      const x = new Float32Array(N), y = new Float32Array(N), tone = new Float32Array(N), size = new Float32Array(N), count = new Array(8).fill(0);
      let mine = null;
      for (let i = 0; i < N; i++) {
        const p = at0(i, own), q = to(p), m = code(p, A);
        count[m]++; x[i] = q[0] / W; y[i] = q[1] / H; tone[i] = m * SHADES + clamp(Math.floor(((q[2] + 1) / 2) * SHADES), 0, SHADES - 1); size[i] = 0.74 + 0.2 * (q[2] + 1);
        if (i === me) mine = { p, m, q };
      }
      cloud.set({ x, y, c: tone, size }, { instant: true });
      // The sphere, and the borders between the corners: three circles, whose front half is stronger.
      const path = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(""), rim = (U * FAR) / Math.sqrt(FAR * FAR - 1);
      L.push({ k: "ball", t: "path", d: path(range(61, (i) => [CX + rim * Math.cos((i * Math.PI) / 30), CY + rim * Math.sin((i * Math.PI) / 30)])), c: "is-hair", o: 0.45 });
      A.forEach((a, i) => {
        const u = A[(i + 1) % 3], v = A[(i + 2) % 3], ring = range(73, (j) => { const h = (j * Math.PI) / 36; return to(u.map((q, d) => q * Math.cos(h) + v[d] * Math.sin(h))); });
        for (const [k, on] of [["f", true], ["b", false]]) { let d = "", was = false; ring.forEach((p) => { const here = p[2] >= 1 / FAR === on; if (here) d += `${was ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`; was = here; }); L.push({ k: `c${k}${i}`, t: "path", d: d || "M0 0", c: "is-hair", w: on ? 1.2 : 0.8, o: on ? 0.9 : 0.3 }); }
      });
      // The cube.
      const C = range(8, (m) => to(corner(m, A)));
      for (let m = 0; m < 8; m++) for (const b of [4, 2, 1]) if (!(m & b)) { const p = C[m], q = C[m | b], d = (p[2] + q[2]) / 2; L.push({ k: `e${m}-${b}`, t: "line", x: p[0], y: p[1], x2: q[0], y2: q[1], c: "is-strong", w: 1.1 + 0.5 * (d + 0.6), o: 0.3 + 0.35 * clamp(d + 0.6, 0, 1.2) }); }
      const mid = to([0, 0, 0]);
      if (see > 0.01) {
        const far = to(corner(mine.m, A)), k = corner(mine.m, A), angle = Math.acos(clamp(dot(mine.p, k), -1, 1)), arc = range(13, (i) => { const h = (i * angle) / 12, u = Math.sin(angle - h) / Math.sin(angle), v = Math.sin(h) / Math.sin(angle); return to(mine.p.map((q, d) => q * u + k[d] * v), 0.5); }), m = arc[6];
        L.push({ k: "tocorner", t: "line", x: mid[0], y: mid[1], x2: far[0], y2: far[1], tone: TINT[mine.m], c: "is-cur", w: 2.6, o: see }, { k: "tox", t: "line", x: mid[0], y: mid[1], x2: mine.q[0], y2: mine.q[1], c: "is-c0", w: 2.6, o: see }, { k: "arc", t: "path", d: path(arc), c: "is-strong", o: see });
        const dx = m[0] - mid[0], dy = m[1] - mid[1], l = Math.hypot(dx, dy) || 1, a = [mine.q[0] - mid[0], mine.q[1] - mid[1]], b = [far[0] - mid[0], far[1] - mid[1]], open = Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])), side = 15 * (1 - clamp(open / 0.55, 0, 1)), out = [mine.q[0] - far[0], mine.q[1] - far[1]], lo = Math.hypot(...out) || 1;
        text("deg", m[0] + (13 * dx + side * dy) / l, m[1] + (13 * dy - side * dx) / l, `${Math.round((180 * angle) / Math.PI)}°`, { a: "middle", c: "is-num is-strong is-over", f: small ? 12.5 : 13.5, o: see });
        L.push({ k: "me", t: "dot", x: mine.q[0], y: mine.q[1], r: small ? 6 : 7, c: "is-c0 is-ring", o: see, g: 0.25 * see });
        text("mex", mine.q[0] + (17 * out[0]) / lo, mine.q[1] + (17 * out[1]) / lo, "x", { a: "middle", c: "is-code is-c0 is-over", f: small ? 15 : 17, o: see });
      }
      if (ask > 0.01) { const q = to(QUERY); L.push({ k: "q", t: "line", x: mid[0], y: mid[1], x2: q[0], y2: q[1], c: "is-c5", w: 3.2, head: 11, o: ask, g: 0.2 * ask }); const l = Math.hypot(q[0] - mid[0], q[1] - mid[1]) || 1; text("qn", q[0] + (14 * (q[0] - mid[0])) / l, q[1] + (14 * (q[1] - mid[1])) / l, "q", { a: "middle", c: "is-code is-c5 is-over", f: small ? 15 : 17, o: ask }); }
      L.push({ k: "mid", t: "dot", x: mid[0], y: mid[1], r: small ? 4 : 4.6, tone: "var(--fg)", c: "is-cur is-f", g: 0 });
      if (see < 0.99) text("midn", mid[0] + (small ? 8 : 0), mid[1] + (small ? 15 : 18), own > 0.5 ? "its own centroid" : "centroid", { a: "middle", c: "is-strong is-over", o: (1 - see) * (Math.abs(own - 0.5) * 2) });
      C.forEach((p, m) => {
        const front = (p[2] + 1) / 2, on = see > 0.5 && m === mine.m, dx = Math.cos(names[m]), dy = Math.sin(names[m]);
        L.push({ k: `k${m}`, t: "dot", x: p[0], y: p[1], r: (small ? 5 : 6) + 2.6 * front + (on ? 2 : 0), tone: TINT[m], c: "is-cur is-f", o: 0.45 + 0.55 * front, g: on ? 0.5 : 0.12 * front, z: 0.3 });
        text(`kn${m}`, p[0] + (small ? 22 : 26) * dx, p[1] + (small ? 17 : 20) * dy, signs(m), { a: "middle", c: "is-num is-strong is-over", f: small ? 12.5 : 13.5, o: 0.4 + 0.6 * front });
      });
      // The number of points for each corner. Its columns are high at first, and then they make room for the product.
      const low = see, step = PW / 8, base = PY + (small ? 266 : 344) - low * (small ? 194 : 266), tall = (small ? 0.75 : 1.04) * (1 - low) + Math.min(small ? 0.3 : 0.34, (small ? 36 : 40) / Math.max(...count)) * low;
      text("ch", PX, PY + 9, "points per corner", { c: "is-strong" });
      count.forEach((n, m) => {
        const cx = PX + (m + 0.5) * step, h = Math.max(0.5, tall * n), on = see > 0.5 && m === mine.m;
        L.push({ k: `s${m}`, t: "area", x: cx - 0.36 * step, y: base, w: 0.72 * step, h: 1.5, r: 0, c: "is-soft" }, { k: `b${m}`, t: "cell", x: cx, y: base - h / 2, w: 0.72 * step, h, r: Math.min(4, h / 2), tone: TINT[m], c: "is-cur is-f is-thin is-pick", o: on || see < 0.5 ? 1 : 0.7, g: on ? 0.2 : 0, say: `the corner ${signs(m).replace(/−/g, "minus ").replace(/\+/g, "plus ")}with ${plural(n, "point")}` });
        text(`bn${m}`, cx, base - h - 10, String(n), { a: "middle", c: "is-num", f: small ? 12.5 : 13.5, o: n ? 1 : 0.55 });
        text(`bs${m}`, cx, base + 14, signs(m), { a: "middle", c: `is-num ${on ? "is-strong" : ""}`, f: small ? 12.5 : 13.5 });
      });
      if (see > 0.01) product(L, text, A, mine);
      L.push({ k: "hold", t: "area", x: CX - U - 34, y: 4, w: 2 * U + 68, h: 2 * U + (small ? 60 : 84), r: 8, c: "is-soft is-grab is-across", o: 0.01, say: "The cube. The arrow keys turn it." });
      board.draw(L, true);
    }
    // The numbers of x and q along the edges of the cube, the exact product, and the estimate from the signs of x.
    function product(L, text, A, mine) {
      const { see, ask } = pose, y0 = PY + (small ? 109 : 124), gap = small ? 19 : 23, X = (i) => PX + (small ? 190 : 176) + i * (small ? 90 : 88), v = A.map((a) => dot(mine.p, a)), q = A.map((a) => dot(QUERY, a)), num = (x) => `${x < 0 ? "−" : ""}${fixed(Math.abs(x), 2)}`, mono = { a: "end", c: "is-num", f: small ? 12.5 : 14.5 };
      text("rx", PX, y0, "the numbers of x", { o: see }); text("rs", PX, y0 + gap, "its code", { o: see }); text("rq", PX, y0 + 2 * gap, "the numbers of q", { o: ask });
      v.forEach((x, i) => { text(`vx${i}`, X(i), y0, num(x), { ...mono, c: "is-num is-c0", o: see }); text(`vs${i}`, X(i), y0 + gap, x > 0 ? "+" : "−", { ...mono, c: "is-num is-strong", o: see }); text(`vq${i}`, X(i), y0 + 2 * gap, num(q[i]), { ...mono, c: "is-num is-c5", o: ask }); });
      if (ask <= 0.01) return;
      const zero = PX + PW / 2, unit = PW / 2 / 1.76, exact = dot(mine.p, QUERY), guess = estimate(mine.p, A), marks = now.spins.slice(0, -1).map((s) => estimate(mine.p, axes(s))).concat(pose.quiet ? [] : [guess]), mean = marks.length ? sum(marks) / marks.length : guess, y1 = y0 + 2 * gap + (small ? 26 : 31), row = small ? 34 : 39;
      const bar = (k, i, name, value, c, more) => { const y = y1 + i * row, w = Math.max(1, Math.abs(value) * unit); text(`${k}n`, PX, y, name, { o: ask }); text(`${k}v`, PX + PW, y, num(value), { ...mono, c: "is-num is-strong", o: ask }); L.push({ k: `${k}t`, t: "area", x: PX, y: y + 10, w: PW, h: 10, r: 4, c: "is-soft", o: ask }, { k: `${k}b`, t: "cell", x: zero + (Math.sign(value) * w) / 2, y: y + 15, w, h: 10, r: 2, c, o: ask, ...more }); };
      bar("ex", 0, "exact product of x and q", exact, "is-c2 is-f is-thin", { g: 0.1 * ask });
      bar("es", 1, "estimate from the code", guess, "is-c2 is-thin");
      const y = y1 + 2 * row, n = marks.length, more = n > 1;
      if (more) { text("mn", PX, y, `estimates for ${n} positions, on average`, { o: ask }); text("mv", PX + PW, y, num(mean), { ...mono, c: "is-num is-strong", o: ask }); L.push({ k: "mt", t: "area", x: PX, y: y + 10, w: PW, h: 12, r: 4, c: "is-soft", o: ask }); }
      if (more) marks.slice(-60).forEach((e, i) => L.push({ k: `m${Math.max(0, n - 60) + i}`, t: "line", x: zero + e * unit, y: y + 10, x2: zero + e * unit, y2: y + 22, c: "is-c2", w: 1.6, o: 0.75 * ask }));
      // The zero and the exact product, next to each bar. They don't go through the words.
      for (const [q, a, b] of [[0, y1 + 8, y1 + 22], [1, y1 + row + 8, y1 + row + 22], ...(more ? [[2, y + 8, y + 25]] : [])]) L.push({ k: `zero${q}`, t: "line", x: zero, y: a, x2: zero, y2: b, c: "is-axis", o: ask }, { k: `goal${q}`, t: "line", x: zero + exact * unit, y: a, x2: zero + exact * unit, y2: b, c: "is-c2", w: 2, o: ask });
      for (const v_ of [-1, 0, 1]) text(`ax${v_}`, zero + v_ * unit, y + (more ? 34 : 4), num(v_).replace(".00", ""), { a: "middle", c: "is-tick", o: ask });
    }

    // The second view: how many of the ten nearest vectors are among the best K codes.
    function chartOf(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), move = instant ? {} : { time: 0.5, ease: "io" }, X0 = small ? 34 : 40, CW = small ? 380 : 440, Y0 = 26, CH = small ? 240 : 306, BASE = Y0 + CH, K = KS[best_], nx = X0 + (CW * Math.log(K / 9)) / Math.log(1100 / 9), X = (k) => X0 + (CW * Math.log(k / 9)) / Math.log(1100 / 9), Y = (v) => BASE - (CH * v) / 1.04;
      text("fy", 2, 9, "how many of the ten nearest vectors we find", { c: "is-strong" });
      for (const v of [0, 5, 10]) { if (v) L.push({ k: `fg${v}`, t: "line", x: X0, y: Y(v / 10), x2: X0 + CW, y2: Y(v / 10), c: "is-grid is-hair" }); text(`ft${v}`, X0 - 8, Y(v / 10), String(v), { a: "end", c: "is-tick" }); }
      L.push({ k: "fb", t: "line", x: X0, y: BASE, x2: X0 + CW, y2: BASE, c: "is-axis" });
      for (const k of [10, 30, 100, 300, 1000]) if (Math.abs(X(k) - nx) > 44) text(`fx${k}`, X(k), BASE + 16, comma(k), { a: "middle", c: "is-tick" });
      text("fn", X0 + CW, BASE + 38, "vectors with the best codes", { a: "end", c: "is-strong" });
      CODES.forEach((q) => { const pts = q.v.map((v, i) => [X(KS[i]), Y(v)]); L.push(...curve(`f${q.id}`, pts, `${q.c} is-bold`, { g: 0.05 })); });
      L.push({ k: "fc", t: "line", x: nx, y: Y0 - 4, x2: nx, y2: BASE, c: "is-cur", w: 2, g: 0.2, ...move }, { k: "fk", t: "cell", x: clamp(nx, X0 + 20, X0 + CW - 18), y: BASE + 16, w: small ? 46 : 54, h: small ? 21 : 22, r: 11, c: "is-f is-cur is-grab", s: comma(K), f: small ? 12.5 : 13, z: 1, g: 0.3, say: `the best ${comma(K)} codes`, ...move });
      CODES.forEach((q, i) => {
        const v = 10 * q.v[best_], y = small ? 332 + 66 * i : 34 + 92 * i, x = small ? 6 : 536, w = small ? 418 : 318, cw = (w - (small ? 44 : 48)) / 10, c = q.c.split(" ")[0];
        L.push({ k: `fd${q.id}`, t: "dot", x: nx, y: Y(v / 10), r: 6.5, c: `${c} is-f`, g: 0.4, z: 0.5, ...move }, { k: `fl${q.id}`, t: "line", x, y, x2: x + 28, y2: y, c: q.c, w: 2.6 });
        text(`fq${q.id}`, x + 37, y, q.name, { c: `is-strong ${c}`, f: small ? 12.5 : 14 });
        for (let j = 0; j < 10; j++) { const u = clamp(v - j, 0, 1), cx = x + (j + 0.5) * cw; L.push({ k: `fs${q.id}${j}`, t: "cell", x: cx, y: y + (small ? 24 : 28), w: cw - 4, h: small ? 17 : 20, r: 4, c: "is-slot" }); if (u > 0.005) L.push({ k: `fv${q.id}${j}`, t: "cell", x: cx - ((1 - u) * (cw - 4)) / 2, y: y + (small ? 24 : 28), w: Math.max(1.5, u * (cw - 4)), h: small ? 17 : 20, r: u < 0.3 ? 1.5 : 4, c: `${c} is-f is-thin`, o: q.c.includes("dash") ? 0.62 : 1 }); }
        text(`fw${q.id}`, x + w, y + (small ? 24 : 28), fixed(v, 1), { a: "end", c: "is-num is-strong", f: small ? 14 : 16 });
      });
      board.draw(L, instant);
    }

    // What the figure says about the state that it goes to.
    function tell() {
      if (!T) return;
      const find = view === "find";
      T.own.el.hidden = find; T.turn.hidden = find; T.k.el.hidden = !find;
    }
    // The corners that a group uses, the angle between x and its corner, and the error of the estimate.
    function measure(f) {
      const s = f.spins[f.spins.length - 1], A = axes(typeof s === "number" ? SPINS[s] : s), p = at0(me, f.own), used = [0, 1, 2].map((g) => new Set(range(EACH, (i) => code(at0(g * EACH + i, f.own), A))).size);
      return { least: Math.min(...used), most: Math.max(...used), angle: Math.round((180 * Math.acos(clamp(dot(p, corner(code(p, A), A)), -1, 1))) / Math.PI), off: Math.abs(dot(p, QUERY) - estimate(p, A)) };
    }
    function say(f0) {
      if (view !== "find") return words(full(f0), measure(full(f0)));
      const i = f0.find ?? best_;
      return i < 2 ? "The ten nearest vectors don't always have the best codes. With the **differences** from their centroids, we still find more than half of them. With codes of the vectors themselves, it's far fewer."
        : i < 4 ? "Whether we store bits or product codes hardly matters, as long as they describe the **differences** from the nearest of 1,024 centroids."
        : i < 7 ? "If we calculate the exact distances for these vectors, we find nearly all of the nearest ones. With a single centroid, we'd miss **most of them**, since the codes of a group are almost the same."
        : "Among a thousand codes, hardly any of the nearest vectors is missing if we use the differences. The bits with a single centroid **still miss** more than a third of them.";
    }
    function words(f, S) {
      if (f.k === "one") return "There are three groups of vectors but **only one centroid**. A point shows the direction from this centroid to a vector, which turns every group into a narrow bundle.";
      if (!f.see && !f.own) return f.k === "corner" ? `The code of a vector is the **nearest corner** of the cube, for which three signs are enough. Since all ${EACH} points of a group share a corner here, their codes can't tell them apart.` : `Turning the cube doesn't help much. The ${EACH} points of a group ${S.most === 1 ? "still share one corner" : `now share ${S.least === S.most ? S.least : `${S.least} to ${S.most}`} corners`}, and most of them have the same code as many others.`;
      if (!f.see) return "Now every group has **a centroid of its own**. From there, the vectors lie in all directions, and all 8 corners are in use.";
      if (!f.ask) return "The code of x only tells us which corner is the nearest one. It says nothing about **the angle** between the two.";
      if (f.k === "more") return "The exact product is the same for every position of the cube. The estimate isn't: sometimes it's too large, and sometimes it's too small.";
      if (f.k === "end") return "**On average**, the estimate is right. With 128 numbers, the cube has 2¹²⁸ corners, and the typical error is only 6.6 % of the product of the two lengths.";
      return `For the **estimate** of the product, we only use the signs of x and a single number that's stored along with the code. ${f.spins.length > 7 ? "Averaged over many turns of the cube, its error is 0." : S.off < 0.1 ? "Here, it comes close to the exact product." : "Here, it's clearly off."}`;
    }
    function draw(f0, instant) {
      if (view === "find") {
        cancelAnimationFrame(raf); raf = 0;
        if (cloud.n) cloud.clear();
        if (f0.find != null) { best_ = f0.find; T.k.set(best_); }
        chartOf(f0, instant);
        show([["bits", "1 per number"], ["bytes per vector", 16], ["vectors", "1,000,000"]]);
        ui.setCaption(say(f0));
        return;
      }
      now = full(f0);
      const list = now.spins.map((s) => (typeof s === "number" ? SPINS[s] : s)), A = axes(list[list.length - 1]), look = turned || VIEWS_[now.k in VIEWS_ ? now.k : "q"];
      now.spins = list;
      const all = new Set(range(N, (i) => code(at0(i, now.own), A))).size, S = measure(now);
      glide({ yaw: look[0], pitch: look[1], own: now.own, see: now.see, ask: now.ask, turn: list[list.length - 1] }, instant || reduced.matches ? 0 : (now.time || 1.3) / (player ? player.speeds[player.speedIdx] : 1));
      if (T) T.own.set(now.own ? "own" : "one");
      show([["points", N], ["codes that they use", `${all} of 8`], ["angle between x and its corner", now.see ? `${S.angle}°` : "–"]]);
      ui.setCaption(words(now, S));
    }
    // One turn takes a few pictures, and the points change their colours on the way.
    function glide(goal, seconds) {
      cancelAnimationFrame(raf); raf = 0;
      if (!seconds || !pose) { pose = goal; paint(); return; }
      const from = pose, begin = performance.now(), n0 = from.names || around(from, from.turn), n1 = around(goal, goal.turn).map((a, i) => n0[i] + Math.atan2(Math.sin(a - n0[i]), Math.cos(a - n0[i]))), tick = (time) => {
        const u = clamp((time - begin) / (1000 * seconds), 0, 1), e = u * u * (3 - 2 * u), v = (k) => from[k] + (goal[k] - from[k]) * e;
        pose = u >= 1 ? goal : { yaw: v("yaw"), pitch: v("pitch"), own: v("own"), see: v("see"), ask: v("ask"), turn: between(from.turn, goal.turn, e), quiet: now.spins.length > 1, names: n0.map((a, i) => a + (n1[i] - a) * e) };
        paint();
        raf = u < 1 ? requestAnimationFrame(tick) : 0;
      };
      raf = requestAnimationFrame(tick);
    }
    const mine = (more) => { player.pause(); player.touched = true; draw({ ...now, k: "mine", time: null, ...more }, false); };
    const choose = (i) => { me = i; mine({ see: 1, ask: 1 }); };
    player = film(fig, scenes(), 700, draw, say);
    const ui2 = tools(ui);
    T = { own: ui2.toggle("Centroids", [["one", "one for all"], ["own", "one per group"]], "one", (v) => mine({ own: v === "own" ? 1 : 0, spins: now.spins.slice(-1) })), turn: ui2.button("Turn the cube", () => mine({ spins: [...(now.ask ? now.spins : []), spin(free)] })), k: ui2.slider("The best codes", { min: 0, max: KS.length - 1, value: 0, format: (i) => comma(KS[i]) }, (i) => { best_ = i; player.pause(); player.touched = true; draw({}, false); }) };
    tell();
    const along = stops(board, KS.length, (i) => (small ? 34 : 40) + ((small ? 380 : 440) * Math.log(KS[i] / 9)) / Math.log(1100 / 9), () => best_, (i) => { best_ = i; T.k.set(i); player.pause(); player.touched = true; draw({}, false); });
    board.drag((k, x, y, phase) => {
      if (view === "find") { along(x, y, phase); return; }
      if (phase === "start") { held = { x, y, yaw: pose.yaw, pitch: pose.pitch, far: 0 }; player.touched = true; player.pause(); if (raf) glide({ ...pose, own: now.own, see: now.see, ask: now.ask, turn: now.spins[now.spins.length - 1], quiet: false }, 0); return; }
      if (!held) return;
      if (phase === "end") { const { far } = held; held = null; if (far < 3) pickAt(x, y); return; }
      held.far = Math.max(held.far, Math.hypot(x - held.x, y - held.y));
      if (held.far < 3) return;
      turned = [held.yaw - (x - held.x) * -0.008, clamp(held.pitch + (y - held.y) * 0.007, -1.4, 1.4)];
      pose = { ...pose, yaw: turned[0], pitch: turned[1], names: null };
      paint();
    });
    // A finger that goes up or down scrolls the page. The browser takes it away then, and this isn't a click.
    board.svg.addEventListener("pointercancel", () => { if (held) held.far = 99; }, true);
    // A click chooses the nearest point on the front of the sphere, and a click on a column chooses one of its points.
    function pickAt(x, y) {
      const { yaw, pitch } = pose, c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      let win = -1, low = Infinity;
      for (let i = 0; i < N; i++) { const p = at0(i, now.own), Z = p[2] * c - p[0] * s, D = p[1] * sp + Z * cp; if (D < 0.15) continue; const k = (U * FAR) / (FAR - D), d = (CX + (p[0] * c + p[2] * s) * k - x) ** 2 + (CY - (p[1] * cp - Z * sp) * k - y) ** 2; if (d < low) { low = d; win = i; } }
      if (win >= 0) choose(win);
    }
    board.pick((k) => { const m = /^b(\d)$/.exec(k); if (!m) return; const A = axes(now.spins[now.spins.length - 1]), list = range(N).filter((i) => code(at0(i, now.own), A) === +m[1]); if (list.length) choose(list[(list.indexOf(me) + 1) % list.length]); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });
})();
