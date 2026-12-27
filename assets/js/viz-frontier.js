/* Figures for chapter 44: graphs on a GPU. The chapter is only in English, and its code is only C++.
   The same things look the same as in the chapters 41 to 43. A lane is a small square, and it's bright while its thread has something to
   do. The memory of the GPU is a blue band, and a number that many threads change is orange, also an atomic operation. The nodes of
   a frontier give light, and a node that has its distance keeps a colour for it, from blue (near) to yellow (far). */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, reduced } = V;
  const { Board, Points, Lines, tools, facts, film, swap, graph, plural, comma, fixed, num, nb, range, rng, shuffle, ramp } = V.kit;

  const narrow = (fig) => fig.clientWidth < 560;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`;
  const percent = (x) => nb(`${Math.round(100 * x)} %`);
  const word = (n, big) => { const s = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][n] || String(n); return big ? s[0].toUpperCase() + s.slice(1) : s; };
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const scan = (list) => list.reduce((out, x) => [...out, out[out.length - 1] + x], [0]);      // the exclusive scan, and the sum behind it
  // Another film after a change by the reader. The shapes that both films have move to their new places, and the new film plays.
  function change(player, frames, i = 0) {
    player.touched = true;
    player.soft = true;
    player.i = i;
    player.setFrames(frames, true);
    player.soft = false;
    if (reduced.matches) player.go(frames.length - 1, true); else player.play();
  }
  /* A map on which the reader can choose a place. Nine invisible areas cover it: a click is exact, and with the arrow keys, there are
     nine places. */
  const nine = (k, x, y, w, h, what) => range(9, (i) => ({ k: `${k}${i}`, t: "area", x: x + (w / 3) * (i % 3), y: y + (h / 3) * Math.floor(i / 3), w: w / 3, h: h / 3, r: 3, c: "is-soft is-pick", o: 0.01, say: `${what}, ${["upper left", "top", "upper right", "left", "middle", "right", "lower left", "bottom", "lower right"][i]}` }));
  function nearest(x, y, px, py) {
    let best = 0, least = Infinity;
    for (let i = 0; i < x.length; i++) { const d = (x[i] - px) ** 2 + (y[i] - py) ** 2; if (d < least) { least = d; best = i; } }
    return best;
  }
  // Calls fn(u) with u from 0 to 1, for a change that the renderer can't do by itself. A new one with the same key stops the old one.
  function tween(owner, seconds, fn) {
    const id = (owner.tween = (owner.tween || 0) + 1), begin = performance.now();
    if (reduced.matches || !seconds) { fn(1); return; }
    const step = (now) => { if (owner.tween !== id) return; const u = clamp((now - begin) / (1000 * seconds), 0, 1); fn(u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2); if (u < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  /* The binary search of the chapter: the last i in [low, high) with first[i] <= e. The result has the places that it looks at, one
     after the other, and the answer. */
  function ownerOf(first, e, low, high) {
    const looks = [];
    while (high - low > 1) {
      const middle = low + ((high - low) >> 1), left = first[middle] <= e;
      looks.push({ middle, left, low, high });
      if (left) low = middle; else high = middle;
    }
    return { looks, at: low };
  }

  /* ------------------------------------------------------- the two networks */
  /* A graph in compressed sparse rows, as in the chapter: the neighbours of v are target[first[v]] … target[first[v + 1] - 1], in the
     order of their numbers. An edge is [a, b, weight] with a < b. */
  function compress(n, list) {
    const first = new Int32Array(n + 1);
    for (const [a, b] of list) { first[a + 1]++; first[b + 1]++; }
    for (let v = 0; v < n; v++) first[v + 1] += first[v];
    // First in any order. Then each node goes to the lists of its neighbours, from the smallest number to the largest one.
    const m = 2 * list.length, to = new Int32Array(m), long = new Int32Array(m), target = new Int32Array(m), weight = new Int32Array(m);
    let at = first.slice(0, n);
    for (const [a, b, w] of list) { to[at[a]] = b; long[at[a]++] = w; to[at[b]] = a; long[at[b]++] = w; }
    at = first.slice(0, n);
    for (let v = 0; v < n; v++) for (let e = first[v]; e < first[v + 1]; e++) { target[at[to[e]]] = v; weight[at[to[e]]++] = long[e]; }
    return { n, first, target, weight, m };
  }
  /* The road network of the chapter. Each row is a road, and 40 % of the links to the next row exist. A place moves by at most 0.3
     from the grid, and a weight is the length of the road divided by a random speed. x and y are places on the grid. */
  function roadNetwork(width, height, seed) {
    const rand = rng(seed), n = width * height, x = new Float32Array(n), y = new Float32Array(n), links = [];
    for (let v = 0; v < n; v++) { x[v] = (v % width) + 0.6 * rand() - 0.3; y[v] = Math.floor(v / width) + 0.6 * rand() - 0.3; }
    const link = (a, b) => links.push([a, b, Math.round(100 * Math.hypot(x[a] - x[b], y[a] - y[b]) * (1 + 2 * rand()))]);
    for (let v = 0; v < n; v++) { if ((v + 1) % width) link(v, v + 1); if (v + width < n && rand() < 0.4) link(v, v + width); }
    return { width, height, x, y, links, ...compress(n, links) };
  }
  /* The social network. An edge chooses a quarter of the table with all pairs, then a quarter of this quarter, and so on. The first
     quarter comes much more often than the others, so a few people have very many friends. */
  function socialNetwork(scale, tries, seed) {
    const rand = rng(seed), n = 2 ** scale, name = shuffle(range(n), rand), seen = new Set(), links = [];
    for (let i = 0; i < tries; i++) {
      let a = 0, b = 0;
      for (let k = 0; k < scale; k++) { const u = rand(), q = u < 0.57 ? 0 : u < 0.76 ? 1 : u < 0.95 ? 2 : 3; a = 2 * a + (q >> 1); b = 2 * b + (q & 1); }
      const p = Math.min(name[a], name[b]), q = Math.max(name[a], name[b]);
      if (p !== q && !seen.has(p * n + q)) { seen.add(p * n + q); links.push([p, q, 1]); }
    }
    return { links, ...compress(n, links) };
  }
  /* The search with near and far nodes. A round uses the distances from its beginning, and only a node below the limit comes into the
     next frontier. When it's empty, the limit goes up by delta, or to the nearest one of the far nodes. With delta = Infinity, this is
     the algorithm of Bellman and Ford. `got` has the round in which a node got its first distance. */
  function nearFar(g, s, delta) {
    const dist = new Float64Array(g.n).fill(Infinity), last = new Int32Array(g.n).fill(-1), got = new Int32Array(g.n).fill(-1), rounds = [];
    let limit = delta, now = [s];
    dist[s] = 0;
    while (now.length) {
      const round = rounds.length, old = now.map((v) => dist[v]);
      let next = [];
      rounds.push({ now, limit });
      now.forEach((v, i) => { for (let e = g.first[v]; e < g.first[v + 1]; e++) { const w = g.target[e], long = old[i] + g.weight[e]; if (long < dist[w]) { if (got[w] < 0) got[w] = round; dist[w] = long; if (long < limit && last[w] !== round) { last[w] = round; next.push(w); } } } });
      if (!next.length && limit < Infinity) {
        const low = limit;
        let near = Infinity;
        for (let v = 0; v < g.n; v++) if (dist[v] >= low && dist[v] < near) near = dist[v];
        if (near < Infinity) { limit = Math.max(low + delta, near + 1); for (let v = 0; v < g.n; v++) if (dist[v] >= low && dist[v] < limit) next.push(v); }
      }
      now = next;
    }
    return { dist, got, rounds, visits: rounds.reduce((k, r) => k + r.now.length, 0) };
  }
  // A search in rounds: the distance of each node (or -1), the node before it, and the frontiers.
  function search(g, s) {
    const dist = new Int32Array(g.n).fill(-1), from = new Int32Array(g.n).fill(-1), rounds = [];
    dist[s] = 0;
    for (let now = [s]; now.length; ) {
      const next = [];
      rounds.push(now);
      for (const v of now) for (let e = g.first[v]; e < g.first[v + 1]; e++) { const w = g.target[e]; if (dist[w] < 0) { dist[w] = rounds.length; from[w] = v; next.push(w); } }
      now = next;
    }
    return { dist, from, rounds };
  }

  /* ------------------------------------------------------------ edge-pieces */
  /* Two ways to divide the edges of a graph between threads. A thread for each node has as many steps as the node has neighbours, so
     the lanes wait for the longest list. In the second view, each thread gets the same number of edges, and it first has to find out
     whose edges these are. */
  register("edge-pieces", (fig) => {
    const COUNT = [3, 2, 0, 5, 1, 26, 2, 0, 4, 1, 3, 1], FIRST = scan(COUNT), OWNER = COUNT.flatMap((c, v) => Array(c).fill(v)), N = COUNT.length, M = OWNER.length, MOST = Math.max(...COUNT);
    const TONE = [0.78, 0.3, 0.5, 1, 0.55, 0.04, 0.85, 0.5, 0.36, 0.95, 0.6, 0.22].map((v) => ramp(v));      // neighbouring lists have very different colours
    const LATE = [8, 11, 14, 17, 20, 23, MOST], EDGE = 16;            // the search of the piece that begins with this edge is shown
    let view = "nodes", size = 4, over = null, player = null, last = null, pick = null;
    const ui = frame(fig, { title: "Two ways to divide the work", tabs: [["nodes", "A thread for each node"], ["pieces", "Pieces of the same length"]], tab: view, onTab: (v) => { view = v; over = null; pick.el.hidden = v === "nodes"; change(player, films[v]()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 384 : 396, board = new Board(ui, W, H), show = facts(ui.stage);
    // The rows of the first view, and the single row of the second one with the array `first` above it and the sums below it.
    const A = small ? { x: 52, p: 14.2, y: 38, step: 24.4, lane: 13, at: 30, w: 12.2, h: 17 } : { x: 92, p: 28.6, y: 40, step: 27, lane: 20, at: 56, w: 24, h: 20 };
    const B = small ? { x: 10, w: 412, first: 50, lane: 166, edge: 200, h: 22, sums: 342, cell: 27, f: 11.5 } : { x: 92, w: 746, first: 48, lane: 168, edge: 210, h: 26, sums: 344, cell: 47, f: 13.5 };
    const col = (v) => B.x + (B.w / (N + 1)) * (v + 0.5), lanes = () => Math.ceil(M / size);

    const films = {
      nodes: () => [0, 1, 2, 3, 4, 5, ...LATE].map((s) => ({ view: "nodes", s, hold: s === 0 ? 2.6 : s === 5 ? 3 : s === MOST ? 4 : s > 5 ? 0.9 : 1 })),
      pieces: () => {
        const { looks } = ownerOf(FIRST, EDGE, 0, N), steps = size <= 4 ? range(size, (i) => i + 1) : size === 8 ? [1, 2, 4, 6, 8] : [1, 2, 4, 8, 12, 16];
        return [{ stage: "row", hold: 2.4 }, { stage: "cut", hold: 2.4 }, ...looks.map((_, i) => ({ stage: "look", k: i + 1, hold: 2.2 })), { stage: "found", hold: 2.6 }, ...steps.map((s) => ({ stage: "step", s, hold: 1 })), { stage: "sums", s: size, hold: 4 }].map((f) => ({ view: "pieces", s: 0, ...f }));
      },
    };

    function drawNodes(f, L, put) {
      const { s } = f, X = (i) => A.x + A.p * (i + 0.5), Y = (v) => A.y + A.step * v + A.step / 2, foot = A.y + A.step * N;
      put("head", A.at - (small ? 24 : 42), 16, small ? "threads" : "a thread for each node", { c: "is-strong" });
      put("head2", small ? A.x + 30 : A.x + 110, 16, small ? "the neighbours of its node" : "the neighbours of its node", { c: "is-strong" });
      if (s) L.push({ k: "now", t: "area", x: X(s - 1) - A.p / 2, y: A.y, w: A.p, h: foot - A.y, r: 4, c: "is-cur is-soft", o: 0.55, g: 0 });
      COUNT.forEach((c, v) => {
        const busy = s > 0 && s <= c;
        // A lane that has nothing more to do waits, and this is a thin line until the present step.
        if (s > c) L.push({ k: `w${v}`, t: "line", x: A.x + A.p * c + 3, y: Y(v), x2: X(s - 1) + A.p / 2 - 1, y2: Y(v), c: "is-limb", start: [A.x + A.p * c + 3, Y(v)] });
        L.push({ k: `t${v}`, t: "cell", x: A.at, y: Y(v), w: A.lane + (small ? 5 : 6), h: A.lane + (small ? 3 : 1), r: 4, s: String(v), f: small ? 11.5 : 13, ...(busy || !s ? { tone: TONE[v], c: "is-f" } : { c: "is-ghost" }), g: busy ? 0.12 : 0, z: busy ? 0.4 : 0.1 });
      });
      OWNER.forEach((v, e) => { const i = e - FIRST[v]; square(L, e, X(i), Y(v), A.w, A.h, i < s ? 1 : 0.3, s > 0 && i === s - 1); });
      put("steps", A.at + A.lane / 2 + 3, foot + 16, "step", { a: "end", c: "is-strong" });
      for (const i of [1, 5, 10, 15, 20, MOST]) put(`x${i}`, X(i - 1), foot + 16, String(i), { a: "middle", c: i === s ? "is-num" : "is-tick", f: 13 });
      const done = sum(COUNT.map((c) => Math.min(c, s)));
      show([["step", `${s} of ${MOST}`], ["busy lanes", `${s ? COUNT.filter((c) => c >= s).length : 0} of ${N}`], ["share of the busy lanes so far", s ? percent(done / (N * s)) : "\u2013"]]);
      ui.setCaption(say(f));
    }
    // An edge has the same key in both views, so it flies from one to the other.
    const square = (L, e, x, y, w, h, o, now) => L.push({ k: `e${e}`, t: "cell", x, y, w, h, r: small ? 2.5 : 3.5, tone: TONE[OWNER[e]], c: "is-f", o, g: now ? 0.2 : 0, z: now ? 0.6 : 0.2 });

    function drawPieces(f, L, put) {
      const cut = f.stage !== "row", n = lanes(), gap = cut ? Math.min(small ? 4 : 8, B.w / n / 4) : 0, p = (B.w - gap * (n - 1)) / M, X = (e) => B.x + p * (e + 0.5) + gap * Math.floor(e / size), found = ["found", "step", "sums"].includes(f.stage);
      const e = over != null ? over : EDGE, search = ownerOf(FIRST, e, 0, N), asked = over != null || f.stage === "look" || f.stage === "found", seen = over != null || f.stage === "found" ? search.looks.length : f.k || 0, home = Math.floor(e / size), laneX = (i) => (X(i * size) + X(Math.min(M, (i + 1) * size) - 1)) / 2;
      put("first", small ? 4 : B.x - 12, small ? 12 : B.first, "first", { a: small ? "start" : "end", c: "is-code is-strong", f: 13 });
      put("node", small ? 60 : B.x - 12, small ? 12 : B.first - 25, small ? "where the list of each node begins" : "node", { a: small ? "start" : "end", f: small ? 12 : 13 });
      const probe = new Map(search.looks.slice(0, seen).map((q, i) => [q.middle, { ...q, i }])), answer = asked && seen === search.looks.length && (over != null || f.stage === "found") ? search.at : -1, now = asked && seen ? search.looks[seen - 1] : null;
      // The part of `first` where the answer still can be.
      if (asked && (f.stage === "look" || over != null) && now && answer < 0) L.push({ k: "part", t: "area", x: col(now.left ? now.middle : now.low) - B.cell / 2 - 4, y: B.first - 19, w: col((now.left ? now.high : now.middle) - 1) - col(now.left ? now.middle : now.low) + B.cell + 8, h: 38, r: 8, c: "is-cur is-soft", o: 0.6, g: 0 });
      FIRST.forEach((x, v) => {
        const q = probe.get(v), end = v === N, none = !end && COUNT[v] === 0, hit = v === answer;
        put(`v${v}`, col(v), small ? B.first - 21 : B.first - 25, end ? "" : String(v), { a: "middle", c: "is-tick", f: small ? 11.5 : 13 });
        L.push({ k: `f${v}`, t: "cell", x: col(v), y: B.first, w: B.cell, h: small ? 24 : 28, r: 6, s: String(x), f: B.f, ...(hit ? { tone: TONE[v], c: "is-f is-mono" } : { c: `is-mono${q ? " is-cur" : none || end ? " is-ghost" : ""}` }), g: hit || (q && q.i === seen - 1 && answer < 0) ? 0.2 : 0, z: hit ? 0.6 : 0.2 });
        if (!end) L.push({ k: `fb${v}`, t: "cell", x: col(v), y: B.first + (small ? 16.5 : 19.5), w: B.cell - 8, h: 3, r: 1.5, tone: TONE[v], c: "is-f bd-flat", o: none ? 0 : 1, g: 0, z: 0 });
      });
      // The search: from the edge to the middle of the row, and then from place to place.
      if (asked && seen) {
        const from = [laneX(home), B.lane - (small ? 10 : 13)], low = B.first + (small ? 20 : 24);
        search.looks.slice(0, seen).forEach((q, i) => {
          const x = col(q.middle), px = i ? col(search.looks[i - 1].middle) : from[0], py = i ? low : from[1], fresh = f.stage === "look" && i === seen - 1 && over == null;
          L.push({ k: `h${e}-${i}`, t: "line", x: px, y: py, x2: x, y2: low + 2, q: i ? [(px + x) / 2, low + 14 + 0.32 * Math.abs(x - px)] : [px + 0.2 * (x - px), low + 30], head: 8, c: "is-cur", w: 1.8, g: 0.1, ...(fresh ? { start: [px, py], time: 0.5, ease: "io" } : {}) });
        });
        if (answer >= 0) { const x = col(answer), px = col(search.looks[seen - 1].middle); if (Math.abs(x - px) > 1) L.push({ k: `h${e}-z`, t: "line", x: px, y: low, x2: x, y2: low + 2, q: [(px + x) / 2, low + 14 + 0.32 * Math.abs(x - px)], head: 8, c: "is-cur is-dash", w: 1.6, g: 0 }); }
      }
      // The threads. At the beginning they don't know their node, and then they have its colour.
      if (cut) range(n, (i) => {
        const me = i === home && asked && over == null, w = clamp(size * p - 2, small ? 10 : 13, 26);
        L.push({ k: `l${i}`, t: "cell", x: laneX(i), y: B.lane, w, h: small ? 16 : 21, r: 4, s: w > 15 ? String(i) : "", f: small ? 11.5 : 13, ...(found ? { tone: TONE[OWNER[i * size]], c: "is-f" } : { c: me ? "is-cur" : "" }), g: me ? 0.2 : 0, z: 0.4, start: [laneX(i), B.lane - 16] });
      });
      if (cut && !small) put("threads", B.x - 12, B.lane, "threads", { a: "end", c: "is-strong", f: 13 });
      OWNER.forEach((v, i) => square(L, i, X(i), B.edge, p - (small ? 1.1 : 2), B.h, f.stage === "row" || i % size < f.s || i === over ? 1 : 0.34, f.stage === "step" && i % size === f.s - 1));
      put("edges", small ? 4 : B.x - 12, small ? B.edge + 45 : B.edge, small ? "the edges, with a thread for each piece" : "edges", { a: small ? "start" : "end", c: "is-strong", f: 13 });
      range(cut ? n : 6, (i) => { const at = cut ? i * size : i * 8, every = small && n > 12 ? 2 : 1; if (i % every === 0) put(`n${at}`, X(at), B.edge + B.h / 2 + 12, String(at), { a: "middle", c: "is-tick", f: small ? 11.5 : 13 }); });
      // The sums. A part of a list that was cut is added with an atomic operation, and all other sums are written once.
      const parts = COUNT.map((c, v) => (c ? range(Math.floor((FIRST[v + 1] - 1) / size) - Math.floor(FIRST[v] / size) + 1, (j) => { const q = Math.floor(FIRST[v] / size) + j; return [Math.max(FIRST[v], q * size), Math.min(FIRST[v + 1], (q + 1) * size)]; }) : [])), many = sum(parts.map((q) => (q.length > 1 ? q.length : 0))), sums = f.stage === "sums";
      put("sums", small ? 4 : B.x - 12, small ? B.sums + 28 : B.sums, small ? "the new ranks, and the number of shares in them" : "shares", { a: small ? "start" : "end", c: "is-strong", f: 13 });
      if (sums) parts.forEach((list, v) => list.forEach(([a, b], j) => { const x = (X(a) + X(b - 1)) / 2, y = B.edge + B.h / 2 + (small ? 46 : 20), to = B.sums - (small ? 16 : 18), atomic = list.length > 1; L.push({ k: `s${v}-${j}`, t: "line", x, y, x2: col(v), y2: to, q: [x + 0.12 * (col(v) - x), y + 0.62 * (to - y)], head: 7, ...(atomic ? { c: "is-c0", w: 1.8, g: 0.1 } : { c: "is-limb", w: 1.5, g: 0 }), start: [x, y], time: 0.5, ease: "io", delay: 0.03 * j }); }));
      COUNT.forEach((c, v) => {
        const has = sums ? c : 0;
        L.push({ k: `r${v}s`, t: "cell", x: col(v), y: B.sums, w: B.cell, h: small ? 24 : 28, r: 6, c: "is-slot", g: 0, z: 0 });
        if (sums) L.push({ k: `r${v}`, t: "cell", x: col(v), y: B.sums, w: B.cell, h: small ? 24 : 28, r: 6, s: String(has), f: B.f, ...(c ? { tone: TONE[v], c: "is-f is-mono" } : { c: "is-mono is-ghost" }), g: 0.05, z: 0.4, delay: 0.45 });
      });
      if (cut) { OWNER.forEach((_, i) => L.push({ k: `pe${i}`, t: "area", x: X(i) - p / 2, y: B.edge - B.h / 2 - 2, w: p, h: B.h + 4, r: 2, c: "is-soft is-pick", o: 0.01, say: `edge ${i}` })); range(n, (i) => L.push({ k: `pl${i}`, t: "area", x: laneX(i) - (size * p) / 2, y: B.lane - 14, w: size * p, h: 26, r: 2, c: "is-soft is-pick", o: 0.01, say: `thread ${i}` })); }
      show([["threads", cut ? n : "?"], ["steps", `${f.s} of ${size}`], ["atomic additions", sums ? many : 0]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.view === "nodes") return f.s === 0 ? "Every node has a thread of its own, which goes through the list of neighbours in its row. The nodes 2 and 7 have no neighbours at all."
        : f.s < 5 ? "The lanes go through their lists together, one neighbour in every step."
        : f.s < MOST ? "By now, only thread 5 is still busy. The other lanes must wait until it has reached the end of its long list."
        : `The warp needs as many steps as its longest list has neighbours. On average, **only ${percent(M / (N * MOST))}** of the lanes did something useful.`;
      const n = over != null ? over : EDGE, { looks, at: v } = ownerOf(FIRST, n, 0, N);
      if (over != null) return `Edge ${n} belongs to node ${v}, since ${FIRST[v]} is the last value in this row which isn't larger than ${n}.${v && FIRST[v - 1] === FIRST[v] ? ` Node ${v - 1} has the same value, but no edges.` : ""}`;
      if (f.stage === "row") return "This time, we divide the edges rather than the nodes. The lists now form one long row, in which the edges have the numbers from 0 to 47.";
      if (f.stage === "cut") return `Every thread gets a piece with ${size} edges. At this point, it doesn't know yet to which nodes these edges belong.`;
      if (f.stage === "look" && f.k === 1) { const x = FIRST[looks[0].middle]; return `Thread ${Math.floor(n / size)} begins with edge ${n} and searches for its node in the array \`first\`. The value in the middle is ${x}, which means that the node must be further to the ${x <= n ? "right" : "left"}.`; }
      if (f.stage === "look") return "With every value, the thread throws away half of the remaining nodes, until only one of them is left.";
      if (f.stage === "found") return `Edge ${n} belongs to **node ${v}**. Meanwhile, the other threads have found their nodes in the same way.`;
      if (f.stage === "step") return `Now every thread goes through its ${size} edges. Since all pieces have the same length, no lane needs to wait for another one.`;
      const parts = COUNT.map((c, q) => (c ? Math.floor((FIRST[q + 1] - 1) / size) - Math.floor(FIRST[q] / size) + 1 : 0));
      return `Some lists were cut into several pieces, each with a part of the sum. It takes **${sum(parts.filter((c) => c > 1))} atomic additions** (orange) to put these parts together.`;
    }
    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 13, ...m });
      if (f.view === "nodes") drawNodes(f, L, put); else drawPieces(f, L, put);
      board.draw(L, instant);
      last = f;
    }
    player = film(fig, films.nodes(), 900, draw, say);
    pick = tools(ui).toggle("Edges in a piece", [2, 4, 8, 16].map((q) => [q, String(q)]), size, (q) => { size = q; over = null; const F = films.pieces(); swap(player, F, F.length - 1); });
    pick.el.hidden = true;
    const point = (k) => { const m = /^p([el])(\d+)$/.exec(k); if (!m) return; over = m[1] === "e" ? +m[2] : +m[2] * size; player.touched = true; player.pause(); draw(last, true); };
    board.pick(point);
    board.hover((k, moved) => { if (moved !== false) point(k); });
    board.svg.addEventListener("pointerleave", () => { if (over != null) { over = null; draw(last, true); } });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ bfs-all-nodes */
  /* A breadth-first search in rounds, with a thread for each node in each round. With push, the threads of the last round's nodes look
     at their neighbours. With pull, the threads of the nodes without a distance look for a neighbour from the last round. The table
     below the graph has a lane for each thread, so one sees how many of them have nothing to do. */
  register("bfs-all-nodes", (fig) => {
    const LINKS = [[0, 1], [0, 2], [1, 3], [2, 3], [2, 4], [3, 5], [4, 5], [4, 6], [5, 7], [6, 8], [7, 9], [7, 10], [8, 10], [8, 11], [9, 12], [10, 12], [11, 13]], N = 14, g = compress(N, LINKS.map(([a, b]) => [a, b, 1]));
    const PLACE = [[0, 0.5], [0.13, 0.08], [0.15, 0.93], [0.28, 0.24], [0.31, 0.98], [0.45, 0.13], [0.46, 0.86], [0.61, 0.1], [0.62, 0.9], [0.77, 0], [0.77, 0.52], [0.8, 1], [0.93, 0.22], [1, 0.8]];
    let way = "push", start = 4, player = null, runs = null;
    const ui = frame(fig, { title: "A search with a thread for every node" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 416 : 416, board = new Board(ui, W, H), show = facts(ui.stage);
    const P = small ? { x: 26, w: 372, y: 24, h: 172, r: 13, f: 13, lane: 11 } : { x: 62, w: 736, y: 28, h: 176, r: 17, f: 15, lane: 13 };
    const Q = small ? { x: 38, p: 25.4, w: 22.5, dist: 246, h: 23, y: 279, step: 19, side: 12, to: 410 } : { x: 130, p: 41, w: 36, dist: 250, h: 27, y: 286, step: 18, side: 13, to: 746 };
    const G = graph({ at: PLACE.map(([x, y]) => [P.x + P.w * x, P.y + P.h * y]), edges: LINKS, r: P.r, f: P.f }), tone = (d) => ramp(clamp(d / 5, 0, 1)), X = (v) => Q.x + Q.p * (v + 0.5), step = () => Math.min(Q.step, (H - 4 - Q.y) / runs[way].rounds.length), Y = (l) => Q.y + step() * (l + 0.5);

    // The kernel of the chapter for each round. All threads see the distances from the beginning of the round.
    function run(pull) {
      const dist = Array(N).fill(-1), rounds = [];
      dist[start] = 0;
      for (let level = 0, changed = true; changed; level++) {
        const before = [...dist], busy = [], looks = [];
        changed = false;
        for (let v = 0; v < N; v++) {
          if (pull ? before[v] >= 0 : before[v] !== level) continue;
          busy.push(v);
          for (let e = g.first[v]; e < g.first[v + 1]; e++) {
            const w = g.target[e], ok = pull ? before[w] === level : before[w] < 0;
            looks.push({ v, w, ok, turn: e - g.first[v] });
            if (!ok) continue;
            dist[pull ? v : w] = level + 1;
            changed = true;
            if (pull) break;
          }
        }
        rounds.push({ level, before, after: [...dist], busy, looks, changed });
      }
      return { rounds, busy: sum(rounds.map((r) => r.busy.length)), edges: sum(rounds.map((r) => r.looks.length)) };
    }
    function scenes() {
      runs = { push: run(false), pull: run(true) };
      return [{ part: 0, hold: 2 }, ...runs[way].rounds.flatMap((r, i) => [{ i, part: 1, hold: i < 2 ? 2.4 : 1.5 }, { i, part: 2, hold: i < 2 ? 2.8 : r.changed ? 2 : 4 }])];
    }

    function draw(f, instant) {
      const { rounds } = runs[way], pull = way === "pull", r = f.part ? rounds[f.i] : null, dist = !r ? rounds[0].before : f.part === 1 ? r.before : r.after, L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 13, ...m });
      const fresh = (v) => r && f.part === 2 && r.before[v] < 0 && r.after[v] >= 0, wait = (v) => (instant ? 0 : pull ? 0.35 * r.looks.find((q) => q.v === v && q.ok).turn + 0.35 : 0.5), front = (v) => dist[v] === (r ? r.level : 0) && (!r || f.part === 1);
      L.push(...G.edges(() => "is-thin"));
      // What the threads look at. A green line gives a distance to a node, and a red one doesn't.
      if (r && f.part === 2) r.looks.forEach(({ v, w, ok, turn }) => { const l = G.line(v, w); L.push({ k: `q${r.level}-${v}-${w}`, t: "line", x: l.x, y: l.y, x2: l.x2, y2: l.y2, c: ok ? "is-ok" : "is-bad", w: ok ? 3.4 : 2.2, g: ok ? 0.2 : 0, start: [l.x, l.y], time: 0.4, ease: "io", delay: pull ? 0.35 * turn : 0 }); });
      L.push(...G.nodes((v) => ({ ...(dist[v] < 0 ? { c: "" } : { tone: tone(dist[v]), c: "is-f" }), g: front(v) || fresh(v) ? 0.25 : 0, z: front(v) ? 0.8 : 0.4, ...(fresh(v) ? { delay: wait(v) } : {}) })));
      // A thread at each node.
      if (r) G.at.forEach(([x, y], v) => { const on = r.busy.includes(v); L.push({ k: `t${v}`, t: "cell", x: x + P.r + (small ? 1 : 2), y: y - P.r + (small ? 1 : 0), w: P.lane, h: P.lane, r: 3, c: on ? "is-cur is-f" : "is-c7 is-f", o: on ? 1 : 0.45, g: on ? 0.15 : 0, z: on ? 0.7 : 0.2, start: [x + P.r, y - P.r - 14] }); });
      put("dist-t", small ? 4 : Q.x - 12, small ? Q.dist - 22 : Q.dist, "dist", { a: small ? "start" : "end", c: "is-code is-strong", f: 13 });
      range(N, (v) => {
        put(`h${v}`, X(v), Q.dist - Q.h / 2 - 9, String(v), { a: "middle", c: "is-tick", f: small ? 11.5 : 13 });
        L.push({ k: `d${v}s`, t: "cell", x: X(v), y: Q.dist, w: Q.w, h: Q.h, r: 5, s: dist[v] < 0 ? "\u2013" : "", f: small ? 12 : 14, c: "is-mono is-slot", g: 0, z: 0 });
        if (dist[v] >= 0) L.push({ k: `d${v}`, t: "cell", x: X(v), y: Q.dist, w: Q.w, h: Q.h, r: 5, s: String(dist[v]), f: small ? 12.5 : 14.5, tone: tone(dist[v]), c: "is-f is-mono", g: fresh(v) ? 0.2 : 0, z: 0.4, ...(fresh(v) ? { start: G.at[v], delay: wait(v), time: 0.45, ease: "io" } : {}) });
      });
      // One lane for each node and each round: bright, if its thread had something to do. And what the host reads after the round.
      rounds.forEach((q, l) => {
        const here = r && l <= r.level;
        put(`l${l}`, small ? 4 : Q.x - 12, Y(l), small ? String(l) : `round ${l}`, { a: small ? "start" : "end", f: small ? 11.5 : 13, c: here && l === r.level ? "is-strong" : "", o: here ? 1 : 0.35 });
        range(N, (v) => { const on = here && q.busy.includes(v); L.push({ k: `m${l}-${v}`, t: "cell", x: X(v), y: Y(l), w: Q.side, h: Q.side, r: 3, c: on ? "is-cur is-f" : here ? "is-c7 is-f bd-flat" : "is-slot", o: on ? 1 : here ? 0.28 : 0.55, g: 0, z: on ? 0.3 : 0 }); });
        const read = here && (l < r.level || f.part === 2), flag = +q.changed;
        L.push({ k: `c${l}`, t: "cell", x: Q.to, y: Y(l), w: small ? 20 : 30, h: Q.side + 2, r: 4, s: read ? String(flag) : "", f: small ? 12 : 13, c: `is-mono ${read ? (flag ? "is-c0 is-f" : "is-strong") : "is-slot"}`, g: read && l === r.level && flag ? 0.25 : 0, z: 0.2, delay: read && l === r.level ? 0.7 : 0 });
        if (!small && read) L.push({ k: `a${l}`, t: "line", x: Q.to + 19, y: Y(l), x2: Q.to + 46, y2: Y(l), head: 6, c: "is-c7", w: 1.4, g: 0, start: [Q.to + 19, Y(l)], time: 0.3, delay: l === r.level ? 0.9 : 0 });
      });
      put("changed", small ? W - 4 : Q.to, Q.y - 10, "changed", { a: small ? "end" : "middle", c: "is-code", f: small ? 11.5 : 13 });
      if (!small) { L.push({ k: "host", t: "area", x: Q.to + 52, y: Q.y, w: 58, h: step() * rounds.length, r: 8, c: "is-c7", g: 0 }); rounds.forEach((q, l) => { if (r && (l < r.level || (l === r.level && f.part === 2))) put(`o${l}`, Q.to + 81, Y(l), q.changed ? "go on" : "stop", { a: "middle", f: 13, c: q.changed ? "" : "is-strong", delay: l === r.level ? 1.15 : 0 }); }); put("host-t", Q.to + 81, Q.y - 10, "host", { a: "middle", c: "is-strong", f: 13 }); }
      G.at.forEach(([x, y], v) => L.push({ k: `p${v}`, t: "dot", x, y, r: P.r + 5, c: "is-pick is-bare", o: 0.01, g: 0, z: 0, say: `node ${v}${dist[v] < 0 ? ", no distance" : `, distance ${dist[v]}`}` }));
      board.draw(L, instant);
      const seen = r ? rounds.slice(0, r.level + 1) : [];
      show([["threads started", N * seen.length], ["with something to do", sum(seen.map((q) => q.busy.length))], [small ? "edges" : "edges that they looked at", sum(seen.map((q, l) => (l < r.level || f.part === 2 ? q.looks.length : 0)))]]);
      ui.setCaption(words(f));
    }
    // The first round is told step by step, and the later ones share a caption.
    function words(f) {
      if (!f.part) return `The search begins at node ${start}. All other nodes are still without a distance.`;
      const pull = way === "pull", mine = runs[way], other = runs[pull ? "push" : "pull"], r = mine.rounds[f.i];
      if (f.part === 2 && !r.changed) return `Nothing has changed in the last round, and the host stops here. Only **${mine.busy} of the ${N * mine.rounds.length} threads** had something to do. They looked at ${mine.edges} edges, compared to ${other.edges} for ${pull ? "push" : "pull"}.`;
      if (f.i === 0 && f.part === 1) return pull ? `Round 0 starts a thread for every node. With pull, the nodes without a distance have something to do, and these are all of them except node ${start}.` : `Round 0 starts a thread for every node. All of them look at their own distance, but only thread ${start} finds a 0.`;
      if (f.i === 0) return pull ? "A thread looks at the neighbours of its node one after the other. It stops as soon as it has found one with the distance 0 (green)." : "This thread looks at all neighbours of its node. The ones without a distance get the distance 1 (green).";
      if (!r.busy.length) return `By now, all nodes have a distance. The ${N} threads of this round look at their own node and stop at once.`;
      return pull ? `The next rounds work in the same way. All ${N} threads start again, but fewer and fewer of their nodes are still without a distance.` : `The next rounds work in the same way. All ${N} threads start again, although only a few nodes were reached in the last round.`;
    }
    player = film(fig, scenes(), 1000, draw, words);
    tools(ui).toggle("Direction", [["push", "push"], ["pull", "pull"]], way, (q) => { way = q; change(player, scenes()); });
    board.pick((k) => { const m = /^p(\d+)$/.exec(k); if (!m) return; start = +m[1]; change(player, scenes()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- same-neighbour */
  /* Two threads find the same node. With load and store, both can see that it has no distance, and then both append it. With
     compare-and-swap, only one of them does. The third view has a whole search with both versions. */
  register("same-neighbour", (fig) => {
    const NODE = 57, FROM = { A: 12, B: 31 }, LEVEL = 3, SIDE = 48, START = (SIDE / 2) * SIDE + SIDE / 2;
    let view = "store", order = "same", group = 32, player = null, turn = null, room = null, shown = null, two = null;
    const ui = frame(fig, { title: "Two threads find the same node", tabs: [["store", "Load and store"], ["swap", "Compare-and-swap"], ["map", narrow(fig) ? "A search" : "A whole search"]], tab: view, onTab: (v) => { view = v; turn.el.hidden = v === "map"; room.el.hidden = v !== "map"; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 372 : 392, board = new Board(ui, W, H), show = facts(ui.stage), tone = (d) => ramp(0.2 * (d - 2));

    // Both programs with a real memory. A row has the steps that run at the same time.
    function run() {
      let dist = null;
      const queue = [], done = { A: 0, B: 0 }, rows = [];
      const program = view === "store" ? ["load", "store", "append"] : ["swap", "append"];
      const step = (t) => {
        const what = program[done[t]++], before = dist;
        if (what === "store") dist = LEVEL + 1;
        if (what === "append") queue.push(t);
        if (what === "swap" && dist === null) dist = LEVEL + 1;
        if ((what === "load" || what === "swap") && before !== null) done[t] = program.length;      // this thread has nothing more to do
        return { what, old: before, ok: before === null, at: queue.length - 1 };
      };
      const row = (list) => rows.push({ ...Object.fromEntries(list.map((t) => [t, step(t)])), dist, queue: [...queue] });
      const free = (t) => done[t] < program.length;
      if (order === "same" && view === "store") while (free("A") || free("B")) row(["A", "B"].filter(free));
      else if (order === "same") { row(["A"]); rows[0].wait = "B"; row(["A", "B"]); }
      else for (const t of order === "A" ? ["A", "B"] : ["B", "A"]) while (free(t)) row([t]);
      return rows;
    }
    let rows = null;

    /* The search on the map. The threads of a group load at the same time, and store after this, so a crossing can come into the next
       frontier several times. The next group sees the new distances. With groups of one thread, this can't happen. */
    const G = roadNetwork(SIDE, SIDE, 2), true_ = search(G, START), R = true_.rounds.length;
    function often() {
      const dist = new Int32Array(G.n).fill(-1), times = new Int32Array(G.n);
      dist[START] = 0; times[START] = 1;
      for (let now = [START], level = 0; now.length; level++) {
        const next = [];
        for (let i = 0; i < now.length; i += group) {
          const found = [];
          for (const v of now.slice(i, i + group)) for (let e = G.first[v]; e < G.first[v + 1]; e++) if (dist[G.target[e]] < 0) found.push(G.target[e]);
          for (const w of found) { dist[w] = level + 1; times[w]++; next.push(w); }
        }
        now = next;
      }
      return times;
    }
    const kind = (k) => Math.min(5, Math.floor(Math.log2(k)));      // 1, 2–3, 4–7, 8–15, 16–31, 32 and more
    const M = small ? { size: 200, y: 32, x: [8, 222], base: 318, high: 66, bar: 2.6, dot: 3.1 } : { size: 276, y: 32, x: [44, 540], base: 384, high: 58, bar: 3.6, dot: 4.2 };
    const streets = new Lines(board, [["color-mix(in srgb, var(--fg) 17%, var(--fig))", small ? 0.7 : 1], ...range(6, (k) => [ramp(k / 5), M.bar])], { fade: 0.03, light: 0.3 });
    const points = new Points(board, [0, 0, W, H], { palette: ["color-mix(in srgb, var(--fg) 30%, var(--fig))", ...range(6, (k) => ramp(k / 5))], size: M.dot, arc: 0 });
    function count() {
      const times = often(), sizes = [Array(R).fill(0), Array(R).fill(0)];
      for (let v = 0; v < G.n; v++) { sizes[0][true_.dist[v]] += times[v]; sizes[1][true_.dist[v]]++; }
      two = { times, sizes, all: sizes.map(scan), most: Math.max(...sizes[0]) };
    }
    function maps() {
      if (shown === two) return;
      shown = two;
      const x = [], y = [], c = [], size = [], at = [], ends = [], look = [], from = [], step = M.size / SIDE;
      for (const side of [0, 1]) {
        const X = (v) => M.x[side] + (G.x[v] + 0.5) * step, Y = (v) => M.y + (G.y[v] + 0.5) * step, stack = Array.from({ length: R }, () => Array(6).fill(0));
        for (const [a, b] of G.links) { ends.push(X(a), Y(a), X(b), Y(b)); look.push(0); from.push(-1); }
        for (let v = 0; v < G.n; v++) {
          const k = side ? 1 : two.times[v], l = true_.dist[v];
          x.push(X(v) / W); y.push(Y(v) / H); c.push(1 + kind(k)); size.push(1 + 0.13 * kind(k)); at.push(l / R);
          stack[l][kind(k)] += k;
        }
        const pitch = M.size / R;
        stack.forEach((list, l) => { let low = M.base; list.forEach((k, i) => { if (!k) return; const high = Math.max(0.8, (M.high * k) / two.most), bx = M.x[side] + pitch * (l + 0.5); ends.push(bx, low, bx, low - high); look.push(1 + i); from.push(l / R); low -= high; }); });
      }
      streets.set({ ends, kind: look, from, to: from });
      points.set({ x, y, c, size, at, was: { c: x.map(() => 0), size: x.map(() => 0.72) } }, { instant: true });
    }

    const scenes = () => { if (view === "map") { count(); return range(R + 1, (i) => ({ map: true, i, hold: i === 0 ? 2.6 : i < R ? 0.17 : 4.5 })); } rows = run(); return range(rows.length + 1, (i) => ({ i, hold: i === rows.length ? 4 : 2.4 })); };

    const C = small ? { w: 150, h: 32, x: { A: 79, B: 351 }, y: 58, step: 47, f: 11.5, node: [215, 98], r: 18, side: [[182, 42], [248, 42]], rs: 12.5, dist: [215, 154], dw: 46, dh: 28, next: 304, nx: 84, np: 44, nw: 40, count: 372 } : { w: 214, h: 36, x: { A: 140, B: 720 }, y: 66, step: 48, f: 14, node: [430, 112], r: 24, side: [[340, 48], [520, 48]], rs: 17, dist: [430, 176], dw: 58, dh: 34, next: 322, nx: 346, np: 56, nw: 50, count: 648 };
    const NAME = { load: small ? "load" : "load the distance", store: `store ${LEVEL + 1}`, append: `append node ${NODE}`, swap: "compare-and-swap" };
    function drawTwo(f, L, put) {
      const now = f.i ? rows[f.i - 1] : null, dist = now ? now.dist : null, queue = now ? now.queue : [], new_ = now && f.i > 0 ? (f.i > 1 ? rows[f.i - 2].dist : null) !== dist : false;
      const Y = (r) => C.y + C.step * r;
      // The part of the graph: two nodes of the frontier, and the node that both of them have found.
      ["A", "B"].forEach((t, i) => {
        const [x, y] = C.side[i], [nx, ny] = C.node, d = Math.hypot(nx - x, ny - y), ux = (nx - x) / d, uy = (ny - y) / d;
        L.push({ k: `e${t}`, t: "line", x: x + ux * C.rs, y: y + uy * C.rs, x2: nx - ux * (C.r + 2), y2: ny - uy * (C.r + 2), head: 7, c: "", w: 1.6, g: 0 });
        L.push({ k: `n${t}`, t: "dot", x, y, r: C.rs, s: String(FROM[t]), f: small ? 12 : 14, tone: tone(LEVEL), c: "is-f", g: 0.12, z: 0.6 });
        const left = C.x[t] - C.w / 2;
        L.push({ k: `lane${t}`, t: "cell", x: left + 7, y: C.y - C.step * 0.86, w: 13, h: 13, r: 3, c: now && now[t] ? "is-cur is-f" : "is-c7 is-f", o: now && now[t] ? 1 : 0.6, g: now && now[t] ? 0.2 : 0, z: 0.5 });
        put(`name${t}`, left + 20, C.y - C.step * 0.86, small ? `Thread ${t}` : `Thread ${t}, for node ${FROM[t]}`, { c: "is-strong", f: 13.5 });
      });
      L.push({ k: "node", t: "dot", x: C.node[0], y: C.node[1], r: C.r, s: String(NODE), f: small ? 15 : 18, ...(dist === null ? { c: "" } : { tone: tone(LEVEL + 1), c: "is-f" }), g: new_ ? 0.3 : dist === null ? 0 : 0.1, z: 0.8, delay: new_ ? 0.45 : 0 });
      put("dist-t", C.dist[0], C.dist[1] + C.dh / 2 + 13, "its distance", { a: "middle", f: small ? 12 : 13 });
      L.push({ k: "dist", t: "cell", x: C.dist[0], y: C.dist[1], w: C.dw, h: C.dh, r: 7, s: dist === null ? "none" : "", f: small ? 12.5 : 14, c: "is-c5", g: 0, z: 0.1 });
      // The rows of both programs, from the top to the bottom.
      if (!small) put("time", 8, Y(3) + C.h / 2 + 12, "time", { f: 13 });
      if (!small) L.push({ k: "time-a", t: "line", x: 18, y: Y(0) - C.h / 2, x2: 18, y2: Y(3) + C.h / 2 - 2, head: 7, c: "is-limb", w: 1.4 });
      rows.slice(0, f.i).forEach((row, r) => ["A", "B"].forEach((t) => {
        const q = row[t], x = C.x[t], here = r === f.i - 1, face = t === "A" ? 1 : -1, edge = x + face * (C.w / 2);
        if (!q) { if (row.wait === t) { L.push({ k: `c${t}${r}`, t: "cell", x, y: Y(r), w: C.w, h: C.h, r: 8, c: "is-ghost", g: 0 }); put(`p${t}${r}`, x - C.w / 2 + 11, Y(r), "waits for its turn", { f: small ? C.f : 13.5 }); } return; }
        const tall = small && q.what === "swap", asks = q.what === "load" || q.what === "swap", bad = q.what === "append" && queue.length > 1 && here, atomic = q.what === "swap";
        L.push({ k: `c${t}${r}`, t: "cell", x, y: Y(r), w: C.w, h: C.h + (tall ? 8 : 0), r: 8, c: bad ? "is-bad" : here ? (atomic ? "is-c0" : "is-cur") : "", g: here ? 0.18 : 0, z: here ? 0.6 : 0.2, start: [x - face * 26, Y(r)] });
        put(`p${t}${r}`, x - C.w / 2 + 11, Y(r) - (tall ? 8 : 0), NAME[q.what], { f: C.f, c: here ? "is-strong" : "", start: [x - C.w / 2 + 11 - face * 26, Y(r) - (tall ? 8 : 0)] });
        const answer = q.what === "load" ? (q.old === null ? "none" : String(q.old)) : q.ok ? "true" : "false", back = atomic ? 0.55 : 0.1;
        if (asks) put(`a${t}${r}`, tall ? x - C.w / 2 + 11 : x + C.w / 2 - 11, Y(r) + (tall ? 9 : 0), answer, { a: tall ? "start" : "end", f: C.f, c: `${small ? "is-strong" : "is-num"} ${atomic ? (q.ok ? "is-ok" : "is-bad") : ""}`, start: C.dist, delay: here ? back : 0, time: 0.5, ease: "io" });
        if (!here) return;
        const [dx, dy] = [C.dist[0] - (face * C.dw) / 2 - face * 4, C.dist[1]];
        if (q.what === "load") L.push({ k: `l${t}${r}`, t: "line", x: dx, y: dy, x2: edge + face * 4, y2: Y(r), head: 8, c: "is-cur", w: 1.8, start: [dx, dy], time: 0.45, ease: "io", g: 0.1 });
        if (q.what === "store" || atomic) L.push({ k: `l${t}${r}`, t: "line", x: edge + face * 4, y: Y(r), x2: dx, y2: dy, head: 8, c: atomic ? "is-c0" : "is-cur", w: 1.8, start: [edge + face * 4, Y(r)], time: 0.4, ease: "io", g: 0.1 });
        if (q.what === "append") { const qx = C.nx + C.np * q.at, qy = C.next - C.nw / 2 + 2; L.push({ k: `l${t}${r}`, t: "line", x: edge + face * 4, y: Y(r) + 4, x2: qx, y2: qy, q: [(edge + qx) / 2 - (face < 0 ? -0.18 * (edge - qx) : 0), Y(r) + 0.62 * (qy - Y(r))], head: 8, c: bad ? "is-bad" : "is-cur", w: 1.8, start: [edge + face * 4, Y(r) + 4], time: 0.45, ease: "io", g: 0.1 }); }
      }));
      // The new distance. It flies from the thread that stores it to its place.
      rows.slice(0, f.i).forEach((row, r) => ["A", "B"].forEach((t) => { const q = row[t], face = t === "A" ? 1 : -1; if (q && (q.what === "store" || (q.what === "swap" && q.ok))) L.push({ k: `v${t}${r}`, t: "cell", x: C.dist[0], y: C.dist[1], w: C.dw, h: C.dh, r: 7, s: String(LEVEL + 1), f: small ? 15 : 18, tone: tone(LEVEL + 1), c: "is-f is-mono", g: r === f.i - 1 ? 0.2 : 0.05, z: 0.6, start: [C.x[t] + face * (C.w / 2 - 20), Y(r)], delay: 0.05, time: 0.5, ease: "io" }); }));
      // The next frontier and its counter.
      put("next-t", C.nx - C.nw / 2 - 10, C.next, "next", { a: "end", c: "is-code is-strong", f: 13.5 });
      range(4, (i) => L.push({ k: `s${i}`, t: "cell", x: C.nx + C.np * i, y: C.next, w: C.nw, h: C.nw * 0.72, r: 7, c: "is-c5", o: 0.7, g: 0, z: 0 }));
      queue.forEach((t, i) => { const r = rows.findIndex((row) => row[t] && row[t].what === "append"); L.push({ k: `q${t}`, t: "cell", x: C.nx + C.np * i, y: C.next, w: C.nw, h: C.nw * 0.72, r: 7, s: String(NODE), f: small ? 15 : 18, ...(queue.length > 1 ? { c: "is-bad is-f is-mono" } : { tone: tone(LEVEL + 1), c: "is-f is-mono" }), g: 0.15, z: 0.6, start: [C.x[t], Y(r)], delay: 0.05, time: 0.55, ease: "io" }); });
      put("size-t", C.count - (small ? 24 : 34), C.next, "size", { a: "end", c: "is-code is-strong", f: 13.5 });
      L.push({ k: "size", t: "cell", x: C.count, y: C.next, w: small ? 38 : 48, h: C.nw * 0.72, r: 7, s: String(queue.length), f: small ? 15 : 18, c: "is-c0 is-f is-mono", g: now && (now.A || {}).what === "append" || now && (now.B || {}).what === "append" ? 0.25 : 0.05, z: 0.4, delay: queue.length ? 0.55 : 0 });
      show([["node 57 in the next frontier", queue.length === 1 ? "once" : queue.length ? "twice" : "not yet"]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.map) return f.i === 0 ? "Here are two copies of the same road network. A crossing lights up while it's in the frontier, and its colour shows how many times it's there."
        : f.i < R ? (group === 1 ? "On the left, only a single thread runs at a time. The next one therefore sees all distances that were stored before." : `On the left, ${group} threads load at the same time before any of them stores. Once a crossing is in the frontier twice, its neighbours come even more often.`)
        : group === 1 ? "With a single thread, both sides are the same. The mistake only happens when several threads run at the same time." : `With load and store, the frontiers have ${comma(two.all[0][R])} entries in total, although there are only ${comma(G.n)} crossings. With compare-and-swap, every crossing is there **exactly once**.`;
      const { i } = f;
      if (!i) return `The threads A and B belong to two nodes with the distance ${LEVEL}. Both of them have found node ${NODE}, which has no distance yet.`;
      const row = rows[i - 1], t = row.A ? "A" : "B", last = i === rows.length, u = order === "B" ? "A" : "B", q = row[t];
      if (order === "same" && view === "store") return [`Both threads load the distance of node ${NODE} at the same moment. They both see that there isn't one yet.`, `Both of them store a ${LEVEL + 1}. This is harmless, since it's the same number.`, "But now both of them append the node. It's in the next frontier **twice**, and two threads will look at its neighbours in the next round."][i - 1];
      if (order === "same") return i === 1 ? `Both threads want to change the distance, but the memory deals with them one after the other. Thread A happens to be first. It finds no distance, writes a ${LEVEL + 1} and gets the answer \`true\`.` : `Thread B already finds the ${LEVEL + 1}. Nothing changes this time, and its answer is \`false\`. This tells the thread **not to append** the node.`;
      if (last) return view === "store" ? `Thread ${u} comes later and already finds the ${LEVEL + 1}, which leaves it with nothing to do. In this order, the node is only in the next frontier **once**.` : `Thread ${u} comes later. It finds the ${LEVEL + 1}, gets the answer \`false\` and doesn't append the node. In any order, the node is only there **once**.`;
      if (q.what === "load") return `Thread ${t} loads the distance and sees that there isn't one yet.`;
      if (q.what === "swap") return `Thread ${t} compares the distance with \`unreached\`. They're equal, which means that the thread may write a ${LEVEL + 1}, and gets the answer \`true\`.`;
      return view === "store" ? `It then stores a ${LEVEL + 1} and appends the node to the next frontier.` : "With this answer, it appends the node to the next frontier.";
    }

    function drawMaps(f, L, put, instant) {
      maps();
      board.clock(f.i < R ? (f.i + 0.5) / R : 1.12, instant ? 0 : f.i && f.i < R ? 0.17 / (player ? player.speeds[player.speedIdx] : 1) : 0.6);
      const n = two.all.map((a) => a[Math.min(R, f.i + 1)]);
      ["load and store", "compare-and-swap"].forEach((s, i) => { put(`m${i}`, M.x[i], 16, s, { c: "is-strong", f: 13.5 }); L.push({ k: `b${i}`, t: "line", x: M.x[i], y: M.base + 1, x2: M.x[i] + M.size, y2: M.base + 1, c: "is-limb", w: 1 }); });
      const names = ["1", "2\u20133", "4\u20137", "8\u201315", "16\u201331", "32 or more"];
      if (small) { put("lg", 8, 340, "how many times in the frontier", { f: 12 }); names.forEach((s, i) => { const x = 12 + [0, 40, 98, 156, 220, 290][i]; L.push({ k: `lc${i}`, t: "dot", x, y: 360, r: 4.5, tone: ramp(i / 5), c: "is-f", g: 0 }); put(`lt${i}`, x + 9, 360, s, { f: 11.5 }); }); }
      else { put("lg", W / 2, 60, "in the frontier", { a: "middle", f: 13 }); names.forEach((s, i) => { L.push({ k: `lc${i}`, t: "dot", x: 392, y: 86 + 24 * i, r: 6, tone: ramp(i / 5), c: "is-f", g: 0 }); put(`lt${i}`, 406, 86 + 24 * i, i ? `${s} times` : "once", { f: 13 }); }); put("lb", W / 2, 354, "entries in each round", { a: "middle", f: 13 }); }
      show([["round", Math.min(f.i, R - 1)], [small ? "left" : "entries with load and store", comma(n[0])], [small ? "right" : "with compare-and-swap", comma(n[1])]]);
      ui.setCaption(say(f));
    }
    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 13, ...m });
      if (f.map) drawMaps(f, L, put, instant); else { if (shown) { shown = null; points.clear(); streets.set({ ends: [] }); } drawTwo(f, L, put); }
      board.draw(L, instant);
    }
    player = film(fig, scenes(), 1000, draw, say);
    turn = tools(ui).toggle("Order", [["A", "A first"], ["same", "At the same time"], ["B", "B first"]], order, (q) => { order = q; change(player, scenes()); });
    room = tools(ui).toggle(small ? "Threads at once" : "Threads that run at the same time", [1, 8, 32, 64].map((q) => [q, String(q)]), group, (q) => { group = q; change(player, scenes()); });
    room.el.hidden = true;
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- two-networks */
  /* The same search in the social network and in the road network. All points of both clouds are there from the beginning, and each has
     the moment when the search finds it. The clock of the board then runs through these moments. */
  register("two-networks", (fig) => {
    const PEOPLE = socialNetwork(12, 40000, 2), ROADS = roadNetwork(128, 128, 1), nets = [PEOPLE, ROADS], TONES = 32;
    const friends = range(PEOPLE.n, (v) => PEOPLE.first[v + 1] - PEOPLE.first[v]), starts = [range(PEOPLE.n).find((v) => friends[v] >= 3 && friends[v] <= 6), 64 * 128 + 64];
    let own = false, player = null, runs = [], shown = null, high = 1;
    const ui = frame(fig, { title: "The same search in two networks" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 356 : 430, board = new Board(ui, W, H), show = facts(ui.stage);
    const A = small ? { size: 200, x: [4, 226], y: 28, base: 336, high: 78, dot: [1.55, 1.7], line: 0.45, bar: 1.5 } : { size: 316, x: [58, 486], y: 26, base: 412, high: 54, dot: [2.3, 2.5], line: 0.6, bar: 2.1 };

    // The people with the most friends are in the middle, and the ones without friends are a ring around all others.
    const place = [[], []].map(() => ({ x: new Float32Array(0), y: new Float32Array(0) }));
    const big = Float32Array.from(friends, (k) => (k ? 0.8 + 0.36 * Math.log2(1 + k) : 0.62));
    {
      const list = range(PEOPLE.n).sort((a, b) => friends[b] - friends[a] || a - b), some = list.filter((v) => friends[v]), none = list.filter((v) => !friends[v]), x = new Float32Array(PEOPLE.n), y = new Float32Array(PEOPLE.n), R = A.size / 2, mx = A.x[0] + R, my = A.y + R, all = sum(some.map((v) => big[v] ** 1.6));
      let area = 0;
      const put = (v, r, i) => { const a = 2.399963 * i; x[v] = (mx + r * Math.cos(a)) / W; y[v] = (my + r * Math.sin(a)) / H; };
      some.forEach((v, i) => { area += big[v] ** 1.6; put(v, 0.9 * R * Math.sqrt(area / all), i); });
      none.forEach((v, i) => put(v, R * Math.sqrt(0.89 + 0.11 * ((i + 0.5) / none.length)), i));
      place[0] = { x, y };
      place[1] = { x: Float32Array.from(ROADS.x, (q) => (A.x[1] + ((q + 0.5) * A.size) / 128) / W), y: Float32Array.from(ROADS.y, (q) => (A.y + ((q + 0.5) * A.size) / 128) / H) };
    }
    const tones = range(TONES, (i) => ramp(i / (TONES - 1))), grey = "color-mix(in srgb, var(--fg) 21%, var(--fig))";
    const tree = new Lines(board, tones.map((c) => [mix(c, small ? 26 : 30), A.line]), { fade: 0.03, light: 0.5 }), bars = new Lines(board, tones.map((c) => [c, A.bar]), { fade: 0.03, light: 0.4 });
    const points = [0, 1].map((i) => new Points(board, [0, 0, W, H], { palette: [grey, ...tones], size: A.dot[i], arc: 0 }));

    /* The moments. In the first rounds, both searches have the same speed, and one can see each round. When the left one is over, the
       other one goes on faster. */
    const slow = () => Math.max(6, runs[0].rounds.length), T = (r) => (r <= slow() ? 0.05 * r : 0.05 * slow() + 0.013 * (r - slow()));
    function run() {
      runs = nets.map((g, i) => search(g, starts[i]));
      runs.forEach((q) => { q.most = Math.max(...q.rounds.map((l) => l.length)); q.last = q.rounds.length - 1; });
      const ends = [], kind = [], from = [], to = [];
      runs.forEach((q, i) => {
        const at = new Float32Array(nets[i].n).fill(99), c = new Float32Array(nets[i].n), { x, y } = place[i], tone = (d) => Math.round(((TONES - 1) * d) / Math.max(q.last, i ? 1 : 5));
        q.rounds.forEach((list, r) => list.forEach((v, j) => { at[v] = r ? T(r - 1) + (T(r) - T(r - 1)) * (0.12 + 0.8 * (j / list.length)) : -0.001; c[v] = 1 + tone(r); }));
        const size = i ? null : big, was = { c: c.map(() => 0), size: size ? size.map((s) => Math.max(0.62, 0.62 * s)) : c.map(() => 0.72) };
        points[i].set({ x, y, c, size, at, was }, { instant: true });
        if (!i) for (let v = 0; v < nets[0].n; v++) { const u = q.from[v]; if (u < 0) continue; ends.push(x[u] * W, y[u] * H, x[v] * W, y[v] * H); kind.push(tone(q.dist[v])); from.push(T(q.dist[v] - 1)); to.push(at[v]); }
      });
      tree.set({ ends, kind, from, to });
      columns(1);
      shown = runs;
    }
    // The columns with the sizes of the frontiers. `high` is the largest value of the right scale, compared with the one on the left.
    const wide = () => Math.max(runs[1].last, runs[0].last) + 1, X = (i, r) => A.x[i] + (A.size * (r + 0.5)) / wide(), Y = (i, n) => A.base - (A.high * n) / (i ? high : runs[0].most);
    function columns(u) {
      const goal = own ? runs[1].most : runs[0].most, begin = high;
      const set = (now) => {
        high = now;
        const ends = [], kind = [], from = [];
        runs.forEach((q, i) => q.rounds.forEach((l, r) => { ends.push(X(i, r), A.base, X(i, r), Math.min(A.base - 0.7, Y(i, l.length))); kind.push(Math.round(((TONES - 1) * r) / Math.max(q.last, i ? 1 : 5))); from.push(r ? T(r) - 0.004 : -0.001); }));
        bars.set({ ends, kind, from, to: from });
      };
      if (u === 1) set(goal); else tween(bars, 0.6, (t) => set(1 / ((1 - t) / begin + t / goal)));
    }

    function scenes() {
      run();
      const K = slow(), R = runs[1].last, list = range(K + 1, (r) => ({ r, hold: r === 0 ? 2.8 : r === runs[0].rounds.findIndex((l) => l.length === runs[0].most) ? 2 : 1.1, time: 1 }));
      for (let r = K + 4; r < R; r += 4) list.push({ r, hold: 0.24, time: 0.24 });
      if (R > K) list.push({ r: R, hold: 0.6, time: 0.24 });
      list.push({ r: Math.max(R, K) + 1, end: true, hold: 4.5, time: 0.5 });
      return list;
    }

    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 13, ...m }), { r } = f, K = slow();
      board.clock(T(r) + (f.end ? 0.15 : 0), instant ? 0 : f.time / (player ? player.speeds[player.speedIdx] : 1));
      ["a social network", "a road network"].forEach((s, i) => { put(`t${i}`, A.x[i], small ? 12 : 11, s, { c: "is-strong", f: 13.5 }); L.push({ k: `b${i}`, t: "line", x: A.x[i], y: A.base + 1, x2: A.x[i] + A.size, y2: A.base + 1, c: "is-limb", w: 1 }); });
      put("h", small ? A.x[0] : W / 2 - 1, small ? 246 : A.base - A.high + 4, small ? "nodes in the frontier of each round" : "nodes in the", { a: small ? "start" : "middle", f: small ? 12 : 13 });
      if (!small) { put("h2", W / 2 - 1, A.base - A.high + 19, "frontier of", { a: "middle", f: 13 }); put("h3", W / 2 - 1, A.base - A.high + 34, "each round", { a: "middle", f: 13 }); }
      [0, 50, 100, 150, 200, 250].filter((q) => q < wide() - 8).forEach((q) => [0, 1].forEach((i) => put(`x${i}${q}`, X(i, q), A.base + 12, String(q), { a: "middle", c: "is-tick", f: small ? 11.5 : 13 })));
      runs.forEach((q, i) => { const peak = q.rounds.findIndex((l) => l.length === q.most); if (r >= peak && q.most > 1) put(`most${i}`, X(i, peak) + (i ? 0 : 8), i ? A.base - 9 - (A.high * q.most) / (own ? q.most : runs[0].most) : Y(0, q.most) + 5, comma(q.most), { a: i ? "middle" : "start", c: "is-num", f: small ? 12 : 13 }); });
      L.push(...nine("p", A.x[0], A.y, A.size, A.size, "a start in the social network"), ...nine("q", A.x[1], A.y, A.size, A.size, "a start in the road network"));
      board.draw(L, instant);
      const n = runs.map((q) => (r < q.rounds.length ? q.rounds[r].length : 0));
      show([["round", r], [small ? "people" : "people in the frontier", comma(n[0])], [small ? "crossings" : "crossings in the frontier", comma(n[1])]]);
      ui.setCaption(words(f));
    }
    function words({ r, end }) {
      const [a, b] = runs, peak = a.rounds.findIndex((l) => l.length === a.most), share = (q, g) => percent(q.most / g.n);
      if (r === 0) return `The left side shows ${comma(PEOPLE.n)} people, with the most popular ones in the middle, and the right side ${comma(ROADS.n)} crossings. Both searches begin at a single point.`;
      if (end) return `The last crossing on the right has the distance ${b.last}. No frontier contained more than ${plural(b.most, "crossing")}, which is about **${share(b, ROADS)}** of this network.`;
      if (a.last === 0) return "This person has no friends, which ends the search on the left at once. On the right, the frontier is a ring that grows by one road in every round.";
      if (r < peak) return "Both searches do one round at a time. On the left, the lines go from a person to the friends that this person has found.";
      if (r === peak) return `In round ${r}, the frontier on the left contains **${share(a, PEOPLE)}** of all people. On the right, it only has ${plural(b.rounds[r] ? b.rounds[r].length : 0, "crossing")}.`;
      if (r <= slow()) return "After this, there's hardly anybody left to find on the left. On the right, the search has only just begun.";
      return `The search on the left was over after ${plural(a.last, "round")}. On the right, a thin ring moves on, one road at a time. (We show these rounds faster.)`;
    }
    player = film(fig, scenes(), 1000, draw, words);
    tools(ui).toggle(small ? "Scale on the right" : "Columns on the right", [["same", small ? "the same" : "the same scale"], ["own", small ? "its own" : "their own scale"]], "same", (q) => { own = q === "own"; columns(0); player.touched = true; draw(player.frames[player.i], false); });
    board.pick((k, e) => { const i = k[0] === "q" ? 1 : 0, [px, py] = board.at(e), g = place[i]; starts[i] = nearest(Array.from(g.x, (v) => v * W), Array.from(g.y, (v) => v * H), px, py); change(player, scenes()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------------- edge-owner */
  /* The edges of a frontier get numbers with a scan, and there's a thread for each of them. A thread searches its number in the scan
     to find the node, and the rest is the place in the list of this node. */
  register("edge-owner", (fig) => {
    const NODES = [17, 42, 8, 35], TONE = [0, 0.36, 0.68, 1].map((v) => ramp(v)), MOST = 8, ALL = 24;
    let count = [3, 1, 4, 2], chosen = 6, player = null, last = null;
    const ui = frame(fig, { title: "A thread for every edge" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 382 : 384, board = new Board(ui, W, H), show = facts(ui.stage);
    const D = small ? { x: 6, p: 96, node: 30, nh: 28, sq: 34, sp: 7.6, sw: 6.5, sh: 21, by: 40, b: [47, 79], bw: 28, bh: 27, y: 80, scan: 150, sh2: 28, place: 127, t: [308, 344], tw: 30, tp: 34.5, f: 13 } : { x: 104, p: 170, node: 48, nh: 34, sq: 57, sp: 14, sw: 12.2, sh: 24, by: 24, b: [73, 109], bw: 32, bh: 26, y: 66, scan: 146, sh2: 32, place: 121, t: [330], tw: 28, tp: 33, f: 15 };
    const X = (i) => D.x + D.p * i + D.node / 2, SX = (i, j) => D.x + D.p * i + D.sq + D.sp * (j + 0.5), total = () => sum(count);
    // The threads stand in one row, or in two rows of 12 on a narrow screen.
    const row = small ? 12 : ALL, TX = (e) => { const n = total(), here = Math.min(row, n); return W / 2 + (small ? D.tp : Math.min(D.tp, 780 / n)) * ((e < row ? e : row - n + e) - (here - 1) / 2); }, TY = (e) => D.t[Math.floor(e / row)];

    const scenes = () => {
      const n = total();
      chosen = clamp(chosen, 0, Math.max(0, n - 1));
      const { looks } = ownerOf(scan(count), chosen, 0, count.length);
      return [{ stage: "nodes", hold: 2.6 }, { stage: "counts", hold: 2.2 }, { stage: "scan", hold: 3 }, { stage: "threads", hold: 2.4 }, ...(n ? [...looks.map((_, i) => ({ stage: "look", k: i + 1, hold: 2.6 })), { stage: "found", hold: 3.2 }, { stage: "all", hold: 4.5 }] : [])];
    };

    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 13, ...m }), first = scan(count), n = total(), at = ["nodes", "counts", "scan", "threads", "look", "found", "all"].indexOf(f.stage);
      const { looks, at: owner } = ownerOf(first, chosen, 0, count.length), seen = f.stage === "look" ? f.k : at > 4 ? looks.length : 0, now = f.stage === "look" ? looks[f.k - 1] : null, found = at >= 5, probe = new Map(looks.slice(0, seen).map((q, i) => [q.middle, i]));
      last = f;
      put("l1", small ? 6 : D.x - 14, small ? 12 : D.y, small ? "the frontier and its edges" : "frontier", { a: small ? "start" : "end", c: "is-strong", f: 13 });
      if (at >= 1) put("l2", small ? 6 : D.x - 14, small ? D.scan + 28 : D.scan, at === 1 ? (small ? "the number of edges" : "edges") : "scan", { a: small ? "start" : "end", c: "is-strong", f: 13 });
      if (at >= 3 && n && !small) put("l3", D.x - 14, D.t[0], "threads", { a: "end", c: "is-strong", f: 13 });
      // The part of the scan where the answer still can be.
      if (now) { const a = now.left ? now.middle : now.low, b = now.left ? now.high - 1 : now.middle - 1; L.push({ k: "part", t: "area", x: X(a) - D.node / 2 - 6, y: D.scan - D.sh2 / 2 - 6, w: X(b) - X(a) + D.node + 12, h: D.sh2 + 12, r: 9, c: "is-cur is-soft", o: 0.6, g: 0 }); }
      NODES.forEach((v, i) => {
        const mine = found && i === owner;
        L.push({ k: `n${i}`, t: "cell", x: X(i), y: D.y, w: D.node, h: D.nh, r: 8, s: String(v), f: D.f, tone: TONE[i], c: "is-f is-mono", g: mine ? 0.25 : 0.06, z: 0.5 });
        ["\u2212", "+"].forEach((s, j) => { const can = j ? count[i] < MOST && n < ALL : count[i] > 0; L.push({ k: `b${i}${j}`, t: "cell", x: D.x + D.p * i + D.b[j], y: D.by, w: D.bw, h: D.bh, r: 8, s, f: 16, c: can ? "is-pick" : "is-ghost", g: 0, z: 0.2, say: `${j ? "one more edge" : "one edge less"} for node ${v}` }); });
        for (let j = 0; j < count[i]; j++) { const e = first[i] + j, hit = found && e === chosen; L.push({ k: `e${i}-${j}`, t: "cell", x: SX(i, j), y: D.y, w: D.sw, h: D.sh, r: small ? 2 : 3, tone: TONE[i], c: "is-f", o: hit || f.stage !== "found" ? 1 : 0.4, g: hit ? 0.3 : 0, z: hit ? 0.8 : 0.2, start: [SX(i, j), D.y - 26] }); }
        // The number of edges falls down, and then the scan replaces it by the sum of all numbers before it.
        put(`p${i}`, X(i), D.place, at >= 2 ? String(i) : "", { a: "middle", c: "is-tick", f: small ? 11.5 : 13 });
        L.push({ k: `s${i}s`, t: "cell", x: X(i), y: D.scan, w: D.node, h: D.sh2, r: 8, c: "is-slot", g: 0, z: 0 });
        if (at >= 1) {
          const k = probe.get(i), hit = found && i === owner;
          L.push({ k: `c${i}`, t: "cell", x: X(i), y: D.scan, w: D.node, h: D.sh2, r: 8, s: String(at === 1 ? count[i] : first[i]), f: D.f, ...(hit ? { tone: TONE[i], c: "is-f is-mono" } : { c: `is-mono${k != null ? " is-cur" : ""}` }), g: hit || (k != null && k === seen - 1 && now) ? 0.25 : 0, z: hit ? 0.6 : 0.3, start: [X(i), D.y + 10], time: at === 1 ? 0.5 : undefined, delay: at === 1 ? 0.08 * i : f.stage === "scan" ? 0.35 * i : 0 });
        }
        // The running sum: from the value of a place and its number of edges to the next place.
        if (at === 2) { const x = X(i) + D.node / 2 + 4, x2 = X(i + 1) - D.node / 2 - 5; L.push({ k: `a${i}`, t: "line", x, y: D.scan, x2, y2: D.scan, head: 7, c: "is-cur", w: 1.6, start: [x, D.scan], time: 0.3, delay: 0.35 * i + 0.1, g: 0.1 }); put(`at${i}`, (x + x2) / 2, D.scan - 11, `+${count[i]}`, { a: "middle", c: "is-num", f: small ? 11.5 : 13, delay: 0.35 * i + 0.1 }); }
      });
      if (at >= 2) { L.push({ k: "sum", t: "cell", x: Math.min(X(4), W - D.node / 2 - 4), y: D.scan, w: D.node, h: D.sh2, r: 8, s: String(n), f: D.f, c: "is-c0 is-mono", g: 0.1, z: 0.3, delay: f.stage === "scan" ? 1.4 : 0 }); put("sum-t", Math.min(X(4), W - D.node / 2 - 4), D.place, "sum", { a: "middle", c: "is-tick", f: small ? 11.5 : 13, delay: f.stage === "scan" ? 1.4 : 0 }); }
      // The search of the chosen thread.
      if (at < 3) range(n, (e) => L.push({ k: `z${e}`, t: "cell", x: TX(e), y: TY(e), w: D.tw - (small ? 1 : 0), h: D.tw - 2, r: 6, c: "is-slot", g: 0, z: 0 }));
      if (at >= 3 && n) {
        const tx = TX(chosen), ty = TY(chosen) - D.tw / 2 - 3, low = D.scan + D.sh2 / 2 + 4, home = first.findLastIndex((q, i) => i < 4 && q <= chosen);
        looks.slice(0, seen).forEach((q, i) => {
          const x = X(q.middle), px = i ? X(looks[i - 1].middle) : tx, py = i ? low : ty, fresh = now && i === seen - 1;
          L.push({ k: `h${chosen}-${i}`, t: "line", x: px, y: py, x2: x, y2: low + 2, q: i ? [(px + x) / 2, low + 16 + 0.2 * Math.abs(x - px)] : [px + 0.1 * (x - px), low + 46], head: 8, c: "is-cur", w: 1.9, o: found ? 0.55 : 1, g: 0.1, ...(fresh ? { start: [px, py], time: 0.55, ease: "io" } : {}) });
        });
        // From a thread to its edge.
        const way = (e, k, more) => { const i = home === -1 ? 0 : first.findLastIndex((q, j) => j < 4 && q <= e), x = SX(i, e - first[i]), px = TX(e), py = TY(e) - D.tw / 2 - 3, y = D.y + D.sh / 2 + 3; L.push({ k, t: "line", x: px, y: py, x2: x, y2: y, q: [x + 0.12 * (px - x), D.scan + 46], head: 7, tone: TONE[i], ...more }); };
        if (f.stage === "all") range(n, (e) => { if (e !== chosen) way(e, `w${e}`, { c: "is-c7", w: 1.2, o: 0.6, g: 0, start: [TX(e), TY(e) - D.tw / 2 - 3], time: 0.6, ease: "io" }); });
        if (found) way(chosen, `w${chosen}`, { c: "is-c7", w: 2.8, g: 0.15, ...(f.stage === "found" ? { start: [tx, ty], time: 0.6, ease: "io" } : {}) });
        range(n, (e) => { const me = e === chosen, i = first.findLastIndex((q, j) => j < 4 && q <= e), known = f.stage === "all" || (found && me); L.push({ k: `t${e}`, t: "cell", x: TX(e), y: TY(e), w: D.tw - (small ? 1 : 0), h: D.tw - 2, r: 6, s: String(e), f: small ? 12 : 13, ...(known ? { tone: TONE[i], c: "is-f is-mono is-pick" } : { c: `is-mono is-pick${me && at > 3 ? " is-cur" : ""}` }), g: me && at > 3 ? 0.25 : 0, z: 0.4, start: [TX(e), TY(e) + 18], delay: f.stage === "threads" ? 0.03 * e : 0, say: `thread ${e}` }); });
        if (found) put("minus", clamp(tx, 40, W - 40), D.t[Math.floor((n - 1) / row)] + D.tw / 2 + 13, nb(`${chosen} \u2212 ${first[owner]} = ${chosen - first[owner]}`), { a: "middle", c: "is-num", f: 13 });
      }
      board.draw(L, instant);
      show([["edges in the frontier", n], ["threads", at >= 3 ? n : 0], ["steps of a search", found ? looks.length : seen]]);
      ui.setCaption(words(f));
    }
    function words(f) {
      const first = scan(count), n = total(), { looks, at: owner } = ownerOf(first, chosen, 0, count.length), now = f.stage === "look" ? looks[f.k - 1] : null;
      const empty = count.map((c, i) => (c ? null : i)).filter((i) => i != null), v = NODES[owner];
      if (f.stage === "nodes") return "This frontier has four nodes. The small squares are their edges, and the number of edges differs from node to node.";
      if (f.stage === "counts") return "We start by writing down how many edges every node has.";
      if (f.stage === "scan") return `The exclusive scan adds up all the numbers before a place. If we count through all lists, this tells us the number of the first edge of every node. The sum is ${n}.`;
      if (f.stage === "threads") return n > 1 ? `There are ${n} edges in total, and we start ${n} threads. Every one of them needs to find out which edge is its own.` : n ? "There's only one edge, and we start a single thread. It needs to find out to which node this edge belongs." : "The frontier has no edges, which means that there's nothing to do.";
      if (now) { const x = first[now.middle], a = now.left ? now.middle : now.low, b = now.left ? now.high : now.middle, one = b - a === 1; return now.left ? `Thread ${chosen} looks at place ${now.middle} of the scan. The ${x} there isn't larger than ${chosen}${one ? ", and there's no place behind it. This is the answer." : ", which means that the answer is at this place or further right."}` : `Place ${now.middle} has the value ${x}, which is larger than ${chosen}. The answer must be further left${one ? `, and only place ${a} remains` : ""}.`; }
      const same = owner > 0 && first[owner - 1] === first[owner], tail = same ? ` Place ${owner - 1} has the same value, but node ${NODES[owner - 1]} has no edges.` : "";
      if (f.stage === "found") return `The edge belongs to **node ${v}**. Its list begins with edge ${first[owner]}, and ${nb(`${chosen} \u2212 ${first[owner]} = ${chosen - first[owner]}`)}. Thread ${chosen} therefore takes the edge with the number ${chosen - first[owner]} in this list, if we count from 0.`;
      if (same) return `Thread ${chosen} belongs to node ${v}.${tail} The search never ends there, since it looks for the last place that fits.`;
      return `All threads search at the same time, and every one of them gets **exactly one edge**. ${empty.length ? `Node ${NODES[empty[0]]} has no edges and therefore no thread.` : "A long list is no longer a problem."}`;
    }
    player = film(fig, scenes(), 1000, draw, words);
    board.pick((k) => {
      const b = /^b(\d)(\d)$/.exec(k), t = /^t(\d+)$/.exec(k);
      if (b) { count = count.map((c, i) => (i === +b[1] ? c + (+b[2] ? 1 : -1) : c)); swap(player, scenes()); }
      if (t) { chosen = +t[1]; const F = scenes(); change(player, F, F.findIndex((q) => q.stage === "look")); }
    });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- two-directions */
  /* Push and pull in the rounds of one search. The first view has 60 people in rings around the start, and all edges that a round looks
     at. The second one has the numbers of the large network from the table in the text. */
  register("two-directions", (fig) => {
    const N = 60, NAMES = { push: "push", pull: "pull" };
    // Everybody knows somebody who came before, and people with a small number get most of the other edges.
    const g = (() => {
      const rand = rng(281), seen = new Set(), links = [], weight = range(N, (i) => 1 / (i + 2) ** 0.7), all = sum(weight);
      const pick = () => { let u = rand() * all; for (let i = 0; i < N; i++) { u -= weight[i]; if (u <= 0) return i; } return N - 1; };
      const add = (a, b) => { const p = Math.min(a, b), q = Math.max(a, b); if (p !== q && !seen.has(p * N + q)) { seen.add(p * N + q); links.push([p, q, 1]); } };
      for (let i = 1; i < N; i++) add(i, Math.min(i - 1, Math.floor(i * rand() ** 1.6)));
      while (links.length < 100) add(pick(), pick());
      return { links, ...compress(N, links) };
    })();
    const BIG = { all: 31401974, size: [1, 137, 133201, 494855, 17643, 71], push: [137, 358848, 26245417, 4778111, 19000, 71], pull: [31043126, 10180974, 567602, 18148, 461, 390] };
    let view = "small", start = 47, mode = "best", player = null, S = null, ways = { small: [], big: [] };
    const ui = frame(fig, { title: "Push and pull in a social network", tabs: [["small", "60 people"], ["big", small0() ? "A million" : "A million people"]], tab: view, onTab: (v) => { view = v; all.set(mode = "best"); choose("best"); change(player, scenes()); } });
    function small0() { return narrow(fig); }
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 452 : 424, board = new Board(ui, W, H), show = facts(ui.stage), C = small ? { x: 215, y: 172, r: 164 } : { x: 214, y: 210, r: 200 };

    // One round: what push looks at, and what pull looks at.
    function rounds() {
      const { dist, rounds: lists } = search(g, start), out = lists.map((list, l) => {
        const push = [], pull = [];
        for (const v of list) for (let e = g.first[v]; e < g.first[v + 1]; e++) push.push({ v, w: g.target[e], ok: dist[g.target[e]] > l, turn: 0 });
        for (let v = 0; v < N; v++) if (dist[v] > l) for (let e = g.first[v]; e < g.first[v + 1]; e++) { const ok = dist[g.target[e]] === l; pull.push({ v, w: g.target[e], ok, turn: e - g.first[v] }); if (ok) break; }
        return { size: list.length, left: dist.filter((d) => d > l).length, push, pull };
      });
      return { dist, lists, out, at: rings(dist, lists) };
    }
    /* The places: a ring for each distance. The order in a ring begins with the directions of the neighbours, and then pairs change
       their places as long as this makes the edges shorter. */
    function rings(dist, lists) {
      const at = Array(N), rand = rng(5), far = lists.length - 1, put = (v, d, a) => { const r = (C.r * (d + (d ? 0.25 : 0))) / (far + 0.25); at[v] = [C.x + r * Math.cos(a), C.y + r * Math.sin(a)]; }, near = (v) => range(g.first[v + 1] - g.first[v], (i) => g.target[g.first[v] + i]);
      const slots = [];
      lists.forEach((list, d) => {
        const mean = (v) => { let x = 0, y = 0; for (const w of near(v)) if (dist[w] < d) { x += at[w][0] - C.x; y += at[w][1] - C.y; } return Math.atan2(y, x + 1e-6); }, sorted = [...list].sort((a, b) => mean(a) - mean(b));
        slots.push(sorted);
        sorted.forEach((v, i) => put(v, d, (2 * Math.PI * (i + 0.35 * d)) / list.length - Math.PI));
      });
      const long = (v) => sum(near(v).map((w) => Math.hypot(at[v][0] - at[w][0], at[v][1] - at[w][1])));
      for (let t = 0; t < 6000; t++) { const list = slots[Math.floor(rand() * slots.length)]; if (list.length < 2) continue; const a = list[Math.floor(rand() * list.length)], b = list[Math.floor(rand() * list.length)], before = long(a) + long(b); [at[a], at[b]] = [at[b], at[a]]; if (long(a) + long(b) >= before) [at[a], at[b]] = [at[b], at[a]]; }
      return at;
    }
    const table = () => (view === "small" ? S.out.map((r) => [r.push.length, r.pull.length]) : BIG.push.map((p, i) => [p, BIG.pull[i]]));
    const best = ([p, q]) => (p <= q ? "push" : "pull"), cost = ([p, q], way) => (way === "push" ? p : q);
    function choose(q) { if (view === "small" && !S) S = rounds(); ways[view] = table().map((t) => (q === "best" ? best(t) : q)); }
    const scenes = () => { const n = table().length; return [{ r: -1, hold: 3 }, ...range(n, (r) => ({ r, hold: view === "small" ? 3 : 2.2 })), { r: n, hold: 5 }]; };

    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 13, ...m }), T = table(), way = ways[view], n = T.length, end = f.r === n;
      if (view === "small") people(f, L, put, instant); else columns(f, L, put);
      const done = T.slice(0, Math.min(n, f.r + 1)), now = sum(done.map((t, i) => cost(t, way[i]))), least = sum(T.map((t) => Math.min(...t)));
      show([[small ? "edges so far" : "edges that the search has looked at", comma(now)], [small ? "smallest sum" : "smallest possible sum", comma(least)]]);
      board.draw(L, instant);
      ui.setCaption(say(f));
    }
    // The table with both numbers for each round. A click chooses the direction, and a round that has passed shows if it was the good one.
    function numbers(f, L, put) {
      const T = table(), way = ways.small, n = T.length, wide = small ? Math.min(62, 372 / n) : 78, X = (r, j) => (small ? 54 + wide * (r + 0.5) : 676 + 102 * j), Y = (r, j) => (small ? 384 + 34 * j : 66 + Math.min(44, 330 / n) * r), last = f.r >= n;
      if (small) { put("h0", 6, 358, "round", { f: 12 }); ["push", "pull"].forEach((s, j) => put(`h${j + 1}`, 6, Y(0, j), s, { c: "is-strong", f: 13 })); }
      else { put("h0", 474, 30, "round", { a: "middle", f: 13 }); put("h3", 562, 30, "in the frontier", { a: "middle", f: 13 }); ["edges with push", "with pull"].forEach((s, j) => put(`h${j + 1}`, X(0, j), 30, s, { a: "middle", c: "is-strong", f: 13 })); }
      T.forEach((t, r) => {
        const here = r === f.r, past = r < f.r;
        if (here) L.push({ k: "row", t: "area", ...(small ? { x: X(r, 0) - wide / 2 + 0.5, y: 346, w: wide - 1, h: 92 } : { x: 444, y: Y(r, 0) - 20, w: 382, h: 40 }), r: 9, c: "is-cur is-soft", o: 0.75, g: 0 });
        put(`r${r}`, small ? X(r, 0) : 474, small ? 358 : Y(r, 0), String(r), { a: "middle", c: here ? "is-num" : "is-tick", f: small ? 12 : 13 });
        if (!small) put(`s${r}`, 562, Y(r, 0), String(S.out[r].size), { a: "middle", c: "is-num", f: 13, o: here || past ? 1 : 0.55 });
        ["push", "pull"].forEach((q, j) => { const on = way[r] === q, good = t[j] <= t[1 - j]; L.push({ k: `c${r}${j}`, t: "cell", x: X(r, j), y: Y(r, j), w: small ? wide - 6 : 78, h: small ? 28 : 31, r: 7, s: String(t[j]), f: small ? 13 : 14.5, c: `is-mono is-pick ${on ? (here || past ? (good ? "is-ok is-f" : "is-bad is-f") : "is-cur") : "is-ghost"}`, g: on && here ? 0.2 : 0, z: on ? 0.4 : 0.1, say: `round ${r}, ${q}, ${t[j]} edges${on ? ", chosen" : ""}` }); });
      });
      return last;
    }
    function people(f, L, put, instant) {
      const { out, dist, at, lists } = S, r = out[f.r], way = ways.small[f.r], far = lists.length - 1, tone = (d) => ramp(d / Math.max(5, far)), known = (v) => dist[v] <= f.r + (r ? 1 : 0) || f.r >= out.length || dist[v] === 0;
      for (let d = 1; d <= far; d++) { const q = (C.r * (d + 0.25)) / (far + 0.25); L.push({ k: `o${d}`, t: "path", d: `M${(C.x - q).toFixed(1)} ${C.y}a${q.toFixed(1)} ${q.toFixed(1)} 0 1 0 ${(2 * q).toFixed(1)} 0a${q.toFixed(1)} ${q.toFixed(1)} 0 1 0 ${(-2 * q).toFixed(1)} 0`, c: "is-limb", w: 1, o: 0.35 }); }
      g.links.forEach(([a, b], i) => L.push({ k: `e${i}`, t: "line", x: at[a][0], y: at[a][1], x2: at[b][0], y2: at[b][1], c: "is-thin", o: 0.75 }));
      const size = (v) => (small ? 4.6 : 5.6) + (small ? 0.75 : 0.9) * Math.sqrt(g.first[v + 1] - g.first[v]);
      if (r) [...r[way]].sort((p, q) => p.ok - q.ok).forEach(({ v, w, ok, turn }) => {
        const [x, y] = at[v], [x2, y2] = at[w], d = Math.hypot(x2 - x, y2 - y), a = size(v) / d, b = 1 - size(w) / d;
        L.push({ k: `q${f.r}${way}-${v}-${w}`, t: "line", x: x + a * (x2 - x), y: y + a * (y2 - y), x2: x + b * (x2 - x), y2: y + b * (y2 - y), c: ok ? "is-ok" : "is-bad", w: ok ? 2.4 : 1.6, o: ok ? 1 : 0.85, g: ok ? 0.12 : 0, start: [x + a * (x2 - x), y + a * (y2 - y)], time: 0.5, ease: "io", delay: Math.min(1, 0.16 * turn) });
      });
      range(N, (v) => { const [x, y] = at[v], fresh = r && dist[v] === f.r + 1, front = dist[v] === f.r || (f.r < 0 && !dist[v]), asks = r && way === "pull" && dist[v] > f.r; L.push({ k: `n${v}`, t: "dot", x, y, r: size(v), ...(known(v) ? { tone: tone(dist[v]), c: "is-f is-pick" } : { c: "is-pick" }), g: front ? 0.3 : fresh ? 0.12 : 0, z: front ? 0.8 : asks ? 0.6 : 0.3, delay: fresh && !instant ? 0.6 : 0, say: `person ${v}, ${known(v) ? `distance ${dist[v]}` : "no distance"}, ${plural(g.first[v + 1] - g.first[v], "friend")}` }); });
      numbers(f, L, put);
    }
    const say = (f) => (view === "small" ? words : wordsBig)(f, table(), ways[view]);
    function words(f, T, way) {
      if (f.r < 0) return "The search begins in the middle, and people with the same distance form a ring. The table shows at how many edges push and pull would look in every round.";
      if (f.r === T.length) { const now = sum(T.map((t, i) => cost(t, way[i]))), least = sum(T.map((t) => Math.min(...t))); return now === least ? `With the better direction in every round, the search only looks at **${now} edges**. It would be ${sum(T.map((t) => t[0]))} with push alone, and ${sum(T.map((t) => t[1]))} with pull alone.` : `With these directions, the search looks at **${now} edges**. The smallest possible sum for this start is ${least}.`; }
      const r = S.out[f.r], list = r[way[f.r]], good = list.filter((q) => q.ok).length;
      if (way[f.r] === "push") return !good ? "By now, everybody has a distance. With push, the frontier still looks at all of its edges, although none of them is of any use (red)." : r.size === 1 ? "With push, the person in the middle looks at all friends. None of them has a distance yet (green)." : "With push, the people in the frontier look at all of their friends. The green lines lead to somebody without a distance, while the red ones are useless.";
      return r.left ? "With pull, the people without a distance look for a friend in the frontier. They stop as soon as they've found one (green)." : "Everybody has a distance by now, which leaves nothing to do for pull.";
    }

    /* The large network. The rule of the text looks only at the column for push: it changes to pull when the frontier has more than
       1/14 of the edges of all nodes that weren't in a frontier yet. */
    const rest = BIG.push.map((_, i) => (BIG.all - sum(BIG.push.slice(0, i + 1))) / 14), first = BIG.push.findIndex((p, i) => p > rest[i]);
    const A = small ? { x: 46, p: 63, w: 25, top: 30, base: 404 } : { x: 100, p: 124, w: 48, top: 42, base: 376 };
    function columns(f, L, put) {
      const Y = (v) => A.base - ((A.base - A.top) * Math.log10(Math.max(1, v))) / 8, X = (r, j) => A.x + A.p * (r + 0.5) + (j ? 0.5 : -0.5) * (A.w + (small ? 2 : 5)), way = ways.big;
      [1, 100, 1e4, 1e6, 1e8].forEach((v, i) => { L.push({ k: `g${i}`, t: "line", x: A.x - 6, y: Y(v), x2: W - (small ? 4 : 16), y2: Y(v), c: "is-limb", w: 1, o: i ? 0.4 : 1 }); put(`gt${i}`, A.x - 10, Y(v), ["1", "100", "10,000", small ? "1 M" : "1 million", small ? "100 M" : "100 million"][i], { a: "end", c: "is-tick", f: small ? 11.5 : 13 }); });
      BIG.push.forEach((_, r) => {
        const here = r === f.r, seen = f.r >= r;
        put(`r${r}`, A.x + A.p * (r + 0.5), A.base + 15, small ? String(r) : `round ${r}`, { a: "middle", c: here ? "is-num" : "is-tick", f: small ? 12 : 13 });
        [BIG.push[r], BIG.pull[r]].forEach((v, j) => {
          const q = j ? "pull" : "push", on = way[r] === q, y = Y(v), good = v <= [BIG.push[r], BIG.pull[r]][1 - j];
          L.push({ k: `b${r}${j}`, t: "cell", x: X(r, j), y: (y + A.base) / 2, w: A.w, h: Math.max(2, A.base - y), r: 5, c: `is-f is-pick ${on ? (seen ? (good ? "is-ok" : "is-bad") : "is-cur") : "is-c7"}`, o: on ? 1 : 0.34, g: on && here ? 0.25 : on ? 0.05 : 0, z: on ? 0.4 : 0.1, start: [X(r, j), A.base, A.w, 2], say: `round ${r}, ${q}, ${comma(v)} edges${on ? ", chosen" : ""}` });
          put(`q${r}${j}`, X(r, j), A.base - (small ? 10 : 12), small ? (j ? "\u2193" : "\u2191") : q, { a: "middle", c: "is-strong", f: small ? 12 : 13, o: A.base - y > 24 ? 1 : 0.001 });
          if (small) return;
          const more = { a: "middle", c: on ? "is-num" : "is-tick", f: small ? 11.5 : 13 };      // a large number has two lines, so it isn't wider than its column
          if (v < 1e6) put(`v${r}${j}`, X(r, j), y - 10, comma(v), more); else { put(`v${r}${j}`, X(r, j), y - (small ? 23 : 24), fixed(v / 1e6, 1), more); put(`u${r}${j}`, X(r, j), y - 10, "million", more); }
        });
        // The rule: a mark in each round, up to the present one.
        if (seen || f.r < 0) { const y = Y(rest[r]); L.push({ k: `m${r}`, t: "line", x: X(r, 0) - A.w / 2 - (small ? 3 : 8), y, x2: X(r, 0) + A.w / 2 + (small ? 1 : 2), y2: y, c: "is-c0 is-dash", w: 2, g: 0 }); }
      });
      if (f.r >= first) { const x = A.x + A.p * first; L.push({ k: "turn", t: "line", x, y: A.top - (small ? 6 : 16), x2: x, y2: A.base + 4, c: "is-c0", w: 1.4, o: 0.8, g: 0.05, start: [x, A.top - 6], time: 0.5 }); put("turn-t", x + 6, A.top - (small ? 14 : 24), small ? "pull from here on" : "from here on, the rule says pull", { c: "is-strong", f: 13 }); }
      if (small) put("arrows", 6, 440, "\u2191 push, \u2193 pull", { f: 12 });
    }
    function wordsBig(f, T, way) {
      if (f.r < 0) return "These are the numbers of the text for a million people, in powers of ten. The orange marks show the rule: they're at 1/14 of the edges of all people who weren't in a frontier yet.";
      if (f.r === T.length) { const now = sum(T.map((t, i) => cost(t, way[i]))), least = sum(T.map((t) => Math.min(...t))); return now === least ? `With the smaller number in every round, the search looks at **${comma(now)} edges** rather than 31 million. The rule takes ${comma(BIG.pull[5] - BIG.push[5])} more, since it stays with pull in the last round.` : `With these directions, the search looks at **${comma(now)} edges**. The smallest possible sum is ${comma(least)}.`; }
      return f.r < first ? "The column for push is still below its orange mark, and the rule stays with push." : f.r === first ? "With push, the search would now look at 26 million edges, which is far above the mark. The rule therefore changes to **pull**." : "The rule stays with pull until the end. The last two rounds are so short that the direction hardly matters there.";
    }
    choose("best");
    player = film(fig, scenes(), 1000, draw, say);
    const all = tools(ui).toggle("All rounds", [["push", "push"], ["pull", "pull"], ["best", "the smaller one"]], mode, (q) => { mode = q; choose(q); change(player, scenes()); });
    board.pick((k) => {
      const c = /^[cb](\d)(\d)$/.exec(k), v = /^n(\d+)$/.exec(k);
      if (c) { ways[view][+c[1]] = +c[2] ? "pull" : "push"; all.set(null); swap(player, scenes(), +c[1] + 1); }
      if (v) { start = +v[1]; S = rounds(); choose(mode); all.set(mode); change(player, scenes()); }
    });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- bellman-rounds */
  /* The algorithm of Bellman and Ford with a frontier. All nodes of the frontier send the lengths of their paths at the same time, with
     the distances from the beginning of the round, and a node whose distance becomes smaller comes into the next frontier. */
  register("bellman-rounds", (fig) => {
    const LINKS = [[0, 5, 12, -26], [0, 1, 6], [1, 5, 3], [0, 2, 2], [2, 1, 2], [2, 3, 4], [1, 4, 5], [3, 4, 2]], N = 6, MOST = 15;
    let edge = 0, player = null, R = null;
    const ui = frame(fig, { title: "Shortest paths in rounds" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 424 : 428, board = new Board(ui, W, H), show = facts(ui.stage);
    const at = (small ? [[26, 118], [206, 134], [108, 218], [252, 232], [392, 180], [388, 34]] : [[84, 142], [404, 160], [236, 246], [512, 254], [766, 192], [752, 36]]), r = small ? 17 : 21;
    const D = small ? { x: 104, p: 57, w: 42, h: 27, old: 306, dist: 333, seen: 379, node: 284, f: 14 } : { x: 268, p: 82, w: 52, h: 31, old: 313, dist: 343, seen: 392, node: 289, f: 16 };
    const G = graph({ at, edges: LINKS, r, f: small ? 14.5 : 17 }), X = (v) => D.x + D.p * v, tone = (k) => ramp((k - 1) / 5), many = (list) => (list.length === 1 ? `node ${list[0]}` : `the nodes ${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

    function run() {
      const near = range(N, () => []), dist = Array(N).fill(null), seen = Array(N).fill(0), history = range(N, () => []), from = Array(N).fill(-1), rounds = [];
      LINKS.forEach(([a, b, w]) => { near[a].push([b, w]); near[b].push([a, w]); });
      dist[0] = 0;
      for (let now = [0]; now.length; ) {
        const before = [...dist], old = history.map((h) => [...h]), sent = [], next = [];
        now.forEach((v) => { seen[v]++; });
        for (const v of now) for (const [w, long] of near[v].sort((p, q) => p[0] - q[0])) sent.push({ v, w, length: before[v] + long, good: before[w] === null || before[v] + long < before[w] });
        for (const q of sent) if (dist[q.w] === null || q.length < dist[q.w]) { dist[q.w] = q.length; from[q.w] = q.v; if (!next.includes(q.w)) next.push(q.w); }
        sent.forEach((q) => { q.best = q.good && q.length === dist[q.w]; });
        next.sort((a, b) => a - b).forEach((w) => { if (before[w] !== null) history[w].push(before[w]); });
        rounds.push({ now, before, old, sent, next, after: [...dist], history: history.map((h) => [...h]), seen: [...seen] });
        now = next;
      }
      return { rounds, dist, seen, from, visits: sum(seen) };
    }
    const scenes = () => { R = run(); return [{ i: 0, part: 0, hold: 2.8 }, ...R.rounds.flatMap((_, i) => [{ i, part: 1, hold: 3 }, ...(i < R.rounds.length - 1 ? [{ i, part: 2, hold: 3 }] : [])]), { i: R.rounds.length - 1, part: 2, end: true, hold: 5 }]; };

    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 13, ...m }), q = R.rounds[f.i], after = f.part === 2, dist = after ? q.after : q.before, old = after ? q.history : q.old, front = after ? q.next : q.now;
      const seen = f.part ? q.seen : Array(N).fill(0), tree = (a, b) => f.end && (R.from[a] === b || R.from[b] === a);
      L.push(...G.edges((e, a, b) => (tree(a, b) ? { c: "is-c5", w: 4, g: 0.1 } : f.part === 1 && (q.now.includes(a) || q.now.includes(b)) ? { c: "is-cur", w: 1.8 } : { c: "is-thin" })));
      L.push(...G.weights((e) => ({ c: `is-pick${e === edge ? " is-cur" : ""}`, f: small ? 12.5 : 14, g: 0, z: 0.2, say: `the edge from ${LINKS[e][0]} to ${LINKS[e][1]}, weight ${LINKS[e][2]}` })));
      L.push(...G.nodes((v) => ({ c: front.includes(v) ? "is-cur is-f" : dist[v] === null ? "is-ghost" : "", g: front.includes(v) ? 0.3 : 0, z: front.includes(v) ? 0.9 : 0.4, delay: after && front.includes(v) ? 0.55 : 0 })));
      // The lengths on their way. Each one stops in front of its node, at the first place where it doesn't cover anything else.
      if (f.part === 1) {
        const w = small ? 25 : 30, h = small ? 19 : 22, full = LINKS.map(([a, b]) => [...G.on(a, b, 0.5), 27, 21]);
        [...q.sent].sort((a, b) => b.good - a.good).forEach((p) => {
          const [x1, y1] = at[p.v], hits = ([x, y]) => at.some(([a, b]) => Math.hypot(Math.max(0, Math.abs(x - a) - w / 2), Math.max(0, Math.abs(y - b) - h / 2)) < r + (small ? 0.5 : 3)) || full.some(([a, b, c, e]) => Math.abs(x - a) < (w + c) / 2 + (small ? 0 : 2) && Math.abs(y - b) < (h + e) / 2 + (small ? 0 : 2));
          let u = 1;
          while (u > 0.2 && hits(G.on(p.v, p.w, u))) u -= 0.004;
          const [x, y] = G.on(p.v, p.w, u);
          full.push([x, y, w, h]);
          L.push({ k: `p${f.i}-${p.v}-${p.w}`, t: "cell", x, y, w, h, r: 8, s: String(p.length), f: small ? 12 : 13.5, c: p.best ? "is-ok is-f is-mono" : p.good ? "is-ok is-mono" : "is-c7 is-mono", o: p.good ? 1 : 0.8, g: p.best ? 0.2 : 0, z: 0.9, start: [x1, y1], time: 0.9, ease: "io" });
        });
      }
      // The table: the distance with its old values above it, and the number of visits.
      put("t0", small ? 6 : X(0) - 44, D.node, "node", { a: small ? "start" : "end", f: small ? 12 : 13 });
      put("t1", small ? 6 : X(0) - 44, D.dist, "distance", { a: small ? "start" : "end", c: "is-strong", f: 13 });
      put("t2", small ? 6 : X(0) - 44, D.seen, "visits", { a: small ? "start" : "end", c: "is-strong", f: 13 });
      range(N, (v) => {
        const fresh = after && q.next.includes(v), x = X(v);
        put(`v${v}`, x, D.node, String(v), { a: "middle", c: "is-tick", f: small ? 12 : 13 });
        old[v].forEach((d, i) => { const n = old[v].length, ox = x + (i - (n - 1) / 2) * (small ? 21 : 26), half = String(d).length * 4.2 + 2; put(`o${v}-${i}`, ox, D.old, String(d), { a: "middle", f: 13, start: [x, D.dist], delay: fresh && i === n - 1 ? 0.5 : 0 }); L.push({ k: `ol${v}-${i}`, t: "line", x: ox - half, y: D.old + 3, x2: ox + half, y2: D.old - 3, c: "is-bad", w: 1.2, o: 0.85, g: 0, start: [ox - half, D.old + 3], delay: fresh && i === n - 1 ? 0.7 : 0 }); });
        L.push({ k: `d${v}`, t: "cell", x, y: D.dist, w: D.w, h: D.h, r: 7, s: dist[v] === null ? "\u2013" : String(dist[v]), f: D.f, c: fresh ? "is-ok is-f is-mono" : dist[v] === null ? "is-mono is-ghost" : "is-mono", g: fresh ? 0.2 : 0, z: 0.4, delay: fresh ? 0.5 : 0 });
        if (fresh && !instant) { const p = q.sent.find((s) => s.w === v && s.best); L.push({ k: `f${f.i}-${v}`, t: "cell", x, y: D.dist, w: D.w - 8, h: D.h - 6, r: 7, s: String(p.length), f: D.f - 1, c: "is-ok is-f is-mono", o: 0.001, g: 0, z: 1, start: at[v], time: 0.6, ease: "io" }); }
        const k = seen[v], here = f.part === 1 && q.now.includes(v);
        L.push({ k: `s${v}`, t: "cell", x, y: D.seen, w: D.w, h: D.h, r: 7, s: String(k), f: D.f, ...(k ? { tone: tone(Math.min(6, k)), c: "is-f is-mono" } : { c: "is-mono is-ghost" }), g: here ? 0.25 : 0, z: 0.3 });
      });
      board.draw(L, instant);
      show([["round", f.i], ["in the frontier", front.length], ["visits so far", sum(seen)]]);
      ui.setCaption(words(f));
    }
    function words(f) {
      const q = R.rounds[f.i], { next, sent } = q, good = sent.filter((p) => p.good), twice = range(N).find((v) => new Set(good.filter((p) => p.w === v).map((p) => p.length)).size > 1), big = (s) => s[0].toUpperCase() + s.slice(1);
      if (!f.part) return "The search begins at node 0, which has the distance 0. For now, it's the only node in the frontier.";
      if (f.end) { const top = Math.max(...R.seen), v = R.seen.indexOf(top); return `Nothing has changed in this round, and the search is over. It took **${R.visits} visits** for ${N} nodes${top > 1 ? `, with node ${v} in the frontier ${top === 2 ? "twice" : `${word(top)} times`}` : ""}. The thick lines are the shortest paths.`; }
      if (f.part === 1) return f.i === 0 ? "Node 0 sends the lengths of its paths to its neighbours. A number is green if it's smaller than the distance that the neighbour has so far." : good.length ? "Now the whole frontier sends the lengths of its paths. Again, only the green numbers are better than what the neighbours already have." : "None of these lengths is better than what the neighbours already have.";
      const better = next.filter((v) => q.before[v] !== null), v = better[better.length - 1], come = good.filter((p) => p.w === twice).length;
      const two = twice != null ? `${word(come, true)} lengths arrive at node ${twice}, and the ${come === 2 ? "smaller" : "smallest"} one stays. ` : "";
      return two + (better.length ? `Node ${v} has found a shorter path (${q.after[v]} rather than ${q.before[v]}), and must be in the frontier **once more**.` : `${big(many(next))} ${next.length === 1 ? "has a new distance and forms" : "have new distances and form"} the next frontier.`);
    }
    player = film(fig, scenes(), 1000, draw, words);
    const long = tools(ui).slider("Weight of the chosen edge", { min: 1, max: MOST, value: LINKS[0][2] }, (v) => { LINKS[edge][2] = v; swap(player, scenes()); });
    board.pick((k) => { const m = /^w(\d+)$/.exec(k); if (!m) return; edge = +m[1]; long.set(LINKS[edge][2]); player.touched = true; player.pause(); draw(player.frames[player.i], false); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------------- near-far */
  /* The same search on two copies of a road network, on the left with a limit, and on the right without one. Each visit of a crossing is
     a point of the cloud with its own moment, and a later visit is above the earlier ones. So one can go to any round at once. */
  register("near-far", (fig) => {
    const SIDE = 96, G = roadNetwork(SIDE, SIDE, 98), DELTA = [100, 200, 500, 1000, 2000, 5000, 10000], MOST = 6, STEP = 0.02;
    let start = 48 * SIDE + 48, delta = 2000, player = null, S = [null, null], shown = [], line = null;
    const ui = frame(fig, { title: "Shortest paths with a limit" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 336 : 404, board = new Board(ui, W, H), show = facts(ui.stage);
    const A = small ? { size: 202, x: [5, 223], y: 28, bar: 242, high: 10, text: 270, dot: 2.05 } : { size: 312, x: [46, 502], y: 28, bar: 354, high: 12, text: 388, dot: 3.15 };
    const X = (i, x) => A.x[i] + ((x + 0.5) * A.size) / SIDE, Y = (y) => A.y + ((y + 0.5) * A.size) / SIDE, tones = range(MOST, (k) => ramp(k / (MOST - 1)));
    const map = new Points(board, [0, 0, W, H], { palette: ["color-mix(in srgb, var(--fg) 17%, var(--fig))"], size: A.dot * 0.8, arc: 0, ground: true });
    const visits = [0, 1].map(() => new Points(board, [0, 0, W, H], { palette: [...tones, "color-mix(in srgb, var(--fg) 62%, var(--fig))"], size: A.dot, arc: 0 }));
    const edge = new Lines(board, [["var(--fg)", small ? 1.3 : 1.8]], { light: 0.5 });

    // A search as points: one for each visit, and one for a crossing that has a distance but has to wait.
    function run(i) {
      const q = nearFar(G, start, i ? Infinity : delta), k = new Int32Array(G.n), x = [], y = [], c = [], at = [], size = [], count = [];
      const add = (v, tone, moment, big) => { x.push(X(i, G.x[v]) / W); y.push(Y(G.y[v]) / H); c.push(tone); at.push(moment); size.push(big); };
      let sofar = Array(MOST + 1).fill(0), all = 0;
      sofar[0] = G.n;
      if (!i) { const first = new Int32Array(G.n).fill(-1); q.rounds.forEach((r, n) => r.now.forEach((v) => { if (first[v] < 0) first[v] = n; })); for (let v = 0; v < G.n; v++) if (q.got[v] >= 0 && first[v] > q.got[v] + 1) add(v, MOST, (q.got[v] + 1) * STEP, 0.8); }
      q.rounds.forEach((r, n) => { sofar = [...sofar]; for (const v of r.now) { sofar[Math.min(MOST, k[v])]--; k[v]++; sofar[Math.min(MOST, k[v])]++; add(v, Math.min(MOST, k[v]) - 1, n ? n * STEP : -0.001, 1); } all += r.now.length; count.push({ sofar, all, seen: G.n - sofar[0], limit: r.limit }); });
      let most = 0;
      for (const n of k) most = Math.max(most, n);
      return { ...q, x, y, c, at, size, count, most };
    }
    /* The line between the crossings below the limit and the ones above it. Each square of the grid has a piece of it if some of its corners
       are on different sides. */
    function contour(dist, limit) {
      const ends = [], cut = (a, b) => { const u = clamp((limit - dist[a]) / (dist[b] - dist[a]), 0.08, 0.92); return [X(0, G.x[a] + u * (G.x[b] - G.x[a])), Y(G.y[a] + u * (G.y[b] - G.y[a]))]; };
      for (let v = 0; v < G.n - SIDE; v++) {
        if ((v + 1) % SIDE === 0) continue;
        const q = [v, v + 1, v + SIDE + 1, v + SIDE], hits = [];
        for (let i = 0; i < 4; i++) if (dist[q[i]] < limit !== dist[q[(i + 1) % 4]] < limit) hits.push(cut(q[i], q[(i + 1) % 4]));
        for (let i = 0; i + 1 < hits.length; i += 2) ends.push(...hits[i], ...hits[i + 1]);
      }
      edge.set({ ends });
    }
    function limitAt(limit, instant) {
      if (line === limit) return;
      const from = line, to = limit, dist = S[0].dist;
      line = limit;
      if (instant || from == null || from === Infinity || to === Infinity || to < from) { edge.tween = (edge.tween || 0) + 1; contour(dist, limit); return; }
      tween(edge, 0.28, (u) => contour(dist, from + (to - from) * u));
    }

    const last = () => Math.max(...S.map((q) => q.rounds.length));
    function scenes(both = true) {
      S = [run(0), both || !S[1] ? run(1) : S[1]];
      line = null;
      const R = last(), step = Math.max(1, Math.ceil(R / 90)), list = [{ r: 0, hold: 3 }];
      for (let r = step; r < R; r += step) list.push({ r, hold: r < 8 * step ? 0.2 : 0.11, time: r < 8 * step ? 0.2 : 0.11 });
      return [...list, { r: R, end: true, hold: 5, time: 0.6 }];
    }

    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 13, ...m });
      if (!shown.length) map.set({ x: [0, 1].flatMap((i) => Array.from(G.x, (x) => X(i, x) / W)), y: [0, 1].flatMap(() => Array.from(G.y, (y) => Y(y) / H)), c: Array(2 * G.n).fill(0) }, { instant: true });
      S.forEach((q, i) => { if (shown[i] !== q) { shown[i] = q; visits[i].set({ x: q.x, y: q.y, c: q.c, at: q.at, size: q.size }, { instant: true }); } });
      board.clock(f.end ? f.r * STEP + 0.12 : (f.r + 0.4) * STEP, instant ? 0 : (f.time || 0.4) / (player ? player.speeds[player.speedIdx] : 1));
      S.forEach((q, i) => {
        const n = q.rounds.length, over = f.r >= n, now = q.count[Math.min(n - 1, f.r)];
        put(`t${i}`, A.x[i], small ? 12 : 13, i ? "without a limit" : small ? `delta = ${comma(delta)}` : `with a limit, delta = ${comma(delta)}`, { c: "is-strong", f: 13.5 });
        let x = A.x[i];
        [1, 2, 3, 4, 5, 6, 0].forEach((k) => { const w = (A.size * now.sofar[k]) / G.n; if (w > 0.4) L.push({ k: `b${i}${k}`, t: "cell", x: x + w / 2, y: A.bar + A.high / 2, w: Math.max(0.8, w - 0.6), h: A.high, r: 1.5, ...(k ? { tone: tones[k - 1], c: "is-f bd-flat" } : { c: "is-slot" }), g: 0, z: 0 }); x += w; });
        put(`r${i}`, A.x[i], A.text, `${over ? n : f.r + 1} ${!f.r ? "round" : "rounds"}`, { c: "is-strong", f: small ? 13 : 14 });
        put(`v${i}`, small ? A.x[i] : A.x[i] + A.size, A.text + (small ? 18 : 0), `${fixed(now.all / now.seen, 2)} visits for each crossing`, { a: small ? "start" : "end", c: "is-strong", f: small ? 13 : 14 });
      });
      limitAt(f.end ? Infinity : S[0].count[Math.min(S[0].rounds.length - 1, f.r)].limit, instant);
      if (small) { put("lg", 6, 318, "visits", { f: 12 }); tones.forEach((tone, k) => { L.push({ k: `lc${k}`, t: "dot", x: 62 + 50 * k, y: 318, r: 5, tone, c: "is-f", g: 0 }); put(`lt${k}`, 71 + 50 * k, 318, k === MOST - 1 ? "6 or more" : String(k + 1), { f: 12 }); }); }
      else { put("lg", 430, 60, "visits", { a: "middle", f: 13 }); tones.forEach((tone, k) => { L.push({ k: `lc${k}`, t: "dot", x: 404, y: 86 + 24 * k, r: 6, tone, c: "is-f", g: 0 }); put(`lt${k}`, 419, 86 + 24 * k, k === MOST - 1 ? "6 or more" : String(k + 1), { f: 13 }); }); }
      L.push(...nine("p", A.x[0], A.y, A.size, A.size, "a start on the left map"), ...nine("q", A.x[1], A.y, A.size, A.size, "a start on the right map"));
      board.draw(L, instant);
      show([["round", Math.min(f.r + 1, last())], ["limit", f.end ? "\u2013" : comma(S[0].count[Math.min(S[0].rounds.length - 1, f.r)].limit)]]);
      ui.setCaption(words(f));
    }
    function words(f) {
      const [a, b] = S, A_ = a.rounds.length, B_ = b.rounds.length;
      if (f.r === 0) return "Both searches begin at the same crossing of the same map. The colour of a crossing shows its visits, that is, how many times it was in the frontier.";
      if (f.end) return `With the limit, the search took ${A_} rounds, with ${fixed(a.visits / G.n, 2)} visits for a crossing on average. Without it, there were ${B_} rounds and **${fixed(b.visits / G.n, 2)} visits**, and up to ${b.most} for a single crossing.`;
      if (f.r < Math.min(A_, B_) * 0.4) return "On the left, only the crossings inside of the line may be in the frontier. The pale ones must wait until these are finished. Then the line moves outwards by `delta`.";
      if (f.r < B_) return "On the right, the search doesn't wait for anything. A shorter path with more roads often arrives later, and then a part of the map must be visited again.";
      return `The search on the right is already over. The one on the left takes more rounds, but it ${a.visits / G.n < 1.2 ? "goes through nearly all crossings only once" : "doesn't come back to the crossings as often"}.`;
    }
    player = film(fig, scenes(), 1000, draw, words);
    tools(ui).slider("delta", { min: 0, max: DELTA.length - 1, value: DELTA.indexOf(delta), format: (i) => comma(DELTA[i]) }, (i) => { delta = DELTA[i]; swap(player, scenes(false)); });
    board.pick((k, e) => { const i = k[0] === "q" ? 1 : 0, [px, py] = board.at(e); start = nearest(Array.from(G.x, (x) => X(i, x)), Array.from(G.y, Y), px, py); change(player, scenes()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- delta-rounds */
  /* What a value of delta costs. The rounds and the visits were counted in the network with 4 million crossings (the table in the text).
     The times come from a simple model with two numbers that the reader can change. */
  register("delta-rounds", (fig) => {
    const DATA = [[500, 3707, 1.03], [1000, 3123, 1.07], [2000, 2810, 1.13], [5000, 2528, 1.3], [10000, 2423, 1.55], [20000, 2350, 2.05], [50000, 2300, 3.48], [100000, 2267, 5.65], [200000, 2238, 8.29], [0, 2196, 15.77]], N = DATA.length, NODES = 2048 * 2048, SPEED = [0.2, 0.3, 0.5, 0.7, 1, 1.5, 2, 3, 5];
    let a = 10, b = 1, chosen = null, player = null, last = null;
    const ui = frame(fig, { title: "The choice of delta" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 420 : 426, board = new Board(ui, W, H), show = facts(ui.stage);
    const A = small ? { x: 12, p: 40.6, w: 27, one: [40, 98], two: [138, 196], base: 388, high: 118, f: 11.5 } : { x: 128, p: 71, w: 40, one: [34, 104], two: [140, 210], base: 396, high: 124, f: 13 };
    const X = (i) => A.x + A.p * (i + 0.5), name = (i) => (DATA[i][0] ? (small ? (DATA[i][0] < 1000 ? "500" : `${DATA[i][0] / 1000}k`) : comma(DATA[i][0])) : small ? "none" : "no limit"), value = (i) => (DATA[i][0] ? `delta = ${comma(DATA[i][0])}` : "no limit");
    // The time in milliseconds: a microseconds for each round, and b billion visits in a second.
    const parts = (i) => [(DATA[i][1] * a) / 1000, (DATA[i][2] * NODES) / (b * 1e6)], time = (i) => sum(parts(i));
    const frames = range(5, (i) => ({ i, hold: [3.4, 3.4, 3, 3.4, 5][i] }));

    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 13, ...m }), best = range(N).reduce((p, i) => (time(i) < time(p) ? i : p), 0), top = Math.max(...range(N, time)), here = f.i === 4 ? chosen ?? best : chosen;
      last = f;
      const panel = (key, [y0, y1], j, most, c, form, step) => {
        const Y = (v) => y1 - ((y1 - y0) * v) / most, pts = DATA.map((d, i) => [X(i), Y(d[j])]);
        L.push({ k: `${key}-b`, t: "line", x: A.x, y: y1, x2: A.x + A.p * N, y2: y1, c: "is-limb", w: 1 });
        if (f.i < step) return;
        const wait = (i) => (instant || f.i > step ? 0 : 0.12 * i);
        pts.slice(1).forEach((p, i) => L.push({ k: `${key}-${i}`, t: "line", x: pts[i][0], y: pts[i][1], x2: p[0], y2: p[1], c, w: 2.4, g: 0.1, start: pts[i], time: 0.18, delay: wait(i) }));
        pts.forEach(([x, y], i) => { L.push({ k: `${key}d${i}`, t: "dot", x, y, r: i === here ? 5.5 : 3.6, c: `${c} is-f`, g: i === here ? 0.25 : 0.05, z: 0.3, delay: wait(i) }); put(`${key}t${i}`, x - (small && j === 2 && i === 8 ? 9 : 0), y - 13, form(DATA[i][j]), { a: "middle", c: i === here ? "is-num" : "is-tick", f: A.f, delay: wait(i) }); });
      };
      if (here != null) L.push({ k: "here", t: "area", x: X(here) - A.p / 2 + 1, y: small ? 22 : 12, w: A.p - 2, h: A.base - (small ? 22 : 12), r: 8, c: "is-cur is-soft", o: 0.6, g: 0 });
      panel("r", A.one, 1, 4000, "is-c0", comma, 0);
      panel("v", A.two, 2, 16, "is-c5", (v) => fixed(v, v < 10 ? 2 : 1), 1);
      put("n1", small ? A.x : A.x - 14, small ? 12 : A.one[1] - 28, "rounds", { a: small ? "start" : "end", c: "is-strong", f: 13 });
      put("n2", small ? A.x : A.x - 14, small ? 114 : A.two[1] - 34, small ? "visits for each crossing" : "visits for", { a: small ? "start" : "end", c: "is-strong", f: 13 });
      if (!small) put("n2b", A.x - 14, A.two[1] - 17, "each crossing", { a: "end", c: "is-strong", f: 13 });
      put("n3", small ? A.x : A.x - 14, small ? A.base - A.high - 46 : A.base - 74, small ? "time in ms, in a model" : "time in ms,", { a: small ? "start" : "end", c: "is-strong", f: 13 });
      if (!small) put("n3b", A.x - 14, A.base - 57, "in a model", { a: "end", c: "is-strong", f: 13 });
      L.push({ k: "base", t: "line", x: A.x, y: A.base, x2: A.x + A.p * N, y2: A.base, c: "is-axis" });
      // The range in which the time is at most 10 % longer than the shortest one.
      const good = range(N).filter((i) => time(i) <= 1.1 * time(best)), scale = A.high / Math.max(top, 1);
      if (f.i === 4) L.push({ k: "band", t: "area", x: X(good[0]) - A.p / 2 + 3, y: A.base - A.high - 20, w: A.p * (good[good.length - 1] - good[0] + 1) - 6, h: A.high + 20, r: 8, c: "is-ok is-soft", o: 0.8, g: 0 });
      DATA.forEach((_, i) => {
        const [p, q] = parts(i), h1 = p * scale, h2 = q * scale, y1 = A.base - h1, sumY = f.i >= 3 ? y1 - h2 : y1, show_ = f.i >= 2;
        put(`x${i}`, X(i), A.base + 14, name(i), { a: "middle", c: i === here ? "is-num" : "is-tick", f: small ? 11.5 : 13 });
        if (show_) L.push({ k: `p${i}`, t: "cell", x: X(i), y: A.base - h1 / 2, w: A.w, h: Math.max(1.5, h1 - 1), r: 3, c: "is-c0 is-f", g: 0.04, z: 0.2, start: [X(i), A.base, A.w, 1] });
        if (f.i >= 3) L.push({ k: `q${i}`, t: "cell", x: X(i), y: y1 - h2 / 2, w: A.w, h: Math.max(1.5, h2 - 1), r: 3, c: "is-c5 is-f", g: 0.04, z: 0.2, start: [X(i), y1, A.w, 1] });
        if (show_) put(`s${i}`, X(i), sumY - 10, fixed(f.i >= 3 ? p + q : p, 1), { a: "middle", c: f.i === 4 && i === best ? "is-num is-ok" : i === here ? "is-num" : "is-tick", f: A.f });
      });
      range(N, (i) => L.push({ k: `k${i}`, t: "area", x: X(i) - A.p / 2, y: small ? 22 : 12, w: A.p, h: A.base + (small ? 0 : 8), r: 4, c: "is-soft is-pick", o: 0.01, say: `${value(i)}, ${comma(DATA[i][1])} rounds, ${DATA[i][2]} visits${f.i >= 3 ? `, ${fixed(time(i), 1)} milliseconds` : ""}` }));
      board.draw(L, instant);
      const at = here ?? best, [p, q] = parts(at), on = f.i >= 3 || chosen != null;
      show([!small && ["at", on ? value(at) : "\u2013"], ["rounds", on ? nb(`${fixed(p, 1)} ms`) : "\u2013"], ["visits", on ? nb(`${fixed(q, 1)} ms`) : "\u2013"]].filter(Boolean));
      ui.setCaption(words(f));
    }
    function words(f) {
      if (f.i === 0) return "We've counted these numbers in the network with 4 million crossings. If `delta` is small, the search takes many more rounds.";
      if (f.i === 1) return "If `delta` is large, there are fewer rounds. But now the search comes back to the same crossings again and again.";
      if (f.i === 2) return `A round takes some time even if there's hardly anything to do. Let's say that this is ${a} \u00b5s. The orange part is then the number of rounds times ${a} \u00b5s.`;
      if (f.i === 3) return `The visits take time as well. Let's say that the GPU can do ${b === 1 ? "a billion" : `${b} billion`} of them in a second. (Both of these values are only examples.)`;
      const best = range(N).reduce((p, i) => (time(i) < time(p) ? i : p), 0), good = range(N).filter((i) => time(i) <= 1.1 * time(best)), p = DATA[good[0]][0], q = DATA[good[good.length - 1]][0];
      return `In this model, ${DATA[best][0] ? `the best choice is \`delta\` = ${comma(DATA[best][0])}` : "it's best to have no limit at all"}. ${good.length > 1 ? `In the green range ${q ? `from ${comma(p)} to ${comma(q)}` : `from ${comma(p)} on`}, the search takes **at most 10 %** longer.` : "All other values take more than 10 % longer."}`;
    }
    player = film(fig, frames, 1000, draw, words);
    const again = () => swap(player, frames, 4);
    const tool = tools(ui);
    tool.slider("A round", { min: 1, max: 20, value: a, format: (v) => nb(`${v} \u00b5s`) }, (v) => { a = v; again(); });
    tool.slider("Visits in a second", { min: 0, max: SPEED.length - 1, value: SPEED.indexOf(b), format: (i) => nb(`${SPEED[i]} billion`) }, (i) => { b = SPEED[i]; again(); });
    const point = (k) => { chosen = +k.slice(1); player.touched = true; player.pause(); draw(last, true); };
    board.pick(point);
    board.hover((k, moved) => { if (moved !== false) point(k); });
    board.svg.addEventListener("pointerleave", () => { if (chosen != null) { chosen = null; draw(last, true); } });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------------- label-wave */
  /* The components of a road network, calculated twice. On the left, each crossing takes the smallest number of its neighbours, round
     by round. On the right, each road has a thread that joins two trees, as in the chapter. The reader can cut roads. */
  register("label-wave", (fig) => {
    const SIDE = 96, G = roadNetwork(SIDE, SIDE, 98), N = G.n, LOOKS = 20, U = 0.24, STEP = 0.012;
    const rand = rng(1), number = shuffle(range(N), rand), order = shuffle(range(G.links.length), rand);
    { const zero = number.indexOf(0); [number[0], number[zero]] = [number[zero], number[0]]; }
    const place = new Int32Array(N);
    number.forEach((x, v) => { place[x] = v; });
    const ui = frame(fig, { title: "The components of a road network" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 276 : 418, board = new Board(ui, W, H);
    const A = small ? { size: 202, x: [5, 223], y: 28, text: 246, dot: 2.25 } : { size: 352, x: [56, 452], y: 28, text: 400, dot: 3.9 };
    const cell = A.size / SIDE, X = (i, x) => A.x[i] + (x + 0.5) * cell, Y = (y) => A.y + (y + 0.5) * cell;
    // Number 0 is blue, and the other numbers share 20 colours without blue.
    const hues = [ramp(0.25), ramp(0.38), ramp(0.5), ramp(0.62), ramp(0.75), ramp(0.87), ramp(1), mix("var(--vz-c2)", 50, "var(--vz-r4)"), "var(--vz-c2)", mix("var(--vz-c2)", 62, "var(--vz-r1)")];
    const palette = ["var(--vz-r0)", ...hues, ...hues.map((c) => mix(c, 60))], look = (x) => (x ? 1 + (((x * 2654435761) >>> 0) % LOOKS) : 0);
    const maps = [0, 1].map(() => new Points(board, [0, 0, W, H], { palette, size: A.dot, arc: 0, ground: true }));
    const links = new Lines(board, [["var(--fg)", small ? 0.9 : 1.2]], { light: 0.3 }), cuts = new Lines(board, [["var(--fig)", small ? 4 : 6], ["var(--fg)", small ? 1.2 : 1.6]], { light: 0.2, order: true });
    const px = [0, 1].map((i) => Array.from(G.x, (x) => X(i, x) / W)), py = Array.from(G.y, (y) => Y(y) / H);
    let paths = [], open = null, run = null, player = null, at = 0;

    const crosses = ([ax, ay], [bx, by], cx, cy, dx, dy) => { const s = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px); return s(ax, ay, bx, by, cx, cy) > 0 !== s(ax, ay, bx, by, dx, dy) > 0 && s(cx, cy, dx, dy, ax, ay) > 0 !== s(cx, cy, dx, dy, bx, by) > 0; };
    function calculate() {
      const roads = order.map((i) => G.links[i]).filter(([a, b]) => !paths.some((p) => p.slice(1).some((q, i) => crosses(p[i], q, G.x[a], G.y[a], G.x[b], G.y[b])))), g = compress(N, roads);
      /* Left: the numbers after each round, the last round in which a crossing got another number, and how many different numbers are
         left. A crossing can only get a smaller number if one of its neighbours changed in the round before. */
      let now = Int16Array.from(number), when = new Int16Array(N), left = N;
      const rounds = [{ now, when }], waves = [], numbers = [left], many = new Int16Array(N).fill(1);
      for (let changed = range(N); changed.length; ) {
        const next = now.slice(), moment = when.slice(), list = [];
        for (const v of changed) for (let e = g.first[v]; e < g.first[v + 1]; e++) { const w = g.target[e]; if (now[v] < next[w]) { if (next[w] === now[w]) list.push(w); next[w] = now[v]; } }
        for (const w of list) { moment[w] = rounds.length; if (!--many[now[w]]) left--; }
        for (const w of list) if (!many[next[w]]++) left++;
        rounds.push({ now: (now = next), when: (when = moment) });
        numbers.push(left);
        changed = list;
      }
      /* Right: all threads look for the roots of their two ends, and try to give the larger root a new parent. Only one thread can do
         this for a root. The others look again. */
      const parent = Int32Array.from(range(N)), root = (v) => { while (parent[v] !== v) { parent[v] = parent[parent[v]]; v = parent[v]; } return v; };
      const trees = () => Int16Array.from(number, root);
      waves.push({ now: trees(), joined: [] });
      for (let threads = roads.map(([a, b]) => [number[a], number[b]]); threads.length; ) {
        const roots = threads.map(([a, b]) => [root(a), root(b)]), joined = [];
        threads = threads.filter((_, i) => { const low = Math.min(...roots[i]), high = Math.max(...roots[i]); if (low === high) return false; if (parent[high] !== high) return true; parent[high] = low; joined.push([high, low]); return false; });
        if (joined.length) waves.push({ now: trees(), joined });
      }
      const count = (list) => new Set(list).size, last = rounds.length - 1;
      return { rounds, waves, last, numbers, trees: waves.map((q) => count(q.now)), smallest: [...new Set(now)].sort((a, b) => a - b) };
    }
    function scenes() {
      run = calculate();
      const K = run.waves.length - 1, list = [{ r: 0, k: 0, hold: 3.6 }];
      for (let k = 1; k <= K; k++) list.push({ r: 1, k, hold: k === K ? 1.7 : 1.15, time: 0.8 });
      const step = Math.max(1, Math.ceil(run.last / 100));
      for (let r = 2; r < run.last; r += r < 12 ? 1 : step) list.push({ r, k: K, hold: r < 12 ? 0.32 : 0.11, time: r < 12 ? 0.32 : 0.11 });
      // Without a cut, both maps are completely blue at the end. So paper, and a reader without motion, get a picture from the middle.
      if (!paths.length) list.find((q) => q.r > 56).paper = true;
      return [...list, { r: run.last, k: K, end: true, hold: 6, time: 0.4 }];
    }
    // The moments of the clock: the joins come first, and then the rounds from the second one on.
    const join = (k) => (k ? 0.05 + (k - 1) * U : -1), later = (r) => (r < 1 ? -1 : r === 1 ? join(1) : 0.05 + run.waves.length * U + (r - 2) * STEP);

    const share = (q) => `${Math.round((100 * (q + 0.5)) / SIDE)} %`;
    function drawCuts() {
      const ends = [], kind = [];
      for (const k of [0, 1]) for (const p of [...paths, open].filter(Boolean)) for (const i of [0, 1]) p.slice(1).forEach((q, j) => { ends.push(X(i, p[j][0]), Y(p[j][1]), X(i, q[0]), Y(q[1])); kind.push(k); });
      cuts.set({ ends, kind });
    }
    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: small ? 13 : 14, ...m }), left = run.rounds[f.r], before = run.rounds[Math.max(0, f.was ?? f.r)];
      const wave = run.waves[f.k], old = run.waves[Math.max(0, f.k - 1)], size = Array(N).fill(1);
      const until = f.r < 2 ? join(f.k) + (f.k ? 0.22 : 0) : later(f.r) + (f.end ? 0.15 : STEP);
      // A crossing changes its colour at its moment, and gives some light.
      maps[0].set({ x: px[0], y: py, c: Array.from(left.now, look), at: Array.from(left.when, later), was: { c: Array.from(before.now, look), size } }, { instant: true });
      maps[1].set({ x: px[1], y: py, c: Array.from(wave.now, look), at: Array.from(wave.now, (x, v) => (x === old.now[v] ? -1 : join(f.k) + 0.08 + 0.04 * ((v * 0.618) % 1))), was: { c: Array.from(old.now, look), size } }, { instant: true });
      const show = f.k && f.r < 2 ? wave.joined : [];
      links.set({ ends: show.flatMap(([a, b]) => [X(1, G.x[place[a]]), Y(G.y[place[a]]), X(1, G.x[place[b]]), Y(G.y[place[b]])]), from: show.map(() => join(f.k)), to: show.map(() => join(f.k) + 0.09) });
      drawCuts();
      if (until < at && !instant) board.clock(join(f.k));
      at = until;
      board.clock(until, instant ? 0 : (f.time || 0.4) / (player ? player.speeds[player.speedIdx] : 1));
      put("t0", A.x[0], small ? 12 : 13, "one road in each round", { c: "is-strong", f: 13.5 });
      put("t1", A.x[1], small ? 12 : 13, "union-find", { c: "is-strong", f: 13.5 });
      const tell = (i, r, n) => { put(`r${i}`, A.x[i], A.text, `${comma(r)} ${r === 1 ? "round" : "rounds"}`, { c: "is-strong" }); put(`n${i}`, small ? A.x[i] : A.x[i] + A.size, A.text + (small ? 18 : 0), `${comma(n)} ${n === 1 ? "number is left" : "different numbers"}`, { a: small ? "start" : "end", c: "is-strong" }); };
      tell(0, f.r, run.numbers[f.r]);
      tell(1, f.k ? 1 : 0, run.trees[f.k]);
      [0, 1].forEach((i) => L.push({ k: `m${i}`, t: "area", x: A.x[i], y: A.y, w: A.size, h: A.size, r: 3, c: "is-soft is-grab is-across", o: 0.01, get say() { return open ? `the line ends ${share(open.at(-1)[0])} from the left and ${share(open.at(-1)[1])} from the top` : i ? "the right map, for a cut" : "the left map, for a cut"; } }));
      board.draw(L, instant);
      ui.setCaption(words(f));
    }
    function words(f) {
      if (!f.k) return "Every crossing begins with a random number, shown by its colour. Number 0 is the blue one in the upper left corner. In the end, all connected crossings should have the same number.";
      if (f.r < 2) return "On the right, every road has a thread that joins two trees (the lines go from a root to its new parent). If a thread comes too late, it looks for the roots again. All of this is **a single round**.";
      if (!f.end) return "On the left, a crossing takes the smallest number of its neighbours. Areas with small numbers push the others away, but they only grow by one road in every round.";
      const K = run.smallest.length, both = `${run.last} rounds on the left, and only one with union-find`;
      if (!paths.length) return `On the left, nothing changes any more after ${run.last} rounds. Union-find only needed **a single one**. (You can cut the roads on a map with a line.)`;
      if (K === 1) return `All crossings are still connected, but the number 0 had to go around the cut. This took ${both}.`;
      return `There are now ${word(K)} components, and every one of them has its own smallest number${K === 2 ? ` (this is ${comma(run.smallest[1])} in the second one)` : ""}. It took ${both}.`;
    }
    player = film(fig, scenes(), 1000, draw, words);
    const tool = tools(ui), river = range(33, (i) => [-1 + (i * (SIDE + 1)) / 32, 54 + 7 * Math.sin(i / 4.2 + 1) + 2 * Math.sin(i / 1.7 + 1)]);
    tool.button("Cut the map in two", () => { paths = [river]; change(player, scenes()); });
    tool.button("Repair the roads", () => { paths = []; change(player, scenes()); });
    // A finger that goes up or down scrolls the page. Then the browser cancels the gesture, and the line goes away.
    board.svg.addEventListener("pointercancel", () => { open = null; drawCuts(); }, true);
    board.drag((k, x, y, phase) => {
      const i = +k[1], p = [clamp((x - A.x[i]) / cell - 0.5, -1, SIDE), clamp((y - A.y) / cell - 0.5, -1, SIDE)];
      if (phase === "start") { player.touched = true; player.pause(); open = [p]; return; }
      if (!open) return;
      const q = open[open.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.7) { open.push(p); drawCuts(); }
      if (phase !== "end") return;
      if (open.length > 2) { paths = [...paths, open]; open = null; change(player, scenes()); } else { open = null; drawCuts(); }
    });
    if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.playWhenVisible();
  });

  /* ---------------------------------------------------------------- atomic-join */
  /* Two threads change the same trees. The first two views join three trees, once with a store and once with compare-and-swap. The third
     one has the last kernel of the chapter, in which `find` changes the parent of a node that belongs to another thread. */
  register("atomic-join", (fig) => {
    const EDGE = { A: [12, 4], B: [14, 7] }, OWN = { A: 7, B: 6 }, other = (t) => (t === "A" ? "B" : "A");
    const TREES = new Map([[2, 2], [4, 2], [5, 5], [7, 5], [9, 9], [12, 9], [14, 9]]), CHAIN = new Map([[0, 0], [3, 0], [5, 3], [6, 5], [7, 6]]);
    let view = "store", order = "same", way = "store", player = null, turn = null, up_ = null, rows = [];
    const ui = frame(fig, { title: "Two threads and the same tree", tabs: [["store", narrow(fig) ? "Store" : "Load and store"], ["swap", "Compare-and-swap"], ["last", narrow(fig) ? "Last kernel" : "The last kernel"]], tab: view, onTab: (v) => { view = v; tabs(); change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, H = () => (small ? (view === "last" ? 470 : 412) : 338), board = new Board(ui, W, H()), show = facts(ui.stage);
    const C = small ? { x: { A: 108, B: 322 }, w: 206, h: 25, y: 266, step: 29, f: 12, head: 241, r: 15.5, cell: [41, 26], cy: 204, name: 11.5 } : { x: { A: 116, B: 744 }, w: 206, h: 32, y: 66, step: 38, f: 14, head: 26, r: 20, cell: [41, 32], cy: 292, name: 13 };
    const AT = { join: small ? { 2: [140, 36], 4: [58, 88], 5: [290, 36], 7: [372, 88], 9: [215, 88], 12: [160, 144], 14: [270, 144] } : { 2: [352, 58], 4: [296, 128], 5: [508, 58], 7: [564, 128], 9: [430, 128], 12: [378, 206], 14: [482, 206] }, last: Object.fromEntries([0, 3, 5, 6, 7].map((v, i) => [v, small ? [82 + 77 * i, 132] : [310 + 62 * i, 166]])) };
    const cellX = (i, n) => (view === "last" ? AT.last[[0, 3, 5, 6, 7][i]][0] : (small ? 232 : 434) + (i - (n - 1) / 2) * (C.cell[0] + (small ? 7 : 6)));
    const rootOf = (parent, v) => { while (parent.get(v) !== v) v = parent.get(v); return v; };

    // Both threads run the program of the chapter with a real memory. A row has the steps that happen at the same time.
    function join() {
      const parent = new Map(TREES), state = { A: {}, B: {} };
      rows = [];
      const step = (t) => {
        const s = state[t], [a, b] = EDGE[t];
        if (!s.roots) { const again = !!s.failed; s.roots = [rootOf(parent, a), rootOf(parent, b)]; return { what: "find", roots: s.roots, again }; }
        const high = Math.max(...s.roots), low = Math.min(...s.roots), old = parent.get(high);
        if (view === "swap" && old !== high) { s.roots = null; s.failed = true; return { what: "swap", high, low, old, ok: false }; }
        parent.set(high, low);
        s.done = true;
        return { what: view, high, low, old, ok: true };
      };
      const row = (list, wait) => { const r = Object.fromEntries(list.map((t) => [t, step(t)])); rows.push({ ...r, wait, parent: new Map(parent), done: { A: state.A.done, B: state.B.done } }); }, all = (t) => { while (!state[t].done) row([t]); };
      if (order === "same") { row(["A", "B"]); row(["A"], view === "swap" ? "B" : null); all("B"); } else { all(order); all(other(order)); }
    }
    // The function `find` of the chapter. Each `yield` is a load or a store. With "look", it doesn't store anything on its way.
    function* find(v) {
      let up = yield ["load", v];
      while (up !== v) {
        const higher = yield ["load", up];
        if (higher === up) return up;
        if (way === "store") yield ["store", v, higher];
        v = up;
        up = higher;
      }
      return v;
    }
    function last() {
      const parent = new Map(CHAIN), run = {}, next = {};
      rows = [];
      const start = (t, v) => { run[t] = find(v); next[t] = run[t].next(); };
      const one = (t) => { const [what, v, x] = next[t].value; if (what === "store") parent.set(v, x); const value = parent.get(v); next[t] = run[t].next(value); return { what, v, value }; };
      const row = (t, d) => rows.push({ [t]: d, parent: new Map(parent), done: {} }), end = (t) => { while (!next[t].done) one(t); return next[t].value; };
      start("A", OWN.A); start("B", OWN.B);
      one("A");                                   // thread A knows the parent of its node
      const first = one("A");
      row("A", way === "store" ? { ...one("A") } : first);
      row("A", one("A"));
      row("B", { what: "root", v: OWN.B, value: end("B") });
      parent.set(OWN.B, next.B.value); row("B", { what: "store", v: OWN.B, value: next.B.value });
      if (way === "store") { const late = one("A"); row("A", { ...late, bad: late.value !== 0 }); }
      row("A", { what: "root", v: OWN.A, value: end("A") });
      parent.set(OWN.A, next.A.value); row("A", { what: "store", v: OWN.A, value: next.A.value });
      for (const v of [5, 3, 0]) { start("C", v); parent.set(v, end("C")); }
      rows.push({ parent: new Map(parent), done: {}, others: true });
    }
    const scenes = () => { if (view === "last") last(); else join(); board.size(W, H()); return range(rows.length + 1, (i) => ({ i, hold: i === rows.length ? 5 : i ? 2.7 : 3.6 })); };

    const NAME = (q) => (q.what === "find" ? (q.again ? "find both roots again" : "find both roots") : q.what === "root" ? "find the root" : q.what === "load" ? `load parent[${q.v}]` : q.what === "swap" ? `parent[${q.high}]: ${q.high} \u2192 ${q.low}` : `parent[${q.v ?? q.high}] = ${q.value ?? q.low}`);
    const answer = (q) => (q.what === "find" ? q.roots.join(", ") : q.what === "swap" ? String(q.ok) : q.what === "load" || q.what === "root" ? String(q.value) : "");
    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: 13, ...m });
      const now = f.i ? rows[f.i - 1] : null, before = f.i > 1 ? rows[f.i - 2].parent : view === "last" ? CHAIN : TREES, parent = now ? now.parent : before, over = f.i === rows.length, at = view === "last" ? AT.last : AT.join, list = [...parent.keys()], Y = (r) => C.y + C.step * r;
      const roots = new Set(list.map((v) => rootOf(parent, v))), tone = (r) => ({ 0: ramp(0), 2: ramp(0), 5: ramp(0.5), 9: ramp(0.98) })[r], act = now && ["A", "B"].filter((t) => now[t]), writes = act ? act.map((t) => now[t]).filter((q) => q.what === "store" || (q.what === "swap" && q.ok)) : [];
      // The edges that the two threads have. At the end, both ends should be in the same tree.
      if (view !== "last") ["A", "B"].forEach((t) => {
        const [a, b] = EDGE[t].map((v) => at[v]), d = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d, done = now && now.done[t], same = rootOf(parent, EDGE[t][0]) === rootOf(parent, EDGE[t][1]), c = done ? (same ? "is-ok" : "is-bad") : "is-c7";
        L.push({ k: `e${t}`, t: "line", x: a[0] + ux * C.r, y: a[1] + uy * C.r, x2: b[0] - ux * C.r, y2: b[1] - uy * C.r, c: `${c} is-dash`, w: done && !same ? 2.6 : 1.7, g: done && !same ? 0.15 : 0 });
        L.push({ k: `et${t}`, t: "dot", x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, r: small ? 8.5 : 10, s: t, f: small ? 11.5 : 13, c, g: 0, z: 0.4 });
      });
      // The nodes, and the links to their parents.
      list.forEach((v, i) => {
        const p = parent.get(v), [x, y] = at[v], root = p === v, changed = before.get(v) !== p, q = writes.find((w) => (w.v ?? w.high) === v), bad = view === "last" ? over && p !== 0 : false;
        if (!root) {
          const [px, py] = at[p], steps = view === "last" ? Math.abs(list.indexOf(p) - i) : 1, lift = view === "last" && steps > 1 ? (small ? 21 : 24) * steps + 18 : 0, mx = (x + px) / 2, my = (y + py) / 2 - 2 * lift, end = (ax, ay, bx, by, r) => { const d = Math.hypot(bx - ax, by - ay); return [ax + ((bx - ax) * r) / d, ay + ((by - ay) * r) / d]; };
          const [x1, y1] = end(x, y, mx, my, C.r + 1), [x2, y2] = end(px, py, mx, my, C.r + 3);
          L.push({ k: `l${v}`, t: "line", x: x1, y: y1, x2, y2, q: [mx, my], head: small ? 7 : 8, c: q && q.bad ? "is-bad" : changed ? (q && q.what === "swap" ? "is-c0" : "is-cur") : bad ? "is-bad" : "is-ink", w: changed ? 2.4 : 1.8, g: changed ? 0.15 : 0, start: [x1, y1] });
        }
        const r = rootOf(parent, v);
        L.push({ k: `n${v}`, t: "dot", x, y, r: C.r, s: String(v), f: small ? 14 : 17, tone: tone(r), c: "is-f", g: root ? 0.2 : 0.05, z: 0.8 });
        if (root) L.push({ k: `o${v}`, t: "dot", x, y, r: C.r + 4.5, c: "is-ghost", g: 0, z: 0.1 });
        // The array with the parents.
        const cx = cellX(i, list.length), show_ = writes.length && q;
        L.push({ k: `p${v}`, t: "cell", x: cx, y: C.cy, w: C.cell[0], h: C.cell[1], r: 6, s: String(p), f: small ? 13.5 : 15, c: `${bad || (q && q.bad) ? "is-bad" : show_ ? (q.what === "swap" ? "is-c0" : "is-cur") : "is-c5"} is-mono`, g: show_ ? 0.2 : 0, z: show_ ? 0.6 : 0.1 });
        put(`i${v}`, cx, C.cy + (small ? -1 : 1) * (C.cell[1] / 2 + 10), String(v), { a: "middle", f: C.name, c: "is-tick" });
      });
      put("parent", cellX(0, list.length) - C.cell[0] / 2 - (small ? 6 : 9), C.cy, "parent", { a: "end", f: small ? 11.5 : 13.5, c: "is-code is-strong" });
      // The steps of both threads, from the top to the bottom.
      ["A", "B"].forEach((t) => {
        const left = C.x[t] - C.w / 2, on = now && now[t];
        L.push({ k: `lane${t}`, t: "cell", x: left + 7, y: C.head, w: 13, h: 13, r: 3, c: on ? "is-cur is-f" : "is-c7 is-f", o: on ? 1 : 0.6, g: on ? 0.2 : 0, z: 0.5 });
        put(`name${t}`, left + 20, C.head, view === "last" ? `Thread ${t}, for node ${OWN[t]}` : small ? `Thread ${t}: ${EDGE[t][0]} \u2013 ${EDGE[t][1]}` : `Thread ${t}, for ${EDGE[t][0]} \u2013 ${EDGE[t][1]}`, { c: "is-strong", f: 13.5 });
      });
      rows.slice(0, f.i).forEach((row, r) => ["A", "B"].forEach((t) => {
        const q = row[t], x = C.x[t], here = r === f.i - 1, face = t === "A" ? 1 : -1, inner = x + face * (C.w / 2), left = x - C.w / 2 + 11;
        if (!q) { if (row.wait === t) { L.push({ k: `c${t}${r}`, t: "cell", x, y: Y(r), w: C.w, h: C.h, r: 7, c: "is-ghost", g: 0 }); put(`w${t}${r}`, left, Y(r), "waits for its turn", { f: C.f - 0.5 }); } return; }
        const atomic = q.what === "swap", lost = q.what === "store" && view === "store" && q.old !== q.high, bad = q.bad || lost, back = atomic ? 0.55 : 0.15;
        L.push({ k: `c${t}${r}`, t: "cell", x, y: Y(r), w: C.w, h: C.h, r: 7, c: bad ? "is-bad" : here ? (atomic ? "is-c0" : "is-cur") : "", g: here ? 0.18 : 0, z: here ? 0.6 : 0.2, start: [x - face * 24, Y(r)] });
        const code = q.what === "store" || atomic;
        put(`s${t}${r}`, left, Y(r), NAME(q), { f: code ? C.f - 0.5 : C.f, c: `${code || q.what === "load" ? "is-code" : ""} ${here ? "is-strong" : ""}`, start: [left - face * 24, Y(r)] });
        if (answer(q)) put(`a${t}${r}`, x + C.w / 2 - 11, Y(r), answer(q), { a: "end", f: C.f, c: `is-num ${atomic ? (q.ok ? "is-ok" : "is-bad") : ""}`, delay: here ? back : 0 });
        if (!here || q.what === "find" || q.what === "root") return;
        const v = q.v ?? q.high, cx = cellX(list.indexOf(v), list.length), far = [cx, C.cy + (small ? 1 : -1) * (C.cell[1] / 2 + 3)], from = small ? [x - C.w / 2 + 7, C.head - 9] : [inner + face * 3, Y(r)], bend = small ? [(from[0] + far[0]) / 2, C.head - 14] : view === "last" ? [inner + face * 24, C.cy - 30] : [inner + face * 40, C.cy - 44], load = q.what === "load";
        L.push({ k: `f${t}${r}`, t: "line", ...(load ? { x: far[0], y: far[1], x2: from[0], y2: from[1], start: far } : { x: from[0], y: from[1], x2: far[0], y2: far[1], start: from }), q: bend, head: 8, c: bad ? "is-bad" : atomic ? "is-c0" : "is-cur", w: 1.8, time: 0.45, ease: "io", g: 0.1 });
      }));
      board.draw(L, instant);
      show(view === "last" ? [["wrong numbers", over ? list.filter((v) => parent.get(v) !== 0).length : "\u2013"]] : [["trees", roots.size], ["lost connections", ["A", "B"].filter((t) => now && now.done[t] && rootOf(parent, EDGE[t][0]) !== rootOf(parent, EDGE[t][1])).length]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const now = f.i ? rows[f.i - 1] : null, over = f.i === rows.length;
      return view === "last" ? tell(f, now, over) : words(now, over);
    }
    function words(now, over) {
      if (!now) return "Thread A wants to join the trees of 12 and 4, and thread B those of 14 and 7. Of two roots, the larger one always gets the smaller one as its parent.";
      if (now.A && now.B) return "Both threads go up from their nodes to the roots. The root **9** belongs to both of them, and both want to give it a parent.";
      const t = now.A ? "A" : "B", q = now[t], trees = new Set([...now.parent.keys()].map((v) => rootOf(now.parent, v))).size;
      if (q.what === "find") return q.again ? `Thread ${t} must look for the roots once more. From ${EDGE[t][0]}, the way now leads over 9 to ${q.roots[0]}.` : `Thread ${t} goes up from its two nodes and finds the roots ${q.roots[0]} and ${q.roots[1]}.`;
      if (q.what === "swap" && !q.ok) return `Thread ${t} expects that ${q.high} is still its own parent, but it finds a ${q.old}. Nothing changes this time, and the answer is \`false\`.`;
      if (q.what === "store" && q.old !== q.high) { const o = other(t); return `Thread ${t} stores a ${q.low} there as well, which replaces the ${q.old}. A connection is **lost**: ${EDGE[o][0]} and ${EDGE[o][1]} have an edge, but they're now in different trees.`; }
      const join = q.what === "swap" ? `Thread ${t} expects that ${q.high} is still its own parent. This is true, and ${q.high} gets the parent ${q.low}.` : `Thread ${t} stores ${q.low} as the parent of ${q.high}.`;
      return over && trees === 1 ? `${join} There's now a single tree, and both edges are inside of it.` : join;
    }
    function tell(f, now, over) {
      if (!now) return `All trees are joined. Now every node should get the number of its root, which is 0 here. We follow the threads A and B, which belong to the nodes ${OWN.A} and ${OWN.B}.`;
      if (over) return way === "store" ? "The other threads are done as well. They only write to their own nodes, and nobody repairs the **3** in node 6. It should be a 0." : "The other threads are done as well. Since every thread only wrote to its own node, **all numbers are right**.";
      const t = now.A ? "A" : "B", q = now[t];
      if (t === "B") return way === "store" ? "Meanwhile, thread B goes up from node 6. It finds the root 0, stores it in its own node, and is done." : "Meanwhile, thread B goes up from node 6. It finds the root 0 and stores it in its own node.";
      if (q.bad) return "Only now does thread A store the 3 which it loaded before. This value is out of date, but it replaces the 0 in node 6.";
      if (q.what === "root" || (q.what === "store" && f.i > 1)) return "Thread A goes on from there and finds the root as well. It stores the 0 in its own node, and node 7 is right.";
      if (q.what === "store") return "Thread A goes up from node 7. On its way, it makes the path shorter, as in week 15: node 7 gets the parent of its parent.";
      return q.v === 5 ? (way === "store" ? "Thread A wants to do the same at node 6. It loads the parent of node 5, which is 3, but **it hasn't stored this value yet**." : "At node 6, it loads the parent of node 5, which is 3. It doesn't store this value anywhere.") : "Thread A goes up from node 7. This time, it merely looks at the parents on its way.";
    }
    const tabs = () => { turn.el.hidden = view === "last"; up_.el.hidden = view !== "last"; };
    player = film(fig, scenes(), 1000, draw, say);
    const tool = tools(ui);
    turn = tool.toggle("Order", [["A", "A first"], ["same", "At the same time"], ["B", "B first"]], order, (v) => { order = v; change(player, scenes()); });
    up_ = tool.toggle("On the way up", [["store", "Store"], ["look", "Only look"]], way, (v) => { way = v; change(player, scenes()); });
    tabs();
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------------- sweep-levels */
  /* The map of the bonus section, with 64 by 64 crossings: small streets, main roads (each 8th line) and motorways (each 32nd). The
     weights are travel times. A crossing keeps its place on a main road, and the others are moved a little. */
  function motorwayMap(side, seed) {
    const rand = rng(seed), links = [], kinds = [], n = side * side, kind = (line) => (line % 32 === 16 ? 2 : line % 8 === 4 ? 1 : 0), SLOW = [80, 25, 10];
    const link = (a, b, line) => { links.push([a, b, Math.floor((SLOW[kind(line)] * (90 + Math.floor(21 * rand()))) / 10)]); kinds.push(kind(line)); };
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { const v = y * side + x; if (x + 1 < side) link(v, v + 1, y); if (y + 1 < side && (kind(x) || rand() < 0.4)) link(v, v + side, x); }
    const move = (line) => (kind(line) ? 0 : 0.44 * rand() - 0.22), x = range(n, (v) => (v % side) + move(v % side)), y = range(n, (v) => Math.floor(v / side) + move(Math.floor(v / side)));
    return { links, kinds, x, y, kind: range(n, (v) => Math.max(kind(v % side), kind(Math.floor(v / side)))), ...compress(n, links) };
  }
  // A heap of numbers. The distance of a node comes first, and then its number, as in week 18.
  class Queue {
    constructor() { this.a = []; }
    push(dist, v) { const a = this.a, key = dist * 4096 + v; let i = a.length; for (a.push(key); i && a[(i - 1) >> 1] > key; i = (i - 1) >> 1) a[i] = a[(i - 1) >> 1]; a[i] = key; }
    pop() {
      const a = this.a, top = a[0], key = a.pop(), n = a.length;
      if (n) { let i = 0; for (let c = 1; c < n; c = 2 * i + 1) { if (c + 1 < n && a[c + 1] < a[c]) c++; if (a[c] >= key) break; a[i] = a[c]; i = c; } a[i] = key; }
      return [Math.floor(top / 4096), top % 4096];
    }
    get least() { return this.a.length ? Math.floor(this.a[0] / 4096) : Infinity; }
  }
  /* The contraction hierarchy of week 20 for a graph with edges in both directions. `order` says which node goes away next. A shortcut
     is only added if the search for another way (at most 50 nodes) doesn't find one. The result has the edges of each node to its
     neighbours with a higher rank, and the level of each node as in the chapter. */
  function contract(g, order) {
    const near = Array.from({ length: g.n }, () => new Map()), dist = new Float64Array(g.n).fill(Infinity), up = [], level = new Uint8Array(g.n);
    for (let v = 0; v < g.n; v++) for (let e = g.first[v]; e < g.first[v + 1]; e++) near[v].set(g.target[e], g.weight[e]);
    for (const v of order) {
      const list = [...near[v]], add = [];
      list.forEach(([u, a], i) => {
        const others = list.slice(i + 1), far = a + Math.max(0, ...others.map((q) => q[1])), queue = new Queue(), seen = [u];
        dist[u] = 0;
        if (others.length) queue.push(0, u);
        for (let left = 50; left && queue.least <= far; ) {
          const [d, x] = queue.pop();
          if (d !== dist[x]) continue;
          left--;
          near[x].forEach((w, y) => { const long = d + w; if (y === v || long > far || long >= dist[y]) return; if (dist[y] === Infinity) seen.push(y); dist[y] = long; queue.push(long, y); });
        }
        for (const [w, b] of others) if (dist[w] > a + b) add.push([u, w, a + b]);
        for (const x of seen) dist[x] = Infinity;
      });
      up[v] = list;
      for (const [u] of list) { near[u].delete(v); level[u] = Math.max(level[u], level[v] + 1); }
      for (const [a, b, w] of add) if (!(near[a].get(b) <= w)) { near[a].set(b, w); near[b].set(a, w); }
    }
    return { up, level };
  }
  /* The distances from s with a single sweep: a search that only goes up, and then all levels from the highest to the lowest one.
     `climb` has the nodes of the search, each with the node before it. */
  function phast(H, rows, s) {
    const dist = new Float64Array(H.up.length).fill(Infinity), from = new Map([[s, -1]]), queue = new Queue(), climb = [];
    dist[s] = 0;
    queue.push(0, s);
    while (queue.least < Infinity) {
      const [d, v] = queue.pop();
      if (d !== dist[v]) continue;
      climb.push([v, from.get(v)]);
      for (const [w, long] of H.up[v]) if (d + long < dist[w]) { dist[w] = d + long; from.set(w, v); queue.push(dist[w], w); }
    }
    for (const row of rows) for (const v of row) for (const [w, long] of H.up[v]) if (dist[w] + long < dist[v]) dist[v] = dist[w] + long;
    return { dist, climb };
  }

  register("sweep-levels", (fig) => {
    /* The level of each crossing, one letter for each. A program found them with the rules of week 20 (the smallest edge difference is
       next). Here we contract the crossings in the order of these levels. */
    const LEVELS = "FABAGACAEABAHABADBACDAEABACAFABACABAHABFDACAGACBGABACABAFABCDABAACABEBADBAGBFACAECADFABHACBFGACBDFABGBCAECABFABADABCHABACEADGCDAAEADHADFABEADABAFAEAGABCAEACFABDBEACFABAGADAEACBEADAGACABDHAEDACBCAFGCADCABACABCDABAEADEAGABDACBADABEACAEABACABACAEAFBAEACABFABAABGAJABHADFBMCABIABCNABFACBARDAFADGAMADAIAEBOADBPBFDIFABHABAMABDHABAFABCABACDABCDABAFAEABCABDABDACABEBACDABADACACABCECDACABACAEAABCADEBACABAFEADGADBGAFABDABGCAEXABCDABAEACDEABAIACAHACEABCADBCADEABIACBHACAIABAFABAHABAGABAHABAFCAEGAEDCHBAIABAFDABEBAGABDAHABAACABLABACDABEABAEADAFALABCABKADAGABCJACABGABEADBEABAQABCIABCDCABABCADACABGABFACADCABJBCABDCAICABFAHDIABACDABNABCGCABHABACABALABAACDAGAFABDABKABDHABDFABAECABJABAEABAKAFAEABAFBEBHABDIAFABEABGABAACBACABACEABCACABABACABCADABCADABCBADCABAEABCABABACAEACABDABHABCADCFJAGABIADEBDAOBEDIABHABGANBEABHCBLDCHCADBMBCBJAEBKDAJABAFGBADBAEAFABCFACABABACABCDAFABAFABABAGABCDABGABCAFABADBCADABHABCADABAACDAEGADEABADABAEBDAGCDEABDCFABADABCFCADEABDEGACEADAFADAEAFAIACABFABDABCADABCACACABCDBAGAEABCABAFABACABFCABACABADACBDCABCADABABAADACPEABDGABMBDBNBDBQABEABDBSEADBACBNGABIABAUBCAKEABTADHDAGANACAAEABDBACADABCABABACABACABACAEADABACAGABADCBACABCDADABABIACABGABABCABGCBFACABGBCDEABDFEADABCAGAEAFDABHAGAHDEBFACDEFCBFECAGAFDECABACABCEABDACAEAEACABCDABCABFACABGACABDADCABACDABACABCDACABDBAIABAABDBJBAIABADLACBIEADMAEDAHGALIABHACBTBEFABAHJBCAQABDJACDBHDAEABAACBADACHABCADABACABCEADAFABCDABCAFBADABACADAEABACABCDABCABCADABAABDAIDABCEABFCABGABADBCANDEBFABDEDACLABCEABAFABAFDABGABFACAEQABEABCADHABDCABIECAFACBJACFABCAHBGABAMAHBGABAFAIABADACAKABCAGBDEBCAAEABKADCGABAHDABHADAEBCGBCFAJAIABFABKABACABALBCAEBCAFABALABCIADAACABFAEACABDFCABDBCBIAHAFCBAKCADAEBAJABAHCABFEABGAFAHACADAGACABAABDAHBACFAEAJABEFABAFBDAEAGBHCBGABHBIACADABAJADAFAEAGBEFDAEAHCABCAEACBAGABCADABCDABCDACBAHBACABHBACACABCADABDACBDBCDEADACABDEABAABDANBHDCEFBMCABYADAOABIADABRBDACBIAQACHBEABOACASDEAMEACABHAPABAABADBAGABCDACABCDBCBDABHACABEBDACABADABGBACADABABABCDACABAGABACACABAFACEABCAGHBCEADAHGABFABDHAFABCIAECADACABEABCDICDGABAEFABGABCAGABHBAFACABDBACFCABNABCEABAFABECDABKABEBFABGABAHAEAJAGADCABEADAABCAEACADABAJABACABAEABDABJAIABCHABAJADABIABJBDBEBCADAEAHABAIADAABFBGACAIADAEABAGBEAIABCADACHABAGADBIACAHABCDCABGABAKACBIAFANABACAEAFABEABCBFADAEADAJABEACABGCAEACBAFABAEABAKABAEDACDGABDCABDFDCABDAEABCAFBACABCDACBEBDACABAFABCFABACABACADAEADBFABACABCEABAEAEACADAJAGABCABOEBARACEMABIADAEOAHEGDACPCDAHAFCNBCAWBFBRBCDJAECGFBAABCAEBADABCAEACABABACABEACABEADBACABDABCDEABCABACABABABAICBADACABADAGACEABDBFADBFEDAKACHABFDGAFABEADJAEGABFAHACBDACADTAEADABKABAACEAFAMACKCAJBEAIABCJBDFDACAKABADCABIAFAHABALBEAFBEAJAFAHABIAJDAABAFIBHABAEAIACBFABACAIABEABLABCMABAOBDAEABCFADAEADBHBDAGABAMABCADABHABGDACBLABDEAGALCHCAJAKGAFDEBCAJCABKAEDHACBGABCIACBDABAEABABCABGCAFCABAFACEHBCDHADAGABAIBGAHABDIHAGBAFAGABAEABAKABACBEAFDABAFABCABIAECADBCADAEAEBCABDEAFABDCABACABDABCADABCDCABCADABCABCABCBCEAQCADAFADJAEAMAFBIABDACABUDCIDABCNDALBACBMADAOABALDFADEABHEFAABACEADABCABDBCDGDABCABFABCADABACABADACADABACABCEABCDACGACBADABADAEAFACABHABEADEFADCEBFABEDBEADAEACAEABAICABFDCEFABDGABCABFCGDACACDABABADCBACBACHACADABCADBADACAFABACBACADBECBACDACAECABDEABFDABBACBLBCGEAFDNCABIBADOBACHAFBTBCDECDARDCJBHCBVEADGCDAQDABAGBAOBACADABEABCABACDBADEBACDABFACABDABCDBACDABCADBACBACDBACDBACAFABDBACBEBCFABEACABECBACFADGBEDBGCAHIABCABAHAFAGAHDIEADFEDAGBAEADABEBADABACEADBACABDABAGAEAFABCAHABCABADCBAFAEDACBACBACDABCDABFACABDABEACABKBACABHBIEDAPBDFKAFBAGBCMBGAEDFASBACFJBCDCABNEADMBGDAFALGBFABAFAECADAEBADACBDABADBACAFABCABDACBAEDABCDABCABACABCDABCADBACABCDBCAHBADAGACHBEAHACAIGABAEBAFCAEDBAMFCABECBALBFBGCADEDCBAECAFCADADACGBACAFABECDAGDABHBADABCBLABDABCAEBADAKCAIEBAHAEAIAFABEACKEFAACBAIABEDHABJCABFEABJBAHAGABIBCABAFAOCADAEABFDABEBACHBCBADABEABAABCAFBCBADBAEDABIBADFADBAECAHBACABAEIAGCBHABDBACGACDECSABCBAIDEAADAEGBAEACBAFCABFBEAGACBAFBAGBADACABJAFADEBAMBACFABAGCAFEDGAHCABBACAEDABCBAGDCABCABCDACABCBACBACABCACABCAIABDCADEABACABADABCEABAABFAHBAEDGABOBEBJABDLBEBHAGCNAGAHADAKBARBFABJDAEPBACNBMACABHJDECBCDAECABDFABCABAGFEAFABDACABDAFAGCABDACBADBADCBACBAEFAEAFCABDCABAEABFCADEACAGADEHADCHCBGADEAHABCADAFHAIBACEAGACAFACAEBADEABAFABABACAEBADCBAFDCABEDABEBAIABFAGBAEACBAGBACAFABCABAEADAGABCABDAEACA";
    const SIDE = 64, DELTA = 2000, G = motorwayMap(SIDE, 1), N = G.n, LOOKS = 40, letter = (c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ".indexOf(c);
    const H = contract(G, range(N).sort((a, b) => letter(LEVELS[a]) - letter(LEVELS[b]) || a - b)), top = Math.max(...H.level), levels = range(top + 1, (i) => range(N).filter((v) => H.level[v] === top - i));
    let view = "sweep", start = 37 * SIDE + 23, run = null, shown = "", player = null;
    const ui = frame(fig, { title: "A sweep over the levels of a hierarchy", tabs: [["sweep", "One sweep"], ["near", "Near and far"]], tab: view, onTab: (v) => { view = v; change(player, scenes()); } });
    const small = narrow(fig), W = small ? 430 : 860, BH = small ? 262 : 384, board = new Board(ui, W, BH), show = facts(ui.stage);
    const A = small ? { size: 202, x: 5, y: 28, mid: 324, wide: 198, p: 1.9, dot: [1.7, 2.2, 2.7], bead: 1.75 } : { size: 336, x: 30, y: 30, mid: 628, wide: 342, p: 3, dot: [3, 3.7, 4.6], bead: 2.75 };
    const X = (v) => A.x + ((G.x[v] + 0.5) * A.size) / SIDE, Y = (v) => A.y + ((G.y[v] + 0.5) * A.size) / SIDE, px = range(N, (v) => X(v) / W), py = range(N, (v) => Y(v) / BH), size = G.kind.map((k) => A.dot[k] / A.dot[1]), large = size.map((k) => 0.72 * k + (small ? 0.6 : 0.62));
    const palette = ["color-mix(in srgb, var(--fg) 26%, var(--fig))", "color-mix(in srgb, var(--fg) 40%, var(--fig))", "color-mix(in srgb, var(--fg) 58%, var(--fig))", "var(--fg)", ...range(LOOKS, (i) => ramp(i / (LOOKS - 1)))], WHITE = 3;
    const roads = new Lines(board, [["color-mix(in srgb, var(--fg) 17%, var(--fig))", small ? 0.6 : 0.8], ["color-mix(in srgb, var(--fg) 27%, var(--fig))", small ? 1 : 1.6], ["color-mix(in srgb, var(--fg) 42%, var(--fig))", small ? 1.7 : 2.8]], { light: 0 }), way = new Lines(board, [["var(--fg)", small ? 1 : 1.5]], { light: 0.6 });
    const crossings = new Points(board, [0, 0, W, BH], { palette, size: A.dot[1], arc: 0 }), beads = new Points(board, [0, 0, W, BH], { palette, size: A.bead, arc: 0.12 });

    /* Both methods for this start. The rows on the right: for the sweep, a row has the nodes of a level, and for the other search the
       nodes of a round. In each row, the nodes with a small distance are on the left. */
    function calculate() {
      const { dist, climb } = phast(H, levels, start), near = nearFar(G, start, DELTA), far = Math.max(...dist), beads_ = near.visits, look = range(N, (v) => WHITE + 1 + Math.round(((LOOKS - 1) * dist[v]) / far));
      const lay = (rows) => {
        const per = Math.floor(A.wide / A.p), lines = rows.map((r) => Math.ceil(r.length / per)), space = Math.min(small ? 5 : 8, (A.size - A.p * sum(lines)) / (rows.length - 1)), out = { node: [], x: [], y: [], row: [], middle: [], half: [], place: new Map() };
        let y = A.y;
        rows.forEach((r, i) => {
          const list = [...r].sort((a, b) => dist[a] - dist[b]), cols = Math.ceil(list.length / lines[i]);
          list.forEach((v, j) => { const bx = A.mid + (Math.floor(j / lines[i]) - (cols - 1) / 2) * A.p, by = y + (j % lines[i] + 0.5) * A.p; out.node.push(v); out.x.push(bx / W); out.y.push(by / BH); out.row.push(i); out.place.set(v, [bx, by]); });
          out.middle.push(y + (lines[i] * A.p) / 2);
          out.half.push((cols * A.p) / 2);
          y += lines[i] * A.p + space;
        });
        out.end = y - space;
        // Both clouds have the same number of points, so that they can fly to their other places. A point too many has no size.
        out.size = out.node.map(() => 1);
        while (out.node.length < beads_) { out.node.push(start); out.x.push(A.mid / W); out.y.push(A.y / BH); out.row.push(0); out.size.push(0); }
        return out;
      };
      const first = new Int32Array(N).fill(-1);
      near.rounds.forEach((r, i) => { for (const v of r.now) if (first[v] < 0) first[v] = i; });
      run = { dist, climb, look, first, far, id: (run ? run.id : 0) + 1, sweep: { rows: levels, ...lay(levels) }, near: { rows: near.rounds.map((r) => r.now), ...lay(near.rounds.map((r) => r.now)) } };
    }
    const scenes = (again) => {
      if (!run || again) calculate();
      const K = run[view].rows.length, list = [{ k: 0, hold: 4 }];
      if (view === "sweep") { list.push({ k: 0, climb: true, hold: 3.8, time: 2.6 }); for (let k = 1; k <= K; k++) list.push({ k, hold: k < K - 7 ? 0.26 : 0.55, time: 0.3 }); }
      else { const step = Math.ceil(K / 70); for (let k = 1; k < K; k += step) list.push({ k, hold: 0.15, time: 0.15 }); list.push({ k: K, hold: 0.4, time: 0.2 }); }
      return [...list, { k: K, end: true, hold: 6, time: 0.6 }];
    };

    const moment = (k) => 0.05 + 0.03 * k;
    function draw(f, instant) {
      const L = [], put = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: small ? 11.5 : 13, ...m }), R = run[view], K = R.rows.length, phase = f.climb ? "climb" : f.k ? "go" : "start", id = `${view} ${run.id} ${phase}`, climbed = new Map(run.climb.map(([v], i) => [v, i]));
      if (!shown) roads.set({ ends: G.links.flatMap(([a, b]) => [X(a), Y(a), X(b), Y(b)]), kind: G.kinds });
      if (shown !== id) {
        const grey = Array.from(G.kind), beadGrey = R.node.map((v) => G.kind[v]);
        if (phase === "start") { crossings.set({ x: px, y: py, c: grey, size }, { instant: true }); beads.set({ x: R.x, y: R.y, c: beadGrey, size: R.size }, { instant: instant || !shown, time: 1.1 }); }
        else {
          const lit = (v) => view === "sweep" && climbed.has(v), rise = (v) => 0.05 + (0.5 * climbed.get(v)) / run.climb.length;
          const c = phase === "climb" ? (v) => (lit(v) ? WHITE : G.kind[v]) : (v) => run.look[v], at = phase === "climb" ? (v) => (lit(v) ? rise(v) : -1) : (v) => moment(view === "sweep" ? top - H.level[v] : run.first[v]), was = (v) => (phase === "go" && lit(v) ? WHITE : G.kind[v]);
          crossings.set({ x: px, y: py, c: range(N, c), size: phase === "go" ? large : size, at: range(N, at), was: { c: range(N, was), size } }, { instant: true });
          beads.set({ x: R.x, y: R.y, c: R.node.map(c), size: R.size, at: R.node.map((v, i) => (phase === "climb" ? at(v) : moment(R.row[i]))), was: { c: R.node.map(was), size: R.size } }, { instant: true });
          const steps = phase === "climb" ? run.climb.slice(1) : [], both = steps.flatMap(([v, u]) => [[v, u, X(u), Y(u), X(v), Y(v)], [v, u, ...R.place.get(u), ...R.place.get(v)]]);
          way.set({ ends: both.flatMap((q) => q.slice(2)), from: both.map((q) => rise(q[1])), to: both.map((q) => rise(q[0])) });
          board.clock(0);
        }
        if (phase === "start") way.set({ ends: [] });
        shown = id;
      }
      if (phase !== "start") board.clock(f.climb ? 0.72 : moment(f.k - 1) + (f.end ? 0.16 : 0.028), instant ? 0 : (f.time || 0.3) / (player ? player.speeds[player.speedIdx] : 1));
      put("t0", A.x, small ? 12 : 13, "the map", { c: "is-strong", f: 13.5 });
      put("t1", small ? A.mid - A.wide / 2 : 420, small ? 12 : 13, `${small ? "a" : "one"} row for each ${view === "sweep" ? "level" : "round"}`, { c: "is-strong", f: 13.5 });
      if (!small) put("t2", 852, 13, "crossings", { a: "end", f: 13 });
      // The chosen crossing on the map and in its row.
      const [bx, by] = R.place.get(start);
      for (const [k, x, y] of [["s", X(start), Y(start)], ["b", bx, by]]) { L.push({ k: `${k}2`, t: "dot", x, y, r: small ? 5.4 : 7.4, tone: "var(--fg)", c: "is-c7 is-ring", g: 0, z: 0.5 }); }
      // The row of this round.
      const i = Math.max(0, f.k - 1), y = R.middle[i], edge = A.wide / 2 + (small ? 1 : 6), name = view === "sweep" ? `level ${top - i}` : `round ${i + 1}`;
      if (f.k && !f.end) L.push({ k: "line", t: "line", x: A.mid - edge, y, x2: A.mid + edge, y2: y, c: "is-cur", w: small ? 1.4 : 2, g: 0.25, start: [A.mid - edge, y] });
      if (!small) {
        if (f.k && !f.end) { put("l0", A.mid - edge - 8, y, name, { a: "end", c: "is-strong" }); put("l1", A.mid + edge + 8, y, comma(R.rows[i].length), { c: "is-num" }); }
        else { [0, K - 1].forEach((j, n) => { put(`e${n}`, A.mid - edge - 8, clamp(R.middle[j], A.y + 5, A.y + A.size), view === "sweep" ? `level ${top - j}` : `round ${j + 1}`, { a: "end" }); put(`c${n}`, A.mid + edge + 8, clamp(R.middle[j], A.y + 5, A.y + A.size), comma(R.rows[j].length), { c: "is-num" }); }); }
      } else put("l0", A.mid - A.wide / 2, 248, f.k && !f.end ? `${name}: ${plural(R.rows[i].length, "crossing")}` : view === "sweep" ? `level ${top} to level 0` : `${K} rounds`, { c: f.k && !f.end ? "is-strong" : "", f: 12.5 });
      L.push(...nine("p", A.x, A.y, A.size, A.size, "a start on the map"));
      board.draw(L, instant);
      const S_ = run.sweep.rows.length, Q = run.near.rows.length;
      const tell = (on, n) => `${on ? `${f.k} of ` : ""}${n}${small ? "" : " rounds"}`;
      show([["one sweep", tell(view === "sweep", S_)], ["near and far", tell(view === "near", Q)]]);
      ui.setCaption(words(f));
    }
    function words(f) {
      const S_ = run.sweep.rows.length, Q = run.near.rows.length, R = run[view];
      if (view === "sweep") {
        if (f.climb) return `First, a search goes from the chosen crossing to neighbours with a higher rank. Many of its edges are shortcuts, which jump over other crossings. It ends after ${run.climb.length} crossings.`;
        if (!f.k) return "The map has small streets, main roads and motorways. On the right, every point is a crossing, and every row is a level of the hierarchy. The largest levels are at the bottom.";
        if (!f.end) return "Then the sweep goes down, one level in every round. The crossings of a level all get their distances at the same time.";
        return `This only takes **${S_} rounds**, and the last four of them contain ${comma(sum(R.rows.slice(-4).map((r) => r.length)))} of the ${comma(N)} crossings. A search with near and far nodes takes ${Q} rounds on this map.`;
      }
      if (!f.k) return `The search with near and far nodes begins at the same crossing, with \`delta\` = ${comma(DELTA)}. On the right, a row contains the crossings of one round.`;
      if (!f.end) return "The search only goes forward by one road in every round. When the limit moves, many crossings can go on at once, but the rounds soon become small again.";
      const sizes = R.rows.map((r) => r.length).sort((a, b) => a - b);
      return `This search takes **${Q} rounds**, and half of them have at most ${sizes[Q >> 1]} crossings. The sweep only takes ${S_}.`;
    }
    player = film(fig, scenes(), 1000, draw, words);
    board.pick((_, e) => { const [x, y] = board.at(e); start = nearest(range(N, X), range(N, Y), x, y); change(player, scenes(true)); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });
})();
