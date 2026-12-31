/* Figures for chapter 17: cache lines, SIMD lanes, two layouts of an image, Amdahl's law, a data race, false
   sharing, and a parallel prefix sum. Each of them runs the loops of the chapter on small data. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame } = V;
  const { Board, tools, facts, onView, range, comma, plural, curve, rng } = V.kit;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------------------------------------------------------- cache lines */
  register("cache-lines", (fig) => {
    // The same 64 values in two orders, through two small caches. A step is one read in both loops.
    const ROWS = 4, COLS = 16, MISS = 80, W = 880, H = 376, CW = 24, X0 = [44, 492], NAMES = ["row by row", "column by column"], KIND = [5, 0, 1, 6], BX = 150, BW = 590;
    const ORDER = [range(64, (i) => [i >> 4, i & 15]), range(64, (i) => [i & 3, i >> 2])];
    const ui = frame(fig, { title: "Cache lines: row-major vs column-major" });
    const board = new Board(ui, W, H, { min: 640 });
    const X = (s, c) => X0[s] + CW * (c + 0.5), Y = (r) => 62 + 27 * r, S = (i) => 206 + 27 * i;
    let cap = 2, runs = [];
    // An access to a cache with `cap` lines. The line that wasn't used for the longest time makes room.
    function run(order) {
      const slots = Array(cap).fill(null), used = Array(cap).fill(-1), seen = new Set(), out = [];
      let ns = 0, misses = 0;
      order.forEach(([line, col], i) => {
        let at = slots.findIndex((q) => q && q.line === line);
        const hit = at >= 0, old = seen.has(line);
        let gone = null;
        if (!hit) { at = used.indexOf(Math.min(...used)); gone = slots[at]; slots[at] = { line, load: ++misses }; }
        used[at] = i;
        seen.add(line);
        ns += hit ? 1 : MISS;
        out.push({ line, col, hit, at, gone: gone && gone.line, old, ns, misses, slots: slots.slice() });
      });
      return out;
    }
    function draw(i, instant) {
      const L = [];
      runs.forEach((all, s) => {
        const q = i ? all[i - 1] : { slots: Array(cap).fill(null), ns: 0, misses: 0 };
        L.push({ k: `n${s}`, t: "text", x: X0[s], y: 14, a: "start", s: NAMES[s], c: "is-strong", f: 15 });
        L.push({ k: `mm${s}`, t: "text", x: X0[s], y: 37, a: "start", s: "main memory", f: 12 });
        for (let r = 0; r < ROWS; r++) {
          L.push({ k: `ln${s}${r}`, t: "text", x: X0[s] - 7, y: Y(r), a: "end", s: `line ${r}`, c: "is-tick" });
          for (let c = 0; c < COLS; c++) {
            const now = i && q.line === r && q.col === c, done = ORDER[s].findIndex((e) => e[0] === r && e[1] === c) < i;
            L.push({ k: `m${s}-${r}-${c}`, t: "cell", x: X(s, c), y: Y(r), w: 22, h: 22, r: 4, s: String(16 * r + c), f: 10, c: now ? (q.hit ? "is-ok" : "is-bad is-f") : `is-c${KIND[r]}`, o: done && !now ? 0.38 : 1, g: now ? 0.3 : 0, z: now ? 0.6 : 0.15 });
          }
        }
        L.push({ k: `ca${s}`, t: "text", x: X0[s], y: 181, a: "start", s: "cache", f: 12 });
        if (i) L.push({ k: `st${s}-${q.hit}`, t: "text", x: X0[s] + CW * COLS, y: 181, a: "end", s: q.hit ? "hit, 1 ns" : `miss, ${MISS} ns`, c: q.hit ? "is-strong is-ok" : "is-strong is-bad", f: 13 });
        for (let j = 0; j < ROWS; j++) L.push({ k: `sl${s}${j}`, t: "area", x: X0[s] - 2, y: S(j) - 13, w: CW * COLS + 4, h: 26, r: 6, c: j < cap ? "" : "is-line is-dash", o: j < cap ? 1 : 0.35, g: 0, z: 0 });
        q.slots.forEach((e, j) => {
          if (!e) return;
          for (let c = 0; c < COLS; c++) {
            const now = q.at === j && q.col === c;
            L.push({ k: `c${s}-${e.load}-${c}`, t: "cell", x: X(s, c), y: S(j), w: 22, h: 22, r: 4, s: String(16 * e.line + c), f: 10, c: now ? "is-ok is-f" : `is-c${KIND[e.line]} is-f`, start: [X(s, c), Y(e.line)], delay: 0.004 * c, time: 0.4, ease: "io", g: now ? 0.3 : 0.05, z: now ? 0.7 : 0.25 });
          }
        });
        // Both times on the same scale. The red part is waiting for the main memory.
        const y = 329 + 28 * s, scale = BW / (64 * MISS), slow = q.misses * MISS * scale, fast = (q.ns - q.misses * MISS) * scale;
        L.push({ k: `bn${s}`, t: "text", x: BX - 12, y, a: "end", s: NAMES[s], c: "is-strong", f: 13 });
        L.push({ k: `br${s}`, t: "area", x: BX, y: y - 8, w: BW, h: 16, r: 4, c: "is-soft", g: 0, z: 0 });
        if (slow) L.push({ k: `bs${s}`, t: "cell", x: BX + slow / 2, y, w: slow, h: 16, r: 3, c: "is-bad is-f", g: 0.05, z: 0.2 });
        if (fast) L.push({ k: `bf${s}`, t: "cell", x: BX + slow + fast / 2, y, w: Math.max(1, fast), h: 16, r: 1, c: "is-ok is-f", g: 0.05, z: 0.2 });
        L.push({ k: `bt${s}`, t: "text", x: W - 6, y, a: "end", s: `${comma(q.ns)} ns`, c: "is-num", f: 15 });
      });
      board.draw(L, instant);
      board.follow(X0[i < 3 ? 0 : 1] + 190, instant);
      ui.setCaption(say(i));
    }
    function say(i) {
      const lines = plural(cap, "line");
      if (!i) return `Each row of this matrix occupies one cache line. Both loops read all 64 values, but in different orders; the cache holds ${lines}.`;
      const [a, b] = runs.map((q) => q[i - 1]);
      if (i === 64) return a.ns === b.ns ? "With room for all four lines, both loops suffer only 4 misses and take the same time. Real datasets, however, vastly exceed the cache."
        : `Both loops read the same 64 values, yet column-by-column traversal misses on every read—taking **${(b.ns / a.ns).toFixed(0)} times** as long.`;
      if (i === 1) return `The first read is a **miss** in both loops, fetching the entire cache line from main memory in ${MISS} ns.`;
      if (i < 5 && b.gone == null) return "Row by row, the next value is already cached—a **hit** taking just 1 ns. Column by column, the next value lies on a different line, causing another miss.";
      if (i < 5) return `The second cache is now full, so line ${b.line} evicts line ${b.gone}, the least recently used entry.`;
      if (b.hit) return "The second cache now holds all four lines, so from here on both loops hit in the cache.";
      if (i === 5) return `The second loop needs line ${b.line} again, but it has already been evicted and must be fetched from main memory once more.`;
      return "Row by row, a single miss brings in 16 useful values. Column by column, every line is evicted before the loop returns to it.";
    }
    const start = () => { runs = ORDER.map(run); };
    start();
    const player = new Player(fig, { frames: range(65, (i) => ({ i, hold: [14, 18, 22, 18, 5, 22][i] || (i < 20 ? 2.2 : 1) })), interval: 150, say: (f) => say(f.i), apply: (f, i, instant) => draw(f.i, instant) });
    tools(ui).slider("Cache capacity", { min: 1, max: 4, value: cap, format: (v) => plural(v, "line") }, (v) => { cap = v; start(); draw(player.i, false); });
    draw(0, true);
    player.playWhenVisible();
  });

  /* ----------------------------------------------------------- SIMD lanes */
  register("simd-lanes", (fig) => {
    // Two loops over the same arrays. The upper one adds one pair in a round, the lower one a whole register.
    const A = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8, 9, 7, 9, 3, 2, 3, 8, 4], B = [2, 7, 1, 8, 2, 8, 1, 8, 2, 8, 4, 5, 9, 0, 4, 5, 2, 3, 5, 3];
    const W = 868, H = 384, X = (i) => 78 + 40 * i, Yc = [48, 336], Ya = 162, Yb = 196, Yx = [106, 252];
    const ui = frame(fig, { title: "Scalar vs SIMD vector addition" });
    const board = new Board(ui, W, H, { min: 640 });
    let n = 19, lanes = 8, rounds = [];
    const plan = () => { const one = range(n, (i) => ({ i, w: 1 })), many = []; let i = 0; for (; i + lanes <= n; i += lanes) many.push({ i, w: lanes }); for (; i < n; i++) many.push({ i, w: 1 }); rounds = [one, many]; };
    function draw(t, instant) {
      const L = [], num = (k, x, y, v, c, more) => ({ k, t: "cell", x, y, w: 35, h: 28, r: 6, s: String(v), c, f: 14, ...more });
      for (const [k, y, s] of [["la", Ya, "a"], ["lb", Yb, "b"], ["lc0", Yc[0], "c"], ["lc1", Yc[1], "c"]]) L.push({ k, t: "text", x: 40, y, s, c: "is-strong", f: 15 });
      const phase = (t - 1) % 3, at = Math.floor((t - 1) / 3);          // load, add, store
      const busy = [0, 1].map((s) => (t && at < rounds[s].length ? rounds[s][at] : null));
      const seen = (s, i) => { const r = rounds[s].findIndex((e) => i >= e.i && i < e.i + e.w); return t ? r - at : 1; };       // < 0: finished, 0: now
      for (let i = 0; i < n; i++) {
        L.push(num(`a${i}`, X(i), Ya, A[i], "is-c0", { g: 0, z: 0.2 }), num(`b${i}`, X(i), Yb, B[i], "is-c1", { g: 0, z: 0.2 }));
        for (const s of [0, 1]) L.push({ k: `e${s}-${i}`, t: "cell", x: X(i), y: Yc[s], w: 35, h: 28, r: 6, c: "is-slot" });
      }
      // The register of the lower loop: a frame that goes along with the loop.
      const many = busy[1] || rounds[1][rounds[1].length - 1], mw = Math.max(1, many.w);
      busy.forEach((r, s) => {
        const e = s ? many : r || { i: n - 1, w: 1 }, idle = !r && t > 0, y = Yx[s];
        L.push({ k: `reg${s}`, t: "area", x: X(t ? e.i : 0) - 21, y: y - 34, w: 40 * (s ? (t ? mw : rounds[1][0].w) : 1) + 2, h: 68, r: 8, c: "is-cur", o: idle || t === 3 * n ? 0 : 1, g: 0, z: 0 });
        if (r) for (let j = 0; j < r.w; j++) {
          const i = r.i + j;
          if (phase === 2) continue;
          const y1 = phase ? y : y - 16, y2 = phase ? y : y + 16;
          L.push(num(`x${s}-${i}`, X(i), y1, A[i], "is-c0 is-f", { h: 27, start: [X(i), Ya], o: phase ? 0 : 1, g: 0.1 }), num(`y${s}-${i}`, X(i), y2, B[i], "is-c1 is-f", { h: 27, start: [X(i), Yb], o: phase ? 0 : 1, g: 0.1 }));
        }
        for (let i = 0; i < n; i++) {
          const u = seen(s, i);
          if (u < 0 || (u === 0 && phase > 0)) L.push(num(`c${s}-${i}`, X(i), u === 0 && phase === 1 ? y : Yc[s], A[i] + B[i], u === 0 ? "is-ok is-f" : "is-ok", { g: u === 0 ? 0.3 : 0, z: 0.3, delay: u === 0 && phase === 1 ? 0.22 : 0 }));
        }
      });
      const done = [0, 1].map((s) => Math.min(rounds[s].length, Math.floor(t / 3) + (t % 3 > 1 ? 1 : 0)));
      const end = rounds[1].length * 3 <= t;
      L.push({ k: "t0", t: "text", x: 58, y: 14, a: "start", s: "scalar: one pair at a time", c: "is-strong", f: 14 }, { k: "n0", t: "text", x: W - 8, y: 14, a: "end", s: `${plural(done[0], "addition")}${done[0] === n ? "" : " so far"}`, c: done[0] === n ? "is-num is-ok" : "is-num", f: 14 });
      L.push({ k: "t1", t: "text", x: 58, y: 372, a: "start", s: `${lanes} pairs at a time (${lanes === 8 ? "AVX2" : "AVX-512"})`, c: "is-strong", f: 14 }, { k: "n1", t: "text", x: W - 8, y: 372, a: "end", s: `${plural(done[1], "addition")}${end ? "" : " so far"}`, c: end ? "is-num is-ok" : "is-num", f: 14 });
      board.draw(L, instant);
      if (t % 3 < 2) board.follow(t < 3 * n ? X(many.i + (many.w - 1) / 2) : W, instant);
      ui.setCaption(say(t));
    }
    function say(t) {
      const [one, many] = rounds, full = many.filter((e) => e.w > 1).length, tail = many.length - full, at = Math.floor((t - 1) / 3), r = many[at];
      if (!t) return `We add two arrays of ${n} values. The upper loop processes one pair per iteration, while the lower loop processes ${lanes} pairs in a single vector register.`;
      if (t === 3 * n) return !full ? `Both loops require ${n} additions, since the arrays are too short to fill a vector register.` : tail ? `The scalar loop requires ${n} additions. With SIMD, ${plural(full, "vector addition")} ${full > 1 ? "suffice" : "suffices"}, plus ${tail} scalar ${tail === 1 ? "step" : "steps"} for the tail.` : `The scalar loop requires ${n} additions. With SIMD, ${full} vector ${full > 1 ? "additions suffice" : "addition suffices"}, with no tail left over.`;
      if (!r) return `The SIMD loop finishes in ${plural(many.length, "iteration")}, while the scalar loop is still stepping through one pair at a time.`;
      if (r.w === 1 && full) return `The final ${plural(tail, "value")} ${tail === 1 ? "doesn't" : "don't"} fill a register and must be handled element by element. This is the loop **tail**.`;
      if (r.w === 1) return `With fewer than ${lanes} elements, the arrays can't fill a vector register, so both loops reduce to scalar additions.`;
      if (at) return `The next ${lanes} pairs follow the same three-step cycle: load, add, and store.`;
      return [`The scalar loop loads one value from \`a\` and one from \`b\`. The SIMD loop loads ${lanes} values from each array into an ${lanes}-lane vector register.`,
        `A single vector instruction adds both registers lane by lane—performing ${lanes} additions in the time of one.`, "A single vector store writes the sums back to `c`."][(t - 1) % 3];
    }
    const frames = () => range(3 * n + 1, (t) => ({ t, hold: t === 0 ? 10 : t <= 3 ? 11 : t <= 3 * rounds[1].length ? 5 : t === 3 * rounds[1].length + 1 ? 6 : 1 }));
    plan();
    const player = new Player(fig, { frames: frames(), interval: 150, say: (f) => say(f.t), apply: (f, i, instant) => draw(f.t, instant) });
    const again = () => { plan(); player.setFrames(frames()); player.play(); };
    const tool = tools(ui);
    tool.toggle("Register width", [["8", "AVX2 (8 lanes)"], ["16", "AVX-512 (16 lanes)"]], "8", (v) => { lanes = +v; again(); });
    tool.slider("Array length", { min: 8, max: 20, value: n, format: (v) => `${v} values` }, (v) => { n = v; plan(); player.setFrames(frames()); });
    draw(0, true);
    player.playWhenVisible();
  });

  /* ------------------------------------------------------- array of structs */
  register("aos-soa", (fig) => {
    // 32 pixels of 4 bytes. In both layouts the memory is 4 rows of 32 bytes, and a row fills one AVX2 register.
    const N = 32, CH = ["r", "g", "b", "a"], KIND = [4, 2, 5, 3], W = 868, H = 356, X = (j) => 86 + 24.4 * j, YM = (r) => 46 + 25 * r, YS = 182, YA = 214, YR = (r) => 268 + 19 * r;
    const ui = frame(fig, { title: "Alpha blending: AoS vs SoA layouts" });
    const board = new Board(ui, W, H, { min: 680 });
    const show = facts(ui.stage);
    // The bytes of the register that round r loads, as [pixel, channel].
    const aos = (r) => range(N, (j) => [8 * r + (j >> 2), j & 3]), soa = (c) => range(N, (p) => [p, c]);
    const F = [];
    for (const key of ["aos", "soa"]) {
      F.push({ key, step: "memory", round: 0, hold: 2.4 });
      for (let r = 0; r < (key === "aos" ? 4 : 3); r++) for (const step of key === "aos" ? ["load", "shuffle", "blend"] : ["load", "blend"]) F.push({ key, step, round: r, hold: r ? 0.55 : 2.2 });
      F.push({ key, step: "end", round: key === "aos" ? 3 : 2, hold: 2.6 });
    }
    function draw(f, instant) {
      const L = [], A = f.key === "aos", row = A ? aos(f.round) : soa(f.round), later = f.step === "blend" || f.step === "end";
      const cell = (k, j, y, c, more) => ({ k, t: "cell", x: X(j), y, w: 22.4, h: 22, r: 4, s: CH[c], f: 11, c: `is-c${KIND[c]} is-f`, g: 0, z: 0.2, ...more });
      L.push({ k: "lm", t: "text", x: 66, y: YM(1.5), a: "end", s: "memory", c: "is-strong", f: 13 });
      if (A) for (let p = 0; p < 8; p++) L.push({ k: `px${p}`, t: "text", x: X(4 * p + 1.5), y: 20, s: `pixel ${p}`, f: 11.5 }, { k: `pu${p}`, t: "line", x: X(4 * p) - 10, y: 31, x2: X(4 * p + 3) + 10, y2: 31, c: "is-axis" });
      else for (let j = 0; j < N; j++) L.push({ k: `pn${j}`, t: "text", x: X(j), y: 28, s: String(j), c: "is-tick" });
      const now = f.step === "memory" || f.step === "end" ? -1 : f.round;
      for (let p = 0; p < N; p++) for (let c = 0; c < 4; c++) {
        const [r, j] = A ? [p >> 3, 4 * (p & 7) + c] : [c, p];
        L.push(cell(`m${p}-${c}`, j, YM(r), c, { o: now < 0 || r === now || (!A && r === 3) ? 1 : 0.42, z: r === now ? 0.5 : 0.2 }));
      }
      L.push({ k: "ls", t: "text", x: 66, y: YS, a: "end", s: "register", c: "is-strong", f: 13 }, { k: "la", t: "text", x: 66, y: YA, a: "end", s: "alpha", c: "is-strong", f: 13 }, { k: "lr", t: "text", x: 66, y: YR(1.5), a: "end", s: "result", c: "is-strong", f: 13 });
      for (const [k, y] of [["fs", YS], ["fa", YA]]) L.push({ k, t: "area", x: X(0) - 14, y: y - 14, w: X(31) - X(0) + 28, h: 28, r: 7, c: now >= 0 ? "is-cur" : "", g: 0, z: 0 });
      for (let r = 0; r < 4; r++) for (let j = 0; j < N; j++) if (A || r < 3) L.push({ k: `s${r}-${j}`, t: "cell", x: X(j), y: YR(r), w: 22.4, h: 15, r: 3, c: "is-slot" });
      const tag = `${f.key}${f.round}`;
      if (now >= 0) row.forEach(([, c], j) => {
        const from = A ? YM(f.round) : YM(c);
        if (f.step !== "blend") L.push(cell(`v${tag}-${j}`, j, YS, c, { start: [X(j), from], z: 0.5, g: 0.06 }));
        // The alpha values: with the struct of arrays, a load brings them once. Otherwise each of them is copied to four lanes.
        if (A && f.step === "shuffle") L.push(cell(`al${tag}-${j}`, j, YA, 3, { start: [X(4 * (j >> 2) + 3), YS], hop: 10 + 5 * (3 - (j & 3)), time: 0.6, ease: "io", z: 0.6, g: 0.12 }));
      });
      if (!A && f.step !== "memory") for (let j = 0; j < N; j++) L.push(cell(`alsoa-${j}`, j, YA, 3, { start: [X(j), YM(3)], z: 0.5, g: 0.06 }));
      // The results of all rounds so far.
      for (let r = 0; r <= f.round; r++) if (r < f.round || later) (A ? aos(r) : soa(r)).forEach(([, c], j) => {
        const fresh = r === f.round && f.step === "blend";
        L.push({ k: `o${f.key}${r}-${j}`, t: "cell", x: X(j), y: YR(r), w: 22.4, h: 15, r: 3, c: `is-c${KIND[c]}${fresh ? " is-f" : ""}`, start: [X(j), (YS + YA) / 2], g: fresh ? 0.2 : 0, z: 0.3 });
      });
      board.draw(L, instant);
      const rounds = f.step === "memory" ? 0 : f.round + (later ? 1 : 0), loads = f.step === "memory" ? 0 : A ? f.round + 1 : f.round + 2, mix = !A || f.step === "memory" ? 0 : f.round + (f.step === "load" ? 0 : 1);
      show([["rounds", rounds], ["loads", loads], ["shuffles", mix, A && mix ? "is-bad" : "is-ok"]]);
      ui.setCaption(say(f, A));
      if (layout) layout.set(f.key);
    }
    function say(f, A) {
      if (A) return { memory: "This image holds 32 pixels. In an **array of structs (AoS)**, each pixel's red, green, blue, and alpha bytes sit side by side; each 32-byte row fills one AVX2 register.",
        load: f.round ? "Each subsequent group of 8 pixels again requires both a load and a shuffle." : "One load brings 8 pixels into a register. Every byte must be scaled by its own pixel's alpha value, yet alpha sits in only every fourth lane.",
        shuffle: f.round ? "Each subsequent group of 8 pixels again requires both a load and a shuffle." : "We therefore need an extra **shuffle** instruction to broadcast each alpha byte across all four lanes of its pixel.",
        blend: f.round ? "Each subsequent group of 8 pixels again requires both a load and a shuffle." : "Now every channel aligns with its alpha value right below it, so a single vector instruction blends all 32 lanes at once.",
        end: "Blending 32 pixels takes 4 rounds—and every round burns an extra shuffle that performs no arithmetic." }[f.step];
      return { memory: "In a **struct of arrays (SoA)**, each channel occupies its own contiguous array. The underlying bytes are identical, but all 32 red values now sit together.",
        load: f.round ? "Green and blue reuse the same alpha register, so we don't need to reload it." : "We load 32 red values and 32 alpha values. Because both registers follow the same pixel order, every red byte already aligns with its alpha value.",
        blend: f.round ? "Green and blue reuse the same alpha register, so we don't need to reload it." : "Arithmetic starts immediately, with no shuffle required.",
        end: "Blending 32 pixels takes just 3 rounds and zero shuffles—a loop simple enough for the compiler to auto-vectorize." }[f.step];
    }
    let layout = null;
    const player = new Player(fig, { frames: F, interval: 1100, say: (f) => say(f, f.key === "aos"), apply: (f, i, instant) => draw(f, instant) });
    layout = tools(ui).toggle("Layout", [["aos", "array of structs"], ["soa", "struct of arrays"]], "aos", (key) => { player.pause(); player.touched = true; player.go(F.findIndex((f) => f.key === key), false); player.play(); });
    draw(F[0], true);
    player.playWhenVisible();
  });

  /* --------------------------------------------------------- Amdahl's law */
  register("amdahl", (fig) => {
    const W = 868, H = 356, X0 = 44, Y0 = 18, CW = 392, CH = 296, MAX = 8, GX = 536, GW = 318, GY = 92, GH = 208, FIXED = [0.5, 0.9, 0.95, 0.99];
    const S = (p, T) => 1 / (1 - p + p / T), X = (T) => X0 + (CW * Math.log2(T)) / MAX, Y = (s) => Y0 + CH - (CH * Math.log2(s)) / MAX, num = (v) => String(+v.toFixed(v > 99.9 ? 0 : 1));
    const ui = frame(fig, { title: "Amdahl's law and the serial bottleneck" });
    const board = new Board(ui, W, H, { min: 640 });
    const show = facts(ui.stage);
    let p = 0.9, T = 64;
    const line = (q) => range(33, (i) => { const t = 2 ** (i / 4); return [X(t), Y(S(q, t))]; });
    function draw(instant) {
      const L = [], quick = instant ? {} : { time: 0.3, ease: "out" }, s = S(p, T), limit = 1 / (1 - p), low = p < 0.82, under = low && p > 0.72;   // where no curve crosses the name of the red line
      const fast = num(s) === num(limit) ? s.toFixed(2) : num(s);
      for (let i = 0; i <= MAX; i++) {
        L.push({ k: `gx${i}`, t: "text", x: X(2 ** i), y: Y0 + CH + 14, s: String(2 ** i), c: "is-tick" }, { k: `gl${i}`, t: "line", x: X0, y: Y(2 ** i), x2: X0 + CW, y2: Y(2 ** i), c: "is-grid is-hair" });
        L.push({ k: `gy${i}`, t: "text", x: X0 - 8, y: Y(2 ** i), a: "end", s: String(2 ** i), c: "is-tick" });
      }
      L.push({ k: "xn", t: "text", x: X0 + CW, y: Y0 + CH + 32, a: "end", s: "threads", c: "is-strong", f: 13 }, { k: "yn", t: "text", x: X0 + 8, y: Y0 - 6, a: "start", s: "speedup", c: "is-strong", f: 13 });
      L.push({ k: "best", t: "line", x: X(1), y: Y(1), x2: X(256), y2: Y(256), c: "is-axis is-dash" }, { k: "bestn", t: "text", x: X(90), y: Y(150), a: "end", s: "perfect", f: 12 });
      for (const q of FIXED) L.push(...curve(`f${q}`, line(q), "is-axis is-line", { g: 0, o: 0.8 }), { k: `fn${q}`, t: "text", x: X0 + CW + 8, y: Y(S(q, 256)), a: "start", s: `p = ${q}`, c: Math.abs(q - p) < 0.004 ? "is-cur is-tick" : "is-tick" });
      L.push({ k: "lim", t: "line", x: X0, y: Y(limit), x2: X0 + CW, y2: Y(limit), c: "is-bad is-dash", g: 0, ...quick }, { k: `limn${low}${under}`, t: "text", x: low ? X0 + CW - 4 : X0 + 8, y: Y(limit) + (under ? 24 : low ? -24 : -10), a: low ? "end" : "start", s: `at most ${num(limit)}`, c: "is-bad is-over", f: 12, ...quick });
      L.push(...curve("act", line(p), "is-cur is-line is-bold", { g: 0.12, ...quick }));
      L.push({ k: "grip", t: "dot", x: X(T), y: Y(s), r: 9, c: "is-cur is-f is-grab", g: 0.5, z: 0.8, say: "number of threads", ...quick });
      // The same run as a picture of all threads: red is the part that only one thread can do.
      const one = GW, seq = (1 - p) * one, par = (p * one) / T, lanes = Math.min(T, 32), lh = GH / lanes, gap = lh > 9 ? 2 : lh > 5 ? 1 : 0;
      L.push({ k: "h1", t: "text", x: GX, y: 14, a: "start", s: "one thread", c: "is-strong", f: 13 });
      L.push({ k: "o1", t: "cell", x: GX + seq / 2, y: 38, w: seq, h: 24, r: 3, c: "is-bad is-f", g: 0.05, z: 0.2, ...quick }, { k: "o2", t: "cell", x: GX + seq + (one - seq) / 2, y: 38, w: one - seq, h: 24, r: 3, c: "is-c5 is-f", g: 0.05, z: 0.2, ...quick });
      L.push({ k: "h2", t: "text", x: GX, y: 72, a: "start", s: plural(T, "thread"), c: "is-strong", f: 13 });
      if (T > 1) L.push({ k: "idle", t: "area", x: GX, y: GY + lh, w: Math.max(1, seq), h: GH - lh, r: 3, c: "is-soft", g: 0, z: 0, ...quick }, { k: "idn", t: "text", x: GX + 8, y: GY + GH - 14, a: "start", s: "waiting", f: 12, o: seq > 60 && lh < GH - 30 ? 1 : 0 });
      L.push({ k: "seq", t: "cell", x: GX + seq / 2, y: GY + (lh - gap) / 2, w: seq, h: Math.max(2.5, lh - gap), r: Math.min(3, lh / 4), c: "is-bad is-f", g: 0.2, z: 0.3, ...quick });
      for (let i = 0; i < lanes; i++) L.push({ k: `p${i}`, t: "cell", x: GX + seq + par / 2, y: GY + lh * i + (lh - gap) / 2, w: Math.max(1.4, par), h: lh - gap, r: Math.min(3, lh / 4, par / 3), c: "is-c5 is-f", g: 0.04, z: 0.2, ...quick });
      L.push({ k: "end", t: "line", x: GX + seq + par, y: GY - 8, x2: GX + seq + par, y2: GY + GH + 8, c: "is-ok is-line", g: 0.1, ...quick }, { k: "endn", t: "text", x: clamp(GX + seq + par, GX + 30, GX + GW - 40), y: GY + GH + 22, s: `time ${(1 - p + p / T).toFixed(3)}`, c: "is-ok is-num", f: 13, ...quick });
      board.draw(L, instant);
      show([["threads", comma(T)], ["speedup", fast, "is-cur"], ["thread utilization", `${((100 * s) / T).toFixed(0)}\u00a0%`]]);
      const rest = Math.round(100 * (1 - p));
      ui.setCaption(T === 1 ? `On a single thread, the serial fraction (red) takes ${rest}\u00a0% of the runtime. Drag the handle to add threads.` : `Adding threads shrinks only the parallel blue region; the serial red fraction (${rest}\u00a0% of the work) stays fixed. Speedup can therefore never exceed **${num(limit)}**, however many threads we use.`);
    }
    board.drag((key, x) => { T = clamp(Math.round(2 ** ((MAX * (x - X0)) / CW)), 1, 256); draw(false); });
    tools(ui).slider("Parallel fraction", { min: 50, max: 99, value: 100 * p, format: (v) => `p = ${(v / 100).toFixed(2)}` }, (v) => { p = v / 100; draw(false); });
    draw(true);
  });

  /* ------------------------------------------------------------ data race */
  register("data-race", (fig) => {
    // Two threads run "sum += 1". The reader decides which of them does the next step.
    const W = 868, H = 356, TX = [128, 412], KIND = [0, 1], GX = 604;
    const MODES = {
      race: { steps: ["load sum", "add 1", "store sum"], orders: [], good: 0 },
      reduction: { steps: ["add 1 to local sum", "add local sum to sum"], orders: [], good: 0 },
    };
    // Runs the steps of an order and returns the state after each of them.
    function run(mode, order) {
      const st = { sum: 5, reg: mode === "race" ? [null, null] : [0, 0], pc: [0, 0], lost: false, base: [0, 0], version: 0 }, out = [{ ...st, reg: st.reg.slice(), pc: st.pc.slice() }];
      order.forEach((t) => {
        const op = st.pc[t]++, other = 1 - t;
        let said = "";
        if (mode === "race") {
        if (op === 0) { st.reg[t] = st.sum; st.base[t] = st.version; said = `Thread ${t} loads \`sum\` into a register, reading ${st.sum}.${st.pc[other] === 1 || st.pc[other] === 2 ? ` Thread ${other} read the same value and hasn't written back yet.` : st.pc[other] === 3 ? ` That already reflects thread ${other}'s write.` : ""}`; }
        else if (op === 1) { st.reg[t]++; said = `Thread ${t} increments its private register; main memory still holds ${st.sum}.`; }
        else { const lost = st.base[t] !== st.version; st.sum = st.reg[t]; st.version++; st.lost = st.lost || lost; said = lost ? `Thread ${t} writes ${st.reg[t]}, overwriting thread ${other}'s update—one increment is **lost**.` : `Thread ${t} writes back its result, updating \`sum\` to ${st.reg[t]}.`; }
        } else if (op === 0) { st.reg[t]++; said = `Thread ${t} increments its private local sum, untouched by any other thread.`; }
        else { st.sum += st.reg[t]; said = `Having finished its loop, thread ${t} adds its local sum into \`sum\` (one thread at a time).`; }
        out.push({ sum: st.sum, reg: st.reg.slice(), pc: st.pc.slice(), lost: st.lost, by: t, op, said });
      });
      return out;
    }
    for (const [key, m] of Object.entries(MODES)) {
      const n = m.steps.length;
      (function all(o, a, b) { if (o.length === 2 * n) { m.orders.push({ o, sum: run(key, o)[2 * n].sum }); return; } if (a < n) all([...o, 0], a + 1, b); if (b < n) all([...o, 1], a, b + 1); })([], 0, 0);
      m.good = m.orders.filter((q) => q.sum === 7).length;
    }
    const ui = frame(fig, { title: "Data race on a shared counter" });
    const board = new Board(ui, W, H, { min: 640 });
    let mode = "race", order = [0, 1, 0, 1, 0, 1];
    function draw(i, instant) {
      const m = MODES[mode], n = m.steps.length, st = run(mode, order)[i], L = [], end = i === 2 * n;
      L.push({ k: "mem", t: "area", x: 172, y: 4, w: 196, h: 64, r: 12, c: end ? (st.sum === 7 ? "is-ok" : "is-bad") : "", g: 0, z: 0 }, { k: "sl", t: "text", x: 196, y: 36, a: "start", s: "sum", c: "is-strong", f: 16 });
      L.push({ k: `s${st.sum}-${mode}-${st.sum === 5 ? "" : run(mode, order).findIndex((q, j) => j > 0 && q.op === n - 1 && j <= i && j === last(i, n))}`, t: "cell", x: 306, y: 36, w: 74, h: 44, r: 10, s: String(st.sum), f: 22, c: end ? (st.sum === 7 ? "is-ok is-f" : "is-bad is-f") : "is-f is-c5", g: 0.25, z: 0.6, ...(i && st.op === n - 1 ? { start: [TX[st.by], 306, 74, 34], hop: 10, time: 0.5, ease: "io" } : {}) });
      for (const t of [0, 1]) {
        const x = TX[t], on = i && st.by === t && !end, c = `is-c${KIND[t]}`;
        L.push({ k: `box${t}`, t: "area", x: x - 122, y: 96, w: 244, h: 250, r: 14, c: "is-soft", g: 0, z: 0 }, { k: `tn${t}`, t: "text", x, y: 116, s: `thread ${t}`, c: `is-strong ${c}`, f: 15 });
        m.steps.forEach((s, j) => {
          const y = (mode === "race" ? 148 : 160) + 36 * j, done = st.pc[t] > j, now = on && st.op === j;
          L.push({ k: `st${t}${mode}${j}`, t: "cell", x, y, w: 206, h: 29, r: 8, s, f: 13, c: now ? `${c} is-f` : done ? c : "is-slot", g: now ? 0.3 : 0, z: now ? 0.6 : 0.1, o: done || now ? 1 : 0.9 });
        });
        L.push({ k: `rn${t}`, t: "text", x, y: 274, s: mode === "race" ? "register" : "local sum", f: 12 }, { k: `rs${t}`, t: "cell", x, y: 306, w: 74, h: 38, r: 9, c: "is-slot" });
        if (st.reg[t] != null) {
          const load = on && mode === "race" && st.op === 0;
          L.push({ k: `r${t}${mode}`, t: "cell", x, y: 306, w: 74, h: 38, r: 9, s: String(st.reg[t]), f: 19, c: `${c} is-f`, g: on ? 0.3 : 0.05, z: 0.5, ...(load ? { start: [306, 36], hop: 10, time: 0.5, ease: "io" } : {}) });
        }
      }
      // All possible orders. Those that begin like ours stay bright.
      L.push({ k: "gt", t: "text", x: GX, y: 14, a: "start", s: `all ${m.orders.length} interleavings (sum)`, c: "is-strong", f: 13 });
      m.orders.forEach((q, a) => {
        const fits = q.o.slice(0, i).every((t, j) => t === order[j]), mine = q.o.join("") === order.join(""), col = Math.floor(a / 10), y = 42 + 27.5 * (a % 10), x = GX + 136 * col;
        if (mine) L.push({ k: `mine${mode}`, t: "area", x: x - 6, y: y - 12.5, w: 126, h: 25, r: 7, c: "is-cur", g: 0, z: 0 });
        q.o.forEach((t, j) => L.push({ k: `g${mode}${a}-${j}`, t: "cell", x: x + 7 + 14 * j, y, w: 12, h: 16, r: 3, c: `is-c${KIND[t]} is-f`, o: fits ? 1 : 0.16, g: mine && j === i - 1 ? 0.3 : 0, z: 0.1 }));
        L.push({ k: `gs${mode}${a}`, t: "text", x: x + 104, y: y + 1, s: String(q.sum), c: `is-num ${q.sum === 7 ? "is-ok" : "is-bad"}`, f: 14, o: fits ? 1 : 0.25 });
        L.push({ k: `h${mode}${a}`, t: "area", x: x - 6, y: y - 12.5, w: 126, h: 25, r: 7, c: "is-soft is-pick", o: 0.01, g: 0, z: 0, say: `interleaving ${q.o.join(" ")}, final sum ${q.sum}` });   // for clicks, above the cells
      });
      board.draw(L, instant);
      ui.setCaption(say(i));
      buttons.forEach((b, t) => { b.disabled = st.pc[t] >= n; });
    }
    function say(i) {
      const m = MODES[mode], race = mode === "race", st = run(mode, order)[i], hope = m.orders.some((q) => q.sum === 7 && q.o.slice(0, i).every((t, j) => t === order[j]));
      if (!i) return race ? "Both threads execute `sum += 1`, which should turn 5 into 7. On the CPU, this takes three separate instructions, and the two threads can interleave in any order." : "With `reduction(+ : sum)`, each thread accumulates into a private sum starting at 0, combining into `sum` only once at the end.";
      if (i === 2 * m.steps.length) return `${st.said} ${race ? `Only ${m.good} of the ${m.orders.length} interleavings yield 7—the ones where one thread finishes before the other begins.` : `All ${m.orders.length} interleavings yield **7**.`}`;
      return `${st.said}${race && !hope && st.op === 0 && i > 1 ? " From here on, the final sum can only be 6." : ""}`;
    }
    const last = (i, n) => { let at = 0; run(mode, order).forEach((q, j) => { if (j && j <= i && q.op === n - 1) at = j; }); return at; };
    const buttons = [], size = () => 2 * MODES[mode].steps.length;
    const player = new Player(fig, { frames: range(size() + 1), interval: 2100, say: (i) => say(i), apply: (i, j, instant) => draw(i, instant) });
    // The reader's step comes after the steps that are done, and the others follow in turns.
    function step(t) {
      const n = MODES[mode].steps.length, i = player.i, next = [...order.slice(0, i), t], left = [0, 1].map((q) => n - next.filter((e) => e === q).length);
      while (left[0] + left[1]) { const q = left[1 - next[next.length - 1]] ? 1 - next[next.length - 1] : next[next.length - 1]; left[q]--; next.push(q); }
      order = next;
      player.pause(); player.touched = true;
      player.go(i + 1, false);
    }
    const tool = tools(ui);
    for (const t of [0, 1]) buttons.push(tool.button(`Step thread ${t}`, () => step(t), t ? "" : "is-primary"));
    tool.button("Reset", () => { player.pause(); player.touched = true; player.go(0, false); });
    tool.toggle("Mode", [["race", "shared sum"], ["reduction", "reduction(+ : sum)"]], "race", (v) => { mode = v; order = range(size(), (i) => i % 2); player.setFrames(range(size() + 1)); player.play(); });
    board.pick((key) => { const q = /^h(race|reduction)(\d+)$/.exec(key); if (!q) return; order = MODES[mode].orders[+q[2]].o.slice(); player.touched = true; player.go(0, false); player.play(); });
    draw(0, true);
    player.playWhenVisible();
  });

  /* -------------------------------------------------------- false sharing */
  register("false-sharing", (fig) => {
    // Eight threads count, in two layouts on the same clock. A step is one move of a line between two cores,
    // and in this model a core can add MOVE times while it waits for a line.
    const N = 8, STEPS = 24, MOVE = 60, PACE = 760, W = 868, H = 372, X = (i) => 56 + 108 * i, Y0 = [22, 212], KIND = [0, 1, 2, 3, 4, 5, 6, 7], ORDER = { 8: [0, 3, 6, 1, 4, 7, 2, 5], 4: [0, 3, 2, 1], 2: [0, 1] };
    const ui = frame(fig, { title: "False sharing across cache lines" });
    const board = new Board(ui, W, H, { min: 700 });
    const show = facts(ui.stage);
    let per = 8;                                      // counters in one line of the upper layout
    const owner = (line, i) => per * line + ORDER[per][i % per];
    // The counters of the upper layout after i moves. The line starts at the first core of its group.
    const values = (i) => { const v = Array(N).fill(0); for (let l = 0; l < N / per; l++) for (let j = 1; j <= i; j++) v[owner(l, j)]++; return v; };
    function draw(i, instant, live) {
      const L = [], v = values(i), before = i ? values(i - 1) : v, run = { time: PACE / 1000, ease: "lin" };
      for (const s of [0, 1]) {
        const y = Y0[s];
        L.push({ k: `t${s}`, t: "text", x: 6, y: y - 10, a: "start", s: s ? "one cache line per counter" : per === 8 ? "all counters in one cache line" : `${per} counters per cache line`, c: "is-strong", f: 14 });
        for (let c = 0; c < N; c++) {
          const now = i > 0 && (s || v[c] !== before[c]), value = s ? MOVE * i : v[c];
          L.push({ k: `box${s}${c}`, t: "area", x: X(c) - 49, y: y + 6, w: 98, h: 112, r: 12, c: "is-soft", g: 0, z: 0 }, { k: `cn${s}${c}`, t: "text", x: X(c), y: y + 21, s: `core ${c}`, f: 11.5 });
          L.push({ k: `v${s}${c}`, t: "cell", x: X(c), y: y + 50, w: 76, h: 34, r: 8, s: comma(value), f: 16, c: `is-c${KIND[c]}${now ? " is-f" : ""}`, g: now ? 0.3 : 0, z: now ? 0.5 : 0.2, delay: now && !s && !instant ? 0.42 : 0, ...(s && live && i ? { from: MOVE * (i - 1), ...run } : {}) });
          L.push({ k: `sl${s}${c}`, t: "cell", x: X(c), y: y + 96, w: 88, h: 26, r: 6, c: "is-ghost", o: 0.7 });
        }
        // The lines. Each of them is a tile with 8 numbers of 8 bytes, and the grey ones are only padding.
        const each = s ? 1 : per;
        for (let l = 0; l < N / each; l++) {
          const at = s ? l : owner(l, i), far = s || !i ? 0 : Math.abs(at - owner(l, i - 1)), fly = far ? { time: 0.46, ease: "io", hop: -16 - 5 * far } : {};
          L.push({ k: `li${s}${each}-${l}`, t: "cell", x: X(at), y: y + 96, w: 88, h: 26, r: 6, g: far ? 0.12 : 0, z: far ? 0.9 : 0.3, ...fly });
          for (let w = 0; w < 8; w++) {
            const own = w % (8 / each) === 0 ? each * l + w / (8 / each) : -1;
            L.push({ k: `w${s}${each}-${l}-${w}`, t: "cell", x: X(at) - 36.75 + 10.5 * w, y: y + 96, w: 8.6, h: 17, r: 2.5, c: own < 0 ? "is-bare is-thin" : `is-c${KIND[own]} is-f`, g: own === at && i ? 0.3 : 0, z: far ? 1 : 0.4, ...fly });
          }
        }
      }
      board.draw(L, instant);
      board.follow(X(owner(0, i)), instant);
      const sum = (N / per) * i;
      show([["cache-line transfers", sum], ["updates (shared lines)", comma(sum), i === STEPS ? "is-bad" : ""], ["updates (private lines)", comma(N * MOVE * i), i === STEPS ? "is-ok" : ""]]);
      ui.setCaption(say(i));
    }
    function say(i) {
      if (!i) return `Each thread updates its own counter. In the upper layout, ${per === 8 ? "all eight 8-byte counters share a single 64-byte cache line" : `${per} counters of ${64 / per} bytes share each cache line`}. In the lower layout, padding gives every counter its own line.`;
      if (i === 1) return `Core ${owner(0, 1)} wants to increment its counter. Because only one core can hold write ownership of a cache line, the ${per === 8 ? "" : "first "}line must migrate from core ${owner(0, 0)}. Below, all eight cores count without stalling.`;
      if (i <= 4) return `Now core ${owner(0, i)} claims ${per === 8 ? "the line" : "the first line, and the other lines migrate too"}. In the same time, each core below completes ${MOVE} increments.`;
      if (i < STEPS) return "No two threads touch the same variable, yet every update stalls waiting for cache-line ownership.";
      return `${per === 8 ? "Even a single thread would have completed more updates." : "Packing fewer counters per line barely helps—each counter needs a cache line of its own."} This is a simplified model: in practice a core often manages a burst of updates before losing the line.`;
    }
    let at = 0;                                       // the step before this one
    const player = new Player(fig, { frames: range(STEPS + 1, (i) => ({ i, hold: [6, 5.5, 4, 1.5, 1.5][i] || 1 })), interval: PACE, say: (f) => say(f.i), apply: (f, i, instant) => { draw(f.i, instant, f.i === at + 1); at = f.i; } });
    tools(ui).toggle("Counter stride", [["8", "8 bytes"], ["4", "16 bytes"], ["2", "32 bytes"]], "8", (v) => { per = +v; at = 0; player.go(0, true); player.play(); });
    draw(0, true);
    player.playWhenVisible();
  });

  /* ----------------------------------------------------------- prefix sum */
  register("prefix-sum", (fig) => {
    // Two passes over 16 values. The sums of a block are a staircase, and its offset lifts it to the right height.
    const A = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8, 9, 7, 9, 3], n = A.length, W = 868, H = 376, BASE = 322, U = 3.32, KIND = [5, 0, 1, 6, 2, 3, 4, 7], X = (i) => 62 + 51 * i;
    const ui = frame(fig, { title: "Two-pass parallel prefix sum" });
    const board = new Board(ui, W, H, { min: 640 });
    let T = 4;
    const sum = (a, b) => A.slice(a, b).reduce((p, v) => p + v, 0);
    function draw(t, instant) {
      const m = n / T, L = [], names = [], lifted = t > m, two = t - m - 1, end = t === 2 * m + 1, xl = X(0) - 23;
      L.push({ k: "base", t: "line", x: xl - 6, y: BASE, x2: X(n - 1) + 30, y2: BASE, c: "is-axis" });
      for (let b = 0; b < T; b++) {
        const c = `is-c${KIND[b]}`, first = b * m, offset = sum(0, first), up = lifted ? offset * U : 0, busy = !end && t > 0 && (t <= m || two > 0);
        const reach = t <= m ? t : m;                                    // so many values are in the sum of the block
        L.push({ k: `th${T}-${b}`, t: "text", x: (X(first) + X(first + m - 1)) / 2, y: BASE + 44, s: `thread ${b}`, c: `is-strong ${c}`, f: 12.5 });
        if (lifted && b) {
          L.push({ k: `of${T}-${b}`, t: "line", x: X(first) - 24, y: BASE - up, x2: X(first + m - 1) + 24, y2: BASE - up, c: `${c} is-dash`, start: [X(first) - 24, BASE], g: 0.1 });
          names.push({ k: `ot${T}-${b}`, t: "text", x: X(first) - 20, y: BASE - Math.max(up - 12, up / 2), a: "start", s: `offset ${offset}`, c, f: up < 20 ? 10 : 12, o: end ? 0.7 : 1 });
        }
        for (let j = 0; j < m; j++) {
          const i = first + j, low = sum(first, i), now = busy && (t <= m ? j === t - 1 : j === two - 1), written = lifted && j < two;
          L.push({ k: `a${i}`, t: "cell", x: X(i), y: BASE + 19, w: 40, h: 25, r: 6, s: String(A[i]), f: 14, c: now ? `${c} is-f` : c, g: now ? 0.3 : 0, z: 0.2 });
          // The value as a step of the staircase, as high as the value.
          if (j < reach) L.push({ k: `s${T}-${i}`, t: "cell", x: X(i), y: BASE - up - (low + A[i] / 2) * U, w: 45, h: Math.max(3, A[i] * U - 1.5), r: 3, c: `${c} is-f`, o: lifted && !written ? 0.55 : 1, start: [X(i), BASE + 19, 40, 25], g: now ? 0.3 : 0.04, z: 0.5 });
          if (written) L.push({ k: `c${T}-${i}`, t: "area", x: X(i) - 22.5, y: BASE - up - low * U, w: 45, h: Math.max(0.5, up + low * U), r: 0, c: `${c} is-soft`, g: 0, z: 0 },
            { k: `r${T}-${i}`, t: "text", x: X(i), y: BASE - up - (low + A[i]) * U - 11, s: String(offset + low + A[i]), c: "is-num", f: 15 });
        }
        if (t && t <= m + 1) L.push({ k: `su${T}-${b}`, t: "text", x: X(first + reach - 1), y: BASE - up - sum(first, first + reach) * U - 12, s: String(sum(first, first + reach)), c: `is-num ${c}`, f: 15, o: t <= m || two === 0 ? 1 : 0 });
      }
      // The rounds of both loops on the same scale.
      const bx = 196, u = 17.5, y1 = 20, y2 = 50;
      L.push({ k: "b1", t: "text", x: bx - 12, y: y1, a: "end", s: "one thread, one pass", c: "is-strong", f: 12.5 }, { k: "b2", t: "text", x: bx - 12, y: y2, a: "end", s: `${T} threads, two passes`, c: "is-strong", f: 12.5 });
      for (let r = 0; r < n; r++) L.push({ k: `r1-${r}`, t: "cell", x: bx + u * (r + 0.5), y: y1, w: u - 2.5, h: 16, r: 3, c: "is-c7", o: 0.8 });
      const total = 2 * m, x2 = (r) => bx + u * (r + 0.5) + (r >= m ? 9 : 0);
      for (let r = 0; r < total; r++) { const done = r < m ? t > r : two > r - m; L.push({ k: `r2-${T}-${r}`, t: "cell", x: x2(r), y: y2, w: u - 2.5, h: 16, r: 3, c: done ? "is-cur is-f" : "is-cur", g: done && (r === t - 1 || r === m + two - 1) ? 0.3 : 0, z: 0.2 }); }
      L.push({ k: "r2o", t: "cell", x: bx + u * m + 3.2, y: y2, w: 5, h: 22, r: 2, c: lifted ? "is-c3 is-f" : "is-c3", g: lifted && two === 0 ? 0.3 : 0 });
      L.push({ k: "n1", t: "text", x: bx + u * n + 12, y: y1, a: "start", s: `${n} steps`, c: "is-num", f: 13 }, { k: "n2", t: "text", x: x2(total - 1) + u / 2 + 12, y: y2, a: "start", s: `${m} + ${m} steps`, c: end ? "is-num is-ok" : "is-num", f: 13 });
      board.draw([...L, ...names], instant);
      board.follow(end ? W : t > m ? W / 2 : 0, instant);
      ui.setCaption(say(t));
    }
    function say(t) {
      const m = n / T, two = t - m - 1;
      if (!t) return `We want the running sum up to every index. We partition the ${n} values into ${T} contiguous blocks, one per thread.`;
      if (t < m) return "In the first pass, each thread computes local prefix sums across its own block in parallel.";
      if (t === m) return "Each block's local sums are ready, but they don't yet include the totals of the blocks to their left.";
      if (two === 0) return "A single thread now scans the block totals, yielding the offset by which each block's sums must be shifted.";
      if (t < 2 * m + 1) return "In the second pass, each thread adds its offset across its block in parallel to produce the final prefix sums.";
      return T === 2 ? "Because every value is read twice, two threads run no faster than a single thread making one pass." : `Because every value is read twice, ${T} threads achieve only a ${n / (2 * m)}× speedup over a single pass.`;
    }
    const frames = () => range((2 * n) / T + 2, (t) => ({ t, hold: t === 0 ? 2.6 : t === n / T ? 2.6 : t === n / T + 1 ? 3.4 : 1 }));
    const player = new Player(fig, { frames: frames(), interval: 950, say: (f) => say(f.t), apply: (f, i, instant) => draw(f.t, instant) });
    tools(ui).toggle("Threads", [["2", "2"], ["4", "4"], ["8", "8"]], "4", (v) => { T = +v; player.setFrames(frames()); player.play(); });
    draw(0, true);
    player.playWhenVisible();
  });
})();
