/* Figures for chapter 42: reductions and scans on a GPU. The chapter is only in English, and its code is only C++.
   The same things look the same as in chapter 41 (viz-lanes.js). A lane is a small square, and a warp is a row of them with a
   common frame. A block has one colour in all of its warps. The memory of the GPU is a blue band, the shared memory of a block
   is green, and a number that many threads change is orange. A barrier is an orange line that becomes green when it opens. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, reduced } = V;
  const { Board, Points, Lines, tools, facts, film, swap, replay, plural, comma, fixed, num, nb, range, rng, shuffle, ramp } = V.kit;

  const narrow = (fig) => fig.clientWidth < 560;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const speed = (player) => (player ? player.speeds[player.speedIdx] : 1);      // of the button at the end of the player
  const mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`;
  const percent = (x) => nb(`${fixed(100 * x, Number.isInteger(Math.round(1000 * x) / 10) ? 0 : 1)} %`);
  const sum = (list) => list.reduce((a, b) => a + b, 0);

  /* ------------------------------------------------------------ warp-loads */
  /* What the 32 lanes of a warp load. A sector has 32 bytes, which are 8 floats, and only whole sectors come from the memory. */
  const sectorsOf = (addresses) => [...new Set(addresses.map((a) => a >> 3))].sort((a, b) => a - b);

  register("warp-loads", (fig) => {
    const LANES = 32, SECTORS = 40, VALUES = 8 * SECTORS;
    const ui = frame(fig, { title: "The sectors that a warp loads" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 420 : 374;
    const board = new Board(ui, W, H), show = facts(ui.stage);
    // The lanes, the memory with rows of 4 or 8 sectors, and the place for the sectors that arrive.
    const PL = small ? 12.9 : 25.8, X0 = small ? 8.6 : 17, LY = small ? 32 : 40, lane = (i) => X0 + PL * (i + 0.5);
    const M = small ? { x: 38, y: 90, per: 4, sector: 96.5, cell: 11.5, row: 20, h: 14 } : { x: 48, y: 130, per: 8, sector: 99.8, cell: 11.7, row: 27, h: 17 };
    const at = (v) => { const s = v >> 3; return [M.x + (s % M.per) * M.sector + 3 + M.cell * ((v & 7) + 0.5), M.y + M.row * (Math.floor(s / M.per) + 0.5)]; };
    const nearest = (x, y) => { const row = clamp(Math.floor((y - M.y) / M.row), 0, SECTORS / M.per - 1), c = clamp((x - M.x) / M.sector, 0, M.per - 0.001), s = Math.floor(c); return 8 * (row * M.per + s) + clamp(Math.floor(((c - s) * M.sector - 3) / M.cell), 0, 7); };
    const MEM = [small ? 4 : 12, M.y - 6, small ? 422 : 836, M.row * (SECTORS / M.per) + (small ? 30 : 32)], TY = MEM[1] + MEM[3] + (small ? 34 : 32), BAR = small ? 4.1 : 4.7;
    const steps = (d, s) => range(LANES, (i) => s + d * i), tone = (i) => i / (LANES - 1);
    let distance = 1, first = 0, over = null, player = null, last = null, sliders = null;

    function draw(f, instant) {
      const { a, got } = f, need = sectorsOf(a), L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m });
      const lit = (i) => over == null || (over.lane != null ? over.lane === i : a[i] >> 3 === over.sector), users = new Map();
      a.forEach((v, i) => users.set(v, [...(users.get(v) || []), i]));
      // The memory: a frame for each sector, and in it 8 values.
      L.push({ k: "mem", t: "area", x: MEM[0], y: MEM[1], w: MEM[2], h: MEM[3], r: 10, c: "is-c5" });
      text("mem-t", M.x + 3, MEM[1] + MEM[3] - 12, small ? "memory of the GPU" : "memory of the GPU, in sectors of 8 floats", { c: "is-strong", f: 12.5 });
      for (let s = 0; s < SECTORS; s++) {
        const [x, y] = at(8 * s), here = got && need.includes(s);
        if (s % M.per === 0) text(`r${s}`, M.x - 6, y, String(8 * s), { a: "end", c: "is-tick" });
        L.push({ k: `s${s}`, t: "area", x: x - M.cell / 2 - 2.5, y: y - M.h / 2 - 3, w: 8 * M.cell + 5, h: M.h + 6, r: 5, c: here ? "is-c5" : "is-line", o: here ? 1 : 0.7 });
        for (let b = 0; b < 8; b++) L.push({ k: `v${8 * s + b}`, t: "cell", x: x + M.cell * b, y, w: M.cell - 1.6, h: M.h, r: 2.5, c: here ? "is-c5" : "is-slot", o: here ? 0.5 : 1, g: 0, z: 0 });
        L.push({ k: `h${s}`, t: "area", x: x - M.cell / 2 - 2.5, y: y - M.h / 2 - 3, w: 8 * M.cell + 5, h: M.h + 6, r: 5, c: "is-soft is-pick", o: 0.01, say: `sector ${s}` });
      }
      // The lanes, and a line from each of them to its value.
      if (!small) text("warp-t", X0, 12, "the 32 lanes of a warp", { c: "is-strong", f: 12.5 });
      a.forEach((v, i) => { const [x, y] = at(v), y1 = LY + (small ? 11 : 15), y2 = y - M.h / 2; L.push({ k: `l${i}`, t: "line", x: lane(i), y: y1, x2: x, y2, q: [x + 0.25 * (lane(i) - x), y1 + 0.42 * (y2 - y1)], v: tone(i), w: lit(i) && over ? 2.2 : 1.5, o: lit(i) ? (over ? 1 : 0.62) : 0.1, g: 0 }); });
      L.push({ k: "warp", t: "area", x: X0 - 5, y: LY - (small ? 15 : 19), w: PL * LANES + 10, h: small ? 30 : 38, r: small ? 7 : 9 });
      for (let i = 0; i < LANES; i++) {
        L.push({ k: `n${i}`, t: "cell", x: lane(i), y: LY, w: PL - (small ? 2.4 : 4), h: small ? 21 : 28, r: small ? 3.5 : 5, s: small ? null : i, f: 11, v: tone(i), c: "is-pick", g: 0.08, z: 0.4, o: lit(i) ? 1 : 0.35, say: `lane ${i} loads the value ${a[i]}, in sector ${a[i] >> 3}` });
        if (small && (i % 8 === 0 || i === 31)) text(`i${i}`, lane(i), 9, String(i), { a: "middle", c: "is-tick" });
      }
      // The end of each line. The reader can put it on another value.
      a.forEach((v, i) => { const [x, y] = at(v); L.push({ k: `u${i}`, t: "cell", x, y, w: M.cell - 0.6, h: M.h + 1, r: 2.5, v: tone(i), c: "is-grab", g: got ? 0.16 : 0.05, z: 0.5, o: lit(i) ? 1 : 0.25, say: `value ${v}, for lane ${i}` }); });
      // The sectors that arrive, side by side. Each of them is a small stack of 8 values, and the ones that a lane uses are bright.
      text("got-t", X0, TY - 9, "what the warp loads", { c: "is-strong", f: 12.5 });
      for (let j = 0; j < LANES; j++) L.push({ k: `p${j}`, t: "area", x: lane(j) - PL / 2 + 1, y: TY + 1, w: PL - 2, h: 8 * BAR + 3, r: 3, c: "is-line", o: 0.55 });
      if (got) need.forEach((s, j) => {
        for (let b = 0; b < 8; b++) {
          const v = 8 * s + b, who = users.get(v), [x, y] = at(v);
          L.push({ k: `t${v}`, t: "cell", x: lane(j), y: TY + 3 + BAR * (b + 0.5), w: PL - (small ? 4 : 6), h: BAR - 1, r: 1.4, ...(who ? { v: tone(who[who.length - 1]) } : { c: "is-c5", o: 0.5 }), g: who ? 0.12 : 0, z: 0.2, start: [x, y, M.cell - 1.6, M.h], delay: 0.012 * j, time: 0.62, ease: "io" });
        }
      });
      board.draw(L, instant);
      last = f;
      const bytes = 32 * need.length;
      show([["sectors", got ? need.length : "?"], [small ? "bytes" : "bytes loaded", got ? comma(bytes) : "?"], [small ? "used" : "used by the lanes", got ? percent((4 * users.size) / bytes) : "?"]]);
      ui.setCaption(words(f));
      if (sliders && f.d) { sliders.d.set(f.d); sliders.s.set(f.s); [distance, first] = [f.d, f.s]; }
    }
    function words({ a, d, s, got, kind }) {
      const n = new Set(a.map((q) => q >> 3)).size, used = new Set(a).size;
      if (over && over.lane != null) return `Lane ${over.lane} loads \`a[${a[over.lane]}]\`, which is in sector ${a[over.lane] >> 3}.`;
      if (over) { const who = range(LANES).filter((i) => a[i] >> 3 === over.sector), its = `the values ${8 * over.sector} to ${8 * over.sector + 7}`; return who.length > 1 ? `Sector ${over.sector} contains ${its}. The warp loads this sector **only once**, although ${who.length} lanes need something from it.` : who.length ? `Sector ${over.sector} contains ${its}. Only lane ${who[0]} needs something from this sector, but the warp must load all of it.` : `No lane needs anything from sector ${over.sector}, and the warp doesn't load it.`; }
      if (!got) return "Every lane loads one `float`. The hardware first finds out which sectors contain these 32 values.";
      if (kind === "random") return `These are random addresses among the 320 values. They're spread over **${n} sectors**, and most of what the warp loads is never used.`;
      if (kind === "same") return "All lanes load the same value. This only requires **a single sector**.";
      if (kind === "mixed") return `The lanes load the same values in another order. The warp still needs **${plural(n, "sector")}**, since the order of the lanes doesn't matter.`;
      if (kind === "own") return `Now the 32 lanes use ${plural(used, "value")} from **${plural(n, "sector")}**.`;
      const from = s ? ` from \`a[${s}]\` on` : "";
      if (d === 1) return a[0] % 8 ? `The lanes load 32 neighbours${from}. Since this isn't the beginning of a sector, the warp must also load a **fifth sector**, although it only uses a part of it.` : `The lanes load 32 neighbours${from}, which fill exactly **4 sectors**. This is the best case: the warp uses every byte that it loads.`;
      if (d >= 8) return "Now every value is in a sector of its own. The warp loads **1,024 bytes**, of which the lanes only use 128.";
      return `The lanes only need every ${["second", "third", "fourth", "fifth", "sixth", "seventh"][d - 2]} value${from}. The values in between are loaded as well, since the memory only delivers **whole sectors**.`;
    }
    const scene = (d, s, more) => ({ a: steps(d, s), d, s, got: true, ...more });
    const FILM = [scene(1, 0, { got: false, hold: 1.5 }), scene(1, 0, { hold: 1.6 }), scene(1, 1, { hold: 1.5 }), scene(2, 0), scene(4, 0), scene(8, 0, { hold: 2 })];
    player = film(fig, FILM, 2300, draw, words);
    // A change by the reader. The film stops, and the lines go to their new values.
    function mine(f) { over = null; player.touched = true; player.pause(); draw(f, false); }
    const own = (a, kind) => mine({ a, got: true, kind }), T = tools(ui);
    sliders = {
      d: T.slider("Distance", { min: 1, max: 10, value: 1 }, (v) => { distance = v; mine(scene(distance, first)); }),
      s: T.slider("First value", { min: 0, max: 8, value: 0, format: (v) => `a[${v}]` }, (v) => { first = v; mine(scene(distance, first)); }),
    };
    let seed = 5;
    const orders = [T.button("Random addresses", () => { const r = rng(seed++); own(range(LANES, () => Math.floor(r() * VALUES)), "random"); }),
      T.button("All the same", () => own(range(LANES, () => 77), "same")),
      T.button("Mix the lanes", () => own(shuffle([...last.a], rng(seed++)), "mixed"))];
    T.box.append(V.h("span", { class: "ix-ctl is-wrap", style: "flex-basis: 100%" }, ...orders));      // in a line of their own
    board.pick(() => {});
    board.hover((k, moved) => {
      const m = /^([nh])(\d+)$/.exec(k);
      if (!m || moved === false) return;
      over = m[1] === "n" ? { lane: +m[2] } : { sector: +m[2] };
      player.touched = true; player.pause();
      draw(last, true);
    });
    board.svg.addEventListener("pointerleave", () => { if (over) { over = null; draw(last, true); } });
    board.drag((k, x, y, phase) => {
      const i = +k.slice(1);
      if (phase === "start") { over = null; player.touched = true; player.pause(); }
      const v = nearest(x, y);
      if (v !== last.a[i]) { const a = [...last.a]; a[i] = v; mine({ a, got: true, kind: "own" }); }
    });
    if (reduced.matches) player.go(FILM.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ transpose-tile */
  /* A matrix with 96 columns and 64 rows, and its transpose. Each element is a point, and its colour is its row in the input. The
     bright points are mountains and a sun, so one sees at once that the output is the same picture, mirrored at its diagonal. */
  register("transpose-tile", (fig) => {
    const WIDE = 96, TALL = 64, N = WIDE * TALL, WARPS = N / 32, ROWS = 16;
    let view = "simple", player = null, over = null, last = null;
    const ui = frame(fig, { title: "The transpose of a matrix", tabs: [["simple", "One thread for each element"], ["tiles", "Tiles"]], tab: view, onTab: (v) => { view = v; over = null; replay(player, films[v]); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 470 : 398, board = new Board(ui, W, H), show = facts(ui.stage);
    const P = small ? 2.25 : 3.5, Q = small ? 3.5 : 5;      // the distance between two points: in the matrices, and in the tile
    const IN = small ? [10, 36] : [14, 88], OUT = small ? [276, 36] : [622, 32], TILE = small ? [54, 232] : [405, 120], BARS = small ? { x: 112, y: 398, w: 262, dy: 26 } : { x: 124, y: 346, w: 400, dy: 27 };
    const LANE = small ? 7.2 : 7, LX = small ? 20 : 486 - 16 * 7, LY = small ? 290 : 200, lane = (i) => LX + LANE * (i + 0.5);      // the warp of the first view
    const palette = [...range(ROWS, (i) => mix(ramp(i / (ROWS - 1)), 38)), ...range(ROWS, (i) => ramp(i / (ROWS - 1)))];
    const sun = (x, y) => (x - 78) ** 2 + (y - 13) ** 2 < 46, ridge = (x) => Math.min(13 + Math.abs(x - 32) * 1.15, 27 + Math.abs(x - 62) * 0.8, 36 + Math.abs(x - 90) * 0.9) + 2.2 * Math.sin(x * 0.9) + 1.2 * Math.sin(x * 2.3);
    const col = (e) => e % WIDE, row = (e) => Math.floor(e / WIDE), tileOf = (e) => Math.floor(row(e) / 32) * 3 + Math.floor(col(e) / 32);
    const colour = Uint8Array.from(range(N, (e) => Math.floor((row(e) * ROWS) / TALL) + (sun(col(e), row(e)) || row(e) > ridge(col(e)) ? ROWS : 0)));
    const spot = [(e) => [IN[0] + P * (col(e) + 0.5), IN[1] + P * (row(e) + 0.5)], (e) => [TILE[0] + Q * ((col(e) % 32) + 0.5), TILE[1] + Q * ((row(e) % 32) + 0.5)], (e) => [OUT[0] + P * (row(e) + 0.5), OUT[1] + P * (col(e) + 0.5)], (e) => [lane(e % 32), LY]];      // 0: input, 1: tile, 2: output, 3: warp
    const still = new Points(board, [0, 0, W, H], { palette, size: P * 0.86, arc: 0, under: true }), copies = new Points(board, [0, 0, W, H], { palette, size: P * 0.86, arc: 0.35 });
    const frames = new Lines(board, [[mix("var(--fg)", 88), 1.3]], { light: 0.25 });
    const cloud = (where, delay) => { const a = { x: new Float32Array(N), y: new Float32Array(N), c: colour, size: new Float32Array(N), delay: delay || new Float32Array(N) }; for (let e = 0; e < N; e++) { const [x, y] = spot[where[e]](e); a.x[e] = x / W; a.y[e] = y / H; a.size[e] = where[e] === 1 ? Q / P : where[e] === 3 ? 1.9 : where[e] ? 1 : 0; } return a; };
    still.set({ ...cloud(new Uint8Array(N)), size: new Float32Array(N).fill(1) }, { instant: true });

    // The sectors that a set of elements touches, in the input (side 0) or in the output (side 2). A sector has 8 elements.
    const sectorsIn = (set, side) => [...new Set(set.map((e) => (side ? col(e) * TALL + row(e) : e) >> 3))];
    const box = (s, side) => { const [ox, oy] = side ? OUT : IN, per = (side ? TALL : WIDE) / 8, x = ox + P * 8 * (s % per), y = oy + P * Math.floor(s / per), w = 8 * P, d = 0.4; return [[x - d, y - d, x + w + d, y - d], [x + w + d, y - d, x + w + d, y + P + d], [x + w + d, y + P + d, x - d, y + P + d], [x - d, y + P + d, x - d, y - d]]; };
    const run = (w) => range(32, (i) => 32 * w + i);                               // the elements of a warp in the simple version
    const tileRow = (t, r) => range(32, (i) => ((t >= 3 ? 32 : 0) + r) * WIDE + (t % 3) * 32 + i), tileCol = (t, c) => range(32, (i) => ((t >= 3 ? 32 : 0) + i) * WIDE + (t % 3) * 32 + c);

    // Where each element is in a step, and what has been loaded and stored until then.
    function state(f) {
      const where = new Uint8Array(N);
      if (f.view === "simple") { for (let e = 0; e < 32 * f.loaded; e++) where[e] = e < 32 * f.stored ? 2 : 3; return { where, loads: 4 * f.loaded, stores: 32 * f.stored }; }
      for (let e = 0; e < N; e++) { const t = tileOf(e); where[e] = t < f.t || (t === f.t && col(e) % 32 < f.cols) ? 2 : t === f.t && row(e) % 32 < f.rows ? 1 : 0; }
      return { where, loads: 4 * (32 * f.t + f.rows) + (f.next ? 128 : 0), stores: 4 * (32 * f.t + f.cols) };
    }
    let before = null;
    function draw(f, instant) {
      const { where, loads, stores } = state(f), L = [], T = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m }), tiles = f.view === "tiles";
      if (!over) {
        // The points of one step leave one row (or one column) after the other.
        const delay = new Float32Array(N);
        if (before) { const moved = []; for (let e = 0; e < N; e++) if (where[e] !== before[e]) moved.push(e); for (const e of moved) delay[e] = !tiles ? (e - moved[0]) / Math.max(33, moved.length) : where[e] === 1 ? (row(e) % 32) / 32 : (col(e) % 32) / 32; }
        copies.set(cloud(where, delay), { time: f.time || 1.5, instant });
        before = where;
      }
      // The two matrices are in the memory of the GPU, and the tile is in the shared memory of a block.
      const matrix = (k, [x, y], w, h, name) => { L.push({ k, t: "area", x: x - 5, y: y - 5, w: w * P + 10, h: h * P + 10, r: 7, c: "is-c5" }); T(`${k}-t`, x - 4, y - 17, name, { c: "is-strong", f: small ? 11.5 : 12.5 }); };
      matrix("in", IN, WIDE, TALL, small ? "input" : "input, 64 rows with 96 columns"); matrix("out", OUT, TALL, WIDE, small ? "output" : "output, 96 rows with 64 columns");
      if (!tiles) {
        L.push({ k: "warp", t: "area", x: LX - 6, y: LY - 17, w: 32 * LANE + 12, h: 34, r: 8 });
        T("warp-t", LX + 16 * LANE, LY - 30, f.stored > 1 ? "24 warps at a time" : "a warp", { a: "middle", c: "is-strong", f: small ? 11.5 : 12.5 });
        for (let i = 0; i < 32; i++) L.push({ k: `lane${i}`, t: "cell", x: lane(i), y: LY, w: LANE - 1.4, h: 22, r: 2, c: "is-slot", g: 0, z: 0 });
      } else {
        const [x, y] = TILE, side = 32 * Q, busy = f.t < 6, tx = IN[0] + (f.t % 3) * 32 * P, ty = IN[1] + (f.t >= 3 ? 32 : 0) * P, ox = OUT[0] + (f.t >= 3 ? 32 : 0) * P, oy = OUT[1] + (f.t % 3) * 32 * P;
        L.push({ k: "tile", t: "area", x: x - 5, y: y - 5, w: side + 10, h: side + 10, r: 8, c: "is-c2" });
        T("tile-t", x + side / 2, y - 17, small ? "shared memory of a block" : "shared memory of a block", { a: "middle", c: "is-strong", f: small ? 11.5 : 12.5 });
        const corner = (k, a, b, s) => { for (const [i, x1, y1, x2, y2] of [[0, 0, 0, 1, 0], [1, 1, 0, 1, 1], [2, 1, 1, 0, 1], [3, 0, 1, 0, 0]]) L.push({ k: `${k}${i}`, t: "line", x: a + s * x1, y: b + s * y1, x2: a + s * x2, y2: b + s * y2, c: "is-c2 is-bold", g: 0.1 }); };
        if (busy) { corner("from", tx, ty, 32 * P); corner("to", ox, oy, 32 * P); }
        // The barrier between the two halves of the kernel.
        const open = f.gate === "open", gx = x + side + (small ? 16 : 22);
        if (busy || f.gate) L.push({ k: "gate", t: "line", x: gx, y: y - 4, x2: gx, y2: y + side + 4, c: open ? "is-ok is-dash" : "is-c0 is-wide", g: f.gate === "wait" ? 0.3 : 0, o: open ? 0.8 : 1 });
        if (f.gate) T("gate-t", gx, y + side + 18, open ? "open" : "barrier", { a: "middle", f: 12, c: open ? "is-ok" : "is-c0" });
      }
      // How many sectors all of this takes.
      [["loads", "sectors loaded", loads, "is-c5"], ["stores", "sectors stored", stores, "is-c1"]].forEach(([k, name, n, c], i) => {
        const y = BARS.y + BARS.dy * i, w = Math.max(1.5, (BARS.w * n) / 6144);
        T(`${k}-t`, BARS.x - 10, y, name, { a: "end" });
        L.push({ k: `${k}-b`, t: "cell", x: BARS.x + w / 2, y, w, h: 15, r: 3, c: `${c} is-f`, g: 0.06, z: 0.1, o: n ? 1 : 0.25, time: instant ? 0 : 0.9, ease: "io" });
        T(`${k}-n`, BARS.x + w + 9, y, comma(n), { c: "is-num", f: 14, time: 0.9, ease: "io" });
      });
      // The reader can point at the elements of a warp.
      const area = (k, x, y, w, h, say) => L.push({ k, t: "area", x, y, w, h, r: 1, c: "is-soft is-pick", o: 0.01, say });
      for (let w = 0; w < WARPS; w++) area(`i${w}`, IN[0] + (w % 3) * 32 * P, IN[1] + Math.floor(w / 3) * P, 32 * P, P, `row ${Math.floor(w / 3)} of the input, from column ${32 * (w % 3)} on`);
      for (let w = 0; w < WARPS; w++) if (tiles) area(`o${w}`, OUT[0] + (w % 2) * 32 * P, OUT[1] + (w >> 1) * P, 32 * P, P, `row ${w >> 1} of the output, from column ${32 * (w % 2)} on`); else area(`o${w}`, OUT[0] + Math.floor(w / 3) * P, OUT[1] + (w % 3) * 32 * P, P, 32 * P, `column ${Math.floor(w / 3)} of the output, from row ${32 * (w % 3)} on`);
      const lit = over ? [[over.set, 0], [over.set, 2]] : f.lit || [], ends = lit.flatMap(([set, side]) => sectorsIn(set, side).flatMap((s) => box(s, side))).flat();
      frames.set({ ends: ends.length ? ends : [-99, -99, -99, -99] });
      board.draw(L, instant);
      last = f;
      show([tiles ? ["tiles", `${f.t + (f.cols === 32 ? 1 : 0)} of 6`] : ["warps", `${f.stored} of ${WARPS}`], ["sectors", comma(loads + stores)]]);
      ui.setCaption(over ? over.words : f.words);
    }
    const S0 = { view: "simple" }, T0 = { view: "tiles", rows: 0, cols: 0 };
    const films = {
      simple: [
        { ...S0, loaded: 0, stored: 0, hold: 1.5, words: "Every point is an element of the matrix, which is copied by its own thread. The colour shows the row of the element in the input." },
        { ...S0, loaded: 1, stored: 0, lit: [[run(0), 0]], hold: 1.6, words: "The first warp loads 32 neighbours of a row, which are in **4 sectors**." },
        { ...S0, loaded: 1, stored: 1, lit: [[run(0), 0], [run(0), 2]], hold: 2.2, words: "In the output, the same elements belong to 32 different rows. The warp must therefore store them into **32 sectors**." },
        ...range(8, (i) => ({ ...S0, loaded: 24 * (i + 1), stored: 24 * (i + 1), words: "All of the other warps do the same: they load from 4 sectors and store into 32." })),
        { ...S0, loaded: WARPS, stored: WARPS, hold: 2, words: "The output is complete. The stores required eight times as many sectors as the loads, which amounts to **6,912 sectors** in total." },
      ],
      tiles: [
        { ...T0, t: 0, hold: 1.5, words: "This time, a block takes care of a tile of 32 \u00d7 32 elements. Its shared memory is still empty." },
        { ...T0, t: 0, rows: 1, lit: [[tileRow(0, 0), 0]], hold: 1.6, words: "A warp copies a row of the tile into the shared memory. For these 32 neighbours, it only loads **4 sectors**." },
        { ...T0, t: 0, rows: 32, gate: "wait", time: 2.2, hold: 1.7, words: "The other rows follow. All threads wait at the barrier, since the tile must be complete before we go on." },
        { ...T0, t: 0, rows: 32, cols: 1, gate: "open", lit: [[tileCol(0, 0), 2]], hold: 1.9, words: "Then a warp reads a column of the tile. In the output, these elements are neighbours in a row, which means that the warp only stores into **4 sectors**." },
        { ...T0, t: 0, rows: 32, cols: 32, gate: "open", time: 2, hold: 1.4, words: "The other columns become rows of the output as well." },
        ...range(5, (i) => [{ ...T0, t: i + 1, rows: 32, gate: "wait", time: 1.1, hold: 0.8, words: "The other blocks do the same with their own tiles. On a real GPU, many of these blocks run at the same time." }, { ...T0, t: i + 1, rows: 32, cols: 32, gate: "open", time: 1.1, hold: 0.8, words: "The other blocks do the same with their own tiles. On a real GPU, many of these blocks run at the same time." }]).flat(),
        { ...T0, t: 6, hold: 2, words: "The loads took 768 sectors as before, but the stores didn't take more than that this time. In total, we need **1,536 sectors** rather than 6,912." },
      ],
    };
    player = film(fig, films.simple, 1500, draw, (f) => f.words);
    board.pick(() => {});
    board.hover((k, moved) => {
      const m = /^([io])(\d+)$/.exec(k);
      if (!m || moved === false) return;
      const w = +m[2], tiles = view === "tiles", set = m[1] === "i" ? run(w) : tiles ? range(32, (i) => ((w % 2) * 32 + i) * WIDE + (w >> 1)) : run(w), n = [sectorsIn(set, 0).length, sectorsIn(set, 2).length];
      over = { set, words: !tiles ? `A warp copies these 32 elements. They're in **${n[0]} sectors** of the input, but in **${n[1]} sectors** of the output.` : m[1] === "i" ? `A warp copies these 32 elements from **${n[0]} sectors** into a row of its tile. In the output, all of them are in different rows.` : `A warp reads these 32 elements from a column of its tile and stores them into **${n[1]} sectors**. In the input, all of them are in different rows.` };
      player.touched = true; player.pause();
      draw(last, true);
    });
    board.svg.addEventListener("pointerleave", () => { if (over) { over = null; draw(last, true); } });
    if (reduced.matches) player.go(films.simple.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ banks */
  /* The shared memory has 32 banks, and each of them gives one value in a step. Each line of the drawing is one value from each
     bank, so the value with the address a is in line a / 32 and in bank a % 32. The colour is the column of the tile. */
  const BANKS = 32;
  // In which step does each lane get its value? Lanes with the same address share one step.
  function bankSteps(addresses) {
    const seen = range(BANKS, () => []);
    return addresses.map((a) => { const q = seen[a % BANKS]; if (!q.includes(a)) q.push(a); return q.indexOf(a) + 1; });
  }
  register("banks", (fig) => {
    const N = 33 * 32, PACE = 0.105;
    let view = "32", read = "col", player = null, pick = null, kTool = null, k = 16;
    const ui = frame(fig, { title: "A tile and its 32 banks", tabs: [["32", "32 columns"], ["33", "33 columns"], ["k", "Several values"]], tab: view, onTab: (v) => { view = v; tools_(); replay(player, films[v]); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 552 : 396, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x: 17, y: 28, dx: 12.4, dy: 5.4 } : { x: 46, y: 34, dx: 17.2, dy: 7.5 }, HEAD = G.y + 33 * G.dy + (small ? 14 : 18), LANES = HEAD + (small ? 54 : 52), bankX = (b) => G.x + G.dx * (b + 0.5);
    const T = small ? { x: 19, y: 346, d: 5.7 } : { x: 648, y: 62, d: 5.9 }, C = small ? { x: 230, y: 358 } : { x: 648, y: 290 }, BAR = small ? { x: 19, y: 350, w: 392, h: 116 } : { x: 648, y: 84, w: 196, h: 150 };
    const tone = (c) => (c === 32 ? "var(--vz-c7)" : ramp(c / 31)), palette = [...range(33, (c) => mix(tone(c), 52)), ...range(33, (c) => mix(tone(c), 82, "var(--fg)"))];
    const cloud = new Points(board, [0, 0, W, H], { palette, size: G.dy, arc: 0.12, under: true }), tile = new Points(board, [0, 0, W, H], { palette, size: T.d * 0.86, arc: 0, under: true });

    // The addresses that the lanes read, and the lane and the colour of each of them.
    function load(f) {
      const a = range(32, (l) => (f.view === "k" ? l * f.k : f.read === "row" ? f.at * +f.view + l : l * +f.view + f.at)), step = bankSteps(a);
      return { a, step, steps: Math.max(...step), banks: new Set(a.map((x) => x % BANKS)).size };
    }
    function points(f, R, instant) {
      const wide = f.view === "k" ? 0 : +f.view, on = new Set(R.a), x = new Float32Array(N), y = new Float32Array(N), c = new Uint8Array(N), size = new Float32Array(N), tx = new Float32Array(N), ty = new Float32Array(N), ts = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        // In the first two views, point i is an element of the tile. Without the 33rd column, its points aren't there.
        const row = Math.floor(i / 33), col = i % 33, address = wide ? row * wide + col : i, here = wide ? col < wide : i < 32 * f.k, hue = wide ? col : Math.floor(i / f.k) % 32, bright = here && on.has(address) && f.phase !== "look";
        x[i] = (G.x + G.dx * ((here ? address % 32 : 31) + 0.5)) / W; y[i] = (G.y + G.dy * (Math.floor((here ? address : 1023) / 32) + 0.5)) / H;
        c[i] = hue + (bright ? 33 : 0); size[i] = here ? (bright ? 1.2 : 0.9) : 0;
        tx[i] = (T.x + T.d * (col + 0.5)) / W; ty[i] = (T.y + T.d * (row + 0.5)) / H; ts[i] = wide && here ? 1 : 0;
      }
      cloud.set({ x, y, c, size, delay: range(N, (i) => Math.floor(i / 33) / 33) }, { time: 1.5, instant });
      tile.set({ x: tx, y: ty, c, size: ts }, { instant: true });
    }
    function draw(f, instant) {
      const R = load(f), L = [], text = (key, x, y, s, m) => L.push({ k: key, t: "text", x, y, s, a: "start", f: 12, ...m }), go = f.phase === "read", id = `${f.view}${f.read || ""}${f.at ?? f.k}`;
      points(f, R, instant);
      L.push({ k: "mem", t: "area", x: G.x - 6, y: G.y - 5, w: 32 * G.dx + 12, h: HEAD - G.y + (small ? 29 : 20), r: 8, c: "is-c2" });
      text("mem-t", G.x - 4, G.y - (small ? 15 : 17), small ? "shared memory" : "shared memory, 32 values in a line", { c: "is-strong", f: 12.5 });
      const users = range(BANKS, (b) => R.a.filter((x, l) => x % BANKS === b && (l === 0 || !R.a.slice(0, l).includes(x))).length), CW = G.dx - (small ? 1.6 : 2);
      // First, each value falls into the head of its bank. The heads lie above these small squares.
      const seen = new Set(), leg = small ? 0.4 : 0.45;
      if (go) R.a.forEach((a, l) => { const s = R.step[l]; if (seen.has(a)) return; seen.add(a); L.push({ k: `a${id}-${l}`, t: "cell", x: bankX(a % 32), y: HEAD, w: CW - 4, h: 9, r: 2, tone: tone(hueOf(f, a)), c: "is-f", g: 0.1, z: 0.6, start: [bankX(a % 32), G.y + G.dy * (Math.floor(a / 32) + 0.5), G.dy, G.dy], delay: instant ? 0 : (s - 1) * PACE, time: leg, ease: "in" }); });
      for (let b = 0; b < BANKS; b++) {
        const n = go ? users[b] : 0;
        L.push({ k: `h${b}`, t: "cell", x: bankX(b), y: HEAD, w: CW, h: small ? 14 : 18, r: 4, s: small ? null : b, f: 10.5, c: n > 1 ? "is-c0 is-f" : n ? "is-c2 is-f" : "is-c2", g: n > 1 ? 0.3 : 0, z: 0.5 });
        if (small && (b % 8 === 0 || b === 31)) text(`hn${b}`, bankX(b), HEAD + 16, String(b), { a: "middle", c: "is-tick" });
      }
      // Then it goes on to its lane, which shows the step in which it arrives.
      L.push({ k: "warp", t: "area", x: G.x - 6, y: LANES - (small ? 13 : 18), w: 32 * G.dx + 12, h: small ? 26 : 36, r: 8 });
      for (let l = 0; l < 32; l++) L.push({ k: `l${l}`, t: "cell", x: bankX(l), y: LANES, w: CW, h: small ? 18 : 26, r: 3.5, c: "is-slot", g: 0, z: 0 });
      if (go) R.a.forEach((a, l) => L.push({ k: `b${id}-${l}`, t: "cell", x: bankX(l), y: LANES, w: CW, h: small ? 18 : 26, r: 3.5, s: small ? null : R.step[l], f: 10.5, tone: tone(hueOf(f, a)), c: "is-f is-v", g: 0.08, z: 0.5, start: [bankX(a % 32), HEAD, CW - 4, 9], delay: instant ? 0 : (R.step[l] - 1) * PACE + leg * 0.9, time: 0.36, ease: "out" }));
      if (small) text("lane-t", G.x - 4, LANES + 24, "the lanes of the warp"); else { text("bank-n", G.x - 11, HEAD, "bank", { a: "end", f: 11.5 }); text("lane-n", G.x - 11, LANES, "lane", { a: "end", f: 11.5 }); text("step-n", G.x + 32 * G.dx + 6, LANES + 30, "the step in which the value arrives", { a: "end", f: 11.5 }); }
      if (f.view === "k") bars(L, f, text); else tileOf(L, f, text);
      // The number of steps counts up while the values fall.
      const low = small && f.view === "k";
      text("steps-t", low ? G.x : C.x, low ? 524 : C.y, go && R.steps === 1 ? "step for this load" : "steps for this load", { f: 12.5, c: "is-strong" });
      text("steps", low ? G.x + 134 : C.x, low ? 523 : C.y + 34, go ? String(R.steps) : "?", { f: low ? 30 : 40, c: `is-num ${go && R.steps > 1 ? "is-c0" : go ? "is-ok" : ""}`, ...(go && !instant && R.steps > 1 ? { from: 0, time: R.steps * PACE + 0.2, delay: 0.1 } : {}) });
      board.draw(L, instant);
      const sample = f.view === "k" ? `5 \u00b7 ${f.k}` : f.read === "row" ? `(${f.view} \u00b7 ${f.at} + 5)` : `(${f.view} \u00b7 5 + ${f.at})`;
      show([["different banks", go ? R.banks : "?"], ["the bank for lane 5", go ? nb(`${sample} % 32 = ${R.a[5] % 32}`) : "?"]]);
      ui.setCaption(say(f));
      if (pick) { pick.set(f.read || read); if (f.k) kTool.set(f.k); }
      if (f.read) read = f.read;
      if (f.k) k = f.k;
    }
    const hueOf = (f, a) => (f.view === "k" ? Math.floor(a / f.k) : a % +f.view);
    // The tile as the program sees it, with the row or the column that the warp reads.
    function tileOf(L, f, text) {
      const w = +f.view, side = 32 * T.d;
      text("tile-t", T.x - 2, T.y - 16, `tile[32][${w}]`, { c: "is-code is-strong", f: 13 });
      L.push({ k: "tile", t: "area", x: T.x - 4, y: T.y - 4, w: w * T.d + 8, h: side + 8, r: 6, c: "is-c2 is-line" });
      if (w === 33 && !small) text("pad", T.x + 33 * T.d + 4, T.y + side + 16, "not used", { a: "end", f: 11.5 });
      for (let i = 0; i < 32; i++) L.push(f.read === "row" ? { k: `t${i}`, t: "area", x: T.x, y: T.y + T.d * i, w: 32 * T.d, h: T.d, r: 1, c: "is-soft is-pick", o: 0.01, say: `row ${i}` } : { k: `t${i}`, t: "area", x: T.x + T.d * i, y: T.y, w: T.d, h: side, r: 1, c: "is-soft is-pick", o: 0.01, say: `column ${i}` });
      if (f.phase !== "look") { const row = f.read === "row"; L.push({ k: "sel", t: "area", x: row ? T.x - 2 : T.x + T.d * f.at - 1.5, y: row ? T.y + T.d * f.at - 1.5 : T.y - 2, w: row ? 32 * T.d + 4 : T.d + 3, h: row ? T.d + 3 : side + 4, r: 3, c: "is-cur is-line" }); }
    }
    // The steps for every number of values.
    function bars(L, f, text) {
      const d = BAR.w / 33, base = BAR.y + BAR.h, Y = (n) => (BAR.h * n) / 32;
      const name = small ? ["steps, if each thread has this many values"] : ["steps, if each thread", "has this many values"];
      name.forEach((s, i) => text(`bar-t${i}`, BAR.x - 2, BAR.y - 20 - 16 * (name.length - 1 - i), s, { c: "is-strong", f: 12.5 }));
      L.push({ k: "base", t: "line", x: BAR.x, y: base, x2: BAR.x + BAR.w, y2: base, c: "is-axis" });
      for (let q = 1; q <= 33; q++) {
        const n = Math.max(...bankSteps(range(32, (l) => l * q))), x = BAR.x + d * (q - 0.5), now = q === f.k;
        L.push({ k: `q${q}`, t: "cell", x, y: base - Y(n) / 2 - 1, w: d - (small ? 3 : 1.7), h: Math.max(3, Y(n)), r: 1.5, c: now ? (n > 1 ? "is-c0 is-f" : "is-ok is-f") : "is-c7 is-f", o: now ? 1 : 0.55, g: now ? 0.25 : 0, z: 0 });
        L.push({ k: `p${q}`, t: "area", x: x - d / 2, y: BAR.y - 6, w: d, h: BAR.h + 26, r: 1, c: "is-soft is-pick", o: 0.01, say: `${plural(q, "value")}: ${plural(n, "step")}` });
        if (q === 1 || q % 8 === 0 || now) text(`x${q}`, x, base + 13, String(q), { a: "middle", c: now ? "is-num" : "is-tick", f: now ? 12 : 10.5, o: now || Math.abs(q - f.k) > 2 ? 1 : 0 });
      }
    }
    function say(f) {
      if (f.words) return f.words;
      if (f.view === "k") {
        const lanes = range(32, (l) => l * f.k), used = new Set(lanes.map((a) => a % BANKS)).size, most = Math.max(...bankSteps(lanes)), apart = f.k === 1 ? "next to each other" : `${f.k} places apart`;
        return most === 1 ? `With ${plural(f.k, "value")} for every thread, the lanes are ${apart}. They now use **all 32 banks**, and the load takes a single step.` : used === 1 ? `The lanes are ${apart}, which means that all of them read from **the same bank**. The load takes ${most} steps.` : `The lanes are ${apart} and only use **${used} of the 32 banks**. The load therefore takes ${most} steps.`;
      }
      if (f.read === "row") return `The warp reads row ${f.at}. Its elements are next to each other in the memory and therefore in **32 different banks**, which deliver all of them in one step.`;
      return f.view === "32" ? `The warp reads column ${f.at}. All of its elements are in **bank ${f.at}**, which only delivers one value at a time. The last lane must wait until step 32.` : `The warp reads column ${f.at}. Its elements now lie on a slanted line through **32 different banks**, which deliver all of them in one step.`;
    }
    const hold = (steps) => (steps * PACE + 2.4) / 1.6;
    const films = {
      32: [{ view: "32", phase: "look", read: "row", at: 6, hold: 1.7, words: "This is a tile of 32 \u00d7 32 elements in the shared memory. An element has the same colour in both pictures. Every column of the tile lies in a single bank." }, { view: "32", phase: "read", read: "row", at: 6, hold: hold(1) }, { view: "32", phase: "read", read: "col", at: 6, hold: hold(32) }],
      33: [{ view: "32", phase: "look", read: "col", at: 6, hold: 1.2, words: "Here's the tile with 32 columns again, where every column lies in a single bank." }, { view: "33", phase: "look", read: "col", at: 6, hold: 1.9, words: "Now every row is one element longer. A row therefore begins one bank further to the right than the row before it, and the columns **become slanted**." }, { view: "33", phase: "read", read: "col", at: 6, hold: hold(1) }, { view: "33", phase: "read", read: "row", at: 6, hold: hold(1), words: "A row still goes through 32 different banks. With the additional column, rows and columns are **both fast**." }],
      k: [{ view: "k", phase: "look", k: 16, hold: 1.8, words: "Here, every thread adds up 16 neighbours, which have the same colour. All lanes start at the same time with the first of their values." }, { view: "k", phase: "read", k: 16, hold: hold(16) }, { view: "k", phase: "read", k: 15, hold: hold(1) }],
    };
    player = film(fig, films[32], 1600, draw, say);
    const B = tools(ui), mine = (f) => swap(player, [{ ...f, phase: "look", hold: 0.7, words: undefined }, { ...f, hold: 2 }]);
    pick = B.toggle("The warp reads", [["row", "A row"], ["col", "A column"]], read, (v) => { read = v; mine({ view, phase: "read", read, at: 6 }); });
    kTool = B.slider("Values for each thread", { min: 1, max: 33, value: k }, (v) => { k = v; mine({ view: "k", phase: "read", k }); });
    function tools_() { pick.el.hidden = view === "k"; kTool.el.hidden = view !== "k"; }
    tools_();
    board.pick((key) => { const m = /^([tp])(\d+)$/.exec(key); if (m) mine(m[1] === "t" ? { view, phase: "read", read, at: +m[2] } : { view: "k", phase: "read", k: +m[2] }); });
    if (reduced.matches) player.go(2, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ reduce-levels */
  /* The sum of 8,192 values. In the first view, four blocks with 256 threads add them up on three levels. In the second view, each
     value goes to the sum with an atomic operation of its own. Each value is a point, and it's bright if it's large. */
  register("reduce-levels", (fig) => {
    const N = 8192, BLOCKS = 4, PIECE = N / BLOCKS, THREADS = 256, ROUNDS = PIECE / THREADS, HUES = [5, 1, 3, 6], rand = rng(42);
    const values = Uint8Array.from(range(N, () => Math.floor(rand() * 4))), total = sum([...values]);
    // The sums on all levels: after each round of the threads, after each round of the lanes, and then of the warps and the blocks.
    const thread = Array.from({ length: ROUNDS + 1 }, () => new Uint16Array(BLOCKS * THREADS));
    for (let r = 1; r <= ROUNDS; r++) for (let b = 0; b < BLOCKS; b++) for (let t = 0; t < THREADS; t++) thread[r][b * THREADS + t] = thread[r - 1][b * THREADS + t] + values[b * PIECE + (r - 1) * THREADS + t];
    const lanes = [thread[ROUNDS]];
    for (let d = 16; d > 0; d /= 2) lanes.push(lanes[lanes.length - 1].map((s, i, old) => ((i % 32) + d < 32 ? s + old[i + d] : s)));
    const warpSum = (b, w) => lanes[5][b * THREADS + 32 * w], blockSum = (b) => sum(range(8, (w) => warpSum(b, w)));
    // The queue of the second view. Nobody knows in which order the threads come.
    const order = shuffle(range(N), rng(9)), prefix = [0];
    for (const i of order) prefix.push(prefix[prefix.length - 1] + values[i]);

    let view = "tree", player = null;
    const ui = frame(fig, { title: "The sum of 8,192 values", tabs: [["tree", "Three levels"], ["line", "Only atomic operations"]], tab: view, onTab: (v) => { view = v; replay(player, films[v]); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 420 : 410, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x: 11, wide: 105, lane: 3.0, warp: 6.4, px: 1.5, py: 2.3, array: 30, block: 146, shared: 234, sum: 268, mem: [334, 62], dot: 1.5, ball: 2.8 } : { x: 14, wide: 212, lane: 6.1, warp: 9.6, px: 3.05, py: 3.05, array: 28, block: 160, shared: 266, sum: 304, mem: [342, 60], dot: 2.7, ball: 5 };
    const threadAt = (b, t) => [G.x + b * G.wide + G.lane * ((t % 32) + 0.5), G.block + G.warp * ((t >> 5) + 0.5)];
    const valueAt = (i) => { const b = Math.floor(i / PIECE), q = i % PIECE; return [G.x + b * G.wide + G.px * ((q % 64) + 0.5), G.array + G.py * (31 - (q >> 6) + 0.5)]; };      // the first values are the lowest ones
    const goal = small ? [215, 366] : [430, 372];
    // The queue goes up and down in columns of 100 values. Its front is next to the number.
    const COLUMN = 100, Q = small ? { x: 414, y: 44, dx: 4.9, dy: 2.2 } : { x: 690, y: 36, dx: 8.2, dy: 2.95 }, place = (n) => { const c = Math.floor(n / COLUMN), r = n % COLUMN; return [Q.x - Q.dx * c, Q.y + Q.dy * (c % 2 ? COLUMN - 1 - r : r)]; }, door = small ? [330, 344] : [782, 184];
    const shades = 8, palette = [...HUES.flatMap((h) => [18, 45, 72, 100].map((p) => mix(`var(--vz-c${h})`, p))), ...HUES.flatMap((h) => range(shades, (s) => mix(`var(--vz-c${h})`, 24 + (76 * s) / (shades - 1))))];
    const floor = new Points(board, [0, 0, W, H], { palette: HUES.map((h) => mix(`var(--vz-c${h})`, 30)), size: G.dot, arc: 0, ground: true }), way = new Lines(board, [[mix("var(--fg)", 16), small ? 0.8 : 1.2]], { light: 0 });
    // The array stays in the memory when it's read, and the threads stay in their places.
    const stay = [...range(N, (i) => [valueAt(i), Math.floor(i / PIECE), 1]), ...range(BLOCKS * THREADS, (i) => [threadAt(i >> 8, i & 255), i >> 8, (0.62 * G.ball) / G.dot])];
    let shown = null;
    const turns = range(Math.ceil(N / COLUMN)).flatMap((c) => { const [x, y] = place(c * COLUMN), [x2, y2] = place(Math.min(N - 1, c * COLUMN + COLUMN - 1)); return [[x, y, x2, y2], ...((c + 1) * COLUMN < N ? [[x2, y2, x2 - Q.dx, y2]] : [])]; }).flat();
    const cloud = new Points(board, [0, 0, W, H], { palette, size: G.dot, arc: 0.08, under: true }), balls = new Points(board, [0, 0, W, H], { palette, size: G.ball, arc: 0.05 });

    function points(f, instant) {
      const x = new Float32Array(N), y = new Float32Array(N), c = new Uint8Array(N), size = new Float32Array(N), delay = new Float32Array(N), M = BLOCKS * THREADS;
      const set = (i, [a, b]) => { x[i] = a / W; y[i] = b / H; };
      for (let i = 0; i < N; i++) {
        const b = Math.floor(i / PIECE), q = i % PIECE, r = q >> 8, t = q % THREADS;
        c[i] = 4 * b + values[i];
        if (f.view === "tree") { const down = r < f.round; set(i, down ? threadAt(b, t) : valueAt(i)); size[i] = down && (r < f.round - 1 || f.fold) ? 0 : 1; delay[i] = (t >> 5) / 9 + (t % 32) / 300; }
      }
      if (f.view === "line") order.forEach((i, n) => { const gone = n < f.taken; set(i, gone ? door : place(n - f.taken)); size[i] = gone && n < f.before ? 0 : 1; delay[i] = gone ? (n - f.before) / Math.max(1, f.taken - f.before) : 0; });
      cloud.set({ x, y, c, size, delay }, { time: f.time || 1, instant });
      const a = { x: new Float32Array(M), y: new Float32Array(M), c: new Uint8Array(M), size: new Float32Array(M) }, k = f.fold || 0, live = 32 >> k, S = f.view === "tree" ? (k ? lanes[k] : thread[f.round]) : null, most = 3 * ROUNDS * 2 ** k;
      for (let i = 0; i < M; i++) {
        const b = i >> 8, t = i & 255, l = t & 31, on = l % live, [px, py] = threadAt(b, t - l + on);
        a.x[i] = px / W; a.y[i] = py / H;
        a.c[i] = 16 + shades * b + (S && f.round ? clamp(Math.round(((shades - 1) * S[i - l + on]) / (0.72 * most)), 1, shades - 1) : 0);
        a.size[i] = !S || !f.round || f.stage ? 0 : l < live ? 1 + 0.13 * k : l < 2 * live ? 0.9 : 0;      // the lanes that are just coming are still there
      }
      balls.set(a, { time: 0.9, instant });
      if (shown === f.view) return;
      shown = f.view;
      floor.set({ x: stay.map(([[p]]) => p / W), y: stay.map(([[, p]]) => p / H), c: stay.map(([, b]) => b), size: stay.map(([, , s]) => (shown === "tree" ? s : 0)) }, { instant: true });
      way.set({ ends: shown === "tree" ? [-99, -99, -99, -99] : turns });
    }
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m });
      points(f, instant);
      if (f.view === "tree") {
        L.push({ k: "array", t: "area", x: 4, y: G.array - 7, w: W - 8, h: 32 * G.py + 14, r: 8, c: "is-c5" });
        text("array-t", G.x, G.array - (small ? 17 : 17), small ? "8,192 values in the memory of the GPU" : "an array with 8,192 values in the memory of the GPU", { c: "is-strong", f: 12.5 });
        for (let b = 0; b < BLOCKS; b++) {
          const x = G.x + b * G.wide, w = 32 * G.lane, tone = `is-c${HUES[b]}`, done = f.stage === "warps" || f.stage === "blocks";
          L.push({ k: `b${b}`, t: "area", x: x - 5, y: G.block - 5, w: w + 10, h: 8 * G.warp + 10, r: 8, c: tone });
          for (let q = 0; q < 8; q++) L.push({ k: `w${b}-${q}`, t: "area", x: x - 1.5, y: G.block + G.warp * q + 0.7, w: w + 3, h: G.warp - 1.4, r: 3, c: `${tone} is-soft`, o: 0.9 });
          text(`bt${b}`, x + w, G.block - 14, `block ${b}`, { a: "end", f: small ? 11 : 12, c: tone });
          // The shared memory of the block, with a place for the sum of each warp.
          const c = w / 8, one = f.stage === "blocks";
          for (let q = 0; q < 8; q++) {
            const sx = x + c * (q + 0.5);
            L.push({ k: `s${b}-${q}`, t: "cell", x: sx, y: G.shared, w: c - (small ? 2 : 3), h: small ? 14 : 22, r: 4, c: "is-c2", o: done ? 1 : 0.5, g: 0, z: 0 });
            if (done && !f.sent) L.push({ k: `v${b}-${q}`, t: "cell", x: one ? x + w / 2 : sx, y: one ? G.sum : G.shared, w: one ? 20 : c - (small ? 2 : 3), h: one ? 14 : small ? 14 : 22, r: 4, s: small || one ? null : warpSum(b, q), f: 10.5, c: `${tone} is-f`, g: 0.06, z: 0.4, start: [threadAt(b, 32 * q)[0], threadAt(b, 32 * q)[1], G.ball, G.ball], delay: one ? 0 : 0.03 * q, time: 0.6, ease: "io" });
          }
          if (one) {
            const sent = b < f.sent;
            L.push({ k: `u${b}`, t: "cell", x: x + w / 2, y: G.sum, w: small ? 54 : 70, h: small ? 24 : 27, r: 6, s: comma(blockSum(b)), f: small ? 12 : 14, c: sent ? tone : `${tone} is-f`, g: sent ? 0 : 0.1, z: 0.6, start: [x + w / 2, G.sum, 10, 10], delay: instant ? 0 : 0.45, time: 0.3 });
            if (sent) L.push({ k: `go${b}`, t: "cell", x: goal[0], y: goal[1], w: 24, h: 16, r: 5, c: `${tone} is-f`, g: 0.2, z: 0.5, start: [x + w / 2, G.sum, small ? 54 : 70, 24], time: 0.55, ease: "in" });
          }
        }
        if (!small) text("sh-t", G.x + 3 * G.wide + 32 * G.lane, G.sum, f.stage === "blocks" ? "" : "shared memory of each block", { a: "end", f: 11.5 }); else text("sh-t", G.x, G.sum, f.stage === "blocks" ? "" : "shared memory of each block", { f: 11.5 });
        const [my, mh] = G.mem, s = sum(range(f.sent || 0, blockSum));
        L.push({ k: "mem", t: "area", x: 4, y: my, w: W - 8, h: mh, r: 9, c: "is-c5" });
        text("mem-t", G.x, my + (small ? 15 : 30), "memory of the GPU", { c: "is-strong", f: 12.5 });
        number(L, goal, f.sent ? s : 0, f.sent ? s - blockSum(f.sent - 1) : null, instant, f.sent > 0 && f.stage === "blocks");
        if (!small) text("mem-u", W - 16, my + 30, "the sum of all values", { a: "end" }); else text("mem-u", W - 14, my + 15, "the sum", { a: "end" });
      } else {
        const [x, y] = door;
        L.push({ k: "mem", t: "area", x: small ? 236 : 710, y: small ? 292 : 24, w: small ? 188 : 144, h: small ? 104 : 306, r: 9, c: "is-c5" });
        text("mem-t", x, small ? 382 : 312, "memory of the GPU", { a: "middle", c: "is-strong", f: 12.5 });
        text("mem-u", x, small ? 308 : 44, "the sum of all values", { a: "middle" });
        number(L, door, prefix[f.taken], f.taken ? prefix[f.before] : null, instant, f.taken > 0);
        text("line-t", small ? 14 : 24, small ? 22 : 16, small ? "8,192 threads, each with one value" : "8,192 threads, and each of them has one value", { c: "is-strong", f: 12.5 });
        if (!small) text("line-u", 24, 356, "The order is random, because nobody knows which thread comes first.", { f: 12 }); else { text("line-u", 14, 306, "The order is random:", { f: 12 }); text("line-v", 14, 322, "nobody knows which", { f: 12 }); text("line-w", 14, 338, "thread comes first.", { f: 12 }); }
      }
      board.draw(L, instant);
      const ops = f.view === "line" ? f.taken : f.sent || 0;
      show(f.view === "line" ? [["atomic operations", comma(ops)], ["threads that wait", comma(N - ops)]] : [[small ? "rounds" : "rounds of the threads", f.round], [small ? "in a warp" : "rounds in a warp", f.fold || 0], ["atomic operations", ops]]);
      ui.setCaption(f.words);
    }
    // The one number that all blocks (or all threads) change. It flashes with each change.
    function number(L, [x, y], s, from, instant, hot) {
      L.push({ k: "total", t: "cell", x, y, w: small ? 96 : 112, h: 34, r: 8, s: comma(s), f: 17, c: "is-c0 is-f", g: hot ? 0.3 : 0.05, z: 0.8, ...(from != null && !instant ? { from, time: 0.45, delay: 0.35 } : {}) });
    }
    const T0 = { view: "tree", round: 0 }, ADD = "In every round, all threads load a value and add it to their own sum. This is fast, since the 32 lanes of a warp load neighbours.", FOLD = "The lanes of a warp can read each other's registers. The right half passes its sums to the left half, and after five rounds, **lane 0** has the sum of the whole warp.", FEW = "Every block adds its sum to a number in the memory of the GPU. For all of the 8,192 values, this only takes **4 atomic operations**.";
    const films = {
      tree: [
        { ...T0, hold: 2, words: "The array is divided into four pieces, one for every block. The rows of a block are its 8 warps, and the points are its 256 threads." },
        ...range(ROUNDS, (i) => ({ ...T0, round: i + 1, words: ADD })),
        ...range(5, (i) => ({ ...T0, round: ROUNDS, fold: i + 1, hold: i ? 1 : 1.3, words: FOLD })),
        { ...T0, round: ROUNDS, fold: 5, stage: "warps", hold: 2, words: "The warps can't read each other's registers. Lane 0 of every warp therefore writes its sum into the **shared memory** of the block." },
        { ...T0, round: ROUNDS, fold: 5, stage: "blocks", sent: 0, hold: 1.8, words: "After a barrier, a single thread adds up the 8 sums of its block." },
        ...range(BLOCKS, (i) => ({ ...T0, round: ROUNDS, fold: 5, stage: "blocks", sent: i + 1, hold: i === BLOCKS - 1 ? 2.5 : 1, words: FEW })),
      ],
      line: (() => {
        const at = [0, 1, 2, 4, 8, 16, 32, 64, 128, 328, 728, 1528, ...range(6, (i) => 2528 + 1000 * i), N];      // from here on, the line moves by whole columns
        return at.map((taken, i) => ({ view: "line", taken, before: i ? at[i - 1] : 0, time: i > 8 ? 1.05 : 0.9, hold: i ? (i === at.length - 1 ? 2.4 : 1) : 2, words: i === 0 ? "Here, every thread adds its value directly to the sum. Since the GPU can only do these additions one after the other, the threads must wait in a line." : i < 9 ? "The number only takes one value at a time." : i < at.length - 1 ? "From now on, we're in fast motion. The result will be right, but every one of the 8,192 values takes an atomic operation." : "The sum is the same, but it took **8,192 atomic operations**. With the three levels, 4 of them are enough." }));
      })(),
    };
    player = film(fig, films.tree, 1050, draw, (f) => f.words);
    if (reduced.matches) player.go(films.tree.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ float-order */
  /* Ten million random floats between 0 and 1, added up by 245 blocks on our GPU. These are the sums of the blocks, in thousandths
     above 20,000 (the last block had fewer numbers). With Math.fround, they are exactly the floats of the kernel. */
  const BLOCK_SUMS = [
    368566, 483746, 512508, 391875, 499158, 410883, 412609, 599522, 560133, 478813, 426895, 430699, 359162, 385227, 531838, 485033, 459578, 456332, 442674, 501600,
    495736, 478383, 523473, 581334, 492455, 585732, 517301, 527924, 591356, 517037, 532420, 537553, 406813, 534313, 487094, 477832, 492106, 411381, 508887, 493031,
    421381, 514969, 427350, 477912, 479633, 476080, 475158, 512078, 471311, 505178, 385785, 464680, 566285, 377815, 405014, 450320, 415631, 466041, 453443, 452031,
    398033, 528186, 423287, 527549, 437690, 461297, 397789, 479545, 464430, 417709, 464816, 508252, 452406, 409170, 449004, 477211, 475676, 420020, 492477, 454125,
    399145, 545961, 500215, 422918, 495270, 458375, 388996, 517887, 378740, 445920, 401141, 449217, 497754, 491926, 497600, 407207, 484498, 488037, 377281, 531736,
    406260, 530145, 498508, 571697, 473574, 539633, 407973, 450229, 451190, 501092, 490932, 470049, 448625, 464383, 540664, 395047, 449662, 534908, 558098, 464053,
    502107, 481566, 485488, 474815, 506568, 433857, 473787, 462023, 489459, 371025, 443070, 501356, 473320, 476953, 518479, 478543, 396162, 522934, 424975, 531715,
    609936, 387190, 374418, 439184, 454223, 506805, 392606, 466535, 470648, 478863, 558184, 525549, 494834, 481615, 460170, 417721, 507121, 369193, 496082, 394523,
    521930, 494828, 529398, 469627, 415238, 423959, 487100, 611184, 436836, 510758, 446984, 429633, 419012, 530865, 506277, 473900, 467041, 355365, 469900, 509664,
    469254, 500887, 495754, 448102, 547457, 522613, 398945, 568666, 375762, 504945, 451209, 432613, 455262, 436531, 463422, 452436, 492533, 384441, 436691, 410471,
    496326, 545867, 484100, 422074, 464471, 474584, 421852, 443688, 547727, 499045, 552904, 502445, 489191, 446022, 523996, 524311, 417190, 474629, 400914, 485418,
    499977, 462625, 450250, 515264, 430908, 535609, 422201, 470000, 511199, 438580, 468598, 496283, 528865, 430279, 519916, 491545, 417705, 514426, 468156, 438330,
    512461, 503820, 462688, 504315, -17125275].map((q) => Math.fround(20000 + q / 1000));
  const EXACT = 4998028.889, RUNS = [[26.5, 2], [27, 3], [27.5, 13], [28, 32], [28.5, 51], [29, 50], [29.5, 33], [30, 10], [30.5, 6]];      // 200 runs with atomic operations
  const addUp = (order) => order.reduce((s, b) => Math.fround(s + BLOCK_SUMS[b]), 0);

  register("float-order", (fig) => {
    const MOST = 4000, BASE = 4998000, PARTS = BLOCK_SUMS.length, inOrder = range(PARTS), rand = rng(21);
    let view = "atomic", player = null, more = null, mine = [];
    const ui = frame(fig, { title: "The sum of ten million numbers", tabs: [["atomic", "Atomic operations"], ["fixed", "A fixed order"], ["own", "Your browser"]], tab: view, onTab: (v) => { view = v; more.hidden = v !== "own"; replay(player, films[v]()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 384 : 392, board = new Board(ui, W, H), show = facts(ui.stage);
    const S = { x: small ? 8 : 12, w: small ? 398 : 816, y: 40, h: small ? 18 : 20 }, end = [S.x + S.w + (small ? 7 : 12), S.y], P = { x: small ? 10 : 14, w: small ? 410 : 832, top: 92, base: H - 44 };
    // Orange is an atomic operation, as in the other figures of this chapter.
    const KIND = { atomic: 0, fixed: 1, own: 2 }, cloud = new Points(board, [0, 0, W, H], { palette: ["var(--vz-c0)", "var(--vz-ok)", "var(--vz-c1)"], size: 1, arc: 0.12 });
    const orders = [inOrder, ...range(3, () => shuffle([...inOrder], rand))];
    const measured = shuffle(RUNS.flatMap(([v, n]) => Array(n).fill(v)), rng(4)), fixedRuns = Array(200).fill(addUp(inOrder) - BASE);
    // The browser adds the sums in a random order, as often as the reader wants.
    function compute(n) { while (mine.length < n) { orders[3] = shuffle([...inOrder], rand); mine.push(addUp(orders[3]) - BASE); } }

    function draw(f, instant) {
      const all = f.list, n = f.n, L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m });
      // The axis. Neighbouring floats are 0.5 apart here, so each possible result has a column of its own.
      const low = f.wide ? Math.min(24, ...all) : 26, high = f.wide ? Math.max(34, ...all) : 31, step = P.w / (2 * (high - low) + 1), X = (v) => P.x + step * (2 * (v - low) + 0.5);
      const count = new Map(), pile = all.slice(0, n).map((v) => { const c = count.get(v) || 0; count.set(v, c + 1); return c; }), most = Math.max(1, ...count.values()), room = 0.34 * step, tall = P.base - P.top - 12;      // the line of the exact sum needs its place, too
      // As many dots side by side as give the largest dots.
      let per = 1, d = 0;
      for (let k = 1; k <= 24; k++) { const q = Math.min(small ? 9 : 13, room / k, tall / Math.ceil(most / k)); if (q > d) { d = q; per = k; } }
      const x = new Float32Array(MOST).fill(end[0] / W), y = new Float32Array(MOST).fill(end[1] / H), c = new Uint8Array(MOST), size = new Float32Array(MOST), delay = new Float32Array(MOST), old = f.old || 0;
      for (let i = 0; i < n; i++) { const wide = Math.min(per, most), q = pile[i]; x[i] = (X(all[i]) + d * ((q % per) - (wide - 1) / 2)) / W; y[i] = (P.base - 2 - d * (Math.floor(q / per) + 0.5)) / H; c[i] = KIND[f.kind]; size[i] = 0.92 * d; delay[i] = i < old ? 0 : f.sweep ? 1 : (i - old) / Math.max(1, n - old); }
      cloud.set({ x, y, c, size, delay }, { time: f.sweep ? 3 : n - old > 1 ? 2.6 : 1.1, instant });

      text("strip-t", S.x, 16, small ? "the sums of 245 blocks, in the order of the additions" : "the sums of the 245 blocks, in the order in which they are added", { c: "is-strong", f: small ? 11.5 : 12.5 });
      orders[f.order].forEach((b, i) => L.push({ k: `s${b}`, t: "cell", x: S.x + (S.w * (i + 0.5)) / PARTS, y: S.y, w: S.w / PARTS - (small ? 0.3 : 0.8), h: S.h, r: 0.8, tone: ramp(b / (PARTS - 1)), c: "is-f", g: 0, z: 0, time: f.sweep ? 0.55 : 0.9, ease: "io" }));
      // The additions go through the strip from the left to the right, and the result comes out at its end.
      if (f.sweep && !instant) L.push({ k: `sweep${f.order}`, t: "cell", x: end[0], y: S.y, w: 3, h: S.h + 10, r: 1.5, c: "is-ink is-f", g: 0, z: 0.5, start: [S.x, S.y], time: 0.7, delay: 0.45, ease: "io" });
      L.push({ k: "exact", t: "line", x: X(EXACT - BASE), y: P.top - 8, x2: X(EXACT - BASE), y2: P.base, c: "is-ink", w: 1.6, g: 0 });
      text("exact-t", X(EXACT - BASE) + 8, P.top - 8, small ? "exact: 4,998,028.889" : "the exact sum is 4,998,028.889", { c: "is-strong" });
      L.push({ k: "base", t: "line", x: P.x, y: P.base, x2: P.x + P.w, y2: P.base, c: "is-axis" });
      for (let v = low; v <= high; v += 0.5) {
        const whole = Number.isInteger(v);
        L.push({ k: `t${v}`, t: "line", x: X(v), y: P.base, x2: X(v), y2: P.base + (whole ? 6 : 3), c: "is-axis" });
        if (whole) text(`x${v}`, X(v), P.base + 17, small ? String(v) : comma(BASE + v), { a: "middle", c: "is-tick" });
      }
      text("axis", P.x + P.w, P.base + 34, small ? "the result \u2212 4,998,000" : "the result of a run", { a: "end", f: 11.5 });
      // The result of a single run is also a number at its dot.
      if (n && n - old === 1 && n < 4) { const v = all[n - 1]; text("one", X(v) + 14, P.base - 2 - d * (Math.floor(pile[n - 1] / per) + 0.5), fixed(BASE + v, 1), { c: "is-num", f: 14, delay: instant ? 0 : 2.3 }); }
      board.draw(L, instant);
      const list = [...count.keys()];
      show([["runs", comma(n)], ["different results", n ? list.length : "\u2013"], ["highest \u2212 lowest", n ? fixed(Math.max(...list) - Math.min(...list), 1) : "\u2013"]]);
      ui.setCaption(f.words);
    }
    const first = `${fixed(BASE + measured[0], 1)}`, M = { kind: "atomic", list: measured, order: 0 }, F = { kind: "fixed", list: fixedRuns, order: 0 }, films = {
      atomic: () => [
        { ...M, n: 0, hold: 1.5, words: "The 245 blocks have added up their pieces of ten million numbers. Every bar is one of these sums, and its colour shows where the piece is in the array." },
        { ...M, n: 1, order: 1, sweep: true, hold: 1.7, words: `With atomic operations, the sums are added in the order in which the blocks finish. The first run gives us ${first}.` },
        { ...M, n: 2, old: 1, order: 2, sweep: true, hold: 1.6, words: "In the next run, the blocks finish in a different order, and we get a **different result**." },
        { ...M, n: 200, old: 2, order: 3, hold: 2.5, words: "After 200 runs, there are **nine different results**. The gaps between the columns are no accident: neighbouring `float`s of this size are 0.5 apart." },
      ],
      fixed: () => [
        { ...F, n: 0, order: 1, hold: 0.8, words: "Now the blocks write their sums into an array, in which every block has its own place." },
        { ...F, n: 1, order: 0, sweep: true, hold: 1.7, words: `Then we add up this array from the beginning to the end. The order is always the same, and the result is ${fixed(BASE + fixedRuns[0], 1)}.` },
        { ...F, n: 200, old: 1, order: 0, hold: 2.5, words: `All 200 runs give us **${fixed(BASE + fixedRuns[0], 1)}**. This isn't the exact sum either, but at least it doesn't change any more.` },
      ],
      own: () => {
        compute(200);
        const O = { kind: "own", list: mine, order: 3, wide: true }, n = mine.length;
        return [{ ...O, n: 0, order: 0, hold: 0.8, words: "Your browser has the same 245 sums. It adds them up in a random order with 32-bit `float`s and draws a dot for the result." }, { ...O, n, words: own(n), hold: 2 }];
      },
    };
    const own = (n) => `These are ${comma(n)} random orders with **${new Set(mine.slice(0, n)).size} different results**. The GPU gave us fewer, since its blocks don't finish in a completely random order.`;
    player = film(fig, films.atomic(), 1900, draw, (f) => f.words);
    more = tools(ui).button("200 more", () => {
      const old = mine.length;
      compute(Math.min(MOST, old + 200));
      more.disabled = mine.length >= MOST;
      swap(player, [films.own()[0], { kind: "own", list: mine, order: 3, wide: true, n: mine.length, old, words: own(mine.length) }]);
    });
    more.hidden = true;
    if (reduced.matches) player.go(3, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ hash-tree */
  /* The hash value of 16 characters as a tree. The colour of a character is its place in the text, so one can see in each round
     whether the characters are still in order. */
  const quoted = (text) => `\`${nb(text).replace(/\*\*/g, "*\u2060*")}\``;      // a text of the reader as code, with all of its spaces
  const plain = (text) => text.replace(/[^\x20-\x7e]|`/g, "");                  // one byte for each character, as in the kernel

  register("hash-tree", (fig) => {
    const N = 16, D = [1, 2, 4, 8], EXAMPLE = "reduce and scan!";
    const loop = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 0);
    const combine = (a, b) => ({ at: [...a.at, ...b.at], hash: (Math.imul(a.hash, b.power) + b.hash) >>> 0, power: Math.imul(a.power, b.power) >>> 0, a, b });
    // All rounds of the tree. In the first view a part takes its right neighbour, and in the second one it takes the part that is half of the row away.
    function tree(text, near) {
      const rows = [range(N, (i) => ({ at: [i], lane: i, ...(i < text.length ? { hash: text.charCodeAt(i), power: 31 } : { hash: 0, power: 1 }) }))];
      for (let n = N / 2; n >= 1; n /= 2) { const r = rows[rows.length - 1]; rows.push(range(n, (j) => { const [p, q] = near ? [2 * j, 2 * j + 1] : [j, j + n]; return { ...combine(r[p], r[q]), lane: r[p].lane, from: [p, q] }; })); }
      return rows;
    }
    let view = "near", text = EXAMPLE, over = null, player = null, last = null;
    const ui = frame(fig, { title: "The hash value of a text", tabs: [["near", "Neighbours first"], ["far", "Far lanes first"]], tab: view, onTab: (v) => { view = v; over = null; replay(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 420 : 414, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x: 10, p: 25.6, y: 36, row: 72, h: 22, pad: 1.5, f: 13 } : { x: 106, p: 46.4, y: 44, row: 72, h: 27, pad: 2.5, f: 16 };
    const X = (c) => G.x + G.p * (c + 0.5), Y = (r) => G.y + G.row * r, wide = (r) => 2 ** r, low = G.h / 2 + (small ? 12 : 15), tall = G.h + (small ? 26 : 29), FY = small ? H - 23 : H - 18;
    const glyph = (i) => (i >= text.length ? "" : text[i] === " " ? "\u2423" : text[i]), read = (p) => p.at.map((i) => (i < text.length ? text[i] : "")).join("");
    const scenes = () => { const rows = tree(text, view === "near"); return range(D.length + 1, (round) => ({ rows, round, near: view === "near", hold: round === 1 ? 1.7 : round === 4 ? 2 : 1.2 })); };

    function draw(f, instant) {
      const { rows, round, near } = f, L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m }), done = round === 4, right = rows[4][0].hash === loop(text);
      const at = over && over.r <= round ? over : { r: round, j: 0 }, part = rows[at.r][at.j], parents = part.from || [], path = at.r === 0 && over ? at.j : null;
      put("warp-t", small ? 14 : 12, small ? 11 : 13, small ? "" : "lane", { f: 11.5 });
      if (!small) { put("l0", 12, Y(0), "character", { c: "is-strong", f: 12.5 }); put("l0b", 12, Y(0) + low, "hash", { f: 11.5 }); }
      L.push({ k: "warp", t: "area", x: G.x - 4, y: G.y - G.h / 2 - 5, w: N * G.p + 8, h: tall + 1, r: 9 });
      for (let r = 0; r <= 4; r++) {
        const d = near ? D[r - 1] : D[4 - r], o = r > round ? 0.5 : 1;
        // The rounds that are still to come are only outlines.
        if (r > round) rows[r].forEach((p, j) => L.push({ k: `f${r}-${j}`, t: "area", x: X(j * wide(r)) - G.p / 2 + G.pad, y: Y(r) - G.h / 2 - 5, w: wide(r) * G.p - 2 * G.pad, h: tall, r: 7, c: "is-line", o: 0.55 }));
        if (r) { if (small) put(`l${r}`, G.x, Y(r) - G.h / 2 - 12, `distance ${d}`, { c: "is-strong", f: 11.5, o }); else { put(`l${r}`, 12, Y(r), `distance ${d}`, { c: "is-strong", f: 12.5, o }); if (r === 1) put("l1b", 12, Y(1) + low, "hash and power", { f: 11.5, o }); } }
        if (r > round) continue;
        rows[r].forEach((p, j) => {
          const c0 = j * wide(r), x0 = X(c0) - G.p / 2 + G.pad, w = wide(r) * G.p - 2 * G.pad, mine = at.r === r && at.j === j, parent = at.r === r + 1 && parents.includes(j), end = r === 4;
          if (r) L.push({ k: `f${r}-${j}`, t: "area", x: x0, y: Y(r) - G.h / 2 - 5, w, h: tall, r: 7, c: end ? (right ? "is-ok" : "is-bad") : mine ? "is-cur" : parent ? "is-cur is-line" : "", delay: instant || r < round ? 0 : 0.35 });
          p.at.forEach((i, k) => {
            const from = r ? (k < wide(r - 1) ? p.from[0] * wide(r - 1) + k : p.from[1] * wide(r - 1) + k - wide(r - 1)) : null, off = path != null && path !== i;
            L.push({ k: `c${r}-${c0 + k}`, t: "cell", x: X(c0 + k), y: Y(r), w: G.p - (small ? 4 : 7), h: G.h, r: 5, s: glyph(i), f: G.f, ...(i < text.length ? { v: i / (N - 1), c: "is-mono" } : { c: "is-ghost" }), g: i < text.length && !off ? 0.08 : 0, z: 0.4, o: off ? 0.28 : 1, ...(r ? { start: [X(from), Y(r - 1)], time: 0.6, ease: "io" } : {}) });
          });
          const mono = { f: end ? (small ? 13 : 14) : small ? 11 : 12.5, c: "is-num", delay: instant || r < round ? 0 : 0.5 }, both = r && (w > (small ? 170 : 70));
          if (r === 0) { put(`h${j}`, X(j), Y(0) + low, String(p.hash), { a: "middle", f: small ? 10.5 : 11.5, c: "is-tick" }); put(`n${j}`, X(j), small ? 11 : 13, String(j), { a: "middle", f: small ? 10.5 : 11 }); }
          else {
            put(`h${r}-${j}`, both ? x0 + 8 : x0 + w / 2, Y(r) + low, comma(p.hash), { ...mono, a: both ? "start" : "middle" });
            if (both) put(`p${r}-${j}`, x0 + w - 8, Y(r) + low, comma(p.power), { a: "end", f: small ? 11 : 11.5, c: "is-tick", delay: mono.delay });
            if (!small && r < 4) put(`n${r}-${j}`, x0 + 2, Y(r) - G.h / 2 - 14, `lane ${p.lane}`, { f: 11 });
          }
          L.push({ k: `a${r}-${j}`, t: "area", x: x0, y: Y(r) - G.h / 2 - 5, w, h: tall, r: 7, c: "is-soft is-pick", o: 0.01, say: r ? `the part ${read(p)} of lane ${p.lane}` : `lane ${j}` });
        });
      }
      // The calculation of one part with its real numbers.
      if (part.a) {
        const { a, b } = part, long = a.hash * b.power + b.hash >= 2 ** 32;
        const hash = `${comma(a.hash)} \u00b7 ${comma(b.power)} + ${comma(b.hash)} = ${comma(part.hash)}`, power = `${comma(a.power)} \u00b7 ${comma(b.power)} = ${comma(part.power)}`, key = `${at.r}-${at.j}`;
        L.push({ k: "band", t: "area", x: small ? 4 : 8, y: FY - (small ? 19 : 15), w: W - (small ? 8 : 16), h: small ? 40 : 30, r: 8, c: "is-cur is-soft" });
        if (small) { put(`e1${key}`, 12, FY - 8, hash, { f: hash.length > 44 ? 10.5 : 11.5, c: "is-num" }); put(`e2${key}`, 12, FY + 10, `power ${power}${long ? " (32 bits)" : ""}`, { f: 10.5, c: "is-tick" }); }
        else { put(`e0${key}`, 20, FY, "hash", { c: "is-strong" }); put(`e1${key}`, 56, FY, hash, { f: 13, c: "is-num" }); put(`e2${key}`, W - 20, FY, long && at.r === 4 ? "(only the last 32 bits stay)" : `power ${power}`, { a: "end", f: 11.5, c: "is-tick" }); }
      }
      board.draw(L, instant);
      last = f;
      show([["the loop", comma(loop(text))], ["the tree", done ? comma(rows[4][0].hash) : "?", done ? (right ? "is-ok" : "is-bad") : ""], ...(small ? [] : [["rounds", `${round} of 4`]])]);
      ui.setCaption(words(f));
    }
    function words({ rows, round, near }) {
      if (over && over.r <= round) {
        const p = rows[over.r][over.j];
        if (!over.r) return over.j < text.length ? `Lane ${over.j} has the character ${quoted(text[over.j])} with the code ${p.hash}. It starts with the part \`{${p.hash}, 31}\`, and the bright cells show its way through the rounds.` : `There's no character for lane ${over.j}. It starts with the neutral element \`{0, 1}\`.`;
        const other = rows[over.r - 1][p.from[1]].lane;
        return `Lane ${p.lane} takes the part of lane ${other} and puts it behind its own. The result belongs to the text ${quoted(read(p)) === "``" ? "without any characters" : quoted(read(p))}.`;
      }
      const whole = rows[4][0], first = rows[round][0], half = 2 ** round, right = whole.hash === loop(text);
      if (round === 0) return !near ? "The lanes have the same characters, but start with the largest distance this time, as in `sum_of_warp`." : text.length < N ? "The part of a lane consists of the code of its character and the power 31. Lanes without a character have the neutral element `{0, 1}`." : "Every lane has one character. Its part consists of the code of this character and the power 31.";
      if (round === 4) return !right ? `The result is the hash value of ${quoted(read(whole))}, which isn't our text. The loop gives us **a different number**.` : near ? "After four rounds, lane 0 has the hash value of the whole text. It's the same number as with the loop." : read(whole) === text ? "In this text, the order happens to stay the same, and the result is right. With most texts, it would be wrong." : "The characters are in a different order, and the number is only right by chance.";
      if (near) return round === 1 ? "With the distance 1, every other lane takes the part of its right neighbour. The last line of the picture shows the calculation for lane 0." : `Now lane 0 takes the part of lane ${half / 2}, which begins **exactly where its own part ends**. The colours are still in the order of the text.`;
      return !mixed(first) ? `Lane 0 takes the part of lane ${N / half}. In this short text, the characters are still in order.` : round === 1 ? `Lane 0 takes the part of lane ${N / half}, although these two aren't neighbours. The colours show that the characters are **no longer in order**.` : `Then lane 0 takes the part of lane ${N / half}. The characters stay in the wrong order.`;
    }
    const mixed = (p) => { const own = p.at.filter((i) => i < text.length); return own.some((i, k) => k && i !== own[k - 1] + 1); };
    player = film(fig, scenes(), 2300, draw, words);
    tools(ui).text("Text", { value: text, max: N, width: 13, clean: (v) => plain(v).slice(0, N) }, (v) => { text = v; over = null; swap(player, scenes()); });
    board.pick((k) => point(k));
    board.hover((k, moved) => { if (moved !== false) point(k); });
    function point(k) { const m = /^a(\d)-(\d+)$/.exec(k); if (!m) return; over = { r: +m[1], j: +m[2] }; player.touched = true; player.pause(); draw(last, true); }
    board.svg.addEventListener("pointerleave", () => { if (over) { over = null; draw(last, true); } });
    if (reduced.matches) player.go(4, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ warp-scan */
  /* The scan of a warp with 16 lanes. A sum is a stack of the values that are in it, with the colours of their lanes. */
  register("warp-scan", (fig) => {
    const N = 16, ROUNDS = 4, rand = rng(8);
    let values = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8, 9, 7, 9, 3], without = false, over = null, player = null, last = null, held = null;
    const ui = frame(fig, { title: "The scan of a warp" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 424 : 412;
    const board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x: 5, p: 26.25, unit: 6, base: 78, num: 91, lane: 120, h: 25, arc: 34, top: 188, foot: H - 8 } : { x: 78, p: 48.5, unit: 8, base: 96, num: 109, lane: 139, h: 28, arc: 34, top: 200, foot: H - 8 };
    const X = (i) => G.x + G.p * (i + 0.5), low = (i, r) => Math.max(0, i - 2 ** r + 1), under = G.lane + G.h / 2 + 5;
    const scenes = () => range(ROUNDS + 1, (r) => ({ r, hold: r === 0 ? 1.3 : r === 1 ? 1.6 : r === ROUNDS ? 2 : 1.2 }));

    function draw(f, instant) {
      const { r } = f, d = 2 ** (r - 1), up = [0], L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m }), sel = over ?? N - 1, ex = without && r === ROUNDS;
      for (const v of values) up.push(up[up.length - 1] + v);
      const unit = (G.foot - G.top) / Math.max(12, up[N]), total = (i, q) => up[i + 1] - up[low(i, q)], place = (i, q, v) => G.foot - unit * (up[v] - up[low(i, q)] + values[v] / 2), first = low(sel, r);
      // The values, which the reader can change, and a frame around the ones in the sum of one lane.
      const end = ex ? sel - 1 : sel, inside = (i) => i >= first && i <= end, label = end < first ? "" : `in the sum of lane ${sel}`, right = X(end) + G.p / 2 - 3;
      if (label) L.push({ k: "range", t: "area", x: X(first) - G.p / 2 + 1, y: G.base - 9 * G.unit - 5, w: G.p * (end - first + 1) - 2, h: 9 * G.unit + 30, r: 7, c: "is-cur" });
      put("range-t", Math.max(right, G.x + (small ? 108 : 118)), G.base - 9 * G.unit - 13, label, { a: "end", f: 11.5, c: "is-cur" });
      if (!small) put("values-t", 12, G.num, "values", { c: "is-strong", f: 12.5 });
      values.forEach((v, i) => {
        L.push({ k: `z${i}`, t: "area", x: X(i) - G.p / 2 + (small ? 3 : 6), y: G.base - 9 * G.unit, w: G.p - (small ? 6 : 12), h: 9 * G.unit, r: 3, c: "is-line", o: 0.4 });
        L.push({ k: `v${i}`, t: "cell", x: X(i), y: G.base - (G.unit * v) / 2, w: G.p - (small ? 6 : 12), h: Math.max(0.5, G.unit * v - 1), r: 3, v: i / (N - 1), g: 0.05, z: 0.3, o: over == null || inside(i) ? 1 : 0.35 });
        put(`n${i}`, X(i), G.num, String(v), { a: "middle", c: "is-num", f: small ? 11.5 : 13 });
      });
      // The lanes with their sums so far. In a round, the first lanes don't get anything, and they wait.
      L.push({ k: "warp", t: "area", x: G.x - 4, y: G.lane - G.h / 2 - 5, w: N * G.p + 8, h: G.h + 10, r: 9 });
      if (!small) put("sums-t", 12, G.lane, "lanes", { c: "is-strong", f: 12.5 });
      values.forEach((v, i) => {
        const s = total(i, r) - (ex ? v : 0), was = r ? total(i, r - 1) : s, works = r > 0 && i >= d;
        L.push({ k: `l${i}`, t: "cell", x: X(i), y: G.lane, w: G.p - (small ? 3.5 : 7), h: G.h, r: 5, s: String(s), f: small ? 11.5 : 14, c: `is-c5 is-pick${works ? " is-f" : ""}`, g: works ? 0.1 : 0, z: 0.4, say: `lane ${i} has the sum ${s}`, ...(works && !instant && !ex && last && last.r === r - 1 ? { from: was, time: 0.5, delay: 0.35 } : {}) });
      });
      // The arrows of this round.
      if (r) {
        const deep = [0, 13, 18, 25, 34][r];
        for (let i = d; i < N; i++) { const mine = over === i; L.push({ k: `a${i}`, t: "line", x: X(i - d) + (small ? 3 : 5), y: under, x2: X(i) - (small ? 3 : 5), y2: under + 1, q: [(X(i) + X(i - d)) / 2, under + 2 * deep], head: small ? 5 : 7, c: "is-cur", w: mine ? 2.6 : 1.4, o: over == null || mine ? 0.9 : 0.25, g: 0, start: [X(i - d) + 4, under], time: 0.35 }); }
      }
      put("dist", small ? 8 : 12, small ? G.top + 6 : under + 16, r ? `distance ${d}` : "", { c: "is-strong", f: 12.5 });
      // The stacks. The sum from the left comes below the own values of a lane.
      L.push({ k: "floor", t: "line", x: G.x, y: G.foot + 1, x2: G.x + N * G.p, y2: G.foot + 1, c: "is-axis" });
      for (let i = 0; i < N; i++) for (let v = low(i, r); v <= i; v++) {
        if (!values[v]) continue;
        const fresh = r && v < low(i, r - 1), from = i - d, gone = ex && v === i;
        L.push({ k: `s${i}-${v}`, t: "cell", x: X(i), y: place(i, r, v), w: G.p - (small ? 4 : 8), h: Math.max(1, unit * values[v] - (small ? 0.8 : 1)), r: Math.min(3, (unit * values[v]) / 4), ...(gone ? { c: "is-ghost bd-flat" } : { v: v / (N - 1), c: "bd-flat" }), g: 0, z: 0, o: over == null || i === over ? 1 : 0.3, time: 0.75, ease: "io", ...(fresh ? { start: [X(from), place(from, r - 1, v)], delay: instant ? 0 : 0.15, hop: 14 + 5 * r } : { delay: instant || !r ? 0 : 0.15 }) });
      }
      // The places where the reader takes hold of a value.
      values.forEach((v, i) => L.push({ k: `h${i}`, t: "area", x: X(i) - G.p / 2 + 1, y: G.base - 9 * G.unit - 5, w: G.p - 2, h: 9 * G.unit + 28, r: 4, c: "is-soft is-grab", o: 0.01, grip: [X(i), G.base - G.unit * v], say: `value ${v} of lane ${i}` }));
      board.draw(L, instant);
      last = f;
      const added = sum(range(r, (q) => N - 2 ** q));
      show([["rounds", r], ["additions", added], ["a loop", small ? `${N - 1} in ${N - 1} rounds` : `${N - 1} additions in ${N - 1} rounds`]]);
      ui.setCaption(words(f));
    }
    function words({ r }) {
      const ex = without && r === ROUNDS;
      if (over != null) {
        const a = low(over, r), list = values.slice(a, over + (ex ? 0 : 1)), s = sum(list);
        if (!list.length) return "No values come before lane 0, and its sum is 0.";
        return list.length === 1 ? `Lane ${over} only has the value ${list[0]} at this point.` : `Lane ${over} now has the sum of ${list.length} values: ${list.join(" + ")} = ${s}.`;
      }
      if (ex) return "Every lane has subtracted its own value again, which gives us the **exclusive scan**. The sum of lane 0 is now 0.";
      return ["Every lane has one value. The stacks show which values are already **part of a sum**, and at first, this is only the value of the lane itself.",
        "Every lane adds the sum of the lane before it to its own. The sums now contain two values, except for lane 0, which has nothing before it.",
        "The distance is 2 now. Since the sum from the left already contains two values, most of the sums contain **four of them** after this round.",
        "With the distance 4, a sum contains up to eight values. The first four lanes don't get anything, since their sums are already complete.",
        "All lanes have the sum of the values up to their own. This took **49 additions in 4 rounds**. A loop only needs 15 of them, but one after the other."][r];
    }
    player = film(fig, scenes(), 2100, draw, words);
    const T = tools(ui);
    T.toggle("Scan", [["in", "inclusive"], ["ex", "exclusive"]], "in", (v) => { without = v === "ex"; over = null; swap(player, scenes(), ROUNDS); });
    T.button("Other values", () => { values = range(N, () => Math.floor(rand() * 10)); over = null; swap(player, scenes(), player.i); });
    board.pick((k) => { const m = /^l(\d+)$/.exec(k); if (m) point(+m[1]); });
    board.hover((k, moved) => { const m = /^l(\d+)$/.exec(k); if (moved !== false && m) point(+m[1]); });
    function point(i) { over = i; player.touched = true; player.pause(); draw(last, true); }
    board.svg.addEventListener("pointerleave", () => { if (over != null) { over = null; draw(last, true); } });
    board.drag((k, x, y, phase) => {
      const i = +k.slice(1);
      if (phase === "start") { held = i; over = null; player.touched = true; player.pause(); }
      const v = clamp(Math.round((G.base - y) / G.unit), 0, 9);
      if (v !== values[i]) { values = values.map((q, j) => (j === i ? v : q)); swap(player, scenes(), player.i); }
      if (phase === "end") held = null;
    });
    if (reduced.matches) player.go(ROUNDS, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ scan-steps */
  /* The scan of an array in three steps, with 2, 4 or 8 blocks. The second view is one tile of a block, with 16 threads in two warps (8 on a phone). */
  register("scan-steps", (fig) => {
    const N = 32, HUES = [5, 1, 3, 6], r1 = rng(12), values = range(N, () => 1 + Math.floor(r1() * 9)), up = values.reduce((a, v) => [...a, a[a.length - 1] + v], [0]);
    /* A phone has room for half as many lanes in the second view. */
    const LANES = narrow(fig) ? 4 : 8, THREADS = 2 * LANES, PER = 3, CELLS = PER * THREADS, r2 = rng(5), tile = range(CELLS, () => Math.floor(r2() * 4)), NAME = { 2: "two", 4: "four", 8: "eight" };
    let view = "steps", blocks = 4, over = null, player = null, last = null, tool = null;
    const ui = frame(fig, { title: "A scan in three steps", tabs: [["steps", "Three steps"], ["tile", "One tile"]], tab: view, onTab: (v) => { view = v; over = null; tool.el.hidden = v !== "steps"; replay(player, films[v]()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 528 : 420, board = new Board(ui, W, H), show = facts(ui.stage);
    const tone = (b) => `is-c${HUES[b % 4]}`;

    /* The whole array. A block adds up its piece, gets the sum of the pieces before it, and then writes its part of the staircase. */
    const G = small ? { x: 5, p: 13.1, in: 42, block: 66, out: 494, floor: 476, top: 128 } : { x: 14, p: 26, in: 40, block: 68, out: 388, floor: 368, top: 130 }, X = (i) => G.x + G.p * (i + 0.5);
    function whole(f, L, put, instant) {
      const { p, step, at } = f, m = N / p, unit = (G.floor - G.top) / up[N], before = (b) => up[b * m], own = (b) => up[(b + 1) * m] - up[b * m], mid = (b) => G.x + G.p * m * (b + 0.5), wide = G.p * m - (small ? 3 : 5);
      const reads = step === 1 || step === 3;
      put("in-t", G.x, 12, small ? "memory of the GPU: the array" : "the array in the memory of the GPU", { c: "is-strong", f: 12.5 });
      L.push({ k: "in", t: "area", x: G.x - 4, y: G.in - 18, w: N * G.p + 8, h: 36, r: 8, c: "is-c5" });
      values.forEach((v, i) => { const now = reads && i % m === at - 1; L.push({ k: `v${i}`, t: "cell", x: X(i), y: G.in, w: G.p - (small ? 1.6 : 3.4), h: 25, r: small ? 2.5 : 4, s: String(v), f: small ? 11 : 13, c: `${tone(Math.floor(i / m))}${now ? " is-f" : ""}`, g: now ? 0.25 : 0, z: now ? 0.5 : 0 }); });
      for (let b = 0; b < p; b++) {
        const x0 = mid(b) - wide / 2, sumNow = step === 1 ? up[b * m + at] - before(b) : own(b), txt = step === 0 ? "" : step === 1 ? `sum ${sumNow}` : `${small ? "at" : "starts at"} ${before(b)}`;
        L.push({ k: `b${b}`, t: "area", x: x0, y: G.block, w: wide, h: 42, r: 8, c: tone(b) });
        put(`bt${b}`, x0 + (small ? 5 : 9), G.block + 13, `block ${b}`, { c: tone(b), f: small ? 10.5 : 12 });
        put(`bs${b}`, x0 + (small ? 5 : 9), G.block + 30, txt, { c: "is-strong", f: small ? 11 : 12.5 });
        if (reads) L.push({ k: `go${b}`, t: "line", x: X(b * m + at - 1), y: G.in + 14, x2: X(b * m + at - 1), y2: G.block, c: `${tone(b)} is-bold`, g: 0.2, time: 0.12 });
        // The sum of a block is a bar on the floor. In the second step, copies of it go to all blocks further to the right.
        const height = unit * sumNow, base = G.floor - unit * before(b);
        if (step === 1) L.push({ k: `s${b}`, t: "cell", x: mid(b), y: G.floor - height / 2, w: wide, h: Math.max(1, height - 1), r: 4, s: String(sumNow), f: 13, c: `${tone(b)} is-f bd-flat`, g: 0.05, time: 0.16, start: [mid(b), G.floor, wide, 1] });
        if (step >= 2) {
          for (let a = 0; a < b; a++) L.push({ k: `c${b}-${a}`, t: "cell", x: mid(b), y: G.floor - unit * (up[a * m] + own(a) / 2), w: wide, h: unit * own(a) - 1, r: 4, s: step === 2 && unit * own(a) > 15 ? String(own(a)) : null, f: small && p === 8 ? 11 : 12.5, c: `${tone(a)} bd-flat`, o: step === 2 ? 0.9 : 0.55, g: 0, start: [mid(a), G.floor - (unit * own(a)) / 2], delay: instant || step > 2 ? 0 : 0.1 + 0.05 * a, time: 0.85, ease: "io", hop: 12 });
          L.push({ k: `s${b}`, t: "cell", x: mid(b), y: base - (unit * own(b)) / 2, w: wide, h: unit * own(b) - 1, r: 4, s: step === 2 ? String(own(b)) : null, f: 13, c: "is-ghost bd-flat", o: step === 2 ? 0.9 : 0.5, delay: instant || step > 2 ? 0 : 0.2, time: 0.8, ease: "io" });
        }
        if (step === 3) for (let i = b * m; i < b * m + at; i++) { const h = unit * (up[i] - before(b)), lit = over == null || over === i; if (h > 0) L.push({ k: `u${i}`, t: "cell", x: X(i), y: base - h / 2, w: G.p - (small ? 1.6 : 3), h: Math.max(1, h - 1), r: Math.min(3, h / 3), c: `${tone(b)} is-f bd-flat`, g: 0, o: lit ? 1 : 0.4, start: [X(i), base, G.p - 3, 1], time: 0.3, ease: "io" }); }
      }
      // The results, below their columns.
      put("out-t", G.x, G.out + (small ? 23 : 25), small ? "memory of the GPU: the result" : "the result in the memory of the GPU", { c: "is-strong", f: 12.5 });
      L.push({ k: "floor", t: "line", x: G.x, y: G.floor + 1, x2: G.x + N * G.p, y2: G.floor + 1, c: "is-axis" });
      L.push({ k: "out", t: "area", x: G.x - 4, y: G.out - (small ? 11 : 14), w: N * G.p + 8, h: small ? 22 : 28, r: 7, c: "is-c5" });
      values.forEach((_, i) => { const b = Math.floor(i / m), done = step === 3 && i % m < at; L.push({ k: `o${i}`, t: "cell", x: X(i), y: G.out, w: G.p - (small ? 1.6 : 3.4), h: small ? 14 : 20, r: small ? 2.5 : 4, s: done && !small ? String(up[i]) : null, f: 11, c: done ? `${tone(b)}` : "is-slot", g: 0 }); });
      if (step === 3) values.forEach((_, i) => { if (i % m < at) L.push({ k: `h${i}`, t: "area", x: X(i) - G.p / 2, y: G.top - 6, w: G.p, h: G.out - G.top + 18, r: 3, c: "is-soft is-pick", o: 0.01, say: `the result ${up[i]} at place ${i}` }); });
      const read = step === 0 ? 0 : step === 1 ? p * at : step === 2 ? N : N + p * at, wrote = step === 3 ? p * at : 0;
      show([["values read", read], [small ? "written" : "values written", wrote], ["together", read + wrote]]);
    }
    function told({ view: v, step, p, at, words }) {
      if (v === "tile") return words;
      const m = N / p, before = (b) => up[b * m];
      if (over != null) return `The result at place ${over} is ${up[over]}. The pieces before its own add up to ${before(Math.floor(over / m))}${over % m ? `, and the values before it in its own piece add another ${up[over] - before(Math.floor(over / m))}` : ". In its own piece, nothing comes before it"}.`;
      return step === 0 ? `The array is cut into ${NAME[p]} pieces, one for every block.`
        : step === 1 ? "In the first step, every block adds up its own piece. All of the blocks do this at the same time."
        : step === 2 ? `The second step is the exclusive scan of the ${NAME[p]} sums. After this, every block knows the sum of all values **before its own piece**.`
        : at < m ? "In the third step, the blocks read their pieces again. Every block calculates the scan of its own piece, starting at the height that it already knows."
        : "The parts of the staircase fit together. All values were read twice and every result was written once, which amounts to **12 bytes** for every value.";
    }

    /* One tile. The drawing goes from the top to the bottom, and on a phone from the left to the right. */
    const Q = small ? { u: 46, p: 18, a: 36, t: 150, s: 268, o: 390, gate: 212, extra: [492, 513] } : { u: 14, p: 16, a: 46, t: 150, s: 252, o: 372, gate: 204, extra: [806, 840] };
    const U = (i) => Q.u + Q.p * (i + 0.5), lane = (t) => U(PER * t + 1), P = (u, v) => (small ? [v, u] : [u, v]), size = (u, v) => (small ? { w: v, h: u } : { w: u, h: v }), box = (u, v, du, dv) => (small ? { x: v, y: u, w: dv, h: du } : { x: u, y: v, w: du, h: dv });
    function oneTile(f, L, put) {
      const { phase, links = [], S, O, T, sums, gate, d, stage } = f, end = Q.u + Q.p * CELLS, group = phase === 1 || phase === 5 ? "warp" : phase >= 2 ? "thread" : null, hue = (t) => (t < LANES ? "is-c5" : "is-c1"), near = small ? 17 : 14;
      const cellAt = (k, i, v, s, c, m) => { const [x, y] = P(U(i), v); if (small && !/is-f/.test(c)) { if (s != null) put(`${k}${i}`, x, y, String(s), { a: "middle", f: 10.5, c: "is-num" }); return; } L.push({ k: `${k}${i}`, t: "cell", x, y, ...size(Q.p - 1.4, small ? 25 : 24), r: 2.5, s: s == null ? null : String(s), f: 10.5, c, g: 0, z: 0, ...m }); };
      const used = new Map(links.map(([t, i]) => [i, t]));
      for (const [k, v, c] of [["A", Q.a, "is-c5"], ["S", Q.s, "is-c2"], ["O", Q.o, "is-c5"]]) L.push({ k: `band${k}`, t: "area", ...box(Q.u - 4, v - near - 4, k === "S" ? (small ? 526 : 856) - Q.u + 4 : Q.p * CELLS + 8, 2 * near + 8), r: 8, c });
      if (small) { put("A-t", Q.a, 14, "array", { a: "middle", c: "is-strong", f: 12 }); put("S-t", Q.s, 14, "shared", { a: "middle", c: "is-strong", f: 12 }); put("S-t2", Q.s, 29, "memory", { a: "middle", c: "is-strong", f: 12 }); put("O-t", Q.o, 14, "result", { a: "middle", c: "is-strong", f: 12 }); [0, 1].forEach((w) => put(`w${w}`, Q.t, 14 + 15 * w, `warp ${w}`, { a: "middle", c: w ? "is-c1" : "is-c5", f: 12 })); }
      else { put("A-t", Q.u, 14, "one tile of the array, in the memory of the GPU", { c: "is-strong", f: 12.5 }); put("S-t", Q.u, Q.s + 30, "shared memory of the block", { c: "is-strong", f: 12.5 }); put("O-t", Q.u, Q.o - 28, "the result, in the memory of the GPU", { c: "is-strong", f: 12.5 }); put("X-t", 856, Q.s + 30, "sums of the warps", { a: "end", f: 11.5 }); [0, 1].forEach((w) => put(`w${w}`, end + 14, Q.t - 9 + 19 * w, `warp ${w}`, { c: w ? "is-c1" : "is-c5", f: 12.5 })); }
      // The values that belong together: 8 neighbours of a warp, or the three values of a thread.
      if (group === "warp") [0, 1].forEach((w) => { const i = links[LANES * w][1]; for (const [k, v] of phase === 1 ? [["a", Q.a], ["s", Q.s]] : [["s", Q.s], ["o", Q.o]]) L.push({ k: `g${k}${w}`, t: "area", ...box(U(i) - Q.p / 2, v - near - 1, Q.p * LANES, 2 * near + 2), r: 5, c: `${w ? "is-c1" : "is-c5"} is-line` }); });
      if (group === "thread") range(THREADS, (t) => L.push({ k: `gt${t}`, t: "area", ...box(U(PER * t) - Q.p / 2 + 0.6, Q.s - near - 1, Q.p * PER - 1.2, 2 * near + 2), r: 5, c: `${hue(t)} is-line` }));
      tile.forEach((v, i) => cellAt("a", i, Q.a, v, `is-c5${phase === 1 && used.has(i) ? " is-f" : ""}`));
      S.forEach((v, i) => { const now = used.has(i) && phase !== 1; cellAt("s", i, Q.s, null, v == null ? "is-slot" : `is-c2${now ? " is-f" : ""}`); if (v != null) { const [x, y] = P(U(i), Q.s), from = P(U(i), Q.a); L.push({ k: `sn${i}-${phase >= 4 && S[i] !== tile[i] || f.changed && f.changed.has(i) ? "b" : "a"}`, t: "text", x, y, s: String(v), a: "middle", f: 10.5, c: "is-num", ...(phase === 1 && used.has(i) ? { start: from, time: 0.7, ease: "io" } : {}) }); } });
      tile.forEach((_, i) => cellAt("o", i, Q.o, O[i], O[i] == null ? "is-slot" : `is-c5${phase === 5 && used.has(i) ? " is-f" : ""}`));
      // The lines from the lanes to their values.
      const [tv, half] = [Q.t, small ? 20 : 15], line = (k, u1, v1, u2, v2, m) => { const [x, y] = P(u1, v1), [x2, y2] = P(u2, v2), q = P(u1 + 0.12 * (u2 - u1), v1 + 0.62 * (v2 - v1)); L.push({ k, t: "line", x, y, x2, y2, q, g: 0, ...m }); };
      if (group === "thread" && (phase === 2 || phase === 4)) range(THREADS, (t) => range(PER, (k) => { const i = PER * t + k, on = used.has(i); line(`l${t}-${k}`, lane(t), tv + half, U(i), Q.s - near - 2, { c: hue(t), w: on ? 2.2 : 1, o: on ? 1 : 0.3 }); }));
      if (group === "warp") links.forEach(([t, i]) => line(`l${t}`, lane(t), phase === 1 ? tv - half : tv + half, U(i), phase === 1 ? Q.a + near + 2 : Q.s - near - 2, { c: hue(t), w: 1.3, o: 0.85 }));
      if (d) range(THREADS, (t) => { if (t % LANES < d) return; const [x, y] = P(lane(t - d) + 5, tv - half), [x2, y2] = P(lane(t) - 5, tv - half - 1), q = P((lane(t) + lane(t - d)) / 2, tv - half - (small ? 14 + 9 * d : 12 + 11 * d)); L.push({ k: `r${d}-${t}`, t: "line", x, y, x2, y2, q, head: 6, c: hue(t), w: 1.6, g: 0 }); });
      if (stage === "write") [0, 1].forEach((w) => line(`ws${w}`, lane(LANES * w + LANES - 1), tv + half, Q.extra[w], Q.s - near, { c: hue(LANES * w), w: 2 }));
      if (stage === "add") range(LANES, (l) => line(`e${l}`, lane(LANES + l), tv + half, Q.extra[0], Q.s - near, { c: "is-c1", w: 1.3 }));
      // The two warps, and in each lane the number that it has now.
      [0, 1].forEach((w) => { L.push({ k: `warp${w}`, t: "area", ...box(lane(LANES * w) - Q.p * 1.5 + 1.5, tv - half - 5, (Q.p * CELLS) / 2 - 3, 2 * half + 10), r: 9, c: w ? "is-c1" : "is-c5" }); });
      T.forEach((s, t) => { const [x, y] = P(lane(t), tv), works = links.length || (d && t % LANES >= d) || (stage === "write" && t % LANES === LANES - 1) || (stage === "add" && t >= LANES); L.push({ k: `t${t}`, t: "cell", x, y, w: small ? 34 : 34, h: small ? 21 : 27, r: 5, s: s == null ? null : String(s), f: small ? 12 : 13.5, c: `${hue(t)}${works ? " is-f" : ""}`, g: works ? 0.08 : 0, z: 0.4 }); });
      sums.forEach((s, w) => { const [x, y] = P(Q.extra[w], Q.s); L.push({ k: `x${w}`, t: "cell", x, y, ...size(small ? 17 : 29, small ? 30 : 24), r: 4, s: s == null ? null : String(s), f: 12, c: s == null ? "is-slot" : `is-c2${stage ? " is-f" : ""}` }); });
      if (gate) { const [x, y] = P(Q.u - 4, Q.gate), [x2, y2] = P(small ? 484 : end + 6, Q.gate), wait = gate === "wait"; L.push({ k: "gate", t: "line", x, y, x2, y2, c: wait ? "is-c0 is-wide" : "is-ok is-dash", g: wait ? 0.3 : 0.1 }); if (!small) put("gate-t", end + 14, Q.gate, wait ? "barrier" : "open", { c: wait ? "is-c0" : "is-ok" }); }
      show([["step", phase ? `${phase} of 5` : "\u2013"], ["between two lanes", group === "warp" ? "1 place" : phase === 2 || phase === 4 ? "3 places" : "\u2013"], ["barriers", f.gates]]);

    }
    function tileFilm() {
      const S = Array(CELLS).fill(null), O = Array(CELLS).fill(null), T = Array(THREADS).fill(null), sums = [null, null], F = [], changed = new Set();
      let gates = 0;
      const snap = (m) => { if (m.gate === "wait") gates++; F.push({ view: "tile", S: [...S], O: [...O], T: [...T], sums: [...sums], changed: new Set(changed), gates, ...m }); }, all = (at) => range(THREADS, (t) => [t, at(t)]);
      snap({ phase: 0, hold: 1.8, words: `This is a block with ${THREADS} threads in two warps, and a tile with ${CELLS} values. Every thread is responsible for three neighbours in this tile.` });
      for (let r = 0; r < PER; r++) { all((t) => THREADS * r + t).forEach(([t, i]) => { S[i] = T[t] = tile[i]; }); snap({ phase: 1, links: all((t) => THREADS * r + t), gate: r === 2 ? "wait" : null, hold: r ? 1 : 1.6, words: `The warps copy ${LANES} neighbours at a time into the shared memory. Most of these values belong to other threads, but this **doesn't matter yet**.` }); }
      for (let k = 0; k < PER; k++) { T.forEach((s, t) => { T[t] = (k ? s : 0) + S[PER * t + k]; }); snap({ phase: 2, links: all((t) => PER * t + k), gate: k ? null : "open", hold: k ? 1 : 1.6, words: "Now every thread adds up its own three values. The lanes are three places apart at this point, which isn't a problem in the shared memory." }); }
      const own = [...T];
      for (const d of [1, 2, 4].filter((x) => x < LANES)) { const old = [...T]; T.forEach((_, t) => { if (t % LANES >= d) T[t] = old[t] + old[t - d]; }); snap({ phase: 3, d, hold: d === 1 ? 1.4 : 1, words: `The lanes of a warp calculate the scan of their ${LANES} sums, with the distances ${LANES > 4 ? "1, 2 and 4" : "1 and 2"}.` }); }
      sums[0] = T[LANES - 1]; sums[1] = T[THREADS - 1];
      own.forEach((s, t) => { T[t] -= s; });
      snap({ phase: 3, stage: "write", gate: "wait", hold: 2, words: "The last lane writes the sum of its warp into the shared memory. After this, all lanes subtract their own sum again, since we need the **exclusive** scan." });
      for (let t = LANES; t < THREADS; t++) T[t] += sums[0];
      snap({ phase: 3, stage: "add", gate: "open", hold: 2, words: `After the barrier, the threads of warp 1 add ${sums[0]}, the sum of warp 0. Now every thread knows the sum of all values **before its first one**.` });
      for (let k = 0; k < PER; k++) { T.forEach((s, t) => { const i = PER * t + k, v = S[i]; S[i] = s; T[t] = s + v; changed.add(i); }); snap({ phase: 4, links: all((t) => PER * t + k), gate: k === 2 ? "wait" : null, hold: k ? 1 : 1.6, words: "The threads go through their three values once more, and replace every value by the sum of everything before it." }); }
      for (let r = 0; r < PER; r++) { all((t) => THREADS * r + t).forEach(([t, i]) => { O[i] = T[t] = S[i]; }); snap({ phase: 5, links: all((t) => THREADS * r + t), gate: r ? null : "open", hold: r === 2 ? 2.4 : 1, words: r === 2 ? `The tile is done. Although the threads worked on groups of three, the memory of the GPU was only used in groups of **${LANES} neighbours**.` : `The warps copy the results to the output, again with ${LANES} neighbours at a time.` }); }
      return F;
    }
    const films = {
      steps: () => { const p = blocks, m = N / p, S = { view: "steps", p, at: 0 }; return [{ ...S, step: 0, hold: 1.5 }, ...range(m, (i) => ({ ...S, step: 1, at: i + 1, hold: i === m - 1 ? 1.3 : 0.24 })), { ...S, step: 2, hold: 2.6 }, ...range(m, (i) => ({ ...S, step: 3, at: i + 1, hold: i === m - 1 ? 2.5 : 0.24 }))]; },
      tile: tileFilm,
    };
    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m });
      last = f;
      (f.view === "steps" ? whole : oneTile)(f, L, put, instant);
      ui.setCaption(told(f));
      board.draw(L, instant);
    }
    player = film(fig, films.steps(), 1150, draw, told);
    tool = tools(ui).toggle("Blocks", [["2", "2"], ["4", "4"], ["8", "8"]], "4", (v) => { blocks = +v; over = null; replay(player, films.steps()); });
    const point = (k) => { if (!/^h\d+$/.test(k) || last.view !== "steps") return; over = +k.slice(1); player.touched = true; player.pause(); draw(last, true); };
    board.pick(point);
    board.hover((k, moved) => { if (moved !== false) point(k); });
    board.svg.addEventListener("pointerleave", () => { if (over != null) { over = null; draw(last, true); } });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ look-back */
  /* A scan in one pass, as a simulation: 16 tiles, and 8 blocks that run at the same time. A block takes the next tile from the
     counter, loads it, and writes the sum of the tile into its place. Then it needs the sum of everything before its tile. With the
     look-back, it goes from place to place until it finds a complete sum, and in the chained scan it waits for the place before its
     own. The drawing shows the tiles from the left to the right, and the time from the top to the bottom. */
  const HOP = 1, WRITE = 4, SLOW = 40;
  function onePass(load, places, chained) {
    const free = Array(places).fill(0), own = [], full = [], runs = [];
    load.forEach((time, j) => {
      const b = free.indexOf(Math.min(...free)), start = free[b], got = start + time, looks = [];
      let t = got, wait = 0;
      own[j] = got;
      for (let p = j - 1; p >= 0; p--) {
        const at = Math.max(t, chained ? full[p] : own[p]);      // the place must not be empty
        wait += at - t;
        looks.push({ p, from: t, at });
        t = at + HOP;
        if (full[p] <= at) break;
      }
      full[j] = t;
      free[b] = t + WRITE;
      runs.push({ j, b, start, got, looks, wait, done: t, end: t + WRITE });
    });
    return { runs, end: Math.max(...free), waited: runs.filter((r) => r.wait).length, wait: sum(runs.map((r) => r.wait)), back: sum(runs.map((r) => r.looks.length)) / (load.length - 1) };
  }

  register("look-back", (fig) => {
    const N = 16, PLACES = 8, PARTS = 4, r1 = rng(77), tiles = range(N, () => range(PARTS, () => 1 + Math.floor(r1() * 9))), sums = tiles.map(sum), upTo = sums.map((_, j) => sum(sums.slice(0, j + 1)));
    let view = "back", seed = 2154, slow = null, over = null, tip = null, player = null, last = null, runs = null;
    const ui = frame(fig, { title: "The tiles of a scan in one pass", tabs: [["back", "Look-back"], ["chain", "Chained scan"]], tab: view, onTab: (v) => { view = v; over = tip = null; replay(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 520 : 420, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x: 19, p: 25.5, num: 40, tile: 50, th: 34, place: 101, top: 124, foot: 508, bar: 9, off: 1.4 } : { x: 84, p: 48, num: 11, tile: 21, th: 38, place: 78, top: 106, foot: 412, bar: 14, off: 2.8 };
    const X = (j) => G.x + G.p * (j + 0.5), lane = (j, b) => X(j) + G.off * (b - (PLACES - 1) / 2);
    function compute() {
      const r = rng(seed), load = range(N, () => 6 + Math.floor(5 * r()));
      if (slow != null) load[slow] = SLOW;
      runs = { back: onePass(load, PLACES, false), chain: onePass(load, PLACES, true) };
    }
    // A step of the film for each time at which something happens. A long time without any news goes by faster.
    function scenes() {
      const R = runs[view], at = [...new Set([0, ...R.runs.flatMap((r) => [r.start, r.got, r.done, r.end, ...r.looks.flatMap((q) => [q.at, q.at + HOP])])])].sort((a, b) => a - b);
      return [{ now: -1, hold: 1.8 }, ...at.map((now, i) => { const time = i ? clamp((now - at[i - 1]) * (now < 14 ? 0.46 : 0.32), 0.3, 1.9) : 0.5; return { now, before: i ? at[i - 1] : -1, time, hold: i === at.length - 1 ? 3 : i ? time : 1 }; })];
    }
    function draw(f, instant) {
      const R = runs[view], { now } = f, L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m }), chained = view === "chain";
      const unit = (G.foot - G.top) / Math.max(runs.back.end, runs.chain.end), Y = (t) => G.top + unit * t, next = last && last.now === f.before, dur = instant ? 0 : next ? (0.92 * f.time) / speed(player) : 0.4, grow = instant ? {} : { time: dur, ease: "lin" }, later = instant ? {} : { delay: 0.85 * dur }, sofar = [], picks = [];
      const lit = (j) => over == null || over === j, focus = over ?? (chained ? null : PLACES - 1), taken = R.runs.filter((r) => r.start <= now).length, end = now >= R.end;
      // The time.
      for (let t = 0; t <= runs.chain.end; t += 10) { L.push({ k: `g${t}`, t: "line", x: G.x - 4, y: Y(t), x2: G.x + N * G.p, y2: Y(t), c: "is-hair is-grid" }); put(`gt${t}`, G.x - (small ? 4 : 9), Y(t), String(t), { a: "end", c: "is-tick" }); }
      if (!small) put("time", 12, G.top, "time", { c: "is-strong", f: 12.5 });
      if (now > 0 && !end) L.push({ k: "now", t: "line", x: G.x - 4, y: Y(now), x2: G.x + N * G.p, y2: Y(now), c: "is-ink", w: 1, o: 0.4, g: 0, ...grow });
      // The counter that tells a block its tile.
      const cx = small ? 98 : 42, cy = small ? 17 : 45;
      put("next-t", small ? 8 : 12, small ? 17 : 20, "next tile", { c: "is-strong", f: 12.5 });
      L.push({ k: "next", t: "cell", x: cx, y: cy, w: small ? 38 : 48, h: small ? 24 : 27, r: 6, s: String(taken), f: 14, c: "is-c0 is-f", g: 0.12, z: 0.6 });
      if (!small) put("place-t", 12, G.place, "place", { c: "is-strong", f: 12.5 });
      // The legend, where no block works at the beginning.
      [["is-c5", "load"], ["is-c1", "look back"], ["is-limb", "wait"], ["is-ok", "write"]].forEach(([c, s], i) => key(L, put, c, s, i, small ? 176 + 82 * (i % 2) : X(9.2) + [0, 62, 150, 208][i], small ? (i > 1 ? 24 : 9) : G.top + 11));
      tiles.forEach((list, j) => {
        const r = R.runs[j], x = X(j), w = G.p - (small ? 3 : 8), on = lit(j), started = r.start <= now, loaded = r.got <= now, ready = r.done <= now, written = r.end <= now;
        put(`n${j}`, x, G.num, String(j), { a: "middle", f: small ? 10.5 : 11.5, c: slow === j ? "is-c0" : "" });
        // The values of a tile become blue when they are loaded, and green when their results are written.
        L.push({ k: `t${j}`, t: "area", x: x - w / 2, y: G.tile, w, h: G.th, r: 6, c: slow === j ? "is-c0" : started && !written ? "is-c5" : "", o: on ? 1 : 0.45 });
        list.forEach((v, q) => { const h = v * (small ? 2.9 : 3.3), bw = (w - (small ? 4 : 8)) / PARTS, part = loaded || (started && (now - r.start) / (r.got - r.start) > (q + 0.5) / PARTS); L.push({ k: `v${j}-${q}`, t: "cell", x: x - w / 2 + (small ? 2 : 4) + bw * (q + 0.5), y: G.tile + G.th - 3 - h / 2, w: bw - (small ? 1 : 1.6), h, r: 1.5, c: `${written ? "is-ok is-f" : part ? "is-c5 is-f" : "is-slot"} bd-flat`, g: 0, o: on ? 1 : 0.35, ...later }); });
        // The place: a thin frame for the sum of the tile alone, and a thick one for the sum of everything up to here.
        L.push({ k: `p${j}`, t: "cell", x, y: G.place, w: G.p - (small ? 2.5 : 6), h: small ? 22 : 26, r: 5, s: ready ? String(upTo[j]) : loaded && !chained ? String(sums[j]) : null, f: ready ? (small ? 11 : 13.5) : small ? 10.5 : 12, c: ready ? "is-ok is-thick" : loaded && !chained ? "is-c1" : "is-ghost", g: ready ? 0.1 : 0, z: ready ? 0.5 : 0, o: on ? 1 : 0.4, ...later });
        // Its block below: the time for loading, the way back, and the time for writing.
        const bar = (k, t0, t1, c) => { if (now <= t0) return; const t2 = Math.min(now, t1), h = unit * (t2 - t0); L.push({ k: `${k}${j}`, t: "cell", x, y: Y(t0) + h / 2, w: G.bar, h: Math.max(0.5, h), r: Math.min(4, h / 2), c: `${c} is-f bd-flat`, g: 0.08, o: on ? 1 : 0.25, start: [x, Y(t0), G.bar, 0.5], ...grow }); };
        bar("l", r.start, r.got, "is-c5");
        bar("w", r.done, r.end, "is-ok");
        let from = lane(j, r.b), total = sums[j];
        r.looks.forEach(({ p, from: t0, at }, i) => {
          const to = lane(p, r.b), o = on ? 1 : 0.15, bold = focus === j;
          if (at > t0 && now > t0) L.push({ k: `q${j}-${i}`, t: "line", x: from, y: Y(t0), x2: from, y2: Y(Math.min(now, at)), c: "is-limb", w: small ? 1.8 : 2.4, g: 0, o, start: [from, Y(t0)], ...grow });
          if (now >= at + HOP) {
            const stop = i === r.looks.length - 1, y2 = Y(at + HOP);
            L.push({ k: `b${j}-${i}`, t: "line", x: from, y: Y(at), x2: to, y2, c: "is-c1", w: bold ? 3.2 : 2.2, g: 0, o, start: [from, Y(at)], ...grow });
            total += stop ? upTo[p] : sums[p];
            // One block shows what it has added up so far.
            if (bold) sofar.push({ k: `s${j}-${i}`, t: "cell", x: to, y: y2, w: small ? 22 : 28, h: small ? 13 : 16, r: 5, s: String(total), f: small ? 10.5 : 11.5, c: stop ? "is-ok is-f" : "is-c1 is-f", g: 0.06, z: 0.6, ...later });
            else L.push({ k: `d${j}-${i}`, t: "dot", x: to, y: y2, r: small ? (stop ? 3.2 : 2) : stop ? 4.4 : 2.8, c: stop ? "is-ok is-thick" : "is-c1 is-f", g: 0, z: 0.2, o, ...later });
          }
          from = to;
        });
        picks.push({ k: `h${j}`, t: "area", x: x - G.p / 2, y: G.place - 14, w: G.p, h: G.foot - G.place + 14, r: 4, c: "is-soft is-pick", o: 0.01, say: `the block of tile ${j}` });
        picks.push({ k: `c${j}`, t: "area", x: x - G.p / 2, y: G.num - 8, w: G.p, h: G.th + 18, r: 4, c: "is-soft is-pick", o: 0.01, say: slow === j ? `tile ${j}, its block is slow` : `tile ${j}: make its block slow` });
      });
      board.draw([...L, ...sofar, ...picks], instant);
      last = f;
      const done = R.runs.filter((r) => r.done <= now), looked = done.filter((r) => r.j), other = chained ? runs.back : runs.chain;
      show([[small ? "places" : "places for each block", looked.length ? fixed(sum(looked.map((r) => r.looks.length)) / looked.length, 1) : "\u2013"], [small ? "waited" : "blocks that waited", R.runs.filter((r) => r.looks.some((q) => q.at > q.from && q.from < now)).length], [small ? "end" : "time until the end", R.end], [chained ? "look-back" : small ? "chained" : "chained scan", other.end]]);
      ui.setCaption(caption(f));
    }
    function key(L, put, c, s, i, x, y) {
      const line = i === 1 || i === 2;
      L.push(line ? { k: `k${i}`, t: "line", x, y, x2: x + 14, y2: y, c, w: 2.4, g: 0 } : { k: `k${i}`, t: "cell", x: x + 7, y, w: 14, h: 9, r: 3, c: `${c} is-f bd-flat`, g: 0 });
      put(`kt${i}`, x + 19, y, s, { f: 11.5 });
    }
    function caption({ now }) {
      const chained = view === "chain", R = runs[view], end = now >= R.end, name = (j) => `The block of tile ${j}`;
      if (tip != null) return slow === tip ? `The block of tile ${tip} is slow. A click makes it as fast as the others.` : `A click makes the block of tile ${tip} slow.`;
      if (over != null) {
        const r = R.runs[over], stop = r.looks[r.looks.length - 1];
        if (now < r.start) return `Tile ${over} doesn't have a block yet.`;
        if (now < r.got) return `${name(over)} is still loading its values.`;
        if (now < r.done) return `${name(over)} knows the sum of its own tile, which is ${sums[over]}. Now it ${chained ? `needs the complete sum of tile ${over - 1}` : "needs the sum of everything before this tile"}.`;
        if (!r.looks.length) return `Since nothing comes before tile 0, its block can write the complete sum immediately. This sum is ${upTo[0]}.`;
        const list = [sums[over], ...r.looks.map(({ p }) => (p === stop.p ? upTo[p] : sums[p]))], wait = r.wait ? ` The block had to wait for ${plural(r.wait, "unit")} of time.` : "";
        return `${name(over)} adds ${nb(`${list.join(" + ")} = ${upTo[over]}`)}. The last of these numbers is the complete sum of tile ${stop.p}.${wait}`;
      }
      if (now < 0) return "Every tile consists of a few values and has a place for a sum. When a block starts, it takes the number of its tile **from the counter**.";
      if (end) return chained ? `The blocks were done one after the other. In total, they waited for **${R.wait} units** of time, compared with ${runs.back.wait} for the look-back.` : `On average, a block looked at ${fixed(R.back, 1)} places, and in total, the blocks waited for **${R.wait} units** of time. On our real GPU, it was 8.6 places for 40 million values.`;
      const s = slow != null && R.runs.some((r) => r.looks.some((q) => q.p === slow && q.at > q.from)) ? R.runs[slow] : null;
      if (s && now >= s.start && now < s.got && R.runs.some((r) => r.got <= now && r.done > now && r.j > slow)) return chained ? `The block of tile ${slow} is slow, and **everybody behind it waits**. None of these blocks can add anything yet.` : `The block of tile ${slow} is slow. The blocks behind it have already added up everything back to this tile, and **only its sum is missing**.`;
      if (s && now >= s.got && now <= s.got + 8) return chained ? `Finally, the complete sum of tile ${slow} is there. It's passed on **from block to block**.` : `As soon as the sum of tile ${slow} is there, all of the blocks that waited for it go on **at the same time**.`;
      const first = Math.min(...R.runs.slice(1).map((r) => r.got)), firstEnd = Math.min(...R.runs.map((r) => r.end));
      if (now < first) return "Eight blocks run at the same time, with one tile for every block. Some of them load their values faster than others.";
      if (chained) return now < firstEnd + 3 ? "In the chained scan, a block waits for the sum of everything up to the tile **directly before its own**. Such a complete sum has a thick frame." : "The complete sum is passed on from block to block. When a block is done, a new one takes the next tile.";
      return now < first + 3 ? "A block that has added up its tile writes this sum into its place, with a thin frame. For this, it doesn't need any other block." : now < firstEnd + 3 ? "Then it goes back from place to place, adding the sums that it finds. At a **thick frame** it can stop, since this is the sum of everything up to there." : "When a block has found its complete sum, it writes this sum with a thick frame, followed by its results. A new block then takes the next tile.";
    }
    compute();
    player = film(fig, scenes(), 1000, draw, caption);
    const T = tools(ui), again = () => { compute(); over = tip = null; replay(player, scenes()); };
    const lazy = T.button("One slow block", () => { slow = slow == null ? 3 : null; mark(); again(); });
    const mark = () => lazy.setAttribute("aria-pressed", String(slow != null));
    mark();
    T.button("Other times", () => { seed++; again(); });
    board.pick((k) => { const m = /^([hc])(\d+)$/.exec(k); if (!m) return; tip = null; if (m[1] === "h") return point(+m[2]); slow = slow === +m[2] ? null : +m[2]; mark(); again(); });
    board.hover((k, moved) => { const m = /^([hc])(\d+)$/.exec(k); if (moved === false || !m) return; if (m[1] === "h") { tip = null; point(+m[2]); } else { over = null; tip = +m[2]; draw(last, true); } });
    function point(j) { over = j; player.touched = true; player.pause(); draw(last, true); }
    board.svg.addEventListener("pointerleave", () => { if (over != null || tip != null) { over = tip = null; draw(last, true); } });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ compaction */
  /* A filter. The numbers below the limit go to the beginning of the output, and the scan of the ones and zeros gives their places. */
  register("compaction", (fig) => {
    const N = 24, TILE = 8, HUES = [5, 1, 3], r1 = rng(17037), values = range(N, () => Math.floor(100 * r1()));
    let view = "three", limit = 40, over = null, player = null, last = null, slider = null;
    const ui = frame(fig, { title: "The values below a limit", tabs: [["three", "Three kernels"], ["one", "One pass"]], tab: view, onTab: (v) => { view = v; over = null; replay(player, films[v]); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 484 : 412, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x: 4, p: 17.6, top: 22, foot: 122, val: 139, flag: 176, base: 262, sum: 274, out: 440, shared: 200, place: 270, w: 15.6, f: 11 } : { x: 66, p: 32.4, top: 12, foot: 122, val: 140, flag: 174, base: 268, sum: 281, out: 376, shared: 200, place: 264, w: 28, f: 13 };
    const X = (i) => G.x + G.p * (i + 0.5), rise = (G.foot - G.top) / 100, level = () => G.foot - rise * limit;
    function draw(f, instant) {
      const stays = values.map((v) => v < limit), before = []; let n = 0;
      for (const s of stays) { before.push(n); if (s) n++; }
      const one = 62 / Math.max(10, before[N - 1]);      // the height of a step of the staircase
      const three = f.view === "three", { step } = f, L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m }), lit = (i) => over == null || over === i, soft = (i) => (lit(i) ? 1 : 0.3), tone = (i) => ({ v: i / (N - 1) });
      const label = (k, y, s, sy = y - 17) => put(k, small ? G.x + 2 : 8, small ? sy : y, s, { c: "is-strong", f: small ? 11.5 : 12.5 });
      // The values as columns, and the limit as a line across them.
      if (!small) label("a-t", G.val, "values");
      L.push({ k: "floor", t: "line", x: G.x, y: G.foot, x2: G.x + N * G.p, y2: G.foot, c: "is-axis" });
      values.forEach((v, i) => {
        const h = Math.max(1.5, rise * v), look = stays[i] ? tone(i) : { c: "is-slot" };
        L.push({ k: `b${i}`, t: "cell", x: X(i), y: G.foot - h / 2, w: G.w, h, r: Math.min(3, h / 2), ...look, c: `${stays[i] ? "" : "is-c7 "}bd-flat`, g: 0, o: stays[i] ? soft(i) : 0.45 * soft(i) });
        L.push({ k: `v${i}`, t: "cell", x: X(i), y: G.val, w: G.w, h: small ? 20 : 24, r: 4, s: String(v), f: G.f, ...look, g: stays[i] ? 0.06 : 0, z: stays[i] ? 0.3 : 0, o: soft(i) });
      });
      const y = level();
      L.push({ k: "limit", t: "line", x: G.x, y, x2: G.x + N * G.p, y2: y, c: "is-cur", w: 2, g: 0.15 });
      if (three) {
        if (step >= 1) { label("f-t", G.flag, "stays?", G.flag - 16); stays.forEach((s, i) => L.push({ k: `f${i}`, t: "cell", x: X(i), y: G.flag, w: G.w, h: small ? 18 : 22, r: 4, s: s ? "1" : "0", f: small ? 11.5 : 13, ...(s ? { ...tone(i) } : { c: "is-slot" }), g: 0, o: soft(i), delay: instant || step > 1 ? 0 : 0.012 * i })); }
        if (step >= 2) {
          label("s-t", G.sum, small ? "exclusive scan" : "scan", G.base - 60);
          before.forEach((s, i) => { const h = one * s; if (s) L.push({ k: `s${i}`, t: "cell", x: X(i), y: G.base - h / 2, w: G.p - 1, h, r: Math.min(2, h / 2), ...(stays[i] ? tone(i) : { c: "is-c7" }), c: `${stays[i] ? "" : "is-c7 "}bd-flat`, g: 0, o: stays[i] ? 0.85 * soft(i) : 0.4 * soft(i), start: [X(i), G.base, G.p - 1, 0.5], delay: instant || step > 2 ? 0 : 0.012 * i }); put(`n${i}`, X(i), G.sum, String(s), { a: "middle", c: stays[i] ? "is-num" : "is-tick", f: small ? 10.5 : 12.5, o: soft(i) }); });
        }
      } else tilesOf(f, L, put, label, { stays, before, n, soft, tone, instant });
      // The output.
      const out = three ? step >= 3 : step >= 4;
      label("o-t", G.out, "output", G.out + 25);
      range(N, (j) => L.push({ k: `p${j}`, t: "cell", x: X(j), y: G.out, w: G.w, h: small ? 22 : 26, r: 4, c: "is-slot" }));
      if (out && three) stays.forEach((s, i) => { if (s) L.push({ k: `l${i}`, t: "line", x: X(i), y: G.sum + 8, x2: X(before[i]), y2: G.out - 14, q: [X(i) + 0.1 * (X(before[i]) - X(i)), G.sum + 0.62 * (G.out - G.sum)], ...tone(i), w: over === i ? 2.8 : 1.5, g: 0, o: over == null ? 0.7 : over === i ? 1 : 0.15, start: [X(i), G.sum + 8], time: 0.5 }); });
      if (out) stays.forEach((s, i) => { if (s) L.push({ k: `o${i}`, t: "cell", x: X(before[i]), y: G.out, w: G.w, h: small ? 22 : 26, r: 4, s: String(values[i]), f: G.f, ...tone(i), g: 0.08, z: 0.4, o: soft(i), ...(three ? { start: [X(i), G.val], time: 0.9, delay: instant ? 0 : 0.2, ease: "io" } : { start: [X(TILE * Math.floor(i / TILE) + before[i] - before[TILE * Math.floor(i / TILE)]), G.shared], time: 0.8, delay: instant ? 0 : [0.35, 0, 0.6][Math.floor(i / TILE)], ease: "io" }) }); });
      // The places where the reader points at a value, and the handle of the limit.
      values.forEach((v, i) => L.push({ k: `h${i}`, t: "area", x: X(i) - G.p / 2, y: G.foot, w: G.p, h: G.val - G.foot + 14, r: 3, c: "is-soft is-pick", o: 0.01, say: `the value ${v}` }));
      L.push({ k: "knob", t: "cell", x: small ? W - 22 : 34, y: Math.min(y, G.foot - 5), w: small ? 34 : 44, h: small ? 20 : 24, r: 8, s: String(limit), f: small ? 12 : 13.5, c: "is-cur is-f", g: 0.15, z: 0.7 });
      L.push({ k: "grab", t: "area", x: small ? 0 : 10, y: y - 12, w: small ? W : W - 14, h: 24, r: 4, c: "is-soft is-grab", o: 0.01, say: `the limit ${limit}` });
      board.draw(L, instant);
      last = f;
      const total = `${before[N - 1]} + ${+stays[N - 1]} = ${n}`;
      show([["limit", limit], ["values that stay", (three ? step >= 2 : step >= 3) ? (three ? nb(total) : n) : "?"], ["kernels", three ? 3 : 1]]);
      ui.setCaption(words(f));
    }
    /* One pass: the tiles, what their blocks do in the shared memory, and the place of each tile for its number. */
    function tilesOf({ step }, L, put, label, { stays, before, soft, tone, instant }) {
      if (small) label("m-t", G.shared, "shared", G.shared - 24); else { label("m-t", G.shared - 8, "shared"); label("m-t2", G.shared + 8, "memory"); }
      if (step >= 2) label("c-t", G.place, small ? "the places of the tiles" : "place", G.place - 27);
      range(N / TILE, (t) => {
        const x0 = X(TILE * t) - G.p / 2 + 2, w = TILE * G.p - 4, c = `is-c${HUES[t]}`, first = before[TILE * t], count = stays.slice(TILE * t, TILE * t + TILE).filter(Boolean).length, mid = x0 + (small ? 87 : 176), half = small ? 21 : 28, side = x0 + (small ? 5 : 12), full = step >= 3;
        L.push({ k: `t${t}`, t: "area", x: x0, y: G.foot + 2, w, h: G.val - G.foot + 14, r: 6, c: `${c} is-line` });
        L.push({ k: `m${t}`, t: "area", x: x0, y: G.shared - (small ? 15 : 18), w, h: small ? 30 : 36, r: 7, c: "is-c2" });
        put(`tt${t}`, x0 + w - 3, G.shared - (small ? 24 : 28), `tile ${t}`, { a: "end", c, f: small ? 11 : 12 });
        range(TILE, (q) => L.push({ k: `e${t}-${q}`, t: "cell", x: X(TILE * t + q), y: G.shared, w: G.w, h: small ? 20 : 24, r: 4, c: "is-slot" }));
        if (step >= 1) range(TILE, (q) => { const i = TILE * t + q; if (stays[i]) L.push({ k: `g${i}`, t: "cell", x: X(TILE * t + before[i] - first), y: G.shared, w: G.w, h: small ? 20 : 24, r: 4, s: String(values[i]), f: G.f, ...tone(i), g: 0.05, z: 0.3, o: soft(i) * (step >= 4 ? 0.55 : 1), start: [X(i), G.val], time: 0.8, delay: instant || step > 1 ? 0 : [0.25, 0, 0.45][t], ease: "io" }); });
        if (step >= 2) {
          L.push({ k: `c${t}`, t: "cell", x: mid, y: G.place, w: 2 * half, h: small ? 24 : 28, r: 6, s: String(full ? first + count : count), f: full ? 15 : 13, c: full ? "is-ok is-thick" : "is-c1", g: full ? 0.1 : 0, z: 0.4, start: [mid, G.shared], time: 0.4, delay: instant || step > 2 ? 0 : [0.2, 0, 0.35][t] });
          put(`ct${t}`, side, G.place, full ? nb(`${first} before`) : "in this tile", { c: full ? "is-strong" : "", f: small ? 11 : 12.5 });
        }
        if (full) {
          // The complete number of the tile before is the place where the packet of this tile begins.
          if (t) L.push({ k: `r${t}`, t: "line", x: mid - TILE * G.p + half + 3, y: G.place, x2: side - 4, y2: G.place, head: small ? 6 : 8, c: "is-c1 is-bold", g: 0, start: [mid - TILE * G.p + half + 3, G.place], time: 0.5, delay: instant || step > 3 ? 0 : 0.2 * t });
          if (count) L.push({ k: `k${t}`, t: "area", x: X(first) - G.p / 2 + 1, y: G.out - (small ? 14 : 17), w: count * G.p - 2, h: small ? 28 : 34, r: 6, c, o: 1 });
          if (count && step >= 4) L.push({ k: `kl${t}`, t: "line", x: side + 26, y: G.place + 12, x2: X(first + (count - 1) / 2), y2: G.out - (small ? 16 : 19), q: [side + 26, G.place + 0.62 * (G.out - G.place)], c: `${c} is-bold`, head: 8, g: 0, start: [side + 26, G.place + 12], time: 0.6 });
        }
      });
    }
    function words({ view: v, step }) {
      const stays = values.map((q) => q < limit), before = values.map((_, i) => stays.slice(0, i).filter(Boolean).length), n = stays.filter(Boolean).length, total = nb(`${before[N - 1]} + ${+stays[N - 1]} = ${n}`);
      if (over != null) {
        if (!stays[over]) return `The value ${values[over]} isn't below the limit. It gets a 0 and isn't copied.`;
        const b = before[over];
        return b ? `The value ${values[over]} stays. Since ${b === 1 ? "one value before it stays" : `${b} values before it stay`} as well, it goes to place ${b} of the output.` : `The value ${values[over]} is the first one that stays, and goes to place 0 of the output.`;
      }
      if (v === "three") return [`We want to copy the values below ${limit} without changing their order.`, "The first kernel writes a 1 for every value that stays, and a 0 for all of the others.", "The second kernel is an exclusive scan of these numbers. For every value, it tells us **how many of the values before it** stay.", n ? `This is the place in the output to which the third kernel copies the value. The last sum and the last flag give us the number of values: **${total}**.` : `No value is below ${limit}, and the third kernel has nothing to copy. The last sum and the last flag give us ${total}.`][step];
      return ["Here are the same values in three tiles of 8, one for every block.", "Every block loads its tile. In the shared memory, it moves the values that stay to the beginning, where they're **next to each other**.", "Then it counts these values and writes the number into the place of its tile.", "The look-back tells every block how many values stay **before its tile**. This is where its own values begin in the output.", n ? "All values of a tile go to the output together. They're still next to each other, which keeps the number of sectors small." : "With this limit, there's nothing to copy."][step];
    }
    const films = { three: range(4, (step) => ({ view: "three", step, hold: step === 3 ? 2 : 1.2 })), one: range(5, (step) => ({ view: "one", step, hold: step === 4 ? 2 : 1.2 })) };
    player = film(fig, films.three, 2200, draw, words);
    // The film goes to its end when the limit changes, so that the reader sees what becomes of the output.
    function set(v) { v = clamp(Math.round(v), 0, 100); if (v === limit && last.step === films[view].length - 1) return; limit = v; over = null; slider.set(limit); swap(player, films[view]); }
    slider = tools(ui).slider("Limit", { min: 0, max: 100, value: limit }, set);
    board.pick((k) => { if (/^h\d+$/.test(k)) point(+k.slice(1)); });
    board.hover((k, moved) => { if (moved !== false && /^h\d+$/.test(k)) point(+k.slice(1)); });
    function point(i) { over = i; player.touched = true; player.pause(); draw(last, true); }
    board.svg.addEventListener("pointerleave", () => { if (over != null) { over = null; draw(last, true); } });
    board.drag((k, x, y, phase) => { if (phase === "start") { player.touched = true; player.pause(); } else set((G.foot - y) / rise); });
    if (reduced.matches) player.go(films.three.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ bracket-depth */
  /* The depth of each character of a text. A pair of brackets is one layer of a hill, so the height of a character is the number
     of the pairs that it's in. The heights come from the scan, and a stack finds the partners, which only the picture needs. */
  register("bracket-depth", (fig) => {
    const MAX = 40, EXAMPLES = [["Fine", "f(a[i], g(b[j]), c)"], ["One ) too many", "f(a[i])), g(b[j], c)"], ["One ( never closed", "f(a[i], g(b[j], c)"]];
    let text = EXAMPLES[0][1], over = null, player = null, last = null, field = null;
    const ui = frame(fig, { title: "The depth of the brackets" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 424 : 392, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x: 24, end: 394, p: 26, foot: 316, tall: 26, f: 13.5, high: 58, num: 354, deep: 398 } : { x: 74, end: 814, p: 40, foot: 306, tall: 32, f: 17, high: 62, num: 340, deep: 372 };
    function analyse() {
      const steps = [...text].map((c) => ("([".includes(c) ? 1 : ")]".includes(c) ? -1 : 0)), open = [], pairs = [], lone = [], high = [], nest = [], after = [];
      let h = 0;
      steps.forEach((d, i) => {
        h += d; after.push(h); high.push(d < 0 ? h + 1 : h);
        if (d > 0) open.push(i);
        nest.push(open.length);
        if (d < 0) { if (open.length) pairs.push([open.pop(), i]); else lone.push(i); }
      });
      return { steps, after, high, nest, pairs, lone, open, end: h, low: Math.min(0, ...after), top: Math.max(1, ...high), fine: !lone.length && !open.length };
    }
    const scenes = () => { const a = analyse(); return range(4, (step) => ({ step, a, hold: [1.1, 1.2, 1.7, 2.2][step] })); };

    function draw(f, instant) {
      const { step, a } = f, n = text.length, L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m });
      const p = Math.min(G.p, (G.end - G.x) / Math.max(1, n)), x0 = (G.x + G.end - n * p) / 2, X = (i) => x0 + p * (i + 0.5), unit = Math.min(G.high, (G.foot - G.tall - 14) / (a.top - a.low)), Y = (h) => G.foot + unit * (a.low - h);
      const next = last && last.step === step - 1 && last.a === a && !instant, run = (i) => (next && step === 2 ? (1.5 * i) / Math.max(12, n) : 0), v = (d) => clamp((d - 1) / Math.max(4, ...a.nest.map((q) => q - 1)), 0, 1), right = x0 + n * p, tail = right + (small ? 12 : 18);
      const finish = a.end ? "is-bad" : a.fine ? "is-ok" : "";
      const inside = (i, j) => over == null || (over >= i && over <= j), bright = (i) => over == null || over === i || a.pairs.some(([q, r]) => (q === over && r === i) || (r === over && q === i));
      // The heights as thin lines, with their numbers.
      const every = unit >= 15 ? 1 : 5;
      for (let h = a.low; h <= a.top; h++) if (h === 0 || h % every === 0) {
        const c = h ? "is-hair is-grid" : "is-axis", far = G.end + (small ? 14 : 20), cut = step >= 2 && h === a.end, on = tail + (small ? 13 : 16) + 8.5 * num(a.end).length;      // a gap for the number at the end of the line
        L.push({ k: `g${h}`, t: "line", x: G.x, y: Y(h), x2: cut ? Math.min(tail, far) : far, y2: Y(h), c });
        if (cut && on < far) L.push({ k: `gr${h}`, t: "line", x: on, y: Y(h), x2: far, y2: Y(h), c });
        put(`gt${h}`, G.x - (small ? 6 : 10), Y(h), num(h), { a: "end", c: h < 0 ? "is-bad" : "is-tick", f: 11.5 });
      }
      put("deep-t", small ? 6 : 10, small ? 10 : Y(a.top) - 24, "depth", { c: "is-strong", f: 12.5 });
      // The layers. A bracket without a partner has a red one, which goes on to the end of the text.
      if (step >= 3) {
        const layer = (k, i, j, h, m, lit) => L.push({ k, t: "cell", x: (X(i) + j) / 2 - p / 4, y: Y(h) + unit / 2, w: j - X(i) + p / 2 - 3, h: Math.max(1, unit - 3), r: Math.min(8, unit / 4), g: 0, z: 0, o: lit ? 0.5 : 0.14, start: [(X(i) + j) / 2 - p / 4, Y(h) + unit, j - X(i) + p / 2 - 3, 1], time: 0.5, delay: next ? 0.14 * Math.max(0, h - 1) : 0, ...m });
        a.lone.forEach((i, q) => { if (i < n - 1) L.push({ k: `q${i}`, t: "area", x: X(i) + p / 2, y: Y(-q), w: right - X(i) - p / 2, h: unit, r: 4, c: "is-bad", o: over == null || over >= i ? 0.7 : 0.25 }); });
        a.pairs.forEach(([i, j]) => layer(`p${i}`, i, X(j) + p / 2, a.high[i], { v: v(a.nest[i]), c: "bd-flat" }, inside(i, j)));
        a.open.forEach((i) => layer(`p${i}`, i, right, a.high[i], { c: "is-bad bd-flat" }, inside(i, n)));
      }
      // The line of the scan. It goes up on the left of an opening bracket and down on the right of a closing one.
      if (step >= 2) {
        const seg = (k, x, y, x2, y2, bad, i) => L.push({ k, t: "line", x, y, x2, y2, c: bad ? "is-bad" : "is-cur", w: small ? 2.4 : 3, g: 0.12, start: [x, y], time: 0.12, ease: "lin", delay: run(i) });
        a.steps.forEach((d, i) => {
          const h = a.high[i], l = X(i) - p / 2, r = X(i) + p / 2;
          if (d > 0) seg(`u${i}`, l, Y(h - 1), l, Y(h), h - 1 < 0, i);
          seg(`s${i}`, l, Y(h), r, Y(h), h < 0, i);
          if (d < 0) seg(`d${i}`, r, Y(h), r, Y(h - 1), h - 1 < 0, i + 0.6);
        });
        seg("tail", right, Y(a.end), tail, Y(a.end), a.end < 0, n);
        L.push({ k: "end", t: "dot", x: tail, y: Y(a.end), r: small ? 5 : 6, c: finish, g: 0.2, delay: run(n + 1) });
        put("end-t", tail + (small ? 8 : 11), Y(a.end), num(a.end), { c: finish, f: small ? 12 : 13.5, delay: run(n + 1) });
      }
      // The characters stand on the line, and their numbers are below the picture.
      const zig = p < 19.4 ? 6 : 0, digit = small ? 11.5 : clamp(0.64 * p, 11.5, 14);      // two rows of numbers if there is no room for one
      put("num-t", small ? 6 : 10, small ? G.num - 16 - zig : G.num, "number", { c: "is-strong", f: 12.5 });
      if (step >= 3 && a.fine) put("d-t", small ? 6 : 10, small ? G.deep - 16 - zig : G.deep, "depth", { c: "is-strong", f: 12.5, delay: next ? 0.5 : 0 });
      a.steps.forEach((d, i) => {
        const h = step >= 2 ? a.high[i] : 0, bad = step >= 2 && (a.lone.includes(i) || a.open.includes(i)), layered = step >= 2 && a.nest[i] > 0, dy = i % 2 ? zig : -zig, wide = p - clamp(p / 7, 1, 5), o = bright(i) ? 1 : 0.35;
        L.push({ k: `c${i}`, t: "cell", x: X(i), y: Y(h) - G.tall / 2 - 3, w: wide, h: G.tall, r: Math.min(5, wide / 3), s: text[i] === " " ? "" : text[i], f: Math.min(G.f, p * 1.05), ...(bad ? { c: "is-bad is-f is-mono" } : layered ? { v: v(a.nest[i]), c: "is-mono" } : { c: `is-mono${d ? " is-cur" : " is-soft"}` }), g: 0.05, z: 0.4, o, time: 0.4, delay: run(i) });
        if (step >= 1) put(`n${i}`, X(i), G.num + dy, num(d), { a: "middle", c: d ? "is-num" : "is-tick", f: digit, o, delay: next && step === 1 ? 0.015 * i : 0 });
        if (step >= 3 && a.fine) put(`e${i}`, X(i), G.deep + dy, String(a.high[i]), { a: "middle", c: "is-num", f: digit, o, delay: next ? 0.5 + 0.015 * i : 0 });
      });
      if (step >= 2) a.steps.forEach((d, i) => L.push({ k: `h${i}`, t: "area", x: X(i) - p / 2, y: 20, w: p, h: G.num - 8, r: 3, c: "is-soft is-pick", o: 0.01, say: `character ${i}: ${text[i] === " " ? "space" : text[i]}` }));
      board.draw(L, instant);
      last = f;
      show([["characters", n], ["sum at the end", step >= 2 ? num(a.end) : "?", step >= 2 ? finish : ""], ["brackets match", step >= 3 ? (a.fine ? "yes" : "no") : "?", step >= 3 ? (a.fine ? "is-ok" : "is-bad") : ""]]);
      ui.setCaption(words(f));
    }
    function words({ step, a }) {
      if (over != null && over < text.length) {
        const who = text[over] === " " ? "This space" : `The character ${quoted(text[over])}`, d = a.high[over], own = a.steps[over];
        if (a.lone.includes(over)) return `${who} closes a pair that was never opened. After it, the sum is ${num(a.after[over])}.`;
        if (a.open.includes(over)) return `${who} is never closed. Its layer goes on to the end of the text.`;
        if (!a.fine) return `The sum of all numbers up to this character is ${num(a.after[over])}.`;
        if (own) return `${who} belongs to its own pair. With ${d === 1 ? "no other pair" : d === 2 ? "one more pair" : `${d - 1} more pairs`} around it, it has the depth ${d}.`;
        return `${who} ${d === 0 ? "isn't in any brackets" : d === 1 ? "is in one pair of brackets" : `is in ${d} pairs of brackets`}. Its depth is ${d}.`;
      }
      if (!text.length) return "In an empty text, there's nothing to add up.";
      if (step === 0) return "For every character of this text, we want to know how many pairs of brackets it's in.";
      if (step === 1) return `An opening bracket gets the number 1, and a closing one gets ${num(-1)}. All of the other characters get a 0.`;
      if (step === 2) return "The scan gives us the sum of the numbers up to any given character. The line goes up at an opening bracket and down after a closing one.";
      const lone = a.lone.length, open = a.open.length;
      if (lone) return `The line goes **below 0**, since ${lone === 1 ? "a closing bracket has" : `${lone} closing brackets have`} no partner.${open ? ` On top of this, ${open === 1 ? "an opening bracket is" : `${open} opening brackets are`} never closed.${a.end ? "" : " The sum at the end is 0, but the brackets still don't match."}` : ""}`;
      if (open) return `The sum at the end is ${a.end} rather than 0, since ${open === 1 ? "one bracket is never closed. Its layer goes on" : `${open} brackets are never closed. Their layers go on`} **to the end of the text**.`;
      return a.pairs.length ? `Every pair of brackets is **one layer** of the hill. The depth of a character is the number of layers under it, which is at most ${a.top} here.` : "There are no brackets in this text, and the depth is 0 everywhere.";
    }
    player = film(fig, scenes(), 2300, draw, words);
    const T = tools(ui), change = (s) => { text = s; over = null; swap(player, scenes()); };
    field = T.text("Text", { value: text, max: MAX, width: small ? 17 : 15.5, clean: (s) => plain(s).slice(0, MAX) }, change);
    EXAMPLES.forEach(([name, s]) => T.button(name, () => { field.set(s); change(s); }));
    board.pick((k) => point(k));
    board.hover((k, moved) => { if (moved !== false) point(k); });
    function point(k) { const m = /^h(\d+)$/.exec(k); if (!m) return; over = +m[1]; player.touched = true; player.pause(); draw(last, true); }
    board.svg.addEventListener("pointerleave", () => { if (over != null) { over = null; draw(last, true); } });
    if (reduced.matches) player.go(3, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ state-functions */
  /* A character is a function from states to states. In each round, a lane puts the function of another lane in front of its own,
     and the two become one. A line has the colour of the state where it begins. */
  register("state-functions", (fig) => {
    const MAX = 16, NAMES = ["outside", "inside", "after a backslash"], KINDS = ["is-c5", "is-c3", "is-c1"], ALL = 17;      // of the 27 functions, only 17 can occur
    const of = (c) => (c === '"' ? [1, 0, 1] : c === "\\" ? [0, 2, 1] : [0, 1, 1]), then = (f, g) => f.map((s) => g[s]);
    let text = '{"a\\"b": 1}', over = null, player = null, last = null;
    const ui = frame(fig, { title: "Characters as functions" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 440 : 420, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x: 6, end: 424, p: 38, char: 17, ch: 24, f: 14, top: 51, gap: 5, pad: 5, row: 20, dot: 2.3, line: 1.7, arc: 24, state: 124, panel: 158, name: 178, big: 226, step: 72, A: 112, C: 318, r: 8, w: 3.4 }
      : { x: 92, end: 852, p: 68, char: 22, ch: 28, f: 16, top: 66, gap: 11, pad: 9, row: 25, dot: 3, line: 2.2, arc: 30, state: 153, panel: 186, name: 208, big: 252, step: 60, A: 270, C: 666, r: 10, w: 4.4 };
    // All rounds of the scan, and the number of different functions up to each round.
    function scan() {
      const n = text.length, rows = [[...text].map(of)], seen = new Set();
      for (let d = 1; d < n; d *= 2) { const r = rows[rows.length - 1]; rows.push(r.map((g, i) => (i >= d ? then(r[i - d], g) : g))); }
      const kinds = rows.map((r) => { r.forEach((f) => seen.add(f.join(""))); return seen.size; }), states = rows[rows.length - 1].map((f) => f[0]);
      const quote = text.lastIndexOf('"'), escaped = range(n, (i) => i).filter((i) => i && text[i] === '"' && states[i - 1] === 2).pop();
      return { n, rows, kinds, states, rounds: rows.length - 1, escaped, main: quote > 0 ? quote : n - 1 };
    }
    const scenes = () => { const a = scan(); return [{ a, q: 0, part: "one", hold: 1.7 }, ...range(a.rounds, (j) => [{ a, q: j + 1, part: "two", hold: j ? 1.2 : 1.7 }, { a, q: j + 1, part: "one", hold: j ? 1.1 : 1.5 }]).flat(), { a, q: a.rounds, part: "end", hold: 2.4 }]; };
    const low = (i, q) => Math.max(0, i - 2 ** q + 1), glyph = (c) => (c === " " ? "\u2423" : c), read = (i, j) => [...text.slice(i, j + 1)].map(glyph).join("");

    /* The lines of one box, for the small ones and for the large one. A line from a state s has two halves. While the functions f
       and g stand next to each other, the halves meet at the state between them, and then they become one straight line. */
    function lines(L, K, { A, C, Y, w, spread = 0 }, { f, g, h: whole, two, o = 1, only = null, round }) {
      const B = (A + C) / 2, at = (list, s) => { const same = [0, 1, 2].filter((t) => list[t] === list[s]); return Y(list[s]) + spread * (same.indexOf(s) - (same.length - 1) / 2); };
      const add = (k, x, y, x2, y2, s, m) => L.push({ k: `${K}${round}-${k}${s}`, t: "line", x, y, x2, y2, c: KINDS[s], w, g: 0, o, time: 0.7, ease: "io", ...m });
      if (two) [0, 1, 2].filter((m) => !f.includes(m)).forEach((m) => add("g", B, Y(m), C, Y(g[m]), m, { c: "is-limb", o: 0.4 * o }));
      for (const s of [2, 1, 0]) {
        const y = Y(s), e = at(whole, s), mid = two ? at(f, s) : (y + e) / 2, m = only != null && s !== only ? { o: 0.16 * o } : only === s ? { w: 1.5 * w, g: 0.2 } : {};
        add("a", A, y, B, mid, s, m); add("b", B, mid, C, e, s, m);
      }
    }
    /* The same lines for the next round, which are still at the places where they come from. Nobody sees them yet. The lines of f
       are in the box of the other lane. In the large box, they unfold from its left side. */
    function wait(L, K, { A, C, Y, w }, from, { f, g, round }) {
      const add = (k, x, x2, y, y2, s) => L.push({ k: `${K}${round}-${k}${s}`, t: "line", x, y, x2, y2, c: KINDS[s], w, g: 0, o: 0.001 });
      [0, 1, 2].filter((m) => !f.includes(m)).forEach((m) => add("g", A, C, Y(m), Y(g[m]), m));
      for (const s of [2, 1, 0]) { add("a", A + from, from ? C + from : A + 1, Y(s), Y(f[s]), s); add("b", A, C, Y(f[s]), Y(g[f[s]]), s); }
    }
    const chosen = ({ a, q, part }) => (over != null && over < a.n ? over : part === "end" ? a.escaped ?? a.main : q && a.main < 2 ** (q - 1) ? a.n - 1 : a.main);

    function draw(f, instant) {
      const { a, q, part } = f, { n, rows } = a, L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m }), end = part === "end", d = q ? 2 ** (q - 1) : 0, sel = chosen(f);
      const p = Math.min(G.p, (G.end - G.x) / Math.max(1, n)), x0 = (G.x + G.end - n * p) / 2, X = (i) => x0 + p * (i + 0.5), half = (p - G.gap) / 2, Y = (s) => G.top + G.row * s, tall = 2 * G.row + (small ? 18 : 24), foot = G.top + 2 * G.row + (small ? 9 : 12);
      const two = (i) => part === "two" && i >= d, born = (i) => Math.min(q, i ? Math.floor(Math.log2(i)) + 1 : 0), own = (i) => rows[part === "two" ? q - 1 : q][i], busy = (i) => part !== "two" || i >= d;
      if (!small) { put("text-t", x0 - 82, G.char, "text", { c: "is-strong", f: 12.5 }); ["outside", "inside", "after \\"].forEach((s, i) => put(`st${i}`, x0 - 82, Y(i), s, { c: KINDS[i], f: 12 })); }
      // The characters, with a frame around the ones that belong to the function of the chosen lane.
      if (n) {
        const box = (k, i, j) => L.push({ k, t: "area", x: X(i) - p / 2 + 2, y: G.char - G.ch / 2 - 4, w: (j - i + 1) * p - 4, h: G.ch + 8, r: 7, c: "is-cur" });
        if (two(sel)) { box("fr-f", low(sel - d, q - 1), sel - d); box("fr-g", low(sel, q - 1), sel); } else box("fr-g", low(sel, q), sel);
      }
      [...text].forEach((c, i) => {
        const s = a.states[i], x = X(i);
        L.push({ k: `c${i}`, t: "cell", x, y: G.char, w: Math.min(p - (small ? 5 : 14), 40), h: G.ch, r: 5, s: glyph(c), f: G.f, c: `is-mono ${end && s ? `${KINDS[s]} is-f` : "is-soft"}`, g: end && s ? 0.2 : 0, z: 0.4 });
        L.push({ k: `b${i}`, t: "area", x: x - half, y: G.top - (small ? 9 : 12), w: 2 * half, h: tall, r: 7, c: i === sel ? "is-cur" : "", o: busy(i) ? 1 : 0.5 });
        const geo = { A: x - half + G.pad, C: x + half - G.pad, Y, w: G.line }, dim = busy(i) ? 1 : 0.45;
        lines(L, `l${i}-`, geo, two(i) ? { f: own(i - d), g: own(i), h: then(own(i - d), own(i)), two: true, round: q } : { h: own(i), round: born(i), o: dim, only: end ? 0 : null });
        if (part === "one" && q < a.rounds && i >= 2 ** q) wait(L, `l${i}-`, geo, -p * 2 ** q, { f: own(i - 2 ** q), g: own(i), round: q + 1 });
        [0, 1, 2].forEach((t) => {
          const lit = end && s === t;
          L.push({ k: `x${i}-${t}`, t: "dot", x: geo.A, y: Y(t), r: G.dot, c: `${KINDS[t]} bd-flat`, g: 0, o: end && t ? 0.25 : dim });
          L.push({ k: `y${i}-${t}`, t: "dot", x: geo.C, y: Y(t), r: lit ? 1.7 * G.dot : G.dot, c: `${KINDS[t]} bd-flat${lit ? " is-f" : ""}`, g: lit ? 0.2 : 0, o: end && !lit ? 0.25 : dim });
          if (two(i)) L.push({ k: `m${i}-${t}`, t: "dot", x, y: Y(t), r: 0.8 * G.dot, c: `${KINDS[t]} bd-flat`, g: 0 });
        });
        if (two(i)) L.push({ k: `a${q}-${i}`, t: "line", x: X(i - d) + (small ? 2 : 5), y: foot + 4, x2: x - (small ? 2 : 5), y2: foot + 5, q: [(X(i - d) + x) / 2, foot + 4 + 2 * [0, 0.42, 0.6, 0.8, 1][q] * G.arc], head: small ? 5 : 7, c: "is-cur", w: i === sel ? 2.6 : 1.4, o: i === sel ? 1 : 0.6, g: 0, start: [X(i - d) + 4, foot + 4], time: 0.4 });
        if (end) put(`s${i}`, x, G.state, String(s), { a: "middle", c: `is-num ${KINDS[s]}`, f: small ? 13 : 15 });
      });
      if (end && n) put("s-t", small ? x0 + 2 : x0 - 82, small ? G.state - 14 : G.state, small ? "" : "state", { c: "is-strong", f: 12.5 });
      else if (part === "two") put("dist", small ? 8 : x0 - 82, small ? G.panel - 12 : foot + 14, `distance ${d}`, { c: "is-strong", f: 12.5 });
      // The box of the chosen lane, large enough for the names of the states.
      if (n) {
        const { A, C } = G, B = (A + C) / 2, Yb = (s) => G.big + G.step * s, geo = { A, C, Y: Yb, w: G.w, spread: small ? 5 : 6.5 }, both = two(sel);
        L.push({ k: "panel", t: "area", x: small ? 6 : 92, y: G.panel, w: small ? W - 12 : 752, h: H - G.panel - 4, r: 10, c: "is-cur is-soft" });
        lines(L, "p-", geo, both ? { f: own(sel - d), g: own(sel), h: then(own(sel - d), own(sel)), two: true, round: q } : { h: own(sel), round: born(sel), only: end ? 0 : null });
        if (part === "one" && q < a.rounds && sel >= 2 ** q) wait(L, "p-", geo, 0, { f: own(sel - 2 ** q), g: own(sel), round: q + 1 });
        NAMES.forEach((name, t) => {
          const lit = end && a.states[sel] === t, label = small && t === 2 ? "after \\" : name;
          L.push({ k: `pa${t}`, t: "dot", x: A, y: Yb(t), r: G.r, c: KINDS[t], g: 0.08, o: end && t ? 0.3 : 1 });
          L.push({ k: `pc${t}`, t: "dot", x: C, y: Yb(t), r: lit ? 1.35 * G.r : G.r, c: `${KINDS[t]}${lit ? " is-f" : ""}`, g: lit ? 0.25 : 0.08, o: end && !lit ? 0.3 : 1 });
          if (both) L.push({ k: `pb${t}`, t: "dot", x: B, y: Yb(t), r: 0.8 * G.r, c: KINDS[t], g: 0.05 });
          put(`na${t}`, A - (small ? 16 : 20), Yb(t), label, { a: "end", c: end && t ? "" : "is-strong", f: small ? 12 : 13, o: end && t ? 0.5 : 1 });
          put(`nc${t}`, C + (small ? 16 : 20), Yb(t), label, { c: end && !lit ? "" : "is-strong", f: small ? 12 : 13, o: end && !lit ? 0.5 : 1 });
        });
        const title = (k, x, i, r) => put(k, x, G.name, `lane ${i}: ${read(low(i, r), i)}`, { a: "middle", c: "is-code", f: small ? 11.5 : 13 });
        if (both) { title("tf", (A + B) / 2 - (small ? 14 : 0), sel - d, q - 1); title("tg", (B + C) / 2 + (small ? 14 : 0), sel, q - 1); } else title("tg", B, sel, part === "two" ? q - 1 : q);
      }
      range(n, (i) => L.push({ k: `h${i}`, t: "area", x: X(i) - p / 2, y: 2, w: p, h: foot, r: 3, c: "is-soft is-pick", o: 0.01, say: `lane ${i}: ${text[i] === " " ? "space" : text[i]}` }));
      board.draw(L, instant);
      last = f;
      show([["round", `${q} of ${a.rounds}`], ["distance", part === "two" || (q && !end) ? d : "\u2013"], [small ? "functions" : "different functions so far", `${a.kinds[part === "two" ? q - 1 : q]} of ${ALL}`]]);
      ui.setCaption(words(f));
    }
    function words({ a, q, part }) {
      if (!a.n) return "The text is empty.";
      const sel = chosen({ a, q, part });
      const d = 2 ** (q - 1), f = a.rows[q][sel], TO = ["outside", "inside", "the state after a backslash"], text1 = (i, j) => quoted(text.slice(i, j + 1)), point = over != null;
      if (part === "end") {
        if (point) return `After the text ${text1(0, sel)}, ${["we're outside of a string", "we're inside of a string", "the last character is a backslash in a string"][a.states[sel]]}.`;
        return `Since we begin outside of a string, only this line is left. It leads to the state after the character. ${a.states.some(Boolean) ? `The string lights up${a.escaped != null ? ", **including its escaped quote**" : ""}.` : "Here, no character is in a string."}`;
      }
      if (part === "two") {
        if (sel < d) return `There's no lane ${sel} \u2212 ${d}, and lane ${sel} keeps its function, which already stands for the whole text up to there.`;
        if (point) return `Lane ${sel} puts the function of lane ${sel - d} in front of its own. First comes ${text1(low(sel - d, q - 1), sel - d)}, followed by ${text1(low(sel, q - 1), sel)}.`;
        return q === 1 ? "Every lane puts the function of the lane before it in front of its own. Since we don't know the state yet, we follow the lines from **all three states**." : `With the distance ${d}, lane ${sel} puts the function of lane ${sel - d} in front of its own.`;
      }
      if (!q) return point ? `The character ${quoted(text[sel])} leads from outside to ${TO[f[0]]}, from inside to ${TO[f[1]]}, and after a backslash to ${TO[f[2]]}.` : `Every character is a function, which tells us for all three states where we go from there. The large box shows the function of lane ${sel}.`;
      const count = sel - low(sel, q) + 1, whole = low(sel, q) === 0;
      if (point) return `The function of lane ${sel} now stands for the text ${text1(low(sel, q), sel)}${whole ? ", which is everything up to there" : ""}.`;
      return q === 1 ? "The state in the middle is no longer needed. The two functions become **a single one**, which does the same as both characters together." : `The two functions become one again. The function of lane ${sel} now stands for ${count} characters${whole ? ", which is **everything up to there**" : ""}.`;
    }
    player = film(fig, scenes(), 1900, draw, words);
    tools(ui).text("Text", { value: text, max: MAX, width: 13, clean: (s) => plain(s).slice(0, MAX) }, (s) => { text = s; over = null; swap(player, scenes()); });
    board.pick((k) => point(k));
    board.hover((k, moved) => { if (moved !== false) point(k); });
    function point(k) { const m = /^h(\d+)$/.exec(k); if (!m) return; over = +m[1]; player.touched = true; player.pause(); draw(last, true); }
    board.svg.addEventListener("pointerleave", () => { if (over != null) { over = null; draw(last, true); } });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });
})();
