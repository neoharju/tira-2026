/* Figures for Part V, chapter 37: a disk and a parser that wait for each other,
   the bits of a CSV block, escaped quotes with an addition, the index of a JSON
   text, the check of UTF-8 with three tables, eight digits in one word, the
   nearest double, packed integers, Stream VByte, LZ4, and a CSV table that many
   threads read together.
   The figures run the steps of the chapter's C++ code on small texts. Everything
   is computed here, and exactly (with BigInt where 53 bits are not enough). */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, CodePanel, frame, reduced } = V;
  const { Board, tools, rng, facts, comma, range, row, bracket } = V.kit;

  // How a character looks in a cell.
  const SIGN = { "\n": "⏎", "\r": "␍", "\t": "⇥", "\0": "", " ": "␣" };
  const show = (c) => (c in SIGN ? SIGN[c] : c);
  const hex = (n, w = 2) => n.toString(16).toUpperCase().padStart(w, "0");
  // The answer of the prefix XOR: is there an odd number of 1 bits up to here?
  const prefixXor = (bits, state = 0) => { let on = state; return bits.map((b) => (on ^= b)); };

  /* ============================================ who waits for whom? */
  register("parse-race", (fig) => {
    // In GB/s, from calibration/week37_numbers.cpp: { disk, first, one, eight }. Until we have measured them, the figure is a model.
    const SPEED = null;
    const MODEL = { disk: 3, first: (4.3 * 3) / 42, one: (4.3 * 3) / 8.05, eight: 8 * ((4.3 * 3) / 8.05) };
    const T = 40, Q = 8, W = 780, H = 404, CY = 118, SX = 92, SW = 16.8, SY = [286, 346], SH = 34;
    const KIND = { first: { name: "getline and stod", cores: 1, ins: 42 }, one: { name: "vectorised, 1 thread", cores: 1, ins: 8 }, eight: { name: "vectorised, 8 threads", cores: 8, ins: 8 } };
    let kind = "first", film;
    const ui = frame(fig, { title: "Disk throughput vs parser speed" });
    const board = new Board(ui, W, H, { min: 620 });
    const say = facts(ui.stage);
    const speed = SPEED || MODEL;

    /* A tick is the time in which the disk reads one block. In small steps, the disk reads into the
       queue if there is room, and each core takes the next block as soon as it is free. */
    function simulate() {
      const K = KIND[kind], per = (speed.disk / speed[kind]) * K.cores, dt = 0.05, cores = range(K.cores, () => null), queue = [], done = [], frames = [], strip = [[], []];
      let next = 0, read = 0, busy = [0, 0];
      const snap = () => frames.push({ queue: [...queue], cores: cores.map((c) => c && { ...c }), done: [...done], reading: next, u: read, strip: strip.map((s) => [...s]) });
      snap();
      for (let i = 1; i <= Math.round(T / dt); i++) {
        if (queue.length < Q) { read += dt; busy[0] += dt; if (read > 1 - 1e-9) { queue.push(next++); read = 0; } }
        cores.forEach((c, at) => { if (!c && queue.length) cores[at] = { b: queue.shift(), u: 0 }; });
        cores.forEach((c, at) => { if (!c) return; c.u += dt / per; busy[1] += dt / K.cores; if (c.u > 1 - 1e-9) { done.push({ b: c.b, core: at }); cores[at] = null; } });
        if (i % Math.round(1 / dt) === 0) { strip.forEach((s, k) => s.push(Math.min(1, busy[k]))); busy = [0, 0]; snap(); }
      }
      return frames;
    }
    const coreAt = (c) => (KIND[kind].cores === 1 ? [540, CY, 92, 92] : [512 + (c % 2) * 56, CY - 51 + Math.floor(c / 2) * 34, 50, 29]);
    function draw(f, t, instant) {
      const K = KIND[kind], list = [], qx = (j) => 424 - j * 33;
      list.push({ k: "n0", t: "text", x: 66, y: 26, s: "disk", c: "is-strong", f: 13.5 }, { k: "n1", t: "text", x: qx(Q / 2 - 0.5), y: 26, s: "queued blocks", c: "is-strong", f: 13.5 }, { k: "n2", t: "text", x: 540, y: 26, s: K.cores === 1 ? "parser (1 core)" : "parser (8 cores)", c: "is-strong", f: 13.5 }, { k: "n3", t: "text", x: 694, y: 26, s: "output table", c: "is-strong", f: 13.5 });
      const full = f.queue.length >= Q;
      list.push({ k: "disk", t: "area", x: 14, y: CY - 70, w: 104, h: 140, r: 14, c: full ? "is-bad" : "is-c0" });
      range(6).forEach((i) => list.push({ k: `chip${i}`, t: "cell", x: 42 + (i % 2) * 48, y: CY - 46 + Math.floor(i / 2) * 30, w: 38, h: 22, r: 4, c: !full && f.reading % 6 === i ? "is-c0 is-on" : "", z: 0.1 }));
      if (full) list.push({ k: "stop", t: "text", x: 66, y: CY + 48, s: "queue full", c: "is-bad", f: 12.5 });
      else list.push({ k: `b${f.reading}`, t: "cell", x: 66, y: CY + 46, w: 12 + 14 * f.u, h: 12 + 22 * f.u, r: 5, s: "", c: "is-c0", o: 0.35 + 0.65 * f.u });
      range(Q).forEach((j) => list.push({ k: `q${j}`, t: "cell", x: qx(j), y: CY, w: 29, h: 42, r: 6, c: "is-slot bd-flat" }));
      f.queue.forEach((b, j) => list.push({ k: `b${b}`, t: "cell", x: qx(j), y: CY, w: 26, h: 38, r: 5, s: b + 1, f: 11, c: "is-mono is-c0", z: 0.3 }));
      range(K.cores).forEach((c) => {
        const [x, y, w, h] = coreAt(c), at = f.cores[c], big = K.cores === 1;
        list.push({ k: `core${K.cores}-${c}`, t: "cell", x, y, w, h, r: big ? 14 : 7, c: at ? "is-c5" : "", z: 0.15 });
        if (at) list.push({ k: `b${at.b}`, t: "cell", x: big ? x : x - 11, y: big ? y - 8 : y, w: big ? 26 : 19, h: big ? 38 : 21, r: 5, s: at.b + 1, f: big ? 11 : 10, c: "is-mono is-c0 is-on", z: 0.6 }, { k: `u${K.cores}-${c}`, t: "area", x: big ? x - 34 : x + 3, y: big ? y + 24 : y - 3, w: (big ? 68 : 18) * at.u, h: 6, r: 3, c: "is-c5 bd-solid" });
      });
      ["id", "note", "price"].forEach((n, c) => list.push({ k: `h${c}`, t: "text", x: 652 + c * 42, y: CY - 67, s: n, c: "is-tick" }, { k: `col${c}`, t: "area", x: 633 + c * 42, y: CY - 57, w: 38, h: 128, r: 5, c: "is-soft" }));
      f.done.forEach((d, r) => { const [x, y] = coreAt(d.core); ["is-c5", "is-c2", "is-c4"].forEach((c, k) => list.push({ k: `r${d.b}-${k}`, t: "cell", x: 652 + k * 42, y: CY - 53 + r * 3.1, w: 34, h: 2.6, r: 1, c: `${c} is-f is-thin bd-flat`, start: [x, y], delay: instant ? 0 : k * 0.05 })); });
      // The two time lines: what the disk and the parser did in each tick.
      ["disk", "parser"].forEach((n, k) => {
        list.push({ k: `s${k}`, t: "text", x: SX - 12, y: SY[k] - SH / 2, s: n, a: "end", c: "" }, { k: `sb${k}`, t: "area", x: SX, y: SY[k] - SH, w: T * SW, h: SH, r: 6, c: "is-soft" });
        f.strip[k].forEach((u, i) => { const x = SX + (i + 0.5) * SW; if (u > 0.02) list.push({ k: `w${k}-${i}`, t: "cell", x, y: SY[k] - (SH * u) / 2, w: SW - 2, h: SH * u, r: 2, c: `${k ? "is-c5" : "is-c0"} is-f is-thin bd-flat` }); if (u < 0.98) list.push({ k: `i${k}-${i}`, t: "cell", x, y: SY[k] - SH * u - (SH * (1 - u)) / 2, w: SW - 2, h: Math.max(1, SH * (1 - u) - 1), r: 2, c: "is-bad is-f is-thin bd-flat", o: 0.34 }); });
      });
      list.push({ k: "now", t: "line", x: SX + t * SW, y: SY[0] - SH - 8, x2: SX + t * SW, y2: SY[1] + 6, c: "is-cur is-bold" });
      list.push({ k: "l0", t: "cell", x: SX + 8, y: H - 22, w: 12, h: 12, r: 3, c: "is-c0 is-f bd-flat" }, { k: "l0t", t: "text", x: SX + 20, y: H - 22, s: "reading", a: "start" }, { k: "l1", t: "cell", x: SX + 82, y: H - 22, w: 12, h: 12, r: 3, c: "is-c5 is-f bd-flat" }, { k: "l1t", t: "text", x: SX + 94, y: H - 22, s: "parsing", a: "start" }, { k: "l2", t: "cell", x: SX + 160, y: H - 22, w: 12, h: 12, r: 3, c: "is-bad is-f is-thin bd-flat", o: 0.34 }, { k: "l2t", t: "text", x: SX + 172, y: H - 22, s: "idle", a: "start" }, { k: "tm", t: "text", x: SX + T * SW, y: H - 22, s: "time", a: "end" });
      board.draw(list, instant);
      const idle = f.strip.map((s) => (s.length ? Math.round(100 * (1 - s.reduce((a, b) => a + b, 0) / s.length)) : 0));
      say([["instructions per byte", K.cores === 1 ? K.ins : `${K.ins}, across 8 cores`], ...(SPEED ? [["disk", `${SPEED.disk} GB/s`], ["parser", `${SPEED[kind]} GB/s`]] : []), ["blocks parsed", f.done.length], ["disk idle", `${idle[0]} %`, idle[0] > 15 ? "is-bad" : ""], ["parser idle", `${idle[1]} %`, idle[1] > 15 ? "is-bad" : ""]]);
      ui.setCaption(caption(f, t));
    }
    // From the first full queue on, the caption stays, although a place becomes free now and then.
    function caption(f, t) {
      const full = film.findIndex((q) => q.queue.length >= Q), late = full >= 0 && t >= full;
      return t === 0 ? `The disk streams blocks of input that the parser converts into columns.${SPEED ? "" : " This is a model: the disk delivers 3 GB/s, and each core executes 3 instructions per cycle."}`
        : kind === "first" ? (late ? "The queue is full, so the **disk must stall** until the parser drains a block. From here on, I/O sits idle most of the time." : "The parser can't keep pace with the disk, so unread blocks steadily accumulate in the queue.")
        : kind === "one" ? (late ? `This parser is ${(speed.one / speed.first).toFixed(1)}× faster than the baseline, yet the disk **still stalls**, albeit far less often.` : "The vectorised parser needs far fewer instructions per byte. The queue still fills, though much more slowly.")
        : "With 8 threads, the **parser waits on the disk**. The queue stays empty because a core is always free when a block arrives — in fact, most cores sit idle.";
    }
    film = simulate();
    const player = new Player(fig, { frames: film, interval: 330, say: caption, apply: draw });
    tools(ui).toggle("Parser", Object.entries(KIND).map(([k, v]) => [k, v.name]), kind, (k) => { kind = k; film = simulate(); player.setFrames(film); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ the bits of a CSV block */
  register("csv-bits", (fig) => {
    const N = 64, W = 872, H = 306, CW = 12, X0 = 92, YT = 42, ROWS = [["quotes", 92], ["inside", 124], ["delimiters", 156], ["unquoted", 188]], YO = 262, OW = 48;
    const START = `4711,"Two boxes, please ring ""Smith""",19.99~4712,"Thank you",5`;
    let text = START, state = 0, w;
    const ui = frame(fig, { title: "Finding unquoted delimiters in a 64-byte block" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const X = (i) => X0 + (i + 0.5) * CW;
    function compute() {
      const ch = range(N, (i) => (i < text.length ? (text[i] === "~" ? "\n" : text[i]) : "\0"));
      const quotes = ch.map((c) => +(c === '"')), inside = prefixXor(quotes, state), sep = ch.map((c) => +(c === "," || c === "\n")), free = sep.map((b, i) => b & (1 ^ inside[i]));
      w = { ch, bits: [quotes, inside, sep, free], out: range(N).filter((i) => free[i]) };
    }
    const FRAMES = range(6);
    function draw(step, _, instant) {
      const list = [], [quotes, inside, sep, free] = w.bits, shown = [step > 0, step > 1, step > 2, step > 3];
      // A soft band behind the text where the bytes are inside quotes.
      if (step > 1) for (let i = 0; i < N; i++) if (inside[i] && (!i || !inside[i - 1])) { let j = i; while (j + 1 < N && inside[j + 1]) j++; list.push({ k: `band${i}`, t: "area", x: X0 + i * CW, y: YT - 15, w: (j - i + 1) * CW, h: 30, r: 5, c: "is-c0", delay: instant ? 0 : step === 2 ? i * 0.02 : 0 }); }
      w.ch.forEach((c, i) => {
        const kind = c === '"' ? "is-c0" : c === "," || c === "\n" ? "is-c5" : "";
        list.push({ k: `t${i}`, t: "text", x: X(i), y: YT, s: c === " " ? "" : show(c), c: `is-code ${kind}`, f: c === "\n" ? 11 : 12.5, o: c === "\0" ? 0 : 1 });
      });
      for (let i = 0; i < N; i += 8) list.push({ k: `p${i}`, t: "text", x: X(i), y: YT - 26, s: i, c: "is-tick", f: 10 });
      ROWS.forEach(([name, y], r) => {
        list.push({ k: `n${r}`, t: "text", x: X0 - 12, y, s: name, a: "end", c: shown[r] ? "is-strong" : "", o: shown[r] ? 1 : 0.5 });
        for (let i = 0; i < N; i++) {
          list.push({ k: `s${r}-${i}`, t: "cell", x: X(i), y, w: CW - 2.4, h: 19, r: 2.5, c: "is-slot bd-flat is-thin", o: 0.7 });
          if (!shown[r] || !w.bits[r][i]) continue;
          const tone = ["is-c0", "is-c0", "is-c5", "is-ok"][r], from = r === 1 ? null : [X(i), r === 3 ? ROWS[2][1] : YT];
          list.push({ k: `b${r}-${i}`, t: "cell", x: X(i), y, w: CW - 2, h: 19, r: 2.5, s: 1, f: 10, c: `is-mono is-f ${tone}`, o: r === 1 ? 0.75 : 1, ...(from ? { start: from } : {}), delay: instant || step !== r + 1 ? 0 : r === 1 ? i * 0.02 : i * 0.006, g: step === r + 1 ? 0.5 : 0 });
        }
      });
      // A separator inside quotes stops here.
      if (step >= 4) sep.forEach((b, i) => { if (b && inside[i]) list.push({ k: `x${i}`, t: "text", x: X(i), y: ROWS[3][1], s: "✕", c: "is-bad", f: 12 }); });
      if (step === 2 && !instant) list.push({ k: "sweep", t: "cell", x: X0 + N * CW + 3, y: (YT + ROWS[1][1]) / 2, w: 2.5, h: ROWS[1][1] - YT + 34, r: 1, c: "is-cur is-f is-on is-thin", start: [X0, (YT + ROWS[1][1]) / 2], time: N * 0.02, ease: "lin" });
      const max = 16, out = w.out.slice(0, max);
      list.push({ k: "on", t: "text", x: X0 - 12, y: YO, s: "out", a: "end", c: step > 4 ? "is-strong" : "", o: step > 4 ? 1 : 0.5 });
      range(max).forEach((j) => list.push({ k: `o${j}`, t: "cell", x: X0 + (j + 0.5) * OW + 1, y: YO, w: OW - 5, h: 30, c: "is-slot bd-flat" }));
      if (step > 4) out.forEach((i, j) => list.push({ k: `v${i}`, t: "cell", x: X0 + (j + 0.5) * OW + 1, y: YO, w: OW - 7, h: 28, r: 6, s: i, f: 13, c: "is-mono is-ok", start: [X(i), ROWS[3][1]], hop: 14, delay: instant ? 0 : j * 0.22, z: 0.5 }));
      if (step > 4 && w.out.length > max) list.push({ k: "more", t: "text", x: X0 + max * OW, y: YO + 30, s: `and ${w.out.length - max} more`, a: "end", c: "" });
      board.draw(list, instant);
      ui.setCaption(say(null, step));
    }
    function say(f, step) {
      const [, inside, sep] = w.bits, lost = sep.some((b, i) => b && inside[i]);
      return [
        `A 64-byte block, with ⏎ marking a newline. We want every comma and newline outside quotes.${state ? " The preceding block ended inside a quoted field." : ""}`,
        "Two vector comparisons and two `movemask` instructions produce a 64-bit word with a 1 at each quote byte.",
        state ? "A prefix XOR identifies every byte **inside quotes**. Because we enter the block already inside a quote, all bits invert, so inside-quote bytes follow an even number of quotes." : "A prefix XOR identifies every byte **inside quotes**: bit i is 1 whenever an odd number of quotes appear up to byte i.",
        "Two more comparisons and a bitwise OR locate every comma and newline, whether quoted or not.",
        lost ? "A single bitwise AND masks out delimiters inside quotes, leaving only the **true** field boundaries." : "A single bitwise AND masks out delimiters inside quotes. None happen to fall inside quotes here.",
        w.out.length ? "Finally, we extract the bit indices of the 1s. The loop iterates once per **delimiter** rather than once per byte." : "No delimiter falls outside quotes, so nothing is emitted.",
      ][step];
    }
    compute();
    const player = new Player(fig, { frames: FRAMES, interval: 2300, say, apply: draw });
    // After a change of the text, the bits move from their old places to the new ones.
    const again = (step = Math.max(player.i, 4)) => { compute(); player.pause(); if (player.i !== step) player.go(step); else draw(step, step, false); };
    const T = tools(ui);
    const box = T.text("Text", { value: text, max: N, width: 35, clean: (v) => v.replace(/[^\x20-\x7e]/g, "") }, (v) => { text = v; again(); });
    T.toggle("Block starts", [[0, "outside quotes"], [1, "inside quotes"]], state, (v) => { state = v; again(Math.max(player.i, 2)); });
    T.button("Reset", () => { text = START; box.set(text); again(0); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ an addition that finds odd runs */
  register("escape-carry", (fig) => {
    const HALF = 16, N = 2 * HALF, W = 860, H = 372, CW = 23.4, GAP = 26, X0 = 82, YT = 66, YB = 122, YA = [176, 220], YE = 278, YI = 320;
    const START = String.raw`["a\\\"b","c\\"]`;
    let text = START, push = 0, w;
    const ui = frame(fig, { title: "Detecting escaped quotes via carry propagation" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const X = (i) => X0 + (i + 0.5) * CW + (i >= HALF ? GAP : 0), place = (i) => (i < HALF ? 48 + i : i - HALF);   // cells 0 … 15 are bits 48 … 63 of the first word

    /* One word of the scanner, as in the solution of task 2: the bits of the 16 places of the figure. Bit 48 is even,
       and so is bit 0 of the next word, so the parity of a cell is the parity of its place. */
    function word(backslash, first) {
      const b = backslash.map((v, i) => (i === 0 && first ? 0 : v)), begin = b.map((v, i) => +(v && !(i && b[i - 1])));
      const runs = [];
      begin.forEach((v, i) => { if (!v) return; let j = i; while (j < HALF && b[j]) j++; runs.push({ from: i, to: j }); });   // the carry stops at `to`; 16 means that it leaves the word
      return { b, runs, next: +runs.some((r) => r.to === HALF && r.from % 2 === 1) };
    }
    function compute() {
      const ch = range(N, (i) => (i >= push && i < push + text.length ? text[i - push] : "\0")), bs = ch.map((c) => +(c === "\\"));
      const one = word(bs.slice(0, HALF), 0), two = word(bs.slice(HALF), one.next);
      const runs = [...one.runs.map((r) => ({ ...r, word: 0 })), ...two.runs.map((r) => ({ from: r.from + HALF, to: r.to + HALF, word: 1 }))].map((r, id) => ({ ...r, id, odd: r.from % 2, long: (r.to - r.from) % 2 === 1 }));
      const escaped = new Array(N).fill(0);
      runs.forEach((r) => { if (r.long && r.to < N) escaped[r.to] = 1; });
      const quotes = ch.map((c) => +(c === '"')), real = quotes.map((q, i) => q & (1 ^ escaped[i])), inside = prefixXor(real);
      w = { ch, bs, runs, escaped, quotes, real, inside, over: one.next, leaves: one.runs.some((r) => r.to === HALF), two: push + text.length > HALF };
    }
    // The steps: text, bits, begins, the carry in the first word, the carry in the second word, escaped, inside.
    const frames = () => (w.two ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 5, 6]);
    function draw(step, _, instant) {
      const list = [], len = push + text.length;
      const top = YT - 34, dots = [step > 0, step > 1, step > 1, step > 4, step > 5];
      [0, 1].forEach((k) => list.push({ k: `w${k}`, t: "area", x: X(k * HALF) - CW / 2 - 4, y: top, w: HALF * CW + 8, h: YI + 22 - top, r: 12, c: "is-soft", o: k && !w.two ? 0.45 : 1 }, { k: `wt${k}`, t: "text", x: X(k * HALF + HALF / 2 - 0.5), y: top - 14, s: k ? "start of block 2" : "end of block 1", c: "", o: k && !w.two ? 0.45 : 1 }));
      [["text", YT], ["backslash", YB], ["+ even", YA[0]], ["+ odd", YA[1]], ["escaped", YE], ["inside", YI]].forEach(([n, y], r) => list.push({ k: `n${r}`, t: "text", x: X0 - 12, y, s: n, a: "end", c: r < 2 || (r < 4 && step > 1) || (r === 4 && step > 4) || step > 5 ? "is-strong" : "", o: r === 0 || (r === 1 && step > 0) || (r < 4 && step > 1) || (r === 4 && step > 4) || step > 5 ? 1 : 0.45 }));
      for (let i = 0; i < N; i++) {
        const c = w.ch[i], has = c !== "\0", esc = step > 4 && w.quotes[i] && w.escaped[i], ok = step > 4 && w.real[i];
        list.push({ k: `t${i - push}`, t: "cell", x: X(i), y: YT, w: CW - 2.5, h: 26, r: 5, s: show(c), f: 13, c: `is-mono ${has ? (esc ? "is-bad" : ok ? "is-ok" : c === "\\" ? "is-c1" : "") : "is-slot bd-flat"}`, o: has ? 1 : 0.6 });
        if (i % 2 === 0) list.push({ k: `p${i}`, t: "text", x: X(i), y: top + 9, s: place(i), c: "is-tick", f: 10 });
        // A dot is a 0 bit, as in the chapter.
        [YB, ...YA, YE, YI].forEach((y, r) => { if (dots[r] && (i < HALF || w.two)) list.push({ k: `d${r}-${i}`, t: "dot", x: X(i), y, r: 1.3, c: "is-c7 is-f bd-flat", o: 0.5 }); });
        if (step > 0 && w.bs[i]) { const run = step > 1 && w.runs.find((r) => i >= r.from && i < r.to); list.push({ k: `b${i}`, t: "cell", x: X(i), y: YB, w: CW - 3, h: 22, r: 4, s: 1, c: `is-mono is-f ${run ? (run.odd ? "is-c0" : "is-c5") : step > 1 ? "is-c7" : "is-c1"}`, start: [X(i), YT], delay: instant || step !== 1 ? 0 : i * 0.02 }); }
      }
      // The two additions. A run turns into zeros from its beginning on, and the carry runs in front of the zeros.
      if (step > 1) w.runs.forEach((r) => {
        const y = YA[r.odd], tone = r.odd ? "is-c0" : "is-c5", now = step === 3 + r.word, over = step > 3 + r.word, slow = 0.34;
        for (let i = r.from; i < r.to; i++) list.push({ k: `a${r.id}-${i}`, t: "cell", x: X(i), y, w: CW - 3, h: 22, r: 4, s: now || over ? 0 : 1, c: `is-mono ${now || over ? "" : tone}`, o: now || over ? 0.6 : 1, start: [X(i), YB], delay: instant ? 0 : now ? (i - r.from + 0.6) * slow : step === 2 ? 0.1 : 0 });
        const land = r.to % HALF === 0 && r.word === 0 ? null : r.to, gone = land == null || land >= N, len1 = r.to - r.from;
        if (step === 2) list.push({ k: `c${r.id}`, t: "cell", x: X(r.from), y: y - 24, w: 26, h: 18, r: 9, s: "+1", f: 11.5, c: "is-mono is-cur is-f is-on", start: [X(r.from), y - 40], z: 0.8 });
        else if (now || over) {
          const tx = gone ? X0 + HALF * CW + GAP / 2 : X(land);
          if (!(gone && step > 3)) list.push({ k: `c${r.id}`, t: "cell", x: tx, y, w: CW - 3, h: 22, r: 4, s: 1, c: `is-mono is-f ${gone ? "is-cur is-on" : step > 4 ? (r.long ? "is-bad" : "is-c7") : "is-cur is-on"}`, o: step > 4 && !r.long ? 0.55 : 1, ...(now && !instant ? { time: slow * len1, ease: "lin" } : {}), z: now ? 0.9 : 0.3 });
        }
      });
      // The carry that leaves the first word waits for the second one.
      if (w.leaves && step >= 3) list.push({ k: "wait", t: "text", x: X0 + HALF * CW + GAP / 2, y: YI + 38, s: `first byte of block 2 is ${w.over ? "" : "not "}escaped`, c: w.over ? "is-bad" : "is-c5", f: 12.5 }, { k: "waitl", t: "line", x: X0 + HALF * CW + GAP / 2, y: YA[w.over] + 15, x2: X0 + HALF * CW + GAP / 2, y2: YI + 28, c: `${w.over ? "is-bad" : "is-c5"} is-dash`, head: 7 });
      if (step > 4) {
        w.escaped.forEach((e, i) => { if (!e) return; const r = w.runs.find((q) => q.to === i); list.push({ k: `e${i}`, t: "cell", x: X(i), y: YE, w: CW - 3, h: 22, r: 4, s: 1, c: "is-mono is-f is-bad", start: [X(i), r ? YA[r.odd] : YE], z: 0.5 }); });
        w.quotes.forEach((q, i) => { if (q) list.push({ k: `m${i}`, t: "text", x: X(i), y: YT + 25, s: w.escaped[i] ? "✕" : "✓", c: w.escaped[i] ? "is-bad" : "is-ok", f: 13 }); });
      }
      if (step > 5) w.inside.forEach((b, i) => { if (b && i < len) list.push({ k: `i${i}`, t: "cell", x: X(i), y: YI, w: CW - 3, h: 22, r: 4, s: 1, c: "is-mono is-f is-ok", delay: instant ? 0 : i * 0.035 }); });
      board.draw(list, instant);
      ui.setCaption(say(step));
    }
    function say(step) {
      const n = w.runs.length, esc = w.quotes.filter((q, i) => q && w.escaped[i]).length;
      return {
        0: "Whether a quote following a backslash is escaped depends on the parity of the **backslash run** immediately preceding it.",
        1: n ? "Each backslash becomes a 1 bit; adjacent backslashes form a contiguous **run** of 1s." : "This text contains no backslashes, so no quote can be escaped.",
        2: n ? "We add 1 at the start of every run in two passes: one for runs starting at an **even** index (blue), and one for runs starting at an **odd** index (orange)." : "With no runs present, there is nothing to add.",
        3: n ? `The **carry** propagates across each run of 1s and stops at the first 0 after it.${w.leaves ? " One run reaches the end of the block; its carry overflows the word and is saved for the next block." : ""}` : "Both sums are 0.",
        4: w.over ? "The **second block** needs only one carry bit from the first: whether its opening byte is escaped. Here it is, so a backslash at index 0 cannot start a new run." : "The **second block** needs only one carry bit from the first: whether its opening byte is escaped. Here it isn't.",
        5: n ? `A run starting at an even index and ending at an odd one (or vice versa) has **odd** length, so the byte immediately after it is escaped.${w.runs.some((r) => r.long) ? "" : " Here every run has even length."}` : "No byte is escaped.",
        6: `${esc ? `With the escaped ${esc === 1 ? "quote" : "quotes"} masked out, the` : "The"} same prefix XOR as before identifies all bytes **inside strings**.`,
      }[step];
    }
    compute();
    const player = new Player(fig, { frames: frames(), interval: 2500, say, apply: draw });
    const again = () => { compute(); const last = player.i >= player.frames.length - 1 || player.i > 2; player.setFrames(frames(), true); if (last) player.go(player.frames.length - 1); };
    const T = tools(ui);
    T.slider("Shift text right", { min: 0, max: HALF, value: 0, format: (v) => `${v}` }, (v) => { push = v; again(); });
    const box = T.text("Text", { value: text, max: HALF, width: 13, clean: (v) => v.replace(/[^\x20-\x7e]/g, "") }, (v) => { text = v; again(); });
    T.button("Reset", () => { text = START; box.set(text); again(); player.go(0); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ two tables and an AND */
  register("json-index", (fig) => {
    const MAX = 45, W = 872, H = 504, CW = 17, X0 = 98, YT = 34, TX = [98, 542], TP = 20, LY = 142, LP = 23, MX = 480, RY = 310, RP = 26, YP = 470;
    const START = String.raw`{"id": 7, "ok": true, "tags": ["a\"b", null]}`;
    const NAMES = ["comma", "colon", "bracket", "newline / tab", "space"], ROWS = ["structural", "whitespace", "strings", "other", "token start"];
    // The two tables of the solution of task 3. One bit for each group: comma 1, colon 2, brackets 4, tab and line ends 8, space 16.
    const OF_LOW = [16, 0, 0, 0, 0, 0, 0, 0, 0, 8, 8 | 2, 4, 1, 8 | 4, 0, 0], OF_HIGH = [8, 0, 16 | 1, 2, 0, 4, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0];
    let text = START, at = 0, pointed = false, w;
    const ui = frame(fig, { title: "Building a JSON structural index" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const X = (i) => X0 + (i + 0.5) * CW, code = (c) => c.charCodeAt(0), group = (c) => OF_HIGH[code(c) >> 4] & OF_LOW[code(c) & 15];
    function compute() {
      const ch = [...text], esc = [];
      let on = false;
      ch.forEach((c, i) => { esc[i] = on; on = c === "\\" && !on; });
      const quotes = ch.map((c, i) => +(c === '"' && !esc[i])), inside = prefixXor(quotes), structural = ch.map((c) => +((group(c) & 7) !== 0)), space = ch.map((c) => +((group(c) & 24) !== 0));
      const other = ch.map((c, i) => +!(structural[i] || space[i] || inside[i] || quotes[i])), first = other.map((o, i) => +(o && !(i && other[i - 1])));
      const kind = ch.map((c, i) => (structural[i] && !inside[i] ? "is-c5" : quotes[i] && inside[i] ? "is-c2" : first[i] ? "is-c3" : ""));
      w = { ch, quotes, inside, structural, space, other, first, kind, out: range(ch.length).filter((i) => kind[i]) };
    }
    function draw(step, _, instant) {
      const list = [], n = w.ch.length, c = w.ch[at] || " ", hi = code(c) >> 4, lo = code(c) & 15, hit = group(c);
      // The document. After the last step, the places stay bright.
      w.ch.forEach((x, i) => {
        const tone = step >= 5 ? w.kind[i] : step >= 1 && step < 5 && i !== at ? "" : "";
        list.push({ k: `t${i}`, t: "cell", x: X(i), y: YT, w: CW - 1.5, h: 27, r: 4, s: x === " " ? "" : show(x), f: 12.5, c: `is-mono is-pick ${i === at ? "is-cur is-on" : tone || (step >= 5 ? "is-slot" : "")}`, z: i === at ? 0.6 : 0.15 });
      });
      // The two tables: a column for each value of a half, and a lamp for each group.
      [[OF_HIGH, hi, "high nibble"], [OF_LOW, lo, "low nibble"]].forEach(([table, sel, name], k) => {
        const tx = (v) => TX[k] + (v + 0.5) * TP;
        list.push({ k: `tn${k}`, t: "text", x: TX[k] + 8 * TP, y: LY + 5 * LP + 4, s: name, c: "is-strong", f: 12.5 });
        list.push({ k: `sel${k}`, t: "area", x: tx(sel) - TP / 2, y: LY - 41, w: TP, h: 5 * LP + 31, r: 7, c: "is-cur" });
        range(16).forEach((v) => {
          list.push({ k: `h${k}-${v}`, t: "text", x: tx(v), y: LY - 26, s: hex(v, 1), c: v === sel ? "is-cur is-code" : "is-tick", f: v === sel ? 14 : 11 });
          range(5).forEach((b) => { const on = table[v] >> b & 1; list.push({ k: `l${k}-${v}-${b}`, t: "dot", x: tx(v), y: LY + b * LP, r: on ? 5.2 : 2, c: on ? (v === sel ? "is-cur is-f is-on" : "is-c7") : "is-c7 is-f bd-flat", o: on ? 1 : 0.28 }); });
        });
        // A lamp that is on sends its answer to the middle.
        range(5).forEach((b) => { if (table[sel] >> b & 1) list.push({ k: `w${k}-${b}`, t: "line", x: tx(sel) + (k ? -8 : 8), y: LY + b * LP, x2: MX + (k ? 54 : -54), y2: LY + b * LP, c: hit >> b & 1 ? "is-ok is-bold" : "is-cur", start: [tx(sel), LY + b * LP] }); });
      });
      list.push({ k: "byte", t: "cell", x: MX, y: LY - 48, w: 48, h: 32, r: 8, s: hex(code(c)), f: 16, c: "is-mono is-cur", z: 0.4 }, { k: "bl", t: "line", x: MX - 28, y: LY - 48, x2: TX[0] + (hi + 0.5) * TP, y2: LY - 42, q: [MX - 60, LY - 76], c: "is-cur" }, { k: "br", t: "line", x: MX + 28, y: LY - 48, x2: TX[1] + (lo + 0.5) * TP, y2: LY - 42, q: [MX + 44, LY - 76], c: "is-cur" });
      NAMES.forEach((name, b) => { const on = hit >> b & 1; list.push({ k: `and${b}`, t: "cell", x: MX, y: LY + b * LP, w: 104, h: 19, r: 9, s: name, f: 11.5, c: on ? "is-ok is-f is-on" : "is-slot bd-flat", z: on ? 0.6 : 0 }); });
      // The whole block: one row of bits for each question.
      ROWS.forEach((name, r) => {
        const y = RY + r * RP, known = step >= [1, 1, 2, 3, 4][r], bits = [w.structural, w.space, w.inside, w.other, w.first][r], fresh = step === [1, 1, 2, 3, 4][r];
        list.push({ k: `rn${r}`, t: "text", x: X0 - 12, y, s: name, a: "end", c: known ? "is-strong" : "", f: 11.5, o: known ? 1 : 0.5 });
        w.ch.forEach((_x, i) => {
          if (!known || !bits[i]) { list.push({ k: `d${r}-${i}`, t: "dot", x: X(i), y, r: 1.3, c: "is-c7 is-f bd-flat", o: known ? 0.55 : 0.22 }); return; }
          const lost = r === 0 && step >= 2 && w.inside[i], quote = r === 2 && w.quotes[i];
          list.push({ k: `b${r}-${i}`, t: "cell", x: X(i), y, w: CW - 2, h: 19, r: 3.5, s: lost ? "✕" : 1, f: 10.5, c: `is-mono ${lost ? "is-bad" : r === 2 && !quote ? "is-c2" : `is-f ${["is-c5", "is-c7", "is-c2", "is-c3", "is-c3"][r]}`}`, o: r === 1 ? 0.6 : r === 3 ? 0.75 : 1, start: [X(i), r === 4 ? RY + 3 * RP : r === 3 ? y : YT], delay: instant || !fresh ? 0 : i * 0.012 });
        });
      });
      const PW = Math.min(44, 765 / Math.max(17, w.out.length));
      list.push({ k: "pn", t: "text", x: X0 - 12, y: YP, s: "indices", a: "end", c: step >= 5 ? "is-strong" : "", o: step >= 5 ? 1 : 0.5 });
      range(Math.max(17, w.out.length)).forEach((j) => list.push({ k: `ps${j}`, t: "cell", x: X0 + (j + 0.5) * PW, y: YP, w: PW - 4, h: 29, c: "is-slot bd-flat" }));
      if (step >= 5) w.out.forEach((i, j) => list.push({ k: `o${i}`, t: "cell", x: X0 + (j + 0.5) * PW, y: YP, w: PW - 6, h: 27, r: 6, s: i, f: PW > 30 ? 13 : 10.5, c: `is-mono ${w.kind[i]}`, start: [X(i), RY + (w.kind[i] === "is-c5" ? 0 : w.kind[i] === "is-c2" ? 2 : 4) * RP], hop: 12, delay: instant ? 0 : j * 0.09, z: 0.4 }));
      board.draw(list, instant);
      ui.setCaption(pointed ? look() : say(null, step));
    }
    // What the two tables say about the byte that is marked.
    function look() {
      const c = w.ch[at] || " ", hi = code(c) >> 4, lo = code(c) & 15, hit = group(c), allows = (bits) => NAMES.filter((_n, b) => bits >> b & 1).map((x) => `“${x}”`).join(" and ") || "nothing";
      const name = `${c === " " ? "Space" : `Byte \`${show(c)}\``} is 0x${hex(code(c))}`;
      if (!OF_HIGH[hi]) return `${name}. None of the target character classes begins with high nibble 0x${hex(hi, 1)}, so the low nibble cannot produce a match.`;
      if (OF_HIGH[hi] === OF_LOW[lo]) return `${name}. Both nibbles allow only ${allows(hit)}, settling the classification immediately.`;
      return `${name}. Its high nibble allows ${allows(OF_HIGH[hi])}, while its low nibble allows ${allows(OF_LOW[lo])}. ${hit ? `Their intersection selects ${allows(hit)}.` : "Their intersection is empty, so this byte belongs to none of the classes."}`;
    }
    function say(f, step) {
      return step === 0 ? look() : [
        "",
        "Two `pshufb` lookups classify all bytes in parallel, producing two bitmasks: one for the **six structural characters** and one for **whitespace**.",
        `Our escape-aware prefix XOR identifies **string interiors**.${w.structural.some((b, i) => b && w.inside[i]) ? " Commas and brackets inside strings are masked out." : ""}`,
        "Every remaining byte belongs to a number or a keyword (`true`, `false`, `null`); we group these as **other**.",
        "We need only the **opening byte** of each such token, so any byte preceded by another token byte is cleared.",
        `Stage 2 now inspects just **${w.out.length} of the ${w.ch.length} bytes**: structural characters (blue), opening quotes (green), and the starts of numbers or keywords (yellow).`,
      ][step];
    }
    compute();
    const player = new Player(fig, { frames: range(6), interval: 2700, say, apply: (f, i, instant) => { pointed = false; draw(f, i, instant); } });
    const point = (i) => { if (i < 0 || i >= w.ch.length || (i === at && pointed)) return; player.pause(); at = i; pointed = true; draw(player.i, player.i, false); };
    board.svg.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse") return; const [x, y] = board.at(e); if (Math.abs(y - YT) < 18) point(Math.floor((x - X0) / CW)); });
    board.pick((k) => { if (k[0] === "t") point(+k.slice(1)); });
    const T = tools(ui);
    T.button("Run full block", () => { player.go(0); player.play(); }, "is-primary");
    const box = T.text("Document", { value: text, max: MAX, width: 26, clean: (v) => v.replace(/[^\x20-\x7e]/g, "") }, (v) => { text = v || " "; at = Math.min(at, text.length - 1); compute(); player.pause(); draw(player.i, player.i, false); });
    T.button("Reset", () => { text = START; box.set(text); at = 0; compute(); player.go(0); });
    player.playWhenVisible();
  });

  /* ============================================ three tables know all mistakes */
  register("utf8-lookup", (fig) => {
    const W = 872, H = 424, YB = 82, CW = 44, TX = [148, 390, 632], TP = 13, LY = 196, LP = 23, RX = 852;
    const NAMES = ["too short", "too long", "overlong (3B)", "out of range", "surrogate", "overlong (2B)", "overlong (4B)", "two continuations"];
    // The three tables of utf8.cpp. Bit 6 is also for the bytes F5 to FF, which are always too large.
    const SHORT = 1, LONG = 2, OVER3 = 4, LARGE = 8, SURR = 16, OVER2 = 32, OVER4 = 64, TWO = 128, ANY = SHORT | LONG | TWO, BIG = ANY | LARGE | OVER4, NEXT = LONG | OVER2 | TWO;
    const TABLES = [
      [...range(8, () => LONG), ...range(4, () => TWO), SHORT | OVER2, SHORT, SHORT | OVER3 | SURR, SHORT | LARGE | OVER4],
      [ANY | OVER2 | OVER3 | OVER4, ANY | OVER2, ANY, ANY, ANY | LARGE, ...range(8, () => BIG), BIG | SURR, BIG, BIG],
      [...range(8, () => SHORT), NEXT | OVER3 | OVER4, NEXT | OVER3 | LARGE, NEXT | SURR | LARGE, NEXT | SURR | LARGE, ...range(4, () => SHORT)],
    ];
    const TEXTS = { good: ["Valid UTF-8", "C3 9C 20 E6 9D B1 E4 BA AC 20 F0 9F 90 9F"], path: ["Overlong RFC path", "2F C0 AE 2E 2F"], cut: ["Truncated character", "E6 9D 2C 20 E4 BA AC"], half: ["UTF-16 surrogate", "61 ED A0 80 62"] };
    let kind = "good", bytes, frames;
    const ui = frame(fig, { title: "Validating UTF-8 with three lookup tables" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const parse = (t) => (t.match(/[0-9a-f]{1,2}/gi) || []).slice(0, 18).map((x) => parseInt(x, 16));
    const at = (i) => (i >= 0 && i < bytes.length ? bytes[i] : 0);
    // The answers for the pair that ends at byte i, and the third or fourth byte of a longer character.
    function look(i) {
      const a = at(i - 1), b = at(i), sel = [a >> 4, a & 15, b >> 4], got = TABLES.map((t, k) => t[sel[k]]), and = got[0] & got[1] & got[2];
      const must = at(i - 2) >= 0xe0 || at(i - 3) >= 0xf0 ? TWO : 0;
      return { i, sel, got, and, must, error: and ^ must };
    }
    function make() { frames = [...range(bytes.length + 1, look), { end: true }]; frames.forEach((f) => { f.cap = tell(f); }); }
    function tell(f) {
      if (f.end) return frames.some((q) => q.error) ? "The input is **invalid UTF-8**, so validation returns false." : "The input is **valid UTF-8**. In SIMD, the same three lookups validate 32 byte pairs at once.";
      const x = at(f.i - 1), pair = `${hex(x)} ${hex(at(f.i))}`, has = (bits) => f.error & bits, last = f.i === bytes.length;
      if (last && f.error) return "The final character is **truncated**. Appending a sentinel 0 byte after the input catches this.";
      if (f.error & 127) return has(OVER2) ? `${pair} is **overlong**: an illegal two-byte encoding of a character that fits in one byte.`
        : has(SURR) ? `${pair} encodes a **UTF-16 surrogate** (U+D800–U+DFFF), which is not a valid Unicode scalar value.`
        : has(OVER3) ? `${pair} is **overlong**: this code point fits in two bytes.`
        : has(LARGE) || x >= 0xf5 ? `${pair} is **out of range**: it exceeds the Unicode maximum U+10FFFF.`
        : has(OVER4) ? `${pair} is **overlong**: this code point fits in three bytes.`
        : has(SHORT) ? `This sequence is **too short**: ${hex(x)} begins a multibyte character, but ${hex(at(f.i))} is not a continuation byte.`
        : `This sequence is **too long**: ${hex(at(f.i))} is an unexpected continuation byte after a complete character ending at ${hex(x)}.`;
      if (f.error) return f.must ? `**Missing continuation byte.** The multibyte character preceding ${hex(at(f.i))} requires another continuation here.` : "**Unexpected continuation pair**: two consecutive continuation bytes appear where no preceding lead byte expects them.";
      return f.i === 0 ? "Each bit position represents one error class. A byte pair triggers an error when the same bit is set in **all three tables**. We prepend a 0 sentinel before the input."
        : last ? "We also append a 0 sentinel after the input so that a truncated trailing character cannot go unnoticed."
        : f.and & TWO ? `All three tables flag “two continuations”, which is expected here because both bytes belong to a ${at(f.i - 2) >= 0xf0 || at(f.i - 3) >= 0xf0 ? "four" : "three"}-byte sequence.`
        : "The three table entries share no set bit, so this byte pair is valid.";
    }
    // The characters of the text: a bracket with the character above its bytes.
    function characters() {
      const out = [];
      for (let i = 0; i < bytes.length;) {
        const b = bytes[i], n = b < 0x80 ? 1 : b >= 0xc2 && b < 0xe0 ? 2 : b >= 0xe0 && b < 0xf0 ? 3 : b >= 0xf0 && b < 0xf5 ? 4 : 1;
        let s = "?";
        try { s = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes.slice(i, i + n))); } catch { s = "?"; }
        const len = s === "?" ? 1 : n;
        out.push([i, len, s]); i += len;
      }
      return out;
    }
    function draw(f, step, instant) {
      const list = [], n = bytes.length, x0 = (W - (n + 2) * CW) / 2, X = (i) => x0 + (i + 1.5) * CW, till = f.end ? n + 1 : f.i, seen = frames.slice(0, f.end ? n + 1 : f.i + 1).filter((q) => q.error).map((q) => q.i);
      characters().forEach(([i, len, s]) => list.push(...bracket(`ch${i}`, X(i) - 15, X(i + len - 1) + 15, YB - 27, "", { c: s === "?" ? "is-bad" : "" }), { k: `cs${i}`, t: "text", x: (X(i) + X(i + len - 1)) / 2, y: YB - 46, s: s === " " ? "␣" : s, c: s === "?" ? "is-bad is-strong" : "is-strong", f: 19 }));
      bytes.forEach((b, i) => list.push({ k: `b${i}`, t: "cell", x: X(i), y: YB, w: CW - 6, h: 32, r: 6, s: hex(b), f: 13.5, c: `is-mono ${seen.includes(i) ? "is-bad is-on" : i <= till - (f.end ? 0 : 1) ? "is-ok" : ""}`, g: seen.includes(i) ? 1 : 0, z: 0.3 }));
      list.push({ k: "b-1", t: "cell", x: X(-1), y: YB, w: CW - 6, h: 32, r: 6, s: "00", f: 13.5, c: "is-mono is-ghost", o: 0.6 });
      list.push({ k: `b${n}`, t: "cell", x: X(n), y: YB, w: CW - 6, h: 32, r: 6, s: "00", f: 13.5, c: `is-mono ${seen.includes(n) ? "is-bad is-on" : "is-ghost"}`, o: seen.includes(n) ? 1 : 0.6 });
      if (!f.end) list.push({ k: "pair", t: "area", x: X(f.i - 1) - CW / 2 + 0.5, y: YB - 21, w: 2 * CW - 1, h: 42, r: 10, c: "is-cur", o: 0.95 });
      NAMES.forEach((s, b) => list.push({ k: `n${b}`, t: "text", x: TX[0] - 12, y: LY + b * LP, s, a: "end", c: !f.end && f.error >> b & 1 ? "is-bad is-strong" : "", f: 12 }));
      ["first byte: high nibble", "first byte: low nibble", "second byte: high nibble"].forEach((s, k) => {   // the names are below, where no line crosses them
        const tx = (v) => TX[k] + (v + 0.5) * TP;
        list.push({ k: `t${k}`, t: "text", x: TX[k] + 8 * TP, y: LY + 8 * LP + 4, s, c: "is-strong", f: 12.5 });
        if (!f.end) list.push({ k: `s${k}`, t: "area", x: tx(f.sel[k]) - TP / 2, y: LY - 35, w: TP, h: 8 * LP + 24, r: 5, c: "is-cur" }, { k: `w${k}`, t: "line", x: X(f.i - (k < 2 ? 1 : 0)) + (k < 2 ? k * 9 - 4.5 : -4.5), y: YB + 23, x2: tx(f.sel[k]), y2: LY - 38, q: [tx(f.sel[k]), YB + 40], c: "is-cur" });
        range(16).forEach((v) => {
          const sel = !f.end && f.sel[k] === v;
          list.push({ k: `h${k}-${v}`, t: "text", x: tx(v), y: LY - 24, s: hex(v, 1), c: sel ? "is-cur is-code" : "is-tick", f: sel ? 13 : 10.5 });
          range(8).forEach((b) => { const on = TABLES[k][v] >> b & 1, all = sel && f.and >> b & 1; list.push({ k: `l${k}-${v}-${b}`, t: "dot", x: tx(v), y: LY + b * LP, r: on ? 4.6 : 1.6, c: on ? (sel ? `${all ? (f.error >> b & 1 ? "is-bad" : "is-ok") : "is-cur"} is-f is-on` : "is-c7") : "is-c7 is-f bd-flat", o: on ? (sel ? 1 : 0.75) : 0.25 }); });
        });
      });
      list.push({ k: "at", t: "text", x: RX, y: LY + 8 * LP + 4, s: "AND", c: "is-strong", f: 12.5 });
      range(8).forEach((b) => {
        const y = LY + b * LP, on = !f.end && f.and >> b & 1, bad = !f.end && f.error >> b & 1;
        list.push({ k: `r${b}`, t: "dot", x: RX, y, r: 7, c: bad ? `is-bad ${on ? "is-f is-on" : "is-thick"}` : on ? "is-ok is-f is-on" : "is-slot bd-flat", z: on ? 0.6 : 0 });
        if (on) list.push({ k: `rl${b}`, t: "line", x: TX[0] + (f.sel[0] + 0.5) * TP, y, x2: RX - 9, y2: y, c: bad ? "is-bad" : "is-ok", start: [TX[0] + (f.sel[0] + 0.5) * TP, y], o: 0.8 });
      });
      board.draw(list, instant);
      ui.setCaption(f.cap);
    }
    bytes = parse(TEXTS[kind][1]); make();
    const player = new Player(fig, { frames, interval: 1250, apply: draw });
    const load = (t) => { bytes = parse(t); make(); player.setFrames(frames); };
    const T = tools(ui);
    const pick = T.toggle("Input", Object.entries(TEXTS).map(([k, v]) => [k, v[0]]), kind, (k) => { kind = k; load(TEXTS[k][1]); box.set(TEXTS[k][1]); player.play(); });
    const box = T.text("Bytes", { value: TEXTS[kind][1], max: 53, width: 26, clean: (v) => v.replace(/[^0-9a-f ]/gi, "").toUpperCase() }, (v) => { pick.set(""); load(v); player.go(player.frames.length - 1); });
    player.playWhenVisible();
  });

  /* ============================================ eight digits in one word */
  register("swar-digits", (fig) => {
    const W = 820, H = 432, CW = 84, X0 = 134, Y = [42, 108, 174, 246, 314, 382], NAMES = ["input", "XOR 0x30…", "shift", "× 10", "× 100", "× 10,000"], TAIL = ",19.99~4";
    let text = "4711", w;
    const ui = frame(fig, { title: "Parsing eight ASCII digits in one word" });
    const board = new Board(ui, W, H, { min: 700 });
    const X = (i, size = 1) => X0 + (i + 0.5) * size * CW;
    function compute() {
      const n = text.length, ch = [...(text + TAIL).slice(0, 8)], v = ch.map((c) => c.charCodeAt(0) ^ 0x30), sh = range(8, (i) => (i < 8 - n ? 0 : v[i - (8 - n)]));
      const j = [sh]; for (let k = 0; k < 3; k++) j.push(range(4 >> k, (i) => j[k][2 * i] * 10 ** 2 ** k + j[k][2 * i + 1]));
      w = { n, ch, v, sh, j, bad: sh.map((x) => +(x > 9)) };
      w.wrong = w.bad.some(Boolean);
    }
    // The steps: the text, XOR, the shift, the test, and three rounds in which neighbours join.
    function draw(step, _, instant) {
      const list = [], n = w.n, gap = 8 - n, dead = w.wrong && step > 3;
      NAMES.forEach((s, r) => { const on = step >= [0, 1, 2, 4, 5, 6][r]; list.push({ k: `n${r}`, t: "text", x: X0 - 16, y: Y[r], s, a: "end", c: on ? "is-strong" : "", f: 12.5, o: on ? 1 : 0.45 }); });
      w.ch.forEach((c, i) => {
        const mine = i < n;
        list.push({ k: `t${i}`, t: "cell", x: X(i), y: Y[0], w: CW - 10, h: 36, r: 8, s: show(c === "~" ? "\n" : c), f: 17, c: `is-mono ${mine ? "is-c5" : ""}`, o: mine ? 1 : 0.5, sub: step === 0 ? hex(c.charCodeAt(0)) : "" });
        if (step > 0) list.push({ k: `v${i}`, t: "cell", x: X(i), y: Y[1], w: CW - 10, h: 36, r: 8, s: w.v[i], f: 17, c: `is-mono ${mine ? (w.v[i] > 9 ? "is-bad" : "is-c5") : ""}`, o: mine ? 1 : 0.5, start: [X(i), Y[0]] });
        // The shift pushes the bytes after the number out of the word, on the right, and zeros come in on the left.
        if (step > 1) { const to = i + gap, out = to > 7; list.push({ k: `s${i}`, t: "cell", x: out ? X(7) + CW + 20 + (to - 8) * 12 : X(to), y: Y[2], w: CW - 10, h: 36, r: 8, s: w.v[i], f: 17, c: `is-mono ${out ? "" : w.bad[to] && step > 2 ? "is-bad is-on" : "is-c5"}`, o: out ? 0 : 1, start: [X(i), Y[1]], time: instant ? undefined : 0.7, ease: "io" }); }
      });
      if (step > 1) range(gap).forEach((i) => list.push({ k: `z${i}`, t: "cell", x: X(i), y: Y[2], w: CW - 10, h: 36, r: 8, s: 0, f: 17, c: "is-mono is-c7", start: [X(i) - gap * CW, Y[2]], time: instant ? undefined : 0.7, ease: "io" }));
      // The test: 0x76 + v has its highest bit set if v is more than 9.
      if (step > 2) w.sh.forEach((x, i) => list.push({ k: `h${i}`, t: "dot", x: X(i) + CW / 2 - 14, y: Y[2] - 13, r: 4.5, c: w.bad[i] ? "is-bad is-f is-on" : "is-slot", z: 0.8 }));
      [1, 2, 3].forEach((k) => {
        const size = 2 ** k, y = Y[k + 2], on = step > k + 2 && !dead;
        range(8 >> k).forEach((i) => {
          list.push({ k: `g${k}-${i}`, t: "cell", x: X(i, size), y, w: size * CW - 10, h: 36, r: 8, c: "is-slot bd-flat" });
          if (!on) return;
          const [a, b] = [w.j[k - 1][2 * i], w.j[k - 1][2 * i + 1]], base = 10 ** (size / 2), dim = !w.j[k][i];
          list.push({ k: `j${k}-${i}`, t: "cell", x: X(i, size), y, w: size * CW - 12, h: 34, r: 8, s: String(w.j[k][i]).padStart(size, "0"), f: 17 + k, c: `is-mono ${dim ? "is-c7" : "is-c2"} ${step === k + 3 ? "is-on" : ""}`, start: [X(i, size), Y[k + 1]], g: step === k + 3 && !dim ? 0.6 : 0, z: 0.4 });
          [0, 1].forEach((q) => list.push({ k: `a${k}-${i}-${q}`, t: "line", x: X(2 * i + q, size / 2), y: Y[k + 1] + 19, x2: X(2 * i + q, size / 2), y2: y - 19, c: dim ? "is-hair" : "is-c2" }));
          list.push({ k: `f${k}-${i}`, t: "text", x: X(i, size), y: (Y[k + 1] + y) / 2 - (k === 1 ? 0 : 1), s: `${a} · ${comma(base)} + ${b}`, c: dim ? "is-tick" : "is-code", f: k === 1 ? 10.5 : 12 });
        });
      });
      if (dead) list.push({ k: "dead", t: "text", x: X0 + 4 * CW, y: Y[5], s: "return false", c: "is-bad is-code", f: 18 });
      board.draw(list, instant);
      ui.setCaption(say(null, step));
    }
    function say(f, step) {
      const gap = 8 - w.n, badAt = w.bad.indexOf(1);
      return [
        gap ? `We load 8 bytes at once even though the integer has only ${["", "one", "two", "three", "four", "five", "six", "seven"][w.n]} ${w.n === 1 ? "digit" : "digits"}; the trailing bytes belong to subsequent fields.` : "We load 8 bytes at once, matching the exact length of this integer.",
        "A single XOR with 0x30 per byte maps ASCII digits `0`–`9` (0x30–0x39) directly to values 0–9.",
        gap ? "We **shift** the digits to the end of the word, discarding trailing bytes and zero-padding the missing leading positions." : "The digits fill the entire word, so no shift is required.",
        w.wrong ? `We add 0x76 to every byte. Because \`${show(w.ch[badAt - gap])}\` exceeds 9, the addition sets the byte's sign bit, flagging a **non-digit**.` : "To validate all eight bytes at once, we add 0x76 to each: any value above 9 would overflow into the high bit.",
        "Next, we **combine** adjacent digit pairs in parallel: one multiplication by 10 and one addition handle all four pairs at once.",
        "A second multiply-and-add by 100 combines adjacent two-digit pairs into four-digit halves.",
        "A final multiplication by 10,000 combines both halves — with no loop and no length-dependent branch.",
      ][w.wrong && step > 3 ? 3 : step];
    }
    compute();
    const player = new Player(fig, { frames: range(7), interval: 2300, say, apply: draw });
    const change = (v) => { text = v || "0"; compute(); player.pause(); if (player.i < 6) player.go(6); else draw(6, 6, false); };
    const T = tools(ui);
    const box = T.text("Number", { value: text, max: 8, width: 7.5, clean: (v) => v.replace(/[^\x21-\x7e]/g, "") }, change);
    [["42", "42"], ["12345678", "12345678"], ["Invalid character", "12a4"]].forEach(([name, v]) => T.button(name, () => { box.set(v); text = v; compute(); player.go(0); player.play(); }));
    player.playWhenVisible();
  });

  /* ============================================ the nearest double */
  /* The steps of task 5, with exact integers. It gives the double and everything that the figure shows. */
  function nearestDouble(text) {
    const m = /^(\d*)(?:\.(\d*))?(?:e([+-]?\d{1,4}))?$/i.exec(text.trim());
    if (!m || !((m[1] || "") + (m[2] || ""))) return null;
    const all = ((m[1] || "") + (m[2] || "")).replace(/^0+/, ""), q0 = +(m[3] || 0) - (m[2] || "").length;
    if (!all) return null;
    const cut = all.length > 19, w = BigInt(all.slice(0, 19)), q = q0 + Math.max(0, all.length - 19), exact = BigInt(all), M64 = (1n << 64n) - 1n;
    const size = (x) => x.toString(2).length;
    if (q < -342 || q > 308) return null;
    // The first 128 bits of 5^q, as in powers.hpp.
    let five;
    const n = 5n ** BigInt(Math.abs(q));
    if (q >= 0) five = size(n) <= 128 ? n << BigInt(128 - size(n)) : n >> BigInt(size(n) - 128);
    else { five = (1n << BigInt(127 + size(n))) / n; if (size(five) < 128) five = (1n << BigInt(128 + size(n))) / n; if (q >= -27) five += 1n; }
    const high5 = five >> 64n, low5 = five & M64;
    function nearest(w0) {
      const shift = 64 - size(w0), wn = w0 << BigInt(shift);
      let p = wn * high5, twice = false;
      const once = p;
      if (((p >> 64n) & 0x1ffn) === 0x1ffn) { p += (wn * low5) >> 64n; twice = true; }
      const high = p >> 64n, low = p & M64, top = Number(high >> 63n), e = Number((217706n * BigInt(q)) >> 16n) + 63 + top - shift + 1023;
      let mant = high >> BigInt(9 + top);
      const drop = Math.max(0, 1 - e);   // a subnormal number has fewer bits
      if (drop > 60) return null;
      if (!drop && low <= 1n && q >= -4 && q <= 23 && (mant & 3n) === 1n && mant << BigInt(9 + top) === high) mant &= ~1n;
      mant >>= BigInt(drop);
      const mid = mant; mant = (mant + (mant & 1n)) >> 1n;
      const bits = drop ? mant : (BigInt(e - 1) << 52n) + mant;
      return { wn, shift, once, p, twice, top, e, drop, mid, bits: bits > 0x7ffn << 52n ? 0x7ffn << 52n : bits };
    }
    const r = nearest(w);
    if (!r) return null;
    const next = cut ? nearest(w + 1n) : r, slow = cut && all.slice(19).replace(/0/g, "") !== "" && next.bits !== r.bits;
    const quick = !cut && w <= 1n << 53n && q >= -22 && q <= 22;
    // The exact value as a fraction, and the double below it.
    const num = q0 >= 0 ? exact * 10n ** BigInt(q0) : exact, den = q0 >= 0 ? 1n : 10n ** BigInt(-q0);
    const e2 = Math.max((() => { let k = size(num) - size(den); if (k >= 0 ? num < den << BigInt(k) : num << BigInt(-k) < den) k--; return k; })() - 52, -1074);
    const N = e2 >= 0 ? num : num << BigInt(-e2), D = e2 >= 0 ? den << BigInt(e2) : den, below = N / D, rest = N - below * D;
    const part = Number((rest << 80n) / D) / 2 ** 80;   // the place between the double below (0) and the one above (1)
    const view = new DataView(new ArrayBuffer(8)), value = (bits) => { view.setBigUint64(0, bits); return view.getFloat64(0); };
    const bitsOf = (mantissa) => (e2 === -1074 ? mantissa : mantissa + (BigInt(e2 + 1074) << 52n));
    const up = 2n * rest > D || (2n * rest === D && below % 2n === 1n), right = bitsOf(below + (up ? 1n : 0n));
    if (right >= 0x7ffn << 52n) return { huge: true };
    const bits = slow ? right : r.bits, unit = 1 / 2 ** (10 + r.top + r.drop);   // 1 in the upper word, in units of the gap between two doubles
    // How far below the true value the product can be, and how far above.
    const k = BigInt(74 + r.top + r.drop), first = Number(((r.once & ((1n << k) - 1n)) << 60n) >> k) / 2 ** 60;
    let lo = first, hi = first + unit;
    if (r.twice) { lo = part; hi = part; }
    if (cut) { const rel = Number((BigInt(all.slice(19).padEnd(3, "0").slice(0, 3)) * 1n)) / 1000, one = (Number(below) + part) / Number(w); lo = part - rel * one; hi = lo + one; }
    return { w, q, cut, high5, r, quick, slow, bits, right, value: value(bits), below, part, unit, lo, hi, tie: 2n * rest === D, up, even: below % 2n === 0n, near: [-1n, 0n, 1n, 2n].map((d) => (below + d < 0n ? null : value(bitsOf(below + d)))), digits: all.length };
  }
  register("eisel-lemire", (fig) => {
    const W = 872, H = 424, BX = 52, BP = 6, BY = 116, NY = 240, L = 326, GAP = 220, ZY = 358, ZX = 436, ZW = 740, WAYS = ["fast shortcut", "1 multiplication", "2 multiplications", "slow fallback"];
    const TEXTS = [["0.1", "0.1"], ["19.99", "19.99"], ["1e23", "1e23"], ["9007199254740993", "9007199254740993"], ["1.7e-35", "1.7e-35"], ["The number that hung PHP", "2.2250738585072011e-308"], ["25 digits", "1.000000000000000111022302"]];
    let text = "0.1", d;
    const ui = frame(fig, { title: "Eisel–Lemire: rounding to the nearest double" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const ten = (q) => (q < 7 ? comma(10 ** q) : `10${[...String(q)].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[c]).join("")}`);
    const grouped = (n) => hex(n, 16).match(/.{4}/g).join(" ");
    const name = (v) => (v == null ? "" : v === Infinity ? "infinity" : String(v));
    function draw(instant) {
      const list = [];
      if (!d || d.huge) {
        list.push({ k: "none", t: "text", x: W / 2, y: H / 2, s: d ? "infinity" : "?", c: d ? "is-strong" : "is-bad", f: 26 });
        board.draw(list, instant); ui.setCaption(d ? "This value exceeds the largest finite `double`, so it overflows to infinity." : "Enter any positive decimal number, such as `3.14` or `6.02e23`."); return;
      }
      const way = d.slow ? 3 : d.quick ? 0 : d.r.twice ? 2 : 1;
      WAYS.forEach((s, i) => list.push({ k: `way${i}`, t: "cell", x: 122 + i * 209, y: 20, w: 196, h: 28, r: 14, s, f: 12.5, c: i === way ? (i === 3 ? "is-bad is-f is-on" : i ? "is-cur is-f is-on" : "is-ok is-f is-on") : "is-slot bd-flat", z: i === way ? 0.6 : 0 }));
      const side = [["w", d.w.toLocaleString("en-US") + (d.cut ? " …" : ""), 52, 190], ["q", String(d.q).replace("-", "−"), 326, 342], ["top 64 bits of 5^q", grouped(d.high5), 436, 598]];
      side.forEach(([n, v, x, vx], i) => list.push({ k: `n${i}`, t: "text", x, y: 62, s: n, a: "start", c: "", f: 12 }, { k: `v${i}`, t: "text", x: i ? vx : 70, y: 62, s: v, a: "start", c: "is-num", f: i === 2 ? 13 : 14 }));
      // The product as 128 bits: a 0 may stand in front, then come the bits of the double, the bit for the rounding, and the 9 bits.
      const P = d.r.p, lead = 1 - d.r.top, keep = Math.max(0, 53 - d.r.drop), kind = (i) => (i < lead ? 4 : i < lead + keep ? 0 : i === lead + keep ? 1 : i >= 55 && i < 64 ? 2 : i < 55 ? 3 : 4), CLS = ["is-c5", "is-c0", "is-c6", "is-c7", "is-c7"];
      range(128).forEach((i) => { const on = P >> BigInt(127 - i) & 1n, q = kind(i); list.push({ k: `b${i}`, t: "cell", x: BX + (i + 0.5) * BP, y: BY, w: BP - 1.2, h: 26, r: 1.5, c: `is-thin bd-flat ${on ? `is-f ${CLS[q]}` : "is-slot"}`, o: on ? (q < 3 ? 1 : 0.45) : 0.8, delay: instant ? 0 : i * 0.003 }); });
      const bx = (i) => BX + i * BP;
      list.push({ k: "pl", t: "text", x: BX, y: BY - 25, s: "w · 5^q, 128 bits", a: "start", c: "is-strong" });
      list.push(...bracket("br0", bx(lead), bx(lead + keep) - 1, BY + 19, `${keep} significand bits`, { up: false, c: "is-c5" }), ...bracket("br2", bx(55) + 1, bx(64) - 1, BY + 19, "9 guard bits: all 1?", { up: false, c: "is-c6" }), { k: "rt", t: "text", x: bx(lead + keep) + 3, y: BY - 25, s: "rounding bit", c: "is-c0", f: 11.5 }, { k: "rl", t: "line", x: bx(lead + keep) + 3, y: BY - 18, x2: bx(lead + keep) + 3, y2: BY - 14, c: "is-c0" });
      // The number line with four doubles. The thin lines are the middles.
      const X = (u) => L + u * GAP, vx = X(d.part), goal = d.bits === d.right ? (d.up ? 1 : 0) : d.up ? 0 : 1;
      list.push({ k: "nl", t: "line", x: 40, y: NY, x2: W - 40, y2: NY, c: "is-axis" });
      [-1, 0, 1, 2].forEach((u, i) => { if (d.near[i] == null) return; const win = u === goal; list.push({ k: `t${i}`, t: "line", x: X(u), y: NY - 13, x2: X(u), y2: NY + 13, c: win ? "is-ok is-wide is-on" : "is-bold" }, { k: `tn${i}`, t: "text", x: X(u), y: NY - 47, s: name(d.near[i]), c: win ? "is-ok is-code" : "is-tick", f: win ? 12.5 : 10.5 }); });
      [-0.5, 0.5, 1.5].forEach((u) => list.push({ k: `m${u}`, t: "line", x: X(u), y: NY - 11, x2: X(u), y2: NY + 11, c: "is-dash", o: 0.7 }));
      if (Math.abs(vx - X(goal)) > 6) list.push({ k: "go", t: "line", x: vx, y: NY - 9, x2: X(goal) + (vx < X(goal) ? -3 : 3), y2: NY - 14, q: [(vx + X(goal)) / 2, NY - 42], c: "is-ok", head: 8 });
      list.push({ k: "val", t: "dot", x: vx, y: NY, r: 6.5, c: "is-cur is-f is-on", z: 0.9 });
      // The magnifier: 1/64 of the gap between two doubles.
      const zoom = 64, Z = (u) => ZX + (u - d.part) * zoom * ZW, l = Math.max(ZX - ZW / 2, Z(d.lo)), r = Math.min(ZX + ZW / 2, Z(d.hi));
      list.push({ k: "z1", t: "line", x: vx - 2, y: NY + 6, x2: ZX - ZW / 2, y2: ZY - 38, c: "is-cur is-hair" }, { k: "z2", t: "line", x: vx + 2, y: NY + 6, x2: ZX + ZW / 2, y2: ZY - 38, c: "is-cur is-hair" });
      list.push({ k: "za", t: "area", x: ZX - ZW / 2, y: ZY - 38, w: ZW, h: 76, r: 12, c: "is-soft" }, { k: "zl", t: "line", x: ZX - ZW / 2 + 10, y: ZY, x2: ZX + ZW / 2 - 10, y2: ZY, c: "is-axis" }, { k: "zt", t: "text", x: ZX - ZW / 2 + 12, y: ZY - 26, s: `1/${zoom} of the gap between adjacent doubles`, a: "start", c: "" });
      list.push({ k: "zi", t: "area", x: l, y: ZY - 11, w: Math.max(3, r - l), h: 22, r: Math.min(5, (r - l) / 2 + 1), c: `${d.cut ? "is-c0" : "is-cur"} bd-solid`, o: 0.42 });
      [0.5, 0, 1].forEach((u) => { const x = Z(u); if (Math.abs(x - ZX) < ZW / 2 - 6) list.push({ k: `zm${u}`, t: "line", x, y: ZY - 24, x2: x, y2: ZY + 20, c: u === 0.5 ? "is-bad is-bold is-dash" : "is-bold" }, { k: `zn${u}`, t: "text", x: Math.min(ZX + ZW / 2 - 60, Math.max(ZX - ZW / 2 + 60, x)), y: ZY + 29, s: u === 0.5 ? "midpoint" : "double", c: u === 0.5 ? "is-bad" : "", f: 11.5 }); });
      list.push({ k: "zv", t: "dot", x: ZX, y: ZY, r: 5, c: "is-cur is-f is-on", z: 0.9 });
      board.draw(list, instant);
      const w = d.w.toLocaleString("en-US");
      ui.setCaption(d.slow ? "The first 19 digits place the value only within the orange interval, which straddles the midpoint between two doubles. The **slow fallback** must inspect all digits."
        : d.quick ? (d.q ? `Both ${w} and ${ten(Math.abs(d.q))} are exact in \`double\`, so a single ${d.q < 0 ? "division" : "multiplication"} rounds **once** and yields the nearest \`double\`.` : "This integer is already exact as a `double`, so no rounding is needed.")
        : d.tie ? "The value falls **exactly on the midpoint** between two adjacent doubles. IEEE 754 round-to-nearest-even breaks the tie towards the even significand."
        : d.r.twice ? "All 9 guard bits are 1, so truncated lower bits of 5^q could tip the rounding. A **second multiplication** by the next 64 bits resolves the ambiguity."
        : d.r.drop ? `At least one of the 9 guard bits is 0, so **one multiplication** suffices. In the subnormal range this small, the \`double\` retains only ${keep} bits of precision.`
        : d.cut ? "At least one of the 9 guard bits is 0, so **one multiplication** suffices. Digits beyond the first 19 cannot affect the result because w and w + 1 round to the same `double`."
        : "At least one of the 9 guard bits is 0, so truncated lower bits of 5^q cannot change the rounding; **one multiplication** suffices.");
    }
    const load = (t, instant = false) => { text = t; d = nearestDouble(t); draw(instant); };
    load(text, true);
    const T = tools(ui);
    const box = T.text("Number", { value: text, max: 40, width: 17, clean: (v) => v.replace(/[^0-9.eE+-]/g, "") }, (v) => load(v));
    TEXTS.forEach(([n, v]) => T.button(n, () => { box.set(v); load(v); }));
  });

  /* ============================================ integers with few bits */
  register("bit-unpack", (fig) => {
    const W = 872, H = 392, BP = 11, X0 = 80, YP = [30, 52, 74, 96], YL = [174, 200, 226, 252], YV = 330, TONE = ["is-c0", "is-c5", "is-c2", "is-c6", "is-c3", "is-c1", "is-c4", "is-c7"];
    let bits = 10, ref = 1000, w;
    const rand = rng(1010), RAW = range(8, () => rand());
    const ui = frame(fig, { title: "Unpacking bit-packed integers with SIMD" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const X = (b) => X0 + (b + 0.5) * BP + Math.floor(b / 8) * 4 + (b >= 32 ? 12 : 0);   // the place of bit b in a row of 64 bits
    const laneAt = (i, b) => [X((i < 4 ? 0 : 32) + b), YL[i % 4]];
    function compute() {
      const max = 2 ** bits, v = RAW.map((r) => Math.min(max - 1, Math.floor(max * (0.25 + 0.75 * r)))), stream = [];
      v.forEach((x, i) => range(bits, (b) => stream.push({ i, on: Math.floor(x / 2 ** b) % 2 })));
      ref = bits > 20 ? 0 : 1000;
      const lanes = v.map((_x, i) => { const from = Math.floor((i * bits) / 8) * 8, shift = (i * bits) % 8; return { from, shift, all: range(32, (b) => ({ at: from + b, ...(stream[from + b] || { i: 8, on: 0 }) })), lost: Math.max(0, shift + bits - 32) }; });
      w = { v, stream, lanes, lost: lanes.map((l, i) => (l.lost ? i : -1)).filter((i) => i >= 0) };
    }
    // The steps: the packed bytes, the shuffle, the shift, the mask, the reference.
    function draw(step, _, instant) {
      const list = [];
      list.push({ k: "np", t: "text", x: X0 - 12, y: YP[0], s: "packed", a: "end", c: "is-strong" }, { k: "nl", t: "text", x: X0 - 12, y: YL[0] - 28, s: "lanes", a: "end", c: step ? "is-strong" : "", o: step ? 1 : 0.5 }, { k: "nv", t: "text", x: X0 - 12, y: YV, s: "values", a: "end", c: step > 3 ? "is-strong" : "", o: step > 3 ? 1 : 0.5 });
      for (let b = 0; b < 256; b++) {
        const q = w.stream[b], y = YP[Math.floor(b / 64)], lane = q && w.lanes[q.i], lost = step > 0 && q && b - lane.from >= 32;
        list.push({ k: `p${b}`, t: "cell", x: X(b % 64), y, w: BP - 1.4, h: 18, r: 2.2, s: q ? (lost ? "✕" : q.on) : "", f: 10.5, c: q ? `is-mono bd-flat ${lost ? "is-bad is-on" : TONE[q.i]} ${q.on && !lost ? "is-f" : ""}` : "is-slot bd-flat is-thin", o: q ? (step && !lost ? 0.55 : 1) : 0.45 });
      }
      w.lanes.forEach((lane, i) => {
        range(32).forEach((b) => { const [x, y] = laneAt(i, b); list.push({ k: `g${i}-${b}`, t: "cell", x, y, w: BP - 1.4, h: 20, r: 2.2, c: "is-slot bd-flat is-thin", o: step ? 0.7 : 0.45 }); });
        if (step > 0) lane.all.forEach((q, b) => {
          const to = step > 1 ? b - lane.shift : b, own = q.i === i, [x, y] = laneAt(i, Math.max(0, to)), src = q.at < 256 ? [X(q.at % 64), YP[Math.floor(q.at / 64)]] : [x, y - 30];
          if (to < 0 && step > 2) return;
          const gone = to < 0 || (step > 2 && !own);
          list.push({ k: `l${i}-${b}`, t: "cell", x: to < 0 ? x + to * BP - 4 : x, y, w: BP - 1.4, h: 20, r: 2.2, s: q.on, f: 10.5, c: `is-mono bd-flat ${q.i < 8 ? TONE[q.i] : "is-c7"} ${q.on ? "is-f" : ""}`, o: gone ? 0 : own ? 1 : 0.4, start: src, delay: instant || step !== 1 ? 0 : i * 0.05 + Math.floor(b / 8) * 0.02 });
        });
        // The distance of the shift, next to the lane.
        if (step > 0) { const [x, y] = laneAt(i, i < 4 ? 0 : 31); list.push({ k: `sh${i}`, t: "text", x: x + (i < 4 ? -14 : 14), y, s: `>> ${lane.shift}`, a: i < 4 ? "end" : "start", c: step === 2 && lane.shift ? "is-cur is-code" : "is-tick", f: 11.5 }); }
        if (step > 1 && lane.lost) range(lane.lost).forEach((q) => { const [x, y] = laneAt(i, bits - 1 - q); list.push({ k: `x${i}-${q}`, t: "cell", x, y, w: BP - 1.4, h: 20, r: 2.2, s: "?", f: 10.5, c: "is-mono is-bad is-on" }); });
        const vx = X0 + (i + 0.5) * 95.5, bad = lane.lost > 0;
        list.push({ k: `vs${i}`, t: "cell", x: vx, y: YV, w: 88, h: 32, c: "is-slot bd-flat" });
        if (step > 3) list.push({ k: `v${i}`, t: "cell", x: vx, y: YV, w: 86, h: 30, r: 7, s: bad ? "wrong" : ref + w.v[i], f: bad ? 12.5 : String(ref + w.v[i]).length > 8 ? 11.5 : 14, c: `is-mono ${bad ? "is-bad" : TONE[i]}`, start: laneAt(i, 5), sub: bad || !ref ? "" : `${comma(ref)} + ${comma(w.v[i])}`, delay: instant ? 0 : i * 0.05, z: 0.4 });
      });
      board.draw(list, instant);
      ui.setCaption(say(null, step));
    }
    function say(f, step) {
      const mb = (bits * 1e6) / 8e6, lost = w.lost, some = lost.length === 1 ? `value ${lost[0]}` : `values ${lost.slice(0, -1).join(", ")} and ${lost[lost.length - 1]}`;
      return [
        bits === 32 ? "At 32 bits per value, the integers are uncompressed and save no space." : `Eight ${bits === 1 ? "1-bit" : `${bits}-bit`} values occupy exactly ${bits === 1 ? "1 byte" : `${bits} bytes`}, leaving the next group byte-aligned. A million-value column shrinks from 4 MB to ${mb < 1 ? `${comma(mb * 1000)} KB` : `${+mb.toFixed(2)} MB`}.`,
        lost.length ? `The **shuffle** loads each lane with the four bytes where its value begins. At ${bits} bits, this falls short for ${some}: the crossed-out bits spill into a fifth byte.` : bits === 32 ? "The **shuffle** places each value's four bytes directly into its lane." : "The **shuffle** loads each lane with the four bytes where its value starts, along with neighbouring bits.",
        w.lanes.every((lane) => !lane.shift) ? "Every value starts on a byte boundary, so no per-lane **shift** is required." : "Each lane **shifts** right by its own bit offset to align its value at bit 0. (Because bit 0 is drawn on the left in memory order, a logical right shift moves bits leftward.)",
        bits === 32 ? "Each value fills its entire 32-bit lane, so the **mask** leaves all bits intact." : `A bitwise AND with a **${bits}-bit mask** strips away all neighbouring bits.`,
        lost.length ? `${lost.length === 1 ? "One value is" : `${["", "", "Two", "Three", "Four", "Five", "Six"][lost.length] || lost.length} values are`} **corrupted** because their top bits lay in a fifth byte. Widths of 27, 29, 30 and 31 bits require 64-bit lanes (two registers per eight values).`
          : ref ? "Finally, a single vector addition adds the **frame-of-reference** base across all eight lanes." : "With a base **reference** of 0, the unpacked values are already complete.",
      ][step];
    }
    compute();
    const player = new Player(fig, { frames: range(5), interval: 2600, say, apply: draw });
    tools(ui).slider("Bits per value", { min: 1, max: 32, value: bits, format: (v) => `${v}` }, (v) => { bits = v; compute(); player.pause(); draw(player.i, player.i, false); });
    player.playWhenVisible();
  });

  /* ============================================ four integers with one shuffle */
  register("svb-decode", (fig) => {
    const W = 872, H = 500, CW = 25, X0 = 70, YC = 46, YD = 104, LX = 100, LW = 42, LG = 16, YF = 196, YS = 246, YL = 300, YV = 350, TY = 420, TW = 19.6;
    const START = "5 1000 70000 300000000", REST = [[42, 7, 1200, 9], [65536, 3, 500, 80]], TONE = ["is-c5", "is-c2", "is-c3", "is-c6"];
    let numbers = START.split(" ").map(Number), format = "svb", w;
    const ui = frame(fig, { title: "Stream VByte vs Group Varint decoding" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const bytesOf = (v) => { const n = v < 256 ? 1 : v < 65536 ? 2 : v < 16777216 ? 3 : 4; return range(n, (b) => Math.floor(v / 256 ** b) % 256); };
    function compute() {
      let at = 0;
      const groups = [numbers, ...REST].map((v, g) => {
        const bytes = v.map(bytesOf), len = bytes.map((b) => b.length), control = len.reduce((a, n, k) => a | (n - 1) << 2 * k, 0), from = at, shuffle = [];
        let q = 0;
        bytes.forEach((b) => { for (let k = 0; k < 4; k++) shuffle.push(k < b.length ? q++ : 0x80); });
        at += q;
        return { g, v, bytes, len, control, from, total: q, shuffle, flat: bytes.flatMap((b, k) => b.map((x) => ({ x, k }))) };
      });
      w = { groups, size: at };
    }
    // The place of a data byte and of a control byte. In Group Varint they are all in one stream.
    const dataX = (g, j) => X0 + (g.from + j + (format === "gv" ? g.g + 1 : 0) + 0.5) * CW, controlAt = (g) => (format === "gv" ? [X0 + (g.from + g.g + 0.5) * CW, YD] : [X0 + (g.g + 0.5) * CW, YC]);
    const laneX = (j) => LX + (j + 0.5) * LW + Math.floor(j / 4) * LG;
    // The steps of a group: the control byte, the shuffle, the next address.
    const FRAMES = [{ g: 0, step: -1 }, ...range(9, (i) => ({ g: Math.floor(i / 3), step: i % 3 }))];
    function draw(f, _, instant) {
      const list = [], g = w.groups[f.g], gv = format === "gv", all = w.size + (gv ? 3 : 0), room = Math.floor((W - 20 - X0) / CW);
      if (!gv) list.push({ k: "nc", t: "text", x: X0 - 10, y: YC, s: "control", a: "end", c: "is-strong" });
      list.push({ k: "nd", t: "text", x: X0 - 10, y: YD, s: gv ? "bytes" : "data", a: "end", c: "is-strong" });
      // The load takes 16 bytes, also if the four integers need fewer.
      const from = dataX(g, 0) - CW / 2, end = Math.min(from + 16 * CW, X0 + room * CW + 6);
      if (f.step >= 1) list.push({ k: "load", t: "area", x: from - 1, y: YD - 20, w: end - from, h: 40, r: 9, c: "is-cur" });
      w.groups.forEach((q) => {
        const [cx, cy] = controlAt(q), now = q.g === f.g && f.step >= 0, past = q.g < f.g || (q.g === f.g && f.step === 2), known = !gv ? f.step >= 0 : q.g < f.g || (q.g === f.g && f.step >= 0) || (q.g === f.g + 1 && f.step === 2);
        list.push({ k: `c${q.g}`, t: "cell", x: cx, y: cy, w: CW - 3, h: 30, r: 5, s: hex(q.control), f: 12, c: `is-mono is-c1 ${now && f.step === 0 ? "is-f is-on" : known ? "is-thick" : ""}`, o: past && !now ? 0.55 : 1, g: now && f.step === 0 ? 1 : 0, z: 0.4 });
        q.flat.forEach((b, j) => list.push({ k: `d${q.g}-${j}`, t: "cell", x: dataX(q, j), y: YD, w: CW - 3, h: 28, r: 5, s: hex(b.x), f: 11.5, c: `is-mono ${q.g === f.g && f.step >= 0 ? TONE[b.k] : ""}`, o: q.g < f.g ? 0.4 : 1 }));
      });
      for (let j = all; j < room; j++) list.push({ k: `e${j}`, t: "cell", x: X0 + (j + 0.5) * CW, y: YD, w: CW - 3, h: 28, r: 5, c: "is-slot bd-flat", o: 0.7 });
      list.push({ k: "dots", t: "text", x: X0 + room * CW + 12, y: YD, s: "…", c: "" });
      // The place in the data, and what we know about the next control byte.
      const here = f.step === 2 ? dataX(g, g.total) - (gv ? CW : 0) : dataX(g, 0) - (gv && f.step < 1 ? CW : 0), at = f.step === 2 ? g.from + g.total + (gv ? g.g + 1 : 0) : g.from + (gv ? g.g + (f.step < 1 ? 0 : 1) : 0);
      list.push({ k: "at", t: "line", x: here - CW / 2 + 1, y: YD + 42, x2: here - CW / 2 + 1, y2: YD + 23, c: "is-cur is-bold", head: 8 }, { k: "att", t: "text", x: here - CW / 2 + 8, y: YD + 38, s: `at = ${at}`, a: "start", c: "is-cur is-code" });
      if (gv && f.step >= 0 && f.step < 2 && f.g < 2) { const [cx] = controlAt(g), nx = controlAt(w.groups[f.g + 1])[0]; list.push({ k: "ask", t: "line", x: cx, y: YD - 18, x2: nx, y2: YD - 18, q: [(cx + nx) / 2, YD - 66], c: "is-bad is-dash", head: 9 }, { k: "askt", t: "text", x: (cx + nx) / 2, y: YD - 54, s: "next control byte unknown", c: "is-bad", f: 12 }); }
      if (gv && f.step === 2 && f.g < 2) { const nx = controlAt(w.groups[f.g + 1])[0], [cx] = controlAt(g); list.push({ k: "ask", t: "line", x: cx, y: YD - 18, x2: nx, y2: YD - 18, q: [(cx + nx) / 2, YD - 66], c: "is-ok", head: 9 }, { k: "askt", t: "text", x: (cx + nx) / 2, y: YD - 54, s: `1 + ${g.total} bytes ahead`, c: "is-ok", f: 12 }); }
      if (!gv && f.step >= 0 && f.g < 2) list.push({ k: "ask", t: "line", x: controlAt(g)[0] + 8, y: YC - 18, x2: controlAt(w.groups[f.g + 1])[0] + 4, y2: YC - 18, q: [controlAt(g)[0] + 20, YC - 34], c: "is-ok", head: 7 }, { k: "askt", t: "text", x: X0 + 3 * CW + 14, y: YC, s: "next control byte is always adjacent", a: "start", c: "is-ok", f: 12 });
      // The decoder: the lengths, a row of the table, the lanes, the integers.
      [["length", YF], ["shuffle", YS], ["lanes", YL], ["out", YV]].forEach(([s, y], r) => { const on = f.step >= (r === 0 ? 0 : 1); list.push({ k: `n${r}`, t: "text", x: LX - 16, y, s, a: "end", c: on ? "is-strong" : "", o: on ? 1 : 0.5 }); });
      range(4).forEach((k) => {
        const mid = (laneX(4 * k) + laneX(4 * k + 3)) / 2;
        list.push({ k: `lf${k}`, t: "cell", x: mid, y: YF, w: 4 * LW - 4, h: 27, r: 6, c: "is-slot bd-flat" }, { k: `lv${k}`, t: "cell", x: mid, y: YV, w: 4 * LW - 4, h: 34, r: 7, c: "is-slot bd-flat" });
        if (f.step >= 0) list.push({ k: `f${f.g}-${k}`, t: "cell", x: mid, y: YF, w: 4 * LW - 6, h: 25, r: 6, s: `${(g.len[k] - 1).toString(2).padStart(2, "0")}:  ${g.len[k]} ${g.len[k] === 1 ? "byte" : "bytes"}`, f: 12.5, c: `is-mono ${TONE[k]}`, start: controlAt(g), delay: instant ? 0 : k * 0.07, g: 0 });
        if (f.step >= 1) list.push({ k: `v${f.g}-${k}`, t: "cell", x: mid, y: YV, w: 4 * LW - 6, h: 32, r: 7, s: comma(g.v[k]), f: 15, c: `is-mono ${TONE[k]}`, start: [mid, YL], delay: instant || f.step > 1 ? 0 : 0.75, z: 0.5 });
      });
      range(16).forEach((j) => {
        const x = laneX(j), q = g.shuffle[j], k = Math.floor(j / 4), empty = q === 0x80;
        list.push({ k: `gs${j}`, t: "cell", x, y: YS, w: LW - 5, h: 26, r: 5, c: "is-slot bd-flat" }, { k: `gl${j}`, t: "cell", x, y: YL, w: LW - 5, h: 32, r: 6, c: "is-slot bd-flat" });
        if (f.step < 1) return;
        list.push({ k: `s${f.g}-${j}`, t: "cell", x, y: YS, w: LW - 6, h: 24, r: 5, s: empty ? "80" : q, f: 11.5, c: `is-mono ${empty ? "is-c7" : "is-c1"}`, o: empty ? 0.6 : 1, start: controlAt(g), delay: instant || f.step > 1 ? 0 : 0.02 * j, g: 0 });
        list.push({ k: `l${f.g}-${j}`, t: "cell", x, y: YL, w: LW - 6, h: 30, r: 6, s: empty ? "00" : hex(g.flat[q].x), f: 13, c: `is-mono ${empty ? "is-c7" : TONE[k]}`, o: empty ? 0.6 : 1, start: empty ? [x, YS] : [dataX(g, q), YD], delay: instant || f.step > 1 ? 0 : 0.35 + 0.025 * j, z: 0.5 });
      });
      // What waits for what: two loads of 5 cycles and an addition for each group.
      list.push({ k: "tn", t: "text", x: X0 - 10, y: TY + 15, s: "cycles", a: "end", c: "is-strong" }, { k: "ta", t: "line", x: X0, y: TY + 53, x2: X0 + 35 * TW, y2: TY + 53, c: "is-axis" });
      range(8).forEach((q) => list.push({ k: `tx${q}`, t: "text", x: X0 + q * 5 * TW, y: TY + 66, s: q * 5, c: "is-tick" }));
      let add = 0;
      w.groups.forEach((q) => {
        const start = gv ? 11 * q.g : q.g, sum = Math.max(start + 10, add), y = TY + q.g * 18, on = q.g < f.g || (q.g === f.g && f.step >= 0), bar = (n, a, d, c, s) => list.push({ k: `b${q.g}-${n}`, t: "cell", x: X0 + (a + d / 2) * TW, y, w: d * TW - 2, h: 15, r: 4, s: d > 2 ? s : "", f: 10.5, c: `${c} bd-flat ${q.g === f.g && f.step >= 0 ? "is-f" : ""}`, o: on ? 1 : 0.45 });
        add = sum + 1;
        bar(0, start, 5, "is-c1", "load control"); bar(1, start + 5, 5, "is-c3", "look up length"); bar(2, sum, 1, "is-cur", "");
      });
      board.draw(list, instant);
      ui.setCaption(say(f));
    }
    function say(f) {
      const gv = format === "gv", g = w.groups[f.g];
      if (f.step === -1) return gv ? "In **Group Varint**, each control byte sits inline immediately before the four integers it describes." : "In **Stream VByte**, control bytes are stored in a separate contiguous stream ahead of the data. Each control byte encodes the four byte lengths of a group.";
      if (f.g === 0) return [
        gv ? "The control byte packs four 2-bit lengths. We can't load the next control byte yet because its offset depends on the length of this group's payload." : "The control byte packs four 2-bit lengths and doubles directly as an index into the 256-entry shuffle table.",
        "We load 16 bytes and execute a **single shuffle** (`pshufb`) to route each integer into its 32-bit lane; any 0x80 entry zeroes the upper byte.",
        gv ? "Only now do we know the address of the next control byte. Each group **stalls** on two dependent loads and an addition." : `The next data payload starts ${g.total} bytes ahead. This single **addition** is the only loop-carried dependency between groups.`,
      ][f.step];
      if (f.g === 2 && f.step === 2) return gv ? "In this latency model, decoding three groups takes **33 cycles** because each group must wait for the previous one to complete." : "In this latency model, decoding three groups takes **13 cycles** because the control loads and length lookups overlap in parallel.";
      return gv ? "Subsequent groups decode identically, but each must wait for its predecessor before fetching the next control byte." : "Subsequent groups decode identically, with their control bytes already loaded ahead of time from the contiguous control stream.";
    }
    compute();
    const player = new Player(fig, { frames: FRAMES, interval: 2300, say, apply: draw });
    const T = tools(ui);
    T.toggle("Format", [["svb", "Stream VByte"], ["gv", "Group Varint"]], format, (k) => { format = k; const i = player.i; if (i) player.go(0); else draw(FRAMES[0], 0, false); setTimeout(() => player.play(), 700); });
    T.text("First four values", { value: START, max: 43, width: 18, clean: (v) => v.replace(/[^0-9 ]/g, "") }, (v) => { const n = (v.match(/\d+/g) || []).slice(0, 4).map((x) => Math.min(4294967295, +x)); while (n.length < 4) n.push(0); numbers = n; compute(); player.pause(); draw(FRAMES[player.i], player.i, false); });
    player.playWhenVisible();
  });

  /* ============================================ a copy that reads what it has just written */
  register("lz4-decode", (fig) => {
    const W = 872, H = 364, CW = 26, X0 = 46, YB = [36, 68], TX = 40, TP = 13.5, TR = 59, YT = [246, 296], PY = 130, OUT = 101, SPARE = 16;
    const bytes = (t) => [...t].map((c) => c.charCodeAt(0));
    const BLOCK = [0xff, 0x0a, ...bytes("sing a song of sixpence, "), 0x19, 0, 0x06, 0xd0, ...bytes("a pocket full"), 0x34, 0, 0x4f, ...bytes("rye,"), 5, 0, 0x06, 0x50, ...bytes(" rye!")];
    const DAMAGE = [[51, 0], [45, 1], [1, 255], [53, 0x60], [2, 0x72]];   // each of them ends at another check, and nothing finds the last one
    let block = [...BLOCK], wild = false, hurt = -1, frames;
    const ui = frame(fig, { title: "Decoding a 60-byte LZ4 block" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const BX = (i) => X0 + (i % 30 + 0.5) * CW, BY = (i) => YB[Math.floor(i / 30)], OX = (o) => TX + (o % TR + 0.5) * TP, OY = (o) => YT[Math.floor(o / TR)];
    const letter = (x) => (x === 32 ? "" : x > 32 && x < 127 ? String.fromCharCode(x) : "·");

    /* The decoder of the chapter, with all of its checks. It writes down each step.
       `kind` says what each byte of the block is: t token, l length, x literal, d distance. */
    function decode() {
      const inn = block, size = inn.length, room = OUT + (wild ? SPARE : 0), out = [], kind = new Array(size).fill(""), steps = [];
      let i = 0, o = 0, seq = null;
      const snap = (type, more) => steps.push({ type, out: out.map((x) => x && { ...x }), kind: [...kind], i, o, seq: seq && { ...seq }, ...more });
      const put = (at, v, how, src, order = 0) => { out[at] = { v, how, src, order, step: steps.length }; };
      const stop = (check, why) => { snap("error", { check, why }); return steps; };
      const length = (n) => { if (n < 15) return n; for (;;) { if (i === size) return -1; const more = inn[i]; kind[i] = "l"; i++; n += more; if (more !== 255) return n; } };
      snap("start");
      for (;;) {
        if (i === size) return stop("i == in.size()", "The block ends where another token is expected.");
        const token = inn[i]; kind[i] = "t"; seq = { token, at: i }; i++;
        const lit = length(token >> 4);
        if (lit < 0) return stop("i == in.size()", "The block ends mid-length.");
        seq.lit = lit;
        snap("token");
        if (lit > size - i) return stop("literals > in.size() - i", `The token declares ${lit} literals, but only ${size - i} bytes remain in the block.`);
        if (lit > room - o) return stop("literals > out.size() - o", `The ${lit} literals would overflow the output buffer.`);
        for (let k = 0; k < lit; k++) kind[i + k] = "x";
        if (wild && size - i - lit >= 16 && room - o - lit >= 16) for (let c = 0; c < lit; c += 16) { for (let k = 0; k < 16; k++) put(o + c + k, inn[i + c + k], c + k < lit ? "lit" : "over", { b: i + c + k }); snap("literals", { from: c, n: 16, wild: true, over: Math.max(0, c + 16 - lit) }); }
        else { for (let k = 0; k < lit; k++) put(o + k, inn[i + k], "lit", { b: i + k }, k); if (lit) snap("literals", { from: 0, n: lit, careful: wild }); }
        i += lit; o += lit;
        if (i === size) { snap("end"); return steps; }
        if (size - i < 2) return stop("in.size() - i < 2", "The 2-byte match offset is truncated.");
        const distance = inn[i] | inn[i + 1] << 8; kind[i] = kind[i + 1] = "d"; i += 2; seq.distance = distance;
        let match = length(token & 15);
        if (match < 0) return stop("i == in.size()", "The block ends mid-length.");
        match += 4; seq.match = match;
        if (!distance) return stop("distance == 0", "A match offset of 0 would read uninitialised memory at the current output position.");
        if (distance > o) return stop("distance > o", `The match reaches ${distance} bytes back, but only ${o} bytes have been written — reading before the output buffer.`);
        if (match > room - o) return stop("match > out.size() - o", `The ${match}-byte match exceeds the ${room - o} bytes remaining in the output buffer.`);
        const end = o + match;
        let d = distance;
        if (wild && room - end >= 16) {
          if (d < 16) { for (let k = 0; k < 16; k++) put(o + k, out[o + k - d].v, o + k < end ? "match" : "over", { o: o + k - d }, k); snap("match", { a: o, n: 16, d, single: true }); o += 16; d *= Math.floor((15 + d) / d); }
          for (; o < end; o += 16) { for (let k = 0; k < 16; k++) put(o + k, out[o + k - d].v, o + k < end ? "match" : "over", { o: o + k - d }); snap("match", { a: o, n: 16, d, wild: true, over: Math.max(0, o + 16 - end) }); }
        } else { for (let k = 0; k < match; k++) put(o + k, out[o + k - d].v, "match", { o: o + k - d }, d < match ? k : 0); snap("match", { a: o, n: match, d, single: d < match, careful: wild }); }
        o = end;
      }
    }
    function draw(f, n, instant) {
      const list = [], q = f.seq || {}, KIND = { t: "is-c1", l: "is-c1", x: "is-c5", d: "is-c0", "": "" }, wrong = f.type === "error";
      list.push({ k: "nb", t: "text", x: X0, y: YB[0] - 24, s: `input block (${block.length} bytes)`, a: "start", c: "is-strong" }, { k: "nt", t: "text", x: TX, y: YT[0] - 27, s: "decoded output", a: "start", c: "is-strong" });
      block.forEach((b, i) => {
        const kind = f.kind[i], lit = kind === "x", now = (f.type === "token" && (i === q.at || (kind === "l" && i < f.i && i > q.at))) || (f.type === "match" && (kind === "d" || kind === "l") && i > q.at && i < f.i && i >= f.i - 2 - (q.match >= 19 ? Math.ceil((q.match - 18) / 255) : 0)), bad = i === hurt;
        list.push({ k: `b${i}`, t: "cell", x: BX(i), y: BY(i), w: CW - 3, h: 27, r: 5, s: lit ? (b === 32 ? "␣" : letter(b)) : hex(b), f: lit ? 13 : 11, c: `is-mono is-pick ${bad ? "is-bad is-thick" : KIND[kind]} ${now ? "is-f is-on" : ""}`, o: kind || f.type === "start" ? 1 : 0.6, z: now ? 0.6 : 0.15 });
      });
      // The token and its two halves.
      if (q.token != null) {
        const x0 = X0 + 13, both = [["literals", q.token >> 4, q.lit, 0], ["match", q.token & 15, q.match, 4]];
        list.push({ k: `tok${q.at}`, t: "cell", x: x0 + 18, y: PY, w: 50, h: 34, r: 8, s: hex(q.token), f: 17, c: "is-mono is-c1 is-f", start: [BX(q.at), BY(q.at)], z: 0.6 });
        both.forEach(([name, half, sum, plus], k) => {
          const x = x0 + 120 + k * 250, more = sum != null && half === 15 ? sum - 15 - plus : null, on = k === 0 || f.type === "match" || wrong;
          list.push({ k: `h${q.at}-${k}`, t: "cell", x, y: PY, w: 34, h: 34, r: 8, s: half, f: 15, c: `is-mono ${k ? "is-c2" : "is-c5"}`, start: [x0 + 18, PY], o: on ? 1 : 0.55 });
          list.push({ k: `ht${q.at}-${k}`, t: "text", x: x + 26, y: PY, s: sum == null || !on ? name : `${more != null ? `+ ${more} ` : ""}${plus ? "+ 4 " : ""}${more != null || plus ? "= " : ""}${sum} ${k ? "match bytes" : "literals"}`, a: "start", c: k ? "is-c2" : "is-c5", f: 13 });
        });
        if (q.distance != null && f.type !== "token" && f.type !== "literals") list.push({ k: `dis${q.at}`, t: "text", x: x0 + 120 + 2 * 250 + 50, y: PY, s: `${q.distance} bytes back`, a: "start", c: "is-c0", f: 13 });
      }
      // The text that we have so far.
      range(OUT + (wild ? SPARE : 0)).forEach((o) => list.push({ k: `s${o}`, t: "cell", x: OX(o), y: OY(o), w: TP - 1.6, h: 27, r: 3, c: `bd-flat is-thin ${o < OUT ? "is-slot" : "is-ghost"}`, o: o < OUT ? 0.9 : 0.4 }));
      f.out.forEach((x, o) => {
        if (!x) return;
        const fresh = x.step === n, over = x.how === "over", from = x.src.b != null ? [BX(x.src.b), BY(x.src.b)] : [OX(x.src.o), OY(x.src.o)];
        list.push({ k: `o${o}-${x.step}`, t: "cell", x: OX(o), y: OY(o), w: TP - 1.4, h: 27, r: 3, s: letter(x.v), f: 13, c: `is-mono bd-flat ${over ? "is-c7" : x.how === "lit" ? "is-c5" : "is-c2"} ${fresh && !over ? "is-on" : ""}`, o: over ? 0.55 : 1, start: from, hop: x.src.o != null ? 18 : 0, delay: instant || !fresh ? 0 : x.order * (x.src.o != null ? 0.065 : 0.012), g: fresh && !over ? 0.4 : 0, z: fresh ? 0.6 : 0.1 });
      });
      if (f.type === "match") {
        const a = f.a - f.d, len = Math.min(f.n, f.d), rowOf = (o) => Math.floor(o / TR), one = rowOf(a) === rowOf(a + len - 1);
        list.push({ k: "src", t: "area", x: OX(a) - TP / 2, y: OY(a) - 17, w: (one ? len : TR - a % TR) * TP, h: 34, r: 6, c: "is-c0" });
        const x1 = OX(a) + ((one ? len : 1) - 1) * TP / 2, x2 = OX(f.a) + (Math.min(f.n, TR - f.a % TR) - 1) * TP / 2, same = rowOf(a) === rowOf(f.a);
        list.push({ k: "arc", t: "line", x: x1, y: OY(a) + (same ? 18 : 18), x2, y2: OY(f.a) + (same ? 18 : -17), q: same ? [(x1 + x2) / 2, OY(a) + 48] : [(x1 + x2) / 2, (OY(a) + OY(f.a)) / 2], c: "is-c0 is-bold", head: 9 });
      }
      if (wrong) list.push({ k: "stop", t: "cell", x: W / 2, y: PY + 47, w: 330, h: 32, r: 16, s: f.check, f: 14, c: "is-mono is-bad is-f is-on", z: 0.8 });
      board.draw(list, instant);
      ui.setCaption(f.cap);
    }
    // The first step of each kind has its own caption, and the later ones share a short one.
    function tell() {
      const seen = new Set(), first = (what) => !seen.has(what) && !!seen.add(what), good = "sing a song of sixpence, sing a song of sixpence, a pocket full of rye, rye, rye, rye, rye, rye, rye!", lastToken = frames.map((f) => f.type).lastIndexOf("token"), whole = frames[frames.length - 1].type === "end";
      frames.forEach((f, i) => {
        f.cap = f.type === "error" ? `The decoder **aborts** on this bounds check. ${f.why}`
          : f.type === "start" ? (hurt >= 0 ? "One byte in the block has been corrupted. Will any bounds check catch it?" : "These 60 compressed bytes expand to 101 characters. Click any byte in the block to perturb it.")
          : f.type === "end" ? (f.out.slice(0, f.o).map((x) => String.fromCharCode(x.v)).join("") === good ? "Decoding finishes cleanly: **60 bytes expand to 101**." : "**Every bounds check passed.** All lengths and offsets stay in bounds, yet the output is silently corrupted — which is why real framing formats add a checksum.")
          : f.careful && first("careful") ? "Near the end of the input or output buffer, a 16-byte wild copy would overrun. We fall back to an **exact** byte copy."
          : f.single ? (first("single") ? `This match reaches back only ${f.d} bytes yet copies more than that, reading bytes it has **just written** to repeat the pattern.${wild && !f.careful ? " Once 16 bytes are written, we can widen the copy stride." : ""}` : "This overlapping match likewise reads bytes it has just written.")
          : whole && i >= lastToken ? "The final sequence consists solely of literals, with no trailing match."
          : f.type === "token" && first("token") ? "Each sequence opens with a **token** byte: its high nibble gives the literal count and its low nibble gives match length minus 4. A nibble of 15 signals an extra length byte."
          : f.wild && f.over && first("over") ? `Only ${16 - f.over} of these 16 bytes belong to the sequence. The trailing garbage bytes are harmless because the next copy overwrites them.`
          : f.wild && first("wild") ? "A **wild copy** always transfers 16 bytes in one SIMD load/store, regardless of the exact sequence length."
          : f.type === "literals" && !f.wild && first("literals") ? "The **literals** are copied verbatim from the compressed block to the output."
          : f.type === "match" && first("match") ? `The **match** is not stored in the block; we copy bytes from ${f.d} positions earlier in the output already decoded.`
          : wild ? "Subsequent copies work the same way; the true length merely advances the write pointer for the next copy." : "Each subsequent sequence repeats the same three parts: token, literals, and match.";
      });
    }
    frames = decode(); tell();
    const player = new Player(fig, { frames, interval: 2300, apply: draw });
    const again = (play = true) => { frames = decode(); tell(); player.setFrames(frames); if (play) player.play(); };
    const T = tools(ui);
    let next = 0;
    T.toggle("Copy mode", [[0, "exact"], [1, "16-byte wild copy"]], 0, (v) => { wild = !!v; again(); });
    T.button("Corrupt a byte", () => { block = [...BLOCK]; const [i, v] = DAMAGE[next++ % DAMAGE.length]; block[i] = v; hurt = i; again(); });
    T.button("Reset", () => { block = [...BLOCK]; hurt = -1; again(); });
    board.pick((k) => { if (k[0] !== "b") return; const i = +k.slice(1); if (hurt >= 0 && hurt !== i) block = [...BLOCK]; block[i] = (block[i] + 1) % 256; hurt = block[i] === BLOCK[i] ? -1 : i; again(false); });
    player.playWhenVisible();
  });

  /* ============================================ many threads read one table */
  register("csv-chunks", (fig) => {
    const W = 872, H = 500, CW = 13, X0 = 33, YT = 58, P = 4, PX = (p) => 33 + p * 206, PW = 190, YP = 118, TX = [250, 330, 540], TW = [70, 190, 90], TONE = ["is-c5", "is-c0", "is-c2", "is-c6"];
    const START = '1,"tea, green",3\n2,"two\nlines",5\n3,"a ""b"" c",7\n4,"x, y\nz",2\n', ROWS = 4;
    let text = START, push = 6, mode = "right", w;
    const ui = frame(fig, { title: "Parallel CSV parsing across four threads" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const X = (i) => X0 + (i + 0.5) * CW, N = START.length;
    const fieldText = (t) => { const q = t.startsWith('"') && t.endsWith('"') && t.length > 1 ? t.slice(1, -1).replace(/""/g, '"') : t; return q.replace(/\n/g, "⏎"); };
    function compute() {
      const cuts = [0, ...range(P - 1, (k) => Math.round((N * (k + 1)) / P) + push), N], ch = [...text], quote = ch.map((c) => +(c === '"')), sep = ch.map((c) => +(c === "," || c === "\n"));
      // Pass one: each part counts its quotes, and its separators for both possible states.
      let state = 0, first = 0;
      const parts = range(P, (p) => {
        const a = cuts[p], b = cuts[p + 1], inside = prefixXor(quote.slice(a, b)), s = sep.slice(a, b), n = [s.filter((v, i) => v && !inside[i]).length, s.filter((v, i) => v && inside[i]).length];
        const q = quote.slice(a, b).filter(Boolean).length, part = { p, a, b, q, n, state, first, inside: inside.map((v) => v ^ state) };
        first += n[state]; state ^= q % 2;
        return part;
      });
      // Pass two: the field that ends at a free separator belongs to the part of this separator.
      const free = range(N).filter((i) => { const q = parts.find((r) => i >= r.a && i < r.b); return sep[i] && !q.inside[i - q.a]; });
      const fields = free.map((end, f) => ({ f, end, from: f ? free[f - 1] + 1 : 0, p: parts.findIndex((r) => end >= r.a && end < r.b) }));
      // The wrong method: each part goes to the next newline, and believes that a row begins there.
      const jump = cuts.slice(1, -1).map((c) => { const i = text.indexOf("\n", c); return i < 0 ? N : i + 1; }), starts = [0, ...jump, N], wrong = [];
      range(P).forEach((p) => {
        const a = starts[p], b = Math.max(a, starts[p + 1]);
        let on = 0, from = a, cells = [];
        for (let i = a; i < b; i++) { on ^= quote[i]; if (sep[i] && !on) { cells.push(text.slice(from, i)); from = i + 1; if (text[i] === "\n") { wrong.push({ p, cells }); cells = []; } } }
        if (from < b || cells.length) wrong.push({ p, cells: [...cells, text.slice(from, b)] });
      });
      const truth = START.split(/\n(?=\d,)|\n$/).filter(Boolean);
      wrong.forEach((r) => { r.good = truth.includes(r.cells.join(",")); });
      w = { cuts, ch, quote, sep, parts, free, fields, starts, wrong, ok: state === 0 && fields.length === 3 * ROWS && text === START, state };
    }
    // Steps of the right method: the text, pass one, the marker at each part, pass two. Of the wrong one: the text, the jumps, the rows.
    const frames = () => (mode === "right" ? [0, 1, 2, 3, 4, 5, 6] : [0, 11, 12]);
    function draw(step, _, instant) {
      const list = [], right = step < 10, chosen = step >= 2 && right ? Math.min(P, step - 1) : 0, starts = step > 10 ? w.starts : w.cuts;
      range(P).forEach((p) => { const a = starts[p], b = Math.max(a, starts[p + 1]); list.push({ k: `part${p}`, t: "area", x: X0 + a * CW + 1, y: YT - 19, w: Math.max(2, (b - a) * CW - 2), h: 38, r: 8, c: TONE[p] }, { k: `pt${p}`, t: "text", x: X0 + ((a + b) / 2) * CW, y: YT - 33, s: `chunk ${p}`, c: `${TONE[p]} is-strong`, f: 12.5 }); });
      w.ch.forEach((c, i) => {
        const p = w.parts.findIndex((q) => i >= q.a && i < q.b), known = right && p < chosen, inside = known && w.parts[p].inside[i - w.parts[p].a], isSep = w.sep[i], gone = START[i] === '"' && c !== '"';
        if (c === '"' || gone) list.push({ k: `h${i}`, t: "cell", x: X(i), y: YT, w: CW - 1, h: 27, r: 4, c: `is-pick bd-flat ${gone ? "is-bad" : "is-slot"}`, o: 0.95 });
        list.push({ k: `t${i}`, t: "text", x: X(i), y: YT, s: gone ? "✕" : c === " " ? "" : show(c), c: `${gone ? "is-bad" : known && isSep ? (inside ? "" : "is-ok") : c === '"' ? "is-c3" : ""} is-code`, f: 13.5, o: known && inside && c !== '"' ? 0.55 : 1 });
      });
      if (right) w.parts.forEach((q, p) => {
        const x = PX(p), on = step >= 1, sel = p < chosen;
        list.push({ k: `box${p}`, t: "area", x, y: YP, w: PW, h: 116, r: 12, c: "is-soft" }, { k: `th${p}`, t: "text", x: x + 14, y: YP + 18, s: `${on ? q.q : "?"} ${q.q === 1 && on ? "quote" : "quotes"}`, a: "start", c: on ? "is-c3 is-strong" : "", f: 13 });
        ["if outside", "if inside"].forEach((s, k) => {
          const y = YP + 50 + k * 36, hit = sel && q.state === k, out = sel && !hit;
          list.push({ k: `c${p}-${k}`, t: "cell", x: x + PW / 2, y, w: PW - 16, h: 30, r: 8, c: hit ? `${TONE[p]} is-thick` : "is-slot", o: out ? 0.35 : 1, z: hit ? 0.5 : 0.1 }, { k: `ct${p}-${k}`, t: "text", x: x + 18, y, s, a: "start", c: hit ? "is-strong" : "", f: 12, o: out ? 0.4 : 1 });
          list.push({ k: `cn${p}-${k}`, t: "text", x: x + PW - 20, y, s: on ? `${q.n[k]} ${q.n[k] === 1 ? "field" : "fields"}` : "?", a: "end", c: hit ? `${TONE[p]} is-num` : "is-num", f: 13, o: out ? 0.4 : 1 });
        });
        if (sel) list.push({ k: `f${p}`, t: "text", x: x + PW / 2, y: YP + 134, s: `starts at field ${q.first}`, c: TONE[p], f: 12.5, start: [x + PW / 2, YP + 100] });
      });
      if (right && step >= 1) { const p = Math.min(P - 1, Math.max(0, chosen - 1)), q = w.parts[p], moving = chosen > 0; list.push({ k: "state", t: "cell", x: PX(p) + PW - 44, y: YP + 18, w: 74, h: 23, r: 11, s: moving ? (q.state ? "inside" : "outside") : "outside", f: 12, c: "is-cur is-f is-on", z: 0.9, o: step > 5 ? 0 : 1 }); }
      // The table.
      const cx = (c) => TX[c] + TW[c] / 2, clip = (t, c) => { const u = fieldText(t), n = c === 1 ? 22 : 7; return u.length > n ? `${u.slice(0, n - 1)}…` : u; };
      const rows = right ? Math.max(ROWS, Math.ceil(w.fields.length / 3)) : Math.max(ROWS, w.wrong.length);
      const TY = right ? 352 : 206, th = right ? Math.min(34, 150 / rows) : Math.min(52, 290 / rows);   // the wrong method needs no counters, so the table gets their room
      ["id", "note", "count"].forEach((s, c) => list.push({ k: `hd${c}`, t: "text", x: cx(c), y: TY - th / 2 - 11, s, c: "is-tick", f: 11.5 }));
      range(rows).forEach((r) => range(3).forEach((c) => list.push({ k: `g${r}-${c}`, t: "cell", x: cx(c), y: TY + r * th, w: TW[c] - 6, h: th - 5, r: 6, c: "is-slot bd-flat" })));
      if (right && step >= 6) w.fields.forEach((f) => {
        const r = Math.floor(f.f / 3), c = f.f % 3, good = w.ok || text === START || START.slice(f.from, f.end) === text.slice(f.from, f.end);
        list.push({ k: `v${f.f}`, t: "cell", x: cx(c), y: TY + r * th, w: TW[c] - 8, h: th - 7, r: 6, s: clip(text.slice(f.from, f.end), c), f: Math.min(13, th - 12), c: `is-mono ${TONE[f.p]} ${good ? "" : "is-thick"}`, start: [X((f.from + f.end) / 2), YT], delay: instant ? 0 : 0.12 * (f.f - w.parts[f.p].first), z: 0.4 });
      });
      if (!right && step >= 12) w.wrong.forEach((q, r) => {
        q.cells.slice(0, 3).forEach((s, c) => list.push({ k: `v${r}-${c}`, t: "cell", x: cx(c), y: TY + r * th, w: TW[c] - 8, h: th - 7, r: 6, s: clip(s, c), f: 13, c: `is-mono ${q.good ? TONE[q.p] : "is-bad"}`, g: 0.25, start: [X((w.starts[q.p] + Math.max(w.starts[q.p], w.starts[q.p + 1])) / 2), YT], delay: instant ? 0 : r * 0.12, z: 0.4 }));
        list.push({ k: `m${r}`, t: "text", x: TX[2] + TW[2] + 14, y: TY + r * th, s: q.good ? "✓" : q.cells.length > 3 ? `✕ ${q.cells.length} fields` : q.cells.length < 3 ? `✕ ${q.cells.length === 1 ? "1 field" : `${q.cells.length} fields`}` : "✕ invalid row", a: "start", c: q.good ? "is-ok" : "is-bad", f: 12.5 });
      });
      if (!right && step >= 11) w.cuts.slice(1, -1).forEach((c, k) => { const to = w.starts[k + 1]; list.push({ k: `cut${k}`, t: "line", x: X0 + c * CW, y: YT + 22, x2: X0 + c * CW, y2: YT + 40, c: "is-bold" }); if (to > c) list.push({ k: `jump${k}`, t: "line", x: X0 + c * CW, y: YT + 34, x2: X0 + to * CW, y2: YT + 21, q: [X0 + ((c + to) / 2) * CW, YT + 58], c: "is-cur", head: 8 }); });
      board.draw(list, instant);
      ui.setCaption(say(step));
    }
    function say(step) {
      const bad = w.wrong.filter((r) => !r.good).length;
      return {
        0: mode === "right" ? "Four threads parse this CSV table in parallel. We split the input into four raw byte chunks without inspecting their contents (⏎ marks a newline)." : "The naive approach: each thread scans forward to the next newline and assumes a new record starts there.",
        1: "In **pass 1**, all threads scan their chunks in parallel. Because a thread doesn't yet know whether its chunk begins inside quotes, it counts delimiters for **both** entry states.",
        2: `Chunk 0 obviously starts outside quotes, selecting its first count. Because it contains an ${w.parts[0].q % 2 ? "odd" : "even"} number of quotes, chunk 1 must start **${w.parts[1].state ? "inside" : "outside"}** quotes.`,
        6: text === START ? "In **pass 2**, every thread knows the index of its first field. Field f maps directly to row f / 3 and column f mod 3, so all threads write independently with no synchronisation." : "A single missing quote corrupts the entry state of every subsequent chunk. At EOF the parser is still inside quotes, so it returns false.",
        11: "Each thread advances past the next newline — but some newlines lie **inside quoted fields**.",
        12: bad ? `${bad === 1 ? "One row is" : `${bad} rows are`} **corrupted**: a thread starting mid-field misinterprets the remainder of a quoted string as a new record.` : "Here every thread happened to land on an unquoted newline, producing a valid table. Shift the chunk boundaries to see how fragile that **luck** is.",
      }[step] || "A quick sequential scan propagates the quote parity across chunks, resolving each chunk's entry state and starting field index.";
    }
    compute();
    const player = new Player(fig, { frames: frames(), interval: 2500, say, apply: draw });
    const last = () => { compute(); player.pause(); const n = player.frames.length - 1; if (player.i !== n) player.go(n); else draw(player.frames[n], n, false); };
    const T = tools(ui);
    T.toggle("Strategy", [["right", "two passes"], ["wrong", "next newline"]], mode, (m) => { mode = m; compute(); player.setFrames(frames()); player.play(); });
    T.slider("Shift boundaries", { min: -12, max: 12, value: push, format: (v) => (v > 0 ? `+${v}` : `${v}`.replace("-", "−")) }, (v) => { push = v; last(); });
    T.button("Remove a quote", (b) => { const cut = text === START; text = cut ? `${START.slice(0, 13)} ${START.slice(14)}` : START; b.textContent = cut ? "Restore quote" : "Remove a quote"; last(); });
    board.pick((k) => { const i = +k.slice(1); if (k[0] !== "h") return; text = text[i] === '"' ? `${START.slice(0, i)} ${START.slice(i + 1)}` : START; last(); });
    player.playWhenVisible();
  });
})();
