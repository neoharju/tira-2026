/* Figures for Part IV, chapters 25 and 26. Chapter 25: how long a load takes, the sorted array and the
   Eytzinger layout, a static B+ tree, prefetching, the speed of four threads, and first touch.
   Chapter 26: a B+ tree that grows and shrinks, a differential fuzzer, SIMD search in a node, how full
   the pages are, and the bulk load.
   Each small example runs the algorithm of the C++ code of its chapter. The times are the measurements
   of the text; where a figure uses a model, its caption says so. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame, reduced, onPaper } = V;
  const { Board, Points, tools, rng, shuffle, ramp, facts, row, chart, curve, bracket, onView, plural, comma, range } = V.kit;
  const follow = (board, x, instant) => board.follow(x, instant);

  /* ============================================ how long does one load wait? */
  register("mem-latency", (fig) => {
    // The size of the data in KB, and the time of one load in ns with pages of 4 KB and of 2 MB (the test machine of the chapter).
    const DATA = [[16, 1.8, 1.8], [32, 2.0, 2.0], [64, 3.4, 3.6], [256, 5.2, 5.1], [1024, 8.1, 7.6], [4096, 27.7, 26.2], [16384, 124.9, 103.3], [65536, 158.3, 145.9], [262144, 203.7, 169.5], [1048576, 245.9, 180.4]];
    const W = 872, H = 356, X0 = 54, Y0 = 48, CW = 416, CH = 262, FX = 564, FY = Y0 + CH - 250, COLS = 30, ROWS = 25, D = 10, N = COLS * ROWS;
    const size = (kb) => (kb >= 1048576 ? `${kb / 1048576} GB` : kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`), cycles = (ns) => Math.round(3 * ns), time = (ns) => `${ns >= 100 ? Math.round(ns) : ns} ns`;
    let huge = true, now = 0, old = null, held = false;
    const ui = frame(fig, { title: "The time of a single load" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const ax = chart({ x: X0, y: Y0, w: CW, h: CH, xs: [12, 1048576], ys: [0, 250], logx: true, xt: [16, 256, 4096, 65536, 1048576], yt: [0, 50, 100, 150, 200, 250], xf: size, xname: "size of the data", yname: "time of one load in ns" });
    // One point for each clock cycle. The first N points are the empty places, and the others fly out of the line below the curve.
    const box = [0, 0, W, H], cloud = new Points(board, box, { palette: ["var(--border-strong)", "var(--vz-c1)", "var(--vz-c0)", "transparent"], size: 7, arc: 0.12 });
    const place = (i) => [(FX + (i % COLS + 0.5) * D) / W, (FY + (ROWS - 0.5 - Math.floor(i / COLS)) * D) / H];
    function cycle(at, shown, share, instant) {
      const x = new Float32Array(2 * N), y = new Float32Array(2 * N), c = new Uint8Array(2 * N), s = new Float32Array(2 * N), delay = new Float32Array(2 * N);
      const few = cycles(DATA[at][2]), first = Math.min(shown, old == null ? 0 : old);
      for (let i = 0; i < N; i++) {
        [x[i], y[i]] = place(i); s[i] = 0.34;
        const j = N + i, on = i < shown;
        [x[j], y[j]] = on ? place(i) : [ax.X(DATA[at][0]) / W, ax.Y(Math.min(250, i / 3)) / H];
        c[j] = !on ? 3 : huge && i < few ? 1 : 2; s[j] = 1;
        delay[j] = on && shown > first ? Math.max(0, Math.min(1, (i - first) / (shown - first))) : 0;
      }
      cloud.set({ x, y, c, size: s, delay }, { time: share, instant });
    }
    function draw(instant) {
      const [kb, slow, fast] = DATA[now], x = ax.X(kb), list = [];
      [[12, 48, "L1"], [48, 2048, "L2"], [2048, 1048576, "L3 and memory"]].forEach(([a, b, name], i) => list.push({ k: `b${i}`, t: "area", x: ax.X(a) + (i ? 2 : 0), y: Y0, w: ax.X(b) - ax.X(a) - (i ? 2 : 0), h: CH, r: 5, c: `is-soft ${kb > a && kb <= b ? "is-cur" : ""}`, o: 0.9 }, { k: `n${i}`, t: "text", x: i === 2 ? ax.X(a) + 52 : (ax.X(a) + ax.X(b)) / 2, y: Y0 + 16, s: name, c: "is-strong", f: 12.5 }));
      list.push(...ax.shapes);
      const of = (col) => DATA.map((d) => [ax.X(d[0]), ax.Y(d[col])]), path = (p) => p.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join("L");
      if (huge) list.push({ k: "gain", t: "path", d: `M${path(of(1))}L${path(of(2).reverse())}Z`, c: "is-c0 is-fill" });
      const draws = (k, col, tone, name) => {
        list.push(...curve(k, of(col), `${tone} is-bold`, { g: 0 }), ...of(col).map(([a, b], i) => ({ k: `${k}d${i}`, t: "dot", x: a, y: b, r: 3.4, c: `${tone} is-f bd-flat` })));
        list.push({ k: `${k}n`, t: "text", x: X0 + CW + 15, y: ax.Y(DATA[9][col]), s: name, a: "start", c: `${tone} is-strong` });
      };
      if (huge) draws("h", 2, "is-c1", "2 MB pages");
      draws("s", 1, "is-c0", "4 KB pages");
      list.push({ k: "stem", t: "line", x, y: Y0 + CH, x2: x, y2: ax.Y(slow), c: "is-c0", g: 0.5 });
      if (huge) list.push({ k: "hp", t: "dot", x, y: ax.Y(fast), r: 6, c: "is-c1 is-f", z: 0.5, g: 0 });
      if (huge && now > 5) list.push({ k: "fval", t: "text", x: x + (now === 9 ? 15 : 11), y: ax.Y(fast) + (now === 8 ? 12 : 18), s: time(fast), a: "start", c: "is-num is-c1", f: 12.5 });
      list.push({ k: "sp", t: "dot", x, y: ax.Y(slow), r: 8, c: "is-c0 is-f is-on is-grab", z: 0.8, g: 0.9, say: `The size of the data, ${size(kb)}` });
      list.push({ k: "val", t: "text", x: x + (now > 4 ? -12 : now ? 0 : -6), y: ax.Y(slow) - (now === 5 ? 15 : 18), s: time(slow), a: now > 4 ? "end" : now ? "middle" : "start", c: "is-num", f: 14 });
      // How many cycles these are.
      const all = cycles(slow), few = cycles(fast);
      const count = (k, at, n, tone, name) => list.push({ k, t: "text", x: at + 50, y: 24, s: String(n), a: "end", c: `is-num ${tone}`, f: 27 }, { k: `${k}a`, t: "text", x: at + 60, y: 16, s: "clock cycles", a: "start", c: "is-strong" }, { k: `${k}b`, t: "text", x: at + 60, y: 32, s: name, a: "start", c: tone });
      count("c4", FX, all, "is-c0", "4 KB pages");
      if (huge) count("c2", FX + 160, few, "is-c1", "2 MB pages");
      list.push({ k: "plot", t: "area", x: X0, y: Y0, w: CW, h: CH, c: "is-soft is-grab is-across", o: 0 });
      board.draw(list, instant);
      if (!instant && old != null && all > old) cycle(now, old, 0.1, true);   // the new cycles wait in the line below the point
      cycle(now, all, 1, instant || old == null);
      old = all;
      ui.setCaption(say(now));
    }
    function say(i) {
      const [, slow] = DATA[i], big = huge ? " With pages of 2 MB, the orange part of the wait disappears." : "", same = huge ? " The size of the pages hardly matters here." : "";
      return [
        `16 KB fit in the L1 cache, where a load takes **${slow} ns**. At 3 GHz, this corresponds to about ${cycles(slow)} clock cycles, which are drawn as points on the right.`,
        "32 KB still fit in the L1 cache, and hardly anything changes.",
        "The L1 cache only holds 48 KB. Some of the loads must therefore go to the L2 cache.",
        `Now most of the loads go to the **L2 cache**, which takes almost three times as long as before.`,
        `1 MB still fits in the L2 cache.${same}`,
        `The L2 cache holds 2 MB. With 4 MB of data, many of the loads must go further than this.${same}`,
        `Now most of the loads go to **main memory**. The core waits hundreds of cycles for a single number.${big}`,
        `With even more data, a load takes longer still, although it's the same memory.${big}`,
        `With even more data, a load takes longer still, although it's the same memory.${big}`,
        `With 1 GB of data, a load takes **${time(slow)}**. The core could run thousands of instructions in this time.${big}`,
      ][i];
    }
    const player = new Player(fig, { frames: DATA, interval: 1500, say: (f, i) => say(i), apply(_, i, instant) { now = i; draw(instant); if (!held) follow(board, ax.X(DATA[i][0]) + 160, instant); } });
    tools(ui).toggle("Pages", [[false, "4 KB only"], [true, "4 KB and 2 MB"]], huge, (v) => { huge = v; draw(false); });
    // The point can be dragged along the curve. It stops at the sizes that we measured.
    board.drag((key, x, _, phase) => {
      if (phase === "start") { player.touched = true; player.pause(); }
      held = phase !== "end";
      const near = range(DATA.length).sort((a, b) => Math.abs(ax.X(DATA[a][0]) - x) - Math.abs(ax.X(DATA[b][0]) - x))[0];
      if (near !== player.i) player.go(near);
    });
    player.playWhenVisible();
  });

  /* ============================================ where do the keys lie in memory? */
  register("search-layouts", (fig) => {
    // A small tree of 15 keys with lines of 4 keys, and a large one of 2,047 keys with lines of 16. Node k has the children 2k and 2k + 1.
    const KEYS = [3, 8, 12, 17, 21, 26, 30, 34, 39, 43, 48, 52, 57, 61, 66], W = 866, H = 408, YT = 26, DY = 41, YM = 222, CX = 14, CY = 304, CW = 838, CH = 100, BIG = 2047, LINES = 128;
    const level = (k) => 31 - Math.clz32(k), inorder = (k, n) => { const l = level(k), top = level(n); return ((k - 2 ** l) * 2 + 1) * 2 ** (top - l) - 1; };
    const X = (p) => 40 + p * 50 + Math.floor(p / 4) * 12, node = (k) => [X(inorder(k, 15)), YT + level(k) * DY], keyOf = (k) => KEYS[inorder(k, 15)];
    let layout = "sorted", x = 35, now = null;
    const place = (k) => (layout === "sorted" ? inorder(k, 15) : k), side = (k) => (k === 1 || k % 2 ? 1 : -1);
    const ui = frame(fig, { title: "A search tree in two layouts" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const cloud = new Points(board, [CX, CY, CW, CH], { palette: [...range(11, (l) => ramp(1 - l / 10)), "var(--fg)", "transparent"], size: 5, arc: 0.1 });
    // The keys of the large tree lie between the 15 keys of the small one, so that both searches begin with the same four steps.
    const value = (p) => { const t = (p + 1) / 128, i = Math.floor(t), lo = i ? KEYS[i - 1] : 0, hi = i < 15 ? KEYS[i] : 70; return lo + (hi - lo) * (t - i); };
    const where = (k) => (layout === "sorted" ? inorder(k, BIG) : k);
    function descend(n, key) { const path = []; let k = 1; while (k <= n) { path.push(k); k = 2 * k + (key(k) < x ? 1 : 0); } return { path, k }; }
    function many(path, instant) {
      const n = BIG + 11, xs = new Float32Array(n), ys = new Float32Array(n), c = new Uint8Array(n), s = new Float32Array(n).fill(1), delay = new Float32Array(n);
      const put = (i, k) => { const p = where(k); xs[i] = (Math.floor(p / 16) + 0.5) / LINES; ys[i] = (p % 16 + 0.5) / 16; };
      for (let k = 1; k <= BIG; k++) { put(k - 1, k); c[k - 1] = level(k); delay[k - 1] = level(k) / 14; }
      range(11).forEach((i) => { const on = i < path.length; put(BIG + i, on ? path[i] : path[path.length - 1] || 1); c[BIG + i] = on ? 11 : 12; s[BIG + i] = 1.9; delay[BIG + i] = i / 14; });
      cloud.set({ x: xs, y: ys, c, size: s, delay }, { time: 1.5, instant });
    }
    function draw(f, instant) {
      now = f;
      const { path, k } = descend(15, keyOf), seen = path.slice(0, f.step), cur = f.step && !f.done ? path[f.step - 1] : 0, rest = !f.step, list = [];
      // The answer so far is the last node where the search went left: k without its last ones and one zero.
      let ans = f.done ? k : seen.length ? 2 * seen[seen.length - 1] + (keyOf(seen[seen.length - 1]) < x ? 1 : 0) : 0;
      while (ans % 2) ans = (ans - 1) / 2;
      ans = seen.length ? ans / 2 : 0;
      const read = new Set(seen.map((n) => Math.floor(place(n) / 4))), top = new Set([1, 2, 3].map((n) => Math.floor(place(n) / 4)));
      // The tree. Each node stands above the place of its key in the sorted array.
      range(14, (i) => i + 2).forEach((n) => { const up = n >> 1, [a, b] = node(up), [c, d] = node(n), on = seen.includes(n) && seen.includes(up); list.push({ k: `e${n}`, t: "line", x: a, y: b, x2: c, y2: d, c: on ? "is-cur is-bold" : "", o: rest || on ? 1 : 0.45, g: on ? 0.25 : 0 }); });
      if (cur) list.push({ k: "at", t: "dot", x: node(cur)[0], y: node(cur)[1], r: 21, c: "is-cur is-f", z: 0.3, g: 0.8 });
      if (ans) list.push({ k: "ok", t: "dot", x: node(ans)[0], y: node(ans)[1], r: 20.5, c: "is-ok is-f", z: 0.3, g: f.done ? 0.9 : 0 });
      const tone = (n) => 1 - level(n) / 3.4;
      range(15, (i) => i + 1).forEach((n) => list.push({ k: `n${n}`, t: "dot", x: node(n)[0], y: node(n)[1], r: 16, s: keyOf(n), v: tone(n), c: "is-pick", f: 12.5, o: rest || seen.includes(n) ? 1 : 0.42, z: 0.45, g: 0, say: `Search for ${keyOf(n)}` }));
      // The memory, in lines of 4 keys.
      range(4).forEach((l) => list.push({ k: `l${l}`, t: "area", x: X(4 * l) - 27, y: YM - 23, w: 204, h: 60, r: 10, c: read.has(l) ? "is-cur" : "", o: read.has(l) ? 1 : 0.8 }, { k: `ln${l}`, t: "text", x: X(4 * l) - 24, y: YM - 36, s: `line ${l}${read.has(l) ? ", read" : ""}`, a: "start", c: read.has(l) ? "is-cur is-strong" : "", f: 12 }));
      if (cur) list.push({ k: "mat", t: "cell", x: X(place(cur)), y: YM, w: 50, h: 40, r: 9, c: "is-cur is-f", z: 0.3, g: 0.8 });
      const free = layout === "sorted" ? 15 : 0, home = ans ? place(ans) : free;
      if (ans || f.done) list.push({ k: "mok", t: "cell", x: X(home), y: YM, w: 50, h: 40, r: 9, c: `${ans ? "is-ok" : "is-c7"} is-f`, z: 0.3, g: f.done && ans ? 0.9 : 0 });
      range(16).forEach((p) => list.push({ k: `s${p}`, t: "cell", x: X(p), y: YM, w: 44, h: 34, r: 7, c: "is-slot bd-flat", sub: p }));
      if (layout !== "sorted" || (f.done && !ans)) list.push({ k: "none", t: "text", x: X(free), y: YM, s: "none", c: "is-code", f: 11.5 });
      range(15, (i) => i + 1).forEach((n) => list.push({ k: `m${n}`, t: "cell", x: X(place(n)), y: YM, w: 44, h: 34, r: 7, s: keyOf(n), v: tone(n), c: "is-pick", f: 13, o: rest || seen.includes(n) ? 1 : 0.42, z: 0.45, g: 0, hop: 34, delay: f.swap ? n * 0.02 : 0, say: `Search for ${keyOf(n)}` }));
      // x walks down the tree. It stands beside the node, on the side where no edge is; there is no room beside the first leaf.
      const beside = (n, w) => { const [a, b] = node(n), mid = a + side(n) * (w / 2 + 29); return mid < w / 2 ? [w / 2 + 4, b - 37] : [mid, b - (n > 1 ? 6 : 0)]; };
      const pill = (at, w, s, c, g) => list.push({ k: "x", t: "cell", x: at[0], y: at[1], w, h: 25, r: 12.5, s, c: `${c} is-f`, f: 12.5, z: 0.9, g });
      if (!f.done) pill(cur ? beside(cur, 32) : [node(1)[0] + 66, YT - 11], cur ? 32 : 60, cur ? x : `x = ${x}`, "is-cur", 0.4);
      else pill(ans ? beside(ans, 60) : [X(15) + 2, YT + 3 * DY], 60, ans ? "answer" : "none", ans ? "is-ok" : "is-c7", ans ? 0.5 : 0.2);
      // In the Eytzinger layout, the way through the tree is in the bits of k.
      if (layout !== "sorted" && f.step) {
        const all = f.done ? k : 2 * seen[seen.length - 1] + (keyOf(seen[seen.length - 1]) < x ? 1 : 0), bits = all.toString(2), keep = f.done ? (ans ? level(ans) + 1 : 0) : 9;
        list.push({ k: "kn", t: "text", x: 716, y: YT, s: "k", c: "is-code is-strong", f: 14 });
        [...bits].forEach((b, i) => { const from = i ? node(seen[i - 1]) : null; list.push({ k: `kb${i}`, t: "cell", x: 740 + i * 26, y: YT, w: 23, h: 28, r: 6, s: b, c: `is-mono ${i >= keep ? "is-ghost" : f.done ? "is-ok" : i === bits.length - 1 ? "is-cur" : ""}`, f: 14, g: 0, ...(from ? { start: from, hop: 16 } : {}) }); });
      }
      // The same two layouts with 2,047 keys. The bars are the lines that this search reads.
      const far = descend(BIG, (n) => value(inorder(n, BIG))).path.slice(0, f.done ? 11 : f.step), cols = [...new Set(far.map((n) => Math.floor(where(n) / 16)))], pitch = CW / LINES;
      cols.forEach((c, i) => list.push({ k: `c${i}`, t: "area", x: CX + c * pitch - 0.6, y: CY - 3, w: pitch + 1.2, h: CH + 6, r: 3, c: "is-cur bd-solid", o: 0.75 }));
      const wide = layout === "sorted" ? 127 : 8;
      const [m, a, b] = bracket("br", CX + 1, CX + wide * pitch - 1, CY - 14, "");
      list.push(m, a, b, { k: "brt", t: "text", x: CX + 1 + (layout === "sorted" ? 300 : 0), y: CY - 26, s: `the first 7 levels lie in ${wide} lines`, a: "start", c: "is-strong", f: 12.5 }, { k: "big", t: "text", x: CX + CW, y: CY - 26, s: "2,047 keys in 128 lines of 16", a: "end", f: 12 });
      board.draw(list, instant);
      many(far, instant);
      show([["lines read", `${read.size} of 4`], ["lines with the first two levels", top.size], ["lines read in the large array", `${cols.length} of 128`]]);
      ui.setCaption(f.say());
    }
    // The start, four comparisons, and the answer.
    function frames() {
      const { path } = descend(15, keyOf), last = path.filter((k) => keyOf(k) >= x).pop();
      return [
        { step: 0, say: () => (layout === "sorted" ? "In a sorted array, every key lies directly below its node of the tree. The keys at the top of the tree are therefore far apart in memory." : "The **Eytzinger layout** stores the tree level by level: first the root, then the two keys of the second level, and so on. Place 0 contains `none`.") },
        ...path.map((k, i) => ({ step: i + 1, say: () => {
          const line = Math.floor(place(k) / 4), old = path.slice(0, i).some((n) => Math.floor(place(n) / 4) === line);
          const right = keyOf(k) < x, more = path.slice(0, i).some((n) => (keyOf(n) < x) === right), bit = layout === "sorted" ? "" : `, adding a ${right ? 1 : 0} to ${i ? "" : "the bits of "}\`k\``;
          return `**${keyOf(k)}** ${right ? `is less than ${x}${more ? " as well" : ""}, and we go right${more ? " again" : ""}${bit}` : more ? `isn't less than ${x} either. It's a better answer, and we go left again${bit}` : `isn't less than ${x}. It could be the answer, and we go left${bit}`}.${old ? " Its line is already here." : i ? " This requires another line." : " To read this key, we must load its line."}`;
        } })),
        { step: 4, done: true, say: () => `${last ? `The answer is **${keyOf(last)}**.` : `All of the keys are less than ${x}, and the answer is **\`none\`**.`} ${layout === "sorted" ? "Every search begins with the same few keys. But in a large sorted array, these keys all lie in different lines." : `${last ? "We find its place by removing the ones at the end of \`k\` and then one zero." : "Since \`k\` consists of ones, removing them leads us to place 0."} In the large array, the first 7 levels share only 8 lines.`}` },
      ];
    }
    const player = new Player(fig, { frames: frames(), interval: 1700, apply(f, i, instant) { draw(f, instant); follow(board, f.step ? node(descend(15, keyOf).path[f.step - 1])[0] : W / 2, instant); } });
    const T = tools(ui);
    T.toggle("Layout", [["sorted", "sorted"], ["eytzinger", "Eytzinger"]], layout, (v) => { const from = now; layout = v; player.pause(); player.frames = frames(); draw({ ...player.frames[player.i], swap: from }, false); });
    const S1 = T.slider("x", { min: 0, max: 70, value: x }, (v) => { x = v; player.touched = true; player.pause(); player.frames = frames(); draw(player.frames[player.i], false); });
    board.pick((key) => { x = keyOf(+key.slice(1)); S1.set(x); player.touched = true; player.setFrames(frames()); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ how does a node choose the next one? */
  register("static-btree", (fig) => {
    // Nodes of B = 4 keys and 5 children (16 and 17 in the tasks), built as in layout.hpp: key i of node t is the largest key under child 5t + i.
    const B = 4, F = B + 1, NONE = Infinity, KEYS = range(30, (i) => 2 + i * 3 + (i % 2));
    const levels = [range(Math.floor(KEYS.length / B) + 1, (t) => range(B, (i) => KEYS[t * B + i] ?? NONE))];
    for (let under = 1; levels[levels.length - 1].length > 1; under *= F) {
      const below = levels[levels.length - 1].length;
      levels.push(range(Math.ceil(below / F), (t) => range(B, (i) => (F * t + i < below ? levels[0][Math.min((F * t + i + 1) * under, levels[0].length) - 1][B - 1] : NONE))));
    }
    const W = 866, H = 402, TOP = levels.length - 1, CELL = 24, YL = [160, 92, 26], MID = [range(8, (t) => 58 + t * 106), [270, 694], [433]];
    const LX = range(B, (i) => 238 + i * 124), GAP = range(F, (i) => 176 + i * 124), YX = 230, YK = 279, YR = 334;   // the enlarged node: its lanes, and the gaps between them
    const show = (k) => (k === NONE ? "∞" : k), at = (lv, t, i) => MID[lv][t] + (i - 1.5) * CELL, less = (lv, t) => levels[lv][t].filter((k) => k < x).length;
    let x = 79;
    const ui = frame(fig, { title: "A search in a static B+ tree" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    follow(board, W / 2, true);
    const tell = facts(ui.stage);
    function draw(f, instant) {
      const list = [], path = [0];                // the node of the search on each level, from the root
      for (let lv = TOP; lv > 0; lv--) path.push(path[path.length - 1] * F + less(lv, path[path.length - 1]));
      const node = (lv) => path[TOP - lv], on = f.lv != null, c = on ? less(f.lv, node(f.lv)) : 0;
      // The leaves that can still have the answer.
      const reach = !on ? TOP : f.done ? f.lv - 1 : f.lv, one = f.done && f.lv === 0;
      const from = reach >= 0 ? node(Math.max(0, reach)) * F ** Math.max(0, reach) : node(0), to = reach >= 0 ? Math.min(levels[0].length, (node(Math.max(0, reach)) + 1) * F ** Math.max(0, reach)) : node(0) + 1;
      list.push({ k: "reach", t: "area", x: MID[0][from] - 53, y: YL[0] - 20, w: (to - from) * 106, h: 40, r: 11, c: one ? "is-ok" : "is-cur", o: on ? 1 : 0.7 });
      for (let lv = TOP; lv > 0; lv--) levels[lv].forEach((_, t) => range(F).forEach((i) => {
        const child = t * F + i;
        if (child >= levels[lv - 1].length) return;
        const taken = on && node(lv) === t && node(lv - 1) === child && (f.lv < lv || (f.lv === lv && f.done));
        const dim = on && !(node(lv) === t && (f.lv >= lv));
        list.push({ k: `e${lv}-${child}`, t: "line", x: MID[lv][t] + (i - 2) * CELL, y: YL[lv] + 14, x2: MID[lv - 1][child], y2: YL[lv - 1] - 14, c: taken ? "is-cur is-bold" : "", o: taken ? 1 : dim ? 0.35 : 0.9, g: taken ? 0.3 : 0 });
      }));
      levels.forEach((level, lv) => level.forEach((keys, t) => {
        const cur = on && f.lv === lv && node(lv) === t, was = on && f.lv < lv && node(lv) === t, out = on && !cur && !was && (lv === 0 ? t < from || t >= to : f.lv < lv || (f.lv === lv && node(lv) !== t) || (f.lv === lv + 1 && f.done && node(lv) !== t));
        keys.forEach((k, i) => {
          const answer = cur && lv === 0 && f.done && i === c;
          list.push({ k: `k${lv}-${t}-${i}`, t: "cell", x: at(lv, t, i), y: YL[lv], w: 23, h: 28, r: 5, s: show(k), f: 12, c: `${answer ? "is-ok is-f" : cur ? "is-cur" : ""} ${lv === 0 && k !== NONE ? "is-pick" : ""}`, o: out ? 0.38 : 1, z: cur ? 0.5 : 0.2, g: answer ? 0.9 : cur ? 0.14 : 0, say: `Search for ${k}` });
        });
      }));
      // The node, enlarged. Its keys and the copies of x come from the tree.
      list.push({ k: "nx", t: "text", x: 140, y: YX, s: "x, four times", a: "end" }, { k: "nk", t: "text", x: 140, y: YK, s: on ? (f.lv ? "keys of the node" : "keys of the leaf") : "one node", a: "end", c: "is-strong" }, { k: "nr", t: "text", x: 140, y: YR, s: "key < x", a: "end", c: "is-code" }, { k: "cn", t: "text", x: 772, y: YK - 6, s: "count", c: "is-strong", f: 13 }, { k: "cs", t: "cell", x: 772, y: YR - 13, w: 62, h: 56, r: 12, c: "is-slot bd-flat" });
      LX.forEach((lx, i) => list.push({ k: `sx${i}`, t: "cell", x: lx, y: YX, w: 46, h: 26, r: 13, c: "is-slot bd-flat" }, { k: `sk${i}`, t: "cell", x: lx, y: YK, w: 84, h: 46, r: 10, c: "is-slot bd-flat" }, { k: `sr${i}`, t: "cell", x: lx, y: YR, w: 46, h: 30, r: 8, c: "is-slot bd-flat" }));
      const xat = !on ? [433 + 90, YL[TOP]] : f.lv ? [MID[f.lv][node(f.lv)] + 76, YL[f.lv]] : [MID[0][node(0)], YL[0] + 34];
      if (on) levels[f.lv][node(f.lv)].forEach((k, i) => {
        const small = k < x && f.done, hit = f.done && !f.lv && i === c;
        list.push({ k: `x${f.lv}-${i}`, t: "cell", x: LX[i], y: YX, w: 44, h: 26, r: 13, s: x, c: "is-cur", f: 12.5, start: [...xat, 40, 24], hop: 10, g: 0 });
        list.push({ k: `b${f.lv}-${i}`, t: "cell", x: LX[i], y: YK, w: 84, h: 46, r: 10, s: show(k), f: 19, c: hit ? "is-ok is-f" : small ? "is-cur" : "", start: [at(f.lv, node(f.lv), i), YL[f.lv], 23, 28], z: 0.5, g: hit ? 0.9 : small ? 0.12 : 0, time: 0.6, ease: "io" });
        if (f.done) list.push({ k: `r${f.lv}-${i}`, t: "cell", x: LX[i], y: YR, w: 46, h: 30, r: 8, s: k < x ? 1 : 0, f: 15, c: `is-mono ${k < x ? "is-cur is-f" : ""}`, start: [LX[i], YK], g: k < x ? 0.4 : 0 });
      });
      if (f.done) {
        const g = GAP[c], leaf = !f.lv;
        list.push({ k: `c${f.lv}`, t: "cell", x: 772, y: YR - 13, w: 62, h: 56, r: 12, s: c, c: `is-mono ${leaf ? "is-ok" : "is-cur"} is-f`, f: 27, start: [LX[Math.max(0, c - 1)], YR, 46, 30], hop: 10, z: 0.8, g: 0.45 });
        list.push({ k: `cut${f.lv}`, t: "line", x: g, y: YX - 14, x2: g, y2: YR + 28, start: [g, YX - 14], c: leaf ? "is-ok is-bold" : "is-cur is-bold", g: 0.5 });
        list.push({ k: `go${f.lv}`, t: "cell", x: leaf ? LX[Math.min(c, B - 1)] : g, y: YR + 42, w: leaf ? 76 : 70, h: 26, r: 13, s: `${leaf ? "place" : "child"} ${c}`, c: `${leaf ? "is-ok" : "is-cur"} is-f`, f: 13, start: [g, YR], z: 0.7, g: 0.35 });
      }
      list.push({ k: "x", t: "cell", x: xat[0], y: xat[1], w: on ? 38 : 62, h: 25, r: 12.5, s: on ? x : `x = ${x}`, c: "is-cur is-f", f: 12.5, z: 0.9, g: 0.4 });
      board.draw(list, instant);
      const reads = on ? TOP - f.lv + 1 : 0;
      tell([["nodes read", reads], ["keys compared", reads * B], ["leaves that are left", to - from]]);
      ui.setCaption(say(f));
    }
    // The caption of a step for the present x. The count of a node decides where the search goes.
    function say(f) {
      if (f.lv == null) return f.say();
      let node = 0;
      for (let lv = TOP; lv > f.lv; lv--) node = node * F + less(lv, node);
      return f.say(less(f.lv, node), levels[f.lv][node]);
    }
    const keys = (n) => (n === 0 ? "**None of the keys** is" : n === 1 ? "**One key** is" : `**${["", "", "Two", "Three", "Four"][n]} keys** are`);
    const frames = [
      { say: () => "The leaves contain all of the keys, with ∞ in the empty places. Every key further up is a copy of the largest key under one of the children." },
      ...range(TOP + 1, (i) => TOP - i).flatMap((lv) => [
        { lv, say: () => (lv === TOP ? `The search for ${x} starts at the root. The CPU loads all 4 keys at once and compares them with ${x} in a single step.` : lv ? "The next node requires another load. Again, all of its keys are compared at once." : "A third load brings us the leaf.") },
        { lv, done: true, say: (c, node) => (lv ? `${keys(c)} less than ${x}, and we go to child ${c}. ${lv < TOP ? "Only a single leaf can still contain the answer." : c ? "The children in front of it only contain keys that are too small." : "The other children only contain larger keys."}` : node[c] === NONE ? `All of the keys are less than ${x}, and the answer is **\`none\`**.` : `${keys(c)} less than ${x}, and the answer is at place ${c}: it's **${node[c]}**. We've read ${TOP + 1} nodes, with one compare for every node.`) },
      ]),
    ];
    const player = new Player(fig, { frames, interval: 1500, say: (f) => say(f), apply: (f, i, instant) => draw(f, instant) });
    const S1 = tools(ui).slider("x", { min: 0, max: 95, value: x }, (v) => { x = v; player.touched = true; player.pause(); draw(frames[player.i], false); });
    board.pick((key) => { const [, t, i] = key.slice(1).split("-"); x = levels[0][t][i]; S1.set(x); player.touched = true; player.go(0); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ how can one search wait for four lines at once? */
  register("prefetch-lines", (fig) => {
    // 255 keys in the Eytzinger layout, in 16 lines of 16 places. Line j has the 16 descendants of node j that are four levels below it.
    const N = 255, W = 866, H = 404, X0 = 20, CW = 826, YL = [24, 47, 70, 93, 130, 166, 202, 238], RAD = [6, 5.5, 5, 4.6, 4.4, 4, 3.2, 2.4];
    const TX = 172, TW = 108, Y1 = 290, Y2 = 316;                    // the clock: one load takes TW units
    const STEP = 0.12, HALF = STEP / 2;                                           // the time of one comparison, if a load takes 1
    const level = (k) => 31 - Math.clz32(k), X = (k) => X0 + (k - 2 ** level(k) + 0.5) * CW / 2 ** level(k);
    const keyOf = (k) => 2 + 3 * (((k - 2 ** level(k)) * 2 + 1) * 2 ** (7 - level(k)) - 1);
    let x = 270, path = [], early = [], late = [], ends = [0, 0];
    const ui = frame(fig, { title: "Four loads at the same time" });
    const board = new Board(ui, W, H, { min: 740, grow: 1.1 });
    follow(board, 0.28 * W, true);                                   // the root and the names of the two searches
    // Both searches take the same way. A load is [line, start, end], and `at` is when a search has the key of each level.
    function plan() {
      path = [];
      for (let k = 1; k <= N; k = 2 * k + (keyOf(k) < x ? 1 : 0)) path.push(k);
      early = [[0, 0, 1]]; late = [[0, 0, 1]];
      const at = [[], []];
      let t = 1, u = 1;
      path.forEach((k, l) => {
        const line = k >> 4;
        if (l > 3) { t = Math.max(t, early.find((q) => q[0] === line)[2]); late.push([line, u, u + 1]); u += 1; }
        at[0].push(t); at[1].push(u);
        if (16 * k <= N) early.push([k, t, t + 1]);
        t += STEP; u += STEP;
      });
      ends = [t, u];
      return at;
    }
    let at = plan();
    const LINES = range(15, (i) => i + 1), rowOf = (j) => 4 + level(j), wide = (j) => CW / 2 ** level(j), left = (j) => X0 + (j - 2 ** level(j)) * wide(j);
    const twigs = range(N - 1, (i) => i + 2).map((k) => `M${X(k >> 1).toFixed(1)} ${YL[level(k) - 1]}L${X(k).toFixed(1)} ${YL[level(k)]}`).join("");
    function draw(f, instant) {
      const t = f.t, list = [], glide = { time: 1.1, ease: "lin" }, part = ([, a, b]) => Math.max(0, Math.min(1, (t - a) / (b - a))), asked = early.filter((q) => t >= q[1]);
      const has = (line) => asked.some((q) => q[0] === line && t >= q[2] - 1e-9), last = f.ask ? asked[asked.length - 1] : null;
      // The lines: line 0 has the first four levels, and each other line is a part of one level.
      const zero = part(early[0]);
      list.push({ k: "a0", t: "area", x: X0 - 8, y: 8, w: CW + 16, h: 102, r: 12, c: "is-soft" });
      if (t > 0) list.push({ k: "f0", t: "area", x: X0 - 8, y: 8, w: (CW + 16) * zero, h: 102, r: 12, c: "is-cur is-soft", start: [X0 - 8, 8, 0, 102], ...glide });
      list.push({ k: "n0", t: "text", x: X0 + 4, y: 24, s: "line 0", a: "start", c: zero === 1 ? "is-cur is-strong" : "is-strong" });
      LINES.forEach((j) => {
        const q = asked.find((r) => r[0] === j), y = YL[rowOf(j)] - 10;
        list.push({ k: `a${j}`, t: "area", x: left(j) + 1.5, y, w: wide(j) - 3, h: 20, r: 7, c: "is-soft" });
        if (q) list.push({ k: `f${j}`, t: "area", x: left(j) + 1.5, y, w: Math.max(2, (wide(j) - 3) * part(q)), h: 20, r: 7, c: "is-cur is-soft", o: 1, start: [left(j) + 1.5, y, 0, 20], ...glide }, { k: `g${j}`, t: "area", x: left(j) + 1.5, y, w: wide(j) - 3, h: 20, r: 7, c: "is-cur is-line", o: part(q) < 1 || q === last ? 1 : 0.5 });
      });
      // From node k to its 16 descendants four levels below.
      asked.slice(1).forEach(([k]) => {
        const now = last && last[0] === k, px = X(k), py = YL[level(k)], y = YL[level(k) + 4] - 10, a = left(k) + 4, b = left(k) + wide(k) - 4;
        list.push({ k: `cone${k}`, t: "path", d: `M${px.toFixed(1)} ${py}L${b.toFixed(1)} ${y}L${a.toFixed(1)} ${y}Z`, c: "is-cur is-fill", o: now ? 1 : 0.3 });
        if (now) for (const [s, e] of [["l", a], ["r", b]]) list.push({ k: `cone${s}${k}`, t: "line", x: px, y: py, x2: e, y2: y, start: [px, py], c: "is-cur", g: 0.3 });
      });
      list.push({ k: "twigs", t: "path", d: twigs, c: "is-hair", o: 0.55 });
      const where = (s) => { let l = at[s].filter((v) => t >= v - 1e-9).length - 1; if (l >= 3 && l < 7 && t >= at[s][l] + STEP - 1e-9) l++; return l; };
      const w0 = where(0), w1 = where(1);
      for (let k = 1; k <= N; k++) {
        const l = level(k), way = l <= w0 && path[l] === k, here = has(k >> 4);
        list.push({ k: `d${k}`, t: "dot", x: X(k), y: YL[l], r: way ? RAD[l] + 1.8 : RAD[l], c: `is-f ${here ? "is-cur" : "is-c7"} bd-flat`, o: way ? 1 : here ? 0.75 : 0.42, g: 0, z: 0 });
      }
      for (let l = 1; l <= w0; l++) list.push({ k: `p${l}`, t: "line", x: X(path[l - 1]), y: YL[l - 1], x2: X(path[l]), y2: YL[l], start: [X(path[l - 1]), YL[l - 1]], c: "is-cur is-bold", g: 0.2 });
      // The two searches.
      const same = w0 === w1 && w0 >= 0, spot = (l) => (l < 0 ? [X(1), YL[0]] : [X(path[l]), YL[l]]);
      const [ax, ay] = spot(w0), [bx, by] = spot(w1), off = same || w0 < 0 ? 9 : 0;
      list.push({ k: "tb", t: "dot", x: bx + off, y: by, r: 7.5, c: "is-c0 is-f", z: 0.7, g: 0.3 }, { k: "ta", t: "dot", x: ax - off, y: ay, r: 7.5, c: "is-cur is-f is-on", z: 0.8, g: 0.7 });
      if (last) {
        const k = last[0], l = level(k), side = k > 1 && k % 2 === 0 ? -1 : 1, name = `places ${16 * k} to ${16 * k + 15}`;
        list.push({ k: "kk", t: "text", x: X(k) + side * 24, y: YL[l] - 7, s: `k = ${k}`, a: side < 0 ? "end" : "start", c: "is-code is-strong", f: 13 }, { k: `lab${k}`, t: "cell", x: left(k) + wide(k) / 2, y: YL[l + 4] + 19, w: 14 + 6.3 * name.length, h: 17, r: 8.5, s: name, f: 11, c: "is-cur bd-flat", g: 0, z: 0 });
      }
      // The clock. Each bar is a load that one of the searches waits for.
      list.push({ k: "axis", t: "line", x: TX, y: Y1 - 18, x2: TX, y2: H - 18, c: "is-axis" });
      range(6, (i) => i + 1).forEach((i) => list.push({ k: `v${i}`, t: "line", x: TX + i * TW, y: Y1 - 18, x2: TX + i * TW, y2: H - 18, c: "is-hair is-grid" }, { k: `vn${i}`, t: "text", x: TX + i * TW, y: H - 8, s: i, c: "is-tick" }));
      list.push({ k: "vn", t: "text", x: TX - 14, y: H - 8, s: "time, in loads", a: "end", f: 11.5 }, { k: "la", t: "text", x: TX - 14, y: Y2 + 20, s: "with prefetching", a: "end", c: "is-cur is-strong" }, { k: "lb", t: "text", x: TX - 14, y: Y1 - 4, s: "without prefetching", a: "end", c: "is-c0 is-strong" });
      const bar = (k, q, y, c) => { if (t > q[1] || (t === 0 && q[1] === 0)) list.push({ k, t: "area", x: TX + q[1] * TW, y, w: Math.max(2, part(q) * TW - 2), h: 12, r: 5, c: `${c} bd-solid`, start: [TX + q[1] * TW, y, 0, 12], ...glide, o: part(q) < 1 ? 1 : 0.72, g: part(q) < 1 ? 0.35 : 0 }); };
      late.forEach((q, i) => bar(`lb${i}`, q, Y1 - 10, "is-c0"));
      early.forEach((q, i) => bar(`la${i}`, q, Y2 - 2 + (i ? (i - 1) * 14 : 0), "is-cur"));
      list.push({ k: "now", t: "line", x: TX + t * TW, y: Y1 - 18, x2: TX + t * TW, y2: H - 18, c: "", ...glide });
      if (t >= ends[0] - 1e-9) list.push({ k: "da", t: "text", x: TX + ends[0] * TW + 10, y: Y2 + 47, s: "done", a: "start", c: "is-cur is-strong" });
      if (t >= ends[1] - 1e-9) list.push({ k: "db", t: "text", x: TX + ends[1] * TW - 8, y: Y1 + 14, s: "done", a: "end", c: "is-c0 is-strong" });
      list.push({ k: "tree", t: "area", x: X0, y: 8, w: CW, h: YL[7] + 2, c: "is-soft is-grab is-across", o: 0 });
      board.draw(list, instant);
      ui.setCaption(f.say());
    }
    const line = (i) => `the places ${16 * path[i]} to ${16 * path[i] + 15}`;
    const frames = () => [
      { t: 0, say: () => "Every dot is a key of an Eytzinger array, and every strip is a cache line of 16 keys. Both searches start with line 0, which contains the first four levels." },
      { t: 1 + HALF, ask: true, say: () => "Line 0 has arrived. The 16 descendants of the root four levels further down lie next to each other in a single line. With prefetching, the search already asks for this line." },
      { t: at[0][1] + HALF, ask: true, say: () => `Without waiting for it, the search moves on to node ${path[1]} and asks for ${line(1)}. In the end, it will only need one of these 16 keys.` },
      { t: at[0][2] + HALF, ask: true, say: () => `At node ${path[2]}, it asks for ${line(2)}.` },
      { t: at[0][3] + HALF, ask: true, say: () => `At node ${path[3]}, it asks for ${line(3)}. **Four loads are now on their way at the same time.**` },
      { t: 2, say: () => "The first of the four lines arrives, and the search can go on. Without prefetching, the other search has only just asked for the same line." },
      { t: ends[0], say: () => "The other three lines arrive exactly when they're needed. The search goes through the last four levels without waiting again and is done." },
      ...[1, 2, 3].map((i) => ({ t: late[i + 1][2], say: () => "Without prefetching, a search can't ask for the next line until it has found the next node. It must therefore wait for every line separately." })),
      { t: ends[1], say: () => `In this model, prefetching makes the search **${(ends[1] / ends[0]).toFixed(1)} times faster**. On our machine, a search in 2²⁷ keys was 2.8 times faster.` },
    ];
    const player = new Player(fig, { frames: frames(), interval: 1700, apply: (f, i, instant) => draw(f, instant) });
    const choose = (v) => { x = v; at = plan(); player.touched = true; player.pause(); player.frames = frames(); draw(player.frames[player.i], false); };
    const S1 = tools(ui).slider("x", { min: 0, max: 770, value: x }, choose);
    // A drag over the tree also chooses x. Before the first step there would be nothing to see.
    board.drag((key, px, _, phase) => { if (phase === "start" && player.i < 4) player.go(4); const v = Math.max(0, Math.min(770, 2 + 3 * Math.floor((px - X0) / CW * 256))); if (v !== x) { S1.set(v); choose(v); } });
    player.playWhenVisible();
  });

  /* ============================================ how much faster are four threads? */
  register("thread-scaling", (fig) => {
    // Measured with 1, 2 and 4 threads: GB/s, or the time that the work takes.
    const JOBS = [
      { name: "read 1 MB", sub: "from the L2 cache", v: [27.4, 53.9, 91.3], unit: "GB/s", why: "Every core reads from its own L2 cache, which it doesn't share with the others." },
      { name: "read 1 GB", sub: "from memory", v: [8.0, 14.1, 25.6], unit: "GB/s", why: "Every core has its own loads on their way, but the cores must share the bandwidth of the memory." },
      { name: "search", sub: "in a tree of 512 MB", v: [200, 87, 56], unit: "ns", slow: true, why: "A search spends most of its time waiting for memory, and the memory has room for the waiting loads of all four threads." },
      { name: "build", sub: "the tree of 512 MB", v: [417, 215, 145], unit: "ms", slow: true, why: "Every thread fills its own part of the tree. In this way, the threads also share the page faults, since a page fault happens in the thread that writes to the page first." },
    ];
    const W = 866, H = 420, COUNT = [1, 2, 4], X0 = 196, LEN = 488, Y0 = 32, BLOCK = 97, BAR = 8.5, RACE = 4.6;
    const gain = (job, i) => (job.slow ? job.v[0] / job.v[i] : job.v[i] / job.v[0]);
    let run = 0, chosen = -1, timer = 0;
    const ui = frame(fig, { title: "The same work on 1, 2 and 4 threads" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    function draw(instant) {
      const list = [], still = instant || reduced.matches;
      list.push({ k: "h0", t: "text", x: X0 - 14, y: 13, s: "threads", a: "end" }, { k: "h1", t: "text", x: X0 + LEN / 4, y: 13, s: "¼" , f: 14 }, { k: "h2", t: "text", x: X0 + LEN / 2, y: 13, s: "½", f: 14 }, { k: "h3", t: "text", x: X0 + LEN, y: 13, s: "the time of one thread", a: "end" });
      JOBS.forEach((job, j) => {
        const y = Y0 + j * BLOCK, on = chosen === j;
        list.push({ k: `a${j}`, t: "area", x: 6, y: y - 7, w: W - 12, h: BLOCK - 5, r: 12, c: `is-pick ${on ? "is-cur" : "is-soft"}`, say: `${job.name} ${job.sub}: why?` });
      });
      [[0.25, "q"], [0.5, "h"], [1, "o"]].forEach(([f, k]) => list.push({ k: `g${k}`, t: "line", x: X0 + LEN * f, y: 25, x2: X0 + LEN * f, y2: H - 8, c: `is-axis ${f < 1 ? "is-dash" : ""}` }));
      list.push({ k: "zero", t: "line", x: X0, y: 25, x2: X0, y2: H - 8, c: "is-axis" });
      JOBS.forEach((job, j) => {
        const y = Y0 + j * BLOCK;
        list.push({ k: `n${j}`, t: "text", x: 20, y: y + 8, s: job.name, a: "start", c: "is-strong", f: 14 }, { k: `m${j}`, t: "text", x: 20, y: y + 26, s: job.sub, a: "start", f: 12 });
        let at = y;
        COUNT.forEach((n, i) => {
          const part = 1 / gain(job, i), high = n * BAR + (n - 1) * 1.5, mid = at + high / 2, wait = still ? 0 : RACE * part;
          list.push({ k: `c${j}-${i}`, t: "text", x: X0 - 14, y: mid, s: n, a: "end", c: "is-num", f: 12 });
          range(n).forEach((t) => list.push({ k: `b${run}-${j}-${i}-${t}`, t: "area", x: X0, y: at + t * (BAR + 1.5), w: LEN * part, h: BAR, r: 3, c: `is-c${t} bd-solid`, start: [X0, at + t * (BAR + 1.5), 0, BAR], time: RACE * part, ease: "lin", g: 0.05 }));
          list.push({ k: `v${run}-${j}-${i}`, t: "text", x: X0 + LEN + 92, y: mid, s: `${job.slow ? job.v[i] : job.v[i].toFixed(1)} ${job.unit}`, a: "end", c: i === 2 ? "is-num" : "is-code", f: 12.5, delay: wait });
          if (i) list.push({ k: `f${run}-${j}-${i}`, t: "text", x: W - 20, y: mid, s: `${gain(job, i).toFixed(1)}×`, a: "end", c: `is-num ${i === 2 ? "is-ok" : ""}`, f: i === 2 ? 17 : 12.5, delay: wait });
          at += high + 6;
        });
      });
      board.draw(list, instant);
    }
    function race() {
      clearTimeout(timer);
      run++; chosen = -1;
      draw(false);
      ui.setCaption("Every colour is a thread, and the length of its bar is the time that it takes. If nothing got in their way, four threads would need a quarter of the time.");
      timer = setTimeout(done, reduced.matches ? 0 : RACE * 1000 + 300);
    }
    function done() { timer = 0; ui.setCaption("With four threads, the work gets **2.9 to 3.6 times faster**. You can click on one of the four kinds of work to see why it isn't four times."); }
    tools(ui).button("Start again", race, "is-primary");
    board.pick((key) => { clearTimeout(timer); chosen = +key.slice(1); draw(true); const job = JOBS[chosen]; ui.setCaption(`With four threads, ${["reading 1 MB", "reading 1 GB", "the search", "the build"][chosen]} is **${gain(job, 2).toFixed(1)} times faster**. ${job.why}`); });
    draw(true);
    done();
    onPaper(() => { if (!timer) return; clearTimeout(timer); draw(true); done(); });   // paper shows the end of the race
    onView(fig, () => { timer = setTimeout(race, 700); });
  });

  /* ============================================ which memory does a page go to? */
  register("first-touch", (fig) => {
    // Two sockets with two threads each. Thread t works with the pages 4t … 4t + 3, as in a loop with schedule(static).
    const PAGES = 16, W = 866, H = 412, YA = 62, SX = [14, 452], SW = 400, SY = 122, YT = 158, YM = [318, 358], PER = 90, NAMES = ["is-c0", "is-c1", "is-c2", "is-c3"];
    const pageX = (p) => 37 + p * 51 + Math.floor(p / 4) * 9, home = (t) => [SX[t >> 1] + (t % 2 ? 228 : 34), YT], slot = (s, i) => [SX[s] + 39 + (i % 8) * 46, YM[i >> 3]], worker = (p) => p >> 2;
    let mode = "one", S1 = null, hand = null, own = null;            // `hand`: the thread that the reader holds, `own`: the pages that the reader has filled
    const ui = frame(fig, { title: "Where the pages of an array end up" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const cloud = new Points(board, [0, 0, W, H], { palette: [...range(4, (t) => `var(--vz-c${t})`), "transparent"], size: 3.6, arc: 0.15 });
    const rand = rng(25), dust = range(PAGES * PER, () => [rand(), rand(), rand()]);
    // The places of the pages: in the memory of the socket that has touched them, in the order of their numbers.
    const places = (owner) => { const n = [0, 0]; return owner.map((t) => (t < 0 ? null : slot(t >> 1, n[t >> 1]++))); };
    /* The lines of the pages fly to the threads that read them. `phase`: 0 in the pages, 1 the near ones have arrived
       and the others wait at the link between the sockets, 2 all of them have arrived. */
    function lines(owner, phase, instant) {
      const n = PAGES * PER, x = new Float32Array(n), y = new Float32Array(n), c = new Uint8Array(n), delay = new Float32Array(n), at = places(owner);
      for (let p = 0; p < PAGES; p++) for (let i = 0; i < PER; i++) {
        const j = p * PER + i, t = worker(p), far = owner[p] >= 0 && owner[p] >> 1 !== t >> 1, [hx] = home(t), q = (p % 4) * PER + i, [u, v, w] = dust[j], [px, py] = at[p] || [pageX(p), YA];
        const [a, b] = phase < 1 ? [px + (u - 0.5) * 34, py + (v - 0.5) * 24] : far && phase < 2 ? [t >> 1 ? SX[1] - 40 - 92 * u * u : SX[0] + SW + 40 + 92 * u * u, 262 + (v - 0.5) * (18 + 44 * u * u)] : [hx - 14 + (q % 36) * 4.6, YT + 28 + Math.floor(q / 36) * 5];
        x[j] = a / W; y[j] = b / H; c[j] = phase < 0 ? 4 : t; delay[j] = phase === 2 && !far ? 0 : (i / PER + w * 0.3) / 1.3;
      }
      cloud.set({ x, y, c, delay }, { time: phase === 2 ? 1.9 : 1.6, instant });
    }
    function draw(f, instant) {
      const { owner } = f, list = [], at = places(owner), far = owner.filter((t, p) => t >= 0 && t >> 1 !== worker(p) >> 1).length, busy = f.phase >= 1 && far > 0;
      // The array, with virtual addresses only.
      range(4).forEach((t) => list.push(...bracket(`q${t}`, pageX(4 * t) - 22, pageX(4 * t + 3) + 22, YA + 27, `for thread ${t}`, { up: false, c: NAMES[t], f: 12 })));
      range(PAGES).forEach((p) => list.push({ k: `v${p}`, t: "cell", x: pageX(p), y: YA, w: 45, h: 32, r: 7, s: p, c: owner[p] < 0 ? "is-ghost" : `${NAMES[worker(p)]} bd-flat`, g: 0, z: owner[p] < 0 ? 0 : 0.2 }));
      // The sockets with their memory, and the link between them.
      [0, 1].forEach((s) => {
        list.push({ k: `s${s}`, t: "area", x: SX[s], y: SY, w: SW, h: H - SY - 6, r: 16, c: "" }, { k: `mn${s}`, t: "text", x: SX[s] + 18, y: YM[0] - 32, s: `memory of socket ${s}`, a: "start", c: "is-strong", f: 12.5 }, { k: `sn${s}`, t: "text", x: SX[s] + SW - 16, y: SY + 18, s: `socket ${s}`, a: "end" });
        range(16).forEach((i) => { const [x, y] = slot(s, i); list.push({ k: `ms${s}-${i}`, t: "area", x: x - 20, y: y - 16, w: 40, h: 32, r: 6, c: "is-line" }); });
      });
      list.push({ k: "link", t: "area", x: SX[0] + SW + 1, y: 244, w: 36, h: 36, r: 3, c: busy ? "is-bad" : "", o: 1 }, { k: "linkn", t: "text", x: W / 2, y: 232, s: "link", c: busy ? "is-bad is-strong" : "is-strong" });
      at.forEach((q, p) => { if (q) list.push({ k: `m${p}`, t: "cell", x: q[0], y: q[1], w: 40, h: 32, r: 6, s: p, c: `${NAMES[worker(p)]} is-f`, start: [pageX(p), YA, 45, 32], time: 0.5, ease: "in", g: 0, z: 0.4, o: f.phase >= 1 ? 0.7 : 1 }); });
      // The threads. A thread that writes stands above its page.
      range(4).forEach((t) => {
        const [x, y] = home(t), away = hand && hand.t === t ? [hand.x, hand.y] : f.write && f.write[t] != null ? [pageX(f.write[t]), YA - 34] : null, [a, b] = away || [x, y];
        list.push({ k: `th${t}`, t: "dot", x, y, r: 15, c: "is-slot bd-flat" }, { k: `tn${t}`, t: "text", x: x + 24, y, s: `thread ${t}`, a: "start", c: "is-strong", f: 13 });
        list.push({ k: `t${t}`, t: "dot", x: a, y: b, r: 15, s: t, c: `${NAMES[t]} is-f is-grab ${away ? "is-on" : ""}`, f: 14, z: away ? 0.9 : 0.5, g: away ? 0.7 : 0, say: `Thread ${t} on socket ${t >> 1}. You can move it over the pages.` });
      });
      board.draw(list, instant);
      const each = range(4, (t) => owner.filter((o) => o === t).length);
      show([["page faults of the busiest thread", Math.max(...each)], ["pages in the memory of the other socket", far, far ? "is-bad" : ""]]);
      ui.setCaption(f.say);
    }
    // The end of each film: the four threads read the array.
    function reading(owner) {
      const far = owner.filter((t, p) => t >> 1 !== worker(p) >> 1).length;
      return [
        { owner, phase: 0, ms: 1300, say: "The array is full now, and every thread reads its own quarter." },
        { owner, phase: 1, ms: 1500, say: far ? "The pages in the memory of its own socket reach a thread quickly. All of the others must go through the link between the sockets." : "Every thread finds its pages in the memory of its own socket." },
        { owner, phase: 2, ms: 1500, say: !far ? "No page must go through the link. But even with a single socket, as on our test machine, this way of filling the array pays off, since the threads share the page faults." : far === 8 && owner.every((t) => t === 0) ? "The threads of socket 1 must read **all of their pages** from the other socket. This takes longer, especially since they share the link." : far === 1 ? "**One of the 16 pages** is in the memory of the other socket. Reading it takes longer, since it must go through the link." : `**${far} of the 16 pages** are in the memory of the other socket. Reading them takes longer, especially since they share the link.` },
      ];
    }
    function film() {
      const owner = Array(PAGES).fill(-1), frames = [{ owner: [...owner], ms: 1700, say: "This array has 16 pages but no memory yet: a page only gets its memory when a thread writes to it for the first time. You can also pull a thread over the pages yourself." }];
      const rounds = mode === "one" ? range(PAGES, (p) => [p]) : range(4, (i) => range(4, (t) => 4 * t + i));
      for (const pages of rounds) {
        pages.forEach((p, t) => { owner[p] = t; });
        frames.push({ owner: [...owner], write: Object.fromEntries(pages.map((p, t) => [t, p])), ms: 430, say: mode === "one" ? "Thread 0 writes the whole array. All of the pages therefore end up **in the memory of its socket**, and this thread alone pays for the page faults." : "The four threads write their own quarters at the same time. Every page ends up **in the memory of the socket** whose thread has written it." });
      }
      return [...frames, ...reading([...owner])].map((f) => ({ ...f, mode }));
    }
    const player = new Player(fig, { frames: film(), interval: 1500, apply(f, i, instant) {
      if (this.frames) this.interval = f.ms || 1500;
      if (S1) S1.set(f.mode);
      draw(f, instant);
      follow(board, f.write && f.mode === "one" ? pageX(f.write[0]) : W / 2, instant);
      if (f.phase > 0 && !instant && player.last !== f.phase - 1 && !reduced.matches) lines(f.owner, f.phase - 1, true);   // the reader has jumped to this step
      lines(f.owner, f.phase == null ? -1 : f.phase, instant || !(f.phase > 0));
      this.last = f.phase == null ? -1 : f.phase;
    } });
    S1 = tools(ui).toggle("Fill the array", [["one", "with one thread"], ["all", "with all threads"]], mode, (m) => { mode = m; player.touched = true; player.setFrames(film()); player.play(); });
    // The reader pulls a thread over the pages: each page without memory goes to the socket of this thread.
    board.drag((key, x, y, phase) => {
      const t = +key.slice(1);
      if (phase === "start") { player.touched = true; player.pause(); if (!own || own.every((o) => o >= 0)) own = Array(PAGES).fill(-1); S1.set(""); }
      // A fast hand jumps over some pages, so look at the whole way from its last place.
      const from = hand && phase !== "start" ? hand : { x, y }, steps = 1 + Math.ceil(Math.abs(x - from.x) / 12);
      range(steps + 1, (i) => [from.x + (x - from.x) * i / steps, from.y + (y - from.y) * i / steps]).forEach(([a, b]) => { const p = range(PAGES).find((q) => Math.abs(pageX(q) - a) < 25 && Math.abs(YA - b) < 44); if (p != null && own[p] < 0) own[p] = t; });
      hand = phase === "end" ? null : { t, x: Math.max(16, Math.min(W - 16, x)), y: Math.max(16, Math.min(H - 16, y)) };
      const left = own.filter((o) => o < 0).length, state = { owner: [...own], say: left ? `${left === PAGES ? `Pull thread ${t} over the pages. ` : ""}A page goes to the socket of the thread that touches it first.${left < PAGES ? ` ${left === 1 ? "One page is" : `${left} pages are`} still without memory.` : ""}` : "All of the pages have their memory now." };
      if (phase !== "end" || left) { lines(own, -1, true); draw(state, false); return; }
      player.setFrames([state, ...reading([...own])]);
      player.play();
    });
    player.playWhenVisible();
  });

  /* ==================================================================== chapter 26: a small B+ tree

     The rules are those of bplus.hpp: all keys under child i are <= keys[i], and all keys under child i + 1 are larger.
     The child for x is the number of keys < x. Each operation is a generator that stops after every step that one can
     see. A figure draws the tree there, and for a crowd of keys the steps run to the end. */
  const less = (keys, x) => { let i = 0; while (i < keys.length && keys[i] < x) i++; return i; };
  class Tree {
    constructor(cap) { this.cap = cap; this.min = cap >> 1; this.ids = 0; this.root = this.page(); this.height = 1; this.size = 0; }
    page(children = null) { return { id: this.ids++, keys: [], children, next: null, prev: null }; }   // a leaf has no children
    * down(x, path) {
      let page = this.root;
      while (page.children) { const c = less(page.keys, x); path.push([page, c]); yield { type: "down", at: page, c }; page = page.children[c]; }
      return page;
    }
    * insert(x) {
      const path = [], leaf = yield* this.down(x, path), i = less(leaf.keys, x);
      if (leaf.keys[i] === x) { yield { type: "exists", at: leaf }; return; }
      leaf.keys.splice(i, 0, x);
      this.size++;
      yield { type: "insert", at: leaf, full: leaf.keys.length > this.cap };
      if (leaf.keys.length <= this.cap) return;
      const right = this.page();
      right.keys = leaf.keys.splice((this.cap >> 1) + 1);
      Object.assign(right, { next: leaf.next, prev: leaf });
      if (leaf.next) leaf.next.prev = right;
      leaf.next = right;
      // `key` and the page `child` on its right go to the parent. A leaf keeps the key too, and an inner page gives it away.
      let key = leaf.keys[leaf.keys.length - 1], child = right, from = leaf;
      while (path.length) {
        const [page, c] = path.pop();
        page.keys.splice(c, 0, key);
        page.children.splice(c + 1, 0, child);
        yield { type: "split", at: from, other: child, key, full: page.keys.length > this.cap };
        if (page.keys.length <= this.cap) return;
        from = page;
        child = this.page(page.children.splice((this.cap >> 1) + 1));
        child.keys = page.keys.splice((this.cap >> 1) + 1);
        key = page.keys.pop();
      }
      this.root = this.page([this.root, child]);
      this.root.keys = [key];
      this.height++;
      yield { type: "root", at: from, other: child, key };
    }
    * erase(x) {
      const path = [], leaf = yield* this.down(x, path), i = less(leaf.keys, x);
      if (leaf.keys[i] !== x) { yield { type: "missing", at: leaf }; return; }
      yield { type: "found", at: leaf };
      leaf.keys.splice(i, 1);
      this.size--;
      yield { type: "erase", at: leaf, few: path.length > 0 && leaf.keys.length < this.min };
      for (let page = leaf; path.length && page.keys.length < this.min;) {
        const [parent, c] = path.pop(), left = parent.children[c - 1], right = parent.children[c + 1], inner = !!page.children;
        if (left && left.keys.length > this.min) {
          if (inner) page.children.unshift(left.children.pop());
          page.keys.unshift(inner ? parent.keys[c - 1] : left.keys.pop());
          parent.keys[c - 1] = inner ? left.keys.pop() : left.keys[left.keys.length - 1];
          yield { type: "borrow", at: page, other: left, key: parent.keys[c - 1] };
          return;
        }
        if (right && right.keys.length > this.min) {
          if (inner) page.children.push(right.children.shift());
          page.keys.push(inner ? parent.keys[c] : right.keys.shift());
          parent.keys[c] = inner ? right.keys.shift() : page.keys[page.keys.length - 1];
          yield { type: "borrow", at: page, other: right, key: parent.keys[c] };
          return;
        }
        const k = left ? c - 1 : c, a = left || page, b = left ? page : right;
        if (inner) { a.keys.push(parent.keys[k]); a.children.push(...b.children); } else { a.next = b.next; if (b.next) b.next.prev = a; }
        a.keys.push(...b.keys);
        parent.keys.splice(k, 1);
        parent.children.splice(k + 1, 1);
        page = parent;
        yield { type: "merge", at: a, up: parent, few: parent !== this.root && parent.keys.length < this.min };
        if (page === this.root && !page.keys.length) { this.root = a; this.height--; yield { type: "lower", at: a }; }
      }
    }
    // Reads the keys from lo to hi into `out`, leaf after leaf.
    * scan(lo, hi, out) {
      let page = yield* this.down(lo, []);
      for (let i = less(page.keys, lo); page; page = page.next, i = 0) {
        while (i < page.keys.length && page.keys[i] <= hi) out.push(page.keys[i++]);
        yield { type: "read", at: page, end: i < page.keys.length };
        if (i < page.keys.length) return;
      }
    }
    levels() { const all = [[this.root]]; while (all[all.length - 1][0].children) all.push(all[all.length - 1].flatMap((p) => p.children)); return all; }
    keys() { return this.levels().pop().flatMap((p) => p.keys); }
  }
  const all = (steps) => { for (const _ of steps); };
  // The sizes of the pages of one level in a bulk load: they're full from the left, and the last two share if the last one would be too small.
  function pageSizes(total, full, least) {
    const sizes = [];
    for (let left = total; left > 0; left -= full) sizes.push(Math.min(left, full));
    const n = sizes.length, both = sizes[n - 2] + sizes[n - 1];
    if (n > 1 && sizes[n - 1] < least) { sizes[n - 2] = Math.ceil(both / 2); sizes[n - 1] = Math.floor(both / 2); }
    return sizes;
  }
  // Builds the tree from sorted keys, from the leaves up. The keys of an inner page are the largest keys below its children.
  function bulk(cap, sorted) {
    const t = new Tree(cap), cut = (list, sizes) => { let i = 0; return sizes.map((n) => list.slice(i, (i += n))); };
    if (!sorted.length) return t;
    let level = cut(sorted, pageSizes(sorted.length, cap, t.min)).map((keys) => ({ ...t.page(), keys, top: keys[keys.length - 1] }));
    level.forEach((p, i) => { p.prev = level[i - 1] || null; p.next = level[i + 1] || null; });
    while (level.length > 1) {
      level = cut(level, pageSizes(level.length, cap + 1, t.min + 1)).map((kids) => ({ ...t.page(kids), keys: kids.slice(0, -1).map((p) => p.top), top: kids[kids.length - 1].top }));
      t.height++;
    }
    t.root = level[0];
    t.size = sorted.length;
    return t;
  }

  /* ============================================ what happens when a page is full? */
  register("bplus-ops", (fig) => {
    const CAP = 4, MOST = 36, W = 866, H = 404, ROW = 36, START = [42, 17, 63, 8, 29, 51, 75, 33, 12, 58, 21, 88];
    let tree, rand, soft = false;
    const ui = frame(fig, { title: "A B+ tree with at most 4 keys per page" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    const show = facts(ui.stage);
    function reset() { tree = new Tree(CAP); rand = rng(26); START.forEach((k) => all(tree.insert(k))); }
    // What a picture needs of the tree: a frame of the player keeps a copy.
    const copy = () => tree.levels().map((level) => level.map((p) => ({ id: p.id, keys: [...p.keys], kids: p.children && p.children.map((q) => q.id) })));
    const MARK = { split: "is-c0", root: "is-c0", borrow: "is-c1", merge: "is-c1", lower: "is-c1", read: "is-ok" };
    function draw(f, instant) {
      const levels = f.levels, inner = levels.length - 1, leaves = levels[inner], list = [], ev = f.ev || {}, on = ev.type === "erase" && ev.few ? "is-bad" : MARK[ev.type] || "is-cur";
      // Each leaf is a column. The inner pages stand above the middle of their children.
      const pitch = Math.min(150, (W - 24) / leaves.length), pw = Math.min(104, pitch - 14), top = [0, 86, 46, 32][inner], gap = inner < 3 ? 70 : 49, YL = inner ? top + (inner - 1) * gap + (inner < 3 ? 76 : 50) : 110, slot = Math.min(56, (3 * pitch - 18) / CAP);
      const x = new Map(), y = (d) => (d < inner ? top + d * gap : YL), at = new Map();
      leaves.forEach((p, i) => x.set(p.id, W / 2 + (i - (leaves.length - 1) / 2) * pitch));
      for (let d = inner - 1; d >= 0; d--) levels[d].forEach((p) => x.set(p.id, (x.get(p.kids[0]) + x.get(p.kids[p.kids.length - 1])) / 2));
      const way = new Set(f.way || []), hue = (id) => (ev.few && ev.up === id ? "is-bad" : ev.at === id || ev.other === id ? on : way.has(id) ? "is-cur" : f.read && f.read.includes(id) ? "is-ok" : "");
      const gapX = (p, c) => x.get(p.id) + (c - CAP / 2) * slot, rect = (id, leaf) => (leaf ? [x.get(id) - pw / 2, YL - 5, pw, CAP * ROW + 6] : null);
      // The lines to the children, and the links between the leaves.
      levels.slice(0, -1).forEach((level, d) => level.forEach((p) => p.kids.forEach((q, i) => { const taken = way.has(p.id) && (way.has(q) || (f.goal === q)); list.push({ k: `e${q}`, t: "line", x: gapX(p, i), y: y(d) + 17, x2: x.get(q), y2: d + 1 < inner ? y(d + 1) - 17 : YL - 5, c: taken ? "is-cur is-bold" : "", g: taken ? 0.25 : 0 }); })));
      leaves.slice(1).forEach((p, i) => { const q = leaves[i], lit = f.read && f.read.includes(p.id) && f.read.includes(q.id); list.push({ k: `l${p.id}`, t: "line", x: x.get(q.id) + pw / 2 + 1, y: YL + CAP * ROW - 16, x2: x.get(p.id) - pw / 2 - 1, y2: YL + CAP * ROW - 16, head: 7, c: lit ? "is-ok is-bold" : "" }); });
      levels.forEach((level, d) => level.forEach((p) => {
        const leaf = d === inner, c = hue(p.id), born = ev.other === p.id && /split|root/.test(ev.type) && x.has(ev.at);
        const box = leaf ? rect(p.id, true) : [x.get(p.id) - (CAP * slot) / 2 - 4, y(d) - 17, CAP * slot + 8, 34], from = born ? [box[0] - (x.get(p.id) - x.get(ev.at)), ...box.slice(1)] : null;
        list.push({ k: `p${p.id}`, t: "area", x: box[0], y: box[1], w: box[2], h: box[3], r: 9, c, ...(from ? { start: from } : {}) });
        range(CAP, (i) => i).slice(p.keys.length).forEach((i) => list.push({ k: `f${p.id}-${i}`, t: "area", x: leaf ? box[0] + 5 : box[0] + 6 + i * slot, y: leaf ? YL + i * ROW + 2 : y(d) - 12, w: leaf ? pw - 10 : slot - 4, h: leaf ? 28 : 24, r: 6, c: "is-line", o: 0.75 }));
        p.keys.forEach((k, i) => at.set(`${leaf ? "k" : "s"}${k}`, leaf ? [x.get(p.id), YL + i * ROW + 16] : [gapX(p, i) + slot / 2, y(d)]));
      }));
      // The keys. A key of a leaf keeps its cell on all of its ways, and an inner page has copies.
      levels.forEach((level, d) => level.forEach((p) => p.keys.forEach((k, i) => {
        const leaf = d === inner, [a, b] = at.get(`${leaf ? "k" : "s"}${k}`), over = i >= CAP, moved = f.moved && f.moved.includes(`${leaf ? "k" : "s"}${k}`), hit = leaf && f.out && f.out.includes(k), mine = leaf && k === f.key;
        const c = ev.type === "found" && mine ? "is-bad is-f" : over ? "is-bad" : hit ? "is-ok" : moved ? on : mine ? "is-cur is-f" : "";
        list.push({ k: `${leaf ? "k" : "s"}${k}`, t: "cell", x: a, y: b, w: leaf ? pw - 9 : slot - 4, h: leaf ? 30 : 26, r: 7, s: k, f: pw < 40 ? 12 : leaf ? 15 : 14, c: `${c} ${leaf ? "is-pick" : ""}`, z: moved || mine ? 0.6 : 0.25, g: moved || mine || over ? 0.45 : 0, ...(!leaf && at.has(`k${k}`) ? { start: at.get(`k${k}`), hop: 22 } : {}), say: `Erase ${k}` });
      })));
      // x on its way down. A new key is its own cell.
      if (f.token != null) {
        const p = ev.at != null && levels.flat().find((q) => q.id === ev.at), d = p ? levels.findIndex((l) => l.includes(p)) : 0;
        const low = d + 1 < inner ? y(d + 1) - 17 : YL - 5, [a, b] = ev.type === "down" ? [gapX(p, ev.c) + (x.get(f.goal) - gapX(p, ev.c)) * 0.5, (y(d) + 17 + low) / 2] : [x.get(levels[0][0].id) - (inner > 2 ? 2.6 * slot : 0), y(0) - (inner > 2 ? 4 : inner ? 32 : 34)];
        list.push({ k: f.token === "key" ? `k${f.key}` : "x", t: "cell", x: a, y: b, w: f.token === "key" ? 46 : 22 + 8 * String(f.token).length, h: 27, r: f.token === "key" ? 7 : 13.5, s: f.token === "key" ? f.key : f.token, f: 14, c: "is-cur is-f", z: 0.9, g: 0.6 });
      }
      if (f.out) {
        list.push({ k: "on", t: "text", x: W / 2 - 200, y: H - 16, s: "out", a: "end", c: "is-code is-strong", f: 13 });
        f.out.forEach((k, i) => list.push({ k: `o${k}`, t: "cell", x: W / 2 - 164 + i * 44, y: H - 16, w: 40, h: 27, r: 7, s: k, f: 14, c: "is-ok", start: at.get(`k${k}`), hop: 14, delay: 0.05 * i, g: 0 }));
      }
      board.draw(list, instant);
      follow(board, x.get(ev.type === "down" ? f.goal : ev.at) ?? W / 2, instant);
      show([["keys", f.size], ["leaves", leaves.length], ["levels", levels.length], ["average leaf", `${Math.round(100 * f.size / leaves.length / CAP)} % full`]]);
      ui.setCaption(f.say);
    }
    const some = (n, where) => (n === 0 ? `None of the keys of ${where} is` : n === 1 ? `One key of ${where} is` : `${["", "", "Two", "Three", "Four"][n]} keys of ${where} are`);
    // Runs an operation to its end and keeps a picture of each step.
    function steps(key, run, { token = key, first, out = null, hi } = {}) {
      const frames = [{ levels: copy(), size: tree.size, key, token, say: first, ms: 900 }], way = [], read = [];
      let before = copy(), goal = null;
      for (const e of run) {
        const levels = copy(), size = tree.size, ev = { ...e, at: e.at && e.at.id, other: e.other && e.other.id, up: e.up && e.up.id };
        const f = { levels, size, key, ev, way: [...way], ms: 900, out: out && [...out], read: [...read], goal };
        const flat = (l) => new Map(l.flatMap((row, d) => row.flatMap((p) => p.keys.map((k) => [`${d === l.length - 1 ? "k" : "s"}${k}`, p.id])))), old = flat(before);
        if (/split|root|borrow|merge|lower/.test(e.type)) Object.assign(f, { way: [], goal: null, moved: [...flat(levels)].filter(([k, id]) => old.get(k) !== id).map(([k]) => k) });
        const small = e.at && e.at.children ? "page" : "leaf";
        if (e.type === "down") { way.push(ev.at); goal = e.at.children[e.c].id; Object.assign(f, { way: [...way], token, goal, say: `${some(e.c, way.length > 1 ? "this page" : "the root")} less than ${key}, and we go to child ${e.c}.`, ms: 800 }); }
        else if (e.type === "exists") f.say = `${key} is already in the tree. The insert only replaces its value.`;
        else if (e.type === "insert") Object.assign(f, e.full ? { say: `This leaf was already full. With ${key}, it has one key too many.`, ms: 1200 } : { say: `There's still room for **${key}** in this leaf, and we're done.` });
        else if (e.type === "split") Object.assign(f, { say: small === "leaf" ? `The leaf **splits**: three keys stay, and two move to a new leaf. The largest key that stayed, ${e.key}, is copied to the parent.${e.full ? " Now the parent is too full as well." : ""}` : `The inner page **splits** as well: two keys stay, and two move to a new page. The middle key, ${e.key}, moves up to the parent.`, ms: 1900 });
        else if (e.type === "root") Object.assign(f, { say: small === "leaf" ? "The only leaf has split. The tree therefore gets a **root** with one key and two children." : `Since the root has split, the tree gets a **new root** with the middle key, ${e.key}. This is the only way for a B+ tree to get taller.` });
        else if (e.type === "found") Object.assign(f, { say: `${key} is in this leaf.`, ms: 700 });
        else if (e.type === "missing") f.say = `${key} isn't in the tree.`;
        else if (e.type === "erase") Object.assign(f, e.few ? { say: `Without ${key}, only one key is left in this leaf. But a leaf must have at least two.`, ms: 1200 } : { say: `**${key}** is gone. The leaf still has enough keys, and we're done.` });
        else if (e.type === "borrow") f.say = `The ${small} **borrows** a key from its neighbour, which has more than two. For this reason, the key between them in the parent must change to ${e.key}.`;
        else if (e.type === "merge") Object.assign(f, { say: small === "leaf" ? `The neighbour only has two keys and can't give one away. The two leaves therefore **merge**, and the parent loses the key between them.${e.few ? " This leaves the parent with too few keys." : ""}` : "The two inner pages **merge** as well. The key between them comes down from the parent.", ms: 1700 });
        else if (e.type === "lower") f.say = "The root only has a single child left. This child becomes the new root, and the tree is **one level lower**.";
        else if (e.type === "read") { read.push(ev.at); Object.assign(f, { read: [...read], out: [...out], say: e.end || !e.at.next ? `The scan has found **${plural(out.length, "key")}**. It searched the tree only once and then followed the links between the leaves${e.end ? ` until a key was larger than ${hi}` : " to the last one"}.` : `No key in this leaf is larger than ${hi}. The scan therefore follows the link to the next leaf.`, ms: 1100 }); }
        frames.push(f);
        before = levels;
      }
      return frames;
    }
    const first = () => { reset(); return steps(70, tree.insert(70), { token: "key", first: "We insert 70 into a tree whose pages have room for 4 keys. The search for its leaf starts at the root. You can also click on a key in a leaf to erase it." }); };
    const player = new Player(fig, { frames: first(), interval: 900, apply(f, i, instant) { this.interval = f.ms || 900; draw(f, instant && !soft); } });
    // Shows an operation as a film. The tree itself is already at the end of it. If the last film was still running, the keys fly to their places.
    function film(frames, play = true) {
      player.touched = true;
      soft = true;
      player.setFrames(frames);
      soft = false;
      if (play) player.play();
    }
    const add = (k) => { if (tree.size >= MOST) ui.setCaption(`The figure only has room for ${MOST} keys. You can erase some of them or start again.`); else film(steps(k, tree.insert(k), { token: "key", first: `We insert ${k}. The search for its leaf starts at the root.` })); };
    const cut = (k) => film(steps(k, tree.erase(k), { first: `We want to erase ${k} and must find its leaf first.` }));
    const T = tools(ui);
    T.button("Insert random", () => { let k = 1 + Math.floor(rand() * 99); const has = tree.keys(); for (let t = 0; t < 300 && has.includes(k); t++) k = 1 + Math.floor(rand() * 99); add(k); }, "is-primary");
    T.button("Insert increasing", () => add(Math.max(99, ...tree.keys()) + 1));
    T.button("Erase random", () => { const has = tree.keys(); if (has.length) cut(has[Math.floor(rand() * has.length)]); });
    T.button("Scan", () => {
      const has = tree.keys();
      if (!has.length) return;
      const lo = has[Math.floor(rand() * Math.max(1, has.length - 4))] - 1, hi = Math.min(lo + 12 + Math.floor(rand() * 20), has[Math.min(has.length - 1, less(has, lo) + 8)]), out = [];
      film(steps(lo, tree.scan(lo, hi, out), { hi, token: `${lo} to ${hi}`, first: `We want all of the keys from ${lo} to ${hi}. To this end, we search for the leaf in which ${lo} would be.`, out }));
    });
    T.button("Reset", () => film(first(), false));
    board.pick((key) => { if (key[0] === "k") cut(+key.slice(1)); });
    player.playWhenVisible(1500);
  });

  /* ============================================ how does a fuzzer find a wrong answer?

     The harness is a real one: bytes become operations, and both maps run them. The bugs are three of mutants.hpp. */
  register("fuzz-loop", (fig) => {
    const W = 866, H = 388, N = 26, RUNS = 1000, KIND = ["insert", "erase", "find", "scan"], TY = 32, PY = 98, PH = 142, PW = 392, AY = 272, SY = 318;
    const START = [0, 5, 50, 0, 9, 90, 2, 9, 0, 5, 55, 3, 4, 9, 1, 7, 0, 70, 7, 3, 0, 99, 1, 5, 2, 5];
    let bug = "value", most = 7, bytes = [...START], tape = 0, later = 0, found = null, soft = false;
    const rand = rng(26);
    const ui = frame(fig, { title: "A fuzzer and two maps" });
    const board = new Board(ui, W, H, { min: 770, grow: 1.1 });
    const cloud = new Points(board, [0, 0, W, H], { palette: ["var(--border-strong)", "var(--vz-ok)", "var(--vz-bad)"], size: 3.4, arc: 0.1 });
    const show = facts(ui.stage);
    // The first byte of an operation chooses its kind. After the end of the input, every byte is 0.
    function decode(b) {
      const ops = [];
      for (let i = 0; i < b.length;) { const at = i, take = () => (i < b.length ? b[i++] : 0), kind = take() % 4, a = take(), z = kind === 0 || kind === 3 ? take() : 0; ops.push({ kind, a, z, at, end: i }); }
      return ops;
    }
    const pairs = (m, lo, hi) => [...m].filter(([k]) => k >= lo && k <= hi).sort((p, q) => p[0] - q[0]);
    // An answer is a list of cells, and a pair of the map remembers its key.
    const word = (s) => [{ s: String(s) }], some = (l) => (l.length ? l.map(([k, v]) => ({ s: `${k}→${v}`, k })) : word("empty"));
    function run(b) {
      const mine = new Map(), std = new Map(), steps = [];
      for (const o of decode(b)) {
        const before = [new Map(mine), new Map(std)], had = std.has(o.a);
        let l, r;
        if (o.kind === 0) { l = word(!mine.has(o.a)); r = word(!had); if (!(bug === "value" && mine.has(o.a))) mine.set(o.a, o.z); std.set(o.a, o.z); }
        else if (o.kind === 1) { const gone = mine.delete(o.a); l = word(bug === "erase" ? true : gone); r = word(std.delete(o.a)); }
        else if (o.kind === 2) [l, r] = [mine, std].map((m) => (m.has(o.a) ? [{ s: String(m.get(o.a)), k: o.a }] : word("none")));
        else { l = some(pairs(mine, o.a, bug === "scan" ? o.z - 1 : o.z)); r = some(pairs(std, o.a, o.z)); }
        const same = l.map((c) => c.s).join() === r.map((c) => c.s).join();
        steps.push({ o, before, after: [new Map(mine), new Map(std)], had, l, r, same });
        if (!same) break;
      }
      return steps;
    }
    const title = (o) => (o.kind === 0 ? `insert ${o.a}→${o.z}` : o.kind === 3 ? `scan ${o.a}…${o.z}` : `${KIND[o.kind]} ${o.a}`);
    const words = (o) => (o.kind === 0 ? `insert ${o.a} with the value ${o.z}` : o.kind === 3 ? `scan from ${o.a} to ${o.z}` : `${KIND[o.kind]} ${o.a}`);
    function reason({ o, after, had, l, same }) {
      const stale = [...after[1]].find(([k, v]) => after[0].get(k) !== v);
      if (!same) return `**The answers differ.** ${bug === "erase" ? `${o.a} isn't in the map, but the map under test has answered \`true\`.` : bug === "scan" ? `The scan of the map under test has left out ${o.z}, the end of the range.` : `The map under test still has the old value of ${o.kind === 2 ? o.a : stale[0]}.`}`;
      if (o.kind === 0) return !had ? `Both maps answer \`true\`, since ${o.a} is a new key.` : `Both maps answer \`false\`, since ${o.a} was there already.${stale ? " But the map under test has kept its old value, which no answer has revealed yet." : ""}`;
      if (o.kind === 1) return had ? `Both maps answer \`true\`, since ${o.a} was there.` : `Both maps answer \`false\`, since ${o.a} isn't there.`;
      if (o.kind === 2) return had ? `Both maps find the value ${l[0].s}.` : `Neither map contains ${o.a}.`;
      return l[0].k == null ? "Both scans are empty." : `Both scans return the same ${plural(l.length, "pair")}.`;
    }
    function frames() {
      const steps = run(bytes), ops = decode(bytes), last = steps[steps.length - 1], out = [{ i: -1, say: "The harness reads the bytes as operations: 0 is insert, 1 is erase, 2 is find and 3 is scan. Both maps run them, and we compare the answers. You can click on a byte to add 1 to it.", ms: 1600 }];
      steps.forEach((s, i) => out.push({ i, s, maps: s.before, say: `${bytes[s.o.at] > 3 && steps.findIndex((q) => bytes[q.o.at] > 3) === i ? `The byte ${bytes[s.o.at]} is ${s.o.kind} modulo 4. Together with the next ones, it` : `The ${i ? "next" : "first"} bytes`} ${bytes[s.o.at] > 3 && steps.findIndex((q) => bytes[q.o.at] > 3) === i ? "means" : "mean"} **${words(s.o)}**.${i ? "" : " Both maps run this operation."}`, ms: i ? 700 : 1100 }, { i, s, cmp: true, maps: s.after, say: reason(s), ms: s.same ? (i ? 950 : 1200) : 1900 }));
      out.push({ i: steps.length, maps: last.after, saved: !last.same, say: last.same ? "**All of the answers are the same**, and this input finds nothing. libFuzzer would now change some of its bytes and try again." : `The harness returns \`false\`, and libFuzzer **saves the ${N} bytes** in a file. With this file, we can run the same operations again and look for the bug.` });
      return out.map((f) => ({ ...f, ops, steps }));
    }
    const dotAt = (i) => [30 + Math.floor(i / 8) * 6.5, SY + (i % 8) * 6.6];
    function draw(f, instant) {
      const list = [], P = 28.6, G = 7, x0 = W / 2 - (N * P + (f.ops.length - 1) * G) / 2, bx = (i, o) => x0 + (i + 0.5) * P + o * G, now = f.saved == null ? f.i : -1, maps = f.maps || [new Map(), new Map()], bad = f.cmp && !f.s.same;
      // The two answers that are on the stage. The last ones stay until the end.
      const ended = f.saved != null, turn = ended ? f.steps.length - 1 : now, see = ended || f.cmp ? f.steps[turn] : null;
      if (f.saved) list.push({ k: "file", t: "area", x: x0 - 9, y: TY - 20.5, w: N * P + (f.ops.length - 1) * G + 18, h: 41, r: 10, c: "is-bad" });
      f.ops.forEach((o, j) => {
        const mid = (bx(o.at, j) + bx(o.end - 1, j)) / 2, step = f.steps[j], judged = step && (j < f.i || (j === now && f.cmp)), tone = judged ? (step.same ? "" : "is-bad is-strong") : j === now ? "is-cur is-strong" : "";
        range(o.end - o.at, (q) => o.at + q).forEach((i) => list.push({ k: `b${tape}-${i}`, t: "cell", x: bx(i, j), y: TY, w: 27, h: 30, r: 6, s: bytes[i], f: bytes[i] > 99 ? 12 : 13.5, c: `is-pick ${j === now ? (bad ? "is-bad is-f" : "is-cur is-f") : judged && !step.same ? "is-bad is-f" : ""}`, o: judged && step.same && j !== now && !f.saved ? 0.55 : 1, z: j === now ? 0.6 : 0.2, g: j === now ? 0.45 : 0, ...(found && found.tape === tape ? { start: [...dotAt(found.i), 5, 5], hop: 30, delay: 0.012 * i, time: 0.8, ease: "io" } : {}), say: `Add 1 to the byte ${bytes[i]}` }));
        list.push({ k: `n${j}`, t: "text", x: mid, y: TY + 32, s: title(o), f: 11.5, c: tone, o: judged || j === now ? 1 : 0.7 });
        if (judged) list.push({ k: `j${j}`, t: "text", x: mid, y: TY + 48, s: step.same ? "==" : "!=", f: 13.5, c: `is-code ${step.same ? "is-ok" : "is-bad"}` });
        if (j === now) f.from = [mid, TY];
        if (j === Math.min(f.i, f.steps.length - 1)) f.here = mid;
      });
      ["map under test", "std::map"].forEach((name, side) => {
        const left = side ? W / 2 + 12 : W / 2 - 12 - PW, m = maps[side], other = maps[1 - side], keys = [...m.keys()].sort((p, q) => p - q), at = (q) => [left + 45 + (q % 5) * 75.5, PY + 66 + Math.floor(q / 5) * 40], o = f.s && f.s.o, pill = [left + PW - 74, PY + 22];
        list.push({ k: `p${side}`, t: "area", x: left, y: PY, w: PW, h: PH, r: 12 }, { k: `t${side}`, t: "text", x: left + 16, y: PY + 22, s: name, a: "start", f: 14, c: `is-strong ${side ? "is-code" : ""}` });
        keys.forEach((k, q) => {
          const wrong = !side && other.get(k) !== m.get(k), mine = o && (o.kind === 3 ? k >= o.a && k <= o.z : k === o.a);
          list.push({ k: `m${tape}-${side}-${k}`, t: "cell", x: at(q)[0], y: at(q)[1], w: 69, h: 31, r: 7, s: `${k}→${m.get(k)}`, f: 14, c: wrong ? "is-bad" : mine ? (f.cmp && o.kind > 1 ? "is-ok" : "is-cur") : "", start: pill, hop: 16, z: mine ? 0.5 : 0.25, g: mine || wrong ? 0.35 : 0 });
        });
        if (o) list.push({ k: `o${tape}-${now}-${side}`, t: "cell", x: pill[0], y: pill[1], w: 116, h: 27, r: 13.5, s: title(o), f: 13, c: "is-cur is-f", start: [f.from[0], f.from[1], 60, 27], hop: -10, z: 0.8, g: 0.4 });
        if (see) {
          const cells = side ? see.r : see.l, others = side ? see.l : see.r, w = cells.length > 6 ? 42 : cells[0].k != null && see.o.kind === 3 ? 58 : 66, whole = cells.length * (w + 2);
          cells.forEach((c, q) => list.push({ k: `a${tape}-${turn}-${side}-${q}`, t: "cell", x: side ? W / 2 + 26 + (q + 0.5) * (w + 2) : W / 2 - 26 - whole + (q + 0.5) * (w + 2), y: AY, w, h: 29, r: 7, s: c.s, f: w < 50 ? 11 : 14, c: see.same ? "is-ok" : others.some((d) => d.s === c.s) ? "" : "is-bad", start: c.k != null && m.has(c.k) ? at(keys.indexOf(c.k)) : [left + PW / 2, PY + PH - 20], hop: 10, delay: 0.1, z: 0.5, g: ended ? 0 : 0.3 }));
        }
      });
      if (see) list.push({ k: `e${tape}-${turn}`, t: "dot", x: W / 2, y: AY, r: 16, s: see.same ? "==" : "!=", f: 14, c: `${see.same ? "is-ok" : "is-bad"} is-f`, start: [W / 2, AY, 2, 2], delay: 0.35, z: 0.8, g: ended ? 0.2 : see.same ? 0.3 : 0.9 });
      if (found) list.push({ k: `ring${found.tape}`, t: "dot", x: dotAt(found.i)[0], y: dotAt(found.i)[1], r: 7, c: "is-ring is-bad", g: 0 });
      list.push({ k: "many", t: "text", x: 26, y: SY - 17, s: "1,000 random inputs", a: "start", f: 12.5 });
      board.draw(list, instant);
      ui.setCaption(f.say);
    }
    const player = new Player(fig, { frames: frames(), interval: 900, apply(f, i, instant) { this.interval = f.ms || 900; draw(f, instant && !soft); if (!soft) follow(board, f.here || 0, instant); } });
    function again(play, keep = false) { soft = true; player.touched = true; player.setFrames(frames(), keep); soft = false; if (play) player.play(); }
    // The points: one for each random input, in columns of 8.
    function rest() { clearTimeout(later); found = null; const all = range(RUNS, dotAt); cloud.set({ x: all.map((p) => p[0] / W), y: all.map((p) => p[1] / H), c: all.map(() => 0), size: all.map(() => 1) }, { instant: true }); show([["inputs with different answers", "–"], ["first one", "–"]]); }
    function many() {
      rest();
      const all = range(RUNS, dotAt), tries = range(RUNS, () => range(N, () => Math.floor(rand() * (most + 1)))), wrong = tries.map((b) => !run(b).pop().same), n = wrong.filter(Boolean).length, first = wrong.indexOf(true), c = wrong.map((w) => (w ? 2 : 1)), size = wrong.map((w) => (w ? 1.7 : 1));
      player.touched = true;
      player.pause();
      cloud.set({ x: all.map((p, i) => (60 + ((i * 7919) % 746)) / W), y: all.map(() => TY / H), c, size }, { instant: true });
      cloud.set({ x: all.map((p) => p[0] / W), y: all.map((p) => p[1] / H), c, size, delay: all.map((p, i) => i / RUNS) }, { time: 1.9 });
      const say = !n ? (bug === "none" ? "All of the 1,000 inputs get the **same answers** from both maps. This doesn't prove that the map is correct, only that these inputs can't find a mistake." : "**None of the 1,000 inputs** finds the bug. With such large random numbers, hardly any key occurs twice.")
        : `**${n} of the 1,000 inputs** ${n === 1 ? "finds" : "find"} the bug.${most > 7 && bug !== "erase" ? " The others miss it, since a large random number hardly ever occurs twice." : ""} ${n === 1 ? "This one" : "The first of them"} is now in the row at the top, and you can play it.`;
      ui.setCaption("The harness runs 1,000 random inputs on both maps. A green point stands for the same answers and a red one for different answers.");
      later = setTimeout(() => {
        show([["inputs with different answers", `${n} of 1,000`, n ? "is-bad" : "is-ok"], ["first one", n ? `no. ${comma(first + 1)}` : "none"]]);
        if (n) { bytes = tries[first]; tape++; found = { i: first, tape }; again(false); }
        ui.setCaption(say);
      }, reduced.matches ? 0 : 2000);
    }
    const T = tools(ui);
    T.button("Try 1,000 inputs", many, "is-primary");
    T.button("Flip some bits", () => { rest(); range(3, () => 0).forEach(() => { bytes[Math.floor(rand() * N)] ^= 1 << Math.floor(rand() * 3); }); again(true); });
    T.toggle("Random numbers", [[7, "0 to 7"], [255, "0 to 255"]], most, (v) => { most = v; many(); });
    T.toggle("Map under test", [["none", "correct"], ["scan", "scan leaves out the end"], ["value", "insert keeps the old value"], ["erase", "erase says yes"]], bug, (v) => { bug = v; rest(); again(true); });
    board.pick((key) => { const m = key.match(/^b\d+-(\d+)$/); if (!m) return; rest(); bytes[+m[1]] = (bytes[+m[1]] + 1) % 256; again(false, true); });
    rest();
    player.playWhenVisible(1500);
  });

  /* ============================================ how many keys are less than x?

     The line below shows the order that the compare uses. A signed compare takes the numbers with the top bit for negative. */
  register("node-search", (fig) => {
    const W = 866, H = 340, KEYS = [3, 8, 12, 19, 23, 31, 36, 40, 47, 52, 58, 61, 67, 72, 80, 91], KY = 42, XY = 86, BY = 124, DY = 272, AX = 292;
    let large = false, isa = "avx2", flip = true, x = 50, soft = false;
    const ui = frame(fig, { title: "Counting the keys less than x" });
    const board = new Board(ui, W, H, { min: 770, grow: 1.1 });
    const show = facts(ui.stage);
    const lanes = () => (isa === "avx2" ? 4 : 8), signed = () => isa === "avx2", big = (i) => large && i > 11;
    const P = 43.6, kx = (i) => 49 + i * P + Math.floor(i / lanes()) * 11;
    // Each half of the line has the numbers with the same top bit.
    const half = (top) => (signed() && !flip ? !top : top), lx = (v, top) => (half(top) ? 450 : 40) + v * 3.76;
    const less = (i) => lx(KEYS[i], big(i)) < lx(x, false), truth = (i) => !big(i) && KEYS[i] < x, count = (test) => range(16, test).filter(Boolean).length;
    function frames() {
      const n = lanes(), all = 16 / n, name = signed() ? "AVX2" : "AVX-512", out = [{ g: -1, say: `The number of keys less than x tells us the place of x in the node. Since an ${name} register holds ${n} keys, the 16 keys of this node require ${all} compares.`, ms: 1300 }];
      for (let g = 0; g < all; g++) {
        const same = "All of the other keys go through the same two steps, even if none of them can be less than x any more.";
        out.push({ g, say: g ? same : `The first ${n} keys are in one register, and another one contains ${n} copies of x.${signed() && flip ? " We've flipped the top bit of all of them." : ""}`, ms: g ? 700 : 1100 });
        out.push({ g, on: true, say: g ? same : `A single ${signed() ? "signed" : "unsigned"} compare sets a lane to 1 if its key is less than x. The number of these lanes is added to the count.`, ms: g ? 900 : 1200 });
      }
      const got = count(less), right = count(truth), keys = (k) => (k === 1 ? "one key is" : `${k} keys are`);
      out.push({ g: all, end: true, say: got === right ? `**${got ? `${keys(got)[0].toUpperCase()}${keys(got).slice(1)}` : "No key is"} less than x.** Since no branch depends on the keys, the CPU can't make a wrong guess. In a node of 64 keys, this search took ${signed() ? 17 : 14.5} ns, compared to 52 ns for \`std::lower_bound\`.` : `**The count is ${got}, although only ${keys(right)} less than x.** The keys from 2⁶³ on have their top bit set, and a signed compare takes them for negative numbers. Flipping the top bits first repairs the order.` });
      return out;
    }
    function draw(f, instant) {
      const n = lanes(), list = [], of = (i) => Math.floor(i / n), now = (i) => of(i) === f.g, done = (i) => f.end || of(i) < f.g || (now(i) && f.on), tone = (i) => (!done(i) ? "" : !less(i) ? "" : truth(i) ? "is-ok" : "is-bad"), px = lx(x, false), got = range(16, (i) => done(i) && less(i)).filter(Boolean).length, wrong = range(16, (i) => done(i) && less(i) !== truth(i)).some(Boolean);
      // the line of all numbers, and the part of it that the compare calls less than x
      list.push({ k: "less", t: "area", x: 28, y: DY - 24, w: px - 28, h: AX - DY + 24, r: 4, c: "is-ok", o: 0.75 }, { k: "axis", t: "line", x: 28, y: AX, x2: 838, y2: AX, c: "is-axis" }, { k: "mid", t: "line", x: 433, y: AX - 44, x2: 433, y2: AX + 7, c: "is-dash" });
      const ends = signed() ? ["−2⁶³", "0", "2⁶³ − 1"] : ["0", "2⁶³", "2⁶⁴ − 1"], low = half(false) ? 1 : 0;
      [[28, "start"], [433, "middle"], [838, "end"]].forEach(([a, at], i) => list.push({ k: `e${i}`, t: "text", x: a, y: AX + 18, s: ends[i], a: at, c: "is-num", f: 12.5 }));
      ["keys below 2⁶³", "keys from 2⁶³ on"].forEach((s, i) => list.push({ k: `h${i}`, t: "text", x: (i ^ low) ? 640 : 228, y: AX + 18, s, f: 12.5, c: i && low && large ? "is-bad" : "" }));
      list.push({ k: "order", t: "text", x: 433, y: AX + 39, s: `the order of the ${!signed() ? "unsigned compare" : flip ? "signed compare, with the top bits flipped" : "signed compare"}`, f: 12.5 });
      // the register
      if (f.g >= 0 && !f.end) {
        range(n, (j) => f.g * n + j).forEach((i) => list.push({ k: `l${i}`, t: "line", x: kx(i), y: BY + 15, x2: lx(KEYS[i], big(i)), y2: DY - 9, c: `${f.on ? tone(i) : "is-cur"}`, o: 0.75, g: 0.15 }));
        list.push({ k: "reg", t: "area", x: kx(f.g * n) - P / 2 - 5, y: KY - 25, w: n * P + 10, h: XY - KY + 47, r: 10, c: "is-cur" });
        range(n, (j) => list.push({ k: `x${j}`, t: "cell", x: kx(f.g * n + j), y: XY, w: 40, h: 28, r: 7, s: x, f: 14, c: "is-cur is-f", start: [px, DY - 48], hop: 10, z: 0.6, g: 0.3 }));
      }
      KEYS.forEach((v, i) => {
        list.push({ k: `k${i}`, t: "cell", x: kx(i), y: KY, w: 40, h: 34, r: 7, s: big(i) ? `2⁶³+${v}` : v, f: big(i) ? 10.5 : 15, c: now(i) && !f.on ? "is-cur" : tone(i), z: now(i) ? 0.5 : 0.25, g: now(i) || (done(i) && less(i) && !truth(i)) ? 0.4 : 0 });
        if (done(i)) list.push({ k: `b${i}`, t: "text", x: kx(i), y: BY, s: less(i) ? "1" : "0", f: 17, c: `is-num ${less(i) ? `is-strong ${tone(i)}` : ""}`, o: less(i) ? 1 : 0.5, start: [kx(i), XY], delay: 0.12 });
        list.push({ k: `d${i}`, t: "dot", x: lx(v, big(i)), y: DY, r: 5.5, c: now(i) && !f.on ? "is-cur is-f" : tone(i) ? `${tone(i)} is-f` : "is-c7", hop: 34, g: now(i) || (done(i) && less(i) && !truth(i)) ? 0.6 : 0 });
        if (now(i) && f.on && less(i)) list.push({ k: `f${i}`, t: "dot", x: 806, y: 62, r: 6, c: `${tone(i)} is-f`, start: [kx(i), BY], hop: 24, delay: 0.3, time: 0.5, ease: "io", g: 0.8 });
      });
      list.push({ k: "count", t: "dot", x: 806, y: 62, r: 30, s: got, f: 24, c: f.end ? (wrong ? "is-bad is-f" : "is-ok is-f") : wrong ? "is-bad" : f.g >= 0 ? "is-cur" : "", z: 0.6, g: f.end ? 0.8 : 0.15 }, { k: "ct", t: "text", x: 806, y: 108, s: "count", f: 13, c: "is-strong" });
      const cut = got < 16 ? kx(got) - P / 2 - (got && got % n === 0 ? 5.5 : 0) : kx(15) + P / 2;
      if (f.end) list.push({ k: "place", t: "line", x: cut, y: KY - 26, x2: cut, y2: KY + 26, c: `${wrong ? "is-bad" : "is-cur"} is-bold`, g: 0.5 });
      list.push({ k: "xl", t: "line", x: px, y: DY - 35, x2: px, y2: AX + 3, c: "is-cur is-bold", g: 0.3 }, { k: "x", t: "cell", x: px, y: DY - 48, w: 66, h: 27, r: 13.5, s: `x = ${x}`, f: 14, c: "is-cur is-f is-grab", z: 0.8, g: 0.35, say: "Move x" });
      board.draw(list, instant);
      show([["compares", `${Math.max(0, Math.min(16 / n, f.end ? 16 / n : f.g + (f.on ? 1 : 0)))} of ${16 / n}`], ["keys less than x", count(truth)]]);
      ui.setCaption(f.say);
    }
    const player = new Player(fig, { frames: frames(), interval: 1000, apply(f, i, instant) { this.interval = f.ms || 1000; draw(f, instant && !soft); if (!soft) follow(board, f.end ? W : f.g < 0 ? 0 : kx((f.g + 0.5) * lanes() - 0.5), instant); } });
    // A change keeps the step, or the last step if the number of steps changes.
    function change() {
      const end = player.i === player.frames.length - 1;
      player.touched = true;
      soft = true;
      player.setFrames(frames(), true);
      if (end) player.go(player.frames.length - 1);
      soft = false;
    }
    const T = tools(ui);
    const slide = T.slider("x", { min: 0, max: 100, step: 1, value: x }, (v) => { x = v; change(); });
    T.toggle("SIMD", [["avx2", "AVX2: 4 per compare"], ["avx512", "AVX-512: 8 per compare"]], isa, (v) => { isa = v; group.querySelectorAll("button").forEach((b) => { b.disabled = !signed(); }); change(); });
    T.toggle("Keys", [[false, "small"], [true, "some ≥ 2⁶³"]], large, (v) => { large = v; change(); });
    T.toggle("AVX2", [[true, "flip the top bit"], [false, "no flip"]], flip, (v) => { flip = v; change(); });
    const group = T.box.lastElementChild;
    board.drag((key, a) => { const v = Math.max(0, Math.min(100, Math.round((a - lx(0, false)) / 3.76))); if (v !== x) { x = v; slide.set(x); change(); } });
    player.playWhenVisible(1500);
  });

  /* ============================================ how full are the pages? */
  register("fill-factor", (fig) => {
    const CAP = 8, N = 320, W = 866, H = 300, X0 = 26, X1 = 740, QY = 18, BASE = 284, U = 24, TINTS = 32;
    const NAME = { random: "random", up: "increasing" };
    let order = "random", side, marks = new Map(), born = new Map(), say = "", timer = 0, left = [], touched = false, pure = true;
    const ui = frame(fig, { title: "The leaves of a growing tree" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    onPaper(() => { if (touched) return; finish(); if (now().wait.length) { insertAll(); finish(); } draw(true); });   // paper shows the end of the film
    const cloud = new Points(board, [0, 0, W, H], { palette: range(TINTS, (i) => ramp(i / (TINTS - 1))), size: 7, arc: 0.18 });
    const show = facts(ui.stage);
    // Both orders grow a tree at the same time. The drawing shows one of them, and the average of the other is a line.
    const reset = () => { side = Object.fromEntries(["random", "up"].map((kind) => { const rand = rng(26), wait = range(N); if (kind === "random") shuffle(wait, rand); return [kind, { tree: new Tree(CAP), wait, rand }]; })); pure = true; clear(); };
    const clear = () => { marks = new Map(); born = new Map(); };
    const now = () => side[order], leaves = (t) => t.levels().pop(), average = (t) => (t.size ? t.size / leaves(t).length : 0), percent = (t) => Math.round((100 * average(t)) / CAP - 0.01);   // 5 of 8 keys are 62 %, as in the text
    function note(e, count) {
      if (e.at.children) return;
      if (e.type === "insert") marks.set(e.at.id, marks.get(e.at.id) || "is-cur");
      else if (e.type === "split" || e.type === "root") { marks.set(e.at.id, "is-c0"); marks.set(e.other.id, "is-c0"); born.set(e.other.id, e.at.id); count.split++; }
      else if (e.type === "borrow" || e.type === "merge") { marks.set(e.at.id, "is-c1"); count[e.type]++; }
    }
    // Does the same to both trees, but only the one in the drawing is marked.
    function insert(n) {
      const count = { split: 0, keys: 0 };
      for (const s of Object.values(side)) for (let i = 0; i < n && s.wait.length; i++) for (const e of s.tree.insert(s.wait.shift())) { if (s !== now()) continue; note(e, count); if (e.type === "insert") count.keys++; }
      return count;
    }
    function erase(n) {
      const count = { borrow: 0, merge: 0, keys: 0 };
      for (const s of Object.values(side)) for (const k of shuffle(s.tree.keys(), s.rand).slice(0, n)) { s.wait.push(k); if (s === now()) count.keys++; for (const e of s.tree.erase(k)) if (s === now()) note(e, count); }
      return count;
    }
    function draw(instant) {
      const { tree, wait } = now(), list = [], cols = tree.size ? leaves(tree) : [tree.root], P = Math.min(26, (X1 - X0) / cols.length), top = BASE - CAP * U, at = new Map(cols.map((p, i) => [p.id, X0 + i * P])), Y = (v) => BASE - v * U;
      cols.forEach((p) => {
        const x = at.get(p.id) + 1, w = P - 2, from = at.has(born.get(p.id)) ? at.get(born.get(p.id)) + 1 : null, c = marks.get(p.id) || "";
        list.push({ k: `o${p.id}`, t: "area", x, y: top, w, h: CAP * U, r: 3, c: "is-line", o: 0.55, ...(from == null ? {} : { start: [from, top, w, CAP * U] }) });
        list.push({ k: `f${p.id}`, t: "area", x, y: Y(p.keys.length), w, h: Math.max(0.5, p.keys.length * U), r: 3, c, ...(from == null ? {} : { start: [from, Y(p.keys.length), w, p.keys.length * U] }) });
      });
      // the lines, and their names on the right
      const other = order === "random" ? "up" : "random", own = average(tree), its = average(side[other].tree), names = [[CAP, "full: 8 keys", ""], [CAP / 2, "at least 4 keys", ""]];
      list.push({ k: "full", t: "line", x: X0, y: Y(CAP), x2: X1 + 8, y2: Y(CAP), c: "is-hair" }, { k: "least", t: "line", x: X0, y: Y(CAP / 2), x2: X1 + 8, y2: Y(CAP / 2), c: "is-dash" });
      if (tree.size) {
        list.push({ k: "its", t: "line", x: X0, y: Y(its), x2: X1 + 8, y2: Y(its), c: "is-dash is-c7", o: 0.8 }, { k: "own", t: "line", x: X0, y: Y(own), x2: X1 + 8, y2: Y(own), c: "is-cur is-bold", g: 0.35 });
        names.push([own, `${NAME[order]} ${percent(tree)} %`, "is-cur is-strong"], [its, `${NAME[other]} ${percent(side[other].tree)} %`, ""]);
      }
      // Names that would touch each other move apart.
      names.sort((a, b) => b[0] - a[0]);
      const ys = names.map(([v]) => Y(v));
      for (let r = 0; r < 12; r++) for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] < 17) { const d = (17 - ys[i] + ys[i - 1]) / 2; ys[i] += d; ys[i - 1] -= d; }
      names.forEach(([, s, c], i) => list.push({ k: `n${s.split(/[ :]/)[0]}`, t: "text", x: X1 + 18, y: ys[i], s, a: "start", f: 13, c }));
      list.push({ k: "next", t: "text", x: X1 + 18, y: QY + 2, s: wait.length ? "the next keys" : "no keys left", a: "start", f: 13 });
      board.draw(list, instant);
      const x = new Array(N), y = new Array(N), size = new Array(N), big = Math.min(1.8, (P * 0.8) / 7);
      cols.forEach((p) => p.keys.forEach((k, i) => { x[k] = (at.get(p.id) + P / 2) / W; y[k] = Y(i + 0.5) / H; size[k] = big; }));
      wait.forEach((k, i) => { const q = N - wait.length + i; x[k] = (X0 + (Math.floor(q / 2) + 0.5) * ((X1 - X0) / (N / 2))) / W; y[k] = (QY + (q % 2) * 4.7) / H; size[k] = 0.57; });
      cloud.set({ x, y, c: range(N, (k) => Math.floor((k * TINTS) / N)), size }, { time: 0.75, instant });
      show([["keys", tree.size], ["leaves", tree.size ? cols.length : 0], ["full leaves would need", Math.ceil(tree.size / CAP)], ["levels", tree.height]]);
      ui.setCaption(say);
    }
    // A film is a list of steps. The next action finishes the one that runs.
    function finish() { clearTimeout(timer); left.splice(0).forEach((f) => f()); }
    function run(steps, ms) {
      finish();
      left = steps;
      if (reduced.matches) { finish(); draw(true); return; }
      const next = () => { if (!left.length) return; left.shift()(); draw(false); timer = setTimeout(next, ms); };
      next();
    }
    const begin = () => { reset(); follow(board, 0); say = `Every column is a leaf with room for 8 keys, and every point is a key, with a colour that depends on its size. The next keys are waiting at the top, in ${order === "random" ? "random" : "increasing"} order.`; };
    const none = () => { say = "All of the 320 keys are in the tree. You can erase some of them or start again."; };
    function insertAll() {
      finish();
      if (!now().wait.length) { run([none], 0); return; }
      const steps = Math.ceil(now().wait.length / 16);
      run([...range(steps, () => () => { clear(); insert(16); say = "The keys fall into their leaves. If a leaf is already full, the next key splits it into two leaves with 5 and 4 keys (orange)."; }), () => {
        clear();
        say = !pure ? `All of the 320 keys are back in the tree, and the leaves are **${percent(now().tree)} % full**.` : order === "random" ? `With keys in random order, the leaves are **${percent(now().tree)} % full** in the end. After a split, both halves have room again, and later keys fall into both of them.` : `With increasing keys, the leaves are only **${percent(now().tree)} % full** in the end. Every new key goes to the last leaf, which means that the 5 keys left behind by a split never get any company.`;
        follow(board, W);                                              // the names of the lines are on the right
      }], 420);
    }
    function insertOne() {
      finish();
      if (!now().wait.length) { run([none], 0); return; }
      const key = now().wait[0], other = Object.values(side).find((s) => s !== now()), it = now().tree.insert(now().wait.shift());
      if (other.wait.length) all(other.tree.insert(other.wait.shift()));
      clear();
      let e;
      do e = it.next().value; while (e.type !== "insert");
      note(e, {});
      const first = () => { say = e.full ? "The next key falls into a full leaf, which now has 9 keys." : "The next key falls into a leaf that still has room for it."; };
      if (!e.full) { run([() => { first(); all(it); }], 0); return; }
      run([first, () => { const count = { split: 0 }; for (const step of it) note(step, count); say = `The leaf **splits**: 5 keys stay, and 4 move to a new leaf.${order === "up" ? " Since all later keys are larger, none of them will go to the left one." : ""}`; }], 1100);
    }
    const T = tools(ui), press = (fn) => () => { touched = true; fn(); };
    T.button("Insert all", press(insertAll), "is-primary");
    T.button("Insert 20", press(() => run([() => { if (!now().wait.length) { none(); return; } clear(); const c = insert(20); say = `With ${plural(c.keys, "more key")}, ${c.split === 1 ? "one leaf has" : c.split ? `${c.split} leaves have` : "no leaf has"} split${c.split ? " (orange)" : ""}.`; }], 0)));
    T.button("Insert 1", press(insertOne));
    T.button("Erase 20", press(() => run([() => { if (!now().tree.size) { say = "The tree is empty."; return; } clear(); pure = false; const c = erase(20); say = `${plural(c.keys, "random key")} ${c.keys === 1 ? "is" : "are"} gone. A leaf with fewer than 4 keys borrows one from a neighbour or merges with it (turquoise). This time, ${c.borrow ? `${plural(c.borrow, "leaf", "leaves")} ${c.borrow === 1 ? "has" : "have"}` : "no leaf has"} borrowed a key${c.merge ? ` and ${plural(c.merge, "pair")} of leaves ${c.merge === 1 ? "has" : "have"} merged` : ""}.`; }], 0)));
    T.button("Bulk load", press(() => run([() => {
      clear();
      pure = false;
      for (const s of Object.values(side)) { if (!s.tree.size) s.wait = []; s.tree = bulk(CAP, s.tree.size ? s.tree.keys() : range(N)); }
      say = `The bulk load gets the same ${now().tree.size} keys in sorted order and fills the leaves from left to right. **Every leaf is full** in the end${now().tree.size % CAP ? ", except that the last ones may share their keys so that none has fewer than 4" : ""}.`;
    }], 0)));
    T.button("Reset", press(() => run([begin], 0)));
    T.toggle("Keys come", [["random", "in random order"], ["up", "in increasing order"]], order, (o) => { finish(); touched = true; order = o; begin(); insertAll(); });
    begin();
    insert(96);
    clear();
    draw(true);
    onView(fig, () => setTimeout(() => { if (!touched) insertAll(); }, 1600));
  });

  /* ============================================ how do threads build the tree together? */
  register("bulk-load", (fig) => {
    const CAP = 4, W = 866, H = 330, S = 24.5, PITCH = 107, YA = 290, YT = 238, Y = [190, 108, 34], WORD = ["", "One thread fills", "Two threads fill", "Three threads fill", "Four threads fill"];
    let n = 29, threads = 3, soft = false;
    const ui = frame(fig, { title: "A tree built by several threads" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    follow(board, W / 2, true);
    const show = facts(ui.stage);
    // The tree of bulk_load, from the leaves up, with the place of each page and of each key.
    function plan() {
      const levels = bulk(CAP, range(n, (i) => 2 + 3 * i)).levels().reverse(), L = levels[0].length, x = new Map(), at = new Map();
      levels[0].forEach((p, l) => { x.set(p, W / 2 + (l - (L - 1) / 2) * PITCH); p.keys.forEach((k, j) => at.set(k, x.get(p) + (j - 1.5) * S)); });
      levels.slice(1).forEach((level) => level.forEach((p) => x.set(p, (x.get(p.children[0]) + x.get(p.children[p.children.length - 1])) / 2)));
      return { levels, x, at, per: levels.map((l) => Math.ceil(l.length / threads)) };
    }
    function frames() {
      const p = plan(), L = p.levels[0].length, sizes = p.levels[0].map((l) => l.keys.length), shared = n % CAP === 1, up = p.levels.length - 1, one = threads === 1, busy = Math.ceil(L / p.per[0]);
      const out = [{ round: 0, up: 0, say: `Before any leaf is filled, we already know the sizes of all of them: ${n} sorted keys make ${L} leaves.${shared ? ` The last two share ${sizes[L - 2] + sizes[L - 1]} keys, since a leaf with a single key would be too small.` : ""}`, ms: 1500 }];
      for (let r = 1; r <= p.per[0]; r++) out.push({ round: r, up: 0, ms: 1100, say: one ? "**One thread** fills all of the leaves, copying their keys and linking every leaf to the next one." : r === 1 ? `**${WORD[busy].replace(/ fills?$/, "")}** ${busy === 1 ? "fills" : "fill"} the leaves at the same time. Every thread copies the keys of its own run of leaves and is the first to touch these pages.${busy < threads ? ` For the other ${threads - busy === 1 ? "thread" : "threads"}, there's no leaf left.` : ""}` : "No leaf requires anything from another one. For this reason, the threads never wait for each other." });
      for (let u = 1; u <= up; u++) out.push({ round: p.per[0], up: u, ms: 1500, say: u < up ? `A page of the next level gets the largest key of every leaf below it, except for the last one.${one ? "" : " These pages don't depend on each other either."}` : `${up > 1 ? "The root is built in the same way." : "The root gets the largest key of every leaf, except for the last one."} On our machine, 16 million keys took 187 ms with one thread and **81 ms with four**.` });
      return out.map((f) => ({ ...f, p }));
    }
    function draw(f, instant) {
      const { levels, x, at, per } = f.p, list = [], L = levels[0].length, owner = (d, i) => Math.floor(i / per[d]), done = (d, i) => (d ? d <= f.up : i - owner(0, i) * per[0] < f.round), fresh = (d, i) => (d ? d === f.up : !f.up && i - owner(0, i) * per[0] === f.round - 1);
      levels.forEach((level, d) => level.forEach((p, i) => {
        const cx = x.get(p), on = done(d, i), c = on ? `is-c${owner(d, i)}` : "";
        if (d && on) p.children.forEach((q, j) => list.push({ k: `e${d}-${i}-${j}`, t: "line", x: cx + (j - 2) * S, y: Y[d] + 18, x2: x.get(q), y2: Y[d - 1] - 18, c: fresh(d, i) ? `is-c${owner(d, i)} is-bold` : "", g: fresh(d, i) ? 0.2 : 0, start: [cx, Y[d]] }));
        if (!d && i + 1 < L) list.push({ k: `n${i}`, t: "line", x: cx + 2 * S + 3, y: Y[0], x2: cx + PITCH - 2 * S - 3, y2: Y[0], head: 5, c: on ? `is-c${owner(0, i)} is-bold` : "is-dash", g: 0 });
        list.push({ k: `p${d}-${i}`, t: "area", x: cx - 2 * S - 3, y: Y[d] - 18, w: 4 * S + 6, h: 36, r: 9, c });
        range(CAP - (on ? p.keys.length : 0), (q) => CAP - 1 - q).forEach((j) => list.push({ k: `s${d}-${i}-${j}`, t: "area", x: cx + (j - 2) * S + 2, y: Y[d] - 12, w: S - 4, h: 24, r: 5, c: "is-line", o: !d && j >= p.keys.length ? 0.35 : 0.7 }));
        if (on) p.keys.forEach((k, j) => list.push({ k: `k${d}-${k}`, t: "cell", x: cx + (j - 1.5) * S, y: Y[d], w: S - 2, h: 27, r: 6, s: k, f: 13, c: `is-c${owner(d, i)}`, start: d ? [at.get(k), Y[0]] : [at.get(k), YA], hop: d ? 26 : 0, delay: fresh(d, i) ? 0.12 + 0.09 * j : 0, z: fresh(d, i) ? 0.6 : 0.25, g: fresh(d, i) ? 0.45 : 0 }));
      }));
      levels[0].forEach((p, i) => p.keys.forEach((k) => list.push({ k: `a${k}`, t: "cell", x: at.get(k), y: YA, w: S - 2, h: 27, r: 6, s: k, f: 13, o: done(0, i) ? 0.45 : 1, g: 0 })));
      list.push({ k: "sorted", t: "text", x: at.get(2) - 11, y: YA + 27, s: "the sorted keys", a: "start", f: 13 });
      // Each thread stands below the leaf that it fills, or beside the page that it builds.
      range(threads, (t) => {
        const d = f.up, own = levels[d].map((p, i) => [p, i]).filter(([, i]) => owner(d, i) === t), busy = own.some(([, i]) => fresh(d, i)), [p] = own.length ? own[Math.max(0, Math.min(own.length, d ? 1 : f.round) - 1)] : [];
        const rest = d ? [W / 2 + (t - (threads - 1) / 2) * 60, YT] : [W - 34 - (threads - 1 - t) * 36, YT], [a, b] = !p ? rest : d ? [x.get(p) + 2 * S + 24, Y[d]] : [x.get(p), YT];
        list.push({ k: `t${t}`, t: "dot", x: a, y: b, r: 14, s: t, f: 14, c: `is-c${t} is-f`, o: busy || (p && !f.round) ? 1 : 0.35, g: busy ? 0.8 : 0, z: 0.6 });
      });
      board.draw(list, instant);
      show([["leaves filled", `${range(L, (i) => done(0, i)).filter(Boolean).length} of ${L}`], ["steps for the leaves", per[0]], ["with one thread", L]]);
      ui.setCaption(f.say);
    }
    const player = new Player(fig, { frames: frames(), interval: 1100, apply(f, i, instant) { this.interval = f.ms; draw(f, instant && !soft); } });
    const again = (play) => { soft = true; player.touched = true; player.setFrames(frames()); soft = false; if (play) player.play(); };
    const T = tools(ui);
    T.slider("Threads", { min: 1, max: 4, step: 1, value: threads }, (v) => { threads = v; again(true); });
    T.slider("Keys", { min: 5, max: 32, step: 1, value: n }, (v) => { n = v; again(false); });
    player.playWhenVisible(1500);
  });
})();
