/* Interactive figures for Part VII: Bare-Metal Silicon (Weeks 50–57).
   16 interactive visualizations (2 per chapter) built on window.TiraViz / V.kit:
     W50: dsb-align, cmov-crossover      W51: blis-loops, tmac-lut
     W52: hft-tail, cldemote-ring        W53: port-stitch, jit-pipeline
     W54: marlin-lop3, fa4-exp2          W55: xor-swizzle, moe-grouped
     W56: b300-tmem, warp-spec           W57: fa4-pipeline, mpk-megakernel */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, reduced } = V;
  const { Board, tools, facts, chart, curve, bracket, film, swap, replay, plural, comma, fixed, num, nb, range } = V.kit;

  const frame = (...a) => {
    const ui = V.frame(...a), say = ui.setCaption;
    ui.setCaption = (s) => say(String(s || "").replace(/(\d) (?=[µm]?s\b|%|B\b|KB\b|MB\b|GB\b|bytes?\b|cycles?\b|µops?\b|ways?\b|banks?\b|regs?\b)/g, "$1\u00a0"));
    return ui;
  };
  const narrow = (fig) => fig.clientWidth > 0 && fig.clientWidth < 560;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`;
  const hex = (n, w = 2) => (n >>> 0).toString(16).toUpperCase().padStart(w, "0");
  const bin = (n, w = 4) => (n >>> 0).toString(2).padStart(w, "0");
  const f32Bits = (v) => { const f = new Float32Array([v]); return new Uint32Array(f.buffer)[0]; };

  /* ============================================================== WEEK 50 */

  /* ------------------------------------------------------------ dsb-align */
  /* DSB (µop cache) 32-byte fetch-window alignment visualiser. A 28-byte hot
     loop slides from offset +0 to +31 across two 32B fetch windows, exposing
     32B boundary splits, broken cmp+jb macro-fusion, JCC erratum MITE fallback,
     and DSB way thrashing. */
  register("dsb-align", (fig) => {
    const INS = [
      { m: "vmovups ymm0,[rdi+rax*4]", short: "vmovups", b: 5, c: "is-c5" },
      { m: "vmulps ymm1,ymm0,[rsi+rax*4]", short: "vmulps", b: 5, c: "is-c1" },
      { m: "vaddps ymm2,ymm2,ymm1", short: "vaddps", b: 4, c: "is-c2" },
      { m: "vfmadd231ps ymm3,ymm0,ymm4", short: "vfmadd", b: 5, c: "is-c3" },
      { m: "add rax, 8", short: "add", b: 4, c: "is-c0" },
      { m: "cmp rax, rcx", short: "cmp", b: 3, c: "is-cur", fuse: "cmp" },
      { m: "jb .loop", short: "jb", b: 2, c: "is-cur", fuse: "jcc" },
    ];
    const TOTAL_B = INS.reduce((s, q) => s + q.b, 0); // 28 B
    let off = 0, pressure = false;
    const ui = frame(fig, { title: "DSB 32-byte fetch-window alignment" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 534 : 386;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function analyse(offset) {
      let pos = offset;
      const placed = INS.map((ins, idx) => {
        const s0 = pos, s1 = pos + ins.b;
        pos = s1;
        const w0 = Math.floor(s0 / 32), w1 = Math.floor((s1 - 1) / 32);
        return { ...ins, idx, s0, s1, w0, w1, split: w0 !== w1 };
      });
      const cmp = placed[5], jb = placed[6];
      const unfused = cmp.w0 !== jb.w0 || cmp.split || jb.split;
      const jccBoundary = jb.s1 === 32 || jb.s1 === 64 || jb.split;
      const uopsWin = [0, 0];
      placed.forEach((p) => {
        if (p.idx === 6 && !unfused) return; // macro-fused into cmp's µop
        const endWin = Math.floor((p.s1 - 1) / 32);
        uopsWin[endWin] += 1;
      });
      const windows = (uopsWin[0] > 0 ? 1 : 0) + (uopsWin[1] > 0 ? 1 : 0);
      const splits = placed.filter((p) => p.split);
      // Each DSB way holds up to 6 µops for a 32B region (3 ways per set).
      // Under set pressure (neighbouring hot blocks sharing the set), needing
      // 2 windows or a split forces way eviction and DSB->MITE thrashing.
      const baseWays = [uopsWin[0] ? 1 : 0, uopsWin[1] ? 1 : 0];
      const extraWay = splits.length > 0 ? 1 : 0;
      const thrash = pressure && (windows > 1 || extraWay > 0);
      const mite = jccBoundary || thrash;
      let rate = 7.4;
      if (mite) rate = jccBoundary && jb.split ? 4.1 : thrash ? 4.4 : 4.3;
      else if (unfused) rate = 5.1;
      else if (splits.length) rate = 5.5;
      else if (windows > 1) rate = 6.1;
      const totalUops = unfused ? 7 : 6;
      return { placed, cmp, jb, unfused, jccBoundary, uopsWin, windows, splits, baseWays, extraWay, thrash, mite, rate, totalUops };
    }

    function draw(instant) {
      const a = analyse(off), L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.32, ease: "io" };

      if (!small) {
        // Desktop: 64 bytes across one horizontal ruler split cleanly at byte 32.
        const X0 = 42, BW = 12.1, RY = 72, RH = 44;
        const bx = (b) => X0 + b * BW;
        L.push(
          { k: "w0bg", t: "area", x: bx(0) - 2, y: RY - RH / 2 - 18, w: 32 * BW + 1, h: RH + 36, r: 7, c: a.mite && a.uopsWin[0] ? "is-bad" : "is-c5" },
          { k: "w1bg", t: "area", x: bx(32) + 1, y: RY - RH / 2 - 18, w: 32 * BW + 2, h: RH + 36, r: 7, c: a.uopsWin[1] ? (a.mite ? "is-bad" : "is-c0") : "is-soft", o: a.uopsWin[1] ? 1 : 0.45 },
          { k: "cut", t: "line", x: bx(32), y: RY - RH / 2 - 26, x2: bx(32), y2: RY + RH / 2 + 26, c: a.splits.length || a.unfused || a.jccBoundary ? "is-bad is-bold is-dash" : "is-strong is-dash" }
        );
        text("w0t", bx(16), RY - RH / 2 - 28, "32-byte fetch window 0 (bytes 0–31)", { f: 12, c: "is-strong" });
        text("w1t", bx(48), RY - RH / 2 - 28, "32-byte fetch window 1 (bytes 32–63)", { f: 12, c: a.uopsWin[1] ? "is-strong" : "" });
        text("cutt", bx(32), RY + RH / 2 + 34, "32B boundary (byte 32)", { f: 11, c: a.splits.length || a.unfused || a.jccBoundary ? "is-bad is-strong" : "is-tick" });
        for (let b = 0; b <= 64; b += 8) text(`bt${b}`, bx(b), RY + RH / 2 + 12, `+${b}`, { f: 10.5, c: "is-tick" });
        // Clickable byte slots (0..31) to set alignment directly.
        for (let b = 0; b < 32; b++) {
          L.push({ k: `pick${b}`, t: "area", x: bx(b), y: RY - RH / 2 - 14, w: BW, h: 12, r: 2, c: b === off ? "is-cur bd-solid is-pick" : "is-soft is-pick", o: b === off ? 0.9 : 0.35, say: `Align loop to offset +${b} bytes` });
        }
        // Instructions on ruler.
        a.placed.forEach((p) => {
          const x = bx(p.s0), w = p.b * BW - 2;
          const bad = p.split || (p.idx === 6 && a.jccBoundary);
          const cls = bad ? "is-bad is-f" : `${p.c} is-f`;
          L.push({ k: `ins${p.idx}`, t: "cell", x: x + w / 2 + 1, y: RY, w, h: RH - 6, r: 5, s: p.b >= 4 ? p.short : p.short, f: p.b <= 2 ? 9.5 : 11, c: `${cls} is-mono`, sub: `${p.b}B`, g: bad ? 0.25 : 0.08, ...move });
        });
        // Macro-fusion indicator between cmp and jb.
        const fx1 = bx(a.cmp.s0 + a.cmp.b / 2), fx2 = bx(a.jb.s0 + a.jb.b / 2);
        L.push({ k: "fuse", t: "line", x: fx1, y: RY - RH / 2 + 2, x2: fx2, y2: RY - RH / 2 + 2, q: [(fx1 + fx2) / 2, RY - RH / 2 - 15], c: a.unfused ? "is-bad is-dash" : "is-ok is-bold", ...move });
        text("fuset", (fx1 + fx2) / 2, RY - RH / 2 - 12, a.unfused ? "unfused (+1 µop)" : "macro-fused", { f: 10.5, c: a.unfused ? "is-bad is-strong" : "is-ok", ...move });

        // Lower left: DSB µop cache ways (2 windows × 3 ways × 6 µop slots).
        const DX = 44, DY = 186;
        text("dh", DX, DY - 18, "DSB (µop cache) — 3 ways × 6 µops per 32B window", { a: "start", f: 12.5, c: "is-strong" });
        for (let win = 0; win < 2; win++) {
          const wy = DY + win * 78, count = a.uopsWin[win], evicted = a.mite && count > 0;
          L.push({ k: `dw${win}`, t: "area", x: DX, y: wy, w: 396, h: 66, r: 7, c: evicted ? "is-bad" : count ? (win ? "is-c0" : "is-c5") : "is-soft", o: count ? 1 : 0.45 });
          text(`dwt${win}`, DX + 10, wy + 13, `Set W${win}: ${evicted ? "EVICTED → MITE" : `${count} µops`}`, { a: "start", f: 11.5, c: evicted ? "is-bad is-strong" : "is-strong" });
          for (let way = 0; way < 3; way++) {
            const yw = wy + 29 + way * 14;
            text(`dwy${win}-${way}`, DX + 10, yw, `way ${way}`, { a: "start", f: 9.5, c: "is-tick" });
            const busyNeighbor = pressure && way >= 1 && !(win === 0 && way === 1 && !a.thrash);
            const activeLoop = !evicted && ((way === 0 && count > 0) || (way === 1 && a.extraWay && win === 1 && count > 0));
            for (let slot = 0; slot < 6; slot++) {
              const sx = DX + 66 + slot * 52;
              let c = "is-slot", s = "";
              if (evicted && way === 0 && slot < count) { c = "is-bad is-ghost"; s = "×"; }
              else if (activeLoop && way === 0 && slot < count) { c = `${win ? "is-c0" : "is-c5"} is-f`; s = `µ${slot}`; }
              else if (busyNeighbor && slot < 5) { c = "is-c7"; s = "other"; }
              L.push({ k: `ds${win}-${way}-${slot}`, t: "cell", x: sx + 22, y: yw, w: 46, h: 11, r: 2.5, s, f: 8.5, c: `${c} is-mono` });
            }
          }
        }

        // Lower right: Decode pipeline & throughput comparison (DSB vs MITE).
        const PX = 476, PY = 186, PW = 344;
        text("ph", PX, PY - 18, "Frontend decode throughput (µops / cycle)", { a: "start", f: 12.5, c: "is-strong" });
        L.push({ k: "pbox", t: "area", x: PX, y: PY, w: PW, h: 144, r: 8, c: a.mite ? "is-bad" : "is-ok" });
        const bars = [
          { k: "bd", name: "DSB ideal (6–8 µops/cyc)", v: 7.4, c: "is-ok", y: PY + 28 },
          { k: "bc", name: a.mite ? "Active: MITE fallback" : "Active: DSB stream", v: a.rate, c: a.mite ? "is-bad" : a.rate < 6.5 ? "is-c0" : "is-cur", y: PY + 68 },
          { k: "bm", name: "Legacy MITE ceiling", v: 4.5, c: "is-c7", y: PY + 108 },
        ];
        bars.forEach((b) => {
          text(`${b.k}l`, PX + 14, b.y - 11, b.name, { a: "start", f: 11.5, c: b.k === "bc" ? "is-strong" : "" });
          L.push(
            { k: `${b.k}t`, t: "area", x: PX + 14, y: b.y, w: PW - 84, h: 16, r: 4, c: "is-soft" },
            { k: `${b.k}v`, t: "area", x: PX + 14, y: b.y, w: Math.max(4, ((PW - 84) * b.v) / 8), h: 16, r: 4, c: `${b.c} bd-solid`, ...move }
          );
          text(`${b.k}n`, PX + PW - 14, b.y + 8, `${fixed(b.v, 1)}/cyc`, { a: "end", f: 12, c: `is-num ${b.k === "bc" && a.mite ? "is-bad" : ""}` });
        });
      } else {
        // Narrow layout: two stacked 32B windows + compact DSB & throughput panel.
        const X0 = 18, BW = 12.2;
        for (let win = 0; win < 2; win++) {
          const wy = 46 + win * 78;
          text(`nw${win}t`, X0, wy - 24, `Window ${win} (bytes ${win * 32}–${win * 32 + 31})`, { a: "start", f: 11.5, c: "is-strong" });
          L.push({ k: `nw${win}`, t: "area", x: X0 - 2, y: wy - 14, w: 32 * BW + 4, h: 36, r: 6, c: a.mite && a.uopsWin[win] ? "is-bad" : win ? "is-c0" : "is-c5", o: a.uopsWin[win] ? 1 : 0.4 });
        }
        a.placed.forEach((p) => {
          const segs = p.split ? [[p.s0, 32, 0], [32, p.s1, 1]] : [[p.s0, p.s1, p.w0]];
          segs.forEach(([a0, a1, win], si) => {
            const w = (a1 - a0) * BW - 2, x = X0 + (a0 - win * 32) * BW + w / 2 + 1, y = 46 + win * 78 + 4;
            const bad = p.split || (p.idx === 6 && a.jccBoundary);
            L.push({ k: `ni${p.idx}-${si}`, t: "cell", x, y, w, h: 28, r: 4, s: a1 - a0 >= 3 ? p.short : "", f: 9.5, c: `${bad ? "is-bad" : p.c} is-f is-mono`, ...move });
          });
        });
        // DSB ways + throughput bar stacked below.
        const DY = 194;
        text("ndh", 18, DY, "DSB ways per 32B window", { a: "start", f: 12, c: "is-strong" });
        for (let win = 0; win < 2; win++) {
          const wy = DY + 16 + win * 56, count = a.uopsWin[win], ev = a.mite && count > 0;
          L.push({ k: `ndw${win}`, t: "area", x: 18, y: wy, w: 394, h: 46, r: 6, c: ev ? "is-bad" : count ? (win ? "is-c0" : "is-c5") : "is-soft", o: count ? 1 : 0.45 });
          text(`ndwt${win}`, 26, wy + 12, `W${win}: ${ev ? "MITE fallback" : `${count} µops`}`, { a: "start", f: 11, c: ev ? "is-bad is-strong" : "is-strong" });
          for (let s = 0; s < 6; s++) {
            const c = ev && s < count ? "is-bad is-ghost" : !ev && s < count ? `${win ? "is-c0" : "is-c5"} is-f` : "is-slot";
            L.push({ k: `nds${win}-${s}`, t: "cell", x: 52 + s * 60, y: wy + 31, w: 52, h: 14, r: 3, s: s < count ? (ev ? "×" : `µ${s}`) : "", f: 9.5, c: `${c} is-mono` });
          }
        }
        const PY = 336;
        text("nph", 18, PY, "Decode throughput (µops / cycle)", { a: "start", f: 12, c: "is-strong" });
        L.push({ k: "npb", t: "area", x: 18, y: PY + 14, w: 394, h: 150, r: 7, c: a.mite ? "is-bad" : "is-ok" });
        [["DSB peak", 7.4, "is-ok", 40], [a.mite ? "Active (MITE)" : "Active (DSB)", a.rate, a.mite ? "is-bad" : "is-cur", 84], ["MITE ceiling", 4.5, "is-c7", 128]].forEach(([lbl, val, cls, dy], i) => {
          const y = PY + 14 + dy;
          text(`nbl${i}`, 28, y - 12, lbl, { a: "start", f: 11.5, c: i === 1 ? "is-strong" : "" });
          L.push({ k: `nbt${i}`, t: "area", x: 28, y, w: 300, h: 14, r: 4, c: "is-soft" }, { k: `nbv${i}`, t: "area", x: 28, y, w: Math.max(4, (300 * val) / 8), h: 14, r: 4, c: `${cls} bd-solid`, ...move });
          text(`nbn${i}`, 400, y + 7, `${fixed(val, 1)}`, { a: "end", f: 12, c: "is-num" });
        });
      }

      board.draw(L, instant);
      const pathStr = a.mite ? "MITE fallback" : "DSB (µop cache)";
      show([
        ["offset", `+${off} B`],
        ["windows", `${a.windows} × 32B`],
        ["path", pathStr, a.mite ? "is-bad" : "is-ok"],
        ["throughput", `${fixed(a.rate, 1)} µops/cyc`, a.mite ? "is-bad" : a.rate >= 7 ? "is-ok" : ""],
      ]);
      const cap = a.jccBoundary
        ? `At **+${off} B**, \`jb .loop\` ${a.jb.split ? "crosses" : "ends on"} byte 32. The **JCC boundary** evicts the loop from the DSB into the legacy **MITE** decoder (~${fixed(a.rate, 1)} µops/cycle).`
        : a.thrash
          ? `At **+${off} B** under set pressure, spanning two 32B windows thrashes DSB ways and falls back to **MITE** (~${fixed(a.rate, 1)} µops/cycle). Aligning with \`.p2align 5\` restores 1-window DSB streaming.`
          : a.unfused
            ? `At **+${off} B**, the 32B boundary slices between \`cmp\` and \`jb\`, breaking **macro-fusion** (${a.totalUops} µops across 2 windows) and trimming decode rate to **${fixed(a.rate, 1)} µops/cycle**.`
            : a.splits.length
              ? `At **+${off} B**, \`${a.splits[0].short}\` straddles the 32B boundary and the loop occupies **2 DSB windows** (${fixed(a.rate, 1)} µops/cycle).`
              : `At **+${off} B** (\`.p2align 5\`), all ${TOTAL_B} bytes fit inside a single 32-byte fetch window with \`cmp+jb\` macro-fused: **1 DSB way**, **${fixed(a.rate, 1)} µops/cycle**.`;
      ui.setCaption(cap);
    }

    const T = tools(ui);
    const sl = T.slider("Offset", { min: 0, max: 31, value: off, format: (v) => `+${v} B` }, (v) => { off = v; draw(false); });
    const setOff = (v) => { off = v; sl.set(v); draw(false); };
    T.button("+0 (.p2align 5)", () => setOff(0));
    T.button("+4 (JCC@32)", () => setOff(4));
    T.button("+6 (unfused)", () => setOff(6));
    T.button("+16 (split)", () => setOff(16));
    T.toggle("DSB set", [[false, "Isolated"], [true, "Contended"]], false, (v) => { pressure = v; draw(false); });
    board.pick((k) => { if (k.startsWith("pick")) setOff(+k.slice(4)); });
    draw(true);
  });

  /* ------------------------------------------------------- cmov-crossover */
  /* Branch misprediction cliff vs flat cmov dependency chain, highlighting
     where GCC 16's static cost model chooses the wrong instruction. */
  register("cmov-crossover", (fig) => {
    let p = 0.50, gccMode = "jcc"; // "jcc" = GCC branches everywhere; "cmov" = GCC emits cmov everywhere
    const ui = frame(fig, { title: "Branch misprediction cliff vs. flat cmov chain" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 496 : 384;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    const CMOV_LAT = 4.8; // flat loop-carried cmp + alu + cmov critical path
    const branchLat = (prob) => {
      const q = 4 * prob * (1 - prob); // 0 at tails, 1 at p=0.5
      return 1.4 + 16.0 * Math.pow(q, 1.35); // 1.4 cyc predicted -> 17.4 cyc cliff at p=0.5
    };
    const mispredRate = (prob) => Math.min(prob, 1 - prob);
    // Exact crossover p where branchLat(p) == CMOV_LAT (~0.111 and ~0.889)
    const Q_CROSS = Math.pow((CMOV_LAT - 1.4) / 16.0, 1 / 1.35);
    const P_LO = 0.5 * (1 - Math.sqrt(1 - Q_CROSS)), P_HI = 1 - P_LO;

    const BOX = small ? { x: 46, y: 42, w: 360, h: 224 } : { x: 58, y: 46, w: 510, h: 266 };

    function draw(instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const A = chart({ ...BOX, xs: [0, 1], ys: [0, 20], xt: [0, 0.25, 0.5, 0.75, 1], yt: [0, 5, 10, 15, 20], xf: (v) => fixed(v, 2), yf: String, xname: "branch-taken probability p", yname: "cycles / element" });

      // Shaded regime zones & GCC 16 error highlight.
      const xLo = A.X(P_LO), xHi = A.X(P_HI);
      L.push(
        { k: "z-l", t: "area", x: BOX.x, y: BOX.y, w: xLo - BOX.x, h: BOX.h, r: 0, c: gccMode === "cmov" ? "is-bad is-soft" : "is-c5 is-soft", o: gccMode === "cmov" ? 0.8 : 0.45 },
        { k: "z-m", t: "area", x: xLo, y: BOX.y, w: xHi - xLo, h: BOX.h, r: 0, c: gccMode === "jcc" ? "is-bad is-soft" : "is-c2 is-soft", o: gccMode === "jcc" ? 0.8 : 0.45 },
        { k: "z-r", t: "area", x: xHi, y: BOX.y, w: BOX.x + BOX.w - xHi, h: BOX.h, r: 0, c: gccMode === "cmov" ? "is-bad is-soft" : "is-c5 is-soft", o: gccMode === "cmov" ? 0.8 : 0.45 },
        { k: "c-lo", t: "line", x: xLo, y: BOX.y, x2: xLo, y2: BOX.y + BOX.h, c: "is-dash", o: 0.65 },
        { k: "c-hi", t: "line", x: xHi, y: BOX.y, x2: xHi, y2: BOX.y + BOX.h, c: "is-dash", o: 0.65 }
      );
      L.push(...A.shapes);
      // Zone labels.
      text("zl-t", (BOX.x + xLo) / 2, BOX.y + 14, "jcc", { f: 10.5, c: gccMode === "cmov" ? "is-bad is-strong" : "is-c5" });
      text("zm-t", A.X(0.5), BOX.y + 14, gccMode === "jcc" ? "GCC 16 wrong (emits jcc; cmov wins)" : "cmov wins (branch cliff)", { f: small ? 10.5 : 11.5, c: gccMode === "jcc" ? "is-bad is-strong" : "is-c2 is-strong" });
      text("zr-t", (xHi + BOX.x + BOX.w) / 2, BOX.y + 14, "jcc", { f: 10.5, c: gccMode === "cmov" ? "is-bad is-strong" : "is-c5" });
      if (gccMode === "cmov") text("zerr-t", A.X(0.5), BOX.y + 30, "GCC 16 emits cmov at tails — misses 3× branch win!", { f: small ? 10 : 11, c: "is-bad" });

      // Curves: predicted branch & flat cmov.
      const N = 64, brPts = range(N + 1, (i) => { const u = i / N; return [A.X(u), A.Y(branchLat(u))]; });
      L.push(
        ...curve("br", brPts, "is-c0 is-bold", { g: 0.15 }),
        { k: "cm-line", t: "line", x: A.X(0), y: A.Y(CMOV_LAT), x2: A.X(1), y2: A.Y(CMOV_LAT), c: "is-c2 is-bold", g: 0.15 },
        { k: "flush-ref", t: "line", x: A.X(0), y: A.Y(17), x2: A.X(1), y2: A.Y(17), c: "is-hair is-dash is-bad", o: 0.6 }
      );
      text("fl-t", A.X(0.99), A.Y(17) - 9, "15–18 cyc mispredict cliff", { a: "end", f: 10.5, c: "is-bad" });
      text("br-lbl", A.X(0.32), A.Y(branchLat(0.32)) - 14, "branch (jcc)", { a: "end", f: 11.5, c: "is-c0 is-strong" });
      text("cm-lbl", A.X(0.98), A.Y(CMOV_LAT) - 10, "cmov (flat 4.8 cyc)", { a: "end", f: 11.5, c: "is-c2 is-strong" });

      // Interactive cursor at current p.
      const bl = branchLat(p), cx = A.X(p), by = A.Y(bl), cy = A.Y(CMOV_LAT);
      const optIsCmov = CMOV_LAT < bl;
      const gccWrong = (gccMode === "jcc" && optIsCmov) || (gccMode === "cmov" && !optIsCmov);
      L.push(
        { k: "cur-l", t: "line", x: cx, y: BOX.y, x2: cx, y2: BOX.y + BOX.h, c: "is-cur", w: 1.6 },
        { k: "dot-br", t: "dot", x: cx, y: by, r: 6.5, c: "is-c0 is-f", g: 0.35, z: 0.5 },
        { k: "dot-cm", t: "dot", x: cx, y: cy, r: 6.5, c: "is-c2 is-f", g: 0.35, z: 0.5 },
        { k: "grab", t: "area", x: cx - 18, y: BOX.y, w: 36, h: BOX.h, r: 4, c: "is-soft is-grab is-across", o: 0.01, grip: [cx, by], say: `Probability p = ${fixed(p, 2)}, branch ${fixed(bl, 1)} cycles, cmov ${fixed(CMOV_LAT, 1)} cycles` }
      );

      // Right/bottom side panel: critical-path & GCC 16 verdict card.
      const PX = small ? 18 : 600, PY = small ? 314 : 46, PW = small ? 394 : 244, PH = small ? 168 : 266;
      L.push({ k: "panel", t: "area", x: PX, y: PY, w: PW, h: PH, r: 8, c: gccWrong ? "is-bad" : "is-ok" });
      text("pt", PX + 14, PY + 18, `At p = ${fixed(p, 2)} (mispredict ${Math.round(100 * mispredRate(p))}%)`, { a: "start", f: 12, c: "is-strong" });

      // Two mini bars comparing branch vs cmov + GCC marker.
      const barW = PW - 28;
      const drawBar = (id, y, label, val, col, picked) => {
        text(`${id}l`, PX + 14, y, `${label}${picked ? "  ← GCC 16" : ""}`, { a: "start", f: 11.5, c: picked && gccWrong ? "is-bad is-strong" : "is-strong" });
        L.push(
          { k: `${id}t`, t: "area", x: PX + 14, y: y + 10, w: barW - 56, h: 15, r: 4, c: "is-soft" },
          { k: `${id}v`, t: "area", x: PX + 14, y: y + 10, w: Math.max(4, ((barW - 56) * val) / 20), h: 15, r: 4, c: `${col} bd-solid`, time: 0.25 }
        );
        text(`${id}n`, PX + PW - 14, y + 18, `${fixed(val, 1)} c`, { a: "end", f: 12, c: "is-num" });
      };
      drawBar("pb", PY + 44, "Branch (jcc)", bl, "is-c0", gccMode === "jcc");
      drawBar("pc", PY + 90, "Branchless cmov", CMOV_LAT, "is-c2", gccMode === "cmov");

      const diff = Math.abs(bl - CMOV_LAT);
      const verdictY = PY + (small ? 142 : 158);
      L.push({ k: "verd", t: "cell", x: PX + PW / 2, y: verdictY, w: PW - 28, h: 30, r: 6, s: gccWrong ? `GCC 16 loses +${fixed(diff, 1)} cyc/elem` : `GCC 16 matches optimal`, f: 12, c: `${gccWrong ? "is-bad" : "is-ok"} is-f` });
      if (!small) {
        text("hint1", PX + 14, PY + 204, "Crossover thresholds:", { a: "start", f: 11.5, c: "is-strong" });
        text("hint2", PX + 14, PY + 224, `p < ${fixed(P_LO, 2)} or p > ${fixed(P_HI, 2)} → branch wins`, { a: "start", f: 11, c: "is-c5" });
        text("hint3", PX + 14, PY + 243, `${fixed(P_LO, 2)} < p < ${fixed(P_HI, 2)} → cmov wins`, { a: "start", f: 11, c: "is-c2" });
      }

      board.draw(L, instant);
      show([
        ["p", fixed(p, 2)],
        ["branch", `${fixed(bl, 1)} cyc`],
        ["cmov", `${fixed(CMOV_LAT, 1)} cyc`],
        ["GCC 16", gccWrong ? `wrong (+${fixed(diff, 1)} cyc)` : "optimal", gccWrong ? "is-bad" : "is-ok"],
      ]);
      ui.setCaption(gccWrong
        ? (gccMode === "jcc"
          ? `At **p = ${fixed(p, 2)}**, TAGE mispredictions push the branch to **${fixed(bl, 1)} cycles**. GCC 16 emitted \`jcc\` statically, losing **${fixed(diff, 1)} cycles** per element versus \`cmov\`.`
          : `At **p = ${fixed(p, 2)}**, the branch is almost perfectly predicted (**${fixed(bl, 1)} cycles**), breaking the loop-carried dependency. GCC 16 emitted \`cmov\` statically and pays **${fixed(CMOV_LAT, 1)} cycles** anyway.`)
        : `At **p = ${fixed(p, 2)}**, **${optIsCmov ? "cmov" : "predicted branch"}** wins (${fixed(Math.min(bl, CMOV_LAT), 1)} vs. ${fixed(Math.max(bl, CMOV_LAT), 1)} cycles), and GCC 16's static heuristic happens to agree.`);
    }

    const T = tools(ui);
    const sl = T.slider("Probability p", { min: 0, max: 1, step: 0.01, value: p, format: (v) => fixed(v, 2) }, (v) => { p = v; draw(false); });
    const setP = (v) => { p = clamp(Math.round(v * 100) / 100, 0, 1); sl.set(p); draw(false); };
    T.toggle("GCC 16 static choice", [["jcc", "Emits jcc (heavy)"], ["cmov", "Emits cmov (simple)"]], gccMode, (v) => { gccMode = v; draw(false); });
    T.button("p = 0.01", () => setP(0.01));
    T.button("p = 0.11", () => setP(0.11));
    T.button("p = 0.50", () => setP(0.50));
    board.drag((k, x, y, phase) => {
      if (phase === "end") return;
      setP((x - BOX.x) / BOX.w);
    });
    draw(true);
  });

  /* ============================================================== WEEK 51 */

  /* ----------------------------------------------------------- blis-loops */
  /* BLIS 5-loop cache blocking (L3 NC -> L2 KC -> L1 MC -> registers) and
     zero-spill AVX2 (6×16, 16/16 ymm) vs AVX-512 (14×32, 30/32 zmm + {1to16})
     register-tile visualiser. */
  register("blis-loops", (fig) => {
    const ISA = {
      avx2: {
        name: "AVX2 (6×16)", mr: 6, nr: 16, regs: 16, regPre: "ymm",
        acc: 12, bReg: 2, aReg: 2, used: 16, bcast: "2 A regs (vbroadcastss)",
        mc: 96, kc: 256, nc: 4096, reuse: (2 * 6 * 16) / (6 + 16),
        inst: "vfmadd231ps ymm0, ymm12, ymm14",
      },
      avx512: {
        name: "AVX-512 (14×32)", mr: 14, nr: 32, regs: 32, regPre: "zmm",
        acc: 28, bReg: 2, aReg: 1, used: 30, bcast: "1 {1to16} embedded bcast",
        mc: 224, kc: 512, nc: 4096, reuse: (2 * 14 * 32) / (14 + 32),
        inst: "vfmadd231ps zmm0, zmm28, [rdi]{1to16}",
      },
    };
    const LEVELS = [
      { id: 0, title: "Loop 5 (jc by NC) — L3 Cache", short: "L3 (NC)", c: "is-c5", cap: "Loop 5 partitions B into column panels of width **N_C** so packed B̃ panels stay resident in **L3** across all rows of A." },
      { id: 1, title: "Loop 4 (pc by KC) — Pack B̃ into L3", short: "L2 (KC)", c: "is-c0", cap: "Loop 4 slices the reduction axis by **K_C** and packs B into contiguous **K_C × N_R** micro-panels, eliminating TLB misses and associativity conflicts." },
      { id: 2, title: "Loop 3 (ic by MC) — Pack Ã into L2", short: "L1 (MC)", c: "is-c1", cap: "Loop 3 packs an **M_C × K_C** block of A into **L2** cache as contiguous **M_R × K_C** strips, reused against every micro-panel of B̃." },
      { id: 3, title: "Loops 2 & 1 (jr, ir) — L1d Micro-Panels", short: "Micro-panel", c: "is-c3", cap: "The macrokernel streams an **M_R × K_C** strip of Ã from L2 while a **K_C × N_R** micro-panel of B̃ stays hot in **L1d**." },
      { id: 4, title: "Microkernel (k-loop, 4× unrolled) — Registers", short: "Registers", c: "is-c2", paper: true, cap: "Inside the k-loop, **all C accumulators stay pinned in vector registers** with **0 spills**, turning every loaded vector into dozens of FMAs." },
    ];
    let isa = "avx2", player = null;
    const ui = frame(fig, { title: "BLIS 5-loop blocking and zero-spill register tile" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 568 : 408;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function draw(f, instant) {
      const cfg = ISA[isa], lv = f.id, L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.4, ease: "io" };

      // Left / Top: BLIS 5-loop memory hierarchy ladder (clickable).
      const LX = small ? 16 : 20, LY = 34, LW = small ? 398 : 376;
      text("lh", LX, 14, "Memory hierarchy & 5-loop blocking (click any level)", { a: "start", f: 12, c: "is-strong" });
      const lDesc = [
        `L3 (N_C = ${cfg.nc}): B panel K_C×N_C`,
        `L2 (K_C = ${cfg.kc}): pack B̃ + slice K`,
        `L1 / L2 (M_C = ${cfg.mc}): pack Ã M_C×K_C`,
        `L1d hot: B̃ (${cfg.kc}×${cfg.nr}) + Ã (${cfg.mr}×${cfg.kc})`,
        `Regs (${cfg.mr}×${cfg.nr}): ${cfg.acc} acc + ${cfg.bReg} B + ${cfg.bcast}`,
      ];
      LEVELS.forEach((step, i) => {
        const y = LY + i * (small ? 40 : 48), h = small ? 33 : 40, on = i === lv, done = i < lv;
        L.push({ k: `lv${i}`, t: "cell", x: LX + LW / 2, y: y + h / 2, w: LW - i * (small ? 12 : 16), h, r: 7, s: lDesc[i], f: small ? 10.5 : 11.5, c: `${step.c} ${on ? "is-f" : done ? "" : "is-slot"} is-pick is-mono`, g: on ? 0.25 : 0, z: on ? 0.4 : 0, say: step.title, ...move });
      });

      // Mini A × B = C blocking diagram below ladder on desktop.
      if (!small) {
        const MY = 286, MX = 30;
        L.push(
          { k: "ma", t: "area", x: MX, y: MY, w: 96, h: 80, r: 4, c: "is-c5 is-line" },
          { k: "mb", t: "area", x: MX + 126, y: MY, w: 108, h: 80, r: 4, c: "is-c0 is-line" },
          { k: "mc", t: "area", x: MX + 264, y: MY, w: 108, h: 80, r: 4, c: "is-c2 is-line" }
        );
        text("mat", MX + 48, MY - 10, "A (M×K)", { f: 11, c: "is-c5 is-code" });
        text("mbt", MX + 180, MY - 10, "B (K×N)", { f: 11, c: "is-c0 is-code" });
        text("mct", MX + 318, MY - 10, "C (M×N)", { f: 11, c: "is-c2 is-code" });
        text("mtimes", MX + 111, MY + 40, "×", { f: 16, c: "is-strong" });
        text("meq", MX + 249, MY + 40, "=", { f: 16, c: "is-strong" });
        // Active slice highlights driven by level.
        const kcW = 28, ncW = 46, mcH = 34, mrH = 11, nrW = 14;
        if (lv >= 0) L.push({ k: "hb0", t: "area", x: MX + 128, y: MY + 2, w: ncW, h: 76, r: 3, c: "is-c0", o: lv === 0 ? 0.9 : 0.35, ...move });
        if (lv >= 1) L.push({ k: "hb1", t: "area", x: MX + 128, y: MY + 18, w: ncW, h: kcW, r: 3, c: "is-c0 bd-solid", o: lv === 1 ? 0.9 : 0.45, ...move });
        if (lv >= 2) L.push({ k: "ha2", t: "area", x: MX + 22, y: MY + 16, w: kcW, h: mcH, r: 3, c: "is-c5 bd-solid", o: lv === 2 ? 0.9 : 0.55, ...move });
        if (lv >= 3) {
          L.push({ k: "ha3", t: "area", x: MX + 22, y: MY + 24, w: kcW, h: mrH, r: 2, c: "is-cur bd-solid", ...move });
          L.push({ k: "hb3", t: "area", x: MX + 138, y: MY + 18, w: nrW, h: kcW, r: 2, c: "is-cur bd-solid", ...move });
        }
        if (lv >= 4) L.push({ k: "hc4", t: "area", x: MX + 276, y: MY + 24, w: nrW, h: mrH, r: 2, c: "is-c2 bd-solid", g: 0.3, ...move });
      }

      // Right / Bottom: Vector Register File (16 ymm or 32 zmm).
      const RX = small ? 16 : 426, RY = small ? 254 : 34, RW = small ? 398 : 416;
      text("rh", RX, RY - 16, `${cfg.name} register file — ${cfg.used}/${cfg.regs} ${cfg.regPre} pinned (0 spills)`, { a: "start", f: 12, c: "is-strong" });
      L.push({ k: "rbg", t: "area", x: RX, y: RY, w: RW, h: small ? 226 : 262, r: 8, c: lv === 4 ? "is-c2" : "is-soft" });

      const cols = cfg.regs === 16 ? 4 : 8, rows = cfg.regs / cols;
      const cw = (RW - 24) / cols, ch = (small ? 182 : 210) / rows;
      for (let r = 0; r < cfg.regs; r++) {
        const col = r % cols, row = Math.floor(r / cols);
        const cx = RX + 12 + (col + 0.5) * cw, cy = RY + 14 + (row + 0.5) * ch;
        let cls = "is-slot", role = "free";
        if (r < cfg.acc) { cls = "is-c2 is-f"; role = `C[${Math.floor(r / 2)},${r % 2}]`; }
        else if (r < cfg.acc + cfg.bReg) { cls = "is-c0 is-f"; role = `B[${r - cfg.acc}]`; }
        else if (isa === "avx2") { cls = "is-c5 is-f"; role = `A[${r - cfg.acc - cfg.bReg}]`; }
        else if (r === 30) { cls = "is-c5"; role = "{1to16}"; }
        const dim = lv < 4 && r < cfg.acc ? 0.55 : 1;
        L.push({
          k: `reg${r}`, t: "cell", x: cx, y: cy, w: cw - 4, h: ch - 5, r: 5,
          s: `${cfg.regPre}${r}`, sub: small && cfg.regs === 32 ? "" : role,
          f: cfg.regs === 32 ? (small ? 9 : 10) : 11.5, c: `${cls} is-mono`, o: dim, g: lv === 4 && r < cfg.acc ? 0.14 : 0, ...move,
        });
      }

      // Legend + inner FMA instruction banner.
      const LY2 = RY + (small ? 236 : 276);
      const leg = [
        ["is-c2", `${cfg.acc} C acc`],
        ["is-c0", `${cfg.bReg} B vec`],
        ["is-c5", isa === "avx2" ? "2 A bcast" : "{1to16} mem bcast"],
      ];
      leg.forEach(([c, s], i) => {
        const lx = RX + i * (small ? 130 : 136);
        L.push({ k: `lg${i}`, t: "cell", x: lx + 8, y: LY2, w: 14, h: 12, r: 3, c: `${c} is-f` });
        text(`lgt${i}`, lx + 20, LY2, s, { a: "start", f: 11 });
      });
      L.push({ k: "fma", t: "cell", x: RX + RW / 2, y: LY2 + 34, w: RW, h: 30, r: 6, s: cfg.inst, f: small ? 10.5 : 12, c: "is-cur is-mono" });

      board.draw(L, instant);
      show([
        ["tile", `${cfg.mr} × ${cfg.nr} FP32`],
        ["registers", `${cfg.used} / ${cfg.regs} ${cfg.regPre}`],
        ["spills", "0", "is-ok"],
        ["reuse", `${fixed(cfg.reuse, 1)} FLOP/load`],
      ]);
      ui.setCaption(LEVELS[lv].cap);
    }

    player = film(fig, LEVELS, 2200, draw, (f) => f.cap);
    const T = tools(ui);
    T.toggle("ISA", [["avx2", "AVX2 (6×16, 16 ymm)"], ["avx512", "AVX-512 (14×32, 32 zmm)"]], isa, (v) => {
      isa = v;
      draw(LEVELS[player.i], false);
    });
    board.pick((k) => { if (k.startsWith("lv")) { player.touched = true; player.pause(); player.go(+k.slice(2)); } });
    if (reduced.matches) player.go(LEVELS.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- tmac-lut */
  /* T-MAC 2-bit / 4-bit LUT GEMV (vpshufb): 4 activations build a 16-entry
     partial-sum table inside one xmm register; bit-sliced 2-bit weight nibbles
     index vpshufb in 1 cycle with zero multipliers. */
  register("tmac-lut", (fig) => {
    const PRESETS = [
      { name: "[3, −2, 5, 1]", a: [3, -2, 5, 1], w: [2, 1, 3, 2] },
      { name: "[4, 2, −3, 6]", a: [4, 2, -3, 6], w: [3, 2, 1, 3] },
      { name: "[5, 1, 4, −2]", a: [5, 1, 4, -2], w: [1, 3, 2, 1] },
    ];
    let a = [...PRESETS[0].a], w = [...PRESETS[0].w], player = null;
    const STEPS = [
      { st: 0, cap: "Four activations **(a0..a3)** are packed once per group. Before scanning any weights, we precompute all **16 partial sums** of their 4-bit subsets." },
      { st: 1, cap: "All 16 sums fit inside a single **128-bit `xmm` register** (duplicated across `ymm` lanes). Meanwhile, four 2-bit weights are **bit-sliced** into a low nibble and a high nibble." },
      { st: 2, cap: "One **`vpshufb`** instruction uses each 4-bit weight nibble to index the 16-entry LUT in **1 cycle** — computing four products with **zero hardware multipliers**." },
      { st: 3, paper: true, cap: "Shifting the high bit-plane by 1 and adding (**`s_lo + 2·s_hi`**) recovers the **exact 2-bit dot product**, replacing multiply-accumulate with table lookups and adds." },
    ];
    const ui = frame(fig, { title: "T-MAC multiplier-free LUT GEMV (vpshufb)" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 496 : 408;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function compute() {
      const lut = range(16, (idx) => ((idx & 1) ? a[0] : 0) + ((idx & 2) ? a[1] : 0) + ((idx & 4) ? a[2] : 0) + ((idx & 8) ? a[3] : 0));
      const lo = (w[0] & 1) | ((w[1] & 1) << 1) | ((w[2] & 1) << 2) | ((w[3] & 1) << 3);
      const hi = ((w[0] >> 1) & 1) | (((w[1] >> 1) & 1) << 1) | (((w[2] >> 1) & 1) << 2) | (((w[3] >> 1) & 1) << 3);
      const slo = lut[lo], shi = lut[hi], exact = slo + 2 * shi;
      return { lut, lo, hi, slo, shi, exact };
    }

    function draw(f, instant) {
      const { lut, lo, hi, slo, shi, exact } = compute(), st = f.st, L = [];
      const text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.38, ease: "io" };

      // Row 1: 4 clickable activations + 4 clickable 2-bit weights.
      const AX = small ? 18 : 26, AY = 42, AW = small ? 42 : 54;
      text("ah", AX, 14, "Activations (click to change)", { a: "start", f: 11.5, c: "is-strong" });
      for (let i = 0; i < 4; i++) {
        L.push({ k: `a${i}`, t: "cell", x: AX + i * (AW + 6) + AW / 2, y: AY, w: AW, h: 30, r: 6, s: num(a[i]), sub: `a${i}`, f: 13, c: "is-c5 is-f is-mono is-pick", say: `Activation a${i} = ${a[i]}, click to cycle` });
      }
      const WX = small ? 228 : 340;
      text("wh", WX, 14, "2-bit weights (click 0..3)", { a: "start", f: 11.5, c: "is-strong" });
      for (let i = 0; i < 4; i++) {
        L.push({ k: `w${i}`, t: "cell", x: WX + i * (AW + 6) + AW / 2, y: AY, w: AW, h: 30, r: 6, s: `${w[i]}`, sub: bin(w[i], 2), f: 13, c: `${st >= 1 ? "is-c0 is-f" : "is-c0"} is-mono is-pick`, say: `Weight w${i} = ${w[i]} (binary ${bin(w[i], 2)}), click to cycle` });
      }
      if (!small) {
        text("nh", 620, 14, "Bit-sliced nibbles", { a: "start", f: 11.5, c: "is-strong" });
        L.push(
          { k: "nlo", t: "cell", x: 676, y: AY, w: 100, h: 30, r: 6, s: `lo = ${lo}`, sub: bin(lo, 4), f: 12, c: `${st >= 1 ? "is-c1 is-f" : "is-slot"} is-mono`, ...move },
          { k: "nhi", t: "cell", x: 790, y: AY, w: 100, h: 30, r: 6, s: `hi = ${hi}`, sub: bin(hi, 4), f: 12, c: `${st >= 1 ? "is-c3 is-f" : "is-slot"} is-mono`, ...move }
        );
      }

      // Row 2: 16-entry LUT inside one xmm register.
      const LY = small ? 124 : 138, cols = small ? 8 : 16, cw = small ? 48 : 50, ch = small ? 34 : 40;
      const LX0 = (W - cols * cw) / 2;
      text("lh", LX0, LY - 22, "16-entry precomputed LUT in one xmm register (index = 4-bit subset mask)", { a: "start", f: small ? 11 : 12, c: "is-strong" });
      L.push({ k: "lbox", t: "area", x: LX0 - 6, y: LY - 8, w: cols * cw + 12, h: (small ? 2 : 1) * (ch + 18) + 12, r: 8, c: st >= 1 ? "is-c5" : "is-soft" });

      const lutPos = (idx) => {
        const col = idx % cols, row = Math.floor(idx / cols);
        return [LX0 + (col + 0.5) * cw, LY + row * (ch + 18) + ch / 2 + 2];
      };
      for (let idx = 0; idx < 16; idx++) {
        const [x, y] = lutPos(idx);
        const hitLo = st >= 2 && idx === lo, hitHi = st >= 2 && idx === hi;
        const c = hitLo && hitHi ? "is-ok is-f" : hitLo ? "is-c1 is-f" : hitHi ? "is-c3 is-f" : st >= 1 ? "" : "is-slot";
        L.push({ k: `l${idx}`, t: "cell", x, y, w: cw - 4, h: ch - 4, r: 5, s: num(lut[idx]), sub: small ? String(idx) : bin(idx, 4), f: 12, c: `${c} is-mono`, g: hitLo || hitHi ? 0.35 : 0, z: hitLo || hitHi ? 0.5 : 0, ...move });
      }

      // Row 3: vpshufb lookup arrows & shift-add combiner.
      const BY = small ? 286 : 268;
      const boxLoX = small ? 112 : 220, boxHiX = small ? 318 : 440, sumX = small ? 215 : 700, sumY = small ? 426 : BY + 46;
      const [lx, ly] = lutPos(lo), [hx, hy] = lutPos(hi);
      if (st >= 2) {
        L.push(
          { k: "alo", t: "line", x: lx, y: ly + ch / 2 + 4, x2: boxLoX, y2: BY + 20, head: 8, c: "is-c1 is-bold", g: 0.2, ...move },
          { k: "ahi", t: "line", x: hx, y: hy + ch / 2 + 4, x2: boxHiX, y2: BY + 20, head: 8, c: "is-c3 is-bold", g: 0.2, ...move }
        );
      }
      L.push(
        { k: "vlo", t: "cell", x: boxLoX, y: BY + 46, w: small ? 168 : 184, h: 46, r: 7, s: st >= 2 ? `vpshufb[lo=${lo}] = ${num(slo)}` : `lo nibble = ${lo} (${bin(lo, 4)})`, sub: "bit-plane 0 (×1) · 1 cycle", f: small ? 11 : 12, c: `${st >= 2 ? "is-c1 is-f" : "is-slot"} is-mono`, ...move },
        { k: "vhi", t: "cell", x: boxHiX, y: BY + 46, w: small ? 168 : 184, h: 46, r: 7, s: st >= 2 ? `vpshufb[hi=${hi}] = ${num(shi)}` : `hi nibble = ${hi} (${bin(hi, 4)})`, sub: "bit-plane 1 (×2) · 1 cycle", f: small ? 11 : 12, c: `${st >= 2 ? "is-c3 is-f" : "is-slot"} is-mono`, ...move }
      );

      // Final exact dot-product result box.
      if (st >= 3) {
        L.push(
          { k: "cl1", t: "line", x: small ? boxLoX : boxLoX + 94, y: small ? BY + 70 : BY + 46, x2: small ? sumX - 30 : sumX - 110, y2: small ? sumY - 28 : sumY, head: 8, c: "is-ok is-bold", ...move },
          { k: "cl2", t: "line", x: small ? boxHiX : boxHiX + 94, y: small ? BY + 70 : BY + 46, x2: small ? sumX + 30 : sumX - 110, y2: small ? sumY - 28 : sumY, head: 8, c: "is-ok is-bold", ...move }
        );
      }
      L.push({
        k: "res", t: "cell", x: sumX, y: sumY, w: small ? 360 : 216, h: 52, r: 8,
        s: st >= 3 ? `${num(slo)} + 2·${num(shi)} = ${num(exact)}` : "shift-add result",
        sub: st >= 3 ? `exact Σ wᵢ·aᵢ = ${num(exact)} (0 muls!)` : "pending vpshufb",
        f: small ? 13 : 13.5, c: `${st >= 3 ? "is-ok is-f" : "is-slot"} is-mono`, g: st >= 3 ? 0.3 : 0, ...move,
      });

      const dotStr = `${w[0]}·${num(a[0])} + ${w[1]}·${num(a[1])} + ${w[2]}·${num(a[2])} + ${w[3]}·${num(a[3])} = ${num(exact)}`;
      text("eq-chk", W / 2, H - 18, `Check: ${dotStr}`, { f: 11.5, c: "is-code" });

      board.draw(L, instant);
      show([
        ["LUT size", "16 B (1 xmm)"],
        ["vpshufb", "1 cycle"],
        ["multipliers", "0", "is-ok"],
        ["dot product", num(exact), "is-ok"],
      ]);
      ui.setCaption(STEPS[st].cap);
    }

    player = film(fig, STEPS, 2000, draw, (f) => f.cap);
    const T = tools(ui);
    T.toggle("Activations", PRESETS.map((p, i) => [i, p.name]), 0, (i) => {
      a = [...PRESETS[i].a]; w = [...PRESETS[i].w];
      draw(STEPS[player.i], false);
    });
    board.pick((k) => {
      player.touched = true; player.pause();
      if (k[0] === "a") { const i = +k.slice(1); a[i] = a[i] >= 6 ? -4 : a[i] + 1; }
      else if (k[0] === "w") { const i = +k.slice(1); w[i] = (w[i] + 1) & 3; }
      draw(STEPS[player.i], false);
    });
    if (reduced.matches) player.go(STEPS.length - 1, true); else player.playWhenVisible();
  });

  /* ============================================================== WEEK 52 */

  /* ------------------------------------------------------------- hft-tail */
  /* HFT tail-latency histogram comparing surgical hot-path warming vs cold
     idle baseline vs naive blanket cache warming (showing L1i/L1d eviction
     spikes up to ~7× p99.9) with live p50 / p99 / p99.9 readouts. */
  register("hft-tail", (fig) => {
    const BINS = 42, XMIN = 200, XMAX = 8500;
    const logMin = Math.log(XMIN), logMax = Math.log(XMAX);
    const binCenter = (i) => Math.exp(logMin + ((i + 0.5) / BINS) * (logMax - logMin));
    const gauss = (x, mu, sig) => Math.exp(-0.5 * ((Math.log(x) - Math.log(mu)) / sig) ** 2);

    function makeDist(spec) {
      const raw = range(BINS, (i) => {
        const x = binCenter(i);
        return spec.modes.reduce((acc, [w, mu, sig]) => acc + w * gauss(x, mu, sig), 0);
      });
      const tot = raw.reduce((a, b) => a + b, 0);
      const pdf = raw.map((v) => v / tot);
      const pct = (q) => {
        let c = 0;
        for (let i = 0; i < BINS; i++) {
          const next = c + pdf[i];
          if (next >= q) {
            const frac = pdf[i] > 0 ? (q - c) / pdf[i] : 0;
            return Math.exp(logMin + ((i + frac) / BINS) * (logMax - logMin));
          }
          c = next;
        }
        return XMAX;
      };
      return { ...spec, pdf, p50: pct(0.5), p99: pct(0.99), p999: pct(0.999) };
    }

    const STRAT = {
      surgical: makeDist({
        key: "surgical", name: "Surgical hot-path", c: "is-c2", evict: 3,
        modes: [[0.92, 295, 0.14], [0.072, 430, 0.20], [0.008, 860, 0.18]],
      }),
      cold: makeDist({
        key: "cold", name: "Cold idle baseline", c: "is-c5", evict: 22,
        modes: [[0.78, 415, 0.22], [0.195, 860, 0.26], [0.025, 1950, 0.24]],
      }),
      naive: makeDist({
        key: "naive", name: "Naive blanket warming", c: "is-bad", evict: 71,
        modes: [[0.64, 560, 0.28], [0.27, 1650, 0.34], [0.075, 4200, 0.24], [0.015, 6650, 0.14]],
      }),
    };
    const ORDER = ["surgical", "cold", "naive"];
    let active = "all", tailZoom = false;
    const ui = frame(fig, { title: "HFT tick-to-trade tail latency: cache warming myth vs. reality" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 520 : 396;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function draw(instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.35, ease: "io" };
      const xLo = tailZoom ? 600 : XMIN;
      const box = small ? { x: 46, y: 42, w: 364, h: 212 } : { x: 56, y: 44, w: 540, h: 274 };
      const vis = active === "all" ? ORDER : [active];
      const maxPdf = Math.max(...vis.flatMap((k) => STRAT[k].pdf.filter((_, i) => binCenter(i) >= xLo)));
      const yMax = Math.max(0.02, maxPdf * 1.18);

      const A = chart({
        ...box, xs: [xLo, XMAX], ys: [0, yMax], logx: true,
        xt: tailZoom ? [600, 1000, 2000, 4000, 8000] : [200, 500, 1000, 2000, 4000, 8000],
        yt: [0, yMax / 2, yMax], xf: (v) => (v >= 1000 ? `${v / 1000}µs` : `${v}ns`),
        yf: (v) => `${Math.round(v * 100)}%`, xname: "tick-to-trade latency (log scale)", yname: "event share / bin",
      });
      L.push(...A.shapes);

      // Draw histogram distributions as clean vertical bars / step curves.
      vis.forEach((key, sIdx) => {
        const d = STRAT[key], solo = vis.length === 1;
        const pts = [];
        for (let i = 0; i < BINS; i++) {
          const xc = binCenter(i);
          if (xc < xLo) continue;
          const x = A.X(xc), y = A.Y(d.pdf[i]);
          pts.push([x, y]);
          if (solo) {
            const xL = A.X(Math.max(xLo, Math.exp(logMin + (i / BINS) * (logMax - logMin))));
            const xR = A.X(Math.exp(logMin + ((i + 1) / BINS) * (logMax - logMin)));
            const bh = box.y + box.h - y;
            L.push({ k: `bar${key}-${i}`, t: "area", x: xL + 0.6, y, w: Math.max(1.5, xR - xL - 1.2), h: Math.max(0.5, bh), r: 2, c: `${d.c} bd-solid`, o: 0.55, ...move });
          }
        }
        if (pts.length > 1) {
          L.push(...curve(`cv${key}`, pts, `${d.c} ${solo ? "is-bold" : "is-bold"}`, { w: solo ? 2.6 : 2.3, o: 0.95, g: solo ? 0.2 : 0.08 }));
        }
        // p99.9 vertical marker for each visible strategy.
        if (d.p999 >= xLo) {
          const px = A.X(d.p999);
          L.push({ k: `m999-${key}`, t: "line", x: px, y: box.y + 8, x2: px, y2: box.y + box.h, c: `${d.c} is-dash`, w: 1.6, ...move });
          text(`t999-${key}`, px - 4, box.y + 18 + sIdx * 15, `p99.9 ${comma(d.p999)}ns`, { a: "end", f: 10.5, c: `${d.c} is-strong` });
        }
        if (solo && d.p99 >= xLo) {
          const p99x = A.X(d.p99);
          L.push({ k: `m99-${key}`, t: "line", x: p99x, y: box.y + 34, x2: p99x, y2: box.y + box.h, c: `${d.c} is-hair is-dash`, ...move });
          text(`t99-${key}`, p99x + 4, box.y + 42, `p99 ${comma(d.p99)}ns`, { a: "start", f: 10, c: d.c });
        }
      });

      // Highlight the naive eviction spike zone when naive is visible.
      if (vis.includes("naive")) {
        const sx0 = A.X(2800), sx1 = A.X(7800);
        L.push({ k: "spike-box", t: "area", x: sx0, y: box.y + box.h - 76, w: sx1 - sx0, h: 76, r: 5, c: "is-bad is-soft", o: 0.65 });
        text("spike-t", (sx0 + sx1) / 2, box.y + box.h - 84, `L1i/L1d eviction spike (~${fixed(STRAT.naive.p999 / STRAT.surgical.p999, 1)}× p99.9)`, { f: 10.5, c: "is-bad is-strong" });
      }

      // Side / bottom summary card: percentiles + L1 eviction bar for all 3 strategies.
      const PX = small ? 18 : 618, PY = small ? 304 : 44, PW = small ? 394 : 226, PH = small ? 198 : 274;
      L.push({ k: "card", t: "area", x: PX, y: PY, w: PW, h: PH, r: 8, c: "is-soft" });
      text("ch", PX + 12, PY + 16, "Percentiles & L1d/L1i evictions", { a: "start", f: 11.5, c: "is-strong" });
      ORDER.forEach((key, i) => {
        const d = STRAT[key], on = vis.includes(key);
        const y = PY + 34 + i * (small ? 52 : 76);
        L.push({ k: `st${key}`, t: "area", x: PX + 8, y, w: PW - 16, h: small ? 46 : 68, r: 6, c: `${d.c} is-pick`, o: on ? 1 : 0.35, say: `Inspect ${d.name}, p99.9 ${comma(d.p999)} ns` });
        text(`stn${key}`, PX + 16, y + 13, d.name, { a: "start", f: 11.5, c: `${d.c} is-strong`, o: on ? 1 : 0.55 });
        text(`stp${key}`, PX + 16, y + 30, `p50 ${comma(d.p50)} · p99 ${comma(d.p99)} · p99.9 ${comma(d.p999)}ns`, { a: "start", f: small ? 10 : 9.8, c: "is-code", o: on ? 1 : 0.55 });
        if (!small) {
          const bw = PW - 102;
          text(`ste${key}`, PX + 16, y + 51, "L1 evicted", { a: "start", f: 10 });
          L.push(
            { k: `eb${key}`, t: "area", x: PX + 74, y: y + 45, w: bw, h: 10, r: 3, c: "is-soft" },
            { k: `ev${key}`, t: "area", x: PX + 74, y: y + 45, w: Math.max(3, (bw * d.evict) / 100), h: 10, r: 3, c: `${d.c} bd-solid`, o: on ? 1 : 0.4 }
          );
          text(`evn${key}`, PX + PW - 14, y + 51, `${d.evict}%`, { a: "end", f: 10, c: "is-num" });
        }
      });

      board.draw(L, instant);
      const ref = active === "all" ? STRAT.naive : STRAT[active];
      const ratio = ref.p999 / STRAT.surgical.p999;
      show([
        ["p50", `${comma(ref.p50)} ns`],
        ["p99", `${comma(ref.p99)} ns`],
        ["p99.9", `${comma(ref.p999)} ns`, ref.key === "naive" ? "is-bad" : ref.key === "surgical" ? "is-ok" : ""],
        ["vs surgical", `${fixed(ratio, 1)}×`, ratio > 3 ? "is-bad" : ratio <= 1.05 ? "is-ok" : ""],
      ]);
      const cap = active === "naive"
        ? `**Naive blanket warming** touches cold code and wide book arrays, evicting **${STRAT.naive.evict}%** of hot L1i/L1d lines and inflating p99.9 to **${comma(STRAT.naive.p999)} ns** (**${fixed(ratio, 1)}×** worse than surgical warming).`
        : active === "surgical"
          ? `**Surgical hot-path warming** touches only the ~4 KB match/encode footprint, holding **p50 at ${comma(STRAT.surgical.p50)} ns** and **p99.9 under 1 µs** (${comma(STRAT.surgical.p999)} ns).`
          : active === "cold"
            ? `The **cold idle baseline** takes initial L1i/BTB fill misses after a quiet burst (p99.9 **${comma(STRAT.cold.p999)} ns**) — still **${fixed(STRAT.naive.p999 / STRAT.cold.p999, 1)}× cleaner** than naive blanket warming.`
            : `Blanket cache warming hurts rather than helps: its L1i/L1d eviction storms push **p99.9 to ${fixed(STRAT.naive.p999 / STRAT.surgical.p999, 1)}×** the surgical hot-path baseline (**${comma(STRAT.naive.p999)} ns** vs. **${comma(STRAT.surgical.p999)} ns**).`;
      ui.setCaption(cap);
    }

    const T = tools(ui);
    const tg = T.toggle("Strategy", [["all", "Compare all"], ["surgical", "Surgical"], ["cold", "Cold idle"], ["naive", "Naive blanket"]], active, (v) => { active = v; draw(false); });
    T.toggle("Scale", [[false, "Full range"], [true, "Tail zoom (>600ns)"]], tailZoom, (v) => { tailZoom = v; draw(false); });
    board.pick((k) => { if (k.startsWith("st")) { const next = k.slice(2); active = active === next ? "all" : next; tg.set(active); draw(false); } });
    draw(true);
  });

  /* --------------------------------------------------------- cldemote-ring */
  /* Core-to-core SPSC Disruptor ring handoff: MESI M -> S/I via cross-core RFO
     stall + pause spin vs cldemote pushing the line to shared LLC + umonitor/
     umwait low-power wake. */
  register("cldemote-ring", (fig) => {
    const MODES = {
      rfo: {
        name: "Standard (RFO + pause)",
        steps: [
          { st: 0, c0: "M", llc: "Stale", c1: "I", wait: "pause spin (140 cyc)", pkt: "c0", cyc: 12,
            cap: "Core 0 writes the ring slot; the cache line sits dirty (**M**) in Core 0's private L1d. Core 1 burns cycles in a **`pause` spin loop** (~140-cycle Skylake+ latency)." },
          { st: 1, c0: "M", llc: "Probe", c1: "Miss", wait: "L1/L2 miss → ring", pkt: "c0", cyc: 58,
            cap: "Core 1 wakes past the `pause` overshoot and loads the slot. It misses L1d and L2 and sends a **coherence snoop request** to the LLC directory." },
          { st: 2, c0: "M→S", llc: "RFO", c1: "Stall", wait: "waiting on Core 0", pkt: "llc", cyc: 175,
            cap: "**Cross-core RFO stall**: Core 0 must intervene, downgrade **M → S/I**, and ship the dirty 64-byte line back through the ring interconnect." },
          { st: 3, c0: "S", llc: "S", c1: "S", wait: "Active (reads slot)", pkt: "c1", cyc: 252, paper: true,
            cap: "Core 1 finally receives the slot after **~252 cycles (~101 ns)** — dominated by the `pause` overshoot and cross-core MESI snoop bounce." },
        ],
        parts: [["Store", 12, "is-c5"], ["pause overshoot", 58, "is-c3"], ["RFO snoop stall", 136, "is-bad"], ["Read", 46, "is-c1"]],
        total: 252,
      },
      demote: {
        name: "cldemote + umonitor/umwait",
        steps: [
          { st: 0, c0: "M", llc: "Stale", c1: "I", wait: "umonitor + umwait (C0.2)", pkt: "c0", cyc: 12,
            cap: "Core 0 writes the ring slot (**M** in L1d). Core 1 has armed **`umonitor [slot]`** and sleeps in low-power C0.2 via **`umwait`** (zero spin pollution)." },
          { st: 1, c0: "I", llc: "E/M", c1: "I", wait: "umwait armed (C0.2)", pkt: "llc", cyc: 34,
            cap: "Core 0 executes **`cldemote [slot]`**, proactively pushing the dirty line out of its L1d (**M → I**) straight into the **shared LLC** before Core 1 reads." },
          { st: 2, c0: "I", llc: "Hit", c1: "Wake", wait: "umwait wake (~20 cyc)", pkt: "llc", cyc: 62,
            cap: "The coherence event wakes **`umwait`** immediately. Core 1 fetches the slot directly from the **shared LLC hit** — **zero cross-core snoop stall**." },
          { st: 3, c0: "I", llc: "S", c1: "E", wait: "Active (reads slot)", pkt: "c1", cyc: 96, paper: true,
            cap: "Core 1 holds the line cleanly in **E** after just **~96 cycles (~38 ns)** — **2.6× lower handoff latency** with lower core power and zero SMT throttling." },
        ],
        parts: [["Store", 12, "is-c5"], ["cldemote→LLC", 22, "is-c2"], ["umwait wake", 24, "is-c1"], ["LLC hit", 38, "is-ok"]],
        total: 96,
      },
    };
    const MESI_C = { M: "is-c0", "M→S": "is-bad", E: "is-c2", "E/M": "is-c2", S: "is-c5", I: "is-slot", Stale: "is-slot", Probe: "is-c3", RFO: "is-bad", Miss: "is-bad", Stall: "is-bad", Hit: "is-ok", Wake: "is-c1" };
    let mode = "demote", player = null;
    const ui = frame(fig, { title: "SPSC ring handoff: MESI RFO stall vs. cldemote + umwait" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 486 : 386;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function draw(f, instant) {
      const m = MODES[mode], L = [], text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more });
      const move = { time: 0.45, ease: "io" };

      const C0 = small ? { x: 14, y: 20, w: 188, h: 162 } : { x: 36, y: 22, w: 280, h: 168 };
      const C1 = small ? { x: 228, y: 20, w: 188, h: 162 } : { x: 544, y: 22, w: 280, h: 168 };
      const LLC = small ? { x: 75, y: 226, w: 280, h: 98 } : { x: 270, y: 214, w: 320, h: 86 };

      // Core 0 (Producer) & Core 1 (Consumer) enclosures.
      L.push(
        { k: "c0b", t: "area", ...C0, r: 10, c: "is-c5" },
        { k: "c1b", t: "area", ...C1, r: 10, c: mode === "demote" ? "is-c2" : "is-c0" },
        { k: "llcb", t: "area", ...LLC, r: 10, c: f.llc === "RFO" ? "is-bad" : f.llc === "Hit" || f.llc === "E/M" ? "is-ok" : "is-c7" }
      );
      text("c0t", C0.x + 12, C0.y + 18, "Core 0 — Producer", { a: "start", f: small ? 11.5 : 13, c: "is-strong" });
      text("c1t", C1.x + 12, C1.y + 18, "Core 1 — Consumer", { a: "start", f: small ? 11.5 : 13, c: "is-strong" });
      text("llct", LLC.x + LLC.w / 2, LLC.y + 18, "Shared LLC (L3) & Coherence Directory", { f: small ? 11 : 12.5, c: "is-strong" });

      // L1d MESI badges inside Core 0, Core 1, and LLC.
      const badge = (k, x, y, lbl, state, w) => {
        const cls = MESI_C[state] || "is-slot";
        L.push({ k, t: "cell", x, y, w, h: 40, r: 7, s: `${lbl}: ${state}`, f: small ? 11 : 12.5, c: `${cls} ${cls === "is-slot" ? "" : "is-f"} is-mono`, g: cls === "is-bad" || cls === "is-ok" ? 0.25 : 0.08, ...move });
      };
      badge("m0", C0.x + C0.w / 2, C0.y + 68, "L1d", f.c0, C0.w - 30);
      badge("m1", C1.x + C1.w / 2, C1.y + 68, "L1d", f.c1, C1.w - 30);
      badge("ml", LLC.x + LLC.w / 2, LLC.y + 56, "Ring slot", f.llc, LLC.w - 40);

      // Core 0 instruction pill & Core 1 wait-state pill.
      L.push(
        { k: "op0", t: "cell", x: C0.x + C0.w / 2, y: C0.y + 128, w: C0.w - 28, h: 32, r: 6, s: mode === "demote" ? (f.st >= 1 ? "cldemote [slot]" : "mov [slot], msg") : "mov [slot], msg", f: small ? 10 : 11.5, c: `${mode === "demote" && f.st === 1 ? "is-c2 is-f" : "is-soft"} is-mono`, ...move },
        { k: "op1", t: "cell", x: C1.x + C1.w / 2, y: C1.y + 128, w: C1.w - 28, h: 32, r: 6, s: f.wait, f: small ? 9.5 : 11, c: `${f.st === 2 && mode === "rfo" ? "is-bad is-f" : mode === "demote" && f.st <= 1 ? "is-c1" : "is-soft"} is-mono`, ...move }
      );

      // Ring interconnect paths + animated 64-byte cache line packet.
      const p0 = [C0.x + C0.w * 0.65, C0.y + C0.h], pl0 = [LLC.x + LLC.w * 0.28, LLC.y];
      const pl1 = [LLC.x + LLC.w * 0.72, LLC.y], p1 = [C1.x + C1.w * 0.35, C1.y + C1.h];
      L.push(
        { k: "bus0", t: "line", x: p0[0], y: p0[1] + 2, x2: pl0[0], y2: pl0[1] - 4, head: 8, c: (mode === "demote" && f.st === 1) || (mode === "rfo" && f.st === 2) ? (mode === "demote" ? "is-c2 is-bold" : "is-bad is-bold") : "is-c7", o: 0.85 },
        { k: "bus1", t: "line", x: pl1[0], y: pl1[1] - 2, x2: p1[0], y2: p1[1] + 4, head: 8, c: f.st >= 2 ? (mode === "demote" ? "is-ok is-bold" : "is-c0 is-bold") : "is-c7", o: 0.85 }
      );
      if (mode === "rfo" && f.st >= 1 && f.st <= 2) {
        if (!small) {
          L.push({ k: "snoop", t: "line", x: C1.x - 4, y: C1.y + 68, x2: C0.x + C0.w + 4, y2: C0.y + 68, head: 8, c: "is-bad is-bold is-dash", g: 0.25 });
          text("snoopt", W / 2, C0.y + 52, "cross-core RFO snoop", { f: 11, c: "is-bad is-strong" });
        } else {
          L.push({ k: "snoop", t: "line", x: C1.x - 2, y: C0.y + C0.h + 18, x2: C0.x + C0.w + 2, y2: C0.y + C0.h + 18, head: 7, c: "is-bad is-bold is-dash", g: 0.25 });
          text("snoopt", W / 2, C0.y + C0.h + 6, "cross-core RFO snoop", { f: 10.5, c: "is-bad is-strong" });
        }
      }
      const pktAt = f.pkt === "c0" ? [C0.x + C0.w - 38, C0.y + 20] : f.pkt === "llc" ? [LLC.x + LLC.w - 42, LLC.y + 20] : [C1.x + C1.w - 38, C1.y + 20];
      L.push({ k: "pkt", t: "cell", x: pktAt[0], y: pktAt[1], w: 62, h: 20, r: 5, s: "64B line", f: 9.5, c: "is-cur is-f is-mono", hop: 16, g: 0.35, z: 0.8, ...move });

      // Bottom cycle-breakdown timeline bar (scaled to 260 cycles so speedup is unmistakable).
      const BX = small ? 18 : 36, BY = small ? 366 : 332, BW = W - 2 * BX, MAXC = 260;
      text("bh", BX, BY - 16, `Handoff latency (${m.name})`, { a: "start", f: 11.5, c: "is-strong" });
      text("btot", BX + BW, BY - 16, `${f.cyc} / 260 cyc`, { a: "end", f: 12, c: `is-num ${mode === "rfo" && f.st === 3 ? "is-bad" : "is-ok"}` });
      L.push({ k: "btrack", t: "area", x: BX, y: BY, w: BW, h: 28, r: 6, c: "is-soft" });
      let acc = 0;
      m.parts.forEach(([lbl, dc, cls], i) => {
        const shown = clamp(f.cyc - acc, 0, dc);
        const x0 = BX + (acc / MAXC) * BW, pw = (shown / MAXC) * BW;
        if (shown > 0) {
          L.push({ k: `bp${i}`, t: "cell", x: x0 + pw / 2, y: BY + 14, w: Math.max(4, pw - 2), h: 24, r: 4, s: pw > 56 ? lbl : "", f: 10, c: `${cls} is-f`, ...move });
        }
        acc += dc;
      });

      board.draw(L, instant);
      show([
        ["Core 0 MESI", f.c0],
        ["LLC", f.llc],
        ["Core 1 MESI", f.c1],
        ["latency", `${f.cyc} cyc (~${Math.round(f.cyc * 0.4)} ns)`, mode === "demote" ? "is-ok" : f.st >= 2 ? "is-bad" : ""],
      ]);
      ui.setCaption(f.cap);
    }

    player = film(fig, MODES[mode].steps, 2000, draw, (f) => f.cap);
    const T = tools(ui);
    T.toggle("Handoff", [["rfo", "Standard (RFO + pause)"], ["demote", "cldemote + umonitor/umwait"]], mode, (v) => {
      mode = v;
      replay(player, MODES[mode].steps);
    });
    if (reduced.matches) player.go(MODES[mode].steps.length - 1, true); else player.playWhenVisible();
  });

  /* ============================================================== WEEK 53 */

  /* ----------------------------------------------------------- port-stitch */
  /* Intel execution-port scheduler: sequential AES-NI (Port 0) + vpclmulqdq
     (Port 5) leaving half the ports idle vs port-disjoint function stitching
     saturating both ports simultaneously. */
  register("port-stitch", (fig) => {
    const CYCLES = 16, OPS = 8;
    const PORTS = [
      { id: "p0", name: "Port 0 (vaesenc)", short: "P0 AES", c: "is-c5" },
      { id: "p5", name: "Port 5 (vpclmulqdq)", short: "P5 MUL", c: "is-c0" },
      { id: "p1", name: "Port 1 (vpxor)", short: "P1 XOR", c: "is-c2" },
      { id: "p2", name: "Port 2/3 (vmovdqu)", short: "P2/3 LD", c: "is-c1" },
    ];
    let sched = "stitched", unroll = 4, player = null;
    const ui = frame(fig, { title: "Port-disjoint function stitching (AES-NI + PCLMUL)" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 454 : 386;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function buildSchedule(mode, u) {
      // Returns array of { port: 0..3, cyc, label, c } for 8 AES + 8 PCLMUL ops.
      // At u=1, 4-cycle loop-carried dependency leaves bubbles; at u=4, 1 op/cycle.
      const step = u === 1 ? 2 : 1;
      const items = [];
      if (mode === "sequential") {
        for (let i = 0; i < OPS; i++) {
          const c = i * step;
          if (c < CYCLES) {
            items.push({ port: 0, cyc: c, s: `A${i}`, c: "is-c5" });
            if (i % 2 === 0) items.push({ port: 3, cyc: c, s: `L${i}`, c: "is-c1" });
          }
        }
        const gStart = Math.min(CYCLES, OPS * step);
        for (let i = 0; i < OPS; i++) {
          const c = gStart + i * step;
          if (c < CYCLES) {
            items.push({ port: 1, cyc: c, s: `G${i}`, c: "is-c0" });
            if (c + 1 < CYCLES) items.push({ port: 2, cyc: c + 1, s: `X${i}`, c: "is-c2" });
          }
        }
      } else {
        for (let i = 0; i < OPS; i++) {
          const c = i * step;
          if (c < CYCLES) {
            items.push({ port: 0, cyc: c, s: `A${i}`, c: "is-c5" });
            items.push({ port: 1, cyc: c, s: `G${i}`, c: "is-c0" });
            if (c + 1 < CYCLES) items.push({ port: 2, cyc: c + 1, s: `X${i}`, c: "is-c2" });
            items.push({ port: 3, cyc: c, s: `L${i}`, c: "is-c1" });
          }
        }
      }
      const totalCyc = mode === "sequential" ? OPS * 2 * step : OPS * step + 1;
      return { items, totalCyc };
    }

    const say = () => {
      const { totalCyc } = buildSchedule(sched, unroll);
      const seqCyc = OPS * 2 * (unroll === 1 ? 2 : 1);
      const speedup = seqCyc / totalCyc;
      return sched === "sequential"
        ? `**Sequential execution** runs AES-NI on **Port 0** while **Port 5** sits completely idle, then runs \`vpclmulqdq\` on **Port 5** while **Port 0** idles — **50% combined port utilization** (${totalCyc} cycles).`
        : unroll === 4
          ? `**Port-disjoint function stitching** (4× unrolled) issues \`vaesenc\` on **Port 0**, \`vpclmulqdq\` on **Port 5**, and \`vpxor\` on **Port 1** in the same clock cycle — finishing in **${totalCyc} cycles** (**${fixed(speedup, 2)}×** faster).`
          : `Stitched at **1× unroll**, Port 0 and Port 5 fire together, but loop-carried dependency latency still leaves every second cycle empty. Switching to **4× unroll** saturates both ports to ~100%.`;
    };
    const FRAMES = [0, 2, 4, 6, 8, 10, 12, 14, 16].map((t) => ({ t, paper: t === 16 }));

    function draw(f, instant) {
      const { items, totalCyc } = buildSchedule(sched, unroll), now = f.t, L = [];
      const text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.35, ease: "io" };

      const LX = small ? 64 : 156, RX = W - (small ? 14 : 26), GW = RX - LX, cw = GW / CYCLES;
      const TOP = 48, ROW = small ? 50 : 54;
      text("hdr", LX, 18, "Execution port issue timeline (16 clock cycles)", { a: "start", f: 12, c: "is-strong" });

      // Swimlanes and empty cycle slots.
      PORTS.forEach((p, r) => {
        const y = TOP + r * ROW + ROW / 2;
        L.push({ k: `bg${r}`, t: "area", x: LX, y: y - ROW / 2 + 4, w: GW, h: ROW - 8, r: 6, c: "is-soft" });
        text(`pn${r}`, LX - 10, y, small ? p.short : p.name, { a: "end", f: small ? 10.5 : 12, c: `${p.c} is-strong` });
        for (let c = 0; c < CYCLES; c++) {
          L.push({ k: `sl${r}-${c}`, t: "cell", x: LX + (c + 0.5) * cw, y, w: cw - 3, h: ROW - 14, r: 4, c: "is-slot", o: c < now ? 0.5 : 0.25 });
        }
      });

      // Active dispatched µops up to current cycle `now`.
      const byPort = [0, 0, 0, 0];
      items.forEach((it, idx) => {
        if (it.cyc >= now) return;
        byPort[it.port]++;
        const x = LX + (it.cyc + 0.5) * cw, y = TOP + it.port * ROW + ROW / 2;
        L.push({ k: `op${idx}`, t: "cell", x, y, w: cw - 3, h: ROW - 14, r: 4, s: small ? it.s : it.s, f: small ? 9.5 : 11, c: `${it.c} is-f is-mono`, g: it.cyc === now - 1 ? 0.3 : 0.06, ...move });
      });

      // Cycle axis ticks + moving cursor.
      const axisY = TOP + 4 * ROW + 12;
      for (let c = 0; c <= CYCLES; c += small ? 4 : 2) text(`ct${c}`, LX + c * cw, axisY, `c${c}`, { f: 10.5, c: "is-tick" });
      L.push({ k: "cur", t: "line", x: LX + now * cw, y: TOP - 4, x2: LX + now * cw, y2: TOP + 4 * ROW + 2, c: "is-cur is-bold", g: 0.25, ...move });

      // Utilization meters below timeline.
      const UY = axisY + 34, denom = Math.max(1, Math.min(now, Math.min(CYCLES, totalCyc)));
      const p0Pct = now ? Math.round((100 * byPort[0]) / denom) : 0;
      const p5Pct = now ? Math.round((100 * byPort[1]) / denom) : 0;
      const combo = Math.round((p0Pct + p5Pct) / 2);
      const meters = [
        ["Port 0 (AES)", p0Pct, "is-c5"],
        ["Port 5 (PCLMUL)", p5Pct, "is-c0"],
        ["P0 + P5 combined", combo, combo >= 85 ? "is-ok" : "is-bad"],
      ];
      const mw = small ? W - 36 : (W - 76) / 3;
      meters.forEach(([lbl, pct, cls], i) => {
        const mx = small ? 18 : 24 + i * (mw + 14), my = small ? UY + i * 38 : UY + 12;
        text(`ml${i}`, mx, my, `${lbl}: ${pct}%`, { a: "start", f: 11.5, c: i === 2 ? "is-strong" : "" });
        L.push(
          { k: `mt${i}`, t: "area", x: mx, y: my + 10, w: mw, h: 12, r: 4, c: "is-soft" },
          { k: `mv${i}`, t: "area", x: mx, y: my + 10, w: Math.max(3, (mw * pct) / 100), h: 12, r: 4, c: `${cls} bd-solid`, ...move }
        );
      });

      board.draw(L, instant);
      const seqCyc = OPS * 2 * (unroll === 1 ? 2 : 1);
      const speedup = seqCyc / totalCyc;
      show([
        ["8× AES + 8× GHASH", `${totalCyc} cyc`],
        ["Port 0", `${p0Pct}%`],
        ["Port 5", `${p5Pct}%`],
        ["speedup", `${fixed(speedup, 2)}×`, sched === "stitched" ? "is-ok" : ""],
      ]);
      ui.setCaption(say());
    }

    player = film(fig, FRAMES, 750, draw, say);
    const T = tools(ui);
    T.toggle("Schedule", [["sequential", "Sequential (2 loops)"], ["stitched", "Stitched (1 loop)"]], sched, (v) => { sched = v; replay(player, FRAMES); });
    T.toggle("Unroll", [[1, "1× (latency gaps)"], [4, "4× (port saturated)"]], unroll, (v) => { unroll = v; replay(player, FRAMES); });
    if (reduced.matches) player.go(FRAMES.length - 1, true); else player.playWhenVisible();
  });

  /* ---------------------------------------------------------- jit-pipeline */
  /* Interactive 150-line runtime JIT codegen visualiser: change shape K and
     scale factor, see genuine x86-64 VEX/REX/ModRM/imm32 machine-code bytes
     update live and watch the static dispatch branch vanish. */
  register("jit-pipeline", (fig) => {
    let mode = "jit", K = 16, scale = 1.5, sel = -1;
    const ui = frame(fig, { title: "150-line runtime x86-64 JIT code generator" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 640 : 436;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    // Build genuine x86-64 machine-code instructions tagged by byte role:
    // "vex" (VEX/REX), "op" (opcode), "mod" (ModRM/disp), "imm" (baked scale), "br" (branch).
    function emit(m, kLen, sc) {
      const bits = f32Bits(sc);
      const immB = [bits & 0xff, (bits >>> 8) & 0xff, (bits >>> 16) & 0xff, (bits >>> 24) & 0xff];
      const ins = [];
      const add = (asm, bytes, roles, note) => ins.push({ asm, bytes, roles, note });
      if (m === "static") {
        add("vxorps ymm0, ymm0, ymm0", [0xC5, 0xFC, 0x57, 0xC0], ["vex", "vex", "op", "mod"], "zero acc");
        add("xor eax, eax", [0x31, 0xC0], ["op", "mod"], "i = 0");
        add("cmp rdx, 8; jl .tail", [0x48, 0x83, 0xFA, 0x08, 0x7C, 0x19], ["br", "br", "br", "br", "br", "br"], "dispatch branch!");
        add("vmovups ymm1, [rdi+rax*4]", [0xC5, 0xFC, 0x10, 0x0C, 0x87], ["vex", "vex", "op", "mod", "mod"], "indexed load");
        add("vfmadd231ps ymm0, ymm1, [rsi+rax*4]", [0xC4, 0xE2, 0x75, 0xB8, 0x04, 0x86], ["vex", "vex", "vex", "op", "mod", "mod"], "generic FMA");
        add("add rax, 8; cmp; jl .loop", [0x48, 0x83, 0xC0, 0x08, 0x48, 0x39, 0xD0, 0x7C, 0xEC], ["op", "op", "mod", "mod", "br", "br", "br", "br", "br"], "loop branch!");
        add("vbroadcastss ymm2, [rcx]", [0xC4, 0xE2, 0x7D, 0x18, 0x11], ["vex", "vex", "vex", "op", "mod"], "mem load scale");
        add("vmulps ymm0, ymm0, ymm2", [0xC5, 0xFC, 0x59, 0xC2], ["vex", "vex", "op", "mod"], "always multiplies");
        add("vzeroupper; ret", [0xC5, 0xF8, 0x77, 0xC3], ["vex", "vex", "op", "op"], "epilogue");
      } else {
        add("vxorps ymm0, ymm0, ymm0", [0xC5, 0xFC, 0x57, 0xC0], ["vex", "vex", "op", "mod"], "zero acc");
        if (kLen === 4) {
          add("vmovups xmm1, [rdi]", [0xC5, 0xF8, 0x10, 0x0F], ["vex", "vex", "op", "mod"], "exact K=4 load");
          add("vfmadd231ps xmm0, xmm1, [rsi]", [0xC4, 0xE2, 0x71, 0xB8, 0x06], ["vex", "vex", "vex", "op", "mod"], "exact K=4 FMA");
        } else {
          const chunks = kLen / 8;
          for (let u = 0; u < chunks; u++) {
            const disp = u * 32;
            if (disp === 0) {
              add("vmovups ymm1, [rdi]", [0xC5, 0xFC, 0x10, 0x0F], ["vex", "vex", "op", "mod"], `unroll ${u}`);
              add("vfmadd231ps ymm0, ymm1, [rsi]", [0xC4, 0xE2, 0x75, 0xB8, 0x06], ["vex", "vex", "vex", "op", "mod"], `unroll ${u}`);
            } else {
              add(`vmovups ymm1, [rdi+0x${hex(disp)}]`, [0xC5, 0xFC, 0x10, 0x4F, disp], ["vex", "vex", "op", "mod", "mod"], `unroll ${u}`);
              add(`vfmadd231ps ymm0,ymm1,[rsi+0x${hex(disp)}]`, [0xC4, 0xE2, 0x75, 0xB8, 0x46, disp], ["vex", "vex", "vex", "op", "mod", "mod"], `unroll ${u}`);
            }
          }
        }
        if (Math.abs(sc - 1.0) > 1e-6) {
          add(`mov eax, 0x${hex(bits, 8)} ; ${fixed(sc, 2)}f`, [0xB8, ...immB], ["op", "imm", "imm", "imm", "imm"], "baked imm32!");
          add("vmovd xmm2, eax; vbroadcastss ymm2", [0xC5, 0xF9, 0x6E, 0xD0, 0xC4, 0xE2, 0x7D, 0x18, 0xD2], ["vex", "vex", "op", "mod", "vex", "vex", "vex", "op", "mod"], "reg broadcast");
          add("vmulps ymm0, ymm0, ymm2", [0xC5, 0xFC, 0x59, 0xC2], ["vex", "vex", "op", "mod"], "scale output");
        }
        add("vzeroupper; ret", [0xC5, 0xF8, 0x77, 0xC3], ["vex", "vex", "op", "op"], "0 branches!");
      }
      const flat = [];
      ins.forEach((item, ii) => item.bytes.forEach((b, bi) => flat.push({ b, role: item.roles[bi], ii })));
      return { ins, flat, bits, elided: m === "jit" && Math.abs(sc - 1.0) <= 1e-6 };
    }

    const ROLE_C = { vex: "is-c5", op: "is-c0", mod: "is-c1", imm: "is-c3", br: "is-bad" };

    function draw(instant) {
      const { ins, flat, bits, elided } = emit(mode, K, scale), L = [];
      const text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.3, ease: "io" };
      if (sel >= ins.length) sel = -1;

      // Top pipeline banner.
      const stages = mode === "jit"
        ? [`Shape K=${K}, s=${fixed(scale, 2)}`, "150-line Emitter", "mmap RW → RX", "Straight-line call"]
        : [`Shape K=${K}, s=${fixed(scale, 2)}`, "Static GCC -O3", "Branch dispatch", "Loop + mem scale"];
      const sw = (W - 60) / 4;
      stages.forEach((st, i) => {
        const cx = 24 + i * (sw + 4) + sw / 2;
        L.push({ k: `st${i}`, t: "cell", x: cx, y: 26, w: sw - 8, h: 28, r: 6, s: st, f: small ? 9.5 : 11, c: `${i === 2 ? (mode === "jit" ? "is-ok" : "is-bad") : "is-c5"} ${i === 2 ? "is-f" : ""}` });
        if (i < 3) L.push({ k: `sa${i}`, t: "line", x: cx + sw / 2 - 4, y: 26, x2: cx + sw / 2 + 8, y2: 26, head: 6, c: "is-c7" });
      });

      // Left / Top: Emitted x86-64 machine-code byte buffer.
      const BX = small ? 16 : 22, BY = 68, cols = small ? 11 : 12, cellW = small ? 36 : 33.5, cellH = 27;
      text("bh", BX, BY - 8, `Emitted x86-64 machine-code buffer (${flat.length} bytes) — click instruction to inspect`, { a: "start", f: small ? 10.5 : 11.5, c: "is-strong" });
      const rows = Math.max(4, Math.ceil(flat.length / cols));
      L.push({ k: "bbg", t: "area", x: BX - 4, y: BY + 4, w: cols * cellW + 8, h: rows * (cellH + 3) + 12, r: 8, c: "is-soft" });

      flat.forEach((q, idx) => {
        const r = Math.floor(idx / cols), c = idx % cols;
        const activeRow = sel < 0 || sel === q.ii;
        const cls = ROLE_C[q.role] || "is-c7";
        L.push({
          k: `b${idx}`, t: "cell", x: BX + (c + 0.5) * cellW, y: BY + 10 + (r + 0.5) * (cellH + 3),
          w: cellW - 3, h: cellH - 2, r: 4, s: hex(q.b, 2), f: 11,
          c: `${cls} ${activeRow ? "is-f" : ""} is-mono is-pick`, o: activeRow ? 1 : 0.3,
          g: sel === q.ii ? 0.25 : 0, say: `Byte ${idx}: 0x${hex(q.b, 2)} (${ins[q.ii].asm})`, ...move,
        });
      });

      // Legend below bytes.
      const LY = BY + 24 + rows * (cellH + 3);
      const leg = [["is-c5", "VEX/REX"], ["is-c0", "Opcode"], ["is-c1", "ModRM/disp"], ["is-c3", "Baked imm32"], ["is-bad", "Branch"]];
      leg.forEach(([c, s], i) => {
        const lx = BX + i * (small ? 79 : 81);
        L.push({ k: `lg${i}`, t: "cell", x: lx + 6, y: LY, w: 12, h: 11, r: 3, c: `${c} is-f` });
        text(`lgt${i}`, lx + 16, LY, s, { a: "start", f: small ? 9.5 : 10 });
      });

      // Right / Bottom: Intel-syntax disassembly lines (clickable).
      const DX = small ? 16 : 454, DY = small ? LY + 28 : 68, DW = small ? 398 : 386;
      text("dh", DX, DY - 8, mode === "jit" ? "Specialized Intel-syntax stream (0 branches)" : "Generic static binary (runtime branches)", { a: "start", f: small ? 10.5 : 11.5, c: mode === "jit" ? "is-ok is-strong" : "is-bad is-strong" });
      ins.forEach((item, i) => {
        const y = DY + 18 + i * (small ? 27 : 31), on = sel === i;
        const hasBr = item.roles.includes("br"), hasImm = item.roles.includes("imm");
        const c = on ? "is-cur is-f" : hasBr ? "is-bad" : hasImm ? "is-c3" : "";
        L.push({ k: `di${i}`, t: "cell", x: DX + DW / 2, y, w: DW, h: small ? 23 : 26, r: 5, s: item.asm, f: small ? 10 : 11, c: `${c} is-mono is-pick`, say: `${item.asm}, ${item.bytes.length} bytes`, ...move });
      });
      if (elided) {
        const ey = DY + 18 + ins.length * (small ? 27 : 31) + 4;
        L.push({ k: "elide", t: "cell", x: DX + DW / 2, y: ey, w: DW, h: 26, r: 5, s: "scale == 1.0 → vmulps + imm32 ELIDED (0 B!)", f: 11, c: "is-ok is-f is-mono" });
      }

      board.draw(L, instant);
      const branches = mode === "jit" ? 0 : 2;
      const estCyc = mode === "jit" ? (K / 4) * 1.4 + (elided ? 1 : 4) : (K / 4) * 2.2 + 9;
      show([
        ["emitted", `${flat.length} bytes`],
        ["branches", String(branches), branches === 0 ? "is-ok" : "is-bad"],
        ["scale f32", `0x${hex(bits, 8)}`],
        ["est. latency", `${fixed(estCyc, 1)} cyc`, mode === "jit" ? "is-ok" : ""],
      ]);
      ui.setCaption(mode === "static"
        ? `The **static GCC binary** keeps runtime \`cmp/jl\` dispatch and loop branches plus an indirect scale load from memory — even when **K = ${K}** and **scale = ${fixed(scale, 2)}** are fixed for millions of calls.`
        : elided
          ? `At **scale = 1.00**, the 150-line JIT **eliminates the entire multiply and immediate load** alongside all dispatch branches, emitting **${flat.length} bytes** of straight-line AVX2 directly into executable memory.`
          : `For **K = ${K}** and **scale = ${fixed(scale, 2)}**, the runtime JIT unrolls the exact **${K === 4 ? "1 × xmm" : `${K / 8} × ymm`}** FMA sequence, bakes **\`0x${hex(bits, 8)}\`** as a raw \`imm32\`, and emits **zero branches** (${flat.length} bytes).`);
    }

    const T = tools(ui);
    T.toggle("Codegen", [["jit", "Runtime JIT (mmap)"], ["static", "Static GCC"]], mode, (v) => { mode = v; sel = -1; draw(false); });
    T.toggle("Shape K", [[4, "4"], [8, "8"], [16, "16"], [24, "24"]], K, (v) => { K = v; sel = -1; draw(false); });
    T.slider("Scale", { min: 0.25, max: 4.0, step: 0.25, value: scale, format: (v) => fixed(v, 2) }, (v) => { scale = v; draw(false); });
    board.pick((k) => {
      if (k.startsWith("di")) { const i = +k.slice(2); sel = sel === i ? -1 : i; draw(false); }
      else if (k[0] === "b") { const idx = +k.slice(1); const { flat } = emit(mode, K, scale); if (flat[idx]) { sel = sel === flat[idx].ii ? -1 : flat[idx].ii; draw(false); } }
    });
    draw(true);
  });

  /* ============================================================== WEEK 54 */

  /* ---------------------------------------------------------- marlin-lop3 */
  /* Marlin INT4 -> FP16 bit-level register alchemy stepper: pick a 32-bit word
     holding 8 INT4 weights and step through prmt.b32 -> lop3.b32 (0xEA truth
     table injecting FP16 exponent 0x6400) -> sub.f16x2 bias removal with zero
     I2F instructions. */
  register("marlin-lop3", (fig) => {
    const WORDS = [0x73A5C192, 0xF840D261, 0x19E28B47];
    let word = WORDS[0], pair = 0, signed = false, player = null;
    const STEPS = [
      { st: 0, cap: "One 32-bit register holds **8 packed INT4 weights** (`w7..w0`). Click any nibble to change it; we unpack two weights at once into a single 32-bit `half2` register." },
      { st: 1, cap: "**`prmt.b32`** (plus shift for odd pairs) places the chosen pair **`(w_hi, w_lo)`** directly into bits `[19:16]` and `[3:0]` in a single cycle." },
      { st: 2, cap: "**`lop3.b32 d, a, 0x000F000F, 0x64006400, 0xEA`** evaluates **`(A & B) | C`** in 1 cycle, injecting IEEE-754 FP16 exponent **`0x6400` (1024.0)** so each nibble becomes **`1024.0 + w`**." },
      { st: 3, paper: true, cap: "**`sub.f16x2`** subtracts the constant bias (`1024.0` unsigned or `1032.0` signed) in the FP16 pipe, yielding exact **`half2`** weights with **zero `I2F` instructions**." },
    ];
    const ui = frame(fig, { title: "Marlin INT4 → FP16 register alchemy (prmt + lop3 + sub.f16x2)" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 556 : 416;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function decode() {
      const nib = range(8, (i) => (word >>> (4 * i)) & 0xf); // nib[0] = LSB w0 .. nib[7] = MSB w7
      const wLo = nib[pair], wHi = nib[pair + 4];
      const aligned = ((wHi << 16) | wLo) >>> 0;
      const mask = 0x000F000F, exp = 0x64006400;
      const lop3 = ((aligned & mask) | exp) >>> 0; // truth table 0xEA = (A & B) | C
      const bias = signed ? 1032 : 1024;
      const biasHex = signed ? 0x64086408 : 0x64006400;
      const fLo = 1024 + wLo - bias, fHi = 1024 + wHi - bias;
      return { nib, wLo, wHi, aligned, lop3, bias, biasHex, fLo, fHi };
    }

    function draw(f, instant) {
      const d = decode(), st = f.st, L = [];
      const text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.38, ease: "io" };

      // Top: 32-bit packed register `q` as 8 clickable INT4 nibbles (MSB w7 left -> LSB w0 right).
      const NW = small ? 46 : 74, NH = 36, NX0 = (W - 8 * (NW + 4)) / 2;
      text("qh", NX0, 14, `Packed 32-bit register q = 0x${hex(word, 8)} (click any INT4 nibble to edit)`, { a: "start", f: small ? 10.5 : 12, c: "is-strong" });
      for (let pos = 0; pos < 8; pos++) {
        const i = 7 - pos; // w7..w0 left-to-right
        const isHi = i === pair + 4, isLo = i === pair;
        const c = isHi ? "is-c0 is-f" : isLo ? "is-c5 is-f" : "is-slot";
        L.push({
          k: `nib${i}`, t: "cell", x: NX0 + pos * (NW + 4) + NW / 2, y: 46, w: NW, h: NH, r: 6,
          s: small ? `${hex(d.nib[i], 1)}` : `w${i}=${d.nib[i]}`, sub: bin(d.nib[i], 4),
          f: 12, c: `${c} is-mono is-pick`, g: isHi || isLo ? 0.25 : 0,
          say: `Weight w${i} = ${d.nib[i]} (0x${hex(d.nib[i], 1)}), click to increment`,
        });
      }

      // Middle: 3-stage bit-level alchemy pipeline.
      const MY = 114, halfW = small ? 186 : 368;
      const drawHalfBits = (prefix, x0, y, val16, wNib, col, active, showExp) => {
        const parts = [
          { lbl: "S", bits: "0", w: small ? 18 : 30, c: showExp ? "is-c7" : "is-slot" },
          { lbl: "Exp (2¹⁰)", bits: showExp ? "11001" : "00000", w: small ? 56 : 112, c: showExp ? "is-c3 is-f" : "is-slot" },
          { lbl: "Mant[9:4]", bits: "000000", w: small ? 58 : 122, c: "is-slot" },
          { lbl: "INT4", bits: bin(wNib, 4), w: small ? 50 : 96, c: `${col} is-f` },
        ];
        let cx = x0;
        parts.forEach((p, idx) => {
          L.push({
            k: `${prefix}${idx}`, t: "cell", x: cx + p.w / 2, y, w: p.w - 2, h: 30, r: 4,
            s: p.bits, sub: small && idx === 2 ? "" : p.lbl, f: small ? 9.5 : 11,
            c: `${p.c} is-mono`, o: active ? 1 : 0.28, ...move,
          });
          cx += p.w;
        });
        text(`${prefix}h`, x0 + halfW - 4, y - 22, `0x${hex(val16, 4)}`, { a: "end", f: 10.5, c: "is-code", o: active ? 1 : 0.35 });
      };

      const XHI = small ? 18 : 44, XLO = small ? 226 : 448;
      // Stage 1: prmt.b32 aligned register.
      text("s1t", XHI, MY - 22, `1. prmt.b32 (align w${pair + 4}, w${pair} to bits [19:16] & [3:0])`, { a: "start", f: small ? 10 : 11.5, c: st === 1 ? "is-cur is-strong" : "is-strong" });
      drawHalfBits("p1h", XHI, MY + 8, d.wHi, d.wHi, "is-c0", st >= 1, false);
      drawHalfBits("p1l", XLO, MY + 8, d.wLo, d.wLo, "is-c5", st >= 1, false);

      // Stage 2: lop3.b32 (0xEA = (A & B) | C).
      const Y2 = MY + 88;
      text("s2t", XHI, Y2 - 22, "2. lop3.b32 imm=0xEA: (A & 0x000F000F) | 0x64006400", { a: "start", f: small ? 9.5 : 11.5, c: st === 2 ? "is-c3 is-strong" : "is-strong" });
      drawHalfBits("p2h", XHI, Y2 + 8, 0x6400 | d.wHi, d.wHi, "is-c0", st >= 2, true);
      drawHalfBits("p2l", XLO, Y2 + 8, 0x6400 | d.wLo, d.wLo, "is-c5", st >= 2, true);
      if (st >= 2) {
        text("v2h", XHI + halfW / 2, Y2 + 42, `FP16 = ${1024 + d.wHi}.0`, { f: 11, c: "is-c0 is-code" });
        text("v2l", XLO + halfW / 2, Y2 + 42, `FP16 = ${1024 + d.wLo}.0`, { f: 11, c: "is-c5 is-code" });
      }

      // Stage 3: sub.f16x2 bias removal -> final exact half2.
      const Y3 = Y2 + 96;
      text("s3t", XHI, Y3 - 22, `3. sub.f16x2 (subtract 0x${hex(d.biasHex, 8)} = ${d.bias}.0) — ZERO I2F!`, { a: "start", f: small ? 10 : 11.5, c: st >= 3 ? "is-ok is-strong" : "is-strong" });
      L.push(
        { k: "out-hi", t: "cell", x: XHI + halfW / 2, y: Y3 + 12, w: halfW - 6, h: 40, r: 7, s: st >= 3 ? `hi16 = ${num(d.fHi)}.0 (FP16)` : "pending sub.f16x2", sub: st >= 3 ? `${1024 + d.wHi}.0 − ${d.bias}.0` : "", f: small ? 11.5 : 13, c: `${st >= 3 ? "is-ok is-f" : "is-slot"} is-mono`, g: st >= 3 ? 0.3 : 0, ...move },
        { k: "out-lo", t: "cell", x: XLO + halfW / 2, y: Y3 + 12, w: halfW - 6, h: 40, r: 7, s: st >= 3 ? `lo16 = ${num(d.fLo)}.0 (FP16)` : "pending sub.f16x2", sub: st >= 3 ? `${1024 + d.wLo}.0 − ${d.bias}.0` : "", f: small ? 11.5 : 13, c: `${st >= 3 ? "is-ok is-f" : "is-slot"} is-mono`, g: st >= 3 ? 0.3 : 0, ...move }
      );

      // Truth table verification footer.
      L.push({ k: "lut-note", t: "cell", x: W / 2, y: H - 26, w: W - 44, h: 28, r: 6, s: small ? "0xEA = (0xF0 & 0xCC) | 0xAA = (A&B)|C" : "PTX truth table 0xEA: (ta=0xF0 & tb=0xCC) | tc=0xAA = 0xC0 | 0xAA = 0xEA → 1 cycle, 0 I2F", f: small ? 10 : 11, c: "is-c3 is-mono" });

      board.draw(L, instant);
      show([
        ["pair", `(w${pair + 4}=${d.wHi}, w${pair}=${d.wLo})`],
        ["lop3 hex", `0x${hex(d.lop3, 8)}`],
        ["FP16 out", `(${num(d.fHi)}.0, ${num(d.fLo)}.0)`, "is-ok"],
        ["I2F ops", "0", "is-ok"],
      ]);
      ui.setCaption(STEPS[st].cap);
    }

    player = film(fig, STEPS, 2000, draw, (f) => f.cap);
    const T = tools(ui);
    T.toggle("Word", WORDS.map((w0) => [w0, `0x${hex(w0, 8)}`]), word, (v) => { word = v; draw(STEPS[player.i], false); });
    T.toggle("Pair", [[0, "(w4,w0)"], [1, "(w5,w1)"], [2, "(w6,w2)"], [3, "(w7,w3)"]], pair, (v) => { pair = v; draw(STEPS[player.i], false); });
    T.toggle("Bias", [[false, "Unsigned (−1024)"], [true, "Signed (−1032)"]], signed, (v) => { signed = v; draw(STEPS[player.i], false); });
    board.pick((k) => {
      if (!k.startsWith("nib")) return;
      player.touched = true; player.pause();
      const i = +k.slice(3), cur = (word >>> (4 * i)) & 0xf, next = (cur + 1) & 0xf;
      word = ((word & ~(0xf << (4 * i))) | (next << (4 * i))) >>> 0;
      draw(STEPS[player.i], false);
    });
    if (reduced.matches) player.go(STEPS.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- fa4-exp2 */
  /* SFU vs FMA asymmetric-scaling & FlashAttention-4 degree-3 minimax Horner
     polynomial exp2 visualiser across Ampere/Ada, Hopper, and Blackwell
     B200/B300 tensor-to-SFU ratios. */
  register("fa4-exp2", (fig) => {
    const ARCHS = {
      ampere: { name: "Ampere / Ada", ratio: "64 : 1", mmaCyc: 2048, sfuCyc: 1024, fmaFull: 640 },
      hopper: { name: "Hopper H100", ratio: "128 : 1", mmaCyc: 1024, sfuCyc: 1024, fmaFull: 640 },
      blackwell: { name: "Blackwell B200/B300", ratio: "256 : 1", mmaCyc: 512, sfuCyc: 1024, fmaFull: 640 },
    };
    // Degree-3 minimax Horner polynomial for 2^f on f in [0, 1]: max |err| < 1.5e-4 (< BF16 ULP).
    const C0 = 0.999925, C1 = 0.695833, C2 = 0.226067, C3 = 0.078024;
    const polyExp2 = (f) => C0 + f * (C1 + f * (C2 + f * C3));

    let arch = "blackwell", fmaShare = 62;
    const ui = frame(fig, { title: "Asymmetric SFU scaling & FlashAttention-4 polynomial exp2" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 556 : 396;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function draw(instant) {
      const a = ARCHS[arch], s = fmaShare / 100, L = [];
      const text = (k, x, y, str, m) => L.push({ k, t: "text", x, y, s: str, ...m });
      const move = { time: 0.32, ease: "io" };

      const sfuTime = Math.round((1 - s) * a.sfuCyc);
      const fmaTime = Math.round(s * a.fmaFull);
      const expTime = Math.max(sfuTime, fmaTime);
      const tileTime = Math.max(a.mmaCyc, expTime);
      const sfuBound = expTime > a.mmaCyc;

      // Left / Top: SM Pipe Cycle Budget (128×128 tile, 16,384 exp2 ops).
      const PX = small ? 18 : 22, PY = 38, PW = small ? 394 : 408;
      text("ph", PX, 14, `${a.name} SM pipes per 128×128 tile (TC:SFU = ${a.ratio})`, { a: "start", f: small ? 11 : 12, c: "is-strong" });
      L.push({ k: "pbox", t: "area", x: PX, y: PY, w: PW, h: small ? 228 : 292, r: 8, c: sfuBound ? "is-bad" : "is-ok" });

      const MAXC = 2200, barW = PW - (small ? 112 : 122), BX = PX + 16;
      const pipes = [
        { k: "mma", lbl: "Tensor Core MMA", sub: "QKᵀ + PV", v: a.mmaCyc, c: "is-c5" },
        { k: "sfu", lbl: `SFU ex2.approx (${100 - fmaShare}%)`, sub: "16 ops/cyc", v: sfuTime, c: sfuTime > a.mmaCyc ? "is-bad" : "is-c0" },
        { k: "fma", lbl: `FMA Horner poly (${fmaShare}%)`, sub: "128 ops/cyc", v: fmaTime, c: fmaTime > a.mmaCyc ? "is-c3" : "is-c2" },
        { k: "tot", lbl: "Critical path (max pipe)", sub: sfuBound ? "exp2 throttled!" : "MMA bound", v: tileTime, c: sfuBound ? "is-bad" : "is-ok" },
      ];
      const stepY = small ? 50 : 62;
      pipes.forEach((p, i) => {
        const y = PY + 26 + i * stepY;
        text(`pl${i}`, BX, y - 10, p.lbl, { a: "start", f: small ? 10.5 : 11.5, c: i === 3 ? "is-strong" : "" });
        L.push(
          { k: `pt${i}`, t: "area", x: BX, y, w: barW, h: 18, r: 4, c: "is-soft" },
          { k: `pv${i}`, t: "area", x: BX, y, w: Math.max(2, (barW * p.v) / MAXC), h: 18, r: 4, c: `${p.c} bd-solid`, ...move }
        );
        text(`pn${i}`, BX + barW + 8, y + 9, `${comma(p.v)} cyc`, { a: "start", f: 11.5, c: `is-num ${p.c === "is-bad" ? "is-bad" : p.c === "is-ok" ? "is-ok" : ""}` });
      });
      // Vertical Tensor Core budget line across SFU & FMA bars.
      const mmaX = BX + (barW * a.mmaCyc) / MAXC;
      L.push({ k: "mref", t: "line", x: mmaX, y: PY + 14, x2: mmaX, y2: PY + (small ? 216 : 272), c: "is-c5 is-dash", w: 1.5, ...move });

      // Right / Bottom: Degree-3 Horner Polynomial 2^f vs Exact + Residual Error.
      const CX = small ? 52 : 482, CY = small ? 314 : 46, CW = small ? 356 : 352, CH = small ? 156 : 186;
      const A = chart({ k: "exp", x: CX, y: CY, w: CW, h: CH, xs: [0, 1], ys: [1, 2.05], xt: [0, 0.25, 0.5, 0.75, 1], yt: [1, 1.5, 2], xf: (v) => fixed(v, 2), yf: (v) => fixed(v, 1), xname: "fractional mantissa f ∈ [0, 1]", yname: "2ᶠ vs. degree-3 Horner p(f)" });
      L.push(...A.shapes);

      const N = 40;
      const exactPts = range(N + 1, (i) => { const u = i / N; return [A.X(u), A.Y(Math.pow(2, u))]; });
      const polyPts = range(N + 1, (i) => { const u = i / N; return [A.X(u), A.Y(polyExp2(u))]; });
      L.push(
        ...curve("ex", exactPts, "is-c5 is-bold", { w: 2.8, o: 0.65 }),
        ...curve("po", polyPts, "is-c2 is-dash is-bold", { w: 2.2, g: 0.2 })
      );
      text("leg-ex", CX + 12, CY + 14, "exact 2ᶠ", { a: "start", f: 11, c: "is-c5 is-strong" });
      text("leg-po", CX + 12, CY + 30, "Horner p(f) = c0+f(c1+f(c2+f·c3))", { a: "start", f: 10.5, c: "is-c2 is-strong" });

      // Compact magnified error strip below the curve.
      const EY = CY + CH + 48, EH = 42;
      L.push({ k: "ebg", t: "area", x: CX, y: EY, w: CW, h: EH, r: 6, c: "is-soft" });
      const midY = EY + EH / 2;
      L.push({ k: "e0", t: "line", x: CX, y: midY, x2: CX + CW, y2: midY, c: "is-hair" });
      const errPts = range(N + 1, (i) => {
        const u = i / N, err = polyExp2(u) - Math.pow(2, u); // ~±1.5e-4
        return [CX + u * CW, midY - (err / 0.00025) * (EH / 2 - 4)];
      });
      L.push(...curve("err", errPts, "is-c3 is-bold", { w: 2 }));
      text("et", CX + 8, EY + 9, "Residual |p(f)−2ᶠ| < 1.5×10⁻⁴ (≪ BF16 ULP 3.9×10⁻³)", { a: "start", f: small ? 9.5 : 10, c: "is-c3 is-strong" });

      board.draw(L, instant);
      const speedup = Math.max(a.mmaCyc, a.sfuCyc) / tileTime;
      show([
        ["TC : SFU", a.ratio],
        ["MMA", `${comma(a.mmaCyc)} cyc`],
        ["exp2", `${comma(expTime)} cyc`, sfuBound ? "is-bad" : "is-ok"],
        ["status", sfuBound ? "SFU/FMA throttled" : `MMA bound (${fixed(speedup, 2)}×)`, sfuBound ? "is-bad" : "is-ok"],
      ]);
      ui.setCaption(arch === "blackwell" && fmaShare === 0
        ? `On **Blackwell B200/B300** (TC:SFU **256:1**), hardware \`ex2.approx\` takes **${comma(sfuTime)} cycles** while Tensor Cores finish in **${comma(a.mmaCyc)} cycles** — leaving the matrix units stalled half the time.`
        : !sfuBound
          ? `Offloading **${fmaShare}%** of \`exp2\` to the 128-wide **FMA pipe** via a 3-FMA Horner polynomial cuts \`exp2\` time to **${comma(expTime)} cycles**, completely hiding it under **${comma(a.mmaCyc)}-cycle** Tensor Core MMA (${fixed(speedup, 2)}× faster than pure SFU).`
          : `At **${fmaShare}%** FMA offload on **${a.name}**, \`exp2\` takes **${comma(expTime)} cycles** vs. **${comma(a.mmaCyc)} cycles** of MMA. Balancing around **~62% FMA / 38% SFU** runs both pipes concurrently.`);
    }

    const T = tools(ui);
    T.toggle("GPU", [["ampere", "Ampere / Ada (64:1)"], ["hopper", "Hopper (128:1)"], ["blackwell", "Blackwell B200/B300 (256:1)"]], arch, (v) => { arch = v; draw(false); });
    const sl = T.slider("FMA offload", { min: 0, max: 100, step: 2, value: fmaShare, format: (v) => `${v}%` }, (v) => { fmaShare = v; draw(false); });
    T.button("Pure SFU (0%)", () => { fmaShare = 0; sl.set(0); draw(false); });
    T.button("FA4 Optimal (62%)", () => { fmaShare = 62; sl.set(62); draw(false); });
    T.button("Pure FMA (100%)", () => { fmaShare = 100; sl.set(100); draw(false); });
    draw(true);
  });

  /* ============================================================== WEEK 55 */

  /* ---------------------------------------------------------- xor-swizzle */
  /* 32-bank shared-memory layout explorer: toggle Naive Row-Major (8-way bank
     conflicts on ldmatrix column reads) vs XOR Swizzle (col ^ row, literally
     0 bank conflicts across all 32 banks!), clicking any tile cell to inspect. */
  register("xor-swizzle", (fig) => {
    const BANK_C = ["is-c5", "is-c1", "is-c2", "is-c6", "is-c3", "is-c0", "is-c4", "is-c7"];
    let swizzle = true, access = "col", selR = 2, selC = 3;
    const ui = frame(fig, { title: "32-bank shared-memory layout: naive vs. XOR swizzle (col ^ row)" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 548 : 418;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function draw(instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.34, ease: "io" };
      const physCol = (r, c) => (swizzle ? c ^ r : c);

      // Count bank hits across all 32 shared-memory banks for the selected access.
      const bankHits = Array(32).fill(0);
      for (let i = 0; i < 8; i++) {
        const r = access === "col" ? i : selR;
        const c = access === "col" ? selC : i;
        const bg = physCol(r, c);
        for (let b = 0; b < 4; b++) bankHits[bg * 4 + b]++;
      }
      const maxWay = Math.max(...bankHits);
      const activeBanks = bankHits.filter((h) => h > 0).length;

      // Left / Top: 8×8 shared-memory tile (each cell = 16 B = 4 banks = 8 FP16s).
      const GX = small ? 34 : 46, GY = 46, CW = small ? 44 : 46, CH = small ? 32 : 36;
      text("gh", GX, 16, `8×8 tile of 16B chunks (click any cell · ${swizzle ? "phys = col ^ row" : "phys = col"})`, { a: "start", f: small ? 10.5 : 12, c: "is-strong" });
      for (let c = 0; c < 8; c++) text(`ch${c}`, GX + (c + 0.5) * CW, GY - 10, `c${c}`, { f: 10.5, c: access === "col" && c === selC ? "is-cur is-strong" : "is-tick" });
      for (let r = 0; r < 8; r++) text(`rh${r}`, GX - 10, GY + (r + 0.5) * CH, `r${r}`, { a: "end", f: 10.5, c: access === "row" && r === selR ? "is-cur is-strong" : "is-tick" });

      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const bg = physCol(r, c), b0 = bg * 4, b1 = b0 + 3;
          const inSel = access === "col" ? c === selC : r === selR;
          const isCur = r === selR && c === selC;
          const x = GX + (c + 0.5) * CW, y = GY + (r + 0.5) * CH;
          L.push({
            k: `t${r}-${c}`, t: "cell", x, y, w: CW - 3, h: CH - 3, r: 5,
            s: `B${b0}–${b1}`, f: small ? 9.5 : 10,
            c: `${BANK_C[bg]} ${inSel ? "is-f" : ""} ${isCur ? "is-thick" : ""} is-mono is-pick`,
            o: inSel ? 1 : 0.42, g: isCur ? 0.35 : inSel ? 0.14 : 0, z: isCur ? 0.6 : 0,
            say: `Tile row ${r} col ${c}, physical slot ${bg}, banks ${b0} to ${b1}`, ...move,
          });
        }
      }

      // Highlight frame around selected row or column.
      if (access === "col") {
        L.push({ k: "hl", t: "area", x: GX + selC * CW - 1, y: GY - 2, w: CW + 2, h: 8 * CH + 4, r: 6, c: `${maxWay > 1 ? "is-bad" : "is-ok"} is-line`, ...move });
      } else {
        L.push({ k: "hl", t: "area", x: GX - 2, y: GY + selR * CH - 1, w: 8 * CW + 4, h: CH + 2, r: 6, c: `${maxWay > 1 ? "is-bad" : "is-ok"} is-line`, ...move });
      }

      // Right / Bottom: 32 Shared-Memory Banks hit histogram + address formula card.
      const BX = small ? 18 : 448, BY = small ? 326 : 46, BW = small ? 394 : 392;
      text("bh", BX, BY - 16, `32 shared-memory banks (0–31) — ${maxWay === 1 ? "0 bank conflicts!" : `${maxWay}-way bank conflict!`}`, { a: "start", f: small ? 11 : 12, c: maxWay === 1 ? "is-ok is-strong" : "is-bad is-strong" });
      const histH = small ? 124 : 186;
      L.push({ k: "hbg", t: "area", x: BX, y: BY, w: BW, h: histH, r: 8, c: maxWay === 1 ? "is-ok" : "is-bad" });
      const bw = (BW - 24) / 32, baseY = BY + histH - 24, maxBarH = histH - 46;
      for (let b = 0; b < 32; b++) {
        const hits = bankHits[b], h = (hits / 8) * maxBarH, x = BX + 12 + b * bw;
        const c = hits === 0 ? "is-slot" : hits === 1 ? "is-ok bd-solid" : "is-bad bd-solid";
        L.push({ k: `bk${b}`, t: "area", x: x + 1, y: baseY - Math.max(3, h), w: Math.max(2, bw - 2), h: Math.max(3, h), r: 2, c, ...move });
        if (b % 4 === 0) text(`bkt${b}`, x + bw * 2, baseY + 12, `${b}`, { f: 9.5, c: "is-tick" });
      }
      text("bky", BX + BW - 10, BY + 14, `peak: ${maxWay}-way`, { a: "end", f: 11, c: maxWay === 1 ? "is-ok is-strong" : "is-bad is-strong" });

      // Formula & selected cell readout card.
      const FY = BY + histH + 16, pSel = physCol(selR, selC);
      L.push({ k: "fcard", t: "area", x: BX, y: FY, w: BW, h: small ? 72 : 86, r: 8, c: "is-soft" });
      text("f1", BX + 14, FY + 20, `Selected (row=${selR}, col=${selC}):`, { a: "start", f: 11.5, c: "is-strong" });
      text("f2", BX + 14, FY + 42, swizzle ? `phys_col = ${selC} ^ ${selR} = ${pSel}  →  banks ${pSel * 4}..${pSel * 4 + 3}` : `phys_col = ${selC} (unswizzled)  →  banks ${selC * 4}..${selC * 4 + 3}`, { a: "start", f: small ? 10.5 : 11.5, c: "is-code" });
      if (!small) text("f3", BX + 14, FY + 66, swizzle ? "Both row (c^r) and column (c^r) sweep all 8 bank groups → 32/32 banks active." : "Column read hits the SAME 4 banks 8 times → 8× serialized SMEM stall!", { a: "start", f: 11, c: swizzle ? "is-ok" : "is-bad" });

      board.draw(L, instant);
      show([
        ["cell", `(r${selR}, c${selC})`],
        ["phys slot", `${pSel} (B${pSel * 4}–${pSel * 4 + 3})`],
        ["active banks", `${activeBanks} / 32`],
        ["conflicts", maxWay === 1 ? "0 (1-way)" : `${maxWay}-way stall`, maxWay === 1 ? "is-ok" : "is-bad"],
      ]);
      ui.setCaption(swizzle
        ? `With **XOR swizzling (\`col ^ row\`)**, ${access === "col" ? `reading column **c${selC}** across rows 0–7` : `reading row **r${selR}** across cols 0–7`} visits a bijection of all **8 bank groups** — engaging all **32 banks** with **0 bank conflicts**.`
        : access === "col"
          ? `In **Naive Row-Major**, reading column **c${selC}** (\`ldmatrix.trans\`) sends all 8 rows to the **same 4 banks (${selC * 4}–${selC * 4 + 3})**, causing an **8-way bank conflict** (8× stall).`
          : `In **Naive Row-Major**, row writes hit all 32 banks cleanly, but switching to **Column read (\`ldmatrix.trans\`)** exposes an **8-way bank conflict**.`);
    }

    const T = tools(ui);
    T.toggle("Layout", [[false, "Naive Row-Major"], [true, "XOR Swizzle (col ^ row)"]], swizzle, (v) => { swizzle = v; draw(false); });
    T.toggle("Access", [["col", "Column read (ldmatrix)"], ["row", "Row read (cp.async)"]], access, (v) => { access = v; draw(false); });
    board.pick((k) => {
      if (k[0] !== "t") return;
      const [r, c] = k.slice(1).split("-").map(Number);
      selR = r; selC = c;
      draw(false);
    });
    draw(true);
  });

  /* ---------------------------------------------------------- moe-grouped */
  /* Contiguous MoE Grouped GEMM vs Naive Per-Expert Launch timeline: toggle
     number of experts (8 / 32 / 64) and token routing skew, watching host
     launch bubbles and wave-quantization SM tails vanish. */
  register("moe-grouped", (fig) => {
    const EXP_C = ["is-c5", "is-c0", "is-c2", "is-c1", "is-c3", "is-c6"];
    let grouped = true, experts = 32, skewed = true;
    const ui = frame(fig, { title: "Contiguous MoE Grouped GEMM vs. naive per-expert launches" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 506 : 412;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function simulate() {
      // Simulate representative batch of 64 tiles distributed across E experts on 8 SM lanes.
      // Scale launch gap realistically by expert count (4.5 µs per expert launch).
      const SMs = 8, totalTiles = 48;
      // Display the first `showE` experts individually (grouped visual window) while computing exact full-E stats!
      const showE = Math.min(experts, 8);
      const weights = range(experts, (e) => (skewed ? 1 / Math.pow(e + 1, 0.9) : 1));
      const wSum = weights.reduce((a, b) => a + b, 0);
      const tilesPerE = weights.map((w) => Math.max(1, Math.round((totalTiles * w) / wSum)));
      const tileUs = 3.2, launchUs = 4.5;

      // Exact aggregate timing across ALL `experts`:
      let naiveWork = 0, naiveTime = 0;
      tilesPerE.forEach((nt) => {
        const waves = Math.ceil(nt / SMs);
        naiveWork += nt * tileUs;
        naiveTime += launchUs + waves * tileUs;
      });
      const totalAllTiles = tilesPerE.reduce((a, b) => a + b, 0);
      const grpTime = launchUs + Math.ceil(totalAllTiles / SMs) * tileUs;
      const naiveUtil = Math.round((100 * naiveWork) / (naiveTime * SMs));
      const grpUtil = Math.round((100 * naiveWork) / (grpTime * SMs));

      // Visual timeline blocks for the first `showE` experts on 8 SM lanes.
      const visTiles = tilesPerE.slice(0, showE).map((nt, e) => ({ e, nt: Math.max(1, Math.min(12, Math.round((nt * 28) / Math.max(8, tilesPerE.slice(0, showE).reduce((a, b) => a + b, 0))))) }));
      const blocks = [], bubbles = [];
      let visMaxT = 0;
      if (!grouped) {
        let t = 0;
        visTiles.forEach(({ e, nt }) => {
          bubbles.push({ x0: t, x1: t + launchUs, e });
          t += launchUs;
          const waves = Math.ceil(nt / SMs);
          for (let k = 0; k < nt; k++) {
            const sm = k % SMs, wv = Math.floor(k / SMs);
            blocks.push({ sm, x0: t + wv * tileUs, x1: t + (wv + 1) * tileUs, e });
          }
          t += waves * tileUs;
        });
        visMaxT = t;
      } else {
        bubbles.push({ x0: 0, x1: launchUs, e: 0 });
        const smNext = Array(SMs).fill(launchUs);
        visTiles.forEach(({ e, nt }) => {
          for (let k = 0; k < nt; k++) {
            let best = 0;
            for (let s = 1; s < SMs; s++) if (smNext[s] < smNext[best]) best = s;
            blocks.push({ sm: best, x0: smNext[best], x1: smNext[best] + tileUs, e });
            smNext[best] += tileUs;
          }
        });
        visMaxT = Math.max(...smNext);
      }
      // Common reference x-axis max (naive visual duration) so shrinking time is dramatic!
      let naiveVisMax = 0;
      visTiles.forEach(({ nt }) => { naiveVisMax += launchUs + Math.ceil(nt / SMs) * tileUs; });
      return { visTiles, blocks, bubbles, visMaxT, naiveVisMax, naiveTime, grpTime, naiveUtil, grpUtil, totalAllTiles };
    }

    function draw(instant) {
      const sim = simulate(), L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.4, ease: "io" };

      // Top strip: Contiguous M-packed token buffer with expert offsets.
      const BX = small ? 18 : 66, BW = W - (small ? 36 : 92), TY = 36;
      text("th", BX, 14, grouped ? `Contiguous M-packed buffer (${experts} experts, 1 persistent kernel)` : `Separate per-expert buffers (${experts} individual kernel launches)`, { a: "start", f: small ? 10.5 : 12, c: "is-strong" });
      const totVis = sim.visTiles.reduce((a, b) => a + b.nt, 0);
      let acc = 0;
      sim.visTiles.forEach(({ e, nt }) => {
        const w = (nt / totVis) * BW - (grouped ? 1 : 5);
        const x = BX + (acc / totVis) * BW;
        L.push({ k: `tok${e}`, t: "cell", x: x + w / 2, y: TY + 14, w: Math.max(8, w), h: 24, r: 4, s: w > 28 ? `E${e}` : "", f: 10, c: `${EXP_C[e % EXP_C.length]} is-f is-mono`, ...move });
        acc += nt;
      });

      // Main 8-SM execution timeline.
      const LY = 96, ROW = small ? 34 : 30, SMs = 8;
      const X = (t) => BX + (t / sim.naiveVisMax) * BW;
      text("smh", BX, LY - 14, grouped ? "Persistent tile queue across SMs (zero inter-expert gaps)" : "SM timeline: red host launch gaps + idle wave-quantization tails", { a: "start", f: small ? 10.5 : 11.5, c: grouped ? "is-ok is-strong" : "is-bad is-strong" });
      for (let s = 0; s < SMs; s++) {
        const y = LY + s * ROW + ROW / 2;
        L.push({ k: `smbg${s}`, t: "area", x: BX, y: y - ROW / 2 + 2, w: BW, h: ROW - 4, r: 4, c: "is-soft" });
        text(`sml${s}`, BX - 8, y, small ? `S${s}` : `SM ${s}`, { a: "end", f: 10.5, c: "is-tick" });
      }
      // Launch bubbles.
      sim.bubbles.forEach((b, i) => {
        const x0 = X(b.x0), x1 = X(b.x1);
        L.push({ k: `bub${i}`, t: "area", x: x0, y: LY + 2, w: Math.max(2, x1 - x0 - 1), h: SMs * ROW - 4, r: 3, c: "is-bad is-soft", o: 0.7, ...move });
      });
      // Expert compute tiles.
      sim.blocks.forEach((b, i) => {
        const x0 = X(b.x0), x1 = X(b.x1), y = LY + b.sm * ROW + ROW / 2;
        L.push({ k: `blk${i}`, t: "cell", x: (x0 + x1) / 2, y, w: Math.max(3, x1 - x0 - 1.5), h: ROW - 7, r: 3, s: x1 - x0 > 22 ? `E${b.e}` : "", f: 9.5, c: `${EXP_C[b.e % EXP_C.length]} is-f is-mono`, ...move });
      });
      // Completion cursor line.
      const endX = X(sim.visMaxT);
      L.push({ k: "done-l", t: "line", x: endX, y: LY - 4, x2: endX, y2: LY + SMs * ROW + 6, c: grouped ? "is-ok is-bold" : "is-bad is-bold", ...move });
      text("done-t", Math.min(endX, BX + BW - 42), LY + SMs * ROW + 18, grouped ? `Done (${fixed(sim.naiveTime / sim.grpTime, 1)}× faster!)` : "End of naive chain", { f: 11, c: grouped ? "is-ok is-strong" : "is-bad is-strong", ...move });

      // Bottom time axis label.
      text("ax0", BX, LY + SMs * ROW + 18, "0 µs", { a: "start", f: 10.5, c: "is-tick" });
      text("ax1", BX + BW, LY + SMs * ROW + 36, `Full ${experts}-expert layer: ${Math.round(sim.grpTime)} µs grouped vs. ${Math.round(sim.naiveTime)} µs naive`, { a: "end", f: 11, c: "is-code" });

      board.draw(L, instant);
      const launches = grouped ? 1 : experts;
      const bubbleTax = grouped ? Math.round((100 * 4.5) / sim.grpTime) : Math.round((100 * experts * 4.5) / sim.naiveTime);
      const util = grouped ? sim.grpUtil : sim.naiveUtil;
      const speedup = sim.naiveTime / sim.grpTime;
      show([
        ["launches", String(launches), grouped ? "is-ok" : "is-bad"],
        ["SM util", `${util}%`, util >= 80 ? "is-ok" : "is-bad"],
        ["launch tax", `${bubbleTax}%`, bubbleTax > 25 ? "is-bad" : "is-ok"],
        ["time", `${Math.round(grouped ? sim.grpTime : sim.naiveTime)} µs (${fixed(speedup, 1)}×)`, grouped ? "is-ok" : ""],
      ]);
      ui.setCaption(grouped
        ? `Packing all **${experts} experts** contiguously along **M** lets a **single persistent kernel** feed tiles back-to-back across all SMs — cutting launch tax to **${bubbleTax}%**, raising SM utilization to **${util}%**, and speeding up the layer by **${fixed(speedup, 1)}×**.`
        : `Launching **${experts} separate kernels**${skewed ? " under skewed Zipf routing" : ""} injects **${experts} host launch bubbles** plus severe wave-quantization tails on tiny experts, dropping SM utilization to **${util}%**.`);
    }

    const T = tools(ui);
    T.toggle("Kernel", [[false, "Naive (E launches)"], [true, "Contiguous Grouped (1 launch)"]], grouped, (v) => { grouped = v; draw(false); });
    T.toggle("Experts E", [[8, "8"], [32, "32"], [64, "64"]], experts, (v) => { experts = v; draw(false); });
    T.toggle("Routing", [[false, "Balanced"], [true, "Skewed (Zipf)"]], skewed, (v) => { skewed = v; draw(false); });
    draw(true);
  });

  /* ============================================================== WEEK 56 */

  /* ------------------------------------------------------------ b300-tmem */
  /* Blackwell B200/B300 tcgen05.mma + 256 KB TMEM + cta_group::2 architecture
     diagram vs Hopper wgmma (128 threads, accumulators in RF). */
  register("b300-tmem", (fig) => {
    let arch = "blackwell", ctaGroup = 2, prec = "nvfp4";
    const ui = frame(fig, { title: "Blackwell tcgen05.mma + 256 KB TMEM vs. Hopper wgmma" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 548 : 422;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function draw(instant) {
      const bw = arch === "blackwell", coop = bw && ctaGroup === 2;
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.38, ease: "io" };

      const rfPct = bw ? 22 : 84;
      const rfRegs = bw ? 36 : 168;
      const tmemKB = bw ? 256 : 0;
      const issueThd = bw ? 1 : 128;
      const bShare = coop ? "50% (shared via DSMEM)" : "100% (duplicated)";
      const tileLbl = coop ? "256×256 MMA (2-CTA)" : bw ? "128×256 MMA (1-CTA)" : "64×256 wgmma";

      // Draw two CTAs (CTA 0 on SM 0, CTA 1 on SM 1) side-by-side on desktop (stacked on narrow).
      const CW = small ? 394 : 368, CH = small ? 196 : 292;
      const CTAS = small ? [{ x: 18, y: 26, id: 0 }, { x: 18, y: 256, id: 1 }] : [{ x: 24, y: 28, id: 0 }, { x: 468, y: 28, id: 1 }];

      CTAS.forEach(({ x, y, id }) => {
        L.push({ k: `cta${id}`, t: "area", x, y, w: CW, h: CH, r: 10, c: bw ? (coop ? "is-c2" : "is-c5") : "is-c0" });
        text(`ct${id}`, x + 12, y + 16, `SM ${id} · CTA ${id} (${bw ? (prec === "nvfp4" ? "B300 NVFP4" : "B200 BF16") : "Hopper H100"})`, { a: "start", f: small ? 11 : 12.5, c: "is-strong" });

        // Issuing threads visualization (16 representative dots for 4 warps = 128 threads).
        const ty = y + 40;
        text(`thl${id}`, x + 12, ty, bw ? "Issue: 1 thread (elect.sync)" : "Issue: 128 threads (warpgroup)", { a: "start", f: 10.5, c: bw ? "is-ok is-strong" : "is-c0 is-strong" });
        for (let d = 0; d < 16; d++) {
          const lit = !bw || (d === 0 && (!coop || id === 0));
          L.push({
            k: `td${id}-${d}`, t: "dot", x: x + (small ? 188 : 196) + d * (small ? 12 : 10), y: ty,
            r: lit && bw ? 5.2 : 3.5, c: lit ? (bw ? "is-cur is-f" : "is-c0 is-f") : "is-slot",
            g: lit && bw ? 0.4 : 0, ...move,
          });
        }

        // Register File (256 KB) pressure bar.
        const ry = y + (small ? 70 : 82), barW = CW - 24;
        text(`rfl${id}`, x + 12, ry - 10, `Register File (256 KB): ${rfRegs} regs/thd (${bw ? "accumulators offloaded!" : "accumulators pinned here!"})`, { a: "start", f: small ? 9.5 : 10.5, c: bw ? "is-c5" : "is-bad is-strong" });
        L.push(
          { k: `rft${id}`, t: "area", x: x + 12, y: ry, w: barW, h: small ? 22 : 30, r: 5, c: "is-soft" },
          { k: `rfv${id}`, t: "area", x: x + 12, y: ry, w: (barW * rfPct) / 100, h: small ? 22 : 30, r: 5, c: `${bw ? "is-c5" : "is-bad"} bd-solid`, ...move }
        );
        text(`rfm${id}`, bw ? x + 12 + (barW * rfPct) / 100 + 8 : x + 18, ry + (small ? 11 : 15), bw ? "36 regs: scalar + epilogue (78% free)" : "168 regs: MMA acc (spill risk!)", { a: "start", f: small ? 9.5 : 10.5, c: bw ? "is-strong" : "is-on-fill" });

        // Dedicated 256 KB TMEM block.
        const tmy = y + (small ? 112 : 144);
        text(`tml${id}`, x + 12, tmy - 10, bw ? "Tensor Memory (TMEM · 256 KB / SM): Accumulator home" : "Tensor Memory (TMEM): not present on Hopper", { a: "start", f: small ? 9.5 : 10.5, c: bw ? "is-ok is-strong" : "" });
        L.push({
          k: `tm${id}`, t: "cell", x: x + CW / 2, y: tmy + (small ? 15 : 22), w: barW, h: small ? 26 : 38, r: 6,
          s: bw ? `256 KB TMEM (128×512×32b) · ${prec === "nvfp4" ? "NVFP4 block-scaled acc" : "FP32 acc"}` : "No TMEM (all accumulators compete in RF)",
          f: small ? 9.5 : 11, c: bw ? "is-c2 is-f is-mono" : "is-ghost is-mono", g: bw ? 0.2 : 0, ...move,
        });

        // SMEM A + B tile allocation.
        const sy = y + (small ? 158 : 216), sh = small ? 26 : 44;
        const aW = barW * 0.46, bW = coop ? barW * 0.25 : barW * 0.50;
        L.push(
          { k: `sa${id}`, t: "cell", x: x + 12 + aW / 2, y: sy + sh / 2, w: aW - 3, h: sh, r: 5, s: `SMEM A${id}`, sub: small ? "" : "128×K", f: 10.5, c: "is-c5 is-f is-mono", ...move },
          { k: `sb${id}`, t: "cell", x: x + 16 + aW + bW / 2, y: sy + sh / 2, w: bW - 3, h: sh, r: 5, s: coop ? `B half ${id}` : "Full B", sub: small ? "" : coop ? "½ B load!" : "100% B", f: 10.5, c: `${coop ? "is-ok" : "is-c0"} is-f is-mono`, ...move }
        );
        if (coop) {
          const fw = barW - aW - bW - 8;
          L.push({ k: `sf${id}`, t: "cell", x: x + 20 + aW + bW + fw / 2, y: sy + sh / 2, w: fw, h: sh, r: 5, s: "freed", f: 9.5, c: "is-ghost is-mono" });
        }
      });

      // Cluster DSMEM bridge between CTA 0 and CTA 1.
      if (!small) {
        const bx1 = CTAS[0].x + CW + 2, bx2 = CTAS[1].x - 2, by = 238;
        L.push(
          { k: "br1", t: "line", x: bx1, y: by - 10, x2: bx2, y2: by - 10, head: 8, c: coop ? "is-ok is-bold" : "is-slot is-dash", o: coop ? 1 : 0.4, ...move },
          { k: "br2", t: "line", x: bx2, y: by + 10, x2: bx1, y2: by + 10, head: 8, c: coop ? "is-ok is-bold" : "is-slot is-dash", o: coop ? 1 : 0.4, ...move }
        );
        text("brt1", W / 2, by - 26, coop ? "cta_group::2" : "independent", { f: 10.5, c: coop ? "is-ok is-strong" : "is-tick" });
        text("brt2", W / 2, by + 26, coop ? "DSMEM B-share" : "no B share", { f: 10, c: coop ? "is-ok" : "is-tick" });
      } else if (coop) {
        L.push({ k: "nbr", t: "line", x: W / 2, y: 224, x2: W / 2, y2: 254, head: 7, c: "is-ok is-bold" });
        text("nbrt", W / 2 + 12, 239, "cta_group::2 DSMEM B-share (½ B traffic)", { a: "start", f: 10.5, c: "is-ok is-strong" });
      }

      // Bottom dataflow strip.
      const FY = small ? 488 : 360;
      const pipe = bw
        ? ["TMA → SMEM", "elect.sync (1 thd)", prec === "nvfp4" ? "tcgen05.mma (e2m1)" : "tcgen05.mma", "256 KB TMEM", "tcgen05.ld → Epilogue"]
        : ["TMA → SMEM", "wgmma (128 thd)", "RF Accumulators", "High RF Pressure", "Store C"];
      const pw = (W - 48) / pipe.length;
      pipe.forEach((p, i) => {
        const cx = 24 + (i + 0.5) * pw;
        L.push({ k: `pf${i}`, t: "cell", x: cx, y: FY, w: pw - 10, h: 32, r: 6, s: p, f: small ? 8.5 : 10.5, c: `${bw ? (i === 3 ? "is-c2 is-f" : "is-c5") : (i === 2 || i === 3 ? "is-bad" : "is-c0")} is-mono` });
        if (i < pipe.length - 1) L.push({ k: `pa${i}`, t: "line", x: cx + pw / 2 - 5, y: FY, x2: cx + pw / 2 + 5, y2: FY, head: 6, c: "is-c7" });
      });

      board.draw(L, instant);
      show([
        ["issue threads", String(issueThd), bw ? "is-ok" : ""],
        ["RF pressure", `${rfRegs} regs/thd`, bw ? "is-ok" : "is-bad"],
        ["TMEM", `${tmemKB} KB`],
        ["B traffic", bShare, coop ? "is-ok" : ""],
      ]);
      ui.setCaption(bw
        ? `On **Blackwell (${tileLbl})**, a **single elected thread** issues asynchronous \`tcgen05.mma\` into **256 KB of dedicated TMEM**, collapsing register pressure from **168 → 36 regs/thread**${coop ? " while **`cta_group::2`** halves B traffic across the 2-CTA cluster" : ""}.`
        : `On **Hopper \`wgmma\`**, all **128 threads** of a warpgroup issue collectively and pin accumulators directly in the **Register File (168 regs/thread)** — starving epilogue registers and duplicating B loads in every CTA.`);
    }

    const T = tools(ui);
    T.toggle("Architecture", [["hopper", "Hopper wgmma (sm_90)"], ["blackwell", "Blackwell tcgen05 + TMEM"]], arch, (v) => { arch = v; gCtl.el.hidden = v !== "blackwell"; draw(false); });
    const gCtl = T.toggle("Cluster", [[1, "cta_group::1"], [2, "cta_group::2 (2-CTA shared B)"]], ctaGroup, (v) => { ctaGroup = v; draw(false); });
    T.toggle("Precision", [["bf16", "BF16/FP16"], ["nvfp4", "NVFP4 (e2m1+ue4m3)"]], prec, (v) => { prec = v; draw(false); });
    draw(true);
  });

  /* ------------------------------------------------------------ warp-spec */
  /* Producer-Consumer Warp Specialization & mbarrier parity-phase timeline:
     Producer warp (TMA / cp.async + expect_tx) feeds a multi-stage circular
     buffer while Consumer warps run Tensor Core mma with zero __syncthreads(). */
  register("warp-spec", (fig) => {
    let design = "spec", stages = 3, player = null;
    const STEPS = range(10, (t) => ({ t, paper: t === 6 }));
    const ui = frame(fig, { title: "Warp specialization & mbarrier parity-phase pipeline" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 506 : 412;
    const board = new Board(ui, W, H), show = facts(ui.stage);
    const say = (f) => {
      const spec = design === "spec", wrapParity = Math.floor(f.t / stages) & 1;
      return spec
        ? `In **Warp-Specialized** mode (${stages} stages), the Producer warp issues TMA + \`mbarrier.arrive.expect_tx\` ahead while Consumer warps run \`mma\` continuously, flipping the 1-bit **parity phase (${wrapParity})** each wrap with **zero \`__syncthreads()\`** stalls.`
        : `In **Monolithic** mode, every tile requires block-wide **\`__syncthreads()\`** barriers that serialize loads and Tensor Core math, leaving MMA units idle **~50%** of the time.`;
    };

    function draw(f, instant) {
      const t = f.t, spec = design === "spec", L = [];
      const text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.35, ease: "io" };

      // Top: Circular SMEM stages (2, 3, or 4 stages) with live mbarrier parity bits.
      const SY = 46, sw = Math.min(small ? 186 : 190, (W - 48 - (stages - 1) * 14) / stages);
      const sx0 = (W - (stages * sw + (stages - 1) * 14)) / 2;
      text("sh", 22, 16, spec ? `Circular SMEM buffer (${stages} stages) · Producer 32 regs / Consumers 232 regs` : `Monolithic SMEM buffer (${stages} stages) · All warps stall at __syncthreads()`, { a: "start", f: small ? 10 : 12, c: "is-strong" });

      // In warp-spec: producer issues tile k=t into stage (t % S); consumer computes tile k=t-1 on stage ((t-1) % S).
      // In monolithic: even t = load+sync, odd t = mma+sync (half throughput!).
      const prodTile = spec ? t : (t % 2 === 0 ? t / 2 : -1);
      const consTile = spec ? t - 1 : (t % 2 === 1 ? (t - 1) / 2 : -1);
      const prodStage = prodTile >= 0 ? prodTile % stages : -1;
      const consStage = consTile >= 0 ? consTile % stages : -1;

      for (let s = 0; s < stages; s++) {
        const x = sx0 + s * (sw + 14), isP = s === prodStage, isC = s === consStage;
        const pPhase = Math.floor(Math.max(0, t) / stages) & 1;
        const cPhase = Math.floor(Math.max(0, t - 1) / stages) & 1;
        // Per-stage wrap count for exact parity tracking:
        const writesDone = spec ? Math.floor((t + stages - s) / stages) : Math.floor((Math.floor(t / 2) + stages - s) / stages);
        const fullPar = (writesDone + 1) & 1, emptyPar = writesDone & 1;
        const stateLbl = isP && isC ? "TMA + MMA" : isP ? `TMA load k=${prodTile}` : isC ? `MMA tile k=${consTile}` : writesDone > 0 ? "Ready (Full)" : "Empty";
        const boxC = isP ? "is-c5" : isC ? "is-c2" : writesDone > 0 ? "is-c1" : "is-soft";

        L.push(
          { k: `st${s}`, t: "area", x, y: SY, w: sw, h: 108, r: 8, c: boxC, ...move },
          { k: `stb${s}`, t: "cell", x: x + sw / 2, y: SY + 42, w: sw - 18, h: 30, r: 6, s: stateLbl, f: small ? 10 : 11, c: `${isP ? "is-c5 is-f" : isC ? "is-c2 is-f" : "is-slot"} is-mono`, g: isP || isC ? 0.25 : 0, ...move }
        );
        text(`stt${s}`, x + 10, SY + 14, `Stage ${s}`, { a: "start", f: 11.5, c: "is-strong" });
        if (spec) {
          L.push(
            { k: `mf${s}`, t: "cell", x: x + sw * 0.28, y: SY + 82, w: sw * 0.44, h: 22, r: 4, s: `full p=${fullPar}`, f: small ? 8.5 : 9.5, c: `${fullPar ? "is-c3" : "is-c1"} is-mono` },
            { k: `me${s}`, t: "cell", x: x + sw * 0.72, y: SY + 82, w: sw * 0.44, h: 22, r: 4, s: `emp p=${emptyPar}`, f: small ? 8.5 : 9.5, c: `${emptyPar ? "is-c0" : "is-c7"} is-mono` }
          );
        } else {
          L.push({ k: `ms${s}`, t: "cell", x: x + sw / 2, y: SY + 82, w: sw - 20, h: 22, r: 4, s: "__syncthreads()", f: 9.5, c: "is-bad is-mono" });
        }
        // Suppress unused warnings for local parity helpers
        void pPhase; void cPhase;
      }

      // Bottom: Producer / Consumer swimlane timeline across 10 ticks.
      const LX = small ? 68 : 164, GW = W - LX - 20, TICKS = 10, tw = GW / TICKS;
      const TY = small ? 210 : 200, ROW = 62;
      text("tlh", LX, TY - 18, spec ? "Overlapped Producer (TMA) + Consumer (MMA) — 0 __syncthreads() stalls" : "Serialized Load → __syncthreads() → MMA — 50% Tensor Core bubbles", { a: "start", f: small ? 10 : 11.5, c: spec ? "is-ok is-strong" : "is-bad is-strong" });

      const lanes = [
        { k: "p", name: small ? "Producer" : "Producer (TMA)", sub: spec ? "expect_tx" : "cp.async", y: TY + ROW / 2 },
        { k: "c", name: small ? "Consumer" : "Consumer (MMA)", sub: spec ? "try_wait.parity" : "mma.sync", y: TY + ROW * 1.5 },
      ];
      lanes.forEach((ln, r) => {
        L.push({ k: `ln${r}`, t: "area", x: LX, y: ln.y - ROW / 2 + 4, w: GW, h: ROW - 8, r: 6, c: "is-soft" });
        text(`lnn${r}`, LX - 10, ln.y - 7, ln.name, { a: "end", f: small ? 10.5 : 12, c: "is-strong" });
        text(`lns${r}`, LX - 10, ln.y + 9, ln.sub, { a: "end", f: 9.5, c: "is-code" });
      });

      let mmaCount = 0, syncCount = 0;
      for (let k = 0; k < TICKS; k++) {
        const cx = LX + (k + 0.5) * tw, past = k <= t;
        if (spec) {
          // Producer loads every tick; Consumer executes MMA every tick starting at k=1!
          L.push({ k: `tp${k}`, t: "cell", x: cx, y: lanes[0].y, w: tw - 4, h: 36, r: 5, s: `LD k${k}`, sub: `S${k % stages}`, f: small ? 8.5 : 10, c: `${past ? "is-c5 is-f" : "is-slot"} is-mono`, o: past ? 1 : 0.35, ...move });
          if (k >= 1) {
            if (past) mmaCount++;
            L.push({ k: `tc${k}`, t: "cell", x: cx, y: lanes[1].y, w: tw - 4, h: 36, r: 5, s: `MMA${k - 1}`, sub: `p=${Math.floor((k - 1) / stages) & 1}`, f: small ? 8.5 : 10, c: `${past ? "is-c2 is-f" : "is-slot"} is-mono`, o: past ? 1 : 0.35, ...move });
          } else {
            L.push({ k: `tc${k}`, t: "cell", x: cx, y: lanes[1].y, w: tw - 4, h: 36, r: 5, s: "prime", f: 9, c: "is-ghost is-mono" });
          }
        } else {
          // Monolithic: even ticks load, odd ticks MMA, red barrier line between every tick!
          const isLd = k % 2 === 0;
          if (isLd) {
            L.push({ k: `tp${k}`, t: "cell", x: cx, y: lanes[0].y, w: tw - 5, h: 36, r: 5, s: `LD k${k / 2}`, f: small ? 8.5 : 10, c: `${past ? "is-c5 is-f" : "is-slot"} is-mono`, o: past ? 1 : 0.35, ...move });
            L.push({ k: `tc${k}`, t: "cell", x: cx, y: lanes[1].y, w: tw - 5, h: 36, r: 5, s: "idle", f: 9, c: "is-bad is-ghost is-mono", o: past ? 0.8 : 0.25 });
          } else {
            if (past) mmaCount++;
            L.push({ k: `tp${k}`, t: "cell", x: cx, y: lanes[0].y, w: tw - 5, h: 36, r: 5, s: "idle", f: 9, c: "is-ghost is-mono", o: past ? 0.6 : 0.25 });
            L.push({ k: `tc${k}`, t: "cell", x: cx, y: lanes[1].y, w: tw - 5, h: 36, r: 5, s: `MMA${(k - 1) / 2}`, f: small ? 8.5 : 10, c: `${past ? "is-c0 is-f" : "is-slot"} is-mono`, o: past ? 1 : 0.35, ...move });
          }
          if (k > 0) {
            if (past) syncCount++;
            L.push({ k: `sy${k}`, t: "line", x: LX + k * tw, y: TY + 4, x2: LX + k * tw, y2: TY + 2 * ROW - 4, c: "is-bad is-bold is-dash", o: past ? 1 : 0.35 });
          }
        }
        text(`kt${k}`, cx, TY + 2 * ROW + 14, `t${k}`, { f: 10, c: k === t ? "is-cur is-strong" : "is-tick" });
      }
      // Current step marker.
      L.push({ k: "cur", t: "line", x: LX + (t + 0.5) * tw, y: TY - 4, x2: LX + (t + 0.5) * tw, y2: TY + 2 * ROW + 4, c: "is-cur is-bold", g: 0.25, ...move });

      // Parity flip legend note at bottom.
      const wrapParity = Math.floor(t / stages) & 1;
      L.push({ k: "pnote", t: "cell", x: W / 2, y: H - 28, w: W - 44, h: 30, r: 6, s: spec ? `t=${t}: circular wrap #${Math.floor(t / stages)} → mbarrier parity = ${wrapParity} (flips every ${stages} tiles, 0 __syncthreads)` : `t=${t}: ${syncCount} __syncthreads() block-wide barriers stalled all warps`, f: small ? 9.5 : 11, c: `${spec ? "is-ok" : "is-bad"} is-mono` });

      board.draw(L, instant);
      const occ = t === 0 ? 0 : Math.round((100 * mmaCount) / t);
      show([
        ["step", `t = ${t}`],
        ["parity bit", spec ? `phase ${wrapParity}` : "N/A"],
        ["__syncthreads()", String(syncCount), syncCount === 0 ? "is-ok" : "is-bad"],
        ["MMA busy", `${occ}%`, occ >= 80 ? "is-ok" : "is-bad"],
      ]);
      ui.setCaption(say(f));
    }

    player = film(fig, STEPS, 1100, draw, say);
    const T = tools(ui);
    T.toggle("Design", [["spec", "Warp-Specialized (mbarrier)"], ["mono", "Monolithic (__syncthreads)"]], design, (v) => { design = v; replay(player, STEPS); });
    T.toggle("Stages", [[2, "2"], [3, "3"], [4, "4"]], stages, (v) => { stages = v; draw(STEPS[player.i], false); });
    if (reduced.matches) player.go(STEPS.length - 1, true); else player.playWhenVisible();
  });

  /* ============================================================== WEEK 57 */

  /* --------------------------------------------------------- fa4-pipeline */
  /* FlashAttention-4 online softmax & conditional-rescaling stepper + TMEM
     ping-pong pipeline overlapping QK^T / polynomial exp2 / PV. */
  register("fa4-pipeline", (fig) => {
    const PROFILES = {
      spiky: { name: "Spiky (LLM attention)", s: [2.1, 2.5, 2.2, 5.4, 5.1, 5.6, 5.3, 8.1] },
      smooth: { name: "Smooth attention", s: [3.0, 3.3, 3.6, 3.4, 3.8, 3.5, 3.9, 3.7] },
    };
    let profile = "spiky", tau = 1.0, player = null;
    const STEPS = range(9, (j) => ({ j, paper: j === 7 })); // 0..7 = KV tiles, 8 = final O/l normalize
    const ui = frame(fig, { title: "FlashAttention-4 conditional online softmax & TMEM ping-pong" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 556 : 424;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function runSoftmax(scores, threshold) {
      let m = -Infinity, l = 0, skipped = 0, rescaled = 0;
      const hist = [];
      scores.forEach((sj, j) => {
        const wMass = 2.8 + (j % 3) * 0.4; // representative Σ 2^(S_j - s_j) over tile
        if (j === 0) {
          m = sj; l = wMass;
          hist.push({ j, sj, m, l, alpha: 1, action: "init", skipped, rescaled });
        } else if (sj - m > threshold) {
          const alpha = Math.pow(2, m - sj);
          m = sj;
          l = alpha * l + wMass;
          rescaled++;
          hist.push({ j, sj, m, l, alpha, action: "rescale", skipped, rescaled });
        } else {
          // Conditional rescaling: skip O FMA rescale! Keep m unchanged and accumulate 2^(S_j - m).
          const scaleIn = Math.pow(2, sj - m);
          l = l + wMass * scaleIn;
          skipped++;
          hist.push({ j, sj, m, l, alpha: 1, action: "skip", skipped, rescaled });
        }
      });
      return hist;
    }

    const say = (f) => {
      const scores = PROFILES[profile].s, hist = runSoftmax(scores, tau);
      const step = f.j, isFinal = step === 8, cur = hist[Math.min(step, 7)];
      return isFinal
        ? `At the end of the sequence, dividing **O / ℓ** yields the **exact mathematical softmax** — even though conditional rescaling (τ = ${fixed(tau, 1)}) skipped **${cur.skipped} of ${cur.skipped + cur.rescaled}** expensive FMA rescales of O.`
        : cur.action === "skip"
          ? `Tile **KV${cur.j}** has max **${fixed(cur.sj, 1)} ≤ m + τ (${fixed(cur.m + tau, 1)})**, so FA4 **skips the O FMA rescale** entirely, leaving the FMA pipe free for polynomial \`exp2\` while TMEM ping-pongs **QKᵀ** and **PV**.`
          : cur.action === "rescale"
            ? `Tile **KV${cur.j}** jumps to **${fixed(cur.sj, 1)} > m + τ**, triggering a rare **O rescale** by α = 2^(m_old − m_new) = **${fixed(cur.alpha, 3)}** to keep FP32 exponent headroom safe.`
            : `Tile **KV0** initializes the running max **m₀ = ${fixed(cur.m, 1)}** and denominator **ℓ₀ = ${fixed(cur.l, 1)}** inside TMEM.`;
    };

    function draw(f, instant) {
      const scores = PROFILES[profile].s, hist = runSoftmax(scores, tau);
      const step = f.j, isFinal = step === 8, cur = hist[Math.min(step, 7)];
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.34, ease: "io" };

      // Top-left: 8 KV tile score bars with m_i and m_i + tau lines.
      const BX = small ? 42 : 48, BY = 38, BW = small ? 368 : 496, BH = small ? 168 : 196;
      const A = chart({ k: "kv", x: BX, y: BY, w: BW, h: BH, xs: [-0.5, 7.5], ys: [0, 9.5], xt: range(8), yt: [0, 3, 6, 9], xf: (v) => `KV${v}`, yf: String, yname: "tile max score sⱼ = max(QKⱼᵀ)" });
      L.push(...A.shapes);

      const barW = (BW / 8) * 0.62;
      scores.forEach((sj, j) => {
        const seen = j <= step, h = hist[j];
        const x = A.X(j), yTop = A.Y(sj), bh = A.Y(0) - yTop;
        const c = !seen ? "is-slot" : h.action === "init" ? "is-c5 bd-solid" : h.action === "skip" ? "is-ok bd-solid" : "is-c0 bd-solid";
        L.push({ k: `kvb${j}`, t: "area", x: x - barW / 2, y: yTop, w: barW, h: Math.max(2, bh), r: 4, c, o: seen ? (j === step ? 1 : 0.78) : 0.35, ...move });
        if (seen) {
          const tag = h.action === "init" ? "INIT" : h.action === "skip" ? "SKIP" : "RESC";
          text(`kvt${j}`, x, yTop - 10, tag, { f: 9.5, c: `${h.action === "skip" ? "is-ok" : h.action === "rescale" ? "is-c0" : "is-c5"} is-strong` });
        }
      });

      // Running m_i and m_i + tau lines across chart.
      const ym = A.Y(cur.m), yTau = A.Y(Math.min(9.4, cur.m + tau));
      L.push(
        { k: "ml", t: "line", x: BX, y: ym, x2: BX + BW, y2: ym, c: "is-cur is-bold", ...move },
        { k: "tl", t: "line", x: BX, y: yTau, x2: BX + BW, y2: yTau, c: "is-c3 is-dash", w: 1.6, ...move }
      );
      text("mlt", BX + BW - 4, ym - 9, `m = ${fixed(cur.m, 1)}`, { a: "end", f: 10.5, c: "is-cur is-strong", ...move });
      if (tau > 0.05) text("tlt", BX + BW - 4, yTau - 9, `m + τ = ${fixed(cur.m + tau, 1)}`, { a: "end", f: 10, c: "is-c3 is-strong", ...move });

      // Top-right / middle: Online softmax state readout card.
      const RX = small ? 18 : 572, RY = small ? 236 : 38, RW = small ? 394 : 268, RH = small ? 114 : 196;
      L.push({ k: "scard", t: "area", x: RX, y: RY, w: RW, h: RH, r: 8, c: isFinal ? "is-ok" : cur.action === "skip" ? "is-ok" : cur.action === "rescale" ? "is-c0" : "is-c5" });
      text("sch", RX + 14, RY + 18, isFinal ? "Final exact normalize: O ← O / ℓ" : `Tile KV${cur.j}: s = ${fixed(cur.sj, 1)}`, { a: "start", f: 12, c: "is-strong" });
      const decision = isFinal ? "Exact softmax output (0 drift!)" : cur.action === "init" ? "Initialize m₀, ℓ₀" : cur.action === "skip" ? "SKIP O rescale (s − m ≤ τ)!" : `RESCALE O by α = ${fixed(cur.alpha, 3)}`;
      L.push({ k: "sdec", t: "cell", x: RX + RW / 2, y: RY + (small ? 52 : 60), w: RW - 24, h: 32, r: 6, s: decision, f: small ? 10.5 : 11, c: `${isFinal || cur.action === "skip" ? "is-ok" : cur.action === "rescale" ? "is-c0" : "is-c5"} is-f is-mono`, ...move });
      if (!small) {
        text("sm", RX + 14, RY + 104, `Running max mᵢ = ${fixed(cur.m, 2)}`, { a: "start", f: 11.5, c: "is-code" });
        text("sl", RX + 14, RY + 128, `Running sum ℓᵢ = ${fixed(cur.l, 2)}`, { a: "start", f: 11.5, c: "is-code" });
        text("ss", RX + 14, RY + 154, `O-rescales skipped: ${cur.skipped} / ${Math.max(1, cur.skipped + cur.rescaled)}`, { a: "start", f: 11.5, c: "is-ok is-strong" });
        text("sr", RX + 14, RY + 176, `FMA pipe freed for poly exp2!`, { a: "start", f: 10.5 });
      } else {
        text("sms", RX + 14, RY + 92, `m=${fixed(cur.m, 1)} · ℓ=${fixed(cur.l, 1)} · skipped ${cur.skipped}/${Math.max(1, cur.skipped + cur.rescaled)} rescales`, { a: "start", f: 11, c: "is-code" });
      }

      // Bottom: Blackwell TMEM Ping-Pong Overlap Pipeline (QK^T / poly exp2 / O rescale / PV).
      const PY = small ? 378 : 272, PX = small ? 66 : 124, PW = W - PX - 22, RH2 = 34;
      text("pph", PX, PY - 16, "TMEM ping-pong overlap: QKᵀ (TC) ‖ poly exp2 (FMA) ‖ PV (TC)", { a: "start", f: small ? 10 : 12, c: "is-strong" });
      const rows = [
        { k: "tc", lbl: small ? "TC MMA" : "tcgen05 MMA", y: PY + 20 },
        { k: "fm", lbl: small ? "FMA Pipe" : "FMA (exp2/O)", y: PY + 62 },
        { k: "tm", lbl: small ? "TMEM" : "TMEM halves", y: PY + 104 },
      ];
      rows.forEach((r, i) => {
        L.push({ k: `pr${i}`, t: "area", x: PX, y: r.y - RH2 / 2, w: PW, h: RH2, r: 6, c: "is-soft" });
        text(`prl${i}`, PX - 10, r.y, r.lbl, { a: "end", f: small ? 10 : 11.5, c: "is-strong" });
      });
      const SLOTS = 8, sw = PW / SLOTS;
      for (let k = 0; k < SLOTS; k++) {
        const cx = PX + (k + 0.5) * sw, active = k <= step, h = hist[k];
        const ping = k % 2 === 0;
        // TC alternates QK^T and PV across ping/pong Q halves!
        L.push({ k: `ptc${k}`, t: "cell", x: cx, y: rows[0].y, w: sw - 4, h: 26, r: 4, s: ping ? `QKᵀ${k}` : `PV${k - 1}`, f: small ? 8.5 : 10, c: `${active ? (ping ? "is-c5" : "is-c2") + " is-f" : "is-slot"} is-mono`, o: active ? 1 : 0.35, ...move });
        // FMA runs poly exp2; if tile rescaled, shows extra O-rescale work vs SKIP!
        const fmaLbl = h.action === "skip" ? "exp2 (skip O)" : h.action === "rescale" ? "exp2 + O·α" : "exp2";
        const fmaC = h.action === "skip" ? "is-ok" : h.action === "rescale" ? "is-c0" : "is-c1";
        L.push({ k: `pfm${k}`, t: "cell", x: cx, y: rows[1].y, w: sw - 4, h: 26, r: 4, s: small ? (h.action === "skip" ? "exp2✓" : "exp+O") : fmaLbl, f: small ? 8 : 9, c: `${active ? `${fmaC} is-f` : "is-slot"} is-mono`, o: active ? 1 : 0.35, ...move });
        // TMEM Ping / Pong half assignment.
        L.push({ k: `ptm${k}`, t: "cell", x: cx, y: rows[2].y, w: sw - 4, h: 26, r: 4, s: ping ? "Ping Q0" : "Pong Q1", f: small ? 8 : 9.5, c: `${active ? (ping ? "is-c3" : "is-c1") : "is-slot"} is-mono`, o: active ? 1 : 0.35 });
      }
      if (!isFinal) L.push({ k: "pcur", t: "line", x: PX + (step + 0.5) * sw, y: PY + 2, x2: PX + (step + 0.5) * sw, y2: PY + 122, c: "is-cur is-bold", ...move });

      board.draw(L, instant);
      show([
        ["tile", isFinal ? "Final O/ℓ" : `KV${cur.j}`],
        ["mᵢ", fixed(cur.m, 2)],
        ["ℓᵢ", fixed(cur.l, 2)],
        ["O-rescales skipped", `${cur.skipped} / ${Math.max(1, cur.skipped + cur.rescaled)}`, cur.skipped > 0 ? "is-ok" : ""],
      ]);
      ui.setCaption(say(f));
    }

    player = film(fig, STEPS, 1300, draw, say);
    const T = tools(ui);
    T.slider("Threshold τ", { min: 0, max: 3, step: 0.2, value: tau, format: (v) => fixed(v, 1) }, (v) => { tau = v; draw(STEPS[player.i], false); });
    T.toggle("Scores", [["spiky", "Spiky (LLM)"], ["smooth", "Smooth"]], profile, (v) => { profile = v; draw(STEPS[player.i], false); });
    if (reduced.matches) player.go(STEPS.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------- mpk-megakernel */
  /* Mirage MPK persistent mega-kernel vs 500-kernel launch chain timeline:
     toggle batch size (B=1 vs B=16), watching host launch gaps vanish as SMs
     self-schedule RMSNorm -> QKV -> Attention -> SwiGLU via fine-grained GPU
     atomic event counters. */
  register("mpk-megakernel", (fig) => {
    const OPS = [
      { id: "norm1", s: "RMSNorm", c: "is-c5", b1: 2.2, b16: 3.4 },
      { id: "qkv", s: "QKV", c: "is-c0", b1: 4.8, b16: 18.5 },
      { id: "rope", s: "RoPE", c: "is-c1", b1: 1.8, b16: 2.8 },
      { id: "attn", s: "Attn", c: "is-c2", b1: 5.5, b16: 16.0 },
      { id: "oproj", s: "O-Proj", c: "is-c3", b1: 4.2, b16: 15.0 },
      { id: "norm2", s: "Norm2", c: "is-c5", b1: 2.2, b16: 3.4 },
      { id: "swiglu", s: "SwiGLU", c: "is-c6", b1: 5.6, b16: 22.0 },
      { id: "down", s: "Down", c: "is-c0", b1: 4.5, b16: 18.5 },
    ];
    const LAUNCH_US = 4.5, LAYERS = 64;
    let batch = 1, selOp = -1, player = null;
    const FRAMES = range(9, (k) => ({ frac: k / 8, paper: k === 8 }));
    const ui = frame(fig, { title: "Mirage MPK persistent mega-kernel vs. 500-kernel launch chain" });
    const small = narrow(fig), W = small ? 430 : 860, H = 416;
    const board = new Board(ui, W, H), show = facts(ui.stage);

    function schedule(b) {
      const dur = (op) => (b === 1 ? op.b1 : op.b16);
      // 1. Standard launch chain: host launch gap + full-grid kernel for every op.
      const chain = [];
      let t = 0, computeSum = 0;
      OPS.forEach((op, i) => {
        const d = dur(op);
        chain.push({ i, op, gap0: t, gap1: t + LAUNCH_US, x0: t + LAUNCH_US, x1: t + LAUNCH_US + d });
        t += LAUNCH_US + d;
        computeSum += d;
      });
      const chainTotal = t;

      // 2. Mirage MPK: 0 inter-op launch gaps + fine-grained SM tile pipelining via atomic event counters.
      // Model 4 SM worker groups pipelining consecutive ops as soon as upstream tiles signal atom.release.gpu!
      const SMs = 4;
      const mpkBlocks = [], events = [];
      // Op start time in MPK overlaps the tail ~25% of the previous op via tile-level event dependencies!
      let mpkCursor = 1.0; // 1 µs pinned-host poll wake via ld.acquire.sys
      const opStarts = [];
      OPS.forEach((op, i) => {
        const d = dur(op);
        const start = i === 0 ? mpkCursor : opStarts[i - 1] + dur(OPS[i - 1]) * 0.72;
        opStarts.push(start);
        for (let sm = 0; sm < SMs; sm++) {
          const stagger = sm * (d * 0.08);
          const tileLen = d * 0.74;
          mpkBlocks.push({ i, op, sm, x0: start + stagger, x1: start + stagger + tileLen });
        }
        if (i > 0) events.push({ i, t: start, label: `ev${i - 1}` });
      });
      const mpkTotal = Math.max(...mpkBlocks.map((q) => q.x1));
      return { chain, chainTotal, computeSum, mpkBlocks, events, mpkTotal };
    }

    const say = () => {
      const sim = schedule(batch);
      const gapPct = Math.round((100 * OPS.length * LAUNCH_US) / sim.chainTotal);
      const speedup = sim.chainTotal / sim.mpkTotal;
      return batch === 1
        ? `At **B = 1** realtime decode, individual operators run for only **2–6 µs**, so **${gapPct}%** of the 512-kernel launch chain is wasted in host launch gaps. **Mirage MPK** stays resident across all SMs, pipelining operators via GPU atomic event counters for a **${fixed(speedup, 2)}×** speedup.`
        : `At **B = 16**, larger GEMMs amortize host launches down to **${gapPct}%** of runtime; MPK still removes all 512 kernel barriers and overlaps tile dependencies (**${fixed(speedup, 2)}×** faster), illustrating why persistent mega-kernels shine brightest at low-batch decode.`;
    };

    function draw(f, instant) {
      const sim = schedule(batch), now = f.frac * sim.chainTotal, L = [];
      const text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, ...m });
      const move = { time: 0.35, ease: "io" };

      const LX = small ? 54 : 114, GW = W - LX - 22;
      const X = (t) => LX + (t / sim.chainTotal) * GW;

      // Top half: Standard 500-kernel launch chain (1 layer = 8 serialized kernels + 8 host gaps).
      const CY = 58, CH = 46;
      text("ch", LX, 18, `Standard 512-kernel launch chain (1 of 64 layers · B = ${batch}) — red = ${LAUNCH_US} µs launch gaps`, { a: "start", f: small ? 9.5 : 11.5, c: "is-bad is-strong" });
      L.push({ k: "cbg", t: "area", x: LX, y: CY, w: GW, h: CH, r: 6, c: "is-soft" });
      text("clbl1", LX - 10, CY + CH / 2 - 7, small ? "Launch" : "500-kernel", { a: "end", f: small ? 10 : 11.5, c: "is-strong" });
      text("clbl2", LX - 10, CY + CH / 2 + 7, "chain", { a: "end", f: small ? 10 : 11.5, c: "is-strong" });

      sim.chain.forEach((seg) => {
        // Host launch gap bubble.
        const gx0 = X(seg.gap0), gx1 = X(Math.min(seg.gap1, now));
        if (now > seg.gap0) {
          L.push({ k: `cg${seg.i}`, t: "area", x: gx0, y: CY + 4, w: Math.max(1.5, gx1 - gx0 - 1), h: CH - 8, r: 3, c: "is-bad is-soft", o: 0.85, ...move });
        }
        // Compute kernel block.
        if (now > seg.x0) {
          const kx0 = X(seg.x0), kx1 = X(Math.min(seg.x1, now)), kw = Math.max(3, kx1 - kx0 - 1);
          const hot = selOp < 0 || selOp === seg.i;
          L.push({
            k: `ck${seg.i}`, t: "cell", x: kx0 + kw / 2, y: CY + CH / 2, w: kw, h: CH - 10, r: 4,
            s: kw > 26 ? seg.op.s : "", f: small ? 8.5 : 9.5,
            c: `${seg.op.c} ${hot ? "is-f" : ""} is-mono is-pick`, o: hot ? 1 : 0.3,
            say: `${seg.op.s} kernel (${fixed(seg.x1 - seg.x0, 1)} µs + ${LAUNCH_US} µs launch gap)`, ...move,
          });
        }
      });

      // Bottom half: Mirage MPK Persistent Mega-Kernel (4 SM lanes self-scheduling via atomic events).
      const MY = 152, ROW = 36, SMs = 4;
      text("mh", LX, MY - 16, `Mirage MPK persistent mega-kernel (1 grid, 0 launch gaps · atomic event counters ev0..ev6)`, { a: "start", f: small ? 9.5 : 11.5, c: "is-ok is-strong" });
      for (let sm = 0; sm < SMs; sm++) {
        const y = MY + sm * ROW + ROW / 2;
        L.push({ k: `mbg${sm}`, t: "area", x: LX, y: y - ROW / 2 + 2, w: GW, h: ROW - 4, r: 5, c: "is-soft" });
        text(`mlbl${sm}`, LX - 10, y, small ? `SM${sm}` : `SM group ${sm}`, { a: "end", f: small ? 10 : 11, c: "is-tick" });
      }
      sim.mpkBlocks.forEach((b, idx) => {
        if (now <= b.x0) return;
        const bx0 = X(b.x0), bx1 = X(Math.min(b.x1, now)), bw = Math.max(2.5, bx1 - bx0 - 1.5);
        const y = MY + b.sm * ROW + ROW / 2, hot = selOp < 0 || selOp === b.i;
        L.push({
          k: `mb${idx}`, t: "cell", x: bx0 + bw / 2, y, w: bw, h: ROW - 8, r: 4,
          s: bw > 28 && b.sm === 0 ? b.op.s : "", f: 9,
          c: `${b.op.c} ${hot ? "is-f" : ""} is-mono is-pick`, o: hot ? 1 : 0.28,
          say: `MPK ${b.op.s} on SM group ${b.sm}`, ...move,
        });
      });

      // Atomic event counter markers (atom.release.gpu / ld.acquire.gpu).
      sim.events.forEach((ev) => {
        if (now < ev.t) return;
        const ex = X(ev.t);
        L.push({ k: `evl${ev.i}`, t: "line", x: ex, y: MY + 2, x2: ex, y2: MY + SMs * ROW - 2, c: "is-cur is-dash", w: 1.2, o: 0.75 });
        L.push({ k: `evd${ev.i}`, t: "dot", x: ex, y: MY + SMs * ROW + 12, r: 4, c: "is-cur is-f", g: 0.25 });
      });
      if (now >= sim.mpkTotal) {
        const mx = X(sim.mpkTotal);
        L.push({ k: "mpk-done", t: "line", x: mx, y: MY - 4, x2: mx, y2: MY + SMs * ROW + 18, c: "is-ok is-bold", g: 0.2 });
        text("mpk-dt1", mx + 8, MY + SMs * ROW / 2 - 8, "MPK done!", { a: "start", f: small ? 10 : 11.5, c: "is-ok is-strong" });
        text("mpk-dt2", mx + 8, MY + SMs * ROW / 2 + 8, `${fixed(sim.chainTotal / sim.mpkTotal, 1)}× faster`, { a: "start", f: small ? 10 : 11.5, c: "is-ok is-strong" });
      }

      // Synchronized time cursor across both timelines.
      const curX = X(now);
      L.push({ k: "cur", t: "line", x: curX, y: CY - 6, x2: curX, y2: MY + SMs * ROW + 18, c: "is-strong", w: 1.5, ...move });

      // Bottom axis + 64-layer token latency comparison card.
      const AY = MY + SMs * ROW + 36;
      text("ax0", LX, AY, "0 µs", { a: "start", f: 10.5, c: "is-tick" });
      text("ax1", LX + GW, AY, `${fixed(sim.chainTotal, 0)} µs / layer`, { a: "end", f: 10.5, c: "is-tick" });

      const tokChain = (sim.chainTotal * LAYERS) / 1000, tokMpk = (sim.mpkTotal * LAYERS) / 1000;
      const gapPct = Math.round((100 * OPS.length * LAUNCH_US) / sim.chainTotal);
      L.push({
        k: "tokcard", t: "cell", x: W / 2, y: H - 28, w: W - 44, h: 32, r: 7,
        s: `64-layer token (B=${batch}): Launch chain ${fixed(tokChain, 2)} ms (512 launches, ${gapPct}% gaps)  vs.  MPK ${fixed(tokMpk, 2)} ms (1 grid, ${fixed(tokChain / tokMpk, 2)}× faster)`,
        f: small ? 9 : 11, c: "is-ok is-mono",
      });

      board.draw(L, instant);
      const speedup = sim.chainTotal / sim.mpkTotal;
      show([
        ["batch", `B = ${batch}`],
        ["launches / tok", "1 vs 512", "is-ok"],
        ["launch gap tax", `${gapPct}%`, gapPct > 35 ? "is-bad" : ""],
        ["MPK speedup", `${fixed(speedup, 2)}×`, "is-ok"],
      ]);
      ui.setCaption(say());
    }

    player = film(fig, FRAMES, 700, draw, say);
    const T = tools(ui);
    T.toggle("Batch size", [[1, "B = 1 (realtime decode)"], [16, "B = 16 (batched)"]], batch, (v) => { batch = v; replay(player, FRAMES); });
    board.pick((k) => {
      if (k.startsWith("ck")) { const i = +k.slice(2); selOp = selOp === i ? -1 : i; draw(FRAMES[player.i], false); }
      else if (k.startsWith("mb")) { const idx = +k.slice(2); const b = schedule(batch).mpkBlocks[idx]; if (b) { selOp = selOp === b.i ? -1 : b.i; draw(FRAMES[player.i], false); } }
    });
    if (reduced.matches) player.go(FRAMES.length - 1, true); else player.playWhenVisible();
  });
})();
