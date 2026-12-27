/* Figures for chapter 41: how a GPU works. These chapters are only in English, and their code is only C++.
   The same things look the same in all figures of Part VI. A lane (a thread) is a small square: it's bright while it takes
   part in the instruction, and a dark square with a thin edge while it's switched off. A warp is a group of lanes with a
   common frame, and a block has one colour in all of its warps. An SM is a dark box with a frame, its shared memory is green,
   and the memory of the GPU is a long blue band. Counters that many threads use are orange. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, reduced } = V;
  const { Board, Points, Lines, tools, facts, chart, curve, film, swap, replay, story, plural, comma, fixed, num, nb, range, rng, ramp, onView } = V.kit;

  const narrow = (fig) => fig.clientWidth < 560;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const speed = (player) => (player ? player.speeds[player.speedIdx] : 1);      // of the button at the end of the player
  const GALAXY = new URL("galaxy-worker.js?v=182d845be7", document.currentScript.src);    // the worker of pair-forces

  /* ------------------------------------------------------------ warp-switch */
  /* A model of one of the four parts of an SM. A warp calculates for 8 cycles, then it waits for a load, and so on. In each
     cycle, one warp can start an instruction, and the next one is the first warp in the round that's ready. */
  const WORK = 8, LOADS = [[32, "L1"], [64, ""], [188, "L2"], [300, "memory"]];
  function takeTurns(n, load, end) {
    const ready = Array(n).fill(0), list = [];
    for (let t = 0, last = n - 1; t < end; ) {
      const w = range(n, (i) => (last + 1 + i) % n).find((i) => ready[i] <= t);
      if (w == null) { t = Math.min(...ready); continue; }
      list.push({ w, ready: ready[w], from: t, to: t + WORK, back: t + WORK + load });
      ready[w] = t + WORK + load;
      t += WORK;
      last = w;
    }
    return list;
  }
  const enough = (load) => Math.ceil((WORK + load) / WORK), busyShare = (n, load) => Math.min(1, (n * WORK) / (WORK + load));

  register("warp-switch", (fig) => {
    const PLACES = 16, OURS = 8, CHUNKS = 6;
    let view = "run", n = 1, load = 64, own = false, player = null, warps = null, loads = null;
    const ui = frame(fig, { title: "Warps that take turns", tabs: [["run", "One run"], ["all", "All numbers of warps"]], tab: view, onTab: (v) => { view = v; mine(); } });
    const small = narrow(fig), W = small ? 430 : 860, LEFT = small ? 26 : 78, RIGHT = small ? 80 : 116, ROW = 16, TOP = 48, w = W - LEFT - RIGHT;
    const board = new Board(ui, W, 392), show = facts(ui.stage), UNITS = TOP + PLACES * ROW + 32, y = (i) => TOP + (i + 0.5) * ROW;
    const long = (l) => (WORK + l) * Math.round(600 / (WORK + l));      // whole rounds, so that the share is exact
    const colour = (i) => i / (PLACES - 1);

    // The first `now` cycles. Everything that has happened since `before` grows in the order in which it happens.
    function run(f, now, before, still) {
      const T = long(f.load), X = (c) => LEFT + (w * c) / T, pace = 0.7 / speed(player), after = (c) => Math.max(0, (c - before) / (now - before)) * pace, L = [];
      const grow = (a, b) => (still ? {} : { delay: after(a), time: Math.max(0.02, after(b) - after(a)), ease: "lin" });
      for (let i = 0; i < PLACES; i++) {
        L.push({ k: `track${i}`, t: "area", x: LEFT, y: y(i) - ROW / 2 + 1, w, h: ROW - 2, r: 3, c: "is-soft", o: i < f.n ? 1 : i < OURS ? 0.5 : 0.25 });
        L.push({ k: `name${i}`, t: "text", x: LEFT - 8, y: y(i), s: small ? String(i) : `warp ${i}`, a: "end", f: 11, c: i < f.n ? "is-strong" : "", o: i < f.n ? 1 : 0.4 });
      }
      L.push({ k: "units", t: "area", x: LEFT, y: UNITS - 14, w, h: 28, r: 5 });
      if (!small) L.push({ k: "units-t", t: "text", x: LEFT - 8, y: UNITS - 7, s: "arithmetic", a: "end", f: 11, c: "is-strong" }, { k: "units-u", t: "text", x: LEFT - 8, y: UNITS + 7, s: "units", a: "end", f: 11, c: "is-strong" });
      const list = takeTurns(f.n, f.load, T).filter((q) => q.ready < now), count = Array(f.n).fill(0), fall = [];
      let busy = 0;
      for (const q of list) {
        const id = `${q.w}-${count[q.w]++}`, r = Math.min(q.from, now), b = Math.min(q.to, now), c = Math.min(q.back, now), row = y(q.w);
        if (r > q.ready) L.push({ k: `r${id}`, t: "cell", x: (X(q.ready) + X(r)) / 2, y: row, w: X(r) - X(q.ready), h: 5, r: 2, c: "is-c7 is-f bd-flat", g: 0, o: 0.75, start: [X(q.ready), row, 0, 5], ...grow(q.ready, r) });
        if (q.from >= now) continue;
        busy += b - q.from;
        if (q.to < now) L.push({ k: `l${id}`, t: "line", x: X(q.to), y: row, x2: X(c), y2: row, v: colour(q.w), o: 0.36, g: 0, start: [X(q.to), row], ...grow(q.to, c) });
        L.push({ k: `b${id}`, t: "cell", x: (X(q.from) + X(b)) / 2, y: row, w: X(b) - X(q.from), h: ROW - 3, r: 2.5, v: colour(q.w), g: 0.12, start: [X(q.from), row, 0, ROW - 3], ...grow(q.from, b) });
        if (q.to <= now) fall.push({ k: `u${id}`, t: "cell", x: (X(q.from) + X(q.to)) / 2, y: UNITS, w: X(q.to) - X(q.from) - 0.6, h: 22, r: 2, v: colour(q.w), g: 0.1, start: [(X(q.from) + X(q.to)) / 2, row, X(q.to) - X(q.from), ROW - 3], ...(still ? {} : { delay: after(q.to), time: 0.32 / speed(player), ease: "in" }) });
      }
      L.push(...fall);      // they fall in front of the rows
      for (let c = 0; c <= T; c += small ? 200 : 100) L.push({ k: `t${c}`, t: "text", x: X(c), y: UNITS + 27, s: String(c), c: "is-tick" });
      if (!small) L.push({ k: "cycles", t: "text", x: LEFT - 8, y: UNITS + 27, s: "cycles", a: "end", f: 11 });
      L.push({ k: "now", t: "line", x: X(now), y: TOP - 5, x2: X(now), y2: UNITS + 17, c: "is-cur is-bold", g: 0.2, ...(still ? {} : now ? { time: pace, ease: "lin" } : { time: 0.4, ease: "io" }) });
      const share = now ? busy / now : 0;
      L.push({ k: "share", t: "text", x: LEFT + w + 14, y: UNITS - 4, s: fixed(share, 2), a: "start", f: 19, c: "is-num" }, { k: "share-t", t: "text", x: LEFT + w + 14, y: UNITS + 12, s: small ? "busy" : "of the cycles", a: "start", f: 11 });
      return [L, busy, now];
    }
    // What the three kinds of pieces mean, and how many places a GPU has.
    function frameOf(f) {
      const L = [], at = small ? [LEFT, LEFT + 92, LEFT + 219] : [LEFT, LEFT + 108, LEFT + 246], P = LEFT + w + 12;
      L.push({ k: "k0", t: "cell", x: at[0] + 7, y: 20, w: 14, h: ROW - 3, r: 2.5, v: colour(f.n - 1), g: 0 }, { k: "k0t", t: "text", x: at[0] + 20, y: 20, s: "arithmetic", a: "start", f: 11.5 });
      L.push({ k: "k1", t: "line", x: at[1], y: 20, x2: at[1] + 20, y2: 20, v: colour(f.n - 1), o: 0.6, g: 0 }, { k: "k1t", t: "text", x: at[1] + 27, y: 20, s: "waits for a load", a: "start", f: 11.5 });
      L.push({ k: "k2", t: "cell", x: at[2] + 10, y: 20, w: 20, h: 5, r: 2, c: "is-c7 is-f bd-flat", g: 0, o: 0.75 }, { k: "k2t", t: "text", x: at[2] + 27, y: 20, s: small ? "waits for its turn" : "is ready, but another warp has its turn", a: "start", f: 11.5 });
      for (const [k, to, x, mid, one, two] of [["h", PLACES, P, (y(OURS) + y(PLACES - 1)) / 2, "16 places", "in a B300"], ["our", OURS, P + 6, (y(0) + y(OURS - 1)) / 2, "8 places", "in our GPU"]])
        L.push({ k: `${k}-l`, t: "line", x, y: y(0) - 6, x2: x, y2: y(to - 1) + 6 }, { k: `${k}-a`, t: "text", x: P + 14, y: mid - 7, s: one, a: "start", f: small ? 10.5 : 11.5 }, { k: `${k}-b`, t: "text", x: P + 14, y: mid + 8, s: two, a: "start", f: small ? 10.5 : 11.5 });
      return L;
    }
    function words({ n: k, load: l }) {
      const need = enough(l), share = busyShare(k, l), pc = nb(`${Math.round(100 * share)} %`), all = k === 1 ? "One warp" : `${k} warps`;
      if (share === 1) return k === need ? `${all} are **just enough**. When the last one has done its calculation, the value for the first one has arrived.` : "There's always a warp that is ready, and more of them **don't help**. They only wait longer for their turn.";
      if (l === 300) return `It would take ${need} warps to fill the wait for the memory, and our GPU only has 8 places here. This is fine: such a program is **limited by the memory** anyway.`;
      if (k === 1) return `A warp calculates for 8 cycles before it waits ${l} cycles for a load. The arithmetic units are only busy in **${pc}** of the cycles.`;
      return `${all} keep the units busy in **${pc}** of the cycles. It would take ${need} warps to fill all of the gaps${need > PLACES ? ", and even a B300 only has 16 places" : ""}.`;
    }
    const WORDS = {
      1: "A warp calculates for 8 cycles before it waits 64 cycles for a load. In the meantime, **nobody uses** the arithmetic units.",
      2: "While the first warp waits, a second one calculates. The units are now busy **twice as often**.",
      4: "Four warps use the units one after the other. There's still a gap until the first value arrives.",
      8: "Eight warps fill **almost the whole gap**. With just one more, the units would always be busy.",
    };
    const say = (f) => (f.own ? words(f) : WORDS[f.n]);
    function draw(f, instant) {
      const T = long(f.load), now = (T * f.t) / CHUNKS, [L, busy] = run(f, now, (T * Math.max(0, f.t - 1)) / CHUNKS, instant || f.still);
      board.draw([...frameOf(f), ...L], instant);
      ui.setCaption(say(f));
      show([["cycles", comma(now)], ["busy", comma(busy)]]);
      if (warps) { warps.set(f.n); loads.set(f.load); }
      [n, load] = [f.n, f.load];
    }
    const turns = (k, l, more) => range(CHUNKS + 1, (t) => ({ n: k, load: l, t, hold: t === CHUNKS ? 2.6 : 1, ...more })), FILM = [1, 2, 4, 8].flatMap((k) => turns(k, 64));
    player = film(fig, FILM, 700, draw, say);

    /* The second view: the share of the busy cycles for every number of warps. */
    const names = ["32 cycles (L1)", "64 cycles", "188 cycles (L2)", "300 cycles (memory)"];
    function drawAll(instant) {
      const box = small ? { x: 34, y: 50, w: 300, h: 270 } : { x: 70, y: 50, w: 600, h: 270 }, A = chart({ ...box, xs: [1, 16], ys: [0, 1], xt: small ? [1, 4, 8, 12, 16] : range(16, (i) => i + 1), yt: [0, 0.25, 0.5, 0.75, 1], yf: (v) => fixed(v, v * 4 % 2 ? 2 : v % 1 ? 1 : 0), xname: "warps" }), L = [...A.shapes, { k: "yn", t: "text", x: box.x - 8, y: box.y - 24, s: "share of the cycles in which the units are busy", a: "start", f: 11.5 }];
      L.push({ k: "ours", t: "line", x: A.X(OURS), y: box.y, x2: A.X(OURS), y2: box.y + box.h, c: "is-dash", o: 0.7 }, { k: "ours-t", t: "text", x: A.X(OURS) + 8, y: box.y + box.h - 14, s: "places in our GPU", a: "start", f: 11.5 });
      const front = LOADS.findIndex(([l]) => l === load);
      for (const i of [...range(LOADS.length).filter((j) => j !== front), front]) {      // the chosen curve lies above the others
        const l = LOADS[i][0], cur = i === front, top = busyShare(16, l), knee = (WORK + l) / WORK, pts = knee < 16 ? [[1, busyShare(1, l)], [knee, 1], [16, 1]] : [[1, busyShare(1, l)], [16, top]];
        L.push(...curve(`c${l}`, pts.map(([a, b]) => [A.X(a), A.Y(b)]), cur ? "is-cur is-wide" : "", { g: cur ? 0.25 : 0, w: cur ? 3.6 : 2 }));
        L.push({ k: `c${l}-t`, t: "text", x: A.X(16) + 12, y: A.Y(top) + (i === 0 ? -8 : i === 1 ? 9 : 0), s: small ? names[i].replace(" cycles", "") : names[i], a: "start", f: small ? 11 : 12, c: cur ? "is-cur" : "" });
      }
      L.push({ k: "me", t: "dot", x: A.X(n), y: A.Y(busyShare(n, load)), r: 9, c: "is-cur is-f is-grab", g: 0.5, z: 1, say: `${n} warps` }, { k: "me-t", t: "text", x: A.X(n) + (n > 13 ? -14 : 14), y: A.Y(busyShare(n, load)) + 20, s: fixed(busyShare(n, load), 2), a: n > 13 ? "end" : "start", f: 15, c: "is-num" });
      board.draw(L, instant);
      ui.setCaption(words({ n, load }));
      show([["warps", n], ["time of a load", `${load} cycles`], ["share", fixed(busyShare(n, load), 2)]]);
    }
    board.drag((k, x, yy, phase) => { const box = small ? [34, 300] : [70, 600], v = clamp(Math.round(1 + (15 * (x - box[0])) / box[1]), 1, 16); if (phase !== "end" && v !== n) { n = v; own = true; warps.set(n); drawAll(); } });

    const T = tools(ui);
    warps = T.slider("Warps", { min: 1, max: PLACES, value: n }, (v) => { n = v; mine(); });
    loads = T.toggle("A load takes", [[32, "32 cycles (L1)"], [64, "64"], [188, "188 (L2)"], [300, "300 (memory)"]], load, (l) => { load = l; mine(); });
    // The run of the reader is there at once. The button of the player shows it again from the beginning.
    function mine() {
      own = true;
      player.touched = true;
      if (view === "all") { player.pause(); player.bar.hidden = true; drawAll(); return; }
      player.bar.hidden = false;
      swap(player, turns(n, load, { own }).map((f, i) => ({ ...f, still: i === CHUNKS })));
    }
    if (reduced.matches) player.go(FILM.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ gpu-launch */
  // What the host puts into the stream. Copies move one of the arrays a, b and c, which have a colour each.
  const ORDERS = [["copy a", "is-c5"], ["copy b", "is-c6"], ["add", "is-c7"], ["copy c", "is-c2"]];
  register("gpu-launch", (fig) => {
    let n = 10, size = 4, sync = true, player = null;
    const ui = frame(fig, { title: "The host, the stream and the GPU" });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 566 : 392, board = new Board(ui, W, H);
    /* The places. On a phone, the GPU stands below the host. Each step of the film is one unit of time on the two lines
       at the bottom: the host needs one for each order, and the GPU needs two or three. */
    const P = small
      ? { host: [6, 4, 418, 236], gpu: [6, 332, 418, 160], code: [20, 43, 18], out: [20, 156], rows: [180, 202, 224], card: (i) => [170 - 57 * i, 285], tube: [14, 267, 190, 36], tubeName: [109, 255], now: [388, 353], pipe: [264, 240, 128, 92], pipeName: [254, 320, "end"], gpuRows: [382, 406, 474], threads: 440, line: [54, 514, 538, 366], left: 32, wide: 376 }
      : { host: [8, 4, 322, 292], gpu: [530, 4, 322, 292], code: [22, 44, 19.5], out: [22, 172], rows: [212, 240, 268], card: (i) => [488 - 57 * i, 64], tube: [338, 46, 184, 36], tubeName: [430, 34], now: [582, 64], pipe: [330, 222, 200, 36], pipeName: [430, 210, "middle"], gpuRows: [112, 140, 258], threads: 192, line: [66, 326, 354, 780], left: 30, wide: 284 };
    // Where the values are on their way: two rows on a wide screen, and rows of five on a phone.
    const cols = () => Math.ceil(n / 2), door = (i) => (small ? [280 + 24 * (i % 5), 254 + 21 * Math.floor(i / 5)] : [338 + (184 * (Math.floor(i / 2) + 0.5)) / cols(), 231.5 + 17 * (i % 2)]);
    const LAST = 13, GPU = [[2, 5], [5, 7], [7, 10], [10, 12]], BLOCK = ["is-c0", "is-c1", "is-c3", "is-c5"];
    const a = (i) => i + 1, b = (i) => 5 * (i + 1), c = (i) => 6 * (i + 1);      // at most two digits for 16 elements
    const code = () => [`gpu_a = make_device_buffer(…, a);`, `gpu_b = make_device_buffer(…, b);`, `launch(stream, distribute<${size}>(${n}), add, …);`, `copy_bytes(stream, gpu_c, c);`, "stream.sync();", `println("{} {}", c[0], c[${n - 1}]);`];

    function draw(f, instant) {
      const { t } = f, L = [], blocks = Math.ceil(n / size), threads = blocks * size, pitch = Math.min(26, P.wide / threads), w = pitch - (pitch > 20 ? 3 : 2), font = w > 20 ? 11.5 : 10.5, CH = small ? 19 : 23, inPipe = small ? { w: Math.min(w, 22) } : { w: Math.min(w, 184 / cols() - 3), h: 15, r: 4 };
      const X = (i, on) => (on ? P.gpu[0] : P.host[0]) + P.left + (i + 0.5) * pitch, late = (i) => (instant ? {} : { delay: 0.045 * i, time: 0.42, ease: "io" });
      const line = sync ? (t < 4 ? t : t < 12 ? 4 : 5) : t < 4 ? t : 5, printed = sync ? t >= 13 : t >= 5, right = sync;
      const area = (k, [x, y, aw, ah], cls, more) => L.push({ k, t: "area", x, y, w: aw, h: ah, r: 12, c: cls, ...more });

      // The host with its program, and the GPU.
      area("host", P.host, "is-c7"); area("gpu", P.gpu, "is-c5");
      L.push({ k: "host-t", t: "text", x: P.host[0] + 14, y: P.host[1] + 17, s: "host", a: "start", f: 13, c: "is-strong" }, { k: "gpu-t", t: "text", x: P.gpu[0] + 14, y: P.gpu[1] + 17, s: "GPU", a: "start", f: 13, c: "is-strong" });
      const [cx, cy, ch] = P.code, at = cy + ch * line;
      if (!(t >= LAST || (!sync && t > 5))) L.push({ k: "line", t: "area", x: P.host[0] + 6, y: at - ch / 2 + 0.5, w: P.host[2] - 12, h: ch - 1, r: 5, c: "is-cur is-soft", o: 1 }, { k: "mark", t: "cell", x: P.host[0] + 7.5, y: at, w: 3, h: ch - 4, r: 1.5, c: "is-cur is-f", g: 0.3 });
      code().forEach((s, i) => L.push({ k: `code${i}`, t: "text", x: cx, y: cy + ch * i, s, a: "start", f: small ? 11.5 : 11, c: `is-code ${i === line ? "is-strong" : ""}`, o: i === 4 && !sync ? 0.35 : 1 }));
      if (!sync) L.push({ k: "off", t: "line", x: cx - 3, y: cy + ch * 4, x2: cx + 98, y2: cy + ch * 4, c: "is-bad" });
      L.push({ k: "out-n", t: "text", x: P.out[0], y: P.out[1], s: "output", a: "start", f: 11 });
      if (printed) L.push({ k: "out", t: "text", x: P.out[0] + 50, y: P.out[1], s: right ? `${c(0)} ${c(n - 1)}` : "0 0", a: "start", f: 14, c: `is-num ${right ? "is-ok" : "is-bad"}` });

      // The stream, and the orders in it.
      area("tube", P.tube, "", { r: 17 });
      L.push({ k: "tube-t", t: "text", x: P.tubeName[0], y: P.tubeName[1], s: "stream", f: 12, c: "is-strong" });
      const done = GPU.filter(([, end]) => t >= end).length;
      ORDERS.forEach(([name, cls], j) => {
        if (t <= j || t >= GPU[j][1]) return;
        const busy = t >= GPU[j][0], [x, y] = busy ? P.now : P.card(j - Math.max(done, t >= GPU[done][0] ? done + 1 : done)), from = [P.host[0] + (small ? 150 : 200), cy + ch * j];
        L.push({ k: `card${j}`, t: "cell", x, y, w: 53, h: 24, r: 7, s: name, f: 11.5, c: `${cls} is-f`, g: busy ? 0.3 : 0.08, z: 0.6, start: from, time: 0.5, ease: "io" });
      });

      // The way between the two memories, and the values. They squeeze through it one after the other.
      const [px, py, pw, ph] = P.pipe;
      area("pipe", P.pipe, "is-soft", { r: 0 });
      for (const side of [0, 1]) L.push(small ? { k: `wall${side}`, t: "line", x: px + side * pw, y: py, x2: px + side * pw, y2: py + ph } : { k: `wall${side}`, t: "line", x: px, y: py + side * ph, x2: px + pw, y2: py + side * ph });
      L.push({ k: "pipe-t", t: "text", x: P.pipeName[0], y: P.pipeName[1], s: "PCI Express", a: P.pipeName[2], f: 11.5 });
      const cell = (k, x, y, s, cls, more) => L.push({ k, t: "cell", x, y, w, h: CH, r: 5, s: String(s), f: font, c: cls, g: 0, z: 0.2, ...more });
      ["a", "b", "c"].forEach((v, r) => {
        L.push({ k: `n${v}`, t: "text", x: P.host[0] + 18, y: P.rows[r], s: v, f: 13, c: "is-code" }, { k: `g${v}`, t: "text", x: P.gpu[0] + 18, y: P.gpuRows[r], s: v, f: 13, c: "is-code" });
        for (let i = 0; i < n; i++) {
          L.push({ k: `s${v}${i}`, t: "cell", x: X(i, true), y: P.gpuRows[r], w, h: CH, r: 5, c: "is-slot" });
          if (r === 2) cell(`hc${i}`, X(i), P.rows[2], 0, "is-slot"); else cell(`h${v}${i}`, X(i), P.rows[r], (r ? b : a)(i), ORDERS[r][1]);
        }
      });
      const start = [2, 5], fly = (v, r, i) => {      // the copies of a and b on their way
        if (t < start[r] + 1 - r) return;
        const there = t > 4 + r, [x, y] = there ? [X(i, true), P.gpuRows[r]] : door(i);
        cell(`f${v}${i}`, x, y, (r ? b : a)(i), `${ORDERS[r][1]} is-f`, { start: [X(i), P.rows[r]], ...late(n - 1 - i), g: there ? 0 : 0.1, z: 0.5, ...(there ? {} : inPipe) });
      };
      for (let i = 0; i < n; i++) { fly("a", 0, i); fly("b", 1, i); }

      // The threads. A block has one colour, and the threads behind the last element do nothing.
      for (let q = 0; q < blocks; q++) {
        const run = t >= 7 && t < 10;
        area(`b${q}`, [X(q * size, true) - pitch / 2 + 1, P.threads - 15, size * pitch - 2, small ? 30 : 44], BLOCK[q], { r: 7, o: run ? 1 : 0.45 });
        if (!small) L.push({ k: `b${q}t`, t: "text", x: X(q * size + (size - 1) / 2, true), y: P.threads + 20, s: `block ${q}`, f: 10.5, c: BLOCK[q], o: run ? 1 : 0.6 });
        for (let i = q * size; i < (q + 1) * size; i++) L.push({ k: `t${i}`, t: "dot", x: X(i, true), y: P.threads, r: Math.min(8, pitch / 2 - 2.4), c: `${BLOCK[q]} ${run && i < n ? "is-f" : ""} ${i < n ? "" : "is-ghost"}`, g: run && i < n ? 0.25 : 0, o: i < n ? (run ? 1 : 0.6) : 0.7, z: 0.4 });
      }
      for (let i = 0; i < n; i++) {
        if (t === 8) for (const [v, r] of [["a", 0], ["b", 1]]) cell(`k${v}${i}`, X(i, true), P.threads, "", `${ORDERS[r][1]} is-f`, { w: 8, h: 8, r: 4, start: [X(i, true), P.gpuRows[r], w, CH], time: 0.5, ease: "in", delay: instant ? 0 : 0.1 * r, z: 0.8 });
        if (t >= 9) cell(`c${i}`, X(i, true), P.gpuRows[2], c(i), `is-c2 is-f`, { start: [X(i, true), P.threads, 8, 8], time: 0.5, ease: "out", g: t === 9 ? 0.15 : 0, z: 0.5 });
        if (t >= 10) { const there = t > 10, [x, y] = there ? [X(i), P.rows[2]] : door(i); cell(`r${i}`, x, y, c(i), "is-c2 is-f", { start: [X(i, true), P.gpuRows[2]], ...late(i), g: there ? 0 : 0.1, z: 0.6, ...(there ? {} : inPipe) }); }
      }

      // The two lines of time.
      const [lx, y0, y1, lw] = P.line, U = lw / 14, TT = (u) => lx + U * u, bar = (k, y, from, to, s, cls, more) => { if (t < from) return; const z = Math.min(t + (t >= LAST ? 1 : 0), to), x2 = TT(Math.max(z, from)); L.push({ k, t: "cell", x: (TT(from) + x2) / 2, y, w: Math.max(0, x2 - TT(from) - 2), h: 19, r: 4, s: x2 - TT(from) > 7 * s.length ? s : "", f: 11, c: cls, g: 0, z: 0.1, start: [TT(from), y, 0, 19], time: 0.7, ease: "lin", ...more }); };
      L.push({ k: "lh", t: "area", x: lx, y: y0 - 11, w: lw, h: 22, r: 5, c: "is-soft" }, { k: "lg", t: "area", x: lx, y: y1 - 11, w: lw, h: 22, r: 5, c: "is-soft" });
      L.push({ k: "lh-t", t: "text", x: lx - 10, y: y0, s: "host", a: "end", f: 12, c: "is-strong" }, { k: "lg-t", t: "text", x: lx - 10, y: y1, s: "GPU", a: "end", f: 12, c: "is-strong" }, { k: "time", t: "text", x: lx + lw, y: y1 + 22, s: "time", a: "end", f: 11 });
      ORDERS.forEach(([, cls], j) => bar(`h${j}`, y0, j, j + 1, "", cls + " is-f"));
      if (sync) { bar("wait", y0, 4, 12, "waits at sync", "is-slot"); bar("print", y0, 12, 14, "print", "is-ok"); } else bar("print", y0, 4, 5, "print", "is-bad");
      ORDERS.forEach(([name, cls], j) => bar(`g${j}`, y1, GPU[j][0], GPU[j][1], name, cls + " is-f"));
      board.draw(L, instant);
      ui.setCaption(words({ t }));
    }
    function words({ t }) {
      const blocks = Math.ceil(n / size), threads = blocks * size, free = threads - n;
      if (t === 0) return "The host runs through its program, line by line. The vector `c` still contains nothing but zeros.";
      if (t <= 3) return "These calls merely put an operation **into the stream**. The host doesn't wait for any of them, and goes on with its next line.";
      if (!sync && t >= 5 && t < 7) return "Without `sync`, the host prints `c` immediately. The GPU hasn't even added the values yet, and **we see zeros**.";
      if (t < 5) return sync ? "The host has reached `sync` and **waits**, since the GPU is still busy with the first copy." : "The next line prints `c`, although the GPU is still busy with the first copy.";
      if (t < 7) return "The GPU takes one operation after the other. All of the values must pass through the **narrow connection** between the two memories.";
      if (t < 10) return `The kernel runs with ${plural(threads, "thread")} in ${plural(blocks, "block")}, and all values are added **at the same time**.${free ? ` The last ${free === 1 ? "thread has" : `${free} threads have`} no element and ${free === 1 ? "does" : "do"} nothing.` : ""}`;
      if (t < 12) return "The last operation copies the result back to the host.";
      return sync ? "The stream is empty. Only now does the host go on and print `c`, and the result is **right**." : "By now, the right values are in `c`, but the host has **already printed** the zeros.";
    }
    const FILM = range(LAST + 1, (t) => ({ t, hold: [1.5, 1, 1, 1, 2.6, 1.2, 1.4, 1.4, 1.3, 2.2, 1.2, 1.4, 1.4, 1][t] }));
    player = film(fig, FILM, 950, draw, words);
    const T = tools(ui);
    T.toggle("", [["yes", "With sync"], ["no", "Without sync"]], "yes", (v) => { sync = v === "yes"; replay(player, FILM); });
    T.slider("Elements", { min: 1, max: 16, value: n }, (v) => { n = v; swap(player, FILM, 9); });
    T.toggle("Threads in a block", [[4, "4"], [8, "8"]], size, (v) => { size = v; swap(player, FILM, 9); });
    if (reduced.matches) player.go(LAST, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ gpu-levels */
  /* The GPU of this course in four levels: 30 SMs, 4 blocks in each of them, 8 warps in a block, and 32 lanes in a warp. All of
     its 30,720 threads are points of one cloud, and to go into an SM is a move of the camera: all places are multiplied by the
     same number, so the points and the shapes keep together. A second cloud has the threads of the blocks that are just coming. */
  register("gpu-levels", (fig) => {
    const SMS = 30, SLOTS = 4, WARPS = 8, LANES = 32, BLOCKS = 1024, N = SMS * SLOTS * WARPS * LANES, HUES = [5, 2, 1, 6, 7], ZOOM = 1.15, AVERAGE = 14, MOST = 24;
    const ui = frame(fig, { title: "From 30,720 threads down to one warp" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 524 : 410;
    const board = new Board(ui, W, H), show = facts(ui.stage), hue = (b) => (b + Math.floor(b / SMS)) % HUES.length, look = (b) => `is-c${HUES[hue(b)]}`;

    /* The places on the chip. An SM has two rows of blocks, then its four parts, and then the L1 cache with the shared memory. */
    const SW = small ? 78 : 112, SH = small ? 61 : 56, NAME = 2.7, WP = small ? 1.9 : 1.75, BW = (SW - 5.6) / 2, LP = BW / LANES;
    const smAt = (i) => {
      const cols = small ? 5 : 6, x = i % cols, y = Math.floor(i / cols);
      return small ? [12 + x * 82, 80 + y * 64 + (y > 2 ? 23 : 0)] : [114 + x * 118 + (x > 2 ? 36 : 0), 40 + y * 63];
    };
    const blockAt = (sm, j) => { const [x, y] = smAt(sm); return [x + 2 + (j % 2) * (BW + 1.6), y + 0.6 + NAME + (j >> 1) * (8 * WP + NAME + 0.5)]; };
    const PARTS = 1.4 + 2 * (8 * WP + NAME + 0.5), PH = small ? 15.5 : 13.8, BAND = PARTS + PH + 1.2, PW = (SW - 7) / 4;
    const L2 = small ? [12, 272, 406, 20] : [468, 40, 30, 308], MEM = small ? [12, 497, 406, 23] : [114, 362, 738, 28], CHIP = small ? [6, 74, 418, 416] : [107, 32, 752, 324];
    const wx = new Float32Array(N), wy = new Float32Array(N);
    for (let sm = 0, i = 0; sm < SMS; sm++) for (let j = 0; j < SLOTS; j++) { const [x, y] = blockAt(sm, j); for (let w = 0; w < WARPS; w++) for (let l = 0; l < LANES; l++, i++) { wx[i] = x + (l + 0.5) * LP; wy[i] = y + (w + 0.5) * WP; } }

    /* Which block runs where, and when. The blocks start in the order of their numbers, but they need between 0.6 and 1.4 times
       the average time. A free place gets the next block. */
    const runs = range(SMS * SLOTS, () => []), rand = rng(7);
    { const free = range(SMS * SLOTS, (k) => [0, (k % SMS) * SLOTS + Math.floor(k / SMS)]);
      for (let b = 0; b < BLOCKS; b++) { let k = 0; for (let q = 1; q < free.length; q++) if (free[q][0] < free[k][0]) k = q; const [t, p] = free[k], to = t + AVERAGE * (0.6 + 0.8 * rand()); runs[p].push({ b, from: t, to }); free[k][0] = to; } }
    const ends = runs.flat().sort((a, b) => a.to - b.to), blockIn = (p, t) => { const q = runs[p].find((r) => r.from <= t && t < r.to); return q ? q.b : -1; };
    // One warp of each part can calculate at a time. This is a number from 0 to 7: the block (0 to 3), and the first or the second of its two warps in this part.
    const turn = (sm, part, t) => (Math.imul(sm * 4 + part + 1, 2654435761) ^ Math.imul(Math.floor(t) + 3, 40503977)) >>> 29;

    const tint = (c, share) => `color-mix(in srgb, var(--vz-c${c}) ${share}%, var(--fig))`;
    const palette = [...HUES.map((c) => tint(c, 48)), ...HUES.map((c) => `var(--vz-c${c})`)];
    const dots = new Points(board, [0, 0, W, H], { palette, size: 1.4, arc: 0 }), swarm = new Points(board, [0, 0, W, H], { palette, size: 1.5, arc: 0.35 });

    // The four cameras: what is in the middle of the stage, and how large it is.
    const LANE_Y = small ? 360 : 296;
    function camera(f) {
      if (f.level === 1) return { s: 1, x: 0, y: 0 };
      const [sx, sy] = smAt(f.sm), [bx, by] = blockAt(f.sm, f.slot || 0);
      if (f.level === 2) { const s = small ? 5.2 : 6.5; return { s, x: sx - (W - SW * s) / 2 / s, y: sy - (small ? 96 : 34) / s }; }
      if (f.level === 3) { const s = small ? 9.7 : 12.6; return { s, x: bx - (small ? 62 : 136) / s, y: by - (small ? 140 : 76) / s }; }
      const s = (small ? 25.4 : 25.8) / LP;
      return { s, x: bx - 17 / s, y: by + (f.warp + 0.5) * WP - LANE_Y / s };
    }
    const SIZE = [0, 1.4, small ? 4.6 : 7.6, small ? 8.4 : 14, 19];
    let now = null, before = null, player = null, timer = 0, over = -1;

    /* The colour and the size of all points at a moment. */
    function threads(f) {
      const c = new Uint8Array(N), size = new Float32Array(N), t = f.t;
      for (let sm = 0, i = 0; sm < SMS; sm++) {
        const on = range(4, (part) => turn(sm, part, t));
        for (let j = 0; j < SLOTS; j++) {
          const b = blockIn(sm * SLOTS + j, t), h = b < 0 ? 0 : hue(b);
          for (let w = 0; w < WARPS; w++) {
            const busy = f.level > 2 ? f.level === 4 || w === (Math.floor(t * 3) + f.step) % 8 : on[w % 4] === 2 * j + (w >> 2);
            for (let l = 0; l < LANES; l++, i++) { c[i] = h + (busy ? HUES.length : 0); size[i] = b < 0 ? 0 : 1; }
          }
        }
      }
      return { c, size };
    }
    // The places of all points for a camera. What isn't chosen leaves the stage.
    function places(f, C) {
      const x = new Float32Array(N), y = new Float32Array(N), mine = f.level > 2 ? (f.sm * SLOTS + f.slot) * WARPS * LANES : -1;
      for (let i = 0; i < N; i++) { x[i] = ((wx[i] - C.x) * C.s) / W; y[i] = ((wy[i] - C.y) * C.s) / H; }
      if (f.level === 2) { const row = smAt(f.sm)[1]; for (let sm = 0; sm < SMS; sm++) { const d = Math.sign(smAt(sm)[1] - row); if (d) for (let i = sm * 1024; i < (sm + 1) * 1024; i++) y[i] += d; } }
      if (mine >= 0) for (let i = 0; i < N; i++) {
        const k = i - mine, inside = k >= 0 && k < WARPS * LANES;
        if (!inside) { const [ox, oy] = [x[i] - 0.5, y[i] - 0.4]; x[i] += Math.sign(ox) * 1.2 * (Math.abs(ox) > 0.45); y[i] += Math.sign(oy) * 1.3; }
        else if (f.level === 4) { const w = k >> 5, l = k & 31; if (w !== f.warp) y[i] += Math.sign(w - f.warp) * 1.1; else if (small) { x[i] = (17 + 25.4 * ((l % 16) + 0.5)) / W; y[i] = (LANE_Y + 34 * (l >> 4)) / H; } }
      }
      return { x, y };
    }
    function grow(from, seconds) {      // the size of the points follows the camera
      clearInterval(timer);
      const start = performance.now(), unit = Points.prototype.scale;
      const set = (z) => { dots.scale = () => unit.call(dots) * z; dots.frame(); };
      if (!seconds) { set(1); return; }
      set(from);
      timer = setInterval(() => { const u = Math.min(1, (performance.now() - start) / (1000 * seconds)), e = u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2; set(from + (1 - from) * e); if (u >= 1) clearInterval(timer); }, 24);
    }
    function draw(f, instant) {
      const C = camera(f), still = instant || reduced.matches, zoom = now && (now.level !== f.level || now.sm !== f.sm || now.slot !== f.slot || now.warp !== f.warp), state = threads(f), P = places(f, C);
      const fresh = [];
      if (now && !still && !zoom && f.t > now.t) for (let p = 0; p < runs.length; p++) { const b = blockIn(p, f.t); if (b >= 0 && b !== blockIn(p, now.t) && fresh.length < MOST) fresh.push([p, b]); }
      if (!dots.stage) {      // without the renderer: only the points that are on the stage
        // On the last level, the lanes are cells.
        const keep = f.level === 1 ? range(N) : f.level === 4 ? [] : range(N).filter((i) => P.x[i] > -0.01 && P.x[i] < 1.01 && P.y[i] > 0 && P.y[i] < 1);
        dots.size = SIZE[f.level];
        dots.set({ x: keep.map((i) => P.x[i]), y: keep.map((i) => P.y[i]), c: keep.map((i) => state.c[i]), size: keep.map((i) => state.size[i]) });
      } else if (still || zoom || !before) {
        const old = dots.size;
        dots.size = SIZE[f.level];
        dots.set({ ...P, ...state }, { time: ZOOM / 0.65, instant: still || !zoom });
        grow(old / dots.size, still || !zoom ? 0 : ZOOM);
        if (swarm.n) swarm.set({ x: new Float32Array(swarm.n), y: new Float32Array(swarm.n), c: new Uint8Array(swarm.n), size: new Float32Array(swarm.n) }, { instant: true });
      } else {
        // The points of a finished block go out one after the other. The ones of the next block are on their way in the other cloud.
        const shown = { c: state.c, size: Float32Array.from(state.size) }, at = new Float32Array(N).fill(-1);
        for (const [p] of fresh) shown.size.fill(0, p * 256, (p + 1) * 256);
        for (let i = 0; i < N; i++) if (shown.c[i] !== before.c[i] || shown.size[i] !== before.size[i]) at[i] = ((i * 2654435761) >>> 0) / 4294967296;
        dots.set({ ...P, ...shown, at, was: before });
        board.clock(0); board.clock(1.2, 0.36);
        const M = MOST * 256, a = { x: new Float32Array(M), y: new Float32Array(M), c: new Uint8Array(M), size: new Float32Array(M) }, z = { ...a, x: new Float32Array(M), y: new Float32Array(M), delay: new Float32Array(M) }, [tx, ty] = tile(0);
        fresh.forEach(([p, b], q) => { for (let i = 0; i < 256; i++) { const k = 256 * q + i, g = 256 * p + i; a.x[k] = ((tx - C.x + ((i % 32) - 15.5) * 1.2) * C.s) / W; a.y[k] = ((ty - C.y + ((i >> 5) - 3.5) * 2) * C.s) / H; a.c[k] = hue(b) + HUES.length; a.size[k] = SIZE[f.level] / 1.4; z.x[k] = P.x[g]; z.y[k] = P.y[g]; z.delay[k] = (0.6 * q) / Math.max(1, fresh.length) + 0.4 * ((i * 0.618) % 1); } });
        swarm.set(a, { instant: true });
        if (swarm.stage) swarm.set(z, { time: 0.8 });
      }
      before = state;
      now = f;
      shapes(f, C, still, zoom);
      ui.setCaption(words(f));
      const done = ends.filter((q) => q.to <= f.t).length, next = runs.flat().filter((q) => q.from <= f.t).length;
      show(f.level === 1 ? [["running", small ? next - done : `${next - done} blocks`], ["threads", comma(256 * (next - done))], ["done", done], ["waiting", BLOCKS - next]] : f.level === 2 ? [["blocks in this SM", 4], ["warps", 32], ["threads", comma(1024)]] : f.level === 3 ? [["warps", 8], ["threads", 256]] : [["lanes", 32], ["threads", `${32 * f.warp}\u2013${32 * f.warp + 31}`]]);
    }

    // The waiting line: the places of the next blocks. On a wide screen it's a column, and on a phone a row.
    const tile = (i) => (small ? [84 + 50 * i, 58] : [52, 78 + 25 * i]), gone = (i) => [52, 326 + 21 * i], LINE = small ? 6 : 8, GONE = 4;
    function shapes(f, C, still, zoom) {
      const X = (x) => (x - C.x) * C.s, Y = (y) => (y - C.y) * C.s, z = C.s, L = [], chosen = f.level > 1, area = (k, x, y, w, h, c, more) => L.push({ k, t: "area", x: X(x), y: Y(y), w: w * z, h: h * z, c, ...more });
      const inside = (x, y, w, h) => X(x + w) > -400 && X(x) < W + 400 && Y(y + h) > -400 && Y(y) < H + 400;
      if (f.level < 3) {
        area("chip", ...CHIP, "", { r: 14, o: chosen ? 0 : 1 });
        area("l2", ...L2, "is-c5", { r: 6, o: chosen ? 0 : 1 }); area("mem", ...MEM, "is-c5", { r: 8, o: chosen ? 0 : 1 });
        for (let i = 0; i < SMS; i++) {
          const [x, y] = smAt(i), me = i === f.sm && chosen;
          if (chosen && !inside(x, y, SW, SH)) continue;
          const next = chosen && !me ? (y === smAt(f.sm)[1] ? 0.4 : 0) : 1;      // the neighbours at the left and at the right stay a little
          area(`sm${i}`, x, y, SW, SH, chosen ? "" : `is-pick ${over === i ? "is-cur" : ""}`, { r: chosen ? 14 : 4, o: next, say: `SM ${i}` });
          for (let p = 0; p < 4; p++) area(`p${i}-${p}`, x + 2 + p * (PW + 1), y + PARTS, PW, PH, "is-c7", { r: chosen ? 8 : 1.5, o: 0.8 * next });
          area(`l1-${i}`, x + 2, y + BAND, 0.3 * (SW - 4), SH - BAND - 1.2, "is-c7 bd-solid", { r: chosen ? 6 : 1, o: (chosen ? 0.28 : 0.4) * next });
          area(`sh${i}`, x + 2.6 + 0.3 * (SW - 4), y + BAND, 0.7 * (SW - 4) - 0.6, SH - BAND - 1.2, "is-c2", { r: chosen ? 6 : 1, o: 0.9 * next });
        }
      }
      const T = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, a: "start", f: 11.5, ...more });
      if (f.level === 1) {
        T("l2-t", L2[0] + L2[2] / 2, L2[1] + L2[3] / 2 - (small ? 0 : 7), small ? "L2 cache, 3 MB" : "L2", { a: "middle", c: "is-strong" }); if (!small) T("l2-u", L2[0] + L2[2] / 2, L2[1] + L2[3] / 2 + 8, "3 MB", { a: "middle", f: 10.5 });
        T("mem-t", MEM[0] + MEM[2] / 2, MEM[1] + MEM[3] / 2, "memory of the GPU, 6 GB", { a: "middle", f: 12.5, c: "is-strong" });
        const next = runs.flat().filter((q) => q.from <= f.t).length;
        T("wait-t", small ? 14 : 52, small ? 58 : 54, "waiting", { a: small ? "start" : "middle", f: 12, c: "is-strong" });
        for (let i = 0; i < LINE && next + i < BLOCKS; i++) { const [x, y] = tile(i); L.push({ k: `q${next + i}`, t: "cell", x, y, w: small ? 42 : 56, h: 19, r: 5, s: String(next + i), f: 12, c: look(next + i), g: 0.05, z: 0.3, start: tile(LINE) }); }
        T("wait-n", small ? 418 : 52, small ? 58 : tile(LINE)[1] - 4, small ? `\u2026 ${comma(BLOCKS - 1)}` : `\u2026 ${comma(BLOCKS - 1)}`, { a: small ? "end" : "middle", f: 11.5 });
        const done = ends.filter((q) => q.to <= f.t);
        if (!small) T("done-t", 52, 304, "done", { a: "middle", f: 12, c: "is-strong" });
        if (!small) done.slice(-GONE).reverse().forEach((q, i) => { const [x, y] = gone(i); L.push({ k: `d${q.b}`, t: "cell", x, y, w: 56, h: 17, r: 5, s: String(q.b), f: 11.5, c: `${look(q.b)}`, g: 0, z: 0.1, o: 1 - 0.18 * i, start: gone(-1) }); });
      }
      const late = still ? 0 : zoom ? ZOOM * 0.72 : 0, add = (k, d) => L.push({ k, delay: late, ...d });
      if (f.level === 2) {
        const [sx, sy] = smAt(f.sm);
        for (let j = 0; j < SLOTS; j++) {
          const [x, y] = blockAt(f.sm, j), b = blockIn(f.sm * SLOTS + j, f.t);
          if (b < 0) continue;
          L.push({ k: `b${b}`, t: "area", x: X(x) - 4, y: Y(y) - 2, w: BW * z + 8, h: 8 * WP * z + 4, r: 6, c: `${look(b)} is-pick`, say: `block ${b}`, delay: late });
          add(`b${b}-t`, { t: "text", x: X(x), y: Y(y) - 9.5, s: `block ${b}`, a: "start", f: 11.5, c: look(b) });
        }
        const place = small ? 9.4 : 17, unit = small ? 4.9 : 9.2;
        for (let p = 0; p < 4; p++) {
          const x = X(sx + 2 + p * (PW + 1)), y = Y(sy + PARTS), w = PW * z, on = turn(f.sm, p, f.t), pad = (w - 8 * place) / 2;
          add(`p${p}-t`, { t: "text", x: x + 8, y: y + 11, s: `part ${p}`, a: "start", f: small ? 10.5 : 11.5, c: "is-strong" });
          for (let k = 0; k < 8; k++) { const b = blockIn(f.sm * SLOTS + (k >> 1), f.t); add(`p${p}-w${k}`, { t: "cell", x: x + pad + place * (k + 0.5), y: y + 27, w: place - (small ? 2 : 3.5), h: 10, r: 2.5, c: b < 0 ? "is-slot" : `${look(b)} ${k === on ? "is-f" : ""}`, g: k === on ? 0.25 : 0, z: 0.1 }); }
          add(`p${p}-r`, { t: "cell", x: x + w / 2, y: y + 45, w: w - 14, h: 15, r: 4, s: "registers", f: 10.5, c: "is-c7", g: 0, z: 0.05 });
          const b = blockIn(f.sm * SLOTS + (on >> 1), f.t);
          for (let k = 0; k < 16; k++) add(`p${p}-u${k}`, { t: "cell", x: x + w / 2 + unit * (k - 7.5), y: y + 62, w: unit - 1.6, h: small ? 6 : 8, r: 1.5, c: b < 0 ? "is-slot" : `${look(b)} is-f`, g: 0.06, z: 0.05 });
        }
        for (let p = 0; p < 4; p++) add(`p${p}-v`, { t: "text", x: X(sx + 2 + p * (PW + 1) + PW / 2), y: Y(sy + PARTS) + (small ? 73 : 77), s: small ? "16 units" : "16 arithmetic units", f: 10.5 });
        const by = Y(sy + BAND + (SH - BAND - 1.2) / 2);
        add("l1-t", { t: "text", x: X(sx + 2 + 0.15 * (SW - 4)), y: by, s: "L1 cache", f: 11.5, c: "is-strong" });
        add("sh-t", { t: "text", x: X(sx + 2.6 + 0.65 * (SW - 4)), y: by, s: small ? "shared memory" : "shared memory of the blocks", f: 11.5, c: "is-strong" });
      }
      if (f.level === 3) {
        const [x, y] = blockAt(f.sm, f.slot), b = f.block, x0 = X(x), w = BW * z;
        L.push({ k: `b${b}`, t: "area", x: x0 - 6, y: Y(y) - 5, w: w + 12, h: 8 * WP * z + 10, r: 10, c: look(b) });
        for (let q = 0; q < WARPS; q++) {
          const yy = Y(y + (q + 0.5) * WP);
          add(`w${q}`, { t: "area", x: x0 - 2, y: yy - (WP * z) / 2 + 1.5, w: w + 4, h: WP * z - 3, r: 7, c: `${look(b)} is-pick`, say: `warp ${q}` });
          add(`w${q}-t`, { t: "text", x: x0 - 14, y: yy, s: small ? `${32 * q}\u2013${32 * q + 31}` : `warp ${q}: ${32 * q}\u2013${32 * q + 31}`, a: "end", f: small ? 11 : 12 });
        }
        const my = Y(y) + 8 * WP * z + (small ? 66 : 62), n = small ? 16 : 24, cw = w / n;
        add("mine-t", { t: "text", x: x0, y: my - 24, s: `shared memory of block ${b}`, a: "start", f: 12, c: "is-strong" });
        for (let q = 0; q < n; q++) add(`m${q}`, { t: "cell", x: x0 + cw * (q + 0.5), y: my, w: cw - 3, h: 24, r: 4, c: "is-c2", g: 0.03, z: 0.1, start: [x0 + w / 2, my + 90] });
      }
      if (f.level === 4) {
        const yy = LANE_Y, b = f.block, x0 = 17, pitch = small ? 25.4 : 25.8, top = small ? 130 : 84, line = f.line, first = 256 * b + 32 * f.warp;
        const at = (l) => (small ? [x0 + pitch * ((l % 16) + 0.5), yy + 34 * (l >> 4)] : [x0 + pitch * (l + 0.5), yy]);
        L.push({ k: "warp", t: "area", x: x0 - 5, y: yy - 19, w: pitch * (small ? 16 : 32) + 10, h: small ? 72 : 38, r: 9, c: look(b), delay: late });
        // One instruction for all lanes: a line leads from the present line of the code to each of them.
        const left = small ? 14 : 150, wide = small ? 316 : 372, turnAt = small ? 380 : 640, bus = LANE_Y - (small ? 48 : 76), cy = top + 26 * line;
        L.push({ k: "line", t: "area", x: left, y: cy - 12, w: wide, h: 24, r: 6, c: "is-cur", delay: late });
        KERNEL.forEach((s, i) => { add(`code${i}`, { t: "text", x: left + 12 + 0.6 * (small ? 12 : 13.5) * (s.length - s.trimStart().length), y: top + 26 * i, s: s.trimStart(), a: "start", f: small ? 12 : 13.5, c: `is-code ${i === line ? "is-strong" : ""}` }); });
        L.push({ k: "across", t: "line", x: left + wide, y: cy, x2: turnAt, y2: cy, c: "is-cur is-bold is-flow", g: 0.15, delay: late }, { k: "down", t: "line", x: turnAt, y: cy, x2: turnAt, y2: bus, c: "is-cur is-bold is-flow", g: 0.15, delay: late }, { k: "bus", t: "line", x: at(0)[0], y: bus, x2: at(small ? 15 : 31)[0], y2: bus, c: "is-cur is-bold", g: 0.1, delay: late });
        for (const [k, l, a, n] of [["one", 0, "start", first], ["two", small ? 15 : 31, "end", first + 31]]) add(k, { t: "text", x: at(l)[0] + (l ? pitch / 2 - 2 : 2 - pitch / 2), y: yy + (small ? 68 : 36), s: line === 0 ? `i = ${comma(n)}` : line === 1 ? `${comma(n)} < ${comma(BLOCKS * 256)}` : `c[${n}]`, a, f: small ? 12 : 13, c: "is-num" });
        for (let l = 0; l < 32; l++) { const [x, y] = at(l); if (!small || l < 16) add(`ray${l}`, { t: "line", x, y: bus, x2: x, y2: yy - 13, c: "is-cur is-flow", g: 0.05 }); add(`lane${l}`, { t: "cell", x, y, w: pitch - 4, h: small ? 26 : 28, r: 5, s: String(32 * f.warp + l), f: small ? 10.5 : 11, c: `${look(b)} is-f`, g: 0.12, z: 0.5 }); }
      }
      // The path at the top. Each part of it leads back.
      const names = [["GPU", 42], ...(f.level > 1 ? [[`SM ${f.sm}`, 54]] : []), ...(f.level > 2 ? [[`block ${f.block}`, 78]] : []), ...(f.level > 3 ? [[`warp ${f.warp}`, 60]] : [])];
      let px = small ? 10 : f.level === 1 ? 118 : 60;
      names.forEach(([s, w], i) => {
        const last = i === names.length - 1;
        if (i) { L.push({ k: `sep${i}`, t: "text", x: px + 7, y: 15, s: "\u203a", f: 16, delay: late }); px += 16; }
        L.push({ k: `path${i + 1}`, t: "cell", x: px + w / 2, y: 15, w, h: 22, r: 11, s, f: 12.5, c: last ? "is-bare" : "is-pick is-cur", g: 0, z: 0, delay: i ? late : 0, say: last ? s : `back to ${s}` });
        px += w;
      });
      board.draw(zoom && !still ? L.map((d) => (d.delay ? d : { ...d, time: ZOOM, ease: "io" })) : L, still);
    }
    const KERNEL = ["const auto i = gpu_thread.rank(grid);", "if (i < c.size())", "    c[i] = a[i] + b[i];"];

    function words(f) {
      if (f.level === 1) return f.t < 1 ? "Every point is a thread. There are 1,024 blocks with 256 threads each, **120 of which** are running at the moment, with four in every SM." : "As soon as a block is done, the next one takes its place. Some blocks take longer than others, and they **don't finish in order**.";
      if (f.level === 2) return "An SM has four parts with their own registers and arithmetic units, which hold two warps of every block. In a part, only **one warp at a time** calculates.";
      if (f.level === 3) return `The 256 threads of block ${f.block} are divided into 8 warps, in the order of their numbers. The **shared memory** of the block is only there for these threads.`;
      return `These are the threads ${32 * f.warp} to ${32 * f.warp + 31} of the block. All of them are at the **same line** of the kernel, and move on to the next one together.`;
    }

    const SM = small ? 11 : 7, inSm = (sm, slot, t) => blockIn(sm * SLOTS + slot, t);
    const FILM = [{ level: 1, t: 0, ms: 3600 }, ...range(8, (i) => ({ level: 1, t: 8 + i, ms: i ? 900 : 1100, paper: i === 5 })), { level: 2, sm: SM, t: 15, ms: 3600 }, ...range(5, (i) => ({ level: 2, sm: SM, t: 16 + i, ms: 1000 })), { level: 3, sm: SM, slot: 1, block: inSm(SM, 1, 20), t: 20, step: 0, ms: 3200 }, ...range(3, (i) => ({ level: 3, sm: SM, slot: 1, block: inSm(SM, 1, 20), t: 20, step: i + 1, ms: 900 })), ...range(5, (i) => ({ level: 4, sm: SM, slot: 1, warp: 3, block: inSm(SM, 1, 20), t: 20, step: 0, line: i % 3, ms: i ? 1300 : 3000 }))];
    player = story(fig, FILM, draw, 1000, words);
    // The reader goes to another level.
    function go(level, more = {}) {
      const f = { ...now, step: 0, line: 0, ...more, level }, base = { ...f, t: f.t > 90 ? 8 : f.t, ms: 2600 };      // before all blocks are done, it begins again
      if (level > 2) { base.block = blockIn(base.sm * SLOTS + base.slot, base.t); if (base.block < 0) return; }
      const tail = level === 1 ? range(12, (i) => ({ ...base, t: base.t + 1 + i, ms: 900 })) : level === 2 ? range(12, (i) => ({ ...base, t: base.t + 1 + i, ms: 1000 })) : level === 3 ? range(8, (i) => ({ ...base, step: i + 1, ms: 900 })) : range(5, (i) => ({ ...base, line: (i + 1) % 3, ms: 1300 }));
      if (level < 3) { delete base.slot; delete base.block; tail.forEach((q) => { delete q.slot; delete q.block; }); }
      if (level < 4) { delete base.warp; tail.forEach((q) => delete q.warp); }
      over = -1;
      player.add(reduced.matches ? [base] : [base, ...tail]);
    }
    board.pick((k) => {
      let m;
      if ((m = /^path(\d)$/.exec(k))) go(+m[1]);
      else if ((m = /^sm(\d+)$/.exec(k)) && now.level === 1) go(2, { sm: +m[1] });
      else if ((m = /^b(\d+)$/.exec(k)) && now.level === 2) go(3, { slot: range(SLOTS).find((j) => blockIn(now.sm * SLOTS + j, now.t) === +m[1]) });
      else if ((m = /^w(\d+)$/.exec(k)) && now.level === 3) go(4, { warp: +m[1] });
    });
    board.hover((k, moved) => { const m = /^sm(\d+)$/.exec(k); if (moved === false || now.level > 1 || !m || over === +m[1]) return; over = +m[1]; shapes(now, camera(now), true); });
    fig.addEventListener("keydown", (e) => { if (e.key === "Escape" && now.level > 1) { e.preventDefault(); go(now.level - 1); } });
    V.onPaper(() => { if (now.level === 4 && dots.now) dots.now = { ...dots.now, size: new Float32Array(N) }; });      // the points would cover the numbers of the lanes
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------ thread-place */
  /* An image, and the threads that compute it. Each point is a thread, and it lies on its pixel. The threads behind the right
     and the lower border have no pixel. When the shape of the blocks changes, each thread moves to its new place. */
  register("thread-place", (fig) => {
    let w = 40, h = 24, bw = 16, bh = 16, px = 21, py = 7, player = null;
    const ui = frame(fig, { title: "The pixels and their threads" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 500 : 396;
    const board = new Board(ui, W, H), show = facts(ui.stage), BOX = small ? [10, 10, 410, 290] : [8, 22, 540, 360], N = 3264, HUES = [5, 0, 2, 1, 3, 6];
    const mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`, tones = HUES.map((c) => `var(--vz-c${c})`);
    const palette = [...tones.map((c) => mix(c, 40)), ...tones.map((c) => mix(c, 66)), ...tones, ...tones.map((c) => mix(c, 52, "var(--fg)")), mix("var(--vz-c7)", 26), mix("var(--vz-c7)", 60)];
    const DARK = 24;
    const pixels = new Lines(board, [[mix("var(--fg)", 24), 1]], { light: 0 }), cloud = new Points(board, [0, 0, W, H], { palette, size: 1, arc: 0.25, under: true });

    // The grid of blocks. Of a block with 256 threads in a row, we see only the first warps.
    function layout() {
      const cols = Math.ceil(w / bw), rows = Math.ceil(h / bh), wide = bw > 64 ? 32 * Math.ceil(w / 32) : cols * bw, tall = rows * bh, cell = Math.min(BOX[2] / wide, BOX[3] / tall, 17);
      return { cols, rows, wide, tall, cell, x0: BOX[0] + (BOX[2] - cell * wide) / 2, y0: BOX[1] + (BOX[3] - cell * tall) / 2 };
    }
    let before = null, grid = "";
    function points(G, f, mode) {
      const a = { x: new Float32Array(N), y: new Float32Array(N), c: new Uint8Array(N), size: new Float32Array(N) }, at = new Float32Array(N).fill(-1), pick = f.pixel && { b: Math.floor(py / bh) * G.cols + Math.floor(px / bw), t: (py % bh) * bw + (px % bw) };
      let i = 0;
      for (let b = 0; b < G.cols * G.rows; b++) for (let t = 0; t < bw * bh; t++) {
        const tx = (b % G.cols) * bw + (t % bw), ty = Math.floor(b / G.cols) * bh + Math.floor(t / bw), hue = b % HUES.length;
        if (tx >= G.wide || i >= N) continue;
        const has = tx < w && ty < h, mine = pick && pick.b === b, warp = mine && pick.t >> 5 === t >> 5;
        a.x[i] = (G.x0 + (tx + 0.5) * G.cell) / W; a.y[i] = (G.y0 + (ty + 0.5) * G.cell) / H;
        a.c[i] = has ? hue + (pick ? (warp ? 18 : mine ? 12 : 0) : f.warps ? ((t >> 5) % 2 ? 0 : 12) : 6) : warp ? DARK + 1 : DARK;
        a.size[i] = G.cell * (has ? (warp ? 0.94 : 0.8) : 0.5);
        at[i] = f.warps ? (0.9 * t) / (bw * bh) : ((t & 31) / 32) * 0.9;
        i++;
      }
      for (; i < N; i++) { a.x[i] = (G.x0 + (w * G.cell) / 2) / W; a.y[i] = (G.y0 + (h * G.cell) / 2) / H; }
      if (mode === "fly") cloud.set(a, { time: 1.1 });
      else if (mode === "light" && before) { for (let j = 0; j < N; j++) if (a.c[j] === before.c[j] && a.size[j] === before.size[j]) at[j] = -1; cloud.set({ ...a, at, was: before }); board.clock(0); board.clock(1, f.warps ? 1.3 : 0.16); }
      else cloud.set(a, { instant: true });
      before = a;
    }
    function draw(f, instant, mode = instant ? "" : "light") {
      const G = layout(), { cell: c, x0, y0 } = G, L = [], X = (v) => x0 + v * c, Y = (v) => y0 + v * c, T = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...more });
      points(G, f, reduced.matches ? "" : mode);
      // The squares of the pixels lie below the threads.
      if (grid !== `${w} ${h} ${bw}`) { grid = `${w} ${h} ${bw}`; pixels.set({ ends: [...range(w + 1, (i) => [X(i), Y(0), X(i), Y(h)]), ...range(h + 1, (i) => [X(0), Y(i), X(w), Y(i)])].flat() }); }
      L.push({ k: "image", t: "area", x: X(0), y: Y(0), w: w * c, h: h * c, r: 2, c: "is-line" });
      const cx = Math.floor(px / bw), cy = Math.floor(py / bh), t = (py % bh) * bw + (px % bw);
      for (let b = 0; b < G.cols * G.rows; b++) {
        const bx = b % G.cols, by = Math.floor(b / G.cols), cur = f.pixel && bx === cx && by === cy, wide = Math.min(bw, G.wide - bx * bw);
        if (bh > 1) L.push({ k: `b${b}`, t: "area", x: X(bx * bw) + 0.8, y: Y(by * bh) + 0.8, w: wide * c - 1.6, h: bh * c - 1.6, r: 5, c: `is-c${HUES[b % HUES.length]} is-line`, o: cur ? 1 : 0.75 });
        if (bh > 1 && !cur) L.push({ k: `n${b}`, t: "cell", x: X(bx * bw + bw / 2), y: Y((by + 0.5) * bh), w: small ? 42 : 48, h: 21, r: 7, s: `(${bx}, ${by})`, f: small ? 11.5 : 12.5, c: `is-c${HUES[b % HUES.length]}`, g: 0, z: 0.4 });
      }
      if (f.pixel) {
        const row = Math.floor(t / 32) * 32, wx = cx * bw + (row % bw), wy = cy * bh + Math.floor(row / bw), many = Math.min(32, bw);
        L.push({ k: "warp", t: "area", x: X(wx) - 1, y: Y(wy) - 1, w: many * c + 2, h: (32 / many) * c + 2, r: 5, c: "is-cur is-line" });
        L.push({ k: "lane", t: "dot", x: X(px + 0.5), y: Y(py + 0.5), r: Math.max(5, 0.62 * c), c: "is-cur is-ring", g: 0.3, z: 0.4 });
      }
      if (bw > 64) T("on", Math.max(X(G.wide), 194), Y(h) + 14, "each block goes on to column 255", { a: "end", f: 11.5 });
      // The calculation, with the numbers of this pixel.
      const [ax, ay, one, two, step] = small ? [16, 352, 112, 262, 24] : [572, 84, 652, 764, 30], set = (k, x, y, s, r, cls) => { T(k, x, y, s, { c: "is-code" }); T(`${k}r`, x + 7.3 * s.length + 6, y, r, { f: 14, c: `is-num ${cls}` }); }, tone = `is-c${HUES[(cy * G.cols + cx) % HUES.length]}`;
      T("pixel", ax, ay - (small ? 24 : 34), f.pixel ? `pixel (${px}, ${py})` : "pixel (x, y)", { f: 16, c: "is-strong" });
      const rows = ["block", "in the block", "thread", "warp", "lane"], y = (i) => ay + 4 + step * (i + 1);
      T("hx", one, y(0) - 22, "column", { f: 11.5 }); T("hy", two, y(0) - 22, "row", { f: 11.5 });
      rows.forEach((s, i) => T(`r${i}`, ax, y(i), s));
      if (f.pixel) {
        set("f0", one, y(0), `${px} / ${bw} =`, cx, tone); set("f1", two, y(0), `${py} / ${bh} =`, cy, tone);
        set("f2", one, y(1), `${px} % ${bw} =`, px % bw, ""); set("f3", two, y(1), `${py} % ${bh} =`, py % bh, "");
        set("f4", one, y(2), `${py % bh} \u00b7 ${bw} + ${px % bw} =`, t, ""); set("f5", one, y(3), `${t} / 32 =`, t >> 5, ""); set("f6", one, y(4), `${t} % 32 =`, t & 31, "is-cur");
      } else [["f0", one, 0, `x / ${bw}`], ["f1", two, 0, `y / ${bh}`], ["f2", one, 1, `x % ${bw}`], ["f3", two, 1, `y % ${bh}`], ["f4", one, 2, `row \u00b7 ${bw} + column`], ["f5", one, 3, "thread / 32"], ["f6", one, 4, "thread % 32"]].forEach(([k, x, i, s]) => T(k, x, y(i), s, { c: "is-code" }));
      board.draw(L, instant);
      const all = G.cols * G.rows * bw * bh;
      show([["blocks", `${G.cols} \u00d7 ${G.rows}`], ["threads", comma(all)], ["threads without a pixel", comma(all - w * h)]]);
      ui.setCaption(words(f));
    }
    function words(f) {
      const G = layout(), all = G.cols * G.rows * bw * bh, free = all - w * h, shape = bw === 16 ? "two rows of its block" : bw === 32 ? "one row of its block" : "32 pixels next to each other";
      if (f.pixel && bw > 64) return `Every row of the image needs its own block here, and ${comma(free)} of the ${comma(all)} threads have no pixel. The pixel (${px}, ${py}) belongs to **lane ${px & 31} of warp ${px >> 5}**.`;
      if (f.pixel) { const t = (py % bh) * bw + (px % bw); return `The pixel (${px}, ${py}) belongs to the block (${Math.floor(px / bw)}, ${Math.floor(py / bh)}). Its thread has the number ${t} in this block, which makes it **lane ${t & 31} of warp ${t >> 5}**.`; }
      if (f.warps) return `The threads of a block are numbered **row by row**. The first 32 are warp 0, the next 32 are warp 1, and so on. Here, a warp covers ${shape}.`;
      if (bw > 64) return `With blocks of 256 \u00d7 1 threads, every row of the image needs its own block, and **${comma(free)} of the ${comma(all)} threads** have no pixel.`;
      return `Every point is a thread, which computes the pixel below it. ${free ? "The blocks **stick out** of the image, and the threads out there have no pixel." : "Here, the blocks cover the image exactly."}`;
    }
    const FILM = [{ hold: 1.6 }, { warps: true, hold: 1.8 }, { pixel: true }];
    player = film(fig, FILM, 2200, (f, instant) => draw(f, instant), words);
    // The reader points at a pixel, or moves it with the arrow keys.
    function point(x, y) {
      x = clamp(x, 0, w - 1); y = clamp(y, 0, h - 1);
      if (player.i === 2 && x === px && y === py) return;
      [px, py] = [x, y];
      player.touched = true;
      player.pause();
      if (player.i === 2) draw(FILM[2], false); else player.go(2);
    }
    const under = (e) => { const G = layout(), [x, y] = board.at(e), a = Math.floor((x - G.x0) / G.cell), b = Math.floor((y - G.y0) / G.cell); if (a >= 0 && b >= 0 && a < w && b < h) point(a, b); };
    board.svg.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") under(e); });
    board.svg.addEventListener("click", under);
    Object.assign(board.wrap, { tabIndex: 0 });
    board.wrap.setAttribute("role", "application");
    board.wrap.setAttribute("aria-label", "The image. The arrow keys move the pixel, and the text below says which thread computes it.");
    board.wrap.addEventListener("keydown", (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); const far = e.shiftKey ? 8 : 1; point(px + far * d[0], py + far * d[1]); });
    const T = tools(ui), change = () => { px = Math.min(px, w - 1); py = Math.min(py, h - 1); player.touched = true; player.pause(); draw(FILM[player.i], false, "fly"); };
    T.toggle("Threads in a block", [["16", "16 \u00d7 16"], ["32", "32 \u00d7 8"], ["256", "256 \u00d7 1"]], "16", (v) => { [bw, bh] = { 16: [16, 16], 32: [32, 8], 256: [256, 1] }[v]; change(); });
    T.slider("Width", { min: 8, max: 64, value: w }, (v) => { w = v; change(); });
    T.slider("Height", { min: 8, max: 40, value: h }, (v) => { h = v; change(); });
    if (reduced.matches) player.go(2, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ lane-branch */
  /* What a warp does when its lanes come to an if. Each row is one step of the warp. A bright square takes part in it, and a
     dark one is switched off. In this model, a square root takes 3 steps and the exponential function takes 5. */
  const BRANCH = ["float f(float x) {", "    if (x >= 0) {", "        return sqrt(x);", "    } else {", "        return exp(x);", "    }", "}"];
  function branchRows(values) {
    const all = values.map(() => true), up = values.map((x) => x >= 0), down = up.map((v) => !v), rows = [{ kind: "compare", line: 1, on: all }];
    if (up.includes(true)) rows.push(...range(3, () => ({ kind: "sqrt", line: 2, on: up })));
    if (down.includes(true)) rows.push(...range(5, () => ({ kind: "exp", line: 4, on: down })));
    return [...rows, { kind: "return", line: 6, on: all }];
  }
  register("lane-branch", (fig) => {
    const BASE = narrow(fig) ? [3, -1, 1, 4, -1, -2, 2, 5, -1, 6, -2, 2, 1, -1, 7, -1] : [2.5, -1.2, 0.4, 3.1, -0.7, -2.3, 1.8, 0.9, -0.3, 4.2, -1.9, 2.2, 0.1, -0.8, 5.6, -1.4], LANES = 16;      // a phone has only room for one digit
    const more = [-0.4, 1.3, 3.7, -2.1, 0.6, -1.1, -0.2, 2.9, -1.7, 0.8, 4.9, -0.9, -2.6, 1.1, -3.3, -0.5];
    let values = [...BASE], view = "one", player = null, kinds = null;
    const ui = frame(fig, { title: "A warp at a branch", tabs: [["one", "One warp"], ["two", "Two warps"]], tab: view, onTab: (v) => { view = v; kinds.el.hidden = v === "two"; replay(player, film_()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 480 : 372, board = new Board(ui, W, H), show = facts(ui.stage);
    const tone = (x) => (x >= 0 ? "is-c5" : "is-c6"), say = (x) => num(small ? String(x) : x.toFixed(1)), result = (x) => (x >= 0 ? Math.sqrt(x) : Math.exp(x)).toFixed(1);
    const T = (k, x, y, s, m) => ({ k, t: "text", x, y, s, a: "start", f: 12, ...m });

    // One warp: the values at the top, then a row for each step.
    const P = small ? { x: 59, dx: 22.9, w: 21, y: 196, first: 226, dy: 24, code: [14, 20, 17.5, 11, 236] } : { x: 300, dx: 34, w: 30, y: 34, first: 78, dy: 28, code: [24, 34, 21, 12.5, 200] };
    function one(f, instant) {
      const L = [], rows = branchRows(values), now = f.i < 0 ? -1 : Math.min(f.i, rows.length - 1), X = (l) => P.x + P.dx * (l + 0.5), Y = (r) => P.first + P.dy * (r + 0.5), [cx, cy, ch, cf, cw] = P.code;
      if (now >= 0) L.push({ k: "line", t: "area", x: cx - 9, y: cy + ch * rows[now].line - ch / 2 + 0.5, w: cw, h: ch - 1, r: 5, c: "is-cur" });
      BRANCH.forEach((s, i) => L.push(T(`code${i}`, cx + 0.6 * cf * (s.length - s.trimStart().length), cy + ch * i, s.trimStart(), { f: cf, c: `is-code ${now >= 0 && rows[now].line === i ? "is-strong" : ""}` })));
      L.push({ k: "warp", t: "area", x: P.x - 4, y: P.y - 18, w: P.dx * LANES + 8, h: 36, r: 9 });
      L.push(T("x-t", P.x - 12, P.y, "x", { a: "end", f: 14, c: "is-code" }));
      values.forEach((x, l) => L.push({ k: `x${l}`, t: "cell", x: X(l), y: P.y, w: P.w, h: 28, r: 6, s: say(x), f: 12, c: `${tone(x)} is-pick`, g: 0, z: 0.3, say: `lane ${l}, x = ${say(x)}` }));
      rows.forEach((r, i) => {
        const past = i <= now, y = Y(i);
        r.on.forEach((on, l) => {
          const all = r.kind === "compare" || r.kind === "return", s = !past ? null : r.kind === "return" ? result(values[l]) : null;
          L.push({ k: `s${i}-${l}`, t: "cell", x: X(l), y, w: P.w, h: P.dy - 5, r: 5, s, f: small ? 10.5 : 11.5, c: past ? (on ? `${all ? "is-c7" : tone(values[l])} is-f` : "is-ghost") : "is-slot", o: past ? 1 : 0.55, g: i === now && on ? 0.16 : 0, z: past && on ? 0.25 : 0 });
        });
        if (!i || rows[i - 1].kind !== r.kind) { const n = rows.filter((q) => q.kind === r.kind).length; L.push(T(`r-${r.kind}`, P.x - 12, Y(i + (n - 1) / 2), r.kind, { a: "end", f: small ? 10.5 : 12, c: past ? "is-strong" : "" })); if (n > 1) L.push({ k: `br-${r.kind}`, t: "line", x: P.x - 6, y: Y(i) - 9, x2: P.x - 6, y2: Y(i + n - 1) + 9 }); }
      });
      const done = rows.slice(0, now + 1), useful = done.reduce((a, r) => a + r.on.filter(Boolean).length, 0), all = done.length * LANES;
      const [bx, by, bw] = small ? [270, 44, 146] : [24, 268, 208];
      L.push(T("u-t", bx, by - 24, "useful lane steps", { f: 12.5, c: "is-strong" }), T("u-n", bx, by + 34, all ? fixed(useful / all, 2) : "\u2013", { f: 26, c: "is-num" }), T("u-m", bx + (small ? 76 : 80), by + 36, all ? `${useful} of ${all}` : "", { f: 12 }));
      L.push({ k: "bar", t: "area", x: bx, y: by - 9, w: bw, h: 16, r: 4 });
      if (all) L.push({ k: "bar-u", t: "cell", x: bx + (bw * useful) / all / 2, y: by - 1, w: (bw * useful) / all, h: 16, r: 4, c: "is-cur is-f", g: 0.1, z: 0.1, start: [bx, by - 1, 0, 16] });
      board.draw(L, instant);
      show([["steps of the warp", done.length], ["positive", values.filter((x) => x >= 0).length], ["negative", values.filter((x) => x < 0).length]]);
      ui.setCaption(told(f));
    }
    function told({ i, own }) {
      const rows = branchRows(values), kind = i < 0 ? "" : rows[i].kind, neg = values.filter((x) => x < 0).length, lost = Math.round(100 * (1 - rows.reduce((a, r) => a + r.on.filter(Boolean).length, 0) / (rows.length * LANES)));
      if (own) return neg && neg < LANES ? `The warp must go **both ways**, which wastes ${lost} % of its lane steps.${neg === 1 ? " Five steps are only there for a single lane." : neg === LANES - 1 ? " Three steps are only there for a single lane." : ""}` : "All lanes go the same way. The warp **doesn't execute** the other one, and none of its lane steps are wasted.";
      return i < 0 ? "Every column is a lane with its own value. (A warp of 16 lanes is enough for our purposes. A real one has 32.)"
        : kind === "compare" ? "All lanes compare their value with 0 at the same time."
        : kind === "sqrt" ? "First, the warp computes the square roots, which take 3 steps in this model. The lanes with a negative value are **switched off**."
        : kind === "exp" ? "Now it's the turn of the others. The exponential function takes 5 steps, and the lanes with a **positive value** are switched off."
        : `All lanes go on together. In **${lost} %** of the lane steps, a lane was switched off.`;
    }

    // Two warps with 32 values, first in any order, and then sorted by their sign.
    const Q = small ? { x: 12, dx: 12.3, gap: 12, dy: 13, top: 50, low: 272 } : { x: 128, dx: 21.5, gap: 22, dy: 14, top: 32, low: 238 };
    const mixed = [...BASE, ...more], order = range(32).sort((a, b) => (mixed[b] >= 0) - (mixed[a] >= 0) || a - b), sorted = order.map((i) => mixed[i]);
    function two(f, instant) {
      const L = [], X = (l) => Q.x + Q.dx * (l + 0.5) + (l > 15 ? Q.gap : 0), w = Q.dx - 2, sums = [];
      [[mixed, Q.top, f.a, "mixed"], [sorted, Q.low, f.b, "sorted by the sign"]].forEach(([list, top, i, name], v) => {
        const parts = [branchRows(list.slice(0, 16)), branchRows(list.slice(16))], tall = Math.max(...parts.map((r) => r.length));
        L.push(T(`n${v}`, Q.x, top - 20, name, { f: 13, c: "is-strong" }));
        for (const p of [0, 1]) L.push(T(`w${v}${p}`, X(p * 16 + 15) + w / 2, top - 20, `warp ${p}`, { a: "end", f: 11.5 }), { k: `a${v}${p}`, t: "area", x: X(p * 16) - w / 2 - 3, y: top - 10, w: 16 * Q.dx + 4, h: 21, r: 6 });
        list.forEach((x, l) => { const id = v ? order[l] : l; if (v && f.b < -1) return; L.push({ k: `v${v}-${id}`, t: "cell", x: X(l), y: top, w, h: 15, r: 3.5, c: `${tone(x)} is-f`, g: 0, z: 0.4, start: v ? [X(id), Q.top] : null, time: v ? 0.9 : 0.4, ease: "io", delay: v ? 0 : 0 }); });
        let bright = 0, all = 0;
        parts.forEach((rows, p) => rows.forEach((r, j) => {
          const past = j <= i, y = top + 20 + Q.dy * j;
          if (past) { all += 16; bright += r.on.filter(Boolean).length; }
          r.on.forEach((on, l) => L.push({ k: `c${v}-${p}-${j}-${l}`, t: "cell", x: X(p * 16 + l), y, w, h: Q.dy - 3, r: 2.5, c: past ? (on ? `${r.kind === "compare" || r.kind === "return" ? "is-c7" : tone(list[p * 16 + l])} is-f` : "is-ghost") : "is-slot", o: past ? 1 : 0.45, g: 0, z: 0 }));
        }));
        sums.push([bright, all, parts.reduce((a, r) => a + Math.min(r.length, Math.max(0, i + 1)), 0)]);
        if (!small) L.push(T(`s${v}`, Q.x - 16, top + 40, all ? fixed(bright / all, 2) : "", { a: "end", f: 20, c: "is-num" }), T(`s${v}t`, Q.x - 16, top + 60, all ? "useful" : "", { a: "end", f: 11.5 }));
      });
      board.draw(L, instant);
      const [m, s] = sums;
      const both = (a, b) => (s[1] ? `${a} \u2192 ${b}` : a);
      show([["steps of the two warps", both(m[2], s[2])], ["useful lane steps", m[1] ? both(fixed(m[0] / m[1], 2), fixed(s[0] / (s[1] || 1), 2)) : "\u2013"]]);
      ui.setCaption(told2(f));
    }
    function told2(f) {
      const steps = (list) => branchRows(list.slice(0, 16)).length + branchRows(list.slice(16)).length;
      return f.b < -1 ? (f.a < 0 ? "Here are 32 values for two warps. The positive ones are blue, and the negative ones are green." : "Both warps contain positive and negative values, and must therefore go **both ways**.")
        : f.b < 0 ? "These are the same values, **sorted by their sign**. The first warp now contains all of the positive ones, and the second warp all of the negative ones."
        : f.b < 6 ? "Now every warp only goes one way."
        : `Nothing is wasted any more. The two warps take **${steps(sorted)} steps** together, compared with ${steps(mixed)} for the mixed values.`;
    }

    const film_ = (own) => (view === "one" ? range(branchRows(values).length + 1, (i) => ({ i: i - 1, own, hold: i ? ({ compare: 1.6, sqrt: 1, exp: 0.9, return: 2 }[branchRows(values)[i - 1].kind]) : 1.6 })) : [{ a: -1, b: -2, hold: 2.4 }, ...range(10, (a) => ({ a, b: -2, hold: a === 9 ? 3 : 0.6 })), { a: 9, b: -1, hold: 3 }, ...range(7, (b) => ({ a: 9, b, hold: 0.7 }))]);
    player = film(fig, film_(), 850, (f, instant) => (view === "one" ? one : two)(f, instant), (f) => (view === "one" ? told : told2)(f));
    const SETS = { mixed: BASE, up: BASE.map(Math.abs), single: BASE.map((x, i) => (i === 6 ? -1 : 1) * Math.abs(x)), other: BASE.map((x, i) => (i % 2 ? -1 : 1) * Math.abs(x)) };
    const change = () => swap(player, film_(true));
    kinds = tools(ui).toggle("Values", [["mixed", "Mixed"], ["up", "All positive"], ["single", "One negative"], ["other", "Every other lane"]], "mixed", (k) => { values = [...SETS[k]]; change(); });
    board.pick((k) => { const m = /^x(\d+)$/.exec(k); if (!m || view !== "one") return; values[m[1]] = -values[m[1]]; kinds.set(null); change(); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ mandelbrot-lanes */
  /* The Mandelbrot set. The GPU of the reader counts the steps of all pixels (WebGL 2), and without one, the processor does it
     for a smaller image, in small pieces. The result has two numbers of 16 bits for each pixel: its steps and its place in the
     colours. The colours use a little more than the steps, so that there are no hard edges between them. */
  const LIMIT = 2000;
  const SETS = {
    // blue for few steps, orange for many
    steps: [[0, 8, 12, 46], [0.2, 12, 26, 100], [0.4, 22, 62, 172], [0.49, 40, 112, 220], [0.57, 116, 188, 248], [0.645, 234, 246, 255], [0.71, 255, 222, 128], [0.79, 255, 164, 40], [0.88, 244, 104, 22], [1, 227, 73, 72]],
    // dark if the lane is always busy, light if it waits for a long time
    wait: [[0, 10, 12, 32], [0.42, 42, 120, 214], [0.62, 34, 184, 207], [0.8, 143, 196, 63], [0.92, 247, 197, 72], [1, 255, 240, 206]],
  };
  const colours = Object.fromEntries(Object.entries(SETS).map(([key, S]) => [key, Uint8Array.from({ length: 4096 }, (_, i) => {
    const q = (i >> 2) / 1023, c = i & 3;
    let n = 1;
    while (S[n][0] < q) n++;
    const [a, b] = [S[n - 1], S[n]];
    return c === 3 ? 255 : Math.round(a[c + 1] + ((b[c + 1] - a[c + 1]) * (q - a[0])) / (b[0] - a[0]));
  })]));

  // The shaders. The first one is the loop from mandelbrot.hpp, and the second one draws the picture.
  const FULL = "#version 300 es\nvoid main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }";
  const COUNT = `#version 300 es
precision highp float; precision highp int;
uniform vec3 view; uniform int limit; out vec4 o;
void main() {
  vec2 c = view.xy + floor(gl_FragCoord.xy) * view.z, z = vec2(0.);
  float q = (c.x - .25) * (c.x - .25) + c.y * c.y, t = 1.;
  int n = 0;
  if (q * (q + c.x - .25) <= .25 * c.y * c.y || (c.x + 1.) * (c.x + 1.) + c.y * c.y <= .0625) n = limit;  // the two largest parts of the set
  for (; n < limit; n++) {
    vec2 s = z * z;
    if (s.x + s.y > 4.) break;
    z = vec2(s.x - s.y, 2. * z.x * z.y) + c;
  }
  if (n < limit) {
    for (int i = 0; i < 4; i++) z = vec2(z.x * z.x - z.y * z.y, 2. * z.x * z.y) + c;
    t = clamp(log(max(1., float(n) + 5. - log2(.5 * log2(dot(z, z))))) / log(float(limit)), 0., .9999);
  }
  int k = int(t * 65535.);
  o = vec4(n & 255, n >> 8, k & 255, k >> 8) / 255.;
}`;
  const PAINT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D counts, colours; uniform vec2 size, area; uniform ivec2 warp; uniform float mode, limit; uniform int fine; out vec4 o;
vec2 at(ivec2 p) { vec4 v = floor(texelFetch(counts, p, 0) * 255. + .5); return vec2(v.x + 256. * v.y, (v.z + 256. * v.w) / 65535.); }
void main() {
  vec3 sum = vec3(0.); float n = 0.;
  vec2 here = vec2(gl_FragCoord.x, area.y - gl_FragCoord.y) - .5;
  for (int j = 0; j < fine; j++) for (int i = 0; i < fine; i++) {
    ivec2 p = clamp(ivec2((here + (vec2(i, j) + .5) / float(fine)) * size / area), ivec2(0), ivec2(size) - 1);
    vec2 v = at(p);
    bool black = v.x >= limit;
    vec3 a = black ? vec3(0.) : textureLod(colours, vec2(v.y, .25), 0.).rgb;
    if (mode > 0.) {
      ivec2 q = p / warp * warp;
      float most = 1.;
      for (int k = 0; k < 32; k++) most = max(most, at(q + ivec2(k % warp.x, k / warp.x)).x);
      a = mix(a, textureLod(colours, vec2(1. - v.x / most, .75), 0.).rgb, mode);
    }
    if (black && mode < 1.) continue;
    sum += a; n += 1.;
  }
  o = vec4(n > .5 * float(fine * fine) ? sum / n : vec3(0.), 1.);      // black or a colour: orange with black in it would be brown
}`;
  function program(gl, vertex, fragment) {
    const p = gl.createProgram(), at = {};
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "The shader doesn't work.");
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); at[name] = gl.getUniformLocation(p, name); }
    return { p, at };
  }
  const plain = (gl, filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const noGpu = /[?&]gpu=off\b/.test(location.search);

  // The GPU as a device for this image. It draws into a canvas of its own, which never lies on the page.
  function counter(lost) {
    const canvas = document.createElement("canvas"), gl = noGpu ? null : canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) return null;
    let count, paint;
    try { count = program(gl, FULL, COUNT); paint = program(gl, FULL, PAINT); } catch { return null; }
    canvas.addEventListener("webglcontextlost", lost);
    const counts = plain(gl, gl.NEAREST), target = gl.createFramebuffer(), table = plain(gl, gl.LINEAR), buffer = gl.createBuffer(), rows = new Uint8Array(8192);
    rows.set(colours.steps); rows.set(colours.wait, 4096);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1024, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, rows);
    gl.bindVertexArray(gl.createVertexArray());
    let w = 0, h = 0, sync = null, begin = 0;
    const me = {
      canvas, speed: 0,
      run(view, width, height) {
        gl.bindTexture(gl.TEXTURE_2D, counts);
        if (w !== width || h !== height) { [w, h] = [width, height]; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); }
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, counts, 0);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.viewport(0, 0, w, h);
        gl.useProgram(count.p);
        gl.uniform3f(count.at.view, view.x - view.w / 2, view.y - (view.w * h) / w / 2, view.w / w); gl.uniform1i(count.at.limit, LIMIT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        begin = performance.now();
      },
      picture(width, height, mode, warp) {
        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
        gl.useProgram(paint.p);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, table); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, counts);
        gl.uniform1i(paint.at.counts, 0); gl.uniform1i(paint.at.colours, 1); gl.uniform2f(paint.at.size, w, h); gl.uniform2f(paint.at.area, width, height);
        gl.uniform2i(paint.at.warp, ...warp); gl.uniform1f(paint.at.mode, mode); gl.uniform1f(paint.at.limit, LIMIT); gl.uniform1i(paint.at.fine, clamp(Math.ceil(w / width), 1, 4));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        return canvas;
      },
      // The numbers come back a few frames later, so the page doesn't have to wait for them.
      ask() {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.bufferData(gl.PIXEL_PACK_BUFFER, 4 * w * h, gl.STREAM_READ);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        if (sync) gl.deleteSync(sync);
        sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      },
      drop() { if (sync) gl.deleteSync(sync); sync = null; },
      get waiting() { return !!sync; },
      answer(now = false) {
        if (!sync) return null;
        if (now) gl.finish();
        else { const s = gl.clientWaitSync(sync, 0, 0); if (s === gl.TIMEOUT_EXPIRED) return null; }
        me.speed = performance.now() - begin;
        me.drop();
        const out = new Uint8Array(4 * w * h);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        return { w, h, data: new Uint16Array(out.buffer) };
      },
    };
    return me;
  }
  // The same on the CPU, row by row. First comes a rough picture with one value for 4 x 4 pixels.
  function* countSlowly(view, w, h, data) {
    const step = view.w / w, left = view.x - view.w / 2, top = view.y - (h * step) / 2, scale = 65535 / Math.log(LIMIT);
    const one = (i, j) => {
      const a = left + i * step, b = top + j * step;
      let x = 0, y = 0, n = 0;
      while (n < LIMIT) { const xx = x * x, yy = y * y; if (xx + yy > 4) break; y = 2 * x * y + b; x = xx - yy + a; n++; }
      if (n === LIMIT) return [n, 65535];
      for (let k = 0; k < 4; k++) [x, y] = [x * x - y * y + a, 2 * x * y + b];
      return [n, clamp(scale * Math.log(Math.max(1, n + 5 - Math.log2(0.5 * Math.log2(x * x + y * y)))), 0, 65528)];
    };
    for (let j = 0; j < h; j += 4) {
      for (let i = 0; i < w; i += 4) { const [n, t] = one(i + 2, j + 2); for (let y = j; y < Math.min(h, j + 4); y++) for (let x = i; x < i + 4; x++) { data[2 * (y * w + x)] = n; data[2 * (y * w + x) + 1] = t; } }
      yield;
    }
    for (let j = 0; j < h; j++) { for (let i = 0; i < w; i++) [data[2 * (j * w + i)], data[2 * (j * w + i) + 1]] = one(i, j); yield; }
  }

  register("mandelbrot-lanes", (fig) => {
    const PLACES = { border: { x: -0.74706, y: 0.09581, w: 0.00288 }, far: { x: 0.27, y: 0, w: 0.01 }, all: { x: -0.72, y: 0, w: 3.7 } }, SPOTS = { border: [0.155, 0.55], far: [0.155, 0.55], all: [0.4927, 0.546] }, SHAPES = { 32: [32, 1], 16: [16, 2], 8: [8, 4] };
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 512 : 352, ui = frame(fig, { title: "The warps of the Mandelbrot set" }), board = new Board(ui, W, H), show = facts(ui.stage), { h } = V;
    const P = small ? [10, 6, 410, 230.6] : [12, 8, 544, 306], Z = small ? [10, 262, 196, 110.25] : [584, 28, 264, 148.5], B = small ? [222, 262, 198, 196] : [584, 212, 264, 100], CLOSE = [64, 36];
    const canvas = h("canvas", { "aria-hidden": "true" }), hit = h("div", { class: "own-hit" }), near = h("div", { class: "own-hit is-near" }), zoom = h("div", { class: "own-zoom" }), own = h("div", { class: "bd-own" }, canvas, hit, near, zoom), g = canvas.getContext("2d");
    const place = (el, [x, y, w, t]) => Object.assign(el.style, { left: `${(100 * x) / W}%`, top: `${(100 * y) / H}%`, width: `${(100 * w) / W}%`, height: `${(100 * t) / H}%` });
    own.style.setProperty("--w", W); own.style.setProperty("--h", H);
    place(hit, P); place(near, Z);
    zoom.style.right = `${(100 * (W - P[0] - P[2])) / W}%`; zoom.style.bottom = `${(100 * (H - P[1] - P[3])) / H}%`;
    board.wrap.append(own);

    let shape = "32", cam = { ...PLACES.border }, at = SPOTS.border, where = "border", mode = 0, wish = 0, trip = null, data = null, share = null, dirty = 1, job = null, running = false, touched = false, close = null, moved = false, region = null;
    const bars = new Float32Array(32), goal = new Float32Array(32), lens = document.createElement("canvas"), tiny = new ImageData(...CLOSE), rough = document.createElement("canvas"), photo = document.createElement("canvas");
    let taken = "", shot = 0;       // the photo keeps the picture of the GPU, until something changes
    [lens.width, lens.height] = CLOSE;
    let dev = counter(() => { dev = null; dirty = 1; wake(); });
    const size = () => (dev && dev.speed < 700 ? [1920, 1080] : dev ? [960, 540] : [640, 360]);

    // The share of the busy lanes in the whole image.
    function count() {
      const [a, b] = SHAPES[shape], { w, h: t, data: d } = data;
      let sum = 0, all = 0;
      for (let y = 0; y < t; y += b) for (let x = 0; x < w; x += a) { let most = 0; for (let j = 0; j < b; j++) for (let k = 0, i = 2 * ((y + j) * w + x); k < a; k++, i += 2) { const n = d[i]; sum += n; if (n > most) most = n; } all += most; }
      share = all ? sum / (32 * all) : 1;
    }
    // The warp at the pointer, and the part of the image around it. The part moves only when the pointer leaves it.
    function look() {
      if (!data) return null;
      const { w, h: t, data: d } = data, [a, b] = SHAPES[shape], px = clamp(Math.floor(at[0] * w), 0, w - 1), py = clamp(Math.floor(at[1] * t), 0, t - 1), x = px - (px % a), y = py - (py % b), n = new Uint16Array(32);
      let most = 1;
      for (let i = 0; i < 32; i++) { n[i] = d[2 * ((y + Math.floor(i / a)) * w + x + (i % a))]; most = Math.max(most, n[i]); }
      return { px, py, x, y, a, b, n, most, share: n.reduce((s, v) => s + v, 0) / (32 * most) };
    }
    const colour = (n, t, wait) => { const s = n >= LIMIT ? null : 4 * Math.round((t / 65535) * 1023), q = 4 * Math.round(1023 * wait), m = mode; return range(3, (c) => (s === null ? 0 : colours.steps[s + c]) * (1 - m) + colours.wait[q + c] * m); };

    /* --- the drawing */
    let ink = {};
    const inks = () => { const st = getComputedStyle(ui.stage), get = (k) => st.getPropertyValue(k).trim(); ink = { fg: get("--fg"), mute: get("--fg-mute"), line: get("--vz-node-stroke"), node: get("--vz-node"), cur: get("--vz-cur"), dark: document.documentElement.classList.contains("dark") }; };
    const round = (x, y, w, t, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, t, r); else g.rect(x, y, w, t); };
    function draw() {
      const k = canvas.width / W;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.setTransform(k, 0, 0, k, 0, 0);
      const [x, y, w, t] = P, [zx, zy, zw, zt] = Z, L = look();
      // the image
      g.save(); round(x, y, w, t, 9); g.clip(); g.fillStyle = "#0a0e2a"; g.fillRect(x, y, w, t);
      if (dev) {
        const pw = Math.round(w * k), pt = Math.round(t * k), key = `${shot} ${mode} ${shape} ${pw}`;
        if (key !== taken) { taken = key; if (photo.width !== pw || photo.height !== pt) { photo.width = pw; photo.height = pt; } photo.getContext("2d").drawImage(dev.picture(pw, pt, mode, SHAPES[shape]), 0, 0); }
        g.drawImage(photo, x, y, w, t);
      }
      else if (data) { g.imageSmoothingQuality = "high"; g.drawImage(rough, x, y, w, t); }
      g.restore();
      g.lineWidth = 1; g.strokeStyle = "rgba(255,255,255,.14)"; round(x + 0.5, y + 0.5, w - 1, t - 1, 8.5); g.stroke();
      if (!L || trip) { close = null; bars.fill(0); return false; }
      // the magnified part
      const s = w / data.w, half = [CLOSE[0] / 2, CLOSE[1] / 2], x0 = clamp(Math.round(L.x + L.a / 2 - half[0]), 0, data.w - CLOSE[0]), y0 = clamp(Math.round(L.y + L.b / 2 - half[1]), 0, data.h - CLOSE[1]), u = zw / CLOSE[0];
      close = [x0, y0];
      const [a, b] = SHAPES[shape], most = new Map();
      if (mode > 0) for (let j = y0 - (y0 % b); j < y0 + CLOSE[1]; j += b) for (let i = x0 - (x0 % a); i < x0 + CLOSE[0]; i += a) { let m = 1; for (let v = 0; v < 32; v++) { const p = Math.min(data.w * data.h - 1, (j + Math.floor(v / a)) * data.w + Math.min(data.w - 1, i + (v % a))); m = Math.max(m, data.data[2 * p]); } most.set(`${i} ${j}`, m); }
      for (let j = 0; j < CLOSE[1]; j++) for (let i = 0; i < CLOSE[0]; i++) {
        const q = 2 * ((y0 + j) * data.w + x0 + i), n = data.data[q], X = x0 + i, Y = y0 + j, m = mode > 0 ? most.get(`${X - (X % a)} ${Y - (Y % b)}`) : 1, c = colour(n, data.data[q + 1], mode > 0 ? 1 - n / m : 0), o = 4 * (j * CLOSE[0] + i);
        // The warp under the pointer has its colours, and the pixels around it are only light and dark.
        const mine = X >= L.x && X < L.x + a && Y >= L.y && Y < L.y + b, grey = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
        for (let v = 0; v < 3; v++) tiny.data[o + v] = mine ? c[v] : grey * [0.30, 0.60, 0.76][v] + [6, 14, 30][v];
        tiny.data[o + 3] = 255;
      }
      lens.getContext("2d").putImageData(tiny, 0, 0);
      g.save(); round(zx, zy, zw, zt, 7); g.clip(); g.imageSmoothingEnabled = false; g.drawImage(lens, zx, zy, zw, zt); g.imageSmoothingEnabled = true;
      g.beginPath();
      for (let i = a - (x0 % a); i < CLOSE[0]; i += a) { g.moveTo(zx + i * u, zy); g.lineTo(zx + i * u, zy + zt); }
      for (let j = b - (y0 % b); j < CLOSE[1]; j += b) { g.moveTo(zx, zy + j * u); g.lineTo(zx + zw, zy + j * u); }
      g.lineWidth = 0.7; g.strokeStyle = "rgba(255,255,255,.34)"; g.stroke();
      const wx = zx + (L.x - x0) * u, wy = zy + (L.y - y0) * u, ww = a * u, wt = b * u;
      g.restore();
      g.lineWidth = 2; g.strokeStyle = "#fff"; g.shadowColor = "rgba(0,0,0,.7)"; g.shadowBlur = 5 * k; round(wx - 1.2, wy - 1.2, ww + 2.4, wt + 2.4, 2.5); g.stroke();
      // its place in the image
      const fx = x + x0 * s, fy = y + y0 * s, fw = CLOSE[0] * s, ft = CLOSE[1] * s;
      g.lineWidth = 1.6; round(fx - 1, fy - 1, fw + 2, ft + 2, 2); g.stroke();
      g.shadowBlur = 0; g.lineWidth = 1; g.strokeStyle = ink.dark ? "rgba(255,255,255,.4)" : "rgba(60,72,100,.6)"; g.beginPath();
      for (const [p, q] of small ? [[[fx, fy + ft], [zx + 4, zy]], [[fx + fw, fy + ft], [zx + zw - 4, zy]]] : [[[fx + fw + 1, fy - 1], [zx, zy + 4]], [[fx + fw + 1, fy + ft + 1], [zx, zy + zt - 4]]]) { g.moveTo(...p); g.lineTo(...q); }
      g.stroke();
      return bar(L);
    }
    // The 32 lanes as bars. Above each bar, there's the time in which its lane waits.
    function bar(L) {
      const [x, y, w, t] = B, d = w / 32;
      let more = false;
      for (let i = 0; i < 32; i++) {
        goal[i] = L.n[i] / L.most;
        const q = goal[i] - bars[i];
        if (Math.abs(q) > 0.002 && !reduced.matches && !document.hidden) { bars[i] += 0.24 * q; more = true; } else bars[i] = goal[i];
        const p = 2 * ((L.y + Math.floor(i / L.a)) * data.w + L.x + (i % L.a)), c = colour(L.n[i], data.data[p + 1], 0).map(Math.round), v = 1 - bars[i], X = x + i * d + 0.7, bw = d - 1.4, top = y + t * v;
        g.fillStyle = mode > 0.5 ? `rgb(${range(3, (z) => colours.wait[4 * Math.round(1023 * (1 - goal[i])) + z]).join()})` : ink.dark ? "rgba(148,163,184,.2)" : "rgba(100,116,139,.2)";
        if (v > 0.004) { round(X, y, bw, t * v - 0.6, [2, 2, 0, 0]); g.fill(); }
        const busy = L.n[i] >= LIMIT && mode < 0.5 ? "#000" : mode > 0.5 ? (ink.dark ? "#1b2140" : "#b9c4d8") : `rgb(${(mode > 0 ? range(3, (z) => colours.steps[4 * Math.round((data.data[p + 1] / 65535) * 1023) + z]) : c).join()})`;
        g.fillStyle = busy; round(X, top, bw, Math.max(1, t - t * v), v > 0.004 ? 0 : [2, 2, 0, 0]); g.fill();
        if (mode < 0.5) { g.lineWidth = 0.8; g.strokeStyle = ink.dark ? "rgba(255,255,255,.42)" : "rgba(30,41,70,.42)"; g.stroke(); }
      }
      g.fillStyle = ink.mute; g.fillRect(x, y + t + 1.5, w, 1);
      return more;
    }

    /* --- texts */
    let said = "";
    function words() {
      const L = data && !trip ? look() : null, T = (k, x, y, s, m) => ({ k, t: "text", x, y, s, a: "start", f: 12, ...m }), [zx, zy, zw, zt] = Z, [bx, by, bw, bt] = B, list = [];
      if (L) list.push(T("z", zx, zy - 12, small ? "the warps here" : "the warps in this part of the image", { c: "is-strong" }), T("b", bx, by - 12, "the bright warp", { c: "is-strong" }), T("m", bx + bw, by - 12, `${comma(L.most)} steps`, { a: "end", c: "is-num" }),
        T("l0", bx, by + bt + 13, "0", { f: 11 }), T("l1", bx + bw, by + bt + 13, "31", { a: "end", f: 11 }), T("l", bx + bw / 2, by + bt + 13, "lane", { a: "middle", f: 11 }), ...(small ? [T("p", zx, zy + zt + 42, fixed(L.share, 2), { f: 27, c: "is-num is-strong" }), T("q", zx, zy + zt + 66, "of the lane steps of the", {}), T("q2", zx, zy + zt + 82, "bright warp are useful", {})] : []));
      board.draw(list, true);
      show([...(small ? [["pixels", data ? `${comma(data.w)} \u00d7 ${comma(data.h)}` : "\u2013"]] : [["busy lanes in this warp", L ? fixed(L.share, 2) : "\u2013"]]), [small ? "busy lanes" : "in the whole image", share != null && !trip ? fixed(share, 2) : "\u2013"], ...(data && !small ? [["pixels", `${comma(data.w)} \u00d7 ${comma(data.h)}`]] : [])]);
      const text = trip ? (wish ? "Your own GPU computes every pixel of this flight. The brighter a pixel is, the longer its lane waits." : "Your own GPU computes every pixel of this flight. The black points belong to the Mandelbrot set, and reach the limit of 2,000 steps.")
        : !data ? "The steps of all pixels are being counted." : wish ? "The brighter a pixel is, the longer its lane **waits** for the slowest pixel of the warp. The lane of a dark pixel is busy all the time."
        : where === "far" ? "Outside of the set, neighbouring pixels take almost the same number of steps. Nearly all lanes are **busy until the end** of their warp."
        : where === "all" ? "Inside the set, all pixels take 2,000 steps, and far outside, they only take a few. The lanes **only wait near the border**."
        : share == null ? "A lane computes one pixel, and the warp is only done when its slowest pixel is done."
        : !dev && where ? `A lane computes one pixel, and the warp is only done when its slowest pixel is done. Here, **only ${fixed(share, 2)} of all lane steps** are useful. (The image of the chapter has more pixels.)`
        : `A lane computes one pixel, and the warp is only done when its slowest pixel is done. In this image, **${share < 0.7 ? "only " : ""}${fixed(share, 2)} of all lane steps** are useful.`;
      if (text !== said) ui.setCaption((said = text));
    }

    /* --- the loop */
    function step(now) {
      if (trip) {
        const q = clamp((now - trip.begin) / trip.time, 0, 1);
        cam = q === 1 ? { ...trip.to } : trip.way(0.5 - 0.5 * Math.cos(Math.PI * q));
        dirty = 1;
        if (q === 1) { trip = null; words(); }
      }
      if (mode !== wish) mode = reduced.matches || Math.abs(mode - wish) < 0.04 ? wish : mode + Math.sign(wish - mode) * 0.07;
      const full = size(), moving = trip || moved;
      if (dirty) {
        if (dev) {
          const quick = !moving || (dev.speed && dev.speed < 26) ? full : [960, 540];
          dev.run(cam, ...quick);
          shot++;
          if (!trip) dev.ask();
          dirty = quick === full ? 0 : moving ? 0 : 1;
        } else { const [w, t] = full; job = countSlowly(cam, w, t, (data = { w, h: t, data: new Uint16Array(2 * w * t) }).data); share = null; dirty = 0; rough.width = w; rough.height = t; }
      }
      if (job) { const end = performance.now() + 9; let done = false; while (!done && performance.now() < end) done = job.next().done; if (done) { job = null; count(); words(); } sketch(); }
      const got = dev && dev.answer();
      if (got && !trip) { data = got; count(); words(); }
      const more = draw();
      return more || trip || job || dirty || mode !== wish || (dev && dev.waiting);
    }
    // The picture of the CPU.
    function sketch() {
      const { w, h: t, data: d } = data, image = new ImageData(w, t), px = image.data, [a, b] = SHAPES[shape], m = mode;
      let most = 1;
      for (let y = 0; y < t; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, n = d[2 * i], s = 4 * Math.round((d[2 * i + 1] / 65535) * 1023);
        if (m && x % a === 0) { most = 1; const y0 = y - (y % b); for (let j = 0; j < b; j++) for (let k = 0; k < a; k++) most = Math.max(most, d[2 * ((y0 + j) * w + x + k)]); }
        const q = m ? 4 * Math.round(1023 * (1 - n / most)) : 0;
        for (let c = 0; c < 3; c++) px[4 * i + c] = (n >= LIMIT ? 0 : colours.steps[s + c]) * (1 - m) + (m ? colours.wait[q + c] * m : 0);
        px[4 * i + 3] = 255;
      }
      rough.getContext("2d").putImageData(image, 0, 0);
    }
    const tick = (now) => { running = false; if (step(now)) wake(); };
    const wake = () => { if (!running) { running = true; requestAnimationFrame(tick); } };
    // To another part of the plane. If it's far away, the way goes out first and then in again (van Wijk and Nuij, 2003).
    function travel(to, time = 0) {
      if (!dev || reduced.matches) { cam = { ...to }; dirty = 1; words(); wake(); return; }
      const a = { ...cam }, dx = to.x - a.x, dy = to.y - a.y, d = Math.hypot(dx, dy), r = Math.SQRT2;
      let way, S;
      if (d < 1e-7) { S = Math.log(to.w / a.w) / r; way = (q) => ({ x: a.x + q * dx, y: a.y + q * dy, w: a.w * Math.exp(r * q * S) }); }
      else {
        const lean = (w, sign) => { const b = (to.w ** 2 - a.w ** 2 + sign * 4 * d * d) / (4 * w * d); return -Math.asinh(b); }, r0 = lean(a.w, 1), r1 = lean(to.w, -1), c0 = Math.cosh(r0);
        S = (r1 - r0) / r;
        way = (q) => { const s = r * q * S + r0, u = (a.w / (2 * d)) * (c0 * Math.tanh(s) - Math.sinh(r0)); return { x: a.x + u * dx, y: a.y + u * dy, w: (a.w * c0) / Math.cosh(s) }; };
      }
      dev.drop();
      trip = { to, way, begin: performance.now(), time: time || clamp(560 * Math.abs(S), 420, 5200) };
      words(); wake();
    }
    // Each region begins with its own warp. In the whole set, it lies where the image of the chapter is.
    const fly = (key, time) => { where = key; touched = true; at = SPOTS[key]; travel(PLACES[key], time); };

    /* --- the reader */
    const free = () => { where = ""; touched = true; if (trip) { trip = null; } region.set(null); };
    function scale(q, [u, v] = [0.5, 0.5]) {
      const w = clamp(cam.w * q, 0.0006, 4), t = P[3] / P[2];
      cam = { x: cam.x + (u - 0.5) * (cam.w - w), y: cam.y + (v - 0.5) * t * (cam.w - w), w };
      free(); dirty = 1; words(); wake();
    }
    const spot = (el, e) => { const r = el.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 0.9999), clamp((e.clientY - r.top) / r.height, 0, 0.9999)]; };
    const point = (p) => { at = p; words(); wake(); }, fingers = new Map();
    let grab = null, active = false, rest = 0;
    const settle = () => { moved = false; dirty = 1; wake(); };
    hit.addEventListener("pointerdown", (e) => { if (e.button) return; fingers.set(e.pointerId, [e.clientX, e.clientY]); try { hit.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ } grab = { x: e.clientX, y: e.clientY, cam: { ...cam }, far: false }; active = true; board.wrap.focus({ preventScroll: true }); });
    hit.addEventListener("pointermove", (e) => {
      if (fingers.size === 2 && fingers.has(e.pointerId)) {
        const before = [...fingers.values()], d0 = Math.hypot(before[0][0] - before[1][0], before[0][1] - before[1][1]);
        fingers.set(e.pointerId, [e.clientX, e.clientY]);
        const after = [...fingers.values()], d1 = Math.hypot(after[0][0] - after[1][0], after[0][1] - after[1][1]), r = hit.getBoundingClientRect();
        moved = true; grab = null; scale(d0 / Math.max(1, d1), [((after[0][0] + after[1][0]) / 2 - r.left) / r.width, ((after[0][1] + after[1][1]) / 2 - r.top) / r.height]);
        return;
      }
      if (!grab) { if (e.pointerType === "mouse") point(spot(hit, e)); return; }
      const r = hit.getBoundingClientRect(), dx = e.clientX - grab.x, dy = e.clientY - grab.y;
      if (!grab.far && Math.hypot(dx, dy) < 5) return;
      if (!grab.far) { grab.far = true; hit.classList.add("is-held"); free(); }
      moved = true; dirty = 1;
      cam = { w: grab.cam.w, x: clamp(grab.cam.x - (dx / r.width) * grab.cam.w, -2.6, 1.4), y: clamp(grab.cam.y - (dy / r.width) * grab.cam.w, -1.7, 1.7) };
      words(); wake();
    });
    const release = (e) => { fingers.delete(e.pointerId); hit.classList.remove("is-held"); if (grab && !grab.far && e.type === "pointerup") point(spot(hit, e)); grab = null; if (moved && !fingers.size) settle(); };
    hit.addEventListener("pointerup", release); hit.addEventListener("pointercancel", release);
    hit.addEventListener("wheel", (e) => { if (!active || e.ctrlKey) return; e.preventDefault(); moved = true; clearTimeout(rest); rest = setTimeout(settle, 160); scale(Math.exp(clamp(e.deltaY, -120, 120) * (e.deltaMode ? 0.05 : 0.0022)), spot(hit, e)); }, { passive: false });
    board.wrap.addEventListener("blur", () => { active = false; });
    // In the magnified part, a warp can be chosen exactly.
    const exact = (e) => { if (!close || !data) return; const [u, v] = spot(near, e); touched = true; pointAt(close[0] + Math.floor(u * CLOSE[0]), close[1] + Math.floor(v * CLOSE[1])); };
    const pointAt = (x, y) => point([(clamp(x, 0, data.w - 1) + 0.5) / data.w, (clamp(y, 0, data.h - 1) + 0.5) / data.h]);
    near.addEventListener("click", exact);
    for (const [q, name, text] of [[0.5, "Zoom in", "+"], [2, "Zoom out", "\u2212"]]) { const b = h("button", { type: "button", class: "own-button", "aria-label": name, title: name }, text); b.addEventListener("click", () => { const w = clamp((trip ? trip.to.w : cam.w) * q, 0.0006, 4); free(); travel({ x: cam.x, y: cam.y, w }, 420); }); zoom.append(b); }
    board.wrap.tabIndex = 0;
    board.wrap.setAttribute("role", "application");
    board.wrap.setAttribute("aria-label", "The image. The arrow keys choose the next warp, and with Shift they move the image. Plus and minus change its size.");
    board.wrap.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (e.target !== board.wrap || e.ctrlKey || e.metaKey || e.altKey || (!d && !"+-".includes(e.key))) return;
      e.preventDefault(); e.stopPropagation();
      if (!d) scale(e.key === "+" ? 0.8 : 1.25);
      else if (e.shiftKey) { free(); cam = { ...cam, x: cam.x + 0.1 * d[0] * cam.w, y: cam.y + 0.1 * d[1] * cam.w }; dirty = 1; words(); wake(); }
      else if (data) { const L = look(); pointAt(L.x + d[0] * L.a, L.y + d[1] * L.b); }
    });
    const T = tools(ui);
    T.toggle("Pixels of a warp", [["32", "32 \u00d7 1"], ["16", "16 \u00d7 2"], ["8", "8 \u00d7 4"]], shape, (v) => { shape = v; if (data && !job) count(); if (!dev && data) sketch(); words(); wake(); });
    T.toggle("Colour", [["0", "Steps"], ["1", "Lanes that wait"]], "0", (v) => { wish = Number(v); words(); if (!dev) { mode = wish; if (data) sketch(); } wake(); });
    region = T.toggle("Region", [["border", "At the border"], ["far", "Outside"], ["all", "The whole set"]], "border", (key) => fly(key));

    const fit = () => { const w = Math.max(2, Math.round(own.clientWidth * Math.min(2, devicePixelRatio || 1))), t = Math.round((w * H) / W); if (canvas.width !== w || canvas.height !== t) { canvas.width = w; canvas.height = t; } inks(); wake(); };
    new ResizeObserver(fit).observe(own);
    new MutationObserver(fit).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    // On paper, everything has to be there at once.
    V.onPaper(() => { if (trip) { cam = { ...trip.to }; dirty = 1; } trip = null; mode = wish; if (dev) { if (dirty || !data) { dev.run(cam, ...size()); shot++; dev.ask(); dirty = 0; } const got = dev.answer(true); if (got) data = got; } else { if (dirty || !data) { const [w, t] = size(); job = countSlowly(cam, w, t, (data = { w, h: t, data: new Uint16Array(2 * w * t) }).data); rough.width = w; rough.height = t; dirty = 0; } if (job) while (!job.next().done); job = null; sketch(); } count(); words(); fit(); for (let i = 0; i < 32; i++) bars[i] = look().n[i] / look().most; draw(); }, true);
    words(); fit();
    // The figure begins with the whole set, and flies to the region of the chapter.
    if (dev && !reduced.matches) { cam = { ...PLACES.all }; onView(fig, () => { if (touched) return; if (dev && dev.speed < 400) travel(PLACES.border, 5200); else { cam = { ...PLACES.border }; dirty = 1; words(); wake(); } }); }
  });

  /* ------------------------------------------------------------ lane-refill */
  /* 96 pixels that lie next to each other in the image of the chapter, and one warp with 16 lanes that computes them. In the first
     version, each thread has one pixel. In the second one, a lane that is done takes the next pixel from the counter, but the
     lanes only look for new work after a round of k steps. */
  const PIXELS = [[480, 748], [1664, 1036], [0, 47], [800, 1061], [544, 313], [608, 891]], STEP_COST = 10, TAKE_COST = 45;
  function pixelSteps(x, y) {
    const a = -0.7485 + x * 1.5e-6, b = 0.095 + y * 1.5e-6;
    let p = 0, q = 0, n = 0;
    while (n < LIMIT && p * p + q * q <= 4) { [p, q] = [p * p - q * q + a, 2 * p * q + b]; n++; }
    return n;
  }
  function eachItsOwn(s, lanes) {
    const list = [], waits = [];
    let t = 0;
    for (let i = 0; i < s.length; i += lanes) {
      const part = s.slice(i, i + lanes), end = t + Math.max(...part);
      part.forEach((n, l) => { list.push({ p: i + l, l, from: t, to: t + n }); if (t + n < end) waits.push({ l, from: t + n, to: end }); });
      t = end;
    }
    return { list, waits, end: t, takes: [] };
  }
  function refilled(s, lanes, k) {
    const left = Array(lanes).fill(0), free = Array(lanes).fill(0), list = [], waits = [], takes = [];
    let t = 0, next = 0;
    for (;;) {
      const now = [];
      for (let l = 0; l < lanes && next < s.length; l++) if (!left[l]) { if (free[l] < t) waits.push({ l, from: free[l], to: t }); left[l] = s[next]; free[l] = t + s[next]; list.push({ p: next++, l, from: t, to: free[l] }); now.push(l); }
      if (now.length) takes.push({ t, lanes: now, next });
      const round = Math.max(...left.map((v) => Math.min(k, v)));
      if (!round) break;
      for (let l = 0; l < lanes; l++) left[l] -= Math.min(k, left[l]);
      t += round;
    }
    free.forEach((from, l) => { if (from < t) waits.push({ l, from, to: t }); });
    return { list, waits, end: t, takes };
  }

  register("lane-refill", (fig) => {
    const LANES = 16, N = 96, PARTS = 24, KS = [1, 2, 4, 8, 16, 32, 64];
    let k = 16, set = 0, player = null, s = [], one = null, all = null, own = false;
    const ui = frame(fig, { title: "16 lanes and 96 pixels" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 592 : 428, board = new Board(ui, W, H), show = facts(ui.stage);
    const TOP = 66, TALL = small ? 316 : 324, D = small ? 11.2 : 17.6, A = small ? 46 : 50, B = small ? 246 : 364, wide = D * LANES, C = small ? { x: 62, y: 458, w: 340, h: 82 } : { x: 706, y: 92, w: 140, h: 150 };
    const total = () => s.reduce((a, b) => a + b, 0), shareOf = (r) => total() / (LANES * r.end), cost = (r, takes) => STEP_COST * r.end + TAKE_COST * takes;
    function compute() {
      const [x, y] = PIXELS[set];
      s = range(N, (i) => pixelSteps(x + i, y));
      one = eachItsOwn(s, LANES);
      all = Object.fromEntries(KS.map((q) => [q, refilled(s, LANES, q)]));
    }
    compute();
    const colour = (n) => clamp(Math.log(n / 40) / Math.log(900 / 40), 0, 1);
    function draw(f, instant) {
      const T = one.end, now = (T * f.t) / PARTS, before = (T * Math.max(0, f.t - 1)) / PARTS, still = instant || f.still, pace = 0.42 / speed(player), Y = (t) => TOP + (TALL * t) / T, L = [], two = all[k];
      const after = (t) => Math.max(0, (t - before) / (now - before || 1)) * pace, grow = (a, b) => (still ? {} : { delay: after(Math.max(a, before)), time: Math.max(0.02, after(b) - after(Math.max(a, before))), ease: "lin" });
      const text = (key, x, y, str, more) => L.push({ k: key, t: "text", x, y, s: str, a: "start", f: 12, ...more });
      // The time goes down.
      const step = T > 2000 ? 500 : 250;
      const label = now >= two.end ? Y(two.end) + (small ? 14 : 17) : -99;      // no line goes through the number at the end of the right version
      for (let t = 0; t <= T; t += step) { L.push({ k: `g${t}`, t: "line", x: A - 4, y: Y(t), x2: (Math.abs(Y(t) - label) < 10 ? A : B) + wide + 4, y2: Y(t), c: "is-hair is-grid" }); text(`gt${t}`, A - 9, Y(t), comma(t), { a: "end", c: "is-tick" }); }
      if (!small) text("steps", A - 9, TOP - 20, "steps", { a: "end", f: 11 });
      text("n0", A, small ? 20 : 26, "one pixel for each thread", { c: "is-strong", f: small ? 11.5 : 13 });
      text("n1", B, small ? 20 : 26, "a free lane takes a new pixel", { c: "is-strong", f: small ? 11.5 : 13 });
      const versions = [[one, A], [two, B]];
      versions.forEach(([r, x0], v) => {
        L.push({ k: `box${v}`, t: "area", x: x0 - 3, y: TOP - 3, w: wide + 6, h: TALL + 6, r: 5, c: "is-soft" });
        const X = (l) => x0 + D * (l + 0.5), w = D - 1.6;
        r.waits.forEach((q, i) => { if (q.from >= now) return; const b = Math.min(q.to, now); L.push({ k: `w${v}-${i}`, t: "cell", x: X(q.l), y: (Y(q.from) + Y(b)) / 2, w, h: Math.max(0.6, Y(b) - Y(q.from)), r: 1.5, c: "is-c7 is-f bd-flat", o: 0.32, g: 0, z: 0, start: [X(q.l), Y(q.from), w, 0], ...grow(q.from, b) }); });
        for (const q of r.list) {
          if (q.from >= now) continue;
          const b = Math.min(q.to, now), h = Math.max(0.8, Y(b) - Y(q.from) - 1);
          L.push({ k: `p${v}-${q.p}`, t: "cell", x: X(q.l), y: Y(q.from) + 0.5 + h / 2, w, h, r: 2, v: colour(s[q.p]), s: h > 12.4 && !small ? q.p : null, f: 10.5, c: "is-f", g: 0, z: 0.3, start: [X(q.l), Y(q.from), w, 0], ...grow(q.from, b) });
          if (v && q.from > 0) L.push({ k: `m${q.p}`, t: "cell", x: X(q.l), y: Y(q.from), w: w + 1, h: 1.8, r: 1, c: "is-c0 is-f bd-flat", g: 0.5, z: 0, ...(still ? {} : { delay: after(q.from), time: 0.01, start: [X(q.l), Y(q.from), 0, 1.8] }) });
        }
        // The present moment. The line stops when all pixels of this version are done.
        if ((still ? now : before) < r.end) { const y = Y(Math.min(now, r.end)); L.push({ k: `now${v}`, t: "line", x: x0 - 5, y, x2: x0 + wide + 5, y2: y, c: "is-cur is-bold", g: 0.2, ...(still || !now ? {} : { time: Math.max(0.02, after(Math.min(now, r.end))), ease: "lin" }) }); }
        if (now >= r.end) { const last = v ? r.end : T; L.push({ k: `e${v}`, t: "line", x: x0 - 5, y: Y(last), x2: x0 + wide + 5, y2: Y(last), c: v ? "is-ok is-bold" : "is-strong is-bold", g: v ? 0.3 : 0, ...(still ? {} : { delay: after(r.end) }) }); text(`et${v}`, x0 + wide / 2, Y(last) + (small ? 14 : 17), `${comma(r.end)} steps`, { a: "middle", f: small ? 12.5 : 14, c: "is-strong", ...(still ? {} : { delay: after(r.end) }) }); }
      });
      // The counter in the memory of the GPU. Many lanes use it, so it's changed with an atomic operation.
      const taken = two.list.filter((q) => q.from < now || (!now && !q.from)).length, fresh = two.takes.some((q) => q.t >= before && q.t < now && q.t > 0), cx = B + wide - (small ? 18 : 22);
      if (!small) text("ct", cx - 30, 47, "next pixel", { a: "end", f: 11.5 }); else text("ct", cx - 24, 42, "next pixel", { a: "end", f: 10.5 });
      L.push({ k: "counter", t: "cell", x: cx, y: small ? 42 : 47, w: small ? 36 : 44, h: small ? 20 : 24, r: 6, s: taken >= N ? "\u2013" : taken, f: 13, c: `is-c0 ${fresh ? "is-f" : ""}`, g: fresh ? 0.6 : 0.12 });

      // What one round costs, for each length of a round.
      const costs = KS.map((q) => cost(all[q], all[q].takes.length)), low = Math.floor(Math.min(...costs) / 500 - 0.6) * 500, high = Math.ceil(Math.max(...costs) / 500 + 0.4) * 500, unit = high - low > 3200 ? 1000 : 500, ch = chart({ ...C, xs: [0, 6], ys: [low, high], xt: range(7), xf: (i) => KS[i], yt: range(Math.floor(high / unit) - Math.ceil(low / unit) + 1, (i) => (Math.ceil(low / unit) + i) * unit), yf: comma });
      L.push(...ch.shapes);
      text("cn", C.x - (small ? 52 : 44), C.y - (small ? 18 : 38), small ? "instructions of the warp (right version)" : "instructions of the warp", { c: "is-strong" }); if (!small) text("cn2", C.x - 44, C.y - 21, "in the right version", { f: 11.5 });
      text("cx", C.x + C.w / 2, C.y + C.h + 31, "steps in a round", { a: "middle", f: 11.5 });
      const pts = costs.map((c, i) => [ch.X(i), ch.Y(c)]);
      L.push(...curve("cc", pts, "is-c5", { w: 2.4, g: 0 }), ...pts.map(([x, y], i) => ({ k: `k${KS[i]}`, t: "dot", x, y, r: KS[i] === k ? 7 : 4.5, c: `${KS[i] === k ? "is-cur is-f" : "is-c5 is-f"} is-pick`, g: KS[i] === k ? 0.5 : 0, z: 0.6, say: `${KS[i]} steps in a round, ${comma(costs[i])} instructions` })));
      if (!small) [["In this model, a step has 10", 0], ["instructions, and it takes 45", 1], ["to get new pixels. The left", 2], [`version needs ${comma(cost(one, one.list.length / LANES))}.`, 3]].forEach(([str, i]) => text(`cm${i}`, C.x - 44, C.y + C.h + 66 + 17 * i, str, { f: 11.5 }));
      board.draw(L, instant);
      const both = (a, b) => `${a} \u2192 ${b}`;
      show([["steps of the warp", both(comma(one.end), comma(two.end))], ["busy lanes", both(fixed(shareOf(one), 2), fixed(shareOf(two), 2))], [small ? "taken together" : "pixels that are taken together", fixed(N / two.takes.length, 1)]]);
      ui.setCaption(words(f));
    }
    const words = (f) => {
      const two = all[k], now = (one.end * f.t) / PARTS;
      if (f.own) return k === 1 ? "A lane that looks for new work after every step never waits. However, the warp then often takes a single pixel at a time, which costs **more instructions**." : k >= 32 ? `The lanes only look for new work every ${k} steps, and wait longer. The warp needs more steps, but **more lanes** take a pixel together.` : `The lanes look for new work every ${k} steps. The warp needs **${comma(two.end)} steps**, compared with ${comma(one.end)} for one pixel per thread.`;
      if (!f.t) return "One warp with 16 lanes computes 96 neighbouring pixels of the image. Every bar is a pixel, and its length is the number of its steps.";
      if (now < two.end) return "On the left, the lanes wait for the longest pixel before 16 new ones begin. On the right, a free lane **takes the next pixel** from the counter.";
      if (f.t < PARTS) return k === 1 ? "The right version **is done**. Its lanes look for new work after every step, and only wait at the end." : `The right version **is done**. The small grey pieces are still there, since its lanes only look for new work every ${k} steps.`;
      return `With new work for free lanes, the warp needs **${comma(two.end)} steps** rather than ${comma(one.end)}. Its lanes are busy in ${Math.round(100 * shareOf(two))} % of the lane steps, compared with ${Math.round(100 * shareOf(one))} % on the left.`;
    };
    const make = (mine) => range(PARTS + 1, (t) => ({ t, own: mine, still: mine && t === PARTS, hold: t ? (t === PARTS ? 4 : 1) : 8 }));
    player = film(fig, make(false), 420, draw, words);
    const T = tools(ui);
    const rounds = T.slider("Steps in a round", { min: 0, max: 6, value: 4, format: (v) => String(KS[v]) }, (v) => { k = KS[v]; mine(); });
    T.button("Other pixels", () => { set = (set + 1) % PIXELS.length; compute(); own = false; player.touched = true; replay(player, make(false)); });
    board.pick((key) => { const m = /^k(\d+)$/.exec(key); if (m) { k = Number(m[1]); rounds.set(KS.indexOf(k)); mine(); } });
    function mine() { own = true; player.touched = true; swap(player, make(own)); }
    if (reduced.matches) player.go(PARTS, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ sm-fit */
  /* Four things can run out when blocks start in an SM: the places for warps, the places for blocks, the registers of the four
     parts, and the shared memory. These are the rules of the chapter. */
  const SMS = { turing: { name: "Turing", warps: 32, blocks: 16, shared: 65536, unit: 256 }, ampere: { name: "Ampere", warps: 64, blocks: 32, shared: 167936, unit: 128 }, blackwell: { name: "Blackwell", warps: 64, blocks: 32, shared: 233472, unit: 128 } }, PART = 16384;
  function blocksThatFit({ threads, regs, shared }, sm) {
    const W = Math.ceil(threads / 32), r = 8 * Math.ceil(regs / 8), inPart = Math.floor(PART / (32 * r)), bytes = sm.unit * Math.ceil(shared / sm.unit);
    const each = [Math.floor(sm.warps / W), sm.blocks, Math.floor((4 * inPart) / W), bytes ? Math.floor(sm.shared / bytes) : Infinity];
    return { W, r, inPart, bytes, each, n: Math.min(...each) };
  }

  register("sm-fit", (fig) => {
    const HUES = [5, 1, 2, 3, 6], ui = frame(fig, { title: "The blocks in an SM" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 514 : 388, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { sm: [8, 44, 414, 282], part: 80, x0: 16, boxW: 74, top: 88, tall: 196, pw: 18, rx: 27, rw: 40, sx: 342, sw: 70 } : { sm: [12, 50, 590, 326], part: 116, x0: 26, boxW: 106, top: 98, tall: 246, pw: 26, rx: 44, rw: 52, sx: 500, sw: 86 };
    let kernel = { threads: 256, regs: 16, shared: 0 }, sm = SMS.turing, player = null, controls = null;
    const tone = (b) => `is-c${HUES[b % HUES.length]}`;
    function draw(f, instant) {
      const { kernel: K, sm: S } = f, R = blocksThatFit(K, S), n = Math.min(f.n, R.n), full = f.full, L = [], rows = S.warps / 4, limit = (i) => full && R.each[i] === R.n, T = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m });
      const px = (p) => G.x0 + p * G.part, rowY = (s) => G.top + ((s + 0.5) * G.tall) / rows, seg = (32 * R.r * G.tall) / PART, sig = `${K.threads}-${K.regs}-${K.shared}-${S.name}`;
      const [qx, qy] = small ? [58, 20] : [84, 24], bounce = full && f.t;
      // The blocks that wait outside.
      T("wait", small ? 10 : 14, qy, small ? "waiting" : "waiting", { c: "is-strong" });
      range(4, (i) => n + i).forEach((b, i) => L.push({ k: `q${b}`, t: "cell", x: qx + (small ? 16 : 20) + i * (small ? 34 : 44), y: qy + (f.trial && !i ? (small ? 11 : 13) : 0), ...(f.trial && !i ? { time: 0.42, ease: "in" } : bounce && !i ? { time: 0.5, ease: "out" } : {}), w: small ? 28 : 38, h: 24, r: 6, s: b, f: 13, c: `${tone(b)} ${bounce && !i ? "is-f" : ""}`, o: i === 3 ? 0.35 : i === 2 ? 0.65 : 1, g: bounce && !i ? 0.4 : 0 }));
      const why = R.n ? ["all places for warps are taken", `there are ${S.blocks} blocks already`, "not enough registers in a part", "not enough shared memory"][R.each.indexOf(R.n)] : "it needs too many registers";
      if (full) T("why", qx + (small ? 154 : 196), qy, small ? why.replace("all places for warps are taken", "no places for its warps").replace(" in a part", "") : `block ${n} has to wait: ${why}`, { c: "is-strong", f: small ? 11.5 : 13 });
      // The SM and its parts.
      const [sx, sy, sw, sh] = G.sm;
      L.push({ k: "sm", t: "area", x: sx, y: sy, w: sw, h: sh, r: 14, c: limit(1) ? "is-c0 is-line" : "" });
      const ty = sy + (small ? 12.5 : 16);
      T("sm-t", sx + (small ? 9 : 14), ty, `SM (${S.name})`, { c: "is-strong", f: small ? 12 : 13 }); T("sm-n", sx + sw - (small ? 9 : 14), ty, `${n} ${n === 1 ? "block" : "blocks"}, ${comma(n * K.threads)} threads`, { a: "end", f: 12, c: limit(1) ? "is-num" : "" });
      for (let p = 0; p < 4; p++) {
        const x = px(p);
        L.push({ k: `part${p}`, t: "area", x: x - 5, y: G.top - 22, w: G.boxW, h: G.tall + (small ? 58 : 48), r: 8 });
        T(`pt${p}`, x + G.boxW / 2 - 5, G.top - 11, `part ${p}`, { a: "middle", f: 11 });
        T(`pw${p}`, small ? x + 1 : x + 3 + G.pw / 2, G.top + G.tall + 11, "warps", { a: small ? "start" : "middle", f: 10.5 }); T(`pr${p}`, small ? x + G.boxW - 9 : x + G.rx + G.rw / 2, G.top + G.tall + (small ? 25 : 11), "registers", { a: small ? "end" : "middle", f: 10.5 });
        for (let s = 0; s < rows; s++) L.push({ k: `h${p}-${s}-${rows}`, t: "cell", x: x + 3 + G.pw / 2, y: rowY(s), w: G.pw, h: G.tall / rows - (rows > 8 ? 2 : 3), r: rows > 8 ? 3 : 5, c: limit(0) ? "is-c0 is-slot" : "is-slot", g: 0 });
        L.push({ k: `reg${p}`, t: "area", x: x + G.rx, y: G.top, w: G.rw, h: G.tall, r: 4, c: limit(2) ? "is-c0 is-line" : "" });
        const rest = G.tall - R.inPart * seg;
        if (limit(2) && rest > 3) L.push({ k: `rest${p}`, t: "area", x: x + G.rx + 1.5, y: G.top + R.inPart * seg + 1, w: G.rw - 3, h: rest - 2.5, r: 3, c: "is-c0 is-soft" });
      }
      L.push({ k: "shared", t: "area", x: G.sx, y: G.top, w: G.sw, h: G.tall, r: 6, c: limit(3) ? "is-c0 is-line" : "is-c2 is-line", o: limit(3) ? 1 : 0.55 });
      T("sh-t", G.sx + G.sw / 2, G.top - 11, small ? "shared" : "shared memory", { a: "middle", f: 11 }); T("sh-u", G.sx + G.sw / 2, G.top + G.tall + 11, `${S.shared / 1024} KB`, { a: "middle", f: 10.5 });
      const part = (R.bytes * G.tall) / S.shared;
      // The blocks. The warps of all blocks go to the parts in turn.
      for (let b = 0; b < n; b++) {
        const fresh = !instant && b >= (f.old || 0), from = { delay: 0, time: 0.6, ease: "io" }, x1 = qx + (small ? 16 : 20) + (b - (f.old || 0)) * (small ? 34 : 44);
        for (let w = 0; w < R.W; w++) {
          const i = b * R.W + w, p = i % 4, s = Math.floor(i / 4), wait = 0.5 * (w / Math.max(8, R.W));
          L.push({ k: `w${sig}-${b}-${w}`, t: "cell", x: px(p) + 3 + G.pw / 2, y: rowY(s), w: G.pw, h: G.tall / rows - (rows > 8 ? 2 : 3), r: rows > 8 ? 3 : 5, s: rows > 8 && small ? null : b, f: rows > 8 ? 10.5 : 11, c: `${tone(b)} is-f`, g: 0.05, z: 0.4, ...(fresh ? { start: [x1, qy, 6, 6], ...from, delay: wait } : {}) });
          L.push({ k: `r${sig}-${b}-${w}`, t: "cell", x: px(p) + G.rx + G.rw / 2, y: G.top + (s + 0.5) * seg, w: G.rw - 5, h: Math.max(1.5, seg - (seg > 14 ? 2 : 1)), r: Math.min(4, seg / 3), s: seg > 24 && !small ? comma(32 * R.r) : null, f: 10.5, c: `${tone(b)} is-f`, g: 0, z: 0.25, ...(fresh ? { start: [px(p) + 3 + G.pw / 2, rowY(s), 4, 2], ...from, delay: 0.4 + wait, time: 0.45 } : {}) });
        }
        if (R.bytes) L.push({ k: `s${sig}-${b}`, t: "cell", x: G.sx + G.sw / 2, y: G.top + (b + 0.5) * part, w: G.sw - 6, h: Math.max(1.5, part - (part > 14 ? 2 : 1)), r: Math.min(5, part / 3), s: part > 17 ? comma(R.bytes) : null, f: small ? 10.5 : 11, c: `${tone(b)} is-f`, g: 0, z: 0.25, ...(fresh ? { start: [x1, qy, 6, 4], ...from, delay: 0.3 } : {}) });
      }
      const left = S.shared - R.n * R.bytes, y3 = G.top + R.n * part;
      if (limit(3) && G.tall - R.n * part > 3) L.push({ k: "rest-s", t: "area", x: G.sx + 2, y: y3 + 1, w: G.sw - 4, h: G.tall - R.n * part - 3, r: 4, c: "is-c0 is-soft" }, ...(G.tall - R.n * part > 20 ? [{ k: "rest-st", t: "text", x: G.sx + G.sw / 2, y: y3 + (G.tall - R.n * part) / 2, s: `${comma(left)} left`, f: 10.5 }] : []));
      // Four meters, one for each of the things that can run out.
      const names = ["places for warps", "places for blocks", "registers", "shared memory"], sums = [`${S.warps} / ${R.W}`, `at most ${S.blocks}`, `4 \u00b7 ${R.inPart} warps / ${R.W}`, R.bytes ? `${comma(S.shared)} / ${comma(R.bytes)}` : "not used"];
      names.forEach((name, i) => {
        const x = small ? 10 + 212 * (i % 2) : 624, y = small ? 352 + 84 * (i >> 1) : 62 + 84 * i, w = small ? 196 : 222, v = R.each[i], mark = v === R.n, many = Math.min(v, S.blocks), d = Math.min(11, w / S.blocks);
        T(`m${i}`, x, y, name, { c: mark ? "is-strong" : "", f: 12.5 });
        L.push({ k: `v${i}`, t: "text", x: x + w, y: y + 5, s: v === Infinity ? "\u2013" : v, a: "end", f: 21, c: mark ? "is-num is-c0" : "is-num", o: mark ? 1 : 0.62 });
        T(`c${i}`, x, y + 18, sums[i], { c: "is-code", f: 11 });
        for (let q = 0; q < S.blocks; q++) L.push({ k: `d${i}-${q}-${S.blocks}`, t: "cell", x: x + d * (q + 0.5), y: y + 37, w: d - 2, h: 11, r: 2, c: q < n && q < many ? `${mark && full ? "is-c0" : "is-c7"} is-f` : q < many ? (mark ? "is-c0" : "is-c7") : "is-slot", o: q < many ? 1 : 0.4, g: 0, z: 0 });
      });
      board.draw(L, instant);
      show([["blocks", n], ["threads", comma(n * K.threads)], [small ? "warps" : "places for warps in use", `${n * R.W} of ${S.warps}`]]);
      ui.setCaption(words(f));
      if (controls) { controls.t.set(String(K.threads)); controls.r.set(K.regs); controls.s.set(K.shared); }
    }
    function words(f) {
      const { kernel: K, sm: S } = f, R = blocksThatFit(K, S), n = Math.min(f.n, R.n), used = n * R.W, half = used * 2 === S.warps, empty = S.warps - used, limit = R.each.indexOf(R.n), round = R.r === K.regs ? "" : `The ${K.regs} registers are rounded up to ${R.r}. `, rest = half ? "Half of the places for warps stay empty." : `${empty} places for warps stay empty.`;
      if (!R.n) return "This block **can't run** at all, since its warps need more registers than the SM has.";
      if (!f.full) return n ? "A block takes up places for its warps, registers in the four parts, and a piece of the shared memory if the kernel uses it." : `A block with ${comma(K.threads)} threads consists of ${plural(R.W, "warp")}. A thread needs ${K.regs} registers${K.shared ? `, and the block needs ${comma(K.shared)} bytes of shared memory` : ""}.`;
      if (limit === 0) return `**${plural(n, "block")}** fit${n === 1 ? "s" : ""}, taking up all ${S.warps} places for warps. The SM ${empty ? "has" : "is full with"} ${comma(32 * used)} threads.`;
      if (limit === 1) return `An SM of this GPU can't hold more than **${S.blocks} blocks**, however small they are. ${rest}`;
      if (limit === 2) return `${round}${R.inPart === 1 ? "Only one warp fits" : `Only ${R.inPart} warps fit`} into a part, which leaves room for **${plural(n, "block")}**. ${rest}`;
      return `**${plural(n, "block")}** fit${n === 1 ? "s" : ""}, and then the shared memory isn't large enough for another one. ${rest}`;
    }
    const scene = (K, S) => { const { n } = blocksThatFit(K, S), by = Math.max(1, Math.ceil(n / 6)), list = [{ kernel: K, sm: S, n: 0, hold: 1.7 }]; for (let b = 0; b < n; b += by) list.push({ kernel: K, sm: S, n: Math.min(n, b + by), old: b }); return [...list, { kernel: K, sm: S, n, old: n, trial: true, hold: 0.5 }, { kernel: K, sm: S, n, old: n, full: true, t: 1, hold: 3.4 }]; };
    const FILM = [...scene({ threads: 256, regs: 16, shared: 0 }, SMS.turing), ...scene({ threads: 256, regs: 100, shared: 0 }, SMS.turing), ...scene({ threads: 128, regs: 16, shared: 20000 }, SMS.turing)];
    player = film(fig, FILM, 1250, draw, words);
    const T = tools(ui), mine = () => { player.touched = true; swap(player, scene({ ...kernel }, sm)); };
    controls = {
      t: T.toggle("Threads in a block", ["32", "64", "128", "256", "512", "1024"].map((v) => [v, comma(Number(v))]), "256", (v) => { take(); kernel.threads = Number(v); mine(); }),
      r: T.slider("Registers of a thread", { min: 8, max: 248, step: 4, value: 16 }, (v) => { take(); kernel.regs = v; mine(); }),
      s: T.slider(small ? "Shared memory" : "Shared memory of a block", { min: 0, max: 48000, step: 1000, value: 0, format: (v) => (v ? `${comma(v)} bytes` : "none") }, (v) => { take(); kernel.shared = v; mine(); }),
    };
    T.toggle("GPU", Object.entries(SMS).map(([k, v]) => [k, v.name]), "turing", (k) => { take(); sm = SMS[k]; mine(); });
    // The first change of the reader begins with the kernel that the film shows now.
    function take() { kernel = { ...player.frames[player.i].kernel }; }
    if (reduced.matches) player.go(6, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ block-barrier */
  /* Two warps with 8 lanes and an array in the shared memory. The height of a warp shows the line of the kernel where it is. Each line
     takes one step. If a warp reads a place in the same step or before the other one writes it, it gets the old value. */
  register("block-barrier", (fig) => {
    const N = 16, HALF = 8, OLD = [12, 5, 31, 8, 44, 19, 2, 27, 70, 3, 58, 16, 9, 35, 61, 24];
    let late = 1, by = 2, barrier = false, player = null, tool = null;
    const ui = frame(fig, { title: "Two warps and a barrier" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 462 : 392, board = new Board(ui, W, H), show = facts(ui.stage);
    const P = small ? { x: 17, d: 24, gap: 12, code: 14, y: [35, 92, 146, 200], copy: 272, out: 336, tl: [66, 404, 34], f: 11 } : { x: 318, d: 32, gap: 16, code: 24, y: [40, 100, 160, 220], copy: 292, out: 356, tl: [96, 304, 30], f: 12.5 };
    const X = (t) => P.x + P.d * (t + 0.5) + (t >= HALF ? P.gap : 0), tone = (t) => (t < HALF ? "is-c5" : "is-c1"), edge = [X(0) - P.d / 2 - 5, X(N - 1) + P.d / 2 + 5];
    // When the two warps write and read.
    function plan(late, by, barrier) {
      const start = [late === 0 ? by : 0, late === 1 ? by : 0], write = start, read = start.map((s) => (barrier ? Math.max(...start) + 1 : s + 1)), value = range(N, (t) => { const from = (t + 1) % N, w = t < HALF ? 0 : 1, other = from < HALF ? 0 : 1; return write[other] < read[w] ? from * from : OLD[from]; });
      return { write, read, value, end: Math.max(...read) + 1, wrong: range(N).filter((t) => value[t] !== ((t + 1) % N) ** 2) };
    }
    function draw(f, instant) {
      const { late: l, by: b, barrier: on, s } = f, R = plan(l, b, on), L = [], T = (k, x, y, str, m) => L.push({ k, t: "text", x, y, s: str, a: "start", f: 12, ...m });
      const level = [0, 1].map((w) => (s < R.write[w] ? 0 : s === R.write[w] ? 1 : s < R.read[w] ? 2 : 3)), waiting = on && [0, 1].some((w) => level[w] === 2), passed = on && s >= Math.max(...R.write) + 1;
      // The three lines of the kernel, and the barrier across the picture.
      const lines = [null, "copy[t] = t * t;", "__syncthreads();", "out[t] = copy[(t + 1) % 16];"];
      lines.forEach((str, i) => {
        if (!str) { if (!small) T("begin", P.code, P.y[0], "before the kernel writes", { f: 12 }); return; }
        const here = level.includes(i), off = i === 2 && !on, y = small ? P.y[i] - 23 : P.y[i];
        if (!small) L.push({ k: `lb${i}`, t: "area", x: P.code - 10, y: y - 14, w: 252, h: 28, r: 7, c: here && !off ? "is-cur" : "is-soft", o: off ? 0.35 : 1 });
        T(`line${i}`, P.code, y, str, { c: `is-code ${here && !off ? "is-strong" : ""}`, f: P.f, o: off ? 0.72 : 1 });
        if (i === 2) { if (on) L.push({ k: "gate", t: "line", x: edge[0], y: P.y[2] + (small ? 17 : 22), x2: edge[1], y2: P.y[2] + (small ? 17 : 22), c: passed ? "is-ok is-dash" : "is-c0 is-wide", g: waiting ? 0.5 : 0.1, o: passed ? 0.7 : 1 }); if (off) T("off", P.code + (small ? 116 : 136), y, "(missing)", { f: small ? 11 : 11.5, o: 0.9 }); }
        else L.push({ k: `lv${i}`, t: "line", x: edge[0], y: P.y[i] + (small ? 17 : 22), x2: edge[1], y2: P.y[i] + (small ? 17 : 22), c: "is-hair is-grid" });
      });
      // The arrays: copy is in the shared memory of the block, out in the memory of the GPU.
      L.push({ k: "mem", t: "area", x: edge[0] - 2, y: P.copy - (small ? 19 : 21), w: edge[1] - edge[0] + 4, h: small ? 38 : 42, r: 8, c: "is-c2 is-line" });
      T("copy-t", small ? P.code : edge[0] - 12, small ? P.copy - 30 : P.copy, small ? "copy (shared memory)" : "copy", { a: small ? "start" : "end", c: "is-code", f: P.f }); T("out-t", small ? P.code : edge[0] - 12, small ? P.out + 26 : P.out, "out", { a: small ? "start" : "end", c: "is-code", f: P.f });
      for (let t = 0; t < N; t++) {
        const w = t < HALF ? 0 : 1, done = s >= R.write[w], now = s === R.write[w], c = small ? 22 : 28;
        L.push({ k: `c${t}`, t: "cell", x: X(t), y: P.copy, w: c, h: small ? 22 : 26, r: 5, s: done ? null : OLD[t], f: small ? 10.5 : 11.5, c: "is-ghost", g: 0 });
        if (done) L.push({ k: `n${t}`, t: "cell", x: X(t), y: P.copy, w: c, h: small ? 22 : 26, r: 5, s: t * t, f: small ? 10.5 : 11.5, c: `${tone(t)} is-f`, g: now ? 0.3 : 0.05, ...(now ? { start: [X(t), P.y[1], c * 0.8, 14], time: 0.55, ease: "in", delay: 0.42 + 0.02 * (t % HALF) } : {}) });
      }
      // Each thread reads the place of its right neighbour.
      for (let t = 0; t < N; t++) {
        const w = t < HALF ? 0 : 1, from = (t + 1) % N, has = s >= R.read[w], now = s === R.read[w], bad = R.wrong.includes(t), c = small ? 22 : 28, head = small ? 6 : 7, d = now ? { delay: 0.45 + 0.02 * (t % HALF), time: 0.4 } : {}, y1 = P.copy + (small ? 13 : 15), y2 = P.out - (small ? 13 : 16);
        L.push({ k: `o${t}`, t: "cell", x: X(t), y: P.out, w: c, h: small ? 22 : 26, r: 5, c: "is-slot", g: 0 });
        if (!has) continue;
        if (t === N - 1) L.push({ k: `a${t}`, t: "line", x: X(0) - 4, y: y1 + 3, x2: X(t) - 3, y2: y2 - 1, q: [(X(0) + X(t)) / 2, y1 + (y2 - y1) * 0.62], head, c: bad ? "is-bad is-bold" : tone(t), g: bad ? 0.5 : 0, o: bad ? 1 : 0.75, start: [X(0), y1], ...d });
        else L.push({ k: `a${t}`, t: "line", x: X(from) - 3, y: y1, x2: X(t) + 3, y2, head, c: bad ? "is-bad is-bold" : tone(t), g: bad ? 0.5 : 0, start: [X(from) - 3, y1], ...d });
        L.push({ k: `v${t}`, t: "cell", x: X(t), y: P.out, w: c, h: small ? 22 : 26, r: 5, s: R.value[t], f: small ? 10.5 : 11.5, c: bad ? "is-bad is-f" : tone(t), g: bad ? 0.6 : 0.05, ...(now ? { start: [X(from), P.copy, c * 0.8, 14], delay: 0.6 + 0.02 * (t % HALF), time: 0.42, ease: "io" } : {}) });
      }
      // The warps. A lane is bright when it works.
      for (const w of [0, 1]) {
        const y = P.y[level[w]], busy = s === R.write[w] || s === R.read[w], x0 = X(w * HALF) - P.d / 2 - 2;
        L.push({ k: `warp${w}`, t: "area", x: x0, y: y - (small ? 14 : 18), w: P.d * HALF + 4, h: small ? 28 : 36, r: 8, c: s < 0 ? "" : level[w] === 2 ? "is-c0 is-line" : "", time: 0.42, ease: "io" });
        for (let t = w * HALF; t < (w + 1) * HALF; t++) L.push({ k: `t${t}`, t: "cell", x: X(t), y, w: small ? 21 : 28, h: small ? 21 : 28, r: 5, s: t, f: small ? 10.5 : 12.5, c: busy ? `${tone(t)} is-f` : tone(t), g: busy ? 0.25 : 0, o: level[w] === 0 || level[w] === 2 ? 0.75 : 1, time: 0.42, ease: "io" });
        const note = level[w] === 2 ? "waits at the barrier" : level[w] === 0 && s >= 0 ? "is late" : "", beside = small && level[w] === 2;      // on a phone, the code is above the lanes
        if (note) T(`note${w}`, x0 + (P.d * HALF) / 2 + (beside ? (1 - 2 * w) * (P.d * HALF + P.gap) : 0), beside ? y : y - (small ? 22 : 27), `warp ${w} ${note}`, { a: "middle", f: small ? 11 : 12, c: "is-strong" });
      }
      // What both warps did in each step.
      const [tx, ty, td] = P.tl, steps = Math.max(5, R.end);
      if (!small) T("tl", P.code, ty - 27, "the steps of the two warps", { c: "is-strong" }); else T("tl", tx, ty - 18, "the steps of the two warps", { c: "is-strong", f: 11.5 });
      for (const w of [0, 1]) {
        T(`tw${w}`, tx - 10, ty + 28 * w + 8, `warp ${w}`, { a: "end", f: 11.5 });
        for (let i = 0; i < steps; i++) {
          const what = i === R.write[w] ? "write" : i === R.read[w] ? "read" : i > R.write[w] && i < R.read[w] ? "wait" : i < R.write[w] ? "late" : "", past = i <= s && what;
          const wide = small ? 62 : 34, bad = what === "read" && R.wrong.some((t) => (t < HALF ? 0 : 1) === w);
          L.push({ k: `s${w}-${i}`, t: "cell", x: tx + wide * (i + 0.5), y: ty + 28 * w + 8, w: wide - 3, h: 21, r: 4, s: past && what !== "late" ? what : null, f: small ? 11 : 10.5, c: past ? (what === "late" ? "is-ghost" : what === "wait" ? "is-c0" : bad ? "is-bad is-f" : `${w ? "is-c1" : "is-c5"} is-f`) : "is-slot", g: i === s && past ? 0.2 : 0, o: past ? 1 : 0.55 });
        }
      }
      board.draw(L, instant);
      const wrong = R.wrong.filter((t) => s >= R.read[t < HALF ? 0 : 1]).length;
      show([["step", s < 0 ? "\u2013" : Math.min(s, R.end - 1) + 1], ["wrong values", wrong], ["barrier", on ? "yes" : "no"]]);
      ui.setCaption(words(f));
      if (tool) { tool.late.set(String(l)); tool.by.set(b); tool.on.set(on ? "on" : "off"); }
      [late, by, barrier] = [l, b, on];
    }
    function words({ late: l, by: b, barrier: on, s }) {
      const R = plan(l, b, on), fast = 1 - l, reader = l ? 7 : 15, place = l ? 8 : 0, steps = plural(b, "step"), waits = on && [0, 1].some((w) => s > R.write[w] && s < R.read[w]);
      if (s < 0) return b ? (on ? `Warp ${l} is ${steps} late again, but this time there's a **barrier** between the two lines.` : `Now warp ${l} is ${steps} late. This can **always happen**, since the hardware decides which warp goes on.`) : "Every thread writes t \u00b7 t into its place of `copy`, and then reads the place of its right neighbour. The grey numbers are old values.";
      if (s >= R.end - 1) {
        if (R.wrong.length && R.read[fast] !== s) return `**A single value is wrong**, since thread ${reader} read \`copy[${place}]\` too early. Such a bug is easy to miss: when both warps are equally fast, there's no sign of it.`;
        if (!R.wrong.length) return on && b ? `All values are **right**. Warp ${fast} lost ${steps} at the barrier, but no thread can read a place too early any more.` : on ? "Both warps arrive at the barrier together. Nobody needs to wait, and all values are right." : "All values are right, since both warps were equally fast. But this was **only luck**: nothing in the code makes sure of it.";
      }
      if (waits) return `Warp ${fast} waits **at the barrier** until warp ${l} has written its values as well.`;
      if (s === R.read[fast] && R.wrong.length) return `Thread ${reader} reads \`copy[${place}]\` before thread ${place} has written its value, and gets the **old value ${OLD[place]}** rather than ${place * place}.`;
      return s === 0 ? (b ? `Warp ${fast} writes its values. Warp ${l} **hasn't started** yet.` : "All threads write their values in the same step.") : s === R.write[l] ? `Now warp ${l} writes its values as well.` : "The threads read the values of their neighbours.";
    }
    const run = (l, b, on) => { const { end } = plan(l, b, on); return range(end + 1, (i) => ({ late: l, by: b, barrier: on, s: i - 1, hold: i === 0 ? 1.7 : i === end ? 2.6 : 1.25 })); };
    player = film(fig, [...run(1, 0, false), ...run(1, 2, false), ...run(1, 2, true)], 1500, draw, words);
    const T = tools(ui), mine = () => { player.touched = true; replay(player, run(late, by, barrier)); };
    tool = {
      late: T.toggle("Late", [["0", "Warp 0"], ["1", "Warp 1"]], "1", (v) => { late = Number(v); if (!by) by = 2; mine(); }),
      by: T.slider("Steps", { min: 0, max: 3, value: 0 }, (v) => { by = v; mine(); }),
      on: T.toggle("Barrier", [["off", "No"], ["on", "Yes"]], "off", (v) => { barrier = v === "on"; mine(); }),
    };
    if (reduced.matches) player.go(7, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ launch-queue */
  /* A model with three times: a launch takes 5 µs on the host, a kernel needs 2 µs to start on the GPU, and then 0.02 µs for 1,000 values.
     The numbers are examples and not measured. */
  const LAUNCH = 5, START = 2, PER_VALUE = 0.02 / 1000;
  function launches(groups, values) {
    const work = values * PER_VALUE, many = [], one = [{ from: 0, to: LAUNCH, start: LAUNCH, end: LAUNCH + START + groups * work }];
    let free = 0;
    for (let g = 0; g < groups; g++) { const from = g * LAUNCH, to = from + LAUNCH, start = Math.max(to, free); free = start + START + work; many.push({ from, to, start, end: free }); }
    return { work, many, one, slow: free, fast: one[0].end };
  }
  register("launch-queue", (fig) => {
    const VALUES = [1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7], PARTS = 20;
    let groups = 40, values = 5e4, player = null;
    const ui = frame(fig, { title: "Many small kernels and a single large one" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 338 : 330, board = new Board(ui, W, H), show = facts(ui.stage), LEFT = small ? 40 : 62, w = W - LEFT - (small ? 10 : 18);
    const Y = small ? { a: 22, ha: 58, ga: 108, b: 160, hb: 196, gb: 246, ax: 286 } : { a: 20, ha: 56, ga: 108, b: 160, hb: 194, gb: 246, ax: 284 }, TH = 26;
    const us = (t) => `${t < 100 && Math.abs(t - Math.round(t)) > 0.049 ? fixed(t, 1) : comma(t)} \u00b5s`, pc = (x) => `${x < 0.0995 && x > 0 ? fixed(100 * x, 1) : Math.round(100 * x)} %`;
    function draw(f, instant) {
      const R = launches(groups, values), T = R.slow, now = (T * f.t) / PARTS, before = (T * Math.max(0, f.t - 1)) / PARTS, still = instant || f.still, pace = 0.4 / speed(player), X = (t) => LEFT + (w * t) / T, L = [];
      const after = (t) => Math.max(0, (t - before) / (now - before || 1)) * pace, grow = (a, b) => (still ? {} : { delay: after(Math.max(a, before)), time: Math.max(0.02, after(b) - after(Math.max(a, before))), ease: "lin" });
      const text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 12, ...m });
      // A piece of a time line, as far as the time has come.
      const piece = (k, a, b, y, more, h = TH) => { if (a >= now) return; const c = Math.min(b, now), gap = X(b) - X(a) > 4 ? 1 : 0, x1 = X(a), len = Math.max(0.5, X(c) - x1 - gap); L.push({ k, t: "cell", x: x1 + len / 2, y, w: len, h, r: Math.min(4, len / 3), g: 0, z: 0.3, start: [x1, y, 0, h], ...grow(a, c), ...more }); };
      const rows = [["a", "one kernel for each group", R.many, Y.a, Y.ha, Y.ga, R.slow], ["b", "one kernel for all groups", R.one, Y.b, Y.hb, Y.gb, R.fast]];
      for (const [v, name, list, yn, yh, yg, end] of rows) {
        text(`n${v}`, LEFT, yn, name, { c: "is-strong", f: 13 });
        for (const [k, s, y] of [["h", "host", yh], ["g", "GPU", yg]]) { text(`${v}${k}`, LEFT - 10, y, s, { a: "end" }); L.push({ k: `t${v}${k}`, t: "area", x: LEFT - 2, y: y - TH / 2 - 2, w: w + 4, h: TH + 4, r: 5, c: "is-soft" }); }
        list.forEach((q, i) => {
          const wide = X(q.to) - X(q.from);
          piece(`${v}l${i}`, q.from, q.to, yh, { c: "is-c7 is-f", s: wide > 17 && q.to <= now ? (v === "a" ? i : "") : null, f: 10.5, o: 0.85 });
          if (q.to < now) L.push({ k: `${v}d${i}`, t: "line", x: X(q.to), y: yh + TH / 2 + 2, x2: X(q.start) + 1, y2: yg - TH / 2 - 2, c: v === "b" ? "is-c7" : "is-hair", o: 0.8, g: 0, start: [X(q.to), yh + TH / 2 + 2], ...(still ? {} : { delay: after(q.to), time: 0.18 / speed(player), ease: "lin" }) });
          piece(`${v}s${i}`, q.start, q.start + START, yg, { c: "is-c7", o: 0.9 });
          if (v === "a") piece(`aw${i}`, q.start + START, q.end, yg, { c: "is-f", v: groups > 1 ? i / (groups - 1) : 0 });
          else for (let g = 0; g < groups; g++) piece(`bw${g}`, q.start + START + g * R.work, q.start + START + (g + 1) * R.work, yg, { c: "is-f", v: g / (groups - 1) });
        });
        // The present moment, as long as this version is running.
        if (f.t && (still ? now : before) < end) { const at = Math.min(now, end), x = X(at) + (at === end ? 1 : 0); L.push({ k: `now${v}`, t: "line", x, y: yh - TH / 2 - 5, x2: x, y2: yg + TH / 2 + 5, c: "is-cur is-bold", g: 0.2, ...(still ? {} : { time: Math.max(0.02, after(at)), ease: "lin" }) }); }
        if (now >= end && end) L.push({ k: `e${v}`, t: "line", x: X(end) + 1, y: yh - TH / 2 - 5, x2: X(end) + 1, y2: yg + TH / 2 + 5, c: v === "b" ? "is-ok is-bold" : "is-strong is-bold", g: v === "b" ? 0.3 : 0, ...(still ? {} : { delay: after(end) }) });
        if (now >= end) { const right = X(end) > LEFT + w - 90; text(`et${v}`, X(end) + (right ? -2 : 10), right ? yn : (yh + yg) / 2, `${us(end)}`, { a: right ? "end" : "start", c: "is-num is-strong", f: 15, ...(still ? {} : { delay: after(end) }) }); }
      }
      // The time from left to right.
      const step = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].find((q) => T / q <= (small ? 5 : 9)) || 20000;
      for (let t = 0; t <= T; t += step) L.push({ k: `x${t}-${step}`, t: "line", x: X(t), y: Y.ax - 12, x2: X(t), y2: Y.ax - 6, c: "is-axis" }, { k: `xt${t}-${step}`, t: "text", x: X(t), y: Y.ax + 4, s: comma(t), c: "is-tick" });
      text("xn", LEFT + w / 2, Y.ax + 24, "time in \u00b5s (only examples)", { a: "middle", f: 11.5 });

      board.draw(L, instant);
      const share = [(groups * R.work) / R.slow, (groups * R.work) / R.fast];
      show([["until the end", `${us(R.slow)} \u2192 ${us(R.fast)}`], [small ? "work on values" : "the GPU works on the values", `${pc(share[0])} \u2192 ${pc(share[1])}`]]);
      ui.setCaption(words(f));
    }
    function words(f) {
      const R = launches(groups, values), now = (R.slow * f.t) / PARTS, each = comma(values);
      if (f.own) return R.slow / R.fast < 1.12 ? `With ${each} values in a group, both versions take **almost the same time**. The kernels are so long that the launches hardly matter.` : R.work + START > LAUNCH ? "Here, a kernel takes longer than a launch, and the GPU no longer waits for the host. However, every kernel still needs some time **to start**." : `With ${groups} groups of ${each} values, the single kernel is done after **${us(R.fast)}**. One launch for every group takes ${us(R.slow)}.`;
      if (!f.t) return `There are ${groups} groups with ${each} values each. At the top, every group has its own kernel. At the bottom, a **single kernel** works on all of them.`;
      if (now < R.fast) return "The grey pieces are the launches on the host and the start of a kernel. Only the **coloured pieces** are work on the values.";
      if (f.t < PARTS) return `The single kernel is done. It did the same work as the ${groups} kernels, but with only **one launch and one start**.`;
      return `With ${groups} launches, this takes **${us(R.slow)}** rather than ${us(R.fast)}. The GPU is waiting for the host again and again.`;
    }
    const make = (own) => range(PARTS + 1, (t) => ({ t, own, still: own && t === PARTS, hold: t ? (t === PARTS ? 4 : 1) : 9 }));
    player = film(fig, make(false), 400, draw, words);
    const T = tools(ui), mine = () => { player.touched = true; swap(player, make(true)); };
    T.slider("Groups", { min: 10, max: 100, value: groups }, (v) => { groups = v; mine(); });
    T.slider("Values in a group", { min: 0, max: VALUES.length - 1, value: VALUES.indexOf(values), format: (i) => comma(VALUES[i]) }, (i) => { values = VALUES[i]; mine(); });
    if (reduced.matches) player.go(PARTS, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ pair-forces */
  /* The bodies are computed and drawn by a worker of its own, with the GPU of the reader (galaxy-worker.js). The page shows
     the texts, and it tells the worker what the reader does. Without a GPU, the functions of the same file run in the page, and
     there's a still picture. */
  register("pair-forces", (fig) => {
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 584 : 386, ui = frame(fig, { title: "The bodies of two galaxies" }), board = new Board(ui, W, H), show = facts(ui.stage), { h } = V;
    const P = small ? [10, 6, 410, 306] : [12, 8, 556, 366], Q = small ? [10, 344, 206, 206] : [604, 32, 244, 244], LAST = 1800;
    let canvas = h("canvas", { "aria-hidden": "true" });
    const hit = h("div", { class: "own-hit" }), near = h("div", { class: "own-hit is-near" }), own = h("div", { class: "bd-own" }, canvas, hit, near);
    const place = (el, [x, y, w, t]) => Object.assign(el.style, { left: `${(100 * x) / W}%`, top: `${(100 * y) / H}%`, width: `${(100 * w) / W}%`, height: `${(100 * t) / H}%` });
    own.style.setProperty("--w", W); own.style.setProperty("--h", H);
    place(hit, P); place(near, Q);
    board.wrap.append(own);
    const slow = noGpu || !canvas.transferControlToOffscreen || !window.Worker;
    let still = slow || reduced.matches, bodies = slow ? 1024 : small || still ? 2048 : 4096, step = 680, stats = null, chosen = null, paused = false, handle = null, waiting = [], count = null, stop = null, on = false, said = "", sheet = null;
    const send = (m) => { if (handle) handle(m); else waiting.push(m); };

    /* --- texts */
    const big = (x) => (x >= 1e9 ? `${fixed(x / 1e9, 1)} billion` : `${x >= 1e7 ? Math.round(x / 1e6) : fixed(x / 1e6, 1)} million`), pc = (x) => `${x < 0.0995 ? fixed(100 * x, 1) : Math.round(100 * x)} %`;
    function words(n = bodies) {
      if (sheet && n === bodies) return;
      const [x, y, w, t] = Q, T = (k, X, Y, s, m) => ({ k, t: "text", x: X, y: Y, s, a: "start", f: 12, ...m }), X = small ? x + w + 14 : x, Y = small ? y + 10 : y + t + 42, list = [T("q", x, y - 14, "one row for each thread", { c: "is-strong" }), T("c", x, y + t + 15, "one column for each body", {})];
      if (chosen) {
        const name = ([j]) => (j !== 0 && j !== chosen.first ? "a body near it" : chosen.centre ? "the other centre" : (j > 0) === chosen.two ? "the centre of its galaxy" : "the other centre"), rest = 1 - chosen.list.reduce((s, [, q]) => s + q, 0);
        list.push(T("n", X, Y, `what pulls body ${comma(chosen.i)}`, { c: "is-strong", f: 13 }), ...[...chosen.list.map((q) => [pc(q[1]), name(q)]), [pc(rest), "all other bodies"]].flatMap(([a, b], i) => [T(`s${i}`, X + 42, Y + 21 + 17 * i, a, { a: "end", c: "is-num" }), T(`b${i}`, X + 50, Y + 21 + 17 * i, b, {})]));
      } else list.push({ k: "d", t: "line", x: X, y: Y - 7, x2: X + 14, y2: Y + 7, c: "is-strong is-bold" }, T("d1", X + 24, Y, "a body and itself", {}), ...(small ? ["Each pair is there twice,", "once on each side of", "this line."] : ["Each pair is there twice, once on", "each side of this line."]).map((s, i) => T(`e${i}`, X, Y + 24 + 17 * i, s, {})));
      board.draw(list, true);
      show([["bodies", comma(n)], ["pairs in a step", comma(n * n)], ...(still || n !== bodies ? [["step", comma(stats && n === bodies ? stats.step : step)]] : [[small || !(stats && stats.rate) ? "pairs in a second" : `pairs in a second, with ${Math.round(stats.rate)} steps`, stats && stats.rate ? big(n * n * stats.rate) : "\u2013"]])]);
      const text = chosen ? `The lines lead to the bodies with the **strongest pull** on body ${comma(chosen.i)}. All of the others only add a little to the sum.` : `Every body has its own thread, which adds up the pull of all ${comma(n)} bodies in every step. All threads read **the same column** at the same time.`;
      if (text !== said) ui.setCaption((said = text));
    }

    /* --- the worker, or the same functions in the page */
    const size = () => { const r = own.clientWidth / W; return { type: "size", w: own.clientWidth, h: own.clientHeight, dpr: Math.min(2, devicePixelRatio || 1), pic: P.map((v) => v * r), square: Q.map((v) => v * r) }; };
    const seen = () => send({ type: "visible", on: on && !document.hidden });
    const load = () => new Promise((done, fail) => { if (window.TiraGalaxy) { done(); return; } const s = document.createElement("script"); s.src = GALAXY; s.onload = done; s.onerror = fail; document.head.append(s); });
    function begin(fn) {
      handle = fn;
      send(size()); if (still) send({ type: "still", on: true, step }); send({ type: "bodies", n: bodies }); seen();
      waiting.forEach(handle); waiting = [];
    }
    function byHand() {
      handle = null; still = true; paused = false; chosen = stats = null; bodies = 1024;
      const fresh = h("canvas", { "aria-hidden": "true" });      // the old one belongs to the worker
      canvas.replaceWith(fresh); canvas = fresh;
      controls(); words();
      load().then(() => begin(window.TiraGalaxy.plain(canvas, heard)), () => {});
    }
    function heard(m) {
      if (m.type === "stats") { stats = m; words(); }
      else if (m.type === "chosen") { chosen = m.i >= 0 ? m : null; near.setAttribute("aria-valuenow", Math.max(0, m.i)); near.setAttribute("aria-valuetext", chosen ? `body ${comma(m.i)}` : "no body"); words(); }
      else if (m.type === "less") { bodies = m.n; count.set(Math.log2(bodies)); words(); }
      else if (m.type === "error" || m.type === "slow") { if (m.message) console.warn("pair-forces:", m.message); if (worker) { worker.terminate(); worker = null; byHand(); } }
    }

    /* --- the reader */
    let T = null, worker = null;
    function controls() {
      if (T) T.box.remove();
      T = tools(ui);
      count = T.slider("Bodies", { min: 8, max: slow || !worker ? 11 : 14, value: Math.log2(bodies), format: (v) => comma(2 ** v) }, (v) => { bodies = 2 ** v; near.setAttribute("aria-valuemax", bodies - 1); stats = null; words(); send({ type: "bodies", n: bodies }); });
      if (still) { T.slider("Step", { min: 0, max: LAST, step: 20, value: step, format: comma }, (v) => { step = v; send({ type: "still", on: true, step }); }); return; }
      stop = T.button("Pause", () => { paused = !paused; stop.textContent = paused ? "Go on" : "Pause"; send({ type: "pause", on: paused }); });
      const again = T.button("Again", () => { paused = false; stop.textContent = "Pause"; send({ type: "pause", on: false }); send({ type: "again" }); });
      T.box.append(h("span", { class: "ix-ctl" }, stop, again));
    }
    const spot = (el, e) => { const r = el.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }, plane = (e) => { const [x, y] = spot(hit, e); return { u: 2 * x - 1, v: 1 - 2 * y }; };
    let grab = null, row = 0;
    hit.addEventListener("pointerdown", (e) => { if (e.button) return; try { hit.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ } grab = { x: e.clientX, y: e.clientY, far: false }; hit.classList.add("is-held"); send({ type: "press", ...plane(e) }); });
    hit.addEventListener("pointermove", (e) => { if (!grab || (!grab.far && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 5)) return; grab.far = true; send({ type: "drag", ...plane(e) }); });
    const release = (e) => { if (!grab) return; hit.classList.remove("is-held"); send(!grab.far && e.type === "pointerup" ? { type: "click", ...plane(e) } : { type: "drop" }); grab = null; };
    hit.addEventListener("pointerup", release); hit.addEventListener("pointercancel", release);
    const choose = (e) => { const v = spot(near, e)[1], i = clamp(Math.floor(v * bodies), 0, bodies - 1); if (i !== row || !chosen) { row = i; send({ type: "body", i }); } };
    near.addEventListener("pointerdown", (e) => { if (e.button) return; try { near.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ } choose(e); });
    near.addEventListener("pointermove", (e) => { if (e.buttons & 1) choose(e); });
    for (const [k, v] of Object.entries({ tabindex: 0, role: "slider", "aria-label": "The body whose row is lit", "aria-orientation": "vertical", "aria-valuemin": 0, "aria-valuemax": bodies - 1, "aria-valuenow": 0, "aria-valuetext": "no body" })) near.setAttribute(k, v);
    near.addEventListener("keydown", (e) => {
      const i = chosen ? chosen.i : 0, d = { ArrowUp: -bodies / 64, ArrowLeft: -1, ArrowDown: bodies / 64, ArrowRight: 1, PageUp: -bodies / 8, PageDown: bodies / 8, Home: -bodies, End: bodies }[e.key];
      if ((d === undefined && e.key !== "Escape") || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      send({ type: "body", i: d === undefined ? -1 : clamp(i + d, 0, bodies - 1) });
    });
    board.wrap.tabIndex = 0;
    board.wrap.setAttribute("role", "application");
    board.wrap.setAttribute("aria-label", still ? "The two galaxies. The arrow keys turn the picture." : "The two galaxies. The arrow keys turn the picture, and with Shift they move the second galaxy.");
    board.wrap.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (e.target !== board.wrap || !d || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      if (e.shiftKey && !still) send({ type: "shift", which: 1, by: [0.25 * d[0], 0.25 * d[1], 0] }); else send({ type: "turn", yaw: 0.12 * d[0], pitch: 0.09 * d[1] });
    });

    /* --- the beginning */
    if (slow) { controls(); load().then(() => begin(window.TiraGalaxy.plain(canvas, heard)), () => {}); }
    else {
      worker = new Worker(GALAXY);
      worker.onmessage = ({ data }) => heard(data);
      worker.onerror = (e) => { e.preventDefault(); heard({ type: "error", message: e.message || "the worker didn't start" }); };
      const off = canvas.transferControlToOffscreen(), w = worker;
      w.postMessage({ type: "init", canvas: off }, [off]);
      controls();
      begin((m) => w.postMessage(m));
      if (window.requestIdleCallback) requestIdleCallback(() => load().catch(() => {}), { timeout: 4000 });       // for paper
    }
    words();
    new ResizeObserver(() => send(size())).observe(own);
    new IntersectionObserver((es) => { on = es[es.length - 1].isIntersecting; seen(); }, { rootMargin: "40px 0px" }).observe(own);
    document.addEventListener("visibilitychange", seen);
    // On paper, there's always the same moment, with dark bodies on white.
    V.onPaper(() => {
      if (!window.TiraGalaxy || sheet) return;
      const was = chosen;
      sheet = h("canvas");
      canvas.style.display = "none"; own.append(sheet);
      window.TiraGalaxy.paper(sheet, { ...size(), dpr: 2 }, 1024, 680);
      chosen = null; words(1024); chosen = was;
    }, true);
    addEventListener("afterprint", () => { if (!sheet) return; sheet.remove(); sheet = null; canvas.style.display = ""; words(); });
  });

  /* ------------------------------------------------------------ gpu-lock */
  /* The first two views have the same picture: the height of a lane is its line in the kernel, and the arrows on the left are
     program counters. In the third view, blocks wait for each other in the places of an SM. */
  register("gpu-lock", (fig) => {
    const N = 8, ORDER = [3, 0, 6, 1, 7, 4, 2, 5], LINES = ["while (locked.exchange(1) == 1) {}", "++*counter;", "locked.store(0);"];
    let view = "one", blocks = 5, places = 4, player = null, tool = null;
    const ui = frame(fig, { title: "A lock on a GPU", tabs: [["one", "Before Volta"], ["many", "Since Volta"], ["blocks", "Blocks"]], tab: view, onTab: (v) => { view = v; for (const t of Object.values(tool)) t.el.hidden = v !== "blocks"; replay(player, films[v]()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 418 : 344, board = new Board(ui, W, H), show = facts(ui.stage), T = (k, x, y, s, m) => ({ k, t: "text", x, y, s, a: "start", f: 12, ...m });

    /* --- a warp at the lock */
    const P = small ? { x: 66, d: 36, c: 31, code: 14, up: 28, y: [58, 118, 182, 238, 294], mem: 372, f: 11 } : { x: 352, d: 38, c: 33, code: 24, up: 0, y: [62, 134, 196, 250, 304], mem: 96, f: 12.5 };
    const X = (l) => P.x + P.d * (l + 0.5), left = P.x - 5, right = P.x + P.d * N + 5;
    // The lines and the memory are the same in both views. `at` is the row of each lane, `on` says which lanes work, and `pc` are the program counters.
    function warp({ at, on, pc, lock, counter, holder, result, rounds, note, turn }, instant) {
      const L = [], y = (r) => P.y[r];
      ["loop", null, "add", "open"].forEach((name, r) => {
        if (!name) return;
        const i = r ? r - 1 : 0, here = pc.some((q) => q.row === r && q.on);
        if (!small) L.push({ k: `lb${r}`, t: "area", x: P.code - 10, y: y(r) - 15, w: 276, h: 30, r: 7, c: here ? "is-cur" : "is-soft" });
        L.push(T(`l${r}`, P.code, y(r) - P.up, LINES[i], { f: P.f, c: `is-code ${here ? "is-strong" : ""}` }));
      });
      if (!small || at.some((r) => r === 4)) L.push(T("l4", P.code, y(4) - P.up, "done", { c: at.every((r) => r === 4) ? "is-strong" : "" }));
      // The place behind the loop, where the lanes of a warp come together again.
      if (turn === undefined) L.push({ k: "meet", t: "line", x: left, y: y(1) + 24, x2: right, y2: y(1) + 24, c: "is-dash is-hair" }, T("meet-t", small ? right : left - 10, small ? y(1) + 36 : y(1) + 24, "the lanes come together again", { a: "end", f: small ? 11 : 11.5 }));
      pc.forEach((q, i) => {
        const Y = y(q.row), x = left - 8, c = q.on ? (q.lock ? "is-c0 is-bold" : "is-cur is-bold") : "is-c7";
        L.push({ k: `pc${i}`, t: "line", x: x - (small ? 22 : 28), y: Y, x2: x, y2: Y, head: 9, c, o: q.on ? 1 : 0.55, g: q.on ? 0.35 : 0, time: 0.4, ease: "io" });
      });
      // The way back to the beginning of the loop.
      if (rounds) L.push({ k: "round", t: "line", x: right + 4, y: y(0) + 9, x2: right + 4, y2: y(0) - 9, q: [right + 46, y(0)], head: 8, c: "is-cur is-bold", g: 0.25 });
      for (const [r, k] of [[0, "loop"], [4, "done"]]) if (r === 0 || at.includes(4)) L.push({ k: `w-${k}`, t: "area", x: left, y: y(r) - P.c / 2 - 4, w: right - left, h: P.c + 8, r: 9, o: r ? 0.7 : 1 });
      for (let l = 0; l < N; l++) {
        const r = at[l], mine = l === holder;
        if (r !== 0) L.push({ k: `s${l}`, t: "cell", x: X(l), y: y(0), w: P.c, h: P.c, r: 6, c: "is-slot", o: 0.6, g: 0 });
        L.push({ k: `t${l}`, t: "cell", x: X(l), y: y(r), w: P.c, h: P.c, r: 6, s: l, f: small ? 12 : 13, c: r === 4 ? "is-ok" : mine ? `is-c0 ${on[l] ? "is-f" : ""}` : on[l] ? "is-c5 is-f" : "is-c5", o: on[l] || r === 4 ? 1 : 0.6, g: on[l] ? 0.3 : 0, time: 0.45, ease: "io", z: 1 });
        if (result && !small) L.push(T(`r${l}`, X(l), y(0) - 32, String(result[l]), { a: "middle", c: `is-num ${result[l] ? "" : "is-c0"}`, f: 12 }));
      }
      if (result && !small) L.push(T("r", left - 10, y(0) - 32, "exchange returns", { a: "end", f: 11.5 }));
      // The memory of the GPU: the lock and the counter.
      const box = (k, x, Y, name, value, c, g) => L.push(T(`${k}n`, small ? x : x + 58, small ? Y - 28 : Y, name, { a: small ? "middle" : "start", c: "is-code", f: P.f }), { k, t: "cell", x: small ? x : x + 24, y: Y, w: 46, h: 36, r: 7, s: value, f: 16, c, g });
      L.push({ k: "mem", t: "area", x: small ? 14 : 702, y: small ? P.mem - 45 : 44, w: small ? 178 : 146, h: small ? 74 : 122, r: 9, c: "is-c5 is-line" });
      box("lock", small ? 60 : 712, P.mem - (small ? 0 : 16), "locked", lock, lock ? "is-c0 is-f" : "is-ok", lock ? 0.3 : 0.1); box("counter", small ? 144 : 712, P.mem + (small ? 0 : 38), "counter", counter, "is-c7 is-f", 0.1);
      if (rounds) L.push(T("rn", small ? 210 : 702, small ? P.mem - 6 : 206, comma(rounds), { f: small ? 21 : 22, c: "is-num is-strong" }), T("rt", small ? 210 : 702, small ? P.mem + 18 : 232, "rounds for nothing", { f: small ? 11.5 : 12.5 }));
      if (note) {
        const x = X(holder), a = y(0) + P.c / 2 + 7, b = y(1) - P.c / 2 - 5;
        L.push({ k: "n1", t: "line", x: x - 8, y: b, x2: x - 8, y2: a, head: 8, c: "is-c0 is-bold", g: 0.4, start: [x - 8, b] }, { k: "n2", t: "line", x: x + 8, y: a, x2: x + 8, y2: b, head: 8, c: "is-c5 is-bold", g: 0.4, start: [x + 8, a] });
        L.push(T("n1t", x - 18, (a + b) / 2, "waits for the others", { a: "end", c: "is-strong", f: small ? 11 : 12 }), T("n2t", x + 18, (a + b) / 2, `wait for lane ${holder}`, { c: "is-strong", f: small ? 11 : 12 }));
      }
      board.draw(L, instant);
    }
    const MANY = [0, 0, 0, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000];
    function one(f, instant) {
      const { s } = f, got = s > 0, out = s > 1, at = range(N, (l) => (out && l === 3 ? 1 : 0));
      warp({ at, on: range(N, (l) => !(out && l === 3)), pc: [{ row: 0, on: true }], lock: got ? 1 : 0, counter: 0, holder: got ? 3 : -1, result: got ? range(N, (l) => (l === 3 && s < 3 ? 0 : l === 3 ? "" : 1)) : null, rounds: MANY[s], note: s === 9 }, instant);
      show([["program counters", 1], ["lanes in the loop", out ? 7 : 8], ["counter", 0]]);
      ui.setCaption(told.one(f));
    }
    // Since Volta: in each turn, a lane gets the lock (0), it increases the counter (1), and it opens the lock (2).
    function many(f, instant) {
      const { s } = f, turn = Math.floor((s - 1) / 3), end = s === 25, part = s && !end ? (s - 1) % 3 : -1, lane = s && !end ? ORDER[turn] : -1, done = ORDER.slice(0, end ? N : Math.max(0, turn)), at = range(N, (l) => (done.includes(l) ? 4 : l === lane && part > 0 ? part + 1 : 0)), rest = N - done.length - (lane >= 0 ? 1 : 0);
      const pc = end ? [] : [...(rest || part <= 0 ? [{ row: 0, on: part <= 0 }] : []), ...(part > 0 ? [{ row: part + 1, on: true, lock: true }] : [])];
      warp({ at, on: range(N, (l) => (end ? false : part <= 0 ? !done.includes(l) : l === lane)), pc, lock: part === 0 || part === 1 ? 1 : 0, counter: end ? N : Math.max(0, turn) + (part > 0 ? 1 : 0), holder: lane, result: part === 0 ? range(N, (l) => (done.includes(l) ? "" : l === lane ? 0 : 1)) : null, turn: Math.max(0, turn) }, instant);
      show([["program counters", N], ["lanes in the loop", rest + (part === 0 ? 1 : 0)], ["counter", end ? N : Math.max(0, turn) + (part > 0 ? 1 : 0)]]);
      ui.setCaption(told.many(f));
    }

    /* --- blocks that wait for each other */
    const B = small ? { w: 94, h: 58, dx: 104, top: 36, row: 66, sm: 182, cols: 3, mx: 112, my: 68, mem: 372 } : { w: 94, h: 58, dx: 104, top: 46, row: 0, sm: 146, cols: 6, mx: 112, my: 0, mem: 304 };
    function meet(f, instant) {
      const { s, blocks: n, places: p } = f, m = Math.min(n, p), began = Math.min(s, m), met = n <= p && s > m, stuck = n > p && s > m, L = [], cols = Math.min(B.cols, p), lines = Math.ceil(p / cols), wide = small && n > 4 ? 4 : n;
      const queue = (b) => [W / 2 + B.dx * ((b % wide) - (Math.min(wide, n - wide * Math.floor(b / wide)) - 1) / 2), B.top + B.row * Math.floor(b / wide)], seat = (i) => [W / 2 + B.mx * ((i % cols) - (cols - 1) / 2), B.sm + 58 + B.my * Math.floor(i / cols)];
      L.push({ k: "sm", t: "area", x: W / 2 - (cols * B.mx) / 2 - 9, y: B.sm, w: cols * B.mx + 18, h: 98 + B.my * (lines - 1), r: 13, c: "is-line" }, T("sm-t", W / 2 - (cols * B.mx) / 2 + 3, B.sm + 14, `SM with ${p} places for blocks`, { c: "is-strong" }));
      for (let i = began; i < p; i++) { const [x, y] = seat(i); L.push({ k: `p${i}`, t: "area", x: x - B.w / 2 - 3, y: y - B.h / 2 - 3, w: B.w + 6, h: B.h + 6, r: 9, c: "is-soft is-dash", o: 0.8 }); }
      for (let b = 0; b < n; b++) {
        const inside = b < began, [x, y] = inside ? seat(b) : queue(b), tone = inside ? ramp((0.62 * b) / (Math.max(5, n) - 1)) : undefined, fresh = b === s - 1 && s <= m, time = 0.6;
        L.push({ k: `b${b}`, t: "cell", x, y, w: B.w, h: B.h, r: 8, c: inside ? "" : "is-ghost", tone, o: inside ? 1 : 0.9, g: met ? 0.3 : fresh ? 0.25 : 0, z: 0.3, time, ease: "io" }, T(`bt${b}`, x, y - B.h / 2 + 11, `block ${b}`, { a: "middle", f: 11, c: "is-strong", time, ease: "io" }));
        for (let l = 0; l < 32; l++) L.push({ k: `b${b}-${l}`, t: "cell", x: x + 10.4 * ((l % 8) - 3.5), y: y - 5 + 9 * Math.floor(l / 8), w: 8.6, h: 7.2, r: 2, c: inside && (met || !l) ? "is-f" : inside ? "is-ghost" : "is-slot", tone: inside && (met || !l) ? tone : undefined, g: inside && !l && !met ? 0.4 : 0, z: 0, time, ease: "io" });
      }
      // The counter in the memory of the GPU.
      const [cx, cy] = [W / 2 - (small ? 84 : 62), B.mem];
      L.push({ k: "count", t: "cell", x: cx, y: cy, w: 50, h: 38, r: 8, s: began, f: 18, c: met ? "is-ok is-f" : "is-c0 is-f", g: s && s <= m ? 0.45 : 0.15 }, T("ct", cx - 36, cy, "arrived", { a: "end", c: "is-code", f: small ? 11.5 : 13 }), T("cw", cx + 38, cy, met ? `It's ${n} now, so all blocks go on.` : `Each block waits until it's ${n}.`, { f: small ? 11.5 : 12.5, c: "is-strong" }));
      if (s && s <= m) { const [x, y] = seat(s - 1); L.push({ k: `add${s}`, t: "line", x: x - 36, y: y + B.h / 2 + 2, x2: cx + (x < cx ? -10 : 10), y2: cy - 23, head: 8, c: "is-c0", start: [x - 36, y + B.h / 2 + 2], delay: 0.5, time: 0.3 }); }
      if (stuck && s > m + 1) {
        // Below the middle of the last row of these blocks. On a phone, there has to be enough room for the words.
        const low = queue(n - 1)[1], row = range(n - m, (i) => queue(m + i)).filter(([, y]) => y === low), a = low + B.h / 2 + 5, b = B.sm - 5, one = n - m === 1, x = clamp(row.reduce((s, [v]) => s + v, 0) / row.length, 124, W - 150);
        L.push({ k: "w1", t: "line", x: x - 8, y: a, x2: x - 8, y2: b, head: 8, c: "is-c7 is-bold", g: 0.2, start: [x - 8, a] }, { k: "w2", t: "line", x: x + 8, y: b, x2: x + 8, y2: a, head: 8, c: "is-c0 is-bold", g: 0.4, start: [x + 8, b] });
        L.push(T("w1t", x - 18, (a + b) / 2, one ? "waits for a place" : "wait for a place", { a: "end", c: "is-strong" }), T("w2t", x + 18, (a + b) / 2, one ? `wait for block ${m}` : "wait for these blocks", { c: "is-strong" }));
      }
      board.draw(L, instant);
      show([["blocks", n], ["running", began], ["not started yet", n - began]]);
      ui.setCaption(told.blocks(f));
      if (tool) { tool.blocks.set(n); tool.places.set(p); }
      [blocks, places] = [n, p];
    }
    // The captions of the three views.
    const told = {
      one: ({ s }) => ["Eight lanes want to increase the same counter. The warp has a **single program counter**, and all of its lanes are at the same line.", "All lanes try to get the lock, and lane 3 is the first. It gets the 0, while all of the others get a 1.",
        "Lane 3 can leave the loop, but must **wait behind it**, where the lanes of a warp come together again."][s] || (s < 9 ? "The other seven lanes try again and again. Since the program counter never leaves the loop, the lock **stays closed**." : "The others wait for lane 3 to open the lock, and lane 3 waits for the others. The warp stays in the loop **forever**."),
      many: ({ s }) => (s === 25 ? "All lanes are done, and the counter is 8. But this was **slow**: at any time, only one lane did something useful."
        : ["Now every lane has its own program counter. Lanes at the same line still work together, but the lanes of a warp **can be at different lines**.", "Again, lane 3 gets the lock, and the other seven lanes stay in the loop.",
          "The hardware lets every lane go on **at some point**. It stops the loop for a while, and lane 3 increases the counter.", "Then lane 3 opens the lock.", "The loop goes on. The lock is open now, and lane 0 is the next to get it."][s]
        || "One after the other, the lanes get the lock, increase the counter, and open the lock again."),
      blocks: ({ s, blocks: n, places: p }) => {
        const m = Math.min(n, p), rest = n - m;
        return !s ? `${n} blocks want to wait for each other. One thread of every block adds 1 to a counter, and then waits until the counter is ${n}.`
          : s <= m ? "The blocks take their places in the SM. Each of them adds 1 to the counter and waits for the others."
          : !rest ? `All ${n} blocks have a place and **can meet**. On our GPU, this works with up to 480 blocks, since it has 480 places.`
          : s === m + 1 ? `${rest === 1 ? `Block ${m} **hasn't started** yet. It` : `${rest} blocks **haven't started** yet. They`} can only start when another block is done and leaves its place.`
          : "The blocks in the SM wait for the others, and the others wait for a place. On our GPU, the same happens with **481 blocks**.";
      },
    };
    const scene = (n, p) => { const m = Math.min(n, p), all = n <= p ? m + 2 : m + 3; return range(all, (s) => ({ s, blocks: n, places: p, hold: !s ? 2 : s === all - 1 ? 3.4 : s > m ? 2.4 : 0.8 })); };
    const films = {
      one: () => range(10, (s) => ({ s, hold: s < 3 ? 2.4 : s === 9 ? 4 : s === 3 ? 1.4 : 0.8 })),
      many: () => range(26, (s) => ({ s, hold: !s ? 2.6 : s < 5 ? 2 : s === 25 ? 3 : 0.55 })),
      blocks: () => [...scene(4, 4), ...scene(5, 4)],
    };
    player = film(fig, films.one(), 1500, (f, instant) => ({ one, many, blocks: meet })[view](f, instant), (f) => told[view](f));
    const box = tools(ui), mine = () => replay(player, scene(blocks, places));
    tool = { blocks: box.slider("Blocks", { min: 2, max: 8, value: blocks }, (v) => { blocks = v; mine(); }), places: box.slider("Places", { min: 2, max: 6, value: places }, (v) => { places = v; mine(); }) };
    for (const t of Object.values(tool)) t.el.hidden = true;
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });
})();
