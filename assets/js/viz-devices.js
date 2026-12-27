/* Figures for chapter 48: more than one GPU. The chapter is only in English, and its code is only C++.
   A GPU has the same hue in all figures of the chapter, and it also has its number. What belongs to a GPU, or came from it, has its
   hue. The parts of an array that go through a single GPU have the colours of a rainbow, because they aren't GPUs. A link that has
   nothing to do is dark. Red is only for what goes wrong and for units that wait.
   Many of these figures have a clock in the model of the chapter: a message with m bytes takes α + β·m, and each GPU sends one message
   and receives one message at a time. These times are calculated here, with the formulas of the chapter. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, reduced } = V;
  const PLATE = new URL("plate-worker.js?v=fac8604bf2", document.currentScript.src);      // the worker of border-rows
  const COLOURS = new URL("colours-worker.js?v=168db12df3", document.currentScript.src);  // the worker of k-means-on-gpus
  const noGpu = /[?&]gpu=off\b/.test(location.search);                           // to test the pictures without a GPU
  const { Board, Points, Lines, tools, facts, film, swap, plural, comma, fixed, nb, range, rng, shuffle, ramp, chart, curve } = V.kit;
  // In a caption, a number and its unit stay on the same line.
  const frame = (...a) => { const ui = V.frame(...a), say = ui.setCaption; ui.setCaption = (s) => say(s.replace(/(\d) (?=[µm]?s\b|%|KB\b|MB\b|GB\b|bytes\b|million\b)/g, "$1\u00a0")); return ui; };

  /* All times of this chapter that were measured. THEY ARE PROVISIONAL, like the marked numbers in the text of the chapter: we'll
     measure them again, and then only this table has to change. */
  const MEASURED = {
    part: [21.2, 22.2, 20.4],                                                           // provisional: ms for 128 MB to the GPU, for a kernel, and for 128 MB to the host
    alpha: 6.9, rate: 6.4,                                                              // provisional: µs, and GB in a second
    sizes: [4, 1024, 16384, 65536, 262144, 1048576, 4194304], times: [6.9, 7.1, 9.3, 17.6, 47.1, 169, 678],      // provisional: bytes, and µs for one copy
  };
  const MODEL = { alpha: 10, rate: 25 };                                                // the link of the chapter: µs, and GB in a second

  // Eight hues for eight GPUs.
  const HUE = ["var(--vz-c5)", "var(--vz-c0)", "var(--vz-c2)", "var(--vz-c1)", "var(--vz-c3)", "var(--vz-c6)", "color-mix(in srgb, var(--vz-c2) 45%, #38bdf8)", "color-mix(in srgb, var(--vz-c0) 38%, var(--vz-c7))"];

  const narrow = (fig) => fig.clientWidth < 560;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`;
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const percent = (x) => nb(`${fixed(100 * x, 0)} %`);
  const word = (n, big) => { const s = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][n] || comma(n); return big ? s[0].toUpperCase() + s.slice(1) : s; };
  const EMPTY = mix("var(--vz-c7)", 15);          // a place without data
  // The class of a text that stands on the hue of a GPU, or on a colour of the rainbow.
  const onHue = (g) => `is-on-fill${[1, 2, 4, 6].includes(g) ? " is-pale" : ""}`, onRamp = (v) => `is-on-fill${v > 0.62 ? " is-pale" : ""}`;

  // Two digits, as in the text of the chapter: 0.68, 2.6, 18 and 120.
  const two = (x) => fixed(x, x >= 10 || x === 0 ? 0 : x >= 1 ? 1 : 2);
  // A time in µs as a text. `like` is another time that decides about the unit.
  const time = (us, like = us) => nb(like < 1000 ? `${us < 10 && us % 1 ? fixed(us, 1) : comma(Math.round(us))} µs` : like < 1e6 ? `${two(us / 1000)} ms` : `${two(us / 1e6)} s`);
  const plain = (x) => (x % 1 ? two(x) : comma(x)), size = (b) => nb(b < 1000 ? plural(b, "byte") : b < 1e6 ? `${plain(b / 1e3)} KB` : b < 1e9 ? `${plain(b / 1e6)} MB` : `${plain(b / 1e9)} GB`);
  const SIZES = [4, 64, 1e3, 4e3, 16e3, 64e3, 256e3, 1e6, 4e6, 32e6, 256e6, 1e9];         // for the sliders

  // The formulas of the chapter, in µs. p is the number of GPUs, and m the number of bytes.
  const send = (m, q = MODEL) => q.alpha + m / (1000 * q.rate);
  const rounds = (p) => Math.ceil(Math.log2(p));
  const pieces = (p, m, q = MODEL) => clamp(Math.round(Math.sqrt(((p - 2) * m) / (1000 * q.rate) / q.alpha)), 1, Math.max(1, m));        // the best number for the chain
  const COST = {
    line: (p, m, q) => (p - 1) * send(m, q),
    tree: (p, m, q) => rounds(p) * send(m, q),
    chain: (p, m, q, k = pieces(p, m, q)) => (p - 2 + k) * send(m / k, q),
    pieces: (p, m, q = MODEL) => (rounds(p) + p - 1) * q.alpha + (2 * (p - 1) * m) / p / (1000 * q.rate),
    ring: (p, m, q) => 2 * (p - 1) * send(m / p, q),
    over: (p, m, q) => 2 * (p - 1) * send(m, q),
    double: (p, m, q) => rounds(p) * send(m, q),
  };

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
  function pointing(board, player, test, show, click) {
    let on = false;
    const set = (k, use) => { if (!test.test(k)) return; on = true; player().touched = true; player().pause(); (use || show)(k); };
    board.pick((k) => set(k, click));
    board.hover((k, moved) => { if (moved !== false) set(k); });
    board.svg.addEventListener("pointerleave", () => { if (on) { on = false; show(null); } });
  }

  /* --------------------------------------------------------- a film with a clock */
  /* Its steps are moments of a clock. Between two steps, the clock goes from t0 to t1, and `rate` is the number of seconds of the film for
     one unit of the clock. A shape that shows how much is done grows exactly while the clock passes by: it waits until its work begins, and
     it stops when its work ends, also in the middle of a step. */
  const pace = (player) => (player ? player.speeds[player.speedIdx] : 1);
  const moments = (end, n, rate, { intro = 2.4, rest = 5 } = {}) => range(n + 2, (i) => ({ i, t: Math.min(end, (end * i) / n), end: i > n, hold: i === 0 ? intro : i > n ? rest : (rate * end) / n }));       // the last one is the picture at the end
  function clockOf(f, last, instant, rate, player) {
    const live = !instant && !!last && last.film === f.film && last.i === f.i - 1 && f.t > last.t && !reduced.matches;
    return { t0: live ? last.t : f.t, t1: f.t, live, rate: rate / pace(player) };
  }
  const done = ([a, b], t) => clamp((t - a) / (b - a || 1e-9), 0, 1);
  function glide([a, b], c) {
    const s = Math.max(a, c.t0), e = Math.min(b, c.t1);
    return c.live && e > s ? { delay: (s - c.t0) * c.rate, time: (e - s) * c.rate, ease: "lin" } : {};
  }
  // A strip from x to x + w that fills from the left to the right while the clock goes from a to b.
  function strip(k, ab, c, [x, y, w, h], look) {
    const u = done(ab, c.t1);
    return u > 0 && { k, t: "area", x, y, w: w * u, h, r: 3, c: "bd-solid", ...look, ...glide(ab, c), ...(c.live && c.t0 <= ab[0] ? { start: [x, y, 0, h] } : {}) };
  }
  // The hand of the clock in a chart, and the time next to it.
  function hand(c, X, y1, y2, text, { f = 15, end = Infinity } = {}) {
    const x = X(c.t1), left = x + 6 > end, move = c.live ? { time: (c.t1 - c.t0) * c.rate, ease: "lin" } : {};       // near the right end, the time is on the left side of the line
    return [{ k: "hand", t: "line", x, y: y1, x2: x, y2, c: "is-cur", w: 1.6, g: 0.06, z: 0.8, ...move }, { k: "now", t: "text", x: left ? x - 6 : x + 6, y: y1 + 3, s: text(c.t1), a: left ? "end" : "start", c: "is-num is-cur is-over", f, ...move, ...(c.live ? { from: +text(c.t0).replace(/[^\d.]/g, "") } : {}) }];
  }

  /* ----------------------------------------------------- copy-while-computing */
  /* An array goes through a GPU in parts. Each part needs a copy to the GPU, a kernel, and a copy back. A part can only come into its buffer
     when the part before it has left. The top and the chart show the same moment of the same plan. */
  register("copy-while-computing", (fig) => {
    const [IN, KERNEL, OUT] = MEASURED.part;
    let view = "one", k = 8, kernel = KERNEL, player = null, last = null;
    const ui = frame(fig, { title: "The way of the parts through the GPU", tabs: [["one", "One stream"], ["three", "Three streams"]], tab: view, onTab: (v) => { view = v; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 384 : 406, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const G = small ? { x: 6, w: 418, host: 24, hh: 34, buf: 122, bh: 28, core: 172, cols: 23, left: 52, axis: 78, top: 254, step: 36, bar: 24 } : { x: 14, w: 832, host: 28, hh: 42, buf: 136, bh: 34, core: 192, cols: 46, left: 88, axis: 104, top: 278, step: 36, bar: 27 };
    const GAP = small ? 8 : 14, BW = (G.w - 24 - 2 * GAP) / 3, BX = (q) => G.x + 12 + q * (BW + GAP), CP = (G.w - G.left - 12) / G.cols;
    const hue = (i) => ramp(k > 1 ? i / (k - 1) : 0), all = (places) => { const p = plan(places); return p[k - 1].out[1]; };
    function plan(places) {
      let link = 0, cores = 0, back = 0;
      const free = range(places, () => 0);
      return range(k, (i) => {
        const q = i % places, a = Math.max(link, free[q]), b = Math.max(a + IN, cores), c = Math.max(b + kernel, back);
        link = a + IN; cores = b + kernel; back = free[q] = c + OUT;
        return { i, q, in: [a, link], run: [b, cores], out: [c, back] };
      });
    }
    const ms = (x) => nb(`${comma(Math.round(x))} ms`), rate = () => 14 / all(1);
    const scenes = () => { const places = view === "one" ? 1 : 3, end = all(places); return moments(end, Math.max(6, Math.round((end * 3) / (IN + kernel + OUT))), rate(), { intro: 2.6 }).map((f) => ({ ...f, film: view })); };

    function draw(f, instant) {
      const c = clockOf(f, last, instant, rate(), player), L = [], text = (key, x, y, s, m) => L.push({ k: key, t: "text", x, y, s, a: "start", f: F, ...m }), jobs = plan(view === "one" ? 1 : 3), T1 = all(1), T3 = all(3), add = (s) => s && L.push(s);
      const busy = (ab) => Math.max(0, Math.min(ab[1], c.t1) - Math.max(ab[0], c.t0)) || +(ab[0] < c.t1 && c.t1 < ab[1]), move = (ab) => ({ ...(c.live && ab[0] > c.t0 ? { delay: (ab[0] - c.t0) * c.rate } : {}) });
      const sw = G.w / k, SX = (i) => G.x + sw * i + 1.5, sl = sw - 3;
      text("th", G.x, small ? 10 : 12, small ? "the array in the memory of the host" : `the array in the memory of the host, in ${k} parts of 128 MB`, { c: "is-strong" });
      // The beams of the copies that run now.
      const beam = (key, ab, tone, a, wa, ya, b, wb, yb, o) => { if (busy(ab)) L.push({ k: key, t: "path", d: `M${a} ${ya}L${a + wa} ${ya}L${b + wb} ${yb}L${b} ${yb}Z`, c: "bd-solid", tone, o, ...move(ab) }); };
      L.push({ k: "gpu", t: "area", x: G.x, y: G.buf - 12, w: G.w, h: G.core - G.buf + (small ? 46 : 52), r: 12, c: "is-soft" });
      jobs.forEach((j) => {
        const x = SX(j.i), b = BX(j.q);
        beam(`i${j.i}`, j.in, hue(j.i), x, sl, G.host + G.hh + 2, b, BW, G.buf - 2, 0.17);
        beam(`o${j.i}`, j.out, hue(j.i), x, sl, G.host + G.hh + 2, b, BW, G.buf - 2, 0.17);
        beam(`k${j.i}`, j.run, hue(j.i), b, BW, G.buf + G.bh + 1, G.x + G.left, G.cols * CP, G.core - 1, 0.2);
      });
      // The array. The old values are pale, and the results are bright.
      jobs.forEach((j) => {
        L.push({ k: `s${j.i}`, t: "area", x: SX(j.i), y: G.host, w: sl, h: G.hh, r: 4, c: "bd-solid", tone: mix(hue(j.i), 30) });
        add(strip(`r${j.i}`, j.out, c, [SX(j.i), G.host, sl, G.hh], { tone: hue(j.i), r: 4 }));
        text(`n${j.i}`, SX(j.i) + sl / 2, G.host + G.hh / 2 + 1, String(j.i + 1), { a: "middle", c: `is-num ${done(j.out, c.t1) > 0.5 ? onRamp(k > 1 ? j.i / (k - 1) : 0) : "is-strong"}`, f: small ? 12.5 : 15 });
      });
      // The buffers. A part comes in from the left, the kernel makes it bright, and then it leaves from the left.
      range(3, (q) => { const used = view === "three" || q === 0; L.push({ k: `b${q}`, t: "area", x: BX(q), y: G.buf, w: BW, h: G.bh, r: 4, c: "bd-solid", tone: EMPTY, o: used ? 1 : 0.45 }); });
      jobs.forEach((j) => {
        if (c.t1 <= j.in[0] || c.t0 >= j.out[1]) return;
        const box = [BX(j.q), G.buf, BW, G.bh];
        add(strip(`a${j.i}`, j.in, c, box, { tone: mix(hue(j.i), 38, EMPTY), r: 4 }));
        add(strip(`f${j.i}`, j.run, c, box, { tone: hue(j.i), r: 4 }));
        add(strip(`h${j.i}`, j.out, c, [box[0] - 1, box[1] - 1, box[2] + 2, box[3] + 2], { tone: EMPTY, r: 4 }));
      });
      range(3, (q) => text(`l${q}`, BX(q) + 8, G.buf + G.bh / 2 + 1, small ? `buffer ${q + 1}` : `buffer ${q + 1}${view === "three" ? `, stream ${q + 1}` : ""}`, { c: "is-over is-strong", f: small ? 11.5 : 13, o: view === "three" || q === 0 ? 1 : 0.4 }));
      // The cores have the colour of the part that they work on.
      const now = jobs.map((j) => [busy(j.run), j]).sort((p, q) => q[0] - p[0])[0], on = now[0] > 0 && (now[0] > 0.3 * (c.t1 - c.t0) || c.t0 === c.t1) ? now[1] : null;
      text("tc", G.x + 12, G.core + CP - 1, "cores", { c: "is-strong" });
      range(2 * G.cols, (i) => L.push({ k: `c${i}`, t: "cell", x: G.x + G.left + CP * ((i % G.cols) + 0.5), y: G.core + CP * (Math.floor(i / G.cols) + 0.5) - 1, w: CP - 3, h: CP - 3, r: 2.5, ...(on ? { tone: hue(on.i), c: "is-f is-thin", g: 0.035 } : { c: "is-c7 is-thin", g: 0 }), o: on ? 1 : 0.5, z: 0.2 }));
      // Small packets on their way: each one belongs to the place that is copied at its moment.
      if (c.live) jobs.forEach((j) => [["in", 1], ["out", -1]].forEach(([way, dir]) => {
        const [a, b] = j[way], s = Math.max(a, c.t0), e = Math.min(b, c.t1);
        if (e <= s) return;
        const n = Math.max(1, Math.round((11 * (e - s)) / (b - a)));
        range(n, (m) => { const t = s + ((m + 0.5) / n) * (e - s), u = (t - a) / (b - a), up = [SX(j.i) + sl * u, G.host + G.hh + 4], down = [BX(j.q) + BW * u, G.buf - 4], [from, to] = dir > 0 ? [up, down] : [down, up]; L.push({ k: `m${way}${j.i}-${f.i}-${m}`, t: "cell", x: to[0], y: to[1], w: 0.4, h: 0.4, r: 1.5, tone: hue(j.i), c: "is-f is-thin", g: 0.12, z: 0.5, start: [...from, ...(small ? [7, 7] : [10, 10])], delay: (t - c.t0) * c.rate, time: 0.26, ease: "lin" }); });
      }));
      // The chart.
      const X = (t) => G.x + G.axis + ((G.w - G.axis - (small ? 4 : 10)) * t) / T1, Y = (r) => G.top + G.step * r;
      const foot = Y(2) + G.bar / 2 + 6, step = [10, 20, 50, 100, 200, 500, 1000].find((q) => T1 / q < 8);
      for (let t = 0; t <= T1; t += step) { L.push({ k: `g${t}`, t: "line", x: X(t), y: Y(0) - G.bar / 2 - 4, x2: X(t), y2: foot, c: "is-hair is-grid" }); text(`x${t}`, X(t), foot + 11, t ? comma(t) : "0", { a: "middle", c: "is-tick", f: small ? 11 : 12 }); }
      text("xn", X(T1), foot + (small ? 26 : 27), "ms", { a: "end", f: 12 });
      ["to the GPU", "cores", "to the host"].forEach((s, r) => { text(`y${r}`, G.x, Y(r), s, { c: "is-strong", f: small ? 12 : 13 }); L.push({ k: `w${r}`, t: "area", x: X(0), y: Y(r) - G.bar / 2, w: X(T1) - X(0), h: G.bar, r: 3, c: "bd-solid", tone: EMPTY, o: 0.5 }); });
      jobs.forEach((j) => ["in", "run", "out"].forEach((way, r) => {
        const [a, b] = j[way], x = X(a), w = X(b) - x;
        add(strip(`p${way}${j.i}`, j[way], c, [x + 0.6, Y(r) - G.bar / 2, w - 1.2, G.bar], { tone: hue(j.i) }));
        if (w > 13 && c.t1 > (a + b) / 2) text(`q${way}${j.i}`, x + w / 2, Y(r) + 1, String(j.i + 1), { a: "middle", c: `is-num ${onRamp(j.i / (k - 1))}`, f: small ? 11.5 : 13, ...(c.live && c.t0 < (a + b) / 2 ? { delay: ((a + b) / 2 - c.t0) * c.rate } : {}) });
      }));
      if (view === "three") { L.push({ k: "old", t: "line", x: X(T1), y: Y(0) - G.bar / 2 - 6, x2: X(T1), y2: foot, c: "is-dash", w: 1.6 }); text("ot", X(T1) - 8, Y(0), `one stream: ${ms(T1)}`, { a: "end", c: "is-over" }); }
      L.push(...hand(c, X, Y(0) - G.bar / 2 - 13, foot, ms, { f: small ? 13 : 15, end: G.x + G.w - (small ? 52 : 62) }));
      board.draw(L, instant);
      last = f;
      const worked = sum(jobs.map((j) => Math.max(0, Math.min(j.run[1], c.t1) - Math.min(j.run[0], c.t1))));
      show([["one stream", ms(T1)], ["three streams", ms(T3), "is-ok"], ["busy cores", c.t1 ? percent(worked / c.t1) : "?"]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const slow = Math.max(IN, kernel, OUT), name = slow === kernel ? "the kernel" : "the copy to the GPU";
      if (f.i === 0) return `The array doesn't fit into the memory of the GPU and must therefore pass through it in parts. For one part, a copy takes about ${ms(IN)} and the kernel ${ms(kernel)}.`;
      if (view === "one") return f.end ? `Every part takes ${ms(IN + kernel + OUT)}, which adds up to **${ms(all(1))}** for all ${k} of them. Only one of the three rows is ever busy, although the GPU could work on all three at once.` : "With a single stream, everything happens one after the other. A part goes to the GPU, through the kernel and back before the next one can start.";
      return f.end ? `With three streams, we're done after only **${ms(all(3))}**. Once all three rows are busy, another part is finished every ${ms(slow)}, the time of the slowest step, ${name}.` : "Now every buffer has a stream of its own. While the kernel works on one part, the next one is already coming in and the results of the previous one are leaving.";
    }
    player = film(fig, scenes(), 1000, draw, say);
    const ui2 = tools(ui);
    ui2.slider("Parts", { min: 3, max: 16, value: k }, (v) => { k = v; swap(player, scenes()); });
    ui2.slider("Kernel", { min: Math.log2(5), max: Math.log2(90), step: 0.01, value: Math.log2(kernel), format: (v) => ms(Math.abs(v - Math.log2(KERNEL)) < 0.05 ? KERNEL : 2 ** v) }, (v) => { kernel = Math.abs(v - Math.log2(KERNEL)) < 0.05 ? KERNEL : 2 ** v; swap(player, scenes()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- cut-the-runs */
  /* Five sorted runs with keys of 8 bits. The host looks for the largest x with at most m smaller keys in all runs together. It finds the bits
     of x from the left to the right, and for each one, it counts with a binary search in every run. */
  register("cut-the-runs", (fig) => {
    const R = 5, LENGTH = [56, 44, 60, 48, 52];
    let view = "random", seed = 48003, m = 0, x = null, player = null, last = null, runs = [], total = 0, plan = null;
    const ui = frame(fig, { title: "The right place for the cuts", tabs: [["random", "Different keys"], ["equal", "Many equal keys"]], tab: view, onTab: (v) => { view = v; renew(); change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 388 : 384, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const G = small ? { x: 34, p: 5.75, top: 145, step: 33, h: 21, count: 420, bits: 92, bp: 26, by: 22, sx: 12, sw: 406, sy: 74, sum: 342 } : { x: 66, p: 11.4, top: 134, step: 37, h: 24, count: 800, bits: 118, bp: 30, by: 26, sx: 420, sw: 400, sy: 26, sum: 346 };
    const below = (run, v) => { let a = 0, b = run.length; while (a < b) { const q = (a + b) >> 1; if (run[q] < v) a = q + 1; else b = q; } return a; };
    function renew() {
      const r = rng(seed);
      runs = LENGTH.map((n) => range(n, () => (view === "random" ? Math.floor(256 * r()) : 40 + 50 * Math.floor(4 * r()))).sort((a, b) => a - b));
      total = sum(LENGTH); x = null;
      if (!m) m = Math.round(total / 3);
      solve();
    }
    function solve() {
      let key = 0;
      const bits = range(8, (i) => { const t = key + (128 >> i), counts = runs.map((q) => below(q, t)), s = sum(counts), ok = s <= m; if (ok) key = t; return { i, t, counts, s, ok, key }; });
      const counts = runs.map((q) => below(q, key)), more = [];
      let rest = m - sum(counts);
      runs.forEach((q, r) => { const e = Math.min(rest, below(q, key + 1) - counts[r]); if (e > 0) { more.push([r, e]); rest -= e; } });
      plan = { bits, key, counts, more };
    }
    const scenes = () => [{ step: 0, hold: 3.6 }, ...plan.bits.map((b) => ({ step: 1, b, hold: b.i < 2 ? 3 : 1.9 })), { step: 2, taken: 0, hold: plan.more.length ? 4.2 : 6 }, ...plan.more.map((q, i) => ({ step: 2, taken: i + 1, hold: i === plan.more.length - 1 ? 6 : 1.7 }))];
    const SX = (v) => G.sx + (G.sw * v) / 256;

    function draw(f, instant) {
      const L = [], text = (k, a, b, s, q) => L.push({ k, t: "text", x: a, y: b, s, a: "start", f: F, ...q }), mine = x != null, b = f.b, at = mine ? x : f.step === 0 ? 0 : f.step === 1 ? b.t : plan.key;
      const counts = runs.map((q) => below(q, at)), extra = runs.map(() => 0);
      if (!mine && f.step === 2) plan.more.slice(0, f.taken).forEach(([r, e]) => { extra[r] = e; });
      const cuts = counts.map((n, r) => n + extra[r]), all = sum(cuts), good = all === m, over = all > m, look = good ? "is-ok" : over ? "is-bad" : "is-cur", short = !mine && f.step === 2 && !good;
      // The bits of x.
      const known = mine ? null : f.step === 0 ? 0 : f.step === 1 ? b.i : 8, value = mine ? x : f.step === 0 ? 0 : f.step === 1 ? b.t : plan.key;
      text("bl", small ? 12 : 66, G.by, "x in bits", { c: "is-strong", a: small ? "start" : "start" });
      range(8, (i) => { const set = (value >> (7 - i)) & 1, here = !mine && f.step === 1 && i === b.i, open = !mine && i >= known && !here; L.push({ k: `b${i}`, t: "cell", x: G.bits + G.bp * i + (small ? 0 : 26), y: G.by, w: G.bp - 4, h: small ? 24 : 27, r: 5, s: open ? "" : String(set), f: small ? 14 : 16, c: here ? (b.ok ? "is-ok is-f" : "is-bad is-thick") : open ? "is-slot" : set ? "is-cur" : "", g: here ? 0.12 : 0, z: here ? 0.6 : 0.2 }); });
      if (!mine && f.step === 1 && !b.ok) text("back", G.bits + G.bp * b.i + (small ? 0 : 26), G.by + (small ? 21 : 23), "→ 0", { a: "middle", c: "is-num is-bad", f: 12 });
      // The scale of the keys, with x as a knob.
      range(64, (i) => L.push({ k: `s${i}`, t: "area", x: SX(4 * i), y: G.sy - 5, w: G.sw / 64 + 0.4, h: 10, r: 0, c: "bd-solid", tone: ramp((4 * i + 2) / 255), o: 4 * i < at ? 1 : 0.35 }));
      const kx = SX(at), label = `x = ${at}`, lw = small ? 58 : 66;
      L.push({ k: "kl", t: "line", x: kx, y: G.sy - 10, x2: kx, y2: G.sy + 12, c: "is-cur", w: 2.4, g: 0.08, z: 0.8 }, { k: "kn", t: "cell", x: clamp(kx, G.sx + lw / 2 - 4, G.sx + G.sw - lw / 2 + 4), y: G.sy + 24, w: lw, h: 22, r: 8, s: label, f: small ? 12.5 : 14, c: "is-cur is-f", g: 0.1, z: 0.9 });
      if (kx > G.sx + 16) text("s-0", G.sx, G.sy - 15, "0", { c: "is-tick", f: 12 }); if (kx < G.sx + G.sw - 34) text("s-1", G.sx + G.sw, G.sy - 15, "255", { a: "end", c: "is-tick", f: 12 });
      // The runs, with the keys before the cut in full colour.
      text("rl", small ? 12 : 66, G.top - (small ? 23 : 26), "five sorted runs", { c: "is-strong" }); text("rc", G.count, G.top - (small ? 23 : 26), "before the cut", { a: "end", c: "is-strong" });
      runs.forEach((run, r) => {
        const y = G.top + G.step * r, n = cuts[r], cx = G.x + G.p * n;
        text(`n${r}`, small ? 12 : 66 - 12, y, small ? String(r + 1) : `run ${r + 1}`, { a: small ? "start" : "end", f: small ? 12.5 : 13 });
        run.forEach((v, i) => { const equal = f.step === 2 && !mine && v === plan.key && plan.more.length && i >= counts[r]; L.push({ k: `k${r}-${i}`, t: "cell", x: G.x + G.p * (i + 0.5), y, w: G.p - (small ? 1.1 : 1.8), h: G.h, r: small ? 1.5 : 2.5, v: v / 255, o: i < n ? 1 : equal ? 0.62 : 0.24, g: i >= counts[r] && i < n ? 0.12 : 0, z: i < n ? 0.35 : 0.05, delay: !instant && equal && i < n ? 0.02 * (i - counts[r]) : 0 }); });
        L.push({ k: `c${r}`, t: "line", x: cx, y: y - G.h / 2 - 5, x2: cx, y2: y + G.h / 2 + 5, c: look, w: 2.8, g: 0.12, z: 0.95, time: instant ? undefined : 0.55, ease: "io", delay: instant ? 0 : 0.04 * r });
        text(`q${r}`, G.count, y, `${n}`, { a: "end", c: `is-num ${extra[r] ? "is-ok" : ""}`, f: small ? 14 : 16 });
      });
      // The sum, next to the size that we want.
      const y = G.sum, BX = small ? 12 : 66, BW = small ? 340 : 640, wide = (v) => (BW * v) / total;
      L.push({ k: "bar0", t: "area", x: BX, y: y - 9, w: BW, h: 18, r: 4, c: "bd-solid", tone: EMPTY }, { k: "bar1", t: "area", x: BX, y: y - 9, w: Math.max(1, wide(all)), h: 18, r: 4, c: `bd-solid ${look}`, tone: good ? "var(--vz-ok)" : over ? "var(--vz-bad)" : "var(--vz-cur)", o: 0.85 });
      L.push({ k: "goal", t: "line", x: BX + wide(m), y: y - 17, x2: BX + wide(m), y2: y + 15, c: "is-strong", w: 2.4, z: 0.9 }); text("gt", BX + wide(m), y + 27, `m = ${m}`, { a: "middle", c: "is-num is-strong", f: small ? 13 : 14 });
      text("st", G.count, y, `${all}`, { a: "end", c: `is-num ${look}`, f: small ? 17 : 20 }); text("sl", small ? 12 : G.count, small ? y - 24 : y + 27, small ? "smaller keys in all runs together" : "together", { a: small ? "start" : "end", c: small ? "is-strong" : "" });
      L.push({ k: "grab", t: "area", x: G.sx - 10, y: G.sy - 14, w: G.sw + 20, h: 52, r: 6, c: "is-soft is-grab", o: 0.01, grip: [kx, G.sy], say: `x is ${at}: ${plural(sum(counts), "key")} smaller, and m is ${m}` });
      board.draw(L, instant);
      last = f;
      show([["before the cuts", all, good ? "is-ok" : over ? "is-bad" : ""], ["wanted", m], ["searches", mine ? R : f.step === 0 ? 0 : (f.step === 1 ? b.i + 1 : 8) * R]]);
      ui.setCaption(mine ? own() : say(f));
    }
    // What the cuts of the reader are like.
    function own() {
      const s = sum(runs.map((q) => below(q, x))), eq = sum(runs.map((q) => below(q, x + 1))) - s;
      return s === m ? `Exactly ${plural(m, "key is", "keys are")} smaller than ${x}. These cuts are right.`
        : s > m ? `With x = ${x}, there are ${plural(s, "key")} before the cuts. That's more than we need, and x must become smaller.`
        : `With x = ${x}, there ${s === 1 ? "is" : "are"} only ${plural(s, "key")} before the cuts. ${s + eq > m ? `But as ${plural(eq, "key is", "keys are")} equal to ${x}, any larger x would give us too many.` : "We need more of them, and x can still become larger."}`;
    }
    function say({ step, b, taken }) {
      const s = sum(plan.counts), eq = sum(runs.map((q) => below(q, plan.key + 1))) - s, n = m - s, from = plan.more.map(([r]) => `run ${r + 1}`);
      if (step === 0) return `The next part of the result consists of the ${m === 1 ? "smallest key" : `${m} smallest keys`} of all runs together. To find ${m === 1 ? "it" : "them"}, we look for a key x with exactly ${plural(m, "smaller key")}.`;
      if (step === 1 && !b.i) return `We start with the highest bit of x. For x = ${b.t}, a binary search in every run finds ${plural(b.s, "smaller key")} in total. ${b.ok ? (b.s === m ? "That's exactly right, and the bit stays 1." : "That isn't too many, and the bit stays 1.") : "That's too many, and the bit must be 0."}`;
      if (step === 1) return `The other seven bits follow in the same way, from the highest to the lowest. A bit only stays 1 if at most ${plural(m, "key is", "keys are")} smaller than x.`;
      if (!plan.more.length) return `With x = ${plan.key}, there are exactly ${plural(m, "key")} before the cuts, and these are the next part of the result. Real keys have 32 bits, and the search then takes 32 steps rather than 8.`;
      if (!taken) return `The search ends with x = ${plan.key}, which has ${s ? `only ${plural(s, "smaller key")}` : "no smaller keys at all"}. Since ${plural(eq, "key is", "keys are")} equal to ${plan.key}, ${m === total ? "no x with 8 bits is large enough" : "the next larger x would already have too many"}.`;
      return `We still need ${plural(n, "key that's", "keys that are")} equal to ${plan.key}, no matter which ${n === 1 ? "one. It comes" : "ones. They come"} from ${from[0]}${from.length > 1 ? ` first, then from ${from[1]}${from.length > 2 ? " and so on" : ""}, until we have all ${m}` : ""}.`;
    }
    renew();
    player = film(fig, scenes(), 1000, draw, say);
    const ui2 = tools(ui);
    ui2.slider("Keys that we need (m)", { min: 1, max: total, value: m }, (v) => { m = v; x = null; solve(); swap(player, scenes()); });
    ui2.button("New runs", () => { seed++; renew(); change(player, scenes()); });
    board.drag((k, px, py, phase) => {
      if (phase === "start") { player.touched = true; player.pause(); }
      if (phase === "end") return;
      x = clamp(Math.round(((px - G.sx) / G.sw) * 256), 0, 255);
      draw(last, true);
    });
    const go = player.go.bind(player); player.go = (...a) => { x = null; go(...a); };          // the player goes back to its own x
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ---------------------------------------------------------- border-timeline */
  /* Two GPUs, three steps of the plate, and what waits for what. A block is a number of rows that a kernel calculates, or a row on its way. The
     GPUs first write the first values of the plate, and after the last step, the plate is changed again. If the reader takes a wait away, one
     thing is slower than usual, and the plan is calculated without this wait. */
  register("border-timeline", (fig) => {
    const STEPS = 3, REST = 16, EDGE = 2.4;           // µs for the rows of a half, and for the rows at the border
    let view = "all", ratio = 0.5, cut = null, player = null, last = null;
    const ui = frame(fig, { title: "Three steps on two GPUs", tabs: [["all", "All rows, then the exchange"], ["edge", "The border first"]], tab: view, onTab: (v) => { view = v; cut = null; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 660 : 860, H = small ? 366 : 350, board = new Board(ui, W, H, small ? { min: 660 } : {}), show = facts(ui.stage), F = small ? 12 : 13;
    const X0 = small ? 8 : 108, X1 = W - (small ? 8 : 14), ROW = small ? { k0: 66, l0: 142, l1: 206, k1: 282 } : { k0: 56, l0: 130, l1: 190, k1: 264 }, BAR = small ? 30 : 32, FOOT = small ? 326 : 308;
    /* The plan. `slow` is what takes longer than usual, so that a missing wait matters. */
    function plan(which, missing) {
      const copy = REST * ratio, list = {}, edge = which === "edge", add = (k, row, a, long, more) => (list[k] = { k, row, a, b: a + long, ...more }), free = { k0: 0, k1: 0, l0: 0, l1: 0 };
      const late = { first: missing === 2 ? 26 : 6, edge: missing === 1 ? 13 : EDGE, copy: (s, g) => (missing === 3 && s === 1 && g === 0 ? REST * 1.6 : missing === 4 && s === STEPS - 1 && g === 0 ? Math.max(copy, REST * 1.5) : copy) };
      for (const g of [0, 1]) free[`k${g}`] = add(`first${g}`, `k${g}`, 0, g ? late.first : 5, { kind: "first" }).b;
      range(STEPS, (s) => {
        const rows = [0, 1].map((g) => {
          let a = free[`k${g}`];
          if (s && !(missing === 3 && s === 2 && g === 1)) a = Math.max(a, list[`c${1 - g}-${s - 1}`].b);        // the new row of the other GPU has arrived
          if (!edge) { const q = add(`w${g}-${s}`, `k${g}`, a, REST + EDGE, { kind: "rest", s, g }); free[`k${g}`] = q.b; return q; }
          const q = add(`e${g}-${s}`, `k${g}`, a, s === 1 && g === 0 ? late.edge : EDGE, { kind: "edge", s, g });
          free[`k${g}`] = add(`w${g}-${s}`, `k${g}`, q.b, REST, { kind: "rest", s, g }).b;
          return q;
        });
        for (const g of [0, 1]) {
          let a = free[`l${g}`];
          if (!(missing === 1 && s === 1 && g === 0)) a = Math.max(a, rows[g].b); else a = Math.max(a, rows[g].a + 1);         // its own row is ready
          if (s === 0 && !(missing === 2 && g === 0)) a = Math.max(a, list[`first${1 - g}`].b);        // the other GPU doesn't use the place any more
          free[`l${g}`] = add(`c${g}-${s}`, `l${g}`, a, late.copy(s, g), { kind: "copy", s, g }).b;
        }
      });
      for (const g of [0, 1]) { const c = list[`c${g}-${STEPS - 1}`], other = list[`c${1 - g}-${STEPS - 1}`]; add(`last${g}`, `k${g}`, Math.max(free[`k${g}`], missing === 4 && g === 0 ? 0 : c.b, other.b * (missing === 4 && g === 0 ? 0 : 1)), 8, { kind: "last" }); }
      return { list, end: Math.max(...Object.values(list).map((q) => q.b)) };
    }
    const longest = () => Math.max(plan("all").end, plan("edge", cut).end), rate = () => 9 / longest();
    const scenes = () => { const end = plan(view, cut).end; return moments(end, 12, rate(), { intro: 1.6, rest: 6 }).map((f) => ({ ...f, film: `${view}${cut}` })); };
    const ARROWS = { 1: ["e0-1", "c0-1"], 2: ["first1", "c0-0"], 3: ["c0-1", "e1-2"], 4: ["c0-2", "last0"] };
    const TELL = {
      1: "The link no longer waits for GPU 0. If the kernel is a little late, **the copy takes the old row**, and GPU 1 calculates with outdated values.",
      2: "The link no longer waits for GPU 1. This GPU is still writing the first values of the plate and **overwrites the row that has just arrived**.",
      3: "GPU 1 no longer waits for the link. If the copy takes longer than usual, **the kernel reads the row before it has arrived**.",
      4: "GPU 0 no longer waits for its own copy. The program is already changing the plate again, and **a mixture of old and new values arrives**.",
    };

    function draw(f, instant) {
      const c = clockOf(f, last, instant, rate(), player), L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), P = plan(view, cut), T = longest() * 1.01, X = (t) => X0 + ((X1 - X0) * t) / T, edge = view === "edge";
      const names = [["k0", "GPU 0", "kernels", 0], ["l0", "GPU 0", "link", 0], ["l1", "GPU 1", "link", 1], ["k1", "GPU 1", "kernels", 1]];
      names.forEach(([r, a, b, g]) => {
        L.push({ k: `r${r}`, t: "area", x: X0, y: ROW[r] - BAR / 2, w: X1 - X0, h: BAR, r: 4, c: "bd-solid", tone: EMPTY, o: 0.55 });
        if (small) text(`n${r}`, X0, ROW[r] + (g ? 1 : -1) * (BAR / 2 + 12), `${a}, ${b}`, { c: "is-strong", tone: null });
        else { text(`n${r}`, X0 - 12, ROW[r] - 8, a, { a: "end", c: `is-strong ${g ? "is-c0" : "is-c5"}` }); text(`m${r}`, X0 - 12, ROW[r] + 8, b, { a: "end" }); }
      });
      // The time in which the cores of a GPU wait.
      for (const g of [0, 1]) {
        const row = Object.values(P.list).filter((q) => q.row === `k${g}`).sort((p, q) => p.a - q.a);
        row.slice(1).forEach((q, i) => { const a = row[i].b; if (q.a - a > 0.4 && c.t1 > a) { const ab = [a, q.a], u = done(ab, c.t1), y = ROW[`k${g}`]; L.push({ k: `i${g}-${i}`, t: "line", x: X(a) + 3, y, x2: X(a) + 3 + (X(q.a) - X(a) - 6) * u, y2: y, c: "is-bad is-dash", w: 2, g: 0, ...glide(ab, c), ...(c.live && c.t0 <= a ? { start: [X(a) + 3, y] } : {}) }); } });
      }
      for (const q of Object.values(P.list)) {
        const y = ROW[q.row], g = q.row[1] === "1" ? 1 : 0, x = X(q.a), w = X(q.b) - x, tone = q.kind === "copy" ? HUE[g] : q.kind === "edge" ? HUE[g] : q.kind === "rest" ? mix(HUE[g], 46) : mix("var(--vz-c7)", 55);
        const s = strip(q.k, [q.a, q.b], c, [x + 0.8, y - BAR / 2, w - 1.6, BAR], { tone, r: 4 });
        if (s) L.push(s);
        const label = q.kind === "copy" ? ["row", "a row"] : q.kind === "rest" ? (edge ? ["others", "the other rows"] : ["all rows", "all rows"]) : q.kind === "first" ? ["first", "first values"] : q.kind === "last" ? ["new", "changes"] : null;
        const s2 = label && (w > label[1].length * 6.9 ? label[1] : w > label[0].length * 7 ? label[0] : null);
        if (s2 && c.t1 >= q.a + 0.6 * (q.b - q.a)) text(`t${q.k}`, x + w / 2, y + 1, s2, { a: "middle", c: q.kind === "copy" ? onHue(g) : "is-strong", f: 12, ...(c.live && c.t0 < q.a + 0.6 * (q.b - q.a) ? { delay: (q.a + 0.6 * (q.b - q.a) - c.t0) * c.rate } : {}) });
      }
      // The waits of the copies from GPU 0 to GPU 1. The four numbered ones can be taken away.
      const arrow = (k, from, to, n) => {
        const p = P.list[from], q = P.list[to];
        if (!p || !q || c.t1 < q.a - 1e-9 && !(cut === n && c.t1 >= Math.min(p.b, q.a))) return;
        const gone = cut === n, up = ROW[p.row] < ROW[q.row] ? 1 : -1, x = X(p.b), y = ROW[p.row] + up * (BAR / 2 + 1), x2 = X(q.a) + (q.a > p.b + 0.2 ? 0 : 3), y2 = ROW[q.row] - up * (BAR / 2 + 2), far = Math.abs(y2 - y) > 60;
        L.push({ k, t: "line", x, y, x2, y2, c: `${gone ? "is-bad is-dash" : n ? "is-cur" : "is-c7"}`, w: n ? 2.2 : 1.4, head: n ? 9 : 7, o: n ? 1 : 0.6, g: n && !gone ? 0.06 : 0, z: 0.7, q: far ? [(x + x2) / 2 + (small ? 7 : 12), (y + y2) / 2] : undefined, ...(c.live && c.t0 < q.a ? { delay: Math.max(0, (Math.min(p.b, q.a) - c.t0) * c.rate) } : {}) });
        if (n) { const my = far ? ROW.l1 + (small ? 38 : 37) : (y + y2) / 2, u = (my - y) / (y2 - y), qx = (x + x2) / 2 + (far ? (small ? 7 : 12) : 0), mx = (1 - u) ** 2 * x + 2 * u * (1 - u) * qx + u * u * x2 + (small ? 9 : 12); L.push({ k: `${k}n`, t: "dot", x: mx, y: my, r: small ? 8.5 : 10, s: String(n), f: small ? 11.5 : 13, c: gone ? "is-bad is-thick" : "is-cur is-f", g: gone ? 0 : 0.1, z: 0.9 }, { k: `a${n}`, t: "area", x: mx - 14, y: my - 14, w: 28, h: 28, r: 14, c: "is-soft is-pick", o: 0.01, say: gone ? `wait ${n} is missing: bring it back` : `wait ${n}: take it away` }); }
      };
      if (edge) {
        range(STEPS, (s) => [0, 1].forEach((g) => { const me = [`e${g}-${s}`, `c${g}-${s}`], next = [`c${g}-${s}`, `e${1 - g}-${s + 1}`]; if (!(g === 0 && s === 1)) { arrow(`p${g}${s}`, ...me); if (s < 2) arrow(`q${g}${s}`, ...next); } }));
        for (const n of [1, 2, 3, 4]) arrow(`w${n}`, ...ARROWS[n], n);
      } else range(STEPS, (s) => [0, 1].forEach((g) => { arrow(`p${g}${s}`, `w${g}-${s}`, `c${g}-${s}`); if (s < 2) arrow(`q${g}${s}`, `c${g}-${s}`, `w${1 - g}-${s + 1}`); }));
      // What goes wrong.
      if (cut) {
        const at = cut === 1 ? P.list["c0-1"].a + 1 : cut === 2 ? P.list["c0-0"].b : cut === 3 ? P.list["e1-2"].a + EDGE / 2 : P.list.last0.a + 2, r = cut === 1 ? "l0" : cut === 2 ? "k1" : cut === 3 ? "k1" : "k0";
        if (c.t1 >= at) L.push({ k: "bad", t: "dot", x: X(at), y: ROW[r] + (r === "k0" ? -1 : 1) * (BAR / 2 + 6), r: small ? 13 : 14, s: "!", f: small ? 17 : 19, c: "is-bad is-f", g: 0.3, z: 1, ...(c.live && c.t0 < at ? { delay: (at - c.t0) * c.rate } : {}) });
      }
      const stepT = [5, 10, 20, 25, 50].find((q) => T / q < 11);
      for (let t = 0; t <= T; t += stepT) { L.push({ k: `g${t}`, t: "line", x: X(t), y: FOOT, x2: X(t), y2: FOOT + 5, c: "is-axis" }); text(`x${t}`, X(t), FOOT + 15, String(t), { a: "middle", c: "is-tick", f: 12 }); }
      L.push({ k: "axis", t: "line", x: X0, y: FOOT, x2: X1, y2: FOOT, c: "is-axis" }); text("xn", X1, FOOT + 31, "µs", { a: "end", f: 12 });
      L.push(...hand(c, X, small ? 18 : 16, FOOT, (t) => nb(`${Math.round(t)} µs`), { f: 14, end: X1 - 44 }));
      board.draw(L, instant);
      last = f;
      const each = (which) => { const Q = plan(which).list, a = which === "edge" ? "e0-" : "w0-"; return Q[`${a}2`].a - Q[`${a}1`].a; }, copy = REST * ratio;
      show([["a step, all rows first", nb(`${fixed(each("all"), 1)} µs`)], ["a step, the border first", nb(`${fixed(each("edge"), 1)} µs`), "is-ok"], ["a copy", nb(`${fixed(copy, 1)} µs`)]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const copy = REST * ratio, long = copy > REST;
      if (cut) return TELL[cut];
      if (view === "all") return f.i === 0 ? "Our two GPUs calculate three steps of the plate. After every step, both of them send the row at their border to the other one." : `A GPU first calculates all of its rows and then waits for the row from the other side. Every step therefore takes ${nb(`${fixed(copy, copy % 1 ? 1 : 0)} µs`)} longer, the time of a copy.`;
      return !f.end ? `The rows at the border now come first. While they're on their way, the GPU calculates all the other rows, ${long ? "but this time, the copy takes even longer" : "and the next step can begin right after them"}.`
        : `${long ? "The other rows can't cover such a long copy, and the GPUs still have to wait." : "Since the copies are finished before the other rows, the exchange no longer costs us anything."} The arrows show what waits for what. Click on a number to remove this wait.`;
    }
    player = film(fig, scenes(), 1000, draw, say);
    tools(ui).slider("Copy", { min: 0.1, max: 2, step: 0.05, value: ratio, format: (v) => nb(`${fixed(REST * v, 1)} µs`) }, (v) => { ratio = v; cut = null; swap(player, scenes()); });
    board.pick((k) => { const n = /^a(\d)$/.exec(k); if (!n) return; cut = cut === +n[1] ? null : +n[1]; if (cut) change(player, scenes()); else swap(player, scenes()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- message-cost */
  /* The time of a message over its size. The seven points were measured on a laptop. The curve is α + β·m, and the reader can drag its two
     ends: the left one changes the latency α, and the right one changes the bandwidth 1/β. */
  register("message-cost", (fig) => {
    const LAPTOP = { alpha: MEASURED.alpha, rate: MEASURED.rate };
    let q = { ...LAPTOP }, m = 44e3, which = "laptop", player = null, last = null;
    const ui = frame(fig, { title: "The cost of a message" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 384 : 382, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13, MAX = 64e6;
    const C = chart({ k: "c", x: small ? 44 : 70, y: 48, w: small ? 374 : 762, h: small ? 236 : 236, xs: [1, MAX], ys: [1, 1e4], logx: true, logy: true, xt: small ? [1, 1e3, 1e6] : [1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7], yt: [1, 10, 100, 1000, 10000], xf: (v) => (v === 1 ? "1 byte" : size(v)), yf: (v) => (v >= 1000 ? `${v / 1000} ms` : `${v} µs`), xname: "" });
    const [CX, CW, CY, CH] = [C.X(1), C.X(MAX) - C.X(1), C.Y(1e4), C.Y(1) - C.Y(1e4)], BY = small ? 346 : 344, BX = small ? 12 : 70, BW = small ? 406 : 762;
    const at = (x) => { const v = MAX ** clamp((x - CX) / CW, 0, 1), half = q.alpha * 1000 * q.rate; return Math.abs(C.X(v) - C.X(half)) < 5 ? half : v; };
    const whole = (b) => size(b < 1000 ? Math.round(b) : b);
    function draw(f, instant) {
      const top = (v) => clamp(v, 1, 1e4), Y = (v) => C.Y(top(v)), L = C.shapes.filter((g) => !(g.a === "end" && g.t === "text" && Math.abs(g.y - Y(q.alpha)) < 14)), text = (k, x, y, s, a) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...a }), N = 48, bytes = (v) => v / (1000 * q.rate), now = q.alpha + bytes(m), half = q.alpha * 1000 * q.rate, move = instant ? {} : { time: 0.8, ease: "io" };
      const pts = range(N + 1, (i) => { const v = MAX ** (i / N); return [C.X(v), Y(q.alpha + bytes(v))]; });
      // The two parts of the sum, as straight lines.
      const x0 = clamp(1000 * q.rate, 1, MAX), x1 = clamp(1e4 * 1000 * q.rate, 1, MAX);
      L.push({ k: "la", t: "line", x: CX, y: Y(q.alpha), x2: CX + CW, y2: Y(q.alpha), c: "is-c1 is-dash", w: 1.6, ...move }, { k: "lb", t: "line", x: C.X(x0), y: Y(bytes(x0)), x2: C.X(x1), y2: Y(bytes(x1)), c: "is-c0 is-dash", w: 1.6, ...move });
      text("ta", CX + CW - 4, Y(q.alpha) + (Y(q.alpha) > CY + CH - 20 ? -11 : 13), small ? "latency" : "only the latency", { a: "end", c: "is-c1 is-over", ...move });
      const bx = clamp(m < half ? half * 30 : half / 25, 1e3, 5e6); text("tb", C.X(bx) + 8, Y(bytes(bx)) + 14, "only the bytes", { c: "is-c0 is-over", o: Y(bytes(bx)) + 14 < CY + CH - 6 ? 1 : 0, ...move });
      L.push(...curve("m", pts, "is-c2", { w: 3.4, g: 0.1, z: 0.4, ...move }));
      MEASURED.sizes.forEach((b, i) => L.push({ k: `p${i}`, t: "dot", x: C.X(b), y: C.Y(MEASURED.times[i]), r: small ? 4 : 5, c: "is-cur is-f", g: 0.1, z: 0.7 }));
      text("tp", C.X(MEASURED.sizes[1]), C.Y(MEASURED.times[1]) + (Math.abs(Y(q.alpha) - C.Y(MEASURED.times[1])) < 16 ? 30 : 18), "measured", { a: "middle", c: "is-cur is-over", ...move });
      // The size that the reader looks at.
      const x = C.X(m), label = whole(m), lw = 16 + 7.8 * label.length;
      L.push({ k: "vl", t: "line", x, y: CY - 8, x2: x, y2: CY + CH, c: "is-cur", w: 1.5, g: 0 }, { k: "vk", t: "cell", x: clamp(x, CX + lw / 2 - 10, CX + CW - lw / 2 + 6), y: CY - 19, w: lw, h: 22, r: 8, s: label, f: small ? 12.5 : 13.5, c: "is-cur is-f", g: 0.08, z: 0.9 }, { k: "vp", t: "dot", x, y: Y(now), r: 6, c: "is-ok is-f", g: 0.25, z: 0.9, ...move });
      // Its time, divided into the two parts.
      const share = q.alpha / now, sw = BW * share, tl = small ? 12.5 : 14;
      text("bt", BX, BY - 20, `this message: ${time(now)}`, { c: "is-strong", f: small ? 13 : 15 });
      L.push({ k: "ba", t: "area", x: BX, y: BY - 6, w: Math.max(2, sw - 1), h: 30, r: 5, c: "bd-solid", tone: "var(--vz-c1)", ...move }, { k: "bb", t: "area", x: BX + sw + 1, y: BY - 6, w: Math.max(2, BW - sw - 1), h: 30, r: 5, c: "bd-solid", tone: "var(--vz-c0)", ...move });
      if (sw > 110) text("ba1", BX + sw / 2, BY + 10, nb(`latency ${time(q.alpha)}`), { a: "middle", c: "is-on-fill", f: tl, ...move });
      if (BW - sw > 110) text("bb1", BX + (sw + BW) / 2, BY + 10, nb(`bytes ${time(bytes(m))}`), { a: "middle", c: "is-on-fill is-pale", f: tl, ...move });
      // What the reader can take.
      const ends = [["ea", CX, Y(q.alpha), "is-c1", "the latency", nb(`${two(q.alpha)} µs`)], ["eb", CX + CW, Y(q.alpha + bytes(MAX)), "is-c0", "the bandwidth", nb(`${two(q.rate)} GB/s`)]];
      L.push({ k: "size", t: "area", x: small ? x - 22 : CX + 24, y: CY - 32, w: small ? 44 : CW - 48, h: CH + 32, r: 4, c: "is-soft is-grab", o: 0.01, grip: [x, CY + CH / 2], say: `${label}: ${time(now)}` });
      ends.forEach(([k, ex, ey, c, name, v], i) => { L.push({ k: `${k}d`, t: "dot", x: ex, y: ey, r: small ? 9 : 10, c: `${c} is-f`, g: 0.18, z: 1, ...move }); text(`${k}t`, ex + (i ? -16 : 16), ey - 17, v, { a: i ? "end" : "start", c: `is-num ${c} is-over`, f: small ? 13.5 : 15, ...move }); L.push({ k, t: "area", x: ex - 18, y: ey - 18, w: 36, h: 36, r: 18, c: "is-soft is-grab", o: 0.01, say: `${name}: ${v}` }); });
      board.draw(L, instant);
      last = f;
      show([["latency", nb(`${two(q.alpha)} µs`)], ["bandwidth", nb(`${two(q.rate)} GB/s`)], ["half latency, half bytes", whole(half)]]);
      ui.setCaption(say(which, q, m));
    }
    function say(name, link, v) {
      const flow = (b) => b / (1000 * link.rate), t = link.alpha + flow(v), share = link.alpha / t, label = whole(v), far = Math.max(...MEASURED.sizes.map((b, i) => Math.abs((link.alpha + flow(b)) / MEASURED.times[i] - 1)));
      return share > 0.99 ? `Of the time for ${label}, practically everything is latency. The message could be a lot longer without taking noticeably more time.`
        : share > 0.9 ? `At ${label}, the latency makes up **${percent(share)}** of the time. A message with twice as many bytes takes only a little longer.`
        : share < 0.1 ? `At ${label}, the latency makes up only **${percent(share)}** of the time. From here on, a message with twice as many bytes takes nearly twice as long.`
        : Math.abs(share - 0.5) < 0.012 ? `At **${label}**, the latency and the bytes take equally long. ${name === "laptop" ? `With only two numbers, the curve fits all seven measurements to within ${percent(far)}.` : name === "model" ? "We'll use these round numbers in the rest of the chapter." : `This curve misses the measurements by up to ${percent(far)}.`}`
        : `A message with ${label} takes ${time(t)}, with the latency making up **${percent(share)}** of this time. ${name === "own" ? "Both ends of the curve can be dragged." : "You get a different link by dragging the ends of the curve."}`;
    }
    const settle = () => { player.touched = true; player.pause(); draw({}, true); }, scene = (name, v) => ({ name, m: v, hold: 1 });
    const use = (name) => { which = name; if (name !== "own") q = { ...(name === "laptop" ? LAPTOP : MODEL) }; link.set(name); };
    const link = tools(ui).toggle("Link", [["laptop", "our laptop"], ["model", "the model of this chapter"]], which, (v) => { which = v; q = { ...(v === "laptop" ? LAPTOP : MODEL) }; player.touched = true; player.pause(); draw({}, false); });
    player = film(fig, [scene("laptop", 64), scene("laptop", MEASURED.alpha * 1000 * MEASURED.rate), scene("laptop", 4e6), scene("model", MODEL.alpha * 1000 * MODEL.rate)], 4600, (f, instant) => { if (f.name) { use(f.name); m = f.m; } draw(f, instant); }, (f) => say(f.name, f.name === "laptop" ? LAPTOP : MODEL, f.m));
    board.drag((k, x, y, phase) => {
      if (phase === "end") return;
      if (k === "size") m = at(x);
      else {
        const v = 1e4 ** clamp((CY + CH - y) / CH, 0, 1);
        if (k === "ea") q.alpha = clamp(v, 1, 100); else q.rate = clamp(MAX / 1000 / Math.max(1, v - q.alpha), 1, 500);
        which = "own"; link.set(null);
      }
      settle();
    });
    if (reduced.matches) player.go(1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- broadcast-tree */
  /* The messages of a broadcast, one round after the other. In the first view, the root sends the data to one GPU after the other. In the
     second one, each GPU that has the data sends it on. The drawing can also be a tree, in which the time goes down. */
  register("broadcast-tree", (fig) => {
    let view = "line", form = "circle", p = 16, root = 0, m = 4e6, player = null, last = null;
    const ui = frame(fig, { title: "A broadcast to all GPUs", tabs: [["line", "One after the other"], ["tree", "Tree"]], tab: view, onTab: (v) => { view = v; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 490 : 412, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const G = small ? { x: 215, y: 158, r: 120, x0: 12, x1: 418, wide: 382, top: 26, tall: 252, c1: 326, c2: 468 } : { x: 206, y: 210, r: 164, x0: 470, x1: 846, wide: 360, top: 34, tall: 346, c1: 66, c2: 368 };
    const node = (i) => (root + i) % p, steps = () => (view === "line" ? p - 1 : rounds(p));
    // The messages: [from, to, round] with the places in the order of the algorithm. The root has the place 0.
    const plan = (which) => (which === "line" ? range(p - 1, (i) => [0, i + 1, i + 1]) : range(p - 1, (i) => { const t = i + 1, r = 31 - Math.clz32(t); return [t - 2 ** r, t, r + 1]; }));
    const tint = (r, all) => ramp(0.16 + (0.84 * r) / all);
    // The places in a tree: a GPU keeps the left part of its GPUs, and a new one gets the right part.
    function columns() {
      const kids = range(p, () => []), size = range(p, () => 1), at = range(p, () => 0);
      for (const [a, b] of plan(view)) kids[a].push(b);
      for (let i = p - 1; i > 0; i--) { const q = plan(view).find((e) => e[1] === i)[0]; size[q] += size[i]; }
      const walk = (i, x) => { at[i] = x; let end = x + size[i]; for (const q of kids[i]) { end -= size[q]; walk(q, end); } };
      walk(0, 0);
      return at;
    }
    const scenes = () => [{ r: 0, hold: 3.2 }, ...range(steps(), (r) => ({ r: r + 1, hold: view === "line" ? (r < 2 ? 1.5 : 0.75) : 1.9 })), { r: steps() + 1, hold: 6 }].map((f) => ({ ...f, view }));

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, a) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...a }), S = steps(), list = plan(view), now = Math.min(f.r, S), live = !instant && last && last.view === view && last.r === f.r - 1 && f.r <= S;
      const got = range(p, (i) => (i ? list.find((q) => q[1] === i)[2] : 0)), sent = range(p, (i) => list.filter((q) => q[0] === i && q[2] <= now).length), col = columns();
      const gap = form === "circle" ? 2 * G.r * Math.sin(Math.PI / p) : Math.min(G.wide / p, 60), R = clamp(form === "circle" ? 0.42 * gap : Math.max(0.45 * Math.hypot(gap, form === "tree" && view === "line" ? G.tall / p : 0), 0.46 * gap), 5, small ? 14 : 18);
      const at = (i) => { if (form === "circle") { const a = (2 * Math.PI * i) / p - Math.PI / 2; return [G.x + G.r * Math.cos(a), G.y + G.r * Math.sin(a)]; } const w = Math.min(G.wide - 2 * R, gap * p), x0 = G.x - w / 2; return [p > 1 ? x0 + (w * col[i]) / (p - 1) : G.x, G.top + R + ((G.tall - 2 * R) * got[i]) / Math.max(S, 3)]; };
      const near = (a, b, r) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [b[0] + ((a[0] - b[0]) * r) / d, b[1] + ((a[1] - b[1]) * r) / d]; };
      // The messages stay as arrows.
      list.forEach(([a, b, r]) => {
        if (r > now) return;
        const A = at(a), B = at(b), here = r === f.r, q = form === "circle" ? [G.x + 0.42 * ((A[0] + B[0]) / 2 - G.x), G.y + 0.42 * ((A[1] + B[1]) / 2 - G.y)] : undefined, from = near(q || B, A, R + 1), to = near(q || A, B, R + 3);
        L.push({ k: `m${b}`, t: "line", x: from[0], y: from[1], x2: to[0], y2: to[1], q, tone: tint(r, S), c: "is-c1", w: here ? 3.4 : 2, head: R > 9 ? 9 : 7, o: here || f.r > S ? 1 : 0.62, g: here ? 0.14 : 0, z: 0.3, ...(live && here ? { start: from, time: 0.6, ease: "io" } : {}) });
      });
      range(p, (i) => {
        const [x, y] = at(i), has = got[i] <= now;
        L.push({ k: `n${i}`, t: "dot", x, y, r: R, s: R > 8 ? String(node(i)) : "", f: R > 14 ? 14 : R > 11 ? 12 : 10.5, ...(has ? { tone: i ? tint(got[i], S) : "var(--vz-cur)", c: "is-f" } : { c: "" }), g: has ? (got[i] === f.r ? 0.22 : 0.07) : 0, z: 0.6, delay: live && got[i] === f.r ? 0.5 : 0 });
        L.push({ k: `h${i}`, t: "area", x: x - R - 2, y: y - R - 2, w: 2 * R + 4, h: 2 * R + 4, r: R, c: "is-soft is-pick", o: 0.01, say: `GPU ${node(i)}${i ? "" : ", the root"}` });
      });
      text("rt", at(0)[0], at(0)[1] - R - 9, "root", { a: "middle", c: "is-strong is-over" });
      // The messages over the time. In both charts, a square is a message.
      const T = send(m), all = COST.line(p, m), tw = (G.x1 - G.x0) / (p - 1), wide = 2 ** (rounds(p) - 1), bh = Math.min(small ? 13 : 24, (small ? 96 : 206) / wide), mine = (w) => view === w;
      const block = (k, x, y, h, tone, on, ghost, wait) => L.push({ k, t: "area", x: x + 0.7, y, w: tw - 1.4, h: h - 1.6, r: Math.min(4, h / 4), c: "bd-solid", tone: ghost ? mix(tone, 34) : on ? tone : EMPTY, ...(wait ? { start: [x + 0.7, y, 0, h - 1.6], time: 0.65, ease: "io" } : {}) });
      text("c1", G.x0, G.c1 - 22, `one after the other: ${time(all)}`, { c: mine("line") ? "is-strong" : "", f: small ? 12.5 : 14 });
      range(p - 1, (i) => { const on = i < now; block(`a${i}`, G.x0 + tw * i, G.c1 - 8, small ? 18 : 24, tint(i + 1, p - 1), on, !mine("line"), live && mine("line") && i + 1 === f.r); });
      const tl = plan("tree"), TS = rounds(p), top = G.c2 - bh * wide;
      text("c2", G.x0, small ? top - 13 : top - 16, `tree: ${time(COST.tree(p, m), all)}`, { c: mine("tree") ? "is-strong" : "", f: small ? 12.5 : 14 });
      range(TS, (r) => tl.filter((q) => q[2] === r + 1).forEach((q, i) => { const on = r < now; block(`b${r}-${i}`, G.x0 + tw * r, G.c2 - bh * (i + 1), bh, tint(r + 1, TS), on, !mine("tree"), live && mine("tree") && r + 1 === f.r); }));
      L.push({ k: "axis", t: "line", x: G.x0, y: G.c2 + 2, x2: G.x1, y2: G.c2 + 2, c: "is-axis" }); text("at", G.x1, G.c2 + 14, "time", { a: "end", f: 12 });
      if (TS * tw + 130 < G.x1 - G.x0) text("ax", G.x0 + TS * tw + 12, G.c2 - (small ? 12 : 14), small ? "messages at the same time" : "above each other: at the same time", { f: small ? 11.5 : 12.5 });
      board.draw(L, instant);
      last = f;
      const senders = sent.filter((q) => q > 0).length, have = got.filter((g) => g <= now).length;
      show([["have the data", `${have} of ${p}`, have === p ? "is-ok" : ""], ["messages", now ? list.filter((q) => q[2] <= now).length : 0], ["GPUs that have sent something", senders]]);
      ui.setCaption(say(f));
    }
    function say({ r }) {
      const S = steps(), end = r > S, whole = COST.line(p, m), few = S === p - 1;
      if (!r) return `So far, only GPU ${root} has the data that all the others need. In our model, a message with ${size(m)} takes ${time(send(m))}.`;
      if (view === "line") return p === 2 ? `With only two GPUs, a single message is enough. The broadcast takes **${time(whole)}**.`
        : end ? `With all ${p - 1} messages coming from GPU ${root}, one after the other, the broadcast takes **${time(whole)}**. None of the other GPUs ever sends anything.` : `GPU ${root} sends the data to one GPU after the other. The ones that already have a copy could help, but they don't.`;
      return end ? (few ? `With so few GPUs, the tree doesn't help yet. The broadcast takes **${time(COST.tree(p, m), whole)}**, just as long as with one message after the other.` : `There are still ${p - 1} messages, but many of them are on their way at the same time. The broadcast needs only ${word(S)} steps and takes **${time(COST.tree(p, m), whole)}**.`)
        : r === 1 ? `The first step is the same as before, with GPU ${root} sending the data to GPU ${node(1)}. But now there are two GPUs that can pass it on.` : "All GPUs that already have the data send it on at the same time. In this way, their number can double with every step.";
    }
    player = film(fig, scenes(), 1000, draw, say);
    const ui2 = tools(ui), renew = () => swap(player, scenes());
    ui2.toggle("Drawing", [["circle", "circle"], ["tree", "tree"]], form, (v) => { form = v; player.touched = true; player.pause(); draw(player.frames[player.i], false); });
    ui2.slider("GPUs", { min: 2, max: 32, value: p }, (v) => { p = v; root = Math.min(root, p - 1); renew(); });
    ui2.slider("Data", { min: 0, max: SIZES.length - 1, value: SIZES.indexOf(m), format: (v) => size(SIZES[v]) }, (v) => { m = SIZES[v]; renew(); });
    board.pick((k) => { const q = /^h(\d+)$/.exec(k); if (!q) return; root = node(+q[1]); change(player, scenes()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* --------------------------------------------------------- ring-all-reduce */
  /* p GPUs with an array each, cut into p pieces. A piece is a stack with a layer for each GPU whose numbers are in its sum. In the ring,
     each GPU sends one piece to the next one in each step. The states are calculated step by step with the rule of the chapter. */
  register("ring-all-reduce", (fig) => {
    let view = "ring", p = 6, m = 32e6, player = null, last = null, states = [];
    const ui = frame(fig, { title: "Three ways to add up the arrays", tabs: [["ring", "Ring"], ["loop", "With one loop"], ["over", "Over GPU 0"]], tab: view, onTab: (v) => { view = v; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 486 : 430, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const G = small ? { x: 215, y: 166, rx: 158, ry: 122, cx: 30, cw: 390, cy: 372, row: 11 } : { x: 288, y: 216, rx: 216, ry: 158, cx: 640, cw: 206, cy: 96, row: 21 };
    const mod = (a) => ((a % p) + p) % p;
    // The state after each step: for each GPU and each piece the list of its layers. A message is { from, to, piece, order }.
    function simulate() {
      let now = range(p, (g) => range(p, () => [g]));
      const out = [{ now, sends: [] }], full = range(p), step = (sends, more) => { const old = now; now = old.map((q) => q.slice()); for (const e of sends) now[e.to][e.piece] = e.copy ? full.map((q) => old[e.from][e.piece][q]) : [...old[e.to][e.piece], ...old[e.from][e.piece]]; out.push({ now, sends, ...more }); };
      if (view === "over") {
        for (let s = 1; s < p; s++) step(range(p, (i) => ({ from: s, to: 0, piece: i, order: 0 })), { half: 0, s: s - 1 });
        for (let s = 1; s < p; s++) step(range(p, (i) => ({ from: 0, to: s, piece: i, order: 0, copy: true })), { half: 1, s: s - 1 });
      } else for (const half of [0, 1]) for (let s = 0; s < p - 1; s++) step(range(p, (g) => ({ from: g, to: mod(g + 1), piece: mod(g + half - s), order: view === "loop" ? g : 0, copy: !!half })), { half, s });
      return out;
    }
    const HALF = () => p - 1, LAST = () => 2 * (p - 1), each = 0.42;             // seconds for one message of the slow loop
    function scenes() { states = simulate(); return range(LAST() + 2, (i) => ({ i, view, hold: i === 0 ? 4 : i > LAST() ? 7 : view === "loop" ? each * p + 0.5 : i === 1 ? 2.4 : i === HALF() ? 2.2 : 1.35 })); }

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, a) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...a }), i = Math.min(f.i, LAST()), { now, sends } = states[i], before = i ? states[i - 1].now : now, live = !instant && last && last.view === view && last.i === f.i - 1 && f.i <= LAST();
      const sw = small ? [0, 0, 0, 22, 18, 14.6, 12.4, 10.6, 9.3][p] : [0, 0, 0, 30, 26, 22, 19, 15.4, 12.8][p], lh = small ? [0, 0, 0, 13, 10.4, 8.4, 7, 6, 5.2][p] : [0, 0, 0, 18, 15, 12, 10, 8.2, 6.8][p], bw = p * sw + 10, bh = p * lh + 10;
      const at = (g) => { const a = (2 * Math.PI * g) / p - Math.PI / 2; return [G.x + G.rx * Math.cos(a), G.y + G.ry * Math.sin(a)]; }, box = (g) => { const [x, y] = at(g); return [x - bw / 2, y - bh / 2 + 5]; }, spot = (g, k, n) => { const [x, y] = box(g); return [x + 5 + sw * (k + 0.5), y + bh - 5 - lh * (n + 0.5)]; };
      // The links. In the ring, there's one from each GPU to the next one.
      const edge = (a, b) => { const [ax, ay] = at(a), [bx, by] = at(b), cut = (x, y, X, Y) => { const dx = X - x, dy = Y - y, u = Math.min((bw / 2 + 7) / Math.abs(dx || 1e-9), (bh / 2 + 15) / Math.abs(dy || 1e-9)); return [x + dx * u, y - 4 + dy * u]; }; return [...cut(ax, ay, bx, by), ...cut(bx, by, ax, ay)]; };
      const used = new Map(sends.map((e) => [`${e.from}-${e.to}`, e.order]));
      range(p, (g) => { const [x, y, x2, y2] = edge(g, mod(g + 1)), on = used.has(`${g}-${mod(g + 1)}`) && f.i <= LAST(); if (view !== "over") L.push({ k: `e${g}`, t: "line", x, y, x2, y2, c: on ? "is-cur" : "is-c7", w: on ? 3.4 : 2, head: 10, o: on ? 1 : 0.45, g: on ? 0.1 : 0, z: 0.2, delay: live && view === "loop" ? each * g : 0 }); });
      if (view === "over") range(p - 1, (q) => { const g = q + 1, back = i > HALF() || f.i > LAST(), on = f.i <= LAST() && (used.has(`${g}-0`) || used.has(`0-${g}`)), [x, y, x2, y2] = back ? edge(0, g) : edge(g, 0); L.push({ k: `o${g}`, t: "line", x, y, x2, y2, c: on ? "is-cur" : "is-c7", w: on ? 3.4 : 2, head: 10, o: on ? 1 : 0.3, g: on ? 0.1 : 0, z: 0.2 }); });
      // The arrays.
      range(p, (g) => {
        const [x, y] = box(g), all = now[g].every((q) => q.length === p);
        L.push({ k: `b${g}`, t: "area", x, y, w: bw, h: bh, r: 6, c: "bd-solid", tone: EMPTY, o: 0.9 });
        text(`n${g}`, x + bw / 2, y - 9, `GPU ${g}`, { a: "middle", c: all ? "is-ok is-over" : "is-strong is-over", f: small ? 12 : 13.5 });
        now[g].forEach((layers, k) => {
          const come = sends.find((e) => e.to === g && e.piece === k), done_ = layers.length === p, sent = !done_ && (view === "over" ? g && i >= g : layers.length > 1 && !sends.some((e) => e.to === g && e.piece === k) || i > HALF()), stale = i === LAST() ? false : sent;
          layers.forEach((q, n) => {
            const [sx, sy] = spot(g, k, n), old = come && !come.copy ? now[g][k].length - before[come.from][k].length : 0, fresh = come && (come.copy || n >= old), a = fresh && spot(come.from, k, come.copy ? n : n - old);
            L.push({ k: `l${g}-${k}-${fresh ? `${i}-` : ""}${n}`, t: "cell", x: sx, y: sy, w: sw - 2.4, h: lh - 1.2, r: 1.5, tone: HUE[q], c: "is-f is-thin", o: stale ? 0.3 : 1, g: done_ && !stale ? 0.03 : 0, z: fresh ? 0.6 : 0.3, ...(live && fresh ? { start: a, time: view === "loop" ? each * 0.92 : 0.85, ease: "io", delay: view === "loop" ? each * come.order : 0 } : {}) });
          });
          if (done_) { const [sx, sy] = spot(g, k, (p - 1) / 2); L.push({ k: `f${g}-${k}`, t: "area", x: sx - sw / 2 - 0.2, y: sy - (p * lh) / 2 - 1.6, w: sw + 0.4, h: p * lh + 3.2, r: 3, c: "is-line is-ok", delay: live && come ? (view === "loop" ? each * (come.order + 1) : 0.85) : 0 }); }
        });
      });
      // Which links are busy: a row for each GPU that sends, over the time in the model.
      const T = { ring: COST.ring(p, m), loop: p * COST.ring(p, m), over: COST.over(p, m) }, most = Math.max(T.loop, T.over), X = (t) => G.cx + (G.cw * t) / most, cell = view === "ring" ? send(m / p) : view === "loop" ? p * send(m / p) : send(m), Y = (g) => G.cy + G.row * g;
      text("ct", small ? 12 : G.cx - 50, G.cy - (small ? 22 : 34), small ? "when the link of a GPU is busy" : "when the links are busy", { c: "is-strong" });
      range(p, (g) => { text(`g${g}`, G.cx - 8, Y(g) + 1, small ? String(g) : `GPU ${g}`, { a: "end", f: small ? 11 : 12 }); L.push({ k: `r${g}`, t: "area", x: G.cx, y: Y(g) - G.row / 2 + 1, w: G.cw, h: G.row - 2, r: 2, c: "bd-solid", tone: EMPTY, o: 0.6 }); });
      range(i, (q) => { const s = states[q + 1], t0 = cell * q, seen = new Set(); for (const e of s.sends) { if (seen.has(e.from)) continue; seen.add(e.from); const a = view === "loop" ? t0 + e.order * send(m / p) : t0, b = a + (view === "loop" ? send(m / p) : cell), fresh = live && q === i - 1; L.push({ k: `t${q}-${e.from}`, t: "area", x: X(a), y: Y(e.from) - G.row / 2 + 1, w: Math.max(0.8, X(b) - X(a) - (X(b) - X(a) > 4 ? 1 : 0.3)), h: G.row - 2, r: 1.5, c: "bd-solid", tone: HUE[e.from], ...(fresh ? { start: [X(a), Y(e.from) - G.row / 2 + 1, 0, G.row - 2], time: view === "loop" ? each * 0.92 : 0.85, ease: "io", delay: view === "loop" ? each * e.order : 0 } : {}) }); } });
      const foot = Y(p - 1) + G.row / 2 + 3;
      L.push({ k: "axis", t: "line", x: G.cx, y: foot, x2: G.cx + G.cw, y2: foot, c: "is-axis" }); text("a0", G.cx, foot + 12, "0", { a: "middle", c: "is-tick", f: 12 }); text("a1", G.cx + G.cw, foot + 12, time(most), { a: "end", c: "is-tick", f: 12 });
      [["ring", "ring"], ["loop", "one loop"], ["over", "over GPU 0"]].forEach(([v, name], q) => { const x = small ? 12 + 138 * q : G.cx - 50, y = small ? foot + 34 : foot + 48 + 26 * q; if (small) text(`v${v}`, x, y, nb(`${name}: ${time(T[v], most)}`), { c: v === view ? "is-strong is-cur" : "", f: 12.5 }); else { text(`v${v}`, x, y, name, { c: v === view ? "is-strong is-cur" : "", f: 14 }); text(`w${v}`, G.cx + G.cw, y, time(T[v], most), { a: "end", c: `is-num ${v === view ? "is-cur" : ""}`, f: 15 }); } });
      board.draw(L, instant);
      last = f;
      const bytes = view === "over" ? null : (2 * (p - 1) * m) / p;
      show([["step", `${i} of ${LAST()}`], ["GPUs with all sums", `${now.filter((q) => q.every((l) => l.length === p)).length} of ${p}`, i === LAST() ? "is-ok" : ""], ["a GPU sends", bytes ? size(Math.round(bytes)) : `up to ${size((p - 1) * m)}`, bytes ? "" : "is-bad"]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const i = f.i, end = i > LAST(), T = { ring: COST.ring(p, m), loop: p * COST.ring(p, m), over: COST.over(p, m) }, most = Math.max(T.loop, T.over);
      if (!i) return `The ${word(p)} GPUs start with an array of ${size(m)} each, cut into ${word(p)} pieces. A colour stands for the numbers of one GPU. In the end, all GPUs must have all colours in every piece.`;
      if (view === "ring") return end ? (T.ring > 0.7 * T.over ? `All GPUs have all sums after ${word(LAST())} steps, which take **${time(T.ring, most)}**. For such short arrays, the ring hardly helps, as the way over GPU 0 takes ${T.ring > 0.995 * T.over ? "just as long" : time(T.over, most)}.` : `All GPUs have all sums after ${word(LAST())} steps, which take only **${time(T.ring, most)}**. Over GPU 0, the same result would take ${time(T.over, most)}.`)
        : i < HALF() ? "Every GPU sends one piece to its neighbour, which adds it to its own. As all of them do this at once, no link is ever idle."
        : i === HALF() ? `After ${word(HALF())} steps, every GPU has one piece with all ${word(p)} colours. The sums are complete, but each of them is still on a single GPU.`
        : "Now the complete pieces go around the ring in the same way. This time, the GPUs merely copy them, since there's nothing left to add.";
      if (view === "loop") return end ? `The sums are still right. But with only one link busy at any time, they take **${time(T.loop, most)}**, ${word(p)} times as long as in a proper ring.` : "Here, a single loop starts a copy and immediately makes the next GPU wait for it. GPU 1 can only send when it has the message from GPU 0, then comes GPU 2, and so on.";
      return end ? `This takes **${time(T.over, most)}**, with GPU 0 taking part in every single message. No matter how many GPUs we add, only one link is ever busy.` : i <= HALF() ? "All arrays go to GPU 0, which adds them up. As it can only receive one message at a time, the other GPUs must wait for their turn." : "Then GPU 0 sends the sums back to one GPU after the other, while all the other links are idle again.";
    }
    player = film(fig, scenes(), 1000, draw, say);
    const ui2 = tools(ui);
    ui2.slider("GPUs", { min: 3, max: 8, value: p }, (v) => { p = v; swap(player, scenes()); });
    ui2.slider("Array", { min: 0, max: SIZES.length - 1, value: SIZES.indexOf(m), format: (v) => size(SIZES[v]) }, (v) => { m = SIZES[v]; swap(player, scenes()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------- broadcast-pieces */
  /* A broadcast to eight GPUs with data that is cut into pieces. Each GPU has a row. The thick blocks are the pieces that it receives, and the
     thin ones below them are the pieces that it sends. The grey beginning of a message is its latency. */
  register("broadcast-pieces", (fig) => {
    const P = 8, TONES = 14, KMAX = 200;
    let view = "chain", k = 8, m = 32e6, player = null, last = null, shown = "";
    const ui = frame(fig, { title: "A broadcast in pieces", tabs: [["chain", "Chain"], ["pieces", "Pieces for all"]], tab: view, onTab: (v) => { view = v; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 452 : 432, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const G = small ? { x: 50, w: 302, bx: 362, bw: 62, top: 50, row: 27, big: 13, thin: 5 } : { x: 74, w: 660, bx: 754, bw: 92, top: 50, row: 28, big: 14, thin: 5.5 };
    const KY = small ? 324 : 322, KH = small ? 90 : 76, Y = (g) => G.top + G.row * g, T1 = () => COST.chain(P, m, MODEL, 1), X = (t) => G.x + (G.w * t) / T1(), total = () => (view === "chain" ? COST.chain(P, m, MODEL, k) : COST.pieces(P, m));
    const tones = range(TONES, (i) => ramp(i / (TONES - 1))), mesh = new Lines(board, [...tones.map((c) => [c, G.big]), ...tones.map((c) => [mix(c, 62), G.thin]), ["color-mix(in srgb, var(--vz-c7) 78%, var(--fig))", G.big]], { fade: 0.0001, light: 0.4, order: true, flat: true });
    const best = () => pieces(P, m), n = () => (view === "chain" ? k : P);
    // The messages: { from, to, first, count, a, b } with their pieces and their time in µs.
    function plan() {
      const out = [], bytes = (c) => (c * m) / n() / (1000 * MODEL.rate);
      if (view === "chain") { const t = send(m / k); for (let i = 0; i < k; i++) for (let g = 0; g < P - 1; g++) out.push({ from: g, to: g + 1, first: i, count: 1, a: (g + i) * t, b: (g + i + 1) * t }); return out; }
      let a = 0;
      for (let half = P / 2; half >= 1; half /= 2) { const t = MODEL.alpha + bytes(half); for (let g = 0; g < P; g += 2 * half) out.push({ from: g, to: g + half, first: g + half, count: half, a, b: a + t }); a += t; }
      for (let s = 0; s < P - 1; s++) { const t = MODEL.alpha + bytes(1); for (let g = 0; g < P; g++) out.push({ from: g, to: (g + 1) % P, first: (((g - s) % P) + P) % P, count: 1, a, b: a + t }); a += t; }
      return out;
    }
    function fill() {
      const key = `${view} ${k} ${m}`;
      if (key === shown) return;
      shown = key;
      const ends = [], kind = [], from = [], to = [], add = (x, y, x2, q, a, b) => { ends.push(x, y, x2, y); kind.push(q); from.push(a / T1()); to.push(b / T1()); }, tone = (i) => Math.round(((TONES - 1) * i) / Math.max(1, n() - 1)), gap = X(send(m / n())) - X(0) > 6 ? 0.8 : 0;
      for (const e of plan()) {
        const flow = (e.b - e.a - MODEL.alpha) / e.count;
        range(e.count, (q) => {
          const i = e.first + q, a = q ? e.a + MODEL.alpha + flow * q : e.a, b = e.a + MODEL.alpha + flow * (q + 1);
          add(X(a), Y(e.to) - 3, X(b) - gap, tone(i), a, b); add(X(a), Y(e.from) + G.big / 2 + 2.5, X(b) - gap, TONES + tone(i), a, b);
          if (e.to) add(G.bx + (G.bw * i) / n(), Y(e.to) - 1, G.bx + (G.bw * (i + 1)) / n(), tone(i), b - 1e-6, b);
        });
        add(X(e.a), Y(e.to) - 3, X(e.a + MODEL.alpha), 2 * TONES, e.a, e.a + MODEL.alpha);
      }
      range(n(), (i) => add(G.bx + (G.bw * i) / n(), Y(0) - 1, G.bx + (G.bw * (i + 1)) / n(), tone(i), -1, -1));
      mesh.set({ ends: Float32Array.from(ends), kind: Uint8Array.from(kind), from: Float32Array.from(from), to: Float32Array.from(to) });
    }
    const rate = () => 9 / T1(), scenes = () => { const T = total(); return moments(T, clamp(Math.round((14 * T) / T1()), 5, 14), rate(), { intro: 3, rest: 6 }).map((f) => ({ ...f, film: `${view} ${k} ${m}` })); };

    function draw(f, instant) {
      const c = clockOf(f, last, instant, rate(), player), L = [], text = (key, x, y, s, a) => L.push({ k: key, t: "text", x, y, s, a: "start", f: F, ...a }), T = total(), like = T1();
      fill();
      if (c.live) board.clock(c.t1 / T1(), (c.t1 - c.t0) * c.rate); else board.clock(c.t1 / T1() + (f.end ? 0.002 : 0), 0);
      range(P, (g) => {
        text(`g${g}`, G.x - 10, Y(g), small ? `GPU ${g}` : `GPU ${g}`, { a: "end", c: "is-strong", f: small ? 11.5 : 13 });
        L.push({ k: `r${g}`, t: "line", x: G.x, y: Y(g) + G.row / 2, x2: G.x + G.w, y2: Y(g) + G.row / 2, c: "is-hair is-grid" });
        L.push({ k: `h${g}`, t: "area", x: G.bx - 1, y: Y(g) - 1 - G.big / 2 - 1.5, w: G.bw + 2, h: G.big + 3, r: 3, c: "is-line" });
      });
      text("ht", G.bx + G.bw / 2, 30, small ? "it has" : "what it has", { a: "middle", c: "is-strong" }); text("tt", G.x, 10, small ? "thick: receives, thin: sends" : "thick: what a GPU receives, thin: what it sends", {});
      const foot = Y(P - 1) + G.row / 2 + 2, unit = like < 1000 ? 1 : 1000, stepT = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find((q) => (q * unit * (small ? 5 : 10)) >= like);
      for (let t = 0; t * unit <= like * 1.001; t += stepT) if (X(t * unit) < G.x + G.w - (small ? 8 : 14) || like % (stepT * unit) > 0.01 * like) text(`x${t}`, X(t * unit), foot + 10, fixed(t, stepT < 1 ? 1 : 0), { a: "middle", c: "is-tick", f: small ? 11 : 12 });
      text("xu", G.x + G.w + 4, foot + 10, unit === 1 ? "µs" : "ms", { a: "start", f: 12 });
      L.push(...hand(c, X, 27, foot, (t) => time(t, like), { f: small ? 13 : 15, end: G.x + G.w - (small ? 48 : 60) }));
      if (view !== "chain" || k > 1) { L.push({ k: "one", t: "line", x: X(T1()), y: Y(0) - 16, x2: X(T1()), y2: foot, c: "is-dash", w: 1.6 }); text("ont", X(T1()) - 7, Y(0) - 3, nb(`one piece: ${time(T1(), like)}`), { a: "end", c: "is-over" }); }
      if (view === "pieces") { const x = X(range(3, (i) => MODEL.alpha + (m / 2 ** (i + 1)) / (1000 * MODEL.rate)).reduce((a, b) => a + b, 0)); if (c.t1 >= T * 0.4 && !small) { L.push({ k: "part", t: "line", x, y: Y(0) - 14, x2: x, y2: foot, c: "is-dash", w: 1.4 }); } }
      // The time of the chain over the number of pieces.
      const chain = view === "chain", kt = (q) => COST.chain(P, m, MODEL, q), high = Math.max(kt(1), kt(KMAX), COST.pieces(P, m)) * 1.04, KX = (q) => G.x + ((small ? 372 : 772) * Math.log(q)) / Math.log(KMAX), KT = (t) => KY + KH - (KH * t) / high, b = best(), pts = range(61, (i) => { const q = KMAX ** (i / 60); return [KX(q), KT(kt(q))]; });
      text("kt", small ? 12 : G.x, KY - 13, "the time of the chain, by the number of pieces", { c: "is-strong" });
      L.push({ k: "kb", t: "line", x: KX(1), y: KY + KH, x2: KX(KMAX), y2: KY + KH, c: "is-axis" }, ...curve("kc", pts, chain ? "is-c2" : "is-c7", { w: chain ? 3 : 2, g: chain ? 0.05 : 0 }));
      [1, 10, 100, 200].forEach((q) => text(`kx${q}`, KX(q), KY + KH + 13, String(q), { a: "middle", c: "is-tick", f: 12 }));
      L.push({ k: "bp", t: "line", x: KX(b), y: KT(kt(b)) + 5, x2: KX(b), y2: KY + KH, c: "is-ok is-dash", w: 1.6 }); if (!chain || k !== b) text("bt", clamp(KX(b), KX(1) + 34, KX(KMAX) - 34), KT(kt(b)) - (chain && Math.abs(KX(k) - KX(b)) < 60 ? 27 : 15), `best: ${b}`, { a: "middle", c: "is-num is-ok is-over", f: 13 });
      if (chain) { L.push({ k: "kd", t: "dot", x: KX(k), y: KT(kt(k)), r: small ? 7 : 8, c: "is-cur is-f", g: 0.2, z: 0.8 }); if (k === b) text("kn", clamp(KX(k), KX(1) + 70, KX(KMAX) - 70), KT(kt(k)) - 19, `${k}, the best number`, { a: "middle", c: "is-num is-cur is-over", f: 14 }); else text("kn", KX(k) + (k > 90 ? -13 : 13), KT(kt(k)) - (k < 3 ? 1 : 9), `${k}`, { a: k > 90 ? "end" : "start", c: "is-num is-cur is-over", f: 14 }); L.push({ k: "grab", t: "area", x: G.x - 8, y: KY - 6, w: (small ? 372 : 772) + 14, h: KH + 12, r: 4, c: "is-soft is-grab", o: 0.01, grip: [KX(k), KT(kt(k))], say: `${plural(k, "piece")}: ${time(kt(k), like)}` }); }
      else { const y = KT(COST.pieces(P, m)); L.push({ k: "pl", t: "line", x: KX(1), y, x2: KX(KMAX), y2: y, c: "is-cur", w: 2.4, g: 0.06 }); text("pt", KX(1) + 6, y + 10, "pieces for all", { c: "is-cur is-over" }); }
      board.draw(L, instant);
      last = f;
      show([[chain ? "steps" : "steps", chain ? P - 2 + k : 10], ["time", time(T, like), chain && k === b ? "is-ok" : ""], ["latency", percent(((chain ? P - 2 + k : 10) * MODEL.alpha) / T)]]);
      ui.setCaption(say(f));
      slider.el.hidden = !chain;
    }
    function say(f) {
      const T = total(), like = T1(), b = best(), t = `**${time(T, like)}**`, chain = COST.chain(P, m);
      if (view === "pieces") return f.i === 0 ? "Here, the data is cut into eight pieces, one per GPU. GPU 0 gives half of them to GPU 4, then both GPUs give away half of what they have, and so on."
        : !f.end ? "After three steps, every GPU has a piece of its own. From then on, the pieces go around in a ring, which keeps all links busy." : `The broadcast takes ${t}. For ${size(m)}, this is ${T < chain ? "faster" : "slower"} than the best chain, which takes ${time(chain, like)}.`;
      if (f.i === 0) return k === 1 ? `GPU 0 sends its ${size(m)} in a single piece, but only to GPU 1. From there, they go on to GPU 2 and so on, down to the end of the chain.` : `GPU 0 has ${size(m)}, cut into ${k} pieces. It sends them only to GPU 1, which passes them on to GPU 2 and so on, down to the end of the chain.`;
      if (k === 1) return b === 1 ? `Every GPU must wait until the one before it has everything. For so little data, a single piece is still the best choice, with a total of ${t}.` : `With a single piece, every GPU must wait until the one before it has everything. This adds up to ${word(P - 1)} long steps, which take ${t}.`;
      return !f.end ? "GPU 1 doesn't wait for the last piece. It passes the first one on while the second one is still arriving, and all the other GPUs do the same."
        : k === b ? `The broadcast takes ${t}, and no other number of pieces is faster. Longer pieces would arrive too late, while more of them would cost us too much latency.`
        : k > b ? `With ${k} pieces, the broadcast takes ${t}. That's already too many, as every additional piece costs us more latency than it saves.`
        : `With ${k} pieces, the broadcast takes ${t}. The last GPU still has to wait for ${word(P - 1)} long messages until its first piece arrives, and shorter ones would help.`;
    }
    let slider = null;
    const ui2 = tools(ui), renew = () => swap(player, scenes());
    slider = ui2.slider("Pieces", { min: 0, max: Math.log(KMAX), step: 0.01, value: Math.log(k), format: () => String(k) }, (v) => { k = clamp(Math.round(Math.exp(v)), 1, KMAX); slider.set(v); renew(); });
    ui2.slider("Data", { min: 2, max: SIZES.length - 1, value: SIZES.indexOf(m), format: (v) => size(SIZES[v]) }, (v) => { m = SIZES[v]; renew(); });
    const bestButton = ui2.button("Best number", () => { k = Math.min(KMAX, best()); slider.set(Math.log(k)); change(player, scenes()); });
    player = film(fig, scenes(), 1000, (f, instant) => { bestButton.hidden = view !== "chain"; draw(f, instant); }, say);
    board.drag((key, x, y, phase) => { if (phase === "end") return; if (phase === "start") { player.touched = true; player.pause(); } k = clamp(Math.round(KMAX ** clamp((x - G.x) / (small ? 372 : 772), 0, 1)), 1, KMAX); slider.set(Math.log(k)); renew(); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------- which-collective */
  /* The time of each way over the size of the data, with the formulas of the chapter. The background has the colour of the fastest way. */
  register("which-collective", (fig) => {
    const WAYS = {
      broadcast: [["line", "one after the other", "is-c7", "var(--vz-c7)"], ["tree", "tree", "is-c1", "var(--vz-c1)"], ["pieces", "pieces", "is-c0", "var(--vz-c0)"], ["chain", "chain", "is-c2", "var(--vz-c2)"]],
      reduce: [["over", "over GPU 0", "is-c7", "var(--vz-c7)"], ["double", "recursive doubling", "is-c1", "var(--vz-c1)"], ["ring", "ring", "is-c2", "var(--vz-c2)"]],
    };
    let what = "broadcast", p = 8, q = { ...MODEL }, m = 4, player = null, last = null;
    const ui = frame(fig, { title: "The fastest way for every size", tabs: [["broadcast", "Broadcast"], ["reduce", "All-reduce"]], tab: what, onTab: (v) => { what = v; player.touched = true; player.pause(); draw({}, false); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 408 : 408, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13, MAX = 1e10, DECADES = 6;
    const [CX, CY, CW, CH] = small ? [46, 46, 374, 226] : [64, 46, 782, 236], BY = small ? 324 : 330;
    const X = (v) => CX + (CW * Math.log(v)) / Math.log(MAX), cost = (w, v) => COST[w](p, Math.max(1, v), q), ways = () => WAYS[what].slice(1), fastest = (v) => ways().reduce((a, b) => (cost(b[0], v) < cost(a[0], v) * (1 - 1e-9) ? b : a));
    // The sizes at which another way becomes the fastest one.
    function borders() {
      const out = [], N = 600;
      let old = fastest(1);
      for (let i = 1; i <= N; i++) { const v = MAX ** (i / N), now = fastest(v); if (now[0] !== old[0]) { let a = MAX ** ((i - 1) / N), b = v; for (let j = 0; j < 30; j++) { const c = Math.sqrt(a * b); if (fastest(c)[0] === old[0]) a = c; else b = c; } if (out.length && b / out[out.length - 1].at < 1.15) { out[out.length - 1].to = now; if (out[out.length - 1].from[0] === now[0]) out.pop(); } else out.push({ at: b, from: old, to: now }); old = now; } }
      return out;
    }
    const sizeAt = (x) => { const v = MAX ** clamp((x - CX) / CW, 0, 1), near = SIZES.find((s) => Math.abs(X(s) - X(v)) < 5), e = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return near || Math.max(1, Math.round(v / e) * e); };
    function draw(f, instant) {
      const low = Math.floor(Math.log10(Math.min(...ways().map((w) => cost(w[0], 1))))), Y = (t) => CY + CH - (CH * clamp(Math.log10(t) - low, -0.02, DECADES + 0.03)) / DECADES, L = [], text = (k, x, y, s, a) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...a }), glide_ = instant ? {} : { time: 0.8, ease: "io" }, B = borders();
      // The background, one area for each region.
      const cuts = [CX, ...B.map((b) => X(b.at)), CX + CW], who = [B.length ? B[0].from : fastest(1), ...B.map((b) => b.to)];
      who.forEach((w, i) => { const x = cuts[i], wide = cuts[i + 1] - x; L.push({ k: `z${i}`, t: "area", x, y: CY, w: wide, h: CH, r: 0, c: "bd-solid", tone: w[3], o: 0.17, ...glide_ }); const name = w[1]; text(`zt${i}`, x + wide / 2, CY + 15, name, { a: "middle", c: `${w[2]} is-strong is-over`, f: small ? 13 : 16, o: wide > 7.5 * name.length + 8 ? 1 : 0, ...glide_ }); });
      const xt = small ? [1, 1e3, 1e6, 1e9] : [1, 100, 1e4, 1e6, 1e8, 1e10];
      range(DECADES + 1, (i) => { const t = 10 ** (low + i), y = CY + CH - (CH * i) / DECADES; if (i) L.push({ k: `g${i}`, t: "line", x: CX, y, x2: CX + CW, y2: y, c: "is-hair is-grid" }); text(`y${i}`, CX - 7, y, t < 1000 ? nb(`${t} µs`) : t < 1e6 ? nb(`${t / 1000} ms`) : nb(`${t / 1e6} s`), { a: "end", c: "is-tick", f: small ? 11 : 12 }); });
      L.push({ k: "base", t: "line", x: CX, y: CY + CH, x2: CX + CW, y2: CY + CH, c: "is-axis" });
      xt.forEach((v) => { if (B.every((b) => Math.abs(X(b.at) - X(v)) > (small ? 44 : 52))) text(`x${v}`, v === MAX ? X(v) + 12 : X(v), CY + CH + 14, v === 1 ? "1 byte" : size(v), { a: v === MAX ? "end" : "middle", c: "is-tick", f: small ? 11 : 12 }); });
      B.forEach((b, i) => { L.push({ k: `b${i}`, t: "line", x: X(b.at), y: CY, x2: X(b.at), y2: CY + CH + 5, c: "is-strong is-dash", w: 1.3, ...glide_ }); const close = i && X(b.at) - X(B[i - 1].at) < (small ? 58 : 66); text(`bt${i}`, X(b.at), CY + CH + (close ? 29 : 14), size(b.at), { a: "middle", c: "is-num is-strong", f: small ? 12 : 13.5, ...glide_ }); });
      // The curves.
      const N = small ? 40 : 60;
      WAYS[what].forEach(([w, name, c], j) => { const won = fastest(m)[0] === w, pts = range(N + 1, (i) => { const v = MAX ** (i / N); return [X(v), Y(cost(w, v))]; }); L.push(...curve(`c${j}`, pts, c, { w: j === 0 ? 1.6 : won ? 3.6 : 2.4, o: j === 0 ? 0.7 : 1, g: won ? 0.08 : 0, z: won ? 0.5 : 0.2, ...glide_ })); });
      // The line with the size, and the times as bars.
      const x = X(m), label = size(m), lw = 16 + 7.8 * label.length;
      L.push({ k: "vl", t: "line", x, y: CY - 8, x2: x, y2: CY + CH, c: "is-cur", w: 1.6, g: 0, ...glide_ }, { k: "vk", t: "cell", x: clamp(x, CX + lw / 2 - 12, CX + CW - lw / 2 + 6), y: CY - 20, w: lw, h: 23, r: 8, s: label, f: small ? 12.5 : 13.5, c: "is-cur is-f", g: 0.08, z: 0.9, ...glide_ });
      WAYS[what].forEach(([w, , c], j) => L.push({ k: `d${j}`, t: "dot", x, y: Y(cost(w, m)), r: fastest(m)[0] === w ? 8 : 5, c: `${c} is-f`, g: fastest(m)[0] === w ? 0.24 : 0, z: fastest(m)[0] === w ? 1 : 0.7, ...glide_ }));
      L.push({ k: "size", t: "area", x: small ? x - 22 : CX - 8, y: CY - 34, w: small ? 44 : CW + 16, h: CH + 34, r: 4, c: "is-soft is-grab", o: 0.01, grip: [x, CY + CH / 2], say: `${label}: ${ways().map((w) => `${w[1]} ${time(cost(w[0], m))}`).join(", ")}` });
      const list = ways(), slow = Math.max(...list.map((w) => cost(w[0], m))), step = small ? 27 : 26, left = small ? 12 : CX, name = small ? 122 : 146, room = small ? 218 : 540;
      list.forEach(([w, title, c, tone], j) => { const y = BY + step * j, t = cost(w, m), won = fastest(m)[0] === w; text(`n${j}`, left, y, title, { c: won ? "is-strong" : "", f: small ? 12.5 : 14 }); L.push({ k: `u${j}`, t: "area", x: left + name, y: y - 8, w: Math.max(2, (room * t) / slow), h: 17, r: 4, c: "bd-solid", tone, o: won ? 1 : 0.42, g: won ? 0.06 : 0, ...glide_ }); text(`v${j}`, left + name + (room * t) / slow + 9, y, time(t, t), { c: `is-num ${won ? "is-strong" : ""}`, f: small ? 12.5 : 14.5, ...glide_ }); });
      board.draw(L, instant);
      last = f;
      const won = fastest(m);
      show([...B.map((b) => [`${b.from[1]} → ${b.to[1]}`, size(b.at)]), ["GPUs", comma(p)]]);
      ui.setCaption(say({}));
    }
    // The caption for a scene of the film, or for what the reader has chosen.
    function say(f) {
      const old = [m, p];
      if (f.m) { m = f.m; p = f.p; }
      const w = fastest(m)[0], head = (name) => `For ${size(m)}, ${name} the fastest way with ${time(cost(w, m))}.`;
      const s = p === 2 && what === "broadcast" ? "With only two GPUs, a single message does the job, both in the tree and in the chain. The pieces would merely cut this message in two."
        : w === "tree" ? `${head("the **tree** is")} With only ${word(rounds(p))} steps, it pays less for the latency than any other way.`
        : w === "pieces" ? `${head("the **pieces** are")} The data is already too long for the tree, which sends all of it in every step, but not yet long enough for the chain.`
        : w === "chain" ? `${head("the **chain** is")} No GPU sends the data more than once, which makes up for the ${comma(p - 2 + pieces(p, m, q))} steps.`
        : w === "double" ? `${head("**recursive doubling** is")} The GPUs exchange their sums in pairs and need only ${p === 2 ? "one step" : `${word(rounds(p))} steps`} for this.`
        : `${head("the **ring** is")} It takes ${comma(2 * (p - 1))} steps, but in all of them together, a GPU sends less than twice its own array.`;
      [m, p] = old;
      return s;
    }
    const settle = () => { player.touched = true; player.pause(); draw({}, true); }, scene = (v, g) => ({ m: v, p: g, hold: 1 });
    let gpus = null;
    player = film(fig, [scene(4, 8), scene(64e3, 8), scene(4e6, 8), scene(1e9, 8), scene(4e6, 64)], 4600, (f, instant) => { if (f.m) { m = f.m; p = f.p; if (gpus) gpus.set(Math.log2(p)); } draw(f, instant); }, say);
    const ui2 = tools(ui);
    gpus = ui2.slider("GPUs", { min: 1, max: 10, value: Math.log2(p), format: (v) => comma(2 ** v) }, (v) => { p = 2 ** v; settle(); });
    ui2.slider("Latency", { min: 0, max: 2, step: 0.02, value: Math.log10(q.alpha), format: (v) => nb(`${two(10 ** v)} µs`) }, (v) => { q.alpha = Math.abs(v - 1) < 0.015 ? 10 : 10 ** v; settle(); });
    ui2.slider("Bandwidth", { min: 0, max: Math.log10(500), step: 0.01, value: Math.log10(q.rate), format: (v) => nb(`${two(10 ** v)} GB/s`) }, (v) => { q.rate = Math.abs(v - Math.log10(25)) < 0.012 ? 25 : 10 ** v; settle(); });
    board.drag((k, x, y, phase) => { if (phase === "end") return; m = sizeAt(x); settle(); });
    if (reduced.matches) player.go(2, true); else player.playWhenVisible();
  });

  // The points of a cloud in a random order, so that no colour covers all the others where many of them are at the same place.
  const mixed = (order, { x, y, c, delay, size }) => { const by = (a) => a && Float32Array.from(order, (v) => a[v]); return { x: by(x), y: by(y), c: by(c), delay: by(delay), size: by(size) }; };

  /* ----------------------------------------------------------- sort-in-parts */
  /* A sort of an array that's too large for the GPU. A point is a key, and it keeps the colour of the part in which it was at the
     beginning. In both passes, one part comes into the GPU while the one before it is sorted and the one before that goes back. */
  register("sort-in-parts", (fig) => {
    const K = 6, B = 3;                                               // parts, and buffers on the GPU
    let kind = "random", seed = 5, D = null, player = null;
    const ui = frame(fig, { title: "Sorting more keys than the GPU can hold" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 446 : 390, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const EACH = small ? 320 : 700, N = K * EACH, PAD = small ? 5 : 7;
    const G = small ? { a: [8, 28, 414, 126], b: [8, 306, 414, 126], gpu: [4, 180, 422, 104], buffer: (i) => [12 + 139 * i, 214, 128, 62] } : { a: [12, 32, 342, 328], b: [506, 32, 342, 328], gpu: [374, 32, 112, 328], buffer: (i) => [382, 76 + 96 * i, 96, 68] };
    const order = shuffle(range(N), rng(1)), tones = range(K, (j) => ramp(j / (K - 1))), ghost = new Points(board, [0, 0, W, H], { palette: tones.map((c) => mix(c, 30)), size: small ? 1.6 : 1.9, arc: 0 }), points = new Points(board, [0, 0, W, H], { palette: tones, size: small ? 2 : 2.4, arc: 0.12 });

    /* The keys, and their places at all times: their number in the sorted part (run), in the whole sorted array (all), and in the band
       before the GPU sorts it (loose). Equal keys keep the order of the runs, so each band has exactly as many keys as a part. */
    function make() {
      const rand = rng(seed), key = new Float32Array(N), run = new Int32Array(N), all = new Int32Array(N), loose = new Int32Array(N), low = [], high = [];
      for (let i = 0; i < N; i++) { const u = (rand() + rand()) / 2; key[i] = kind === "equal" ? (Math.floor(8 * u) + 0.5) / 8 : kind === "wrong" ? clamp(1 - (i + 0.5) / N + 0.05 * (rand() - 0.5), 0.004, 0.996) : u; }
      for (let j = 0; j < K; j++) range(EACH, (i) => j * EACH + i).sort((a, b) => key[a] - key[b] || a - b).forEach((v, q) => { run[v] = q; });
      const part = (v) => Math.floor(v / EACH), sorted = range(N).sort((a, b) => key[a] - key[b] || part(a) - part(b) || run[a] - run[b]);
      sorted.forEach((v, q) => { all[v] = q; });
      for (let b = 0; b < K; b++) { const list = sorted.slice(b * EACH, (b + 1) * EACH); low.push(key[list[0]]); high.push(key[list[EACH - 1]]); list.sort((a, c) => part(a) - part(c) || run[a] - run[c]).forEach((v, q) => { loose[v] = q; }); }
      D = { key, run, all, loose, low, high, c: Float32Array.from({ length: N }, (_, v) => part(v)) };
    }
    const scenes = () => [{ pass: 0, t: 0, hold: 3.6 }, ...range(K + 2, (t) => ({ pass: 1, t: t + 1, hold: t ? 1.35 : 1.8 })), { pass: 2, t: 0, hold: 3.6 }, ...range(K + 2, (t) => ({ pass: 2, t: t + 1, hold: t < 2 ? 2 : 1.35 })), { pass: 3, t: 0, hold: 7 }];
    const height = (box, u) => box[1] + PAD + (box[3] - 2 * PAD) * (1 - u), across = (box, u) => box[0] + PAD + (box[2] - 2 * PAD) * u;

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, a) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...a }), { a, b, gpu, buffer } = G, first = f.pass < 2, moves = f.t > 0;
      const x = new Float32Array(N), y = new Float32Array(N), delay = new Float32Array(N), gone = new Float32Array(N);
      for (let v = 0; v < N; v++) {
        const j = first ? Math.floor(v / EACH) : Math.floor(D.all[v] / EACH), age = f.pass === 3 ? 99 : f.pass === 0 ? 0 : f.t - j, i = v % EACH, band = D.all[v] % EACH;      // age 1: comes in, 2: is sorted, 3: goes back
        let px, py;
        if (age < 1) { px = across(a, first ? (v + 0.5) / N : (Math.floor(v / EACH) * EACH + D.run[v] + 0.5) / N); py = height(a, D.key[v]); }
        else if (age < 3) { const box = buffer(j % B), u = first ? D.key[v] : D.high[j] > D.low[j] ? (D.key[v] - D.low[j]) / (D.high[j] - D.low[j]) : 0.5; px = across(box, ((age === 1 ? (first ? i : D.loose[v]) : first ? D.run[v] : band) + 0.5) / EACH); py = height(box, u); }
        else if (first) { px = across(a, (j * EACH + D.run[v] + 0.5) / N); py = height(a, D.key[v]); }
        else { px = across(b, (D.all[v] + 0.5) / N); py = height(b, D.key[v]); }
        x[v] = px / W; y[v] = py / H;
        delay[v] = age === 1 ? (first ? i : D.loose[v]) / EACH : age === 3 ? (first ? D.run[v] : band) / EACH : 0.3;
        gone[v] = !first && age >= 1 ? 1 : 0;
      }
      points.set(mixed(order, { x, y, c: D.c, delay }), { time: 1.15, instant });
      ghost.set({ x: Float32Array.from({ length: N }, (_, v) => across(a, (Math.floor(v / EACH) * EACH + D.run[v] + 0.5) / N) / W), y: Float32Array.from(D.key, (u) => height(a, u) / H), c: D.c, size: gone }, { instant: true });
      // The two arrays on the host, and the GPU between them.
      const field = (k, box, s) => { L.push({ k, t: "area", x: box[0], y: box[1], w: box[2], h: box[3], r: 8, c: "bd-solid", tone: EMPTY, o: 0.5 }); text(`${k}t`, box[0] + 2, box[1] - 12, s, { c: "is-strong" }); };
      field("fa", a, first ? (small ? "the array on the host" : "the array, in the memory of the host") : f.pass === 3 ? "the six runs" : "the runs, in the memory of the host"); field("fb", b, small ? "the result" : "the result, also on the host");
      range(K - 1, (j) => L.push({ k: `ga${j}`, t: "line", x: across(a, (j + 1) / K), y: a[1] + 3, x2: across(a, (j + 1) / K), y2: a[1] + a[3] - 3, c: "is-hair is-grid" }));
      range(K, (j) => text(`na${j}`, across(a, (j + 0.5) / K), a[1] + a[3] + (small ? 11 : 13), small ? String(j + 1) : `${first && f.t < j + 3 ? "part" : "run"} ${j + 1}`, { a: "middle", f: 12 }));
      L.push({ k: "gpu", t: "area", x: gpu[0], y: gpu[1], w: gpu[2], h: gpu[3], r: 10, c: "bd-solid", tone: "color-mix(in srgb, var(--fg) 7%, var(--fig))" });
      text("gt", gpu[0] + (small ? 10 : gpu[2] / 2), gpu[1] + (small ? 13 : 15), "GPU", { a: small ? "start" : "middle", c: "is-strong", f: small ? 12.5 : 14 });
      range(B, (q) => {
        const box = buffer(q), here = moves ? [1, 2, 3].find((age) => { const j = f.t - age; return j >= 0 && j < K && j % B === q; }) : 0, say = ["", "a part comes in", "sort", "goes back"][here || 0];
        L.push({ k: `q${q}`, t: "area", x: box[0], y: box[1], w: box[2], h: box[3], r: 6, c: "bd-solid", tone: "var(--fig)", o: 0.85 });
        if (here) L.push({ k: `h${q}`, t: "area", x: box[0], y: box[1], w: box[2], h: box[3], r: 6, c: here === 2 ? "is-line is-ok" : "is-line is-cur", o: 0.9 });
        if (say) text(`qt${q}`, box[0] + box[2] / 2, box[1] - 9, say, { a: "middle", c: `${here === 2 ? "is-ok" : "is-cur"} is-over`, f: 12 });
      });
      // The band with the smallest keys that are left, and its place in the result.
      const next = f.pass === 2 ? Math.max(0, f.t - 1) : 9;
      if (next < K) { const y1 = height(a, D.high[next]) - 2, y2 = height(a, D.low[next]) + 2; L.push({ k: "band", t: "area", x: a[0] + 1, y: y1, w: a[2] - 2, h: y2 - y1, r: 3, c: "bd-solid", tone: "var(--vz-cur)", o: 0.2 }, { k: "b1", t: "line", x: a[0] + 1, y: y1, x2: a[0] + a[2] - 1, y2: y1, c: "is-cur", w: 1.6 }, { k: "b2", t: "line", x: a[0] + 1, y: y2, x2: a[0] + a[2] - 1, y2, c: "is-cur", w: 1.6 }); }
      const out = f.pass === 2 ? f.t - 3 : -1;
      if (out >= 0) L.push({ k: "slot", t: "area", x: across(b, out / K), y: b[1] + 2, w: (b[2] - 2 * PAD) / K, h: b[3] - 4, r: 3, c: "bd-solid", tone: "var(--vz-cur)", o: 0.12 });
      board.draw(L, instant);
      const over = f.pass === 0 ? 0 : f.pass === 3 ? 4 : (f.pass - 1) * 2 + (f.t ? (Math.min(f.t, K) + Math.max(0, f.t - 2)) / K : 0), sorted = f.pass === 3 ? K : f.pass === 2 ? Math.max(0, f.t - 2) : 0;
      show([["pass", f.pass === 0 ? "–" : `${Math.min(2, f.pass)} of 2`], ["trips over the link per key", over % 1 ? fixed(over, 1) : over], [first ? "runs" : "parts of the result", first ? `${f.pass ? Math.max(0, f.t - 2) : 0} of ${K}` : `${sorted} of ${K}`, sorted === K ? "is-ok" : ""]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.pass === 0) return "Every point is a key, with the larger ones further up. The GPU only has room for a few parts of our array.";
      if (f.pass === 1) return f.t < K + 2 ? "The first pass turns every part into a sorted run. While the GPU sorts one part, the next one is coming in and the previous one is on its way back." : `We now have ${word(K)} sorted runs on the host. What remains is to merge them, but together, they're too large for the GPU.`;
      if (f.pass === 3) return "The array is sorted, and every key has gone over the link **four times**. This number would be the same for an array with a hundred parts.";
      return f.t === 0 ? "The band marks the smallest keys of all runs together, just enough of them to fill one part. Since the runs are sorted, all these keys are at the beginning."
        : kind === "equal" ? "With so many equal keys, a band often ends in the middle of a step. The keys of the first runs then go first." : kind === "wrong" ? "As the largest keys were at the beginning, nearly all keys of a band now come from the same run. The sort works just as well." : "The GPU puts all pieces in the band in order, and they become the next part of the result. Band by band, we move up through the runs until nothing is left.";
    }
    make();
    player = film(fig, scenes(), 1000, draw, say);
    const ui2 = tools(ui), again = () => { make(); change(player, scenes()); };
    ui2.toggle("Keys", [["random", "random"], ["equal", "many equal"], ["wrong", "in the wrong order"]], kind, (v) => { kind = v; again(); });
    ui2.button("New keys", () => { seed++; again(); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------- sort-on-all-gpus */
  /* Four GPUs with a quarter of the keys each. A point keeps the hue of the GPU where it starts. The messages take the time of the
     model, for 4 million keys on each GPU. */
  register("sort-on-all-gpus", (fig) => {
    const P = 4, BYTES = 16e6;
    let view = "all", kind = "random", seed = 2, D = null, player = null, last = null;
    const ui = frame(fig, { title: "A sort on four GPUs", tabs: [["all", "All-to-all"], ["over", "Over GPU 0"]], tab: view, onTab: (v) => { view = v; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 352 : 398, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13, EACH = small ? 340 : 640, N = P * EACH, PAD = small ? 5 : 8;
    const G = small ? { x: 6, w: 99, gap: 7, y: 30, h: 196, cx: 52, cw: 366, cy: 266, row: 14 } : { x: 12, w: 188, gap: 9, y: 30, h: 254, cx: 70, cw: 590, cy: 326, row: 16 };
    const order = shuffle(range(N), rng(1)), box = (g) => [G.x + (G.w + G.gap) * g, G.y, G.w, G.h], points = new Points(board, [0, 0, W, H], { palette: HUE.slice(0, P), size: small ? 2.1 : 2.6, arc: 0.1 });

    /* For each key: its GPU, its number there in the sorted order (run), the GPU where it belongs (goal), and its places among the keys
       that arrive there: piece by piece (loose), after the first merges (half), and at the end (all). */
    function make() {
      const rand = rng(seed), keys = Float32Array.from({ length: N }, () => (rand() + rand()) / 2).sort(), home = new Int32Array(N), rank = kind === "random" ? shuffle(range(N), rand) : range(N, (q) => { const g = Math.floor(q / EACH); return (kind === "wrong" ? P - 1 - g : g) * EACH + (q % EACH); });
      const key = new Float32Array(N), all = new Int32Array(N), run = new Int32Array(N), loose = new Int32Array(N), half = new Int32Array(N), raw = new Int32Array(N), counts = range(P, () => Array(P).fill(0));
      for (let g = 0; g < P; g++) { const list = shuffle(range(EACH, (i) => rank[g * EACH + i]), rand); list.forEach((q, i) => { const v = g * EACH + i; home[v] = g; raw[v] = i; all[v] = q; key[v] = keys[q]; counts[g][Math.floor(q / EACH)]++; }); range(EACH, (i) => g * EACH + i).sort((a, b) => all[a] - all[b]).forEach((v, q) => { run[v] = q; }); }
      for (let t = 0; t < P; t++) { const list = range(N).filter((v) => Math.floor(all[v] / EACH) === t), pair = (v) => home[v] >> 1; list.sort((a, b) => home[a] - home[b] || all[a] - all[b]).forEach((v, q) => { loose[v] = q; }); list.sort((a, b) => pair(a) - pair(b) || all[a] - all[b]).forEach((v, q) => { half[v] = q; }); }
      const cuts = range(P - 1, (t) => (keys[(t + 1) * EACH - 1] + keys[(t + 1) * EACH]) / 2), rounds = [1, 2, 3].filter((r) => counts.some((c, g) => c[(g + r) % P])), pieces = counts.flat().filter((q) => q).length;
      D = { key, all, run, raw, home, loose, half, cuts, counts, rounds, merge: pieces > P, c: Float32Array.from(home) };
    }
    // The messages of a step in the time of the model: [from, to, start, end].
    const T = (r) => (kind === "random" ? send(BYTES / P) : r ? send(BYTES) : 0), WHOLE = () => 2 * (P - 1) * send(BYTES);
    function plan() {
      if (view === "over") return range(2 * (P - 1), (i) => [[i < P - 1 ? i + 1 : 0, i < P - 1 ? 0 : i - P + 2, i * send(BYTES), (i + 1) * send(BYTES)]]);
      return D.rounds.map((r, i) => range(P).filter((g) => D.counts[g][(g + r) % P]).map((g) => [g, (g + r) % P, i * T(r), (i + 1) * T(r)]));
    }
    const scenes = () => (view === "all" ? [{ do: "raw", hold: 3.6 }, { do: "sort", hold: 2.2 }, { do: "cut", hold: 3.4 }, ...D.rounds.map((r, i) => ({ do: "send", r, step: i + 1, hold: i ? 2.2 : 3 })), ...(D.merge ? [{ do: "half", hold: 2.2 }, { do: "merge", hold: 2 }] : []), { do: "end", hold: 7 }]
      : [{ do: "raw", hold: 3 }, ...range(P - 1, (i) => ({ do: "come", step: i + 1, hold: 1.8 })), { do: "alone", hold: 2.2 }, ...range(P - 1, (i) => ({ do: "go", step: P + i, hold: 1.8 })), { do: "end", hold: 7 }]).map((f, i) => ({ ...f, i }));

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, a) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...a }), over = view === "over", x = new Float32Array(N), y = new Float32Array(N), delay = new Float32Array(N), rank = ["raw", "sort", "cut", "send", "half", "merge", "end"].indexOf(f.do);
      let right = 0;
      const put = (g, u, v) => { const b = box(g); x[v] = (b[0] + PAD + (b[2] - 2 * PAD) * u) / W; y[v] = (b[1] + PAD + (b[3] - 2 * PAD) * (1 - D.key[v])) / H; if (g === Math.floor(D.all[v] / EACH)) right++; };
      for (let v = 0; v < N; v++) {
        const g = D.home[v], t = Math.floor(D.all[v] / EACH), i = D.all[v] % EACH;
        delay[v] = f.do === "send" || f.do === "come" || f.do === "go" ? i / EACH : D.run[v] / EACH;
        if (over) {
          if (f.do === "raw") put(g, (D.raw[v] + 0.5) / EACH, v);
          else if (f.do === "come") { if (g <= f.step) put(0, (g * EACH + D.raw[v] + 0.5) / N, v); else put(g, (D.raw[v] + 0.5) / EACH, v); }
          else if (f.do === "alone" || (f.do === "go" && t && t > f.step - P + 1)) put(0, (D.all[v] + 0.5) / N, v);
          else if (f.do === "go" && !t && f.step < 2 * (P - 1)) put(0, (D.all[v] + 0.5) / N, v);
          else put(t, (i + 0.5) / EACH, v);
        } else if (rank === 0) put(g, (D.raw[v] + 0.5) / EACH, v);
        else if (rank < 3) put(g, (D.run[v] + 0.5) / EACH, v);
        else if (rank === 3) { if ((t - g + P) % P <= f.r) put(t, (D.loose[v] + 0.5) / EACH, v); else put(g, (D.run[v] + 0.5) / EACH, v); }
        else put(t, ((f.do === "half" ? D.half[v] : i) + 0.5) / EACH, v);
      }
      points.set(mixed(order, { x, y, c: D.c, delay }), { time: 1.35, instant });
      range(P, (g) => { const b = box(g), all = f.do === "end" || f.do === "merge"; L.push({ k: `f${g}`, t: "area", x: b[0], y: b[1], w: b[2], h: b[3], r: 8, c: "bd-solid", tone: EMPTY, o: 0.5 }); text(`n${g}`, b[0] + b[2] / 2, b[1] - 12, `GPU ${g}`, { a: "middle", c: all ? "is-strong is-ok" : "is-strong", f: small ? 12.5 : 14 }); });
      // The three cuts. Each GPU gets the keys between two of them.
      if (over ? f.do === "alone" || f.do === "go" || f.do === "end" : rank >= 2) {
        const Y = (u) => G.y + PAD + (G.h - 2 * PAD) * (1 - u), end = box(P - 1)[0] + G.w;
        D.cuts.forEach((u, t) => L.push({ k: `c${t}`, t: "line", x: G.x, y: Y(u), x2: end, y2: Y(u), c: "is-strong is-dash", w: 1.4, o: 0.85 }));
        if (!small) range(P, (t) => text(`ct${t}`, end + 8, (Y(t ? D.cuts[t - 1] : 0) + Y(t < P - 1 ? D.cuts[t] : 1)) / 2, `to GPU ${t}`, { f: 12.5 }));
      }
      // The links, over the time.
      const steps = plan(), step = f.step || (f.do === "end" || f.do === "half" || f.do === "merge" ? steps.length : f.do === "alone" ? P - 1 : 0), most = WHOLE(), X = (t) => G.cx + (G.cw * t) / most, Y = (g) => G.cy + G.row * g, live = !instant && last && last.i === f.i - 1 && last.view === view && f.step;
      text("ch", small ? 8 : 12, G.cy - (small ? 20 : 22), small ? "what each GPU sends, over the time" : "what each GPU sends, over the time", { c: "is-strong" });
      range(P, (g) => { text(`g${g}`, G.cx - 9, Y(g) + 1, `GPU ${g}`, { a: "end", f: small ? 11 : 12 }); L.push({ k: `r${g}`, t: "area", x: G.cx, y: Y(g) - G.row / 2 + 1, w: G.cw, h: G.row - 2, r: 2, c: "bd-solid", tone: EMPTY, o: 0.6 }); });
      steps.slice(0, step).forEach((list, q) => list.forEach(([g, t, t0, t1]) => { const at = [X(t0), Y(g) - G.row / 2 + 1, Math.max(1, X(t1) - X(t0) - 1.2), G.row - 2], now = live && q === step - 1; L.push({ k: `t${q}-${g}`, t: "area", x: at[0], y: at[1], w: at[2], h: at[3], r: 2, c: "bd-solid", tone: HUE[g], ...(now ? { start: [at[0], at[1], 0, at[3]], time: 1.3, ease: "io" } : {}) }); if (X(t1) - X(t0) > 24) text(`to${q}-${g}`, (X(t0) + X(t1)) / 2, Y(g) + 1, `→ ${t}`, { a: "middle", c: onHue(g), f: small ? 10.5 : 11.5 }); }));
      const foot = Y(P - 1) + G.row / 2 + 3, spent = D.rounds.reduce((a, r) => a + T(r), 0);
      L.push({ k: "axis", t: "line", x: G.cx, y: foot, x2: G.cx + G.cw, y2: foot, c: "is-axis" });
      [["all", "all-to-all", spent], ["over", "over GPU 0", most]].forEach(([v, s, t], q) => { const c = v === view ? "is-strong is-cur" : ""; if (small) text(`v${v}`, q ? G.cx + G.cw : G.cx, foot + 16, nb(`${s}: ${time(t, most)}`), { a: q ? "end" : "start", c, f: 12.5 }); else { text(`v${v}`, 684, Y(0.6) + 26 * q, s, { c, f: 14 }); text(`w${v}`, 848, Y(0.6) + 26 * q, time(t, most), { a: "end", c: `is-num ${v === view ? "is-cur" : ""}`, f: 14.5 }); } });
      board.draw(L, instant);
      last = { ...f, view };
      const used = steps.slice(0, step).reduce((a, list) => Math.max(a, ...list.map((e) => e[3])), 0);
      show([["keys on the right GPU", percent(right / N), right === N ? "is-ok" : ""], ["messages", steps.slice(0, step).reduce((a, q) => a + q.length, 0)], ["their time", time(used, used < 1000 ? 1 : 1000)]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const spent = D.rounds.reduce((a, r) => a + T(r), 0), most = WHOLE();
      if (f.do === "raw") return "Each of the four GPUs starts with 4 million keys. In the end, GPU 0 should have the smallest ones, GPU 1 the next ones, and so on.";
      if (f.do === "sort") return "All GPUs sort their own keys at the same time. The colour of a key always tells us on which GPU it started.";
      if (f.do === "cut") return "The three lines cut all runs at the same keys, in such a way that every GPU ends up with as many keys as before. The smallest ones go to GPU 0.";
      if (f.do === "send") return kind === "wrong" ? "Here, all keys of a GPU belong to a single other one. This saves us a round, but the messages are four times as long."
        : f.r === 1 ? "In the first round, every GPU sends a piece to the next one. At the same time, it receives a piece from the one before, and all links are busy." : "The other rounds follow the same pattern, with the pieces going two and then three places further.";
      if (f.do === "half" || f.do === "merge") return "Every GPU now has four sorted pieces, one from each of the GPUs. After two rounds of merges, they're a single run.";
      if (f.do === "come") return "All keys go to GPU 0, one message after the other. This only works if they fit into its memory.";
      if (f.do === "alone") return "GPU 0 must sort all the keys by itself, while the other three have nothing to do.";
      if (f.do === "go") return "Then GPU 0 sends the other three their part of the result, once again one after the other.";
      if (view === "over") return `The result is the same, but the messages took **${time(most)}**. ${spent ? `The all-to-all needs only ${time(spent)} for them.` : "And yet, all keys had been on the right GPU from the beginning."}`;
      return spent ? `From the left to the right, the four fields now form a single rising line. The messages took **${time(spent)}**, compared to ${time(most)} over GPU 0.` : "All keys were on the right GPU from the beginning, and there was nothing to send. Over GPU 0, they'd still have to make the whole trip.";
    }
    make();
    player = film(fig, scenes(), 1000, draw, say);
    const ui2 = tools(ui), again = () => { make(); change(player, scenes()); };
    ui2.toggle("Keys", [["random", "random"], ["wrong", "on the wrong GPU"], ["place", "already in place"]], kind, (v) => { kind = v; again(); });
    ui2.button("New keys", () => { seed++; again(); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ---------------------------------------------------------- search-on-gpus */
  // The two networks of chapter 44, made in the same way as in viz-frontier.js: the lists of neighbours one after the other.
  function compress(n, links) {
    const first = new Int32Array(n + 1), target = new Int32Array(2 * links.length);
    for (const [a, b] of links) { first[a + 1]++; first[b + 1]++; }
    for (let v = 0; v < n; v++) first[v + 1] += first[v];
    const at = first.slice(0, n);
    for (const [a, b] of links) { target[at[a]++] = b; target[at[b]++] = a; }
    return { n, m: target.length, first, target };
  }
  function socialNetwork(scale, tries, seed) {
    const rand = rng(seed), n = 2 ** scale, name = shuffle(range(n), rand), seen = new Set(), links = [];
    for (let i = 0; i < tries; i++) {
      let a = 0, b = 0;
      for (let k = 0; k < scale; k++) { const u = rand(), q = u < 0.57 ? 0 : u < 0.76 ? 1 : u < 0.95 ? 2 : 3; a = 2 * a + (q >> 1); b = 2 * b + (q & 1); }
      const p = Math.min(name[a], name[b]), q = Math.max(name[a], name[b]);
      if (p !== q && !seen.has(p * n + q)) { seen.add(p * n + q); links.push([p, q]); }
    }
    return compress(n, links);
  }
  function roadNetwork(width, height, seed) {
    const rand = rng(seed), n = width * height, x = new Float32Array(n), y = new Float32Array(n), links = [];
    for (let v = 0; v < n; v++) { x[v] = (v % width) + 0.6 * rand() - 0.3; y[v] = Math.floor(v / width) + 0.6 * rand() - 0.3; }
    for (let v = 0; v < n; v++) { if ((v + 1) % width) { links.push([v, v + 1]); rand(); } if (v + width < n && rand() < 0.4) { links.push([v, v + width]); rand(); } }
    return { x, y, ...compress(n, links) };
  }
  /* A search in rounds on p GPUs. The nodes are divided into ranges with about the same number of edges. A GPU sends each node at most
     once, and no node that it has already got or found itself, as in the program behind the table of the chapter. */
  function searchOn(g, s, p) {
    const owner = new Uint8Array(g.n), knows = range(p, () => new Uint8Array(g.n)), dist = new Int32Array(g.n).fill(-1), rounds = [{ now: [s], sent: [] }];
    for (let v = 0, i = 0; v < g.n; v++) { while (i < p - 1 && g.first[v] >= (g.m * (i + 1)) / p) i++; owner[v] = i; }
    let cut = 0;
    for (let v = 0; v < g.n; v++) for (let e = g.first[v]; e < g.first[v + 1]; e++) if (owner[v] !== owner[g.target[e]]) cut++;
    dist[s] = 0; knows.forEach((k) => { k[s] = 1; });
    for (let now = [s]; now.length; ) {
      const found = range(p, () => []), next = [], sent = [];
      for (const v of now) { const me = owner[v]; for (let e = g.first[v]; e < g.first[v + 1]; e++) { const w = g.target[e]; if (!knows[me][w]) { knows[me][w] = 1; found[me].push(v, w); } } }
      found.forEach((list, me) => { for (let i = 0; i < list.length; i += 2) { const w = list[i + 1]; if (owner[w] !== me) sent.push(list[i], w); if (dist[w] < 0) { dist[w] = rounds.length; next.push(w); knows[owner[w]][w] = 1; } } });
      rounds.push({ now: next, sent });
      now = next;
    }
    return { owner, dist, rounds, cut: cut / g.m, sent: rounds.map((r) => r.sent.length / 2) };
  }
  register("search-on-gpus", (fig) => {
    const PEOPLE = socialNetwork(12, 40000, 2), ROADS = roadNetwork(128, 128, 1), nets = [PEOPLE, ROADS], friends = range(PEOPLE.n, (v) => PEOPLE.first[v + 1] - PEOPLE.first[v]), starts = [range(PEOPLE.n).find((v) => friends[v] >= 3 && friends[v] <= 6), 64 * 128 + 64], BITMAP = nets.map((g) => g.n / 32);
    let p = 4, player = null, runs = [];
    const ui = frame(fig, { title: "Two searches on several GPUs" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 392 : 440, board = new Board(ui, W, H), show = facts(ui.stage);
    const A = small ? { size: 200, x: [4, 226], y: 28, base: 372, high: 84, dot: [1.6, 1.8], line: 0.5, bar: 1.4 } : { size: 306, x: [54, 500], y: 26, base: 420, high: 66, dot: [2.4, 2.5], line: 0.6, bar: 2 };
    // The people with the most friends are in the middle, as in the figure of chapter 44, and the ones without friends are a ring around the others.
    const big = Float32Array.from(friends, (k) => (k ? 0.8 + 0.36 * Math.log2(1 + k) : 0.62)), place = [];
    {
      const list = range(PEOPLE.n).sort((a, b) => friends[b] - friends[a] || a - b), some = list.filter((v) => friends[v]), none = list.filter((v) => !friends[v]), x = new Float32Array(PEOPLE.n), y = new Float32Array(PEOPLE.n), R = A.size / 2, all = sum(some.map((v) => big[v] ** 1.6));
      let area = 0;
      const put = (v, r, i) => { const a = 2.399963 * i; x[v] = (A.x[0] + R + r * Math.cos(a)) / W; y[v] = (A.y + R + r * Math.sin(a)) / H; };
      some.forEach((v, i) => { area += big[v] ** 1.6; put(v, 0.9 * R * Math.sqrt(area / all), i); });
      none.forEach((v, i) => put(v, R * Math.sqrt(0.89 + 0.11 * ((i + 0.5) / none.length)), i));
      place.push({ x, y }, { x: Float32Array.from(ROADS.x, (q) => (A.x[1] + ((q + 0.5) * A.size) / 128) / W), y: Float32Array.from(ROADS.y, (q) => (A.y + ((q + 0.5) * A.size) / 128) / H) });
    }
    const lines = new Lines(board, [...HUE.map((c) => [mix(c, small ? 30 : 34), A.line]), ...HUE.map((c) => [c, small ? 1.4 : 1.8])], { fade: 0.03, light: 0.7 }), bars = new Lines(board, [["var(--vz-cur)", A.bar], ["var(--vz-c3)", A.bar]], { fade: 0.03, light: 0.4, flat: true });
    const points = [0, 1].map((i) => new Points(board, [0, 0, W, H], { palette: [...HUE.map((c) => mix(c, 34)), ...HUE], size: A.dot[i], arc: 0 }));
    // The moments: in the first rounds, both searches have the same speed. When the left one is over, the other one goes on faster.
    const lastOf = (i) => runs[i].rounds.length - 1, slow = () => Math.max(6, lastOf(0)), T = (r) => (r <= slow() ? 0.05 * r : 0.05 * slow() + 0.013 * (r - slow())), wide = () => Math.max(lastOf(0), lastOf(1)) + 1;
    const TOP = 8000, X = (i, r) => A.x[i] + (A.size * (r + 0.5)) / wide(), Y = (n) => A.base - (A.high * Math.log(1 + n)) / Math.log(1 + TOP);
    function scenes() {
      runs = nets.map((g, i) => searchOn(g, starts[i], p));
      const ends = [], kind = [], from = [], to = [], be = [], bk = [], bf = [], rand = rng(4);
      runs.forEach((q, i) => {
        const g = nets[i], at = new Float32Array(g.n).fill(99), c = Float32Array.from(q.owner, (o) => HUE.length + o), { x, y } = place[i], got = new Uint8Array(g.n);
        q.rounds.forEach(({ now, sent }, r) => {
          const a = r ? T(r - 1) : 0, d = r ? T(r) - a : 0;
          now.forEach((v, j) => { at[v] = r ? a + d * (0.3 + 0.62 * (j / now.length)) : -0.001; });
          for (let e = 0; e < sent.length; e += 2) { const v = sent[e], w = sent[e + 1]; got[w] = 1; ends.push(x[v] * W, y[v] * H, x[w] * W, y[w] * H); kind.push(q.owner[v] + (i ? HUE.length : 0)); from.push(a + d * 0.06); to.push(q.dist[w] === r ? at[w] : a + d * (0.3 + 0.62 * rand())); }
          if (r && q.sent[r]) { be.push(X(i, r), A.base, X(i, r), Math.min(A.base - 1.5, Y(q.sent[r]))); bk.push(q.sent[r] > BITMAP[i] ? 1 : 0); bf.push(T(r) - 0.004); }
        });
        const size = i ? Float32Array.from(got, (u) => (u ? 1.9 : 1)) : big;
        points[i].set({ x, y, c, size, at, was: { c: Float32Array.from(q.owner), size: i ? size.map(() => 0.8) : big.map((s) => Math.max(0.62, 0.66 * s)) } }, { instant: true });
      });
      lines.set({ ends, kind, from, to }); bars.set({ ends: be, kind: bk, from: bf, to: bf });
      const S = slow(), R = lastOf(1), peak = runs[0].sent.indexOf(Math.max(...runs[0].sent)), list = range(S + 1, (r) => ({ r, hold: r === 0 ? 4 : r === peak ? 3.4 : 1.2, time: 1 }));
      for (let r = S + 4; r < R; r += 4) list.push({ r, hold: 0.24, time: 0.24 });
      if (R > S) list.push({ r: R, hold: 0.6, time: 0.24 });
      list.push({ r: Math.max(R, S) + 1, end: true, hold: 6, time: 0.5 });
      return list.map((f) => ({ ...f, peak }));
    }
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, a) => L.push({ k, t: "text", x, y, s, a: "start", f: small ? 12 : 13, ...a }), { r } = f;
      board.clock(T(r) + (f.end ? 0.15 : 0), instant ? 0 : f.time / (player ? player.speeds[player.speedIdx] : 1));
      ["a social network", "a road network"].forEach((s, i) => { text(`t${i}`, A.x[i], small ? 12 : 11, s, { c: "is-strong", f: 13.5 }); L.push({ k: `b${i}`, t: "line", x: A.x[i], y: A.base + 1, x2: A.x[i] + A.size, y2: A.base + 1, c: "is-axis", w: 1 }); });
      // The names of the GPUs, next to their parts of the map. On a phone, they're a line below the networks.
      const strip = (g) => { let a = Infinity, b = 0; runs[1].owner.forEach((o, v) => { if (o === g) { a = Math.min(a, v); b = Math.max(b, v); } }); return A.y + (A.size * (a + b + 1)) / (2 * ROADS.n); };
      if (small) range(p, (g) => { const w = 418 / p; L.push({ k: `d${g}`, t: "dot", x: 14 + w * g, y: 244, r: 5, tone: HUE[g], c: "is-f" }); text(`g${g}`, 23 + w * g, 245, p > 4 ? String(g) : `GPU ${g}`, {}); });
      else range(p, (g) => { const y = strip(g); L.push({ k: `d${g}`, t: "dot", x: A.x[1] - 14, y, r: 5, tone: HUE[g], c: "is-f" }); text(`g${g}`, A.x[1] - 26, y + 1, `GPU ${g}`, { a: "end" }); });
      const title = small ? ["nodes sent per round, and the size of a bitmap"] : ["nodes", "sent per", "round"];
      title.forEach((s, i) => text(`h${i}`, small ? 6 : W / 2 + 2, (small ? 268 : A.base - A.high + 8) + 15 * i, s, { a: small ? "start" : "middle" }));
      [0, 1].forEach((i) => {
        const y = Y(BITMAP[i]);
        L.push({ k: `m${i}`, t: "line", x: A.x[i], y, x2: A.x[i] + A.size, y2: y, c: "is-strong is-dash", w: 1.2 }); text(`mt${i}`, A.x[i] + A.size, y - 10, "a bitmap", { a: "end", c: "is-over", f: small ? 11.5 : 12.5 });
        [1, 10, 100, 1000].forEach((n) => { if (!small && !i) text(`y${n}`, A.x[0] - 7, Y(n), comma(n), { a: "end", c: "is-tick", f: 11 }); });
        [0, 50, 100, 150, 200, 250].filter((q) => q < wide() - 8).forEach((q) => text(`x${i}${q}`, X(i, q), A.base + 12, String(q), { a: "middle", c: "is-tick", f: small ? 11 : 12 }));
        nine_(L, i);
      });
      const most = runs[0].sent[f.peak];
      if (r >= f.peak && most) text("most", X(0, f.peak) + 7, Y(most) + 4, comma(most), { c: "is-num", f: small ? 12 : 13 });
      board.draw(L, instant);
      const n = runs.map((q) => q.sent[r] || 0), all = runs.map((q) => sum(q.sent.slice(0, r + 1)));
      show([["round", f.end ? lastOf(1) : r], [small ? "sent now" : "nodes sent in this round", nb(`${comma(n[0])} and ${comma(n[1])}`)], [small ? "in all" : "sent in all", nb(`${comma(all[0])} and ${comma(all[1])}`)]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const { r } = f, all = runs.map((q) => sum(q.sent)), edges = runs.map((q) => 100 * q.cut);
      return r === 0 ? `A node has the colour of the GPU that owns it. In the social network, ${fixed(edges[0], 0)} % of the edges lead to another GPU, compared to only ${fixed(edges[1], 1)} % in the road network.`
        : f.end ? `The social network had to send **${plural(all[0], "node")}**, but in only ${word(lastOf(0))} rounds. In the road network, there were just **${comma(all[1])}**, spread over ${comma(lastOf(1))} rounds that all have to wait for their messages.`
        : r < f.peak ? "A line stands for a node that was found by one GPU but belongs to another. Its number must therefore be sent to the owner."
        : r === f.peak ? `This is the largest round of the social network, with **${comma(runs[0].sent[r])} nodes** to send. A bitmap for all people would be no longer than a list of ${BITMAP[0]} nodes.`
        : r <= lastOf(0) ? "In the social network, there's hardly anyone left to find. In the road network, the search has only just begun, and very few nodes cross a border." : "The search on the left is over, and the film goes faster from now on. In most rounds on the right, there are only a few nodes to send or none at all.";
    }
    // Nine invisible squares over each network, so that a click and the keyboard can choose another start.
    function nine_(L, i) { range(9, (q) => L.push({ k: `${"pq"[i]}${q}`, t: "area", x: A.x[i] + ((q % 3) * A.size) / 3, y: A.y + (Math.floor(q / 3) * A.size) / 3, w: A.size / 3, h: A.size / 3, r: 0, c: "is-soft is-pick", o: 0.01, say: `a start in the ${i ? "road" : "social"} network` })); }
    player = film(fig, scenes(), 1000, draw, say);
    tools(ui).toggle("GPUs", [2, 4, 8].map((q) => [String(q), String(q)]), String(p), (v) => { p = +v; change(player, scenes()); });
    board.pick((k, e) => { const i = k[0] === "q" ? 1 : k[0] === "p" ? 0 : -1; if (i < 0) return; const [px, py] = board.at(e), g = place[i]; let best = 0, near = Infinity; for (let v = 0; v < g.x.length; v++) { const d = (g.x[v] * W - px) ** 2 + (g.y[v] * H - py) ** 2; if (d < near) { near = d; best = v; } } starts[i] = best; change(player, scenes()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------------- border-rows */
  /* A hot plate that's divided between several GPUs. A worker of its own calculates and draws it with the GPU of the reader
     (plate-worker.js). The page writes the texts, and it tells the worker what the reader does. Without a GPU, the functions of the
     same file run in the page. */
  register("border-rows", (fig) => {
    const NX = 192, NY = 120, small = narrow(fig), W = small ? 430 : 860, H = small ? 592 : 412, ui = frame(fig, { title: "A plate on several GPUs" }), board = new Board(ui, W, H), show = facts(ui.stage), { h } = V;
    const PLACE = small
      ? { small, plate: [66, 12, 344, 262], gap: { 2: 44, 3: 34, 4: 28 }, thin: { 2: 9, 3: 8, 4: 7 }, lens: { x: 14, y: 312, cell: 25, gap: 42, off: 4 }, bar: [48, 572, 154, 8] }
      : { small, plate: [74, 14, 496, 378], gap: { 2: 44, 3: 34, 4: 28 }, thin: { 2: 9, 3: 8, 4: 7 }, lens: { x: 612, y: 42, cell: 26, gap: 44, off: 4 }, bar: [612, 340, 234, 9] };
    const [X, Y, PW, PH] = PLACE.plate, LENS = PLACE.lens, touch = !matchMedia("(hover: hover)").matches, half = 4 * LENS.cell + LENS.off;
    let canvas = h("canvas", { "aria-hidden": "true" });
    const hit = h("div", { class: "own-hit is-cross", tabindex: 0, role: "application", "aria-label": "The plate. The arrow keys move the place where it's heated." }), own = h("div", { class: "bd-own" }, canvas, hit);
    own.style.setProperty("--w", W); own.style.setProperty("--h", H);
    Object.assign(hit.style, { left: `${(100 * (X - 4)) / W}%`, top: `${(100 * (Y - 4)) / H}%`, width: `${(100 * (PW + 8)) / W}%`, height: `${(100 * (PH + 8)) / H}%` });
    board.wrap.append(own);
    const byHand = noGpu || !canvas.transferControlToOffscreen || !window.Worker;
    let p = 2, speed = reduced.matches ? 0 : 2, swap = true, again = false, border = 0, steps = 0, ready = false, on = false, handle = null, waiting = [], sheet = null, said = "", worker = null;
    const tell = (m) => { if (handle) handle(m); else waiting.push(m); };

    /* --- texts */
    const hue = (g) => ({ c: `is-strong is-c${[5, 0, 2, 1][g]}` });
    function words() {
      const gap = PLACE.gap[p], s = (PH - (p - 1) * gap) / p, L = [], T = (k, x, y, t, m) => L.push({ k, t: "text", x, y, s: t, a: "start", f: 12, ...m });
      range(p, (g) => { const y = Y + g * (s + gap) + s / 2; T(`g${g}`, X - 20, y - 8, `GPU ${g}`, { a: "end", f: 13, ...hue(g) }); T(`r${g}`, X - 20, y + 9, `${NY / p} rows`, { a: "end", f: small ? 11 : 12 }); });
      // The magnified part, as soon as the plate is cut.
      const { x, y, cell, gap: between } = LENS, wide = 9 * cell, mid = x + wide / 2, top = y + half;
      if (!ready) { board.draw(L); return; }
      if (small) { T("a", x + wide + 14, y + 34, `GPU ${border}`, { f: 13, ...hue(border) }); T("a2", x + wide + 14, y + 52, "its last rows"); T("b", x + wide + 14, top + between + half - 46, `GPU ${border + 1}`, { f: 13, ...hue(border + 1) }); T("b2", x + wide + 14, top + between + half - 28, "its first rows"); }
      else { T("a", x, y - 14, `the last rows of GPU ${border}`, hue(border)); T("b", x, top + between + half + 15, `the first rows of GPU ${border + 1}`, hue(border + 1)); }
      T("c1", mid, top + 13, swap ? `a copy from GPU ${border + 1}` : "an old copy", { a: "middle", c: swap ? "" : "is-bad" });
      T("c2", mid, top + between - 12, swap ? `a copy from GPU ${border}` : "an old copy", { a: "middle", c: swap ? "" : "is-bad" });
      const [bx, by, bw, bh] = PLACE.bar;
      if (small) { T("cold", bx - 8, by + bh / 2 + 1, "cold", { a: "end" }); T("hot", bx + bw + 8, by + bh / 2 + 1, "hot"); T("hint", x + wide + 14, top + between / 2 - 7, touch ? "Your finger heats" : "The pointer heats", { c: "is-screen" }); T("hint2", x + wide + 14, top + between / 2 + 9, "the plate.", { c: "is-screen" }); }
      else { T("cold", bx, by + bh + 14, "cold"); T("hot", bx + bw, by + bh + 14, "hot", { a: "end" }); T("hint", bx, by + bh + 42, touch ? "Your finger heats the plate." : "The pointer heats the plate.", { c: "is-screen" }); }
      board.draw(L);
    }
    function numbers() {
      const each = p > 2 ? `${NX} or ${2 * NX}` : String(NX);
      show([[small ? "calculated" : "squares that a GPU calculates in a step", comma((NX * NY) / p)], [small ? "sent" : "squares that it sends", swap ? each : "0", swap ? "" : "is-bad"], ...(small ? [] : [["steps", comma(steps)]])]);
    }
    function caption() {
      const text = !swap ? "Without the exchange, the copies keep their old values. Each GPU now calculates with an outdated picture of its neighbour, which means that the heat can no longer cross the border."
        : again ? "Now that the copies are renewed after every step, the edge between the parts disappears again."
        : speed === 1 ? `Once all squares are calculated, the rows at the border fly to their copies. With ${nb("1,024 × 1,024")} squares, two GPUs would each send only 1,024 values for 524,288 calculated ones.`
        : speed === 0 ? "A copy has the frame of the GPU that keeps it. The marks at its ends have the colour of the GPU that it comes from."
        : `${p === 2 ? "Both GPUs calculate their own half" : "All GPUs calculate their own part"} and keep a copy of the row beyond the border. With these copies, the heat spreads as if the plate had never been cut.`;
      if (text !== said) ui.setCaption((said = text));
    }
    const all = () => { words(); numbers(); caption(); };

    /* --- the worker, or the same functions in the page */
    const size = () => ({ type: "size", w: own.clientWidth, h: own.clientHeight, dpr: Math.min(2, devicePixelRatio || 1), W, H, ...PLACE });
    const rgb = (name) => { const v = getComputedStyle(ui.stage).getPropertyValue(name).trim(), n = parseInt(v.slice(1), 16); return /^#[0-9a-f]{6}$/i.test(v) ? [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] : [0.5, 0.5, 0.5]; };
    const tint = () => ({ type: "tint", hues: ["--vz-c5", "--vz-c0", "--vz-c2", "--vz-c1"].map(rgb), bad: rgb("--vz-bad"), line: document.documentElement.classList.contains("dark") ? [0.62, 0.68, 0.8] : [0.36, 0.42, 0.54], dark: document.documentElement.classList.contains("dark") ? 1 : 0 });
    const seen = () => tell({ type: "visible", on: on && !document.hidden });
    const load = () => new Promise((done, fail) => { if (window.TiraPlate) { done(); return; } const s = document.createElement("script"); s.src = PLATE; s.onload = done; s.onerror = fail; document.head.append(s); });
    function begin(fn) {
      handle = fn;
      for (const m of [size(), tint(), { type: "parts", p }, { type: "swap", on: swap }, { type: "speed", v: speed, still: reduced.matches, ahead: reduced.matches ? 2600 : 0 }]) handle(m);
      seen(); waiting.forEach(handle); waiting = [];
    }
    function heard(m) {
      if (m.type === "stats") { steps = m.steps; if ((m.p === p && m.border !== border) || (m.cut && !ready)) { if (m.p === p) border = m.border; ready ||= m.cut; words(); } numbers(); }
      else if (m.type === "error") {
        if (m.message) console.warn("border-rows:", m.message);
        if (!worker) return;
        worker.terminate(); worker = null; handle = null;
        const fresh = h("canvas", { "aria-hidden": "true" });      // the old one belongs to the worker
        canvas.replaceWith(fresh); canvas = fresh;
        load().then(() => begin(window.TiraPlate.plain(canvas, heard)), () => {});
      }
    }

    /* --- the reader */
    let aim = null, timer = 0;
    const lead = (at) => { clearTimeout(timer); aim = at; tell({ type: "pointer", at }); };
    const spot = (e) => { const r = own.getBoundingClientRect(); return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height]; };
    hit.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") try { hit.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ } lead(spot(e)); });
    hit.addEventListener("pointermove", (e) => lead(spot(e)));
    hit.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") lead(null); });
    for (const k of ["pointerup", "pointercancel"]) hit.addEventListener(k, (e) => { if (e.pointerType === "touch") { clearTimeout(timer); timer = setTimeout(() => lead(null), 1200); } });
    hit.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if ((!d && e.key !== "Escape") || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      const [a, b] = aim || [X + PW / 2, Y + PH / 3];
      lead(d ? [clamp(a + 14 * d[0], X, X + PW), clamp(b + 14 * d[1], Y, Y + PH)] : null);
    });
    hit.addEventListener("blur", () => lead(null));
    const T = tools(ui);
    T.toggle("GPUs", ["2", "3", "4"].map((q) => [q, q]), "2", (v) => { p = +v; border = Math.min(border, p - 2); tell({ type: "parts", p }); all(); });
    T.toggle("Speed", [["0", "Stop"], ["1", "Slow"], ["2", "Fast"]], String(speed), (v) => { speed = +v; again = false; tell({ type: "speed", v: speed }); all(); });
    T.toggle("Exchange", [["on", "On"], ["off", "Off"]], "on", (v) => { again = !swap && v === "on"; swap = v === "on"; tell({ type: "swap", on: swap }); all(); });
    T.button("Cool down", () => tell({ type: "cool" }));

    /* --- the beginning */
    if (byHand) load().then(() => begin(window.TiraPlate.plain(canvas, heard)), () => {});
    else {
      worker = new Worker(PLATE);
      worker.onmessage = ({ data }) => heard(data);
      worker.onerror = (e) => { e.preventDefault(); heard({ type: "error", message: e.message || "the worker didn't start" }); };
      const off = canvas.transferControlToOffscreen(), w = worker;
      w.postMessage({ type: "init", canvas: off }, [off]);
      begin((m) => w.postMessage(m));
      if (window.requestIdleCallback) requestIdleCallback(() => load().catch(() => {}), { timeout: 4000 });       // for paper
    }
    all();
    new ResizeObserver(() => tell(size())).observe(own);
    new IntersectionObserver((es) => { on = es[es.length - 1].isIntersecting; seen(); }, { rootMargin: "40px 0px" }).observe(own);
    document.addEventListener("visibilitychange", seen);
    new MutationObserver(() => tell(tint())).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    // On paper, there's a picture on white, always of the same moment.
    V.onPaper(() => {
      if (!window.TiraPlate || sheet) return;
      sheet = h("canvas");
      canvas.style.display = "none"; own.append(sheet);
      window.TiraPlate.paper(sheet, { ...size(), dpr: 2 }, tint(), p);
    }, true);
    addEventListener("afterprint", () => { if (!sheet) return; sheet.remove(); sheet = null; canvas.style.display = ""; });
  });

  /* --------------------------------------------------------- k-means-on-gpus */
  /* The pixels of an image choose the nearest colour of a palette, and each GPU makes a table with the sums of its own pixels. Only these
     tables go through the all-reduce. Everything except the texts comes from colours-worker.js. */
  register("k-means-on-gpus", (fig) => {
    const NW = 400, NH = 300, ROUNDS = 10, small = narrow(fig), W = small ? 430 : 860, H = small ? 564 : 376, ui = frame(fig, { title: "The colours of an image" }), board = new Board(ui, W, H), show = facts(ui.stage), { h } = V;
    const PLACE = small
      ? { small, image: [54, 22, 368, 69, 12], cards: [[8, 387], [112, 387], [8, 474], [112, 474]], card: [96, 64], pad: [6, 4], chip: 9, row: 14, cube: [322, 458, 122], lens: 34 }
      : { small, image: [64, 30, 360, 67.5, 14], cards: range(4, (g) => [440, 27 + g * 81.5]), card: [182, 73.5], pad: [8, 5], chip: 13, row: 15, cube: [742, 186, 142], lens: 40 };
    const [ix, iy, iw, ih, gap] = PLACE.image, [cw, ch] = PLACE.card, c0 = PLACE.pad[0] + PLACE.chip + 7, pitch = (cw - c0 - PLACE.pad[0] + 4) / 4, bottom = iy + 4 * ih + 3 * gap;
    let canvas = h("canvas", { "aria-hidden": "true" });
    const own = h("div", { class: "bd-own" }, canvas), touch = !matchMedia("(hover: hover)").matches;
    own.style.setProperty("--w", W); own.style.setProperty("--h", H);
    board.wrap.append(own);
    const byHand = noGpu || !canvas.transferControlToOffscreen || !window.Worker;
    let image = 0, k = 8, seed = 0, off = null, on = false, handle = null, waiting = [], sheet = null, worker = null, player = null;
    const tell = (m) => { if (handle) handle(m); else waiting.push(m); };

    /* --- the film: two rounds with all three parts, and then whole rounds */
    const FILM = [{ to: 0, hold: 5 }, { to: 1, seconds: 2.8, hold: 6 }, { to: 2, seconds: 2.6, hold: 6 }, { to: 3, seconds: 1.6, hold: 6 }, { to: 4, seconds: 2.2, hold: 4.4 }, { to: 5, seconds: 2, hold: 3 }, { to: 6, seconds: 1.4, hold: 3 }, ...range(ROUNDS - 2, (i) => ({ to: 9 + 3 * i, seconds: 2.5, hold: i === ROUNDS - 3 ? 6 : 3 }))];
    const bytes = () => comma(32 * k), pixels = comma(4 * NW * NH);
    const SAY = [
      () => `Every GPU has a quarter of the image and its own copy of the palette, which begins with the colours of ${word(k)} random pixels.`,
      () => "Each pixel takes the nearest colour of the palette. In the table of its GPU, its red, green and blue are added to the row of this colour, where the pixels are also counted.",
      () => `The all-reduce adds up the four tables, after which every GPU has the sums of the whole image. No other data has to leave a GPU.`,
      () => "Each colour becomes the average of its pixels, that is, a sum divided by the number of pixels. As all tables are equal, the four palettes remain equal, too.",
      () => "With the new palette, another colour may now be the nearest one. The pixels must therefore choose again.",
      () => `The second all-reduce is as small as the first one, since a table has ${nb("32 bytes")} for each colour, no matter how many pixels there are.`,
      () => "In the cube, a colour moves to the middle of its pixels. The white lines show how far it has come in this round.",
    ];
    function text(f) {
      if (f.to <= 6) return SAY[f.to]();
      if (f.to < 3 * ROUNDS) return "From now on, the film shows a whole round in each step. The average square of the distance never grows, which means that the image only comes closer to the original.";
      return `Ten rounds have needed ten all-reduces with ${bytes()} bytes each, whereas the pixels, with ${pixels} bytes, have never left their GPUs.`;
    }
    function numbers(f) {
      const r = Math.max(0, Math.ceil(f.to / 3) - 1);
      show([["round", small ? String(r + 1) : `${r + 1} of ${ROUNDS}`], [small ? "distance²" : "average square of the distance", off && f.to ? comma(off[r]) : "–"], [small ? "all-reduce" : "bytes in an all-reduce", small ? size(32 * k) : bytes()], [small ? "pixels" : "bytes of the pixels", small ? "480 KB" : pixels]]);
    }
    function draw(f, instant) {
      tell({ type: "go", to: f.to, seconds: instant || reduced.matches ? 0 : f.seconds / pace(player) });
      ui.setCaption(text(f)); numbers(f);
    }

    /* --- texts */
    const hue = (g) => ({ c: `is-strong is-c${[5, 0, 2, 1][g]}` });
    {
      const L = [], T = (key, x, y, t, m) => L.push({ k: key, t: "text", x, y, s: t, a: "start", f: 12, ...m });
      range(4, (g) => { const y = iy + g * (ih + gap) + ih / 2; T(`g${g}`, ix - 13, y - 8, `GPU ${g}`, { a: "end", f: 13, ...hue(g) }); T(`r${g}`, ix - 13, y + 9, "75 rows", { a: "end", f: small ? 11 : 12 }); });
      if (small) {
        range(4, (g) => T(`t${g}`, PLACE.cards[g][0], PLACE.cards[g][1] - 10, `GPU ${g}`, hue(g)));
        for (const g of [2, 3]) ["r", "g", "b", "n"].forEach((s, c) => T(`h${g}${c}`, PLACE.cards[g][0] + c0 + c * pitch, PLACE.cards[g][1] + ch + 13, s));
      } else {
        T("a", ix - 3, 12, "the image, a quarter on each GPU");
        ["red", "green", "blue", "pixels"].forEach((s, c) => T(`h${c}`, PLACE.cards[0][0] + c0 + c * pitch + (pitch - 4) / 2, 12, s, { a: "middle" }));
        T("b", PLACE.cube[0], 12, "the same pixels, placed by colour", { a: "middle" });
      }
      T("i1", ix - 3, bottom + (small ? 16 : 22), touch ? "Your finger shows the original." : "The pointer shows the original.", { c: "is-screen" });
      if (!small) { T("i2", PLACE.cards[0][0], bottom + 22, "A row shows its pixels.", { c: "is-screen" }); T("i3", PLACE.cube[0], bottom + 22, "You can turn the cube.", { a: "middle", c: "is-screen" }); }
      board.draw(L);
    }

    /* --- the worker, or the same functions in the page */
    const measure = () => ({ type: "size", w: own.clientWidth, h: own.clientHeight, dpr: Math.min(2, devicePixelRatio || 1), W, H, ...PLACE });
    const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const rgb = (name) => { probe.fillStyle = "#888"; probe.fillStyle = getComputedStyle(ui.stage).getPropertyValue(name).trim(); probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255); };
    const tint = () => { const dark = document.documentElement.classList.contains("dark"); return { type: "tint", hues: ["--vz-c5", "--vz-c0", "--vz-c2", "--vz-c1"].map(rgb), ground: rgb("--fig"), card: dark ? [0.07, 0.09, 0.15] : [1, 1, 1], strong: dark ? [1, 1, 1] : [0.1, 0.12, 0.2], line: rgb("--fg-mute"), dark: dark ? 1 : 0 }; };
    const seen = () => tell({ type: "visible", on: on && !document.hidden });
    const load = () => new Promise((done, fail) => { if (window.TiraColours) { done(); return; } const s = document.createElement("script"); s.src = COLOURS; s.onload = done; s.onerror = fail; document.head.append(s); });
    function begin(fn) {
      handle = fn;
      for (const m of [measure(), tint(), { type: "still", on: reduced.matches }, { type: "data", image, k, seed }]) handle(m);
      seen(); waiting.forEach(handle); waiting = [];
    }
    function heard(m) {
      if (m.type === "ready") {
        if (m.image !== image || m.k !== k || m.seed !== seed) return;       // an answer to an older question
        const first = !off;
        off = m.off; numbers(FILM[player.i]);
        if (first) player.playWhenVisible();
      } else if (m.type === "error") {
        if (m.message) console.warn("k-means-on-gpus:", m.message);
        if (!worker) return;
        worker.terminate(); worker = null; handle = null;
        const fresh = h("canvas", { "aria-hidden": "true" });      // the old one belongs to the worker
        canvas.replaceWith(fresh); canvas = fresh;
        waiting.push({ type: "go", to: FILM[player.i].to, seconds: 0 });
        load().then(() => begin(window.TiraColours.plain(canvas, heard)), () => {});
      }
    }
    function again() { off = null; tell({ type: "data", image, k, seed }); change(player, FILM); off ||= null; }

    /* --- the reader */
    const spot = (e) => { const r = own.getBoundingClientRect(); return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height]; };
    // A part of the drawing that answers to the pointer and to the arrow keys.
    function zone([x, y, w, tall], label, { cls = "", at, leave, key, held }) {
      const hit = h("div", { class: `own-hit ${cls}`, tabindex: 0, role: "application", "aria-label": label });
      Object.assign(hit.style, { left: `${(100 * x) / W}%`, top: `${(100 * y) / H}%`, width: `${(100 * w) / W}%`, height: `${(100 * tall) / H}%` });
      let down = null, timer = 0;
      const go = (e, was) => { clearTimeout(timer); const p = spot(e); if (held) { if (was) held(p[0] - was[0], p[1] - was[1]); } else at(p); return p; };
      hit.addEventListener("pointerdown", (e) => { try { hit.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ } down = go(e, null); if (held) hit.classList.add("is-held"); });
      hit.addEventListener("pointermove", (e) => { if (!held) go(e); else if (down) down = go(e, down); });
      const up = (e) => { hit.classList.remove("is-held"); down = null; if (held) leave(); else if (e.pointerType === "touch") { clearTimeout(timer); timer = setTimeout(leave, 1200); } };
      hit.addEventListener("pointerup", up); hit.addEventListener("pointercancel", up);
      hit.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch" && !held) leave(); });
      hit.addEventListener("keydown", (e) => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if ((!d && e.key !== "Escape") || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault(); e.stopPropagation();
        if (d) key(d); else leave();
      });
      hit.addEventListener("blur", leave);
      own.append(hit);
    }
    let point = null, row = -1;
    zone([ix - 3, iy - 3, iw + 6, bottom - iy + 6], "The image. The arrow keys move the place where the original is shown.", { cls: "is-cross", at: (p) => tell({ type: "pointer", at: (point = p) }), leave: () => tell({ type: "pointer", at: (point = null) }),
      key: ([a, b]) => { const [x, y] = point || [ix + iw / 2, iy + ih * 1.5]; tell({ type: "pointer", at: (point = [clamp(x + 12 * a, ix, ix + iw), clamp(y + 12 * b, iy, bottom)]) }); } });
    const lines = () => { const tall = ch - 2 * PLACE.pad[1], d = Math.min(tall / k, PLACE.row); return [PLACE.pad[1] + (tall - d * k) / 2, d]; };
    PLACE.cards.forEach(([x, y], g) => zone([x, y, cw, ch], `The table of GPU ${g}. The up and down keys choose a colour, and the image shows its pixels.`, { cls: "is-near", at: (p) => tell({ type: "pointer", row: [g, p[1] - y] }), leave: () => { row = -1; tell({ type: "pointer" }); },
      key: ([a, b]) => { const [top, d] = lines(); row = clamp(row + (a || b), 0, k - 1); tell({ type: "pointer", row: [g, top + (row + 0.5) * d] }); } }));
    const [mx, my, side] = PLACE.cube;
    zone([mx - 0.74 * side, my - 0.95 * side, 1.48 * side, 1.9 * side], "The cube of all colours. The arrow keys turn it.", { held: (a, b) => tell({ type: "turn", x: a / 95, y: b / 95, held: true }), leave: () => tell({ type: "turn", held: false }), key: ([a, b]) => tell({ type: "turn", x: 0.12 * a, y: 0.12 * b }) });
    const T = tools(ui);
    T.toggle("Colours", ["2", "4", "8", "16", "64"].map((q) => [q, q]), "8", (v) => { k = +v; again(); });
    T.toggle("Image", [["0", "Evening"], ["1", "Fruit"]], "0", (v) => { image = +v; again(); });
    T.button("New start colours", () => { seed = (seed + 1) % 8; again(); });

    /* --- the beginning */
    player = film(fig, FILM, 1000, draw, text);
    if (byHand) load().then(() => begin(window.TiraColours.plain(canvas, heard)), () => {});
    else {
      worker = new Worker(COLOURS);
      worker.onmessage = ({ data }) => heard(data);
      worker.onerror = (e) => { e.preventDefault(); heard({ type: "error", message: e.message || "the worker didn't start" }); };
      const other = canvas.transferControlToOffscreen(), w = worker;
      w.postMessage({ type: "init", canvas: other }, [other]);
      begin((m) => w.postMessage(m));
      if (window.requestIdleCallback) requestIdleCallback(() => load().catch(() => {}), { timeout: 4000 });       // for paper
    }
    new ResizeObserver(() => tell(measure())).observe(own);
    new IntersectionObserver((es) => { on = es[es.length - 1].isIntersecting; seen(); }, { rootMargin: "40px 0px" }).observe(own);
    document.addEventListener("visibilitychange", seen);
    new MutationObserver(() => tell(tint())).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    V.onPaper(() => {
      if (!window.TiraColours || sheet) return;
      sheet = h("canvas");
      canvas.style.display = "none"; own.append(sheet);
      window.TiraColours.paper(sheet, { ...measure(), dpr: 2 }, tint(), { image, k, seed, to: FILM[player.i].to });
    }, true);
    addEventListener("afterprint", () => { if (!sheet) return; sheet.remove(); sheet = null; canvas.style.display = ""; });
  });

  /* ---------------------------------------------------------- model-parallel */
  /* A network with eight layers on four GPUs, divided in three ways. A matrix has 1,024 × 1,024 weights, but the drawing has 8 × 8 dots,
     and the size of a dot is the size of a weight. What a GPU stores and sends is calculated for the real sizes. */
  register("model-parallel", (fig) => {
    const P = 4, LAYERS = 8, Q = 8, MATRIX = 4 * 1024 * 1024, VECTORS = 4 * 1024 * 64, ringed = (m) => (2 * (P - 1) * m) / P, about = (b) => { const e = 10 ** (Math.floor(Math.log10(b)) - 1); return size(Math.round(b / e) * e); };
    const STORE = { data: LAYERS * MATRIX, tensors: (LAYERS * MATRIX) / P, layers: (LAYERS * MATRIX) / P }, SENT = { data: ringed(LAYERS * MATRIX), tensors: 7 * ringed(VECTORS), layers: 2 * VECTORS };
    let view = "data", mate = "tensors", M = 4, player = null, last = null, slider = null, shown = null;
    const ui = frame(fig, { title: "One network, four GPUs", tabs: [["data", "Divide the data"], ["tensors", "Divide the tensors"], ["layers", "Divide the layers"]], tab: view, onTab: (v) => { view = v; slider.el.hidden = v !== "layers"; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 486 : 424, board = new Board(ui, W, H), show = facts(ui.stage), F = small ? 12 : 13;
    const A = small
      ? { data: { x: 66, y: 34, s: 28, dx: 45, dy: 62, from: 46, to: 418, strip: 6 }, tensors: { x: 8, y: [54, 180], s: 58, gap: 3, dx: 106, line: 3, thick: 8 }, layers: { x: 32, y: 52, s: 34, dx: 47, left: 12, right: 420, r: 8.5 }, chart: { x: 50, w: 372, y: 138, dy: 25, h: 20 }, bars: [[8, 296], [8, 392]], name: 62, room: 250 }
      : { data: { x: 178, y: 32, s: 40, dx: 82, dy: 68, from: 138, to: 822, strip: 8 }, tensors: { x: 66, y: [40, 197], s: 88, gap: 4, dx: 204, line: 3.6, thick: 11 }, layers: { x: 74, y: 52, s: 56, dx: 90, left: 32, right: 826, r: 10.5 }, chart: { x: 78, w: 768, y: 158, dy: 27, h: 22 }, bars: [[14, 334], [446, 334]], name: 66, room: 236 };
    const G = A.tensors, cut = G.s / P;                                                       // the width of a quarter of a matrix
    const home = {
      data: (g, j) => [A.data.x + j * A.data.dx, A.data.y + g * A.data.dy, A.data.s],
      tensors: (g, j) => [G.x + (j % 4) * G.dx, G.y[j >> 2], G.s],
      layers: (g, j) => [A.layers.x + j * A.layers.dx + (j % 2 ? -1 : 1) * (small ? 1 : 5), A.layers.y, A.layers.s],
    };
    const owner = { tensors: (j, r, c) => (j % 2 ? c : r) >> 1, layers: (j) => j >> 1 };       // the odd layers (counted from 1) are cut into rows, and the even ones into columns

    /* --- the weights: four copies of each, one for each GPU. If a matrix is divided, only the GPU that keeps a weight shows it, and the other three copies have the size 0. */
    const rand = rng(23), first = range(LAYERS * Q * Q, () => (rand() < 0.5 ? -1 : 1) * (0.25 + 0.75 * rand())), better = first.map((w) => clamp(w + 0.9 * (rand() - 0.5), -1, 1));
    const cloud = new Points(board, [0, 0, W, H], { palette: [...HUE.slice(0, P), ...HUE.slice(0, P).map((c) => mix(c, 46))], size: 1, arc: 0.12, under: true });
    function dots(v, weights) {
      const x = [], y = [], c = [], size = [];
      for (let q = 0; q < P; q++) weights.forEach((w, i) => {
        const j = i >> 6, r = (i >> 3) & 7, col = i & 7, me = owner[v === "data" ? mate : v](j, r, col), g = q === P - 1 ? me : (me + 1 + q) % P, [X, Y, s] = home[v](g, j), d = s / Q, top = v === "data" || q === P - 1;
        x.push((X + (col + 0.5) * d + (v === "tensors" && j % 2 ? (col >> 1) * G.gap : 0)) / W); y.push((Y + (r + 0.5) * d + (v === "tensors" && j % 2 === 0 ? (r >> 1) * G.gap : 0)) / H); c.push(w > 0 ? g : P + g); size.push(top ? (0.32 + 0.6 * Math.abs(w)) * d : 0);
      });
      return { x, y, c, size };
    }
    function weights(now, instant) {
      const key = `${view} ${now === better}`;
      if (key === shown && !instant) return;
      if (view !== "data" && mate !== view) { const from = mate; mate = view; if (shown && shown.startsWith("data")) cloud.set(dots("data", first), { instant: true, grow: true }); void from; }
      cloud.set(dots(view, now), { instant: instant || !shown, time: shown && shown.startsWith(view) ? 0.9 : 1.5, grow: true });
      shown = key;
    }

    /* --- the ways of the vectors when the matrices are divided. A vector stands above a matrix before the product, and on its right side after it. Each of these gives the places of the four GPUs. */
    const top = (j) => home.tensors(0, j), side = G.s + (small ? 5 : 9);
    const place = {
      wholeTop: (j) => (g) => { const [x, y, s] = top(j); return [x, y - (small ? 22 : 24) + g * (G.line + 1.4), s + (j % 2 ? 3 * G.gap : 0), G.line, 1]; },
      partTop: (j) => (g) => { const [x, y] = top(j); return [x + g * (cut + G.gap), y - 8 - G.thick, cut, G.thick, 1]; },
      partSide: (j) => (g) => { const [x, y] = top(j); return [x + side, y + g * (cut + G.gap), G.thick, cut, 1]; },
      sumSide: (j) => (g) => { const [x, y, s] = top(j); return [x + side + 3 * G.gap + g * (G.line + (small ? 2.6 : 4)), y, G.line, s, 0.45]; },
      sumTop: (j) => (g) => { const [x, y, s] = top(j); return [x, y - (small ? 26 : 29) + g * (G.line + (small ? 2.6 : 3.4)), s, G.line, 0.45]; },
      wholeSide: (j) => (g) => { const [x, y, s] = top(j); return [x + side + 3 * G.gap + g * (G.line + 1.4), y, G.line, s, 1]; },
    };
    const TOUR = [
      { at: place.wholeTop(0), hot: [], n: 0, hold: 5, say: 0 }, { at: place.partSide(0), hot: [0], n: 0, hold: 4.2, say: 1 }, { at: place.partTop(1), hot: [], n: 0, hold: 5, say: 2 }, { at: place.sumSide(1), hot: [1], n: 0, hold: 5, say: 3 }, { at: place.wholeTop(2), hot: [], n: 1, hold: 5.4, say: 4, sum: 1 },
      ...[2, 4, 6].flatMap((j) => [{ at: place.partTop(j + 1), hot: [j], n: j / 2, hold: 1.5, say: 5 }, { at: place.sumSide(j + 1), hot: [j + 1], n: j / 2, hold: 1.5, say: 5 }, { at: j < 6 ? place.wholeTop(j + 2) : place.wholeSide(7), hot: [], n: j / 2 + 1, hold: j < 6 ? 1.6 : 3, say: 5, sum: j + 1 }]),
      { at: place.partTop(7), hot: [7], n: 4, hold: 5, say: 6 }, { at: place.sumTop(6), hot: [6], n: 4, hold: 5, say: 7 }, { at: place.wholeSide(5), hot: [], n: 5, hold: 2.4, say: 8, sum: 5 },
      ...[5, 3].flatMap((j) => [{ at: place.partTop(j), hot: [j], n: (13 - j) / 2 + 1, hold: 1.5, say: 8 }, { at: place.sumTop(j - 1), hot: [j - 1], n: (13 - j) / 2 + 1, hold: 1.5, say: 8 }, { at: place.wholeSide(j - 2), hot: [], n: (13 - j) / 2 + 2, hold: 1.6, say: 8, sum: j - 2 }]),
      { at: place.partTop(1), hot: [1], n: 7, hold: 1.5, say: 8 }, { at: place.partSide(0), hot: [0], n: 7, hold: 7, say: 9 },
    ].map((s, i) => ({ ...s, back: i > 13 }));
    const T = () => 2 * (M + P - 1), rate = () => Math.max(20 / T(), 0.3);
    function scenes() {
      if (view === "data") return [5, 4.6, 5, 5.6, 5.6].map((hold, i) => ({ film: view, i, hold }));
      if (view === "tensors") return TOUR.map((s, i) => ({ ...s, film: view, i }));
      return moments(T(), T() / (M < 8 ? 1 : M < 32 ? 2 : 5), rate(), { intro: 4.6, rest: 7 }).map((f) => ({ ...f, film: view }));
    }

    /* --- one step */
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), block = (k, [x, y, w, h], tone, m) => L.push({ k, t: "area", x, y, w, h, r: 3, c: "bd-solid", tone, ...m }), name = (g) => `is-strong is-c${[5, 0, 2, 1][g]}`;
      weights(view === "data" && f.i === 4 ? better : first, instant);
      let list = [];
      if (view === "data") {
        const D = A.data, forward = f.i >= 1, back = f.i >= 2, all = f.i >= 3, live = !instant && last && last.film === view && last.i === f.i - 1, one = 2.4 / LAYERS;
        range(P, (g) => {
          const y = D.y + g * D.dy;
          text(`g${g}`, small ? 2 : 14, y + D.s / 2 - (small ? 0 : 8), `GPU ${g}`, { c: name(g), f: small ? 12 : 14 });
          if (!small) text(`e${g}`, 14, y + D.s / 2 + 10, "16 vectors", { f: 12.5 });
          range(LAYERS, (j) => {
            const [x] = home.data(g, j), late = f.i === 1 ? j : f.i === 2 ? LAYERS - 1 - j : 0;
            block(`f${g}-${j}`, [x - 3, y - 3, D.s + 6, D.s + 6], HUE[g], { r: 6, o: f.i === 4 ? 0.3 : back || forward ? 0.24 : 0.13, ...(live && (f.i === 1 || f.i === 2) ? { delay: late * one, time: 0.35 } : {}) });
            // The gradient of this matrix. After the all-reduce, it has a part from each GPU.
            if (back && f.i < 4) {
              if (!all) block(`d${g}-${j}-${g}`, [x - 3, y + D.s + 7, D.s + 6, D.strip], HUE[g], { ...(live ? { start: [x - 3 + D.s + 6, y + D.s + 7, 0, D.strip], delay: late * one, time: 0.35 } : {}) });
              else { const w = (D.s + 6) / P; range(P, (q) => { const from = [x - 3, D.y + q * D.dy + D.s + 7, D.s + 6, D.strip]; block(`d${g}-${j}-${q}`, [x - 3 + q * w, y + D.s + 7, w - 1, D.strip], HUE[q], { r: 2, ...(live && q !== g ? { start: from } : {}), ...(live ? { time: 1.5, delay: 0.05 * j, ease: "io" } : {}) }); }); }
            }
          });
          block(`v${g}`, [forward && !back ? D.to : D.from, y - 1, small ? 8 : 12, D.s + 2], HUE[g], { r: 4, g: 0.1, z: 0.6, ...(live && (f.i === 1 || f.i === 2) ? { time: 2.4 + one, ease: "lin" } : {}) });
        });
        list = [[small ? "vectors" : "vectors on a GPU", "16"], ["all-reduces", all ? "1" : "0"], [small ? "sent" : "sent by each GPU so far", all ? about(SENT.data) : "0"]];
      } else if (view === "tensors") {
        range(P, (g) => text(`g${g}`, small ? 8 + 52 * g : G.x - 11, small ? 11 : G.y[0] + (g + 0.5) * cut + g * G.gap, `GPU ${g}`, { a: small ? "start" : "end", c: name(g), f: small ? 12 : 14 }));
        range(LAYERS, (j) => {
          const [x, y, s] = top(j), on = f.hot.includes(j), wide = cut + G.gap - 2;
          range(P, (g) => block(`f${g}-${j}`, j % 2 ? [x + g * (cut + G.gap) - 1, y - 3, wide, s + 6] : [x - 3, y + g * (cut + G.gap) - 1, s + 6, wide], HUE[g], { r: 4, o: on ? 0.46 : 0.14, ...(on ? { g: 0.06 } : {}) }));
          const low = y + s + 3 * G.gap + 13, gone = x + side + (j % 2 ? 46 : 20), next = x + G.dx - 12, busy = f.sum === j;
          text(`n${j}`, x - 2, low, `layer ${j + 1}`, { f: 12, c: on ? "is-strong" : "" });
          if (j % 2 && (busy || !small)) text(`s${j}`, x + side + (small ? 8 : 27), low, "all-reduce", { a: "middle", f: 12, c: busy ? "is-strong is-c3" : "" });
          if (!small && j % 4 < 3) L.push({ k: `a${j}`, t: "line", x: f.back ? next : gone, y: y + s / 2, x2: f.back ? gone : next, y2: y + s / 2, head: 7, c: "is-c7", w: 1.4, o: 0.75, g: 0 });
        });
        range(P, (g) => { const [x, y, w, h, o] = f.at(g); block(`v${g}`, [x, y, w, h], HUE[g], { r: Math.min(w, h) / 3, o, g: 0.1, z: 0.6, time: 1.05, ease: "io" }); });
        list = [[small ? "vectors" : "vectors on a GPU", "64"], ["all-reduces", `${f.n} of 7`], [small ? "sent" : "sent by each GPU so far", f.n ? about(f.n * ringed(VECTORS)) : "0"]];
      } else {
        const c = clockOf(f, last, instant, rate(), player), E = A.layers, C = A.chart, end = T(), half = M + P - 1, X = (t) => C.x + (C.w * t) / end, mid = E.y + E.s / 2, card = 2 * E.dx, wideOf = X(1) - X(0), step = c.live ? { time: (c.t1 - c.t0) * c.rate, ease: "lin" } : {};
        // Which small batch does a GPU have at the end of this step? The way back begins when all of them have been through all layers.
        const on = (g) => { const t = Math.ceil(c.t1 - 1e-9) - 1, i = t < half ? t - g : t - half - (P - 1 - g); return t >= 0 && i >= 0 && i < M && c.t1 < end; };
        range(LAYERS, (j) => {
          const g = j >> 1, [x, y, s] = home.layers(0, j);
          if (j % 2 === 0) { L.push({ k: `c${g}`, t: "area", x: x - (small ? 7 : 12), y: y - (small ? 9 : 12), w: card - (small ? 6 : 14), h: s + (small ? 18 : 24), r: 10, c: "bd-solid", tone: HUE[g], o: on(g) ? 0.26 : 0.08 }); text(`g${g}`, x - (small ? 5 : 10), y - (small ? 19 : 24), `GPU ${g}`, { c: name(g), f: small ? 12 : 14 }); }
          range(P, (q) => block(`f${q}-${j}`, [x - 3, y - 3, s + 6, s + 6], HUE[q], { r: 6, o: q === g ? 0.12 : 0.001 }));
        });
        // The small batches. A batch is in the middle of a GPU when the GPU is done with it.
        const queue = range(M).filter((i) => c.t1 - i <= 0), pile = range(M).filter((i) => c.t1 - i >= P + 1e-9 && c.t1 - half - i <= 0), slot = (list_, i) => { const k = list_.indexOf(i), n = Math.min(5, list_.length); return [mid + (k - (n - 1) / 2) * (small ? 18.5 : 22.5), k < 5]; };
        range(M, (i) => {
          const u = c.t1 - i, w = c.t1 - half - i, center = (g) => home.layers(0, 2 * g)[0] + card / 2 - (small ? 7 : 12) + (small ? 0 : 5);
          let x, y = mid, o = 1, back = false;
          if (u <= 0) { x = E.left; [y, o] = slot(queue, i); } else if (w <= 0 && u <= P) x = center(Math.ceil(u - 1e-9) - 1); else if (w <= 0) { x = E.right; [y, o] = slot(pile, i); } else if (w <= P) { x = center(P - Math.ceil(w - 1e-9)); back = true; } else { x = E.left; o = false; back = true; }
          if (f.end) o = false;
          L.push({ k: `b${i}`, t: "dot", x, y, r: E.r, s: M <= 16 || !small ? String(i + 1) : "", f: small ? 10.5 : 12, c: `is-c3 ${back ? "is-thick" : "is-f"} ${o ? "" : "is-away"}`, o: o ? 1 : 0, g: back ? 0.04 : 0.1, z: 1, ...step });
        });
        [[queue, E.left], [pile, E.right]].forEach(([wait, x], i) => { if (wait.length > 5) text(`more${i}`, x, mid + (small ? 56 : 66), `+ ${wait.length - 5}`, { a: "middle", f: 12 }); });
        // The plan of the GPUs.
        range(P, (g) => {
          const y = C.y + g * C.dy, box = (t, i, back) => { const s = strip(`p${g}-${back}-${i}`, [t, t + 1], c, [X(t) + 0.8, y, wideOf - 1.6, C.h], { tone: back ? mix(HUE[g], 58) : HUE[g] }); if (s) { L.push(s); if (wideOf >= 15 && c.t1 >= t + 1 - 1e-9) text(`q${g}-${back}-${i}`, X(t + 0.5), y + C.h / 2 + 1, String(i + 1), { a: "middle", f: small ? 11 : 12.5, c: back ? "is-strong" : onHue(g), ...(c.live && c.t0 < t + 1 ? { delay: (t + 0.6 - c.t0) * c.rate } : {}) }); } };
          text(`r${g}`, C.x - 10, y + C.h / 2 + 1, `GPU ${g}`, { a: "end", c: name(g), f: small ? 12 : 13 });
          range(M, (i) => { box(g + i, i, 0); box(half + P - 1 - g + i, i, 1); });
          [[0, g], [g + M, half + P - 1 - g], [end - g, end]].forEach(([a, b], i) => { if (b > a && c.t1 > a) { const ab = [a, b]; L.push({ k: `w${g}-${i}`, t: "line", x: X(a) + 4, y: y + C.h / 2, x2: X(a) + 4 + (X(b) - X(a) - 8) * done(ab, c.t1), y2: y + C.h / 2, c: "is-bad is-dash", w: 2, g: 0, ...glide(ab, c), ...(c.live && c.t0 <= a ? { start: [X(a) + 4, y + C.h / 2] } : {}) }); } });
        });
        const foot = C.y + 3 * C.dy + C.h;
        L.push({ k: "half", t: "line", x: X(half), y: C.y - 6, x2: X(half), y2: foot + 6, c: "is-strong is-dash", w: 1.4 });
        text("fw", X(half / 2), foot + 14, "forward", { a: "middle", f: 12 }); text("bk", X(half + half / 2), foot + 14, "back", { a: "middle", f: 12 });
        L.push(hand(c, X, C.y - 6, foot + 6, String)[0]);
        const busy = percent(M / half), sent = (VECTORS / M) * (clamp(Math.floor(c.t1 + 1e-9) - 1, 0, M) + clamp(Math.floor(c.t1 + 1e-9) - half - 2, 0, M));
        list = [["step", `${Math.round(f.t)} of ${end}`], ["a GPU works", `${busy} of the time`], [small ? "sent so far" : "sent by GPU 1 so far", sent ? about(sent) : "0"]];
      }
      /* --- the two comparisons, which stay in all views */
      const NAMES = [["data", "data"], ["tensors", "tensors"], ["layers", "layers"]], gap = small ? 21 : 22;
      [["weights on each GPU", STORE], ["sent by each GPU, forward and back", SENT]].forEach(([title, of], b) => {
        const [x, y] = A.bars[b], most = of.data;
        text(`bt${b}`, x, y, title, { c: "is-strong" });
        NAMES.forEach(([v, s], i) => { const Y = y + 21 + i * gap, me = v === view, w = Math.max(2, (A.room * of[v]) / most); text(`bn${b}-${i}`, x, Y, s, { c: me ? "is-strong" : "" }); block(`bb${b}-${i}`, [x + A.name, Y - 8, w, 15], mix("var(--fg-mute)", me ? 100 : 34), { r: 3 }); text(`bv${b}-${i}`, x + A.name + w + 8, Y, about(of[v]), { c: me ? "is-strong" : "" }); });
      });
      board.draw(L, instant);
      last = f;
      show(list); ui.setCaption(say(f));
    }
    function say(f) {
      const half = M + P - 1;
      if (view === "data") return ["Each GPU has a copy of the whole network, along with a quarter of the 64 vectors. Its memory must therefore hold all eight matrices.",
        "Since no layer is missing on any GPU, the vectors can go all the way forward without a single message.",
        "On the way back, every GPU finds a gradient for each of the eight matrices, which only takes its own 16 vectors into account.",
        `The gradients still have to be added up. As they're as large as the matrices themselves, this all-reduce makes each GPU send ${about(SENT.data)}.`,
        "All GPUs now have the same gradients and change their weights in the same way, which keeps the four copies equal."][f.i];
      if (view === "tensors") return ["The odd layers are cut into rows, the even ones into columns. Each GPU has a quarter of every matrix, but the whole vector for the first layer.",
        "With a quarter of the rows, a GPU can calculate a quarter of the next vector.",
        "Its columns of the second matrix need exactly this quarter. Between the two layers, there is therefore nothing to send.",
        "The columns of a single GPU only give a part of each sum, so that there are now four vectors with partial sums.",
        `An all-reduce adds them up. Its message has one vector for each of the 64 examples, ${about(VECTORS)} in total, compared to ${about(MATRIX)} for a matrix.`,
        "The other layers follow in the same way, with an all-reduce after every second one.",
        "On the way back, the columns come first. They need the whole gradient, and each GPU gets the quarter that belongs to its rows.",
        "The rows now give the partial sums. These have to be added up before the gradient can enter the pair of layers on the left.",
        "Until the first layer is reached, each pair of layers needs one more all-reduce.",
        `As nobody needs the gradient of the input, three all-reduces are enough on the way back. In both directions together, a GPU sends ${about(SENT.tensors)}.`][f.say];
      return f.t <= 0 ? `Each GPU has two of the layers. ${M === 1 ? "All 64 vectors pass through the GPUs together, as a single batch." : `The 64 vectors are divided into ${word(M)} small batches, which pass through the GPUs one after the other.`}`
        : f.end || f.t >= T() ? `In each direction, a GPU works in ${M === 1 ? "only one" : word(M)} of the ${nb(`${M} + 3`)} steps. ${M < 8 ? "With more small batches, the gaps would matter less." : "The gaps at both ends hardly matter any more."}`
        : M === 1 ? "Since the next layer needs the result of the one before, only one GPU can work at any time."
        : f.t < P ? "A GPU can only begin when the first small batch arrives, and until then it has to wait."
        : f.t <= M ? "Now all four GPUs work at the same time, each on a different small batch."
        : f.t <= half ? "When the last small batch has left GPU 0, this GPU has to wait again, although the others are still working."
        : "The gradients pass through the layers in the opposite order. This brings the same gaps, now with GPU 0 at the end.";
    }
    const Tl = tools(ui);
    slider = Tl.slider("Small batches", { min: 0, max: 5, value: 2, format: (v) => String(2 ** v) }, (v) => { M = 2 ** v; if (view === "layers") change(player, scenes()); });
    slider.el.hidden = true;
    player = film(fig, scenes(), 1000, draw, say);
    player.playWhenVisible();
  });
})();
