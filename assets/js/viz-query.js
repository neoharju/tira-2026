/* Figures for Part V, chapter 36: three ways to run a query plan, the size of a
   vector, selection vectors, the filter with SIMD, the memory of an Arrow column,
   an addition with nulls, the group numbers of a Swiss table, perfect hashing, a
   hash join in batches, a radix join, and morsels.
   The small examples run the steps of the chapter's C++ code. The times are the
   measurements of our laptop. Where a figure uses a model, its caption says so. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, CodePanel, frame, h, reduced } = V;
  const { Board, Points, tools, rng, facts, onView, comma, plural, range } = V.kit;

  /* ======================================= the same plan in three engines */
  register("exec-models", (fig) => {
    const N = 24, V4 = 4, W = 720, H = 456, CX = [122, 362, 602], LEVEL = [352, 296, 232, 168, 104], OPS = ["", "scan", "filter: day", "filter: quantity", "SUM"];
    const ui = frame(fig, { title: "Three ways to run the same query plan" });
    const board = new Board(ui, W, H, { min: 640 });
    const rand = rng(2005);
    // Half of the rows pass the first filter, and half of those pass the second one.
    const first = [], second = [];
    for (let b = 0; b < N; b += V4) { const a = V.kit.shuffle(range(V4), rand).slice(0, 2); range(V4).forEach((i) => { first.push(a.includes(i)); second.push(a[0] === i); }); }
    const last = (i) => (first[i] ? (second[i] ? 4 : 3) : 2);   // the last operator that sees row i

    /* Each plan is a list of events [tick, rows, level, place]. The place is "tower", "memory" or "cache". */
    const plans = [[], [], []], end = [0, 0, 0];
    { let t = 1; for (let i = 0; i < N; i++) for (let l = 1; l <= last(i); l++) { plans[0].push([t, [i], l, "tower"]); t += 2; } end[0] = t; }
    { let t = 1; for (let l = 1; l <= 4; l++) { const rows = range(N).filter((i) => last(i) >= l); plans[1].push([t, rows, l, "tower"]); t += 6; if (l < 4) { plans[1].push([t, range(N).filter((i) => last(i) >= l + 1), l, "memory"]); t += 4; } } end[1] = t; }
    { let t = 1; for (let b = 0; b < N; b += V4) for (let l = 1; l <= 4; l++) { plans[2].push([t, range(V4, (j) => b + j).filter((i) => last(i) >= l), l, "tower"]); t += 1; } end[2] = t; }
    const CALLS = [64.4e6, 4, 8192], MS = [99, 9, 5.5], NAME = ["one row at a time", "one column at a time", "one vector at a time"];
    const FRAMES = range(end[0] + 2);

    function draw(t, _, instant) {
      const list = [], done = end.map((e) => Math.min(1, Math.max(0, (t - 1) / (e - 1))));
      [0, 1, 2].forEach((p) => {
        const cx = CX[p], tx = cx - 54, now = plans[p].filter((e) => e[0] <= t), at = now[now.length - 1], running = done[p] < 1;
        list.push({ k: `n${p}`, t: "text", x: cx, y: 18, s: NAME[p], c: "is-strong", f: 14 });
        list.push({ k: `bg${p}`, t: "area", x: cx - 114, y: 36, w: 228, h: 338, r: 14, c: "is-soft" });
        for (let l = 1; l < 5; l++) if (l > 1) { const on = running && at && at[3] === "tower" && at[2] === l && p !== 1; list.push({ k: `e${p}-${l}`, t: "line", x: tx, y: LEVEL[l - 1] - 21, x2: tx, y2: LEVEL[l] + 21, c: on ? "is-cur is-bold is-on" : "" }); }
        for (let l = 1; l < 5; l++) { const on = running && at && at[2] === l && at[3] === "tower"; list.push({ k: `o${p}-${l}`, t: "cell", x: tx, y: LEVEL[l], w: 106, h: 40, r: 9, c: on ? "is-cur is-on" : "", z: on ? 0.5 : 0.15 }, { k: `ot${p}-${l}`, t: "text", x: tx, y: LEVEL[l] - 9, s: OPS[l], c: on ? "is-cur" : "", f: 11.5 }); }
        if (p === 1) { const on = running && at && at[3] === "memory"; list.push({ k: "mem", t: "area", x: cx + 6, y: 88, w: 102, h: 230, r: 12, c: on ? "is-bad" : "is-line" }, { k: "memt", t: "text", x: cx + 57, y: 106, s: "memory", c: on ? "is-bad is-strong" : "" }); }
        if (p === 2) list.push({ k: "cache", t: "area", x: cx + 26, y: 178, w: 62, h: 46, r: 9, c: running && at ? "is-ok" : "is-line" }, { k: "cachet", t: "text", x: cx + 57, y: 201, s: "cache", c: running && at ? "is-ok is-strong" : "" });
        if (p === 2 && running && at) list.push({ k: "touch", t: "line", x: tx + 54, y: LEVEL[at[2]], x2: cx + 26, y2: 201, q: [cx + 14, LEVEL[at[2]]], c: "is-ok is-bold" });
        if (p === 0 && running && at) list.push({ k: "call", t: "text", x: cx + 14, y: LEVEL[at[2]], s: at[2] === 1 ? "next()" : at[2] === 4 ? "eval()" : "next(), eval()", c: "is-code is-cur", a: "start", f: 11 });
        // Where is each row?
        const where = new Array(N).fill(null);
        for (const [, rows, l, place] of now) rows.forEach((i) => { where[i] = [l, place]; });
        const live = at ? new Set(at[1]) : new Set();
        for (let i = 0; i < N; i++) {
          const w = where[i], home = [tx + (i - (N - 1) / 2) * 4.2, LEVEL[0]];
          let x = home[0], y = home[1], c = "is-c5 is-f", o = 1, big = false;
          if (w && live.has(i) && running) { x = w[1] === "memory" ? home[0] - tx + cx + 57 : home[0]; y = w[1] === "memory" ? [0, 142, 204, 266][w[0]] : LEVEL[w[0]] + 8; big = p === 0; c = "is-c0 is-f"; }
          else if (w) { if (w[0] === 4) c = "is-ok is-f"; else { c = "is-c7 is-f"; o = 0.35; } }
          list.push({ k: `r${p}-${i}`, t: "cell", x, y, w: big ? 9 : 3.3, h: big ? 15 : 13, r: big ? 3 : 1.2, c, o, g: big ? 1 : 0.15, z: live.has(i) && running ? 0.6 : 0.1, delay: 0 });
        }
        list.push({ k: `tb${p}`, t: "text", x: cx + 10, y: LEVEL[0], s: "the table", c: "is-tick", a: "start" });
        // The numbers of the real run: 4 million rows, vectors of 2048 rows.
        const d = done[p], calls = p === 0 ? (d < 1 ? `${(64.4 * d).toFixed(1)} million` : "64.4 million") : comma(Math.max(d > 0 ? 1 : 0, Math.round(CALLS[p] * d)));
        [["calls", calls, p === 0 ? "is-bad" : "is-ok"], ["written to memory", p === 1 ? `${Math.round(18 * d)} MB` : "0 MB", p === 1 ? "is-bad" : "is-ok"]].forEach(([a, b, c], j) => {
          list.push({ k: `f${p}-${j}`, t: "text", x: cx - 104, y: 388 + j * 17, s: a, a: "start", c: "", f: 11 }, { k: `g${p}-${j}`, t: "text", x: cx + 106, y: 388 + j * 17, s: b, a: "end", c: `is-num ${d >= 1 ? c : ""}`, f: 12 });
        });
        const full = 210;
        list.push({ k: `b0${p}`, t: "area", x: cx - 104, y: 419, w: full, h: 7, r: 3.5, c: "is-soft" }, { k: `b${p}`, t: "area", x: cx - 104, y: 419, w: Math.max(1, (full * MS[p] * d) / 99), h: 7, r: 3.5, c: `bd-solid ${["is-c4", "is-c0", "is-ok"][p]}` });
        list.push({ k: `ms${p}`, t: "text", x: cx + 106, y: 437, s: `${(MS[p] * d).toFixed(p ? 1 : 0)} ms`, a: "end", c: `is-num ${d >= 1 ? ["is-c4", "is-c0", "is-ok"][p] : ""}`, f: 15 }, { k: `mt${p}`, t: "text", x: cx - 104, y: 437, s: "time", a: "start", c: "", f: 11 });
      });
      board.draw(list, instant);
      ui.setCaption(say(null, t));
    }
    function say(f, t) {
      return t === 0 ? "Three engines run the same query. Our table only has 24 rows, with 4 of them in a vector. The numbers at the bottom come from the real run with 4 million rows and vectors of 2048."
        : t < 8 ? "On the left, the rows climb through all operators **one by one**. In the middle, an operator handles the **whole column** first. On the right, a **vector** of 4 rows is already on its way to the sum."
        : t < end[2] ? "The engine in the middle writes all of its results to **memory**, where the next operator has to fetch them again. A vector is much smaller and never leaves the **cache**."
        : t < end[1] ? "The engine with vectors is finished, while the one in the middle is still loading its last results from memory."
        : t < end[0] ? "The engine on the left is still working. It makes the same comparisons as the others, but spends most of its time on the calls."
        : "All three engines agree on the result. The first one made 64 million calls, and the second one wrote 18 MB to memory. With vectors, we avoid both.";
    }
    const player = new Player(fig, { frames: FRAMES, interval: 170, say, apply: draw });
    player.playWhenVisible(900, 0.6);
  });

  /* =========================================== how large is a vector? */
  register("vector-size", (fig) => {
    const DATA = [[1, 16.81], [2, 8.79], [4, 6.74], [8, 4.33], [16, 2.82], [64, 1.9], [256, 1.77], [1024, 1.43], [2048, 1.39], [4096, 1.4], [16384, 1.87], [65536, 2.02], [262144, 2.08], [1048576, 1.84], [4194304, 2.14]];
    // A vector of n rows has four columns of 4 bytes and a selection vector of 2 bytes for each row.
    const ROW = 18, ZONE = [["L1", 32 * 1024], ["L2", 256 * 1024], ["L3", 16 * 1024 * 1024], ["memory", Infinity]];
    const W = 720, H = 372, X0 = 52, X1 = 704, Y0 = 316, Y1 = 34, MAXY = 18, TONE = ["is-ok", "is-c5", "is-c1", "is-c0"];
    const X = (e) => X0 + ((X1 - X0) * e) / 22, Y = (v) => Y0 - ((Y0 - Y1) * v) / MAXY;
    const ui = frame(fig, { title: "The time per row for different vector sizes" });
    const board = new Board(ui, W, H, { min: 540 });
    const show = facts(ui.stage);
    const P = DATA.map(([n, v]) => [Math.log2(n), v]);
    // A smooth curve through the points that never goes above or below them (Fritsch and Carlson).
    const D = P.slice(1).map(([x, y], i) => (y - P[i][1]) / (x - P[i][0])), M = P.map((_, i) => (i === 0 ? D[0] : i === P.length - 1 ? D[i - 1] : D[i - 1] * D[i] <= 0 ? 0 : (2 * D[i - 1] * D[i]) / (D[i - 1] + D[i])));
    const value = (e) => { let i = 0; while (i < P.length - 2 && e > P[i + 1][0]) i++; const [a, u] = P[i], [b, v] = P[i + 1], w = b - a, t = (e - a) / w, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * u + (t3 - 2 * t2 + t) * w * M[i] + (-2 * t3 + 3 * t2) * v + (t3 - t2) * w * M[i + 1]; };
    const curve = range(221, (i) => `${i ? "L" : "M"}${X(i / 10).toFixed(1)} ${Y(value(i / 10)).toFixed(1)}`).join("");
    const edges = ZONE.map(([, bytes]) => Math.min(22, Math.log2(bytes / ROW)));
    let e = 0, touched = false, timer = 0;
    const T = tools(ui);
    const slider = T.slider("Rows in a vector", { min: 0, max: 22, value: 0, format: (x) => comma(2 ** x) }, (x) => { stop(); e = x; draw(); });
    const stop = () => { touched = true; clearInterval(timer); };
    const size = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${Math.round(b / 1048576)} MB`);
    function draw(instant, roll) {
      const list = [], zone = edges.findIndex((z) => e <= z), v = value(e);
      ZONE.forEach(([name], i) => { const a = i ? edges[i - 1] : 0, on = i === zone; list.push({ k: `z${i}`, t: "area", x: X(a) + 1, y: Y1 - 10, w: X(edges[i]) - X(a) - 2, h: Y0 - Y1 + 10, r: 8, c: `is-soft ${TONE[i]}`, o: on ? 1 : 0.5 }, { k: `zt${i}`, t: "text", x: (X(a) + X(edges[i])) / 2, y: Y1 + 6, s: i === 3 ? "memory" : `fits in ${name}`, c: `${TONE[i]} ${on ? "is-strong" : ""}`, f: i === 1 || i === 3 ? 10 : 12 }); });
      [0, 5, 10, 15].forEach((t) => list.push({ k: `g${t}`, t: "line", x: X0, y: Y(t), x2: X1, y2: Y(t), c: t ? "is-hair is-dash" : "is-axis" }, { k: `gt${t}`, t: "text", x: X0 - 9, y: Y(t), s: t, a: "end", c: "is-tick" }));
      list.push({ k: "yt", t: "text", x: X0 - 40, y: 14, s: "ns per row", a: "start", c: "is-tick" }, { k: "xt", t: "text", x: (X0 + X1) / 2, y: H - 8, s: "rows in a vector", c: "is-tick" });
      [0, 4, 8, 11, 16, 20, 22].forEach((t) => list.push({ k: `x${t}`, t: "text", x: X(t), y: Y0 + 16, s: ["1", "16", "256", "2048", "65,536", "1 M", "4 M"][[0, 4, 8, 11, 16, 20, 22].indexOf(t)], c: `is-tick ${t === 11 ? "is-ok" : ""}` }));
      list.push({ k: "fill", t: "path", d: `${curve}L${X1} ${Y0}L${X0} ${Y0}Z`, c: "is-fill is-c5" }, { k: "curve", t: "path", d: curve, c: "is-c5 is-bold", g: 0.4 });
      DATA.forEach(([n, y], i) => list.push({ k: `p${i}`, t: "dot", x: X(Math.log2(n)), y: Y(y), r: 3.4, c: "is-c5 is-f" }));
      const move = roll ? { time: roll, ease: "lin" } : {};
      list.push({ k: "gx", t: "line", x: X(e), y: Y0, x2: X(e), y2: Y(v) + 9, c: "is-cur", ...move }, { k: "ball", t: "dot", x: X(e), y: Y(v) - 9, r: 9, c: "is-c0 is-f", g: 1, z: 0.8, ...move });
      board.draw(list, instant);
      const n = 2 ** e;
      show([["rows", comma(n)], ["bytes of the vectors", size(n * ROW), TONE[zone] === "is-c0" ? "is-bad" : ""], ["calls for 4 million rows, 4 operators", comma((4 * 4194304) / n), n < 64 ? "is-bad" : "is-ok"], ["time per row", `${v.toFixed(2)} ns`, v < 1.6 ? "is-ok" : v > 2.4 ? "is-bad" : ""]]);
      ui.setCaption(n < 16 ? "With such small vectors, the engine does little more than one row at a time. The loops are too short, and most of the time is spent on the **calls**."
        : n < 1024 ? "Many rows now share a call. The calls become cheap compared with the actual work, and the curve flattens out."
        : n <= 4096 ? "This is the best size. The calls hardly matter any more, and all vectors of the query still fit into the L1 or L2 cache."
        : n < 1e6 ? "These vectors are too long for the L2 cache. By the time the next operator reads a result, it must be fetched from farther away."
        : "With vectors of this size, we're back at one column at a time: all of the results go through **memory**.");
    }
    board.svg.addEventListener("pointermove", (ev) => { const [x, y] = board.at(ev); if (y < Y1 - 12 || y > Y0 + 24 || x < X0 - 8 || x > X1 + 8) return; const next = Math.round(Math.min(22, Math.max(0, ((x - X0) / (X1 - X0)) * 22))); if (next !== e || !touched) { stop(); e = next; slider.set(e); draw(); } });
    draw(true);
    onView(fig, () => { if (reduced.matches) { e = 11; slider.set(e); draw(true); return; } timer = setInterval(() => { if (touched || e >= 11) { clearInterval(timer); return; } e++; slider.set(e); draw(false, 0.17); }, 170); }, 0.6);
  });

  /* ============================================= the selection vector */
  register("selection-vector", (fig) => {
    const N = 16, CW = 37, W = 720, H = 350, X0 = 104 + CW / 2, YI = 36, YC = [68, 104, 140, 176], YS = 238, COL = ["day", "quantity", "discount", "price"], RANGE = [[300, 1577], [1, 25], [0, 4]];
    const QUERY = `n = select_range(day, 300, 1578, sel);
n = refine_range(quantity, sel, n, 1, 26, sel);
n = refine_range(discount, sel, n, 0, 5, sel);
total += sum_product(price, quantity, sel, n);`;
    const LOOP = `std::size_t k = 0;
for (std::size_t i = 0; i < 16; ++i) {
    sel[k] = i;
    k += (day[i] >= 300) & (day[i] < 1578);
}`;
    const rand = rng(1577);
    let mode = "query", data, lists;
    const ui = frame(fig, { title: "Three filters and one list of row numbers", split: true });
    const board = new Board(ui, W, H, { min: 620 });
    const query = new CodePanel(ui.side, QUERY, "c++"), loop = new CodePanel(ui.side, LOOP, "c++");
    const X = (i) => X0 + i * CW, pass = (c, i) => data[c][i] >= RANGE[c][0] && data[c][i] <= RANGE[c][1];
    function make() {
      do {
        data = [range(N, () => Math.floor(rand() * 2556)), range(N, () => 1 + Math.floor(rand() * 50)), range(N, () => Math.floor(rand() * 11)), range(N, () => 1 + Math.floor(rand() * 99))];
        lists = [range(N)];
        for (let c = 0; c < 3; c++) lists.push(lists[c].filter((i) => pass(c, i)));
      } while (lists[1].length < 7 || lists[1].length > 10 || lists[2].length < 4 || lists[2].length > 6 || lists[3].length < 2 || lists[3].length > 3 || pass(0, 0) === pass(0, 1));
    }
    function frames() {
      if (mode === "loop") return range(N + 1, (i) => ({ loop: true, i: i - 1 }));
      const out = [{ step: 0 }];
      for (let c = 0; c < 3; c++) out.push({ step: c, read: true }, { step: c + 1 });
      return [...out, { step: 3, sum: true }];
    }
    function drawLoop(f, instant) {
      const list = [], sel = [];
      let k = 0;
      for (let i = 0; i <= f.i; i++) { sel[k] = i; if (pass(0, i)) k++; }
      base(list, (c, i) => (c > 0 ? ["is-slot", 0.35] : i > f.i ? ["", 1] : i === f.i ? [pass(0, i) ? "is-ok is-on is-thick" : "is-bad is-on is-thick", 1] : [pass(0, i) ? "is-ok" : "", pass(0, i) ? 1 : 0.35]));
      for (let i = 0; i < N; i++) { const at = sel.indexOf(i); if (at >= 0) list.push({ k: `s${i}`, t: "cell", x: X(at), y: YS, w: CW - 5, h: 30, s: i, c: `is-mono is-f ${at < k ? "is-c5" : "is-c7"}`, o: at < k ? 1 : 0.55, z: i === f.i ? 0.7 : 0.2 }); }
      if (f.i >= 0) list.push({ k: "i", t: "text", x: X(f.i), y: YI - 18, s: "i", c: "is-cur is-code", f: 13 });
      const kx = X(Math.min(k, N - 1)) + (k >= N ? CW : 0);
      list.push({ k: "ka", t: "line", x: kx, y: YS + 34, x2: kx, y2: YS + 20, c: "is-cur is-bold" }, { k: "k", t: "text", x: kx, y: YS + 46, s: `k = ${k}`, c: "is-cur is-code", f: 13 });
      board.draw(list, instant);
      loop.set(f.i < 0 ? [1] : [3, 4]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.loop) return f.i < 0 ? "This is the loop of the first filter. `k` is the next free place in the selection vector, which is still empty."
        : f.i === N - 1 ? "After the last row, `k` is the number of rows that have passed the filter. Whatever stands behind this place doesn't count."
        : f.i > 1 ? "All rows are treated alike: we always write the number, but only move `k` if the row passes. There's no branch that the CPU could guess wrong."
        : pass(0, f.i) ? `We write the number of row ${f.i} to place \`k\`. Since its day is in the range, \`k\` moves on, and the number **stays** in the list.`
        : `We write the number of row ${f.i} as well, although its day isn't in the range. \`k\` doesn't move, and the next row will **overwrite** this number.`;
      return f.sum ? "The **sum** only reads the price and the quantity of these rows. The query is finished, and we've never moved a single value of the four columns."
        : f.read ? ["The first filter reads the day of **every** row. The green ones are in the range.", "The second filter only reads the quantity of the rows **in the list**. The others are already out.", "The third filter does the same with the discount."][f.step]
        : ["This is a batch of 16 rows with four columns. The query contains three conditions, which we check one after another.", "The numbers of the green rows become the selection vector. The other rows stay in the table: nothing is copied or deleted.", "The list now becomes shorter, with only those rows that also pass the second filter.", "Only the rows that meet all three conditions are left in the list."][f.step];
    }
    function base(list, look) {
      list.push({ k: "li", t: "text", x: X0 - 30, y: YI, s: "row", a: "end", c: "is-tick" }, { k: "ls", t: "text", x: X0 - 30, y: YS, s: "selection", a: "end", c: "is-strong" }, { k: "lq", t: "text", x: X0 - 30, y: YS + 14, s: "vector", a: "end", c: "is-strong" });
      COL.forEach((name, c) => {
        list.push({ k: `l${c}`, t: "text", x: X0 - 30, y: YC[c], s: name, a: "end", c: "" });
        for (let i = 0; i < N; i++) { const [cls, o] = look(c, i); list.push({ k: `c${c}-${i}`, t: "cell", x: X(i), y: YC[c], w: CW - 4, h: 28, r: 5, s: data[c][i], f: c ? 12 : 10.5, c: `is-mono ${cls}`, o }); }
      });
      for (let i = 0; i < N; i++) list.push({ k: `n${i}`, t: "text", x: X(i), y: YI, s: i, c: "is-tick" }, { k: `slot${i}`, t: "cell", x: X(i), y: YS, w: CW - 4, h: 32, r: 6, c: "is-slot bd-flat" });
    }
    function draw(f, _, instant) {
      if (f.loop) { drawLoop(f, instant); return; }
      const list = [], alive = new Set(lists[f.step]);
      base(list, (c, i) => {
        if (f.sum && (c === 1 || c === 3) && alive.has(i)) return ["is-c0 is-f is-on", 1];
        if (f.read && c === f.step && alive.has(i)) return [pass(c, i) ? "is-ok is-on" : "is-bad", 1];
        return alive.has(i) ? [c < f.step ? "is-ok" : "", 1] : [f.read && c === f.step ? "is-slot" : "", 0.28];
      });
      if (f.read) lists[f.step].forEach((i, at) => { if (f.step) list.push({ k: `w${i}`, t: "line", x: X(at), y: YS - 17, x2: X(i), y2: YC[f.step] + 15, q: [X(i), YS - 34], c: pass(f.step, i) ? "is-ok" : "is-bad", o: 0.7 }); });
      for (let i = 0; i < N; i++) {
        const at = lists[f.step].indexOf(i), was = f.step ? lists[f.step - 1].includes(i) : true;
        if (f.step === 0) list.push({ k: `s${i}`, t: "cell", x: X(i), y: YI, w: 20, h: 16, r: 5, s: i, f: 10, c: "is-mono is-bare", o: 0 });
        else if (at >= 0) list.push({ k: `s${i}`, t: "cell", x: X(at), y: YS, w: CW - 5, h: 30, s: i, c: `is-mono is-f ${f.sum ? "is-c0" : "is-c5"}`, delay: instant || f.read || f.sum ? 0 : at * 0.05, z: 0.4 });
        else if (was && !f.read && !f.sum) list.push({ k: `s${i}`, t: "cell", x: X(i), y: YI, w: 20, h: 16, r: 5, s: i, f: 10, c: "is-mono is-c7", o: 0 });
      }
      const n = lists[f.step].length, sum = lists[3].reduce((a, i) => a + data[1][i] * data[3][i], 0);
      list.push({ k: "count", t: "text", x: X0 - CW / 2, y: YS + 38, s: f.step ? `${n} of 16 rows are left` : "still empty", a: "start", c: f.step ? "is-c5" : "" });
      if (f.sum) list.push({ k: "sum", t: "text", x: W / 2 + 40, y: YS + 82, s: `${lists[3].map((i) => `${data[3][i]} · ${data[1][i]}`).join("  +  ")}  =  ${comma(sum)}`, c: "is-num is-c0", f: 16 });
      else list.push({ k: "where", t: "text", x: W / 2 + 40, y: YS + 82, s: "WHERE day BETWEEN 300 AND 1577 AND quantity BETWEEN 1 AND 25 AND discount BETWEEN 0 AND 4", c: "is-code", f: 10.5 });
      board.draw(list, instant);
      query.set(f.sum ? [4] : f.read ? [f.step + 1] : f.step ? [f.step] : []);
      ui.setCaption(say(f));
    }
    make();
    const player = new Player(fig, { frames: frames(), interval: 1700, say, apply: draw });
    const swap = () => { query.el.hidden = mode !== "query"; loop.el.hidden = mode === "query"; player.interval = mode === "query" ? 1700 : 1150; };
    const T = tools(ui);
    T.toggle("Show", [["query", "The query"], ["loop", "Inside the first filter"]], mode, (m) => { mode = m; swap(); player.setFrames(frames()); player.play(); });
    T.button("New values", () => { make(); player.setFrames(frames()); player.play(); });
    swap();
    player.playWhenVisible();
  });

  /* ============================================== the filter with SIMD */
  register("select-simd", (fig) => {
    const N = 16, K0 = 2, OUT = 18, W = 720, H = 330, CW = 37, X0 = 110 + CW / 2, LO = 300, HI = 1577, MW = 33, M0 = 104 + MW / 2, YM = 262;
    const CODE = {
      512: `const __m512i x = _mm512_loadu_si512(col + i);
const __mmask16 pass = _mm512_cmplt_epu32_mask(_mm512_sub_epi32(x, vlo), width);
const __m512i kept = _mm512_maskz_compress_epi32(pass, rows);
_mm256_storeu_si256((__m256i*)(sel + k), _mm512_cvtepi32_epi16(kept));
k += std::popcount(unsigned{pass});`,
      2: `const __m256i x = _mm256_loadu_si256((const __m256i*)(col + i));
const unsigned pass = rows_in_range(x);  // 8 rows, 8 bits
const __m128i at = _mm_load_si128((const __m128i*)positions[pass]);
_mm_storeu_si128((__m128i*)(sel + k), _mm_add_epi16(at, _mm_set1_epi16(i)));
k += std::popcount(pass);`,
    };
    const rand = rng(512);
    let isa = "512", v, bit;
    const ui = frame(fig, { title: "A filter for 16 rows without a branch", split: true });
    const board = new Board(ui, W, H, { min: 620 });
    const panel = { 512: new CodePanel(ui.side, CODE[512], "c++"), 2: new CodePanel(ui.side, CODE[2], "c++") };
    const X = (i) => X0 + i * CW, S = (i) => M0 + i * MW;
    function make() { do { v = range(N, () => Math.floor(rand() * 2556)); bit = v.map((x) => x >= LO && x <= HI); } while ([0, 8].some((a) => { const n = bit.slice(a, a + 8).filter(Boolean).length; return n < 3 || n > 5; })); }
    function frames() {
      if (isa === "512") return [0, 1, 2, 3, 4, 5].map((at) => ({ at }));
      return [0, 1, 2, 3, 4].flatMap((at) => [{ at, r: 0 }]).concat([0, 1, 2, 3, 4].map((at) => ({ at, r: 1 })));
    }
    const label = (list, k, y, s, on) => list.push({ k, t: "text", x: X0 - 30, y, s, a: "end", c: on ? "is-strong" : "", o: on ? 1 : 0.45 });
    function draw(f, _, instant) {
      const list = [], wide = isa === "512", lanes = wide ? N : 8, a = wide ? 0 : 8 * f.r, inside = (i) => i >= a && i < a + lanes;
      const kept = range(lanes, (l) => a + l).filter((i) => bit[i]), before = wide ? 0 : bit.slice(0, a).filter(Boolean).length, k0 = K0 + before, k = f.at >= (wide ? 5 : 4) ? k0 + kept.length : k0;
      const y = wide ? [34, 78, 122, 170] : [34, 78, 126, 174];
      label(list, "l0", y[0], "x", true); label(list, "l1", y[1], "pass", f.at >= 1); label(list, "l2", y[2], wide ? "rows" : `positions[${range(8).reduce((m, l) => m | (bit[a + l] << l), 0)}]`, f.at >= 2); label(list, "l3", y[3], wide ? "kept" : `+ ${a}`, f.at >= 3); label(list, "l4", YM, "sel", true);
      list.push({ k: "reg", t: "area", x: X(a) - CW / 2 - 1, y: y[0] - 18, w: lanes * CW + 1, h: 36, r: 9, c: "is-cur is-line" });
      for (let i = 0; i < N; i++) {
        const on = inside(i);
        list.push({ k: `v${i}`, t: "cell", x: X(i), y: y[0], w: CW - 5, h: 28, r: 5, s: v[i], f: 10.5, c: `is-mono ${on && f.at >= 1 ? (bit[i] ? "is-ok" : "is-bad") : ""}`, o: on ? (f.at >= 1 && !bit[i] ? 0.55 : 1) : 0.4 });
        if (on && f.at >= 1) list.push({ k: `b${i}`, t: "cell", x: X(i), y: y[1], w: 24, h: 22, r: 11, s: bit[i] ? 1 : 0, c: `is-mono ${bit[i] ? "is-ok is-f" : "is-slot"}` });
      }
      if (wide) {
        if (f.at >= 2) range(N).forEach((i) => list.push({ k: `r${i}`, t: "cell", x: X(i), y: y[2], w: CW - 5, h: 28, r: 5, s: i, c: `is-mono ${bit[i] ? "is-c5" : ""}`, o: f.at >= 3 && !bit[i] ? 0.3 : 1 }));
        if (f.at >= 3) { kept.forEach((i, l) => { list.push({ k: `q${i}`, t: "cell", x: X(l), y: y[3], w: CW - 5, h: 28, r: 5, s: i, c: "is-mono is-c5 is-f", z: 0.6 }); if (f.at === 3) list.push({ k: `w${i}`, t: "line", x: X(i), y: y[2] + 15, x2: X(l), y2: y[3] - 15, q: [X(i), y[3] - 24], c: "is-c5", o: 0.6 }); }); range(N - kept.length).forEach((l) => list.push({ k: `z${l}`, t: "cell", x: X(kept.length + l), y: y[3], w: CW - 5, h: 28, r: 5, s: 0, c: "is-mono is-slot" })); }
      } else {
        const pos = kept.map((i) => i - a);
        if (f.at >= 2) range(8).forEach((l) => list.push({ k: `t${l}`, t: "cell", x: X(a + l), y: y[2], w: CW - 5, h: 28, r: 5, s: l < pos.length ? pos[l] : 0, c: `is-mono ${l < pos.length ? "is-c1" : "is-slot"}` }));
        if (f.at >= 3) range(8).forEach((l) => list.push({ k: `u${l}`, t: "cell", x: X(a + l), y: y[3], w: CW - 5, h: 28, r: 5, s: (l < pos.length ? pos[l] : 0) + a, c: `is-mono ${l < pos.length ? "is-c5 is-f" : "is-slot"}` }));
      }
      for (let i = 0; i < OUT; i++) list.push({ k: `m${i}`, t: "cell", x: S(i), y: YM, w: MW - 3, h: 30, r: 5, c: "is-slot bd-flat" });
      range(K0).forEach((i) => list.push({ k: `old${i}`, t: "cell", x: S(i), y: YM, w: MW - 4, h: 28, r: 5, s: "·", c: "is-mono is-c7" }));
      bit.slice(0, a).map((b, i) => (b ? i : -1)).filter((i) => i >= 0).forEach((i, l) => list.push({ k: `d${i}`, t: "cell", x: S(K0 + l), y: YM, w: MW - 4, h: 28, r: 5, s: i, c: "is-mono is-c5 is-f" }));
      if (f.at >= (wide ? 4 : 3)) range(lanes).forEach((l) => { const good = l < kept.length; if (k0 + l < OUT) list.push({ k: good ? `d${kept[l]}` : `rub${l}`, t: "cell", x: S(k0 + l), y: YM, w: MW - 4, h: 28, r: 5, s: good ? kept[l] : a, c: `is-mono ${good ? "is-c5 is-f" : "is-c7"}`, o: good ? 1 : 0.4, delay: instant ? 0 : l * 0.025, z: 0.4 }); });
      list.push({ k: "ka", t: "line", x: S(k) - MW / 2 + 1, y: YM + 38, x2: S(k) - MW / 2 + 1, y2: YM + 19, c: "is-cur is-bold" }, { k: "k", t: "text", x: S(k) - MW / 2 + 1, y: YM + 50, s: "k", c: "is-cur is-code", f: 13 });
      board.draw(list, instant);
      panel[isa].set(wide ? [[1], [2], [3], [3], [4], [5]][f.at] : [[1], [2], [3], [4], [5]][f.at]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (isa === "512") return [
        `The register contains the days of 16 rows, and we're looking for the ones from ${LO} to ${HI}. The two dots in \`sel\` are results of earlier rounds.`,
        "With the trick of the unsigned numbers, one subtraction and one comparison are enough for all 16 rows. The result is a mask of 16 bits.",
        "The register `rows` contains the numbers of these 16 rows. They are what we want to keep, rather than the days.",
        "`compress` moves the numbers whose bit is 1 to the front and fills the rest with zeros.",
        "A single store writes all 16 numbers. The zeros at the end do no harm.",
        "`k` then moves on by the number of 1 bits in the mask, and the next round overwrites the zeros.",
      ][f.at];
      if (f.r) return f.at < 4 ? "The second round does the same with the other 8 rows." : "After two rounds, the list is the same as with AVX-512. We've never moved a value of the column.";
      return [
        `AVX2 has no \`compress\`, and its registers only have room for 8 rows. We're looking for the days from ${LO} to ${HI}.`,
        "The comparison gives us 8 bits, one per row.",
        "These 8 bits are the index of a row in a table with 256 rows. It contains the **positions** of all bits that are 1, which were computed in advance.",
        `We add the number of the first row to all 8 positions and store the result. Only the first ${bit.slice(0, 8).filter(Boolean).length} of these numbers count.`,
        "`k` moves on by the number of 1 bits, and the next store begins right behind the last valid number.",
      ][f.at];
    }
    make();
    const player = new Player(fig, { frames: frames(), interval: 2100, say, apply: draw });
    const swap = () => { panel[512].el.hidden = isa !== "512"; panel[2].el.hidden = isa === "512"; };
    const T = tools(ui);
    T.toggle("Instructions", [["512", "AVX-512"], ["2", "AVX2"]], isa, (k) => { isa = k; swap(); player.setFrames(frames()); player.play(); });
    T.button("New values", () => { make(); player.setFrames(frames()); player.play(); });
    swap();
    player.playWhenVisible();
  });

  /* ========================================== an Arrow column in memory */
  register("arrow-column", (fig) => {
    const PEOPLE = [["Aino", "Helsinki", 23], ["Eetu", "Espoo", null], ["Väinö", "Helsinki", 31], ["Maija", "Tampere", 19], ["Olli", "Espoo", null], ["Sofia", "Helsinki", 27]];
    const JUNK = [0, 0x1f005ac4, 0, 0, 0x7fffffff, 0], CITIES = ["Helsinki", "Espoo", "Tampere"], W = 720, H = 332, MX = 306, TX = [10, 98, 190, 244], RY = (r) => 74 + r * 38, TONE = (r) => `is-c${[5, 0, 2, 1, 3, 6][r]}`;
    const bytes = (word) => { const out = []; for (const ch of word) out.push([ch, new TextEncoder().encode(ch).length]); return out; };
    const len = (word) => new TextEncoder().encode(word).length, hex = (n) => [0, 8, 16, 24].map((sh) => ((n >>> sh) & 255).toString(16).padStart(2, "0").toUpperCase());
    let col = "age";
    const ui = frame(fig, { title: "A small table and its columns in memory" });
    const board = new Board(ui, W, H, { min: 640 });
    const show = facts(ui.stage);
    function table(list, r) {
      ["name", "city", "age"].forEach((name, c) => list.push({ k: `h${c}`, t: "text", x: TX[c] + 10, y: 42, s: name, a: "start", c: name === col ? "is-cur is-strong" : "is-strong" }));
      list.push({ k: "colframe", t: "area", x: TX[["name", "city", "age"].indexOf(col)] + 1, y: 26, w: TX[["name", "city", "age"].indexOf(col) + 1] - TX[["name", "city", "age"].indexOf(col)] - 4, h: 272, r: 10, c: "is-cur" });
      PEOPLE.forEach((p, i) => {
        list.push({ k: `row${i}`, t: "area", x: TX[0], y: RY(i) - 16, w: TX[3] - TX[0], h: 32, r: 8, c: i === r ? `${TONE(i)}` : "is-line" });
        p.forEach((v, c) => list.push({ k: `t${i}-${c}`, t: "text", x: TX[c] + 10, y: RY(i), s: v == null ? "NULL" : v, a: "start", c: v == null ? "is-tick" : i === r ? "is-strong" : "", o: r < 0 || i === r ? 1 : 0.78, f: 13 }));
      });
    }
    const label = (list, k, y, s, right) => list.push({ k, t: "text", x: MX, y, s, a: "start", c: "is-strong is-over" }, { k: `${k}b`, t: "text", x: W - 6, y, s: right, a: "end", c: "is-tick is-over" });
    // A wire from the row r to the right, up or down to the height y, and then to x, where it ends at the height y2. Its corners are round.
    const wire = (list, k, r, trunk, y, x, y2) => { const R = Math.min(9, Math.abs(y - RY(r)) / 2), dy = Math.sign(y - RY(r)), up = Math.sign(y2 - y); list.push({ k, t: "path", d: `M${TX[3] + 2} ${RY(r)}H${trunk - R}Q${trunk} ${RY(r)} ${trunk} ${RY(r) + dy * R}V${y - dy * R}Q${trunk} ${y} ${trunk + R} ${y}H${x - R}Q${x} ${y} ${x} ${y + up * Math.min(R, Math.abs(y2 - y))}V${y2}`, c: `${TONE(r)} is-bold` }); };
    function draw(r, _, instant) {
      const list = [], hot = (i) => i === r, C = (i) => `${TONE(i)} ${hot(i) ? "is-f is-on" : ""}`, dim = (i) => (r < 0 || hot(i) ? 1 : 0.55);
      table(list, r);
      let total = 0;
      if (col === "age") {
        const byte = PEOPLE.reduce((m, p, i) => m | ((p[2] != null) << i), 0);
        if (r >= 0) wire(list, "w1", r, 274, 117, MX + 14 + r * 30, 107), wire(list, "w2", r, 288, 184 + Math.floor(r / 3) * 66 - 24, MX + (r % 3) * 138 + 61, 184 + Math.floor(r / 3) * 66 - 16);
        label(list, "a1", 44, "validity bitmap, bit 0 to bit 7", "1 byte");
        range(8).forEach((b) => list.push({ k: `bit${b}`, t: "cell", x: MX + 14 + b * 30, y: 76, w: 26, h: 26, r: 13, s: b < 6 && PEOPLE[b][2] != null ? 1 : 0, c: `is-mono ${b < 6 ? C(b) : "is-slot"}`, o: b < 6 ? dim(b) : 0.6, sub: b }));
        list.push({ k: "bytev", t: "text", x: MX + 262, y: 76, s: `= 0x${byte.toString(16).toUpperCase()}`, a: "start", c: "is-code" });
        label(list, "a2", 145, "values, 4 bytes each", "24 bytes");
        PEOPLE.forEach((p, i) => {
          const row = Math.floor(i / 3), x = MX + (i % 3) * 138, y = 184 + row * 66, num = p[2] == null ? JUNK[i] : p[2];
          hex(num).forEach((s, j) => list.push({ k: `v${i}-${j}`, t: "cell", x: x + 15 + j * 31, y, w: 28, h: 28, r: 5, s, c: `is-mono ${C(i)}`, o: dim(i) * (p[2] == null ? 0.6 : 1) }));
          list.push({ k: `vn${i}`, t: "text", x: x + 61, y: y + 25, s: p[2] == null ? "anything" : num, c: hot(i) ? "is-strong" : "is-tick" });
        });
        total = 25;
      } else if (col === "name") {
        const off = [0]; PEOPLE.forEach((p) => off.push(off[off.length - 1] + len(p[0])));
        label(list, "n1", 44, "offsets, 4 bytes each", "28 bytes");
        off.forEach((o, i) => { const on = i === r || i === r + 1; list.push({ k: `o${i}`, t: "cell", x: MX + 27 + i * 58, y: 76, w: 52, h: 30, s: o, c: `is-mono ${r >= 0 && on ? `${TONE(r)} is-f is-on` : ""}`, o: r < 0 || on ? 1 : 0.5, sub: `[${i}]` }); });
        label(list, "n2", 158, "all the letters, one after another", `${off[6]} bytes`);
        const bw = 13.9, at = (b) => MX + 1 + b * bw;
        let b = 0;
        PEOPLE.forEach((p, i) => bytes(p[0]).forEach(([ch, n], j) => { list.push({ k: `c${i}-${j}`, t: "cell", x: at(b + n / 2), y: 200, w: n * bw - 1.6, h: 32, r: 4, s: ch, f: 13, c: `is-mono ${C(i)}`, o: dim(i) }); b += n; }));
        if (r >= 0) {
          list.push({ k: "cut", t: "area", x: at(off[r]) - 3, y: 178, w: (off[r + 1] - off[r]) * bw + 5, h: 44, r: 8, c: `${TONE(r)} is-line` });
          [r, r + 1].forEach((i, j) => list.push({ k: `ow${j}`, t: "line", x: MX + 27 + i * 58, y: 106, x2: at(off[i]) - 1, y2: 176, q: [at(off[i]), 130], c: `${TONE(r)} is-bold` }, { k: `on${j}`, t: "text", x: at(off[i]) - 1, y: 236, s: off[i], c: `${TONE(r)} is-code` }));
        }
        list.push({ k: "ntip", t: "text", x: MX, y: 276, s: r < 0 ? "no pointer, and no allocation for a name" : `${PEOPLE[r][0]}: from byte ${off[r]} to byte ${off[r + 1]}, so ${off[r + 1] - off[r]} bytes`, a: "start", c: r < 0 ? "is-tick" : `${TONE(r)} is-strong`, f: r < 0 ? 11 : 13 });
        total = 28 + off[6];
      } else {
        const codes = PEOPLE.map((p) => CITIES.indexOf(p[1])), off = [0]; CITIES.forEach((c) => off.push(off[off.length - 1] + len(c)));
        const used = r >= 0 ? codes[r] : -1, tone = ["is-c5", "is-c0", "is-c2"];
        label(list, "d1", 44, "codes, 1 byte each", "6 bytes");
        codes.forEach((c, i) => list.push({ k: `k${i}`, t: "cell", x: MX + 18 + i * 42, y: 76, w: 36, h: 30, s: c, c: `is-mono ${tone[c]} ${hot(i) ? "is-f is-on" : ""}`, o: dim(i), sub: `row ${i}` }));
        label(list, "d2", 158, "dictionary: every city only once", "20 letters and 4 offsets: 36 bytes");
        CITIES.forEach((name, c) => {
          const x = MX + [0, 152, 262][c], w = name.length * 16.4 + 8, on = c === used;
          [...name].forEach((ch, j) => list.push({ k: `l${c}-${j}`, t: "cell", x: x + 12 + j * 16.4, y: 200, w: 14.6, h: 30, r: 4, s: ch, f: 12, c: `is-mono ${tone[c]} ${on ? "is-f is-on" : ""}`, o: used < 0 || on ? 1 : 0.4 }));
          list.push({ k: `dn${c}`, t: "text", x: x + w / 2, y: 230, s: `code ${c}`, c: on ? `${tone[c]} is-strong` : "is-tick" });
          if (on) list.push({ k: "dw", t: "line", x: MX + 18 + r * 42, y: 92, x2: x + w / 2, y2: 183, q: [x + w / 2, 128], c: `${tone[c]} is-bold` });
        });
        list.push({ k: "dtip", t: "text", x: MX, y: 276, s: "with a million rows, a city costs 1 byte", a: "start", c: "is-tick", f: 11 });
        total = 42;
      }
      board.draw(list, instant);
      show([["this column", `${total} bytes`, "is-ok"], col === "age" ? ["the price of the nulls", "1 bit per row"] : ["as an array of std::string", "192 bytes", "is-bad"]]);
      ui.setCaption(say(r));
    }
    function say(r) {
      if (r < 0) return {
        age: "The column `age` is an array with one place per row. An additional bit per row tells us whether the number in this place counts. You can point at a row of the table.",
        name: "The column `name` consists of two arrays: one contains all of the letters, and the other the offsets at which the names begin. You can point at a row of the table.",
        city: "The column `city` only has three different values. A small code per row is therefore enough, together with a dictionary. You can point at a row of the table.",
      }[col];
      const p = PEOPLE[r];
      if (col === "name") return r < 2 ? "Two neighbouring offsets belong to every name: the first one tells us where the name begins, and the second one where it ends."
        : r === 2 ? "**Väinö** has 5 letters but takes up 7 bytes, since ä and ö require two bytes each in UTF-8. The offsets count bytes rather than letters."
        : "The other names are found in the same way. None of them requires a pointer or a block of memory of its own.";
      if (col === "city") return r === 0 ? `Row 0 contains the code ${CITIES.indexOf(p[1])}, which stands for ${p[1]} in the dictionary. To find everyone in this city, we merely have to compare small numbers.`
        : "The same city always has the same code, and its name is only stored once.";
      return p[2] != null ? (r === 0 ? `Bit 0 is 1, which means that the number counts. The 4 bytes \`${hex(p[2]).join(" ")}\` are ${p[2]}, with the lowest byte in front.` : "The other ages look the same: a 1 in the bitmap, and 4 bytes in the array. The number of the row tells us where to find both.")
        : `${p[0]} has no age, and the bit is **0**. The 4 bytes in the array can be anything. Here, they ${JUNK[r] === 0x7fffffff ? "happen to be the largest `int`" : "are left over from something else"}.`;
    }
    const player = new Player(fig, { frames: range(7, (i) => i - 1), interval: 2000, say, apply: draw });
    const pick = (ev) => { const [x, y] = board.at(ev), r = Math.floor((y - RY(0) + 19) / 38); if (x < TX[0] || x > TX[3] || r < 0 || r > 5) return; if (player.i !== r + 1) { player.touched = true; player.pause(); player.go(r + 1); } };
    board.svg.addEventListener("pointermove", pick); board.svg.addEventListener("click", pick);
    tools(ui).toggle("Column", [["age", "age"], ["name", "name"], ["city", "city"]], col, (k) => { col = k; player.go(player.i); draw(player.i - 1, 0, false); });
    player.playWhenVisible();
  });

  /* ================================================ an addition with nulls */
  register("null-add", (fig) => {
    const N = 8, W = 720, H = 372, CW = 74, X0 = 122 + CW / 2, YA = 28, YB = 98, YS = 176, YO = 218, YV = 252, YR = 294;
    const CODE = `const __m256i s = _mm256_add_epi32(a, b);
const unsigned valid = a_valid[i / 8] & b_valid[i / 8];
const __m256i sign = _mm256_and_si256(_mm256_xor_si256(a, s),
                                      _mm256_xor_si256(b, s));
const unsigned overflow = _mm256_movemask_ps(_mm256_castsi256_ps(sign));
bad |= overflow & valid;`;
    const A = [1200, -350, 2000000000, 77, 900000, 41, -8000, 640], B = [34, 950, 1500000000, -77, 100000, 1000, 250, 5], VA = [1, 1, 1, 0, 1, 1, 1, 1], VB = [1, 1, 0, 1, 1, 1, 1, 1];
    let real = false, last = true;
    const ui = frame(fig, { title: "Adding two columns with nulls", split: true });
    const board = new Board(ui, W, H, { min: 640 });
    const code = new CodePanel(ui.side, CODE, "c++");
    const X = (i) => X0 + i * CW;
    function draw(at, _, instant) {
      const a = [...A], b = [...B]; if (real) { a[5] = 2147483647; b[5] = 1; }
      const s = a.map((x, i) => (x + b[i]) | 0), over = a.map((x, i) => (((x ^ s[i]) & (b[i] ^ s[i])) < 0 ? 1 : 0)), valid = VA.map((x, i) => x & VB[i]), bad = over.map((o, i) => (last ? o & valid[i] : o)), any = bad.some(Boolean);
      const list = [], name = (k, y, t, on) => list.push({ k, t: "text", x: X0 - CW / 2 - 12, y, s: t, a: "end", c: on ? "is-strong" : "", o: on ? 1 : 0.4 });
      name("la", YA, "a", true); name("lav", YA + 28, "a_valid", true); name("lb", YB, "b", true); name("lbv", YB + 28, "b_valid", true); name("ls", YS, "a + b", at >= 1); name("lo", YO, "overflow", at >= 3); name("lv", YV, "valid", at >= 2); name("lr", YR, last ? "overflow & valid" : "overflow", at >= 4);
      const bits = (k, y, row, cls, o = 1) => row.forEach((v, i) => list.push({ k: `${k}${i}`, t: "cell", x: X(i), y, w: 24, h: 22, r: 11, s: v, c: `is-mono ${v ? cls : "is-slot"}`, o }));
      const nums = (k, y, row, cls) => row.forEach((v, i) => { const [c, o] = cls(i); list.push({ k: `${k}${i}`, t: "cell", x: X(i), y, w: CW - 6, h: 28, r: 6, s: v, f: String(v).length > 10 ? 10 : 10.5, c: `is-mono ${c}`, o }); });
      nums("a", YA, a, (i) => [VA[i] ? "is-c5" : "is-ghost", VA[i] ? 1 : 0.75]); bits("av", YA + 28, VA, "is-c5 is-f");
      nums("b", YB, b, (i) => [VB[i] ? "is-c1" : "is-ghost", VB[i] ? 1 : 0.75]); bits("bv", YB + 28, VB, "is-c1 is-f");
      if (at >= 1) nums("s", YS, s, (i) => [at >= 3 && over[i] ? "is-bad" : at >= 2 && !valid[i] ? "is-ghost" : "is-c0", at >= 2 && !valid[i] ? 0.6 : 1]);
      if (at === 1) range(N).forEach((i) => list.push({ k: `p${i}`, t: "line", x: X(i), y: YB + 42, x2: X(i), y2: YS - 16, c: "is-c0", o: 0.6 }));
      if (at >= 3) bits("o", YO, over, "is-bad is-f");
      if (at >= 2) bits("v", YV, valid, "is-ok is-f");
      if (at >= 4) bits("r", YR, bad, "is-bad is-f is-on");
      if (at >= 5) list.push({ k: "res", t: "cell", x: W / 2 + 30, y: YR + 48, w: 330, h: 32, r: 16, s: any ? "return false: a row with a value has an overflow" : "return true: every sum that counts is right", f: 12.5, c: any ? "is-bad is-on" : "is-ok is-on" });
      board.draw(list, instant);
      code.set([[], [1], [2], [3, 4, 5], [6], [6]][at]);
      ui.setCaption(say(null, at));
    }
    function say(f, at) {
      return [
        `Row 3 has no \`a\`, and row 2 has no \`b\`. The place of a null can contain any number, which happens to be very large in row 2.${real ? " Row 5 isn't null: here, we add 1 to the largest `int`." : ""}`,
        "We simply add **all** 8 rows. The sums in rows 2 and 3 are meaningless, but nobody will ever read them.",
        "The validity bitmap of the result is the AND of both bitmaps, a single byte for these 8 rows.",
        `There was an overflow if the sign of a sum differs from the signs of both inputs. We find one in row 2, although its sum is meaningless${real ? ", and another one in row 5" : ""}.`,
        last ? `One more AND is necessary, this time with the validity bits of the result. The overflow in row 2 **disappears**, since this row is null${real ? ", while the one in row 5 remains" : ""}.` : "Without this last AND, the overflow in row 2 counts, although the row is null.",
        !(real || !last) ? "No row with a value has an overflow, and all of the sums that count are right. We didn't need a single branch." : real ? "The sum of a real row is wrong. The function returns false, and the query stops with an error, just as SQL demands." : "The function returns false. A correct query now stops with an **error** because of a number that doesn't even exist.",
      ][at];
    }
    const player = new Player(fig, { frames: range(6), interval: 2300, say, apply: draw });
    const T = tools(ui), again = () => { player.setFrames(range(6), true); if (player.i < 5) player.play(); };
    T.toggle("An overflow", [["null", "only in a null row"], ["real", "also in a real row"]], "null", (k) => { real = k === "real"; again(); });
    T.toggle("The last AND", [["on", "with"], ["off", "without"]], "on", (k) => { last = k === "on"; again(); });
    player.playWhenVisible();
  });

  /* ========================================= group numbers, a vector at a time */
  register("group-ids", (fig) => {
    const W = 720, H = 424, CW = 37, SX = 96 + CW / 2, GY = [120, 194], YI = 266, KX = 212, KW = 52, BASE = 404;
    const rand = rng(28);
    const hash = (k) => { let x = Math.imul(k ^ 0x5bd1e995, 0x9e3779b1) >>> 0; x ^= x >>> 15; x = Math.imul(x, 0x85ebca6b) >>> 0; x ^= x >>> 13; return x >>> 0; };
    const h2 = (k) => hash(k) & 127, group = (k) => (hash(k) >>> 7) & 1, hx = (n) => n.toString(16).padStart(2, "0");
    // 26 store numbers, at most 13 for each group of slots.
    const universe = []; { const per = [0, 0]; while (universe.length < 26) { const k = 100 + Math.floor(rand() * 900); if (!universe.includes(k) && per[group(k)] < 13) { per[group(k)]++; universe.push(k); } } }
    let slots, ids, count, sum, frames;
    const ui = frame(fig, { title: "From keys to group numbers" });
    const board = new Board(ui, W, H, { min: 640 });
    const X = (i) => SX + i * CW, K = (j) => KX + j * KW;
    const state = () => ({ slots: slots.map((g) => [...g]), count: [...count], sum: [...sum] });
    const put = (k) => { const g = group(k), at = slots[g].indexOf(null), id = ids.length; ids.push(k); slots[g][at] = { k, id }; count.push(0); sum.push(0); return id; };
    function clear() { slots = [range(16, () => null), range(16, () => null)]; ids = []; count = []; sum = []; for (let i = 0; i < 6; i++) { const id = put(universe[i]); count[id] = 1 + Math.floor(rand() * 3); sum[id] = count[id] * (20 + Math.floor(rand() * 40)); } }
    function vector(fresh) {
      if (ids.length + (fresh ? 5 : 1) > universe.length) clear();
      const keys = [], news = universe.slice(ids.length, ids.length + (fresh ? 5 : 1));
      for (let j = 0; j < 8; j++) keys.push(fresh ? (j < 5 ? news[j] : ids[Math.floor(rand() * ids.length)]) : j === 2 ? news[0] : j === 6 ? news[0] : ids[Math.floor(rand() * ids.length)]);
      if (fresh) V.kit.shuffle(keys, rand);
      const price = keys.map(() => 10 + Math.floor(rand() * 90)), out = [];
      const seen = new Set(), first = (what) => !seen.has(what) && !!seen.add(what);
      frames = [{ ...state(), keys, price, out: [], at: "keys", cap: `The 8 keys of this vector are the numbers of stores. Our small table already knows ${ids.length} stores. It consists of two groups of 16 slots, of which at most 7/8 may be full.` }];
      frames.push({ ...state(), keys, price, out: [], at: "hash", cap: "We compute **all** of the hashes first. One bit of a hash selects the group, and 7 other bits form the control byte. We can now prefetch all of the control bytes that we'll need." });
      keys.forEach((k, j) => {
        const g = group(k), known = slots[g].findIndex((s) => s && s.k === k), same = slots[g].map((s, i) => (s && h2(s.k) === h2(k) ? i : -1)).filter((i) => i >= 0), full = slots[g].filter(Boolean).length;
        let id, slot = known;
        if (known >= 0) id = slots[g][known].id; else { slot = slots[g].indexOf(null); id = put(k); }
        out.push(id);
        const cap = known < 0 && first("new") ? `Key ${k}: no control byte in its group matches, and the group still has free slots. This store is therefore **new** and receives the next number, which is ${id}.`
          : known >= 0 && same.length > 1 && first("two") ? `Key ${k}: this time, ${same.length} slots have the same control byte, and we need to compare the keys themselves. The right slot gives us the number **${id}**.`
          : known >= 0 && same.length === 1 && first("known") ? `Key ${k}: a single instruction compares its control byte with all 16 of the group. Only one slot matches, and its store already has the number **${id}**.`
          : "The other keys follow in the same way. A store that we know has its number, and a new one receives the next.";
        frames.push({ ...state(), keys, price, out: [...out], at: "probe", j, g, slot, same, cap });
      });
      keys.forEach((_, j) => { count[out[j]] += 1; });
      frames.push({ ...state(), sum: [...sum], keys, price, out: [...out], at: "count", cap: "For `COUNT(*)`, a small loop goes over the group numbers and adds 1 to the counters of these groups. The keys and the hashes are no longer needed." });
      keys.forEach((_, j) => { sum[out[j]] += price[j]; });
      frames.push({ ...state(), keys, price, out: [...out], at: "sum", cap: "For `SUM(price)`, another small loop goes over the same group numbers. Even with ten more aggregates, we would look up every key only **once**." });
    }
    function draw(f, _, instant) {
      const list = [], hot = f.at === "probe" ? f.j : -1, probe = f.at === "probe";
      list.push({ k: "lk", t: "text", x: KX - 46, y: 24, s: "keys", a: "end", c: "is-strong" }, { k: "li", t: "text", x: KX - 46, y: YI, s: "group numbers", a: "end", c: "is-strong" });
      f.keys.forEach((k, j) => {
        const g = group(k), on = j === hot;
        list.push({ k: `k${j}`, t: "cell", x: K(j), y: 24, w: KW - 8, h: 28, s: k, f: 13, c: `is-mono ${on ? "is-cur is-f is-on" : f.at === "keys" ? "" : `is-c${g ? 0 : 5}`}`, z: on ? 0.7 : 0.2 });
        if (f.at !== "keys") list.push({ k: `h${j}`, t: "text", x: K(j), y: 50, s: `${g} · ${hx(h2(k))}`, c: on ? "is-cur is-code" : "is-code", f: 11 });
        if (f.at === "hash") list.push({ k: `a${j}`, t: "line", x: K(j), y: 60, x2: X(7.5) + (j - 3.5) * 14, y2: GY[g] - 14, q: [K(j), GY[g] - 40], c: `is-c${g ? 0 : 5}`, o: 0.7 });
        list.push({ k: `is${j}`, t: "cell", x: K(j), y: YI, w: KW - 8, h: 28, c: "is-slot bd-flat" });
      });
      if (f.at !== "keys") list.push({ k: "lh", t: "text", x: KX - 46, y: 50, s: "group · control byte", a: "end", c: "is-tick" });
      [0, 1].forEach((g) => {
        const on = probe && f.g === g;
        list.push({ k: `ga${g}`, t: "area", x: X(0) - CW / 2 - 3, y: GY[g] - 13, w: 16 * CW + 5, h: 60, r: 10, c: `is-c${g ? 0 : 5} ${on ? "" : "is-soft"}` }, { k: `gn${g}`, t: "text", x: X(0) - 30, y: GY[g] + 16, s: `group ${g}`, a: "end", c: `is-c${g ? 0 : 5} is-strong` });
        for (let i = 0; i < 16; i++) {
          const s = f.slots[g][i], hit = on && f.same.includes(i), take = on && f.slot === i;
          list.push({ k: `c${g}-${i}`, t: "cell", x: X(i), y: GY[g], w: CW - 5, h: 17, r: 4, s: s ? hx(h2(s.k)) : "–", f: 10.5, c: `is-mono ${take ? "is-ok is-f is-on" : hit ? "is-ok" : on ? "is-cur" : s ? "" : "is-slot"}` });
          list.push({ k: `s${g}-${i}`, t: "cell", x: X(i), y: GY[g] + 27, w: CW - 5, h: 28, r: 6, s: s ? s.k : "", f: 11, c: `is-mono ${take ? "is-ok is-on is-thick" : s ? `is-c${g ? 0 : 5}` : "is-slot"}` });
        }
      });
      if (probe) list.push({ k: "go", t: "line", x: K(f.j), y: 60, x2: X(f.slot), y2: GY[f.g] - 12, q: [K(f.j), GY[f.g] - 40], c: "is-cur is-bold is-on" }, { k: "back", t: "line", x: X(f.slot), y: GY[f.g] + 43, x2: K(f.j), y2: YI - 16, q: [X(f.slot), YI - 30], c: "is-ok is-bold is-on" });
      f.out.forEach((id, j) => list.push({ k: `i${j}`, t: "cell", x: K(j), y: YI, w: KW - 10, h: 26, s: id, f: 13, c: `is-mono is-ok is-f ${j === hot || f.at === "count" || f.at === "sum" ? "is-on" : ""}` }));
      // The two aggregates: a bar for each group.
      const side = (key, x0, data, max, name, cls, on) => {
        list.push({ k: `${key}t`, t: "text", x: x0, y: 306, s: name, a: "start", c: on ? `${cls} is-strong` : "is-strong", f: 13 }, { k: `${key}ax`, t: "line", x: x0, y: BASE, x2: x0 + 326, y2: BASE, c: "is-axis" });
        data.forEach((v, id) => { const hh = Math.max(2, (76 * v) / max), touched = on && f.out.includes(id); list.push({ k: `${key}${id}`, t: "cell", x: x0 + 8 + id * 12.2, y: BASE - hh / 2, w: 9.4, h: hh, r: 2.5, c: `${cls} ${touched ? "is-f is-on" : ""}`, g: touched ? 0.8 : 0.1 }); });
        if (data.length) list.push({ k: `${key}n`, t: "text", x: x0 + 8 + (data.length - 1) * 12.2, y: BASE + 11, s: data.length - 1, c: "is-tick" }, { k: `${key}z`, t: "text", x: x0 + 8, y: BASE + 11, s: 0, c: "is-tick" });
      };
      side("q", 22, f.count, Math.max(8, ...f.count), "COUNT(*)", "is-c1", f.at === "count");
      side("m", 372, f.sum, Math.max(300, ...f.sum), "SUM(price)", "is-c3", f.at === "sum");
      if (f.at === "sum") f.price.forEach((x, j) => list.push({ k: `pr${j}`, t: "text", x: K(j), y: YI + 24, s: `+${x}`, c: "is-c3 is-code" }));
      if (f.at === "count") f.price.forEach((_, j) => list.push({ k: `pr${j}`, t: "text", x: K(j), y: YI + 24, s: "+1", c: "is-c1 is-code" }));
      board.draw(list, instant);
      ui.setCaption(f.cap);
    }
    clear(); vector(false);
    const player = new Player(fig, { frames, interval: 1700, apply: draw });
    const T = tools(ui), next = (fresh) => { vector(fresh); player.setFrames(frames); player.play(); };
    T.button("Next vector", () => next(false));
    T.button("A vector with many new keys", () => next(true));
    player.playWhenVisible();
  });

  /* ================================================= perfect hashing */
  register("perfect-hash", (fig) => {
    const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], ROWS = 7, COLS = 10, MIN = 100, W = 720, H = 398, GX = 52, GY = 34, CW = 40, CH = 38, PX = 482, MY = 352, MW = 6.7, SLOTS = 100, MAX = 11;
    const rand = rng(700);
    let wrong = false, check = true, count, bad, row, status, timer = 0;
    const ui = frame(fig, { title: "One place for every possible group" });
    const board = new Board(ui, W, H, { min: 640 });
    const CX = (c) => GX + (c + 0.5) * CW, CY = (r) => GY + (r + 0.5) * CH, MXX = (id) => 25 + id * MW;
    const reset = () => { count = new Array(ROWS * COLS).fill(0); bad = []; row = null; status = "start"; };
    const deal = () => [Math.floor(rand() * 7), MIN + Math.floor(Math.min(9.99, (rand() + rand()) * 5))];
    function add(d, st) {
      const id = d * COLS + (st - MIN), outside = d >= ROWS;
      row = { d, st, id, outside };
      if (outside && check) { status = "refused"; return; }
      if (outside) { bad.push(id); status = "overwritten"; return; }
      count[id] = Math.min(MAX, count[id] + 1); status = "ok";
    }
    function draw(instant) {
      const list = [];
      DAYS.forEach((d, r) => list.push({ k: `d${r}`, t: "text", x: GX - 10, y: CY(r), s: d, a: "end", c: row && row.d === r ? "is-cur is-strong" : "" }));
      range(COLS).forEach((c) => list.push({ k: `s${c}`, t: "text", x: CX(c), y: GY - 12, s: MIN + c, c: row && row.st - MIN === c ? "is-cur is-code" : "is-tick" }));
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const id = r * COLS + c, v = count[id], on = row && row.id === id && status === "ok", hh = ((CH - 6) * v) / MAX;
        list.push({ k: `c${id}`, t: "cell", x: CX(c), y: CY(r), w: CW - 4, h: CH - 4, r: 6, c: `is-slot bd-flat ${on ? "is-cur is-thick" : ""}` });
        if (v) list.push({ k: `b${id}`, t: "cell", x: CX(c), y: CY(r) + (CH - 6) / 2 - hh / 2, w: CW - 6, h: hh, r: Math.min(5, hh / 2), v: Math.min(1, v / 10), c: on ? "is-on" : "", g: on ? 0.9 : 0.12 });
        list.push({ k: `i${id}`, t: "text", x: CX(c) - CW / 2 + 6, y: CY(r) - CH / 2 + 10, s: id, a: "start", c: "is-tick", f: 10.5, o: v > 9 ? 0 : 0.8 });
      }
      // The panel: statistics, formula and the current row.
      const T = (k, y, s, c, f, x = PX) => list.push({ k, t: "text", x, y, s, a: "start", c, f });
      list.push({ k: "p1", t: "area", x: PX - 12, y: 20, w: 248, h: 92, r: 11, c: wrong ? "is-bad" : "is-line" });
      T("ps0", 38, "statistics from the file", "is-strong", 12.5);
      T("ps1", 62, "weekday  min 0    max 6    → 7", "is-code", 11); T("ps2", 84, "store    min 100  max 109  → 10", "is-code", 11);
      if (wrong) T("ps3", 102, "but the file also has a row with weekday 9", "is-bad", 10.5);
      T("f0", 138, "id = (day − 0) · 10 + (store − 100)", "is-code", 10.8, PX - 12);
      if (row) {
        list.push({ k: "p2", t: "area", x: PX - 12, y: 158, w: 248, h: 92, r: 11, c: row.outside ? "is-bad" : "is-cur" });
        T("r1", 178, `day ${row.d}${row.d < 7 ? ` (${DAYS[row.d]})` : ""}, store ${row.st}`, "is-strong", 13);
        T("r2", 204, `id = ${row.d} · 10 + ${row.st - MIN} = ${row.id}`, `is-num ${row.outside ? "is-bad" : "is-cur"}`, 15);
        T("r3", 230, row.outside ? (check ? "day ≥ 7: outside → std::nullopt" : `count[${row.id}] += 1, past the end`) : `count[${row.id}] += 1`, `is-code ${row.outside ? "is-bad" : ""}`, 11);
      } else T("r1", 178, "no row yet", "is-tick", 11);
      // The same array in memory, and what comes after it.
      list.push({ k: "mt", t: "text", x: 25 - MW / 2, y: MY - 22, s: "count[0 … 69] in memory", a: "start", c: "is-strong", f: 11.5 }, { k: "mo", t: "text", x: MXX(SLOTS - 1) + MW / 2, y: MY - 22, s: "somebody else's memory", a: "end", c: bad.length ? "is-bad is-strong" : "is-tick", f: 11.5 });
      for (let id = 0; id < SLOTS; id++) { const own = id < 70, hit = bad.includes(id), on = row && row.id === id && status !== "refused"; list.push({ k: `m${id}`, t: "cell", x: MXX(id), y: MY, w: MW - 1.2, h: 22, r: 1.5, ...(own && count[id] ? { v: Math.min(1, count[id] / 10) } : {}), c: `is-thin ${hit ? "is-bad is-f is-on" : own ? (count[id] ? "" : "is-slot") : "is-c7"} ${on ? "is-on" : ""}`, o: own || hit ? 1 : 0.35 }); }
      if (row) list.push({ k: "mp", t: "line", x: MXX(row.id), y: MY + 30, x2: MXX(row.id), y2: MY + 15, c: `${row.outside ? "is-bad" : "is-cur"} is-bold` }, { k: "mq", t: "text", x: MXX(row.id), y: MY + 39, s: row.id, c: row.outside ? "is-bad is-code" : "is-cur is-code", f: 11 });
      board.draw(list, instant);
      ui.setCaption(status === "start" ? "With seven weekdays and ten stores, there can be at most 70 groups, and an array with 70 places is enough. You can add some rows."
        : status === "refused" ? "This row has weekday 9, although 6 is the largest one in the statistics. Since the function checks the whole batch **before** it writes anything, no counter has changed."
        : status === "overwritten" ? "**Without the check**, we've just changed memory outside of the array, and nobody has noticed. It could be another table or the address of a function. Whoever made the file has chosen the place."
        : "Two subtractions, a multiplication and an addition give us the position of a row in the array, which is the small number in its cell. We don't need a hash or a comparison of keys.");
    }
    const T = tools(ui), stop = () => { clearInterval(timer); timer = 0; };
    const one = () => { if (wrong && rand() < 0.5) add(9, MIN + Math.floor(rand() * 10)); else add(...deal()); };
    T.button("Add a row", () => { stop(); if (wrong) add(9, MIN + Math.floor(rand() * 10)); else one(); draw(); }, "is-primary");
    T.button("Run a batch", () => { stop(); if (wrong && check) { add(9, 105); draw(); return; } let n = 0; timer = setInterval(() => { if (++n > (reduced.matches ? 1 : 60)) { stop(); return; } if (reduced.matches) for (let i = 0; i < 59; i++) one(); one(); draw(); }, 110); });
    T.toggle("Statistics", [["ok", "right"], ["bad", "wrong"]], "ok", (k) => { stop(); wrong = k === "bad"; reset(); draw(); });
    T.toggle("Check", [["on", "on"], ["off", "off"]], "on", (k) => { stop(); check = k === "on"; bad = []; row = null; status = "start"; draw(); });
    reset(); draw(true);
    onView(fig, () => { if (reduced.matches) return; let n = 0; timer = setInterval(() => { if (++n > 26) { stop(); return; } one(); draw(); }, 170); }, 0.6);
  });

  /* ============================================== a hash join in batches */
  register("join-batches", (fig) => {
    /* PROVISIONAL: the time for each probe at each size of a batch (1, 2, 4 … 4096) is not measured yet, so
       CURVE is null and the figure gives the times of its model. After `figs36b join`, put 13 numbers here. */
    const CURVE = null, SIZES = range(13, (x) => 2 ** x), ALONE = 59, BATCHED = 26;
    const P = 8, W = 720, H = 430, X0 = 84, X1 = 706, YA = 52, YB = 250, LH = 17, HASH = 5, M1 = 60, M2 = 80, CMP = 5;
    let e = 3;
    const ui = frame(fig, { title: "The probes of a hash join, alone and in batches" });
    const board = new Board(ui, W, H, { min: 600 });
    const show = facts(ui.stage);
    /* A model of the core. A probe is a hash, a miss for the bucket, a miss for the row, and a compare.
       One at a time: after a wrong guess the core has followed the wrong path, so the next probe starts
       only when the compare is done. In batches: each stage works on all probes of the batch. */
    function alone() {
      const wrong = new Set([1, 4]), out = [];
      let start = 0;
      for (let i = 0; i < P; i++) { const a = start + HASH, b = a + M1, c = b + M2, d = c + CMP; out.push([["h", start, a], ["b", a, b], ["r", b, c], ["c", c, d]]); if (wrong.has(i)) { out[i].push(["x", d, d + 8]); start = d + 8; } else start += HASH; }
      return out;
    }
    function batched(B) {
      const out = [], breaks = [];
      let t = 0;
      if (B <= P) for (let s = 0; s < P; s += B) {
        const n = Math.min(B, P - s), read = [], fin = [];
        for (let j = 0; j < n; j++) read.push(Math.max(t + n * HASH + j * 3, t + (j + 1) * HASH + M1));
        for (let j = 1; j < n; j++) read[j] = Math.max(read[j], read[j - 1] + 3);
        for (let j = 0; j < n; j++) fin.push(Math.max(read[n - 1] + 3 + j * CMP, read[j] + M2));
        for (let j = 1; j < n; j++) fin[j] = Math.max(fin[j], fin[j - 1] + CMP);
        for (let j = 0; j < n; j++) out.push([["h", t + j * HASH, t + (j + 1) * HASH], ["b", t + (j + 1) * HASH, t + (j + 1) * HASH + M1], ["w", t + (j + 1) * HASH + M1, read[j]], ["r", read[j], read[j] + M2], ["w", read[j] + M2, fin[j]], ["c", fin[j], fin[j] + CMP]]);
        t = fin[n - 1] + CMP;
      } else {   // the first 8 probes of a long batch; the others are in the two gaps
        const gone = B >= 512, gap = 74, s2 = P * HASH + M1 + gap, s3 = s2 + (gone ? M1 : 0) + P * 3 + M2 + gap;
        breaks.push([P * HASH + M1 + 18, s2 - 10], [s3 - gap + 18, s3 - 10]);
        for (let j = 0; j < P; j++) {
          const a = (j + 1) * HASH, r0 = s2 + j * 3, r = r0 + (gone ? M1 : 0), f0 = s3 + j * CMP;
          out.push([["h", a - HASH, a], ["b", a, a + M1], ["w", a + M1, r0], ...(gone ? [["l", r0, r]] : []), ["r", r, r + M2], ["w", r + M2, f0], ["c", f0, f0 + CMP]]);
        }
        t = s3 + P * CMP + (gone ? 10 : 0);
      }
      return { out, breaks, end: t };
    }
    const TONE = { h: "is-c1 is-f", b: "is-c5 is-f", r: "is-c0 is-f", c: "is-ok is-f", x: "is-bad is-f", w: "is-slot", l: "is-c3 is-f" };
    function draw(instant) {
      const B = SIZES[e], list = [], up = alone(), low = batched(B), one = Math.max(...up.flat().map((q) => q[2])), end = Math.max(one, low.end), X = (t) => X0 + ((X1 - X0) * t) / end;
      // The model for a long batch: every stage has to wait only if the batch is shorter than a miss.
      const full = (B * (HASH + 3 + CMP) + Math.max(0, M1 - (B - 1) * HASH) + Math.max(0, M2 - (B - 1) * 3)) / B, gone = B >= 512;
      const ns = CURVE ? CURVE[e] : B <= P ? low.end / P : full, slow = CURVE ? CURVE[e] >= 35 : gone || ns >= 35;
      const says = CURVE || !gone ? `${Math.round(ns)} ns per probe` : "the first lines have left the cache";
      const chart = (key, y0, probes, name) => {
        list.push({ k: `${key}n`, t: "text", x: X0, y: y0 - 22, s: name, a: "start", c: "is-strong", f: 13.5 });
        list.push({ k: `${key}a`, t: "area", x: X0 - 4, y: y0 - 8, w: X1 - X0 + 8, h: P * LH + 14, r: 9, c: "is-soft" });
        probes.forEach((q, i) => {
          list.push({ k: `${key}l${i}`, t: "text", x: X0 - 12, y: y0 + (i + 0.5) * LH, s: `probe ${i}`, a: "end", c: "is-tick" });
          q.forEach(([kind, a, b], j) => { if (b > a) list.push({ k: `${key}${i}-${kind}${kind === "w" ? j : ""}`, t: "cell", x: (X(a) + X(b)) / 2, y: y0 + (i + 0.5) * LH, w: Math.max(1.5, X(b) - X(a) - 0.8), h: kind === "w" ? 3 : LH - 4, r: kind === "w" ? 1.5 : 3, c: TONE[kind], o: kind === "w" ? 0.8 : 1, g: kind === "w" ? 0 : 0.18, delay: instant ? 0 : 0.0012 * a }); });
        });
      };
      chart("u", YA, up, "one probe at a time");
      chart("d", YB, low.out, B === 1 ? "batches of 1" : B <= 8 ? `batches of ${B}` : `batches of ${comma(B)}: the first 8 probes of one batch`);
      low.breaks.forEach(([a, b], i) => list.push({ k: `br${i}`, t: "text", x: (X(a) + X(b)) / 2, y: YB + P * LH + 14, s: `${comma(B - P)} more`, c: "is-tick" }));
      [["h", "hash"], ["b", "miss: the bucket"], ["r", "miss: the row"], ["c", "compare"], ["x", "wrong guess"]].concat(low.out[0].some((q) => q[0] === "l") ? [["l", "loaded again"]] : []).forEach(([k, name], i) => list.push({ k: `lg${k}`, t: "cell", x: 34 + i * 116, y: H - 12, w: 11, h: 11, r: 3, c: TONE[k] }, { k: `lt${k}`, t: "text", x: 45 + i * 116, y: H - 12, s: name, a: "start", c: "", f: 11 }));
      list.push({ k: "vs1", t: "text", x: X1, y: YA - 22, s: `${CURVE ? ALONE : Math.round(one / P)} ns per probe`, a: "end", c: "is-num is-bad", f: 14 }, { k: "vs2", t: "text", x: X1, y: YB - 22, s: says, a: "end", c: `is-num ${slow ? "is-bad" : "is-ok"}`, f: 14 });
      board.draw(list, instant);
      show(CURVE ? [["measured, one at a time", `${ALONE} ns`, "is-bad"], [`measured, batches of ${comma(B)}`, `${Math.round(ns)} ns`, slow ? "is-bad" : "is-ok"], ["that is", `${(ALONE / ns).toFixed(1)} times faster`]]
        : [["measured in the chapter: one at a time", `${ALONE} ns`, "is-bad"], ["our best join in batches", `${BATCHED} ns`, "is-ok"]]);
      ui.setCaption(B === 1 ? `With only one probe in a batch, nothing happens in parallel. ${CURVE ? "The bars are a model, while the times on the right were measured." : "The bars and the times above them come from a model of the core."}`
        : B < 8 ? `The ${B} probes of a batch wait at the same time. Since the core has nothing else to do while the memory delivers their lines, a larger batch costs nothing.`
        : B === 8 ? "The 8 probes of a batch request their buckets at almost the same time, and the lines arrive one after another. No wrong guess can interrupt this. You can also make the batch larger."
        : B < 512 ? "The core works on the other probes while the first lines are on their way. When it returns to a probe, the line is already in the cache."
        : "This batch is **too large**. By the time the core returns to the first probe, its line has already left the cache and must be loaded a second time.");
    }
    tools(ui).slider("Probes in a batch", { min: 0, max: SIZES.length - 1, value: e, format: (x) => comma(SIZES[x]) }, (x) => { e = x; draw(); });
    draw(true);
    onView(fig, () => { if (!reduced.matches) { board.draw([], true); draw(); } }, 0.5);
  });

  /* ================================================== a radix join */
  register("radix-join", (fig) => {
    const PARTS = [1, 4, 16, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 65536];
    /* PROVISIONAL: the milliseconds [move both sides, join the pairs] for each number of partitions are not
       measured yet, so TIMES is null and the bars show two limits that follow from arithmetic. After
       `figs36b radix`, put 13 pairs here: then the bars and the captions show the measured times. */
    const TIMES = null, CACHE = 262144, PAGES = 1536;   // the L2 cache and the second TLB of one core of our laptop
    const bytes = (n) => (8388608 / n) * 32, size = (b) => (b >= 1048576 ? `${comma(Math.round(b / 1048576))} MB` : b >= 1024 ? `${comma(Math.round(b / 1024))} KB` : `${b} bytes`);
    const NB = 3072, NP = 9216, N = NB + NP, W = 720, H = 488, AB = [24, 34, 672, 62], AP = [24, 128, 672, 96], L2 = [250, 262, 220, 62], OUT = [24, 344, 672, 14], CY = 392, CH = 74;
    let sel = 8, second = 0;
    const ui = frame(fig, { title: "A radix join with two tables" });
    const board = new Board(ui, W, H, { min: 600 });
    const BOX = [0, 0, W, H], cloud = new Points(board, BOX, { palette: range(16, (d) => V.kit.ramp(d / 15)).concat("var(--vz-c7)"), size: 2.2, arc: 0.18 });
    const rand = rng(1999);
    const key = Float32Array.from({ length: N }, () => rand()), yy = Float32Array.from({ length: N }, () => rand()), match = Uint8Array.from({ length: N }, (_, i) => (i < NB || rand() < 0.75 ? 1 : 0)), home = Float32Array.from({ length: N }, () => rand());
    let parts, first, orderX, table;
    function layout() {
      const real = PARTS[sel];
      parts = Math.min(16, real);
      const part = (i) => Math.min(parts - 1, Math.floor(key[i] * parts)), size = [new Array(parts).fill(0), new Array(parts).fill(0)];
      for (let i = 0; i < N; i++) size[i < NB ? 0 : 1][part(i)]++;
      first = size.map((s) => { const f = [0]; s.forEach((n) => f.push(f[f.length - 1] + n)); return f; });
      const put = first.map((f) => f.slice());
      orderX = Float32Array.from({ length: N }, (_, i) => { const side = i < NB ? 0 : 1; return (put[side][part(i)]++ + 0.5) / (side ? NP : NB); });
      // The table of one partition against the 256 KB of an L2 cache: 32 bytes for each build row.
      const factor = bytes(real) / CACHE, w = Math.min(664, L2[2] * Math.max(0.35, Math.sqrt(factor) > 1 ? factor : Math.sqrt(factor))), hh = L2[3] * Math.min(1, Math.max(0.5, Math.sqrt(factor)));
      table = { factor, box: [W / 2 - w / 2, L2[1] + L2[3] / 2 - hh / 2, w, hh] };
    }
    const colour = (i) => (parts === 1 ? 5 : Math.floor((Math.min(parts - 1, Math.floor(key[i] * parts)) * 15) / Math.max(1, parts - 1)));
    /* The points of step `at`. In a step with a pair of partitions, the build rows and the probe rows
       first meet in the box of the cache (stop 0), and then the matches leave it (stop 1). */
    function points(at, stop, instant) {
      const x = new Float32Array(N), y = new Float32Array(N), c = new Uint8Array(N), size = new Float32Array(N).fill(1), delay = new Float32Array(N), p = at - 2;
      const place = (i, [bx, by, bw, bh], u, v) => { x[i] = (bx + bw * u) / W; y[i] = (by + bh * v) / H; };
      for (let i = 0; i < N; i++) {
        const side = i < NB ? AB : AP, q = Math.min(parts - 1, Math.floor(key[i] * parts));
        c[i] = colour(i);
        if (at === 0) { place(i, side, home[i], yy[i]); continue; }
        if (p < 0 || q > p) { place(i, side, orderX[i], yy[i]); delay[i] = at === 1 ? home[i] : 0; continue; }
        if (i < NB) { place(i, table.box, 0.02 + 0.96 * home[i], 0.06 + 0.88 * yy[i]); if (q < p) { size[i] = 0; } else delay[i] = 0; }
        else if (q === p && !stop) { place(i, table.box, 0.02 + 0.96 * home[i], 0.06 + 0.88 * yy[i]); size[i] = 0.8; delay[i] = 0.25 + 0.7 * home[i]; }
        else { place(i, match[i] ? OUT : table.box, match[i] ? orderX[i] : 0.02 + 0.96 * home[i], yy[i]); if (!match[i]) size[i] = 0; delay[i] = q === p ? 0.6 * home[i] : 0; }
      }
      cloud.set({ x, y, c, size, delay }, { time: at === 1 ? 1.9 : at === 0 ? 0.8 : stop ? 0.7 : 0.85, instant });
    }
    function draw(at, _, instant) {
      const over = table.factor > 1.01, list = [];
      clearTimeout(second);
      if (instant || at < 2 || reduced.matches) points(at, 1, instant);
      else { points(at, 0, false); second = setTimeout(() => points(at, 1, false), 900); }
      const side = (k, [bx, by, bw, bh], f, n, name) => {
        list.push({ k: `${k}n`, t: "text", x: bx, y: by - 13, s: name, a: "start", c: "is-strong" }, { k: `${k}a`, t: "area", x: bx - 5, y: by - 4, w: bw + 10, h: bh + 8, r: 7, c: "is-line" });
        if (at >= 1) for (let q = 1; q < parts; q++) list.push({ k: `${k}s${q}`, t: "line", x: bx + (bw * f[q]) / n, y: by - 4, x2: bx + (bw * f[q]) / n, y2: by + bh + 4, c: "is-hair" });
      };
      side("b", AB, first[0], NB, "build side"); side("p", AP, first[1], NP, "probe side");
      list.push({ k: "l2", t: "area", x: L2[0], y: L2[1], w: L2[2], h: L2[3], r: 9, c: "is-ok" }, { k: "l2t", t: "text", x: L2[0] + L2[2] / 2, y: L2[1] - 10, s: "L2 cache, 256 KB", c: "is-ok is-strong" });
      if (over) list.push({ k: "tab", t: "area", x: table.box[0] - 3, y: table.box[1] - 3, w: table.box[2] + 6, h: table.box[3] + 6, r: 9, c: "is-bad is-line is-dash" }, { k: "tabt", t: "text", x: W - 26, y: L2[1] - 10, s: `the table is ${table.factor >= 10 ? Math.round(table.factor) : table.factor.toFixed(0)} times as large`, a: "end", c: "is-bad is-strong" });
      list.push({ k: "o", t: "text", x: OUT[0], y: OUT[1] - 13, s: "matches", a: "start", c: "is-strong" }, { k: "oa", t: "area", x: OUT[0] - 5, y: OUT[1] - 2, w: OUT[2] + 10, h: OUT[3] + 4, r: 5, c: "is-line" });
      const bw = 672 / PARTS.length;
      if (!TIMES) {
        // How far each setting is from two limits, in powers of two. Above the line is too much.
        const y0 = CY + 37, U = 3.4;
        list.push({ k: "lim", t: "line", x: 24, y: y0, x2: 696, y2: y0, c: "is-axis" }, { k: "limt", t: "text", x: 26, y: CY - 14, s: "above the line: too much", a: "start", c: "is-tick" },
          { k: "lga", t: "cell", x: 262, y: CY - 14, w: 9, h: 9, r: 2, c: "is-c0 is-f bd-flat" }, { k: "lgat", t: "text", x: 272, y: CY - 14, s: "table of a pair ÷ L2 cache", a: "start", c: "is-tick" },
          { k: "lgb", t: "cell", x: 486, y: CY - 14, w: 9, h: 9, r: 2, c: "is-c5 is-f bd-flat" }, { k: "lgbt", t: "text", x: 496, y: CY - 14, s: "places to write ÷ TLB entries", a: "start", c: "is-tick" });
        PARTS.forEach((n, i) => {
          const bx = 24 + i * bw, on = i === sel;
          [[Math.log2(bytes(n) / CACHE), "is-c0", 0], [Math.log2(n / PAGES), "is-c5", 1]].forEach(([v, c, q]) => { const hh = Math.max(1.5, Math.abs(v) * U); list.push({ k: `l${q}${i}`, t: "area", x: bx + 7 + q * (bw / 2 - 5), y: v > 0 ? y0 - hh : y0, w: bw / 2 - 9, h: hh, r: 2, c: `bd-solid ${c}`, o: on ? 1 : v > 0 ? 0.55 : 0.3 }); });
          list.push({ k: `mn${i}`, t: "text", x: bx + bw / 2, y: CY + CH + 11, s: n < 1024 ? n : `${n / 1024}K`, c: on ? "is-cur is-code" : "is-tick" });
        });
      }
      // The measured times of all settings, as bars.
      const max = TIMES ? Math.max(...TIMES.map((m) => m[0] + m[1])) : 1;
      if (TIMES) TIMES.forEach(([a, b], i) => {
        const n = PARTS[i], bx = 24 + i * bw, on = i === sel, ha = (CH * a) / max, hb = (CH * b) / max;
        list.push({ k: `ma${i}`, t: "area", x: bx + 5, y: CY + CH - ha, w: bw - 10, h: ha, r: 2, c: "bd-solid is-c5", o: on ? 1 : 0.4 }, { k: `mb${i}`, t: "area", x: bx + 5, y: CY + CH - ha - hb - 1, w: bw - 10, h: hb, r: 2, c: "bd-solid is-c0", o: on ? 1 : 0.4 }, { k: `mn${i}`, t: "text", x: bx + bw / 2, y: CY + CH + 11, s: n < 1024 ? n : `${n / 1024}K`, c: on ? "is-cur is-code" : "is-tick" });
      });
      board.draw(list, instant);
      ui.setCaption(say(null, at));
    }
    function say(f, at) {
      const real = PARTS[sel], [move, join] = TIMES ? TIMES[sel] : [0, 0], over = table.factor > 1.01;
      if (at === 0) return `Both tables have 8 million rows. Their colour is the partition, which depends on the hash: rows with different colours can never match.${real > 16 ? ` We only draw 16 of the ${comma(real)} partitions.` : ""}`;
      if (at === 1) return real === 1 ? "With a single partition, there's nothing to move." : `One pass of a radix sort **partitions** both tables, and every colour is now in one piece. ${TIMES ? `This takes **${Math.round(move)} ms**.` : `The loop writes to **${comma(real)} places** in turn${real > 4096 ? `, although the core only remembers the addresses of ${comma(PAGES)} pages` : ""}.`}`;
      if (at < parts + 1) return over ? `We then **join** the partitions one after another. However, the table of this pair doesn't fit into the cache, and most of the probes still have to wait for the memory.${TIMES ? ` This takes **${Math.round(join)} ms** for all pairs.` : ""}`
        : `We then **join** the partitions one after another. The build rows of a colour form a small table in the cache, where the probe rows of the same colour look for their partners.${TIMES ? ` This takes **${Math.round(join)} ms** for all pairs.` : ""}`;
      if (TIMES) return `Together, this takes **${Math.round(move + join)} ms**: ${Math.round(move)} ms for the first step (blue) and ${Math.round(join)} ms for the join (orange). ${real < 1024 ? "With more partitions, the tables would be smaller." : real > 4096 ? "There are too many places to write to, which makes the first step slower." : "The other bars show different numbers of partitions."}`;
      return over ? `These are **too few partitions**: the table of a pair is ${comma(Math.round(table.factor))} times as large as the L2 cache.` : real > 4096 ? `These are **too many partitions**. The tables are tiny now, but the first step must write to ${comma(real)} places in turn.` : "This is **a good number** of partitions: the tables fit into the cache, and there aren't too many places to write to. We measured 333 ms for this join, compared with 645 ms without partitions.";
    }
    const frames = () => range(parts + 2);
    layout();
    const player = new Player(fig, { frames: frames(), interval: 1750, say, apply: draw });
    tools(ui).slider("Partitions", { min: 0, max: PARTS.length - 1, value: sel, format: (i) => comma(PARTS[i]) }, (i) => { sel = i; const was = player.i; layout(); player.setFrames(frames()); if (was > 0) player.go(Math.min(1, frames().length - 1)); if (!reduced.matches) player.play(); });
    player.playWhenVisible(900, 0.5);
  });

  /* ======================================================= morsels */
  register("morsels", (fig) => {
    const N = 64, W = 720, H = 404, X0 = 96, X1 = 704, SW = (X1 - X0) / N, TY = 34, TH = 58, CY = 150, LANES = 216, SLOW = 0.12;
    const LOW = 0.36, RANGE = 1.9023;
    // The work in each 64th of the table, in milliseconds: fitted to the four times that we measured (35.2, 27.9, 12.4 and 6.5 ms).
    const START = range(N, (i) => 1 / (1 + Math.exp(((i + 0.5) / N - 0.4839) / 0.0993)));
    // With morsels, all threads finished after 18.4 ms: the shared work is a little cheaper than the sum of the four parts.
    const SHARED = 18.4 / 20.5;
    let load = [...START], mode = "fixed", threads = 4, size = 1, drawing = false, plan, timer = 0;
    const ui = frame(fig, { title: "A table in equal parts, or in morsels" });
    const board = new Board(ui, W, H, { min: 560 });
    const show = facts(ui.stage);
    const cost = (i) => LOW + RANGE * load[i];
    function schedule() {
      const free = new Array(threads).fill(0), jobs = [];
      if (mode === "fixed") for (let t = 0; t < threads; t++) { const a = Math.floor((N * t) / threads), b = Math.floor((N * (t + 1)) / threads); for (let i = a; i < b; i++) { jobs.push({ i, t, at: free[t], d: cost(i), m: t }); free[t] += cost(i); } }
      else for (let a = 0, m = 0; a < N; a += size, m++) { const t = free.indexOf(Math.min(...free)); for (let i = a; i < Math.min(N, a + size); i++) { const d = cost(i) * SHARED; jobs.push({ i, t, at: free[t], d, m }); free[t] += d; } }
      plan = { jobs, free, end: Math.max(...free) };
    }
    const scale = () => Math.max(plan.end, 36);
    const tableY = (v) => TY + TH - 5 - (TH - 8) * v;
    function table(list) {
      list.push({ k: "tt", t: "text", x: X0 - 10, y: TY + TH / 2 - 7, s: "table", a: "end", c: "is-strong" }, { k: "tu", t: "text", x: X0 - 10, y: TY + TH / 2 + 8, s: "rows that pass", a: "end", c: "is-tick", f: 10.5 });
      list.push({ k: "ta", t: "area", x: X0 - 3, y: TY - 4, w: X1 - X0 + 6, h: TH + 6, r: 8, c: "is-line" });
      const step = mode === "fixed" ? N / threads : size;
      for (let a = step; a < N - 0.5; a += step) if (SW * step > 5) list.push({ k: `c${a}`, t: "line", x: X0 + Math.round(a) * SW, y: TY - 4, x2: X0 + Math.round(a) * SW, y2: TY + TH + 2, c: mode === "fixed" ? "is-cur" : "is-hair is-axis" });
    }
    function draw(run, instant) {
      const list = [], end = scale(), X = (t) => X0 + ((X1 - X0) * t) / end, LH = Math.min(46, LANES / threads);
      table(list);
      for (let i = 0; i < N; i++) list.push({ k: `g${i}`, t: "cell", x: X0 + (i + 0.5) * SW, y: (tableY(load[i]) + TY + TH) / 2, w: SW - 1.4, h: TY + TH - tableY(load[i]), r: 1.6, v: 1 - load[i], c: "is-thin bd-flat", o: run ? 0.3 : 1 });
      range(threads).forEach((t) => {
        const y = CY + (t + 0.5) * LH;
        list.push({ k: `l${t}`, t: "text", x: X0 - 10, y, s: `thread ${t}`, a: "end", c: "", f: 12 }, { k: `r${t}`, t: "area", x: X0, y: y - LH / 2 + 2, w: X1 - X0, h: LH - 4, r: 5, c: "is-soft" });
        const wait = plan.end - plan.free[t];
        if (run && wait > 0.02 * plan.end) list.push({ k: `w${t}`, t: "area", x: X(plan.free[t]) + 2, y: y - LH / 2 + 5, w: X(plan.end) - X(plan.free[t]) - 3, h: LH - 10, r: 5, c: "is-bad is-line is-dash", delay: instant ? 0 : plan.end * SLOW }, { k: `wt${t}`, t: "text", x: (X(plan.free[t]) + X(plan.end)) / 2, y, s: X(plan.end) - X(plan.free[t]) > 70 ? `waits ${wait.toFixed(1)} ms` : "", c: "is-bad", f: 11, delay: instant ? 0 : plan.end * SLOW });
      });
      if (run) plan.jobs.forEach((j) => {
        const y = CY + (j.t + 0.5) * LH, edge = mode === "fixed" ? 0 : 0.8;
        list.push({ k: `j${j.i}`, t: "cell", x: X(j.at + j.d / 2), y, w: Math.max(1, X(j.d) - X0 - edge), h: LH - 12, r: 2, v: 1 - load[j.i], c: `is-thin ${mode === "fixed" ? "bd-flat" : ""}`, delay: instant ? 0 : j.at * SLOW });
      });
      list.push({ k: "ax", t: "line", x: X0, y: CY + LANES + 4, x2: X1, y2: CY + LANES + 4, c: "is-axis" });
      for (let t = 0; t <= end; t += end > 60 ? 20 : 10) list.push({ k: `x${t}`, t: "text", x: X(t), y: CY + LANES + 18, s: `${t} ms`, c: "is-tick" });
      if (run) list.push({ k: "now", t: "line", x: X(plan.end), y: CY - 10, x2: X(plan.end), y2: CY + LANES + 4, c: "is-cur is-bold is-on", ...(instant ? {} : { time: plan.end * SLOW, ease: "lin" }) }, { k: "end", t: "text", x: Math.min(X1 - 22, X(plan.end)), y: CY - 20, s: `${plan.end.toFixed(1)} ms`, c: "is-num is-cur", f: 15, ...(instant ? {} : { time: plan.end * SLOW, from: 0 }) });
      board.draw(list, instant);
      const work = plan.free.reduce((a, b) => a + b, 0), idle = plan.end * threads - work, pieces = mode === "fixed" ? threads : Math.ceil(N / size), mine = load.every((v, i) => v === START[i]) && threads === 4;
      show([["pieces", pieces], ["finished after", `${plan.end.toFixed(1)} ms`, mode === "fixed" && idle / (plan.end * threads) > 0.15 ? "is-bad" : "is-ok"], ["the threads wait", `${Math.round((100 * idle) / (plan.end * threads))} % of the time`, idle / (plan.end * threads) > 0.15 ? "is-bad" : "is-ok"], [mine ? "measured" : "a model", mine ? (mode === "fixed" ? "35 ms" : size <= 4 ? "18 ms" : "–") : "fitted to 4 threads"]]);
      const first = plan.free.indexOf(Math.min(...plan.free)), slow = plan.free.indexOf(plan.end);
      ui.setCaption(threads === 1 ? "A single thread must do all of the work, no matter how the table is cut." : mode === "fixed" ? `All of the threads get the same number of rows, but not the same amount of work. In the part of thread ${slow}, many more rows pass the filter, and thread ${first} ends up waiting for it.`
        : idle / (plan.end * threads) < 0.08 ? "A free thread takes the next piece from the front of the table, known as a **morsel**. Whoever gets the expensive ones takes fewer of them, and all threads finish at almost the same time."
        : "These **morsels** are too large: at the end, one thread is still busy with its last piece, while the others have nothing left to take.");
    }
    function play() { clearTimeout(timer); schedule(); draw(false, true); if (reduced.matches) { draw(true, true); return; } draw(true, false); }
    const T = tools(ui);
    T.toggle("The table is cut into", [["fixed", "equal parts"], ["morsels", "morsels"]], mode, (k) => { mode = k; play(); });
    T.slider("Threads", { min: 1, max: 8, value: threads }, (n) => { threads = n; play(); });
    T.slider("Size of a morsel", { min: 0, max: 4, value: 0, format: (k) => `1/${N >> k} of the table` }, (k) => { size = 2 ** k; if (mode === "morsels") play(); });
    T.button("Reset the table", () => { load = [...START]; play(); });
    // The reader paints the table: the height is the share of the rows that pass.
    let lastAt = -1;
    const paint = (ev) => {
      const [x, y] = board.at(ev), i = Math.floor((x - X0) / SW);
      if (i < 0 || i >= N) return;
      const v = Math.min(1, Math.max(0, (TY + TH - 5 - y) / (TH - 8))), a = lastAt < 0 ? i : lastAt, from = load[a];
      for (let q = Math.min(a, i); q <= Math.max(a, i); q++) load[q] = a === i ? v : from + ((v - from) * (q - a)) / (i - a);
      lastAt = i; schedule(); draw(false, true);
    };
    board.svg.addEventListener("pointerdown", (ev) => { const [x, y] = board.at(ev); if (y < TY - 12 || y > TY + TH + 8 || x < X0 || x > X1) return; drawing = true; lastAt = -1; board.svg.setPointerCapture(ev.pointerId); paint(ev); });
    board.svg.addEventListener("pointermove", (ev) => { if (drawing) paint(ev); });
    ["pointerup", "pointercancel"].forEach((n) => board.svg.addEventListener(n, () => { if (drawing) { drawing = false; play(); } }));
    board.svg.style.touchAction = "pan-y"; board.svg.style.cursor = "crosshair";
    schedule(); draw(true, true);
    onView(fig, () => { if (!reduced.matches) timer = setTimeout(play, 500); }, 0.55);
  });
})();
