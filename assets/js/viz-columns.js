/* Figures for chapter 47: a query on the GPU. The chapter is only in English, and its code is only C++.
   The five columns of the sales have the same colours in all figures: day is blue, product is violet, quantity is pink, price is
   orange, and discount is yellow. What stays is green or bright, and what is out is pale. Red is only for work that is lost: lanes
   that wait, and attempts that fail. The small examples run the algorithms of the chapter in the browser, also after a change by the
   reader. Rows, slots, steps and bytes are counted. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, reduced } = V;
  const { Board, Points, tools, facts, film, swap, plural, comma, fixed, num, nb, range, rng, ramp, chart, curve } = V.kit;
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
    operators: [8.95, 2.42, 2.14, 0.20, 0.71, 0.13], all: 14.7,        // provisional: ms for the steps of the query with the operators of Tasks 1 to 7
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
    const ui = frame(fig, { title: "How do 32 rows become one word?" });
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
      ui.setCaption(note || [`A warp has 32 lanes, and a word of the bitmap has 32 bits. So each lane gets one row of the column \`day\`.${small ? " This picture shows 16 of them." : ""}`,
        "All lanes get their numbers with a single load of 128 bytes. A later day is higher up in the picture. The dashed ones are NULL, and there can be any number.",
        `Each lane compares its number with the range. The answer is yes for the days from ${comma(low)} to ${comma(high - 1)}.`,
        "With `__ballot_sync`, the answers fall into one word. The bit of a row is directly below it, so the lowest bit is on the left.",
        `A row stays if all three words have a 1: its day is in the range, it isn't NULL, and the filters before have kept it. **${word(left, true)} of ${N} rows stay.**`][step]);
    }
    const scenes = range(5, (step) => ({ step, hold: step === 4 ? 3 : 1.4 }));
    player = film(fig, scenes, 2300, draw);
    const settle = (text) => { note = text; swap(player, scenes); note = null; };
    board.pick((k) => {
      const m = /^([hb])(\d+)$/.exec(k), i = m && +m[2];
      if (!m) return;
      if (m[1] === "h") { valid[i] = !valid[i]; settle(valid[i] ? `Row ${i} has a value again, day ${comma(day[i])}. It ${stays(i) ? "stays" : inside(i) ? "doesn't stay, because a filter before has removed it" : "doesn't stay, because its day isn't in the range"}.` : `Now row ${i} is NULL. There's still a number in the column, but its bit in \`valid\` is 0. So the row doesn't stay.`); }
      else { before[i] = !before[i]; settle(before[i] ? `Now the filters before have kept row ${i}. It ${stays(i) ? "stays" : valid[i] ? "still doesn't stay, because its day isn't in the range" : "still doesn't stay, because it's NULL"}.` : `Now a filter before has removed row ${i}. A 0 in this word stays a 0, and this filter can't bring the row back.`); }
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
    const ui = frame(fig, { title: "Where does each row go?", tabs: [["words", "A sum for each word"], ["rows", "A flag for each row"], ["nulls", "The NULL bits"]], tab: view, onTab: (v) => { shares[view === "nulls" ? "nulls" : "words"] = share; view = v; share = shares[v === "nulls" ? "nulls" : "words"]; slider.set(100 * share); over = null; change(player, films[v]); } });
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
      const { L, text, on, place, n, count, first, step } = p, C = small ? 106 : 112, S = small ? 168 : 178, cw = small ? 44 : 64;
      table(p);
      if (step >= 1) range(4, (w) => { const me = over != null && Math.floor(over / PER) === w; text(`c${w}`, mid(w), C, me && on[over] ? `${place[over] - first[w]} of ${count[w]} before it` : String(count[w]), { f: me ? F : small ? 17 : 20, c: `is-num ${hue(w * PER)}`, start: [mid(w), TOP + TALL / 2], time: 0.5, delay: p.fresh && step === 1 ? 0.1 * w : 0 }); });
      if (step >= 1) text("lc", X0, C, "ones", { a: "start", f: small ? 11.5 : 12.5 });
      if (step >= 2) {
        range(4, (w) => {
          const x = mid(w), delay = p.fresh && step === 2 ? 0.35 * w : 0;
          if (w) L.push({ k: `a${w}`, t: "line", x: mid(w - 1) + cw / 2 + 4, y: S, x2: x - cw / 2 - 5, y2: S, head: 8, c: "is-limb", w: 1.6, g: 0, start: [mid(w - 1) + cw / 2 + 4, S], time: 0.3, delay }, { k: `q${w}`, t: "text", x: (mid(w - 1) + x) / 2, y: S - 13, s: `+ ${count[w - 1]}`, f: small ? 12 : 13.5, c: `is-num ${hue((w - 1) * PER)}`, start: [mid(w - 1), C], time: 0.3, delay });
          L.push({ k: `s${w}`, t: "cell", x, y: S, w: cw, h: small ? 28 : 32, r: 8, s: String(first[w]), f: small ? 15 : 17, c: `${hue(w * PER)} is-thick is-mono`, g: 0, z: 0.4, start: [x, S + 8], time: 0.25, delay: delay + (w && delay ? 0.25 : 0) });
        });
        text("ls", X0, S, small ? "sum" : "sum before", { a: "start", f: small ? 11.5 : 12.5 });
      }
      if (step >= 3) range(4, (w) => { if (count[w]) { const a = Z(first[w]) - Q / 2, b = Z(first[w] + count[w] - 1) + Q / 2, y = S + (small ? 14 : 16); L.push({ k: `v${w}`, t: "line", x: mid(w), y: y + 2, x2: (a + b) / 2, y2: OUT - 8, q: [mid(w), y + 0.6 * (OUT - y)], c: hue(w * PER), w: 2, g: 0, o: over == null ? 0.75 : 0.25, head: 8, start: [mid(w), y + 2], time: 0.5 }); } });
      output(p, step >= 3);
      way(p, TOP + TALL + 5);
      if (over != null && on[over] && step >= 2) { const w = Math.floor(over / PER), k = place[over] - first[w]; text("sum", clamp(Z(place[over]), 70, W - 150), OUT - 18, nb(`${first[w]} + ${k} = ${first[w] + k}`), { f: small ? 15 : 18, c: "is-num is-cur is-strong is-over" }); }
      show([["selected rows", `${n} of ${N}`], ["numbers written before the copy", step >= 2 ? 4 : 0, "is-ok"]]);
      ui.setCaption(over != null ? point(p) : [`These are ${N} rows in four words of the bitmap, and the bright ones are selected.${small ? " (A word has only 16 rows here.)" : ""}`, "We count the ones in each word with `__popc`. For this, we don't have to write anything.", "The scan adds them up. So we know for each word how many selected rows are before it. These **four sums** are all that we write.", "The new place of a row is the sum of its word, plus the number of ones below its own bit. All rows go there at once, and they keep their order."][step]);
    }
    function rows(p, f) {
      const { L, text, on, place, n, step, fresh } = p, C = small ? 96 : 102, BASE = small ? 222 : 232, RISE = (small ? 84 : 92) / Math.max(24, n);
      table(p);
      if (step >= 1) range(N, (i) => L.push({ k: `f${i}`, t: "cell", x: X(i), y: C, w: P - (small ? 1 : 1.3), h: 13, r: 1.4, c: on[i] ? `${hue(i)} is-f is-thin` : "is-c7 is-thin", o: on[i] ? 1 : 0.5, g: 0, start: [X(i), TOP + TALL / 2], time: 0.4, delay: fresh && step === 1 ? 0.004 * i : 0 }));
      if (step >= 1) text("lf", X0, C + 19, "a flag for each row", { a: "start", c: "is-tick", f: small ? 11.5 : 12 });
      if (step >= 2) { range(N, (i) => { const h = Math.max(1, RISE * place[i]); L.push({ k: `s${i}`, t: "cell", x: X(i), y: BASE - h / 2, w: P - 0.5, h, r: 0.5, c: on[i] ? `${hue(i)} is-thin is-f bd-flat` : "is-c7 is-thin bd-flat", o: on[i] ? 0.9 : 0.4, g: 0, start: [X(i), BASE, P - 0.5, 0.5], time: 0.4, delay: fresh && step === 2 ? 0.006 * i : 0 }); }); text("ls", X0, BASE + 14, "a sum for each row", { a: "start", c: "is-tick", f: small ? 11.5 : 12 }); }
      output(p, step >= 3);
      way(p, TOP + TALL + 5);
      show([["selected rows", `${n} of ${N}`], ["numbers written before the copy", step === 0 ? 0 : step === 1 ? N : 2 * N, step >= 2 ? "is-bad" : ""]]);
      ui.setCaption(over != null ? point(p) : ["The same rows, and now the simple version.", "It writes a flag for each row: a 1 for each row that stays, and a 0 for all others.", "The scan writes a sum for each row, so for each of them, we know how many selected rows are before it.", `The places are the same as before, but we've written **${2 * N} numbers** for them, and not 4. With 60 million rows, these are 480 MB, and one sum for each word is only 7.5 MB.`][step]);
    }
    function point({ on, place, first }) {
      if (!on[over]) return `Row ${over} isn't selected, so it isn't copied. A click selects it.`;
      const w = Math.floor(over / PER), k = place[over] - first[w];
      return view === "words" ? `Row ${over} is in word ${w}. There ${first[w] === 1 ? "is one selected row" : `are ${first[w]} selected rows`} before this word, and ${k === 1 ? "one" : k || "none"} before it in the same word. So its new place is **${nb(`${first[w]} + ${k} = ${first[w] + k}`)}**.` : `There ${place[over] === 1 ? "is one selected row" : `are ${place[over]} selected rows`} before row ${over}, so its new place is ${place[over]}.`;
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
      show([["selected rows", `${n} of ${N}`], ["atomic operations", step >= 2 ? sum([[0, cut], [cut, n]].map(([a, b]) => (a < b ? Math.min(2, Math.floor((b - 1) / PER) - Math.floor(a / PER) + 1) : 0))) : "?"], ["with one for each row", n]]);
      ui.setCaption(over != null ? (on[over] ? `Row ${over} goes to place ${place[over]}, so its bit goes to word ${Math.floor(place[over] / PER)} of the new bitmap. ${null_[over] ? "The row is NULL, so this is a 0." : "It has a value, so this is a 1."}` : `Row ${over} isn't selected. A click selects it.`) : [`Two blocks have ${N / 2} rows each. A selected row takes its bit of \`valid\` with it, and the dashed ones are NULL.`, "Each block puts its new bits together in its shared memory, where they already have their places in the new words.", `Then each block writes whole words. Its first and its last word can also have bits from the block next to it${mixed ? ", like the one in the yellow frame" : ""}, so these need an atomic \`or\`.${between.length ? ` For a word in between, such as word ${between[0]}, an ordinary store is enough.` : ""}`][step]);
    }
    const films = { words: range(4, (step) => ({ view: "words", step, hold: step === 3 ? 3 : 1.4 })), rows: range(4, (step) => ({ view: "rows", step, hold: step === 3 ? 3 : 1.4 })), nulls: range(3, (step) => ({ view: "nulls", step, hold: step === 2 ? 3.4 : 1.8 })) };
    player = film(fig, films.words, 2100, draw);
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
    const ui = frame(fig, { title: "Divide the strings, or the characters?", tabs: [["strings", "A thread for each string"], ["pieces", "8 characters for each thread"]], tab: view, onTab: (v) => { view = v; over = null; change(player, films[v]()); } });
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
      text("ll", A.x, A.y - 9, f.view === "strings" ? "16 lanes, and each of them has one string" : "16 lanes, and each of them takes every 16th piece", { f: small ? 12 : 13 });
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
      text("lb", A.x, top - 18, "busy lanes in each step", { c: "is-strong", f: small ? 12 : 13 });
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
      ui.setCaption(!run ? `The new text has ${N} strings, and each of them has its own colour. ${long > 120 ? "One of them is much longer than the others." : ""}` : `Each lane copies one character in a step. The short strings are done early, but the warp works until the longest one is done. So only **${percent(busy)}** of the lanes had something to do.`);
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
      show([["steps", f.step >= 3 ? q.steps : f.step === 2 ? SEARCH : "?"], ["busy lanes", f.step >= 3 ? percent(q.busy) : "?", "is-ok"], ["with a thread for each string", nb(`${comma(most)} steps`)]]);
      ui.setCaption(f.piece != null ? `Lane ${p.lane} writes the characters ${comma(p.a)} to ${comma(Math.min(q.total, p.a + 8) - 1)}. ${p.parts.length > 1 ? `They belong to ${word(p.parts.length)} strings, so it needs ${word(p.parts.length)} steps for them.` : "All of them are from one string, so one step is enough."} ${old[p.parts[0].i] % 8 || (p.parts[0].from - q.first[p.parts[0].i]) % 8 ? "It loads two words of the old text, and a shift puts them together." : ""}` : [`Now we divide the new text. It has ${comma(q.total)} characters, and we know this number after the scan.`, `Each piece has 8 characters, so there are ${q.pieces.length} pieces. The lanes take them in turn.`, "First, each lane looks for the string of its first character. This is a binary search in the offsets, and it only takes a few steps.", `Then a lane copies up to 8 characters in a step. The warp is done after **${q.steps} steps**, and not after ${comma(most)}. Below, you can see one of the threads.`][f.step]);
    }
    const instantOf = (f, now) => now, show_ = (c) => (c === " " ? "\u00b7" : c), RX2 = (c, q) => A.x + (A.w / q.total) * c;
    // The piece that is shown at the beginning: the first one after the first round that has two strings.
    const home = (q) => { const i = q.pieces.findIndex((p, j) => j >= N / 2 && p.parts.length > 1); return i < 0 ? 0 : i; };
    const films = { strings: () => [{ view: "strings", step: 0, hold: 1.2 }, { view: "strings", step: 1, hold: 3.4 }], pieces: () => range(4, (step) => ({ view: "pieces", step, hold: step === 3 ? 4 : 1.4 })) };
    player = film(fig, films.strings(), 2200, draw);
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
    const ui = frame(fig, { title: "How long does the table need for its way?" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 442 : 430, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12.5 : 13.5;
    const need = (n) => (n === "day" ? 0.14 : bits(Math.max(0, largest[n] - WAY[n][0])) + HEADER), wide = (n) => (packed ? need(n) : 32), mega = (n) => (ROWS * wide(n)) / 8e6, all = () => sum(NAMES.map(mega));
    const link = () => all() / MEASURED.link, memory = () => all() / MEASURED.memory, DOT = 240;             // MB divided by GB in a second gives ms
    const G = small ? { host: [6, 34, 104, 156], gpu: [176, 34, 248, 156], tab: 16, mem: 188, core: 352, q: 3.3, y: 109 } : { host: [14, 34, 170, 184], gpu: [408, 34, 438, 184], tab: 30, mem: 430, core: 716, q: 3.7, y: 122 };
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
      text("th", G.host[0] + 2, 20, "the host", { c: "is-strong" }); text("tg", G.gpu[0] + 2, 20, "the GPU", { c: "is-strong" });
      const under = G.y + TH / 2 + (small ? 14 : 18);
      text("tm1", G.tab + 2.5 * ST, under, "memory", { a: "middle", f: small ? 12 : 13 }); text("tm2", G.mem + 2.5 * ST, under, "memory", { a: "middle", f: small ? 12 : 13 });
      const x1 = G.tab + 5 * ST + 5, x2 = G.mem - 6, x3 = G.mem + 5 * ST + 4, x4 = G.core - 6;
      L.push({ k: "p1", t: "line", x: x1, y: G.y, x2, y2: G.y, c: "is-lane", w: Math.max(2.4, THIN) });
      if (step === 1 && !quick) L.push({ k: "p1f", t: "line", x: x1, y: G.y, x2, y2: G.y, c: "is-cur is-flow", w: Math.max(2.4, THIN), g: 0.1 });
      L.push({ k: "p2", t: "area", x: x3, y: G.y - THICK / 2, w: x4 - x3, h: THICK, r: 4, c: step === 2 ? "is-cur is-soft" : "is-soft" });
      const rate = (k, x, y, s, m) => text(k, x, y, nb(s), { a: "middle", c: "is-num", f: small ? 12.5 : 15, ...m });
      rate("r1", small ? (x1 + x2) / 2 : (G.host[0] + G.host[2] + G.gpu[0]) / 2, G.y - (small ? 17 : 20), `${fixed(MEASURED.link, 1)} GB/s`); if (!small) text("n1", (G.host[0] + G.host[2] + G.gpu[0]) / 2, G.y + 20, "the link, PCI Express", { a: "middle" });
      rate("r2", (x3 + x4) / 2, G.y, `${MEASURED.memory} GB/s`, { c: "is-num is-over" });
      // The table on its way: a few points of each column, and at the end a wave through the thick pipe.
      if (step === 1 && !quick) { let b = 0; NAMES.forEach((n, i) => { const few = Math.max(1, Math.round((26 * parts[i]) / count)); range(few, (j) => L.push({ k: `m${i}-${j}`, t: "dot", x: x2, y: G.y, r: small ? 2.6 : 3.4, c: `${COLUMN[n]} is-f`, g: 0.16, z: 0.4, start: [x1, G.y], delay: (seconds * (b + ((j + 0.5) * parts[i]) / few) * 0.94) / count, time: Math.min(0.9, 0.06 * seconds + 0.12), ease: "lin" })); b += parts[i]; }); }
      const CN = small ? 6 : 10, CM = small ? 9 : 11, cp = small ? 10.6 : 11.4;
      range(CN * CM, (i) => L.push({ k: `c${i}`, t: "cell", x: G.core + cp * (i % CN + 0.5), y: G.y + cp * (Math.floor(i / CN) - (CM - 1) / 2), w: cp - 2.6, h: cp - 2.6, r: 2, c: step === 2 ? "is-c2 is-f is-thin" : "is-c7 is-thin", o: step === 2 ? 1 : 0.55, g: step === 2 ? 0.03 : 0, delay: quick ? 0 : 0.1 + 0.018 * (i % CN) }));
      text("tc", G.core + (cp * CN) / 2, under, "cores", { a: "middle", f: small ? 12 : 13 });
      if (step === 2 && !quick) NAMES.forEach((n, i) => range(5, (j) => L.push({ k: `w${i}-${j}`, t: "cell", x: x4 - 5, y: G.y - THICK / 2 + (THICK * (i + 0.5)) / 5, w: small ? 8 : 12, h: THICK / 5 - 5, r: 2, c: `${COLUMN[n]} is-f is-thin`, g: 0.1, o: 0.9, start: [x3 + 6, G.y - THICK / 2 + (THICK * (i + 0.5)) / 5], time: 0.35, delay: 0.05 * j, ease: "lin" })));
      // The clock.
      const cy = G.host[1] + G.host[3] - (small ? 18 : 22), cx = small ? (x1 + x2) / 2 : (G.host[0] + G.host[2] + G.gpu[0]) / 2, ms = (x) => nb(`${fixed(x, x < 10 ? 1 : 0)} ms`);
      text("clock", cx, small ? G.y + 24 : cy, step === 0 ? ms(0) : ms(t1), { a: "middle", c: "is-num is-cur is-strong", f: small ? 16 : 25, ...(step === 1 && !quick ? { from: 0, time: seconds, ease: "lin" } : {}) });
      if (step === 2) text("clock2", (x3 + x4) / 2, G.y + (small ? 24 : 30), ms(t2), { a: "middle", c: "is-num is-ok is-strong is-over", f: small ? 16 : 25, ...(quick ? {} : { from: 0, time: Math.max(0.15, (t2 / 1000) * 30), ease: "lin" }) });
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
      const w = need(column);
      ui.setCaption(f.note || [packed ? `Packed, a row needs only ${fixed(sum(NAMES.map(wide)), 1)} bits, and the table has ${comma(all())} MB.` : "The table has 60 million rows and five columns, and each number has 32 bits. A point is one MB. Both pipes are drawn to the same scale.",
        `All columns have to go over the link first, and this takes **${ms(t1)}**. (The picture is 30 times slower.)`,
        `The memory of the GPU is ${Math.round(MEASURED.memory / MEASURED.link)} times faster, so the way to the cores takes only **${ms(t2)}**.${packed ? "" : " Most of the 160 bits of a row aren't needed."}`][step]);
      if (slider) { slider.el.hidden = !packed; slider.el.firstChild.textContent = `Largest ${column}`; slider.input.setAttribute("aria-label", `Largest ${column}`); toggle.set(packed); }
    }
    const film_ = () => range(3, (step) => ({ step, packed, hold: step === 1 ? (T() * 1000 + 1500) / 1000 : step === 2 ? 4.5 : 3 }));
    // Both forms of the table, one after the other.
    const tour = () => { packed = false; const a = film_(); packed = true; const b = film_(); packed = false; return [...a, ...b]; };
    player = film(fig, tour(), 1000, (f, instant) => { if (f.packed != null) packed = f.packed; draw(f, instant); });
    const ui2 = tools(ui), text = (n) => { const w = need(n); return n === "day" ? "The sales are in the order of their days, so a block has almost always a single day. Its width is 0, and only the header is left." : `With values from ${comma(WAY[n][0])} to ${comma(largest[n])}, the column \`${n}\` needs ${nb(`${bits(Math.max(0, largest[n] - WAY[n][0]))} bits`)}, and ${nb("0.09 bits")} more for the headers. The table has ${nb(`${comma(all())} MB`)} now.`; };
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
    const ui = frame(fig, { title: "How do 32 lanes unpack a block together?", tabs: [["streams", "A stream for each lane"], ["rows", "One after the other"], ["sums", "Differences"]], tab: view, onTab: (v) => { view = v; slider.el.hidden = v === "sums"; if (v !== "sums") clear(); change(player, films[v]()); } });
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
      show([["numbers for each lane", `${taken} of 32`], ["loads for each lane", loaded, "is-ok"], ["bits in the register", nb(`${had}`)]]);
      ui.setCaption(!b ? "The width is 0. All rows of the block have the same value, which is in the header, so there's nothing to load." : f.done ? `Each lane has all of its 32 numbers after **${plural(b, "load")}**. The width is the same for all lanes, so they all loaded in the same steps, and each time, this was a single load of 128 bytes for the warp.`
        : !taken && !f.part ? `Each lane has a stream of its own, with the numbers of the rows l, l + 32, l + 64 and so on. A number has ${plural(b, "bit")} here, and each colour is one number.${small ? "" : ""} (You can see ${SEEN} of the 32 lanes.)`
          : f.part === "load" ? (f.i ? `Now there are only ${plural(32 * (loaded - 1) - taken * b, "bit")} left, and a number needs ${b}. So all lanes load their next word and put it behind the others.` : "All lanes load their first word. These words are next to each other in the memory.")
            : f.i <= 3 ? `The lowest ${plural(b, "bit")} of the register ${b === 1 ? "is" : "are"} the next number of the lane. The other bits move down.` : "It goes on like this. If there are too few bits for a number, all lanes load a word together.");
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
      show([["loads for each lane", b ? (few === most ? comma(32 * few) : `${32 * few} or ${32 * most}`) : 0, "is-bad"], ["with a stream for each lane", b, "is-ok"]]);
      ui.setCaption(!b ? "The width is 0, so there are no words in this order either." : f.done ? `Over the 32 steps, a lane needs ${few === most ? plural(32 * few, "load") : `${32 * few} or ${32 * most} loads`}, and with a stream of its own, it needs only **${b}**.${b > 16 ? "" : " Several lanes also load the same word."}`
        : step < 0 ? `This is the order from week 37. Row 1 comes directly after row 0, and so on, so number r begins at the bit ${b} · r.` : step === 0 ? `Each lane goes to its number.${all.slice(0, SEEN).some((n) => n > 1) ? " Some of them (red) are in two words, so their lanes need two loads." : " With this width, all of these are in a single word."}`
          : "Its next number is 32 rows further, so a lane never needs the rest of the words that it has just loaded.");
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
      [[PA, "32 short chains: the row 32 before"], [PB, "one long chain: the row directly before"]].forEach(([[x, y], s], i) => { L.push({ k: `p${i}`, t: "area", x, y, w: PW, h: PH, r: 8, c: "is-soft" }); text(`t${i}`, x + 2, y - 14, s, { a: "start", c: "is-strong", f: small ? 12.5 : 14 }); });
      if (f.to >= 32) { const own = range(32, (i) => LANES * i + ME); own.slice(1).forEach((i, j) => { const x = PX(own[j], PA), y = PY(own[j], PA), x2 = PX(i, PA), y2 = PY(i, PA); L.push({ k: `own${j}`, t: "line", x, y: y - 4, x2, y2: y2 - 4, q: [(x + x2) / 2 - 3, Math.min(y, y2) - (small ? 14 : 24)], c: "is-cur", w: 1.8, g: 0.04, start: [x, y - 4], time: 0.3, delay: now && f.to === 32 ? f.time + 0.03 * j : 0 }); }); text("lo", PX(own[15], PA) - (small ? 14 : 20), PY(own[15], PA) - (small ? 20 : 36), `the sums of lane ${ME}`, { c: "is-cur is-over", f: small ? 12 : 13.5 }); }
      const steps = Math.min(f.to, 1024);
      [[PA, Math.min(steps, 32), 32], [PB, steps, 1024]].forEach(([[x, y], s, all], i) => text(`n${i}`, x + PW - 12, y + PH - (small ? 16 : 22), `${comma(s)} of ${comma(all)} steps`, { c: `is-num is-strong is-over ${s === all ? "is-ok" : ""}`, f: small ? 13 : 16, ...(now && f.to ? { from: Math.min(f.was, all), time: f.time, ease: "lin" } : {}) }));
      show([["additions one after the other", `32 or ${comma(1024)}`]]);
      ui.setCaption([`A column in ascending order, with the values of 1,024 rows. The block only has differences, so each value is a sum, and a colour stands for a lane.`,
        "Here the difference is to the row 32 rows before, and this row belongs to the same lane. So in each step, 32 more rows are done, and after **32 steps**, the lanes have all of them. On the right, 32 additions only give 32 rows.",
        "If the difference is to the row directly before, each sum needs the one before it, and this makes **1,024 steps**."][f.i]);
    }
    const films = {
      streams: () => (!b ? [{ view: "streams", i: 32, hold: 2 }] : [{ view: "streams", i: 0, hold: 3.4 }, ...range(32).flatMap((i) => { const load = 32 * loadsFor(i) - i * b < b; return i < 3 ? [load && { view: "streams", i, part: "load", hold: 3 }, { view: "streams", i: i + 1, hold: 2.4 }] : [load && { view: "streams", i, part: "load", fast: true, hold: 0.42 }, { view: "streams", i: i + 1, fast: true, hold: i === 3 ? 0.42 : 0.42 }]; }), { view: "streams", i: 32, done: true, hold: 5 }].filter(Boolean)),
      rows: () => (!b ? [{ view: "rows", i: -1, hold: 2 }] : [{ view: "rows", i: -1, hold: 3.4 }, { view: "rows", i: 0, hold: 4 }, { view: "rows", i: 1, hold: 3.4 }, ...range(Math.max(0, Math.min(8, Math.floor((8 * SEEN * 32) / b / 32)) - 2), (i) => ({ view: "rows", i: i + 2, hold: 0.8 })), { view: "rows", i: 0, done: true, hold: 5 }]),
      sums: () => [{ view: "sums", i: 0, to: 0, time: 0, hold: 3 }, { view: "sums", i: 1, to: 32, was: 0, time: 4.5, hold: 7.6 }, { view: "sums", i: 2, to: 1024, was: 32, time: 3.4, hold: 6 }],
    };
    player = film(fig, films.streams(), 900, draw);
    slider = tools(ui).slider("Bits for each number", { min: 0, max: 32, value: b }, (v) => { b = v; swap(player, films[view]()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------- lane-conflicts */
  /* 32 lanes add their values to the sums of their groups. With compare-and-swap, one lane for each sum gets through in a round. (Which
     one isn't known in advance. Here it's the first one that is still waiting.) With two halves, the shared memory does all additions. */
  register("lane-conflicts", (fig) => {
    const N = 32, HALF = 65536;
    let view = "cas", groups = 25, seed = 5, me = null, over = null, lanes = [], player = null, last = null;
    const ui = frame(fig, { title: "What if two lanes need the same sum?", tabs: [["cas", "64 bits"], ["halves", "Two halves with 32 bits"]], tab: view, onTab: (v) => { view = v; over = null; change(player, films[v]()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 402 : 396, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12.5 : 13.5;
    const PER = small ? 16 : 32, G = small ? { x: 8, p: 25.9, w: 23, h: 21, y: 34, f: 11 } : { x: 74, p: 24.4, w: 22, h: 24, y: 40, f: 11.5 };
    const X = (l) => G.x + G.p * ((l % PER) + 0.5), HOP = small ? 0 : 0;
    function again() {
      const r = rng(seed);
      lanes = range(N, () => { const u = r(), v = Math.floor(r() * 99) + 1; return { g: Math.min(groups - 1, Math.floor(u * u * groups)), v: r() < 0.3 ? -v : v }; });
      me = lanes.findIndex((q) => q.v < 0);
    }
    again();
    const upper = (v) => Math.floor(v / HALF), lower = (v) => v - HALF * upper(v), nice = (v) => num(comma(v));
    function table() {
      const keys = [...new Set(lanes.map((q) => q.g))].sort((a, b) => a - b), turn = lanes.map((q, l) => lanes.slice(0, l).filter((o) => o.g === q.g).length + 1);
      return { keys, turn, rounds: Math.max(...turn), tone: (g) => ramp(keys.length > 1 ? keys.indexOf(g) / (keys.length - 1) : 0.1), sums: keys.map((g) => ({ v: sum(lanes.filter((q) => q.g === g).map((q) => q.v)), u: sum(lanes.filter((q) => q.g === g).map((q) => upper(q.v))), l: sum(lanes.filter((q) => q.g === g).map((q) => lower(q.v))) })) };
    }
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "end", f: F, ...m }), t = table(), now = !instant && !(last && last.view === f.view && last.r === f.r), SX = small ? 8 : 4, SW = small ? 414 : 852, sp = Math.min(small ? 100 : 130, SW / t.keys.length), SY = small ? 352 : 350, sx = (g) => SX + SW / 2 + sp * (t.keys.indexOf(g) - (t.keys.length - 1) / 2);
      // The lanes with their values. A lane has the colour of its group.
      if (!small) { text("lv", G.x - 10, G.y, "value", { c: "is-strong" }); text("ll", G.x - 10, G.y - 25, "lane", {}); }
      lanes.forEach((q, l) => {
        const y = G.y + (small && l >= PER ? HOP : 0), gone = f.view === "cas" && f.r >= t.turn[l];
        if (small && l >= PER) return;
        if (!small || l % 3 === 0) text(`n${l}`, X(l), G.y - (small ? 20 : 25), String(l), { a: "middle", c: "is-tick", f: small ? 11 : 11.5 });
        L.push({ k: `v${l}`, t: "cell", x: X(l), y, w: G.w, h: G.h, r: 5, s: num(q.v), f: G.f, tone: t.tone(q.g), c: "is-f", g: 0, z: 0.4, o: (gone && !f.done ? 0.35 : 1) * (over == null || lanes[over].g === q.g ? 1 : 0.3) });
      });
      (f.view === "cas" ? cas : halves)(f, L, text, t, { now, sx, sp, SY, instant });
      range(small ? PER : N, (l) => L.push({ k: `h${l}`, t: "area", x: X(l) - G.p / 2, y: G.y - 34, w: G.p, h: (small ? 250 : 262), r: 3, c: "is-soft is-pick", o: 0.01, say: `lane ${l}: value ${lanes[l].v}, group ${lanes[l].g}` }));
      board.draw(L, instant);
      last = f;
    }
    const seen = () => lanes.slice(0, small ? PER : N);
    function cas(f, L, text, t, { now, sx, sp, SY }) {
      const all = Math.max(...t.turn.slice(0, seen().length)), top = G.y + 26, ROOM = SY - 62 - top, rh = Math.min(small ? 24 : 26, ROOM / all), r = Math.min(f.r, all);
      text("lr", small ? X(0) - G.p / 2 : G.x - 10, small ? top + ROOM + 12 : top + rh / 2, small ? "" : "round 1", { a: small ? "start" : "end" });
      if (!small && all > 1 && rh > 9) range(all - 1, (i) => { if (rh > 14 || (i + 2) % 4 === 0 || i === all - 2) text(`r${i}`, G.x - 10, top + rh * (i + 1.5), String(i + 2), { c: "is-tick", f: 11.5 }); });
      // One line for each round: green for the lane that gets through, red for the ones that try again.
      seen().forEach((q, l) => range(Math.min(t.turn[l], all), (i) => {
        const ok = i + 1 === t.turn[l], done = i < r, y = top + rh * (i + 0.5), pale = over == null || lanes[over].g === q.g ? 1 : 0.25;
        L.push({ k: `a${l}-${i}`, t: "cell", x: X(l), y, w: G.w, h: Math.max(2.4, rh - (rh > 9 ? 4 : 1.2)), r: rh > 9 ? 4 : 1, c: done ? `${ok ? "is-ok" : "is-bad"} is-f is-thin` : "is-slot", g: done && ok && i === r - 1 && !f.done ? 0.1 : 0, z: done ? 0.3 : 0, o: (done ? 1 : 0.6) * pale });
      }));
      if (f.done) seen().forEach((q, l) => L.push({ k: `d${l}`, t: "line", x: X(l), y: top + rh * t.turn[l], x2: sx(q.g), y2: SY - 19, q: [X(l), SY - 60], tone: t.tone(q.g), c: "is-c1", w: 1.5, head: 6, g: 0, o: over == null ? 0.6 : lanes[over].g === q.g ? 1 : 0.12 }));
      // The sums. In each round, one value arrives at each of them.
      const wins = f.r ? lanes.map((q, l) => [q, l]).filter(([, l]) => t.turn[l] === f.r && l < seen().length) : [];
      if (!f.done) wins.forEach(([q, l]) => L.push({ k: `w${l}`, t: "line", x: X(l), y: top + rh * f.r, x2: sx(q.g), y2: SY - 19, q: [X(l), SY - 60], c: "is-ok", w: 2, head: 7, g: 0.05, start: [X(l), top + rh * f.r], time: 0.35 }));
      t.keys.forEach((g, i) => {
        const have = sum(seen().filter((q, l) => q.g === g && t.turn[l] <= f.r).map((q) => q.v)), w = sp - (sp > 30 ? 8 : 4);
        L.push({ k: `s${g}`, t: "cell", x: sx(g), y: SY, w, h: 30, r: 6, s: w > 26 ? num(have) : "", f: small ? 12.5 : 14, tone: t.tone(g), c: "is-c1 is-mono is-thick", g: 0, z: 0.3, o: over == null || lanes[over].g === g ? 1 : 0.3 });
      });
      text("ls", small ? 8 : G.x, SY + 28, `the sums of ${plural(t.keys.length, "group")} in the shared memory`, { a: "start", f: small ? 12 : 13 });
      const lost = sum(seen().map((q, l) => Math.min(f.r, t.turn[l] - 1)));
      show([["rounds", f.r ? `${r}` : "?"], ["attempts that failed", lost, lost ? "is-bad" : ""]]);
      ui.setCaption(over != null ? tell(over, t) : !f.r ? `Each lane has a value and a group, and the colour shows the group. They all want to add their values to the sums below.${small ? " (These are 16 of the 32 lanes.)" : ""}`
        : f.done ? `The warp needs **${plural(all, "round")}**, because ${plural(all, "lane")} ${all === 1 ? "has" : "have"} the same group. In all of these rounds, ${plural(lost, "attempt")} failed.` : f.r === 1 ? "Each lane reads its sum, adds its value, and tries to swap the new sum in. For each sum, one lane gets through (green). For the others (red), the sum isn't the one any more that they've read." : "The red ones read the new sum and try again. Again, only one lane for each sum gets through.");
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
      text("ls", small ? 8 : G.x, SY + 28, f.r >= 3 ? nb(`the sum of this group: 65,536 · ${u < 0 ? `(${num(u)})` : u} + ${comma(l)} = ${nice(HALF * u + l)}`) : "two sums with 32 bits for each group", { a: "start", f: small ? (f.r >= 3 ? 12 : 12) : f.r >= 3 ? 15 : 13, c: f.r >= 3 ? "is-num is-ok" : "" });
      show([["additions for each lane", 2, "is-ok"], ["attempts that failed", 0], ["rows that are always safe", comma(HALF)]]);
      ui.setCaption(over != null && f.r < 3 ? tell(over, t) : ["The same lanes and values. Now we don't use sums with 64 bits.", `Each lane cuts its value into two halves. For lane ${chosen}, ${nice(q.v)} becomes ${num(upper(q.v))} and ${comma(lower(q.v))}.`, "The shared memory can add numbers with 32 bits itself. So all lanes add their halves with one instruction for each half, and nobody has to try again.", `At the end, the block puts the two sums of each group together. For the group of lane ${chosen}, this gives **${nice(HALF * u + l)}**. The lower half is at most 65,535, so 65,536 rows can never be too many for a sum with 32 bits.`][f.r]);
    }
    function tell(l, t) {
      const q = lanes[l], same = seen().filter((p) => p.g === q.g).length;
      return `Lane ${l} has the value ${num(q.v)} and the group ${q.g}. ${same > 1 ? `${word(same, true)} lanes have this group${view === "cas" ? `, and this one gets through in round ${t.turn[l]}` : ""}.` : "No other lane has this group, so it doesn't have to wait."}`;
    }
    const films = {
      cas: () => { const t = table(), n = Math.max(...t.turn.slice(0, seen().length)); return [{ view: "cas", r: 0, hold: 3 }, ...range(n, (i) => ({ view: "cas", r: i + 1, hold: i === 0 ? 5 : i < 3 ? 1.6 : n > 12 ? 0.3 : 1 })), { view: "cas", r: n, done: true, hold: 4 }]; },
      halves: () => range(4, (r) => ({ view: "halves", r, hold: [2, 4, 4, 5][r] })),
    };
    player = film(fig, films.cas(), 900, draw);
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
    const ui = frame(fig, { title: "Which way for how many groups?" });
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
      text("cs", P.sx + cs + 8, P.top + (small ? 8 : 12), small ? "L2, 3 MB" : "L2 cache, 3 MB", { c: "is-c2 is-over is-strong", f: small ? 12 : 13 });
      board.draw(L, instant);
      last = g;
      slider.set(Math.log2(g));
      show(WAYS.map(([way, name]) => [name, `${ms(at(way, g))} ms`, way === best ? "is-ok" : ""]));
      const about = G.includes(g) ? "" : "about ";
      ui.setCaption(g <= ROOM ? `With ${plural(g, "group")}, all of them fit into the small table of a block, and **small tables first** takes ${about}${ms(at("small", g))} ms.${g <= 1000 ? " With only one large table, all threads change the same few groups, and they have to wait for each other." : ""}`
        : g <= CACHE ? `The table of a block can't hold ${comma(g)} groups, so most rows go on to the large table. But this one has ${size(g)} and fits into the L2 cache, and there the atomic operations are fast enough.`
          : `The large table has ${size(g)} now, and the L2 cache only 3 MB. So the atomic operations go to the memory. A **sort** always moves the same number of bytes, and it still takes ${about}${ms(at("sort", g))} ms.`);
    }
    const slider = tools(ui).slider("Groups", { min: Math.log2(25), max: Math.log2(4e6), step: 0.01, value: Math.log2(25), format: () => comma(g) }, (v) => { g = groupsAt(CX + (CW * (v - Math.log2(25))) / Math.log2(4e6 / 25)); jump(); });
    const jump = () => { player.touched = true; player.pause(); draw({ g }, true); };
    player = film(fig, [25, 1000, 10000, 300000, 4e6].map((q) => ({ g: q, hold: 1 })), 4200, draw);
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
    const ui = frame(fig, { title: "One slot for each row, or for each key?", tabs: [["rows", "A slot for each row"], ["keys", "A slot for each key"]], tab: view, onTab: (v) => { view = v; change(player, film_()); } });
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
      show([["longest run", f.list ? plural(d.run.n, "slot") : "?", f.list && d.run.n > 9 ? "is-bad" : ""], [f.one != null ? "slots for this search" : "slots for a search", done.length ? (f.one != null ? done[0] : fixed(sum(done) / done.length, 1)) : "?", done.length && sum(done) / done.length > 5 ? "is-bad" : "is-ok"]]);
      ui.setCaption(tell(f, d, cur));
    }
    const bracket_ = (k, x1, x2, y, s, c) => { const m = clamp((x1 + x2) / 2, 80, W - 80); return [{ k: `${k}m`, t: "line", x: x1, y, x2, y2: y, c, w: 2, g: 0 }, { k: `${k}a`, t: "line", x: x1, y, x2: x1, y2: y + 5, c, w: 2, g: 0 }, { k: `${k}b`, t: "line", x: x2, y, x2, y2: y + 5, c, w: 2, g: 0 }, { k: `${k}t`, t: "text", x: m, y: y - 11, s, c: `${c} is-over is-strong`, f: F }]; };
    function tell(f, d, cur) {
      const rowsView = view === "rows", k = ASK[cur], n = cur >= 0 ? d.walks[cur].length : 0, there = d.size[k] || 0;
      if (cur < 0 && !f.list) return rowsView ? `The small table has 28 rows, and a letter stands for a key. The key ${OFTEN} comes ${often === 1 ? "once" : `${word(often)} times`}. Each row goes to the slot of its hash value, or to the next empty one behind it.` : `Now each different key gets one slot. A row whose key is already there only adds 1 to the counter of this slot.`;
      if (cur < 0 && f.ask == null) return rowsView ? `The rows with ${OFTEN} are next to each other now, and ${plural(d.pushed, "row")} with other keys had to go behind a full slot. This makes a run of **${plural(d.run.n, "full slot")}**.` : `The rows are in a list, ordered by their slots, and a slot knows where its rows begin. The table only has ${plural(Object.keys(d.size).length, "full slot")}, and the longest run is ${d.run.n}.`;
      if (cur < 0) { const m = sum(d.walks.map((p) => p.length)) / ASK.length; return rowsView ? `On average, these ${word(ASK.length)} keys have to read **${fixed(m, 1)} slots**. Each one has to go on to the next empty slot, because there could always be another row with its key.` : `On average, the same ${word(ASK.length)} keys only read **${fixed(m, 1)} slots**.`; }
      if (rowsView) return k === OFTEN ? `The key ${k} finds its ${plural(there, "row")}, but it can't know that these are all. So it has to go on to the next empty slot, and reads **${plural(n, "slot")}**.` : there ? `${k} comes ${there === 1 ? "once" : `${word(there)} times`} in the small table. It begins at slot ${HOME[k]} and goes on to the next empty one, and this makes **${plural(n, "slot")}**.` : `${k} isn't in the small table. But its slot, number ${HOME[k]}, ${n > 1 ? `is full, so it has to go on until it finds an empty one, and reads **${plural(n, "slot")}**.` : "is empty, so it's done at once."}`;
      return there ? `${k} finds its slot after ${n === 1 ? "one step" : `${word(n)} steps`} and can stop there. ${there === 1 ? "Its row is" : `Its ${word(there)} rows are next to each other`} in the list.` : `${k} isn't in the small table. After ${plural(n, "slot")}, it finds an empty one and is done.`;
    }
    player = film(fig, film_(), 1000, draw);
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
    const ui = frame(fig, { title: "Who writes which pair?", tabs: [["rows", "A thread for each row"], ["pairs", "A thread for each pair"]], tab: view, onTab: (v) => { view = v; over = null; change(player, films[v]()); } });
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
      else { text("l1", X0, Y1 - 34, "rows, and their numbers of partners", { a: "start", c: "is-strong" }); if (f.step >= 2 || !rowsView) text("l2", X0, Y2 - 19, "the place of the first pair of each row", { a: "start", c: "is-strong" }); }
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
        if (written || mine && found) L.push({ k: `m${i}`, t: "cell", x: MX(i), y: YM, w: MW - (MW > 12 ? 2 : 1), h: MH, r: 3.5, s: MW > 17 ? String(i) : "", f: small ? 10.5 : 12, tone: tones[o], c: "is-f", g: mine ? 0.12 : 0, z: mine ? 0.8 : 0.35, o: me == null || mine ? 1 : 0.35, delay: now && f.step === 3 ? when + 0.1 : 0, ...(now && f.step === 3 ? { start: [sx, sy, sw, stall], time: 0.45, ease: "io" } : {}) });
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
      show([["pairs", memory ? T : "?"], rowsView ? ["steps of the warp", known ? T1 : "?"] : ["pairs for each lane", rounds > 1 && T % N ? `${rounds - 1} or ${rounds}` : rounds], ["busy lanes", known ? percent(busy) : "?", busy < 0.5 ? "is-bad" : "is-ok"]]);
      ui.setCaption(rowsView ? ["These are 16 rows of the large table. They all look for their partners at the same time.", `In the first pass, each row only writes down its number of partners. Six of them have none, and row ${BIG} has ${big}.`, `A scan turns the numbers into places. The last sum is **${T}**, so now we know how much memory the result needs.`,
        `With a thread for each row, the lane of row ${BIG} writes ${plural(big, "pair")}${T1 === big ? ", and the others have to wait for it" : ""}. ${busy < 0.5 ? "Only " : ""}**${percent(busy)}** of the lanes are busy.`][f.step]
        : over != null ? `Thread ${me} looks for the last place that isn't larger than ${me}, in four steps. This is row ${look.row} with the place ${place[look.row]}, so it writes partner ${me - place[look.row]} of this row.`
        : f.step === 0 ? `Now there's a thread for each of the ${T} pairs, and the lanes share them evenly. But a thread only knows the number of its pair.`
        : f.step === 1 ? (f.part ? `Thread ${me} looks for its row with a binary search. ${seen.length ? `The place of row ${seen[seen.length - 1][0]} is ${place[seen[seen.length - 1][0]]}, and this ${seen[seen.length - 1][1] ? `isn't larger than ${me}, so it goes on to the right` : `is larger than ${me}, so it goes on to the left`}.` : ""}` : `Let's look at thread ${me}. It needs the last row whose place isn't larger than ${me}.`)
        : f.step === 2 ? `It has found row ${look.row}. ${place[look.row - 1] === place[look.row] ? `(Row ${look.row - 1} has the same place, but it has no partners. So the last one is right.) ` : ""}The first pair of this row is number ${place[look.row]}, so this is its partner ${me - place[look.row]}.`
        : `All threads do this at the same time. After ${plural(rounds, "round")}, the whole result is there, and **${percent(busy)}** of the lanes were busy.`);
    }
    const films = {
      rows: () => [{ step: 0, hold: 2.4 }, { step: 1, hold: 3.6 }, { step: 2, hold: 4.2 }, { step: 3, hold: 4 + 0.24 * big }],
      pairs: () => [{ step: 0, hold: 4 }, ...range(search(pick()).seen.length + 1, (n) => ({ step: 1, part: n, hold: n ? 2.6 : 2.8 })), { step: 2, hold: 5 }, { step: 3, hold: 6 }],
    };
    player = film(fig, films.rows(), 1000, draw);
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
    const ui = frame(fig, { title: "Which strings contain the word?" });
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
        text(`sl${l}`, small ? X0 : X0, small ? foot + 58 : foot + 88, step === 4 ? "the number of ones before each place" : "is the word in the string?", { a: "start", c: step === 4 ? "" : "is-strong", f: small ? 12 : 13, o: small && !l ? 0 : 1 });
      });
      if (step >= 5) STRINGS.forEach((s, i) => { const l = BEGIN[i] >= CUT ? 1 : 0, x = Xm(BEGIN[i], l), w = Math.max(14, PX * s.length); L.push({ k: `p${i}`, t: "area", x: s.length ? x : x - 7, y: YL(l) - 14, w, h: small ? 190 : 210, r: 4, c: "is-soft is-pick", o: 0.01, say: `string ${i}: ${s || "empty"}` }); });
      board.draw(L, instant);
      last = f;
      show([["the word begins at", step >= 3 ? plural(D.before[N], "place") : "?"], ["over a border", step >= 5 ? D.over.length : "?", D.over.length ? "is-c3" : ""], ["strings with the word", step >= 5 ? `${D.strings.filter((q) => q.n > 0).length} of ${S}` : "?", "is-ok"]]);
      ui.setCaption(tell(f));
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
    function tell(f) {
      const len = D.len, w = `\`${find}\``, inside = D.strings.filter((q) => q.n > 0).length;
      if (f.one != null) {
        const i = f.one, s = STRINGS[i], { a, b, n } = D.strings[i];
        if (!s) return "This string is empty, so it can't contain the word.";
        if (b <= a) return `"${s}" has only ${plural(s.length, "character")}, and the word has ${len}. So it can't contain the word.`;
        return `The first place of "${s}" is ${a}, and the word can begin at place ${b - 1} at the latest. ${D.before[a] === 0 ? "No one is" : D.before[a] === 1 ? "There's 1 one" : `There are ${D.before[a]} ones`} before the first mark${D.before[a] === 0 ? "" : ","} and ${D.before[b] === D.before[a] ? "as many" : D.before[b]} before the second, so the word ${n ? "**is** in this string" : "isn't in this string"}.`;
      }
      return [`Eight strings are next to each other in one long text, and a colour stands for a string. We look for the word ${w} at each place of this text.`,
        `Each thread has 8 places, and thread ${D.t} has the ones from ${8 * D.t} to ${Math.min(N, 8 * D.t + 8) - 1}. It loads two words with 8 characters each, because the word can also begin at its last place.`,
        `A shift gives it the 8 characters that begin at each of its places. ${len > 8 ? `The word has ${len} characters, so it compares the first 8, and looks at the other ${len - 8} only if these are right.` : len === 8 ? "One comparison is enough for all of them." : `A mask removes the last ${8 - len} of them (pale), and then one comparison is enough.`}`,
        `All threads do the same at once, and each place gets a bit. The word begins at **${plural(D.before[N], "place")}** of the text.`,
        "Then a scan counts the ones before each place, as for the rows that stay.",
        `The two marks of a string are its first place, and the place behind the last possible one. If their numbers are different, the word is in the string.${D.over.length ? ` The ${D.over.length === 1 ? "yellow one goes" : `${word(D.over.length)} yellow ones go`} over a border.` : ""}`][f.step];
    }
    const F_ = () => [{ step: 0, hold: 3 }, { step: 1, hold: 4.6 }, { step: 2, hold: 7.4 }, { step: 3, hold: 4 }, { step: 4, hold: 4 }, { step: 5, hold: 6 }];
    player = film(fig, F_(), 1000, draw);
    tools(ui).toggle("Word", WORDS.map((w) => [w, w]), find, (w) => { find = w; search(); change(player, F_(), player.i >= 4 ? 5 : Math.min(2, player.i)); });
    pointing(board, () => player, /^p\d+$/, (k) => draw(k == null ? player.frames[player.i] : { step: 5, one: +k.slice(1) }, true));
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });
})();
