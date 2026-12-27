/* Figures for Part V, chapter 40: the queue in front of a worker, the law of
   Little as an area, two kinds of profiles, a lock around a system call, the next
   bottleneck, a table in shards, batches that nobody waits for, a queue with a
   limit, one slow server in a hundred, histories of one key, and a profiler that
   stops a thread with a signal.
   Each figure runs a small model of the chapter. No number in them is a
   measurement of our service. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame, reduced } = V;
  const { Board, Points, tools, rng, facts, chart, curve, bracket, plural, comma, range } = V.kit;
  const sum = (a) => a.reduce((s, v) => s + v, 0);
  const pc = (v) => `${v}\u00a0%`;   // the sign stays with its number
  // The arc of a circle from the top, for the share u of a full turn.
  const arc = (x, y, r, u) => { const a = 2 * Math.PI * Math.min(0.9999, Math.max(0.0001, u)); return `M${x} ${y - r}A${r} ${r} 0 ${u > 0.5 ? 1 : 0} 1 ${(x + r * Math.sin(a)).toFixed(2)} ${(y - r * Math.cos(a)).toFixed(2)}`; };

  /* ============================================ why do requests wait before the worker is full? */
  register("service-knee", (fig) => {
    const W = 872, H = 408, QUEUES = 100, FRAMES = 170, SLOW = 70, STEP = 0.25, QY = 84, WX = 408, BX = 34, BY = 338, GX = 536, GY = 46, GW = 314, GH = 292;
    let load = 80, clock = false, film;
    // The time of each frame, in units of the work for one request. After a while the time runs faster, so that the average has enough requests.
    const TIMES = [0];
    for (let f = 1, d = STEP; f < FRAMES; f++) { if (f > SLOW) d = Math.min(60, d * 1.07); TIMES.push(TIMES[f - 1] + d); }
    const END = TIMES[FRAMES - 1];
    const ui = frame(fig, { title: "The latency of a busy worker" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    function simulate() {
      const rho = load / 100, queues = range(QUEUES, (q) => {
        const rand = rng(40 + 7 * q), a = [], s = [], e = [];
        let t = clock ? -rand() / rho : 0, free = 0;
        for (;;) {
          t += clock ? 1 / rho : -Math.log(1 - rand()) / rho;
          if (t > END) break;
          const begin = Math.max(t, free);
          free = begin + (clock ? 1 : -Math.log(1 - rand()));
          a.push(t); s.push(begin); e.push(free);
        }
        return { a, s, e, come: 0, gone: 0 };
      });
      let done = 0, total = 0, work = 0;
      return TIMES.map((t, f) => {
        let busy = 0;
        const len = queues.map((q, i) => {
          while (q.come < q.a.length && q.a[q.come] <= t) { total += q.e[q.come] - q.a[q.come]; done++; q.come++; }
          while (q.gone < q.come && q.e[q.gone] <= t) { work += q.e[q.gone] - q.s[q.gone]; q.gone++; }
          if (q.gone < q.come) busy += t - q.s[q.gone];
          return q.come - q.gone;
        });
        const q = queues[0], old = f ? TIMES[f - 1] : -1, mine = range(Math.min(26, q.come - q.gone), (i) => q.gone + i), left = range(q.gone).slice(-6).filter((i) => q.e[i] > old);
        return { t, f, len, mine, left, more: q.come - q.gone - mine.length, u: q.gone < q.come ? (t - q.s[q.gone]) / (q.e[q.gone] - q.s[q.gone]) : 0, done, mean: done ? total / done : 0, idle: t ? 1 - (work + busy) / (t * QUEUES) : 1 };
      });
    }
    const g = chart({ k: "g", x: GX, y: GY, w: GW, h: GH, xs: [0, 100], ys: [0, 30], xt: [0, 20, 40, 60, 80, 100], yt: [1, 5, 10, 20, 30], xf: (v) => `${v} %`, yf: (v) => `${v} ×`, xname: "utilization of the worker" });
    const line = curve("k", range(62, (i) => { const r = i < 40 ? i * 2 : 80 + (i - 40) * 0.795; return [g.X(r), g.Y(1 / (1 - r / 100))]; }), "is-c5 is-bold", { g: 0.12 });
    function draw(s, _, instant) {
      const list = [], live = !instant && player && player.playing, glide = live ? { time: 0.12, ease: "lin" } : {}, fast = s.f > SLOW + 6, now = clock ? 1 : 1 / (1 - load / 100);
      // One queue in large.
      list.push({ k: "nq", t: "text", x: BX, y: QY - 46, s: "requests that wait", a: "start", c: "is-strong", f: 13 }, { k: "nw", t: "text", x: WX, y: QY - 46, s: "one worker", c: "is-strong", f: 13 });
      list.push({ k: "lane", t: "area", x: BX - 6, y: QY - 14, w: WX - BX - 30, h: 28, r: 14, c: "is-soft" }, { k: "worker", t: "dot", x: WX, y: QY, r: 25, c: s.mine.length ? "is-c0" : "is-slot", g: 0, z: 0.2 });
      s.left.forEach((i) => { if (!fast) list.push({ k: `r${i}`, t: "dot", x: WX + 62, y: QY, r: 6, c: "is-ok is-f bd-flat", o: 0, ...glide }); });
      s.mine.forEach((i, j) => list.push({ k: fast ? `p${j}` : `r${i}`, t: "dot", x: j ? WX - 42 - (j - 1) * 13.4 : WX, y: QY, r: j ? 5.4 : 7.5, c: j ? "is-c5 is-f bd-flat" : "is-c0 is-f is-on", g: j ? 0 : 0.6, start: [BX - 6, QY], ...glide }));
      if (s.more > 0) list.push({ k: "more", t: "text", x: BX, y: QY + 28, s: `and ${s.more} more`, a: "start" });
      if (s.mine.length) list.push({ k: "ring", t: "path", d: arc(WX, QY, 25, s.u), c: "is-c0 is-bold", g: 0.3 });
      // The same for 100 queues, each one a bar.
      const mean = sum(s.len) / QUEUES;
      list.push({ k: "nb", t: "text", x: BX, y: QY + 62, s: "100 of these queues: the requests in each one now", a: "start", c: "is-strong", f: 13 }, { k: "bb", t: "line", x: BX - 4, y: BY + 1, x2: BX + 402, y2: BY + 1, c: "is-axis" });
      s.len.forEach((n, i) => { const high = Math.min(156, 7 * n); list.push({ k: `b${i}`, t: "area", x: BX + i * 4, y: BY - Math.max(1, high), w: 3, h: Math.max(1, high), r: 1, c: `${i ? "is-c5" : "is-c0"} bd-solid`, o: n ? 0.9 : 0.35, ...glide }); });
      if (mean > 0.3) { const y = BY - Math.min(156, 7 * mean); list.push({ k: "mb", t: "line", x: BX - 4, y, x2: BX + 402, y2: y, c: "is-cur is-dash", ...glide }, { k: "mt", t: "text", x: BX + 408, y, s: mean.toFixed(1), a: "start", c: "is-cur is-num", ...glide }); }
      list.push({ k: "bt", t: "text", x: BX, y: BY + 18, s: fast ? `the time runs ${Math.max(2, Math.round((TIMES[s.f] - TIMES[s.f - 1]) / STEP))} times faster now` : "", a: "start" });
      // The curve, with the place of our load and the average of the simulation.
      list.push(...g.shapes, ...line.map((l) => (clock ? { ...l, o: 0.3 } : l)), { k: "gn", t: "text", x: GX - 4, y: GY - 22, s: "mean time of a request, compared with its work", a: "start", c: "is-strong", f: 13 });
      if (clock) list.push({ k: "flat", t: "line", x: g.X(0), y: g.Y(1), x2: g.X(100), y2: g.Y(1), c: "is-ok is-bold" }, { k: "up", t: "line", x: g.X(100), y: g.Y(1), x2: g.X(100), y2: g.Y(30), c: "is-ok is-bold" });
      else list.push({ k: "wall", t: "line", x: g.X(100), y: g.Y(0), x2: g.X(100), y2: g.Y(30), c: "is-bad is-dash" }, { k: "f", t: "text", x: g.X(53), y: g.Y(7.4), s: "1 / (1 − ρ)", c: "is-c5 is-mono", f: 13 });
      const px = g.X(load), py = g.Y(Math.min(30, now)), my = g.Y(Math.min(30, s.mean));
      list.push({ k: "v", t: "line", x: px, y: GY + GH, x2: px, y2: Math.min(py, my), c: "is-dash is-c7" });
      if (s.done > 20) list.push({ k: "m", t: "dot", x: px, y: my, r: 8, c: "is-c0 is-f is-on", ...(live ? { time: 0.3 } : {}), z: 0.9 });
      [["is-c0", "in the simulation", s.done ? s.mean.toFixed(1) : "–"], [clock ? "is-ok" : "is-c5", "by the formula", now.toFixed(1)]].forEach(([c, name, v], i) => list.push({ k: `ld${i}`, t: "dot", x: GX + 22, y: GY + 26 + i * 24, r: i ? 5 : 7, c: `${c} is-f bd-flat` }, { k: `ln${i}`, t: "text", x: GX + 38, y: GY + 26 + i * 24, s: name, a: "start", f: 13 }, { k: `lv${i}`, t: "text", x: GX + 206, y: GY + 26 + i * 24, s: v, a: "end", c: `${c} is-num`, f: 14 }));
      list.push({ k: "p", t: "dot", x: px, y: py, r: 5, c: `${clock ? "is-ok" : "is-c5"} is-f`, z: 1 });
      board.draw(list, instant);
      show([["requests so far", comma(s.done)], ["the workers had nothing to do for", `${pc(Math.round(100 * s.idle))} of the time`]]);
      ui.setCaption(say());
    }
    function say() {
      const free = 100 - load, times = 1 / (1 - load / 100);
      return clock ? `The requests arrive **at regular intervals**, and all of them take the same time. Nobody waits for anybody else, although the worker is busy for ${pc(load)} of the time.`
        : load < 55 ? `Most requests find a **free worker**. On average, a request only takes ${times.toFixed(1)} times as long as its work.`
        : load < 88 ? `For ${pc(free)} of the time, the worker has nothing to do, but it can't save this time for later. Requests that arrive together must wait, and take **${times.toFixed(1)} times as long** as their work on average.`
        : `A request now takes **${times.toFixed(0)} times as long** as its work, although the worker still has nothing to do for ${pc(free)} of the time. With queues that are either long or empty, the average only settles slowly.`;
    }
    let player = null;
    film = simulate();
    player = new Player(fig, { frames: film, interval: 105, say, apply: draw });
    const again = () => { film = simulate(); player.setFrames(film); player.play(); };
    const tool = tools(ui);
    tool.slider("Utilization", { min: 10, max: 96, value: load, format: (v) => `${v} %` }, (v) => { load = v; again(); });
    tool.toggle("The requests come", [["random", "at random times"], ["clock", "like a clock"]], "random", (v) => { clock = v === "clock"; again(); });
    player.playWhenVisible();
  });

  /* ============================================ the same area, counted in two ways */
  register("little-area", (fig) => {
    const W = 872, H = 382, N = 6, T = 24, U = 25.5, X0 = 112, Y0 = 48, RH = 24, YB = 344, SQ = 22, WORK = 3, TONE = ["is-c5", "is-c1", "is-c6", "is-c0", "is-c3", "is-c2"], ms = (v) => (Number.isInteger(v) ? v : v.toFixed(1));
    let arrive = [1, 2, 3, 11, 12, 13], last = false, bars;
    const ui = frame(fig, { title: "The same area, counted in two ways" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    // One worker, and each request needs 1.5 ms (3 squares). Who comes next: the first one that waits, or the last one?
    function serve(times) {
      const wait = [], out = times.map((a) => ({ a })); let t = 0, i = 0, done = 0;
      while (done < N) {
        while (i < N && times[i] <= t) wait.push(i++);
        if (!wait.length) { t = times[i]; continue; }
        const r = last ? wait.pop() : wait.shift();
        out[r].s = t; t += WORK; out[r].e = t; done++;
      }
      return out;
    }
    const height = (c) => bars.filter((b) => b.a <= c && b.e > c).length;
    function draw(f, _, instant) {
      const list = [], t = Math.min(f, T), lit = Math.max(0, f - T), end = f > T + N, X = (c) => X0 + c * U, area = sum(bars.map((b) => b.e - b.a));
      list.push({ k: "n0", t: "text", x: X0 - 16, y: Y0 - 24, s: "requests", a: "end", c: "is-strong", f: 13 }, { k: "n1", t: "text", x: X0 - 16, y: YB - 44, s: "requests in", a: "end", c: "is-strong", f: 13 }, { k: "n2", t: "text", x: X0 - 16, y: YB - 28, s: "the service", a: "end", c: "is-strong", f: 13 });
      range(13).forEach((i) => list.push({ k: `x${i}`, t: "text", x: X(2 * i), y: YB + 18, s: i === 12 ? "12 ms" : i, c: "is-tick" }));
      list.push({ k: "ax", t: "line", x: X0, y: YB + 1, x2: X(T), y2: YB + 1, c: "is-axis" });
      range(5).forEach((i) => list.push({ k: `g${i}`, t: "line", x: X0, y: YB - (i + 1) * SQ, x2: X(T), y2: YB - (i + 1) * SQ, c: "is-hair is-grid" }));
      bars.forEach((b, r) => {
        const y = Y0 + r * RH, on = lit > r;
        list.push({ k: `t${r}`, t: "text", x: X0 - 16, y, s: r + 1, a: "end", c: "is-tick" }, { k: `l${r}`, t: "line", x: X0, y, x2: X(T), y2: y, c: "is-hair is-grid" });
        for (let c = b.a; c < b.e; c++) {
          const work = c >= b.s, down = c < t;
          list.push({ k: `a${r}-${c}`, t: "cell", x: X(c) + U / 2, y, w: U - 2, h: RH - 4, r: 4, c: `${TONE[r]} ${work ? "is-f" : ""} bd-flat`, o: on || !down ? 1 : 0.3, g: on && !end ? 0.7 : 0, z: 0.2, time: 0.5 });
          if (down) { const below = bars.slice(0, r).filter((q) => q.a <= c && q.e > c).length; list.push({ k: `b${r}-${c}`, t: "cell", x: X(c) + U / 2, y: YB - (below + 0.5) * SQ, w: U - 2, h: SQ - 2, r: 4, c: `${TONE[r]} ${work ? "is-f" : ""} bd-flat`, start: [X(c) + U / 2, y], time: 0.55, ease: "io", g: on && !end ? 0.7 : 0, z: 0.4 }); }
        }
        if (on) list.push({ k: `s${r}`, t: "text", x: X(T) + 14, y, s: `${ms((b.e - b.a) / 2)} ms`, a: "start", c: "is-num is-strong", f: 13 });
      });
      if (t < T || lit === 0) list.push({ k: "now", t: "line", x: X(t), y: Y0 - 16, x2: X(t), y2: YB, c: "is-cur is-bold" }, t < T && { k: "nn", t: "text", x: X(t) + (t > 19 ? -8 : 8), y: Y0 - 24, s: plural(height(t), "request"), a: t > 19 ? "end" : "start", c: "is-cur is-num", f: 13 });
      board.draw(list, instant);
      const under = sum(range(t, height)) / 2, rows = sum(bars.slice(0, lit).map((b) => b.e - b.a)) / 2;
      show([["area under the curve", `${ms(under)} ms`, end ? "is-ok" : ""], ["the bars together", lit ? `${ms(rows)} ms` : "–", end ? "is-ok" : ""]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const total = sum(bars.map((b) => b.e - b.a)) / 2;
      return f === 0 ? "Six requests come to one worker. The pale part of a bar is the time that a request waits, and the full part is its work. Every square is half a millisecond of one request."
        : f < T ? "We go through the time from left to right. At every moment, we count the requests in the service and add this number to the curve, collecting the squares **column by column**."
        : f === T ? `The area under the curve is ${ms(total)} ms. Dividing it by the 12 ms of the whole run, we get the **mean number of requests** in the service: ${(total / 12).toFixed(2)}.`
        : f <= T + N ? "Now we count the same squares **row by row**. The length of a bar is the time that its request spends in the service."
        : `Since it's **the same area**, both sums agree. The mean number of requests, ${ms(total)}/12 = ${(total / 12).toFixed(2)}, is the rate, 6/12 = 0.5 requests per ms, times the mean time, ${ms(total)}/6 = ${(total / 6).toFixed(2)} ms.`;
    }
    bars = serve(arrive);
    const player = new Player(fig, { frames: range(T + N + 2), interval: 420, say, apply: draw });
    const tool = tools(ui);
    let seed = 1;
    tool.button("Other requests", () => {
      do { const rand = rng(100 + seed++), at = new Set(); while (at.size < N) at.add(Math.floor(rand() * 17)); arrive = [...at].sort((a, b) => a - b); bars = serve(arrive); } while (Math.max(...bars.map((b) => b.e)) > T || Math.max(...range(T, height)) < 3 || Math.max(...range(T, height)) > 5);
      player.go(0); player.play();
    });
    tool.toggle("The worker takes", [["first", "the first one that waits"], ["last", "the last one"]], "first", (v) => { last = v === "last"; bars = serve(arrive); draw(player.i, player.i, false); });
    player.playWhenVisible();
  });

  /* ============================================ two kinds of samples */
  register("cpu-wall-profile", (fig) => {
    const W = 872, H = 444, WORKERS = 4, T = 160, EVERY = 4, X0 = 96, PX = 4.72, Y0 = 44, RH = 33, BH = 19, FY = 422, FH = 26, FW = 372;
    const TONE = { write: "is-c5 bd-solid", find: "is-c2 bd-solid", reply: "is-c2 bd-solid", lock: "is-c7 bd-solid", idle: "" };
    const STACK = { write: ["main", "work", "handle", "answer", "write_log", "write"], find: ["main", "work", "handle", "answer", "find"], reply: ["main", "work", "handle", "reply"], lock: ["main", "work", "handle", "mutex.lock"], idle: ["main", "work", "wait"] };
    const ui = frame(fig, { title: "Two profiles of the same four workers" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    /* The first version of the service. A worker needs the lock for 1 ms of other work and for 4 ms in
       write. (In the real service this takes some microseconds, but then we couldn't see it.) */
    const parts = [], samples = [];
    (function simulate() {
      const rand = rng(11), free = new Array(WORKERS).fill(0); let t = 1, lock = 0;
      const add = (w, s, a, b) => { if (b > a && a < T) parts.push({ w, s, a, b: Math.min(b, T) }); };
      while (t < T) {
        const w = free.indexOf(Math.min(...free)), begin = Math.max(t, free[w]), get = Math.max(begin, lock);
        add(w, "idle", free[w], begin); add(w, "lock", begin, get); add(w, "find", get, get + 1); add(w, "write", get + 1, get + 5); add(w, "reply", get + 5, get + 6.2);
        lock = get + 5; free[w] = get + 6.2;
        t += -Math.log(1 - rand()) * 5.9;
      }
      free.forEach((f, w) => add(w, "idle", f, T));
      const at = (w, x) => parts.find((p) => p.w === w && p.a <= x && x < p.b);
      range(WORKERS).forEach((w) => {
        for (let x = 1 + w; x < T; x += EVERY) samples.push({ kind: "wall", w, t: x, s: at(w, x).s });
        let used = 0;   // the time that this thread has been on a core
        parts.filter((p) => p.w === w && p.s !== "idle" && p.s !== "lock").sort((a, b) => a.a - b.a).forEach((p) => { for (let x = (Math.floor(used / EVERY) + 1) * EVERY; x <= used + p.b - p.a; x += EVERY) samples.push({ kind: "cpu", w, t: p.a + x - used, s: p.s }); used += p.b - p.a; });
      });
    })();
    let chosen = null;
    const X = (t) => X0 + t * PX, Y = (w) => Y0 + w * RH;
    // The boxes of a flame graph: one for each beginning of a stack, side by side in the order of their names.
    function flame(list) {
      const boxes = [], go = (items, depth, x, name) => {
        if (depth) boxes.push({ name, path: items[0].path.slice(0, depth).join(";"), depth, x, n: items.length });
        const kids = [...new Set(items.map((q) => q.path[depth]).filter(Boolean))].sort();
        for (const kid of kids) { const part = items.filter((q) => q.path[depth] === kid); go(part, depth + 1, x, kid); x += part.length; }
      };
      if (list.length) go(list.map((q) => ({ path: STACK[q.s] })), 0, 0, "");
      return boxes;
    }
    const color = (name) => ({ write: "is-c5", find: "is-c2", reply: "is-c2", "mutex.lock": "is-c7", wait: "is-slot bd-flat" })[name] || "";
    function draw(now, _, instant) {
      const list = [], live = !instant && player && player.playing, glide = live ? { time: 0.24, ease: "lin" } : {};
      range(WORKERS).forEach((w) => list.push({ k: `n${w}`, t: "text", x: X0 - 14, y: Y(w), s: `worker ${w + 1}`, a: "end", c: "is-strong", f: 12.5 }, { k: `l${w}`, t: "line", x: X0, y: Y(w), x2: X(T), y2: Y(w), c: "is-hair is-grid" }));
      parts.forEach((p, i) => { if (p.a >= now || p.s === "idle") return; const b = Math.min(p.b, now); list.push({ k: `p${i}`, t: "area", x: X(p.a), y: Y(p.w) - BH / 2, w: Math.max(1, (b - p.a) * PX - 0.8), h: BH, r: 3, c: TONE[p.s], o: p.s === "lock" ? 0.42 : 0.95, ...glide }); });
      const taken = samples.filter((q) => q.t <= now), on = (q) => chosen && chosen.kind === q.kind && STACK[q.s].slice(0, chosen.depth).join(";") === chosen.path;
      samples.forEach((q, i) => { if (q.t > now) return; const hit = on(q); list.push({ k: `s${i}`, t: "dot", x: X(q.t), y: Y(q.w) + (q.kind === "cpu" ? -BH / 2 - 3.5 : BH / 2 + 3.5), r: hit ? 4 : 2.3, c: q.kind === "cpu" ? "is-c0 is-f bd-flat" : "is-c1 is-f bd-flat", o: chosen && !hit ? 0.28 : 1, z: 0.5, g: hit ? 1 : 0 }); });
      if (now < T) list.push({ k: "now", t: "line", x: X(now), y: Y0 - 18, x2: X(now), y2: Y(3) + 18, c: "is-cur is-bold", ...glide });
      // The key: which colour is which?
      [["write", "is-c5 bd-solid"], ["other work", "is-c2 bd-solid"], ["waits for the lock", "is-c7 bd-solid"]].reduce((x, [s, c], i) => { list.push({ k: `k${i}`, t: "area", x, y: Y(4) - 5, w: 18, h: 11, r: 3, c, o: i === 2 ? 0.42 : 0.95 }, { k: `kt${i}`, t: "text", x: x + 24, y: Y(4) + 1, s, a: "start" }); return x + 42 + s.length * 7; }, X0);
      // Two flame graphs, one for each kind of sample.
      [["cpu", "a sample after 4 ms on a core", "is-c0", 40], ["wall", "a sample every 4 ms", "is-c1", 460]].forEach(([kind, title, c, x]) => {
        const mine = taken.filter((q) => q.kind === kind), unit = FW / Math.max(1, mine.length);
        list.push({ k: `d${kind}`, t: "dot", x: x + 5, y: FY - 6 * FH - 32, r: 4, c: `${c} is-f bd-flat` }, { k: `t${kind}`, t: "text", x: x + 17, y: FY - 6 * FH - 32, s: title, a: "start", c: `${c} is-strong`, f: 13.5 }, { k: `c${kind}`, t: "text", x: x + FW, y: FY - 6 * FH - 32, s: plural(mine.length, "sample"), a: "end", c: "is-num" });
        list.push({ k: `b${kind}`, t: "line", x, y: FY + 2, x2: x + FW, y2: FY + 2, c: "is-axis" });
        flame(mine).forEach((b) => { const w = b.n * unit, key = `${kind}|${b.path}`, picked = chosen && chosen.key === key; list.push({ k: key, t: "cell", x: x + (b.x + b.n / 2) * unit, y: FY - (b.depth - 0.5) * FH, w: Math.max(2, w - 2), h: FH - 2, r: 4, s: w > b.name.length * 7.6 + 6 ? b.name : "", f: 12, c: `is-mono is-pick ${color(b.name)} ${["write", "mutex.lock", "find", "reply"].includes(b.name) ? "is-f" : ""} ${picked ? "is-on is-thick" : ""}`, g: picked ? 1 : 0, z: picked ? 0.8 : 0.2, time: 0.35 }); });
      });
      board.draw(list, instant);
      if (chosen) { const all = taken.filter((q) => q.kind === chosen.kind), n = all.filter(on).length; ui.setCaption(`\`${chosen.name}\` is in **${n} of the ${all.length} samples**.${chosen.name === "mutex.lock" ? " In all of them, a worker waits for the lock and isn't on any core." : chosen.name === "wait" ? " In all of them, a worker waits for the next request." : " The figure shows where they are."}`); }
      else ui.setCaption(say(now));
    }
    function say(now) {
      const wall = samples.filter((q) => q.kind === "wall");
      return now === 0 ? "Four workers share one lock, and we take two kinds of samples from them. (This is a model. In the real service, a click only takes a few microseconds.)"
        : now < T ? "An orange sample requires 4 ms on a core. The turquoise ones come every 4 ms, **whatever the thread is doing**."
        : `The left profile **knows nothing about the lock**, since a waiting thread isn't on any core. On the right, ${wall.filter((q) => q.s === "lock").length} of the ${wall.length} samples are in \`mutex.lock\`. Click on a box to see its samples.`;
    }
    const player = new Player(fig, { frames: range(T / 4 + 1, (i) => 4 * i), interval: 250, say, apply: draw });
    board.pick((key) => {
      const [kind, path] = key.split("|"), names = path.split(";");
      player.pause();
      chosen = chosen && chosen.key === key ? null : { key, kind, path, depth: names.length, name: names[names.length - 1] };
      draw(player.frames[player.i], player.i, false);
    });
    fig.addEventListener("click", (e) => { if (chosen && e.target.closest(".viz-btn, .viz-play")) chosen = null; });
    player.playWhenVisible();
  });

  /* ============================================ a system call under the lock */
  register("lock-syscall", (fig) => {
    const W = 872, H = 424, T = 96, X0 = 104, PX = 5.35, RH = 25, BH = 17, YA = 56, YB = 226, FX = 664, COUNT = 1, WRITE = 7, COPY = 0.8, WAKE = 24;
    const ui = frame(fig, { title: "The log, inside and outside of the lock" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const X = (t) => X0 + t * PX;
    let crashed = false;
    const rand = rng(23), arrive = []; for (let t = 1; t < T; t += 0.6 + -Math.log(1 - rand()) * 2.9) arrive.push(t);
    // Both versions get the same clicks. One bar for each part of the work: it waits, it counts, it writes, it copies its line.
    function run(after) {
      const free = [0, 0, 0, 0], bars = [], lines = []; let lock = 0;
      arrive.forEach((a, id) => {
        const w = free.indexOf(Math.min(...free)), begin = Math.max(a, free[w]);
        if (begin >= T) return;
        const get = Math.max(begin, lock), put = (s, x, y) => { if (y > x && x < T) bars.push({ w, s, a: x, b: y, id }); };
        put("wait", begin, get); put("count", get, get + COUNT);
        if (after) { put("copy", get + COUNT, get + COUNT + COPY); lock = get + COUNT; free[w] = get + COUNT + COPY; lines.push({ id, at: free[w] }); }
        else { put("write", get + COUNT, get + COUNT + WRITE); lock = free[w] = get + COUNT + WRITE; lines.push({ id, at: lock, safe: lock }); }
        free[w] += 0.4;
      });
      const calls = [];
      if (after) for (let t = WAKE; t < T + WAKE; t += WAKE) { calls.push({ a: t, b: t + WRITE }); lines.forEach((l) => { if (l.at <= t && !l.safe) { l.safe = t + WRITE; l.call = t; } }); }
      else lines.forEach((l) => calls.push({ a: l.at - WRITE, b: l.at }));
      return { bars, lines, calls };
    }
    const both = [run(false), run(true)];
    const TONE = { wait: "is-c7 bd-solid", count: "is-c2 bd-solid", write: "is-c5 bd-solid", copy: "is-c3 bd-solid" };
    function draw(now, _, instant) {
      const list = [], live = !instant && player && player.playing, glide = live ? { time: 0.24, ease: "lin" } : {};
      [[YA, "Before: the system call is inside the lock", 4], [YB, "After: a line is only copied, and one thread writes them all", 5]].forEach(([y0, title, rows], v) => {
        const Y = (r) => y0 + r * RH;
        list.push({ k: `t${v}`, t: "text", x: X0, y: y0 - 27, s: title, a: "start", c: "is-strong", f: 13.5 });
        range(rows).forEach((r) => list.push({ k: `n${v}-${r}`, t: "text", x: X0 - 12, y: Y(r), s: r < 4 ? `worker ${r + 1}` : "the writer", a: "end", c: r < 4 ? "" : "is-c1 is-strong", f: 12 }, { k: `l${v}-${r}`, t: "line", x: X0, y: Y(r), x2: X(T), y2: Y(r), c: "is-hair is-grid" }));
        const put = (k, a, b, r, c, more) => { const e = Math.min(b, now, T); if (e > a) list.push({ k, t: "area", x: X(a), y: Y(r) - BH / 2, w: Math.max(1.2, (e - a) * PX - 0.7), h: BH, r: 3, c, ...glide, ...more }); };
        both[v].bars.forEach((b, i) => put(`b${v}-${i}`, b.a, b.b, b.w, TONE[b.s], { o: b.s === "wait" ? 0.4 : 0.95 }));
        if (v) both[v].calls.forEach((c, i) => put(`c${i}`, c.a, c.b, 4, "is-c5 bd-solid"));
        // The file, and in the second version also the buffer.
        const done = both[v].lines.filter((l) => l.at <= now), safe = done.filter((l) => l.safe <= now), held = done.filter((l) => l.safe > now);
        const box = (k, y, h, name, c) => list.push({ k, t: "area", x: FX, y, w: 188, h, r: 11, c }, { k: `${k}n`, t: "text", x: FX + 12, y: y + 15, s: name, a: "start", c: `${c} is-strong`, f: 12.5 });
        const spot = (y, i) => [FX + 27 + (i % 4) * 44.5, y + 33 + Math.floor(i / 4) * 9.5];
        const yFile = v ? y0 + 58 : y0 - 16;
        box(`f${v}`, yFile, 100, "the file", "is-c5");
        if (v) box("buf", y0 - 28, 74, "the buffer", crashed ? "is-bad" : "is-c3");
        safe.forEach((l, i) => { const [x, y] = spot(yFile, i); list.push({ k: `z${v}-${l.id}`, t: "cell", x, y, w: 38, h: 5.5, r: 2.5, c: "is-c5 is-f bd-flat", start: [X(l.at), Y(1)], time: 0.7, hop: 0 }); });
        if (v) held.forEach((l, i) => { const moving = l.call < now && !crashed, [x, y] = moving ? [FX + 94, yFile - 6] : spot(y0 - 28, i); list.push({ k: `z${v}-${l.id}`, t: "cell", x, y, w: 38, h: 5.5, r: 2.5, c: crashed ? "is-bad is-f bd-flat" : "is-c3 is-f bd-flat", start: [X(l.at), Y(1)], time: 0.7, hop: 0, o: moving ? 0.55 : 1 }); });
      });
      const key = [["counts the click", "is-c2 bd-solid"], ["write", "is-c5 bd-solid"], ["copies its line", "is-c3 bd-solid"], ["waits for the lock", "is-c7 bd-solid"]];
      key.reduce((x, [s, c], i) => { list.push({ k: `k${i}`, t: "area", x, y: YB + 5 * RH - 1, w: 18, h: 11, r: 3, c, o: i === 3 ? 0.4 : 0.95 }, { k: `kt${i}`, t: "text", x: x + 24, y: YB + 5 * RH + 5, s, a: "start" }); return x + 44 + s.length * 6.6; }, X0);
      if (now < T) [[YA, 3], [YB, 4]].forEach(([y, r], v) => list.push({ k: `now${v}`, t: "line", x: X(now), y: y - 14, x2: X(now), y2: y + r * RH + 13, c: `${crashed && v ? "is-bad" : "is-cur"} is-bold`, ...glide }));
      board.draw(list, instant);
      const n = both.map((q) => q.lines.filter((l) => l.at <= now).length), c = both.map((q) => q.calls.filter((k) => k.a < now).length), lost = both[1].lines.filter((l) => l.at <= now && l.safe > now).length;
      show([["clicks that got their answer: before", n[0]], ["after", n[1], n[1] > n[0] ? "is-ok" : ""], ["system calls: before", c[0]], ["after", c[1], c[0] > c[1] ? "is-ok" : ""]]);
      ui.setCaption(crashed ? `The service crashes, and the ${plural(lost, "line")} in the buffer ${lost === 1 ? "is" : "are"} **lost**, although these clicks have got their answers. The description of the service allows this, since a line can come up to one second late.` : say(now));
    }
    function say(now) {
      return now === 0 ? "Both versions get the same clicks. (This is a model. In our service, the writer only wakes up every 10 ms, and hundreds of clicks come in this time.)"
        : now < WAKE + 8 ? "In the first version, one worker is in `write`, and the others **wait for its lock**. In the second one, a click only needs the lock to be counted."
        : now < T ? "The writer takes the whole buffer and writes all of its lines with **one system call**. In the meantime, the workers simply carry on."
        : `Before, there was one system call for every click. Now there's **one for about ${Math.round(both[1].lines.filter((l) => l.at <= T).length / Math.max(1, both[1].calls.filter((k) => k.a < T).length))} clicks**, and nobody holds the lock while it runs.`;
    }
    const player = new Player(fig, { frames: range(T / 2 + 1, (i) => 2 * i), interval: 250, say, apply: (t, i, instant) => { crashed = false; draw(t, i, instant); } });
    tools(ui).button("The service crashes", () => { player.pause(); if (player.i < 4) player.go(20); crashed = true; draw(player.frames[player.i], player.i, false); });
    player.playWhenVisible();
  });

  /* ============================================ which section of the pipe is the narrowest? */
  register("next-bottleneck", (fig) => {
    const W = 872, H = 402, YC = 176, X0 = 74, SW = 106, N = 76, FRAMES = 200, GX = 688, GY = 60, GW = 164, GH = 268;
    // The rates of a model, in dots for each frame. The last section can't become wider.
    const PART = [["the log", "write", 0.55, 9], ["the wake-up", "futex", 1.25, 8], ["the lock", "one for all", 2.3, 7], ["the page", "top ten", 3.4, 8], ["the cores", "8 cores", 4.6, 4.6]];
    let cap, view, bars, dots, credit, film, note = "", turn = 0;
    const ui = frame(fig, { title: "One pipe with five sections" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const X = (s) => X0 + s * SW, tall = (c) => 15 + 30 * Math.log2(1 + c * 1.15);
    /* A closed circle of 76 dots. Each section lets its number of dots through in a frame, the others
       wait in front of it, and a dot needs six frames for the way through a section. */
    function simulate() {
      const list = [];
      for (let f = 0; f < FRAMES; f++) {
        cap.forEach((c, s) => {
          const wait = dots.filter((d) => d.s === s && d.u < 0).sort((a, b) => a.since - b.since);
          credit[s] = Math.min(credit[s] + c, wait.length ? 1e9 : 1);
          while (credit[s] >= 1 && wait.length) { credit[s]--; wait.shift().u = 0; }
        });
        dots.forEach((d) => { if (d.u >= 0) { d.u += 1 / 6; if (d.u > 0.999) { d.s = (d.s + 1) % 5; if (d.s === 0) d.life++; d.u = -1; d.since = turn + d.id / 100; } } });
        turn++;
        view = view.map((h, s) => h + 0.16 * (tall(cap[s]) - h));   // a section becomes wide slowly
        list.push({ view: [...view], dots: dots.map((d) => ({ ...d })), cap: [...cap], bars: bars.map((b) => ({ ...b })), note });
      }
      return list;
    }
    function reset() { cap = PART.map((p) => p[2]); view = cap.map(tall); bars = [{ s: -1, rate: Math.min(...cap) }]; credit = [0, 0, 0, 0, 0]; turn = 0; note = ""; const rand = rng(5); dots = range(N, (id) => ({ id, s: 0, u: -1, since: rand(), lane: rand() * 2 - 1, row: Math.floor(rand() * 1000), life: 0 })); }
    function draw(f, _, instant) {
      const list = [], live = !instant && player && player.playing, glide = live ? { time: 0.16, ease: "lin" } : {}, rate = Math.min(...f.cap), slow = f.cap.indexOf(rate);
      // The half of the height of the pipe at the place x: smooth from one section to the next, and open at the left.
      const half = (x) => { const u = (x - X0) / SW, s = Math.max(0, Math.min(4, Math.floor(u))), v = u - s, h = f.view, mix = (a, b, w) => a + (b - a) * w * w * (3 - 2 * w); if (x < X0) return mix(h[0], 112, Math.min(1, (X0 - x) / 44)); return v < 0.14 && s ? mix(h[s - 1], h[s], 0.5 + v / 0.28) : v > 0.86 && s < 4 ? mix(h[s], h[s + 1], (v - 0.86) / 0.28) : h[s]; };
      const DX = 5; let up = "", down = "";
      for (let x = X0 - 44; x < X0 + 5 * SW + 1; x += DX) {
        up += `${up ? "L" : "M"}${x} ${(YC - half(x)).toFixed(1)}`; down += `${down ? "L" : "M"}${x} ${(YC + half(x)).toFixed(1)}`;
      }
      range(5).forEach((s) => {
        const c = `${s === slow ? "is-bad" : "is-c5"} bd-solid`, EDGE = 0.14 * SW, put = (k, x, w, h) => list.push({ k, t: "area", x, y: YC - h, w, h: 2 * h, r: 0, c, o: 0.14, g: 0, time: 0.1 });
        put(`w${s}`, X(s) + (s ? EDGE : 0), SW - (s ? EDGE : 0) - (s < 4 ? EDGE : 0), f.view[s]);
        if (s) range(5).forEach((i) => put(`wl${s}-${i}`, X(s) + i * EDGE / 5, EDGE / 5, half(X(s) + (i + 0.5) * EDGE / 5)));
        if (s < 4) range(5).forEach((i) => put(`wr${s}-${i}`, X(s + 1) - EDGE + i * EDGE / 5, EDGE / 5, half(X(s + 1) - EDGE + (i + 0.5) * EDGE / 5)));
      });
      list.push({ k: "up", t: "path", d: up, c: "is-c5", g: 0.15 }, { k: "down", t: "path", d: down, c: "is-c5", g: 0.15 });
      PART.forEach(([name, sub], s) => {
        const bad = s === slow, x = X(s), u = rate / f.cap[s];
        list.push({ k: `h${s}`, t: "cell", x: x + SW / 2, y: YC, w: SW - 4, h: 2 * f.view[s], r: 8, c: "is-pick is-bare", g: 0, z: 0 });
        list.push({ k: `n${s}`, t: "text", x: x + SW / 2, y: YC + 128, s: name, c: `${bad ? "is-bad" : ""} is-strong`, f: 13 }, { k: `m${s}`, t: "text", x: x + SW / 2, y: YC + 145, s: sub, c: "", f: 11.5 });
        list.push({ k: `g${s}`, t: "area", x: x + 14, y: YC + 160, w: SW - 28, h: 9, r: 4.5, c: "is-soft" }, { k: `u${s}`, t: "area", x: x + 14, y: YC + 160, w: (SW - 28) * u, h: 9, r: 4.5, c: `${u > 0.95 ? "is-bad" : "is-c5"} bd-solid`, time: 0.7 }, { k: `v${s}`, t: "text", x: x + SW / 2, y: YC + 183, s: `${pc(Math.round(100 * u))} busy`, c: `is-num ${u > 0.95 ? "is-bad" : ""}`, f: 12 });
      });
      // The dots: on their way through a section, or in a pile in front of it. In the pile, a dot keeps its row and only moves forward.
      const pile = range(5, () => ({}));
      [...f.dots].sort((a, b) => a.since - b.since).forEach((d) => {
        if (d.u >= 0) { const x = X(d.s) + 5 + d.u * (SW - 5); list.push({ k: `d${d.id}-${d.life}`, t: "dot", x, y: YC + d.lane * (half(x) - 8), r: 4.2, c: "is-c5 is-f bd-flat", ...glide }); return; }
        const room = d.s ? f.view[d.s - 1] - 7 : 100, rows = Math.max(1, Math.floor((2 * room) / 10.4)) | 1, row = (d.row % rows) - (rows >> 1), col = pile[d.s][row] = (pile[d.s][row] ?? -1) + 1;
        const x = X(d.s) - 6 - (col + Math.abs(row) * 0.32) * 10.4;
        if (d.s === 0 && x < 8) return;
        list.push({ k: `d${d.id}-${d.life}`, t: "dot", x, y: YC + row * 10.4, r: 4.6, c: `${d.s === slow ? "is-c0" : "is-c5"} is-f bd-flat`, ...(live ? { time: 0.2 } : {}) });
      });
      // One bar for each step.
      const top = 5, bw = 22, max = PART.length;
      list.push({ k: "bn", t: "text", x: GX, y: GY - 32, s: "highest rate", a: "start", c: "is-strong", f: 13 }, { k: "bm", t: "text", x: GX, y: GY - 15, s: "after each step", a: "start", c: "" }, { k: "bx", t: "line", x: GX, y: GY + GH, x2: GX + GW, y2: GY + GH, c: "is-axis" });
      f.bars.slice(-max).forEach((b, i) => { const h = (b.rate / top) * (GH - 20), x = GX + 4 + i * (GW / max); list.push({ k: `b${f.bars.length > max ? f.bars.length - max + i : i}`, t: "area", x, y: GY + GH - h, w: bw, h, r: 4, c: `${b.same ? "is-c7" : "is-c5"} bd-solid`, time: 0.7 }, { k: `bl${f.bars.length > max ? f.bars.length - max + i : i}`, t: "text", x: x + bw / 2, y: GY + GH + 15, s: b.s < 0 ? "start" : ["log", "wake", "lock", "page"][b.s], c: "is-tick", f: 10.5 }); });
      board.draw(list, instant);
      ui.setCaption(say(f));
    }
    function say(f) {
      return f.note || "The requests pass through five sections, and the narrowest one sets the pace. At the start, this is **the log**. Click on a section to make it wider. (The widths of this model aren't measured.)";
    }
    reset();
    film = simulate();
    const player = new Player(fig, { frames: film.slice(20), interval: 120, say, apply: draw });
    const go = () => { film = simulate(); player.setFrames(film); player.play(); };
    board.pick((key) => {
      if (!/^h\d$/.test(key)) return;
      // Go on from the frame that the reader sees.
      const now = player.frames[player.i], s = +key[1], old = Math.min(...now.cap), slow = now.cap.indexOf(old);
      cap = [...now.cap]; view = [...now.view]; dots = now.dots.map((d) => ({ ...d })); bars = now.bars.map((b) => ({ ...b }));
      if (s === 4) note = slow === 4 ? "**All cores are busy** now. To get more requests through, we must either give them less work for each request, or buy a second machine." : "This machine has no more cores. But the cores **aren't the problem** yet, since other sections are narrower.";
      else if (cap[s] === PART[s][3]) note = `This section is already wide. The narrowest one is now ${PART[slow][0]}.`;
      else {
        cap[s] = PART[s][3];
        const next = Math.min(...cap), at = cap.indexOf(next);
        bars.push({ s, rate: next, same: s !== slow });
        note = s === slow ? `${PART[s][0][0].toUpperCase()}${PART[s][0].slice(1)} is no longer the problem, and **${(next / old).toFixed(1)} times as many requests** get through. They now wait in front of ${PART[at][0]}, which was always this narrow. We just couldn't see it.` : `**Nothing changes.** We've improved a section that nobody was waiting for, and the requests still pile up in front of ${PART[slow][0]}.`;
      }
      go();
    });
    tools(ui).button("Start again", () => { reset(); go(); });
    player.playWhenVisible();
  });

  /* ============================================ one lock, or one for each shard? */
  register("page-shards", (fig) => {
    const W = 872, H = 402, S = 16, X0 = 36, CW = 50, YT = 176, TH = 74, YF = 14, PITCH = 9.6, FRAMES = 150, RATE = 3, SERVE = 6, SCAN = 20, PAGES = [16, 90], YC = 290, FALL = 3;
    let shards = false, film;
    const ui = frame(fig, { title: "The page and the clicks" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    // How many clicks does a shard get? 200,000 links, and the link number k gets a share of 1/k of the clicks. The hash is a random one.
    const share = (() => { const rand = rng(9), out = new Float64Array(S); let all = 0; for (let k = 1; k <= 200000; k++) { out[Math.floor(rand() * S)] += 1 / k; all += 1 / k; } return [...out].map((v) => v / all); })();
    const order = share.indexOf(Math.max(...share));
    /* A model with steps of 1 ms: 3 clicks come in each step, and a lock can serve 6 of them. The page
       needs 20 ms for all links, and it takes the only lock, or the lock of one shard after the other. */
    function simulate() {
      const rand = rng(31), clicks = [], out = []; let id = 0;
      for (let t = 0; t < FRAMES; t++) {
        for (let i = 0; i < RATE; i++) { let u = rand(), s = 0; while (s < S - 1 && u >= share[s]) u -= share[s++]; clicks.push({ id: id++, s, at: t + FALL, cell: Math.floor(rand() * 12) }); }
        const page = PAGES.find((p) => t >= p && t < p + SCAN), scan = page == null ? null : (t - page) / SCAN * S;
        const shut = (s) => scan != null && (!shards || Math.floor(scan) === s || Math.floor(scan + S / SCAN - 0.001) === s);
        const quota = range(shards ? S : 1, () => SERVE);
        clicks.forEach((c) => { if (c.done != null || c.at > t || shut(c.s) || quota[shards ? c.s : 0] < 1) return; quota[shards ? c.s : 0]--; c.done = t; });
        out.push({ t, scan, shut: range(S, shut), live: clicks.filter((c) => c.done == null || c.done === t).map((c) => ({ ...c })), n: clicks.filter((c) => c.at <= t).length, waited: clicks.filter((c) => (c.done ?? t) - c.at > 0).length, worst: Math.max(0, ...clicks.filter((c) => c.at <= t).map((c) => (c.done ?? t) - c.at)) });
      }
      return out;
    }
    function draw(f, _, instant) {
      const list = [], live = !instant && player && player.playing, X = (s) => X0 + s * CW + CW / 2, stack = range(S, () => 0), glide = live ? { time: 0.12, ease: "lin" } : {};
      if (!shards) list.push({ k: "table", t: "area", x: X0 - 2, y: YT, w: S * CW + 4, h: TH, r: 11, c: f.scan == null ? "is-c5" : "is-bad", time: 0.25 });
      range(S).forEach((s) => {
        const shut = f.shut[s];
        list.push({ k: `s${s}`, t: "area", x: X(s) - CW / 2 + 2, y: YT, w: CW - 4, h: TH, r: 9, c: shards ? (shut ? "is-bad" : "is-c5") : "is-soft bd-flat", o: shards ? 1 : 0.4, time: 0.25 });
        range(12).forEach((i) => list.push({ k: `c${s}-${i}`, t: "area", x: X(s) - 17 + (i % 3) * 12.4, y: YT + 11 + Math.floor(i / 3) * 14, w: 9.6, h: 8, r: 2, c: "is-c7 bd-solid", o: 0.28 }));
        // The lock: a closed bar over its shard, or an open one.
        if (shards) list.push({ k: `k${s}`, t: "line", x: X(s) - 19, y: YT - 6, x2: X(s) + (shut ? 19 : -9), y2: YT - 6, c: `${shut ? "is-bad is-wide" : "is-ok is-thick"}`, time: 0.2, g: shut ? 0.8 : 0 });
        const h = share[s] * 420;
        list.push({ k: `b${s}`, t: "area", x: X(s) - 13, y: YC + 34, w: 26, h, r: 4, c: `${s === order ? "is-c0" : "is-c5"} bd-solid`, o: 0.9 }, { k: `bt${s}`, t: "text", x: X(s), y: YC + 24, s: (100 * share[s]).toFixed(1), c: `is-tick ${s === order ? "is-c0" : ""}` });
      });
      if (!shards) list.push({ k: "k", t: "line", x: X0, y: YT - 6, x2: f.scan == null ? X0 + 60 : X0 + S * CW, y2: YT - 6, c: f.scan == null ? "is-ok is-thick" : "is-bad is-wide", time: 0.3, g: f.scan == null ? 0 : 0.8 });
      list.push({ k: "bn", t: "text", x: X0, y: YC + 4, s: "clicks for each part of the table, in %", a: "start", c: "is-strong", f: 12.5 }, { k: "nk", t: "text", x: X0 + S * CW, y: YC + 4, s: `the table: 200,000 links, ${shards ? "16 locks" : "one lock"}`, a: "end", c: "is-strong", f: 12.5 });
      // The page reads the table from left to right.
      if (f.scan != null) list.push({ k: "scan", t: "area", x: X0 + f.scan * CW, y: YT - 1, w: CW / 1.3, h: TH + 2, r: 6, c: "is-cur", g: 1, ...glide }, { k: "scant", t: "text", x: Math.min(X0 + f.scan * CW + 20, X0 + S * CW - 60), y: YT + TH + 14, s: "the page reads", c: "is-cur is-strong", ...glide });
      // The clicks fall into their parts, or they wait above them.
      f.live.forEach((c) => {
        const x = X(c.s), key = `q${c.id}`;
        if (c.done === f.t) { list.push({ k: key, t: "dot", x: x - 12 + (c.cell % 3) * 12.4, y: YT + 15 + Math.floor(c.cell / 3) * 14, r: 4, c: "is-ok is-f", g: 0.6, o: 0.9, ...(live ? { time: 0.14 } : {}) }); return; }
        if (c.at > f.t) { list.push({ k: key, t: "dot", x, y: YF + (1 - (c.at - f.t) / FALL) * 110, r: 4, c: "is-c5 is-f bd-flat", start: [x, YF - 8], ...glide }); return; }
        const i = stack[c.s]++, y = YT - 15 - i * PITCH;
        if (y > YF - 4) list.push({ k: key, t: "dot", x, y, r: 4.3, c: "is-c0 is-f bd-flat", ...(live ? { time: 0.16 } : {}) });
      });
      board.draw(list, instant);
      show([["clicks", f.n], ["had to wait", f.waited, f.waited ? "is-bad" : "is-ok"], ["longest wait", `${f.worst} ms`, f.worst > 5 ? "is-bad" : ""]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      return f.t < PAGES[0] ? `Every dot is a click, which falls into the part of the table that contains its link. ${shards ? "Now all of the parts have **their own lock**." : "There's **one lock** for all links."} (This model has 16 parts, and our service has 64.)`
        : f.scan != null ? (shards ? "The page takes **one lock after another**. Only the clicks for a single part must wait, and only for about a millisecond." : "The page holds the only lock while it reads all links, and **all clicks must wait**.")
        : shards ? `The longest wait was ${f.worst} ms. Since a click can change a counter that the page has already read, the numbers on the page **aren't from the same moment**. The description of the service allows this.`
        : `The page is done, but **the clicks are still late**, with a large number of them waiting for the lock. The longest wait was ${f.worst} ms.`;
    }
    let player = null;
    film = simulate();
    player = new Player(fig, { frames: film, interval: 110, say, apply: draw });
    tools(ui).toggle("The table has", [["one", "one lock"], ["many", "16 locks"]], "one", (v) => { shards = v === "many"; film = simulate(); player.setFrames(film); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ how large is a batch if nobody waits for it? */
  register("natural-batches", (fig) => {
    const W = 872, H = 420, WAKE = 8, WORK = 2, FRAMES = 110, LY = [44, 172, 300], WX = 398, WW = 104, GX = 582, GW = 266, GY = [54, 262], GH = 124, MAX = 64;
    const RULE = [["one", "takes one request at a time"], ["wait", "waits until there are 16"], ["take", "takes everything that's there"]], TONE = ["is-c1", "is-c3", "is-c2"];
    const RATES = [10, 14, 20, 28, 40, 56, 70, 80, 90, 95, 98, 110, 130, 160, 200, 250, 300, 350, 400];
    let at = 2, film;
    const ui = frame(fig, { title: "Three rules for a batch" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    /* One worker. It needs 8 µs to wake up, and then 2 µs for each request of its batch. */
    function run(rule, rate, count) {
      const rand = rng(40), lambda = rate / 1000, a = [], jobs = []; let t = 0;
      for (let i = 0; i < count; i++) { t += -Math.log(1 - rand()) / lambda; a.push(t); }
      let i = 0, free = 0, total = 0;
      while (i < count) {
        const need = rule === "wait" ? Math.min(16, count - i) : 1, begin = Math.max(free, a[i + need - 1]);
        let n = need; if (rule !== "one") while (i + n < count && a[i + n] <= begin && n < MAX) n++;
        jobs.push({ begin, i, n });
        for (let j = 0; j < n; j++) total += begin + WAKE + (j + 1) * WORK - a[i + j];
        free = begin + WAKE + n * WORK; i += n;
      }
      return { a, jobs, mean: total / count, batch: count / jobs.length };
    }
    const curves = RULE.map(([rule]) => RATES.filter((r) => rule !== "one" || r < 99).map((r) => { const q = run(rule, r, 9000); return [r, q.mean, q.batch]; }));
    const step = () => Math.min(6, Math.max(2.5, 500 / RATES[at]));
    function make() {
      const rate = RATES[at], dt = step(), count = Math.ceil((FRAMES * dt * rate) / 1000 * 1.4) + 80;
      film = RULE.map(([rule]) => run(rule, rate, count));
    }
    function draw(f, _, instant) {
      const list = [], live = !instant && player && player.playing, glide = live ? { time: 0.13, ease: "lin" } : {}, t = 60 + f * step(), rate = RATES[at];
      RULE.forEach(([rule, name], r) => {
        const q = film[r], y = LY[r] + 44, job = q.jobs.find((j) => j.begin <= t && t < j.begin + WAKE + j.n * WORK), next = q.jobs.find((j) => j.begin > t), first = job ? job.i + job.n : next ? next.i : 0;
        const come = q.a.filter((a) => a <= t).length, waits = Math.max(0, come - first), done = job ? Math.floor(Math.max(0, t - job.begin - WAKE) / WORK) : 0;
        list.push({ k: `n${r}`, t: "text", x: 26, y: LY[r], s: `The worker ${name}`, a: "start", c: `${TONE[r]} is-strong`, f: 13.5 });
        list.push({ k: `l${r}`, t: "area", x: 24, y: y - 19, w: WX - 40, h: 38, r: 19, c: "is-soft" }, { k: `w${r}`, t: "area", x: WX, y: y - 33, w: WW, h: 66, r: 12, c: TONE[r], g: 0 });
        const Q = (j) => [WX - 28 - Math.floor(j / 3) * 11, y + [0, -10.5, 10.5][j % 3]];
        range(Math.min(waits, 93)).forEach((j) => { const [x, yy] = Q(j); list.push({ k: `q${r}-${first + j}`, t: "dot", x, y: yy, r: 4.2, c: "is-c5 is-f bd-flat", start: [16, yy], ...glide }); });
        if (waits > 93) list.push({ k: `m${r}`, t: "text", x: 26, y: y + 32, s: `and ${waits - 93} more`, a: "start", c: "is-bad is-strong" });
        if (job) {
          const cols = job.n <= 16 ? 8 : 16, gap = job.n <= 16 ? 11.4 : 5.8, size = job.n <= 16 ? 4.2 : 2.3;
          range(job.n).forEach((j) => { const c = j % cols, k = Math.floor(j / cols), n = Math.min(cols, job.n); list.push({ k: `q${r}-${job.i + j}`, t: "dot", x: WX + WW / 2 + (c - (n - 1) / 2) * gap, y: y - 14 + k * gap, r: size, c: j < done ? "is-ok is-f" : "is-c5 is-f bd-flat", g: j < done ? 0.35 : 0, start: Q(j), ...(live ? { time: 0.16 } : {}) }); });
          const all = WAKE + job.n * WORK, u = Math.min(1, (t - job.begin) / all), wide = WW - 20, wake = wide * WAKE / all;
          list.push({ k: `u${r}`, t: "area", x: WX + 10, y: y + 18, w: Math.max(1, Math.min(wake, u * wide)), h: 6, r: 2, c: "is-c0 bd-solid", ...glide });
          if (u * wide > wake) list.push({ k: `v${r}`, t: "area", x: WX + 10 + wake, y: y + 18, w: u * wide - wake, h: 6, r: 2, c: "is-ok bd-solid", ...glide });
        } else list.push({ k: `idle${r}`, t: "text", x: WX + WW / 2, y, s: rule === "wait" && waits ? `waits for ${16 - waits} more` : "nothing to do", c: "", f: 11.5 });
        list.push({ k: `s${r}`, t: "text", x: WX + WW, y: LY[r], s: job ? plural(job.n, "request") : "", a: "end", c: "is-num" });
      });
      // The key of the two parts of a job.
      [["wakes up, 8 µs", "is-c0 bd-solid"], ["works, 2 µs for each request", "is-ok bd-solid"]].forEach(([s, c], i) => list.push({ k: `k${i}`, t: "area", x: 26 + i * 130, y: H - 22, w: 18, h: 9, r: 2, c }, { k: `kt${i}`, t: "text", x: 50 + i * 130, y: H - 17, s, a: "start" }));
      const g1 = chart({ k: "a", x: GX, y: GY[0], w: GW, h: GH, xs: [10, 400], ys: [8, 4000], logx: true, logy: true, xt: [10, 30, 100, 400], yt: [10, 100, 1000], xf: (v) => `${v}k`, yf: (v) => (v === 1000 ? "1 ms" : `${v} µs`) });
      const g2 = chart({ k: "b", x: GX, y: GY[1], w: GW, h: GH, xs: [10, 400], ys: [1, 32], logx: true, logy: true, xt: [10, 30, 100, 400], yt: [1, 4, 16], xf: (v) => `${v}k`, xname: "requests per second" });
      list.push(...g1.shapes, ...g2.shapes, { k: "gn1", t: "text", x: GX, y: GY[0] - 20, s: "mean time of a request", a: "start", c: "is-strong", f: 13 }, { k: "gn2", t: "text", x: GX, y: GY[1] - 20, s: "requests in a batch", a: "start", c: "is-strong", f: 13 });
      list.push({ k: "va", t: "line", x: g1.X(rate), y: GY[0], x2: g1.X(rate), y2: GY[0] + GH, c: "is-dash is-c7" }, { k: "vb", t: "line", x: g2.X(rate), y: GY[1], x2: g2.X(rate), y2: GY[1] + GH, c: "is-dash is-c7" });
      curves.forEach((pts, r) => {
        const pa = pts.map((p) => [g1.X(p[0]), g1.Y(Math.min(4000, p[1]))]);
        if (r === 0) pa.push([g1.X(99.6), g1.Y(4000)]);
        list.push(...curve(`ca${r}`, pa, `${TONE[r]} is-bold`, { g: 0.12 }), ...curve(`cb${r}`, pts.map((p) => [g2.X(p[0]), g2.Y(Math.min(32, p[2]))]), `${TONE[r]} is-bold`, { g: 0.12 }));
        const mine = pts.find((p) => p[0] === rate);
        if (mine) list.push({ k: `pa${r}`, t: "dot", x: g1.X(rate), y: g1.Y(mine[1]), r: 6, c: `${TONE[r]} is-f is-on`, z: 0.8, g: 0.5 }, { k: `pb${r}`, t: "dot", x: g2.X(rate), y: g2.Y(Math.min(32, mine[2])), r: 6, c: `${TONE[r]} is-f is-on`, z: 0.8, g: 0.5 });
      });
      board.draw(list, instant);
      ui.setCaption(say());
    }
    function say() {
      const rate = RATES[at], now = curves.map((pts) => pts.find((p) => p[0] === rate)), us = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} ms` : `${Math.round(v)} µs`);
      return rate < 60 ? `There's little to do, but the second worker lets the requests **wait** until there are 16 of them. A request takes ${us(now[1][1])} on average, and only ${us(now[2][1])} with the third rule.`
        : rate < 99 ? `The first worker spends 10 µs on every request and is busy for ${pc(rate)} of the time. With the third rule, a batch contains ${now[2][2].toFixed(1)} requests on average, and a request takes **${us(now[2][1])}** rather than ${us(now[0][1])}.`
        : `The first worker **can't keep up**, and its queue grows for ever. The third one finds more requests when it comes back. With batches of ${now[2][2].toFixed(1)} requests on average, this worker simply **becomes faster**.`;
    }
    let player = null;
    make();
    player = new Player(fig, { frames: range(FRAMES), interval: 125, say, apply: draw });
    tools(ui).slider("Requests per second", { min: 0, max: RATES.length - 1, value: at, format: (i) => `${RATES[i]},000` }, (v) => { at = v; make(); player.go(0); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ who gets an answer in an overload? */
  register("queue-limit", (fig) => {
    const W = 872, H = 466, T = 45, CAN = 1000, LOW = 900, X0 = 66, PX = 14.2, DT = 0.01, GIVE = 1, TRIES = 3, YS = [40, 256], WH = 56, CH = 86;
    let limit = 200, over = 1200, again = false, film;
    const ui = frame(fig, { title: "Ten seconds of overload" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const X = (t) => X0 + t * PX;
    /* The queue as groups of requests, one for each 10 ms. A request is useful if its answer comes within a
       second. In the second mode, a client that got no useful answer asks again, at most three times in all. */
    function simulate(max) {
      const sec = range(T, () => ({ ok: 0, late: 0, no: 0 })), wait = [], queue = [], later = new Map(); let long = 0, head = 0;
      const retry = (t, n, tries) => { if (!again || tries >= TRIES || n <= 0) return; const k = Math.round(t / DT); if (!later.has(k)) later.set(k, []); later.get(k).push([n, tries + 1]); };
      for (let i = 0; i < (T + 60) / DT; i++) {
        const t = i * DT, s = Math.floor(t + 1e-9), come = [...(later.get(i) || [])];
        if (t < T) come.push([(t < 10 ? over : LOW) * DT, 1]);
        for (const [n, tries] of come) {
          const room = Math.max(0, Math.min(n, max - long)), no = n - room;
          if (no > 1e-9) { if (s < T) sec[s].no += no; retry(t + GIVE, no, tries); }
          if (room > 0) { const w = long / CAN; long += room; queue.push(room); if (s < T) sec[s][w > GIVE ? "late" : "ok"] += room; if (w > GIVE) retry(t + GIVE, room, tries); }
        }
        if (t < T && i % 25 === 0) wait.push([t, long / CAN]);
        let can = CAN * DT;
        while (can > 0 && head < queue.length) { const take = Math.min(can, queue[head]); queue[head] -= take; can -= take; long -= take; if (queue[head] < 1e-9) head++; }
        if (long < 1e-6) long = 0;
      }
      return { sec, wait };
    }
    const make = () => { film = [simulate(Infinity), simulate(limit)]; };
    function draw(now, _, instant) {
      const list = [], top = again ? 3800 : 2100, live = !instant && player && player.playing, glide = live ? { time: 0.2, ease: "lin" } : {};
      range(10).forEach((i) => list.push({ k: `x${i}`, t: "text", x: X(5 * i), y: H - 14, s: i === 9 ? "45 s" : 5 * i, c: "is-tick" }));
      list.push({ k: "over", t: "area", x: X(0), y: YS[0] + 14, w: 10 * PX, h: H - YS[0] - 44, r: 6, c: "is-c0 bd-flat", o: 0.35 }, { k: "overt", t: "text", x: X(0) + 5 * PX, y: YS[0] + 6, s: `${comma(over)} requests per second`, c: "is-c0 is-strong", f: 11.5 });
      film.forEach((q, r) => {
        const y0 = YS[r], yw = y0 + 24 + WH, yc = yw + 14 + CH, H1 = (n) => Math.min(1, n / top) * CH, Yw = (w) => yw - Math.min(1, w / 2.2) * WH;
        list.push({ k: `t${r}`, t: "text", x: X0, y: y0 - 16, s: r ? `The queue has room for ${limit} requests` : "The queue has no limit", a: "start", c: "is-strong is-over", f: 13.5 });
        list.push({ k: `wn${r}`, t: "text", x: X0 - 10, y: yw - WH + 12, s: "wait", a: "end", c: "is-c3 is-strong", f: 11.5 }, { k: `w1${r}`, t: "text", x: X0 - 10, y: Yw(1), s: "1 s", a: "end", c: "is-tick" }, { k: `wl${r}`, t: "line", x: X0, y: Yw(1), x2: X(T), y2: Yw(1), c: "is-bad is-dash" }, { k: `wb${r}`, t: "line", x: X0, y: yw, x2: X(T), y2: yw, c: "is-hair is-grid" });
        list.push({ k: `cn${r}`, t: "text", x: X0 - 10, y: yc - H1(1000), s: "1000", a: "end", c: "is-tick" }, { k: `ca${r}`, t: "text", x: X0 - 10, y: yc - CH + 6, s: "requests", a: "end", c: "", f: 11 }, { k: `cq${r}`, t: "text", x: X0 - 10, y: yc - CH + 19, s: "per s", a: "end", c: "", f: 11 }, { k: `cg${r}`, t: "line", x: X0, y: yc - H1(1000), x2: X(T), y2: yc - H1(1000), c: "is-hair is-grid" }, { k: `cb${r}`, t: "line", x: X0, y: yc + 1, x2: X(T), y2: yc + 1, c: "is-axis" });
        // The requests of each second, by what became of them.
        q.sec.forEach((c, s) => { if (s >= now) return; let y = yc; [["ok", "is-ok", 0.92], ["late", "is-bad", 0.92], ["no", "is-c7", 0.55]].forEach(([k, tone, o]) => { const h = Math.min(H1(c[k]), y - (yc - CH)); if (h < 0.4) return; y -= h; list.push({ k: `${k}${r}-${s}`, t: "area", x: X(s) + 1, y, w: PX - 2, h, r: 2, c: `${tone} bd-solid`, o, start: [X(s) + 1, yc, PX - 2, 0], ...(live ? { time: 0.35 } : {}) }); }); });
        // How long does a new request have to wait?
        const pts = q.wait.filter((p) => p[0] <= now + 0.01 && (p[0] * 4) % 2 === 0);
        list.push(...curve(`wc${r}`, pts.map((p) => [X(p[0]), Yw(p[1])]), "is-c3 is-bold", { g: 0.2 }));
        // The totals.
        const all = (k) => sum(q.sec.slice(0, now).map((c) => c[k]));
        [["ok", "in time", "is-ok"], ["late", "too late", "is-bad"], ["no", "rejected", ""]].forEach(([k, name, c], i) => list.push({ k: `v${k}${r}`, t: "text", x: W - 22, y: yw - 26 + i * 38, s: comma(all(k)), a: "end", c: `${c} is-num`, f: 17 }, { k: `vn${k}${r}`, t: "text", x: W - 22, y: yw - 9 + i * 38, s: name, a: "end", c: "", f: 11.5 }));
      });
      if (now < T) list.push({ k: "now", t: "line", x: X(now), y: YS[0] + 14, x2: X(now), y2: H - 28, c: "is-cur is-bold", ...glide });
      board.draw(list, instant);
      ui.setCaption(say(now));
    }
    function say(now) {
      const [a, b] = film, total = (q, k) => sum(q.sec.map((c) => c[k])), bad = a.sec.filter((c) => c.late > c.ok).length, stuck = a.sec[T - 1].late > a.sec[T - 1].ok;
      if (over <= CAN) return "At this rate, both services can answer **all of the requests**, and none of them has to wait.";
      return now < 3 ? `Both services can answer 1,000 requests per second, but for 10 seconds, **${comma(over)}** of them arrive. A client gives up after one second. (This is a model.)`
        : now < 10 ? (a.wait[Math.min(a.wait.length - 1, now * 4)][1] > 1 ? "In the upper service, every new request already waits for **more than a second**. Nobody gets a useful answer any more, although all workers are busy." : `The upper queue gets longer and longer. The lower one ${b.sec.slice(0, now).some((c) => c.no > 0) ? "is full, and some requests are **rejected immediately**" : "still has room"}.`)
        : now < T ? (again ? (stuck ? "The overload is over, but the clients of the upper service **ask again**, and there are still more requests than it can answer." : "The overload is over. Some clients ask again, but the upper queue still becomes shorter.") : "The overload is over, but the upper queue is still long and only **becomes shorter slowly**.")
        : again ? (stuck ? `The upper service **doesn't recover at all**, although the overload is long gone. The lower one gives a useful answer to up to 1,000 clients per second, and ${total(b, "ok") > 10 * over + 35 * LOW - 200 ? "" : "many of "}those that it rejects get theirs later.` : "In this case, even the upper service recovers, since its clients had little time to give up.")
        : total(a, "late") < 1 ? "This overload was too short to make the clients of the upper service give up."
        : `10 seconds of overload have become **${plural(bad, "second")} without a useful answer**. The lower service has rejected ${comma(total(b, "no"))} requests, ${total(b, "late") < 1 ? `but all others only waited for ${(limit / CAN).toFixed(2).replace(/0$/, "")} seconds at most` : "but some of the others came too late as well, since its queue is too long"}.`;
    }
    let player = null;
    make();
    player = new Player(fig, { frames: range(T + 1), interval: 210, say, apply: draw });
    const redo = () => { make(); player.pause(); if (player.i < T) player.go(T); else draw(T, T, false); };
    const tool = tools(ui);
    tool.slider("Room in the queue", { min: 50, max: 2000, step: 50, value: limit, format: comma }, (v) => { limit = v; redo(); });
    tool.slider("Overload", { min: 1000, max: 2000, step: 50, value: over, format: (v) => `${comma(v)}/s` }, (v) => { over = v; redo(); });
    tool.toggle("A client without an answer", [["no", "goes away"], ["yes", "asks again"]], "no", (v) => { again = v === "yes"; make(); player.go(0); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ one slow server in a hundred */
  register("tail-fanout", (fig) => {
    const W = 872, H = 432, BOX = [30, 108, 396, 256], RX = 228, GX = 522, GW = 322, SLOW = 0.01, MORE = 50, ASK = 3.21, SIZES = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000];
    const TIMES = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 8, 12, 20, 30, 40, 50, 50.5, 51, 52, 53, 55, 58, 62, 66];
    let n = 100, hedge = false, common = false, seed = 4, servers, film;
    const ui = frame(fig, { title: "One request for many servers" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const cloud = new Points(board, BOX, { palette: ["var(--vz-c7)", "var(--vz-ok)", "var(--vz-c0)", "var(--vz-c1)"], size: 6, arc: 0 });
    // A server needs 1 ms on average (exponential), and one answer in a hundred takes 50 ms longer.
    function ask() {
      const rand = rng(seed * 101 + n), one = (slow) => (slow ? MORE : 0) - Math.log(1 - rand());
      servers = range(n, () => { const slow = rand() < SLOW, a = one(slow), b = ASK + one(common ? slow : rand() < SLOW); return { slow, end: hedge && a > ASK ? Math.min(a, b) : a, second: hedge && a > ASK }; });
      const last = Math.max(...servers.map((q) => q.end)), i = TIMES.findIndex((t) => t >= last);
      film = [...TIMES.slice(0, i < 0 ? TIMES.length : i), last];
    }
    // The part of the answers that need more than t: with one question, and with a second one after 3.2 ms.
    const s1 = (t) => (t <= 0 ? 1 : (1 - SLOW) * Math.exp(-t) + SLOW * (t < MORE ? 1 : Math.exp(MORE - t)));
    const tail = (t, two) => { if (!two || t <= ASK) return s1(t); const u = t - ASK, bad = (x) => (x < MORE ? 1 : Math.exp(MORE - x)); return common ? (1 - SLOW) * Math.exp(-t - u) + SLOW * bad(t) * bad(u) : s1(t) * s1(u); };
    const all = (t, two) => (1 - tail(t, two)) ** n, meets = (k, two) => 1 - (1 - (two && !common ? SLOW * SLOW : SLOW)) ** k;
    const median = (two) => { let a = 0, b = 90; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (all(m, two) < 0.5) a = m; else b = m; } return a; };
    function grid() {
      const ideal = Math.sqrt(n * 1.2), cols = range(n, (i) => i + 1).filter((c) => n % c === 0 || n < c).sort((a, b) => Math.abs(Math.log(a / ideal)) - Math.abs(Math.log(b / ideal)))[0], rows = Math.ceil(n / cols), cell = Math.min(BOX[2] / cols, BOX[3] / rows, 44);
      return { x: Float32Array.from({ length: n }, (_, i) => 0.5 + ((i % cols) - (Math.min(cols, n - Math.floor(i / cols) * cols) - 1) / 2) * cell / BOX[2]), y: Float32Array.from({ length: n }, (_, i) => (Math.floor(i / cols) + 0.5) * cell / BOX[3]), cell, wide: cols * cell };
    }
    let place = null;
    function draw(t, i, instant) {
      const list = [], end = i === film.length - 1, last = film[film.length - 1], open = servers.filter((q) => q.end > t).length;
      const top = BOX[1] - 8, half = place.wide / 2;
      range(13).forEach((j) => list.push({ k: `f${j}`, t: "line", x: RX, y: 52, x2: RX + (j / 6 - 1) * Math.min(half, 190), y2: top, c: `is-hair ${end ? "is-ok" : "is-c5"}`, o: 0.55 }));
      list.push({ k: "req", t: "dot", x: RX, y: 42, r: 11, c: `${end ? "is-ok" : "is-c5"} is-f is-on`, g: 0.8 }, { k: "reqt", t: "text", x: RX + 20, y: 40, s: end ? "the request is done" : `waits for ${plural(open, "server")}`, a: "start", c: `is-strong ${end ? "is-ok" : ""}`, f: 13 });
      list.push({ k: "clock", t: "text", x: 30, y: 42, s: `${(end ? last : t).toFixed(1)} ms`, a: "start", c: `is-num ${end ? (last > 20 ? "is-bad" : "is-ok") : ""}`, f: 21 });
      // How often does this happen?
      const g = chart({ k: "g", x: GX, y: 44, w: GW, h: 118, xs: [1, 2000], ys: [0, 100], logx: true, xt: [1, 10, 100, 1000], yt: [0, 50, 100], xf: comma, yf: (v) => `${v} %`, xname: "servers for each request" });
      const line = (k, two, c) => curve(k, range(45, (j) => { const v = Math.exp(Math.log(2000) * j / 44); return [g.X(v), g.Y(100 * meets(v, two))]; }), `${c} is-bold`, { g: 0.12 });
      list.push({ k: "gn", t: "text", x: GX, y: 24, s: "requests that wait for a slow server", a: "start", c: "is-strong", f: 13 }, ...g.shapes, ...line("c1", false, "is-c0"));
      if (hedge) list.push(...line("c2", true, "is-c1"));
      [[false, "is-c0"], hedge && [true, "is-c1"]].filter(Boolean).forEach(([two, c], j) => { const v = 100 * meets(n, two); list.push({ k: `gp${j}`, t: "dot", x: g.X(n), y: g.Y(v), r: 7, c: `${c} is-f is-on`, z: 0.8 }, !(j === 0 && hedge && common) && { k: `gt${j}`, t: "text", x: g.X(n) + (j ? (n < 8 ? 52 : n > 600 ? -11 : 11) : n < 8 ? 2 : -11), y: g.Y(v) + (v > 88 ? 17 : -14), s: `${v < 10 ? v.toFixed(1) : Math.round(v)} %`, a: n < 8 || (j && n <= 600) ? "start" : "end", c: `is-num is-over ${c}`, f: 14 }); });
      // How long do the requests take? Computed from the distribution of one answer, not from this one example.
      const X = (v) => GX + (Math.min(v, 60) / 60) * GW;
      [[false, "is-c0", 288, "with one question"], hedge && [true, "is-c1", 374, "with a second question"]].filter(Boolean).forEach(([two, c, y, name], j) => {
        const m = median(two), bins = range(60, (b) => all(b + 1, two) - all(b, two)), high = Math.max(...bins);
        bins.forEach((v, b) => list.push({ k: `h${j}-${b}`, t: "area", x: X(b) + 0.6, y: y - Math.max(0.6, 46 * v / high), w: GW / 60 - 1.2, h: Math.max(0.6, 46 * v / high), r: 1.2, c: `${c} bd-solid`, o: v > 1e-4 ? 0.9 : 0.25 }));
        list.push({ k: `hb${j}`, t: "line", x: GX, y: y + 1, x2: GX + GW, y2: y + 1, c: "is-axis" }, { k: `hn${j}`, t: "text", x: GX, y: y - 62, s: name, a: "start", c: `${c} is-strong`, f: 12.5 }, { k: `hm${j}`, t: "text", x: GX + GW, y: y - 62, s: `median ${m.toFixed(1)} ms`, a: "end", c: "is-num", f: 12 }, { k: `hv${j}`, t: "line", x: X(m), y: y - 50, x2: X(m), y2: y + 5, c: "is-cur is-bold" });
      });
      const ya = hedge ? 374 : 288; [0, 10, 20, 30, 40, 50, 60].forEach((v) => list.push({ k: `hx${v}`, t: "text", x: X(v), y: ya + 16, s: v === 60 ? "60 ms" : v, c: "is-tick" }));
      board.draw(list, instant);
      const c = Uint8Array.from(servers, (q) => (q.end <= t || end ? 1 : q.second && t >= ASK ? 3 : q.slow ? 2 : 0));
      cloud.set({ x: place.x, y: place.y, c }, { time: 0.35, instant, lit: 0 });
      const slow = servers.filter((q) => q.slow).length, second = servers.filter((q) => q.second).length;
      show([["slow servers in this request", slow, slow ? "is-c0" : ""], ["questions", comma(n + second)], ...(hedge ? [["more questions on average", pc((100 * s1(ASK)).toFixed(1))]] : [])]);
      ui.setCaption(say(t, i));
    }
    function say(t, i) {
      const last = film[film.length - 1], slow = servers.filter((q) => q.slow).length, share = (v) => (v > 0.995 ? "practically all" : `${pc(Math.round(100 * v))} of all`), many = `With ${plural(n, "server")}`;
      return i === 0 ? `One request needs ${n === 1 ? "the answer of a single server" : `the answers of ${comma(n)} servers, and is only done when **the last one** has arrived`}. One answer in 100 takes 50 ms longer. (This is a model.)`
        : i < film.length - 1 ? (t < (hedge ? ASK : 4) ? `Most servers answer within one or two milliseconds.${slow ? ` The orange ${slow === 1 ? "one is" : "ones are"} slow.` : ""}` : hedge ? "Without an answer after 3.2 ms, we also ask **a second server** (turquoise). Then we take the answer that comes first." : "The whole request waits for **the last few answers**, although most servers have been ready for a long time.")
        : !slow ? `This request only took **${last.toFixed(1)} ms**, since none of its servers was slow. ${many}, ${share(1 - meets(n))} requests are this lucky.`
        : hedge ? (common ? "The second question **doesn't help** here. The second server is slow for the same reason as the first one, for example because both of them read from the same disk." : `The request took **${last.toFixed(1)} ms**. An answer is only slow if both servers are slow, which happens once in 10,000 times. We pay for this with 5 % more questions.`)
        : `The request took **${last.toFixed(1)} ms**, although ${pc(Math.round(100 * (1 - slow / n)))} of its servers were fast. ${many}, this happens to ${share(meets(n))} requests.`;
    }
    ask(); place = grid(); cloud.size = place.cell * 0.5;
    const player = new Player(fig, { frames: film, interval: 330, say, apply: draw });
    const again = () => { ask(); place = grid(); cloud.size = place.cell * 0.5; player.setFrames(film); player.play(); };
    const tool = tools(ui);
    tool.button("Next request", () => { seed++; again(); });
    tool.slider("Servers", { min: 0, max: SIZES.length - 1, value: SIZES.indexOf(n), format: (i) => comma(SIZES[i]) }, (v) => { n = SIZES[v]; again(); });
    tool.toggle("A second question", [["no", "no"], ["yes", "after 3.2 ms"], ["same", "to a server with the same problem"]], "no", (v) => { hedge = v !== "no"; common = v === "same"; again(); });
    player.playWhenVisible();
  });

  /* ============================================ is there an order that explains all answers? */
  register("history-check", (fig) => {
    const W = 872, H = 398, X0 = 104, PX = 7.35, Y0 = 62, RH = 56, BH = 32, YO = 348, MIN = 7;
    const EXAMPLE = {
      a: [["w", 1, 0, 8, 52], ["w", 2, 1, 26, 70], ["r", 1, 2, 77, 95]],
      b: [["w", 1, 0, 5, 26], ["w", 2, 1, 35, 57], ["r", 1, 2, 66, 88]],
      c: [["w", 1, 0, 3, 18], ["w", 2, 1, 25, 92], ["r", 2, 2, 32, 48], ["r", 1, 3, 57, 74]],
    };
    let ops, seed = 1;
    const ui = frame(fig, { title: "Four clients and one key" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const X = (t) => X0 + t * PX;
    const set = (list) => { ops = list.map(([kind, v, c, a, b], id) => ({ id, kind, v, c, a, b })); };
    /* Tries the orders. An operation can be the next one if no other one that is left has ended before it
       began, and a read has to return the value of the last write. The key has the value 0 at first. */
    function find(list) {
      const dead = new Set(), full = (1 << list.length) - 1;
      const go = (done, value) => {
        if (done === full) return [];
        const key = `${done}|${value}`;
        if (dead.has(key)) return null;
        for (let i = 0; i < list.length; i++) {
          if (done >> i & 1 || list.some((q, j) => !(done >> j & 1) && q.b < list[i].a)) continue;
          if (list[i].kind === "r" && list[i].v !== value) continue;
          const rest = go(done | 1 << i, list[i].kind === "w" ? list[i].v : value);
          if (rest) return [list[i], ...rest];
        }
        dead.add(key);
        return null;
      };
      return go(0, 0);
    }
    // The moments of an order: the middle between the earliest and the latest places that are possible.
    function moments(order) {
      const lo = [], hi = [];
      order.forEach((q, i) => { lo[i] = Math.max(q.a, i ? lo[i - 1] : 0); });
      for (let i = order.length - 1; i >= 0; i--) hi[i] = Math.min(order[i].b, i < order.length - 1 ? hi[i + 1] : 100);
      return order.map((q, i) => { const n = order.length; return Math.min(q.b - 0.8, Math.max(q.a + 0.8, lo[i] + (hi[i] - lo[i]) * (0.3 + 0.4 * i / Math.max(1, n - 1)))); });
    }
    function why() {
      const reads = ops.filter((q) => q.kind === "r"), writes = ops.filter((q) => q.kind === "w");
      for (const r of reads) {
        const w = writes.find((q) => q.v === r.v);
        if (!w && r.v !== 0) return [[r], `This **can't be right**, since nobody has written the value ${r.v}.`];
        if (w && r.b < w.a) return [[r, w], `This **can't be right**. The read is over before the write of ${r.v} begins.`];
        const x = writes.find((q) => q !== w && q.b < r.a && (!w || w.b < q.a));
        if (x) return [[r, x], w ? `This **can't be right**. The write of ${x.v} lies completely between the write of ${r.v} and the read, which means that the read got an old value.` : `This **can't be right**. The write of ${x.v} is over before the read begins, and the value 0 is gone by then.`];
      }
      for (const r of reads) for (const q of reads) if (r.b < q.a && r.v !== q.v && find(ops.filter((z) => z !== r)) && find(ops.filter((z) => z !== q))) return [[r, q], `This **can't be right**. One read has already seen ${r.v}, and a later one gets ${q.v}. Either of them would be possible alone, but no order explains both.`];
      return [ops.filter((q) => find(ops.filter((z) => z !== q))), "This **can't be right**, since no order explains all of these answers."];
    }
    function draw(instant = false) {
      const list = [], order = find(ops), at = order && moments(order), [bad, text] = order ? [[], ""] : why();
      range(4).forEach((c) => list.push({ k: `n${c}`, t: "text", x: X0 - 16, y: Y0 + c * RH, s: `client ${c + 1}`, a: "end", c: "is-strong", f: 12.5 }, { k: `l${c}`, t: "line", x: X0, y: Y0 + c * RH, x2: X(100), y2: Y0 + c * RH, c: "is-hair is-grid" }));
      list.push({ k: "ax", t: "line", x: X0, y: Y0 + 3 * RH + 38, x2: X(100) + 6, y2: Y0 + 3 * RH + 38, c: "is-axis", head: 8 }, { k: "time", t: "text", x: X(100), y: Y0 + 3 * RH + 54, s: "time", a: "end", c: "" });
      ops.forEach((q) => {
        const y = Y0 + q.c * RH, wrong = bad.includes(q), c = wrong ? "is-bad" : q.kind === "w" ? "is-c5" : "is-c2", mid = (X(q.a) + X(q.b)) / 2;
        list.push({ k: `m${q.id}`, t: "cell", x: mid, y, w: X(q.b) - X(q.a), h: BH, r: 9, c: `${c} is-grab ${wrong ? "is-thick" : ""}`, g: wrong ? 0.8 : 0, z: 0.2, time: 0.25 });
        ["a", "b"].forEach((e) => list.push({ k: `${e}${q.id}`, t: "cell", x: X(q[e]) + (e === "a" ? 5 : -5), y, w: 7, h: 20, r: 3.5, c: `${c} is-f is-grab bd-flat`, o: 0.75, g: 0, z: 0.3, time: 0.25 }));
        list.push({ k: `v${q.id}`, t: "cell", x: mid, y: y - BH / 2 - 10, w: 60, h: 18, r: 6, s: q.kind === "w" ? `write ${q.v}` : `read → ${q.v}`, f: 12.5, c: `is-bare ${q.kind === "r" ? "is-pick" : ""}`, g: 0, z: 0.4, time: 0.25 });
      });
      // A point in each bar, and the order that they give.
      list.push({ k: "on", t: "text", x: X0 - 16, y: YO, s: order ? "the order" : "no order", a: "end", c: `is-strong ${order ? "is-ok" : "is-bad"}`, f: 12.5 });
      if (order) {
        const cw = Math.min(118, (100 * PX) / order.length - 22);
        order.forEach((q, i) => {
          const y = Y0 + q.c * RH, x = X(at[i]), cx = X0 + cw / 2 + i * (cw + 22);
          list.push({ k: `p${q.id}`, t: "cell", x, y, w: 21, h: 21, r: 10.5, s: i + 1, f: 12.5, c: "is-ok is-f", g: 0.9, z: 1 });
          list.push({ k: `o${q.id}`, t: "cell", x: cx, y: YO, w: cw, h: 28, r: 8, s: `${i + 1}  ${q.kind === "w" ? "write" : "read"} ${q.v}`, f: 12.5, c: q.kind === "w" ? "is-c5" : "is-c2", g: 0, z: 0.3 });
          if (i) list.push({ k: `oa${i}`, t: "line", x: cx - cw / 2 - 19, y: YO, x2: cx - cw / 2 - 4, y2: YO, c: "is-c7", head: 7 });
        });
      }
      board.draw(list, instant);
      ui.setCaption(order ? "These answers **can be right**: in the order that we've found, every operation takes effect between its beginning and its end. Drag the bars or their ends, or click on a read to change its value." : text);
    }
    board.drag((key, x, y, phase) => {
      const q = ops[+key.slice(1)], t = (x - X0) / PX, mine = ops.filter((z) => z.c === q.c && z !== q), lo = Math.max(0, ...mine.filter((z) => z.b <= q.a + 0.01).map((z) => z.b + 1)), hi = Math.min(100, ...mine.filter((z) => z.a >= q.b - 0.01).map((z) => z.a - 1));
      if (phase === "start") { q.grip = t - q.a; return; }
      if (key[0] === "a") q.a = Math.max(lo, Math.min(q.b - MIN, t));
      else if (key[0] === "b") q.b = Math.min(hi, Math.max(q.a + MIN, t));
      else { const w = q.b - q.a, a = Math.max(lo, Math.min(hi - w, t - (q.grip ?? w / 2))); q.a = a; q.b = a + w; }
      draw();
    });
    board.pick((key) => { if (key[0] !== "v") return; const q = ops[+key.slice(1)], values = [0, ...ops.filter((z) => z.kind === "w").map((z) => z.v)].sort((a, b) => a - b); q.v = values[(values.indexOf(q.v) + 1) % values.length]; draw(); });
    // A random history: six operations on a key that really exists, and in every second one we change the answer of a read.
    function random() {
      for (;;) {
        const rand = rng(700 + seed++), list = []; let v = 0;
        for (let c = 0; c < 4; c++) { let t = 2 + rand() * 22; for (let i = 0; i < (c < 2 ? 2 : 1); i++) { const w = 13 + rand() * 30; if (t + w > 98) break; list.push({ c, a: t, b: t + w, at: t + 2 + rand() * (w - 4) }); t += w + 3 + rand() * 14; } }
        list.forEach((q, i) => { q.kind = i % 2 ? "r" : "w"; }); if (rand() < 0.5) list.forEach((q) => { q.kind = q.kind === "r" ? "w" : "r"; });
        list.sort((a, b) => a.at - b.at).forEach((q) => { if (q.kind === "w") q.v = ++v; else q.v = v; });
        list.forEach((q, id) => { q.id = id; });
        if (list.length < 5 || v < 2) continue;
        ops = list;
        if (seed % 2) { const tries = []; ops.filter((q) => q.kind === "r").forEach((q) => { const old = q.v; for (let x = 0; x <= v; x++) { q.v = x; if (!find(ops)) tries.push([q, x]); } q.v = old; }); if (!tries.length) continue; const [q, x] = tries[Math.floor(rand() * tries.length)]; q.v = x; }
        return;
      }
    }
    set(EXAMPLE.a);
    const tool = tools(ui), pick = tool.toggle("Example", [["a", "1"], ["b", "2"], ["c", "3"]], "a", (v) => { set(EXAMPLE[v]); draw(); });
    tool.button("A random one", () => { pick.set(""); random(); draw(); });
    draw(true);
  });

  /* ============================================ a profiler that stops a thread with a signal */
  register("signal-sampler", (fig) => {
    const W = 872, H = 446, SX = 132, SW = 204, YB = 412, FH = 31, AX = 298, AY = 112, AH = 37, FX = 610, FW = 236, EVERY = 4, PLACES = 8;
    const STACK = { find: ["main", "work", "handle", "answer", "find"], write: ["main", "work", "handle", "answer", "write"], lock: ["main", "work", "handle", "mutex.lock"], wait: ["main", "work", "wait"], reply: ["main", "work", "handle", "reply"], malloc: ["main", "work", "handle", "answer", "malloc"] };
    const TONE = { find: "is-c2", reply: "is-c2", write: "is-c5", "mutex.lock": "is-c7", wait: "is-c1", malloc: "is-c3", take_sample: "is-c0" };
    // What the thread does, and for how many ms.
    const LIFE = [["find", 1.5], ["write", 6], ["lock", 9], ["find", 1], ["write", 6.5], ["reply", 1], ["wait", 7], ["find", 1], ["lock", 6], ["write", 6], ["reply", 1.5], ["wait", 5], ["find", 1.5], ["write", 7], ["lock", 8], ["write", 7], ["reply", 1], ["find", 1], ["write", 9], ["find", 2], ["write", 8]];
    let clock = "wall", bad = false;
    const ui = frame(fig, { title: "A sample every 4 ms" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const asleep = (s) => s === "lock" || s === "wait";
    function frames() {
      const out = [], base = { stack: STACK.find, state: "find", timer: 0, samples: [], act: null }, push = (more) => out.push({ ...(out[out.length - 1] || base), act: null, ...more });
      if (bad) {
        push({ stack: STACK.malloc, state: "malloc", timer: 2.6, heap: "thread", say: "The thread needs memory and is inside `malloc`. At this moment, it **holds the lock of the heap**." });
        push({ timer: 4, act: "ring", say: "The timer has reached 4 ms, and the signal comes, whatever the thread is doing." });
        push({ stack: [...STACK.malloc, "take_sample"], act: "signal", say: "The kernel starts the signal handler on the stack of the same thread. `malloc` is still below it, in the middle of its work." });
        push({ stack: [...STACK.malloc, "take_sample", "malloc"], heap: "both", act: "stuck", say: "This handler **also calls `malloc`**, which needs the lock of the heap. Since somebody already holds it, the handler must wait." });
        push({ act: "stuck", say: "It waits **for ever**. The lock belongs to the thread below, which can only go on after the handler has returned. A handler must therefore never take a lock, or call `malloc` or `printf`." });
        return out;
      }
      push({ say: `A thread of our service, with its stack on the left. ${clock === "wall" ? "Its timer uses an ordinary clock, which **always runs**." : "Its timer only runs **while the thread is on a core**."}` });
      // Walk through the life of the thread. At every multiple of 4 ms on the chosen clock there is a sample.
      let used = 0, n = 0;
      // The signal and its sample share a caption.
      const next = (state) => (asleep(state) ? `The signal also comes to a thread that is **asleep**, and its sample says \`${STACK[state].at(-1)}\`. With this clock, we also see the time that the thread waits.` : "The next 4 ms are over, and the next sample goes into the array.");
      for (const [state, ms] of LIFE) {
        if (n >= PLACES) break;
        const runs = clock === "wall" || !asleep(state); let left = ms;
        if (!runs) { push({ stack: STACK[state], state, say: `The thread waits for ${state === "lock" ? "the lock" : "a request"} and isn't on any core. Its timer **stands still**, and there won't be a sample of this time.` }); continue; }
        while (left > 0 && n < PLACES) {
          const need = EVERY - (used % EVERY), step = Math.min(left, need); used += step; left -= step;
          const full = step === need, samples = out[out.length - 1].samples;
          push({ stack: STACK[state], state, timer: full ? EVERY : used % EVERY, act: full ? "ring" : null, say: full ? (n ? next(state) : "The timer has reached **4 ms**, and the kernel sends a signal to this thread.") : n ? "The thread goes on with its work until the next 4 ms are over." : "The thread works while its timer is running." });
          if (!full) continue;
          if (n === 0) {
            push({ stack: [...STACK[state], "take_sample"], act: "signal", say: "The thread stops **between two instructions**. The kernel puts a new frame on its stack, and our signal handler `take_sample` begins to run in this thread." });
            push({ act: "place", say: "The sample needs a place. A **single atomic addition** provides the next free one in an array that already exists, which requires neither a lock nor `malloc`." });
            push({ samples: [...samples, state], act: "copy", say: "The handler walks down the stack and **copies the addresses** of all frames into this place." });
            push({ stack: STACK[state], timer: 0, say: "The handler returns, and the thread goes on **as if nothing had happened**." });
          } else push({ samples: [...samples, state], timer: 0, act: "copy", say: next(state) });
          n++;
        }
      }
      const s = out[out.length - 1].samples, count = (q) => s.filter((x) => x === q).length;
      push({ act: "done", say: clock === "wall" ? `**${count("lock") + count("wait")} of the ${plural(s.length, "sample")}** are from a waiting thread. The boxes on the right are the flame graph, in which the width of a box is the share of the samples that contain it.` : `There are ${plural(s.length, "sample")} again, but **no trace of the lock**, although this is the same thread. The two profiles only differ in the clock of the timer.` });
      return out;
    }
    function draw(f, _, instant) {
      const list = [], color = (name) => TONE[name] || "", ring = f.act === "ring";
      // The timer.
      const u = f.timer / EVERY, still = clock === "cpu" && asleep(f.state) && !bad;
      list.push({ k: "tn", t: "text", x: 30, y: 26, s: "its timer", a: "start", c: "is-strong", f: 13 }, { k: "tc", t: "dot", x: 62, y: 76, r: 30, c: "is-slot", g: 0 }, { k: "tr", t: "path", d: arc(62, 76, 30, u), c: `${ring ? "is-c0" : still ? "is-c7" : "is-cur"} is-bold`, g: ring ? 1 : 0.2 }, { k: "tv", t: "text", x: 62, y: 76, s: `${f.timer.toFixed(1)}`, c: `is-num ${ring ? "is-c0" : ""}`, f: 15 });
      const sleeps = asleep(f.state) || f.act === "stuck";
      list.push({ k: "ts", t: "text", x: 106, y: 68, s: bad && f.act === "stuck" ? "waits for ever" : sleeps ? "asleep" : "on a core", a: "start", c: `is-strong ${f.act === "stuck" ? "is-bad" : sleeps ? "is-c7" : "is-ok"}`, f: 13 }, { k: "tw", t: "text", x: 106, y: 86, s: still ? "the timer stands still" : ring ? "a signal!" : "the timer runs", a: "start", c: ring ? "is-c0" : "", f: 12 });
      // The stack of the thread.
      list.push({ k: "sb", t: "line", x: SX - SW / 2 - 6, y: YB + 3, x2: SX + SW / 2 + 6, y2: YB + 3, c: "is-axis" }, { k: "sn", t: "text", x: SX, y: YB + 20, s: "the stack of the thread", c: "is-strong", f: 13 });
      f.stack.forEach((name, i) => { const top = i === f.stack.length - 1, mine = name === "take_sample" || (bad && i === 6), stuck = f.act === "stuck" && (i === 6 || i === 4); list.push({ k: `s${i}-${name}`, t: "cell", x: SX, y: YB - (i + 0.5) * FH, w: SW, h: FH - 3, r: 6, s: name, f: 13, c: `is-mono ${stuck ? "is-bad" : color(name)} ${top && !stuck ? "is-f" : ""}`, start: [SX, YB - (i + 0.5) * FH - (mine ? 60 : 26)], g: top && (mine || f.act) ? 0.8 : 0, z: mine ? 0.9 : 0.25, time: 0.35 }); });
      if (bad) {
        // The lock of the heap: who has it, and who waits for it?
        list.push({ k: "hl", t: "cell", x: AX + 150, y: 238, w: 186, h: 46, r: 12, s: "the lock of the heap", f: 13.5, c: f.act === "stuck" ? "is-bad is-thick" : "is-c3", g: f.act === "stuck" ? 0.7 : 0 });
        const y4 = YB - 4.5 * FH, y6 = YB - 6.5 * FH;
        list.push({ k: "h1", t: "line", x: SX + SW / 2 + 4, y: y4, x2: AX + 54, y2: 246, q: [AX - 18, y4], c: "is-c3 is-bold" }, { k: "h1t", t: "text", x: AX + 150, y: 284, s: "the thread has it", c: "is-c3 is-strong", f: 13 });
        if (f.heap === "both") list.push({ k: "h2", t: "line", x: SX + SW / 2 + 4, y: y6, x2: AX + 54, y2: 230, q: [AX - 6, y6], c: "is-bad is-dash is-bold", head: 9 }, { k: "h2t", t: "text", x: AX + 150, y: 194, s: "the handler waits for it", c: "is-bad is-strong", f: 13 });
        board.draw(list, instant); ui.setCaption(f.say); return;
      }
      // The array with the samples.
      list.push({ k: "an", t: "text", x: AX, y: 26, s: "the array for the samples", a: "start", c: "is-strong", f: 13 }, { k: "au", t: "text", x: AX, y: 62, s: "next free place", a: "start", c: "" }, { k: "ac", t: "cell", x: AX + 118, y: 62, w: 40, h: 28, r: 7, s: f.samples.length + (f.act === "place" ? 1 : 0), f: 14, c: `is-mono ${f.act === "place" ? "is-c0 is-f is-on" : ""}`, g: f.act === "place" ? 1 : 0 });
      if (f.act === "place") list.push({ k: "plus", t: "text", x: AX + 146, y: 62, s: "+ 1", a: "start", c: "is-c0 is-num", f: 14 });
      range(PLACES).forEach((i) => {
        const y = AY + i * AH, s = f.samples[i], fresh = f.act === "copy" && i === f.samples.length - 1, next = f.act === "place" && i === f.samples.length;
        list.push({ k: `a${i}`, t: "area", x: AX, y: y - 14, w: 262, h: 29, r: 7, c: next ? "is-c0" : "is-soft" }, { k: `ai${i}`, t: "text", x: AX + 14, y, s: i, c: "is-tick" });
        if (s) STACK[s].forEach((name, j) => list.push({ k: `a${i}-${j}`, t: "cell", x: AX + 50 + j * 46, y, w: 42, h: 21, r: 5, s: name.length > 6 ? name.slice(0, 5) : name, f: 10.5, c: `is-mono ${color(name)}`, start: fresh ? [SX, YB - (j + 0.5) * FH] : null, delay: fresh && !instant ? 0.05 * (STACK[s].length - j) : 0, g: fresh ? 0.3 : 0, z: 0.3 }));
      });
      // The flame graph of all samples up to now.
      list.push({ k: "fn", t: "text", x: FX, y: 26, s: "the flame graph", a: "start", c: "is-strong", f: 13 }, { k: "fb", t: "line", x: FX, y: YB + 3, x2: FX + FW, y2: YB + 3, c: "is-axis" }, { k: "fc", t: "text", x: FX + FW, y: 26, s: plural(f.samples.length, "sample"), a: "end", c: "is-num" });
      const unit = FW / Math.max(1, f.samples.length), go = (items, depth, x, path) => { [...new Set(items.map((q) => q[depth]).filter(Boolean))].sort().forEach((name) => { const part = items.filter((q) => q[depth] === name), w = part.length * unit, key = `${path};${name}`; list.push({ k: `f${key}`, t: "cell", x: x + w / 2, y: YB - (depth + 0.5) * FH, w: w - 3, h: FH - 3, r: 5, s: w > name.length * 7.6 + 6 ? name : "", f: 12, c: `is-mono ${color(name)} ${color(name) ? "is-f" : ""}`, g: 0, z: 0.2, time: 0.45 }); go(part, depth + 1, x, key); x += w; }); };
      go(f.samples.map((s) => STACK[s]), 0, FX, "");
      board.draw(list, instant);
      ui.setCaption(f.say);
    }
    const player = new Player(fig, { frames: frames(), interval: 1300, apply: draw });
    const tool = tools(ui), again = () => { player.setFrames(frames()); player.play(); };
    tool.toggle("The timer counts", [["wall", "all of the time"], ["cpu", "only the time on a core"]], clock, (v) => { clock = v; again(); });
    tool.toggle("The handler", [["good", "uses an array"], ["bad", "calls malloc"]], "good", (v) => { bad = v === "bad"; again(); });
    player.playWhenVisible();
  });
})();
