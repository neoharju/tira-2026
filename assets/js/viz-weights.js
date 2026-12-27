/* Figures for chapter 14: shortest paths. An edge is a pipe, and its weight is the time that the water needs to flow through
   it. The water is equally fast everywhere: it passes one mark of a pipe in one unit of time, so a pipe has as many
   pieces as its weight says. weighted, bellman-ford, dijkstra and floyd-warshall are also on Finnish pages, where the nodes
   have the numbers 1 to 5 and the code is another one. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, reduced } = V;
  const { Board, Points, Lines, Program, inPython, t, tools, facts, graph, film, swap, replay, story, plural, comma, fixed, num, nb, range, rng, ramp, onView, workerStage } = V.kit;
  const FLOORS_WORKER = new URL("floors-worker.js?v=654449e7a0", document.currentScript.src).href;

  const FI = V.lang === "fi";
  const narrow = (fig) => fig.clientWidth < 560;
  const name = (v) => String(t(v, v + 1));
  const mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`;

  // The graph of the chapter. Its nodes have the same places in all figures.
  const EDGES = [[0, 1, 8], [0, 2, 1], [1, 4, 5], [2, 1, 4], [2, 3, 2], [3, 1, 1], [3, 4, 3]];
  const places = (x, y, w, h) => [[x, y], [x + 0.57 * w, y], [x, y + h], [x + 0.57 * w, y + h], [x + w, y + h / 2]];
  const SIDE = [1, -1, 1, 1, -1, -1, -1];      // on which side of its pipe the weight stands

  /* Pipes of glass with water in them. A pipe is { from: [x, y], to: [x, y], weight }, and it has one mark for each unit of its
     weight. set() lays the pipes, and flow() lets water run through some of them: [pipe, colour, start, end] fills a pipe
     while the clock of the board goes from `start` to `end`. A full pipe can get another colour later: [pipe, colour, start, end, true]. */
  class Pipes {
    constructor(board, colours, { wide = 13 } = {}) {
      this.wide = wide; this.board = board; this.colours = colours; this.slim = 0.46 * wide;
      this.bed = new Lines(board, [[mix("var(--vz-edge)", 78), wide + 2.6], [mix("var(--vz-edge)", 15), wide], [mix("var(--fg)", 46, "transparent"), 1.7]], { light: 0 });
      this.water = new Lines(board, colours.map((c) => [c, wide - 3.2]), { fade: 0.3, light: 0.42 });
      this.old = [this.bed.kinds, this.water.kinds];
      this.bed.relook = () => { if (this.list) this.set(this.list); if (this.runs) this.flow(this.runs); };
      this.over = new Lines(board, [["rgb(255 255 255 / .3)", 1.5], ["var(--vz-on)", 1.9]], { light: 0 });
      for (const q of [this.bed, this.water, this.over]) q.set({ ends: [], kind: [], from: [], to: [] });      // the renderer draws them in this order
    }
    // In glass, a pipe is a slim channel with one short piece for each unit of its weight, and it has no arrows.
    get pieces() { const el = this.board.stage, api = window.TiraGPU; return !!(this.bed.stage && api && api.lookOf && api.lookOf(el)); }
    cut(q, fn) {
      const L = Pipes.long(q), side = Math.min(this.slim / 2 + 1, 0.5 * L / q.weight) / L;
      for (let i = 0; i < q.weight; i++) { const a = i / q.weight + side, b = (i + 1) / q.weight - side; fn(Math.min(a, (a + b) / 2), Math.max(b, (a + b) / 2)); }
    }
    // A point of a pipe: u goes from 0 to 1 along it, and v is the distance from its middle line.
    static at({ from: [x, y], to: [x2, y2] }, u, v = 0) {
      const d = Math.hypot(x2 - x, y2 - y) || 1;
      return [x + u * (x2 - x) - (v * (y2 - y)) / d, y + u * (y2 - y) + (v * (x2 - x)) / d];
    }
    static long({ from: [x, y], to: [x2, y2] }) { return Math.hypot(x2 - x, y2 - y); }
    // The small arrows of a pipe, which show its direction and count its weight: two lines for each of them.
    marks(q, fn) {
      const L = Pipes.long(q), h = Math.min(this.wide * 0.31, (0.42 * L) / q.weight), d = (0.5 * h) / L;
      for (let i = 0; i < q.weight; i++) for (const s of [-1, 1]) { const u = (i + 0.5) / q.weight; fn(Pipes.at(q, u - d, s * h), Pipes.at(q, u + d), u); }
    }
    set(list) {
      this.list = list;
      const ends = [], kind = [], put = (p, q, k) => { ends.push(...p, ...q); kind.push(k); };
      this.bed.kinds = this.pieces ? [[mix("var(--vz-edge)", 44), this.slim]] : this.old[0];
      this.water.kinds = this.pieces ? this.colours.map((c) => [c, this.slim]) : this.old[1];
      if (this.pieces) { for (const q of list) this.cut(q, (a, b) => put(Pipes.at(q, a), Pipes.at(q, b), 0)); this.bed.set({ ends, kind }); return; }
      for (const k of [0, 1]) for (const q of list) put(q.from, q.to, k);
      for (const q of list) this.marks(q, (a, b) => put(a, b, 2));
      this.bed.set({ ends, kind });
    }
    flow(list) {
      this.runs = list;
      const W = { ends: [], kind: [], from: [], to: [] }, O = { ends: [], kind: [], from: [], to: [] }, put = (Q, p, q, k, a, z) => { Q.ends.push(...p, ...q); Q.kind.push(k); Q.from.push(a); Q.to.push(z); };
      for (const [i, colour, start, end, again] of list) {
        const q = this.list[i], n = Math.max(1, Math.round(Pipes.long(q) / 5)), when = (u) => start + (end - start) * u, v = -0.24 * this.wide;
        if (this.pieces) { this.cut(q, (a, b) => { put(W, Pipes.at(q, a), Pipes.at(q, b), colour, when(a), when(b)); }); continue; }
        for (let j = 0; j < n; j++) put(W, Pipes.at(q, j / n), Pipes.at(q, (j + 1) / n), colour, when(j / n), when((j + 1) / n));
        if (again) continue;      // another colour in a full pipe: its marks are there already
        put(O, Pipes.at(q, 0.02, v), Pipes.at(q, 0.98, v), 0, start, end);
        this.marks(q, (a, b, u) => put(O, a, b, 1, when(u), when(u)));
      }
      this.water.set(W);
      this.over.set(O);
    }
  }
  /* The common graph with its pipes: the places of its nodes, the pipes of its edges, the heads of the arrows and the weights. */
  function network({ at, weights, r = 27, f = 20, wide = 13, sign = 13 }) {
    const G = graph({ at, edges: EDGES, r, f, directed: true, name }), HEAD = 0.95 * wide;
    const pipe = (e) => { const [a, b] = EDGES[e], l = G.line(a, b), d = Math.hypot(l.x2 - l.x, l.y2 - l.y), z = 1 - (0.62 * HEAD) / d; return { from: [l.x, l.y], to: [l.x + z * (l.x2 - l.x), l.y + z * (l.y2 - l.y)], tip: [l.x2 + (3 * (l.x2 - l.x)) / d, l.y2 + (3 * (l.y2 - l.y)) / d], weight: weights[e] }; };
    return {
      G, pipe, pipes: () => EDGES.map((_, e) => pipe(e)),
      heads: (look = () => "") => EDGES.map((_, e) => { const { to, tip } = pipe(e); return { k: `h${e}`, t: "line", x: to[0], y: to[1], x2: tip[0], y2: tip[1], head: 1.3 * HEAD, c: look(e), g: 0 }; }),
      signs: (look = () => ({})) => EDGES.map((_, e) => { const [x, y] = Pipes.at(pipe(e), 0.5, -SIDE[e] * (wide / 2 + sign + 1.5)); return { k: `w${e}`, t: "dot", x, y, r: sign, s: String(weights[e]), f: 14, g: 0, z: 0.5, ...look(e) }; }),
    };
  }

  // The names of the start and the end, which the reader can drag to another node.
  const flag = (k, [x, y]) => {
    const first = k === "start";
    return [{ k, t: "cell", x, y, w: 46, h: 20, r: 7, c: `is-grab ${first ? "is-cur" : "is-ok"}`, g: 0.03, z: 1.2, say: first ? t("the start, can be moved", "alku, voi siirtää") : t("the end, can be moved", "loppu, voi siirtää") }, { k: `${k}-t`, t: "text", x, y: y - 1, s: first ? t("start", "alku") : t("end", "loppu"), f: 12.5, c: "is-strong" }];
  };
  /* The two ends of a way over a map of the size W × H, with their names. A name stands above its point, or below it if the
     way goes up from there. `points` has the places on the way, and without a way it has only the start. */
  function ends(points, W, H, both) {
    const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))], n = points.length - 1, near = both && Math.hypot(at(0)[0] - at(n)[0], at(0)[1] - at(n)[1]) < 58;
    return (both ? ["start", "end"] : ["start"]).flatMap((k) => {
      const [x, y] = at(k === "start" ? 0 : n), far = points.map((_, i) => at(k === "start" ? i : n - i)).find((p) => Math.hypot(p[0] - x, p[1] - y) > 15) || [x, y], other = at(k === "start" ? n : 0)[1];
      const low = near ? y > other || (y === other && k === "end") : y < 40 || (both && y < H - 46 && far[1] < y - 0.7 * Math.abs(far[0] - x) - 1);
      return [{ k: `o${k}`, t: "dot", x, y, r: 6.5, c: `${k === "start" ? "is-cur" : "is-ok"} is-f`, g: 0.3, z: 0.6 }, ...flag(k, [Math.max(26, Math.min(W - 26, x)), y + (low ? 20 : -20)])];
    });
  }
  const way = (path) => path.map(name).join(" → "), sum = (list) => list.reduce((a, b) => a + b, 0);
  const nearest = (at, x, y) => at.reduce((best, p, v) => (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(at[best][0] - x, at[best][1] - y) ? v : best), 0);
  // All paths between two nodes, those with the fewest edges first. The graph has no cycles, so there are only a few.
  function allPaths(from, to, weights) {
    const out = [];
    (function go(path) { const v = path[path.length - 1]; if (v === to) out.push(path); else EDGES.forEach(([a, b]) => { if (a === v) go([...path, b]); }); })([from]);
    return out.map((path) => { const w = path.slice(1).map((b, i) => weights[EDGES.findIndex((e) => e[0] === path[i] && e[1] === b)]); return { path, w, length: sum(w) }; }).sort((p, q) => p.w.length - q.w.length || p.length - q.length);
  }

  /* The reader changes a weight with the slider, or drags its sign up or down. `changed` runs after each change. */
  function weightTool(T, weights, changed) {
    let edge = 0, held = null, used = false;
    const both = (e) => `${name(EDGES[e][0])} → ${name(EDGES[e][1])}`, label = () => t(`Weight of ${both(edge)}`, `Kaaren ${both(edge)} paino`);
    const slider = T.slider(label(), { min: 1, max: 20, value: weights[0] }, (v) => { weights[edge] = v; used = true; fresh(); changed(); });
    const again = T.button(t("Original weights", "Alkuperäiset painot"), () => { EDGES.forEach((e, i) => { weights[i] = e[2]; }); slider.set(weights[edge]); used = false; fresh(); changed(true); });
    const fresh = () => { again.disabled = EDGES.every((e, i) => e[2] === weights[i]); };
    fresh();
    return {
      parts: [slider.el, again],
      sign: (e) => ({ c: `is-grab ${used && e === edge ? "is-cur" : ""}`, z: 0.8, say: t(`weight of the edge ${both(e)}: ${weights[e]}`, `kaaren ${both(e)} paino: ${weights[e]}`) }),
      drag(key, y, phase) {
        const e = +key.slice(1);
        if (phase === "start") { held = { y, w: weights[e] }; edge = e; used = true; slider.el.querySelector(".viz-label").textContent = label(); slider.input.setAttribute("aria-label", label()); slider.set(weights[e]); return true; }
        const w = Math.max(1, Math.min(20, held.w + Math.round((held.y - y) / 8)));
        if (w !== weights[e]) { weights[e] = w; slider.set(w); fresh(); changed(); }
        return false;
      },
    };
  }

  /* --------------------------------------------------- edges with a weight */
  register("weighted", (fig, { mode }) => {
    if (mode !== "explore") { still(fig, mode === "example"); return; }
    const small = narrow(fig), W = small ? 430 : 780, ROW = small ? 262 : 292, STEP = 38, X0 = small ? 26 : 84, LONG = small ? 338 : 560;
    const weights = EDGES.map((e) => e[2]), at = small ? places(62, 58, 304, 136) : places(155, 56, 470, 160);
    const N = network({ at, weights, ...(small ? { r: 23, f: 18, wide: 11.5, sign: 12.5 } : { r: 26 }) }), { G } = N, R = small ? 23 : 26;
    const ui = frame(fig, { title: t("The shortest path between two nodes", "Mikä polku on lyhin?") });
    const board = new Board(ui, W, ROW + 3 * STEP + 20), show = facts(ui.stage), pipes = new Pipes(board, [mix("var(--vz-cur)", 62), "var(--vz-ok)"], { wide: small ? 11.5 : 13 });
    let from = 0, to = 1, run = 0, own = null;      // `own` is the tool for the weights
    const spot = (v) => { const [x, y] = at[v]; return small ? [x, y + (v === 2 || v === 3 ? 1 : -1) * (R + 13)] : v === 1 ? [x, y - R - 14] : v === 3 ? [x, y + R + 14] : [x + (v === 4 ? 1 : -1) * (R + 30), y]; };

    // With `race`, the water begins at the start. Before that, `empty` draws the pipes without the result.
    function draw(race, empty = false) {
      if (race) draw(false, true);
      const list = allPaths(from, to, weights), T = Math.max(1, ...list.map((p) => p.length)), least = Math.min(...list.map((p) => p.length)), unit = LONG / Math.max(8, T), tau = Math.min(0.32, 2.6 / T), late = (time) => (race ? time * tau : 0);
      const pieces = [], water = [], green = [], L = [], used = new Map(), best = new Set(), top = ROW + ((4 - list.length) * STEP) / 2;
      const r = Math.min(11, Math.min(...list.flatMap((p) => p.w)) * unit * 0.5 - 1.5), named = r >= 7.5;      // very short pieces have small joints without a name
      list.forEach((p, i) => {
        const y = top + i * STEP, first = p.length === least, won = first && !empty;
        let x = X0, time = 0;
        p.w.forEach((w, j) => {
          const x2 = x + w * unit, k = EDGES.length + pieces.length;
          pieces.push({ from: [x, y], to: [x2, y], weight: w });
          water.push([k, 0, time, time + w]);
          if (first) { green.push([k, 1, least, least, true]); best.add(G.find(p.path[j], p.path[j + 1])); }
          if (w * unit > 9 * String(w).length) L.push({ k: `l${i}-${j}`, t: "text", x: (x + x2) / 2, y: y - 16, s: String(w), f: 13, c: won ? "is-num is-ok" : "is-num", delay: late(won ? least : 0) });
          x = x2; time += w;
        });
        p.path.forEach((v, j) => { const x1 = X0 + sum(p.w.slice(0, j)) * unit; L.push({ k: `j${i}-${j}`, t: "dot", x: x1, y, r: Math.max(3.5, r), s: named ? name(v) : "", f: Math.min(13, 1.5 * r), c: v === from ? "is-cur is-f" : v === to ? (won ? "is-ok is-f" : "is-ok") : "", g: 0, z: 0.4, delay: v === to ? late(p.length) : 0 }); });
        if (!empty) L.push({ k: `s${i}`, t: "text", x: x + Math.max(8, r + 6), y, s: `= ${p.length}`, a: "start", f: won ? 18 : 16, c: `is-num ${won ? "is-ok" : ""}`, delay: late(p.length) });
      });
      // The water comes to the nodes in the order of their distances, as in Dijkstra's algorithm.
      const dist = at.map((_, v) => Math.min(...allPaths(from, v, weights).map((p) => p.length)));
      for (const p of list) p.path.slice(1).forEach((b, j) => used.set(G.find(p.path[j], b), dist[p.path[j]]));
      for (const [e, start] of used) water.push([e, 0, start, start + weights[e]]);
      for (const e of best) green.push([e, 1, least, least, true]);
      pipes.set([...N.pipes(), ...pieces]);
      pipes.flow([...water, ...green]);
      board.draw([
        ...N.heads((e) => (empty ? "" : best.has(e) ? "is-ok" : used.has(e) ? "is-cur" : "")).map((q, e) => ({ ...q, delay: best.has(e) ? late(least) : used.has(e) ? late(used.get(e) + weights[e]) : 0, o: best.has(e) || !used.has(e) ? 1 : 0.6 })),
        ...G.nodes((v) => ({ c: `is-pick ${v === from ? "is-cur is-f" : v === to && list.length ? (empty ? "is-ok" : "is-ok is-f") : ""}`, g: v === from || (v === to && list.length && !empty) ? 0.25 : 0, z: 0.5, delay: v === to ? late(least) : 0, say: `${t("node", "solmu")} ${name(v)}` })),
        ...N.signs(own.sign),
        ...flag("start", spot(from)), ...flag("end", spot(to)), ...L], !race);
      board.clock(race || empty ? 0 : T + 2, 0);
      if (empty) return;
      if (race) board.clock(T + 2, (T + 2) * tau);
      const won = list.filter((p) => p.length === least);
      show([[t("length", "pituus"), list.length ? least : "–", list.length ? "is-ok" : ""], [t("edges", "kaaria"), list.length ? [...new Set(won.map((p) => p.w.length))].join(", ") : "–"]]);
      ui.setCaption(say(list, won));
    }
    function say(list, won) {
      const a = name(from), b = name(to);
      if (!list.length) return t(`There's no path from ${a} to ${b}, since the water can only flow in the direction of the arrows.`, `Solmusta ${a} ei ole polkua solmuun ${b}, koska vesi voi virrata vain nuolten suuntaan.`);
      if (list.length === 1) return t(`There's only one path from ${a} to ${b}. It has the length ${added(won[0])}.`, `Solmusta ${a} solmuun ${b} on vain yksi polku, ja sen pituus on ${added(won[0])}.`);
      if (won.length > 1) return t(`There are **${["two", "three", "four"][won.length - 2]} shortest paths** now. The water arrives at node ${b} along ${won.length === 2 ? "both" : "all"} of them at the same time.`, `Nyt ${["kaksi", "kolme", "neljä"][won.length - 2]} polkua on yhtä lyhyitä, ja vesi tulee niitä pitkin solmuun ${b} yhtä aikaa.`);
      const path = `**${nb(way(won[0].path))}**`;
      return run ? t(`The first water to arrive at node ${b} comes along the path ${path}, which has the length ${added(won[0])}.`, `Vesi tulee solmuun ${b} ensin polkua ${path} pitkin. Tämän polun pituus on ${added(won[0])}.`)
        : t(`The edges are pipes, and the water needs one unit of time for every mark. It first arrives at node ${b} along the path ${path}. You can click on another node or drag a weight.`, `Putken jokainen merkki on yksi aikayksikkö. Vesi tulee solmuun ${b} ensin polkua ${path} pitkin. Voit klikata toista solmua tai raahata painoa.`);
    }
    const added = (p) => (p.w.length > 1 ? nb(`${p.w.join(" + ")} = ${p.length}`) : String(p.length));

    own = weightTool(tools(ui), weights, (again) => { run++; draw(!!again && !reduced.matches); });
    board.pick((key) => { const v = +key.slice(1); if (key[0] !== "n" || v === from || v === to) return; to = v; run++; draw(!reduced.matches); });
    board.drag((key, x, y, phase) => {
      run++;
      if (key[0] === "w") { if (own.drag(key, y, phase)) draw(false); return; }
      const v = nearest(at, x, y);
      if (phase !== "move" || v === from || v === to) return;
      if (key === "start") from = v; else to = v;
      draw(false);
    });
    draw(false);
    onView(fig, () => setTimeout(() => { if (!run && !reduced.matches) draw(true); }, 700));
  });
  /* ------------------------------------------------------- Bellman–Ford */
  register("bellman-ford", (fig) => {
    const small = narrow(fig), W = small ? 430 : 780, R = small ? 21 : 25, wide = small ? 11 : 13, NODES = 5, ROUNDS = NODES - 1;
    const at = small ? places(66, 62, 262, 134) : places(152, 64, 448, 152), weights = EDGES.map((e) => e[2]);
    const N = network({ at, weights, r: R, f: small ? 17 : 19, wide, sign: small ? 12 : 13 }), { G } = N, TITLE = { rounds: t("Bellman–Ford, edge by edge", "Saadaanko kaaren avulla lyhyempi polku?"), cycle: t("The effect of a negative cycle", "Mitä negatiivinen sykli tekee?") };
    const ui = frame(fig, { title: TITLE.rounds, split: true, tabs: [["rounds", t("Round after round", "Kierroksittain")], ["cycle", t("A negative cycle", "Negatiivinen sykli")]], tab: "rounds", onTab(key) { view = key; see(); replay(player, make()); } });
    const HEAD = small ? 296 : 292, LINE = 23, board = new Board(ui, W, HEAD + (small ? 134 : 122));
    const pipes = new Pipes(board, [mix("var(--vz-cur)", 55), "var(--vz-cur)", "var(--vz-ok)"], { wide });
    const program = new Program(ui, {
      cpp: `
std::vector<long long> distance(n, infinity);  §start
distance[start] = 0;  §start
for (int round = 1; round < n; round++) {  §round
    for (auto [a, b, weight] : edges) {  §edge,round
        if (distance[a] != infinity && distance[a] + weight < distance[b]) {  §edge,round
            distance[b] = distance[a] + weight;  §change
        }
    }
}`,
      python: FI ? `
for _ in range(num_rounds):  §round
    for edge in self.edges:  §round
        node_a, node_b, weight = edge  §edge,round
        new_distance = distances[node_a] + weight  §edge,round
        if new_distance < distances[node_b]:  §edge,round
            print("update", node_a, node_b, new_distance)  §change
            distances[node_b] = new_distance  §change` : `
distance = [infinity] * n  §start
distance[start] = 0  §start
for round in range(1, n):  §round
    for a, b, weight in edges:  §edge,round
        if distance[a] != infinity and distance[a] + weight < distance[b]:  §edge,round
            distance[b] = distance[a] + weight  §change`,
    });
    let view = "rounds", turned = false, player = null;
    const show = (d) => (d === Infinity ? "∞" : num(d));

    /* ------------------------------ round after round */
    // The algorithm of the chapter. Each step has everything that the picture needs.
    function rounds() {
      const order = range(EDGES.length, (i) => (turned ? EDGES.length - 1 - i : i)), d = at.map((_, v) => (v ? Infinity : 0)), old = at.map(() => []), by = at.map(() => -1), table = range(ROUNDS, () => []);
      const now = (more) => ({ order, d: [...d], old: old.map((q) => [...q]), by: [...by], table: table.map((q) => [...q]), ...more }), F = [now({ p: "start", ms: 2600 })];
      for (let round = 1; round <= ROUNDS; round++) {
        const steps = [];
        for (const e of order) {
          const [a, b, w] = EDGES[e], was = d[b], sum = d[a] + w, yes = sum < was;
          if (yes) { if (was < Infinity) old[b].push(was); d[b] = sum; by[b] = e; }
          table[round - 1][e] = yes ? sum : null;
          steps.push(now({ p: "edge", round, e, sum: `${show(d[a])} + ${w}`, was, yes, first: steps.length + 7 * (round - 1), ms: yes ? [2600, 2200, 1900][steps.length + 7 * (round - 1)] || (round > 1 ? 1300 : 1700) : round > 1 ? 420 : d[a] === Infinity ? 800 : 1500 }));
        }
        if (steps.some((q) => q.yes)) F.push(...steps); else { F.push(now({ p: "sweep", round, ms: 3400 })); break; }
      }
      return [...F, now({ p: "end", round: 0, paper: true })];
    }
    const badge = (v) => { const [x, y] = at[v], far = R + (small ? 25 : 32); return small ? (v === 4 ? [x + far, y] : [x, y + (v < 2 ? -1 : 1) * (R + 17)]) : v === 1 ? [x, y - R - 19] : v === 3 ? [x + far - 1, y + 16] : [x + (v === 4 ? far : -far), y]; };
    // Where the earlier distances of a node stand: the last one is next to the present distance.
    function aside(v, old) {
      const [x, y] = badge(v), out = [];
      let far = small ? 20 : 24;
      [...old].reverse().forEach((d, i) => { const w = 9 * show(d).length; out.unshift(small && v === 4 ? [x, y - 25 - 17 * i] : [x + (v === 2 && !small ? -1 : 1) * (far + 7 + w / 2), y]); far += w + 7; });
      return out;
    }
    const COL = small ? 53 : 97, X = (i) => (small ? 60 : 98) + COL * (i + 0.5) - (small ? 5 : 0), Y = (round) => HEAD + (small ? 40 : 34) + LINE * (round - 1);
    function drawRounds(f, instant) {
      const L = [], end = f.p === "end", e = f.p === "edge" ? f.e : -1, late = (x) => (instant ? 0 : x), signs = N.signs(), [a, b] = e < 0 ? [-1, -1] : EDGES[e];
      // Water stands in the pipes of the best paths that we know now, and it runs through the present edge.
      const own = f.by.filter((q) => q >= 0 && q !== e);
      pipes.flow([...own.map((q) => [q, end ? 2 : 0, -1, -1]), ...(e >= 0 && f.d[a] < Infinity ? [[e, f.yes ? 1 : 0, 0, 1]] : [])]);
      board.clock(end || instant ? 3 : 0, 0);
      if (!end && !instant) board.clock(3, 1.5);
      L.push(...N.heads((q) => (own.includes(q) ? (end ? "is-ok" : "is-cur") : q === e ? "is-cur" : "")), ...G.nodes((v) => ({ c: v === a ? "is-cur is-f" : v === b ? (f.yes ? "is-ok" : "is-cur") : "", g: v === a ? 0.2 : 0, z: 0.5 })));
      L.push(...signs.map((q, i) => (i === e ? null : { ...q, c: end && own.includes(i) ? "is-ok" : "" })).filter(Boolean));
      at.forEach((_, v) => {
        const [x, y] = badge(v), hit = v === b && f.yes;
        L.push({ k: `b${v}`, t: "cell", x, y, w: small ? 40 : 48, h: small ? 24 : 28, r: 8, s: show(f.d[v]), f: small ? 15 : 17, c: `is-mono ${end ? "is-ok" : hit ? "is-ok is-f" : v === a || v === b ? "is-cur" : ""}`, g: hit ? 0.2 : 0, z: 0.6, delay: hit ? late(0.75) : 0 });
        const spots = aside(v, f.old[v]);
        f.old[v].forEach((d, i) => { const [p, q] = spots[i], w = 4.6 * String(d).length + 2, more = { start: badge(v), delay: hit && i === f.old[v].length - 1 ? late(0.6) : 0 }; L.push({ k: `o${v}-${i}`, t: "text", x: p, y: q, s: String(d), f: small ? 13 : 14.5, c: "is-code", ...more }, { k: `x${v}-${i}`, t: "line", x: p - w, y: q + 4, x2: p + w, y2: q - 4, c: "is-bad", g: 0, ...more, start: null }); });
      });
      if (e >= 0) {      // the weight on the edge becomes a part of the comparison
        const s = `${f.sum} ${f.yes ? "<" : "≥"} ${show(f.was)}`, w = 8.4 * s.length + 20, { x, y: y1 } = signs[e], X1 = small ? W : [0, 4].includes(e) ? x : [1, 3].includes(e) ? x + 13 - w / 2 : x - 13 + w / 2, y = small ? 25 : y1, [p, q] = badge(b);
        const px = Math.max(w / 2 + 3, Math.min(W - w / 2 - 3, X1));
        L.push({ k: `s${e}`, t: "cell", x: px, y, w, h: 28, r: 14, s, f: small ? 13.5 : 14.5, c: `is-mono ${f.yes ? "is-ok" : "is-cur"}`, g: 0.08, z: 1 });
        if (f.yes) L.push({ k: `fly${f.first}`, t: "cell", x: p, y: q, w: small ? 40 : 48, h: small ? 24 : 28, r: 8, s: show(f.d[b]), f: small ? 15 : 17, c: "is-mono is-ok is-f", start: [px, y], time: 0.5, ease: "io", delay: late(0.35), g: 0.2, z: 1.2 });
      }
      // The list of the edges, and below it one line for each round.
      const row = f.p === "sweep" || e >= 0 ? f.round : 0;
      if (row) L.push({ k: "row", t: "area", x: 6, y: Y(row) - LINE / 2 + 0.5, w: W - 12, h: LINE - 1, r: 6, c: "is-cur is-soft" });
      L.push(small ? { k: "edges", t: "text", x: 9, y: HEAD + 10, s: t("round", "kierros"), a: "start", f: 12 } : { k: "edges", t: "text", x: 12, y: HEAD, s: "edges", a: "start", f: 14, c: "is-code" });
      f.order.forEach((q, i) => {
        const [u, v, w] = EDGES[q], on = q === e, x = X(i), y = small ? HEAD - 1 : HEAD;
        L.push({ k: `c${q}`, t: "cell", x, y, w: COL - 7, h: small ? 42 : 32, r: 8, s: "", c: on ? "is-cur" : "", g: on ? 0.12 : 0, z: 0.4 },
          { k: `ct${q}`, t: "text", x: small ? x : x - 14, y: small ? y - 10 : y, s: small ? `${name(u)}→${name(v)}` : `${name(u)} → ${name(v)}`, f: small ? 13 : 14.5, c: "is-strong" }, { k: `cw${q}`, t: "dot", x: small ? x : x + 28, y: small ? y + 9 : y, r: small ? 9 : 10.5, s: String(w), f: 12.5, c: on ? "is-cur is-f" : "", g: 0, z: 0.6 });
      });
      range(ROUNDS, (i) => i + 1).forEach((round) => {
        const y = Y(round), used = f.table[round - 1].length > 0;
        L.push({ k: `r${round}`, t: "text", x: small ? 9 : 12, y, s: small ? String(round) : t(`round ${round}`, `kierros ${round}`), a: "start", f: 13, c: round === row ? "is-cur" : used ? "is-strong" : "", o: round === row || used ? 1 : 0.6 });
        f.order.forEach((q, i) => {
          const v = f.table[round - 1][q];
          if (v === undefined) return;
          const wait = f.p === "sweep" && round === row ? late(0.25 + 0.28 * i) : round === row && q === e ? late(0.8) : 0, print = FI && !small;
          if (v === null) L.push({ k: `m${round}-${q}`, t: "dot", x: X(i), y, r: 2.6, g: 0, z: 0.1, c: "is-c7", delay: wait });
          else L.push({ k: `v${round}-${q}`, t: "cell", x: X(i), y, w: print ? COL - 5 : small ? 34 : 40, h: LINE - 4, r: 6, s: print ? `update ${name(EDGES[q][0])} ${name(EDGES[q][1])} ${v}` : String(v), f: print ? (v > 9 ? 10.7 : 11.5) : 13, c: "is-mono is-ok", delay: wait, g: 0, z: 0.3 });
        });
      });
      board.draw(L, instant);
      program.set(...(f.p === "start" ? ["start"] : f.p === "sweep" ? ["round"] : e >= 0 ? ["edge", ...(f.yes ? ["change"] : [])] : []));
      ui.setCaption(sayRounds(f));
    }
    function sayRounds(f) {
      const list = (xs) => `${xs.slice(0, -1).join(", ")} ${t("and", "ja")} ${xs[xs.length - 1]}`;
      if (f.p === "start") return t("Node 0 has the distance 0. We haven't found a path to any other node yet, which makes all of their distances **infinite**.", "Alussa tiedetään vain solmun 1 etäisyys. Muihin solmuihin ei ole vielä löytynyt polkua, joten niiden etäisyys on **ääretön**.");
      if (f.p === "sweep") return f.round < ROUNDS ? t(`Round ${f.round} goes through the same edges again, and **nothing changes**. The later rounds would be no different, which means that we can stop.`, `Kierros ${f.round} käy samat kaaret läpi uudestaan, eikä **mikään muutu**. Silloin mikään ei muutu myöhemminkään, joten voitaisiin lopettaa.`)
        : t(`Round ${f.round} is the last one. It doesn't change anything.`, `Kierroksella ${f.round} mikään ei enää muutu.`);
      if (f.p === "end") return turned ? t(`When we go through the edges backwards, it takes **three rounds** until all distances are right.`, `Kun kaaret ovat käänteisessä järjestyksessä, etäisyydet ${list(f.d)} ovat oikein vasta **kolmen kierroksen** jälkeen.`)
        : t(`The edges happen to be in a good order: all distances were right after just **one round**. You can also go through the edges backwards.`, `Etäisyydet ovat ${list(f.d)}. Ne olivat oikein jo **yhden kierroksen** jälkeen, koska kaaret ovat hyvässä järjestyksessä.`);
      const [a, b, w] = EDGES[f.e], A = name(a), B = name(b), d = f.d[a];
      // One text for each stretch of edges.
      const open = d < Infinity, en = turned ? (f.round === 1 ? (open ? "Only the last two edges begin at node 0. They give us a **first path** to the nodes 2 and 1." : "The first five edges don't help us yet, since we haven't found a path to the nodes at which they begin.")
        : f.round === 2 ? "Now that we know the distances of the nodes 1 and 2, the same edges take us further. We find a **first path** to the nodes 3 and 4." : "In round 3, the nodes 4 and 1 still get a **shorter path**, both times through node 3.")
        : f.e < 3 ? "We go through the edges one by one. The first three give us a **first path** to the nodes 1, 2 and 4." : f.e === 3 ? `Through node ${A}, we can get to node ${B} with a length of only ${nb(`${d} + ${w} = ${d + w}`)}. This is **less than ${f.was}** and becomes the new distance.`
          : "The last three edges lead to node 3 and from there to the nodes 1 and 4, again on a **shorter path** than before.";
      if (!open) return t(en, `Solmuun ${A} ei ole vielä löytynyt polkua, joten kaaresta ei ole nyt hyötyä.`);
      if (!f.yes) return t(en, `Solmun ${A} kautta polku solmuun ${B} on pituudeltaan ${nb(`${d} + ${w} = ${d + w}`)}. Se ei ole pienempi kuin ${f.was}, joten mikään ei muutu.`);
      return t(en, f.was === Infinity ? `Kaarta pitkin päästään solmusta ${A} solmuun ${B}, ja pituus on ${nb(`${d} + ${w} = ${d + w}`)}. Tämä on **ensimmäinen polku** solmuun ${B}.`
        : `Solmun ${A} kautta polku solmuun ${B} on pituudeltaan ${nb(`${d} + ${w} = ${d + w}`)}. Se on **pienempi kuin ${f.was}**, joten se on uusi etäisyys.`);
    }

    /* ------------------------------ a negative cycle */
    const HILLS = [[0, 1, 1], [1, 2, 1], [2, 1, -2], [1, 3, 1]], KIND = ["is-c7", "is-c0", "is-c1", "is-c2"], SHOWN = small ? 6 : 7, LAST = 3;      // 4 nodes, so 3 rounds are enough without a negative cycle
    const hillAt = small ? [[62, 88], [160, 88], [286, 36], [286, 134]] : [[62, 176], [186, 176], [318, 92], [318, 260]];
    let back = -2, fall = [], hurry = false;      // after a change of the weight, the new stairs are there at once
    // The distances after each round, and what each round has changed.
    function falling(n) {
      const d = [0, Infinity, Infinity, Infinity], out = [{ d: [...d], changed: [] }];
      for (let round = 1; round <= n; round++) { const changed = []; for (const [a, b, w] of HILLS.map((q, i) => (i === 2 ? [2, 1, back] : q))) if (d[a] + w < d[b]) { d[b] = d[a] + w; changed.push(b); } out.push({ d: [...d], changed }); }
      return out;
    }
    const cycle = (n = LAST + 1) => { fall = falling(n + 40); return range(n + 1, (round) => ({ p: "cycle", round, ms: round ? 2500 : 3000, paper: round === n })); };
    function drawCycle(f, instant) {
      const L = [], { round } = f, now = fall[round], H = graph({ at: hillAt, edges: HILLS.map((q, i) => (i === 2 ? [2, 1, back] : q)), r: R, f: small ? 17 : 19, directed: true, name }), late = (i) => (instant || hurry ? 0 : 0.36 * i), when = [0, 2, 1, 3], stopped = round > 1 && !now.changed.length;
      L.push(...H.edges(() => ({ o: 1 })));
      if (round && !stopped) L.push(...H.way(`g${round}-`, HILLS.map((q) => [q[0], q[1]]), (i) => ({ delay: late(i), time: 0.36, ease: "lin" })));
      L.push(...H.nodes((v) => ({ c: v ? KIND[v] : "", g: 0, z: 0.5 })));
      HILLS.forEach(([a, b], e) => {      // a weight stands on the outer side of its edge
        const [x, y] = H.line(a, b).mid, dx = hillAt[b][0] - hillAt[a][0], dy = hillAt[b][1] - hillAt[a][1], d = Math.hypot(dx, dy), far = (small ? 15 : 17) * (e === 0 ? 1 : -1), w = e === 2 ? back : 1;
        L.push({ k: `w${e}`, t: "dot", x: x + (dy * far) / d, y: y - (dx * far) / d, r: small ? 12 : 13, s: num(w), f: 14, c: w < 0 ? "is-bad" : "", g: 0, z: 0.6 });
      });
      hillAt.forEach(([x, y], v) => { const right = small && v > 1, hit = now.changed.includes(v); L.push({ k: `b${v}`, t: "cell", x: right ? x + R + 26 : x, y: right ? y : y + (v < 3 ? -1 : 1) * (R + (small ? 16 : 19)), w: small ? 40 : 48, h: small ? 24 : 28, r: 8, s: show(now.d[v]), f: small ? 15 : 17, c: `is-mono ${v ? KIND[v] : ""} ${hit ? "is-f" : ""}`, g: hit ? 0.12 : 0, z: 0.6, delay: hit ? late(when[v] + 1) : 0 }); });
      // The stairs: one step for each round. If they become too long, the whole staircase moves up like an escalator.
      const X0 = small ? 46 : 428, TOP = small ? 198 : 44, TALL = small ? 186 : 244, STEP = small ? 50 : 39, from = Math.max(0, round - SHOWN), all = fall.slice(from + 1, round + 1).flatMap((q) => q.d.slice(1)), high = Math.max(...all, round > SHOWN ? -99 : 2), low = Math.min(high - 6, ...all), unit = TALL / (high - low + 0.6), X = (r) => X0 + STEP * (r - from - 0.5), YY = (d) => TOP + unit * (high - d + 0.3);
      if (round > LAST) L.push({ k: "late", t: "area", x: Math.max(X0, X(LAST) + STEP / 2), y: TOP - 4, w: X0 + SHOWN * STEP - Math.max(X0, X(LAST) + STEP / 2), h: TALL + 8, r: 8, c: `${stopped ? "is-ok" : "is-bad"} is-soft` }, { k: "still", t: "text", x: X0 + SHOWN * STEP - 2, y: TOP - 20, s: stopped ? t("nothing changes", "mikään ei muutu") : t("still changes", "muuttuu yhä"), a: "end", f: 13, c: stopped ? "is-ok" : "is-bad", delay: round === LAST + 1 ? late(3) : 0 });
      const every = unit > 15 ? 1 : unit > 7 ? 2 : 5, same = now.d[2] === now.d[3];
      for (let d = Math.ceil(low); d <= high; d++) if (d % every === 0) L.push({ k: `g${d}`, t: "line", x: X0, y: YY(d), x2: X0 + SHOWN * STEP, y2: YY(d), c: "is-hair is-grid" }, { k: `y${d}`, t: "text", x: X0 - 9, y: YY(d), s: num(d), a: "end", c: "is-tick", f: 11.5 });
      range(SHOWN, (i) => from + 1 + i).forEach((r) => L.push({ k: `x${r}`, t: "text", x: X(r), y: TOP + TALL + 18, s: String(r), f: 13, c: r === round ? "is-cur" : r > round ? "" : "is-strong", o: r > round ? 0.6 : 1 }));
      L.push({ k: "xn", t: "text", x: X0 - 9, y: TOP + TALL + 18, s: t("round", "kierros"), a: "end", f: 12.5 }, { k: "yn", t: "text", x: X0 - (small ? 30 : 40), y: TOP - 20, s: t("distance after each round", "etäisyys kierroksen jälkeen"), a: "start", f: 12.5 });
      for (const v of [2, 3, 1]) for (let r = Math.max(1, from + 1); r <= round; r++) {
        const y = YY(fall[r].d[v]) + (same && v === 3 ? 3 : 0), was = fall[r - 1].d[v], fresh = r === round, wait = fresh ? late(when[v] + 1) : 0, c = `${KIND[v]} is-bold`;
        if (r > from + 1 && was !== fall[r].d[v]) L.push({ k: `u${v}-${r}`, t: "line", x: X(r) - STEP / 2, y: YY(was), x2: X(r) - STEP / 2, y2: y, c, g: 0, ...(fresh && !instant && !hurry ? { start: [X(r) - STEP / 2, YY(was)], delay: wait, time: 0.15 } : {}) });
        L.push({ k: `t${v}-${r}`, t: "line", x: X(r) - STEP / 2, y, x2: X(r) + STEP / 2, y2: y, c, g: 0.1, ...(fresh && !instant && !hurry ? { start: [X(r) - STEP / 2, y], delay: wait + 0.15, time: 0.2 } : {}) });
        if (fresh && !(same && v === 3)) L.push({ k: `name${v}`, t: "text", x: X(r) + STEP / 2 + 7, y, s: `${small ? "" : same && v === 2 ? t("nodes ", "solmut ") : t("node ", "solmu ")}${name(v)}${same && v === 2 ? `, ${name(3)}` : ""}`, a: "start", f: 13, c: same && v === 2 ? "is-strong" : KIND[v], delay: wait });
      }
      board.draw(L, instant);
      ui.setCaption(sayCycle(round));
    }
    function sayCycle(round) {
      const [a, b] = [name(1), name(2)], gain = 1 + back, by = -gain, total = nb(`1 ${back < 0 ? "−" : "+"} ${Math.abs(back)} = ${num(gain)}`);
      if (gain >= 0) return round < 2 ? t(`The cycle ${nb(`${a} → ${b} → ${a}`)} has the length ${total} now, which isn't negative.`, `Syklin ${nb(`${a} → ${b} → ${a}`)} painot ovat yhteensä ${total}, joten sykli ei ole negatiivinen.`)
        : t("Since going round this cycle doesn't make a path any shorter, the distances are right after the first round and **stay the same** from then on.", `Syklin pituus on ${total}, joten sen kiertäminen ei lyhennä polkua. Ensimmäisen kierroksen jälkeen **mikään ei muutu**.`);
      if (round === 0) return t(`The cycle ${nb(`${a} → ${b} → ${a}`)} has the length ${total}, which means that a path becomes **shorter by ${by}** every time we go round.`, `Syklin ${nb(`${a} → ${b} → ${a}`)} pituus on ${total}. Joka kerta, kun sykli kierretään, polku **lyhenee ${by === 1 ? "yhdellä" : "kahdella"}**.`);
      if (round === 1) return t(`In the first round, every node gets a distance. All later rounds take us through the cycle once more, and the three distances go down by ${by}.`, "Ensimmäisellä kierroksella jokainen solmu saa etäisyyden.");
      if (round < LAST) return t(`In the first round, every node gets a distance. All later rounds take us through the cycle once more, and the three distances go down by ${by}.`, `Seuraava kierros kiertää syklin uudestaan, ja kaikki kolme etäisyyttä pienenevät ${by === 1 ? "yhdellä" : "kahdella"}.`);
      if (round === LAST) return t(`The graph has 4 nodes. Without a negative cycle, all distances would therefore be right after round ${LAST}.`, `Verkossa on 4 solmua, joten ilman negatiivista sykliä kaikki etäisyydet olisivat oikein kierroksen ${LAST} jälkeen.`);
      return round === LAST + 1 ? t(`But round ${round} **still changes** the distances. There must be a negative cycle.`, `Kierros ${round} kuitenkin **muuttaa yhä** etäisyyksiä. Tästä näkee, että verkossa on negatiivinen sykli.`)
        : t("The distances keep falling, no matter how many rounds we add. There's **no shortest path** to the nodes 1, 2 and 3.", `Solmujen 2, 3 ja 4 etäisyydet ovat nyt ${num(fall[round].d[1])}, ${num(fall[round].d[2])} ja ${num(fall[round].d[3])}, ja seuraava kierros pienentää niitä taas. Näihin solmuihin **ei siis ole lyhintä polkua**.`);
    }

    const make = () => (view === "rounds" ? rounds() : cycle()), draw = (f, instant) => (f.p === "cycle" ? drawCycle : drawRounds)(f, instant);
    function see() {
      const first = view === "rounds";
      ui.head.querySelector(".viz-title").textContent = TITLE[view];
      board.size(W, first ? HEAD + (small ? 134 : 122) : small ? 414 : 346);
      for (const el of [ui.side, ui.head.querySelector(".code-switch")]) if (el) el.style.display = first ? "" : "none";
      ui.main.classList.toggle("is-split", first);
      if (first) pipes.set(N.pipes()); else { pipes.set([]); pipes.flow([]); }
      order.el.hidden = !first; weight.el.hidden = more.hidden = first;
    }
    player = story(fig, make(), draw, 1500, (f) => (f.p === "cycle" ? sayCycle(f.round) : sayRounds(f)));
    const T = tools(ui);
    const more = T.button(t("Another round", "Uusi kierros"), () => { const { round } = player.frames[player.i]; if (round < 40) player.add([{ p: "cycle", round: round + 1, ms: 2500, paper: true }]); }, "is-primary");
    const weight = T.slider(t(`Weight of ${name(2)} → ${name(1)}`, `Kaaren ${name(2)} → ${name(1)} paino`), { min: -3, max: 1, value: back, format: num }, (v) => { back = v; const n = Math.max(LAST + 1, player.frames[player.i].round); hurry = true; swap(player, cycle(n)); hurry = false; });
    const order = T.toggle(t("Order of the edges", "Kaarten järjestys"), [["given", t("as in the list", "listan mukaan")], ["turned", t("backwards", "käänteinen")]], "given", (k) => { turned = k === "turned"; replay(player, make()); });
    see();
    player.playWhenVisible();
  });

  /* ---------------------------------------------------------- Dijkstra */
  // A heap of pairs, the smallest one at the top (chapter 11).
  class Heap {
    constructor() { this.d = []; this.v = []; }
    get size() { return this.d.length; }
    push(d, v) { let i = this.d.length; for (; i > 0; ) { const p = (i - 1) >> 1; if (this.d[p] <= d) break; this.d[i] = this.d[p]; this.v[i] = this.v[p]; i = p; } this.d[i] = d; this.v[i] = v; }
    pop() {
      const { d, v } = this, out = [d[0], v[0]], x = d.pop(), y = v.pop(), n = d.length;
      if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && d[c + 1] < d[c]) c++; if (d[c] >= x) break; d[i] = d[c]; v[i] = v[c]; i = c; } d[i] = x; v[i] = y; }
      return out;
    }
  }
  /* A generated old town: two ring roads and nine main roads that begin in the centre, a river with a bridge for each main
     road, and small streets between all of them. The small crossings have a least distance from each other, which is
     shorter in the centre. Two of them are connected if no other crossing lies in the circle between them. */
  function town({ W, H, seed, gap }) {
    const { sin, cos, PI, hypot, floor, min, max, abs, round } = Math, rand = rng(seed), wide = W > H, cx = (wide ? 0.45 : 0.48) * W, cy = (wide ? 0.49 : 0.46) * H;
    const river = (x) => H * (wide ? 0.63 + 0.12 * sin((x / W) * 5.2 + 2.4) + 0.045 * sin((x / W) * 11 + 0.6) : 0.62 + 0.08 * sin((x / W) * 5 + 2.4)), broad = 0.75 * gap;
    const side = (x, y) => (y - river(x)) / hypot(1, (river(x + 1) - river(x - 1)) / 2);
    const X = [], Y = [], streets = [], cell = 2 * gap, grid = new Map();
    const add = (x, y) => { const v = X.length, k = floor(x / cell) * 4096 + floor(y / cell); X.push(x); Y.push(y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(v); return v; };
    const near = (x, y, r, fn) => { for (let a = floor((x - r) / cell); a <= floor((x + r) / cell); a++) for (let b = floor((y - r) / cell); b <= floor((y + r) / cell); b++) for (const v of grid.get(a * 4096 + b) || []) if (hypot(X[v] - x, Y[v] - y) < r) fn(v); };
    function road(points) {
      let last = -1;
      for (const [x, y] of points) {
        if (x < 5 || y < 5 || x > W - 5 || y > H - 5) { last = -1; continue; }
        if (abs(side(x, y)) < broad + 2) continue;      // no crossing on a bridge
        let v = -1, best = 0.62 * gap;
        near(x, y, best, (u) => { const d = hypot(X[u] - x, Y[u] - y); if (d < best) { best = d; v = u; } });
        if (v < 0) v = add(x, y);
        if (last >= 0 && last !== v) streets.push([last, v, 1]);
        last = v;
      }
    }
    const step = 1.08 * gap, rx = (wide ? 0.215 : 0.3) * W, ry = (wide ? 0.31 : 0.22) * H;
    const ring = (a, b, k) => { const n = round((2 * PI * hypot(a, b)) / 1.42 / step); return range(n + 1, (i) => { const q = (2 * PI * (i % n)) / n, r = 1 + 0.07 * sin(2 * q + k) + 0.05 * sin(3 * q + 2 * k); return [cx + a * r * cos(q), cy + b * r * sin(q)]; }); };
    road(ring(rx, ry, 1));
    road(ring(0.36 * rx, 0.36 * ry, 2.2));
    for (let i = 0; i < 9; i++) { const q0 = (2 * PI * (i + 0.35 + 0.3 * (rand() - 0.5))) / 9, bend = 0.5 * (rand() - 0.5), P = []; for (let s = 0.36 * min(rx, ry); s < max(W, H); s += step) { const q = q0 + bend * sin(s / (0.35 * W)); P.push([cx + s * cos(q) * (wide ? 1.12 : 0.94), cy + s * sin(q) * (wide ? 0.88 : 1.06)]); } road(P); }
    for (let i = 0; i < 26000; i++) {
      const x = 5 + rand() * (W - 10), y = 5 + rand() * (H - 10), r = gap * (0.72 + 0.5 * min(1.3, hypot((x - cx) / (0.62 * W), (y - cy) / (0.62 * H))) ** 1.5);
      let free = abs(side(x, y)) > broad + 3;
      if (free) near(x, y, r, () => { free = false; });
      if (free) add(x, y);
    }
    const linked = new Set(streets.map(([a, b]) => min(a, b) * 65536 + max(a, b)));
    for (let v = 0; v < X.length; v++) {
      const around = [];
      near(X[v], Y[v], 2.6 * gap, (u) => { if (u !== v) around.push(u); });
      for (const u of around) {
        if (u < v || linked.has(v * 65536 + u) || side(X[u], Y[u]) * side(X[v], Y[v]) < 0) continue;
        const d = hypot(X[u] - X[v], Y[u] - Y[v]), mx = (X[u] + X[v]) / 2, my = (Y[u] + Y[v]) / 2;
        let empty = true, close = true;
        for (const q of around) if (q !== u) { if (hypot(X[q] - mx, Y[q] - my) < d / 2) { empty = false; break; } if (max(hypot(X[q] - X[v], Y[q] - Y[v]), hypot(X[q] - X[u], Y[q] - Y[u])) < d) close = false; }
        if (empty && (close || rand() < 0.42)) streets.push([v, u, 0]);
      }
    }
    // The weight of a street is the time for it in minutes. We drive 25 km/h in a small street and 65 km/h on a main road.
    const KM = W / (wide ? 13 : 8), next = X.map(() => []);
    for (const q of streets) { const [a, b, main] = q, km = hypot(X[a] - X[b], Y[a] - Y[b]) / KM; q.push((60 * km) / (main ? 65 : 25 / (1 + 0.4 * rand()))); next[a].push([b, q[3]]); next[b].push([a, q[3]]); }
    return { X, Y, n: X.length, streets, next, river, broad, W, H, nearest(x, y) { let best = 0, d = Infinity; for (let v = 0; v < X.length; v++) { const q = (X[v] - x) ** 2 + (Y[v] - y) ** 2; if (q < d) { d = q; best = v; } } return best; } };
  }
  // Dijkstra's algorithm on the town. For each pair that comes out of the heap, it also writes down how many are left.
  function roam({ n, next }, start) {
    const distance = new Float64Array(n).fill(Infinity), previous = new Int32Array(n).fill(-1), visited = new Uint8Array(n), heap = new Heap(), log = [];
    let count = 0, most = 1;
    distance[start] = 0;
    heap.push(0, start);
    while (heap.size) {
      const [d, v] = heap.pop();
      if (!visited[v]) { visited[v] = 1; count++; for (const [u, w] of next[v]) if (d + w < distance[u]) { distance[u] = d + w; previous[u] = v; heap.push(d + w, u); } }
      most = Math.max(most, heap.size);
      log.push([d, count, heap.size, most]);
    }
    return { distance, previous, log, far: Math.max(...distance) };
  }

  register("dijkstra", (fig) => {
    const small = narrow(fig), W = small ? 430 : 780, R = small ? 21 : 25, wide = small ? 11 : 13;
    const at = small ? places(66, 60, 262, 128) : places(152, 62, 448, 144), weights = EDGES.map((e) => e[2]);
    const N = network({ at, weights, r: R, f: small ? 17 : 19, wide, sign: small ? 12 : 13 }), { G } = N, TITLE = { few: t("The water and the heap", "Mihin vesi tulee seuraavaksi?"), city: t("Travel times in a city", "Kuinka kauan matka kestää?") };
    const ui = frame(fig, { title: TITLE.few, split: true, tabs: [["few", t("Five nodes", "Viisi solmua")], ["city", t("A city", "Kaupunki")]], tab: "few", onTab(key) { view = key; see(); replay(player, make()); } });
    const AXIS = small ? 338 : 345, BAND = small ? 66 : 70, HIGH = { few: AXIS + 62, city: small ? 480 : 426 };
    const board = new Board(ui, W, HIGH.few), show = facts(ui.stage), pipes = new Pipes(board, ["var(--vz-cur)", mix("var(--vz-cur)", 48), "var(--vz-ok)"], { wide });
    const program = new Program(ui, {
      cpp: `
while (!queue.empty()) {
    int node = queue.top().second;  §pop
    queue.pop();  §pop
    if (visited[node]) {  §seen
        continue;  §skip
    }
    visited[node] = true;  §visit
    for (auto [a, b, weight] : graph.edges(node)) {  §edge
        if (distance[a] + weight < distance[b]) {  §edge
            distance[b] = distance[a] + weight;  §push
            queue.push({distance[b], b});  §push
        }
    }
}`,
      python: FI ? `
while queue:
    node_a = heapq.heappop(queue)[1]  §pop
    if node_a in visited:  §seen
        continue  §skip
    visited.add(node_a)  §visit

    for node_b, weight in self.graph[node_a]:  §edge
        new_distance = distances[node_a] + weight  §edge
        if new_distance < distances[node_b]:  §edge
            distances[node_b] = new_distance  §push
            new_pair = (new_distance, node_b)  §push
            heapq.heappush(queue, new_pair)  §push` : `
while len(queue) > 0:
    node = heapq.heappop(queue)[1]  §pop
    if visited[node]:  §seen
        continue  §skip
    visited[node] = True  §visit
    for a, b, weight in graph.edges(node):  §edge
        if distance[a] + weight < distance[b]:  §edge
            distance[b] = distance[a] + weight  §push
            heapq.heappush(queue, (distance[b], b))  §push`,
    });
    let view = "few", player = null, own = null, P = [], end = 0;

    /* ------------------------------ five nodes */
    // The algorithm of the chapter. P has all pairs that were ever in the heap, and `end` is the time at which all pipes are full.
    function steps() {
      const d = at.map((_, v) => (v ? Infinity : 0)), seen = new Set(), old = new Set(), by = at.map(() => -1), F = [];
      let heap = [0], now = 0;
      P = [{ d: 0, v: 0, a: -1 }];
      const note = (more) => F.push({ d: [...d], seen: new Set(seen), old: new Set(old), heap: [...heap], count: P.length, now, before: now, by: [...by], ...more });
      note({ p: "start", ms: 3200 });
      while (heap.length) {
        const top = heap.reduce((p, q) => (P[q].d < P[p].d || (P[q].d === P[p].d && P[q].v < P[p].v) ? q : p)), { d: time, v } = P[top], before = now;
        now = time;
        if (seen.has(v)) { heap = heap.filter((q) => q !== top); old.add(top); note({ p: "old", top, before, ms: 2000 + 380 * (now - before) }); continue; }
        if (now > before) note({ p: "flow", top, before, ms: 1100 + 420 * (now - before) });
        heap = heap.filter((q) => q !== top);
        seen.add(v);
        const fresh = [];
        EDGES.forEach(([a, b], e) => { if (a === v && d[a] + weights[e] < d[b]) { d[b] = d[a] + weights[e]; by[b] = e; fresh.push(P.length); heap.push(P.length); P.push({ d: d[b], v: b, a }); } });
        note({ p: "visit", top, fresh, ms: F.length < 5 ? 3000 : 2200 });
      }
      note({ p: "end", paper: true });
      end = Math.max(...EDGES.map(([a], e) => d[a] + weights[e]));
      // The water of the whole film: it leaves each node at the time at which it comes there. At the end, the shortest paths change their colour.
      pipes.set(N.pipes());
      pipes.flow([...EDGES.map(([a], e) => [e, 0, d[a], d[a] + weights[e]]), ...EDGES.map((_, e) => [e, by.includes(e) ? 2 : 1, end + 0.6, end + 0.6, true])]);
      // Pairs that would lie on top of each other get different lanes.
      const unit = LONG / Math.max(9, end), full = unit >= 30, lanes = [];
      P.map((q, i) => i).sort((p, q) => P[p].d - P[q].d || p - q).forEach((i) => { const q = P[i], x = q.d * unit; let l = 0; q.w = full ? (small ? 52 : 58) + (q.d > 9 ? 9 : 0) : 24; while (lanes[l] != null && x - q.w / 2 < lanes[l] + 3) l++; lanes[l] = x + q.w / 2; q.lane = l; });
      Object.assign(P, { unit, full, lanes: lanes.length });
      return tell(F);
    }
    const LEFT = small ? 34 : 52, LONG = small ? 364 : 664, X = (d) => LEFT + d * P.unit;
    const badge = (v) => { const [x, y] = at[v], far = R + (small ? 25 : 32); return small ? (v === 4 ? [x + far, y] : [x, y + (v < 2 ? -1 : 1) * (R + 17)]) : v === 1 ? [x, y - R - 19] : v === 3 ? [x + far - 1, y + 16] : [x + (v === 4 ? far : -far), y]; };
    function drawFew(f, instant) {
      const L = [], done = f.p === "end", node = f.p === "visit" ? P[f.top].v : -1, run = f.now - f.before, slow = 0.42 * run, late = (x) => (instant ? 0 : x), dist = f.d;
      const arrive = (e) => { const [a] = EDGES[e]; return f.seen.has(a) ? dist[a] + weights[e] : Infinity; }, tree = done ? f.by.filter((e) => e >= 0) : [];
      board.clock(done ? end : f.before, 0);
      if (done) board.clock(end + 2.4, instant ? 0 : 1); else if (run) board.clock(f.now, instant ? 0 : slow);
      L.push(...N.heads((e) => (tree.includes(e) ? "is-ok" : arrive(e) <= f.now || done ? "is-cur" : "")).map((q, e) => ({ ...q, delay: run && arrive(e) > f.before && arrive(e) <= f.now ? late(slow * ((arrive(e) - f.before) / run)) : 0 })));
      // A light flies from the pair into its node. It's below the node, so it doesn't cover the number.
      if (f.p === "visit" && !instant) L.push({ k: `go${f.top}`, t: "dot", x: at[node][0], y: at[node][1], r: 7, c: "is-cur is-f", start: [X(f.now), AXIS - 19], time: 0.35, ease: "io", g: 0.4, z: 0.2 });
      L.push(...G.nodes((v) => ({ c: f.seen.has(v) ? `${done ? "is-ok" : "is-cur"} ${v === node ? "is-f" : ""}` : "", g: v === node ? 0.3 : 0, z: 0.5 })), ...N.signs((e) => (done && tree.includes(e) ? { ...own.sign(e), c: `is-grab is-ok` } : own ? own.sign(e) : {})));
      at.forEach((_, v) => { const [x, y] = badge(v), final = f.seen.has(v), hit = (f.fresh || []).some((i) => P[i].v === v); L.push({ k: `b${v}`, t: "cell", x, y, w: small ? 40 : 48, h: small ? 24 : 28, r: 8, s: dist[v] === Infinity ? "∞" : String(dist[v]), f: small ? 15 : 17, c: `is-mono ${final ? "is-ok" : dist[v] < Infinity ? "is-cur" : ""}`, g: 0, z: 0.6, delay: hit ? late(0.3) : 0 }); });
      // The heap as a line of time. Everything on the right of the bright line is still in the heap.
      const top = AXIS - BAND, right = LEFT + LONG + (small ? 24 : 48), x = X(f.now), every = P.unit > 26 ? 1 : P.unit > 13 ? 2 : 5, gap = Math.min(small ? 29 : 32, (BAND - 6) / P.lanes), high = Math.min(small ? 25 : 27, gap - 1.5), move = run ? { time: Math.max(0.01, late(slow)), ease: "lin" } : {};
      if (!done) L.push({ k: "queue", t: "area", x, y: top, w: right - x, h: BAND, r: 9, c: "is-cur is-soft", ...move });
      L.push({ k: "qn", t: "text", x: right - 9, y: top + 13, s: "queue", a: "end", f: 13.5, c: `is-code ${done ? "" : "is-cur"}`, o: done || x > right - 70 ? 0 : 1 });
      L.push({ k: "ax", t: "line", x: LEFT - 12, y: AXIS, x2: right + 4, y2: AXIS, head: 8, c: "is-axis" }, { k: "axn", t: "text", x: small ? LEFT - 12 : right, y: AXIS + (small ? 41 : 17), s: t("time", "aika"), a: small ? "start" : "end", f: 13 });
      for (let d = 0; X(d) < right - (small ? 8 : 40); d += every) L.push({ k: `a${d}`, t: "line", x: X(d), y: AXIS - 4, x2: X(d), y2: AXIS + 4, c: "is-axis" }, { k: `an${d}`, t: "text", x: X(d), y: AXIS + 17, s: String(d), f: 13, c: d === f.now && !done ? "is-num is-cur" : "is-num", o: d <= f.now || done ? 1 : 0.65 });
      if (!done) L.push({ k: "now", t: "line", x, y: top - 6, x2: x, y2: AXIS + 5, c: "is-cur is-bold", g: 0.25, ...move });
      P.slice(0, f.count).forEach((q, i) => {
        const old = f.old.has(i), used = !old && !f.heap.includes(i), next = f.top === i && f.p === "flow", newer = (f.fresh || []).indexOf(i), px = X(q.d), py = old ? AXIS + 41 : AXIS - 19 - gap * q.lane, falls = f.p === "old" && f.top === i;
        const s = P.full ? `(${q.d}, ${name(q.v)})` : name(q.v);
        L.push({ k: `p${i}`, t: "cell", x: px, y: py, w: q.w, h: old ? (small ? 25 : 27) : high, r: P.full ? 8 : 12, s, f: small ? 13.5 : 14.5, c: `is-mono ${old ? "" : used ? "is-ok" : next ? "is-cur is-f" : "is-cur"}`, o: old ? 0.6 : 1, g: next ? 0.15 : 0, z: 0.7, delay: falls ? late(slow + 0.25) : newer >= 0 ? late(0.25 + 0.3 * newer) : 0, ...(newer >= 0 && q.a >= 0 ? { start: at[q.a], time: 0.55, ease: "io", hop: 20 } : {}) });
        if (old) L.push({ k: `px${i}`, t: "line", x: px - q.w / 2 + 5, y: py + 4, x2: px + q.w / 2 - 5, y2: py - 4, c: "is-bad", g: 0, delay: falls ? late(slow + 0.75) : 0 });
      });
      if (!done) L.push({ k: "nowt", t: "cell", x: Math.max(small ? 36 : 40, x), y: top - 16, w: small ? 62 : 66, h: 21, r: 10, s: t(`time ${f.now}`, `aika ${f.now}`), f: 13, c: "is-cur is-f", g: 0.1, z: 1, ...move, ...(run && !instant ? { from: f.before } : {}) });
      board.draw(L, instant);
      show([]);
      program.set(...{ start: [], flow: ["pop"], old: ["pop", "seen", "skip"], visit: ["visit", "edge", ...(f.fresh && f.fresh.length ? ["push"] : [])], end: [] }[f.p]);
      ui.setCaption(sayFew(f));
    }
    const pair = (i) => nb(`(${P[i].d}, ${name(P[i].v)})`), leaving = (v) => range(EDGES.length).filter((e) => EDGES[e][0] === v);
    // The first step of each kind has its own text. The others share one.
    function tell(F) {
      let visits = 0, moves = 0, old = 0, later = false;
      for (const f of F) {
        const v = f.top == null ? 0 : P[f.top].v, out = leaving(v), V1 = name(v);
        const rest = later ? "Again, the smallest pair tells us where the water arrives next." : "The loop goes on in the same way. A new pair only goes into the heap if the water gets to its node **earlier** than on the paths that we've found so far.";
        if (f.p === "start") f.en = `At the time 0, we turn on the water at node ${name(0)}. The heap contains a single pair **(0, ${name(0)})**, with the time and the node.`;
        if (f.p === "end") f.en = "The water arrives at every node along a shortest path first. The times are therefore the **distances** from node 0.";
        if (f.p === "flow") f.en = moves++ ? rest : `The **smallest pair** in the heap tells us where the water arrives next, in this case at node ${V1}.`;
        if (f.p === "old") { f.en = old++ ? `The pair ${pair(f.top)} is **old** as well.` : `The pair ${pair(f.top)} is **old**: the water has already been at node ${V1} since the time ${f.d[v]}. We simply skip this pair.`; later = true; }
        if (f.p === "visit") {
          if (!visits++) f.en = `Two pipes begin at node ${V1}. We calculate when the water will arrive at their ends and put both of these pairs into the heap.`;
          else if (f.fresh.length || !out.length) f.en = rest;
          else { f.en = out.length > 1 ? `Through node ${V1}, the water doesn't get anywhere **earlier** than we already know. There's no new pair.` : `Through node ${V1}, the water would only arrive at node ${name(EDGES[out[0]][1])} at the time ${nb(`${f.d[v]} + ${weights[out[0]]} = ${f.d[v] + weights[out[0]]}`)}. Since we already know a way that's **no slower**, there's no new pair.`; later = true; }
        }
      }
      return F;
    }
    function sayFew(f) {
      const v = f.top == null ? 0 : P[f.top].v, and = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} ${t("and", "ja")} ${list[list.length - 1]}`), A = name(0);
      if (f.p === "start") return t(f.en, `Vesi lähtee solmusta ${A} hetkellä 0. Keossa on yksi pari **(0, ${A})**, jossa on aika ja solmu.`);
      if (f.p === "flow") return t(f.en, `Keon pienin pari on **${pair(f.top)}**, joten vesi tulee seuraavaksi solmuun ${name(P[f.top].v)} hetkellä ${P[f.top].d}.`);
      if (f.p === "old") return t(f.en, `Pari ${pair(f.top)} on **vanha**. Vesi oli solmussa ${name(P[f.top].v)} jo hetkellä ${f.d[P[f.top].v]}, joten pari ohitetaan.`);
      if (f.p === "end") return t(f.en, `Vesi tulee jokaiseen solmuun ensin lyhintä polkua pitkin, joten ajat ovat **etäisyydet** ${and(f.d)}.`);
      const out = leaving(v), V1 = name(v), when = (e) => { const d = f.d[v]; return nb(d ? `${d} + ${weights[e]} = ${d + weights[e]}` : String(weights[e])); };
      if (!out.length) return t(f.en, `Solmu ${V1} on **käyty**. Siitä ei lähde kaaria, joten uusia pareja ei tule.`);
      if (f.fresh.length) {
        const good = out.filter((e) => f.fresh.some((i) => P[i].v === EDGES[e][1])), many = good.length > 1;
        return t(f.en, `Solmu ${V1} on **käyty**. Siitä vesi tulee ${and(good.map((e) => `solmuun ${name(EDGES[e][1])} hetkellä ${when(e)}`))}, joten kekoon ${many ? "lisätään parit" : "lisätään pari"} ${and(f.fresh.map(pair))}.`);
      }
      const e = out[0], b = EDGES[e][1];
      return t(f.en, `Solmu ${V1} on **käyty**. Sen kautta vesi tulisi solmuun ${name(b)} hetkellä ${when(e)}. Se ei ole parempi kuin ${f.d[b]}, joten uutta paria ei tule.`);
    }

    /* ------------------------------ a city */
    const B = 14, FRAMES = 16;
    let C = null, S = null, from = -1, to = -1, layers = null, dragging = false;
    function city() {
      if (!C) {
        C = town({ W, H: HIGH.city, seed: 3, gap: small ? 10.4 : 10.2 });
        from = C.nearest(0.27 * W, 0.36 * C.H);
        to = C.nearest(0.86 * W, 0.8 * C.H);
      }
      if (!layers) layers = {
        ground: new Lines(board, [[mix("var(--vz-c5)", 20), 2 * C.broad], [mix("var(--vz-edge)", 42), 0.9], [mix("var(--vz-edge)", 72), 2.6]], { light: 0 }),
        light: new Lines(board, range(2 * B, (i) => [ramp((i % B) / (B - 1)), i < B ? 1.7 : 3.6]), { fade: 1.6, light: 0.75 }),
        route: new Lines(board, [["var(--fig)", 9], ["var(--vz-ok)", 4.6]], { fade: 1.5, light: 0.7 }),
      };
      const ends = [], kind = [];
      for (let x = -6; x < W + 6; x += 7) { ends.push(x, C.river(x), x + 7, C.river(x + 7)); kind.push(0); }
      for (const main of [0, 1]) for (const [a, b, k] of C.streets) if (k === main) { ends.push(C.X[a], C.Y[a], C.X[b], C.Y[b]); kind.push(1 + main); }
      layers.ground.set({ ends, kind });
      search();
      return [...range(FRAMES, (i) => ({ p: "wave", u: i / (FRAMES - 1), ms: i ? 460 : 1300 })), { p: "way", u: 1, paper: true }];
    }
    // The light comes into a street from both ends, and the two parts meet at the place that both reach at the same time. All times go from 0 to 100.
    function search() {
      S = roam(C, from);
      const { distance, far } = S, E = [], K = [], A = [], Z = [], scale = 100 / far;
      for (const main of [0, 1]) for (const [a, b, k, w] of C.streets) if (k === main) {
        const meet = (distance[a] + distance[b] + w) / 2;
        for (const [p, q] of [[a, b], [b, a]]) {
          const u = (meet - distance[p]) / w;
          if (u < 0.01) continue;
          E.push(C.X[p], C.Y[p], C.X[p] + u * (C.X[q] - C.X[p]), C.Y[p] + u * (C.Y[q] - C.Y[p])); K.push(main * B + Math.min(B - 1, Math.floor((B * meet) / far))); A.push(distance[p] * scale); Z.push(meet * scale);
        }
      }
      layers.light.set({ ends: E, kind: K, from: A, to: Z });
      route();
    }
    function route() {
      const way = [], E = [], K = [], A = [], Z = [];
      for (let v = to; v >= 0; v = S.previous[v]) way.unshift(v);
      for (const k of [0, 1]) way.forEach((v, i) => { if (i) { const u = way[i - 1]; E.push(C.X[u], C.Y[u], C.X[v], C.Y[v]); K.push(k); A.push(102 + (10 * (i - 1)) / way.length); Z.push(102 + (10 * i) / way.length); } });
      layers.route.set({ ends: E, kind: K, from: A, to: Z });
    }
    function drawCity(f, instant) {
      const way = f.p === "way", L = [], { log, far } = S, [, count, size, most] = way ? log[log.length - 1] : log.reduce((p, q) => (q[0] <= f.u * far + 1e-9 ? q : p), log[0]);
      if (way && f.quick) board.clock(102, 0);
      board.clock(way ? 116 : 100 * f.u, instant ? 0 : way ? (f.quick ? 0.35 : 1.6) : 0.44);
      L.push({ k: "map", t: "area", x: 0, y: 0, w: W, h: HIGH.city, c: "is-pick is-line is-soft", say: t("map", "kartta") });
      const P = [];
      if (way) for (let v = to; v >= 0; v = S.previous[v]) P.unshift([C.X[v], C.Y[v]]); else P.push([C.X[from], C.Y[from]]);
      L.push(...ends(P, W, HIGH.city, way));
      board.draw(L, instant || dragging);
      const min = (x) => t(`${fixed(x, 0)} min`, `${fixed(x, 0)} min`);
      show(way ? [[t("travel time", "matka-aika"), min(S.distance[to]), "is-ok"], [t("crossings", "risteyksiä"), comma(C.n)], [t("largest heap", "suurin keko"), comma(most)]] : [[t("time", "aika"), min(f.u * far)], [t("visited", "käyty"), comma(count)], [t("in the heap", "keossa"), comma(size)]]);
      ui.setCaption(sayCity(f));
    }
    function sayCity(f) {
      return f.p === "way" ? t(`The colour of a street shows the travel time. The **fastest way** to the end takes ${plural(Math.round(S.distance[to]), "minute", "minutes")}. You can point at another place or drag the start.`, `Kadun väri kertoo matka-ajan. **Nopein reitti** loppuun kestää ${plural(Math.round(S.distance[to]), "minuutin", "minuuttia")}. Voit osoittaa toista paikkaa tai raahata alkua.`)
        : t("The search visits the crossings of a made-up city in the order of their **travel times**. The light runs ahead on the main roads, where we can drive faster.", "Haku käy keksityn kaupungin risteykset läpi **matka-ajan** mukaisessa järjestyksessä. Valo etenee pääteillä nopeammin, koska niillä pääsee kovempaa.");
    }
    const point = (x, y) => { const v = C.nearest(x, y); if (v === to || v === from) return; to = v; route(); const last = player.frames.length - 1; player.touched = true; if (player.playing) player.pause(); if (player.i !== last) player.go(last, true); else drawCity({ ...player.frames[last], quick: true }, false); };

    const make = () => (view === "few" ? steps() : city()), draw = (f, instant) => (view === "few" ? drawFew : drawCity)(f, instant);
    function see() {
      const few = view === "few";
      ui.head.querySelector(".viz-title").textContent = TITLE[view];
      board.size(W, HIGH[view]);
      for (const el of [ui.side, ui.head.querySelector(".code-switch")]) if (el) el.style.display = few ? "" : "none";
      ui.main.classList.toggle("is-split", few);
      own.parts.forEach((el) => { el.hidden = !few; });
      if (few) { if (layers) for (const q of Object.values(layers)) q.set({ ends: [] }); } else { pipes.set([]); pipes.flow([]); }
    }
    own = weightTool(tools(ui), weights, () => swap(player, make()));
    player = story(fig, make(), draw, 1500, (f) => (view === "few" ? sayFew(f) : sayCity(f)));
    see();
    board.drag((key, x, y, phase) => {
      if (key[0] === "w") { if (phase === "start" && player.playing) player.pause(); if (own.drag(key, y, phase)) player.go(player.i, true); return; }
      if (phase === "start") { dragging = true; if (player.playing) player.pause(); return; }
      if (phase === "end") { dragging = false; return; }
      const v = C.nearest(x, y);
      if (key === "end") { point(x, y); return; }
      if (v === from || v === to) return;
      from = v;
      search();
      swap(player, player.frames);
    });
    board.svg.addEventListener("pointermove", (e) => { if (view === "city" && !dragging && e.pointerType === "mouse" && !player.playing && player.i === player.frames.length - 1) point(...board.at(e)); });
    board.svg.addEventListener("click", (e) => { if (view === "city" && !dragging && !e.target.closest(".is-grab")) point(...board.at(e)); });
    player.playWhenVisible();
  });

  /* -------------------------------------------- one floor for each state */
  register("two-floors", (fig) => {
    const small = narrow(fig), W = small ? 430 : 780, H = small ? 500 : 430, N = 5, STAIR = 0.3, wide = small ? 7.5 : 9, R = small ? 14.5 : 18;
    const PLACE = [[0.1, 0.15], [0.56, 0.15], [0.1, 0.85], [0.56, 0.85], [0.91, 0.5]], weights = EDGES.map((e) => e[2]);
    const ui = frame(fig, { title: t("The cheapest trip with a voucher", "Missä kuponki kannattaa käyttää?") });
    const floorsLayout = V.h("div", { class: "floors-layout" }), floorsView = V.h("div", { class: "floors-view" }), floorsPanel = V.h("div", { class: "floors-panel" });
    floorsLayout.append(floorsView, floorsPanel);
    ui.stage.append(floorsLayout);
    const board = new Board(ui, W, H);
    const room = new Lines(board, [[mix("var(--vz-c5)", 24), 0.8], [mix("var(--vz-c5)", 62), 1.5], [mix("var(--vz-edge)", 60), 0.9]], { light: 0 }), pipes = new Pipes(board, [mix("var(--vz-cur)", 82), mix("var(--vz-cur)", 40)], { wide });
    const stairs = new Lines(board, [["var(--vz-edge)", 1.5], ["var(--vz-cur)", 2], ["var(--vz-ok)", 3], [mix("var(--fg)", 62), 1.7]], { fade: 0.25, light: 0.6 }), ways = new Lines(board, [["var(--vz-c0)", wide - 3], ["var(--vz-ok)", wide - 3], ["var(--vz-c0)", (wide - 3) / 2], ["var(--vz-ok)", (wide - 3) / 2]], { fade: 0.2, light: 0.5 });
    for (const q of [stairs, ways]) q.set({ ends: [], kind: [], from: [], to: [] });
    let vouchers = 1, to = 4, fresh = true, hurry = 1.3, player = null, own = null, now = null, S = null, until = 0, run = [0, 0, 0, 0], held = false, forPaper = false;

    const gpu = workerStage(fig, floorsView, FLOORS_WORKER, {
      id: "two-floors", plain: true,
      label: t("The graph on several floors. Drag to turn it, double-click to turn it back, and click on a node to choose the destination.", "3D-kerrosverkko. Pyöritä vetämällä, klikkaa solmua valitaksesi kohteen."),
      onMessage(m) {
        if (m.type === "picked" && m.v != null && m.v !== to) { to = m.v; change(); }
      },
      onFail() { floorsLayout.hidden = true; board.wrap.hidden = false; if (player && now) paint(true); },
    });
    const use3D = () => !!(gpu && gpu.alive && !forPaper);
    if (gpu) {
      gpu.own.classList.add("is-worker-fill");
      board.wrap.hidden = true;
      let orb = null;
      gpu.hit.addEventListener("pointerdown", (e) => { if (e.button) return; try { gpu.hit.setPointerCapture(e.pointerId); } catch {} orb = { x: e.clientX, y: e.clientY, far: false }; gpu.hit.classList.add("is-held"); });
      gpu.hit.addEventListener("pointermove", (e) => {
        const rect = gpu.own.getBoundingClientRect();
        if (orb) {
          const dx = e.clientX - orb.x, dy = e.clientY - orb.y;
          if (!orb.far && Math.hypot(dx, dy) < 5) return;
          Object.assign(orb, { x: e.clientX, y: e.clientY, far: true });
          gpu.tell({ type: "turn", by: [-dx / 220, dy / 220] });
        } else if (e.pointerType === "mouse" && !reduced.matches) {
          const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
          gpu.tell({ type: "lean", x: Math.max(-1, Math.min(1, nx)), y: Math.max(-1, Math.min(1, ny)) });
        }
      });
      const drop = (e) => {
        if (!orb) return;
        if (!orb.far && e.type === "pointerup") {
          const rect = gpu.own.getBoundingClientRect();
          gpu.tell({ type: "pick", at: [e.clientX - rect.left, e.clientY - rect.top] });
        }
        orb = null; gpu.hit.classList.remove("is-held");
      };
      gpu.hit.addEventListener("pointerup", drop); gpu.hit.addEventListener("pointercancel", drop);
      gpu.hit.addEventListener("pointerleave", () => { if (!orb && !reduced.matches) gpu.tell({ type: "lean", x: 0, y: 0 }); });
      gpu.hit.addEventListener("dblclick", () => gpu.tell({ type: "home" }));
      gpu.hit.addEventListener("keydown", (e) => {
        const d = { ArrowLeft: [0.16, 0], ArrowRight: [-0.16, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
        if (!d && e.key !== "Escape") return;
        if (!d && document.fullscreenElement) return;
        e.preventDefault(); e.stopPropagation();
        gpu.tell(d ? { type: "turn", by: d } : { type: "home" });
      });
      V.onPaper(() => { forPaper = true; floorsLayout.hidden = true; board.wrap.hidden = false; if (now) paint(true); }, true);
      addEventListener("afterprint", () => { forPaper = false; if (gpu && gpu.alive) { floorsLayout.hidden = false; board.wrap.hidden = true; } });
    } else {
      floorsLayout.hidden = true;
    }

    function renderPriceTable(f) {
      const end = f.p === "end", moment = f.now;
      floorsPanel.textContent = "";
      const head = V.h("div", { class: "ft-head" }, V.h("span", { class: "ft-title", text: t("Price to node", "Hinta solmuun") }));
      for (let v = 0; v < N; v++) {
        const b = V.h("button", { type: "button", class: `ft-node${v === to ? " is-ok" : ""}`, text: name(v), "aria-label": t(`the trip to node ${name(v)}`, `matka solmuun ${name(v)}`) });
        b.addEventListener("click", () => { if (v !== to) { to = v; change(); } });
        head.append(b);
      }
      floorsPanel.append(head);
      for (let k = 0; k <= vouchers; k++) {
        const rowEl = V.h("div", { class: "ft-row" }, V.h("span", { class: `ft-lbl${end && k === 0 ? " is-c0" : end && k === vouchers ? " is-ok" : ""}`, text: k ? t(`${plural(k, "voucher")}`, `${k} kup.`) : t("no voucher", "ei kup.") }));
        for (let v = 0; v < N; v++) {
          const idx = S.best(v, k), T0 = S.at[idx], known = end || T0 <= moment, mine = end && v === to && (k === 0 || k === vouchers);
          rowEl.append(V.h("span", { class: `ft-cell${v === to ? " is-col" : ""}${mine ? (k ? " is-ok" : " is-c0") : known && !end ? " is-cur" : ""}`, text: known ? String(S.price[idx]) : "·" }));
        }
        floorsPanel.append(rowEl);
      }
    }

    /* The building in perspective. A place on a floor is (u, v): u goes to the right, and v comes to the front. The camera
       looks down by `pitch` and stands on the side by `yaw`. `top` is the height of the highest floor in floors. */
    const LOOK = [[0.62, 0.4, 1], [0.48, 0.5, 1], [0.37, 0.33, 0.95], [0.27, 0.255, 0.9]], SIZE = small ? 352 : 468, CX = small ? 210 : 300, CY = small ? 166 : 212, DEEP = 0.66, FAR = 2.7, THICK = 0.024;
    const look = (k) => ({ pitch: LOOK[k][0], gap: LOOK[k][1], size: SIZE * LOOK[k][2], top: k, yaw: -0.13 }), cam = look(vouchers), goal = look(vouchers);
    const high = (j) => cam.gap * (Math.min(j, cam.top) - cam.top / 2);
    let shift = 0;      // moves the building to the middle of its place, whatever the camera does
    const centre = () => { shift = 0; const y = [0, Math.ceil(cam.top)].flatMap((j) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => project(u, v, high(j))[1])); shift = CY - (Math.min(...y) + Math.max(...y)) / 2; };
    function project(u, v, y) {
      const x = u - 0.5, z = (0.5 - v) * DEEP, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), p = Math.cos(cam.pitch), q = Math.sin(cam.pitch), back = x * s + z * c, k = (cam.size * FAR) / (FAR + back * p - y * q);
      return [CX + k * (x * c - z * s), shift - k * (y * p + back * q), k / SIZE];
    }

    // Dijkstra's algorithm in the whole building. A stair costs nothing, but the light needs a short moment for it. So a node with the price p on the floor j is reached at the moment p + 0.3 · j.
    function search() {
      const n = N * (vouchers + 1), at = Array(n).fill(Infinity), from = Array(n).fill(-1), done = Array(n).fill(false);
      at[0] = 0;
      for (;;) {
        let v = -1;
        for (let i = 0; i < n; i++) if (!done[i] && at[i] < Infinity && (v < 0 || at[i] < at[v] - 1e-9)) v = i;
        if (v < 0) break;
        done[v] = true;
        const j = Math.floor(v / N);
        EDGES.forEach(([a, b], e) => { if (a !== v % N) return; for (const [i, more] of [[j * N + b, weights[e]], [(j + 1) * N + b, STAIR]]) if (i < n && at[v] + more < at[i] - 1e-9) { at[i] = at[v] + more; from[i] = v; } });
      }
      const price = at.map((x, i) => (x === Infinity ? Infinity : Math.round(x - STAIR * Math.floor(i / N))));
      const best = (v, k) => range(k + 1, (j) => j * N + v).reduce((p, q) => (price[q] < price[p] ? q : p)), path = (i) => { const P = []; for (; i >= 0; i = from[i]) P.unshift(i); return P; };
      S = { n, at, price, best, path, end: Math.max(...at.filter((x) => x < Infinity)) + Math.max(...weights) + 1 };
    }
    function make() {
      search();
      const F = [{ p: "start", before: 0, now: -1, ms: 4200 }], levels = [...new Set(S.price.filter((x) => x < Infinity))].sort((a, b) => a - b);
      let before = -1;
      for (const price of levels) {
        const hit = range(S.n).filter((i) => S.price[i] === price), moment = Math.max(...hit.map((i) => S.at[i])) + 0.001;
        F.push({ p: "level", price, hit, before: Math.max(0, before), now: moment, ms: 1500 + 330 * (moment - before) });
        before = moment;
      }
      F.push({ p: "end", before: S.end, now: S.end + 1, paper: true });
      return F;
    }

    // Where the clock of the board is now: it runs from run[0] to run[1] between two moments of the page.
    const clock = () => { const u = run[3] > run[2] ? (performance.now() - run[2]) / (run[3] - run[2]) : 1; return run[0] + (run[1] - run[0]) * Math.max(0, Math.min(1, u)); };
    function draw(f, instant) {
      const seconds = instant ? 0 : f.p === "end" ? hurry : f.p === "level" ? 0.35 + 0.3 * (f.now - f.before) : 0;
      now = f;
      run = [f.before, f.now, performance.now(), performance.now() + 1000 * seconds];
      until = run[3];
      if (use3D()) {
        const end = f.p === "end", W0 = end ? S.path(S.best(to, 0)) : [], W1 = end && vouchers ? S.path(S.best(to, vouchers)) : [];
        const labels = range(vouchers + 1, (j) => {
          const left = vouchers - j;
          return vouchers > 2 ? t(`${left || "0"} left`, `${left} jälj.`) : left ? t(`${plural(left, "voucher")} left`, `${plural(left, "kuponki", "kuponkia")}`) : t("no voucher left", "ei kuponkia");
        });
        gpu.tell({
          type: "scene",
          scene: { vouchers, to, weights: weights.slice(), at: S.at, price: S.price, w0: W0, w1: W1, end, endT: S.end, fi: FI, labels },
          from: seconds ? f.before : f.now, to: f.now, seconds, instant: !!instant,
        });
        renderPriceTable(f);
        ui.setCaption(say(f));
        return;
      }
      board.clock(seconds ? f.before : f.now, 0);
      if (seconds) board.clock(f.now, seconds);
      paint(instant || !!raf, seconds);
      ui.setCaption(say(f));
    }
    // Draws the building as the camera sees it. While the camera moves, this runs for each picture, and then `clock` says how far the light is.
    function paint(instant, seconds = 0) {
      const f = now, end = f.p === "end", floors = Math.ceil(cam.top - 0.004) + 1, L = [], moment = instant ? clock() : f.now, scale = cam.size / SIZE;
      centre();
      const P = range(floors, (j) => PLACE.map(([u, v]) => project(u, v, high(j)))), rad = (p) => R * p[2] * (0.35 + 0.65 * scale), when = (x) => (instant || x <= f.before ? 0 : ((x - f.before) / (f.now - f.before)) * seconds);
      const spot = (i) => P[Math.floor(i / N)][i % N], price = (i) => (S.price[i] ?? Infinity);
      const span = (i, j, less) => { const p = spot(i), q = spot(j), d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, on = (u) => [p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1])], a = (rad(p) + 1) / d, b = 1 - (rad(q) + 1.5) / d; return { d, on, a, b, from: on(a), to: on(b - less / d), tip: on(b) }; };

      // The two best ways: without a voucher, and with all of them.
      const W0 = end ? S.path(S.best(to, 0)) : [], W1 = end && vouchers ? S.path(S.best(to, vouchers)) : [], step = (P0, i, j) => P0.some((q, x) => q === i && P0[x + 1] === j), part = (P0, i) => S.end + 0.1 + (0.8 * i) / Math.max(1, P0.length - 1);

      /* the floors */
      const G = { ends: [], kind: [] }, put = (Q, p, q, k, a, z) => { Q.ends.push(p[0], p[1], q[0], q[1]); Q.kind.push(k); if (Q.from) { Q.from.push(a); Q.to.push(z); } };
      for (let j = 0; j < floors; j++) {
        const y = high(j), c = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => project(u, v, y)), low = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => project(u, v, y - THICK));
        for (let i = 1; i < 10; i++) put(G, project(i / 10, 0, y), project(i / 10, 1, y), 0);
        for (let i = 1; i < 6; i++) put(G, project(0, i / 6, y), project(1, i / 6, y), 0);
        c.forEach((p, i) => { put(G, p, c[(i + 1) % 4], 1); if (j) put(G, project(...[[0, 0], [1, 0], [1, 1], [0, 1]][i], high(j - 1)), low[i], 2); });
        const face = (list) => `M${list.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L")}Z`, side = (a, b) => (c[a][0] - c[b][0]) * (low[a][1] - c[a][1]) - (c[a][1] - c[b][1]) * (low[a][0] - c[a][0]);
        L.push([
          { k: `fl${j}`, t: "path", d: face(c), c: "is-fill is-c5", o: 0.3 }, { k: `fr${j}`, t: "path", d: face([c[3], c[2], low[2], low[3]]), c: "is-fill is-c5", o: 0.9 },
          ...[[0, 3], [2, 1]].flatMap(([a, b], i) => (side(a, b) > 0 ? [] : [{ k: `fs${j}${i}`, t: "path", d: face([c[a], c[b], low[b], low[a]]), c: "is-fill is-c5", o: 0.6 }])),
        ]);
      }
      room.set(G);

      /* the pipes and the stairs */
      const list = [], water = [], St = { ends: [], kind: [], from: [], to: [] }, Wy = { ends: [], kind: [], from: [], to: [] };
      for (let j = 0; j < floors; j++) EDGES.forEach(([a, b], e) => {
        const i = j * N + a, k = j * N + b, l = span(i, k, 0.6 * wide), n = list.length, start = S.at[i] ?? Infinity, one = step(W0, i, k), two = step(W1, i, k), color = one && two ? "" : two ? "is-ok" : one ? "is-c0" : "";
        list.push({ from: l.from, to: l.to, weight: weights[e] });
        if (start < Infinity) { water.push([n, 0, start, start + weights[e]]); if (end) water.push([n, 1, S.end, S.end, true]); }
        L[j].push({ k: `h${j}-${e}`, t: "line", x: l.to[0], y: l.to[1], x2: l.tip[0], y2: l.tip[1], head: 1.15 * wide, c: color || (start + weights[e] <= moment ? "is-cur" : ""), g: 0, o: end && !one && !two ? 0.45 : 1, delay: start + weights[e] <= f.now && !end ? when(start + weights[e]) : 0 });
        if (j < 2 || floors < 4) { const [x, y] = Pipes.at(l, 0.5, -SIDE[e] * (wide / 2 + 10.5 * scale)); L[j].push({ k: `w${j * 7 + e}`, t: "dot", x, y, r: (small ? 8.4 : 9.4) * (0.4 + 0.6 * scale), s: String(weights[e]), f: small ? 11 : 12, g: 0, z: 0.3, ...own.sign(e) }); }
        for (const [W2, k0, on] of [[W0, 0, one], [W1, 1, two]]) if (on) { const x = W2.indexOf(i), v = one && two ? (k0 ? -1 : 1) * 0.25 * (wide - 3) : 0; for (let q = 0; q < 8; q++) put(Wy, Pipes.at(l, q / 8, v), Pipes.at(l, (q + 1) / 8, v), one && two ? k0 + 2 : k0, part(W2, x + q / 8), part(W2, x + (q + 1) / 8)); }
        if (j + 1 >= floors) return;
        const up = span(i, k + N, 0), free = step(W1, i, k + N), m = Math.max(5, Math.round(((up.b - up.a) * up.d) / 7.5)), climbed = j < vouchers && start < Infinity && !end;
        for (const kind of [0, ...(climbed ? [1] : []), ...(free ? [2] : [])]) for (let q = 0; q < m; q++) {
          const [x, y] = up.on(up.a + ((up.b - up.a) * (q + 0.5)) / m), h = (small ? 3.8 : 4.8) * scale * (kind === 2 ? 1.35 : 1), T = !kind ? -1 : kind === 1 ? start + (STAIR * q) / m : part(W1, W1.indexOf(i) + q / m);
          put(St, [x - h, y], [x + h, y], !kind && f.p === "start" ? 3 : kind, T, T);
        }
        if (free) { const [x, y] = up.on(0.5); L[j].push({ k: `z${j}`, t: "dot", x, y, r: small ? 9.5 : 10.5, s: "0", f: 13, c: "is-ok is-f", g: 0.2, z: 0.8, o: part(W1, W1.indexOf(i) + 0.5) <= moment ? 1 : 0, delay: when(part(W1, W1.indexOf(i) + 0.5)) }); }
      });
      pipes.set(list);
      pipes.flow(water);
      stairs.set(St);
      ways.set(Wy);

      /* the nodes */
      for (let j = 0; j < floors; j++) {
        PLACE.forEach((_, v) => {
          const i = j * N + v, [x, y] = spot(i), first = i === 0, one = W0.includes(i), two = W1.includes(i), last = end && v === to && (one || two), T = end ? part(two ? W1 : W0, (two ? W1 : W0).indexOf(i)) : S.at[i] ?? Infinity, on = (end ? one || two : true) && T <= moment;
          L[j].push({ k: `n${i}`, t: "dot", x, y, r: rad(spot(i)), s: name(i), f: small ? 14 : 16, c: `is-pick ${first ? "is-cur is-f" : !on ? "" : end ? `${one && two ? "is-cur" : two ? "is-ok" : "is-c0"} ${last ? "is-f" : ""}` : "is-cur"}`, g: last && on ? 0.3 : 0, z: 0.5, delay: T <= f.now && on ? when(T) : 0, say: `${t("node", "solmu")} ${name(i)}` });
          if (last && !first) L[j].push({ k: `c${two && j ? 1 : 0}`, t: "cell", x: x + rad(spot(i)) + (small ? 15 : 19), y: y - (v === 4 ? 0 : rad(spot(i)) + 6), w: small ? 26 : 32, h: small ? 21 : 24, r: 7, s: String(price(i)), f: small ? 14 : 16, c: `is-mono ${two && (j || !one) ? "is-ok" : "is-c0"}`, g: 0, z: 0.7, o: on ? 1 : 0, delay: when(T) });
        });
        const [x, y] = project(0.99, 1, high(j) - THICK / 2), left = vouchers - j, short = vouchers > 2, w = short ? (small ? 52 : 58) : small ? 88 : 98;
        if (left >= 0) L[j].push({ k: `l${j}`, t: "cell", x: x - w / 2, y: y - 1, w, h: small ? 17 : 19, r: 5, s: short ? t(`${left || "none"} left`, `jäljellä ${left}`) : left ? t(`${plural(left, "voucher")} left`, `${plural(left, "kuponki", "kuponkia")}`) : t("no voucher left", "ei kuponkia"), f: small ? 11 : 12, g: 0, z: 0.1 });
      }

      /* the prices */
      const T = [], X = (v) => (small ? 176 + 54 * v : 632 + 31 * v), top = small ? 366 + 12 * (3 - vouchers) : 84, rowY = (k) => top + (small ? 28 + 27 * k : 48 + 58 * k);
      T.push({ k: "tz", t: "area", x: X(to) - (small ? 22 : 15), y: top - 14, w: small ? 44 : 30, h: rowY(vouchers) - top + 32, r: 9, c: "is-ok is-soft" });
      T.push({ k: "th", t: "text", x: small ? 14 : X(0) - 14, y: small ? top : top - 26, a: "start", s: small ? t("the price to node", "hinta solmuun") : t("the price of the trip to", "matkan hinta solmuun"), f: 13 });
      for (let v = 0; v < N; v++) T.push({ k: `tn${v}`, t: "dot", x: X(v), y: top, r: 11, s: name(v), f: 13, c: `is-pick ${v === to ? "is-ok is-f" : ""}`, g: 0, z: 0.3, say: t(`the trip to node ${name(v)}`, `matka solmuun ${name(v)}`) });
      for (let k = 0; k <= vouchers; k++) {
        T.push({ k: `tl${k}`, t: "text", x: small ? 14 : X(0) - 14, y: small ? rowY(k) : rowY(k) - 23, a: "start", s: k ? t(`with ${plural(k, "voucher")}`, `${k} ${k > 1 ? "kupongilla" : "kupongilla"}`) : t("without a voucher", "ilman kuponkia"), f: 13, c: end && k === 0 ? "is-c0 is-strong" : end && k === vouchers ? "is-ok is-strong" : "" });
        for (let v = 0; v < N; v++) { const i = S.best(v, k), T0 = S.at[i], known = end || T0 <= moment, mine = end && v === to && (k === 0 || k === vouchers); T.push({ k: `t${k}-${v}`, t: "cell", x: X(v), y: rowY(k), w: small ? 40 : 28, h: small ? 23 : 26, r: 6, s: known ? String(S.price[i]) : "", f: small ? 14 : 15, c: `is-mono ${mine ? (k ? "is-ok" : "is-c0") : known && !end ? "is-cur" : ""}`, g: 0, z: 0.3, delay: known && !end ? when(T0) : 0 }); }
      }
      board.draw([...L.flat(), ...T], instant);
    }
    function say(f) {
      const and = (q) => (q.length < 2 ? q.join("") : `${q.slice(0, -1).join(", ")} ${t("and", "ja")} ${q[q.length - 1]}`), nodes = (q) => `${q.length > 1 ? t("the nodes", "solmuihin") : t("node", "solmuun")} ${and(q.map(name))}`, A = name(0), Z = name(to);
      if (f.p === "start") return vouchers ? t(`The whole graph is on every floor, with node ${name(N)} as the copy of node ${A} on the next one. For every edge, there are also **stairs** which lead up and cost nothing.`, `Koko verkko on jokaisessa kerroksessa, ja solmu ${name(N)} on solmu ${A} seuraavassa kerroksessa. Jokaisella kaarella on myös **portaat**, jotka vievät ylös ja ovat ilmaiset.`) : t("Without a voucher, there's only one floor.", "Ilman kuponkia kerroksia on vain yksi.");
      if (f.p === "level") {
        const up = f.hit.filter((i) => i >= N && Math.abs(S.at[i] - S.at[S.path(i).at(-2)] - STAIR) < 1e-6), base = f.hit.filter((i) => !up.includes(i)), stairs2 = up.length ? t(`, and from there the stairs go to ${nodes(up)}`, `, ja sieltä pääsee portaita ${nodes(up)}`) : "";
        return f.price ? t(vouchers ? "The search visits the nodes in the order of their **prices**. At every new node, we can go on along the edges or take the stairs." : "The search visits the nodes in the order of their **prices**.", `Hinnalla **${f.price}** päästään ${nodes(base)}${stairs2}.`) : t(`We start at node ${A} on the lowest floor.${up.length ? ` Since the stairs cost nothing, we can also get to ${nodes(up)} for the price **0**.` : ""}`, `Lähdemme alimman kerroksen solmusta ${A}${up.length ? `. Portaat ovat ilmaiset, joten hinnalla **0** pääsee myös ${nodes(up)}` : ""}.`);
      }
      const a = S.price[S.best(to, 0)], i = S.best(to, vouchers), b = S.price[i], P = S.path(i), free = P.slice(1).flatMap((q, x) => (q - P[x] >= N - 1 && Math.floor(q / N) > Math.floor(P[x] / N) ? [`${name(P[x] % N)} → ${name(q % N)}`] : [])).map(nb);
      if (!to) return t("The trip ends where it begins, and costs nothing.", "Matka päättyy alkuunsa, joten se ei maksa mitään.");
      if (!vouchers) return t(`Without a voucher, the trip from ${A} to ${Z} costs **${a}**.`, `Ilman kuponkia kerroksia on vain yksi, ja matka solmusta ${A} solmuun ${Z} maksaa **${a}**.`);
      return t(`With ${plural(vouchers, "voucher")}, the trip from ${A} to ${Z} costs **${b}** rather than ${a}. The free ${free.length > 1 ? "edges are" : "edge is"} ${and(free)}.${fresh ? " You can click on another node or drag a weight up or down." : ""}`, `${vouchers > 1 ? `${vouchers} kupongilla` : "Kupongilla"} matka solmusta ${A} solmuun ${Z} maksaa **${b}** eikä ${a}. ${free.length > 1 ? "Ilmaiset kaaret ovat" : "Ilmainen kaari on"} ${and(free)}.${fresh ? " Voit klikata toista solmua tai raahata painoa ylös tai alas." : ""}`);
    }

    let raf = 0, last = 0;
    function tick(time) {
      const u = 1 - Math.exp(-9 * Math.min(0.05, (time - last) / 1000));
      last = time;
      let far = 0;
      for (const q in goal) { cam[q] += (goal[q] - cam[q]) * u; far = Math.max(far, Math.abs(goal[q] - cam[q]) / (q === "size" ? 400 : 1)); }
      if (far < 0.0006) Object.assign(cam, goal);
      raf = far >= 0.0006 || performance.now() < until ? requestAnimationFrame(tick) : 0;
      paint(true);
    }
    const turn = () => { if (use3D()) return; if (reduced.matches) { Object.assign(cam, goal); paint(true); } else if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const lean = (x, y) => { if (use3D()) return; const rest = look(vouchers); goal.yaw = rest.yaw + 0.12 * x; goal.pitch = rest.pitch - 0.05 * y; turn(); };
    ui.stage.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse" || held || reduced.matches) return; const [x, y] = board.at(e); lean(Math.max(-1, Math.min(1, (x - CX) / 300)), Math.max(-1, Math.min(1, (y - CY) / 200))); });
    ui.stage.addEventListener("pointerleave", () => { if (!held && !reduced.matches) lean(0, 0); });

    const T = tools(ui);
    T.slider(t("Vouchers", "Kuponkeja"), { min: 0, max: 3, value: vouchers }, (v) => { vouchers = v; Object.assign(goal, look(v)); change(); turn(); });
    own = weightTool(T, weights, () => change(0));
    player = story(fig, make(), draw, 2200, say);
    const change = (seconds = 0.7) => { fresh = false; hurry = seconds; swap(player, make()); hurry = 1.3; };
    board.pick((key) => { const v = key[0] === "n" ? +key.slice(1) % N : key.startsWith("tn") ? +key.slice(2) : to; if (v === to) return; to = v; change(); });
    board.drag((key, x, y, phase) => { held = phase !== "end"; if (phase === "start" && player.playing) player.pause(); if (key[0] === "w" && own.drag(`w${+key.slice(1) % 7}`, y, phase)) paint(true); });
    player.playWhenVisible();
  });

  /* ---------------------------------------------------- weights 0 and 1 */
  const MAZE = ["..#...#", ".##.#.#", "..#.###", "#.###..", "..#..#."];
  const ways4 = (cols) => [-cols, cols, -1, 1];      // up, down, left and right, as in the text
  /* The best way to each square: first the fewest walls, then the fewest steps. free[p] is 1 for a square of the floor,
     0 for a wall, and -1 for a square that nobody can enter. */
  function siege({ free, cols }, start) {
    const n = free.length, BIG = 1e5, cost = new Float64Array(n).fill(Infinity), previous = new Int32Array(n).fill(-1), heap = new Heap();
    cost[start] = 0;
    heap.push(0, start);
    while (heap.size) {
      const [c, p] = heap.pop(), x = p % cols;
      if (c > cost[p]) continue;
      for (const d of ways4(cols)) {
        const r = p + d;
        if (r < 0 || r >= n || (d === -1 && !x) || (d === 1 && x === cols - 1) || free[r] < 0) continue;
        const to = c + 1 + (free[r] ? 0 : BIG);
        if (to < cost[r]) { cost[r] = to; previous[r] = p; heap.push(to, r); }
      }
    }
    // Among equally good ways, this takes one that goes straight ahead for as long as it can.
    function way(p) {
      const W = [p];
      for (let d = 0; p !== start; W.unshift(p)) {
        const from = cost[p] - 1 - (free[p] ? 0 : BIG), ok = (e) => p + e >= 0 && p + e < n && !(e === -1 && p % cols === 0) && !(e === 1 && p % cols === cols - 1) && cost[p + e] === from;
        if (!d || !ok(d)) d = ways4(cols).find(ok);
        p += d;
      }
      return W;
    }
    return { previous, way, walls: (p) => Math.floor(cost[p] / BIG), steps: (p) => cost[p] % BIG };
  }
  /* The plan of a castle: round towers, an inner yard with a tower of its own, and many rooms. Only some of the rooms
     next to each other have a door between them. */
  function castle(cols, rows, seed) {
    const rand = rng(seed), G = new Int8Array(cols * rows).fill(-1), wide = cols > rows, at = (x, y) => y * cols + x, mid = cols >> 1, half = rows >> 1;
    const box = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) G[at(x, y)] = x === x0 || x === x1 || y === y0 || y === y1 ? 0 : 1; };
    const tower = (cx, cy, r) => { const is = (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= (r + 0.45) ** 2; for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (is(x, y)) G[at(x, y)] = is(x - 1, y) && is(x + 1, y) && is(x, y - 1) && is(x, y + 1) ? 1 : 0; };
    function split(x0, y0, x1, y1) {      // the floor from (x0, y0) to (x1, y1) becomes two rooms, and each of them maybe two more
      const w = x1 - x0 + 1, h = y1 - y0 + 1, across = w > 1.25 * h || (w > 0.8 * h && rand() < 0.5), long = across ? w : h;
      if (long < 11 || (w < 15 && h < 11 && rand() < 0.35)) return;
      const c = 4 + Math.floor(rand() * (long - 8));
      if (across) { for (let y = y0; y <= y1; y++) G[at(x0 + c, y)] = 0; split(x0, y0, x0 + c - 1, y1); split(x0 + c + 1, y0, x1, y1); } else { for (let x = x0; x <= x1; x++) G[at(x, y0 + c)] = 0; split(x0, y0, x1, y0 + c - 1); split(x0, y0 + c + 1, x1, y1); }
    }
    const R = 7, L = 7, T = 6, X1 = cols - 1 - L, Y1 = rows - 1 - T;
    box(L, T, X1, Y1);
    split(L + 1, T + 1, X1 - 1, Y1 - 1);
    const a = wide ? 15 : 11, b = wide ? 9 : 11;
    box(mid - a, half - b, mid + a, half + b);
    tower(mid, half, 6);
    for (const x of [R, cols - 1 - R]) for (const y of [R, rows - 1 - R]) tower(x, y, R);
    for (const y of [T + 1, Y1 - 1]) if (wide) for (const x of [Math.round(0.36 * cols), Math.round(0.64 * cols)]) tower(x, y, 5);
    // The rooms, and then the doors.
    const room = new Int32Array(G.length).fill(-1), doors = new Map();
    let rooms = 0;
    G.forEach((g, p) => { if (g !== 1 || room[p] >= 0) return; const S = [p]; room[p] = rooms; while (S.length) { const q = S.pop(); for (const d of ways4(cols)) if (G[q + d] === 1 && room[q + d] < 0) { room[q + d] = rooms; S.push(q + d); } } rooms++; });
    G.forEach((g, p) => { if (g) return; for (const d of [1, cols]) { const r = room[p - d] ?? -1, u = room[p + d] ?? -1; if (r >= 0 && u >= 0 && r !== u) { const k = Math.min(r, u) * 4096 + Math.max(r, u); if (!doors.has(k)) doors.set(k, []); doors.get(k).push(p); } } });
    for (const list of doors.values()) if (rand() < 0.3) G[list[Math.floor(list.length * (0.25 + 0.5 * rand()))]] = 1;
    let start = at(mid, Y1 - 3);
    while (G[start] !== 1) start++;
    return { free: G, cols, rows, start };
  }

  register("fewest-walls", (fig) => {
    const small = narrow(fig), W = small ? 430 : 780, Q = small ? 50 : 54, ROWS = 5, COLS = 7, TITLE = { few: t("The search with a deque", "Jonon alkuun vai loppuun?"), many: t("The walls that we must break", "Montako seinää on tiellä?") };
    const ui = frame(fig, { title: TITLE.few, split: true, tabs: [["few", t("A small maze", "Pieni labyrintti")], ["many", t("A castle", "Linna")]], tab: "few", onTab(key) { view = key; see(); replay(player, make()); } });
    const X0 = small ? 46 : (W - COLS * Q) / 2, Y0 = 26, LINE = Y0 + ROWS * Q + (small ? 50 : 54), LEFT = small ? 10 : 46, RIGHT = W - LEFT, HIGH = { few: LINE + 58, many: small ? 492 : 440 };
    const board = new Board(ui, W, HIGH.few), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
auto [y, x] = queue.front();  §pop
queue.pop_front();  §pop
for (auto [dy, dx] : directions) {
    int a = y + dy;
    int b = x + dx;
    // … (a, b) has to be a square of the maze
    if (maze[a][b] == '.' && walls[y][x] < walls[a][b]) {  §front
        walls[a][b] = walls[y][x];  §front
        queue.push_front({a, b});  §front
    }
    if (maze[a][b] == '#' && walls[y][x] + 1 < walls[a][b]) {  §back
        walls[a][b] = walls[y][x] + 1;  §back
        queue.push_back({a, b});  §back
    }
}`,
      python: `
y, x = queue.popleft()  §pop
for dy, dx in directions:
    a = y + dy
    b = x + dx
    # … (a, b) has to be a square of the maze
    if maze[a][b] == "." and walls[y][x] < walls[a][b]:  §front
        walls[a][b] = walls[y][x]  §front
        queue.appendleft((a, b))  §front
    if maze[a][b] == "#" and walls[y][x] + 1 < walls[a][b]:  §back
        walls[a][b] = walls[y][x] + 1  §back
        queue.append((a, b))  §back`,
    });
    const free = MAZE.join("").split("").map((c) => (c === "." ? 1 : 0)), N = free.length, END = N - 1, X = (p) => X0 + ((p % COLS) + 0.5) * Q, Y = (p) => Y0 + (Math.floor(p / COLS) + 0.5) * Q, spot = (p) => `(${Math.floor(p / COLS)}, ${p % COLS})`;
    let view = "few", player = null, most = 3, way = [];

    /* ------------------------------ a small maze */
    // The function of the chapter. Squares that give nothing new come out of the queue together, in one step.
    function steps() {
      const walls = Array(N).fill(Infinity), F = [], note = (more) => F.push({ walls: [...walls], queue: [...queue], pop: [], front: [], back: [], ...more });
      let queue = [0];
      walls[0] = 0;
      note({ p: "start", ms: 3600 });
      while (queue.length) {
        const p = queue.shift(), front = [], back = [], x = p % COLS;
        for (const d of ways4(COLS)) {
          const r = p + d;
          if (r < 0 || r >= N || (d === -1 && !x) || (d === 1 && x === COLS - 1)) continue;
          if (free[r] && walls[p] < walls[r]) { walls[r] = walls[p]; queue.unshift(r); front.push(r); }
          if (!free[r] && walls[p] + 1 < walls[r]) { walls[r] = walls[p] + 1; queue.push(r); back.push(r); }
        }
        const last = F[F.length - 1], none = !front.length && !back.length;
        if (none && last.none) { last.pop.push(p); last.queue = [...queue]; last.ms += 160; continue; }
        note({ p: "step", none, pop: [p], front, back, ms: none ? 1100 : F.length < 3 ? 3000 : F.length < 6 ? 2000 : 1050 });
      }
      note({ p: "end", paper: true });
      most = Math.max(3, ...walls);
      way = siege({ free, cols: COLS }, 0).way(END);
      return tell(F);
    }
    const value = (n) => 0.03 + 0.94 * Math.min(1, n / most);
    function drawFew(f, instant) {
      const L = [], end = f.p === "end", late = (x) => (instant ? 0 : x), on = new Set(end ? way : []), step = 0.09, tall = small ? 27 : 30;
      for (let x = 0; x < COLS; x++) L.push({ k: `cx${x}`, t: "text", x: X(x), y: Y0 - 13, s: String(x), c: "is-tick" });
      for (let y = 0; y < ROWS; y++) L.push({ k: `cy${y}`, t: "text", x: X0 - 13, y: Y(y * COLS), s: String(y), c: "is-tick" });
      // Tiles in the queue. The width depends on their number.
      const n = Math.max(1, f.queue.length), w = Math.min(small ? 40 : 56, (RIGHT - LEFT - 12) / n - 4), place = (j) => LEFT + 6 + j * (w + 4) + w / 2, text = (p) => (w >= 50 ? spot(p) : `${Math.floor(p / COLS)},${p % COLS}`);
      const fresh = [...f.front, ...f.back], order = (p) => fresh.indexOf(p), pops = f.pop;
      for (let p = 0; p < N; p++) {
        const d = f.walls[p], seen = d < Infinity, i = way.indexOf(p), won = on.has(p), when = won ? late(0.2 + step * i) : fresh.includes(p) ? late(0.35 + 0.3 * order(p)) : 0, own = p === 0 || p === END, wall = !free[p], y = Math.floor(p / COLS), x = p % COLS, faint = end && !won;
        const base = won ? { c: "is-ok is-f" } : seen ? { v: value(d) } : { c: "" };
        L.push({ k: `s${p}`, t: "cell", x: X(p), y: Y(p), w: Q - 3, h: Q - 3, r: 7, f: 18, s: seen && (!wall || won) ? String(d) : "", ...base, c: `${base.c || ""} ${own || wall ? "" : "is-pick"}`, g: won ? 0.12 : 0, z: 0.1, o: faint ? 0.55 : 1, delay: when, say: t(`floor, row ${y}, column ${x}`, `lattia, rivi ${y}, sarake ${x}`) });
        if (wall && !won) { const u = seen ? Q - 14 : Q - 3; L.push({ k: `b${p}`, t: "cell", x: X(p), y: Y(p), w: u, h: u, r: seen ? 5 : 7, s: seen ? String(d) : "", f: 18, c: "is-wall is-pick", g: 0, z: 1, o: faint ? 0.5 : 1, delay: when, say: t(`wall, row ${y}, column ${x}`, `seinä, rivi ${y}, sarake ${x}`) }); }
        // A broken wall: some stones lie at the border of its square.
        if (wall && won) range(8, (j) => { const a = (2 * Math.PI * (j + 0.35 * ((p * 7 + j * 5) % 3))) / 8, r = Q * (0.36 + 0.03 * ((j * 3 + p) % 3)), u = 5.5 + ((j * 5 + p) % 4) * 1.5; L.push({ k: `r${p}-${j}`, t: "cell", x: X(p) + r * 1.08 * Math.max(-0.95, Math.min(0.95, 1.25 * Math.cos(a))), y: Y(p) + r * 1.08 * Math.max(-0.95, Math.min(0.95, 1.25 * Math.sin(a))), w: u, h: u * 0.85, r: 1.6, c: "is-wall", g: 0, z: 0.5, start: [X(p) + 0.3 * r * Math.cos(a), Y(p) - 6 + 0.3 * r * Math.sin(a)], time: 0.45, ease: "in", delay: when }); });
      }
      L.push({ k: "trough", t: "area", x: LEFT, y: LINE - tall / 2 - 5, w: RIGHT - LEFT, h: tall + 10, r: 10, c: "is-c7 is-soft" });
      L.push({ k: "qf", t: "text", x: LEFT + 2, y: LINE - tall / 2 - 16, s: t("front", "alku"), a: "start", f: 13 }, { k: "qe", t: "text", x: RIGHT - 2, y: LINE - tall / 2 - 16, s: t("end", "loppu"), a: "end", f: 13 }, { k: "qn", t: "text", x: W / 2, y: LINE - tall / 2 - 16, s: "queue", c: "is-code", f: 14 });
      f.queue.forEach((p, j) => { const i = order(p), side = i >= 0; L.push({ k: `q${p}`, t: "cell", x: place(j), y: LINE, w, h: tall, r: 7, s: text(p), f: w >= 50 ? 14 : 12.5, c: "is-mono", v: value(f.walls[p]), g: side ? 0.12 : 0, z: 0.7, ...(side ? { start: [X(p), Y(p), Q - 12, Q - 12], hop: 26, time: 0.6, ease: "io", delay: late(0.35 + 0.3 * i) } : {}) }); });
      // At each moment there are only two numbers in the queue.
      for (const d of new Set(f.queue.map((p) => f.walls[p]))) {
        const J = f.queue.map((p, j) => (f.walls[p] === d ? j : -1)).filter((j) => j >= 0), a = place(J[0]) - w / 2 + 2, b = place(J[J.length - 1]) + w / 2 - 2, y = LINE + tall / 2 + 11, wait = f.queue.every((p) => f.walls[p] !== d || fresh.includes(p)) ? late(0.7) : 0;
        L.push({ k: `gl${d}`, t: "line", x: a, y, x2: b, y2: y, c: "is-bold", v: value(d), g: 0, delay: wait }, { k: `gt${d}`, t: "text", x: Math.max(a + (small ? 22 : 24), (a + b) / 2), y: y + 13, s: t(plural(d, "wall"), plural(d, "seinä", "seinää")), f: 13, c: "is-strong", delay: wait });
      }
      // The squares that come out of the queue now fly back to their places in the maze.
      pops.forEach((p, j) => { const wall = !free[p]; L.push({ k: `q${p}`, t: "cell", x: X(p), y: Y(p), w: Q - (wall ? 14 : 3), h: Q - (wall ? 14 : 3), r: 7, s: String(f.walls[p]), f: 18, v: value(f.walls[p]), g: 0.3, z: 1.1, time: 0.35, ease: "io", delay: late(0.12 * j) }, { k: `o${p}`, t: "cell", x: X(p), y: Y(p), w: Q - 1, h: Q - 1, r: 9, c: "is-cur is-ring", tone: "var(--fg)", g: 0.1, z: 1.2, delay: late(0.3 + 0.12 * j) }); });
      if (!small) L.push({ k: "start", t: "text", x: X0 - 26, y: Y(0), s: t("start", "alku"), a: "end", f: 13, c: "is-strong" });
      L.push({ k: "end", t: "text", x: X0 + COLS * Q + (small ? 3 : 10), y: Y(END), s: t("end", "loppu"), a: "start", f: 13, c: "is-strong" });
      board.draw(L, instant);
      program.set(...(f.p !== "step" ? [] : ["pop", ...(f.front.length ? ["front"] : []), ...(f.back.length ? ["back"] : [])]));
      show([]);
      ui.setCaption(sayFew(f));
    }
    // The first floor and the first wall have their own texts. All later steps share one.
    function tell(F) {
      let floor = false, wall = false;
      const and = (q) => { const S = q.map((p) => nb(spot(p))); return S.length < 2 ? S.join("") : `${S.slice(0, -1).join(", ")} and ${S[S.length - 1]}`; };
      for (const f of F) {
        const a = f.front, b = f.back, one = f.pop.length ? nb(spot(f.pop[0])) : "", new1 = a.length && !floor, new2 = b.length && !wall;
        if (new1 && b.length) f.en = `Next to ${one}, ${and(a)} ${a.length > 1 ? "are" : "is"} floor and ${a.length > 1 ? "go" : "goes"} to the **front** of the queue. ${and(b)} ${b.length > 1 ? "are walls and go" : "is a wall and goes"} to the **end**, with a number that's larger by 1.`;
        else if (new1) f.en = `Next to ${one}, there's floor at ${and(a)}. Since this step is free, ${a.length > 1 ? "these squares go" : "this square goes"} to the **front** of the queue.`;
        else if (new2) f.en = `Next to ${one}, there ${b.length > 1 ? "are walls" : "is a wall"} at ${and(b)}. ${b.length > 1 ? "These squares get" : "This square gets"} a larger number and must wait at the **end** of the queue.`;
        else f.en = "The queue never contains more than **two different numbers**, with the smaller one at the front. The first square therefore always has the smallest number.";
        if (new1) floor = true;
        if (b.length) wall = true;
      }
      return F;
    }
    function sayFew(f) {
      const and = (q) => { const S = q.map((p) => nb(spot(p))); return S.length < 2 ? S.join("") : `${S.slice(0, -1).join(", ")} ${t("and", "ja")} ${S[S.length - 1]}`; };
      if (f.p === "start") return t("A step onto the floor is free, while a step onto a wall costs 1. The number in a square says how many walls we must break to get there.", "Askel lattialle on ilmainen, ja askel seinään maksaa 1. Ruudussa oleva luku kertoo, montako seinää pitää rikkoa. Aloitamme ruudusta (0, 0) luvulla 0.");
      if (f.p === "end") { const n = f.walls[END]; return t(`${n ? `On the best way, we must break **${plural(n, "wall")}**.` : "There's a way on which we don't need to break **any wall**."} You can click on a square to turn floor into a wall or a wall into floor.`, `Parhaalla reitillä pitää rikkoa **${plural(n, "seinä", "seinää")}**. Klikkaamalla ruutua voit muuttaa lattian seinäksi tai seinän lattiaksi.`); }
      const p = f.pop[0], d = f.walls[p], a = f.front, b = f.back;
      if (f.none) return f.pop.length > 1 ? t(f.en, `Seuraavilla ${f.pop.length} ruudulla ei ole uusia naapureita, joten ne vain poistuvat jonosta.`) : t(f.en, `Ruudulla ${nb(spot(p))} ei ole uusia naapureita, joten se vain poistuu jonosta.`);
      const floor = a.length ? `${and(a)} ${a.length > 1 ? "ovat lattiaa ja menevät" : "on lattiaa ja menee"} jonon **alkuun** luvulla ${d}` : "", wall = b.length ? `${and(b)} ${b.length > 1 ? "ovat seiniä ja menevät" : "on seinä ja menee"} jonon **loppuun** luvulla ${d + 1}` : "";
      return t(f.en, `Otamme ruudun ${nb(spot(p))}. Sen vieressä ${[floor, wall].filter(Boolean).join(", ja ")}.`);
    }

    /* ------------------------------ a castle */
    const q = small ? 7.1 : 7, KINDS = 12;
    let C = null, S = null, from = -1, to = -1, layers = null, last = 0, dragging = false, ox = 0, oy = 0;
    const cx = (p) => ox + ((p % C.cols) + 0.5) * q, cy = (p) => oy + (Math.floor(p / C.cols) + 0.5) * q;
    const near = (x, y) => { let best = from, least = Infinity; C.free.forEach((g, p) => { if (g !== 1) return; const d = (cx(p) - x) ** 2 + (cy(p) - y) ** 2; if (d < least) { least = d; best = p; } }); return best; };
    function siegeSteps() {
      if (!C) { C = small ? castle(57, 61, 11) : castle(105, 55, 7); ox = (W - C.cols * q) / 2; oy = 12; from = C.start; to = near(0.17 * W, 0.2 * HIGH.many); }
      if (!layers) {
        layers = {
          ground: new Lines(board, [[mix("var(--vz-c5)", 15), 4.4 * q], ["var(--vz-floor-dim)", 1.44 * q]], { light: 0 }),
          light: new Lines(board, range(KINDS, (i) => [mix(ramp(0.03 + (0.94 * i) / (KINDS - 1)), 84), 1.44 * q]), { fade: 0.09, light: 0.32 }),
          stone: new Lines(board, [["rgb(0 0 0 / .14)", 0.8], ["rgb(0 0 0 / .3)", 0.9 * q], ["var(--vz-wall-rim)", q + 0.6], ["var(--vz-wall)", q - 1.2], ["rgb(255 255 255 / .16)", 0.17 * q]], { light: 0 }),
          route: new Lines(board, [["var(--vz-floor)", 1.05 * q], ["var(--fig)", 6.2], ["var(--vz-ok)", 3.6], ["var(--vz-wall)", 2.6]], { fade: 0.3, light: 0.6 }),
        };
        for (const l of Object.values(layers)) l.set({ ends: [] });      // the renderer draws them in this order
      }
      const { free: G, cols } = C, E = [], K = [], put = (Q2, a, b, k, dx = 0, dy = 0) => { Q2[0].push(cx(a) + dx, cy(a) + dy, cx(b) + dx, cy(b) + dy); Q2[1].push(k); };
      const outer = (p) => G[p] === 0 && [...ways4(cols), -cols - 1, -cols + 1, cols - 1, cols + 1].some((d) => (G[p + d] ?? -1) < 0), runs = (want, step, fn) => { for (let p = 0; p < G.length; p++) if (G[p] === want && ((step === 1 && p % cols === 0) || G[p - step] !== want)) { let r = p; while (G[r + step] === want && (step > 1 || (r + 1) % cols)) r += step; fn(p, r); } };
      G.forEach((g, p) => { if (outer(p)) for (const d of [1, cols]) if (p + d < G.length && outer(p + d)) put([E, K], p, p + d, 0); });
      runs(1, 1, (a, b) => put([E, K], a, b, 1));
      layers.ground.set({ ends: E, kind: K });
      const E2 = [], K2 = [];
      runs(1, 1, (a, b) => put([E2, K2], a, b, 0, 0, q / 2));      // thin lines between the squares of the floor
      runs(1, cols, (a, b) => put([E2, K2], a, b, 0, q / 2, 0));
      for (const [k, dx, dy] of [[1, 1.2, 1.8], [2, 0, 0], [3, 0, 0], [4, 0, -0.27 * q]]) {
        for (const step of [1, cols]) runs(0, step, (a, b) => { if (a !== b && (k < 4 || step === 1)) put([E2, K2], a, b, k, dx, dy); else if (a === b && step === 1 && k < 4) put([E2, K2], a, a, k, dx, dy); });
        if (k < 4) G.forEach((g, p) => { if (!g) for (const d of [1, -1]) if ((p % cols) + d >= 0 && (p % cols) + d < cols && G[p + cols + d] === 0 && G[p + cols] !== 0 && G[p + d] !== 0) put([E2, K2], p, p + cols + d, k, dx, dy); });      // the round walls of the towers
      }
      layers.stone.set({ ends: E2, kind: K2 });
      flood();
      return [...range(last + 1, (z) => ({ p: "zone", z, ms: z ? 1250 : 2000 })), { p: "way", z: last, paper: true }];
    }
    // The squares with the number z get their colour while the clock goes from z to z + 1.
    function flood() {
      S = siege(C, from);
      const { free: G } = C, low = [], high = [], E = [], K = [], A = [], Z = [];
      last = 0;
      G.forEach((g, p) => { if (g !== 1) return; const z = S.walls(p), s2 = S.steps(p); last = Math.max(last, z); low[z] = Math.min(low[z] ?? Infinity, s2); high[z] = Math.max(high[z] ?? 0, s2); });
      const when = (p) => { const z = S.walls(p); return G[p] === 1 ? z + (0.94 * (S.steps(p) - low[z] + 1)) / (high[z] - low[z] + 1) : z; };
      G.forEach((g, p) => { if (g !== 1) return; const a = S.previous[p], b = a < 0 ? p : a, T = when(p); E.push(cx(b), cy(b), cx(p), cy(p)); K.push(Math.round(((KINDS - 1) * S.walls(p)) / Math.max(3, last))); A.push(a < 0 || G[b] !== 1 ? S.walls(p) : Math.min(when(b), T)); Z.push(T); });
      layers.light.set({ ends: E, kind: K, from: A, to: Z });
      route();
    }
    function route() {
      const P = S.way(to), E = [], K = [], A = [], Z = [], T = (i) => last + 1.1 + (0.8 * i) / P.length, put = (x, y, x2, y2, k, a, z) => { E.push(x, y, x2, y2); K.push(k); A.push(a); Z.push(z); };
      P.forEach((p, i) => { if (C.free[p]) return; const a = P[i - 1], b = P[i + 1]; put(cx(a) * 0.42 + cx(p) * 0.58, cy(a) * 0.42 + cy(p) * 0.58, cx(b) * 0.42 + cx(p) * 0.58, cy(b) * 0.42 + cy(p) * 0.58, 0, T(i), T(i)); });
      for (const k of [1, 2]) P.forEach((p, i) => { if (i) put(cx(P[i - 1]), cy(P[i - 1]), cx(p), cy(p), k, T(i - 1), T(i)); });
      P.forEach((p, i) => { if (!C.free[p]) for (let j = 0; j < 7; j++) { const u = (2 * Math.PI * (j + 0.4 * ((p + j) % 2))) / 7, r = q * (0.95 + 0.28 * ((j * 3 + p) % 3)), x = cx(p) + r * Math.cos(u), y = cy(p) + r * Math.sin(u); put(x, y, x + 0.4, y, 3, T(i), T(i)); } });
      layers.route.set({ ends: E, kind: K, from: A, to: Z });
    }
    function drawMany(f, instant) {
      const over = f.p === "way", L = [], n = S.walls(to);
      if (over && f.quick) board.clock(last + 1.05, 0); else if (!instant && f.p === "zone") board.clock(f.z, 0);
      board.clock(over ? last + 2.2 : f.z + 1, instant || dragging ? 0 : over ? (f.quick ? 0.35 : 1.5) : 1);
      L.push({ k: "map", t: "area", x: 0, y: 0, w: W, h: C.rows * q + 8, c: "is-pick is-line is-soft", say: t("castle", "linna") });
      // The walls on the way have the numbers 1, 2, 3 …
      const P = over ? S.way(to) : [from];
      if (over) P.filter((p) => !C.free[p]).forEach((p, i, all) => L.push({ k: `x${i}`, t: "dot", x: cx(p), y: cy(p), r: 8, s: String(i + 1), f: 11.5, c: "is-ok", g: 0, z: 0.7, delay: instant || f.quick ? 0 : 0.5 + (0.8 * i) / all.length }));
      L.push(...ends(P.map((p) => [cx(p), cy(p)]), W, C.rows * q + 20, over));
      // The colours and their numbers.
      const chip = 27, y = HIGH.many - 16, wide = (last + 1) * (chip + 4), label = t("walls to break", "rikottavia seiniä"), room = t(102, 118), left = W / 2 - (wide + room) / 2;
      L.push({ k: "cl", t: "text", x: left, y, s: label, a: "start", f: 13 });
      for (let z = 0; z <= last; z++) L.push({ k: `c${z}`, t: "cell", x: left + room + z * (chip + 4) + chip / 2, y, w: chip, h: 20, r: 6, s: String(z), f: 13, c: over && z === n ? "is-thick" : "", v: 0.03 + (0.94 * z) / Math.max(3, last), g: over && z === n ? 0.3 : 0, z: over && z === n ? 0.8 : 0.1, o: !over && z > f.z ? 0.25 : over && z !== n ? 0.55 : 1 });
      board.draw(L, instant || dragging);
      ui.setCaption(sayMany(f));
    }
    function sayMany(f) {
      const n = S.walls(to);
      return f.p === "way" ? t(`On the best way from the start to the end, we ${n ? `must break **${plural(n, "wall")}**` : "don't need to break **any wall**"}. You can point at another room or drag the start.`, `Parhaalla reitillä alusta loppuun pitää rikkoa **${plural(n, "seinä", "seinää")}**. Voit osoittaa toista huonetta tai raahata alkua.`)
        : f.z ? t("Whenever we've visited all the squares with one number, the search goes on with the squares behind **one more wall**.", `Nyt jonossa ovat ruudut, jotka ovat yhden seinän takana. Ne kaikki saavat luvun **${f.z}**.`) : t("The search starts with all the rooms that we can reach through open doors. They get the number **0**.", "Ensin haku käy läpi kaikki huoneet, joihin pääsee ovista. Niiden luku on **0**.");
    }
    const point = (x, y) => { const p = near(x, y); if (p === to || p === from) return; to = p; route(); const end = player.frames.length - 1; player.touched = true; if (player.playing) player.pause(); if (player.i !== end) player.go(end, true); else drawMany({ ...player.frames[end], quick: true }, false); };

    const make = () => (view === "few" ? steps() : siegeSteps()), draw = (f, instant) => (view === "few" ? drawFew : drawMany)(f, instant);
    function see() {
      const few = view === "few";
      ui.head.querySelector(".viz-title").textContent = TITLE[view];
      board.size(W, HIGH[view]);
      for (const el of [ui.side, ui.head.querySelector(".code-switch")]) if (el) el.style.display = few ? "" : "none";
      ui.main.classList.toggle("is-split", few);
      again.hidden = !few;
      if (few && layers) for (const l of Object.values(layers)) l.set({ ends: [] });
    }
    const again = tools(ui).button(t("Original maze", "Alkuperäinen labyrintti"), () => { MAZE.join("").split("").forEach((c, p) => { free[p] = c === "." ? 1 : 0; }); again.disabled = true; swap(player, make()); });
    again.disabled = true;
    player = story(fig, make(), draw, 1500, (f) => (view === "few" ? sayFew(f) : sayMany(f)));
    see();
    board.pick((key) => { const p = +key.slice(1); if (view !== "few" || !/^[sb]\d/.test(key)) return; free[p] = 1 - free[p]; again.disabled = free.every((g, r) => (g ? "." : "#") === MAZE.join("")[r]); swap(player, make()); });
    board.drag((key, x, y, phase) => {
      if (phase === "start") { dragging = true; if (player.playing) player.pause(); return; }
      if (phase === "end") { dragging = false; return; }
      if (key === "end") { point(x, y); return; }
      const p = near(x, y);
      if (p === from || p === to) return;
      const before = last;
      from = p;
      flood();
      swap(player, before === last ? player.frames : siegeSteps());
    });
    board.svg.addEventListener("pointermove", (e) => { if (view === "many" && !dragging && e.pointerType === "mouse" && !player.playing && player.i === player.frames.length - 1) point(...board.at(e)); });
    board.svg.addEventListener("click", (e) => { if (view === "many" && !dragging && !e.target.closest(".is-grab")) point(...board.at(e)); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------ all distances */
  /* The distances between all pairs, and for each of them the path that it comes from. `after(k)` runs after each round of
     the outermost loop, and `check` runs for each sum of two numbers. With `inside`, the loop with k is the innermost one. */
  function allPairs(n, edges, { inside = false, check = () => {}, after = () => {} } = {}) {
    const D = range(n, (a) => range(n, (b) => (a === b ? 0 : Infinity))), P = range(n, (a) => range(n, (b) => (a === b ? [a] : null)));
    for (const [a, b, w] of edges) if (w < D[a][b]) { D[a][b] = w; P[a][b] = [a, b]; }
    after(-1, D, P);
    const step = (k, a, b) => { const x = D[a][k] + D[k][b]; if (x === Infinity) return; const old = D[a][b]; if (x < old) { D[a][b] = x; P[a][b] = [...P[a][k], ...P[k][b].slice(1)]; } check(k, a, b, x, old, D, P); };
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) for (let l = 0; l < n; l++) if (inside) step(l, i, j); else step(i, j, l); after(i, D, P); }
    return { D, P };
  }
  // Points in a rectangle that aren't too close to each other, with numbers from left to right, and edges between neighbours.
  function villages(n, w, h, seed) {
    const rand = rng(seed), at = [], edges = [], { hypot, min, round } = Math;
    while (at.length < n) { let best = null, far = -1; for (let i = 0; i < 24; i++) { const q = [rand() * w, rand() * h], d = min(...at.map((p) => hypot(p[0] - q[0], p[1] - q[1])), 2 * q[0] + 20, 2 * (w - q[0]) + 20, 2 * q[1] + 20, 2 * (h - q[1]) + 20); if (d > far) { far = d; best = q; } } at.push(best); }
    at.sort((p, q) => p[0] - q[0]);
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { const [x, y] = [(at[a][0] + at[b][0]) / 2, (at[a][1] + at[b][1]) / 2], d = hypot(at[a][0] - at[b][0], at[a][1] - at[b][1]); if (!at.some((p, c) => c !== a && c !== b && hypot(p[0] - x, p[1] - y) < d / 2)) edges.push([a, b, round(d)], [b, a, round(d)]); }
    return { at, edges };
  }

  register("floyd-warshall", (fig) => {
    const small = narrow(fig), W = small ? 430 : 780, n = small ? 40 : 60, TITLE = { few: t("Distances through one more node", "Onko polku solmun k kautta lyhyempi?"), many: t(`All distances between ${n} nodes`, "Miten etäisyydet pienenevät?") };
    const ui = frame(fig, { title: TITLE.few, split: true, tabs: [["few", t("Five nodes", "Viisi solmua")], ["many", t(`${n} nodes`, `${n} solmua`)]], tab: "few", onTab(key) { view = key; see(); replay(player, make()); } });
    const R = small ? 19 : 22, wide = small ? 9.5 : 11, at = small ? places(70, 42, 270, 112) : places(48, 92, 262, 164), weights = EDGES.map((e) => e[2]), N = network({ at, weights, r: R, f: small ? 16 : 18, wide, sign: small ? 11 : 12 }), { G } = N;
    const CW = small ? 68 : 66, CH = small ? 35 : 44, MX = small ? 64 : 428, MY = small ? 258 : 84, HIGH = { few: small ? 444 : 322, many: small ? 556 : 418 }, X = (b) => MX + (b + 0.5) * CW, Y = (a) => MY + (a + 0.5) * CH;
    const board = new Board(ui, W, HIGH.few), show = facts(ui.stage), pipes = new Pipes(board, ["var(--vz-ok)"], { wide });
    const program = new Program(ui, {
      cpp: `
for (int k = 0; k < n; k++) {  §k
    for (int a = 0; a < n; a++) {  §pair
        for (int b = 0; b < n; b++) {  §pair
            if (distance[a][k] != infinity && distance[k][b] != infinity) {  §sum
                long long length = distance[a][k] + distance[k][b];  §sum
                distance[a][b] = std::min(distance[a][b], length);  §sum
            }
        }
    }
}`,
      python: FI ? `
for k in self.nodes:  §k
    for a in self.nodes:  §pair
        for b in self.nodes:  §pair
            distance = min(distances[(a, b)],  §sum
                           distances[(a, k)] +  §sum
                           distances[(k, b)])  §sum
            distances[(a, b)] = distance  §sum` : `
for k in range(n):  §k
    for a in range(n):  §pair
        for b in range(n):  §pair
            if distance[a][k] != infinity and distance[k][b] != infinity:  §sum
                length = distance[a][k] + distance[k][b]  §sum
                distance[a][b] = min(distance[a][b], length)  §sum`,
    });
    let view = "few", player = null, own = null, now = null, look = null, timer = 0;
    const digits = (x) => (x === Infinity ? "∞" : String(x)), copy = (M) => M.map((row) => [...row]);

    /* ------------------------------ five nodes */
    function steps() {
      const F = [];
      let D0 = null;      // the matrix before the present sum
      allPairs(5, EDGES.map(([a, b], e) => [a, b, weights[e]]), {
        after(k, D, P) {
          D0 = copy(D);
          if (k < 0) F.push({ p: "start", k: -1, D: D0, P: copy(P), ms: 3800 });
          if (k < 4) F.push({ p: "round", k: k + 1, D: D0, P: copy(P), ms: k < 1 ? 3400 : 2700 });
        },
        check(k, a, b, sum, old, D, P) { if (a === b || a === k || b === k) return; F.push({ p: "pair", k, a, b, sum, old, x: D0[a][k], y: D0[k][b], D: copy(D), before: D0, P: copy(P), ms: F.length < 9 ? 3400 : 2700 }); D0 = copy(D); },
      });
      F.push({ p: "end", k: 5, D: D0, P: copy(allPairs(5, EDGES.map(([a, b], e) => [a, b, weights[e]])).P), paper: true });
      return tell(F);
    }
    // A sum needs two moments: first its two numbers come to the cell, and then the cell gets the smaller number. A round also has two: the light goes over all rows.
    function drawFew(f, instant) {
      now = f;
      look = null;
      const two = !instant && !reduced.matches && (f.p === "pair" || f.p === "round");
      paint(two ? 1 : 2, instant);
      if (two) timer = setTimeout(() => { if (now === f && !look && view === "few") paint(2, false); }, f.p === "pair" ? 0.5 * f.ms : 1150);
      program.set(...{ start: [], round: ["k", "pair"], pair: ["pair", "sum"], end: [] }[f.p]);
    }
    function paint(part, instant) {
      const f = now, L = [], k = f.k, pair = f.p === "pair", [a, b] = look || (pair ? [f.a, f.b] : f.p === "end" ? [0, 4] : [-1, -1]), after = part === 2 || !pair, D = after ? f.D : f.before, better = pair && f.sum < f.old;
      const path = a < 0 ? null : pair && !look && !better ? [...f.P[a][k], ...f.P[k][b].slice(1)] : f.P[a][b], on = path ? path.slice(1).map((q, i) => G.find(path[i], q)) : [];
      // The graph. The path fills with light, and nodes that aren't allowed in the middle yet are pale.
      let time = 0;
      pipes.set(N.pipes());
      pipes.flow(on.map((e) => { const from = time; time += weights[e]; return [e, 0, from, time]; }));
      if (part === 1 && pair) { board.clock(0, 0); board.clock(time + 1, 0.9); } else board.clock(time + 1, 0);
      const tone = pair && !look && !better && part === 2 ? "is-c7" : "is-ok";
      L.push(...N.heads((e) => (on.includes(e) ? "is-ok" : "")), ...G.nodes((v) => { const gate = v === k, mine = path && path.includes(v), open = v <= k || f.p === "start"; return { c: gate ? "is-cur is-f" : mine ? tone : "", g: gate ? 0.3 : 0, z: gate ? 0.8 : 0.4, o: open || mine || f.p === "end" ? 1 : 0.5 }; }), ...N.signs(own.sign));
      // The matrix, with the row k and the column k as two bars of light.
      const bars = k >= 0 && k < 5;
      L.push({ k: "mt", t: "text", x: small ? MX : MX - 44, y: MY - 61, a: "start", s: t("distance[a][b]", "distances[(a, b)]"), c: "is-code", f: 14 });
      if (bars) L.push({ k: "br", t: "area", x: MX - 3, y: MY + k * CH - 1, w: 5 * CW + 6, h: CH + 2, r: 10, c: "is-cur", o: 0.8 }, { k: "bc", t: "area", x: MX + k * CW - 1, y: MY - 3, w: CW + 2, h: 5 * CH + 6, r: 10, c: "is-cur", o: 0.8 });
      for (let i = 0; i < 5; i++) for (const [q, x, y] of [["a", MX - 24, Y(i)], ["b", X(i), MY - 19]]) { const mine = path && (q === "a" ? a : b) === i; L.push({ k: `${q}${i}`, t: "dot", x, y, r: 12, s: name(i), f: 13, c: i === k ? "is-cur is-f" : mine ? "is-ok" : "", g: 0, z: 0.3 }); }
      if (bars) L.push({ k: "ka", t: "text", x: MX - 44, y: Y(k), s: "k", c: "is-code is-cur", f: 15 }, { k: "kb", t: "text", x: X(k), y: MY - 39, s: "k", c: "is-code is-cur", f: 15 });
      const top = [];      // the cell that matters now lies above the others
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
        const mine = i === a && j === b, part2 = pair && !look && ((i === a && j === k) || (i === k && j === b)), bar = bars && (i === k || j === k), x = D[i][j], calm = f.p === "end" || !bars;
        const c = mine ? (look || f.p === "end" || (after && better) ? "is-ok is-f" : after ? "is-c7" : "is-cur is-thick") : part2 ? "is-cur is-f" : bar && x < Infinity ? "is-cur" : "";
        (mine ? top : L).push({ k: `m${i}-${j}`, t: "cell", x: X(j), y: Y(i), w: CW - 6, h: CH - 6, r: 7, s: digits(x), f: x === Infinity ? 17 : 18, c: `is-mono is-pick ${c}`, g: mine && after && !calm ? 0.25 : 0, z: mine ? 0.9 : part2 ? 0.6 : 0.2, o: x === Infinity && !mine ? 0.55 : 1, say: t(`from ${name(i)} to ${name(j)}: ${digits(x)}`, `solmusta ${name(i)} solmuun ${name(j)}: ${digits(x)}`) });
      }
      if (pair && !look && !after) {      // The cell becomes wide, the two numbers come to it, and their sum stands beside the old number.
        const y = Y(a), u = (q) => 10 + 8.7 * String(q).length, old = digits(f.old), whole = u(f.x) + u(f.y) + 8.7 * old.length + 57, x = Math.min(X(b), W - 5 - whole / 2), left = x - whole / 2 + 10;
        const tile = (key, q, from, to) => ({ k: key, t: "cell", x: to, y, w: u(q), h: 25, r: 6, s: String(q), f: 14.5, c: "is-mono is-cur is-f", g: 0.1, z: 1.3, start: from, hop: 16, time: 0.6, ease: "io", delay: instant ? 0 : 0.15 });
        Object.assign(top[0], { x, w: whole, h: CH + 3, s: "" });
        top.push(tile("t1", f.x, [X(k), y], left + u(f.x) / 2), tile("t2", f.y, [X(b), Y(k)], left + u(f.x) + 15 + u(f.y) / 2), { k: "t+", t: "text", x: left + u(f.x) + 7.5, y, s: "+", f: 16, c: "is-code", delay: instant ? 0 : 0.7 }, { k: "t<", t: "text", x: left + u(f.x) + u(f.y) + 22, y, a: "start", s: `${f.sum < f.old ? "<" : f.sum > f.old ? ">" : "="} ${old}`, f: 14.5, c: "is-code is-strong", delay: instant ? 0 : 0.95 });
      }
      L.push(...top);
      if (f.p === "round" && part === 1) L.push({ k: `scan${k}`, t: "area", x: MX - 1, y: Y(4) - CH / 2 + 1, w: 5 * CW + 2, h: CH - 2, r: 9, c: "is-cur is-line", start: [MX - 1, Y(0) - CH / 2 + 1], time: 1, ease: "lin", delay: 0.12 });
      board.draw(L, instant);
      show([]);
      ui.setCaption(look ? seen(f, a, b) : sayFew(f));
    }
    // One text for each round, and in the first round that changes something, one for each result.
    function tell(F) {
      const list = (q) => { const S = q.map(([a, b]) => `from ${name(a)} to ${name(b)}`); return S.length < 2 ? S.join("") : `${S.slice(0, -1).join(", ")} and ${S[S.length - 1]}`; };
      const kind = (f) => (f.p !== "pair" || f.k !== 1 ? "" : f.old === Infinity ? "first" : f.sum < f.old ? "less" : "same");
      F.forEach((f, i) => {
        const K = name(f.k), k = `In round **k = ${K}**`;
        if (f.p === "start") f.en = "Row `a` and column `b` contain the length of the best path from `a` to `b` that we know so far. At the start, only the edges are there.";
        if (f.p === "end") f.en = "Every node is allowed in the middle now, and the matrix contains all of the **distances**. You can point at a cell to see its path.";
        if (f.p === "start" || f.p === "end") return;
        if (kind(f)) {
          let a = i, b = i;
          while (kind(F[a - 1]) === kind(f)) a--;
          while (kind(F[b + 1]) === kind(f)) b++;
          const q = F.slice(a, b + 1), sum = nb(`${f.x} + ${f.y} = ${f.sum}`), here = `From ${name(f.a)} to ${name(f.b)}, the way through node ${K}`;
          f.en = kind(f) === "first" ? `Through node ${K}, we get a **first path** ${list(q.map((g) => [g.a, g.b]))}.` : kind(f) === "less" ? `${here} has the length ${sum}. This is **less than ${f.old}**, and the cell gets the new number.` : `${here} would have the length ${sum}. This isn't less than ${f.old}, and the cell **stays as it is**.`;
        } else f.en = f.k === 0 ? `${k}, a path may go through node ${K}. No edge leads to this node, which means that nothing can change yet.`
          : f.k === 1 ? `${k}, node ${K} is allowed as well. For every pair, we add a number from its column (the way to node ${K}) and one from its row (the way from there).`
            : f.k === 2 ? `${k}, we do the same with node ${K}. Wherever the way through this node is **shorter**, the cell gets the new number.`
              : f.k === 3 ? `${k}, it's the turn of node ${K}. A cell may change several times before its number is final.` : `${k}, node ${K} is allowed as well. But no edge begins at this node, which means that it can't be in the middle of a path.`;
      });
      return F;
    }
    function sayFew(f) {
      const K = name(f.k), k = `**k = ${K}**`;
      if (f.p === "start") return t(f.en, "Rivillä `a` ja sarakkeessa `b` on lyhimmän tunnetun polun pituus solmusta `a` solmuun `b`. Alussa matriisissa ovat vain kaaret.");
      if (f.p === "end") return t(f.en, "Nyt jokainen solmu voi olla polun välisolmu, joten matriisissa ovat kaikki **etäisyydet**. Voit osoittaa toista solua, niin näet sen polun.");
      if (f.p === "round") return f.k === 0 ? t(f.en, `Kierroksella ${k} vain solmu ${K} voi olla polun välisolmu. Siihen ei tule kaaria, joten sarakkeessa ${K} ei ole mitään lisättävää.`)
        : f.k === 4 ? t(f.en, `Kierroksella ${k} myös solmu ${K} voi olla välisolmu. Siitä ei kuitenkaan lähde kaaria, joten rivillä ${K} ei ole mitään lisättävää.`)
          : t(f.en, `Kierroksella ${k} polku voi kulkea myös solmun ${K} kautta. Laskemme jokaiselle parille yhteen yhden luvun sarakkeesta ${K} ja yhden riviltä ${K}.`);
      const sum = nb(`${f.x} + ${f.y} = ${f.sum}`), A = name(f.a), B = name(f.b);
      return f.sum < f.old ? t(f.en, `Polun ${nb(`${A} → ${B}`)} pituus solmun ${K} kautta on **${sum}**. Se on pienempi kuin ${digits(f.old)}, joten solu muuttuu.`)
        : t(f.en, `Polun ${nb(`${A} → ${B}`)} pituus solmun ${K} kautta on ${sum}. Se ei ole pienempi kuin ${f.old}, joten solu ei muutu.`);
    }
    function seen(f, a, b) {
      const A = name(a), B = name(b), x = f.D[a][b], end = f.p === "end";
      if (a === b) return t(`The distance from node ${A} to itself is 0.`, `Etäisyys solmusta ${A} itseensä on 0.`);
      if (x === Infinity) return end ? t(`There's no path from ${A} to ${B}.`, `Solmusta ${A} ei ole polkua solmuun ${B}.`) : t(`So far, we don't know any path from ${A} to ${B}.`, `Toistaiseksi solmusta ${A} ei tunneta polkua solmuun ${B}.`);
      return end ? t(`The shortest path from ${A} to ${B} is **${nb(way(f.P[a][b]))}**, with the length ${x}.`, `Lyhin polku solmusta ${A} solmuun ${B} on **${nb(way(f.P[a][b]))}**, ja sen pituus on ${x}.`) : t(`The best path from ${A} to ${B} that we know so far is **${nb(way(f.P[a][b]))}**, with the length ${x}.`, `Toistaiseksi paras polku solmusta ${A} solmuun ${B} on **${nb(way(f.P[a][b]))}**, ja sen pituus on ${x}.`);
    }

    /* ------------------------------ many nodes */
    const q = small ? 7.8 : 6.1, BOX = small ? [8, 14, 414, 206] : [12, 26, 366, 366], MAT = small ? [59, 236] : [402, 26], KINDS = 14, r = small ? 10.5 : 9.4;
    let M = null, A = -1, B = -1, right = null, inside = false, web = null, cloud = null, held = false;
    const cell = (a, b) => [MAT[0] + (b + 0.5) * q, MAT[1] + (a + 0.5) * q];
    function rounds() {
      if (!M) {
        M = villages(n, BOX[2] - 24, BOX[3] - 24, small ? 12 : 4);
        M.at = M.at.map(([x, y]) => [BOX[0] + 12 + x, BOX[1] + 12 + y]);
        const count = new Map(), done = allPairs(n, M.edges, { check(k, a, b, x, old) { if (x < old && a < b) count.set(a * n + b, (count.get(a * n + b) || 0) + 1); } });
        right = done.D;
        M.paths = done.P;
        M.far = Math.max(...right.flat());
        const [best] = [...count].reduce((p, c) => (c[1] > p[1] ? c : p));      // the pair whose path changes most often
        A = Math.floor(best / n); B = best % n;
        web = new Lines(board, [[mix("var(--vz-edge)", 34), 1], [mix("var(--vz-edge)", 92), 1.5]], { light: 0 });
        cloud = new Points(board, [MAT[0], MAT[1], n * q, n * q], { palette: [mix("var(--vz-edge)", 30), "var(--vz-bad)", mix("var(--vz-edge)", 62), ...range(KINDS, (i) => ramp(i / (KINDS - 1)))], size: q - 0.9, under: true });
      }
      const F = [];
      allPairs(n, M.edges, { inside, after(k, D, P) { if (k < 0 || k % 4 === 3) F.push({ p: k < 0 ? "start" : "round", k, D: copy(D), P: P.map((row) => [...row]), ms: k < 0 ? 3000 : k < 8 ? 1100 : 750 }); } });
      const last = F[F.length - 1];
      F.push({ ...last, p: "end", ms: 0, paper: true });
      F.forEach((f, i) => { f.good = f.D.reduce((z, row, a) => z + row.filter((x, b) => x === right[a][b]).length, 0); f.before = F[i - 1]; });
      return F;
    }
    const kind = (f, a, b) => { const x = f.D[a][b]; return inside && f.p === "end" ? (x > right[a][b] ? 1 : 2) : x === Infinity ? 0 : 3 + Math.min(KINDS - 1, Math.floor((KINDS * x) / M.far)); }, big = (x) => (x === 0 ? 0.55 : x === 2 ? 0.72 : 1);
    function drawMany(f, instant) {
      now = f;
      look = null;
      const all = range(n * n), open = (v) => inside || v <= f.k, c = all.map((i) => kind(f, Math.floor(i / n), i % n)), size = c.map(big), was = f.before ? all.map((i) => kind(f.before, Math.floor(i / n), i % n)) : c;
      const ends = [], K = [];
      for (const [a, b] of M.edges) if (a < b) { ends.push(...M.at[a], ...M.at[b]); K.push(f.p === "start" || (open(a) && open(b)) ? 1 : 0); }
      web.set({ ends, kind: K });
      board.clock(0, 0);
      cloud.set({ x: all.map((i) => ((i % n) + 0.5) / n), y: all.map((i) => (Math.floor(i / n) + 0.5) / n), c, size, at: all.map((i) => (was[i] === c[i] ? 0 : 0.05 + (0.85 * ((i % n) + Math.floor(i / n))) / (2 * n))), was: { c: was, size: was.map(big) } });
      board.clock(1, instant ? 0 : 0.6);
      pair(instant);
    }
    // A place for a name next to the node v, where it covers as few nodes as possible, and above all not the path.
    function beside(v, path, used) {
      const [px, py] = M.at[v], gap = (x, y, [cx, cy]) => Math.hypot(Math.max(0, Math.abs(cx - x) - 23), Math.max(0, Math.abs(cy - y) - 10));
      let best = null, low = Infinity;
      for (let i = 0; i < 16; i++) {
        const u = (i * Math.PI) / 8 - Math.PI / 2, x = px + Math.cos(u) * (r + 27), y = py + Math.sin(u) * (r + 13);
        let cost = 0.02 * Math.min(i, 16 - i) + (x < BOX[0] + 20 || x > BOX[0] + BOX[2] - 20 || y < BOX[1] + 6 || y > BOX[1] + BOX[3] - 6 ? 60 : 0);
        M.at.forEach((p, w) => { if (w !== v) cost += Math.max(0, r + 1 - gap(x, y, p)) * (path.includes(w) ? 4 : 1); });
        path.slice(1).forEach((w, j) => { const [p, o] = [M.at[path[j]], M.at[w]]; for (let h = 0; h <= 8; h++) cost += Math.max(0, 5 - gap(x, y, [p[0] + ((o[0] - p[0]) * h) / 8, p[1] + ((o[1] - p[1]) * h) / 8])); });
        for (const p of used) if (Math.abs(p[0] - x) < 48 && Math.abs(p[1] - y) < 22) cost += 80;
        if (cost < low) { low = cost; best = [x, y]; }
      }
      return best;
    }
    // The chosen pair: its path on the map, and its cell in the matrix.
    function pair(instant) {
      const f = now, L = [], [a, b] = [A, B], start = f.p === "start", end = f.p === "end", x = f.D[a][b], bad = end && x > right[a][b], wrong = bad ? f.P[a][b] || [] : [], path = bad ? M.paths[a][b] : f.P[a][b], on = new Set(path || []), [cx, cy] = cell(a, b), S = n * q;
      if (!start && !end && !inside) L.push({ k: "open", t: "area", x: BOX[0] - 4, y: BOX[1] - 6, w: M.at[f.k][0] - BOX[0] + r + 9, h: BOX[3] + 12, r: 12, c: "is-cur is-soft" });
      // With the wrong order, the path of the program is red, and the shortest path lies above it.
      for (const [key, P, c] of [["z", wrong, "is-bad is-wide"], ["y", path || [], bad ? "is-ok" : "is-ok is-wide"]]) P.slice(1).forEach((v, i) => { const [x1, y1] = M.at[P[i]], [x2, y2] = M.at[v]; L.push({ k: `${key}${i}`, t: "line", x: x1, y: y1, x2, y2, c, g: 0.2, start: [x1, y1], time: 0.4, ease: "io" }); });
      M.at.forEach(([px, py], v) => { const gate = !start && !end && !inside && v === f.k, mine = on.has(v) || v === a || v === b || wrong.includes(v); L.push({ k: `v${v}`, t: "dot", x: px, y: py, r, s: name(v), f: small ? 11.5 : 10.5, c: `${v === a || v === b ? "is-grab" : "is-pick"} ${v === a ? "is-cur is-f" : v === b ? "is-ok is-f" : on.has(v) ? "is-ok" : mine ? "is-bad" : gate ? "is-cur is-f" : ""}`, g: gate ? 0.3 : 0, z: mine || gate ? 0.6 : 0.2, o: mine || gate || inside || start || end || v <= f.k ? 1 : 0.55, say: `${t("node", "solmu")} ${name(v)}` }); });
      const used = [];
      for (const [key, v] of [["start", a], ["end", b]]) { used.push(beside(v, [...(path || [a, b]), ...wrong], used)); L.push(...flag(key, used[used.length - 1])); }
      L.push({ k: "matrix", t: "area", x: MAT[0], y: MAT[1], w: S, h: S, c: "is-pick is-line is-soft", say: t("matrix", "matriisi") });
      if (!small) L.push({ k: "mt", t: "text", x: MAT[0], y: MAT[1] - 13, a: "start", s: t("distance[a][b]", "distances[(a, b)]"), c: "is-code", f: 14 });
      if (!start && !end) { if (inside) L.push({ k: "br", t: "area", x: MAT[0] - 2, y: MAT[1] - 2, w: S + 4, h: (f.k + 1) * q + 4, r: 4, c: "is-cur is-line" }); else L.push({ k: "br", t: "area", x: MAT[0] - 2, y: cell(f.k, 0)[1] - q / 2 - 1, w: S + 4, h: q + 2, r: 3, c: "is-cur" }, { k: "bc", t: "area", x: cell(0, f.k)[0] - q / 2 - 1, y: MAT[1] - 2, w: q + 2, h: S + 4, r: 3, c: "is-cur" }); }
      L.push({ k: "g1", t: "line", x: MAT[0] - 3, y: cy, x2: cx - 6, y2: cy, c: bad ? "is-bad" : "is-ok", g: 0 }, { k: "g2", t: "line", x: cx, y: MAT[1] - 3, x2: cx, y2: cy - 6, c: bad ? "is-bad" : "is-ok", g: 0 }, { k: "ring", t: "dot", x: cx, y: cy, r: 6, c: `${bad ? "is-bad" : "is-ok"} is-ring`, g: 0.3, z: 0.8 });
      board.draw(L, instant || held);
      show([...(start || end || small ? [] : [[inside ? "a" : "k", name(f.k)]]), [t(`from ${name(a)} to ${name(b)}`, `${name(a)} → ${name(b)}`), digits(x), bad ? "is-bad" : end ? "is-ok" : ""], [t("right distances", "oikeita etäisyyksiä"), t(`${comma(f.good)} of ${comma(n * n)}`, `${comma(f.good)} / ${comma(n * n)}`)]]);
      ui.setCaption(sayMany(f));
    }
    function sayMany(f) {
      const x = f.D[A][B], best = right[A][B], a = name(A), b = name(B), wrong = n * n - f.good;
      if (f.p === "start") return inside ? t("With the loop over `k` on the inside, the program takes one pair after the other and tries all nodes in the middle at once.", "Nyt silmukka `k` on sisimpänä. Ohjelma käsittelee parit yksi kerrallaan ja kokeilee kaikkia välisolmuja heti.") : t("The nodes are numbered from the left to the right, and every point of the matrix is a pair of nodes. At the start, only neighbours have a distance.", "Solmut on numeroitu vasemmalta oikealle. Jokainen matriisin piste on yksi solmupari, ja aluksi vain naapureilla on etäisyys.");
      if (f.p === "round") return inside ? t("The program never comes back to the rows in the frame, although the numbers that it used for them may still **get smaller** later.", "Kehyksen sisällä olevat rivit ovat valmiit, eikä ohjelma enää palaa niihin.") : t("A path may only go through nodes in the blue part. As this part grows, the path gets **shorter**. In the matrix, near pairs are blue and far ones are yellow.", "Välisolmut voivat olla vain sinisellä alueella. Kun alue kasvaa, polku **lyhenee**. Siniset pisteet ovat lähellä olevia pareja, keltaiset kaukana olevia.");
      if (!inside) return t(`All distances are right now, and the path from ${a} to ${b} is the **shortest** one. You can point at another place in the matrix or drag the start and the end.`, `Nyt kaikki etäisyydet ovat oikein, ja polku solmusta ${a} solmuun ${b} on **lyhin**. Voit osoittaa toista kohtaa matriisissa tai raahata alkua ja loppua.`);
      return x > best ? t(`From ${a} to ${b}, the program has ${digits(x)} rather than ${best}. In total, **${comma(wrong)}** distances are too large (red), since the parts of their paths weren't known in time.`, `Etäisyys solmusta ${a} solmuun ${b} on ${best}, mutta ohjelma antaa ${digits(x)}. Liian suuria (punaiset) on **${comma(wrong)}**, koska polkujen osia ei vielä tunnettu.`)
        : t(`In total, **${comma(wrong)}** distances are too large (red), since the parts of their paths weren't known in time. The one from ${a} to ${b} happens to be right.`, `**${comma(wrong)}** etäisyyttä on liian suuria (punaiset), koska polkujen osia ei vielä tunnettu. Etäisyys solmusta ${a} solmuun ${b} on oikein.`);
    }

    const make = () => (view === "few" ? steps() : rounds()), draw = (f, instant) => { clearTimeout(timer); (view === "few" ? drawFew : drawMany)(f, instant); };
    function see() {
      const few = view === "few";
      clearTimeout(timer);
      ui.head.querySelector(".viz-title").textContent = TITLE[view];
      board.size(W, HIGH[view]);
      for (const el of [ui.side, ui.head.querySelector(".code-switch")]) if (el) el.style.display = few ? "" : "none";
      ui.main.classList.toggle("is-split", few);
      own.parts.forEach((el) => { el.hidden = !few; });
      order.hidden = few;
      ui.stage.querySelector(".bd-facts").style.display = few ? "none" : "";
      if (few && web) { web.set({ ends: [] }); cloud.clear(); }
      if (!few) { pipes.set([]); pipes.flow([]); }
    }
    const T = tools(ui);
    own = weightTool(T, weights, () => swap(player, make()));
    const toggle = T.toggle(t("Outermost loop", "Uloin silmukka"), [["k", "k"], ["a", "a"]], "k", (key) => { if (!M) return; inside = key === "a"; if (inside) { const worst = [0, 0, 0]; allPairs(n, M.edges, { inside }).D.forEach((row, a) => row.forEach((x, b) => { if (x < Infinity && x - right[a][b] > worst[0]) worst.splice(0, 3, x - right[a][b], a, b); })); [, A, B] = worst; } replay(player, make()); });
    const order = toggle.el || toggle;
    player = story(fig, make(), draw, 1500, (f) => (view === "few" ? sayFew(f) : sayMany(f)));
    see();
    const choose = (a, b) => { if (a === A && b === B) return; if (a === b) return; A = a; B = b; if (player.playing) player.pause(); player.touched = true; pair(false); };
    board.hover((key) => { const m = /^m(\d)-(\d)$/.exec(key); if (view !== "few" || !m || player.playing) return; clearTimeout(timer); look = [+m[1], +m[2]]; paint(2, false); });
    board.pick((key, e) => {
      const m = /^m(\d)-(\d)$/.exec(key);
      if (view === "few" && m) { if (player.playing) player.pause(); clearTimeout(timer); look = [+m[1], +m[2]]; paint(2, false); }
      if (view === "many" && key[0] === "v") choose(A, +key.slice(1));
      if (view === "many" && key === "matrix") inMatrix(...board.at(e));
    });
    const inMatrix = (x, y) => { const b = Math.floor((x - MAT[0]) / q), a = Math.floor((y - MAT[1]) / q); if (a >= 0 && b >= 0 && a < n && b < n) choose(a, b); };
    board.svg.addEventListener("pointermove", (e) => { if (view === "many" && !held && e.pointerType === "mouse" && !player.playing) { const [x, y] = board.at(e); if (x > MAT[0] && y > MAT[1]) inMatrix(x, y); } });
    board.svg.addEventListener("pointerleave", () => { if (view === "few" && look) { look = null; paint(2, false); } });
    board.drag((key, x, y, phase) => {
      if (phase === "start" && player.playing) player.pause();
      if (key[0] === "w") { if (own.drag(key, y, phase)) paint(2, true); return; }
      const first = key === "start" || key === `v${A}`;
      if (phase === "start") { held = first ? "start" : "end"; return; }
      if (phase === "end") { held = false; pair(true); return; }
      const v = nearest(M.at, x, y);
      if (held === "start" && v !== B) choose(v, B); else if (held === "end" && v !== A) choose(A, v);
    });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------ changing money */
  register("exchange", (fig) => {
    const small = narrow(fig), W = small ? 430 : 780, H = small ? 604 : 352, { cos, sin, abs, max, min, PI } = Math;
    const NAMES = ["EUR", "USD", "GBP", "JPY"], SIGNS = ["€", "$", "£", "¥"], RATES = [[1, 1.0978, 0.8507, 159.68], [0.9098, 1, 0.7712, 145.16], [1.1741, 1.2915, 1, 188.38], [0.006237, 0.00688, 0.005302, 1]];
    const MANY = t(["euros", "dollars", "pounds", "yen"], ["euroa", "dollaria", "puntaa", "jeniä"]), WITH = ["eurolla", "dollarilla", "punnalla", "jenillä"], OUT = ["eurosta", "dollarista", "punnasta", "jenistä"];
    const ui = frame(fig, { title: t("Changing money in a circle", "Onko kierroksen jälkeen enemmän rahaa?") });
    const board = new Board(ui, W, H), show = facts(ui.stage), rates = RATES.map((row) => [...row]);
    const digits = (a, b) => (b === 3 ? 2 : a === 3 ? 6 : 4), written = (a, b) => { const text = fixed(rates[a][b], a === b ? 0 : digits(a, b)); return a === 3 && b !== 3 ? text.replace(/0$/, "") : text; }, cash = (x) => fixed(x, 2), signed = (x) => `${x < 0 ? "−" : "+"}${cash(abs(x))}`;

    // All cycles, each of them once, and what 1,000 becomes in them. An amount in yen is long, so the yen stand at the back, or at the start.
    const CYCLES = [], visit = (path) => { if (path.length > 1) CYCLES.push(path); for (let b = path[0] + 1; b < 4; b++) if (!path.includes(b)) visit([...path, b]); };
    for (let a = 0; a < 4; a++) visit([a]);
    CYCLES.forEach((C, i) => { const y = C.indexOf(3), first = y < 0 || C.length === 2 ? 0 : C.length === 3 ? y : (y + 2) % 4; CYCLES[i] = [...C.slice(first), ...C.slice(0, first)]; });
    let fee = 0, shown = 0, player = null, now = null, own = [0, 2], used = false, tall = 0, aim = 0, raf = 0, begin = 0, dots = [], quick = false, drawn = "";
    const amounts = (C) => { const M = [1000]; C.forEach((a, i) => M.push(M[i] * rates[a][C[(i + 1) % C.length]] * (1 - fee))); return M; }, result = (C) => amounts(C)[C.length];
    const best = () => CYCLES.reduce((q, C, i) => (result(C) > result(CYCLES[q]) + 1e-9 ? i : q), 0);

    /* The stairs go round once, from u = 0 to u = 1, and nearly close the ring. Between their two ends there's the gain. They rise
       evenly, so `tall` is the height of the whole round. It grows more slowly for large gains: this is a picture, not a chart. */
    const X0 = small ? 216 : 228, Y0 = small ? 136 : 160, A = small ? 126 : 138, B = small ? 70 : 84, R = small ? 18 : 20, PLANKS = 46, WIDTHS = range(5, (i) => 5.4 + 1.8 * i), KW = WIDTHS.length;
    const height = (gain) => 82 * Math.tanh(gain / 2.6), angle = (u) => ((78 - 336 * u) * PI) / 180, point = (u, r = 0.92) => [X0 + A * r * cos(angle(u)), Y0 + B * r * sin(angle(u)) - tall * (u - 0.5)];
    const steps = range(PLANKS, (i) => { const u = (i + 0.5) / PLANKS, w = 0.62 * Math.hypot(A * sin(angle(u)), B * cos(angle(u))) * ((336 * PI) / 180 / PLANKS); return { u, w: max(0, min(KW - 1, Math.round((w - 5.4) / 1.8))) }; }).sort((p, q) => sin(angle(p.u)) - sin(angle(q.u)));
    const plain = new Lines(board, [...WIDTHS.map((w) => [mix("var(--vz-edge)", 46), w]), ...WIDTHS.map((w) => ["var(--vz-edge)", w])], { light: 0 });
    const lit = new Lines(board, ["cur", "ok", "bad"].flatMap((c) => [...WIDTHS.map((w) => [mix(`var(--vz-${c})`, 48), w]), ...WIDTHS.map((w) => [`var(--vz-${c})`, w])]), { fade: 0.16, light: 0.7 });
    for (const l of [plain, lit]) l.set({ ends: [], kind: [], ...(l === lit ? { from: [], to: [] } : {}) });

    const film = () => [{ p: "start", ms: 3600 }, ...CYCLES[shown].map((_, i) => ({ p: "go", i, ms: i ? 2600 : 3000 })), { p: "end", paper: true }];
    function draw(f, instant) {
      const m = CYCLES[shown].length, still = instant || reduced.matches;
      now = f;
      cancelAnimationFrame(raf);
      aim = height(result(CYCLES[shown]) - 1000);
      if (still || !player) tall = aim;
      begin = still ? -1e9 : performance.now();
      const [a, b, seconds] = f.p === "start" ? [0, 0, 0] : f.p === "go" ? [f.i, f.i + 1, 1.3] : [m, m + 1, quick ? 0 : 0.9];
      board.clock(still || !seconds ? b : a, 0);
      if (!still && seconds) board.clock(b, seconds);
      paint(still);
      facts2(f);
      ui.setCaption(say(f));
    }
    // After a change by the reader, the last picture is there at once.
    const jump = () => { quick = true; swap(player, film()); quick = false; };
    // The money goes along the stairs, and the stairs move to their new height. Each picture calls the next one, until everything has arrived.
    function paint(still) {
      const f = now, C = CYCLES[shown], m = C.length, M = amounts(C), end = f.p === "end", part = f.p === "go" ? min(1, (performance.now() - begin) / 1300) : 1, moving = abs(aim - tall) > 0.4;
      tall = moving ? tall + (aim - tall) * 0.22 : aim;
      const done = end ? m : f.p === "go" ? (part < 1 ? f.i : f.i + 1) : 0, gain = M[m] - 1000, up = gain >= 0, tone = up ? "is-ok" : "is-bad", L = [], stops = range(m + 1, (i) => point(i / m));
      const [first, last] = [stops[0], stops[m]];

      /* the stairs */
      const P = { ends: [], kind: [] }, Q = { ends: [], kind: [], from: [], to: [] }, put = (G, u, kind, T, low) => { const p = point(u, 0.8), q = point(u, 1.04); G.ends.push(p[0], p[1] + low, q[0], q[1] + low); G.kind.push(kind); if (G.from) { G.from.push(T); G.to.push(T); } };
      const free = steps.filter(({ u }) => { const [x, y] = point(u); return !stops.some((p) => Math.hypot(p[0] - x, p[1] - y) < R + 5); });
      for (const { u, w } of free) { put(P, u, w, 0, 4.5); put(P, u, KW + w, 0, 0); }
      if (f.p !== "start") for (const { u, w } of free) { put(Q, u, w, u * m, 4.5); put(Q, u, KW + w, u * m, 0); }
      if (end) for (const { u, w } of free) { const c = (up ? 2 : 4) * KW, T = m + 0.05 + 0.8 * u; put(Q, u, c + w, T, 4.5); put(Q, u, c + KW + w, T, 0); }
      const id = [tall.toFixed(1), f.p, f.i, shown, up].join();
      if (id !== drawn) { drawn = id; plain.set(P); lit.set(Q); }

      /* the difference between the two ends */
      if (end && abs(tall) > 27) {
        const y1 = first[1], y2 = last[1] + (tall > 0 ? R + 3 : -R - 3);
        L.push({ k: "lv", t: "line", x: first[0] - R - 2, y: y1, x2: last[0] - 62, y2: y1, c: "is-hair" }, { k: "bar", t: "cell", x: last[0], y: (y1 + y2) / 2, w: 11, h: abs(y1 - y2), r: 3, c: `${tone} is-f`, g: 0.2, z: 0.4, start: [last[0], y1, 11, 1], time: 0.6, delay: still || quick ? 0 : 0.5, ease: "io" });
        L.push({ k: "gain", t: "text", x: last[0] + (up ? -14 : 26), y: up ? min((y1 + y2) / 2, y1 - 12) : max((y1 + last[1]) / 2 + 10, y1 + R + 13), a: up ? "end" : "start", s: signed(gain), f: 17, c: `is-num is-strong ${tone}`, delay: still || quick ? 0 : 0.7 });
      }
      // The coin is the money on its way. It's behind the nodes, so it goes into each of them and comes out with a new sign.
      if (part < 1) { const [x, y] = point((f.i + part) / m); L.push({ k: "coin", t: "dot", x, y: y - 8, r: small ? 11 : 12.5, s: SIGNS[C[f.i]], f: 15, c: "is-c3 is-f", g: 0.3, z: 1.2 }); }

      /* the currencies, the amounts and the rates */
      stops.forEach(([x, y], i) => {
        const here = i === done && !end, mine = i <= done, a = C[i % m];
        L.push({ k: i < m ? `c${a}` : "back", t: "dot", x, y, r: R, s: NAMES[a], f: small ? 11.5 : 12.5, c: end ? (i === m ? `${tone} is-f` : i ? tone : "is-cur") : here ? "is-cur is-f" : mine ? "is-cur" : "", g: (end && i === m) || here ? 0.25 : 0, z: 0.7, say: `${NAMES[a]}${mine ? `: ${cash(M[i])}` : ""}` });
        if (!mine) return;
        const side = i % m && abs(cos(angle(i / m))) > 0.5 ? (cos(angle(i / m)) > 0 ? 1 : -1) : 0, over = i % m ? true : tall > -12 === (i === m), big = i === m && end;
        L.push({ k: `m${i}`, t: "text", x: side ? x + side * (R + 8) : i % m ? x : x + (i ? -6 : 6), y: side ? y : y + (over ? -1 : 1) * (R + (big ? 17 : 14)), a: side > 0 ? "start" : side < 0 ? "end" : "middle", s: cash(M[i]), f: big ? 19 : 14, c: `is-num is-strong ${big ? tone : here ? "is-cur" : ""}` });
      });
      C.forEach((a, i) => {
        const u = (i + 0.5) / m, [x, y] = point(u, 1.04), c = cos(angle(u)), d = sin(angle(u)), b = C[(i + 1) % m], on = f.p === "go" && f.i === i;
        L.push({ k: `r${a}-${b}`, t: "text", x: x + c * 14, y: y + d * 18 + (d > 0 ? 6 : -2), a: c > 0.3 ? "start" : c < -0.3 ? "end" : "middle", s: written(a, b), f: 13, c: `is-code ${on ? "is-cur is-strong" : ""}` });
      });

      /* the table of the rates */
      const TX = small ? 58 : 504, CW = small ? 90 : 68, CH = small ? 30 : 33, TY = small ? 356 : 58, X = (b) => TX + (b + 0.5) * CW, Y = (a) => TY + (a + 0.5) * CH;
      L.push({ k: "tt", t: "text", x: small ? 14 : TX - 40, y: TY - 34, a: "start", s: "rates[a][b]", f: 14, c: "is-code" });
      for (let i = 0; i < 4; i++) { const from = C.includes(i); L.push({ k: `ha${i}`, t: "text", x: TX - 10, y: Y(i), a: "end", s: NAMES[i], f: 12.5, c: from ? "is-strong" : "" }, { k: `hb${i}`, t: "text", x: X(i), y: TY - 11, s: NAMES[i], f: 12.5, c: from ? "is-strong" : "" }); }
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
        const i = C.indexOf(a), mine = i >= 0 && C[(i + 1) % m] === b, on = mine && f.p === "go" && f.i === i, pick = used && a === own[0] && b === own[1];
        L.push({ k: `x${a}-${b}`, t: "cell", x: X(b), y: Y(a), w: CW - 5, h: CH - 5, r: 6, s: written(a, b), f: small ? 12.5 : 12, c: `is-mono ${a === b ? "" : "is-grab"} ${on ? "is-cur is-f" : mine ? (end ? tone : i < done ? "is-cur" : "is-thick") : ""}`, g: 0, z: mine ? 0.5 : 0.2, o: a === b ? 0.5 : 1, say: t(`from ${NAMES[a]} to ${NAMES[b]}: ${written(a, b)}`, `${NAMES[a]} → ${NAMES[b]}: ${written(a, b)}`) });
        if (pick) L.push({ k: "pick", t: "area", x: X(b) - CW / 2 - 0.5, y: Y(a) - CH / 2 - 0.5, w: CW + 1, h: CH + 1, r: 8.5, c: "is-cur is-line", tone: "var(--fg)" });
      }

      /* the 20 cycles as points on an axis, with equal ones above each other */
      const DX = small ? 18 : 466, DW = small ? 394 : 308, DY = small ? 582 : 316, r = 4, tallest = small ? 76 : 80, all = CYCLES.map((q, i) => [result(q), i]).sort((p, q) => q[0] - p[0]), lo = min(984, all[19][0] - 1), hi = max(1004.5, all[0][0] + 1.5), V2 = (v) => DX + (DW * (v - lo)) / (hi - lo), zero = V2(1000);
      L.push({ k: "at", t: "text", x: DX, y: DY - tallest - 12, a: "start", s: t(`1,000 after one round, in all ${CYCLES.length} cycles`, `${comma(1000)} jokaisen ${CYCLES.length} syklin jälkeen`), f: 13 });
      L.push({ k: "az", t: "area", x: zero, y: DY - tallest, w: DX + DW - zero, h: tallest, r: 4, c: "is-ok is-soft" }, { k: "ax", t: "line", x: DX, y: DY, x2: DX + DW, y2: DY, c: "is-axis" }, { k: "a0", t: "line", x: zero, y: DY - tallest, x2: zero, y2: DY + 4, c: "is-axis" });
      L.push({ k: "an", t: "text", x: zero, y: DY + 15, s: comma(1000), f: 12 }, { k: "al", t: "text", x: DX, y: DY + 15, a: "start", s: t("loss", "tappio"), f: 12 }, { k: "ar", t: "text", x: DX + DW, y: DY + 15, a: "end", s: t("gain", "voitto"), f: 12, c: "is-ok" });
      dots = [];
      for (const [v, i] of all) {
        const x = V2(v), mine = i === shown;
        let level = 0;
        while (dots.some((q) => q.level === level && abs(q.x - x) < 2 * r + (mine || q.i === shown ? 2 : 0.6))) level++;
        dots.push({ x, y: DY - 6 - level * (2 * r + 1), level, i });
        L.push({ k: `q${i}`, t: "dot", x, y: DY - 6 - level * (2 * r + 1), r: mine ? r + 1.5 : r, c: `is-pick ${v > 1000 ? "is-ok is-f" : mine ? "is-bad is-f" : ""}`, g: mine ? 0.3 : 0, z: mine ? 0.8 : 0.3, say: `${[...CYCLES[i], CYCLES[i][0]].map((q) => NAMES[q]).join(" → ")}: ${cash(v)}` });
      }
      board.draw(L, still || moving);
      if (part < 1 || moving) raf = requestAnimationFrame(() => paint(false));
    }
    function facts2(f) {
      const C = CYCLES[shown], m = C.length, M = amounts(C), gain = M[m] - 1000;
      // The rates are multiplied, and the weights are added. Both numbers belong to the part of the cycle that we've done so far.
      const far = M[f.p === "start" ? 0 : f.p === "go" ? f.i + 1 : m] / 1000;
      show([[fee ? (small ? t("product with fee", "tulo palkkioineen") : t("product with the fee", "tulo palkkion kanssa")) : small ? t("product of rates", "kurssien tulo") : t("product of the rates", "kurssien tulo"), fixed(far, far >= 100 ? 2 : far > 0.1 ? 4 : 6), f.p === "end" ? (gain > 0 ? "is-ok" : "is-bad") : ""],
        [small ? t("sum of weights", "painojen summa") : t("sum of the weights −log r", "painojen −log r summa"), num(fixed(0 - Math.log(far), 4))]]);
    }
    function say(f) {
      const C = CYCLES[shown], m = C.length, M = amounts(C), gain = M[m] - 1000, round = [...C, C[0]].map((q) => NAMES[q]).join(" → "), a = C[0], top = shown === best();
      if (f.p === "start") return t(`We start with 1,000 ${MANY[a]} and go round once, with one exchange on every side. If the last step is **higher** than the first one, we've made money.`, `Aluksi meillä on ${nb(`1 000 ${MANY[a]}`)}. Portaiden jokainen sivu on yksi vaihto. Jos portaat **nousevat**, rahaa on lopussa enemmän.`);
      if (f.p === "go") {
        const i = f.i, b = C[(i + 1) % m], q = C[i], sum = nb(`${cash(M[i])} · ${written(q, b)}`);
        return fee ? t(`On every side, we multiply our money by the exchange rate and pay **the fee** to the bank. Only the last number is in ${MANY[a]} again.`, `${nb(`${cash(M[i])} ${WITH[q]}`)} saa ${sum} ${MANY[b]}, mutta pankki ottaa palkkion. Nyt meillä on ${nb(`**${cash(M[i + 1])}** ${MANY[b]}`)}.`) : t(`On every side, we multiply our money by the **exchange rate**. Only the last number is in ${MANY[a]} again, and can be compared with the 1,000 at the start.`, `${nb(`${cash(M[i])} ${WITH[q]}`)} saa ${sum} = ${nb(`**${cash(M[i + 1])}** ${MANY[b]}`)}.`);
      }
      if (gain > 0) return t(`After one round, we have **${cash(M[m])}** ${MANY[a]}, a gain of ${cash(gain)}. The sum of the weights is below 0, which makes this a **negative cycle**.`, `Kierroksen jälkeen meillä on **${cash(M[m])}** ${MANY[a]}, eli voitto on ${cash(gain)}. Painojen summa on alle 0, joten tämä on **negatiivinen sykli**.`);
      return top ? t(`None of the cycles makes money now. Even the best one, ${nb(round)}, loses ${cash(-gain)}.`, `Nyt millään syklillä ei voita. Paras sykli on ${nb(round)}, ja siinäkin häviää ${cash(-gain)}.`) : t(`On the way round ${nb(round)}, 1,000 ${MANY[a]} turn into **${cash(M[m])}**. This is a loss of ${cash(-gain)}.`, `Syklin ${nb(round)} jälkeen ${nb(`1 000 ${OUT[a]}`)} on jäljellä **${cash(M[m])}**. Tappio on ${cash(-gain)}.`);
    }

    /* the tools */
    const T = tools(ui), unit = () => 10 ** digits(...own), label = () => t(`Rate ${NAMES[own[0]]} → ${NAMES[own[1]]}`, `Kurssi ${NAMES[own[0]]} → ${NAMES[own[1]]}`), base = () => RATES[own[0]][own[1]] * unit();
    const rate = T.slider(label(), { min: Math.ceil(base() * 0.99), max: Math.floor(base() * 1.01), value: Math.round(base()), format: (v) => fixed(v / unit(), digits(...own)) }, (v) => { rates[own[0]][own[1]] = v / unit(); used = true; changed(); });
    const cost = T.slider(t("Fee", "Palkkio"), { min: 0, max: 20, value: 0, format: (v) => `${fixed(v / 100, 2)}\u00a0%` }, (v) => { fee = v / 10000; changed(); });
    const again = T.button(t("Original rates", "Alkuperäiset kurssit"), () => { RATES.forEach((row, a) => row.forEach((v, b) => { rates[a][b] = v; })); fee = 0; cost.set(0); used = false; rate.set(Math.round(base())); changed(); });
    const fresh = () => { again.disabled = !fee && rates.every((row, a) => row.every((v, b) => abs(v - RATES[a][b]) < 1e-9)); };
    // After a change, the figure shows the best cycle.
    function changed() { fresh(); shown = best(); jump(); }
    function choose(a, b) { own = [a, b]; used = true; rate.el.querySelector(".viz-label").textContent = label(); rate.input.setAttribute("aria-label", label()); rate.input.min = Math.ceil(base() * 0.99); rate.input.max = Math.floor(base() * 1.01); rate.set(Math.round(rates[a][b] * unit())); }
    fresh();
    shown = best();
    player = story(fig, film(), draw, 2600, say);
    const see = (i) => { if (i !== shown) { shown = i; jump(); } };
    board.pick((key) => { if (/^q\d/.test(key)) see(+key.slice(1)); });
    // The points are small, so a click close to one is enough.
    board.svg.addEventListener("click", (e) => { const [x, y] = board.at(e), far = (q) => Math.hypot(q.x - x, q.y - y), q = dots.reduce((p, d) => (far(d) < far(p) ? d : p)); if (far(q) < 16) see(q.i); });
    let held = null;
    board.drag((key, x, y, phase) => {
      const [a, b] = key.slice(1).split("-").map(Number);
      if (phase === "start") { if (player.playing) player.pause(); choose(a, b); held = { y, v: +rate.input.value }; paint(false); return; }
      if (phase === "end") return;
      const v = max(+rate.input.min, min(+rate.input.max, held.v + Math.round((held.y - y) / 4)));
      if (v !== +rate.input.value) { rate.set(v); rates[a][b] = v / unit(); changed(); }
    });
    player.playWhenVisible();
  });

  // On the Finnish pages: the graph alone, without any solution, or with the path of the text.
  function still(fig, example) {
    const small = narrow(fig), W = small ? 430 : 700, weights = EDGES.map((e) => e[2]), at = small ? places(62, 46, 304, 146) : places(120, 46, 450, 166), path = [0, 2, 1], w = [1, 4], total = sum(w);
    const N = network({ at, weights, ...(small ? { r: 23, f: 18, wide: 11.5, sign: 12.5 } : { r: 26 }) }), { G } = N, Y = small ? 270 : 298, X = small ? 60 : 160, unit = small ? 52 : 66;
    const ui = frame(fig, { title: example ? t("The length of a path", "Kuinka pitkä polku on?") : t("A weighted graph", "Painotettu verkko") });
    const board = new Board(ui, W, (example ? 60 : 0) + (small ? 236 : 256)), pipes = new Pipes(board, ["var(--vz-cur)"], { wide: small ? 11.5 : 13 }), on = path.slice(1).map((b, i) => G.find(path[i], b));
    if (!example) { pipes.set(N.pipes()); board.draw([...N.heads(), ...G.nodes(), ...N.signs()], true); ui.setCaption(t("Every mark on a pipe is one unit of its weight.", "Putken jokainen merkki on yksi yksikkö painoa.")); return; }
    const start = (i) => sum(w.slice(0, i)), x = (i) => X + unit * start(i);
    pipes.set([...N.pipes(), ...w.map((n, i) => ({ from: [x(i), Y], to: [x(i + 1), Y], weight: n }))]);
    pipes.flow([...on.map((e, i) => [e, 0, start(i), start(i + 1)]), ...w.map((_, i) => [EDGES.length + i, 0, start(i), start(i + 1)])]);
    function draw(run, empty = false) {
      if (run) draw(false, true);
      const late = (i) => (run ? 0.5 * start(i) : 0), there = (v) => path.includes(v) && (!empty || v === path[0]);
      board.draw([...N.heads((e) => (on.includes(e) && !empty ? "is-cur" : "")).map((q, e) => ({ ...q, delay: on.includes(e) ? late(on.indexOf(e) + 1) : 0 })), ...G.nodes((v) => ({ c: there(v) ? `is-cur ${v === path[0] ? "is-f" : ""}` : "", g: there(v) ? 0.15 : 0, delay: path.includes(v) ? late(path.indexOf(v)) : 0 })), ...N.signs((e) => ({ c: on.includes(e) && !empty ? "is-cur" : "", delay: on.includes(e) ? late(on.indexOf(e)) : 0 })),
        ...path.map((v, i) => ({ k: `j${i}`, t: "dot", x: x(i), y: Y, r: 11, s: name(v), f: 13, c: i ? (empty ? "" : "is-cur") : "is-cur is-f", g: 0, z: 0.4, delay: late(i) })), ...w.map((n, i) => ({ k: `l${i}`, t: "text", x: (x(i) + x(i + 1)) / 2, y: Y - 17, s: String(n), f: 14, c: "is-num" })),
        empty ? null : { k: "sum", t: "text", x: x(2) + 18, y: Y, s: `= ${total}`, a: "start", f: 18, c: "is-num is-cur", delay: late(2) }], !run);
      board.clock(run || empty ? 0 : total + 2, 0);
      if (run) board.clock(total + 2, (total + 2) * 0.5);
    }
    ui.setCaption(t(`The path **${nb(way(path))}** has the length ${nb("1 + 4 = 5")}. The water passes one mark in every unit of time.`, `Polun **${nb(way(path))}** pituus on ${nb("1 + 4 = 5")}. Vesi ohittaa putkessa yhden merkin aikayksikössä.`));
    draw(false);
    onView(fig, () => setTimeout(() => { if (!reduced.matches) draw(true); }, 700));
  }

  /* -------------------------------------------- negative weights & negative cycle detection */
  register("negative-weights", (fig) => {
    const small = narrow(fig), W = small ? 430 : 780, H = small ? 426 : 368, N = 4;
    let backW = -2, player = null;
    const ui = frame(fig, { title: t("Finding a negative cycle with one more round", "Miten Bellman–Ford tunnistaa negatiivisen syklin?"), split: true });
    const board = new Board(ui, W, H, { min: small ? 340 : 580 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
std::vector<long long> distance = bellman_ford(n, edges, start);  §bf
for (auto [a, b, weight] : edges) {  §check
    if (distance[a] != infinity && distance[a] + weight < distance[b]) {  §check
        return true;  §bad
    }
}
return false;  §ok`,
      python: `
distance = bellman_ford(n, edges, start)  §bf
for a, b, weight in edges:  §check
    if distance[a] != infinity and distance[a] + weight < distance[b]:  §check
        return True  §bad
return False  §ok`,
    });
    const AT = small ? [[54, 96], [174, 96], [286, 48], [362, 134]] : [[114, 96], [298, 96], [492, 48], [646, 128]];
    const edgesOf = () => [[0, 1, 1], [1, 2, 1], [2, 1, backW], [1, 3, 1]];

    function make() {
      const E = edgesOf(), d = Array(N).fill(Infinity), hist = [], F = [];
      d[0] = 0;
      hist.push({ label: t("start", "alku"), d: d.slice(), changed: [0] });
      F.push({ p: "start", round: 0, d: d.slice(), hist: hist.map((r) => ({ ...r })), edge: -1, code: ["bf"], hold: 2.4, cap: t(`The cycle 1 → 2 → 1 has the length ` + nb(`1 ${backW < 0 ? "−" : "+"} ${Math.abs(backW)} = **${num(1 + backW)}**`) + `. We start at node 0 and write down all distances after every round.`, `Aloitetaan solmusta 0 etäisyydellä 0. Syklin 1 → 2 → 1 kokonaispaino on ` + nb(`1 + (${num(backW)}) = **${num(1 + backW)}**`) + `.`) });
      // n - 1 = 3 standard Bellman-Ford rounds + 1 extra detection round
      for (let r = 1; r <= N; r++) {
        const extra = r === N, changed = [];
        let hitEdge = -1;
        for (let ei = 0; ei < E.length; ei++) {
          const [a, b, w] = E[ei];
          if (d[a] < Infinity && d[a] + w < d[b]) {
            d[b] = d[a] + w;
            changed.push(b);
            if (hitEdge < 0) hitEdge = ei;
          }
        }
        hist.push({ label: extra ? t("round 4 (check)", "kierros 4 (tark.)") : t(`round ${r}`, `kierros ${r}`), d: d.slice(), changed, extra });
        F.push({
          p: extra ? (changed.length ? "cycle" : "safe") : "round",
          round: r, d: d.slice(), hist: hist.map((q) => ({ ...q })), edge: hitEdge, changed,
          code: extra ? ["check", changed.length ? "bad" : "ok"] : ["bf"],
          paper: extra,
          hold: extra ? 5 : 2.1,
          cap: extra
            ? () => (changed.length
              ? t(`In the additional round, the distances **still change**. There must be a negative cycle, and the function returns \`${inPython() ? "True" : "true"}\`.`, `**4. kierroksella** etäisyys **pienenee yhä**! Se todistaa negatiivisen syklin, joten funktio palauttaa \`True\`.`)
              : t(`The additional round **changes nothing**${backW === -1 ? ", since a cycle with the length 0 doesn't make a path any shorter" : ""}. There's no negative cycle, and the function returns \`${inPython() ? "False" : "false"}\`.`, `**4. kierroksella** mikään etäisyys ei enää muutu, joten negatiivista sykliä ei ole.`))
            : changed.length
              ? t(`The graph has 4 nodes. This means that ${nb("n − 1 = 3")} rounds are enough if there's no negative cycle. Here, ${1 + backW < 0 ? "the distances **change in every one** of them" : "nothing changes after the first one"}.`, `Kierros ${r} käy läpi kaikki kaaret.`)
              : t(`The graph has 4 nodes. This means that ${nb("n − 1 = 3")} rounds are enough if there's no negative cycle. Here, ${1 + backW < 0 ? "the distances **change in every one** of them" : "nothing changes after the first one"}.`, `Kierros ${r}: mikään etäisyys ei enää pienene.`),
        });
      }
      return F;
    }

    function draw(f, instant) {
      const L = [], E = edgesOf(), G = graph({ at: AT, edges: E, r: small ? 21 : 25, f: small ? 16 : 19, directed: true });
      const negCycle = 1 + backW < 0, caught = f.p === "cycle";
      L.push(...G.edges((e, a, b) => {
        const isLoop = (a === 1 && b === 2) || (a === 2 && b === 1);
        const c = caught && isLoop ? "is-bad is-wide is-flow" : e === 2 && backW < 0 ? "is-c0 is-bold" : f.edge === e ? "is-cur is-bold" : "";
        return { c, g: caught && isLoop ? 0.3 : 0.04 };
      }));
      L.push(...G.weights((e) => ({
        s: num(E[e][2]), c: e === 2 ? (backW < 0 ? "is-bad is-f" : "is-ok") : "", g: e === 2 && backW < 0 ? 0.25 : 0,
      })));
      L.push(...G.nodes((v) => {
        const hit = f.changed && f.changed.includes(v);
        const c = caught && hit ? "is-bad is-f" : f.p === "safe" ? "is-ok" : hit ? "is-cur is-f" : v === 0 ? "is-cur" : "";
        return { c, g: hit ? 0.28 : 0, z: hit ? 0.8 : 0.4, sub: f.d[v] === Infinity ? "∞" : num(f.d[v]) };
      }));

      // Round-by-round distance history table below graph
      const tx = small ? 116 : 210, ty = 192, cw = small ? 72 : 120, rh = 32;
      for (let v = 0; v < N; v++) L.push({ k: `nh${v}`, t: "text", x: tx + (v + 0.5) * cw, y: ty - 14, s: `node ${v}`, f: 12, c: "is-code" });
      f.hist.forEach((row, r) => {
        const y = ty + (r + 0.5) * rh;
        L.push({ k: `rl${r}`, t: "text", x: tx - 10, y, a: "end", s: row.label, f: small ? 11 : 12.5, c: row.extra ? (row.changed.length ? "is-bad is-strong" : "is-ok is-strong") : "is-code" });
        for (let v = 0; v < N; v++) {
          const val = row.d[v], ch = row.changed.includes(v);
          const c = row.extra ? (ch ? "is-bad is-f" : "is-ok") : ch ? "is-cur" : "is-slot";
          L.push({ k: `rc${r}-${v}`, t: "cell", x: tx + (v + 0.5) * cw, y, w: cw - 8, h: rh - 5, r: 7, s: val === Infinity ? "∞" : num(val), f: 14.5, c: `is-mono ${c}`, g: row.extra && ch ? 0.28 : 0, z: ch ? 0.5 : 0.15 });
        }
      });

      board.draw(L, instant);
      program.set(...(f.code || []));
      show([
        [t("cycle 1 → 2 → 1", "sykli 1 → 2 → 1"), num(1 + backW), negCycle ? "is-bad" : "is-ok"],
        [t("round", "kierros"), `${f.round} / ${N}`],
        [t("negative cycle?", "neg. sykli?"), f.p === "cycle" ? "true" : f.p === "safe" ? "false" : "…", f.p === "cycle" ? "is-bad" : f.p === "safe" ? "is-ok" : ""],
      ]);
      ui.setCaption(typeof f.cap === "function" ? f.cap() : f.cap);
    }

    player = film(fig, make(), 1000, draw);
    inPython(() => draw(player.frames[player.i], true));
    const T = tools(ui);
    T.toggle(t("Weight of 2 → 1", "Kaaren 2 → 1 paino"), [[-2, "−2 (cycle −1)"], [-1, "−1 (cycle 0)"], [0, "0 (cycle +1)"], [1, "+1 (cycle +2)"]], -2, (v) => { backW = v; replay(player, make()); });
    player.playWhenVisible();
  });
})();
