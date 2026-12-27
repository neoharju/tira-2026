/* Figures for chapter 47: a query on the GPU. The chapter is only in English, and its code is only C++.
   The five columns of the sales have the same colours in all figures: day is blue, product is turquoise, quantity is lime, price is
   orange, and discount is yellow. What stays is green or bright, and what is out is pale. Red is only for work that is lost: lanes
   that wait, and attempts that fail. The small examples run the algorithms of the chapter in the browser, also after a change by the
   reader. Rows, slots, steps and bytes are counted. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, reduced } = V;
  const { Board, Points, Lines, tools, facts, film, swap, plural, comma, fixed, num, nb, range, rng, ramp, chart, curve } = V.kit;
  // In a caption, a number and its unit stay on the same line.
  const frame = (...a) => { const ui = V.frame(...a), say = ui.setCaption; ui.setCaption = (s) => say(s.replace(/(\d) (?=ms\b|%|KB\b|MB\b|GB\b|bits\b|million\b)/g, "$1\u00a0")); return ui; };

  /* All times and speeds of this chapter that the figures show. THEY ARE PROVISIONAL, like the marked numbers in the text of the
     chapter: we'll measure them again, and then only this table has to change. */
  const MEASURED = {
    memory: 264, link: 6.3,        // provisional: GB in a second from the memory of the GPU, and over the link from pinned memory
    // provisional: ms for 20 million rows with one large table, with small tables first, and with a sort
    groups: [25, 100, 300, 1000, 3000, 10000, 30000, 100000, 300000, 1e6, 4e6],
    large: [24.8, 11.2, 7.6, 6.7, 6.5, 5.3, 5.9, 20.6, 42.3, 44.8, 51.6],
    small: [1.14, 1.14, 1.18, 1.69, 4.19, 5.73, 8.58, 22.4, 37.2, 48.0, 82.3],
    sort: [10.5, 10.7, 11.2, 12.5, 13.3, 13.8, 14.0, 14.0, 13.8, 14.0, 14.1],
    operators: [8.9, 2.4, 2.1, 0.2, 0.7, 0.2], all: 14.7,            // provisional: ms for the steps of the query with the operators of Tasks 1 to 7
    query: 0.95, blind: 1.43,      // provisional: ms for the query in one kernel, with and without the headers of the blocks
    // provisional: ms for one run with 60 million rows, and for the compiler
    kernels: 72.1, interpreter: 15.7, compiled: 3.8, compiler: 38,
  };
  const COLUMN = { day: "is-c5", product: "is-c1", quantity: "is-c6", price: "is-c0", discount: "is-c3" }, NAMES = Object.keys(COLUMN);
  const TONE = { day: "var(--vz-c5)", product: "var(--vz-c1)", quantity: "var(--vz-c6)", price: "var(--vz-c0)", discount: "var(--vz-c3)" };

  const narrow = (fig) => fig.clientWidth < 560;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`;
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const ones = (x) => { let n = 0; for (x >>>= 0; x; x &= x - 1) n++; return n; };
  const bits = (x) => 32 - Math.clz32(x);                 // how many bits a number needs
  const scan = (list) => { const out = [0]; for (const x of list) out.push(out[out.length - 1] + x); return out; };    // one more than the list: the last one is the sum of all
  const percent = (x, d = 0) => nb(`${fixed(100 * x, d)} %`);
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
  // Shapes with the mouse or a finger on them: `show(key)` for the one that is chosen, and show(null) when the pointer leaves the drawing.
  // A click does the same, or `click(key)`.
  function pointing(board, player, test, show, click) {
    let on = false;
    const set = (k, use) => { if (!test.test(k)) return; on = true; player().touched = true; player().pause(); (use || show)(k); };
    board.pick((k) => set(k, click));
    board.hover((k, moved) => { if (moved !== false) set(k); });
    board.svg.addEventListener("pointerleave", () => { if (on) { on = false; show(null); } });
  }

  /* ------------------------------------------------------------- warp-word */
  /* The filter for one word of the bitmap. Each lane has a row of the column `day`. A row that is NULL has a number too, but it can be
     anything. The bit of a row is always directly below it. */
  register("warp-word", (fig) => {
    const ui = frame(fig, { title: "From 32 rows to one word" });
    const small = narrow(fig), N = small ? 16 : 32, W = small ? 430 : 860, H = small ? 370 : 366, MAX = 2555, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x: 74, p: 22, top: 40, foot: 190, r: 6, w: 18.5, h: 22, f: 12.5 } : { x: 100, p: 23.4, top: 40, foot: 186, r: 6.5, w: 19.5, h: 24, f: 13.5 };
    const ROW = { passed: G.foot + 42, valid: G.foot + 74, before: G.foot + 106, after: G.foot + 156 };
    const r = rng(47012), day = range(32, () => { let d = 0; do d = Math.floor(r() * (MAX + 1)); while (Math.min(Math.abs(d - 800), Math.abs(d - 1800), d) < 90); return d; }), valid = range(32, (i) => ![4, 13, 21, 26].includes(i)), before = range(32, (i) => ![2, 7, 11, 18, 23, 28].includes(i));
    let low = 800, high = 1800, note = null, player = null, last = null;
    const X = (i) => G.x + G.p * (i + 0.5), Y = (v) => G.foot - ((G.foot - G.top) * v) / MAX, inside = (i) => low <= day[i] && day[i] < high, stays = (i) => inside(i) && valid[i] && before[i];

    function draw(f, instant) {
      const { step } = f, L = [], F = small ? 12 : 13, text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "end", f: F, ...m }), lx = G.x - 12, wide = N * G.p;
      const slow = (i) => (instant || last && last.step === step ? 0 : 0.012 * i);
      // The columns of the rows that stay, from the number down to the new bit.
      if (step >= 4) range(N, (i) => { if (stays(i)) L.push({ k: `s${i}`, t: "area", x: X(i) - G.p / 2 + 1, y: Y(day[i]), w: G.p - 2, h: ROW.after - Y(day[i]) + 15, r: 7, c: "is-c2 is-soft", o: 0.75 }); });
      // The load, and the range as a band.
      text("lm", lx, 16, "day", { c: "is-code is-c5", f: small ? 12 : 13.5 });
      range(N, (i) => L.push({ k: `m${i}`, t: "cell", x: X(i), y: 16, w: G.w, h: 17, r: 4, c: step ? "is-slot" : "is-c5 is-f", g: 0, z: 0 }));
      L.push({ k: "band", t: "area", x: G.x, y: Y(high), w: wide, h: Y(low) - Y(high), r: 0, c: "is-c5 is-soft", o: 0.9 });
      L.push({ k: "floor", t: "line", x: G.x, y: G.foot, x2: G.x + wide, y2: G.foot, c: "is-axis" });
      for (const [k, v] of [["hi", high], ["lo", low]]) L.push({ k: `l${k}`, t: "line", x: G.x - 6, y: Y(v), x2: G.x + wide, y2: Y(v), c: "is-cur", w: 1.8, g: 0.08 });
      range(N, (i) => {
        const [x, y] = step ? [X(i), Y(day[i])] : [X(i), 16], yes = step >= 2 ? inside(i) : true;
        if (step >= 3 && y + G.r + 4 < G.foot) L.push({ k: `f${i}`, t: "line", x, y: y + G.r + 2, x2: x, y2: G.foot - 2, c: yes ? "is-c5" : "is-hair is-grid", w: yes ? 1.6 : 1, g: 0, o: yes ? 0.7 : 0.6, start: [x, y + G.r + 2], time: 0.4 });
        if (step) L.push({ k: `d${i}`, t: "dot", x, y, r: G.r, c: valid[i] ? (yes ? "is-c5 is-f" : "is-c7") : "is-ghost", o: yes ? 1 : 0.5, g: step === 1 ? 0.06 : yes && step === 2 ? 0.12 : 0, z: 0.4, start: [x, 16], time: 0.75, ease: "in", delay: slow(i) });
        text(`n${i}`, X(i), G.foot + 15, String(i), { a: "middle", f: small ? 11 : 11.5, c: step >= 3 && inside(i) ? "is-num is-c5" : "is-tick" });
      });
      text("ll", lx, G.foot + 15, "lane", {});
      // The four words. The first and the last one are filled by the film.
      const row = (name, y, title, get, look) => {
        text(`t${name}`, lx, y, title, { c: "is-code is-strong", f: small ? 11.5 : 13 });
        range(N, (i) => {
          const b = get(i), on = b === 1, tag = `${name}${i}`;
          if (b == null) { L.push({ k: `${tag}s`, t: "cell", x: X(i), y, w: G.w, h: G.h, r: 5, c: "is-slot", g: 0 }); return; }
          L.push({ k: tag, t: "cell", x: X(i), y, w: G.w, h: G.h, r: 5, s: String(b), f: G.f, c: on ? look : "is-slot", o: on ? 1 : 0.75, g: name === "after" && on ? 0.1 : 0, z: on ? 0.35 : 0, ...(name === "passed" ? { start: [X(i), Y(day[i])], time: 0.6, ease: "in", delay: slow(i) } : name === "after" ? { start: [X(i), ROW.before], time: 0.45, ease: "in", delay: slow(i) } : {}) });
        });
      };
      row("passed", ROW.passed, "passed", (i) => (step >= 3 ? +inside(i) : null), "is-c5 is-f");
      row("valid", ROW.valid, "valid", (i) => +valid[i], "is-c7");
      row("before", ROW.before, "selected", (i) => +before[i], "is-c2");
      L.push({ k: "and", t: "line", x: G.x, y: ROW.before + 25, x2: G.x + wide, y2: ROW.before + 25, c: "is-axis" });
      text("ta", lx, ROW.before + 25, "and", { c: "is-code", f: small ? 11.5 : 13 });
      row("after", ROW.after, "selected", (i) => (step >= 4 ? +stays(i) : null), "is-c2 is-f");
      // What the reader can take: the two ends of the range, the rows, and the bits of the old word.
      range(N, (i) => L.push({ k: `h${i}`, t: "area", x: X(i) - G.p / 2, y: G.top - 8, w: G.p, h: G.foot - G.top + 12, r: 3, c: "is-soft is-pick", o: 0.01, say: `row ${i}: day ${day[i]}${valid[i] ? "" : ", NULL"}` }, { k: `b${i}`, t: "area", x: X(i) - G.p / 2, y: ROW.before - G.h / 2 - 2, w: G.p, h: G.h + 4, r: 3, c: "is-soft is-pick", o: 0.01, say: `the old bit of row ${i}: ${+before[i]}` }));
      const near = Math.max(0, 25 - (Y(low) - Y(high))) / 2;
      for (const [k, v, off] of [["hi", high, -near], ["lo", low, near]]) {
        L.push({ k: `k${k}`, t: "cell", x: G.x - (small ? 32 : 36), y: Y(v) + off, w: small ? 46 : 50, h: 22, r: 8, s: comma(v), f: small ? 12 : 13, c: "is-cur is-f", g: 0.1, z: 0.7 });
        L.push({ k, t: "area", x: G.x - (small ? 58 : 64), y: Y(v) + off - 12, w: small ? 54 : 60, h: 24, r: 8, c: "is-soft is-grab", o: 0.01, say: `${k === "lo" ? "low" : "high"}: day ${v}` });
      }
      board.draw(L, instant);
      last = f;
      const here = range(N), left = here.filter(stays).length;
      show([["in the range", step >= 2 ? here.filter(inside).length : "?"], ["NULL", here.filter((i) => !valid[i]).length], ["rows that stay", step >= 4 ? `${left} of ${N}` : "?", "is-ok"]]);
      ui.setCaption(note || say(f));
    }
    function say({ step }) {
      const left = range(N).filter(stays).length;
      return [`A word of the bitmap has exactly as many bits as a warp has lanes. We therefore let a warp filter 32 rows at a time, with one row of the column \`day\` for every lane.${small ? " (You can see 16 of them.)" : ""}`,
        "A single load of 128 bytes is enough for all lanes. The later a day, the higher it lies in the picture. A dashed point is NULL, for which the column could contain any number at all.",
        `The comparison is the same in all lanes: the answer is yes for any day from ${comma(low)} to ${comma(high - 1)}.`,
        "`__ballot_sync` collects the answers of all lanes in **one word**. The bit of a row stands right under it here, with the lowest bit on the left.",
        `A row only stays if it has a 1 in all three words: its day is in the range, it isn't NULL, and no earlier filter has removed it. **${left ? `${word(left, true)} of ${N} rows ${left === 1 ? "stays" : "stay"}` : "No row stays"}.**`][step];
    }
    const scenes = range(5, (step) => ({ step, hold: step === 4 ? 3 : 1.4 }));
    player = film(fig, scenes, 2300, draw, say);
    const settle = (text) => { note = text; swap(player, scenes); note = null; };
    board.pick((k) => {
      const m = /^([hb])(\d+)$/.exec(k), i = m && +m[2];
      if (!m) return;
      if (m[1] === "h") { valid[i] = !valid[i]; settle(valid[i] ? `Row ${i} has a value again, namely day ${comma(day[i])}. ${stays(i) ? "With a 1 in all three words, it stays." : inside(i) ? "It doesn't stay, however, since an earlier filter has already removed it." : "It doesn't stay, however, since this day isn't in the range."}` : `Row ${i} is NULL now. The column still contains a number for it, but with a 0 in \`valid\`, this number means nothing. The row doesn't stay.`); }
      else { before[i] = !before[i]; settle(before[i] ? `The earlier filters have kept row ${i} this time. ${stays(i) ? "With a 1 in all three words, it stays." : valid[i] ? "It still doesn't stay, since its day isn't in the range." : "It still doesn't stay, since it's NULL."}` : `An earlier filter has removed row ${i}. Whatever its day may be, this 0 remains a 0: a filter can only remove rows and never brings them back.`); }
    });
    board.drag((k, x, y, phase) => {
      if (phase === "start") { player.touched = true; player.pause(); return; }
      if (phase === "end") return;
      const v = clamp(Math.round(((G.foot - y) / (G.foot - G.top)) * MAX / 10) * 10, 0, MAX + 1);
      if (k === "lo") low = Math.min(v, high); else high = Math.max(v, low);
      swap(player, scenes);
    });
    if (reduced.matches) player.go(scenes.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- copy-rows */
  /* 128 rows in four words. In the first view, there's one sum for each word, and in the second one, a flag and a sum for each row. The
     third view shows the NULL bits of the rows that stay: two blocks with 64 rows each write them into the words of the new bitmap. */
  register("copy-rows", (fig) => {
    const small = narrow(fig), PER = small ? 16 : 32, N = 4 * PER, W = small ? 430 : 860, H = small ? 330 : 344;
    const r = rng(4711), rank = range(N, () => r()), null_ = range(N, () => r() < 0.22), turned = new Set();
    const shares = { words: 0.36, nulls: 0.8 };       // more rows for the NULL bits, so that a block has a word between its first and its last one
    let view = "words", share = shares.words, over = null, player = null, last = null, slider = null;
    const ui = frame(fig, { title: "The new place of a row", tabs: [["words", "A sum per word"], ["rows", "A flag per row"], ["nulls", "The NULL bits"]], tab: view, onTab: (v) => { shares[view === "nulls" ? "nulls" : "words"] = share; view = v; share = shares[v === "nulls" ? "nulls" : "words"]; slider.set(100 * share); over = null; change(player, films[v]); } });
    const board = new Board(ui, W, H), show = facts(ui.stage);
    const GAP = small ? 8 : 14, X0 = small ? 6 : 14, WIDE = W - 2 * X0, P = (WIDE - 3 * GAP) / N, TOP = small ? 34 : 36, TALL = small ? 34 : 40, OUT = small ? 286 : 296, F = small ? 12.5 : 13.5;
    const X = (i) => X0 + P * (i + 0.5) + GAP * Math.floor(i / PER), Q = WIDE / N, Z = (j) => X0 + Q * (j + 0.5), HUE = ["is-c5", "is-c1", "is-c0", "is-c6"], hue = (i) => HUE[Math.floor(i / PER)], mid = (w) => (X(w * PER) + X(w * PER + PER - 1)) / 2;
    const chosen = (i) => (rank[i] < share) !== turned.has(i);

    function draw(f, instant) {
      const { step } = f, L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, f: F, ...m }), on = range(N, chosen), place = scan(on.map(Number)), n = place[N], count = range(4, (w) => place[(w + 1) * PER] - place[w * PER]), first = range(4, (w) => place[w * PER]);
      const fresh = !instant && !(last && last.view === f.view && last.step === step && !f.again);
      const parts = { L, text, on, place, n, count, first, fresh, step };
      range(4, (w) => text(`w${w}`, mid(w), 14, f.view === "nulls" ? (w % 2 ? "" : `block ${w / 2}, rows ${w * PER} to ${(w + 2) * PER - 1}`) : `word ${w}`, { x: f.view === "nulls" && !(w % 2) ? (mid(w) + mid(w + 1)) / 2 : mid(w), c: f.view === "nulls" ? (w < 2 ? "is-c5" : "is-c0") : hue(w * PER) }));
      (f.view === "nulls" ? nulls : f.view === "words" ? words : rows)(parts, f, instant);
      range(N, (i) => L.push({ k: `h${i}`, t: "area", x: X(i) - P / 2, y: TOP - 4, w: P, h: TALL + 8, r: 1, c: "is-soft is-pick", o: 0.01, say: `row ${i}, ${on[i] ? `selected, new place ${place[i]}` : "not selected"}` }));
      board.draw(L, instant);
      last = f;
    }
    // The rows of the table, and the new column with a place for all of them.
    function table({ L, on }, tone = hue) {
      range(4, (w) => L.push({ k: `b${w}`, t: "area", x: X(w * PER) - P / 2 - 3, y: TOP - 5, w: PER * P + 6, h: TALL + 10, r: 7, c: "is-soft" }));
      range(N, (i) => L.push({ k: `r${i}`, t: "cell", x: X(i), y: TOP + TALL / 2, w: P - (small ? 1 : 1.3), h: on[i] ? TALL : TALL - 12, r: 1.6, c: on[i] ? `${tone(i)} is-f is-thin` : "is-c7 is-thin", o: on[i] ? 1 : 0.35, g: 0, z: on[i] ? 0.3 : 0 }));
    }
    function output({ L, text, on, place, n, fresh }, ready, delay = (i) => 0.1 * Math.floor(i / PER)) {
      const y = OUT + TALL / 2;
      L.push({ k: "out", t: "area", x: X0 - 3, y: OUT - 5, w: WIDE + 6, h: TALL + 10, r: 7, c: "is-soft" });
      if (n < N) text("lo", W - X0, OUT - 17, ready ? plural(n, "row") : "the new column", { a: "end", c: "is-strong", f: F });
      if (ready) range(N, (i) => { if (on[i]) L.push({ k: `o${i}`, t: "cell", x: Z(place[i]), y, w: Q - (small ? 1 : 1.3), h: TALL, r: 1.6, c: `${hue(i)} is-f is-thin`, g: 0, z: 0.35, o: over == null || over === i ? 1 : 0.5, start: [X(i), TOP + TALL / 2], time: 0.95, ease: "io", delay: fresh ? delay(i) : 0 }); });
    }
    // The way of the row that the reader points at.
    function way({ L, on, place }, y1) {
      if (over == null || !on[over]) return;
      const x = X(over), z = Z(place[over]);
      L.push({ k: "way", t: "line", x, y: y1, x2: z, y2: OUT - 6, q: [x + 0.1 * (z - x), y1 + 0.7 * (OUT - y1)], head: 9, c: "is-cur is-bold", g: 0.12 }, { k: "here", t: "area", x: x - P / 2 - 2, y: TOP - 4, w: P + 4, h: TALL + 8, r: 3, c: "is-line is-cur" }, { k: "there", t: "area", x: z - Q / 2 - 2, y: OUT - 4, w: Q + 4, h: TALL + 8, r: 3, c: "is-line is-cur" });
    }
    function words(p, f) {
      const { L, text, on, place, n, count, first, step } = p, C = small ? 106 : 112, S = small ? 168 : 178, cw = small ? 44 : 56;
      table(p);
      if (step >= 1) range(4, (w) => { const me = over != null && Math.floor(over / PER) === w; text(`c${w}`, mid(w), C, me && on[over] ? `${place[over] - first[w]} of ${count[w]} before it` : String(count[w]), { f: me ? F : small ? 17 : 20, c: `is-num is-over ${hue(w * PER)}`, start: [mid(w), TOP + TALL / 2], time: 0.5, delay: p.fresh && step === 1 ? 0.1 * w : 0 }); });
      if (step >= 1) text("lc", X0, C, "ones", { a: "start", c: "is-over", f: small ? 11.5 : 12.5 });
      if (step >= 2) {
        range(4, (w) => {
          const x = mid(w), delay = p.fresh && step === 2 ? 0.35 * w : 0;
          if (w) L.push({ k: `a${w}`, t: "line", x: mid(w - 1) + cw / 2 + 4, y: S, x2: x - cw / 2 - 5, y2: S, head: 8, c: "is-limb", w: 1.6, g: 0, start: [mid(w - 1) + cw / 2 + 4, S], time: 0.3, delay }, { k: `q${w}`, t: "text", x: (mid(w - 1) + x) / 2, y: S - 13, s: `+ ${count[w - 1]}`, f: small ? 12 : 13.5, c: `is-num ${hue((w - 1) * PER)}`, start: [mid(w - 1), C], time: 0.3, delay });
          L.push({ k: `s${w}`, t: "cell", x, y: S, w: cw, h: small ? 28 : 32, r: 8, s: String(first[w]), f: small ? 15 : 17, c: `${hue(w * PER)} is-thick is-mono`, g: 0, z: 0.4, start: [x, S + 8], time: 0.25, delay: delay + (w && delay ? 0.25 : 0) });
        });
        text("ls", X0, small ? S : S - 7, "sum", { a: "start", c: "is-over", f: small ? 11.5 : 12.5 }); if (!small) text("ls2", X0, S + 8, "before", { a: "start", c: "is-over", f: 12.5 });
      }
      if (step >= 3) range(4, (w) => { if (count[w]) { const a = Z(first[w]) - Q / 2, b = Z(first[w] + count[w] - 1) + Q / 2, y = S + (small ? 14 : 16); L.push({ k: `v${w}`, t: "line", x: mid(w), y: y + 2, x2: (a + b) / 2, y2: OUT - 8, q: [mid(w), y + 0.6 * (OUT - y)], c: hue(w * PER), w: 2, g: 0, o: over == null ? 0.75 : 0.25, head: 8, start: [mid(w), y + 2], time: 0.5 }); } });
      output(p, step >= 3);
      way(p, TOP + TALL + 5);
      if (over != null && on[over] && step >= 2) { const w = Math.floor(over / PER), k = place[over] - first[w]; text("sum", clamp(Z(place[over]), 70, W - 150), OUT - 18, nb(`${first[w]} + ${k} = ${first[w] + k}`), { f: small ? 15 : 18, c: "is-num is-cur is-strong is-over" }); }
      show([["selected rows", `${n} of ${N}`], ["numbers written before the copy", step >= 2 ? 4 : 0, "is-ok"]]);
      ui.setCaption(over != null ? point(p) : say(f));
    }
    function rows(p, f) {
      const { L, text, on, place, n, step, fresh } = p, C = small ? 96 : 102, BASE = small ? 222 : 232, RISE = (small ? 84 : 92) / Math.max(24, n);
      table(p);
      if (step >= 1) range(N, (i) => L.push({ k: `f${i}`, t: "cell", x: X(i), y: C, w: P - (small ? 1 : 1.3), h: 13, r: 1.4, c: on[i] ? `${hue(i)} is-f is-thin` : "is-c7 is-thin", o: on[i] ? 1 : 0.5, g: 0, start: [X(i), TOP + TALL / 2], time: 0.4, delay: fresh && step === 1 ? 0.004 * i : 0 }));
      if (step >= 1) text("lf", X0, C + 19, "a flag per row", { a: "start", c: "is-tick", f: small ? 11.5 : 12 });
      if (step >= 2) { range(N, (i) => { const h = Math.max(1, RISE * place[i]); L.push({ k: `s${i}`, t: "cell", x: X(i), y: BASE - h / 2, w: P - 0.5, h, r: 0.5, c: on[i] ? `${hue(i)} is-thin is-f bd-flat` : "is-c7 is-thin bd-flat", o: on[i] ? 0.9 : 0.4, g: 0, start: [X(i), BASE, P - 0.5, 0.5], time: 0.4, delay: fresh && step === 2 ? 0.006 * i : 0 }); }); text("ls", X0, BASE + 14, "a sum per row", { a: "start", c: "is-tick", f: small ? 11.5 : 12 }); }
      output(p, step >= 3);
      way(p, TOP + TALL + 5);
      show([["selected rows", `${n} of ${N}`], ["numbers written before the copy", step === 0 ? 0 : step === 1 ? N : 2 * N, step >= 2 ? "is-bad" : ""]]);
      ui.setCaption(over != null ? point(p) : say(f));
    }
    const come = (n) => (n ? `${word(n, true)} selected ${n === 1 ? "row comes" : "rows come"}` : "No selected row comes");
    function point({ on, place, first }) {
      if (!on[over]) return `Row ${over} isn't selected and therefore isn't copied. You can select it with a click.`;
      const w = Math.floor(over / PER), k = place[over] - first[w];
      return view === "words" ? `Row ${over} belongs to word ${w}. ${come(first[w])} before this word, and ${k ? word(k) : "none"} before the row in the word itself. This gives us the new place **${nb(`${first[w]} + ${k} = ${first[w] + k}`)}**.` : `${come(place[over])} before row ${over}. Its new place is therefore ${place[over]}.`;
    }
    /* The bits for the NULLs. A block has two words of the table here, and its rows go to two or more words of the new bitmap. */
    function nulls(p, f) {
      const { L, text, on, place, n, step, fresh } = p, tone = (i) => (i < N / 2 ? "is-c5" : "is-c0"), half = N / 2, V1 = small ? 96 : 104, S = small ? 176 : 184, B = OUT + TALL / 2 - 12, bh = small ? 22 : 26;
      const cut = place[half], NW = 4, U = X, from = range(N).filter((i) => on[i]), meets = (w, a, b) => Math.max(a, w * PER) < Math.min(b, (w + 1) * PER), of = (w) => [meets(w, 0, cut), meets(w, cut, n)], ends = [[0, cut], [cut, n]].flatMap(([a, b]) => (a < b ? [Math.floor(a / PER), Math.floor((b - 1) / PER)] : []));       // the first and the last word of each block
      table(p, tone);
      range(N, (i) => { if (on[i]) L.push({ k: `v${i}`, t: "cell", x: X(i), y: V1, w: P - (small ? 1 : 1.3), h: 13, r: 1.4, c: null_[i] ? "is-ghost" : `${tone(i)} is-f is-thin`, g: 0, o: step >= 1 ? 0.35 : 1 }); });
      text("lv", X0, V1 + 19, "the bits of valid", { a: "start", c: "is-tick", f: small ? 11.5 : 12 });
      // The shared memory of the two blocks, with the words of the new bitmap that they write.
      [[0, cut, "is-c5"], [cut, n, "is-c0"]].forEach(([a, b, c], t) => {
        const y = S + (t ? bh + 9 : 0);
        if (step < 1 || a === b) return;
        const w0 = Math.floor(a / PER), w1 = Math.floor((b - 1) / PER);
        range(w1 - w0 + 1, (q) => L.push({ k: `sm${t}-${w0 + q}`, t: "area", x: U((w0 + q) * PER) - P / 2 - 3, y: y - bh / 2 - 3, w: PER * P + 6, h: bh + 6, r: 6, c: `${c} is-soft`, o: 0.9 }));
        range(b - a, (j) => { const at = a + j, i = from[at]; L.push({ k: `sb${i}`, t: "cell", x: U(at), y, w: P - (small ? 1 : 1.3), h: bh, r: 1.4, c: null_[i] ? "is-ghost" : `${c} is-f is-thin`, g: 0, z: 0.3, o: step >= 2 ? 0.35 : 1, start: [X(i), V1], time: 0.8, ease: "io", delay: fresh && step === 1 ? 0.3 * t : 0 }); });
      });
      if (step >= 1) text("lsm", W - X0, S + 2 * bh + 13, "the shared memory of the two blocks", { a: "end", c: "is-tick", f: small ? 11.5 : 12 });
      range(NW, (w) => {
        const [a, b] = of(w), both = a && b, any = a || b;
        L.push({ k: `n${w}`, t: "area", x: U(w * PER) - P / 2 - 3, y: B - bh / 2 - 3, w: PER * P + 6, h: bh + 6, r: 6, c: "is-soft" });
        if (step >= 2 && any) text(`k${w}`, (U(w * PER) + U(w * PER + PER - 1)) / 2, B + bh / 2 + 17, ends.includes(w) ? (both && !small ? "atomic or, twice" : "atomic or") : "store", { c: ends.includes(w) ? "is-c3" : "is-strong", f: small ? 12 : 13 });
        if (step >= 2 && both) L.push({ k: `at${w}`, t: "area", x: U(w * PER) - P / 2 - 5, y: B - bh / 2 - 5, w: PER * P + 10, h: bh + 10, r: 8, c: "is-line is-c3" });
      });
      if (step >= 2) range(N, (i) => { if (on[i]) { const at = place[i], t = i < half ? 0 : 1; L.push({ k: `o${i}`, t: "cell", x: U(at), y: B, w: P - (small ? 1 : 1.3), h: bh, r: 1.4, c: null_[i] ? "is-ghost" : `${tone(i)} is-f is-thin`, g: 0, z: 0.35, start: [U(at), S + (t ? bh + 9 : 0)], time: 0.6, ease: "io", delay: fresh && step === 2 ? 0.25 * t : 0 }); } });
      const mixed = range(NW).filter((w) => of(w)[0] && of(w)[1]).length, between = range(NW).filter((w) => (of(w)[0] || of(w)[1]) && !ends.includes(w));
      show([["selected rows", `${n} of ${N}`], ["atomic operations", step >= 2 ? sum([[0, cut], [cut, n]].map(([a, b]) => (a < b ? Math.min(2, Math.floor((b - 1) / PER) - Math.floor(a / PER) + 1) : 0))) : "?"], ["with one per row", n]]);
      ui.setCaption(over == null ? say(f) : on[over] ? `Row ${over} moves to place ${place[over]}, and its bit therefore goes to word ${Math.floor(place[over] / PER)} of the new bitmap. Since the row ${null_[over] ? "is NULL, this bit is a 0" : "has a value, this bit is a 1"}.` : `Row ${over} isn't selected, so its bit stays behind. You can select it with a click.`);
    }
    function say({ view: v, step }) {
      if (v === "words") return [`Four words of the bitmap stand for ${N} rows, of which only the bright ones are selected. We want to copy these rows into a new column without any gaps.${small ? " (A word has only 16 rows here.)" : ""}`,
        "The number of selected rows in a word is simply the number of its ones. `__popc` counts them for us without writing anything.",
        "Adding these numbers up, the scan tells us how many selected rows come before any given word. We write nothing except these **four sums**.",
        "The new place of a row is the sum of its word plus the number of ones below its own bit. This allows all rows to move at once, and they even keep their order."][step];
      if (v === "rows") return ["These are the same rows again. This time we try the simple version and deal with every row on its own.",
        `It writes a flag for all ${N} rows: a 1 if the row stays and a 0 if it doesn't.`,
        "The scan then writes a sum for every row, telling us how many selected rows come before it.",
        `The places are the same as before, but finding them took **${2 * N} numbers** rather than 4. For 60 million rows, this amounts to 480 MB, compared to 7.5 MB with one sum per word.`][step];
      // The words of the new bitmap: the first and the last one of each block, one that both blocks have, and one that is neither of these.
      const place = scan(range(N, chosen).map(Number)), n = place[N], cut = place[N / 2], at = (i) => Math.floor(i / PER), ends = [[0, cut], [cut, n]].flatMap(([a, b]) => (a < b ? [at(a), at(b - 1)] : []));
      const shared = cut > 0 && cut < n && at(cut - 1) === at(cut), between = range(at(Math.max(0, n - 1))).find((w) => !ends.includes(w));
      return [`Two blocks share the rows this time, with ${N / 2} for each. Whenever a row moves, its bit in \`valid\` must move as well. The dashed ones are NULL.`,
        "Both blocks collect their new bits in shared memory first, already in the position that they will have in the new words.",
        !n ? "No row is selected, so there's nothing to write." : `Both blocks then write whole words. The first and the last one need an atomic \`or\`, as they may contain bits of the neighbour${shared ? " (yellow frame)" : ""}.${between == null ? "" : ` For word ${between}, an ordinary store is enough.`}`][step];
    }
    const films = { words: range(4, (step) => ({ view: "words", step, hold: step === 3 ? 3 : 1.4 })), rows: range(4, (step) => ({ view: "rows", step, hold: step === 3 ? 3 : 1.4 })), nulls: range(3, (step) => ({ view: "nulls", step, hold: step === 2 ? 3.4 : 1.8 })) };
    player = film(fig, films.words, 2100, draw, say);
    slider = tools(ui).slider("Selected rows", { min: 0, max: 100, value: 36, format: (v) => percent(v / 100) }, (v) => { share = v / 100; turned.clear(); over = null; swap(player, films[view]); });
    pointing(board, () => player, /^h\d+$/, (k) => { over = k == null ? null : +k.slice(1); draw(last, true); }, (k) => { over = +k.slice(1); if (turned.has(over)) turned.delete(over); else turned.add(over); swap(player, films[view]); });
    if (reduced.matches) player.go(films.words.length - 1, true); else player.playWhenVisible();
  });

  /* --------------------------------------------------------- string-pieces */
  /* The copy of 16 strings. In the first view, each of the 16 lanes copies one string, a character in each step. In the second one,
     the new text is cut into pieces of 8 characters, and the lanes take them in turn. A piece can have the end of one string and the
     beginning of the next one, and then its lane needs a step for each of them. In a step, the lanes of a warp wait for each other. */
  register("string-pieces", (fig) => {
    const N = 16, LONG = 5, SEARCH = 4, r = rng(4702);
    const TEXT = ["the lamp came late but it was worth the wait", "good chair for the kitchen and easy to clean", "my old one was better than this", "the colour is not the one in the picture", "it works as it should and i would buy it again", "strong table with only one small scratch", "nobody told me that the legs are so short", "a nice gift for my sister"];
    let view = "strings", long = 500, lens = [], old = [], over = null, player = null, last = null;
    const ui = frame(fig, { title: "Strings of very different lengths", tabs: [["strings", "A thread per string"], ["pieces", "8 characters per thread"]], tab: view, onTab: (v) => { view = v; over = null; change(player, films[v]()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 424 : 404, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12.5 : 13.5;
    const A = small ? { x: 34, w: 386, rib: 34, rh: 20, y: 74, p: 11.4, h: 8.4, low: 290 } : { x: 64, w: 782, rib: 34, rh: 22, y: 76, p: 11.4, h: 8.6, low: 292 };
    const tone = (i) => ramp(((i * 7) % N) / (N - 1)), Y = (l) => A.y + A.p * (l + 0.5), FOOT = A.y + A.p * N;
    const again = () => { lens = range(N, (i) => (i === LONG ? long : 20 + Math.floor(r() * 71))); old = range(N, () => Math.floor(r() * 4096)); };
    again();
    const letter = (i, k) => TEXT[(i * 5) % TEXT.length][(((k + 3 * i) % TEXT[(i * 5) % TEXT.length].length) + TEXT[(i * 5) % TEXT.length].length) % TEXT[(i * 5) % TEXT.length].length];

    // The pieces: which parts of which strings they have. Each round of 16 pieces takes as many steps as the largest number of parts.
    function plan() {
      const first = scan(lens), total = first[N], pieces = [];
      for (let a = 0; a < total; a += 8) {
        const parts = [];
        for (let at = a; at < Math.min(total, a + 8); ) { let i = 0; while (first[i + 1] <= at) i++; const end = Math.min(total, a + 8, first[i + 1]); parts.push({ i, from: at, to: end }); at = end; }
        pieces.push({ a, parts, lane: pieces.length % N, round: Math.floor(pieces.length / N) });
      }
      const rounds = Math.ceil(pieces.length / N), need = range(rounds, (q) => Math.max(...pieces.slice(q * N, (q + 1) * N).map((p) => p.parts.length))), begin = scan(need).map((s) => s + SEARCH), steps = begin[rounds];
      return { first, total, pieces, rounds, need, begin, steps, busy: (N * SEARCH + sum(pieces.map((p) => p.parts.length))) / (N * steps) };
    }

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), q = plan(), most = Math.max(...lens), S = A.w / q.total, RX = (c) => A.x + S * c, now = !instant && !(last && last.view === f.view && last.step === f.step && !f.fresh);
      text("lr", small ? 4 : A.x, 13, `the new text, with ${comma(q.total)} characters`, { c: "is-strong" });
      const cut = f.view === "pieces" && f.step >= 1;
      lens.forEach((n, i) => L.push({ k: `s${i}`, t: "area", x: RX(q.first[i]) + 0.5, y: A.rib - A.rh / 2, w: Math.max(0.6, S * n - 1), h: A.rh, r: 3, c: "bd-solid", tone: tone(i), o: over == null || over.has(i) ? 1 : 0.35 }));
      if (cut) q.pieces.slice(1).forEach((p, i) => L.push({ k: `c${i}`, t: "line", x: RX(p.a), y: A.rib - A.rh / 2 - 1, x2: RX(p.a), y2: A.rib + A.rh / 2 + 1, c: "is-c1", tone: "var(--fig)", w: 1.4, g: 0 }));
      range(N, (l) => { if (l % (small ? 5 : 3) === 0) text(`l${l}`, A.x - 9, Y(l), String(l), { a: "end", c: "is-tick", f: small ? 11 : 11.5 }); L.push({ k: `t${l}`, t: "line", x: A.x, y: Y(l), x2: A.x + A.w, y2: Y(l), c: "is-hair is-grid" }); });
      text("ll", A.x, A.y - 9, f.view === "strings" ? "16 lanes with one string each" : "16 lanes take the pieces in turn", { f: small ? 12 : 13 });
      if (f.view === "strings") strings(f, L, text, q, most, now); else pieces(f, L, text, q, most, now);
      board.draw(L, instant);
      last = f;
    }
    function strings(f, L, text, q, most, now) {
      const X = (s) => A.x + (A.w * s) / most, T = 4.2, run = f.step >= 1;
      lens.forEach((n, l) => { const w = Math.max(1, X(n) - A.x - 1); L.push({ k: `e${l}`, t: "cell", x: A.x + w / 2, y: Y(l), w, h: A.h, r: 2.5, tone: tone(l), c: "is-f is-thin bd-flat", g: 0, z: 0, o: 0.2 }); });
      if (run) lens.forEach((n, l) => {
        const w = Math.max(1, X(n) - A.x - 1), end = (T * n) / most;
        L.push({ k: `b${l}`, t: "cell", x: A.x + w / 2, y: Y(l), w, h: A.h, r: 2.5, tone: tone(l), c: "is-f is-thin", g: 0, z: 0.3, o: over == null || over.has(l) ? 1 : 0.4, ...(now ? { start: [A.x, Y(l), 0, A.h], time: end, ease: "lin" } : {}) });
        if (n < most) L.push({ k: `w${l}`, t: "line", x: X(n) + 3, y: Y(l), x2: X(most), y2: Y(l), c: "is-bad", w: 1.6, g: 0, o: 0.75, ...(now ? { start: [X(n) + 3, Y(l)], delay: end, time: T - end, ease: "lin" } : {}) });
      });
      // How many lanes are busy in each step.
      const top = A.low + 34, base = H - 22, U = (k) => base - ((base - top) * k) / N, ends = [...lens].sort((a, b) => a - b), pts = [[0, N]];
      ends.forEach((n, i) => { pts.push([n, N - i], [n, N - i - 1]); });
      text("lb", A.x, top - 18, "busy lanes per step", { c: "is-strong", f: small ? 12 : 13 });
      for (const v of [0, 8, 16]) { text(`y${v}`, A.x - 9, U(v), String(v), { a: "end", c: "is-tick", f: small ? 11 : 11.5 }); L.push({ k: `g${v}`, t: "line", x: A.x, y: U(v), x2: A.x + A.w, y2: U(v), c: v ? "is-hair is-grid" : "is-axis" }); }
      if (run) {
        pts.push([most, 0]);
        L.push(...pts.slice(1).map((p, i) => ({ k: `p${i}`, t: "line", x: X(pts[i][0]), y: U(pts[i][1]), x2: X(p[0]), y2: U(p[1]), c: "is-ok", w: 2, g: 0, ...(now ? { start: [X(pts[i][0]), U(pts[i][1])], delay: (T * pts[i][0]) / most, time: Math.max(0.01, (T * (p[0] - pts[i][0])) / most), ease: "lin" } : {}) })));
      }
      const tick = most > 1000 ? 500 : most > 300 ? 100 : most > 100 ? 50 : 20;
      for (let s = tick; s <= most - tick * 0.4; s += tick) text(`x${s}`, X(s), base + 13, comma(s), { a: "middle", c: "is-tick", f: small ? 11 : 11.5 });
      text("xe", A.x + A.w, base + 13, comma(most), { a: "end", c: "is-num", f: 13 });
      const busy = sum(lens) / (N * most);
      show([["steps", run ? comma(most) : "?"], ["busy lanes", run ? percent(busy) : "?", run && busy < 0.5 ? "is-bad" : ""]]);
      ui.setCaption(say(f));
    }
    function pieces(f, L, text, q, most, now) {
      const X = (s) => A.x + (A.w * s) / q.steps, cw = A.w / q.steps, at = f.step <= 1 ? 0 : f.step === 2 ? SEARCH : q.steps, before = f.step <= 2 ? 0 : SEARCH, pace = f.step === 3 ? Math.min(0.28, 5 / q.rounds / 2) : 0.22;
      if (f.step) range(N, (l) => range(q.rounds, (i) => { const p = q.pieces[i * N + l]; if (p) range(p.parts.length, (s) => L.push({ k: `e${l}-${i}-${s}`, t: "cell", x: X(q.begin[i] + s + 0.5), y: Y(l), w: Math.max(1, cw - 1.2), h: A.h, r: 2, tone: tone(p.parts[s].i), c: "is-f is-thin bd-flat", g: 0, z: 0, o: 0.18 })); }));
      if (at) range(N, (l) => range(SEARCH, (s) => L.push({ k: `f${l}-${s}`, t: "cell", x: X(s + 0.5), y: Y(l), w: Math.min(cw - 2, 9), h: 3, r: 1.5, c: "is-c7 is-f is-thin", g: 0, o: 0.8, delay: now && f.step === 2 ? pace * s : 0 })));
      if (f.step >= 3) q.pieces.forEach((p, i) => range(q.need[p.round], (s) => {
        const part = p.parts[s], x = q.begin[p.round] + s, delay = now ? pace * (x - before) : 0, k = `p${i}-${s}`;
        if (part) L.push({ k, t: "cell", x: X(x + 0.5), y: Y(p.lane), w: Math.max(1, cw - 1.2), h: A.h, r: 2, tone: tone(part.i), c: "is-f is-thin", g: 0, z: 0.3, o: over == null || over.has(part.i) ? 1 : 0.4, delay });
        else L.push({ k, t: "line", x: X(x) + 2, y: Y(p.lane), x2: X(x + 1) - 2, y2: Y(p.lane), c: "is-bad", w: 1.6, g: 0, o: 0.75, delay });
      }));
      const chosen = f.piece != null ? f.piece : home(q), p = q.pieces[Math.min(chosen, q.pieces.length - 1)], me = q.pieces.indexOf(p);
      // One thread: its 8 characters, and for each string in them the two words of the old text.
      const y0 = A.low + 16, px = small ? 17.4 : 21, ch = small ? 20 : 24, rowOf = (j) => y0 + 24 + j * (ch + (small ? 20 : 16)), ox = small ? 8 : A.x + 8, nx = small ? 270 : 640;
      if (f.step >= 1) L.push({ k: "me", t: "area", x: RX2(p.a, q) - 2, y: A.rib - A.rh / 2 - 4, w: Math.max(5, (A.w / q.total) * 8 + 3), h: A.rh + 8, r: 3, c: "is-line is-cur" });
      if (f.step >= 3) L.push({ k: "me2", t: "area", x: X(q.begin[p.round]) - 1, y: Y(p.lane) - A.p / 2 - 1, w: q.need[p.round] * cw + 1, h: A.p + 2, r: 3, c: "is-line is-cur" });
      if (f.step >= 1) {
        text("lo", ox, y0, small ? "two words of the old text" : "the old text: two words with 8 characters", { c: "is-strong", f: small ? 12 : 13 });
        text("ln", nx, y0, small ? "the new text" : `the new text: ${comma(p.a)} to ${comma(Math.min(q.total, p.a + 8) - 1)}`, { c: "is-strong", f: small ? 12 : 13 });
        range(8, (c) => L.push({ k: `n${c}s`, t: "cell", x: nx + px * (c + 0.5), y: rowOf(0), w: px - 2, h: ch, r: 4, c: "is-slot", g: 0 }));
        p.parts.slice(0, 2).forEach((part, j) => {
          const k = part.from - q.first[part.i], source = old[part.i] + k, shift = source % 8, y = rowOf(j), n = part.to - part.from;
          range(16, (c) => { const mine = c >= shift && c < shift + n, own = c - shift + k; L.push({ k: `o${j}-${c}`, t: "cell", x: ox + px * (c + 0.5) + (c > 7 ? (small ? 4 : 10) : 0), y, w: px - 2, h: ch, r: 4, s: show_(letter(part.i, own)), f: small ? 12 : 13.5, ...(mine ? { tone: tone(part.i), c: "is-f is-mono" } : { c: "is-mono is-c7", o: 0.55 }), g: 0, z: mine ? 0.4 : 0 }); });
          range(n, (c) => L.push({ k: `n${me}-${j}-${c}`, t: "cell", x: nx + px * (part.from - p.a + c + 0.5), y: rowOf(0), w: px - 2, h: ch, r: 4, s: show_(letter(part.i, k + c)), f: small ? 12 : 13.5, tone: tone(part.i), c: "is-f is-mono", g: 0, z: 0.5, start: [ox + px * (shift + c + 0.5) + (shift + c > 7 ? (small ? 4 : 10) : 0), y], time: 0.8, ease: "io", hop: 10, delay: instantOf(f, now) ? 0.25 * j : 0 }));
          if (!small) text(`sh${j}`, ox + 16 * px + 26, y, shift ? `shift by ${plural(shift, "character")}` : "no shift", { c: "is-c7", f: 13 });
        });
      }
      if (f.step >= 3) q.pieces.forEach((s, i) => L.push({ k: `h${i}`, t: "area", x: X(q.begin[s.round]), y: Y(s.lane) - A.p / 2, w: q.need[s.round] * cw, h: A.p, r: 0, c: "is-soft is-pick", o: 0.01, say: `lane ${s.lane}, characters ${s.a} to ${s.a + 7}` }));
      show([["steps", f.step >= 3 ? q.steps : f.step === 2 ? SEARCH : "?"], ["busy lanes", f.step >= 3 ? percent(q.busy) : "?", "is-ok"], ["with a thread per string", nb(`${comma(most)} steps`)]]);
      if (f.piece == null) { ui.setCaption(say(f)); return; }
      const parts = p.parts.length, shift = (old[p.parts[0].i] + p.parts[0].from - q.first[p.parts[0].i]) % 8;
      ui.setCaption(`Lane ${p.lane} writes characters ${comma(p.a)} to ${comma(Math.min(q.total, p.a + 8) - 1)}. ${parts > 1 ? `They come from ${word(parts)} strings, which takes ${word(parts)} steps.` : "They all come from the same string, so one step is enough."}${shift ? " As they begin in the middle of a word, a shift joins two words of the old text." : ""}`);
    }
    function say(f) {
      const q = plan(), most = Math.max(...lens), busy = sum(lens) / (N * most);
      if (f.view === "strings") return !f.step ? `These ${N} strings make up the new text${long > 120 ? ", with one of them much longer than the others" : ""}. We simply give every lane a string to copy.`
        : `A lane copies one character per step. The short strings are finished early, but the warp carries on until the longest one is done. On average, ${busy < 0.5 ? "only " : ""}**${percent(busy)}** of the lanes were busy.`;
      return [`Let's divide the characters of the new text rather than its strings. The scan has already told us how many there are: ${comma(q.total)}.`,
        `We cut the text into ${comma(q.pieces.length)} pieces of 8 characters. The lanes take them in turn.`,
        "A lane must first find the string to which its first character belongs. A binary search in the offsets takes only a few steps for this.",
        `From now on, a lane copies up to 8 characters in a step. The warp is done after **${plural(q.steps, "step")}** rather than ${comma(most)}. At the bottom, you can follow one of the threads.`][f.step];
    }
    const instantOf = (f, now) => now, show_ = (c) => (c === " " ? "\u00b7" : c), RX2 = (c, q) => A.x + (A.w / q.total) * c;
    // The piece that is shown at the beginning: the first one after the first round that has two strings.
    const home = (q) => { const i = q.pieces.findIndex((p, j) => j >= N / 2 && p.parts.length > 1); return i < 0 ? 0 : i; };
    const films = { strings: () => [{ view: "strings", step: 0, hold: 1.2 }, { view: "strings", step: 1, hold: 3.4 }], pieces: () => range(4, (step) => ({ view: "pieces", step, hold: step === 3 ? 4 : 1.4 })) };
    player = film(fig, films.strings(), 2200, draw, say);
    const renew = () => { over = null; const F = films[view]().map((f) => ({ ...f, fresh: true })); swap(player, F); }, ui2 = tools(ui);
    ui2.slider("Longest string", { min: 20, max: 2000, step: 10, value: long, format: comma }, (v) => { long = v; lens[LONG] = v; renew(); });
    ui2.button("New strings", () => { again(); renew(); });
    pointing(board, () => player, /^h\d+$/, (k) => { const f = player.frames[player.i]; draw(k == null ? f : { ...f, piece: +k.slice(1) }, false); });
    if (reduced.matches) player.go(1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ link-pipes */
  /* 60 million sales with five columns: a point is one MB. The columns go over the link to the memory of the GPU, and then from there
     to the cores. Both pipes have the same scale, and the clock of the picture runs 30 times slower than the real one. */
  register("link-pipes", (fig) => {
    const ROWS = 60e6, HEADER = 96 / 1024, WAY = { day: [0, 2555], product: [0, 2 ** 28 - 1], quantity: [1, 50], price: [100, 99999], discount: [0, 10] };
    const largest = Object.fromEntries(NAMES.map((n) => [n, WAY[n][1]]));
    let packed = false, column = "price", player = null, last = null, slider = null, toggle = null;
    const ui = frame(fig, { title: "The way from the host to the cores" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 442 : 430, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12.5 : 13.5;
    const need = (n) => (n === "day" ? 0.14 : bits(Math.max(0, largest[n] - WAY[n][0])) + HEADER), wide = (n) => (packed ? need(n) : 32), mega = (n) => (ROWS * wide(n)) / 8e6, all = () => sum(NAMES.map(mega));
    const link = () => all() / MEASURED.link, memory = () => all() / MEASURED.memory, DOT = 240;             // MB divided by GB in a second gives ms
    const G = small ? { host: [6, 24, 104, 170], gpu: [176, 24, 248, 170], tab: 16, mem: 188, core: 352, q: 3.3, y: 109 } : { host: [14, 34, 170, 184], gpu: [408, 34, 438, 184], tab: 30, mem: 430, core: 716, q: 3.7, y: 122 };
    const COLS = small ? 5 : 7, LINES = Math.ceil(DOT / COLS), ST = COLS * G.q + (small ? 1.2 : 2.2), TH = LINES * G.q, THICK = small ? 100 : 126, THIN = (THICK * MEASURED.link) / MEASURED.memory;
    const place = (n, j, x0) => [x0 + NAMES.indexOf(n) * ST + (j % COLS + 0.5) * G.q, G.y - TH / 2 + (Math.floor(j / COLS) + 0.5) * G.q];
    const total = NAMES.length * DOT, cloud = (board_, x0) => { const x = new Float32Array(total), y = new Float32Array(total), c = new Float32Array(total); NAMES.forEach((n, i) => range(DOT, (j) => { const [a, b] = place(n, j, x0), k = i * DOT + j; x[k] = a / W; y[k] = b / H; c[k] = i; })); return { x, y, c }; };
    const palette = NAMES.map((n) => TONE[n]), host = new Points(board, [0, 0, W, H], { palette, size: G.q * 0.82, arc: 0 }), gpu = new Points(board, [0, 0, W, H], { palette, size: G.q * 0.82, arc: 0 });
    const A = cloud(board, G.tab), B = cloud(board, G.mem), T = () => Math.max(0.5, link() / 1000 * 30);        // seconds of the film
    const ROW = small ? { x: 78, p: 8.6, y: 240, step: 27, h: 15 } : { x: 100, p: 15.2, y: 260, step: 29, h: 17 };

    function draw(f, instant) {
      const { step } = f, L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), t1 = link(), t2 = memory(), quick = instant || (last && last.step === step && !f.fresh), seconds = T();
      const parts = NAMES.map((n) => Math.max(1, Math.round((DOT * wide(n)) / 32))), count = sum(parts), size = new Float32Array(total), leave = new Float32Array(total), come = new Float32Array(total), small_ = new Float32Array(total).fill(0.32), none = new Float32Array(total);
      // The points go one column after the other. After the way, the table is still on the host, but pale.
      let before = 0;
      NAMES.forEach((n, i) => { range(DOT, (j) => { const k = i * DOT + j, on = j < parts[i]; size[k] = on ? 1 : 0; leave[k] = on ? (0.94 * (before + j)) / count : 2; come[k] = on ? leave[k] + 0.06 : 2; }); before += parts[i]; });
      if (step === 0) { host.set({ ...A, size }, { time: 0.7, instant }); gpu.set({ ...B, size: none }, { time: 0.3, instant }); board.clock(0, 0); }
      else { host.set({ ...A, size: size.map((s) => 0.42 * s), at: leave, was: { c: A.c, size } }, { instant: true }); gpu.set({ ...B, size, at: come, was: { c: B.c, size: none } }, { instant: true }); if (!quick && step === 1) { board.clock(0, 0); board.clock(1, seconds); } else board.clock(1, 0); }
      // The two boxes, and the two pipes with the same scale.
      L.push({ k: "host", t: "area", x: G.host[0], y: G.host[1], w: G.host[2], h: G.host[3], r: 12, c: "is-soft" }, { k: "gpu", t: "area", x: G.gpu[0], y: G.gpu[1], w: G.gpu[2], h: G.gpu[3], r: 12, c: "is-soft" });
      text("th", G.host[0] + 2, small ? 11 : 20, "the host", { c: "is-strong" }); text("tg", G.gpu[0] + 2, small ? 11 : 20, "the GPU", { c: "is-strong" });
      const under = G.y + TH / 2 + (small ? 14 : 18);
      text("tm1", G.tab + 2.5 * ST, under, "memory", { a: "middle", f: small ? 12 : 13 }); text("tm2", G.mem + 2.5 * ST, under, "memory", { a: "middle", f: small ? 12 : 13 });
      const x1 = G.tab + 5 * ST + 5, x2 = G.mem - 6, x3 = G.mem + 5 * ST + 4, x4 = G.core - 6;
      L.push({ k: "p1", t: "line", x: x1, y: G.y, x2, y2: G.y, c: "is-lane", w: Math.max(2.4, THIN) });
      if (step === 1 && !quick) L.push({ k: "p1f", t: "line", x: x1, y: G.y, x2, y2: G.y, c: "is-cur is-flow", w: Math.max(2.4, THIN), g: 0.1 });
      L.push({ k: "p2", t: "area", x: x3, y: G.y - THICK / 2, w: x4 - x3, h: THICK, r: 4, c: step === 2 ? "is-cur is-soft" : "is-soft" });
      const rate = (k, x, y, s, m) => text(k, x, y, nb(s), { a: "middle", c: "is-num", f: small ? 12.5 : 15, ...m });
      rate("r1", small ? (x1 + x2) / 2 : (G.host[0] + G.host[2] + G.gpu[0]) / 2, G.y - (small ? 17 : 20), `${fixed(MEASURED.link, 1)} GB/s`); if (!small) text("n1", (G.host[0] + G.host[2] + G.gpu[0]) / 2, G.y + 20, "the link, PCI Express", { a: "middle" });
      if (small) { rate("r2", (x3 + x4) / 2 - 5, G.y - 19, String(MEASURED.memory), { c: "is-num is-over" }); rate("r3", (x3 + x4) / 2 - 5, G.y - 4, "GB/s", { c: "is-num is-over" }); }
      else rate("r2", (x3 + x4) / 2, G.y, `${MEASURED.memory} GB/s`, { c: "is-num is-over" });
      // The table on its way: a few points of each column, and at the end a wave through the thick pipe.
      if (step === 1 && !quick) { let b = 0; NAMES.forEach((n, i) => { const few = Math.max(1, Math.round((26 * parts[i]) / count)); range(few, (j) => L.push({ k: `m${i}-${j}`, t: "dot", x: x2, y: G.y, r: small ? 2.6 : 3.4, c: `${COLUMN[n]} is-f`, g: 0.16, z: 0.4, start: [x1, G.y], delay: (seconds * (b + ((j + 0.5) * parts[i]) / few) * 0.94) / count, time: Math.min(0.9, 0.06 * seconds + 0.12), ease: "lin" })); b += parts[i]; }); }
      const CN = small ? 6 : 10, CM = small ? 9 : 11, cp = small ? 10.6 : 11.4;
      range(CN * CM, (i) => L.push({ k: `c${i}`, t: "cell", x: G.core + cp * (i % CN + 0.5), y: G.y + cp * (Math.floor(i / CN) - (CM - 1) / 2), w: cp - 2.6, h: cp - 2.6, r: 2, c: step === 2 ? "is-c2 is-f is-thin" : "is-c7 is-thin", o: step === 2 ? 1 : 0.55, g: step === 2 ? 0.03 : 0, delay: quick ? 0 : 0.1 + 0.018 * (i % CN) }));
      text("tc", G.core + (cp * CN) / 2, under, "cores", { a: "middle", f: small ? 12 : 13 });
      if (step === 2 && !quick) NAMES.forEach((n, i) => range(5, (j) => L.push({ k: `w${i}-${j}`, t: "cell", x: x4 - 5, y: G.y - THICK / 2 + (THICK * (i + 0.5)) / 5, w: small ? 8 : 12, h: THICK / 5 - 5, r: 2, c: `${COLUMN[n]} is-f is-thin`, g: 0.1, o: 0.9, start: [x3 + 6, G.y - THICK / 2 + (THICK * (i + 0.5)) / 5], time: 0.35, delay: 0.05 * j, ease: "lin" })));
      // The clock.
      const cy = G.host[1] + G.host[3] - (small ? 18 : 22), cx = small ? (x1 + x2) / 2 : (G.host[0] + G.host[2] + G.gpu[0]) / 2;
      text("clock", cx, small ? G.y + 24 : cy, step === 0 ? ms(0) : ms(t1), { a: "middle", c: "is-num is-cur is-strong", f: small ? 16 : 25, ...(step === 1 && !quick ? { from: 0, time: seconds, ease: "lin" } : {}) });
      if (step === 2) text("clock2", (x3 + x4) / 2 - (small ? 5 : 0), G.y + (small ? 20 : 30), ms(t2), { a: "middle", c: "is-num is-ok is-strong is-over", f: small ? 12 : 25, ...(quick ? {} : { from: 0, time: Math.max(0.15, (t2 / 1000) * 30), ease: "lin" }) });
      // One row of the table: 32 places for each column.
      NAMES.forEach((n, i) => {
        const y = ROW.y + ROW.step * i, w = wide(n), on = n === column, full = packed ? Math.max(1, Math.round(need(n))) : 32;
        text(`n${n}`, ROW.x - 10, y, n, { a: "end", c: `${on ? "is-strong " : ""}${COLUMN[n]}`, f: small ? 12 : 13.5 });
        range(32, (b) => L.push({ k: `b${n}${b}`, t: "cell", x: ROW.x + ROW.p * (b + 0.5), y, w: ROW.p - (small ? 1.4 : 2.4), h: ROW.h, r: 2.5, c: b < full && !(n === "day" && packed) ? `${COLUMN[n]} is-f is-thin` : n === "day" && packed && b === 0 ? COLUMN[n] : "is-slot", g: 0, z: b < full ? 0.25 : 0, o: b < full ? 1 : 0.7 }));
        text(`v${n}`, ROW.x + 32 * ROW.p + 10, y, nb(`${fixed(w, packed ? 2 : 0)}${small ? "" : " bits"}`), { c: "is-num", f: small ? 12.5 : 14 });
        if (!small) text(`m${n}`, W - 14, y, nb(`${comma(mega(n))} MB`), { a: "end", c: "is-num", f: 14 });
        L.push({ k: `h${n}`, t: "area", x: 2, y: y - ROW.step / 2, w: W - 4, h: ROW.step, r: 5, c: `${on ? "is-soft" : "is-soft"} is-pick`, o: on ? 0.35 : 0.01, say: `${n}, ${fixed(w, 2)} bits for a row` });
      });
      L.push({ k: "sum", t: "line", x: ROW.x + 32 * ROW.p + 6, y: ROW.y + ROW.step * 4 + 15, x2: W - 10, y2: ROW.y + ROW.step * 4 + 15, c: "is-axis" });
      text("sb", ROW.x + 32 * ROW.p + 10, ROW.y + ROW.step * 4 + 29, nb(`${fixed(sum(NAMES.map(wide)), packed ? 1 : 0)}${small ? "" : " bits"}`), { c: "is-num is-strong", f: small ? 13 : 15 });
      if (!small) text("sm", W - 14, ROW.y + ROW.step * 4 + 29, nb(`${comma(all())} MB`), { a: "end", c: "is-num is-strong", f: 15 });
      board.draw(L, instant);
      last = f;
      show([["all columns", nb(`${comma(all())} MB`)], ["over the link", ms(t1), t1 > 100 ? "is-bad" : ""], ["from the memory", ms(t2)], ["the whole query", nb(`${fixed(MEASURED.query, 2)} ms`), "is-ok"]]);
      ui.setCaption(f.note || say(f));
      if (slider) { slider.el.hidden = !packed; slider.el.firstChild.textContent = `Largest ${column}`; slider.input.setAttribute("aria-label", `Largest ${column}`); toggle.set(packed); }
    }
    const ms = (x) => nb(`${fixed(x, x < 10 ? 1 : 0)} ms`);
    // A step can belong to the other form of the table than the one that is shown.
    function say(f) {
      if (f.note) return f.note;
      const was = packed;
      packed = f.packed ?? packed;
      const t1 = ms(link()), t2 = ms(memory()), s = (packed ? [`Once the columns are packed, a row takes up only ${fixed(sum(NAMES.map(wide)), 1)} bits rather than 160. This shrinks the whole table to ${comma(all())} MB.`,
        `Through the same link, the packed columns need only **${t1}**. (The picture is again 30 times slower.)`,
        `From the memory of the GPU, it takes only another **${t2}** to reach the cores. The link remains by far the slowest part of the way.`]
        : ["Our table has 60 million rows with five columns of 32 bits. A point stands for one MB, and the two pipes are drawn to the same scale.",
          `Before the cores can do anything, all columns must cross the link. This takes **${t1}**. (The picture is 30 times slower.)`,
          `The memory of the GPU is ${Math.round(MEASURED.memory / MEASURED.link)} times as fast as the link, so the rest of the way takes only **${t2}**. Most of the 160 bits of a row aren't even needed.`])[f.step];
      packed = was;
      return s;
    }
    const film_ = () => range(3, (step) => ({ step, packed, hold: step === 1 ? (T() * 1000 + 1500) / 1000 : step === 2 ? 4.5 : 3 }));
    // Both forms of the table, one after the other.
    const tour = () => { packed = false; const a = film_(); packed = true; const b = film_(); packed = false; return [...a, ...b]; };
    player = film(fig, tour(), 1000, (f, instant) => { if (f.packed != null) packed = f.packed; draw(f, instant); }, say);
    const ui2 = tools(ui), text = (n) => { const w = need(n); return n === "day" ? "Since the sales are sorted by day, a block almost always contains only a single day. Its width is then 0, leaving nothing but the header." : `With values from ${comma(WAY[n][0])} to ${comma(largest[n])}, the column \`${n}\` takes up ${nb(`${bits(Math.max(0, largest[n] - WAY[n][0]))} bits`)} per row, plus ${nb("0.09 bits")} for the headers. The whole table now amounts to ${nb(`${comma(all())} MB`)}.`; };
    const told = (note) => { packed = true; const F = film_(); F[2].note = note; swap(player, F); };       // the last step with a sentence about one column
    toggle = ui2.toggle("Columns", [[false, "32 bits"], [true, "packed"]], false, (v) => { packed = v; change(player, film_()); });
    const pos = (v) => Math.log2(Math.max(1, v)), at = (v) => (Math.abs(v - pos(largest[column])) < 0.06 ? largest[column] : clamp(Math.round(2 ** v), WAY[column][0], 2 ** 31 - 1));
    slider = ui2.slider("Largest value", { min: 0, max: 31, step: 0.1, value: pos(largest.price), format: (v) => comma(at(v)) }, (v) => { largest[column] = at(v); told(text(column)); });
    slider.el.hidden = true;
    board.pick((k) => { const n = k.slice(1); if (!COLUMN[n]) return; column = n; packed = true; slider.set(pos(largest[n])); told(text(n)); });
    if (reduced.matches) player.go(2, true); else player.playWhenVisible();
  });

  /* ---------------------------------------------------------- lane-streams */
  /* A packed block with 1,024 rows, and 8 of the 32 lanes. In the first view, each lane has words of its own, and it takes one number
     after the other out of a register with 64 bits. In the second view, the numbers follow each other as in week 37, so a number is at
     the bit row · width, and a lane needs one or two words for each of its numbers. The third view has the sums of the differences. */
  register("lane-streams", (fig) => {
    const LANES = 32;
    let view = "streams", b = 17, player = null, last = null, slider = null;
    const ui = frame(fig, { title: "Unpacking with 32 lanes", tabs: [["streams", "A stream per lane"], ["rows", "One after the other"], ["sums", "Differences"]], tab: view, onTab: (v) => { view = v; slider.el.hidden = v === "sums"; if (v !== "sums") clear(); change(player, films[v]()); } });
    const small = narrow(fig), SEEN = small ? 4 : 8, W = small ? 430 : 860, H = small ? 424 : 416, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12.5 : 13.5;
    const GX = small ? 62 : 86, LP = (W - GX - 4) / SEEN, BIT = (LP - 8) / 64, X0 = (l) => GX + l * LP, TOP = 28, REG = 82, GRID = 128, ROOM = H - GRID - 14, tone = (i) => ramp(i / 31);
    const line = () => Math.min(small ? 13 : 14.5, ROOM / Math.max(1, b));
    // The pieces of number i in the words of its lane: [word, first bit in the word, bits].
    const piecesOf = (first, w) => { const out = []; for (let at = first; at < first + w; ) { const j = Math.floor(at / 32), n = Math.min(32 * (j + 1), first + w) - at; out.push([j, at % 32, n]); at += n; } return out; };
    // How many loads a lane has done when it has taken k numbers from its stream, and how many bits are left in its register.
    const loadsFor = (k) => Math.ceil((k * b) / 32);

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "end", f: F, ...m }), now = !instant && !(last && last.view === f.view && last.i === f.i && last.part === f.part);
      ({ streams, rows, sums })[f.view](f, L, text, now, instant);
      board.draw(L, instant);
      last = f;
    }
    function streams(f, L, text, now) {
      const LH = line(), taken = f.i, loaded = f.part === "load" ? loadsFor(f.i + 1) : loadsFor(f.i), had = 32 * loaded - taken * b, fast = f.fast, time = fast ? 0.2 : 0.55;
      text("lr", GX - 10, TOP, small ? "rows" : "rows", { c: "is-strong" }); text("lg", GX - 10, REG, small ? "register" : "register", { c: "is-strong" }); text("lw", GX - 10, GRID + 7, "words", { c: "is-strong" });
      // The line of the last load goes through all lanes.
      if (loaded && b) L.push({ k: "line", t: "area", x: GX - 4, y: GRID + LH * (loaded - 1) - 1, w: SEEN * LP + 4, h: LH + 1, r: 3, c: "is-cur", o: f.done ? 0 : 0.9, g: 0 });
      range(SEEN, (l) => {
        const x = X0(l), wx = x + 16 * BIT;
        // The words of this lane. What is already in the register or behind it is pale.
        range(32, (i) => piecesOf(i * b, b).forEach(([j, at, n], q) => L.push({ k: `w${l}-${i}-${q}`, t: "cell", x: wx + BIT * (at + n / 2), y: GRID + LH * (j + 0.5), w: Math.max(0.7, BIT * n - (b > 2 ? 1 : 0.3)), h: LH - (LH > 9 ? 3 : 1.6), r: 1.6, tone: tone(i), c: "is-f is-thin", g: 0, z: 0.2, o: j < loaded ? 0.22 : 1 })));
        L.push({ k: `r${l}`, t: "area", x: x - 2, y: REG - 13, w: 64 * BIT + 4, h: 26, r: 5, c: "is-soft" }, { k: `rl${l}`, t: "line", x: x + 32 * BIT, y: REG - 13, x2: x + 32 * BIT, y2: REG + 13, c: "is-hair is-grid" });
        // The bits in the register: the rest of the old words, and the new word behind it.
        if (had > 0) {
          const end = Math.min(32, Math.ceil((32 * loaded) / b));
          if (b < 4) L.push({ k: `g${l}`, t: "cell", x: x + BIT * (had / 2), y: REG, w: BIT * had, h: 20, r: 2, tone: tone(Math.min(31, taken)), c: "is-f is-thin", g: 0, z: 0.4 });
          else for (let i = taken; i < end; i++) piecesOf(i * b, b).forEach(([j, at, n], q) => {
            if (j >= loaded) return;
            const place = 32 * j + at - taken * b, fresh = f.part === "load" && j === loaded - 1;
            L.push({ k: `g${l}-${i}-${q}`, t: "cell", x: x + BIT * (place + n / 2), y: REG, w: Math.max(0.8, BIT * n - 1), h: 20, r: 2, tone: tone(i), c: "is-f is-thin", g: 0, z: 0.45, ...(fresh ? { start: [wx + BIT * (at + n / 2), GRID + LH * (j + 0.5), BIT * n - 1, LH - 2], time, ease: "io", delay: now && !fast ? 0.02 * l : 0 } : fast ? { time } : {}) });
          });
        }
        // The last number that this lane has taken.
        L.push({ k: `s${l}`, t: "cell", x: x + 32 * BIT, y: TOP, w: 64 * BIT - (small ? 10 : 16), h: 26, r: 6, c: "is-slot", g: 0 });
        if (taken) L.push({ k: `o${l}-${fast ? "f" : taken}`, t: "cell", x: x + 32 * BIT, y: TOP, w: 64 * BIT - (small ? 10 : 16), h: 26, r: 6, s: `row ${LANES * (taken - 1) + l}`, f: small ? 12 : 13, tone: tone(taken - 1), c: "is-f", g: 0, z: 0.5, ...(fast || f.part === "load" ? {} : { start: [x + (BIT * b) / 2, REG, Math.max(2, BIT * b), 20], time, ease: "io", delay: now ? 0.02 * l : 0 }) });
      });
      if (!b) text("none", W / 2 + GX / 2, GRID + 60, "there are no words", { a: "middle", f: 16, c: "is-strong" });
      show([["numbers per lane", `${taken} of 32`], ["loads per lane", loaded, "is-ok"], ["bits in the register", nb(`${had}`)]]);
      ui.setCaption(say(f));
    }
    function rows(f, L, text, now) {
      // Eight words in a line, and the first lines of the block. Number r begins at the bit r · b.
      const LH = Math.min(small ? 24 : 26, ROOM / Math.max(1, Math.min(b, small ? 9 : 10))), LINES = Math.min(b, Math.floor(ROOM / LH + 0.01)), PX = (LP - 5) / 32, bitsSeen = LINES * SEEN * 32, seen = Math.min(1024, Math.floor(bitsSeen / Math.max(1, b))), step = f.i, on = step >= 0 && !f.done ? range(SEEN, (l) => LANES * step + l) : [];
      const xy = (j, at, n) => [X0(j % SEEN) + PX * (at + n / 2), GRID + LH * (Math.floor(j / SEEN) + 0.5)], need = (l) => (b ? piecesOf(l * b, b).length : 0);
      text("lr", GX - 10, TOP, "rows", { c: "is-strong" }); text("lg", GX - 10, REG - 8, "loads", { c: "is-strong" }); text("lw", GX - 10, GRID + LH / 2, "words", { c: "is-strong" });
      range(b ? LINES * SEEN : 0, (j) => L.push({ k: `f${j}`, t: "area", x: X0(j % SEEN) - 1, y: GRID + LH * Math.floor(j / SEEN) + 2, w: 32 * PX + 2, h: LH - 4, r: 3, c: "is-soft" }));
      if (b) range(Math.min(seen, 420), (r) => { const lane = r % LANES, me = on.includes(r); piecesOf(r * b, b).forEach(([j, at, n], q) => { const [x, y] = xy(j, at, n); L.push({ k: `n${r}-${q}`, t: "cell", x, y, w: Math.max(0.7, PX * n - (b > 2 ? 1.2 : 0.3)), h: LH - 8, r: 2, tone: tone(Math.floor(r / LANES)), c: "is-f is-thin", g: me ? 0.05 : 0, z: me ? 0.5 : 0.1, o: me ? 1 : lane < SEEN ? 0.4 : 0.16 }); }); });
      range(SEEN, (l) => {
        const x = X0(l) + 16 * PX, r = LANES * Math.max(0, step) + l, n = need(l);
        L.push({ k: `s${l}`, t: "cell", x, y: TOP, w: 64 * BIT - (small ? 10 : 16), h: 26, r: 6, s: step >= 0 ? `row ${f.done ? LANES * 31 + l : r}` : "", f: small ? 12 : 13, ...(step >= 0 && b ? { tone: tone(f.done ? 31 : step), c: "is-f" } : { c: "is-slot" }), g: 0, z: 0.4 });
        const done = f.done ? 32 * n : step >= 0 ? n * (step + 1) : 0;
        text(`c${l}`, x, REG - 8, String(done), { a: "middle", f: small ? 15 : 17, c: `is-num ${n > 1 ? "is-bad" : ""}` });
        if (on.length && b) piecesOf(r * b, b).forEach(([j, at, m], q) => { if (Math.floor(j / SEEN) >= LINES) return; const [px, py] = xy(j, at, m); L.push({ k: `a${l}-${q}`, t: "line", x: px, y: py - LH / 2 + 2, x2: x, y2: REG + 4, c: n > 1 ? "is-bad" : "is-cur", w: 1.6, g: 0, o: 0.85 }); });
      });
      const all = range(LANES, need), few = Math.min(...all), most = Math.max(...all);
      show([["loads per lane", b ? (few === most ? comma(32 * few) : `${32 * few} or ${32 * most}`) : 0, "is-bad"], ["with a stream per lane", b, "is-ok"]]);
      ui.setCaption(say(f));
    }

    // A sorted column with 1,024 rows, and the moment when each sum is ready: with 32 chains, and with a single one.
    const r0 = rng(4705), column = scan(range(1023, () => (r0() < 0.16 ? Math.floor(r0() * 60) : Math.floor(r0() * 6)))), MAX = column[1023], PH = small ? 150 : 336, PW = small ? 414 : 404, PA = small ? [8, 34] : [6, 46], PB = small ? [8, 236] : [450, 46];
    const cloud = (box) => new Points(board, box, { palette: [mix("var(--vz-c7)", 45), ...range(32, (l) => tone(l))], size: small ? 3 : 3.6, arc: 0 });
    let two = null;
    function clear() { if (two) two.forEach((q) => q.clear()); two = null; }
    function sums(f, L, text, now, instant) {
      if (!two) {
        two = [cloud([PA[0], PA[1], PW, PH]), cloud([PB[0], PB[1], PW, PH])];
        const x = Float32Array.from(range(1024, (i) => (i + 0.5) / 1024)), y = Float32Array.from(range(1024, (i) => 1 - (0.04 + (0.92 * column[i]) / MAX))), c = Float32Array.from(range(1024, (i) => 1 + (i % LANES))), was = { c: new Float32Array(1024), size: new Float32Array(1024).fill(0.45) };
        two[0].set({ x, y, c, at: Float32Array.from(range(1024, (i) => Math.floor(i / LANES) + 1)), was }, { instant: true });
        two[1].set({ x, y, c, at: Float32Array.from(range(1024, (i) => i + 1)), was }, { instant: true });
        board.clock(0, 0);
      }
      board.clock(f.to, now ? f.time : 0);
      const PX = (i, [x]) => x + (PW * (i + 0.5)) / 1024, PY = (i, [, y]) => y + PH * (1 - (0.04 + (0.92 * column[i]) / MAX)), ME = 11;
      [[PA, "32 short chains: the row 32 places before"], [PB, "one long chain: the row just before"]].forEach(([[x, y], s], i) => { L.push({ k: `p${i}`, t: "area", x, y, w: PW, h: PH, r: 8, c: "is-soft" }); text(`t${i}`, x + 2, y - 14, s, { a: "start", c: "is-strong", f: small ? 12.5 : 14 }); });
      if (f.to >= 32) { const own = range(32, (i) => LANES * i + ME); own.slice(1).forEach((i, j) => { const x = PX(own[j], PA), y = PY(own[j], PA), x2 = PX(i, PA), y2 = PY(i, PA); L.push({ k: `own${j}`, t: "line", x, y: y - 4, x2, y2: y2 - 4, q: [(x + x2) / 2 - 3, Math.min(y, y2) - (small ? 14 : 24)], c: "is-cur", w: 1.8, g: 0.04, start: [x, y - 4], time: 0.3, delay: now && f.to === 32 ? f.time + 0.03 * j : 0 }); }); text("lo", PX(own[15], PA) - (small ? 14 : 20), PY(own[15], PA) - (small ? 20 : 36), `the sums of lane ${ME}`, { c: "is-cur is-over", f: small ? 12 : 13.5 }); }
      const steps = Math.min(f.to, 1024);
      [[PA, Math.min(steps, 32), 32], [PB, steps, 1024]].forEach(([[x, y], s, all], i) => text(`n${i}`, x + PW - 12, y + PH - (small ? 16 : 22), `${comma(s)} of ${comma(all)} steps`, { c: `is-num is-strong is-over ${s === all ? "is-ok" : ""}`, f: small ? 13 : 16, ...(now && f.to ? { from: Math.min(f.was, all), time: f.time, ease: "lin" } : {}) }));
      show([["additions one after the other", `32 or ${comma(1024)}`]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.view === "sums") return ["This column of 1,024 rows is sorted, and its block stores nothing but differences. Every value is therefore a sum that we first need to compute. A colour stands for a lane.",
        `${small ? "At the top" : "On the left"}, the difference is to the row 32 places before, which belongs to the same lane. Every step therefore completes a row in **all lanes at once**, while the other side gains a single row.`,
        "With the difference to the row just before, every sum must wait for the previous one. This leaves us with a single long chain of **1,024 steps**."][f.i];
      if (f.view === "rows") {
        if (!b) return "With a width of 0, there are no words in this order either.";
        const loads = range(LANES, (l) => piecesOf(l * b, b).length), few = Math.min(...loads), most = Math.max(...loads);
        if (f.done) return `Over all 32 steps, a lane needs ${few === most ? plural(32 * few, "load") : `${32 * few} or ${32 * most} loads`}. ${32 * most === b ? "With 32 bits per number, a stream of its own would need just as many." : `With a stream of its own, **${b}** would be enough.`}${b > 16 ? "" : " On top of that, several lanes load the same word."}`;
        return f.i < 0 ? `This is the order that we know from week 37, with row 1 directly behind row 0. Number r therefore begins at bit ${b} · r.`
          : !f.i ? `Every lane goes to its own number. ${loads.slice(0, SEEN).some((n) => n > 1) ? "Some of these numbers (red) stretch across two words and therefore take two loads." : "With this width, none of these numbers stretches across two words."}`
          : "The next number of a lane is 32 rows further on. Whatever else was in the word that it has just loaded is of no use to this lane.";
      }
      if (!b) return "With a width of 0, all rows of the block have the same value. It's already in the header, so there's nothing to load.";
      const left = 32 * loadsFor(f.i) - f.i * b;
      if (f.done) return `All lanes have their 32 numbers after **${plural(b, "load")}**. Since the width is the same everywhere, they always need a new word in the same step, which makes it a single load of 128 bytes.`;
      if (f.fast) return "The same two steps repeat from here on. Whenever the registers don't hold enough bits for another number, **all lanes** load their next word together.";
      if (f.part === "load") return !f.i ? "All lanes start by loading their first word. Since these 32 words lie next to each other in memory, this is **a single load** for the warp."
        : left ? `Only ${plural(left, "bit")} ${left === 1 ? "is" : "are"} left now, but a number takes up ${b}. All lanes therefore load their next word and put it behind the rest.` : "The registers are empty, so all lanes load their next word.";
      return !f.i ? `Lane l has a stream of its own with rows l, l + 32, l + 64 and so on. A number takes up ${plural(b, "bit")} here and has one colour. You can see ${word(SEEN)} of the 32 lanes.`
        : b === 32 ? "With 32 bits per number, the whole register is the number that we want." : `The lowest ${b === 1 ? "bit" : `${b} bits`} of the register ${b === 1 ? "is" : "are"} the number that we want. A shift moves the remaining bits down.`;
    }
    const films = {
      streams: () => (!b ? [{ view: "streams", i: 32, hold: 2 }] : [{ view: "streams", i: 0, hold: 3.4 }, ...range(32).flatMap((i) => { const load = 32 * loadsFor(i) - i * b < b; return i < 3 ? [load && { view: "streams", i, part: "load", hold: 3 }, { view: "streams", i: i + 1, hold: 2.4 }] : [load && { view: "streams", i, part: "load", fast: true, hold: 0.42 }, { view: "streams", i: i + 1, fast: true, hold: i === 3 ? 0.42 : 0.42 }]; }), { view: "streams", i: 32, done: true, hold: 5 }].filter(Boolean)),
      rows: () => (!b ? [{ view: "rows", i: -1, hold: 2 }] : [{ view: "rows", i: -1, hold: 3.4 }, { view: "rows", i: 0, hold: 4 }, { view: "rows", i: 1, hold: 3.4 }, ...range(Math.max(0, Math.min(8, Math.floor((8 * SEEN * 32) / b / 32)) - 2), (i) => ({ view: "rows", i: i + 2, hold: 0.8 })), { view: "rows", i: 0, done: true, hold: 5 }]),
      sums: () => [{ view: "sums", i: 0, to: 0, time: 0, hold: 3 }, { view: "sums", i: 1, to: 32, was: 0, time: 4.5, hold: 7.6 }, { view: "sums", i: 2, to: 1024, was: 32, time: 3.4, hold: 6 }],
    };
    player = film(fig, films.streams(), 900, draw, say);
    slider = tools(ui).slider("Bits per number", { min: 0, max: 32, value: b }, (v) => { b = v; swap(player, films[view]()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------- lane-conflicts */
  /* 32 lanes add their values to the sums of their groups. With compare-and-swap, one lane for each sum gets through in a round. (Which
     one isn't known in advance. Here it's the first one that is still waiting.) With two halves, the shared memory does all additions. */
  register("lane-conflicts", (fig) => {
    const N = 32, HALF = 65536;
    let view = "cas", groups = 25, seed = 5, me = null, over = null, lanes = [], player = null, last = null;
    const ui = frame(fig, { title: "Lanes that need the same sum", tabs: [["cas", "64 bits"], ["halves", "Two halves of 32 bits"]], tab: view, onTab: (v) => { view = v; over = null; change(player, films[v]()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 402 : 396, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12.5 : 13.5;
    const PER = small ? 16 : 32, G = small ? { x: 8, p: 25.9, w: 23, h: 21, y: 34, f: 11 } : { x: 74, p: 24.4, w: 22, h: 24, y: 40, f: 11.5 };
    const X = (l) => G.x + G.p * ((l % PER) + 0.5), seen = () => lanes.slice(0, PER);        // on the phone, only the first 16 lanes, and the sums are for these
    function again() {
      const r = rng(seed);
      lanes = range(N, () => { const u = r(), v = Math.floor(r() * 99) + 1; return { g: Math.min(groups - 1, Math.floor(u * u * groups)), v: r() < 0.3 ? -v : v }; });
      me = Math.max(0, seen().findIndex((q) => q.v < 0));
    }
    again();
    const upper = (v) => Math.floor(v / HALF), lower = (v) => v - HALF * upper(v), nice = (v) => num(comma(v));
    function table() {
      const own = seen(), keys = [...new Set(own.map((q) => q.g))].sort((a, b) => a - b), turn = own.map((q, l) => lanes.slice(0, l).filter((o) => o.g === q.g).length + 1);
      return { keys, turn, rounds: Math.max(...turn), tone: (g) => ramp(keys.length > 1 ? keys.indexOf(g) / (keys.length - 1) : 0.1), sums: keys.map((g) => { const q = own.filter((o) => o.g === g); return { v: sum(q.map((o) => o.v)), u: sum(q.map((o) => upper(o.v))), l: sum(q.map((o) => lower(o.v))) }; }) };
    }
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "end", f: F, ...m }), t = table(), now = !instant && !(last && last.view === f.view && last.r === f.r), SX = small ? 8 : 4, SW = small ? 414 : 852, sp = Math.min(small ? 100 : 130, SW / t.keys.length), SY = small ? 352 : 350, sx = (g) => SX + SW / 2 + sp * (t.keys.indexOf(g) - (t.keys.length - 1) / 2);
      // The lanes with their values. A lane has the colour of its group.
      if (!small) { text("lv", G.x - 10, G.y, "value", { c: "is-strong" }); text("ll", G.x - 10, G.y - 25, "lane", {}); }
      seen().forEach((q, l) => {
        const y = G.y, gone = f.view === "cas" && f.r >= t.turn[l];
        if (!small || l % 3 === 0) text(`n${l}`, X(l), G.y - (small ? 20 : 25), String(l), { a: "middle", c: "is-tick", f: small ? 11 : 11.5 });
        L.push({ k: `v${l}`, t: "cell", x: X(l), y, w: G.w, h: G.h, r: 5, s: num(q.v), f: !small && num(q.v).length > 2 ? 10.5 : G.f, tone: t.tone(q.g), c: "is-f", g: 0, z: 0.4, o: (gone && !f.done ? 0.35 : 1) * (over == null || lanes[over].g === q.g ? 1 : 0.3) });
      });
      (f.view === "cas" ? cas : halves)(f, L, text, t, { now, sx, sp, SY, instant });
      range(small ? PER : N, (l) => L.push({ k: `h${l}`, t: "area", x: X(l) - G.p / 2, y: G.y - 34, w: G.p, h: (small ? 250 : 262), r: 3, c: "is-soft is-pick", o: 0.01, say: `lane ${l}: value ${lanes[l].v}, group ${lanes[l].g}` }));
      board.draw(L, instant);
      last = f;
    }
    function cas(f, L, text, t, { now, sx, sp, SY }) {
      const all = Math.max(...t.turn.slice(0, seen().length)), top = G.y + 26, ROOM = SY - 62 - top, rh = Math.min(small ? 24 : 26, ROOM / all), r = Math.min(f.r, all);
      text("lr", small ? X(0) - G.p / 2 : G.x - 10, small ? top + ROOM + 12 : top + rh / 2, small ? "" : "round 1", { a: small ? "start" : "end" });
      if (!small && all > 1 && rh > 9) range(all - 1, (i) => { if (rh > 14 || (i + 2) % 4 === 0 || i === all - 2) text(`r${i}`, G.x - 10, top + rh * (i + 1.5), String(i + 2), { c: "is-tick", f: 11.5 }); });
      // One line for each round: green for the lane that gets through, red for the ones that try again.
      seen().forEach((q, l) => range(Math.min(t.turn[l], all), (i) => {
        const ok = i + 1 === t.turn[l], done = i < r, y = top + rh * (i + 0.5), pale = over == null || lanes[over].g === q.g ? 1 : 0.25;
        L.push({ k: `a${l}-${i}`, t: "cell", x: X(l), y, w: G.w, h: Math.max(2.4, rh - (rh > 9 ? 4 : 1.2)), r: rh > 9 ? 4 : 1, c: done ? `${ok ? "is-ok" : "is-bad"} is-f is-thin` : "is-slot", g: done && ok && i === r - 1 && !f.done ? 0.1 : 0, z: done ? 0.3 : 0, o: (done ? 1 : 0.6) * pale });
      }));
      // Each one leaves its column only below the last round, so it doesn't cross the cells of other lanes.
      const under = top + rh * all, bend = Math.max(under + 8, SY - 60);
      if (f.done) seen().forEach((q, l) => L.push({ k: `d${l}`, t: "path", d: `M${X(l)} ${top + rh * t.turn[l]}V${under}Q${X(l)} ${bend} ${sx(q.g)} ${SY - 19}`, tone: t.tone(q.g), c: "is-c1", head: 6, g: 0, o: over == null ? 0.6 : lanes[over].g === q.g ? 1 : 0.12 }));
      // The sums. In each round, one value arrives at each of them.
      const wins = f.r ? lanes.map((q, l) => [q, l]).filter(([, l]) => t.turn[l] === f.r && l < seen().length) : [];
      if (!f.done) wins.forEach(([q, l]) => L.push({ k: `w${l}`, t: "line", x: X(l), y: top + rh * f.r, x2: sx(q.g), y2: SY - 19, q: [X(l), SY - 60], c: "is-ok", w: 2, head: 7, g: 0.05, start: [X(l), top + rh * f.r], time: 0.35 }));
      t.keys.forEach((g, i) => {
        const have = sum(seen().filter((q, l) => q.g === g && t.turn[l] <= f.r).map((q) => q.v)), w = sp - (sp > 30 ? 8 : 4);
        L.push({ k: `s${g}`, t: "cell", x: sx(g), y: SY, w, h: 30, r: 6, s: w > 20 ? num(have) : "", f: w > 36 ? (small ? 12.5 : 14) : w > 26 ? 11.5 : 10.5, tone: t.tone(g), c: "is-c1 is-mono is-thick", g: 0, z: 0.3, o: over == null || lanes[over].g === g ? 1 : 0.3 });
      });
      text("ls", small ? 8 : G.x, SY + 28, `the sums of ${plural(t.keys.length, "group")} in shared memory`, { a: "start", f: small ? 12 : 13 });
      const lost = sum(seen().map((q, l) => Math.min(f.r, t.turn[l] - 1)));
      show([["rounds", f.r ? `${r}` : "?"], ["attempts that failed", lost, lost ? "is-bad" : ""]]);
      ui.setCaption(over != null ? tell(over, t) : say(f));
    }
    function halves(f, L, text, t, { now, sx, sp, SY }) {
      const y1 = G.y + (small ? 44 : 50), y2 = y1 + (small ? 26 : 30), S1 = SY - 32, S2 = SY, chosen = over ?? Math.min(me < 0 ? 0 : me, seen().length - 1), q = lanes[chosen], shade = (g, u) => (u ? mix(t.tone(g), 55) : t.tone(g)), w = sp - (sp > 30 ? 8 : 4), fy = small ? y2 + 42 : y2 + 46, low = t.keys.map((g) => comma(f.r >= 2 ? sum(seen().filter((p) => p.g === g).map((p) => lower(p.v))) : 0)), room = (n, size) => 0.61 * size * n + 4 <= w, longest = Math.max(...low.map((s) => s.length)), lf = small ? 11 : 13, [bare, lowf] = room(longest, lf) ? [false, lf] : room(longest, 10.5) ? [false, 10.5] : room(Math.max(...low.map((s) => s.replace(/\D/g, "").length)), 10.5) ? [true, 10.5] : [true, 0];
      if (!small) { text("lu", G.x - 10, y1, "upper", { c: "is-strong" }); text("lw", G.x - 10, y2, "lower", { c: "is-strong" }); }
      seen().forEach((p, l) => {
        const pale = over == null || lanes[over].g === p.g ? 1 : 0.3;
        if (f.r < 1) return;
        L.push({ k: `u${l}`, t: "cell", x: X(l), y: y1, w: G.w, h: G.h - 2, r: 4, s: num(upper(p.v)), f: G.f, tone: shade(p.g, true), c: "is-f", g: 0, z: 0.35, o: pale * (f.r >= 2 ? 0.6 : 1), start: [X(l), G.y], time: 0.5, ease: "io", delay: now ? 0.008 * l : 0 });
        L.push({ k: `l${l}`, t: "cell", x: X(l), y: y2, w: G.w, h: G.h - 2, r: 4, tone: shade(p.g), c: "is-f", g: 0, z: 0.35, o: pale * (f.r >= 2 ? 0.6 : 1), start: [X(l), G.y], time: 0.5, ease: "io", delay: now ? 0.008 * l : 0 });
      });
      if (f.r >= 1) {
        L.push({ k: "me", t: "area", x: X(chosen) - G.p / 2, y: G.y - G.h / 2 - 3, w: G.p, h: y2 - G.y + G.h + 5, r: 6, c: "is-line is-cur" });
        if (f.r === 1) text("fo", small ? W / 2 : clamp(X(chosen), 210, W - 200), fy, nb(`${nice(q.v)} = ${num(upper(q.v))} · 65,536 + ${comma(lower(q.v))}`), { a: "middle", c: "is-num is-over is-strong", f: small ? 14 : 17 });
      }
      if (f.r >= 2) seen().forEach((p, l) => L.push({ k: `z${l}`, t: "line", x: X(l), y: y2 + G.h / 2 + 1, x2: sx(p.g), y2: S1 - 16, q: [X(l), S1 - 70], tone: t.tone(p.g), c: "is-c1", w: 1.5, head: 6, g: 0, o: f.r === 3 || over != null ? (p.g === q.g ? 1 : 0.14) : 0.6, start: [X(l), y2 + G.h / 2 + 1], time: 0.6 }));
      if (f.r === 2 && now) seen().forEach((p, l) => { for (const [k, y, to] of [["a", y1, S1], ["b", y2, S2]]) L.push({ k: `f${k}${l}`, t: "dot", x: sx(p.g), y: to, r: small ? 4 : 5, tone: shade(p.g, k === "a"), c: "is-f", g: 0.06, z: 0.5, start: [X(l), y], time: 0.75, ease: "io" }); });
      t.keys.forEach((g, i) => {
        const pale = over == null || lanes[over].g === g ? 1 : 0.3, own = seen().filter((p) => p.g === g), u = sum(own.map((p) => upper(p.v))), have = f.r >= 2;
        L.push({ k: `su${g}`, t: "cell", x: sx(g), y: S1, w, h: 26, r: 6, s: w > 24 ? (have ? num(u) : "0") : "", f: small ? 11.5 : 13, tone: shade(g, true), c: "is-c1 is-mono is-thick", g: 0, z: 0.3, o: pale }, { k: `sl${g}`, t: "cell", x: sx(g), y: S2, w, h: 26, r: 6, s: lowf ? (bare ? low[i].replace(/\D/g, "") : low[i]) : "", f: lowf || 11, tone: shade(g), c: "is-c1 is-mono is-thick", g: 0, z: 0.3, o: pale });
      });
      const mine = seen().filter((p) => p.g === q.g), u = sum(mine.map((p) => upper(p.v))), l = sum(mine.map((p) => lower(p.v)));
      text("ls", small ? 8 : G.x, SY + 28, f.r >= 3 ? nb(`the sum of this group: 65,536 · ${u < 0 ? `(${num(u)})` : u} + ${comma(l)} = ${nice(HALF * u + l)}`) : "two sums of 32 bits per group", { a: "start", f: small ? (f.r >= 3 ? 12 : 12) : f.r >= 3 ? 15 : 13, c: f.r >= 3 ? "is-num is-ok" : "" });
      show([["additions per lane", 2, "is-ok"], ["attempts that failed", 0], ["rows that are always safe", comma(HALF)]]);
      ui.setCaption(over != null && f.r < 3 ? tell(over, t) : say(f, chosen));
    }
    function say(f, l = Math.min(me, PER - 1)) {
      const { turn } = table(), all = Math.max(...turn.slice(0, PER));
      if (f.view === "halves") {
        const v = lanes[l].v, own = sum(seen().filter((p) => p.g === lanes[l].g).map((p) => p.v));
        return ["These are the same lanes with the same values. This time we avoid sums of 64 bits altogether.",
          `A lane splits its value into an upper and a lower half. In lane ${l}, for example, ${nice(v)} turns into ${num(upper(v))} and ${comma(lower(v))}.`,
          "Shared memory can add numbers of 32 bits by itself, with one instruction per half. All lanes add their halves at once, and none of them needs to try again.",
          `At the end, the block joins the two sums of a group again: for the group of lane ${l}, we get **${nice(own)}**. A lower half is at most 65,535, so even 65,536 rows can't overflow its sum.`][f.r];
      }
      if (!f.r) return `Every lane has a value that belongs to a group, shown by its colour. All of these values must be added to the sums at the bottom.${small ? " (You can see 16 of the 32 lanes.)" : ""}`;
      if (f.done) { const lost = sum(seen().map((q, l) => turn[l] - 1)); return lost ? `This took **${plural(all, "round")}**, since ${all === PER ? "all" : word(all)} lanes ${all === PER ? "have" : "share"} the same group. Meanwhile, ${plural(lost, "attempt")} ${lost === 1 ? "was" : "were"} made for nothing.` : "A single round was enough, since no two of these lanes have the same group."; }
      return f.r === 1 ? "All lanes read their sum, add their value and try to swap the result in. Only one lane per sum succeeds (green). For the others (red), the sum has changed since they read it."
        : "The lanes that failed read the new sum and try again. Once more, only one of them per sum gets through.";
    }
    function tell(l, t) {
      const q = lanes[l], same = seen().filter((p) => p.g === q.g).length;
      return `Lane ${l} adds ${num(q.v)} to the sum of group ${q.g}. ${same > 1 ? `It shares this group with ${word(same - 1)} other ${same === 2 ? "lane" : "lanes"}${view === "cas" ? ` and gets through in round ${t.turn[l]}` : ""}.` : `No other lane needs this sum${view === "cas" ? ", so the first attempt succeeds" : ""}.`}`;
    }
    const films = {
      cas: () => { const t = table(), n = Math.max(...t.turn.slice(0, seen().length)); return [{ view: "cas", r: 0, hold: 3 }, ...range(n, (i) => ({ view: "cas", r: i + 1, hold: i === 0 ? 5 : i < 3 ? 1.6 : n > 12 ? 0.3 : 1 })), { view: "cas", r: n, done: true, hold: 4 }]; },
      halves: () => range(4, (r) => ({ view: "halves", r, hold: [2, 4, 4, 5][r] })),
    };
    player = film(fig, films.cas(), 900, draw, say);
    const ui2 = tools(ui), renew = () => { over = null; again(); change(player, films[view]()); };
    ui2.toggle("Groups", [1, 4, 25, 300].map((g) => [g, String(g)]), groups, (g) => { groups = g; renew(); });
    ui2.button("New values", () => { seed++; renew(); });
    pointing(board, () => player, /^h\d+$/, (k) => { over = k == null ? null : +k.slice(1); draw(last, true); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ group-ways */
  /* The measured times for 20 million rows over the number of groups. Between two measurements, a curve is a straight line in this chart.
     The large table has the next power of two from 2 · groups as its number of slots, with 24 bytes for each. The two squares on the
     right are to scale. */
  register("group-ways", (fig) => {
    const ui = frame(fig, { title: "Three ways to group 20 million rows" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 452 : 398, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const G = MEASURED.groups, ROOM = 1920, CACHE = 65536, WAYS = [["large", "one large table", "is-c5"], ["small", "small tables first", "is-c1"], ["sort", "sort", "is-c0"]];
    const C = chart({ k: "c", x: small ? 34 : 40, y: small ? 56 : 58, w: small ? 384 : 560, h: small ? 228 : 296, xs: [25, 4e6], ys: [1, 100], logx: true, logy: true, xt: small ? [100, 1e4, 1e6] : [100, 1e3, 1e4, 1e5, 1e6], yt: [1, 2, 5, 10, 20, 50, 100], xf: (v) => (v === 1e6 ? "1 million" : comma(v)), xname: "groups" });
    const [CX, CY, CW, CH] = [C.X(25), C.Y(100), C.X(4e6) - C.X(25), C.Y(1) - C.Y(100)];
    let g = 25, player = null, last = null;
    const at = (way, v) => { const i = clamp(G.findIndex((q) => q >= v) - 1, 0, G.length - 2), u = Math.log(v / G[i]) / Math.log(G[i + 1] / G[i]), t = MEASURED[way]; return t[i] * (t[i + 1] / t[i]) ** u; };
    const ms = (v) => fixed(v, 1), slots = (v) => 2 ** Math.ceil(Math.log2(2 * v)), size = (v) => { const b = 24 * slots(v); return b >= 2 ** 20 ? `${comma(b / 2 ** 20)} MB` : b >= 1024 ? `${b < 10240 ? fixed(b / 1024, 1) : comma(Math.round(b / 1024))} KB` : `${b} bytes`; };
    // From a place in the chart to a number of groups, with two digits, or one of the measured ones.
    const groupsAt = (x) => { const v = 25 * (4e6 / 25) ** clamp((x - CX) / CW, 0, 1), m = G.find((q) => Math.abs(C.X(q) - C.X(v)) < 5), e = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return m || Math.round(v / e) * e; };
    function draw(f, instant) {
      g = f.g;
      const L = [...C.shapes], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), now = !instant && last !== null && last !== g, x = C.X(g), best = [...WAYS].sort((a, b) => at(a[0], g) - at(b[0], g))[0][0], glide = now ? { time: 0.9, ease: "io" } : {};
      text("ms", CX - (small ? 26 : 32), CY - 42, "ms for 20 million rows", { c: "is-tick", f: 12 });
      // Up to where all groups fit into the small table of a block, and up to where the large table fits into the L2 cache.
      L.push({ k: "a1", t: "area", x: CX, y: CY, w: C.X(ROOM) - CX, h: CH, r: 0, tone: "var(--vz-c1)", c: "bd-solid", o: 0.16 }, { k: "a2", t: "area", x: C.X(ROOM), y: CY, w: C.X(CACHE) - C.X(ROOM), h: CH, r: 0, tone: "var(--vz-c5)", c: "bd-solid", o: 0.1 });
      text("n1", CX + 8, CY + 13, small ? "all groups fit into" : "all groups fit into", { c: "is-c1 is-over" }); text("n1b", CX + 8, CY + 29, "the table of a block", { c: "is-c1 is-over" });
      text("n2", C.X(ROOM) + 8, CY + 13, "the large table", { c: "is-c5 is-over" }); text("n2b", C.X(ROOM) + 8, CY + 29, small ? "fits into the L2" : "fits into the L2 cache", { c: "is-c5 is-over" });
      WAYS.forEach(([way, name, c]) => {
        const pts = G.map((v, i) => [C.X(v), C.Y(MEASURED[way][i])]), y = C.Y(at(way, g)), won = way === best;
        L.push(...curve(`c${way}`, pts, c, { w: won ? 3 : 2, g: won ? 0.07 : 0, o: won ? 1 : 0.75, z: 0.2 }));
        pts.forEach(([px, py], i) => L.push({ k: `m${way}${i}`, t: "dot", x: px, y: py, r: small ? 2.4 : 2.8, c: `${c} is-f`, g: 0, z: 0.25, o: won ? 1 : 0.75 }));
        L.push({ k: `p${way}-${g}`, t: "dot", x, y, r: won ? 7 : 5, c: `${won ? "is-ok" : c} is-f`, g: won ? 0.25 : 0, z: 0.8, delay: now ? 0.75 : 0 });
      });
      text("wl", C.X(38), C.Y(21.5) - 4, "one large table", { c: "is-c5 is-over" }); text("ws", CX + 6, C.Y(1.14) - 13, "small tables first", { c: "is-c1 is-over" }); text("wo", CX + 6, C.Y(10.5) + 14, "sort", { c: "is-c0 is-over" });
      // The line with the number of groups.
      const label = comma(g), lw = 18 + (small ? 7.4 : 8) * label.length, lx = clamp(x, CX + lw / 2 - (small ? 10 : 14), CX + CW - lw / 2 + 4);
      L.push({ k: "line", t: "line", x, y: CY - 4, x2: x, y2: CY + CH, c: "is-cur", w: 1.6, g: 0, ...glide }, { k: "knob", t: "cell", x: lx, y: CY - 16, w: lw, h: 22, r: 8, s: label, f: small ? 12 : 13, c: "is-cur is-f", g: 0.08, z: 0.9, ...glide });
      L.push({ k: "grab", t: "area", x: small ? x - 24 : CX - 6, y: CY - 28, w: small ? 48 : CW + 12, h: CH + 28, r: 4, c: "is-soft is-grab", o: 0.01, grip: [x, CY + CH / 2], say: `${label} groups` });
      // On the right (phone: below), the two tables. Both squares are to scale.
      const P = small ? { x: 34, y: 348, w: 170, sx: 250, top: 344, big: 104 } : { x: 640, y: 58, w: 212, sx: 640, top: 158, big: 196 }, side = (mb) => (P.big * Math.sqrt(mb)) / Math.sqrt(192), mb = (24 * slots(g)) / 2 ** 20, cs = side(3), ts = Math.max(1.5, side(mb));
      text("bt", P.x, P.y - 14, "the table of a block", { c: "is-strong" });
      L.push({ k: "bar0", t: "area", x: P.x, y: P.y, w: P.w, h: 18, r: 4, c: "is-soft" }, { k: "bar1", t: "area", x: P.x, y: P.y, w: Math.max(2, P.w * Math.min(1, g / ROOM)), h: 18, r: 4, c: "bd-solid", tone: "var(--vz-c1)", o: 0.85, ...glide });
      text("bs", P.x, P.y + 34, g <= ROOM ? `${label} of 1,920 slots` : `full: only 1,920 slots`, { f: small ? 12 : 13 });
      text("st", small ? 250 : P.x, small ? P.y - 14 : P.top - 14, small ? `large table: ${size(g)}` : "the large table", { c: "is-strong" });
      L.push({ k: "table", t: "area", x: P.sx, y: P.top, w: ts, h: ts, r: Math.min(3, ts / 4), c: "bd-solid", tone: "var(--vz-c5)", o: 0.6, ...glide }, { k: "cache", t: "area", x: P.sx, y: P.top, w: cs, h: cs, r: 2, c: "is-line is-c2" });
      if (!small) text("tb", ts > 90 ? P.sx + 12 : P.sx + (ts > cs ? ts + 10 : 0), ts > 90 ? P.top + ts - 18 : P.top + Math.max(cs + 18, ts - 8), size(g), { c: `is-num is-over ${ts > 90 ? "is-strong" : "is-c5"}`, f: 16 });
      const inside = ts > cs + (small ? 62 : 116); text("cs", P.sx + (inside ? cs : Math.max(cs, ts)) + 8, P.top + (small ? 8 : 12), small ? "L2, 3 MB" : "L2 cache, 3 MB", { c: `${inside ? "" : "is-c2 "}is-over is-strong`, f: small ? 12 : 13 });
      board.draw(L, instant);
      last = g;
      slider.set(Math.log2(g));
      show(WAYS.map(([way, name]) => [name, `${ms(at(way, g))} ms`, way === best ? "is-ok" : ""]));
      ui.setCaption(say(f));
    }
    function say({ g }) {
      const best = [...WAYS].sort((a, b) => at(a[0], g) - at(b[0], g))[0][0];
      return g <= ROOM ? `As all ${comma(g)} groups fit into the small table of a block, **small tables first** is the fastest way by far.${g <= 1000 ? " In one large table, all threads would wait for the same few groups." : ""}`
        : g <= CACHE ? `A block's table has no room for ${comma(g)} groups, so ${g > 2 * ROOM ? "most" : "many"} rows go on to the large table. Fortunately, atomic operations are still fast there: this table fits into the **L2 cache**.`
          : `The large table no longer fits into the L2 cache, and most atomic operations now go to memory. A **sort** always moves the same number of bytes ${best === "sort" ? "and is now the fastest way" : "and has almost caught up"}.`;
    }
    const slider = tools(ui).slider("Groups", { min: Math.log2(25), max: Math.log2(4e6), step: 0.01, value: Math.log2(25), format: () => comma(g) }, (v) => { g = groupsAt(CX + (CW * (v - Math.log2(25))) / Math.log2(4e6 / 25)); jump(); });
    const jump = () => { player.touched = true; player.pause(); draw({ g }, true); };
    player = film(fig, [25, 1000, 10000, 300000, 4e6].map((q) => ({ g: q, hold: 1 })), 4200, draw, say);
    board.drag((k, x, y, phase) => { if (phase === "end") return; g = groupsAt(x); jump(); });
    if (reduced.matches) player.go(3, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ join-slots */
  /* A letter stands for a key, and HOME is the slot of its hash value. The table has 64 slots, and the small table has 28 rows. Both ways
     to fill the table and all searches are run step by step, also for the other positions of the slider. */
  register("join-slots", (fig) => {
    const SLOTS = 64, ROWS = 28, OFTEN = "K", OTHER = [..."ABCDFGHAIJLMFNPQRSTUVWXYZBC"], ASK = [..."KBTOGELR"];
    const HOME = { A: 35, B: 38, C: 33, D: 15, E: 21, F: 38, G: 25, H: 16, I: 14, J: 42, K: 19, L: 55, M: 57, N: 24, O: 19, P: 0, Q: 21, R: 23, S: 24, T: 22, U: 5, V: 46, W: 44, X: 10, Y: 46, Z: 28 };
    let view = "rows", often = 10, player = null, last = null, data = null;
    const ui = frame(fig, { title: "A slot per row or a slot per key", tabs: [["rows", "A slot per row"], ["keys", "A slot per key"]], tab: view, onTab: (v) => { view = v; change(player, film_()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 384 : 352, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const LINE = small ? 32 : 64, SP = small ? 13.3 : 13.3, X0 = (W - LINE * SP) / 2, SH = small ? 24 : 30, SY = (s) => (small ? 148 + 50 * Math.floor(s / LINE) : 158), SX = (s) => X0 + SP * ((s % LINE) + 0.5);
    const KX = small ? { x: 24, p: 48, y: 34, w: 34, h: 28 } : { x: 124, p: 52, y: 34, w: 38, h: 32 }, RP = small ? 15 : 25, RX = (i) => (small ? 5 : 128) + RP * (i + 0.5), RW = small ? 13.6 : 21, LY = small ? 288 : 254, RY = small ? 356 : 322;
    const tone = (k) => (k === OFTEN ? "var(--vz-c0)" : ramp(0.02 + 0.55 * (k.charCodeAt(0) - 65) / 25));
    function build() {
      const rows = V.kit.shuffle([...Array(often).fill(OFTEN), ...OTHER.slice(0, ROWS - often)], rng(3)), each = Array(SLOTS).fill(null), keys = Array(SLOTS).fill(null), place = [], home = [];
      rows.forEach((k, i) => {
        let s = HOME[k]; while (each[s] != null) s = (s + 1) % SLOTS; each[s] = i; place.push(s);
        s = HOME[k]; while (keys[s] != null && keys[s] !== k) s = (s + 1) % SLOTS; keys[s] = k; home.push(s);
      });
      const order = range(ROWS, (i) => i).sort((a, b) => home[a] - home[b] || a - b), at = Array(ROWS), begin = {}, size = {};
      order.forEach((i, j) => { at[i] = j; const k = rows[i]; if (!(k in begin)) begin[k] = j; size[k] = (size[k] || 0) + 1; });
      const run = (t) => { let best = 0, n = 0, end = 0; t.forEach((q, s) => { n = q != null ? n + 1 : 0; if (n > best) { best = n; end = s; } }); return { n: best, from: end - best + 1, to: end }; };
      const walk = (k) => { const path = []; let s = HOME[k]; for (;;) { path.push(s); const q = view === "rows" ? (each[s] == null ? null : rows[each[s]]) : keys[s]; if (q == null || (view === "keys" && q === k)) break; s = (s + 1) % SLOTS; } return path; };
      return { rows, each, keys, place, home, at, begin, size, run: run(view === "rows" ? each : keys), walks: ASK.map(walk), pushed: rows.filter((k, i) => k !== OFTEN && place[i] !== HOME[k]).length };
    }
    // A film: the rows come one after the other, then (view 2) the list, then the searches.
    function film_() {
      data = build();
      return [{ n: 0, hold: 3 }, ...range(ROWS, (i) => ({ n: i + 1, hold: i === ROWS - 1 ? 0.9 : 0.12 })), { n: ROWS, list: true, hold: 4 }, ...ASK.map((k, j) => ({ n: ROWS, list: true, ask: j, hold: j < 3 ? 3.4 : 2 })), { n: ROWS, list: true, ask: ASK.length, hold: 4 }];
    }
    function draw(f, instant) {
      const d = data, L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "end", f: F, ...m }), rowsView = view === "rows", now = !instant && !(last && last.view === view && last.n === f.n && last.ask === f.ask && last.list === f.list), asked = f.ask == null ? -1 : f.ask, cur = f.one != null ? f.one : asked < ASK.length ? asked : -1, lab = small ? 5 : 112;
      // The keys of the large table that look for their partners.
      if (small) text("tl", lab, 10, "keys of the large table", { a: "start", c: "is-strong" }); else text("tl", lab, KX.y, "large table", { c: "is-strong" });
      ASK.forEach((k, j) => {
        const x = KX.x + KX.p * (j + 0.5), me = j === cur, done = f.one != null || j <= asked;
        L.push({ k: `q${j}`, t: "cell", x, y: KX.y, w: KX.w, h: KX.h, r: 7, s: k, f: small ? 14 : 16, tone: tone(k), c: `${me ? "is-f" : "is-c1"} is-mono is-thick`, g: me ? 0.12 : 0, z: me ? 0.8 : 0.3, o: cur < 0 || me ? 1 : 0.55 }, { k: `p${j}`, t: "area", x: x - KX.p / 2 + 2, y: KX.y - KX.h / 2 - 4, w: KX.p - 4, h: KX.h + 30, r: 6, c: "is-soft is-pick", o: 0.01, say: `search for the key ${k}` });
        if (done) text(`n${j}`, x, KX.y + KX.h / 2 + (small ? 11 : 13), String(d.walks[j].length), { a: "middle", c: `is-num ${d.walks[j].length > 5 ? "is-bad" : "is-ok"}`, f: small ? 13 : 14 });
      });
      if (!small) text("tn", lab, KX.y + KX.h / 2 + 13, "slots read", { c: "is-tick", f: 12 });
      // The slots. In the second view, a slot has the key and the way to its rows.
      range(SLOTS, (s) => L.push({ k: `s${s}`, t: "cell", x: SX(s), y: SY(s), w: SP - 1.4, h: SH, r: 3, c: "is-slot", g: 0 }));
      if (!(!rowsView && f.list)) range(small ? 4 : 8, (i) => { const s = i * (small ? 16 : 8); text(`ts${s}`, SX(s), SY(s) + SH / 2 + 10, String(s), { a: "middle", c: "is-tick", f: 11 }); });
      if (!small) text("tt", X0, SY(0) - SH / 2 - 12, "hash table, 64 slots", { a: "start", c: "is-strong" }); else text("tt", X0, SY(0) - SH / 2 - 30, "hash table, 64 slots", { a: "start", c: "is-strong" });
      const listed = !rowsView && f.list, path = cur >= 0 ? d.walks[cur] : [], shade = (k) => (cur < 0 ? 1 : k === ASK[cur] ? 1 : 0.45);
      d.rows.forEach((k, i) => {
        // The small table itself stays where it is. Its rows are copied.
        L.push({ k: `o${i}`, t: "cell", x: RX(i), y: RY, w: RW, h: small ? 22 : 24, r: 3.5, s: k, f: small ? 11 : 13, tone: tone(k), c: "is-f is-thin bd-flat", g: 0, z: 0, o: i < f.n || listed ? 0.42 : 0 });
        const inside = i < f.n, fresh = now && i === f.n - 1 && !f.list;
        // The rows of the small table, and where they go: into a slot, or into the list behind their slot.
        const [x, y, w, h] = rowsView && inside ? [SX(d.place[i]), SY(d.place[i]), SP - 1.4, SH] : listed ? [RX(d.at[i]), LY, RW, small ? 22 : 24] : [RX(i), RY, RW, small ? 22 : 24];
        L.push({ k: `r${i}`, t: "cell", x, y, w, h, r: 3.5, s: k, f: small ? 11 : rowsView && inside ? 11 : 13, tone: tone(k), c: "is-f", g: 0, z: 0.4, o: (rowsView || listed || !inside ? 1 : 0.45) * shade(k), ...(fresh ? { time: 0.45, ease: "io", hop: 10 } : now && listed && !(last && last.list) ? { time: 0.9, ease: "io", delay: 0.012 * i } : {}) });
      });
      if (small) text("tr", lab, RY + 23, "rows of the small table", { a: "start", c: "is-strong" }); else text("tr", lab, RY, "small table", { c: "is-strong" });
      if (!rowsView) {
        const seen = [...new Set(d.rows.slice(0, f.n))];
        seen.forEach((k) => {
          const s = d.home[d.rows.indexOf(k)], me = cur >= 0 && ASK[cur] === k, first = now && d.rows.indexOf(k) === f.n - 1 && !f.list;
          L.push({ k: `k${k}`, t: "cell", x: SX(s), y: SY(s), w: SP - 1.4, h: SH, r: 3, s: k, f: 11, tone: tone(k), c: "is-f", g: me ? 0.1 : 0, z: 0.45, o: shade(k), ...(first ? { start: [RX(d.rows.indexOf(k)), RY, RW, 24], time: 0.45, ease: "io" } : {}) });
          if (listed) {
            const x = RX(d.begin[k]) - RW / 2 + 1, x2 = RX(d.begin[k] + d.size[k] - 1) + RW / 2 - 1, y = LY - (small ? 15 : 17);
            L.push({ k: `b${k}`, t: "line", x, y, x2, y2: y, tone: tone(k), c: "is-c1", w: 2, g: 0, o: shade(k), delay: now && !last.list ? 0.9 : 0 }, { k: `a${k}`, t: "line", x: SX(s), y: SY(s) + SH / 2 + 2, x2: x + 2, y2: y - 2, q: [SX(s), y - 30], tone: tone(k), c: "is-c1", w: me ? 2.4 : 1.2, head: me ? 8 : 5, g: me ? 0.08 : 0, o: me ? 1 : cur < 0 ? 0.55 : 0.12, start: [SX(s), SY(s) + SH / 2 + 2], delay: now && !last.list ? 0.9 : 0 });
          }
        });
        if (listed) { if (small) text("tr2", lab, LY + 24, "the list, ordered by the slots", { a: "start", c: "is-strong" }); else text("tr2", lab, LY, "list", { c: "is-strong" }); }
      }
      // The longest run of full slots.
      if (f.list && cur < 0 && d.run.n > 1) { const { from, to, n } = d.run; if (Math.floor(from / LINE) === Math.floor(to / LINE)) L.push(...bracket_("run", SX(from) - SP / 2, SX(to) + SP / 2, SY(from) - SH / 2 - 5, `the longest run: ${n} slots`, rowsView && n > 9 ? "is-bad" : "is-ok")); }
      // A search: from the key to its slot, and then from slot to slot.
      if (path.length) {
        const x = KX.x + KX.p * (cur + 0.5), slow = path.length > 9 ? 0.09 : 0.16, top = (s) => SY(s) - SH / 2 - 3, hit = d.rows.includes(ASK[cur]);
        L.push({ k: `g${cur}`, t: "line", x, y: KX.y + KX.h / 2 + (small ? 20 : 22), x2: SX(path[0]), y2: top(path[0]), q: [SX(path[0]), KX.y + 40], c: "is-cur", w: 2, head: 7, g: 0.05, start: [x, KX.y + 34], time: now ? 0.4 : undefined });
        path.slice(1).forEach((s, i) => { const p = path[i]; if (SY(s) !== SY(p)) return; L.push({ k: `h${cur}-${i}`, t: "line", x: SX(p) + 1, y: top(p), x2: SX(s) - 1, y2: top(s), q: [(SX(p) + SX(s)) / 2, top(p) - 13], c: "is-cur", w: 1.8, g: 0, delay: now ? 0.4 + slow * i : 0 }); });
        path.forEach((s, i) => { const end = i === path.length - 1, match = rowsView ? d.each[s] != null && d.rows[d.each[s]] === ASK[cur] : d.keys[s] === ASK[cur]; L.push({ k: `f${cur}-${s}`, t: "area", x: SX(s) - SP / 2, y: SY(s) - SH / 2 - 1, w: SP, h: SH + 2, r: 4, c: `is-line ${match ? "is-ok" : end ? "is-cur" : ""}`, delay: now ? 0.4 + slow * i : 0, o: match || end ? 1 : 0.6 }); });
        if (!rowsView && hit) { const k = ASK[cur], x1 = RX(d.begin[k]) - RW / 2 - 2; L.push({ k: "lst", t: "area", x: x1, y: LY - (small ? 13 : 14), w: RP * d.size[k] + 1, h: small ? 26 : 28, r: 6, c: "is-line is-ok" }); }
      }
      board.draw(L, instant);
      last = { ...f, view };
      const done = f.one != null ? [d.walks[f.one].length] : d.walks.slice(0, Math.min(ASK.length, asked + 1)).map((p) => p.length);
      show([["longest run", f.list ? plural(d.run.n, "slot") : "?", f.list && d.run.n > 9 ? "is-bad" : ""], [f.one != null ? "slots for this search" : "slots per search", done.length ? (f.one != null ? done[0] : fixed(sum(done) / done.length, 1)) : "?", done.length && sum(done) / done.length > 5 ? "is-bad" : "is-ok"]]);
      ui.setCaption(say(f));
    }
    const bracket_ = (k, x1, x2, y, s, c) => { const m = clamp((x1 + x2) / 2, 80, W - 80); return [{ k: `${k}m`, t: "line", x: x1, y, x2, y2: y, c, w: 2, g: 0 }, { k: `${k}a`, t: "line", x: x1, y, x2: x1, y2: y + 5, c, w: 2, g: 0 }, { k: `${k}b`, t: "line", x: x2, y, x2, y2: y + 5, c, w: 2, g: 0 }, { k: `${k}t`, t: "text", x: m, y: y - 11, s, c: `${c} is-over is-strong`, f: F }]; };
    function say(f) {
      const d = data, rowsView = view === "rows", asked = f.one ?? f.ask ?? -1, cur = asked < ASK.length ? asked : -1, k = ASK[cur], n = cur >= 0 ? d.walks[cur].length : 0, there = d.size[k] || 0, mean = fixed(sum(d.walks.map((p) => p.length)) / ASK.length, 1);
      if (asked < 0 && !f.list) return rowsView ? `The small table has ${ROWS} rows, ${word(often)} of them with the key ${OFTEN}. A row goes to the slot given by its hash value, or to the next empty one if this slot is already full.` : "This time, a slot belongs to a key rather than to a row. If the key of a row is already there, the row merely increases the counter of this slot.";
      if (asked < 0) return !rowsView ? `The rows themselves lie in a separate list, and a slot knows where its own rows begin. This leaves the table with ${plural(Object.keys(d.size).length, "full slot")} and a longest run of ${d.run.n}.`
        : often > 2 ? `All ${word(often)} rows with ${OFTEN} want the same slot and end up in the ones behind it. Other rows then find their slots full as well, giving us an unbroken run of **${plural(d.run.n, "full slot")}**.` : `No key has more than two rows now. Even the longest run consists of only **${plural(d.run.n, "full slot")}**.`;
      if (cur < 0) return rowsView ? `These ${word(ASK.length)} searches read **${mean} slots** on average. None of them can stop before an empty slot, since another row with the same key might still follow.` : `The same ${word(ASK.length)} searches read only **${mean} slots** on average. The runs are short, and a search can stop as soon as it finds its key.`;
      if (f.one == null && cur > 2) return rowsView ? "The remaining keys fare no better. Whether or not a key exists in the small table, only an empty slot can end its search." : "For the remaining keys, a search ends at its own key or at an empty slot, whichever comes first.";
      if (!rowsView) return there ? `The search for ${k} may stop as soon as it finds the key, here after ${plural(n, "slot")}. ${there === 1 ? "Its row is" : `Its ${word(there)} rows lie next to each other`} in the list.` : `${k} isn't in the small table. We know this at the first empty slot, after reading ${plural(n, "slot")}.`;
      if (!there) return n > 1 ? `${k} isn't in the small table at all, but its slot is full. We only find out at the next empty slot, after reading **${plural(n, "slot")}**.` : `${k} isn't in the small table. Since its slot is empty, we know this at once.`;
      return k === OFTEN && there > 1 ? `The search for ${k} finds all ${word(there)} rows but can't know that there are no more of them. It must go on to the next empty slot, for a total of **${plural(n, "slot")}**.` : `The small table contains ${k} ${there === 1 ? "only once" : "twice"}. Even so, the search begins at slot ${HOME[k]} and can't stop before the next empty one, after **${plural(n, "slot")}**.`;
    }
    player = film(fig, film_(), 1000, draw, say);
    tools(ui).slider(`Rows with ${OFTEN}`, { min: 1, max: 20, value: often }, (v) => { often = v; const F = film_(); swap(player, F, F.length - 1); });
    pointing(board, () => player, /^p\d+$/, (k) => { if (k == null) { const p = player.frames[player.i]; draw(p, true); return; } draw({ n: ROWS, list: true, one: +k.slice(1) }, false); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- join-passes */
  /* 16 rows of the large table with their numbers of partners. A row without partners has the same place as the next one, so a thread
     needs the last row whose place isn't larger than its pair. The search is run step by step for each pair. */
  register("join-passes", (fig) => {
    const N = 16, BASE = [2, 0, 3, 1, 0, 4, 2, 0, 12, 1, 0, 3, 0, 2, 0, 1], BIG = 8;
    let view = "rows", big = 12, over = null, player = null, last = null;
    const ui = frame(fig, { title: "The pairs of a join, evenly divided", tabs: [["rows", "A thread per row"], ["pairs", "A thread per pair"]], tab: view, onTab: (v) => { view = v; over = null; change(player, films[v]()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 410 : 404, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const X0 = small ? 6 : 112, P = small ? 24.2 : 41.5, X = (i) => X0 + P * (i + 0.5), CW = small ? 22 : 37, CH = small ? 22 : 26, Y1 = small ? 48 : 42, Y2 = small ? 104 : 94, YF = small ? 152 : 144, YM = small ? 182 : 180, MH = small ? 20 : 22, YC = small ? 216 : 212, TALL = small ? 168 : 176, AW = W - X0 - 8;
    const hue = ramp, counts = () => BASE.map((n, i) => (i === BIG ? big : n));
    let count = counts(), place = scan(count), tones = [];
    const renew = () => { count = counts(); place = scan(count); const full = range(N).filter((i) => count[i]); tones = count.map((n, i) => (n ? hue(full.indexOf(i) / (full.length - 1)) : null)); };
    renew();
    const total = () => place[N], owner = (i) => { let r = 0; for (let q = 0; q < N; q++) if (place[q] <= i) r = q; return r; };
    // The binary search for the last place that isn't larger than i: the places that it looks at, and what it finds.
    const search = (i) => { let lo = 0, hi = N; const seen = []; while (hi - lo > 1) { const mid = (lo + hi) >> 1, yes = place[mid] <= i; seen.push([mid, yes]); if (yes) lo = mid; else hi = mid; } return { row: lo, seen }; };
    const pick = () => (over != null ? Math.min(over, total() - 1) : Math.min(place[BIG] + (big > 5 ? 5 : big - 1), total() - 1));

    function draw(f, instant) {
      const T = total(), L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "end", f: F, ...m }), lab = X0 - 12, now = !instant && !(last && last.view === view && last.step === f.step && last.part === f.part), rowsView = view === "rows";
      const me = !rowsView && (f.step === 1 || f.step === 2 || over != null) ? pick() : null, look = me != null ? search(me) : null, seen = look ? (f.step === 1 && over == null ? look.seen.slice(0, f.part) : look.seen) : [], found = look && (f.step === 2 || over != null || f.part >= look.seen.length);
      // The rows with their number of partners, and the places.
      if (!small) { text("l1", lab, Y1, "partners", { c: "is-strong" }); text("l0", lab, Y1 - 25, "row", { c: "is-tick", f: 12 }); if (f.step >= 2 || !rowsView) text("l2", lab, Y2, "place", { c: "is-strong" }); }
      else { text("l1", X0, Y1 - 34, "rows and their numbers of partners", { a: "start", c: "is-strong" }); if (f.step >= 2 || !rowsView) text("l2", X0, Y2 - 19, "the place of a row's first pair", { a: "start", c: "is-strong" }); }
      range(N, (i) => {
        const has = count[i] > 0, on = f.step >= 1 || !rowsView, shade = me == null || !found || look.row === i ? 1 : 0.4;
        text(`r${i}`, X(i), Y1 - (small ? 18 : 25), String(i), { a: "middle", c: found && look.row === i ? "is-num is-cur" : "is-tick", f: small ? 11 : 12 });
        L.push({ k: `c${i}`, t: "cell", x: X(i), y: Y1, w: CW, h: CH, r: 5, s: on ? String(count[i]) : "", f: small ? 12.5 : 14, ...(has ? { tone: tones[i], c: `is-f ${on ? "" : "bd-flat"}` } : { c: "" }), g: 0, z: 0.3, o: (has ? (on ? 1 : 0.3) : 0.7) * shade, delay: now && f.step === 1 && rowsView ? 0.03 * i : 0 });
        if (f.step >= 2 || !rowsView) L.push({ k: `p${i}`, t: "cell", x: X(i), y: Y2, w: CW, h: CH - 2, r: 5, s: String(place[i]), f: small ? 12.5 : 14, c: `is-mono ${found && look.row === i ? "is-cur is-thick" : ""}`, ...(has && !(found && look.row === i) ? { tone: tones[i], c: "is-c1 is-mono" } : {}), g: 0, z: 0.3, o: me == null || seen.some(([q]) => q === i) || found && look.row === i ? 1 : 0.45, delay: now && f.step === 2 && rowsView ? 0.07 * i : 0 });
      });
      if ((f.step >= 2 || !rowsView) && !(me != null && small)) text("tt", small ? W - 6 : W - 4, small ? Y2 + 24 : Y2, small ? `the last sum: ${T} pairs` : `${T} pairs`, { c: "is-num is-ok", f: small ? 13 : 14, delay: now && f.step === 2 && rowsView ? 1.1 : 0 });
      // The memory for the result. It exists when the last sum is known.
      const MW = Math.min(small ? 20 : 26, AW / T), MX = (i) => X0 + MW * (i + 0.5), memory = !rowsView || f.step >= 2, written = rowsView ? f.step >= 3 : f.step >= 3 || f.step === 0 && f.done;
      // The lanes stand below the rows, and the time runs down. In the first view, a lane has the partners of its row. In the second
      // one, it has every 16th pair, and four dots for the four steps of a search.
      const T1 = Math.max(...count), rounds = Math.ceil(T / N), sh = Math.min(15, TALL / T1), dt = Math.min(0.24, 3 / T1), rh = Math.min(48, TALL / rounds), ph = Math.min(24, rh - 14);
      const spot = (i) => { if (rowsView) { const o = owner(i), q = i - place[o]; return [X(o), YC + sh * (q + 0.5), CW, Math.max(1.6, sh - (sh > 7 ? 2 : 0.8)), dt * q]; } const q = Math.floor(i / N); return [X(i % N), YC + rh * q + 12 + ph / 2, CW, ph, 0.5 + 0.9 * q]; };
      if (!small && memory) text("l3", lab, YM, "pairs", { c: "is-strong" });
      if (memory) range(T, (i) => {
        const o = owner(i), mine = me === i;
        L.push({ k: `s${i}`, t: "cell", x: MX(i), y: YM, w: MW - (MW > 12 ? 2 : 1), h: MH, r: 3.5, c: "is-slot", g: 0 });
        const [sx, sy, sw, stall, when] = spot(i);
        if (written || mine && found) L.push({ k: `m${i}`, t: "cell", x: MX(i), y: YM, w: MW - (MW > 12 ? 2 : 1), h: MH, r: 3.5, s: MW > 17 ? String(i) : "", f: small || MW < 21 ? 10.5 : 12, tone: tones[o], c: "is-f", g: mine ? 0.12 : 0, z: mine ? 0.8 : 0.35, o: me == null || mine ? 1 : 0.35, delay: now && f.step === 3 ? when + 0.1 : 0, ...(now && f.step === 3 ? { start: [sx, sy, sw, stall], time: 0.45, ease: "io" } : {}) });
      });
      const chart_ = rowsView ? f.step >= 1 : true, run = f.step >= 3 || f.done || over != null, end = rowsView ? YC + sh * T1 : YC + rh * rounds;
      if (chart_) {
        if (!small && (run || !rowsView)) { text("l4", lab, YC + (rowsView ? Math.max(6, sh / 2) : 12 + ph / 2), rowsView ? "step 1" : "lanes", { f: 13, c: rowsView ? "" : "is-strong" }); if (rowsView) text("l5", lab, end - Math.max(6, sh / 2), String(T1), { f: 13 }); }
        range(T, (i) => {
          const [x, y, w, h, when] = spot(i), o = owner(i), mine = me === i, lit = run || mine && found;
          L.push({ k: `w${i}`, t: "cell", x, y, w, h, r: Math.min(5, h / 3), s: !rowsView && ph > 14 ? String(i) : "", f: small ? 11.5 : 13, ...(rowsView || lit ? { tone: tones[o], c: `is-f is-thin ${lit ? "" : "bd-flat"}` } : { c: "is-slot" }), g: mine && lit ? 0.12 : 0, z: lit ? 0.3 : 0.05, o: rowsView && !run ? 0.3 : me == null || mine ? 1 : 0.35, delay: now ? (f.step === 3 ? when : rowsView && f.step === 1 ? 0.3 + 0.02 * (i - place[o]) : 0) : 0 });
          if (!rowsView) range(4, (q) => L.push({ k: `v${i}-${q}`, t: "dot", x: x + (q - 1.5) * (small ? 5 : 8), y: y - h / 2 - 6, r: small ? 1.7 : 2.2, tone: "var(--vz-c7)", c: "is-f is-thin", g: 0, z: 0.2, o: (lit ? 0.9 : 0.3) * (me == null || mine ? 1 : 0.4), delay: now && f.step === 3 ? when - 0.45 + 0.1 * q : 0 }));
        });
        // The lanes that wait.
        if (run) range(N, (l) => {
          const y1 = rowsView ? YC + sh * count[l] + 2 : YC + rh * (rounds - 1) + 12, y2 = rowsView ? end - 1 : end - 6, wait = rowsView ? count[l] < T1 : (rounds - 1) * N + l >= T;
          if (wait) L.push({ k: `x${l}`, t: "line", x: X(l), y: y1, x2: X(l), y2, c: "is-bad", w: 1.6, g: 0, o: me == null ? 0.8 : 0.3, start: [X(l), y1], time: now && f.step === 3 && rowsView ? dt * (T1 - count[l]) : undefined, ease: "lin", delay: now && f.step === 3 ? (rowsView ? dt * count[l] : 0.9 * (rounds - 1)) : 0 });
        });
      }
      // The search of one thread in the places, and the subtraction.
      if (look) {
        const y = Y2 + CH / 2 + 7, i = me;
        seen.forEach(([q, yes], n) => { L.push({ k: `d${i}-${n}`, t: "dot", x: X(q), y: y + 1, r: small ? 7 : 8, s: String(n + 1), f: small ? 10.5 : 11, ...(yes ? { c: "is-ok is-f" } : { tone: "var(--vz-c7)", c: "is-f" }), g: 0, z: 0.6 }); if (n) { const p = seen[n - 1][0]; L.push({ k: `j${i}-${n}`, t: "line", x: X(p) + Math.sign(q - p) * 9, y: y + 3, x2: X(q) - Math.sign(q - p) * 9, y2: y + 3, q: [(X(p) + X(q)) / 2, y + 17], c: "is-cur", w: 1.6, g: 0 }); } });
        if (found) {
          const k = i - place[look.row];
          text("fo", small ? W / 2 : clamp(X(look.row), X0 + 190, W - 190), YF + (small ? 6 : 0), nb(`${i} − ${place[look.row]} = ${k}`) + `: partner ${k} of row ${look.row}`, { a: "middle", c: "is-num is-over is-cur is-strong", f: small ? 13.5 : 16 });
        }
      }
      if (!rowsView) range(T, (i) => { const [x, y, w, h] = spot(i); L.push({ k: `h${i}`, t: "area", x: MX(i) - MW / 2, y: YM - MH / 2 - 3, w: MW, h: MH + 6, r: 2, c: "is-soft is-pick", o: 0.01, say: `pair ${i}` }, { k: `e${i}`, t: "area", x: x - w / 2 - 1, y: y - h / 2 - 9, w: w + 3, h: h + 12, r: 2, c: "is-soft is-pick", o: 0.01, say: `lane ${i % N}, pair ${i}` }); });
      board.draw(L, instant);
      last = { ...f, view };
      const busy = rowsView ? T / (N * T1) : T / (N * rounds), known = f.step >= 3 || !rowsView;
      show([["pairs", memory ? T : "?"], rowsView ? ["steps of the warp", known ? T1 : "?"] : ["pairs per lane", rounds > 1 && T % N ? `${rounds - 1} or ${rounds}` : rounds], ["busy lanes", known ? percent(busy) : "?", busy < 0.5 ? "is-bad" : "is-ok"]]);
      ui.setCaption(over != null && !rowsView ? `For pair ${me}, the four steps of the binary search lead to row ${look.row} with the place ${place[look.row]}. The thread therefore writes partner ${me - place[look.row]} of this row.` : say(f));
    }
    function say(f) {
      const T = total(), most = Math.max(...count), rounds = Math.ceil(T / N), slow = count[BIG] === most ? BIG : count.indexOf(most);
      if (view === "rows") return ["Sixteen lanes take one row of the large table each and look for its partners in the small one.",
        `In the first pass, a lane merely counts the partners of its row. Six rows have none at all, ${big > 4 ? "while" : "and"} row ${BIG} has ${big}.`,
        `A scan turns these numbers into places. Its last sum tells us how much memory the result requires: **${T} pairs**.`,
        `In the second pass, the lanes write the pairs of their rows. All of them must wait for row ${slow}, leaving only **${percent(T / (N * most))}** of the lanes busy.`][f.step];
      const i = pick(), row = owner(i);
      if (f.step === 1) return f.part ? `A binary search finds this row. If the place in the middle isn't larger than ${i} (green), we go on to the right, and otherwise to the left.` : `Let's look at thread ${i}. Its pair belongs to the last row whose place isn't larger than ${i}.`;
      if (f.step === 2) return `The search ends at row ${row}. ${place[row - 1] === place[row] ? `(Row ${row - 1} has the same place, but without any partners it owns no pair.) ` : ""}The pairs of row ${row} begin at number ${place[row]}, so this one is partner ${i - place[row]}.`;
      return !f.step ? `This time, we start a thread for every one of the ${T} pairs, shared evenly by the lanes. However, such a thread knows nothing but the number of its pair.`
        : `All threads do this at once. After ${word(rounds)} ${rounds === 1 ? "round" : "rounds"}, the result is complete, with **${percent(T / (N * rounds))}** of the lanes busy.`;
    }
    const films = {
      rows: () => [{ step: 0, hold: 2.4 }, { step: 1, hold: 3.6 }, { step: 2, hold: 4.2 }, { step: 3, hold: 4 + 0.24 * big }],
      pairs: () => [{ step: 0, hold: 4 }, ...range(search(pick()).seen.length + 1, (n) => ({ step: 1, part: n, hold: n ? 2.6 : 2.8 })), { step: 2, hold: 5 }, { step: 3, hold: 6 }],
    };
    player = film(fig, films.rows(), 1000, draw, say);
    tools(ui).slider(`Partners of row ${BIG}`, { min: 1, max: 40, value: big }, (v) => { big = v; over = null; renew(); swap(player, films[view]()); });
    pointing(board, () => player, /^[he]\d+$/, (k) => { over = k == null ? null : +k.slice(1); draw(over == null ? player.frames[player.i] : { step: 3, done: true }, true); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- word-places */
  /* Eight strings as one text. In two places, "lamp" goes over the border of two strings. The search is run at each place as in the
     chapter: the 8 characters that begin there, a mask for the length of the word, and one comparison. */
  register("word-places", (fig) => {
    const STRINGS = ["a small green lamp", "lamp shade", "clam", "part 7", "wooden table", "", "the lam", "p for a lamp"], TEXT = STRINGS.join(""), N = TEXT.length, BEGIN = scan(STRINGS.map((s) => s.length)), S = STRINGS.length;
    const WORDS = ["lamp", "green", "a", "wooden table"], owner = (p) => { let i = 0; for (let q = 0; q < S; q++) if (BEGIN[q] <= p) i = q; return i; };
    let find = WORDS[0], player = null, last = null, D = null;
    const ui = frame(fig, { title: "Searching all strings at once" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 424 : 344, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    // One line of text, and on the phone two: the second one begins with the string "wooden table".
    const CUT = small ? BEGIN[4] : N, PX = small ? 11.15 : 12.3, X0 = (W - PX * (small ? CUT : N)) / 2, line = (p) => (p >= CUT ? 1 : 0), X = (p) => X0 + PX * (p - (p >= CUT ? CUT : 0) + 0.5), Xm = (p, l) => X0 + PX * (p - (l ? CUT : 0));
    const tone = (i) => ramp(i / (S - 1)), glyph = (c) => (c === " " ? "·" : c || "");
    function search() {
      const len = find.length, head = find.slice(0, 8), part = range(N, (p) => TEXT.slice(p, p + 8).slice(0, Math.min(8, len)) === head), hit = range(N, (p) => TEXT.startsWith(find, p)), before = scan(hit.map(Number)), first = hit.indexOf(true);
      const strings = STRINGS.map((s, i) => { const a = BEGIN[i], b = Math.max(a, BEGIN[i + 1] - len + 1); return { a, b, n: before[b] - before[a] }; });
      D = { len, part, hit, before, strings, t: Math.floor(first / 8), over: range(N).filter((p) => hit[p] && p >= strings[owner(p)].b) };
    }
    search();
    function draw(f, instant) {
      const { step } = f, L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "middle", f: F, ...m }), now = !instant && !(last && last.step === step && last.one === f.one), late = step >= 4, one = f.one;
      const Y = (p) => 18 + (small ? line(p) * (late ? 206 : 58) : 0), YL = (l) => 18 + (small ? l * (late ? 206 : 58) : 0);
      range(N, (p) => {
        const i = owner(p), y = Y(p), dim = one != null && one !== i ? 0.35 : 1;
        L.push({ k: `c${p}`, t: "cell", x: X(p), y, w: PX - 1, h: small ? 21 : 24, r: 3, s: glyph(TEXT[p]), f: small ? 12 : 13, tone: tone(i), c: "is-f is-mono", g: 0, z: 0.3, o: dim });
        const on = step >= 3 && D.hit[p], over = D.over.includes(p);
        L.push({ k: `b${p}`, t: "cell", x: X(p), y: y + (small ? 21 : 25), w: PX - 1, h: small ? 14 : 17, r: 2.5, s: step >= 3 ? String(+D.hit[p]) : "", f: small ? 10.5 : 11.5, c: `is-mono ${on ? `${over ? "is-c3" : "is-ok"} is-f` : "is-slot"}`, g: on ? 0.1 : 0, z: on ? 0.5 : 0, o: (on || step < 3 ? 1 : 0.6) * dim, ...(now && step === 3 ? (Math.floor(p / 8) === D.t ? { start: ZB(p % 8), time: 0.8, ease: "io" } : { delay: 0.5 + 0.02 * (p % 8) }) : {}) });
      });
      // The borders of the threads.
      if (!late) range(1 + Math.floor(N / 8), (t) => { const p = 8 * t, l = line(p); if (p < N) text(`t${t}`, Xm(p, l) + 2, YL(l) + (small ? 35 : 43), String(p), { a: "start", c: t === D.t && step >= 1 ? "is-num is-cur" : "is-tick", f: small ? 10.5 : 11.5 }); });
      if (!late && step >= 1) { const a = 8 * D.t, b = Math.min(N, a + 8), l = line(a); L.push({ k: "me", t: "area", x: Xm(a, l) - 1.5, y: YL(l) - (small ? 13 : 15), w: PX * (Math.min(b, l ? N : CUT) - a) + 2, h: small ? 43 : 50, r: 4, c: "is-line is-cur" }); }
      if (step >= 1 && !late) zoom(f, L, text, now);
      if (late) range(small ? 2 : 1, (l) => {
        // The number of ones before each place, as a line that goes up at each one.
        const from = l ? CUT : 0, to = l || !small ? N : CUT, top = YL(l) + (small ? 38 : 48), total = D.before[N], up = Math.min(small ? 8 : 22, (small ? 42 : 134) / total), foot = top + (small ? 48 : 146), y = (p) => foot - up * D.before[p];
        L.push({ k: `sb${l}`, t: "line", x: Xm(from, l), y: foot, x2: Xm(to, l), y2: foot, c: "is-hair is-grid" });
        for (let p = from; p < to; p++) { L.push({ k: `h${p}`, t: "line", x: Xm(p, l), y: y(p), x2: Xm(p + 1, l), y2: y(p), c: "is-c2", w: 2, g: 0, delay: now && step === 4 ? 0.02 * p : 0 }); if (D.hit[p]) L.push({ k: `v${p}`, t: "line", x: Xm(p + 1, l), y: y(p), x2: Xm(p + 1, l), y2: y(p + 1), c: "is-c2", w: 2, g: 0, delay: now && step === 4 ? 0.02 * p : 0 }); }
        if (step === 4) { let seen = -1; for (let p = from; p <= to; p++) if (D.before[p] !== seen) { seen = D.before[p]; text(`n${l}-${seen}`, Xm(p, l) + 3, y(p) - 9, String(seen), { a: "start", c: "is-num is-c2 is-over", f: small ? 12 : 13, delay: now ? 0.02 * p : 0 }); } }
        else STRINGS.forEach((s, i) => {
          if ((BEGIN[i] >= CUT ? 1 : 0) !== l) return;
          const { a, b, n } = D.strings[i], xa = Xm(a, l), xb = Xm(b, l), mid = (Xm(BEGIN[i], l) + Xm(BEGIN[i + 1], l)) / 2, dim = one != null && one !== i ? 0.25 : 1, yb = foot + (small ? 10 : 14);
          for (const [q, x, p] of [["a", xa, a], ["b", xb, b]]) if (b > a) L.push({ k: `m${q}${i}`, t: "line", x: x + (q === "a" ? 1 : -1), y: YL(l) + (small ? 30 : 36), x2: x + (q === "a" ? 1 : -1), y2: yb, tone: tone(i), c: "is-c1", w: one === i ? 2.2 : 1.4, g: 0, o: 0.85 * dim, start: [x, YL(l) + 30], time: 0.4 }, { k: `d${q}${i}`, t: "dot", x: x + (q === "a" ? 1 : -1), y: foot - up * D.before[p], r: small ? 2.6 : 3.4, tone: tone(i), c: "is-f", g: 0, z: 0.6, o: dim });
          if (b > a) { L.push({ k: `r${i}`, t: "line", x: xa + 1, y: yb, x2: xb - 1, y2: yb, tone: tone(i), c: "is-c1", w: 3, g: 0, o: dim }); text(`f${i}`, clamp((xa + xb) / 2, 22, W - 22), yb + (small ? 13 : 16), `${D.before[b]}−${D.before[a]}`, { c: "is-num is-over", f: small ? 12 : 14, o: dim }); }
          L.push({ k: `a${i}`, t: "cell", x: small && i === 5 ? mid + 4 : mid, y: yb + (small ? 34 : 46), w: small ? 20 : 26, h: small ? 20 : 26, r: 6, s: String(+(n > 0)), f: small ? 12 : 14, c: `is-mono ${n ? "is-ok is-f" : ""}`, g: n ? 0.1 : 0, z: 0.4, o: dim, delay: now && step === 5 && one == null ? 0.5 + 0.06 * i : 0 });
        });
        text(`sl${l}`, small ? X0 : X0, small ? foot + 63 : foot + 88, step === 4 ? "the number of ones before each place" : "is the word in the string?", { a: "start", c: step === 4 ? "" : "is-strong", f: small ? 12 : 13, o: small && !l ? 0 : 1 });
      });
      if (step >= 5) STRINGS.forEach((s, i) => { const l = BEGIN[i] >= CUT ? 1 : 0, x = Xm(BEGIN[i], l), w = Math.max(14, PX * s.length); L.push({ k: `p${i}`, t: "area", x: s.length ? x : x - 7, y: YL(l) - 14, w, h: small ? 190 : 210, r: 4, c: "is-soft is-pick", o: 0.01, say: `string ${i}: ${s || "empty"}` }); });
      board.draw(L, instant);
      last = f;
      show([["the word begins at", step >= 3 ? plural(D.before[N], "place") : "?"], ["over a border", step >= 5 ? D.over.length : "?", D.over.length ? "is-c3" : ""], ["strings with the word", step >= 5 ? `${D.strings.filter((q) => q.n > 0).length} of ${S}` : "?", "is-ok"]]);
      ui.setCaption(say(f));
    }
    // One thread: its two words, and the 8 characters that begin at each of its places.
    const Z = small ? { x: 60, p: 20.5, w: 19.4, h: 20, y: 124, gap: 6, head: 156, y0: 182, lp: 21, f: 12.5 } : { x: 250, p: 24, w: 22.6, h: 22, y: 88, gap: 10, head: 122, y0: 152, lp: 22.5, f: 13.5 };
    const zx = (c) => Z.x + Z.p * (c + 0.5) + (c > 7 ? Z.gap : 0), ZB = (k) => [zx(D.len > 8 ? D.len : 8) + 14, Z.y0 + Z.lp * k];
    function zoom(f, L, text, now) {
      const { step } = f, a = 8 * D.t, long = D.len > 8, pale = step === 3 ? 0.4 : 1;
      text("zl", Z.x - 10, Z.y, small ? "loaded" : `thread ${D.t} loads`, { a: "end", c: "is-strong", o: pale });
      range(16, (c) => { const p = a + c; L.push({ k: `z${c}`, t: "cell", x: zx(c), y: Z.y, w: Z.w, h: Z.h, r: 4, s: glyph(TEXT[p]), f: Z.f, ...(p < N ? { tone: tone(owner(p)), c: "is-f is-mono" } : { c: "is-slot" }), g: 0, z: 0.4, o: pale, ...(now && step === 1 && p < N ? { start: [X(p), 18, PX - 1, 20], time: 0.7, ease: "io", delay: 0.02 * c } : {}) }); });
      if (step < 2) return;
      text("zw", Z.x - 10, Z.head, "word", { a: "end", c: "is-strong", o: pale });
      range(long ? D.len : 8, (c) => L.push({ k: `w${c}`, t: "cell", x: zx(c), y: Z.head, w: Z.w, h: Z.h, r: 4, s: glyph(find[c]), f: Z.f, c: c < D.len ? "is-mono is-cur is-thick" : "is-slot", g: 0, z: 0.3, o: pale }));
      range(8, (k) => {
        const y = Z.y0 + Z.lp * k, p = a + k, ok = p < N && D.hit[p], half = p < N && D.part[p], d = now && step === 2 ? 0.3 + 0.42 * k : 0;
        if (p >= N) return;
        text(`zp${k}`, Z.x - 10, y, small ? String(p) : `place ${p}`, { a: "end", c: ok ? "is-num is-ok" : "is-tick", f: small ? 11.5 : 12.5, delay: d, o: pale });
        range(long && half ? D.len : 8, (c) => { const q = p + c, used = c < D.len, same = used && TEXT[q] === find[c]; if (q < N) L.push({ k: `y${k}-${c}`, t: "cell", x: zx(c), y, w: Z.w, h: Z.lp - 3.5, r: 3.5, s: glyph(TEXT[q]), f: small ? 12 : 13, ...(used ? { c: `is-mono ${ok ? "is-ok is-f" : same ? "is-ok" : ""}` } : { c: "is-mono is-off" }), g: 0, z: used ? 0.2 : 0, o: (used ? 1 : 0.4) * pale, delay: d }); });
        const [bx, by] = ZB(k);
        L.push({ k: `x${k}`, t: "cell", x: bx, y: by, w: small ? 19 : 22, h: Z.lp - 3.5, r: 4, s: String(+ok), f: small ? 12 : 13, c: `is-mono ${ok ? "is-ok is-f" : ""}`, g: ok ? 0.12 : 0, z: 0.4, delay: d ? d + 0.25 : 0, o: pale });
      });
    }
    function say(f) {
      const len = D.len, w = `\`${find}\``;
      if (f.one != null) {
        const s = STRINGS[f.one], { a, b, n } = D.strings[f.one];
        if (!s) return "This string is empty and can't contain the word.";
        if (b <= a) return `"${s}" has only ${plural(s.length, "character")}, which is too short for a word with ${len}.`;
        return `In "${s}", the word could begin at ${a === b - 1 ? `place ${a} only` : `any place from ${a} to ${b - 1}`}. We count ${plural(D.before[a], "one")} before the first mark and ${D.before[b]} before the second: the word ${n ? "**is** in this string" : "isn't in this string"}.`;
      }
      return [`Eight strings lie next to each other in one long text, all with a colour of their own. We look for the word ${w} at every place of this text, no matter where a string ends.`,
        `A thread takes care of 8 places, such as ${8 * D.t} to ${Math.min(N, 8 * D.t + 8) - 1} for thread ${D.t}. Since a match may begin at the last of them, it loads 16 characters.`,
        `A shift gives us the 8 characters that begin at any of these places. ${len > 8 ? `The word has ${len}, so we compare the first 8 and check the other ${len - 8} only if these agree.` : len === 8 ? "A single comparison is then enough." : `After a mask has removed the last ${8 - len} (pale), a single comparison is enough.`}`,
        `All threads work in the same way and write a bit for every place. The word begins at **${word(D.before[N])} ${D.before[N] === 1 ? "place" : "places"}** of the text.`,
        "As with the rows that stay, a scan then tells us how many ones come before a place.",
        `A string has two marks: its first place, and the place behind the last possible match. If their numbers differ, the word is in it.${D.over.length ? ` The ${D.over.length === 1 ? "yellow match crosses a border and doesn't" : `${word(D.over.length)} yellow matches cross a border and don't`} count.` : ""}`][f.step];
    }
    const F_ = () => [{ step: 0, hold: 3 }, { step: 1, hold: 4.6 }, { step: 2, hold: 7.4 }, { step: 3, hold: 4 }, { step: 4, hold: 4 }, { step: 5, hold: 6 }];
    player = film(fig, F_(), 1000, draw, say);
    tools(ui).toggle("Word", WORDS.map((w) => [w, w]), find, (w) => { find = w; search(); change(player, F_(), player.i >= 4 ? 5 : Math.min(2, player.i)); });
    pointing(board, () => player, /^p\d+$/, (k) => draw(k == null ? player.frames[player.i] : { step: 5, one: +k.slice(1) }, true));
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- fused-query */
  /* The megabytes are counted for the query of the chapter, with 60 million rows and the days of one year. Each point is one of them, and
     the widths of the arrows, the points and the two bars have the same scale in both views. The words, the join and the groups need only
     a few megabytes, so they have thin arrows, and the counter leaves them out. */
  register("fused-query", (fig) => {
    const STEPS = [["unpack", 416, 1200], ["filters", 510, 15], ["copy", 147, 36], ["words", 0, 0], ["join", 0, 0], ["groups", 0, 0]], MS = MEASURED.operators, ALL = sum(STEPS.map(([, a, b]) => a + b)), ONE = 58;
    let view = "many", player = null, last = null, cloud = null;
    const ui = frame(fig, { title: "From six kernels to a single one", tabs: [["many", "Six kernels"], ["one", "One kernel"]], tab: view, onTab: (v) => { view = v; change(player, films[v]()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 470 : 416, board = new Board(ui, W, H), F = small ? 12 : 13;
    const P = small ? 71 : 142, BX = (i) => (small ? 2 : 4) + P * (i + 0.5), BW = small ? 64 : 124, BY = small ? 28 : 34, BH = small ? 40 : 46, MY = small ? 186 : 196, MH = small ? 26 : 30, SCALE = small ? 0.021 : 0.042;
    // The points of the counter: one for each megabyte, in columns.
    const PT = small ? 5.15 : 5.2, COLS = small ? 82 : 162, ROWS = Math.ceil(ALL / COLS), CX = (W - COLS * PT) / 2, CY = small ? 248 : 262, CH = ROWS * PT, TY = CY + CH + (small ? 44 : 42), TW = COLS * PT, ms = (t) => (TW * t) / sum(MS);
    const tone = (i) => ramp(0.03 + (0.92 * i) / 5), OWN = STEPS.flatMap(([, a, b], i) => [...Array(a).fill([i, 0]), ...Array(b).fill([i, 1])]);
    const arrow = (k, x, y1, y2, w, c, o) => { const up = Math.sign(y2 - y1), head = Math.max(7, w * 0.42), half = Math.max(5, w / 2 + (w > 12 ? 5 : 3)), neck = y2 - up * head; return { k, t: "path", d: `M${x - w / 2} ${y1}L${x - w / 2} ${neck}L${x - half} ${neck}L${x} ${y2}L${x + half} ${neck}L${x + w / 2} ${neck}L${x + w / 2} ${y1}Z`, c: "bd-solid", tone: c, o, g: 0 }; };
    const upX = (i) => BX(i) - BW * 0.27, downX = (i) => BX(i) + BW * 0.2, foot = BY + BH / 2 + 4;
    // Where the points are: at first in the arrow of their step, and when the step is done, in the counter.
    const r = rng(4711), jit = Float32Array.from(range(ALL, () => r())), jit2 = Float32Array.from(range(ALL, () => r()));
    const box = [0, 0, W, H];
    function places(state, part) {
      const x = new Float32Array(ALL), y = new Float32Array(ALL), c = new Float32Array(ALL), size = new Float32Array(ALL), delay = new Float32Array(ALL), first = scan(STEPS.map(([, a, b]) => a + b));
      for (let j = 0; j < ALL; j++) {
        const single = view === "one", [i, way] = OWN[j], there = single ? j < ONE : true, done = single ? state > 0 : i < state || i === state && part === "end";
        c[j] = single ? 6 : i;
        if (!there) { size[j] = 0; x[j] = 0.5; y[j] = 0.5; continue; }
        if (done) { x[j] = (CX + PT * (Math.floor(j / ROWS) + 0.5)) / W; y[j] = (CY + PT * ((j % ROWS) + 0.5)) / H; size[j] = 1; }
        else {
          const [, a, b] = STEPS[i], w = SCALE * (way ? b : a), ax = single ? ONEX : way ? downX(i) : upX(i), ww = Math.max(1, (single ? SCALE * ONE : w) - 3);
          x[j] = (ax + ww * (jit[j] - 0.5)) / W; y[j] = (single || way && b < 100 ? foot + 8 + (MY - MH / 2 - foot - 16) * jit2[j] : around(jit2[j], NY(way))) / H; size[j] = (single ? state === 0 && part === "run" : i === state && part === "run") ? 1 : 0;
        }
        if (single || i === state) { const n = single ? ONE : first[i + 1] - first[i]; delay[j] = ((single ? j : j - first[i]) / n) * 0.7; }
      }
      return { x, y, c, size, delay };
    }
    // The points leave a place for the number in the middle of their arrow.
    const NY = (way) => (foot + MY) / 2 - 8 + (small ? (way ? 9 : -9) : 0);          // on the phone, the two numbers wouldn't fit next to each other
    function around(u, mid) { const gap = small ? 9 : 11, from = foot + 8, up = mid - gap - from, down = MY - MH / 2 - 8 - mid - gap, at = u * (up + down); return at < up ? from + at : mid + gap + at - up; }
    const ONEX = small ? 40 : 60;
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "middle", f: F, ...m }), now = !instant && !(last && last.view === view && last.i === f.i && last.part === f.part), many = view === "many";
      if (!cloud) cloud = new Points(board, box, { palette: [...range(6, tone), "var(--vz-c2)"], size: small ? 3.9 : 4, arc: 0.12 });
      L.push({ k: "mem", t: "area", x: 4, y: MY - MH / 2, w: W - 8, h: MH, r: 7, c: "bd-solid", tone: "var(--vz-c7)", o: 0.2 });
      text("mt", W / 2, MY, small ? "the memory of the GPU" : "the memory of the GPU", { c: "is-strong is-over" });
      const mb = many ? sum(STEPS.slice(0, f.i + (f.part === "end" ? 1 : 0)).map(([, a, b]) => a + b)) : f.i > 0 ? ONE : 0, was = many ? sum(STEPS.slice(0, f.part === "end" ? f.i : f.i).map(([, a, b]) => a + b)) : 0;
      const time = many ? (f.i >= 5 && f.part === "end" ? MEASURED.all : sum(MS.slice(0, f.i + (f.part === "end" ? 1 : 0)))) : f.i > 0 ? MEASURED.query : 0, before = many ? sum(MS.slice(0, f.i)) : 0;
      if (many) STEPS.forEach(([name, a, b], i) => {
        const on = f.i === i, done = f.i > i || on && f.part === "end", o = done || on ? 1 : 0.35;
        L.push({ k: `s${i}`, t: "cell", x: BX(i), y: BY, w: BW, h: BH, r: 9, s: name, f: small ? 12.5 : 15, tone: tone(i), c: on && f.part !== "end" ? "is-f" : "is-c1 is-thick", g: on ? 0.14 : 0, z: on ? 0.8 : 0.4, o: done || on ? 1 : 0.6 });
        L.push(arrow(`u${i}`, upX(i), MY - MH / 2 - 3, foot, a ? SCALE * a : 1.2, tone(i), (a ? 0.42 : 0.55) * o), arrow(`d${i}`, downX(i), foot, MY - MH / 2 - 3, b ? Math.max(1.2, SCALE * b) : 1.2, tone(i), (b ? 0.42 : 0.55) * o));
        if (a && (done || on)) { text(`ua${i}`, upX(i), NY(0), comma(a), { c: "is-num is-over is-strong", f: small ? 12 : 14 }); text(`da${i}`, downX(i) + (b < 100 ? (small ? 13 : 18) : 0), NY(1), comma(b), { c: "is-num is-over is-strong", f: small ? 12 : 14 }); }
      });
      else warp(f, L, text, now);
      // The two bars: what went through the memory, and the time. Both have the same scale in both views.
      text("c1", CX, CY - 14, many ? "between the memory and the cores" : "between the memory and the cores", { a: "start", c: "is-strong" });
      text("c2", CX + TW, CY - 14, nb(`${comma(mb)} MB`), { a: "end", c: `is-num ${many ? "is-strong" : "is-ok"}`, f: small ? 15 : 18, ...(now && mb !== was ? { from: was, time: f.run || 1.4, ease: "lin" } : {}) });
      L.push({ k: "cb", t: "area", x: CX - 2, y: CY - 2, w: TW + 4, h: CH + 4, r: 5, c: "is-soft" }, { k: "tb", t: "area", x: CX - 2, y: TY, w: TW + 4, h: small ? 14 : 16, r: 5, c: "is-soft" });
      text("t1", CX, TY - 13, "time", { a: "start", c: "is-strong" });
      text("t2", CX + TW, TY - 13, nb(`${fixed(time, time && time < 1 ? 2 : 1)} ms`), { a: "end", c: `is-num ${many ? "is-strong" : "is-ok"}`, f: small ? 15 : 18, ...(now && time !== before ? { from: +before.toFixed(1), time: f.run || 1.4, ease: "lin" } : {}) });
      if (many) { const at = scan(MS); MS.forEach((t, i) => { if (f.i > i || f.i === i && f.part === "end") L.push({ k: `b${i}`, t: "area", x: CX + ms(at[i]), y: TY + 1, w: Math.max(1.5, ms(t) - 1), h: small ? 12 : 14, r: 3, c: "bd-solid", tone: tone(i), o: 0.9, ...(now && f.i === i && f.part === "end" ? { time: 1, ease: "lin", start: [CX + ms(at[i]), TY + 1, 0.1, 14] } : {}) }); }); }
      else {
        if (f.i > 0) L.push({ k: "bo", t: "area", x: CX, y: TY + 1, w: ms(MEASURED.query), h: small ? 12 : 14, r: 3, c: "bd-solid", tone: "var(--vz-c2)", o: 0.9, ...(now ? { time: 1, ease: "lin", start: [CX, TY + 1, 0.1, 14] } : {}) });
        // For the comparison: what the six kernels needed.
        const x2 = CX + PT * Math.ceil(ALL / ROWS);
        L.push({ k: "g1", t: "line", x: x2, y: CY - 2, x2, y2: CY + CH + 2, c: "is-bad is-dash", w: 1.6, g: 0 });
        text("g2", x2 - 10, CY + CH / 2, small ? `six kernels: ${comma(ALL)} MB` : `with six kernels: ${comma(ALL)} MB`, { a: "end", c: "is-num is-bad", f: small ? 12.5 : 14 }); text("g3", CX + TW - 10, TY + (small ? 28 : 30), `${small ? "" : "with "}six kernels: ${fixed(MEASURED.all, 1)} ms`, { a: "end", c: "is-num is-bad", f: small ? 12.5 : 14 });
      }
      // The points fly from the arrows of this step into the counter.
      if (now && f.part === "end" || now && !many && f.i === 1) { cloud.set(places(many ? f.i : 0, "run"), { instant: true }); cloud.set(places(f.i, "end"), { time: 1.6, lit: 0.4 }); }
      else cloud.set(places(f.i, f.part), { instant: !now, time: 0.5 });
      board.draw(L, instant);
      last = { ...f, view };
      ui.setCaption(say(f));
    }
    /* ONE kernel: a warp takes 32 rows at a time through the conditions. The rows are drawn with the shares of the query: the header says
       that all days are right, 27 % of the rows have the right discount, and 8 % of these have a product with the word. */
    const LANES = small ? 16 : 32, q = rng(29), GROUPS = range(7, (g) => range(32, () => { const a = q() < 0.2725; return { discount: a, product: a && q() < [0.12, 0.02, 0.2, 0.02, 0.12, 0.05, 0.15][g] }; }));
    const LEVELS = [["day", "is-c5"], ["discount", "is-c3"], ["product", "is-c1"], ["price · quantity", "is-c0"], ["sum", "is-c2"]];
    function warp(f, L, text, now) {
      const x0 = small ? 96 : 190, p = (W - x0 - 14) / LANES, y0 = small ? 26 : 26, lh = small ? 27 : 29, g = f.g, rows = g == null ? null : GROUPS[g].slice(0, LANES), any = rows && rows.some((v) => v.product);
      L.push({ k: "box", t: "area", x: 4, y: 6, w: W - 8, h: foot + (small ? 86 : 92), r: 10, c: "is-soft is-line" });
      L.push(arrow("u", ONEX - (small ? 24 : 36), MY - MH / 2 - 3, foot + (small ? 98 : 104) - 6, SCALE * ONE, "var(--vz-c2)", 0.9));
      if (f.i > 0) text("ua", ONEX - (small ? 14 : 24), MY - MH / 2 - 9, `${ONE} MB`, { a: "start", c: "is-num is-ok is-over", f: small ? 12 : 14 });
      LEVELS.forEach(([name, c], i) => {
        const y = y0 + lh * i;
        const two = small && name.split(" · ");
        if (two && two[1]) { text(`l${i}`, x0 - 12, y - 6, `${two[0]} ·`, { a: "end", c: `is-code ${c}`, f: 12 }); text(`l${i}b`, x0 - 12, y + 7, two[1], { a: "end", c: `is-code ${c}`, f: 12 }); }
        else text(`l${i}`, x0 - 12, y, name, { a: "end", c: `is-code ${c}`, f: small ? 12 : 13.5 });
        range(LANES, (l) => {
          const v = rows && rows[l], ok = v && [true, v.discount, v.product, v.product, v.product][i], used = v && [true, true, v.discount, any, any][i];
          L.push({ k: `w${i}-${l}`, t: "cell", x: x0 + p * (l + 0.5), y, w: p - (small ? 2.5 : 3), h: lh - 8, r: 3.5, c: ok ? `${c} is-f` : used ? "" : "is-slot", g: ok && i === 4 ? 0.2 : 0, z: ok ? 0.4 : 0, o: ok ? 1 : used ? 0.5 : 0.35, delay: now ? 0.26 * i : 0 });
        });
      });
    }
    function say(f) {
      if (view === "one") return f.i > 0 ? `The kernel reads only **${ONE} MB** and writes nothing but the 25 sums. The whole query takes **${fixed(MEASURED.query, 2)} ms**, compared to ${fixed(MEASURED.all, 1)} ms with six kernels.`
        : f.g == null ? `A single kernel does everything now. A warp takes 32 rows at a time through the whole query, with every lane keeping its row in registers.${small ? " (You can see 16 of the 32 lanes.)" : ""}`
        : f.g > 1 ? "The price and the quantity are loaded only if at least one of the 32 rows still needs them. Otherwise, the warp simply goes on to the next ones."
        : GROUPS[f.g].slice(0, LANES).some((v) => v.product) ? "From the header, the warp already knows that all days are right. A row with the wrong discount or product drops out, and only the remaining ones reach the sum." : "No row has the right product this time. The warp doesn't even load the price and the quantity but turns to the next 32 rows.";
      if (f.i === 5) return `Together, the kernels move about **2,300 MB**, and the query takes **${fixed(MEASURED.all, 1)} ms**. The last three steps are so small that we haven't even counted their megabytes.`;
      return { unpack: f.part === "end" ? `It reads only 416 MB but writes 1,200 MB of unpacked numbers. This step alone takes ${fixed(MS[0], 1)} ms, more than half of the whole time.` : "The first kernel unpacks the five columns. A point stands for a megabyte, and the wider an arrow, the more of them pass through it.",
        filters: "The filters read the days and the discounts all over again. What they write is tiny by comparison: two bitmaps.", copy: "The copy needs the other three columns, but only the parts in which a row is selected.",
        words: "The search for the word merely reads the names of the 200,000 products.", join: "The join has little to read, as only 2.3 million rows are left." }[STEPS[f.i][0]];
    }
    const films = {
      many: () => STEPS.flatMap(([, a], i) => (a ? [{ i, part: "run", hold: i ? 1.6 : 3.4 }, { i, part: "end", run: 1.6, hold: i ? 3.4 : 4.4 }] : [{ i, part: "end", run: 0.5, hold: i === 5 ? 6 : 1.9 }])),
      one: () => [{ i: 0, hold: 3.4 }, ...range(6, (g) => ({ i: 0, g, hold: g < 2 ? 4 : 1.9 })), { i: 1, g: 6, part: "end", hold: 6 }],
    };
    player = film(fig, films.many(), 1000, draw, say);
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- skip-blocks */
  /* The days are drawn with the same generator as in cpp/week47/columns.cpp, so the number of blocks for a range of days is exactly the one
     of the benchmark, for example 8,396 for the days 1000 to 1364. BYTES has what the kernel loads for one block on average if it asks before
     each column. This was counted for these days. */
  register("skip-blocks", (fig) => {
    const ROWS = 60e6, BLOCKS = Math.ceil(ROWS / 1024), DAYS = 2556, HEADER = 12, ORDER = ["day", "discount", "product", "price", "quantity"], BITS = { day: 0.14, product: 28.09, quantity: 6.09, price: 17.09, discount: 4.09 };
    const BYTES = { discount: 524, product: 3596, quantity: 774, price: 1882 }, FULL = { discount: 524, product: 3596, quantity: 780, price: 2188 };
    const until = (() => {
      const M = (1n << 64n) - 1n, unit = (i) => { let z = (0xD1B54A32D192ED03n + (BigInt(i) + 1n) * 0x9E3779B97F4A7C15n) & M; z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & M; z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & M; return Number((z ^ (z >> 31n)) >> 11n) / 2 ** 53; };
      return scan(range(DAYS, (d) => (d % 7 < 5 ? 1 : 1.7) * (1 + 0.4 * Math.sin((2 * Math.PI * d) / 365.25)) * (0.7 + 0.6 * unit(d ^ 0xDA))));
    })();
    const first = (d) => Math.max(0, Math.ceil((until[d] / until[DAYS]) * ROWS - 0.5));        // the first row with this day
    const change_ = range(DAYS).filter((d) => d && first(d) % 1024).length;                    // the blocks with two days: these have words with one bit for each row
    let low = 1000, high = 1365, headers = true, ask = true, player = null, last = null, note = null, field = null, loads = null;
    const span = () => { const a = first(low), b = first(high); return a >= b ? [0, 0] : [Math.floor(a / 1024), Math.floor((b - 1) / 1024) + 1]; };
    const megabytes = (n) => { const per = (q) => sum(Object.values(q)); return (headers ? HEADER * BLOCKS + n * per(ask ? BYTES : FULL) : 5 * HEADER * BLOCKS + 128 * change_ + (ask ? n : BLOCKS) * (per(ask ? BYTES : FULL) - 4 * HEADER)) / 1e6; };

    const ui = frame(fig, { title: "Blocks that the kernel can skip" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 440 : 426, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const X0 = small ? 64 : 84, BW = W - X0 - 8, SC = small ? 1.9 : 2, GAP = 6, X = (b) => X0 + (BW * b) / BLOCKS, TOP = 40, XD = (d) => X(first(d) / 1024), dayAt = (x) => { const share = clamp((x - X0) / BW, 0, 1) * until[DAYS]; let d = 0; while (d < DAYS && until[d] < share) d++; return d; };
    const tall = (n) => Math.max(1.8, SC * BITS[n]), gap = (n) => (n === "day" ? 11 : GAP), bandY = {}; ORDER.reduce((y, n) => { bandY[n] = y; return y + tall(n) + gap(n); }, TOP);
    const FOOT = TOP + sum(ORDER.map((n) => tall(n) + gap(n)));
    // One block: 32 steps with 32 lanes. 279 of its 1,024 rows have the right discount, 23 of these have a product with the word, and they are in 16 steps.
    const SX = small ? 7.7 : 11.6, SY = small ? 4.9 : 5.1, THICK = SY - (small ? 1.3 : 1.4), FX = small ? 8 : X0, FY = FOOT + (small ? 64 : 54), LX = small ? 266 : 520, LP = small ? 30 : 66;
    const rows = (() => { for (let seed = 1; ; seed++) { const r = rng(seed), d = V.kit.shuffle(range(1024), r).slice(0, 279), keep = new Set(d.slice(0, 23)); if (new Set([...keep].map((i) => i >> 5)).size === 16) { const s = new Uint8Array(1024); d.forEach((i) => { s[i] = keep.has(i) ? 2 : 1; }); return s; } } })();
    const useful = range(32).filter((s) => range(32).some((l) => rows[32 * s + l] === 2));
    function block() {
      const e = [], k = [], a = [], b = [], add = (x, y, w, kind, t) => { e.push(x, y, x + w, y); k.push(kind); a.push(t); b.push(t + 0.25); }, w = SX - THICK - 1.3, T = 33;
      for (let s = 0; s < 32; s++) for (let l = 0; l < 32; l++) { const x = FX + SX * l + THICK / 2 + 0.6, y = FY + SY * (s + 0.5), q = rows[32 * s + l]; add(x, y, w, 0, -1); if (q) add(x, y, w, 1, s); if (q === 1) add(x, y, w, 2, s + 0.45); if (q === 2) add(x, y, w, 3, s + 0.45); }
      field.set({ ends: Float32Array.from(e), kind: Uint8Array.from(k), from: Float32Array.from(a.map((t) => t / T)), to: Float32Array.from(b.map((t) => t / T)) });
      const e2 = [], k2 = [], a2 = [], b2 = [];
      ORDER.forEach((n, c) => { for (let s = 0; s < 32; s++) { const x = LX + LP * c + 2, y = FY + SY * (s + 0.5), wide = LP - (small ? 6 : 12), used = n === "day" ? !headers : n === "discount" || n === "product" || !ask || useful.includes(s); for (const [kind, t] of [[0, -1], ...(used ? [[1 + c, s + 0.1 * c]] : [])]) { e2.push(x, y, x + wide, y); k2.push(kind); a2.push(t / T); b2.push((t + 0.25) / T); } } });
      loads.set({ ends: Float32Array.from(e2), kind: Uint8Array.from(k2), from: Float32Array.from(a2), to: Float32Array.from(b2) });
    }
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "end", f: F, ...m }), now = !instant && last !== null && last !== f.step, [b0, b1] = span(), n = b1 - b0;
      if (!field) { field = new Lines(board, [[mix("var(--vz-c7)", 20), THICK], ["var(--vz-c3)", THICK], [mix("var(--vz-c7)", 62), THICK + 0.9], ["var(--vz-c2)", THICK]], { fade: 0.004, order: true }); loads = new Lines(board, [[mix("var(--vz-c7)", 14), THICK], ...ORDER.map((q) => [TONE[q], THICK])], { fade: 0.004 }); }
      if (!last || f.fresh) block();
      board.clock(f.step >= 2 ? 1 : 0, now && f.step === 2 ? 9 : 0);
      // The five columns. What the kernel reads is bright.
      ORDER.forEach((name) => {
        const y = bandY[name], h = tall(name), c = TONE[name], on = f.step >= 1, all = !headers && !ask, part = name === "day" ? 1 : ask ? BYTES[name] / FULL[name] : 1;
        text(`l${name}`, X0 - 10, y + h / 2, name, { c: `is-code ${COLUMN[name]}`, f: small ? 11.5 : 13 });
        L.push({ k: `d${name}`, t: "area", x: X0, y, w: BW, h, r: Math.min(2, h / 2), c: "bd-solid", tone: c, o: name === "day" ? 1 : 0.17 });
        if (name !== "day" && on && (n || all)) { const x1 = all ? X0 : X(b0), x2 = all ? X0 + BW : Math.max(X(b0) + 1.5, X(b1)); L.push({ k: `r${name}`, t: "area", x: x1, y: y + h * (1 - part), w: x2 - x1, h: h * part, r: 1, c: "bd-solid", tone: c, g: 0.05, ...(now && f.step === 1 ? { start: [x1, y + h, x2 - x1, 0.1], time: 0.7 } : {}) }); }
      });
      if (!headers) L.push({ k: "all", t: "area", x: X0, y: TOP - 5, w: BW, h: FOOT - TOP + 5, r: 4, c: "is-line is-cur" });
      range(6, (i) => 500 * i).forEach((d) => text(`x${d}`, XD(d), FOOT + 8, comma(d), { a: d ? "middle" : "start", c: "is-tick", f: small ? 11 : 12 }));
      for (const [k, d, v] of [["lo", low, low], ["hi", high, high - 1]]) {
        const x = XD(d), lw = small ? 44 : 50, off = k === "lo" ? -lw / 2 : lw / 2, cx = clamp(x + off, k === "lo" ? X0 - 20 : X0 + lw, k === "lo" ? W - 6 - 1.5 * lw : W - 4 - lw / 2);
        L.push({ k: `v${k}`, t: "line", x, y: 28, x2: x, y2: FOOT - 2, c: "is-cur", w: 1.8, g: 0, z: 0.9 }, { k: `k${k}`, t: "cell", x: cx, y: 17, w: lw, h: 22, r: 8, s: comma(v), f: small ? 12 : 13, c: "is-cur is-f", g: 0.08, z: 0.9 });
        L.push({ k, t: "area", x: cx - lw / 2 - 2, y: 2, w: lw + 4, h: 32, r: 6, c: "is-soft is-grab", o: 0.01, say: `${k === "lo" ? "first" : "last"} day: ${v}` });
        if (!small) L.push({ k: `${k}2`, t: "area", x: x - 7, y: 34, w: 14, h: FOOT - 36, r: 4, c: "is-soft is-grab", o: 0.01, say: `${k === "lo" ? "first" : "last"} day: ${v}` });
      }
      // One block.
      const show_ = f.step >= 2;
      text("bt", FX, FY - (small ? 12 : 14), small ? "one block, 1,024 rows" : "one block with 1,024 rows", { a: "start", c: "is-strong", f: small ? 12 : 14 });
      if (show_) text("bs", FX + 32 * SX, FY - (small ? 12 : 14), "23 rows stay", { c: "is-ok", f: small ? 12 : 13, delay: now && f.step === 2 ? 8 : 0 });
      if (!small) { text("s0", FX - 10, FY + SY / 2 + 2, "step 1", { c: "is-tick", f: 12 }); text("s1", FX - 10, FY + SY * 31.5 - 2, "32", { c: "is-tick", f: 12 }); }
      ORDER.forEach((name, c) => {
        const times = name === "day" ? (headers ? 0 : 32) : name === "discount" || name === "product" || !ask ? 32 : useful.length;
        text(`h${name}`, LX + LP * (c + 0.5) - (small ? 3 : 4), FY - (small ? (c % 2 ? 26 : 12) : 14), name, { a: "middle", c: `is-code ${COLUMN[name]}`, f: small ? 11 : 12 });
        if (!small) text(`u${name}`, LX + LP * (c + 0.5) - 4, FY + SY * 32 + 10, show_ ? `${times}` : "", { a: "middle", c: "is-num is-strong", f: 13 });
      });
      if (!small) text("lt", LX - 12, FY + SY * 32 + 10, "steps that load it", { f: 12.5 });
      board.draw(L, instant);
      last = f.step;
      const mb = megabytes(n), steps = 32 * (headers ? n : BLOCKS);
      show([["blocks in the range", comma(n)], ["steps of 32 rows", f.step >= 1 ? comma(steps) : "?", headers || f.step < 1 ? "" : "is-bad"], ["read", f.step >= 1 ? nb(`${comma(Math.round(mb))} of 416 MB`) : "?", f.step < 1 ? "" : mb < 200 ? "is-ok" : "is-bad"]]);
      ui.setCaption(note || say(f));
    }
    function say({ step }) {
      const [b0, b1] = span(), n = b1 - b0;
      return [headers ? `The sales are sorted by day, and the header of a block tells us which days it contains. The kernel therefore starts with all ${comma(BLOCKS)} headers, which take up only 0.7 MB.` : "The sales are sorted by day, and the headers would tell us which days a block contains. This time, the kernel ignores them.",
        headers ? `Only **${plural(n, "block")}** ${n === 1 ? "contains" : "contain"} a day in the range. The kernel skips all the others without loading anything else from them.` : `Only **${plural(n, "block")}** ${n === 1 ? "contains" : "contain"} a day in the range, but without the headers, the kernel goes through all ${comma(BLOCKS)} of them.`,
        "A warp goes through such a block in 32 steps of 32 rows. The discount removes most of them and the join most of the rest (grey), until only the green ones are left.",
        `${ask ? `The price and the quantity are loaded only in the ${useful.length} steps that still have a row left.` : "All columns are loaded in every step, even if none of its rows is left."} All in all, the kernel reads **${comma(Math.round(megabytes(n)))} of 416 MB**.`][step];
    }
    const scenes = [{ step: 0, hold: 4.4 }, { step: 1, hold: 4.4 }, { step: 2, hold: 11 }, { step: 3, hold: 5 }];
    player = film(fig, scenes, 1000, draw, say);
    const year = () => low === 1000 && high === 1365;
    function settle(text) { note = text; swap(player, scenes.map((q) => ({ ...q, fresh: true }))); note = null; }
    function switched() {
      const [b0, b1] = span(), n = b1 - b0, mb = Math.round(megabytes(n)), h = headers, a = ask, base = (headers = ask = true, megabytes(n)); headers = h; ask = a;
      const more = Math.round(megabytes(n) - base);
      settle(h && a ? null : !h && !a ? `The kernel now reads everything, all ${comma(mb)} MB of it. Even at full speed, the memory needs ${fixed(mb / MEASURED.memory, 1)} ms for this.`
        : !h ? `Without the headers, the warps must look at the days of all ${comma(BLOCKS)} blocks. That's only ${more} MB more but ${n ? `${fixed(BLOCKS / n, BLOCKS / n < 3 ? 1 : 0)} times as many steps` : "a large number of steps"}${year() ? `, and the query takes ${fixed(MEASURED.blind, 1)} ms rather than ${fixed(MEASURED.query, 2)} ms` : ""}.`
          : `A warp now loads all columns in every step, whether or not a lane needs them. That's only ${more} MB more: a word contains the numbers of several steps, so most of them were loaded anyway.`);
    }
    const ui2 = tools(ui);
    ui2.toggle("Look at the headers", [[true, "yes"], [false, "no"]], headers, (v) => { headers = v; switched(); });
    ui2.toggle("Ask before every column", [[true, "yes"], [false, "no"]], ask, (v) => { ask = v; switched(); });
    board.drag((k, x, y, phase) => {
      if (phase === "start") { player.touched = true; player.pause(); return; }
      if (phase === "end") return;
      const d = dayAt(x);
      if (k.startsWith("lo")) low = clamp(d, 0, high - 1); else high = clamp(d, low + 1, DAYS);
      const [b0, b1] = span(), n = b1 - b0;
      settle(`${plural(n, "block")} ${n === 1 ? "contains" : "contain"} a day from ${comma(low)} to ${comma(high - 1)}, which is ${percent(n / BLOCKS, n / BLOCKS < 0.1 ? 1 : 0)} of all blocks. The kernel reads **${comma(Math.round(megabytes(n)))} MB**.`);
    });
    if (reduced.matches) player.go(scenes.length - 1, true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------- compile-or-not */
  /* The formula of the bonus section with its 11 steps, and one row: day 1200, discount 5, price 4,990, quantity 3. The values of the two
     registers are calculated step by step. The times in the chart are linear in the number of rows, from the ones for 60 million. */
  register("compile-or-not", (fig) => {
    const ROW = { day: 1200, discount: 5, price: 4990, quantity: 3 };
    // Each step: its register, what it does, its sign, the code of the kernel, and the calculation.
    const STEPS = [
      [0, "1000 ≤ day", "≤", "r0 = day[row] >= 1000;", () => +(ROW.day >= 1000)], [1, "day < 1365", "<", "r1 = day[row] < 1365;", () => +(ROW.day < 1365)], [0, "r0 and r1", "and", "r0 = r0 & r1;", (r) => r[0] & r[1]],
      [1, "4 ≤ discount", "≤", "r1 = discount[row] >= 4;", () => +(ROW.discount >= 4)], [0, "r0 and r1", "and", "r0 = r0 & r1;", (r) => r[0] & r[1]], [1, "discount < 7", "<", "r1 = discount[row] < 7;", () => +(ROW.discount < 7)], [0, "r0 and r1", "and", "r0 = r0 & r1;", (r) => r[0] & r[1]],
      [1, "100 − discount", "−", "r1 = 100 - discount[row];", () => 100 - ROW.discount], [0, "r0 × r1", "×", "r0 = r0 * r1;", (r) => r[0] * r[1]], [1, "price × quantity", "×", "r1 = price[row] * quantity[row];", () => ROW.price * ROW.quantity], [0, "r0 × r1", "×", "r0 = r0 * r1;", (r) => r[0] * r[1]],
    ];
    const regs = [[null, null]]; STEPS.forEach(([to, , , , f]) => { const r = [...regs[regs.length - 1]]; r[to] = f(r); regs.push(r); });
    const N = STEPS.length, WAYS = [["kernels", "11 kernels", "is-bad", 0, MEASURED.kernels], ["interpreter", "an interpreter", "is-c3", 0, MEASURED.interpreter], ["compiled", "a compiled kernel", "is-ok", MEASURED.compiler, MEASURED.compiled]];
    let view = "kernels", runs = 4, rows = 60e6, player = null, last = null, note = null;
    const ui = frame(fig, { title: "Three ways to run a query", tabs: WAYS.map(([k, name]) => [k, name[0].toUpperCase() + name.slice(1)]), tab: view, onTab: (v) => { view = v; change(player, film_()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 566 : 428, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const total = ([, , , once, each], r, n = rows) => once + (each * r * n) / 60e6, best = (r) => [...WAYS].sort((a, b) => total(a, r) - total(b, r))[0];
    const time = (t) => nb(t >= 1000 ? `${fixed(t / 1000, t < 9950 ? 1 : 0)} s` : `${fixed(t, t < 9.95 ? 1 : 0)} ms`), million = (n) => (n >= 1e9 ? "1 billion" : `${comma(Math.round(n / 1e6))} million`);
    // The tree. Each step has its place [x, y]; the steps with a column are boxes, and the others have only their sign.
    const LW = small ? 430 : 520, TX = (x) => (small ? (x * 430) / 520 : x), TY = (d) => 18 + (small ? 25 : 33) * d;
    const NODE = [[58, 5], [168, 5], [113, 4], [226, 4], [170, 3], [284, 3], [227, 2], [348, 2], [287, 1], [424, 1], [356, 0]].map(([x, d]) => [TX(x), TY(d)]), KIDS = { 2: [0, 1], 4: [2, 3], 6: [4, 5], 8: [6, 7], 10: [8, 9] };
    const NAME = { 0: "day", 1: "day", 3: "discount", 5: "discount", 7: "discount", 9: "price" };
    const BOX = small ? 196 : 224;                        // the upper end of the part below the tree
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), i = f.i, now = !instant && !(last && last.view === view && last.i === f.i), done = i > N, at = Math.min(i, N), r = regs[at];
      // The tree of the formula. The present step is bright, and the ones before it are green.
      Object.entries(KIDS).forEach(([p, list]) => list.forEach((c) => L.push({ k: `e${c}`, t: "line", x: NODE[p][0], y: NODE[p][1] + 9, x2: NODE[c][0], y2: NODE[c][1] - 10, c: c < at || done ? "is-ok" : "", w: 1.4, g: 0, o: c < at ? 0.9 : 0.6 })));
      STEPS.forEach(([, what, sign], q) => {
        const leaf = !(q in KIDS), [x, y] = NODE[q], me = q === at - 1 && !done;
        L.push({ k: `n${q}`, t: "cell", x, y, w: leaf ? (small ? 8 : 9) * what.length * 0.78 + 14 : sign === "and" ? 38 : 30, h: small ? 20 : 22, r: 8, s: leaf ? what : sign, f: small ? 11.5 : 13, c: me ? "is-cur is-f" : q < at ? "is-ok" : "", ...(leaf && !me && q >= at ? { tone: TONE[NAME[q]], c: "is-c1" } : {}), g: me ? 0.14 : 0, z: me ? 0.8 : 0.3 });
      });
      if (!small) { text("rw", 6, 14, "one row:", { c: "is-strong", f: 13 }); Object.entries(ROW).forEach(([k, v], q) => { text(`rk${q}`, 6, 34 + 18 * q, k, { c: `is-code ${COLUMN[k]}`, f: 12.5 }); text(`rv${q}`, 112, 34 + 18 * q, comma(v), { a: "end", c: "is-num", f: 13 }); }); }
      ({ kernels, interpreter, compiled })[view](f, L, text, { i, at, done, r, now });
      plot(L, text, now);
      board.draw(L, instant);
      last = { ...f, view };
      const win = best(runs);
      show(WAYS.map((w) => [w[1], time(total(w, runs)), w === win ? "is-ok" : ""]));
      ui.setCaption(note || say(f));
    }
    const sign = (q) => STEPS[q][2], value = (v) => (v == null ? "?" : comma(v));
    /* 1. Eleven kernels: the row goes up into each of them, and its result goes down into a new column. */
    function kernels(f, L, text, { at, done, now }) {
      const p = (LW - 8) / N, X = (q) => 4 + p * (q + 0.5), KY = BOX + (small ? 18 : 26), MY = BOX + (small ? 96 : 130), kw = p - (small ? 4 : 4.5);
      L.push({ k: "mem", t: "area", x: 2, y: MY - (small ? 20 : 28), w: LW - 4, h: small ? 58 : 84, r: 8, c: "bd-solid", tone: "var(--vz-c7)", o: 0.16 });
      text("mt", LW / 2, MY + (small ? 26 : 40), `the memory: every kernel writes ${comma(Math.round((rows * 8) / 1e6))} MB`, { a: "middle", c: "is-strong", f: F });
      range(N, (q) => {
        const did = q < at, me = q === at - 1 && !done;
        L.push({ k: `k${q}`, t: "cell", x: X(q), y: KY, w: kw, h: small ? 24 : 32, r: 7, s: sign(q), f: small ? 11.5 : 14, c: me ? "is-cur is-f" : did ? "is-cur" : "", g: me ? 0.14 : 0, z: 0.5, o: did ? 1 : 0.6 });
        L.push({ k: `c${q}`, t: "cell", x: X(q), y: MY, w: kw, h: small ? 26 : 38, r: 5, s: did ? (regs[q + 1][STEPS[q][0]] > 99999 ? (small ? "1.4M" : "1.42 M") : small ? String(regs[q + 1][STEPS[q][0]]) : comma(regs[q + 1][STEPS[q][0]])) : "", f: small ? 10.5 : 11.5, c: did ? "is-c3" : "is-slot", g: 0, z: 0.3, delay: now && me ? 0.3 : 0 });
        const y1 = KY + (small ? 14 : 18), y2 = MY - (small ? 15 : 21);
        if (did) L.push({ k: `d${q}`, t: "line", x: X(q), y: y1, x2: X(q), y2, c: "is-bad", w: small ? 2 : 3, head: small ? 6 : 8, g: me ? 0.08 : 0, o: me ? 1 : 0.7, start: [X(q), y1], time: 0.3 });
        if (did && q < N - 1 && (at > q + 1 || done)) L.push({ k: `u${q}`, t: "line", x: X(q) + kw * 0.25, y: y2, x2: X(q + 1) - kw * 0.2, y2: y1, c: "is-bad", w: small ? 2 : 3, head: small ? 6 : 8, g: 0, o: 0.7, start: [X(q) + kw * 0.25, y2], time: 0.3 });
      });
    }
    const listX = 4, listW = small ? 226 : 270, LH = small ? 15.6 : 17.4, line = (q) => BOX + (small ? 6 : 12) + LH * (q + 0.5);
    function list(L, text, at, done, code) {
      L.push({ k: "ls", t: "area", x: listX, y: line(0) - LH / 2 - 5, w: listW, h: LH * N + 10, r: 8, c: "bd-solid", tone: "var(--vz-c7)", o: 0.12 });
      if (at && !done) L.push({ k: "lc", t: "area", x: listX + 3, y: line(at - 1) - LH / 2 + 0.5, w: listW - 6, h: LH - 1, r: 4, c: "is-cur" });
      STEPS.forEach(([to, what, , c], q) => { const me = q === at - 1 && !done, s = code ? (small ? c.replaceAll("[row]", "[i]") : c) : `r${to} = ${what}`; text(`t${q}`, listX + (small ? 26 : 32), line(q), s, { c: `is-code ${me ? "is-strong" : ""}`, f: small ? 11 : 12, o: me || q < at || done || code ? 1 : 0.6 }); text(`tn${q}`, listX + (small ? 20 : 25), line(q), String(q + 1), { a: "end", c: "is-tick", f: small ? 10.5 : 11 }); });
    }
    function registers(L, text, r, at, done, x, y) {
      const w = small ? 88 : 112;
      range(2, (q) => { const hot = at > 0 && !done && STEPS[at - 1][0] === q; text(`gn${q}`, x, y + (small ? 32 : 38) * q, `r${q}`, { a: "end", c: "is-code is-strong" }); L.push({ k: `g${q}`, t: "cell", x: x + 8 + w / 2, y: y + (small ? 32 : 38) * q, w, h: small ? 26 : 30, r: 7, s: value(r[q]), f: small ? 13 : 15, c: `is-mono ${done && q === 0 ? "is-ok is-f" : hot ? "is-cur is-thick" : ""}`, g: hot || done && q === 0 ? 0.12 : 0, z: 0.4 }); });
    }
    /* 2. An interpreter: for each step, a lane reads what to do, finds the operation, and calculates. */
    function interpreter(f, L, text, { i, at, done, r, now }) {
      list(L, text, at, done, false);
      const x = small ? 326 : 398, w = small ? 168 : 210, y0 = BOX + (small ? 18 : 24), dy = small ? 30 : 36;
      ["read the step", "find the operation", "calculate"].forEach((s, q) => { const on = at > 0 && !done; L.push({ k: `o${q}`, t: "cell", x, y: y0 + dy * q, w, h: small ? 23 : 27, r: 8, s, f: small ? 12 : 13.5, c: on ? (q < 2 ? "is-c3" : "is-ok") : "", g: 0, z: 0.4, o: on ? 1 : 0.7 }); if (on && now) L.push({ k: `of${at}-${q}`, t: "area", x: x - w / 2 - 2, y: y0 + dy * q - (small ? 13.5 : 15.5), w: w + 4, h: small ? 27 : 31, r: 9, c: "is-line is-cur", delay: 0.12 * q, g: 0.08 }); if (q < 2) L.push({ k: `oa${q}`, t: "line", x, y: y0 + dy * q + (small ? 12 : 14), x2: x, y2: y0 + dy * (q + 1) - (small ? 12 : 14), head: 6, g: 0 }); });
      const xr = x + w / 2 + (small ? 4 : 8);
      L.push({ k: "back", t: "path", d: `M${xr - 6} ${y0 + 2 * dy}H${xr + 4}Q${xr + 10} ${y0 + 2 * dy} ${xr + 10} ${y0 + 2 * dy - 6}V${y0 + 6}Q${xr + 10} ${y0} ${xr + 4} ${y0}H${xr - 4}`, head: 7, c: "" });
      registers(L, text, r, at, done, small ? 262 : 320, y0 + 3 * dy + (small ? 4 : 2));
    }
    /* 3. A compiled kernel: the program writes the text, the compiler makes machine code from it, and the row goes straight through. */
    function compiled(f, L, text, { i, at, done, r, now }) {
      list(L, text, f.part ? 0 : at, done, true);
      const x = small ? 340 : 406, y0 = BOX + (small ? 16 : 22), ready = !f.part, w = small ? 168 : 196;
      L.push({ k: "cc", t: "cell", x, y: y0, w, h: small ? 26 : 30, r: 9, s: `NVRTC, ${fixed(MEASURED.compiler, 0)} ms`, f: small ? 13 : 15, c: f.part === "run" ? "is-c3 is-f" : "is-c3", g: f.part === "run" ? 0.2 : 0, z: 0.5 });
      L.push({ k: "ca", t: "line", x: listX + listW + 3, y: y0, x2: x - w / 2 - 3, y2: y0, head: 7, c: ready || f.part ? "is-c3" : "", w: 2, g: 0 }, { k: "cb", t: "line", x, y: y0 + (small ? 15 : 17), x2: x, y2: y0 + (small ? 34 : 40), head: 7, c: ready ? "is-ok" : "", w: 2, g: 0 });
      text("cm", x, y0 + (small ? 44 : 52), "machine code", { a: "middle", c: ready ? "is-ok" : "", f: small ? 12 : 13 });
      const p = (w - 6) / N, y = y0 + (small ? 62 : 74);
      range(N, (q) => L.push({ k: `m${q}`, t: "cell", x: x - w / 2 + 3 + p * (q + 0.5), y, w: p - 3, h: small ? 18 : 22, r: 3, c: ready ? `is-ok ${q < at || done ? "is-f" : ""}` : "is-slot", g: ready && q === at - 1 && !done ? 0.2 : 0, z: 0.4, delay: now && ready && at === 0 ? 0.03 * q : 0 }));
      registers(L, text, r, at, done, small ? 272 : 328, y + (small ? 34 : 40));
    }
    // The chart: the time of all runs together. Its height fits to the interpreter, so the line of the 11 kernels can leave it.
    function plot(L, text, now) {
      const CXS = small ? { x: 44, y: 412, w: 372, h: 116 } : { x: 590, y: 56, w: 256, h: 292 }, top = 1.08 * Math.max(total(WAYS[1], 20), total(WAYS[2], 20)), e = 10 ** Math.floor(Math.log10(top / 3)), step = e * [1, 2, 5, 10].find((q) => (q * e * 4.5) >= top);
      const yt = []; for (let v = 0; v <= top; v += step) yt.push(v);
      const C = chart({ k: "c", ...CXS, xs: [0, 20], ys: [0, top], xt: [0, 5, 10, 15, 20], yt: [], xname: "" });
      L.push(...C.shapes);
      yt.forEach((v, q) => L.push({ k: `yg${q}`, t: "line", x: CXS.x, y: C.Y(v), x2: CXS.x + CXS.w, y2: C.Y(v), c: "is-hair is-grid" }, { k: `yt${q}`, t: "text", x: CXS.x - 7, y: C.Y(v), s: comma(+(v / (top >= 2000 ? 1000 : 1)).toFixed(1)), a: "end", c: "is-tick", f: small ? 11 : 12 }));
      text("yn", small ? CXS.x - 38 : CXS.x - 34, CXS.y - (small ? 14 : 18), `${top >= 2000 ? "seconds" : "ms"} for all runs, ${million(rows)} rows`, { c: "is-strong", f: small ? 12 : 13 });
      if (runs < 16) text("xn", CXS.x + CXS.w, CXS.y + CXS.h + (small ? 29 : 33), "runs", { a: "end", f: small ? 12 : 12.5 });
      const win = best(runs), HW = small ? 34 : 38, right = CXS.x + CXS.w, foot = CXS.y + CXS.h, high = C.Y(Math.max(...WAYS.map((w) => total(w, runs)).filter((v) => v <= top))), taken = [];
      // The names stand next to their lines, where nothing goes through them. Several places are tried, and the usual one (at r0 runs, above or below) comes first.
      const reach = (w, x) => [x - HW, x + HW].map((q) => C.Y(total(w, clamp((20 * (q - CXS.x)) / CXS.w, 0, 20))));
      const room = (x, y) => Math.min(...WAYS.map((w) => { const p = reach(w, x), lo = Math.min(...p), hi = Math.max(...p); return y < lo ? lo - y : y > hi ? y - hi : 0; }), ...taken.map(([x2, y2]) => (Math.abs(x - x2) < 2 * HW + 6 ? Math.abs(y - y2) - 4 : 99)), Math.abs(x - C.X(runs)) < HW + 6 && y + 9 > high ? 0 : 99);
      function spot(w, r0, up) {
        let least = null;
        for (const side of [1, -1]) for (let r = 2; r <= 18; r += 0.5) {
          const x = C.X(r), p = reach(w, x), y = side === 1 ? Math.min(...p) - 15 : Math.max(...p) + 15;
          if (x - HW < CXS.x + 3 || x + HW > right + 1 || y < CXS.y + 8 || y > foot - 9) continue;
          const cost = 3 * Math.max(0, 14 - room(x, y)) + 0.25 * Math.abs(r - r0) + (side === up ? 0 : 1.5);
          if (!least || cost < least[2]) least = [x, y, cost];
        }
        return least ? least.slice(0, 2) : [right - HW, clamp(C.Y(total(w, 20)) - 15, CXS.y + 9, foot - 10)];
      }
      WAYS.forEach((w) => {
        const [k, name, c, once] = w, end = Math.min(20, ((top - once) / (total(w, 1) - once))), me = k === view, won = w === win;
        L.push({ k: `l${k}`, t: "line", x: C.X(0), y: C.Y(once), x2: C.X(end), y2: C.Y(total(w, end)), c, w: won ? 3.4 : me ? 2.6 : 1.8, g: won ? 0.1 : 0, o: won || me ? 1 : 0.65, z: 0.3 });
        if (total(w, runs) <= top) L.push({ k: `p${k}`, t: "dot", x: C.X(runs), y: C.Y(total(w, runs)), r: won ? 7 : 4.5, c: `${c} is-f`, g: won ? 0.25 : 0, z: 0.8 });
        const [x, y] = k === "kernels" && end < 14 ? [Math.min(C.X(end) + 9 + HW, right - HW), CXS.y + 13] : k === "compiled" ? spot(w, 17, -1) : spot(w, 10.5, 1);
        taken.push([x, y]);
        text(`n${k}`, x, y, name.replace(/^an? | kernel$/g, ""), { a: "middle", c: `${c} is-over`, f: small ? 12 : 13 });
      });
      L.push({ k: "rl", t: "line", x: C.X(runs), y: high, x2: C.X(runs), y2: foot, c: "is-cur", w: 1.4, g: 0 });
      text("rt", clamp(C.X(runs), CXS.x + 18, CXS.x + CXS.w - 22), CXS.y + CXS.h + (small ? 29 : 33), plural(runs, "run"), { a: "middle", c: "is-num is-cur", f: small ? 12 : 13 });
    }
    function say(f) {
      const at = Math.min(f.i, N), done = f.i > N, run = (w) => `**${time((w[4] * rows) / 60e6)}**`;
      if (view === "kernels") return !at ? `Every one of the ${N} steps is a kernel of its own here. It reads its numbers from memory and writes a whole new column of ${comma(Math.round((rows * 8) / 1e6))} MB.`
        : done ? `Our row ends up with the value ${value(regs[N][0])}, after ${N} trips to memory and back. In this way, a run takes ${run(WAYS[0])}.` : "We follow a single row through the formula. Whatever a kernel computes goes to memory, only to be loaded again by the next one.";
      if (view === "interpreter") return !at ? `An interpreter is a single kernel. Its lanes go through the list of ${N} steps and keep all results in two registers.`
        : done ? `Since nothing goes to memory between two steps, a run takes only ${run(WAYS[1])}. What remains is the cost of reading the list, over and over again for every row.` : "At every step, a lane must first find out which operation the list asks for. Only then can it compute anything.";
      return f.part === "text" ? "The program turns every step of the list into a line of C++. Together with the rest of the kernel, these lines form an ordinary string."
        : f.part === "run" ? `NVRTC compiles this string while the program is running. That takes about ${fixed(MEASURED.compiler, 0)} ms, no matter how many rows there are.`
        : done ? `A run takes only ${run(WAYS[2])}, roughly the time that the memory needs to deliver the four columns. A better kernel could hardly be any faster.` : "The result is machine code for this one formula. Since nothing is left of the list, a lane simply computes one step after another.";
    }
    function film_() {
      const steps = range(N, (i) => ({ i: i + 1, hold: i < 3 ? 1.5 : 0.7 }));
      return view === "compiled" ? [{ i: 0, part: "text", hold: 4 }, { i: 0, part: "run", hold: 4 }, { i: 0, hold: 1.8 }, ...steps.map((q) => ({ ...q, hold: q.i < 3 ? 1.1 : 0.4 })), { i: N + 1, hold: 5 }] : [{ i: 0, hold: 3.4 }, ...steps, { i: N + 1, hold: 5 }];
    }
    player = film(fig, film_(), 1000, draw, say);
    const ui2 = tools(ui);
    function settle() {
      const w = best(runs), k = Math.ceil(WAYS[2][3] / ((WAYS[1][4] - WAYS[2][4]) * (rows / 60e6)) + 1e-9);
      note = `With ${million(rows)} rows and ${plural(runs, "run")}, ${w[0] === "kernels" ? "the 11 kernels are" : `${w[1].replace(/^an? /, "the ")} is`} the fastest way, with a total of ${time(total(w, runs))}. The compiler pays off ${k > 1 ? `from run ${comma(k)} on` : "in the very first run"}.`;
      const F2 = film_(); swap(player, F2, F2.length - 1); note = null;
    }
    ui2.slider("Runs", { min: 1, max: 20, value: runs }, (v) => { runs = v; settle(); });
    const rowsAt = (v) => { const n = 10 ** v, e = Math.max(1e6, 10 ** (Math.floor(Math.log10(n * 1.0001)) - 1)); return Math.abs(v - Math.log10(60e6)) < 0.03 ? 60e6 : Math.max(1e6, Math.round(n / e) * e); };
    ui2.slider("Rows", { min: 6, max: 9, step: 0.01, value: Math.log10(rows), format: (v) => million(rowsAt(+v)) }, (v) => { rows = rowsAt(+v); settle(); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });
})();
