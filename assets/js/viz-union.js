/* Figures for chapter 15: union–find and spanning trees. In all of them, a component has a soft colour around its nodes
   and edges, and when two components become one, the colour of the larger one flows along the edges into the smaller one.
   union-find, tree-graph, spanning and kruskal are also on a Finnish page, where the nodes have the numbers 1 to n and the
   code is another one. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, reduced } = V;
  const { Board, Lines, Points, Pool, Program, graph, t, tools, facts, film, swap, replay, rng, shuffle, ramp, range, plural, comma, fixed, workerStage } = V.kit;
  const LABYRINTH_WORKER = new URL("labyrinth-worker.js?v=789b1c7b42", document.currentScript.src).href;

  const FI = V.lang === "fi";
  const narrow = (fig) => fig.clientWidth < 560;
  const name = (v) => String(t(v, v + 1));
  const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${t("and", "ja")} ${xs[xs.length - 1]}`);
  const mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`;

  // The structure of the chapter. It counts the links that it follows. Without `rule`, the component of a always comes
  // under the one of b. With `short`, each node on the way gets a link to the parent of its parent.
  class UnionFind {
    constructor(n, { rule = true, short = false } = {}) { Object.assign(this, { link: range(n), size: Array(n).fill(1), count: n, links: 0, rule, short }); }
    find(x) {
      while (this.link[x] !== x) {
        if (this.short) this.link[x] = this.link[this.link[x]];
        x = this.link[x];
        this.links++;
      }
      return x;
    }
    join(a, b) {
      let small = this.find(a), large = this.find(b);
      if (small === large) return false;
      if (this.rule && this.size[small] > this.size[large]) [small, large] = [large, small];
      this.link[small] = large;
      this.size[large] += this.size[small];
      this.count--;
      return true;
    }
  }

  /* The class `Components` of the chapter, for a whole list of edges. For each edge that joins two components, `steps` has
     { e, small, large, nodes }: the number that disappears, the one that stays, and the nodes that change. */
  function joins(n, edges, rule = true) {
    const number = range(n), nodes = range(n, (v) => [v]), out = [];
    let changed = 0;
    edges.forEach(([a, b], e) => {
      let small = number[a], large = number[b];
      if (small === large) return;
      if (rule && nodes[small].length > nodes[large].length) [small, large] = [large, small];
      const moved = nodes[small];
      for (const v of moved) { number[v] = large; nodes[large].push(v); }
      nodes[small] = [];
      changed += moved.length;
      out.push({ e, small, large, nodes: moved, changed });
    });
    return { steps: out, number, changed };
  }
  /* A colour from 0 to `hues` − 1 for each number, so that two components next to each other never have the same one. This
     goes through the steps backwards: when a component comes back, it gets a colour that none of its neighbours has. */
  function colours(n, edges, { steps, number }, hues, rand) {
    const near = range(n, () => []), now = [...number], hue = Array(n).fill(-1), used = Array(hues).fill(0);
    for (const [a, b] of edges) { near[a].push(b); near[b].push(a); }
    const pick = (c, taken) => { let best = -1, least = Infinity; for (let i = 0; i < hues; i++) { const cost = (taken.has(i) ? 1e6 : 0) + used[i] + 3 * rand(); if (cost < least) { least = cost; best = i; } } hue[c] = best; used[best]++; };
    for (const c of new Set(number)) pick(c, new Set());
    for (const { small, nodes } of [...steps].reverse()) {
      for (const v of nodes) now[v] = small;
      const taken = new Set();
      for (const v of nodes) for (const u of near[v]) if (now[u] !== small) taken.add(hue[now[u]]);
      pick(small, taken);
    }
    return hue;
  }

  // n places in a box that keep a distance from each other. Each one is the best of a few random places.
  function spread(n, w, h, rand, tries = 8) {
    const d = Math.sqrt((w * h) / n), cols = Math.ceil(w / d), rows = Math.ceil(h / d), cells = range(cols * rows, () => []), P = [];
    while (P.length < n) {
      let best = null, most = -1;
      for (let i = 0; i < tries; i++) {
        const x = w * rand(), y = h * rand(), cx = Math.floor(x / d), cy = Math.floor(y / d);
        let far = 4 * d * d;
        for (let j = Math.max(0, cy - 1); j <= Math.min(rows - 1, cy + 1); j++) for (let k = Math.max(0, cx - 1); k <= Math.min(cols - 1, cx + 1); k++) for (const v of cells[j * cols + k]) far = Math.min(far, (P[v][0] - x) ** 2 + (P[v][1] - y) ** 2);
        if (far > most) { most = far; best = [x, y, cy * cols + cx]; }
      }
      cells[best[2]].push(P.length);
      P.push(best.slice(0, 2));
    }
    return P;
  }
  // All pairs of places whose distance is less than `reach`, as edges [a, b, distance].
  function closePairs(P, reach) {
    const order = range(P.length).sort((a, b) => P[a][0] - P[b][0]), out = [];
    order.forEach((a, i) => { for (let j = i + 1; j < order.length && P[order[j]][0] - P[a][0] < reach; j++) { const b = order[j], d = Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]); if (d < reach) out.push(a < b ? [a, b, d] : [b, a, d]); } });
    return out;
  }

  // Lines of the same height, for a quiet map in the background: [x, y, x2, y2, number of the level].
  function contours(high, W, H, levels, step = 8) {
    const out = [];
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
      const X = Math.min(W, x + step), Y = Math.min(H, y + step), P = [[x, y], [X, y], [X, Y], [x, Y]], z = P.map((p) => high(...p));
      levels.forEach((at, l) => {
        const cut = [];
        range(4, (i) => { const j = (i + 1) % 4; if (z[i] < at !== z[j] < at) { const u = (at - z[i]) / (z[j] - z[i]); cut.push(P[i][0] + (P[j][0] - P[i][0]) * u, P[i][1] + (P[j][1] - P[i][1]) * u); } });
        for (let i = 0; i + 3 < cut.length; i += 4) out.push([...cut.slice(i, i + 4), l]);
      });
    }
    return out;
  }
  // The neighbours of each node as [node, edge].
  function neighbours(n, edges) {
    const next = range(n, () => []);
    edges.forEach(([a, b], e) => { next[a].push([b, e]); next[b].push([a, e]); });
    return next;
  }
  // The shortest way from a to b as a list of nodes, or null.
  function wayTo(next, a, b) {
    const from = new Map([[a, -1]]), queue = [a];
    for (const v of queue) for (const [u] of next[v]) if (!from.has(u)) { from.set(u, v); queue.push(u); }
    if (!from.has(b)) return null;
    const way = [b];
    while (way[0] !== a) way.unshift(from.get(way[0]));
    return way;
  }
  // A cycle as a list of nodes, which begins and ends with the same one. It has the last edge that closes a cycle.
  function cycleIn(n, edges) {
    const U = new UnionFind(n);
    let cycle = null;
    edges.forEach(([a, b], e) => { if (!U.join(a, b)) cycle = [...wayTo(neighbours(n, edges.slice(0, e)), a, b), a]; });
    return cycle;
  }
  // The number of all cycles in a small graph. Each one is found from its smallest node, once in each direction.
  function countCycles(next) {
    let count = 0;
    const go = (v, start, on) => { for (const [u] of next[v]) if (u === start && on.length > 2) count++; else if (u > start && !on.includes(u)) go(u, start, [...on, u]); };
    next.forEach((l, v) => go(v, v, [v]));
    return count / 2;
  }
  // Does the way through these nodes use the edge a–b?
  const uses = (way, a, b) => !!way && way.some((v, i) => i && ((v === a && way[i - 1] === b) || (v === b && way[i - 1] === a)));

  // The way of an edge from the middle of node u to the middle of node v: two points, or nine if the edge is bent.
  function along(at, edge, u, v) {
    if (u === v) return [at[v]];
    if (!edge || !edge[3]) return [at[u], at[v]];
    const g = graph({ at, edges: [edge], r: 0 });
    return range(9, (j) => (j === 0 ? at[u] : j === 8 ? at[v] : g.on(u, v, j / 8)));
  }
  /* How a colour runs over a new edge from node a to node b, and then through the whole component of b. This gives lines for
     a Pool, and `when` has the moment at which the colour comes to each node. `next` has the neighbours of each node as
     [node, edge], and points(u, v, edge) gives the way of an edge. All moments are on the clock of the board. */
  function flood(next, points, [a, b, edge], colour, { at, first = 0.3, each = 0.2, on = true }) {
    const when = new Map([[b, at + first]]), queue = [b], lines = [];
    const go = (u, v, e, from, to) => { const P = points(u, v, e), m = P.length - 1; range(m, (i) => lines.push([...P[i], ...P[i + 1], colour, from + ((to - from) * i) / m, from + ((to - from) * (i + 1)) / m])); lines.push([...P[m], ...P[m], colour, to, to]); };
    go(a, b, edge, at, at + first);
    if (on) {
      for (const v of queue) for (const [u] of next[v]) if (!when.has(u)) { when.set(u, when.get(v) + each); queue.push(u); }
      for (const v of queue) for (const [u, e] of next[v]) if (when.get(u) >= when.get(v)) go(v, u, e, when.get(v), Math.max(when.get(v) + each / 4, when.get(u)));
    }
    return { lines, when };
  }
  // The colours of the components after a change. The part with the most nodes keeps its colour, and the others get a free one.
  function tones(n, edges, old) {
    const U = new UnionFind(n), parts = new Map(), out = [], used = new Set();
    for (const [a, b] of edges) U.join(a, b);
    range(n, (v) => { const c = U.find(v); parts.set(c, [...(parts.get(c) || []), v]); });
    for (const part of [...parts.values()].sort((p, q) => q.length - p.length || p[0] - q[0])) {
      const count = new Map();
      for (const v of part) count.set(old[v], (count.get(old[v]) || 0) + 1);
      const best = [...count].filter(([c]) => !used.has(c)).sort((p, q) => q[1] - p[1])[0], c = best ? best[0] : range(n).find((i) => !used.has(i) && !old.includes(i)) ?? range(n).find((i) => !used.has(i));
      used.add(c);
      for (const v of part) out[v] = c;
    }
    return out;
  }
  // The lines for a Pool that bring the new colours, from the edge that is new ([a, b, edge]) or from the ends of the one that is gone.
  function recolour(next, points, old, tone, { added, removed, at }) {
    const moved = new Set(range(old.length).filter((v) => old[v] !== tone[v])), done = new Set(), lines = [];
    const run = (way, on, z) => { const f = flood(next.map((l) => l.filter(([x]) => x !== way[0])), points, way, tone[way[0]], { at: z, first: 0.3, each: 0.16, on }); lines.push(...f.lines); for (const v of f.when.keys()) done.add(v); };
    if (added) { const [a, b, e] = added, [from, to] = moved.has(a) && !moved.has(b) ? [b, a] : [a, b]; run([from, to, e], moved.has(to), at); }
    for (const v of [...(removed || []), ...moved]) if (moved.has(v) && !done.has(v)) {
      const [p] = points(v, v, -1);
      done.add(v);
      lines.push([...p, ...p, tone[v], at + 0.05, at + 0.05]);
      for (const [u, e] of next[v]) if (!done.has(u)) run([v, u, e], true, at + 0.05);
    }
    return lines;
  }
  /* Shows the lines of a whole film in a Pool, when the clock of the board goes to step i. A colour that lies below a newer
     one is left out, because its edge would shine through a little. */
  function pour(board, pool, lines, i, seconds) {
    const id = lines.map((q) => { const a = `${q[0].toFixed(1)},${q[1].toFixed(1)}`, b = `${q[2].toFixed(1)},${q[3].toFixed(1)}`; return a < b ? `${a} ${b}` : `${b} ${a}`; });
    const top = (at) => { const seen = new Set(); return range(lines.length).reverse().filter((j) => { if (lines[j][6] > at) return true; if (seen.has(id[j])) return false; seen.add(id[j]); return true; }).reverse().map((j) => lines[j]); };
    clearTimeout(pool.wait);
    pool.set(top(seconds ? i - 2 : i));
    board.clock(i, seconds);
    if (seconds) pool.wait = setTimeout(() => pool.set(top(i)), 1000 * seconds + 150);
  }
  // The edge that is nearest to a place on the board, or -1 if all of them are too far away. A thin line is hard to hit.
  function nearestEdge(G, edges, [x, y], most = 17) {
    let best = -1;
    edges.forEach(([a, b], e) => range(25, (i) => { const [u, v] = G.on(a, b, 0.06 + (0.88 * i) / 24), d = Math.hypot(u - x, v - y); if (d < most) { most = d; best = e; } }));
    return best;
  }
  // Edges between near points: two points get one if no other point is in the circle between them. They never cross.
  function nearEdges(P, reach) {
    const pairs = closePairs(P, reach);
    return pairs.filter(([a, b, d]) => { const x = (P[a][0] + P[b][0]) / 2, y = (P[a][1] + P[b][1]) / 2; return !P.some((p, v) => v !== a && v !== b && Math.abs(p[0] - x) < d && Math.hypot(p[0] - x, p[1] - y) < d / 2); });
  }

  // Shows the code beside the drawing, or hides it in a view without code.
  function beside(ui, on) {
    for (const el of [ui.side, ui.head.querySelector(".code-switch")]) if (el) el.style.display = on ? "" : "none";
    ui.main.classList.toggle("is-split", on);
  }
  // An edge that would run through a third node goes round it: this is its bend, for `graph`.
  function aside(at, a, b, r) {
    const [x1, y1] = at[a], [x2, y2] = at[b], d = Math.hypot(x2 - x1, y2 - y1);
    let bend = 0, least = r;
    at.forEach(([x, y], v) => {
      if (v === a || v === b) return;
      const u = ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / d ** 2, off = ((x - x1) * (y1 - y2) + (y - y1) * (x2 - x1)) / d;
      if (u < 0.08 || u > 0.92 || Math.abs(off) >= least) return;
      least = Math.abs(off);
      bend = (off - (off < 0 ? -1 : 1) * (r + 4)) / (4 * u * (1 - u));
    });
    return bend;
  }

  // Sixteen colours for sixteen numbers. The number stands in the drawing, so two of them may look alike.
  const C = (i) => `var(--vz-c${i})`, SIXTEEN = [mix(C(0), 50, C(6)), C(1), mix(C(2), 50, C(5)), mix(C(0), 45, C(7)), mix(C(1), 50, C(5)), mix(C(1), 50, C(6)), C(5), C(3), C(6), mix(C(2), 55, C(3)), C(0), mix(C(5), 45, C(7)), C(4), mix(C(0), 50, C(3)), C(7), C(2)];

  /* The class `Components`: each village has the number of its component. First view: 16 villages and the roads that the
     reader builds. Second view: 3,000 villages, where the rule of the smaller component can be turned off. */
  register("relabel", (fig) => {
    const small = narrow(fig), W = small ? 420 : 760, H = small ? 400 : 376, R = small ? 16 : 18;
    const AT = small ? [[52, 48], [160, 36], [262, 54], [368, 40], [70, 144], [176, 132], [264, 150], [372, 142], [46, 248], [158, 236], [270, 252], [376, 242], [78, 350], [182, 342], [266, 356], [366, 348]]
      : [[84, 60], [236, 42], [492, 52], [664, 64], [128, 158], [294, 138], [452, 150], [618, 160], [62, 256], [232, 238], [510, 246], [694, 254], [142, 334], [318, 326], [440, 336], [608, 336]];
    // An order in which both components always have the same size, so one village has to change its number four times.
    const GOOD = [[9, 13], [2, 6], [4, 0], [11, 15], [5, 1], [12, 8], [3, 7], [14, 10], [9, 12], [6, 7], [4, 5], [14, 15], [9, 4], [7, 10], [5, 6]], LONG = 1.25;
    const ui = frame(fig, { title: "The numbers of the components", tabs: [["map", "16 villages"], ["many", "3,000 villages"]], tab: "map", onTab: (v) => { view = v; open(); } });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);
    const hills = [[0.36, 0.3, 0.15, 1], [0.86, 0.36, 0.13, 0.8], [0.5, 0.86, 0.13, 0.75], [0.08, 0.5, 0.13, 0.9], [0.74, 0.8, 0.12, 0.6], [0.6, 0.12, 0.12, 0.5]], ink = (share) => mix("var(--fg)", share, "transparent");
    const land = new Lines(board, [[ink(7), 0.9], [ink(12), 1.1]], { light: 0 }), pool = new Pool(board, SIXTEEN, { width: small ? 50 : 60, tint: 21, edge: 58 });
    const LAND = contours((x, y) => hills.reduce((s, [a, b, r, z]) => s + z * Math.exp(-((x - a * W) ** 2 + (y - b * H) ** 2) / (2 * (r * (W + H) / 2) ** 2)), 0), W, H, range(9, (l) => 0.13 * (l + 1)), 7);
    let view = "map", roads = [], drops = [], first = -1, player = null, G = null, begin = -1, crowd = null, cloud = null, lines = null, rule = true;

    /* --- 16 villages */
    // The film for a list of roads, and all colours of it at once: they appear when the clock of the board passes.
    function build(done, rest) {
      const number = range(16), nodes = range(16, (v) => [v]), marks = Array(16).fill(0), next = range(16, () => []), F = [{ number: [...number], marks: [...marks], moved: [], total: 0, hold: 1.9 }];
      roads = [];
      drops = AT.map((p, v) => [...p, ...p, v, 0, 0]);
      let total = 0;
      const edge = ([a, b]) => { const bend = aside(AT, a, b, R + 3); return bend ? [a, b, null, bend] : [a, b]; };
      const add = (road) => {
        const [a, b] = road, i = roads.length;
        let s = number[a], l = number[b];
        const same = s === l;
        if (!same && nodes[s].length > nodes[l].length) [s, l] = [l, s];
        const sizes = [nodes[s].length, nodes[l].length], moved = same ? [] : nodes[s], from = number[a] === l ? a : b, to = from === a ? b : a;
        // The colour comes over the new road and runs along the roads of the smaller component.
        const { lines: ways, when } = flood(next, (u, v, q) => along(AT, q, u, v), [from, to, edge(road)], l, { at: i + 0.12 / LONG, first: 0.3 / LONG, each: 0.2 / LONG, on: !same });
        drops.push(...ways);
        for (const v of moved) { number[v] = l; nodes[l].push(v); marks[v]++; }
        if (!same) nodes[s] = [];
        next[a].push([b, edge(road)]);
        next[b].push([a, edge(road)]);
        roads.push(edge(road));
        total += moved.length;
        F.push({ road: [a, b], same, sizes, to: l, number: [...number], marks: [...marks], moved: [...moved], when: new Map([...when].map(([v, z]) => [v, (z - i) * LONG])), total, hold: same ? 1.6 : sizes[1] === 1 ? 0.75 : 1.5 });
      };
      done.forEach(add);
      for (const r of rest) if (number[r[0]] !== number[r[1]]) add(r);
      G = graph({ at: AT, edges: roads, r: R, f: small ? 13.5 : 15 });
      return tell(F, done.length > 0);
    }
    function draw(f, instant) {
      if (view === "many") { drawMany(f, instant); return; }
      const i = player ? player.i : 0, L = [], late = (v) => (!instant && f.moved.includes(v) ? f.when.get(v) - 0.08 : 0);
      if (begin >= 0 && !instant) board.clock(begin);
      begin = -1;
      pour(board, pool, drops, i, instant ? 0 : LONG);
      L.push(...G.edges((e) => (e < i ? { c: "is-strong is-bold", start: AT[roads[e][0]], time: 0.4, ease: "io", o: 0.72 } : false)));
      L.push(...G.nodes((v) => ({ s: String(f.number[v]), c: `is-pick ${v === first ? "is-cur is-f" : ""}`, g: v === first ? 0.3 : 0, z: v === first ? 0.8 : 0.4, delay: late(v), say: `village ${v}, number ${f.number[v]}, ${plural(f.marks[v], "change")}` })));
      // One small point for each change.
      AT.forEach(([x, y], v) => { for (let j = 0; j < f.marks[v]; j++) L.push({ k: `m${v}-${j}`, t: "dot", x: x + 7 * (j - (f.marks[v] - 1) / 2), y: y + R + 7.5, r: 2.5, c: "is-c7 is-f", g: 0, z: 0.1, delay: late(v) ? late(v) + 0.1 : 0 }); });
      board.draw(L, instant);
      show([["roads", i], ["changed numbers", f.total], ["most changes of one village", Math.max(...f.marks), i === roads.length ? "is-ok" : ""]]);
      ui.setCaption(first >= 0 ? "Now click the village at the other end of the road." : f.en);
    }
    // The first step of each kind says something new, and the later ones share a caption.
    function tell(F, mine) {
      const seen = new Set(), text = {
        start: "Without any roads, every village is a component of its own and has its own number. You can click two villages to build a road between them.",
        two: "Both villages are alone, so it doesn't matter which of them gets a new number. The dots under a village count its changes.",
        equal: "If both components are equally large, we can choose freely. Half of the villages in the new component get another number.",
        small: "The **smaller component** gets the number of the larger one. All villages of the larger component keep theirs.",
        same: "These two villages already share a number, so the new road doesn't change anything.",
        end: "All villages are connected now. Whenever a village got a new number, its component became **at least twice as large**. With 16 villages, this can't happen more than four times.",
      };
      F.forEach((f, i) => {
        const [s, l] = f.sizes || [], what = !f.road ? "start" : f.same ? "same" : i === roads.length && new Set(f.number).size === 1 ? "end" : l === 1 ? "two" : s === l ? "equal" : "small";
        f.en = !seen.has(what) || !["equal", "small"].includes(what) ? text[what]
          : mine ? "The roads keep joining components, but only the smaller one ever gets new numbers."
            : "In this order, the two components are always equally large, and one of the villages is on the changing side every time.";
        seen.add(what);
      });
      return F;
    }

    /* --- 3,000 villages */
    function people() {
      const N = 3000, w = small ? 420 : 520, h = small ? 270 : 336, rand = rng(11), P = spread(N, w, h, rand), E = shuffle(closePairs(P, 1.62 * Math.sqrt((w * h) / N)), rand);
      const A = joins(N, E, true), B = joins(N, E, false), hue = colours(N, E, A, 14, rand), last = A.steps[A.steps.length - 1].e + 1, K = 40, at = range(K + 1, (k) => Math.round(last * (k / K) ** 1.25));
      // The colours and the two counts after at[k] roads, with the rule and without it.
      const film1 = (Q) => { const number = range(N), was = new Int32Array(N).fill(-9), out = []; let j = 0, changed = 0; at.forEach((r, k) => { for (; j < Q.steps.length && Q.steps[j].e < r; j++) { const q = Q.steps[j]; for (const v of q.nodes) { number[v] = q.large; was[v] = k; } changed = q.changed; } out.push({ c: Uint8Array.from(number, (c) => hue[c]), size: Float32Array.from(was, (z) => (z === k ? 1.28 : 0.92)), changed, count: N - j }); }); return out; };
      return { N, w, h, P: P.map(([x, y]) => [8 + (x * (w - 16)) / w, 5 + (y * (h - 10)) / h]), E, at, last, sides: [film1(B), film1(A)] };
    }
    function drawMany(f, instant) {
      const { w, h, P, at, last, sides } = crowd, k = f.k, S = sides[+rule], now = [sides[1][k], sides[0][k]], L = [];
      cloud.set({ x: P.map((p) => p[0] / w), y: P.map((p) => p[1] / h), c: S[k].c, size: S[k].size }, { time: 0.55, instant });
      board.clock(k, instant ? 0 : 0.5);
      // Both counts over the number of roads.
      const top = sides[0][sides[0].length - 1].changed, x0 = small ? 16 : 592, x1 = small ? 400 : 742, y0 = small ? 404 : 300, y1 = small ? 306 : 44, X = (r) => x0 + ((x1 - x0) * r) / last, Y = (c) => y0 - ((y0 - y1) * c) / top;
      L.push({ k: "ax", t: "line", x: x0, y: y0, x2: x1, y2: y0, c: "is-axis" }, { k: "axn", t: "text", x: (x0 + x1) / 2, y: y0 + 15, s: "roads", f: 12 }, { k: "ayn", t: "text", x: small ? x0 : (x0 + x1) / 2, y: y1 - (small ? 16 : 22), a: small ? "start" : "middle", s: "changed numbers", f: 12 });
      [[1, "is-ok"], [0, "is-bad"]].forEach(([side, c]) => {
        for (let j = 1; j <= at.length - 1; j++) L.push({ k: `q${side}-${j}`, t: "line", x: X(at[j - 1]), y: Y(sides[side][j - 1].changed), x2: X(at[j]), y2: Y(sides[side][j].changed), c: `${c} is-bold`, o: j <= k ? 1 : 0, start: [X(at[j - 1]), Y(sides[side][j - 1].changed)], g: 0 });
        L.push({ k: `h${side}`, t: "dot", x: X(at[k]), y: Y(sides[side][k].changed), r: 4.5, c: `${c} is-f`, g: 0.2 });
      });
      L.push({ k: "t1", t: "text", x: x1, y: y0 - 23, a: "end", s: "with the rule", f: 12, c: "is-ok" }, { k: "t0", t: "text", x: x0, y: y1 + 8, a: "start", s: "without it", f: 12, c: "is-bad" });
      board.draw(L, instant);
      show([["roads", comma(at[k])], ["components", comma(S[k].count)], ["changed, with the rule", comma(now[0].changed), "is-ok"], ["without it", comma(now[1].changed), "is-bad"]]);
      ui.setCaption(sayMany(f));
    }
    function sayMany({ k }) {
      if (k === 0) return "There are 3,000 villages here, and the roads between neighbours come in a random order. Every component has its own colour.";
      if (k < crowd.at.length - 1) return rule ? "The smaller component always gets the number of the larger one. The large points are the villages that have just changed." : "Now it's always the component of the **first village** that changes, even if it's the larger one. A single road can then cost us more than a thousand changes.";
      const [without, by] = crowd.sides.map((side) => side[k].changed / crowd.N);
      return `With the rule, a village got a new number ${fixed(by, 1)} times on average. Without it, the average is **${Math.round(without)}**.`;
    }
    function open() {
      const many = view === "many";
      first = -1;
      again.hidden = many;
      who.el.hidden = !many;
      if (many) {
        crowd = crowd || people();
        board.size(W, small ? 424 : 340);
        land.set({ ends: [], kind: [] });
        pool.set([]);
        lines = lines || new Lines(board, [[ink(18), 0.7]], { light: 0 });
        lines.set({ ends: crowd.E.slice(0, crowd.last).flatMap(([a, b]) => [...crowd.P[a], ...crowd.P[b]]), kind: Array(crowd.last).fill(0), from: range(crowd.last, (e) => { const k = crowd.at.findIndex((r) => r > e); return k - 1 + (e - crowd.at[k - 1]) / (crowd.at[k] - crowd.at[k - 1]) * 0.9; }), to: range(crowd.last, (e) => crowd.at.findIndex((r) => r > e)) });
        cloud = cloud || new Points(board, [0, 0, crowd.w, crowd.h], { palette: [...SIXTEEN.filter((c, i) => i !== 3 && i !== 14), mix(C(5), 55, "var(--fg)"), mix(C(3), 55, "var(--fg)")].slice(0, 14), size: small ? 5.2 : 6, under: true });
        replay(player, range(crowd.at.length, (k) => ({ k, hold: k === 0 ? 2.4 : 0.55 })));
        return;
      }
      if (cloud) { cloud.clear(); lines.set({ ends: [], kind: [], from: [], to: [] }); }
      board.size(W, H);
      land.set({ ends: LAND.flatMap((q) => q.slice(0, 4)), kind: LAND.map((q) => (q[4] % 4 === 3 ? 1 : 0)) });
      replay(player, build([], GOOD));
    }
    land.set({ ends: LAND.flatMap((q) => q.slice(0, 4)), kind: LAND.map((q) => (q[4] % 4 === 3 ? 1 : 0)) });
    player = film(fig, build([], GOOD), 1000, draw, (f) => (view === "many" ? sayMany(f) : f.en));
    board.pick((key) => {
      if (view !== "map") return;
      const v = +key.slice(1), i = player.i;
      player.touched = true;
      player.pause();
      if (first < 0 || first === v) { first = first === v ? -1 : v; draw(player.frames[i], false); return; }
      const a = first;
      first = -1;
      const built = roads.slice(0, i).map((r) => r.slice(0, 2));
      if (built.some(([p, q]) => (p === a && q === v) || (p === v && q === a))) { draw(player.frames[i], false); return; }
      begin = i;
      swap(player, build([...built, [a, v]], GOOD), i + 1);
    });
    const T = tools(ui), again = T.button("Again", () => { first = -1; replay(player, build([], GOOD)); });
    const who = T.toggle("Who gets a new number?", [["small", "the smaller component"], ["first", "always the first one"]], "small", (v) => { rule = v === "small"; if (view === "many") draw(player.frames[player.i], false); });
    who.el.hidden = true;
    if (small) who.el.firstChild.style.flexBasis = "100%";
    player.playWhenVisible();
  });

  /* ------------------------------------------------ trees of links */
  // The places of the nodes of some trees, in columns and rows: each node stands above the middle of its children, or
  // above the deepest one if the others have much smaller trees. So a long branch goes straight down.
  function forest(trees, kids, gap = 0.7) {
    const at = [];
    let next = 0;
    const put = (v, depth) => {
      const deep = kids[v].map((u) => put(u, depth + 1)), most = Math.max(-1, ...deep), long = kids[v].filter((u, i) => 2 * deep[i] >= most);
      at[v] = [kids[v].length ? (most > 2 ? (at[long[0]][0] + at[long[long.length - 1]][0]) / 2 : (at[kids[v][0]][0] + at[kids[v][kids[v].length - 1]][0]) / 2) : next++, depth];
      return most + 1;
    };
    trees.forEach((r, i) => { if (i) next += gap; put(r, 0); });
    return { at, columns: Math.max(1, next - 1) };
  }
  // The same in the units of a board, in the middle of the box between x and x + w.
  function stand({ at, columns }, { x, w, y, down, wide }) {
    const step = Math.min(wide, w / columns), left = x + (w - step * columns) / 2;
    return at.map(([c, r]) => [left + step * c, y + down * r]);
  }
  // Calls fn(u) while u goes from 0 to 1 in this time. The function that comes back stops it.
  function during(seconds, fn, done = () => {}) {
    if (reduced.matches) { fn(1); done(); return () => {}; }
    const start = performance.now();
    let id = requestAnimationFrame(function step(now) {
      const u = Math.max(0, Math.min(1, (now - start) / (1000 * seconds)));
      fn(u < 0.5 ? 4 * u * u * u : 1 - (2 - 2 * u) ** 3 / 2);
      if (u < 1) id = requestAnimationFrame(step); else done();
    });
    return () => cancelAnimationFrame(id);
  }
  // The new places after a part u of the way from the old ones.
  const between = (from, to, u) => to.map((p, v) => p.map((z, i) => from[v][i] + (z - from[v][i]) * u));

  const LINK_CODE = {
    cpp: `
int find(int x) const {
    while (link_[x] != x) {  §climb
        x = link_[x];  §climb
    }
    return x;  §found
}

bool join(int a, int b) {
    int small = find(a);  §a
    int large = find(b);  §b
    if (small == large) {  §same
        return false;  §same
    }
    if (size_[small] > size_[large]) {  §swap
        std::swap(small, large);  §swap
    }
    link_[small] = large;  §link
    size_[large] += size_[small];  §link
    return true;
}`,
    python: FI ? `
def find(self, x):
    while self.link[x] is not None:  §climb
        x = self.link[x]  §climb
    return x  §found

def union(self, a, b):
    a = self.find(a)  §a
    b = self.find(b)  §b
    if a == b: return  §same

    if self.size[a] > self.size[b]:  §swap
        a, b = b, a  §swap
    self.link[a] = b  §link
    self.size[b] += self.size[a]  §link` : `
def find(self, x):
    while self._link[x] != x:  §climb
        x = self._link[x]  §climb
    return x  §found

def join(self, a, b):
    small = self.find(a)  §a
    large = self.find(b)  §b
    if small == large:  §same
        return False  §same
    if self._size[small] > self._size[large]:  §swap
        small, large = large, small  §swap
    self._link[small] = large  §link
    self._size[large] += self._size[small]  §link
    return True`,
  };

  /* Trees of links, and what the two methods do with them. English page: eight nodes with their two lists, and a second
     view with 64 nodes. Finnish page: the sets of the text (no mode), one union, and the unions of the program (`code`). */
  register("union-find", (fig, { mode }) => {
    const small = narrow(fig), lists = !FI || mode === "code", N = mode === "union" ? 6 : 8, W = small ? 420 : lists ? 520 : 620, R = small ? 18 : 20, TOP = lists ? 60 : 50, DOWN = 70, ROW = TOP + 2.35 * DOWN + 68, H = lists ? ROW + 60 : TOP + 2 * DOWN + 38, M = 64, HUES = [0, 1, 2, 3, 5, 6];
    const TONES = ["var(--vz-c0)", "var(--vz-c2)", "var(--vz-c3)", "var(--vz-c1)", "var(--vz-c6)", "var(--vz-c5)", mix("var(--vz-c2)", 50, "var(--vz-c5)"), "var(--vz-c7)"];
    const ui = frame(fig, { title: FI ? { union: "Miten joukot yhdistetään?", code: "Yhdistämiset koodiesimerkissä" }[mode] || "Mikä alkio edustaa joukkoa?" : "Joining two trees with one link", split: lists, tabs: FI ? null : [["eight", "Eight nodes"], ["many", "64 nodes"]], tab: "eight", onTab: (v) => { view = v; open(); } });
    const board = new Board(ui, W, H, { min: 0 }), pool = new Pool(board, TONES, { width: 2 * R + (small ? 13 : 20), tint: 20, edge: 56 }), show = facts(ui.stage), program = lists ? new Program(ui, LINK_CODE) : null;
    const box = { x: small ? 28 : 40, w: W - (small ? 56 : 80), y: TOP, down: DOWN, wide: small ? 62 : 84 };
    let view = "eight", player = null, first = -1, stop = () => {}, pos = [], shown = null, seed = 5, crowd = null, picked = -1, before = null;

    // The first trees: the ones of the text, or eight single nodes.
    const START = () => {
      const link = FI ? (mode === "code" ? range(8) : mode === "union" ? [0, 4, null, 0, 4, 4] : [0, 4, 2, 0, 4, 4, 2, 6]) : [3, 4, 6, 3, 4, 4, 6, 6], kids = link.map(() => []), trees = [], size = link.map(() => 1);
      link.forEach((p, v) => { if (p === v) trees.push(v); else if (p != null) kids[p].push(v); });
      const count = (v) => kids[v].reduce((s, u) => s + count(u), 1);
      if (!FI) [1, 1, 1, 2, 3, 1, 3, 1].forEach((s, v) => { size[v] = s; }); else trees.forEach((r) => { size[r] = count(r); });
      return { link, kids, trees, size, links: 0 };
    };
    const copy = (z) => ({ link: [...z.link], kids: z.kids.map((k) => [...k]), trees: [...z.trees], size: [...z.size], links: z.links });
    const root = (z, v) => { while (z.link[v] !== v) v = z.link[v]; return v; };
    const tone = new Map(START().trees.map((r, i) => [r, i]));

    // The steps of join(a, b), from the state z. They change z.
    function join(z, a, b) {
      const F = [], snap = (p, more) => F.push({ p, a, b, ...copy(z), ...more }), up = (x, who, other) => {
        const path = [x];
        if (z.link[x] === x) snap("found", { who, path: [...path], other, hold: 1.2 });
        while (z.link[x] !== x) { x = z.link[x]; z.links++; path.push(x); snap(z.link[x] === x ? "found" : "climb", { who, path: [...path], other, hold: z.link[x] === x ? 1.35 : 0.9 }); }
        return path;
      };
      snap("ask", { hold: 1.7 });
      const A = up(a, "a"), B = up(b, "b", A);
      let s = A[A.length - 1], l = B[B.length - 1];
      if (s === l) { snap("same", { ways: [A, B], hold: 2.4 }); return F; }
      if (z.size[s] > z.size[l]) { snap("swap", { ways: [A, B], names: [l, s], hold: 2 }); [s, l] = [l, s]; }
      z.link[s] = l;
      const left = z.trees.indexOf(s) < z.trees.indexOf(l);
      z.trees.splice(z.trees.indexOf(s), 1);
      if (left) z.kids[l].unshift(s); else z.kids[l].push(s);
      z.size[l] += z.size[s];
      snap("link", { names: [s, l], hold: 2.6 });
      return F;
    }
    // The film: the first picture, and then some joins.
    function film1() {
      const z = START(), F = [{ p: "start", ...copy(z), hold: 2.4 }];
      if (FI && !mode) {
        const look = (path, ways) => F.push({ p: "look", path, ways, ...copy(z), hold: 2.2 });
        look([1, 4]); look([7, 6, 2]);
        F.push({ p: "both", a: 1, b: 5, ways: [[1, 4], [5, 4]], ...copy(z), hold: 2.4 }, { p: "both", a: 1, b: 2, ways: [[1, 4], [2]], ...copy(z) });
      } else if (mode === "union") {
        F.push(...join(z, 0, 4).filter((f) => f.p === "link"), { p: "look", path: [3, 0, 4], ...copy(z), last: true });
      } else for (const [a, b] of mode === "code" ? [[0, 3], [1, 4], [4, 5], [2, 6], [6, 7]] : [[5, 0], [7, 0], [2, 1]]) F.push(...join(z, a, b).filter((f) => mode !== "code" || f.p !== "ask"));
      if (mode === "code") F.push({ p: "end", ...copy(z) });
      if (!FI && !mode) F.find((f) => f.p === "link").paper = true;
      F[F.length - 1].hold = 1;
      return tell(F);
    }

    function draw(f, instant) {
      if (view === "many") { drawMany(f, instant); return; }
      const deep = (v) => 1 + Math.max(0, ...f.kids[v].map(deep)), goal = stand(forest(f.trees, f.kids), { ...box, down: Math.min(DOWN, (2.35 * DOWN) / (Math.max(...f.trees.map(deep)) - 1 || 1)) }), from = pos, moved = pos.length && pos.some((p, v) => Math.abs(p[0] - goal[v][0]) + Math.abs(p[1] - goal[v][1]) > 1);
      stop();
      if (!moved || instant) { pos = goal; paint(f, instant); } else stop = during(0.95, (u) => { pos = between(from, goal, u); paint(f, true); });
      shown = f;
      if (program) program.set(...({ ask: [], climb: ["climb", f.who], found: ["found", f.who], same: ["same"], swap: ["swap"], link: ["link"] }[f.p] || []));
      ui.setCaption(first >= 0 ? t("Now click a second node to join the two components.", "Klikkaa vielä toista alkiota.") : say(f));
      if (!FI) show([["components", f.trees.length], ["links followed", f.links]]);
    }
    function paint(f, instant) {
      const L = [], ways = f.ways || [f.other, f.path].filter(Boolean), up = f.link.map((p, v) => (p === v || p == null ? null : [v, p])).filter(Boolean), G = graph({ at: pos, edges: up, r: R, f: small ? 16 : 17, directed: true, name });
      const col = (v) => tone.get(root(f, v)), D = range(N).filter((v) => f.link[v] != null), lit = new Map();
      ways.forEach((path, j) => path.forEach((v) => lit.set(v, f.ways ? j : ways.length === 2 ? j : f.who === "b" ? 1 : 0)));
      pool.set([...D.map((v) => [...pos[v], ...pos[v], col(v)]), ...up.map(([a, b]) => [...pos[a], ...pos[b], col(a)])]);
      const fresh = f.p === "link" ? f.names[0] : -1;
      L.push(...G.edges((e, a) => (a === fresh ? { c: "is-ok is-bold", g: 0.2 } : { c: "is-strong", o: 0.75 })).map((l, e) => ({ ...l, k: `up${up[e][0]}` })));
      // In the program of the English chapter, a representative has a link to itself.
      if (!FI) f.trees.forEach((r) => { const [x, y] = pos[r]; L.push({ k: `loop${r}`, t: "line", x: x - 7, y: y - R + 0.5, x2: x + 7.5, y2: y - R - 3, q: [x + 1, y - R - 31], head: 7, c: "is-strong", o: 0.75, g: 0 }); });
      ways.forEach((path, j) => { if (path.length > 1) L.push(...G.way(`w${j}-`, path, { c: `${j || f.who === "b" && ways.length === 1 ? "is-done" : "is-cur"} is-bold is-flow`, time: 0.35 })); });
      L.push(...G.nodes((v) => {
        if (f.link[v] == null) return false;
        const j = lit.get(v), top = f.path && v === f.path[f.path.length - 1] || f.names && f.names.includes(v) || f.p === "same" && v === f.ways[0][f.ways[0].length - 1], asked = f.p === "ask" && (v === f.a || v === f.b);
        return { c: `is-pick ${v === first ? "is-cur is-f" : top ? `${f.p === "same" ? "is-ok" : f.names ? (f.p === "swap" ? (v === f.names[0] ? "is-done" : "is-cur") : "is-ok") : j ? "is-done" : "is-cur"} is-f` : j != null ? (j ? "is-done" : "is-cur") : asked ? (v === f.a ? "is-cur" : "is-done") : ""}`, g: v === first || top ? 0.28 : 0, z: top || v === first ? 0.7 : 0.4, say: t(`node ${name(v)}, link to ${name(f.link[v])}`, f.link[v] === v ? `alkio ${name(v)}, joukon edustaja` : `alkio ${name(v)}, viittaa alkioon ${name(f.link[v])}`) };
      }));
      if (lists) drawLists(L, f);
      board.draw(L, instant);
    }
    // The names of the two variables, and the two lists with their indexes.
    function drawLists(L, f) {
      const A = f.other || (f.ways && f.ways[0]) || (f.who === "a" && f.path), B = (f.ways && f.ways[1]) || (f.who === "b" && f.path), end = (path) => path[path.length - 1], done = (q) => q && (f.ways || f.names || f.p === "found" || q === f.other);
      const who = f.names ? f.names : [done(A) ? end(A) : null, done(B) ? end(B) : null], call = FI ? ["a", "b"] : ["small", "large"], same = who[0] != null && who[0] === who[1];
      // The names stand above the outline: beside the loop of a root, or on the outer side of a link to another node.
      who.forEach((v, j) => {
        if (v == null) return;
        const [x, y] = pos[v], own = f.link[v] === v, dx = pos[f.link[v]][0] - x, dy = Math.max(1, y - pos[f.link[v]][1]), side = same ? (j ? 1 : -1) : own ? (x > W - 62 ? -1 : 1) : dx > 1 ? -1 : 1;
        const off = own ? 15 : Math.min(R + 14, Math.max(12, ((R + 14) * Math.hypot(dx, dy) - 32 * Math.abs(dx)) / dy));
        L.push({ k: `name${j}`, t: "text", x: x + side * off, y: y - R - 19, a: side < 0 ? "end" : "start", s: call[j], f: small ? 13.5 : 14.5, c: `is-code ${f.p === "link" || f.p === "same" ? "is-ok" : (f.p === "swap") !== !!j ? "is-done" : "is-cur"}` });
      });
      const CW = small ? 41 : 49, gap = small ? 4 : 5, X = (v) => (small ? 72 : 100) + (CW + gap) * v, tall = small ? 28 : 30;
      [["link", ROW], ["size", ROW + tall + 6]].forEach(([k, y]) => {
        L.push({ k: `n${k}`, t: "text", x: X(0) - CW / 2 - 9, y, a: "end", s: k, f: small ? 13 : 14, c: "is-code" });
        range(8, (v) => {
          const hot = f.p === "link" && v === f.names[k === "link" ? 0 : 1], seen = (k === "size" && f.p === "swap" && f.names.includes(v)) || (k === "link" && (f.p === "climb" || f.p === "found") && f.path.slice(0, -1).includes(v)) || (k === "link" && f.p === "found" && v === end(f.path)), own = f.link[v] === v, none = FI && own;
          L.push({ k: `${k}${v}`, t: "cell", x: X(v), y, w: CW, h: tall, r: 7, s: k === "link" ? (none ? "None" : name(f.link[v])) : String(f.size[v]), f: none && k === "link" ? 11.5 : 15.5, c: `is-mono ${hot ? "is-ok is-f" : seen ? (k === "size" ? (v === f.names[0] ? "is-done" : "is-cur") : f.who === "b" ? "is-done" : "is-cur") : ""}`, o: k === "size" && !own && !hot ? 0.45 : 1, g: hot ? 0.25 : 0, z: hot ? 0.6 : 0.2, ...(k === "link" ? { sub: name(v), subAt: "above" } : {}) });
        });
      });
    }
    // The first join is told step by step, and the later ones have one text for the way to both representatives.
    function tell(F) {
      let joins = 0, swaps = 0;
      const end = (path) => name(path[path.length - 1]);
      for (const f of F) {
        const A = name(f.a), B = name(f.b);
        if (f.p === "ask") joins++;
        if (f.p === "start") f.en = "Each tree is a component, and the node at the top is its **representative**. Only this node has a link to itself. You can click two nodes to join their components.";
        if (f.p === "same") f.en = `Both ways end at node ${end(f.ways[0])}. The nodes ${A} and ${B} were connected already, and \`join\` has nothing to do.`;
        if (f.p === "swap") f.en = `${swaps++ ? "Once more, the first component is" : "The first component turns out to be"} the larger one. The names \`small\` and \`large\` must therefore change places.`;
        if (f.p === "link") f.en = joins > 1 ? "The smaller tree goes under the larger one again, and only its own nodes are now one link further away from the top." : `Node ${name(f.names[0])} now links to node ${name(f.names[1])}, which stores the new size. **One link and one size** are all that had to change, however many nodes there are.`;
        if (!["ask", "climb", "found"].includes(f.p)) continue;
        if (joins > 1) f.en = `\`join(${A}, ${B})\` follows the links from both nodes until it has found their representatives.`;
        else if (f.p === "ask") f.en = `To connect the nodes ${A} and ${B}, \`join\` first looks for their representatives.`;
        else if (f.p === "climb") f.en = `Node ${end(f.path)} links to yet another node, so we follow this link as well.`;
        else if (f.who === "a") f.en = f.path.length > 1 ? `From node ${A}, we arrive at node ${end(f.path)}. This node links to itself, so we've found the **representative**.` : `Node ${A} links to itself, which makes it its own **representative**.`;
        else f.en = f.path.length > 1 ? `In the same way, the links lead us from node ${B} to node ${end(f.path)}.` : `Node ${B} is a representative itself.`;
      }
      return F;
    }
    function say(f) {
      if (!FI) return f.en;
      const A = name(f.a), B = name(f.b), end = (path) => name(path[path.length - 1]);
      if (f.p === "start") return mode === "code" ? "Aluksi jokainen alkio on omassa joukossaan ja on itse joukkonsa edustaja, joten sen viittaus on `None`." : mode === "union" ? "Joukon {1, 4} edustaja on 1, ja joukon {2, 5, 6} edustaja on 5." : "Joukot ovat {1, 4}, {2, 5, 6} ja {3, 7, 8}. Joukon ylin alkio on sen edustaja, ja kaikista muista alkioista pääsee siihen viittauksia pitkin.";
      if (f.p === "ask") return `Etsitään alkioiden ${A} ja ${B} edustajat.`;
      if (f.p === "climb") return `Alkiolla ${end(f.path)} on viittaus, joten haku jatkuu.`;
      if (f.p === "found") return `Kutsussa \`union(${A}, ${B})\` alkion ${name(f.path[0])} edustaja on ${end(f.path)}.`;
      if (f.p === "same") return `Alkioilla on sama edustaja ${end(f.ways[0])}, joten ne ovat jo samassa joukossa.`;
      if (f.p === "swap") return `Edustajan ${name(f.names[1])} joukossa on ${f.size[f.names[1]]} alkiota ja edustajan ${name(f.names[0])} joukossa ${f.size[f.names[0]]}, joten \`a\` ja \`b\` vaihtavat paikkaa.`;
      if (f.p === "link") return mode === "union" ? "Joukon {1, 4} edustaja 1 asetetaan viittaamaan alkioon 5. Nyt 5 on koko uuden joukon {1, 2, 4, 5, 6} edustaja." : `Alkio ${name(f.names[0])} asetetaan viittaamaan alkioon ${name(f.names[1])}. Uuden joukon koko on ${f.size[f.names[1]]}.`;
      if (f.p === "look") return `Alkiosta ${name(f.path[0])} päästään edustajaan polkua ${f.path.map(name).join(" → ")}.`;
      if (f.p === "both") return root(f, f.a) === root(f, f.b) ? `Alkioilla ${A} ja ${B} on **yhteinen edustaja** ${name(root(f, f.a))}, joten ne kuuluvat samaan joukkoon. Voit valita myös muita alkioita.` : `Alkion ${A} edustaja on ${name(root(f, f.a))} ja alkion ${B} edustaja on ${name(root(f, f.b))}, joten ne kuuluvat **eri joukkoihin**. Voit valita myös muita alkioita.`;
      return "Lopuksi joukon {1, 4} edustaja on 4, joukon {2, 5, 6} edustaja on 5 ja joukon {3, 7, 8} edustaja on 7, kuten koodi tulostaa. Voit yhdistää joukkoja myös itse klikkaamalla kahta alkiota.";
    }

    /* --- 64 nodes: the same random joins with the rule and without it */
    function joinMany() {
      const rand = rng(seed), sides = [{}, { rule: false }].map((q) => new UnionFind(M, q)), pairs = [], links = [range(M), range(M)].map((x) => [x]);
      while (sides[0].count > 1) {
        const a = Math.floor(M * rand()), b = Math.floor(M * rand());
        if (!sides[0].join(a, b)) continue;
        sides[1].join(a, b);
        pairs.push([a, b]);
        sides.forEach((q, j) => links[j].push([...q.link]));
      }
      // In this order of the nodes, each component is always one piece. So no links cross, and both forests have the same order.
      const J = joins(M, pairs), line = range(M, (v) => [v]);
      for (const { small: s, large: l } of J.steps) { line[l] = rand() < 0.5 ? [...line[s], ...line[l]] : [...line[l], ...line[s]]; line[s] = null; }
      const order = line[J.number[0]], place = [], number = range(M), of = [[...number]];
      order.forEach((v, i) => { place[v] = i; });
      for (const { large, nodes } of J.steps) { for (const v of nodes) number[v] = large; of.push([...number]); }
      const hue = colours(M, order.slice(1).map((v, i) => [order[i], v]), J, 6, rand);
      const states = links.map((side) => side.map((link) => {
        const kids = range(M, () => []), trees = [], depth = Array(M).fill(0);
        for (const v of order) if (link[v] === v) trees.push(v); else kids[link[v]].push(v);
        for (const v of order) for (let x = v; link[x] !== x; x = link[x]) depth[v]++;
        return { link, trees, kids, most: Math.max(...depth), mean: depth.reduce((x, y) => x + y) / M, ...forest(trees, kids, 0) };
      }));
      const at = [0, 8, 16, 24, 30, 35, 39, ...range(M).filter((i) => i > 41)];
      return { states, of, hue, frames: at.map((k, i) => ({ k, hold: i ? 0.85 : 2.6 })) };
    }
    function drawMany(f, instant) {
      const { k } = f, { states, of, hue } = crowd, now = states.map((s) => s[k]), deepest = states[1][M - 1].most, L = [], w = small ? 420 : 760, left = small ? 34 : 40, step = Math.min(20, (small ? 270 : 316) / deepest);
      const boxes = small ? [[left + 6, w - left - 14, 46], [left + 6, w - left - 14, 162]] : [[left + 12, 330, 46], [412, 338, 46]], P = now.map((s, j) => stand(s, { x: boxes[j][0], w: boxes[j][1], y: boxes[j][2], down: step, wide: 15 })), r = Math.max(2.5, Math.min(4.6, 0.42 * Math.min(...now.map((s, j) => boxes[j][1] / s.columns)) + 0.6));
      const ways = now.map((s) => { const path = picked < 0 ? [] : [picked]; while (path.length && s.link[path[path.length - 1]] !== path[path.length - 1]) path.push(s.link[path[path.length - 1]]); return path; });
      // The scale: a line for each fifth row.
      boxes.forEach(([x, wide, y], j) => {
        for (let d = 0; d <= (small && !j ? 4 : deepest); d += small && !j ? 4 : 5) {
          L.push({ k: `s${j}-${d}`, t: "line", x: j && !small ? x - 8 : x - 6, y: y + d * step, x2: x + wide + 6, y2: y + d * step, c: "is-axis", o: 0.6 });
          if (small || !j) L.push({ k: `sn${j}-${d}`, t: "text", x: x - 12, y: y + d * step, a: "end", s: String(d), f: 12 });
        }
        L.push({ k: `side${j}`, t: "text", x, y: y - 27, a: "start", s: j ? "without the rule" : "with the rule", f: 14, c: j ? "is-bad" : "is-ok" }, { k: `most${j}`, t: "text", x: x + wide, y: y - 27, a: "end", s: `largest depth ${now[j].most}, average ${fixed(now[j].mean, 1)}`, f: 13 });
      });
      now.forEach((s, j) => {
        const Q = P[j], old = before && before[j], on = new Set(ways[j]);
        range(M, (v) => { if (s.link[v] !== v) L.push({ k: `l${j}-${v}`, t: "line", x: Q[v][0], y: Q[v][1], x2: Q[s.link[v]][0], y2: Q[s.link[v]][1], c: on.has(v) ? "is-cur is-bold is-flow" : "is-strong", o: on.has(v) ? 1 : 0.4, g: on.has(v) ? 0.2 : 0, time: 0.6, ease: "io", ...(old ? { start: old[v] } : {}) }); });
        range(M, (v) => L.push({ k: `d${j}-${v}`, t: "dot", x: Q[v][0], y: Q[v][1], r: on.has(v) ? r + 1.6 : r, c: `is-pick is-f ${on.has(v) ? "is-cur" : `is-c${HUES[hue[of[k][v]]]}`}`, g: on.has(v) ? 0.2 : 0, z: 0.25, time: 0.6, ease: "io", say: `node ${v}` }));
      });
      before = P;
      board.draw(L, instant);
      show([["joins", k], ["components", M - k]]);
      ui.setCaption(picked >= 0 ? `From node ${picked}, we reach the representative after ${plural(ways[0].length - 1, "link")} with the rule and after ${ways[1].length - 1} without it.` : sayMany(f));
    }
    function sayMany({ k }) {
      const [by, without] = crowd.states.map((s) => s[k].most);
      if (k === 0) return "The same 64 nodes are joined twice, once with the rule of the smaller component and once without it. The scale on the left counts the links up to the representative.";
      if (k === M - 1) return "Without the rule, the nodes end up much further away from their representative. You can click a node to follow its way to the top in both trees.";
      return without > by + 1 ? "Without the rule, a large tree often ends up under a smaller one, which moves all of its nodes down by one row." : "So far, there's hardly any difference between the two.";
    }
    function open() {
      const many = view === "many";
      stop();
      first = picked = -1;
      pos = [];
      before = null;
      if (!FI) { beside(ui, !many); back.textContent = many ? "Other joins" : "Back to the start"; }
      board.size(many && !small ? 760 : W, many ? (small ? 470 : 382) : H);
      board.svg.style.maxWidth = `${Math.round(1.35 * (many && !small ? 760 : W))}px`;
      if (many) { pool.set([]); crowd = joinMany(); }
      replay(player, many ? crowd.frames : film1());
    }
    player = film(fig, film1(), 1000, draw, (f) => (view === "many" ? sayMany(f) : say(f)));
    // A small point is easier to hit if the nearest one counts.
    board.svg.addEventListener("click", (e) => {
      if (view !== "many" || !before || e.target.closest(".is-pick")) return;
      const [x, y] = board.at(e);
      let best = -1, least = 18;
      before.forEach((Q) => Q.forEach((p, v) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < least) { least = d; best = v; } }));
      picked = best;
      player.pause();
      drawMany(player.frames[player.i], false);
    });
    board.pick((key) => {
      if (view === "many") { const v = +key.split("-")[1]; picked = picked === v ? -1 : v; player.touched = true; player.pause(); drawMany(player.frames[player.i], false); return; }
      const v = +key.slice(1);
      player.touched = true;
      player.pause();
      if (first < 0 || first === v) { first = first === v ? -1 : v; paint(shown, false); ui.setCaption(first >= 0 ? t("Now click a second node to join the two components.", "Klikkaa vielä toista alkiota.") : say(shown)); return; }
      const a = first, z = copy(shown);
      first = -1;
      if (FI && !mode) { const way = (x) => { const path = [x]; while (z.link[x] !== x) path.push(x = z.link[x]); return path; }; swap(player, [...film1().slice(0, 3), { p: "both", a, b: v, ways: [way(a), way(v)], ...z }]); return; }
      const before = player.frames.slice(0, player.i + 1), more = join(z, a, v);
      swap(player, tell([...before, ...more]), before.length);
      player.play();
    });
    const back = !FI || mode === "code" ? tools(ui).button(t("Back to the start", "Alkuun"), () => { if (view === "many") seed = 1 + Math.floor(1e6 * Math.random()); open(); }) : null;
    player.playWhenVisible();
  });

  const SHORT_CODE = {
    cpp: `
int find(int x) {
    while (link_[x] != x) {  §loop
        link_[x] = link_[link_[x]];  §short
        x = link_[x];  §next
    }
    return x;  §found
}`,
    python: `
def find(self, x):
    while self._link[x] != x:  §loop
        self._link[x] = self._link[self._link[x]]  §short
        x = self._link[x]  §next
    return x  §found`,
  };

  /* A search gives each node on its way a link to the parent of its parent. First view: a tree of 32 nodes. Second view:
     the same random edges in three structures, where each node is a point and its row is the number of links to the root. */
  register("path-compression", (fig) => {
    const small = narrow(fig), N = 32, W = small ? 420 : 640, R = small ? 10.5 : 14, TOP = small ? 30 : 34, DOWN = small ? 50 : 54, H = TOP + 5 * DOWN + (small ? 78 : 40);
    const MANY = 1000, WM = small ? 420 : 760, HM = small ? 400 : 384, SHADES = 24;
    const ui = frame(fig, { title: "The links after a search", split: true, tabs: [["tree", "One tree"], ["three", "Three structures"]], tab: "tree", onTab: (v) => { view = v; open(); } });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage), program = new Program(ui, SHORT_CODE);
    let view = "tree", player = null, cloud = null, crowd = null, rand = rng(4);

    /* --- 32 nodes */
    const START = () => ({ link: range(N, (v) => v & (v - 1)), kids: range(N, (v) => range(N).filter((u) => u && (u & (u - 1)) === v).reverse()), searches: 0, mean: [2.5] });
    const copy = (z) => ({ link: [...z.link], kids: z.kids.map((k) => [...k]), searches: z.searches, mean: [...z.mean] });
    const way = (z, v) => { const path = [v]; while (z.link[v] !== v) path.push(v = z.link[v]); return path; };
    const depths = (z) => range(N, (v) => way(z, v).length - 1);
    // One search from node v. It changes the state z, and `slow` shows each round of the loop.
    function search(z, v, slow) {
      const F = [], was = depths(z), stops = [v], snap = (p, more) => F.push({ p, v, stops: [...stops], ...copy(z), ...more });
      if (slow) snap("ask", { x: v, path: way(z, v), hold: 1.7 });
      for (let x = v; z.link[x] !== x;) {
        const p = z.link[x], g = z.link[p];
        z.link[x] = g;
        if (slow && g !== p) snap("short", { x, p1: p, g, hold: 1.5 });
        if (g !== p) {
          const K = z.kids[p], i = K.indexOf(x), to = z.kids[g].indexOf(p);
          K.splice(i, 1);
          z.kids[g].splice(2 * i < K.length ? to : to + 1, 0, x);
        }
        stops.push(g);
        if (slow) snap("next", { x: g, from: x, p1: p, g, hold: 1.5 });
        x = g;
      }
      const now = depths(z);
      z.searches++;
      z.mean.push(now.reduce((a, b) => a + b) / N);
      snap(slow ? "end" : "quick", { x: 0, links: stops.length - 1, was: was[v], closer: now.filter((d, u) => d < was[u]).length, hold: slow ? 2.4 : 0.6 });
      return F;
    }
    // Searches from all nodes in a random order, until all of them are linked to the root. Only the ones that change something get a step.
    function all(z) {
      const F = [];
      while (z.link.some((p) => p)) for (const v of shuffle(range(N), rand)) { const [f] = search(z, v, false); if (f.closer) F.push(f); if (!z.link.some((p) => p)) break; }
      if (!F.length) F.push(...search(z, N - 1, false));
      F[F.length - 1].last = true;
      return F;
    }
    function film1() {
      const z = START(), F = [{ p: "start", stops: [], ...copy(z), hold: 2.6 }];
      rand = rng(4);
      F.push(...search(z, 31, true), ...search(z, 31, true), ...all(z));
      return tell(F);
    }
    // Rows for the depth. If a row is full, its nodes stand a little higher and lower in turn.
    function places(kids) {
      const { at, columns } = forest([0], kids, 0), step = Math.min(small ? 40 : 60, (W - 2 * R - 14) / columns), left = (W - step * columns) / 2, P = at.map(([c, d]) => [left + step * c, TOP + DOWN * d]);
      range(6, (d) => {
        const row = range(N).filter((v) => at[v][1] === d).sort((a, b) => at[a][0] - at[b][0]), gap = Math.min(...row.slice(1).map((v, i) => P[v][0] - P[row[i]][0])), up = 0.5 * Math.sqrt(Math.max(0, (2 * R + 2.5) ** 2 - gap ** 2));
        if (row.length > 1) row.forEach((v, i) => { P[v][1] += i % 2 ? up : -up; });
      });
      return P;
    }
    function draw(f, instant) {
      if (view === "three") { drawThree(f, instant); return; }
      const P = places(f.kids), deep = range(N, (v) => { let d = 0; for (let x = v; x; d++) x = range(N).find((u) => f.kids[u].includes(x)); return d; }), up = range(N - 1, (i) => { const v = i + 1, to = f.link[v]; return [v, to, null, f.p === "short" && v === f.x ? aside(P, v, to, R + 4) || 0.01 : 0.01]; });
      const G = graph({ at: P, edges: up, r: R, f: small ? 11.6 : 12.5, directed: true, curved: true }), L = [], stop = new Set(f.stops), path = f.path || (f.p === "end" || f.p === "quick" ? way(f, f.v) : []), slow = { time: 0.75, ease: "io" };
      L.push(...G.edges((e, a, b) => (f.p === "short" && a === f.x ? { c: "is-ok is-bold", g: 0.2, ...slow } : path.includes(a) && path[path.indexOf(a) + 1] === b ? { c: "is-cur is-bold is-flow", ...slow } : { c: "is-strong", o: 0.42, ...slow })).map((l, i) => ({ ...l, k: `up${i + 1}`, head: small ? 5.5 : 7 })));
      L.push(...G.nodes((v) => ({ ...slow, ...(v === f.x && f.p !== "quick" ? { c: "is-pick is-cur is-f", g: 0.3, z: 0.8 } : v === 0 ? { c: "is-pick is-ok is-f" } : { c: "is-pick", v: 0.06 + 0.19 * deep[v], z: stop.has(v) ? 0.7 : 0.35, g: stop.has(v) && f.p !== "quick" ? 0.12 : 0 }), say: `node ${v}, ${plural(deep[v], "link")} to the root` })));
      // The average after each search.
      const M = f.mean, C = small ? { x: 268, y: 330, w: 136, h: 66 } : { x: 452, y: 304, w: 172, h: 72 }, X = (i) => C.x + (C.w * i) / Math.max(12, M.length - 1), Y = (m) => C.y - (C.h * m) / 2.5;
      L.push({ k: "ax", t: "line", x: C.x, y: C.y, x2: C.x + C.w, y2: C.y, c: "is-axis" }, { k: "at", t: "line", x: C.x, y: Y(2.5), x2: C.x + C.w, y2: Y(2.5), c: "is-axis is-dash", o: 0.7 }, { k: "axn", t: "text", x: C.x + C.w, y: C.y + 14, a: "end", s: "average way after each search", f: 12 }, { k: "a0", t: "text", x: C.x - 7, y: C.y, a: "end", s: "0", f: 12 }, { k: "a1", t: "text", x: C.x - 7, y: Y(2.5), a: "end", s: "2.5", f: 12 });
      for (let i = 1; i < M.length; i++) L.push({ k: `m${i}`, t: "line", x: X(i - 1), y: Y(M[i - 1]), x2: X(i), y2: Y(M[i]), c: "is-ok is-bold", g: 0, start: [X(i - 1), Y(M[i - 1])] });
      L.push({ k: "mh", t: "dot", x: X(M.length - 1), y: Y(M[M.length - 1]), r: 4.5, c: "is-ok is-f", g: 0.2 });
      board.draw(L, instant);
      program.set(...({ ask: ["loop"], short: ["short"], next: ["next"], end: ["found"] }[f.p] || []));
      show([["searches", f.searches], ["links in this search", f.stops.length ? f.stops.length - 1 : "–"], ["average number of links to the root", fixed(M[M.length - 1], 2), M.length > 1 ? "is-ok" : ""]]);
      ui.setCaption(f.en);
    }
    // The first search is told step by step. The later ones have one text for their way to the root.
    function tell(F) {
      let searches = 0, before = null, near = false, way = 0;
      for (const f of F) {
        if (f.p === "start") f.en = "We get such a deep tree if the joined components always have the same size. You can click any node to look for its representative.";
        if (f.p === "ask") {
          const n = f.path.length - 1, shorter = before && before[0] === f.v && n < before[1];
          f.en = !n ? "Node 0 is the root itself, so there's nothing to look for." : shorter ? `We search from node ${f.v} once more, and the way to the root is already shorter.` : searches ? `The next search starts at node ${f.v}, with ${plural(n, "link")} on its way to the root.` : `We're looking for the representative of node ${f.v}. There ${n === 1 ? "is 1 link" : `are ${n} links`} between this node and the root.`;
          way = n;
          before = [f.v, n];
          searches++;
        }
        const later = "Every node at which the search stops gets such a new link. This way, the search only visits about every second node.";
        if (f.p === "short") f.en = searches > 1 || near ? later : `Before the search moves on, node ${f.x} gets a new link to the **parent of its parent**.`;
        if (f.p === "next") {
          const last = f.p1 === f.g;
          f.en = last && (searches === 1 || way === 1) ? `Node ${f.from} is directly below the root. The parent of its parent is the root as well, so nothing changes here.` : searches > 1 || near ? later : `The search follows this new link and leaves out node ${f.p1} on the way.`;
          near = true;
        }
        if (f.p === "end") f.en = f.was < 2 ? "This way couldn't be any shorter, so nothing has changed." : searches === 1 ? `The search followed **${plural(f.links, "link")} instead of ${f.was}**, and the tree is flatter than before. This helps all searches that come later.` : `This time, ${f.links === 1 ? "1 link was" : `${f.links} links were`} enough, and the tree is a little flatter again.`;
        if (f.p === "quick") f.en = f.last ? "All nodes now link **directly to the root**. From here on, no search needs more than a single link." : "Now we search from all nodes in a random order, and the tree gets flatter and flatter.";
      }
      return F;
    }

    /* --- three structures */
    function joinThree() {
      const r = rng(3), Q = new UnionFind(MANY), pairs = [], shots = [];
      while (Q.count > 1) { const a = Math.floor(MANY * r()), b = Math.floor(MANY * r()); pairs.push([a, b]); Q.join(a, b); }
      const J = joins(MANY, pairs), line = range(MANY, (v) => [v]), place = [];
      for (const { small: s, large: l } of J.steps) { line[l] = r() < 0.5 ? [...line[s], ...line[l]] : [...line[l], ...line[s]]; line[s] = null; }
      line[J.number[0]].forEach((v, i) => { place[v] = i; });
      const K = 44, at = range(K + 1, (k) => Math.round(pairs.length * (k / K) ** 1.7));
      const S = [{ rule: false }, {}, { short: true }].map((q) => new UnionFind(MANY, q));
      at.forEach((e, k) => {
        for (let i = k ? at[k - 1] : 0; i < e; i++) S.forEach((q) => q.join(...pairs[i]));
        shots.push({ k, edges: e, count: S[0].count, sides: S.map((q) => { const depth = Array(MANY).fill(-1), of = (v) => (depth[v] < 0 ? (depth[v] = q.link[v] === v ? 0 : of(q.link[v]) + 1) : depth[v]); range(MANY).forEach(of); return { links: q.links, depth, most: Math.max(...depth) }; }) });
      });
      return { place, shots, deepest: Math.max(...shots.map((q) => q.sides[0].most)), edges: pairs.length };
    }
    function drawThree(f, instant) {
      const { place, shots, deepest, edges } = crowd, s = shots[f.k], left = small ? 34 : 44, gap = small ? 12 : 26, wide = (WM - left - 10 - 2 * gap) / 3, top = small ? 82 : 78, tall = HM - top - 14, x = [], y = [], c = [], L = [];
      s.sides.forEach((q, j) => { for (let v = 0; v < MANY; v++) { x.push((left + j * (wide + gap) + 4 + ((wide - 8) * place[v]) / (MANY - 1)) / WM); y.push((top + (tall * q.depth[v]) / deepest) / HM); c.push(Math.round((SHADES - 1) * (q.depth[v] / deepest) ** 0.8)); } });
      cloud.set({ x, y, c }, { time: 0.6, instant });
      for (let d = 0; d <= deepest; d += 50) { L.push({ k: `sn${d}`, t: "text", x: left - 8, y: top + (tall * d) / deepest, a: "end", s: String(d), f: 12 }); range(3, (j) => L.push({ k: `s${j}-${d}`, t: "line", x: left + j * (wide + gap), y: top + (tall * d) / deepest, x2: left + j * (wide + gap) + wide, y2: top + (tall * d) / deepest, c: "is-axis", o: 0.55 })); }
      [["without the sizes", "is-bad"], ["with the sizes", ""], ["with both ideas", "is-ok"]].forEach(([name, tone], j) => {
        const mid = left + j * (wide + gap) + wide / 2;
        L.push({ k: `n${j}`, t: "text", x: mid, y: 14, s: name, f: small ? 12.5 : 14, c: tone || "is-strong" }, { k: `l${j}`, t: "text", x: mid, y: 37, s: comma(s.sides[j].links), f: small ? 16 : 20, c: `is-num ${tone}` }, { k: `u${j}`, t: "text", x: mid, y: 57, s: "links followed", f: 12 });
      });
      board.draw(L, instant);
      show([["edges", comma(s.edges)], ["components", comma(s.count)], [small ? "depth" : "largest depth", s.sides.map((q) => q.most).join(", ")]]);
      const [a, b, d] = s.sides.map((q) => comma(q.links));
      ui.setCaption(sayThree(f));
    }
    function sayThree({ k }) {
      if (k === 0) return `The same random edges go into three structures with ${comma(MANY)} nodes each. The lower a point is, the more links there are between this node and its representative.`;
      if (crowd.shots[k].edges < crowd.edges) return "Without the sizes, large trees keep ending up under smaller ones, and their nodes sink deeper and deeper. The other two structures stay flat.";
      return "Everything is connected now. The sizes alone save nearly all of the work, and the shorter ways cut the rest almost in half.";
    }
    function open() {
      const three = view === "three";
      beside(ui, !three);
      board.size(three ? WM : W, three ? HM : H);
      board.svg.style.maxWidth = `${Math.round(1.35 * (three ? WM : W))}px`;
      every.hidden = back.hidden = three;
      if (!three) { if (cloud) cloud.clear(); replay(player, film1()); return; }
      crowd = crowd || joinThree();
      cloud = cloud || new Points(board, [0, 0, WM, HM], { palette: range(SHADES, (i) => ramp(i / (SHADES - 1))), size: small ? 3 : 3.8, arc: 0, under: true });
      replay(player, crowd.shots.map((q, k) => ({ k, hold: k ? 0.6 : 3 })));
    }
    player = film(fig, film1(), 1000, draw, (f) => (view === "three" ? sayThree(f) : f.en));
    const go = (make) => { const now = player.frames[player.i], z = copy(now), before = player.frames.slice(0, player.i + 1); if (now.p === "short") { z.link = [...player.frames[player.i + 1].link]; z.kids = player.frames[player.i + 1].kids.map((k) => [...k]); } swap(player, tell([...before, ...make(z)]), before.length); player.play(); };
    board.pick((key) => { if (view === "tree") go((z) => search(z, +key.slice(1), true)); });
    const T = tools(ui), every = T.button("Search for all nodes", () => go(all)), back = T.button("Back to the start", open);
    player.playWhenVisible();
  });

  /* Edges that disappear. First view: the example of the chapter, first in its real order and then backwards. The reader can
     choose the edges. Second view: a storm over a map, whose moments were all calculated in one run from the end to the beginning. */
  register("backwards", (fig) => {
    const small = narrow(fig), W = small ? 420 : 640, H = small ? 360 : 372, R = small ? 19 : 21, TIME = small ? 254 : 262;
    const AT = small ? [[84, 46], [84, 176], [226, 176], [226, 46], [352, 46]] : [[166, 48], [166, 184], [324, 184], [324, 48], [474, 48]], EDGES = [[0, 1], [1, 2], [2, 3], [0, 3], [3, 4]], G = graph({ at: AT, edges: EDGES, r: R, f: 17 });
    const TONES = ["var(--vz-c0)", "var(--vz-c1)", "var(--vz-c2)", "var(--vz-c3)", "var(--vz-c6)"], dash = (e) => EDGES[e].join("–"), LONG = 1.3;
    const WM = small ? 420 : 760, MAP = small ? 270 : 292, HM = MAP + (small ? 112 : 104), TOWNS = small ? 120 : 190;
    const ui = frame(fig, { title: "Counting components backwards", tabs: [["graph", "Three edges"], ["storm", "A storm"]], tab: "graph", onTab: (v) => { view = v; open(); } });
    const board = new Board(ui, W, H, { min: 0 }), pool = new Pool(board, TONES, { width: 2 * R + 24, tint: 20, edge: 56 }), show = facts(ui.stage);
    let view = "graph", order = [1, 3, 4], drops = [], player = null, seed = 2, storm = null, under = null, net = null, quick = 0, begin = false;

    /* --- the five nodes */
    function film1() {
      const m = order.length, F = [{ p: "start", gone: 0, result: [], hold: 2.8 }], left = EDGES.map((q, e) => e).filter((e) => !order.includes(e)), back = [...order].reverse(), J = joins(5, [...left, ...back].map((e) => EDGES[e])), next = range(5, () => []), number = range(5), result = Array(m).fill(null);
      const points = (u, v) => [AT[u], AT[v]], tone = (c) => c;
      order.forEach((e, i) => F.push({ p: "break", e, gone: i + 1, result: [], hold: 1.5 }));
      drops = [];
      if (!m) return tell(F);
      // The components at the end: each of them gets its colour in one go.
      let j = 0;
      for (; j < J.steps.length && J.steps[j].e < left.length; j++) for (const v of J.steps[j].nodes) number[v] = J.steps[j].large;
      for (const e of left) { const [a, b] = EDGES[e]; next[a].push([b, e]); next[b].push([a, e]); drops.push([...AT[a], ...AT[b], tone(number[a]), m + 0.3, m + 0.8]); }
      AT.forEach((p, v) => drops.push([...p, ...p, tone(number[v]), m + 0.3, m + 0.3]));
      let count = new Set(number).size;
      result[m - 1] = count;
      F.push({ p: "turn", gone: m, result: [...result], fresh: m - 1, count, hold: 2.6 });
      back.forEach((e, i) => {
        const [a, b] = EDGES[e], step = J.steps[j] && J.steps[j].e === left.length + i ? J.steps[j++] : null, from = step ? (number[a] === step.large ? a : b) : a, to = from === a ? b : a;
        drops.push(...flood(next, points, [from, to, e], tone(number[from]), { at: m + 1 + i + 0.35, first: 0.28, each: 0.17, on: !!step }).lines);
        if (step) { for (const v of step.nodes) number[v] = step.large; count--; }
        next[a].push([b, e]); next[b].push([a, e]);
        if (i < m - 1) result[m - 2 - i] = count;
        F.push({ p: "back", e, gone: m - 1 - i, joined: !!step, count, result: [...result], fresh: m - 2 - i, last: i === m - 1, hold: 2.3 });
      });
      return tell(F);
    }
    function draw(f, instant) {
      if (view === "storm") { drawStorm(f, instant); return; }
      const L = [], m = order.length, i = player ? player.i : 0, x0 = small ? 110 : 118, x1 = small ? 396 : 600, X = (n) => x0 + ((x1 - x0) * n) / (m + 0.7), back = f.p === "turn" || f.p === "back", place = (e) => order.indexOf(e), broken = (e) => place(e) >= 0 && place(e) < f.gone;
      pour(board, pool, drops, i, instant ? 0 : LONG);
      EDGES.forEach(([a, b], e) => {
        const { mid, ...l } = G.line(a, b), now = f.p === "break" && f.e === e;
        if (now) {
          // A broken edge: two short ends, and a few sparks between them.
          const p = G.on(a, b, 0.33), q = G.on(a, b, 0.67);
          L.push({ k: `e${e}`, t: "line", ...l, x2: p[0], y2: p[1], c: "is-bad is-bold", g: 0.2, time: 0.3, ease: "out" }, { k: `f${e}`, t: "line", x: l.x2, y: l.y2, x2: q[0], y2: q[1], c: "is-bad is-bold", g: 0.2 });
          range(6, (s) => { const r = 9 + 7 * ((s * 7) % 3), t = 1.05 * s + 0.4; L.push({ k: `s${e}-${s}`, t: "dot", x: mid[0] + r * Math.cos(t), y: mid[1] + r * Math.sin(t), r: 1.9, c: "is-bad is-f", g: 0.25, start: mid, time: 0.4, ease: "out" }); });
        } else if (broken(e)) L.push({ k: `x${e}`, t: "line", ...l, c: "is-axis is-dash is-pick", o: 0.8, say: `edge ${dash(e)}, which has disappeared` });
        else { const fresh = f.p === "back" && f.e === e; L.push({ k: `e${e}`, t: "line", ...l, c: `is-pick ${fresh ? "is-ok is-bold" : "is-strong is-bold"}`, o: fresh ? 1 : 0.75, g: fresh ? 0.2 : 0, ...(fresh ? { start: [l.x, l.y], time: 0.45, ease: "io" } : {}), say: `edge ${dash(e)}${place(e) >= 0 ? `, number ${place(e) + 1} in the list` : ""}` }); }
      });
      L.push(...G.nodes(() => ({ c: "" })));
      // The time from left to right, with the edges that disappear and the numbers of the components after them.
      const hx = X(f.gone), tone = back ? "is-done" : "is-cur";
      L.push({ k: "tl", t: "line", x: x0 - 14, y: TIME, x2: x1 + 8, y2: TIME, head: 9, c: "is-axis" }, { k: "tn", t: "text", x: x0 - 24, y: TIME, a: "end", s: "time", f: 13 }, { k: "cn", t: "text", x: x0 - 24, y: TIME + 53, a: "end", s: "components", f: 13 });
      order.forEach((e, j) => {
        L.push({ k: `t${j}`, t: "line", x: X(j + 1), y: TIME - 7, x2: X(j + 1), y2: TIME + 7, c: "is-axis" }, { k: `tc${j}`, t: "text", x: X(j + 1), y: TIME - 21, s: dash(e), f: 14.5, c: `is-code ${f.e === e && f.p !== "start" ? (back ? "is-ok" : "is-bad") : "is-strong"}` });
        const got = f.result[j] != null, fresh = back && f.fresh === j;
        L.push({ k: `r${j}`, t: "cell", x: X(j + 1), y: TIME + 53, w: 40, h: 36, r: 8, s: got ? String(f.result[j]) : "", f: 17, c: `is-mono ${fresh ? "is-ok is-f" : got ? "" : "is-slot"}`, g: fresh ? 0.25 : 0, z: got ? 0.5 : 0.1 });
        L.push({ k: `rl${j}`, t: "line", x: X(j + 1), y: TIME + 12, x2: X(j + 1), y2: TIME + 32, c: "is-axis", o: 0.7 });
      });
      L.push({ k: "run", t: "line", x: back ? X(m) : x0 - 14, y: TIME, x2: hx, y2: TIME, c: `${tone} is-bold`, g: 0.15, time: 0.55, ease: "io" }, { k: "head", t: "dot", x: hx, y: TIME, r: 7, c: `${tone} is-f`, g: 0.3, z: 0.7, time: 0.55, ease: "io" }, { k: "way", t: "line", x: hx, y: TIME, x2: hx + (back ? -27 : 27), y2: TIME, head: 10, c: `${tone} is-bold`, o: f.last ? 0 : 1, time: 0.55, ease: "io" });
      board.draw(L, instant);
      show([["edges", 5 - f.gone], ["components", f.count == null ? "–" : f.count]]);
      ui.setCaption(f.en);
    }
    function tell(F) {
      const m = order.length;
      let first = true;
      for (const f of F) {
        if (!m) f.en = "Click the edges that should disappear.";
        else if (f.p === "start") f.en = m === 1 ? "One edge will disappear, and we'd like to know how many components there are after that. You can click the edges to choose others." : `${["Two edges", "Three edges", "Four edges", "All edges"][m - 2]} will disappear one after the other, and after each of them we'd like to know the number of components. You can click the edges to choose others.`;
        else if (f.p === "break") f.en = `${m === 1 ? "The edge disappears" : "The edges disappear"}, but we don't count anything yet: a union–find structure is unable to take components apart.`;
        else if (f.p === "turn") f.en = "At the end, we can count the components of what's left. From here on, the **time runs backwards**.";
        else {
          f.en = f.last ? (m === 1 ? "The whole graph is back, and the number that we've written down is the answer." : "The whole graph is back. We've found the numbers from right to left, and now we can read them in the order in which the edges disappeared.")
            : first ? `The edge that disappeared last comes back first. ${f.joined ? "It **joins two components**, so there must have been one component fewer before it disappeared." : "Its two nodes are connected anyway, so the number stays the same."}`
              : f.joined ? "The next edge joins two components as well. We write down the numbers from right to left." : "The two nodes of this edge are already connected, so the number stays the same.";
          first = false;
        }
      }
      return F;
    }

    /* --- the storm. The clock of the board is the number of cables that are there. */
    function blow() {
      const rand = rng(seed), w = WM - 24, h = MAP - 24, P = spread(TOWNS, w, h, rand, 14).map(([x, y]) => [x + 12, y + 12]), E = nearEdges(P, 3 * Math.sqrt((w * h) / TOWNS)), T = E.length;
      // The storm comes from the left.
      const force = E.map(([a, b]) => (P[a][0] + P[b][0]) / (2 * w) + 0.75 * rand()), back = range(T).sort((x, y) => force[y] - force[x]).map((e) => E[e]);
      const J = joins(TOWNS, back), hue = colours(TOWNS, E, J, 6, rand), GREY = 6, number = range(TOWNS), size = Array(TOWNS).fill(1), inside = range(TOWNS, () => []), wide = [], cables = [], dots = [], count = [TOWNS], most = [1], curveAt = [];
      P.forEach((p) => dots.push([...p, ...p, GREY, -1, -1]));
      let j = 0, large = 1;
      back.forEach(([a, b], i) => {
        const s = J.steps[j] && J.steps[j].e === i ? J.steps[j++] : null, line = [...P[a], ...P[b]];
        if (s) {
          size[s.large] += size[s.small];
          large = Math.max(large, size[s.large]);
          const first = size[s.large] - size[s.small] === 1 ? [s.large] : [];
          for (const v of [...s.nodes, ...first]) { number[v] = s.large; dots.push([...P[v], ...P[v], hue[s.large], i + 1, i + 1]); }
          // A line with a new colour first gets a cover, so that nothing of its old colour shines through at its sides.
          for (const q of inside[s.small]) { wide.push([...q, hue[s.large], i + 1, i + 1]); cables.push([...q, 15 + hue[s.large], i + 1, i + 1], [...q, hue[s.large], i + 1, i + 1]); }
          inside[s.large].push(...inside[s.small]);
        }
        const c = number[a];
        inside[c].push(line);
        for (const list of [wide, cables]) list.push([...line, hue[c], i + 0.2, i + 1]);
        count.push(TOWNS - j);
        most.push(large);
      });
      // The curve is drawn while the program runs, from right to left.
      const x0 = small ? 40 : 46, x1 = WM - 14, y0 = HM - 20, y1 = MAP + 22, X = (t) => x0 + ((x1 - x0) * t) / T, Y = (c) => y0 - ((y0 - y1) * c) / TOWNS;
      for (let c = 0; c < T; c++) curveAt.push([X(T - c), Y(count[c]), X(T - c - 1), Y(count[c + 1]), 0, c, c + 1]);
      const every = Math.max(1, Math.round(T / 90)), frames = [{ p: "count", t: 0, hold: 6.5 }, ...range(Math.ceil(T / every), (k) => ({ p: "storm", t: Math.min(T, (k + 1) * every), hold: 0.3 }))];
      frames[Math.round(frames.length * 0.5)].paper = true;
      return { P, E, T, count, most, X, Y, x0, x1, y0, y1, frames, set: { faint: E.map(([a, b]) => [...P[a], ...P[b], 0, -1, -1]), wide, cables, dots, curveAt } };
    }
    function drawStorm(f, instant) {
      const { T, count, most, X, Y, x0, x1, y0, y1 } = storm, c = T - f.t, L = [], first = f.p === "count";
      // At first, the program runs: the storm goes backwards, and the curve grows from right to left.
      const run = begin && first && !reduced.matches;
      begin = false;
      if (run) { board.clock(0); board.clock(T, 5.6); } else board.clock(c, instant ? 0 : quick || 0.32);
      L.push({ k: "ax", t: "line", x: x0, y: y0, x2: x1, y2: y0, c: "is-axis" }, { k: "n0", t: "text", x: x0 - 8, y: y0, a: "end", s: "0", f: 12 }, { k: "n1", t: "text", x: x0 - 8, y: y1, a: "end", s: String(TOWNS), f: 12 }, { k: "axn", t: "text", x: x1, y: y0 + 13, a: "end", s: "broken cables", f: 12 }, { k: "ayn", t: "text", x: x0 + 2, y: y1 - 13, a: "start", s: "parts of the network", f: 12 });
      L.push({ k: "hit", t: "area", x: x0, y: y1 - 6, w: x1 - x0, h: y0 - y1 + 12, r: 4, c: "is-soft is-line is-pick", say: "the time line" });
      if (!run) L.push({ k: "curve", t: "path", d: `M${range(T + 1, (t) => `${X(t).toFixed(1)} ${Y(count[T - t]).toFixed(1)}`).join("L")}`, c: "is-c5 is-bold" });
      const x = X(f.t), y = Y(count[c]), t = quick || 0.32;
      L.push({ k: "now", t: "line", x, y: y0, x2: x, y2: y1 - 4, c: "is-strong", o: run ? 0 : 0.7, time: t }, { k: "dot", t: "dot", x, y, r: 7, c: "is-grab is-cur is-f", g: 0.3, z: 0.7, o: run ? 0 : 1, time: t, say: `${f.t} broken cables, ${plural(count[c], "part")}` });
      board.draw(L, instant);
      show([["broken cables", f.t], ["parts of the network", count[c]], ["largest part", plural(most[c], "town")]]);
      ui.setCaption(sayStorm(f));
    }
    const sayStorm = (f) => (f.p === "count" ? "The program starts at the end of the storm, when all cables are broken. Putting them back one by one gives us the number of parts at every moment."
      : f.t < storm.T ? "Now the storm moves in from the left and breaks one cable after the other. You can drag the point on the curve to any moment."
        : "All cables are broken, and every town is on its own. The whole curve comes from a **single run backwards**.");
    function open() {
      const many = view === "storm";
      other.hidden = !many;
      again.hidden = many;
      board.size(many ? WM : W, many ? HM : H);
      board.svg.style.maxWidth = `${Math.round(1.35 * (many ? WM : W))}px`;
      if (!many) {
        clear(under, net);
        replay(player, film1());
        return;
      }
      clearTimeout(pool.wait);
      pool.set([]);
      storm = blow();
      const HUES = [0, 1, 2, 3, 5, 6].map((i) => `var(--vz-c${i})`), ink = (share) => mix("var(--fg)", share, "transparent"), six = (f) => [...HUES, "var(--vz-c7)"].map(f);
      under = under || new Lines(board, [...six((c) => [mix(c, 21), small ? 15 : 17]), [ink(17), 1]], { light: 0, order: true });
      net = net || new Lines(board, [...six((c) => [mix(c, 82), small ? 2.2 : 2.5]), ...six((c) => [c, small ? 6.4 : 7.6]), ["var(--vz-c5)", 2.4], ...six((c) => [mix(c, 21), small ? 3.8 : 4.1])], { light: 0.3, order: true });
      const { faint, wide, cables, dots, curveAt } = storm.set;
      put(under, [wide, faint]);
      put(net, [cables, dots, curveAt]);
      begin = true;
      replay(player, storm.frames);
    }
    player = film(fig, film1(), 1000, draw, (f) => (view === "storm" ? sayStorm(f) : f.en));
    const choose = (e) => { player.touched = true; player.pause(); order = order.includes(e) ? order.filter((x) => x !== e) : [...order, e]; swap(player, film1(), 0); };
    const jump = (x) => { const t = Math.max(0, Math.min(storm.T, ((x - storm.x0) / (storm.x1 - storm.x0)) * storm.T)), F = player.frames; let i = 1; while (i < F.length - 1 && F[i].t < t) i++; quick = 0.12; player.touched = true; player.pause(); player.soft = true; player.go(i, true); player.soft = false; quick = 0; };
    board.pick((key, e) => { if (view === "storm") jump(board.at(e)[0]); else if (/^[ex]\d/.test(key)) choose(+key.slice(1)); });
    board.drag((key, x) => { if (view === "storm") jump(x); });
    board.svg.addEventListener("click", (e) => { if (view !== "graph" || e.target.closest(".is-pick")) return; const q = nearestEdge(G, EDGES, board.at(e)); if (q >= 0) choose(q); });
    const T = tools(ui), again = T.button("Back to the start", () => { order = [1, 3, 4]; replay(player, film1()); }), other = T.button("Another storm", () => { seed = 1 + Math.floor(1e6 * Math.random()); open(); });
    other.hidden = true;
    player.playWhenVisible();
  });

  /* Each person has two nodes, one for each team. A wish joins them crosswise, and two teams are impossible as soon as both
     nodes of a person are in the same component. The filled nodes are one division that fulfils all wishes so far. */
  register("two-teams", (fig) => {
    const small = narrow(fig), N = 5, W = small ? 420 : 640, R = small ? 18 : 20, UP = small ? 126 : 118, LOW = small ? 262 : 258, H = small ? 322 : 312, X = (p) => (small ? 42 + 84 * p : 150 + 108 * p);
    const AT = [...range(N, (p) => [X(p), UP]), ...range(N, (p) => [X(p), LOW])], LIST = [[0, 1], [1, 2], [3, 4], [2, 3], [4, 0]], LONG = 1.5, TONES = ["var(--vz-c0)", "var(--vz-c5)", "var(--vz-c3)", "var(--vz-c1)"];
    const ui = frame(fig, { title: "Two teams and a list of wishes" });
    const board = new Board(ui, W, H, { min: 0 }), bands = new Pool(board, TONES, { width: small ? 21 : 24, tint: 24, edge: 58 }), drops = new Pool(board, TONES, { width: 2 * R + 17, tint: 24, edge: 58 }), show = facts(ui.stage);
    let wishes = [...LIST], ribbon = [], spots = [], first = -1, player = null, G = null, begin = -1;
    const same = ([a, b], [c, d]) => (a === c && b === d) || (a === d && b === c), dash = ([a, b]) => `${a}–${b}`;

    // The program of the chapter: it stops at the first wish that is impossible.
    function build() {
      const S = new UnionFind(2 * N), F = [{ p: "start", taken: 0, hold: 3 }], next = range(2 * N, () => []), edges = [], tone = Array(2 * N).fill(-1), number = range(2 * N), points = (u, v) => [AT[u], AT[v]];
      ribbon = [];
      spots = [];
      for (let i = 0; i < wishes.length; i++) {
        const [a, b] = wishes[i], known = S.find(a) === S.find(N + b);
        [[a, N + b], [N + a, b]].forEach(([u, v], j) => {
          const ru = S.find(u), at = i + 0.08 + 0.38 * j, isNew = S.join(u, v), root = S.find(u);
          if (tone[root] < 0) { const used = new Set(range(2 * N).filter((x) => S.find(x) !== root).map((x) => tone[S.find(x)])); tone[root] = range(4).find((c) => !used.has(c)); }
          const from = !isNew || root === ru ? u : v, to = from === u ? v : u;
          spots.push([...AT[from], ...AT[from], tone[root], at, at]);
          const { lines } = flood(next, points, [from, to, 0], tone[root], { at, first: 0.2, each: 0.12, on: isNew });
          for (const q of lines) (q[0] === q[2] && q[1] === q[3] ? spots : ribbon).push(q);
          next[u].push([v, 0]); next[v].push([u, 0]);
          edges.push([u, v]);
        });
        range(2 * N).forEach((x) => { number[x] = S.find(x); });
        const bad = number[a] === number[N + a], chosen = new Set(), done = new Set();
        // From each pair of components that mirror each other, we take the one with the upper node of its first person.
        if (!bad) for (let p = 0; p < N; p++) if (!done.has(p)) for (let x = 0; x < 2 * N; x++) if (number[x] === number[p]) { chosen.add(x); done.add(x % N); }
        F.push({ p: "wish", wish: wishes[i], known, bad, chosen, taken: i + 1, hold: i ? 2.4 : 3 });
        if (bad) {
          F.push({ p: "way", wish: wishes[i], bad, person: b, way: wayTo(next, b, N + b), chosen, taken: i + 1 });
          break;
        }
      }
      G = graph({ at: AT, edges, r: R, f: small ? 16 : 17, name: (v) => String(v % N) });
      return tell(F);
    }
    function draw(f, instant) {
      const L = [], m = wishes.length, w = Math.min(small ? 46 : 54, ((small ? 408 : 520) - 6 * (m - 1)) / m), x0 = small ? W / 2 - ((m - 1) * (w + 6)) / 2 : 108 + w / 2;
      if (begin >= 0 && !instant) board.clock(begin);
      begin = -1;
      pour(board, bands, ribbon, f.taken, instant ? 0 : LONG);
      pour(board, drops, spots, f.taken, instant ? 0 : LONG);
      if (!small) L.push({ k: "wn", t: "text", x: 92, y: 32, a: "end", s: "wishes", f: 14 });
      wishes.forEach((q, i) => L.push({ k: `c${Math.min(...q)}-${Math.max(...q)}`, t: "cell", x: x0 + i * (w + 6), y: 32, w, h: 32, r: 8, s: dash(q), f: small ? 14 : 15.5, c: `is-pick is-mono ${i >= f.taken ? "" : f.bad && i === f.taken - 1 ? "is-bad is-f" : i === f.taken - 1 ? "is-cur is-f" : "is-ok"}`, o: f.p === "way" && i >= f.taken ? 0.4 : 1, g: i === f.taken - 1 ? 0.2 : 0, z: i === f.taken - 1 ? 0.6 : 0.3, say: `wish ${dash(q)}${i < f.taken ? ", which is taken" : ""}` }));
      L.push({ k: "t1", t: "text", x: small ? 20 : 92, y: small ? UP - 42 : UP, a: small ? "start" : "end", s: "first team", f: 14, c: "is-strong" }, { k: "t2", t: "text", x: small ? 20 : 92, y: small ? LOW + 42 : LOW, a: small ? "start" : "end", s: "second team", f: 14, c: "is-strong" });
      L.push(...G.edges((e, a) => (e < 2 * f.taken ? { c: "is-strong is-bold", o: f.p === "way" ? 0.35 : 0.8, start: AT[a], delay: instant || e < 2 * f.taken - 2 ? 0 : LONG * (0.08 + 0.38 * (e % 2)), time: 0.3, ease: "io" } : false)));
      if (f.p === "way") L.push(...G.way("w", f.way, (i) => ({ c: "is-bad is-bold", g: 0.25, delay: instant ? 0 : 0.35 + 0.42 * i, time: 0.42, ease: "io" })));
      L.push(...G.nodes((v) => {
        const k = f.way ? f.way.indexOf(v) : -1, end = k === 0 || (f.way && k === f.way.length - 1), sel = first >= 0 && v % N === first, on = f.chosen && f.chosen.has(v);
        return { c: `is-pick ${sel ? "is-cur is-f" : end ? "is-bad is-f" : k >= 0 ? "is-bad" : on ? "is-ok is-f" : ""}`, g: sel || end ? 0.3 : 0, z: sel || end ? 0.8 : 0.4, delay: instant ? 0 : k > 0 ? 0.35 + 0.42 * k : on && f.p === "wish" ? 0.75 * LONG : 0, say: `person ${v % N}, ${v < N ? "first" : "second"} team${on ? ", chosen" : ""}` };
      }));
      board.draw(L, instant);
      const team = (low) => (f.chosen && f.chosen.size ? range(N).filter((p) => f.chosen.has(p + (low ? N : 0))).join(", ") || "–" : "–");
      show([["wishes", f.taken], ["first team", team(false)], ["second team", team(true)], ["two teams are", f.bad ? "impossible" : "possible", f.bad ? "is-bad" : "is-ok"]]);
      ui.setCaption(first >= 0 ? `Now click somebody who doesn't want to be in the same team as person ${first}.` : f.en);
    }
    function tell(F) {
      for (const f of F) {
        const [a, b] = f.wish || [];
        f.en = f.p === "start" ? "Every person has two nodes: the upper one stands for “in the first team”, and the lower one for “in the second team”. You can click two people who want to be in different teams."
          : f.p === "way" ? `The marked way says that person ${f.person} would have to be in both teams at once. The last wish is therefore impossible, but you can click any wish to take it back.`
            : f.bad ? `This wish joins a component with its own **mirror image**. Both nodes of person ${b} are in the same component now.`
              : f.known ? `The earlier wishes have already put ${a} and ${b} into different teams. The two new edges don't change any component.`
                : f.taken === 1 ? `The persons ${a} and ${b} want to be in different teams. If one of them is in the first team, the other one must be in the second, which gives us two edges.`
                  : "Every wish adds two crossing edges, and the components remain **mirror images** of each other. The filled nodes show one possible division into teams.";
      }
      return F;
    }
    player = film(fig, build(), 1000, draw, (f) => f.en);
    // A new wish comes next, and the ones that aren't taken yet follow after it.
    function next(q) {
      const taken = player.frames[player.i].taken, at = wishes.findIndex((w) => same(w, q));
      first = -1;
      player.touched = true;
      player.pause();
      if (at >= 0 && at < taken) { wishes = wishes.filter((w, i) => i !== at); begin = -1; swap(player, build(), taken - 1); return; }
      wishes = [...wishes.slice(0, taken), q, ...wishes.slice(taken).filter((w) => !same(w, q))];
      const F = build();
      begin = Math.min(taken, F[F.length - 1].taken);
      swap(player, F, Math.min(taken + 1, F.length - 1));
      if (player.frames[player.i].bad && player.i < F.length - 1) player.play();
    }
    board.pick((key) => {
      if (key[0] === "c") { next(wishes.find((w) => `c${Math.min(...w)}-${Math.max(...w)}` === key)); return; }
      const p = +key.slice(1) % N;
      player.touched = true;
      player.pause();
      if (first < 0 || first === p) { first = first === p ? -1 : p; draw(player.frames[player.i], false); return; }
      next([first, p]);
    });
    tools(ui).button("Back to the start", () => { first = -1; wishes = [...LIST]; replay(player, build()); });
    player.playWhenVisible();
  });

  /* A tree without a root. The reader breaks an edge, adds one between two nodes, or takes a node and lifts it, and then the
     rest hangs from it. The nodes have a place where they belong, and a spring pulls each of them there. */
  register("tree-graph", (fig) => {
    const small = narrow(fig), W = small ? 420 : 640, H = small ? 296 : 306, R = small ? 19 : 22, N = 5, TONES = ["var(--vz-c1)", "var(--vz-c0)", "var(--vz-c2)", "var(--vz-c3)", "var(--vz-c6)"];
    const TREE = FI ? [[0, 2], [2, 3], [1, 3], [3, 4]] : [[0, 2], [1, 2], [2, 3], [3, 4]], CUT = FI ? 1 : 2, LIFT = 3;
    const HOME = (FI ? [[0.15, 0.5], [0.83, 0.22], [0.38, 0.5], [0.61, 0.5], [0.83, 0.78]] : [[0.17, 0.22], [0.17, 0.78], [0.39, 0.5], [0.62, 0.5], [0.85, 0.5]]).map(([x, y]) => [x * W, y * H]);
    const ui = frame(fig, { title: t("Changing the edges of a tree", "Mitä tapahtuu, kun puuta muutetaan?") });
    const board = new Board(ui, W, H, { min: 0 }), pool = new Pool(board, TONES, { width: 2 * R + 22, tint: 20, edge: 56 }), show = facts(ui.stage);
    const pos = HOME.map((p) => [...p]), speed = pos.map(() => [0, 0]);
    let player = null, shown = null, first = -1, hold = null, now = null, goal = HOME, flows = [], old = Array(N).fill(0), cut = null, fresh = -1, age = 9, tick = 0, raf = 0, last = 0, skip = false;

    const key = ([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`, state = (gone = [], more = [], root = -1, lift = false) => ({ gone, more, root, lift });
    const edges = (s) => [...TREE.filter((q, e) => !s.gone.includes(e)), ...s.more];
    // The components with their colours (the largest one always has the first colour), and a cycle if there is one.
    function look(s) {
      const E = edges(s), U = new UnionFind(N), next = neighbours(N, E), cycle = cycleIn(N, E), cycles = countCycles(next);
      for (const [a, b] of E) U.join(a, b);
      const of = range(N, (v) => U.find(v)), parts = [...new Set(of)].map((c) => range(N).filter((v) => of[v] === c)).sort((p, q) => q.length - p.length || p[0] - q[0]);
      return { E, next, cycle, cycles, parts, tone: range(N, (v) => parts.findIndex((p) => p.includes(v))), leaves: range(N).filter((v) => next[v].length === 1) };
    }
    // The places of the nodes: as at the beginning, or below the root like in chapter 7. The parts keep a distance from each other.
    function hang(s, root, x, y) {
      const next = range(N, () => []), kids = range(N, () => []), seen = new Set([root]), queue = [root];
      for (const [a, b] of [...TREE, ...s.more]) { next[a].push(b); next[b].push(a); }
      for (const v of queue) for (const u of next[v].sort((a, b) => HOME[a][0] - HOME[b][0] || HOME[a][1] - HOME[b][1])) if (!seen.has(u)) { seen.add(u); kids[v].push(u); queue.push(u); }
      const { at } = forest([root], kids, 0), wide = small ? 92 : 116;
      return at.map(([c, d]) => [x + wide * (c - at[root][0]), y + (small ? 66 : 70) * d]);
    }
    function places(s) {
      const P = s.root < 0 ? HOME : hang(s, s.root, W / 2 + (s.root === 0 || (FI && s.root === 1) ? -30 : 0), R + 18), { parts } = look(s);
      if (parts.length < 2) return P;
      const mean = (list) => [0, 1].map((i) => list.reduce((sum, v) => sum + P[v][i], 0) / list.length), M = mean(range(N)), Q = P.map((p) => [...p]);
      for (const part of parts) { const m = mean(part), d = Math.hypot(m[0] - M[0], m[1] - M[1]) || 1; for (const v of part) range(2, (i) => { Q[v][i] += (small ? 17 : 24) * ((m[i] - M[i]) / d); }); }
      return Q.map(([x, y]) => [Math.max(R + 12, Math.min(W - R - 12, x)), Math.max(R + 12, Math.min(H - R - 12, y))]);
    }

    /* A new state. The colours that change run from the edge that is new or gone, and the nodes swing to their places. */
    function apply(s, instant) {
      const was = now && look(now.s), is = look(s), before = now ? now.s : s, E0 = edges(before).map(key), E1 = is.E.map(key), added = is.E.find((q) => !E0.includes(key(q))), removed = edges(before).find((q) => !E1.includes(key(q)));
      now = { s, ...is };
      goal = places(s);
      old = was && !instant ? was.tone : is.tone;
      cut = instant || !removed ? null : removed;
      fresh = instant || !added ? -1 : is.E.indexOf(added);
      tick += 10;
      // A place on an edge is [u, v, part of the way], because the nodes still move.
      flows = recolour(is.next, (u, v) => (u === v ? [[v, v, 0]] : range(9, (i) => [u, v, i / 8])), old, is.tone, { added: fresh >= 0 ? [...added, fresh] : null, removed, at: tick + 0.05 });
      age = instant ? 9 : 0;
      board.clock(tick);
      if (instant || reduced.matches) { goal.forEach((p, v) => { pos[v] = [...p]; speed[v] = [0, 0]; }); board.clock(tick + 5); age = 9; paint(); } else { board.clock(tick + 1.8, 1.8); run(); }
    }
    function run() {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(function step(t0) {
        raf = 0;
        const dt = Math.max(0, Math.min(0.04, (t0 - last) / 1000));
        let quiet = true;
        last = t0;
        age += dt;
        for (let j = 0; j < 4; j++) for (let v = 0; v < N; v++) {
          if (hold && hold.v === v) { pos[v] = [...hold.at]; speed[v] = [0, 0]; continue; }
          for (let i = 0; i < 2; i++) {
            speed[v][i] += (95 * (goal[v][i] - pos[v][i]) - 9.5 * speed[v][i]) * (dt / 4);
            pos[v][i] += speed[v][i] * (dt / 4);
            if (Math.abs(speed[v][i]) > 1.5 || Math.abs(goal[v][i] - pos[v][i]) > 0.3) quiet = false;
          }
        }
        paint();
        if (!quiet || hold || age < 1) raf = requestAnimationFrame(step);
      });
    }
    function paint() {
      const { s, E, tone, cycle, leaves, parts } = now, grow = Math.min(1, age / 0.42), bent = (q) => [q[0], q[1], null, aside(pos, q[0], q[1], R + 7)], Q = E.map(bent), G = graph({ at: pos, edges: Q, r: R, f: small ? 16 : 18, name }), C = graph({ at: pos, edges: Q, r: 0 }), L = [], B = [];
      // The soft colours: first the old ones, and then the new ones that run over them.
      const spot = (u, v, x) => (x === 0 || u === v ? pos[u] : x === 1 ? pos[v] : C.on(u, v, x));
      E.forEach(([a, b], e) => { if (e !== fresh || age > 2) along(pos, Q[e], a, b).forEach((p, i, P) => { if (i) B.push([...P[i - 1], ...p, age > 2 ? tone[a] : old[a], -1, -1]); }); });
      pos.forEach((p, v) => B.push([...p, ...p, age > 2 ? tone[v] : old[v], -1, -1]));
      if (cut && grow < 1) { const mid = [0, 1].map((i) => (pos[cut[0]][i] + pos[cut[1]][i]) / 2); for (const v of cut) B.push([...pos[v], ...pos[v].map((z, i) => z + (mid[i] - z) * (1 - grow)), old[v], -1, -1]); }
      if (age <= 2) for (const [u, v, x, u2, v2, x2, c, from, to] of flows) B.push([...spot(u, v, x), ...spot(u2, v2, x2), c, from, to]);
      pool.set(B);
      // An edge that is gone leaves a pale line. A click brings it back.
      TREE.forEach((q, e) => { if (!s.gone.includes(e)) return; const { mid, ...l } = graph({ at: pos, edges: [q], r: R }).line(...q); L.push({ k: `x${e}`, t: "line", ...l, c: "is-axis is-dash is-pick", o: cut && key(cut) === key(q) ? grow : 1, say: t(`the edge ${q.map(name).join("–")}, which is gone`, `poistettu kaari ${q.map(name).join("–")}`) }); });
      if (cut && grow < 1) { const g = graph({ at: pos, edges: [cut], r: R }), l = g.line(...cut), p = g.on(...cut, 0.42 * (1 - grow)), z = g.on(...cut, 1 - 0.42 * (1 - grow)); L.push({ k: "cut1", t: "line", x: l.x, y: l.y, x2: p[0], y2: p[1], c: "is-bad is-bold", g: 0.2, o: 1 - grow }, { k: "cut2", t: "line", x: l.x2, y: l.y2, x2: z[0], y2: z[1], c: "is-bad is-bold", g: 0.2, o: 1 - grow }); }
      const on = (a, b) => uses(cycle, a, b);
      E.forEach(([a, b], e) => { const { mid, ...l } = G.line(a, b), u = e === fresh && grow < 1 ? G.on(a, b, grow) : null; L.push({ k: `e${key([a, b])}`, t: "line", ...l, ...(u ? { x2: u[0], y2: u[1], ...(l.q ? { q: [(l.x + (l.q[0] - l.x) * grow), l.y + (l.q[1] - l.y) * grow] } : {}) } : {}), c: `is-pick is-bold ${on(a, b) ? "is-cur" : "is-strong"}`, o: on(a, b) ? 1 : 0.75, g: on(a, b) ? 0.2 : 0, say: t(`edge ${name(a)}–${name(b)}`, `kaari ${name(a)}–${name(b)}`) }); });
      if (cycle && grow === 1) L.push(...cycle.slice(1).map((b, i) => { const { mid, ...l } = G.line(cycle[i], b); return { k: `run${i}`, t: "line", ...l, c: "is-cur is-bold is-flow", g: 0.2 }; }));
      const tree = parts.length === 1 && !cycle;
      L.push(...G.nodes((v) => ({ c: `is-pick is-grab ${v === first || (hold && hold.v === v) ? "is-cur is-f" : tree && leaves.includes(v) ? "is-ok" : cycle && cycle.includes(v) ? "is-cur" : ""}`, g: v === first || (hold && hold.v === v) ? 0.3 : 0, z: hold && hold.v === v ? 1 : 0.45, say: t(`node ${name(v)}`, `solmu ${name(v)}`) })));
      board.draw(L, true);
    }
    function tell() {
      const { E, cycle, cycles, parts } = now, one = parts.length === 1;
      show([[t("nodes", "solmuja"), N], [t("edges", "kaaria"), E.length], [t("components", "komponentteja"), parts.length, one ? "" : "is-bad"], [t("cycles", "syklejä"), cycles, cycle ? "is-bad" : ""], [t("a tree", "onko puu"), one && !cycle ? t("yes", "kyllä") : t("no", "ei"), one && !cycle ? "is-ok" : "is-bad"]]);
      if (first >= 0) { ui.setCaption(t(`Click a second node to add an edge, or pull node ${name(first)} upwards to hang the tree from it.`, `Klikkaa toista solmua, niin solmujen välille tulee kaari. Voit myös vetää solmua ${name(first)} ylöspäin.`)); return; }
      ui.setCaption(say(shown));
    }
    function say(f) {
      const { s } = f, { cycle, parts, leaves } = look(s), one = parts.length === 1, missing = TREE.filter((q, e) => s.gone.includes(e));
      if (f.back && !FI) return f.back;
      return one && !cycle
        ? (s.root >= 0 ? t(`We can hang the tree from any node, here from node ${name(s.root)}. With this **root**, it looks like the trees in chapter 7, although its edges are still the same.`, `Nyt solmu ${name(s.root)} on ylimpänä ja muut solmut riippuvat siitä. Kaaret ovat samat kuin ennen, mutta puulla on nyt **juuri**.`)
          : missing.length ? t("The new edge joins the parts again, which gives us **another tree**. The number of edges is the same as before.", `Uusi kaari yhdistää osat, joten tämä on **toinen puu**. Siinäkin on ${N - 1} kaarta.`)
            : t("This graph is connected and has no cycles, which makes it a **tree**. You can click an edge to remove it, or two nodes to add an edge.", `Verkko on yhtenäinen ja syklitön, joten se on **puu**. Solmuja on ${N} ja kaaria ${N - 1}, ja puun lehtiä ovat solmut ${list(leaves.map(name))}. Voit klikata kaarta tai kahta solmua.`))
        : !one && !cycle ? t(missing.length === 1 ? "There's only one way between two nodes of a tree. If we remove an edge, some of these ways are gone, and the tree falls into **two parts**." : "Every further edge that we remove breaks one of the parts in two.", `Ilman ${missing.length === 1 ? `kaarta ${missing[0].map(name).join("–")} puu hajoaa **kahteen osaan**` : `poistettuja kaaria verkossa on **${parts.length} osaa**`}. Verkko ei ole enää yhtenäinen.`)
          : one && s.lift ? t(`Node ${name(s.root)} is at the top now. The graph still contains a cycle, though, and this isn't allowed in a tree.`, `Solmu ${name(s.root)} on nyt ylimpänä, mutta verkossa on sykli ${cycle.map(name).join("–")}, joten se ei ole puu.`)
          : one ? t("There was already a way between these two nodes. The new edge closes it to a **cycle**, and the graph isn't a tree any more.", `Uuden kaaren päiden välillä oli jo polku, joten syntyy **sykli** ${cycle.map(name).join("–")}. Verkko ei ole enää syklitön.`)
            : t("One part contains a cycle, and there's no way from there to the other nodes. This graph is neither connected nor free of cycles.", "Yhdessä osassa on sykli, eikä siitä pääse muihin solmuihin.");
    }
    function draw(f, instant) { first = -1; hold = null; shown = f; apply(f.s, instant); tell(); }
    const FILM = () => [{ s: state(), hold: 3.4, paper: true }, { s: state([CUT]), hold: 3.2 }, { s: state(), hold: 1.5, back: "The edge is back, and we have our tree again." }, { s: state([], [[0, 3]]), hold: 3.6 }, { s: state(), hold: 1.5, back: "Without the extra edge, it's a tree again." }, { s: state([], [], LIFT), hold: 3 }];
    player = film(fig, FILM(), 1000, draw, say);
    // A change by the reader is a new step after the present one, so the player also goes back.
    const change = (s) => { const F = [...player.frames.slice(0, player.i + 1), { s }]; first = -1; hold = null; player.pause(); swap(player, F); };
    const cur = () => player.frames[player.i].s;
    function toggle(e) {
      const s = cur(), q = edges(s)[e], b = TREE.findIndex((z) => key(z) === key(q));
      change(b >= 0 ? state([...s.gone, b], s.more, s.root) : state(s.gone, s.more.filter((z) => key(z) !== key(q)), s.root));
    }
    const back = (e) => { const s = cur(); change(state(s.gone.filter((x) => x !== e), s.more, s.root)); };
    board.pick((k) => {
      if (skip) return;
      if (k[0] === "x") { back(+k.slice(1)); return; }
      if (k[0] === "e") { toggle(edges(cur()).findIndex((q) => key(q) === k.slice(1))); return; }
      const v = +k.slice(1), s = cur();
      player.touched = true;
      player.pause();
      if (first < 0 || first === v) { first = first === v ? -1 : v; paint(); tell(); return; }
      const q = [first, v], b = TREE.findIndex((z) => key(z) === key(q));
      if (b >= 0 && s.gone.includes(b)) { back(b); return; }
      if (edges(s).some((z) => key(z) === key(q))) { first = -1; paint(); tell(); return; }
      change(state(s.gone, [...s.more, q], s.root));
    });
    board.svg.addEventListener("click", (e) => {
      if (skip || e.target.closest(".is-pick")) return;
      const s = cur(), at = board.at(e), E = edges(s), a = nearestEdge(graph({ at: pos, edges: E, r: R }), E, at), gone = s.gone.map((i) => TREE[i]), b = a < 0 && gone.length ? nearestEdge(graph({ at: pos, edges: gone, r: R }), gone, at) : -1;
      if (a >= 0) toggle(a); else if (b >= 0) back(s.gone[b]);
    });
    // A node that moves by more than a few points is held, and the rest hangs from it.
    let grab = null;
    board.svg.addEventListener("pointerdown", (e) => { const q = e.target.closest("[data-key]"); if (!e.button && q && /^n\d/.test(q.dataset.key)) grab = { v: +q.dataset.key.slice(1), at: board.at(e) }; });
    board.svg.addEventListener("pointermove", (e) => {
      if (!grab) return;
      const [x, y] = board.at(e);
      if (!hold && Math.hypot(x - grab.at[0], y - grab.at[1]) < 7) return;
      if (!hold) { player.touched = true; player.pause(); first = -1; board.svg.setPointerCapture(e.pointerId); board.svg.classList.add("is-held"); }
      hold = { v: grab.v, at: [Math.max(R + 4, Math.min(W - R - 4, x)), Math.max(R + 4, Math.min(H - R - 4, y))] };
      goal = hang(cur(), hold.v, ...hold.at).map(([a, b]) => [Math.max(R + 4, Math.min(W - R - 4, a)), Math.min(H - R - 8, b)]);
      if (reduced.matches) { goal.forEach((p, v) => { pos[v] = [...p]; }); paint(); } else run();
    });
    for (const end of ["pointerup", "pointercancel"]) board.svg.addEventListener(end, () => {
      const v = hold && hold.v;
      grab = null;
      if (v == null) return;
      const s = cur();
      board.svg.classList.remove("is-held");
      skip = true;
      setTimeout(() => { skip = false; });
      change(state(s.gone, s.more, v, true));
    });
    const T = tools(ui);
    T.button(t("Another root", "Toinen juuri"), () => { const s = cur(); change(state(s.gone, s.more, first >= 0 ? first : (s.root + 1) % N, true)); });
    T.button(t("Back to the start", "Alkuun"), () => { first = -1; replay(player, FILM()); });
    player.playWhenVisible();
  });

  // The graph of the chapter: its edges with their weights, and the places of its nodes in a box.
  const FIVE = [[0, 1, 2], [0, 2, 4], [1, 2, 1], [1, 3, 2], [2, 4, 7], [3, 4, 5]], five = (x, y, w, h) => [[0, 0.5], [0.4, 0], [0.4, 1], [1, 0], [1, 1]].map(([a, b]) => [x + a * w, y + b * h]);
  const sumOf = (set) => set.reduce((s, e) => s + FIVE[e][2], 0), dashed = (e) => `${name(FIVE[e][0])}–${name(FIVE[e][1])}`;
  // The number of components and of cycles, and one cycle if there is any.
  function check(set) {
    const U = new UnionFind(5), E = set.map((e) => FIVE[e]), cycle = cycleIn(5, E);
    for (const [a, b] of E) U.join(a, b);
    return { parts: U.count, cycle, cycles: countCycles(neighbours(5, E)), tree: U.count === 1 && !cycle };
  }
  // All spanning trees in the order of their sums: each set of four edges is tried.
  const TREES = range(64, (bits) => range(6).filter((e) => (bits >> e) & 1)).filter((s) => check(s).tree).sort((p, q) => sumOf(p) - sumOf(q) || (p.join() < q.join() ? -1 : 1));

  /* Spanning trees. English page (`explore`): the reader chooses edges, and the trees that were found appear in a row in
     the order of their sums. Finnish page: a graph and one of its trees, or (`weighted`) the two trees of the text. */
  register("spanning", (fig, { mode }) => {
    const small = narrow(fig), explore = mode === "explore", weighted = explore || mode === "weighted", TONES = ["var(--vz-c0)", "var(--vz-c1)", "var(--vz-c2)", "var(--vz-c3)", "var(--vz-c6)"], LONG = 1.3;
    const W = small ? 420 : explore ? 760 : 700, R = explore ? (small ? 18 : 20) : small ? 15 : 17, MINI = 58, STEP = 66, ROWS = small ? 2 : 1;
    const PLACE = explore ? [five(small ? 72 : 236, 40, small ? 276 : 288, 172)] : mode === "weighted" ? (small ? [five(126, 34, 168, 116), five(28, 226, 148, 116), five(244, 226, 148, 116)] : [five(34, 40, 170, 140), five(266, 40, 170, 140), five(498, 40, 170, 140)]) : [five(small ? 30 : 70, 40, small ? 140 : 210, small ? 120 : 150), five(small ? 248 : 420, 40, small ? 140 : 210, small ? 120 : 150)];
    const H = explore ? 258 + ROWS * (MINI + 26) : mode === "weighted" ? (small ? 392 : 234) : small ? 210 : 240;
    const ui = frame(fig, { title: explore ? "Looking for the cheapest spanning tree" : mode === "weighted" ? "Kumpi virittävä puu on halvempi?" : "Mikä on virittävä puu?" });
    const board = new Board(ui, W, H, { min: 0 }), pool = new Pool(board, TONES, { width: 2 * R + (explore ? 20 : 15), tint: 20, edge: 56 }), show = facts(ui.stage);
    // Panel 0 on the Finnish page is the graph itself. In the other ones, some edges are chosen.
    const first = explore ? 0 : 1, G = PLACE.map((at, p) => graph({ at, edges: FIVE, r: R, f: explore ? 17 : small ? 13.5 : 15, name, key: `p${p}` })), X = (i) => (small ? (i < 6 ? 45 : 78) + STEP * (i % 6) : W / 2 + STEP * (i - 5)), Y = (i) => 258 + MINI / 2 + (small && i > 5 ? MINI + 26 : 0);
    let player = null, now = null, tick = 0, timer = 0, stop = () => {};

    // A step has the chosen edges of each panel, the colours of the components, and the trees that were found so far.
    const step = (sets, old, more = {}) => {
      const tone = sets.map((set, p) => (p < first ? null : tones(5, set.map((e) => FIVE[e]), old ? old.tone[p] : range(5)))), found = new Set(old ? old.found : []);
      if (explore && check(sets[0]).tree) found.add(TREES.findIndex((q) => q.join() === [...sets[0]].sort().join()));
      return { sets: sets.map((s) => [...s].sort((a, b) => a - b)), tone, found: more.all ? new Set(range(TREES.length)) : found, ...more };
    };
    function FILM() {
      const F = [], none = PLACE.map((q, p) => (p < first ? range(6) : [])), add = (sets, more) => F.push(step(sets, F[F.length - 1], more));
      add(none, { hold: 2.6 });
      if (explore) {
        add([[1]], { hold: 1.4 }); add([[1, 2]], { hold: 1.4 }); add([[1, 2, 4]], { hold: 1.4 }); add([[1, 2, 4, 5]], { hold: 3 }); add([[0, 1, 2, 4, 5]], { hold: 3 }); add([[0, 2, 4, 5]], { hold: 3 });
      } else if (mode === "weighted") {
        for (const n of [1, 2, 3, 4]) add([none[0], [1, 2, 3, 5].slice(0, n), []], { p: 1, hold: n < 4 ? 0.7 : 3 });
        for (const n of [1, 2, 3, 4]) add([none[0], [1, 2, 3, 5], [0, 2, 3, 5].slice(0, n)], { hold: n < 4 ? 0.7 : 2 });
      } else for (const n of [1, 2, 3, 4]) add([none[0], [1, 2, 3, 4].slice(0, n)], { hold: 1.3 });
      return F;
    }

    /* The soft colours: the old ones, and then the new ones that run over them from the edge that has changed. */
    function paint(f, was, instant) {
      const base = (s, cut = null, u = 0) => PLACE.flatMap((at, p) => {
        if (p < first) return [];
        const list = f.sets[p].filter((e) => s === f || !was || was.sets[p].includes(e)).map((e) => { const [a, b] = FIVE[e]; return [...at[a], ...at[b], s.tone[p][a], -1, -1]; });
        if (cut && cut.p === p) { const [a, b] = FIVE[cut.e]; for (const [x, y] of [[a, b], [b, a]]) list.push([...at[x], ...at[x].map((z, i) => z + ((at[y][i] - z) / 2) * (1 - u)), s.tone[p][x], -1, -1]); }
        return [...list, ...at.map((q, v) => [...q, ...q, s.tone[p][v], -1, -1])];
      });
      clearTimeout(timer);
      stop();
      tick += 10;
      board.clock(tick);
      if (instant || !was || was === f) { pool.set(base(f)); return; }
      const lines = [];
      let cut = null;
      PLACE.forEach((at, p) => {
        if (p < first) return;
        const next = neighbours(5, []), added = f.sets[p].filter((e) => !was.sets[p].includes(e)), gone = was.sets[p].filter((e) => !f.sets[p].includes(e));
        for (const e of f.sets[p]) { const [a, b] = FIVE[e]; next[a].push([b, e]); next[b].push([a, e]); }
        const one = added.length === 1 && !gone.length, less = gone.length === 1 && !added.length;
        if (less) cut = { p, e: gone[0] };
        if (added.length > 1 || (added.length && gone.length)) for (const e of added) { const [a, b] = FIVE[e]; lines.push([...at[a], ...at[b], f.tone[p][a], tick + 0.3, tick + 0.8]); }
        lines.push(...recolour(next, (u, v) => (u === v ? [at[v]] : [at[u], at[v]]), was.tone[p], f.tone[p], { added: one ? [...FIVE[added[0]].slice(0, 2), added[0]] : null, removed: less ? FIVE[gone[0]].slice(0, 2) : null, at: tick + 0.1 }));
      });
      const set = (u) => pool.set([...base(was, cut, u), ...lines]);
      set(0);
      if (cut) stop = during(0.35, set, () => pool.set([...base(was), ...lines]));
      board.clock(tick + LONG, LONG);
      timer = setTimeout(() => pool.set(base(f)), 1000 * LONG + 150);
    }
    function draw(f, instant) {
      const was = now, L = [], L0 = [], fresh = was && !instant ? [...f.found].filter((i) => !was.found.has(i)) : [];
      now = f;
      paint(f, was, instant);
      PLACE.forEach((at, p) => {
        const all = p < first, { cycle } = all ? {} : check(f.sets[p]), on = (a, b) => uses(cycle, a, b);
        L.push(...G[p].edges((e, a, b) => (all ? { c: "is-strong is-bold is-pick", o: 0.7, say: `kaari ${dashed(e)}` } : f.sets[p].includes(e) ? { c: `is-pick is-bold ${on(a, b) ? "is-cur is-flow" : "is-strong"}`, o: on(a, b) ? 1 : 0.8, g: on(a, b) ? 0.2 : 0, say: t(`edge ${dashed(e)}, chosen`, `kaari ${dashed(e)}, valittu`) } : { c: "is-axis is-dash is-pick", o: explore ? 1 : 0.7, say: t(`edge ${dashed(e)}`, `kaari ${dashed(e)}`) })));
        // A new edge flies from the graph to its place in the tree.
        if (!explore && was && !instant && p >= first) for (const e of f.sets[p]) if (!was.sets[p].includes(e)) { const [a, b] = FIVE[e], { mid, ...l } = G[0].line(a, b), { mid: m2, ...l2 } = G[p].line(a, b); L0.push({ k: `fly${p}-${e}`, t: "line", ...l, c: "is-ok is-bold" }); L.push({ k: `fly${p}-${e}`, t: "line", ...l2, c: "is-ok is-bold", g: 0.2, time: 0.6, ease: "io" }); }
        if (weighted) L.push(...G[p].weights((e) => ({ c: `is-pick ${all || f.sets[p].includes(e) ? "" : "is-slot"}`, f: explore ? 14 : 12.5, ...(explore ? { w: 30, h: 24 } : { w: 24, h: 19 }), say: t(`edge ${dashed(e)}, weight ${FIVE[e][2]}${f.sets[p].includes(e) ? ", chosen" : ""}`, `kaari ${dashed(e)}, paino ${FIVE[e][2]}`) })));
        L.push(...G[p].nodes((v) => ({ c: cycle && cycle.includes(v) ? "is-cur" : "" })));
        if (!explore) { const x = (at[0][0] + at[4][0]) / 2, y = at[2][1] + R + (small ? 22 : 26), q = !all && check(f.sets[p]); L.push({ k: `cap${p}`, t: "text", x, y, s: all ? "verkko" : weighted ? (f.sets[p].length ? `${f.sets[p].map((e) => FIVE[e][2]).join(" + ")}${f.sets[p].length > 1 ? ` = ${sumOf(f.sets[p])}` : ""}` : "–") : q.tree ? "virittävä puu" : "valitut kaaret", f: small ? 13.5 : 15, c: q && q.tree ? "is-ok" : "is-strong" }); }
      });
      if (explore) TREES.forEach((set, i) => {
        const x = X(i), y = Y(i), at = five(x - 19, y - 17, 38, 34), here = set.join() === f.sets[0].join(), got = f.found.has(i), big = PLACE[0];
        L.push({ k: `m${i}`, t: "cell", x, y, w: MINI, h: MINI, r: 10, c: `${got ? "is-pick" : "is-slot"} ${here ? "is-ok" : ""}`, g: here ? 0.2 : 0, z: here ? 0.6 : got ? 0.3 : 0.05, say: `spanning tree with the sum ${sumOf(set)}` }, { k: `ms${i}`, t: "text", x, y: y + MINI / 2 + 12, s: String(sumOf(set)), f: 13, c: here ? "is-ok" : got ? "is-strong" : "" });
        if (!got) return;
        const put = (list, P, r) => { for (const e of set) { const [a, b] = FIVE[e]; list.push({ k: `ml${i}-${e}`, t: "line", x: P[a][0], y: P[a][1], x2: P[b][0], y2: P[b][1], c: here ? "is-ok is-bold" : "is-strong", o: here ? 1 : 0.7, time: 0.7, ease: "io", g: 0 }); } P.forEach(([a, b], v) => list.push({ k: `md${i}-${v}`, t: "dot", x: a, y: b, r, c: here ? "is-ok is-f" : "is-c7 is-f", time: 0.7, ease: "io", g: 0, z: 0.1 })); };
        if (fresh.length === 1 && fresh[0] === i) put(L0, big, 6);
        put(L, at, 3);
      });
      // What is new starts at its place in the large graph.
      if (L0.length) { const keys = new Set(L0.map((q) => q.k)); board.draw([...L.filter((q) => q && !keys.has(q.k)), ...L0], true); }
      board.draw(L, instant);
      tell(f);
    }
    // The English caption: here only the first panel changes.
    function say(f) {
      const set = f.sets[0], { cycle, tree } = check(set), sum = sumOf(set);
      if (f.all) return "The graph has 11 spanning trees, sorted here by their sums. You can click one of them to see it in the graph.";
      if (tree) return sum === 10 ? "This is the **minimum spanning tree**: no other choice of edges connects all nodes more cheaply." : `Since the edges connect all nodes without a cycle, this is a **spanning tree**. There ${sum > 12 ? "are still cheaper ones" : "is still a cheaper one"}, though.`;
      if (cycle) return "There's a **cycle** now. We can leave out any of its edges, and the same nodes are still connected.";
      return set.length ? "Every edge joins two components. The tree is finished when there's only one component left." : "Can you connect all five nodes as cheaply as possible? Click the edges that should belong to your tree.";
    }
    function tell(f) {
      const p = f.p ?? PLACE.length - 1, set = f.sets[p], { parts, cycle, cycles, tree } = check(set), sum = sumOf(set);
      if (explore) {
        show([["edges", set.length], ["sum", sum, tree ? "is-ok" : ""], ["components", parts], ["cycles", cycles, cycle ? "is-bad" : ""], ["trees found", `${f.found.size} of ${TREES.length}`]]);
        ui.setCaption(say(f));
        return;
      }
      show([["kaaria", set.length], ...(weighted ? [["paino", sum, tree ? "is-ok" : ""]] : []), ["komponentteja", parts], ["syklejä", cycles, cycle ? "is-bad" : ""]]);
      ui.setCaption(!set.length ? (weighted ? "Vasemmalla on painotettu verkko. Sille voi muodostaa monta virittävää puuta." : "Vasemmalla on verkko, jossa on viisi solmua ja kuusi kaarta. Siitä valitaan kaaria puuhun.") : tree ? (weighted ? (sum === 10 ? "Tämän virittävän puun paino on 10, ja se on verkon **pienin virittävä puu**. Voit muuttaa puita klikkaamalla kaaria." : `Tämän virittävän puun paino on ${sum}. Puu sisältää kaikki solmut, mutta se ei ole pienin mahdollinen.`) : "Valitut kaaret yhdistävät kaikki solmut eikä niissä ole sykliä, joten ne muodostavat **virittävän puun**. Voit muuttaa puuta klikkaamalla kaaria.")
        : cycle ? `Valituissa kaarissa on **sykli** ${cycle.map(name).join("–")}, joten ne eivät muodosta puuta.` : `Komponentteja on vielä ${parts}, joten kaaria tarvitaan lisää.`);
    }
    player = film(fig, FILM(), 1000, draw, explore ? say : undefined);
    // On paper, nobody can look for the trees, so all of them are there.
    if (explore) V.onPaper(() => { if (!player.touched) draw(step([TREES[0]], null, { all: true }), true); });
    // The reader changes one panel. This is a new step after the present one.
    const change = (p, set, more = {}) => { const F = player.frames.slice(0, player.i + 1), f = F[F.length - 1], sets = f.sets.map((s, i) => (i === p ? set : s)); player.pause(); swap(player, [...F, step(sets, f, { p, ...more })]); };
    const toggle = (p, e) => { const q = Math.max(p, first), set = player.frames[player.i].sets[q]; change(q, set.includes(e) ? set.filter((x) => x !== e) : [...set, e]); };
    board.pick((key) => {
      const m = /^p(\d)[ew](\d)$/.exec(key);
      if (m) toggle(+m[1], +m[2]); else if (key[0] === "m") change(0, TREES[+key.slice(1)]);
    });
    board.svg.addEventListener("click", (e) => { if (e.target.closest(".is-pick")) return; const at = board.at(e); PLACE.some((q, p) => { const x = nearestEdge(G[p], FIVE, at, 14); if (x >= 0) toggle(p, x); return x >= 0; }); });
    const T = tools(ui);
    if (explore) { T.button("Take out all edges", () => change(0, [])); T.button("Show all", () => change(0, TREES[0], { all: true })); } else {
      const at = range(PLACE.length, () => 0);
      if (!weighted) T.button("Toinen virittävä puu", () => { const p = 1, set = player.frames[player.i].sets[p].join(); do at[p] = (at[p] + 1) % TREES.length; while (TREES[at[p]].join() === set); change(p, TREES[at[p]]); });
      T.button("Alkuun", () => replay(player, FILM()));
    }
    player.playWhenVisible();
  });

  const KRUSKAL_CODE = {
    cpp: `
std::ranges::sort(edges, {}, &Edge::weight);  §sort
UnionFind components(n);  §sort
std::vector<Edge> tree;  §sort
for (Edge edge : edges) {  §look
    if (components.join(edge.a, edge.b)) {  §take,skip
        tree.push_back(edge);  §take
    }
}
if (tree.size() < n - 1) {
    return {};
}
return tree;  §end`,
    python: FI ? `
def construct(self):
    self.edges.sort(key=lambda x: x[2])  §sort

    uf = UnionFind(self.nodes)  §sort
    edges_count = 0  §sort
    tree_weight = 0  §sort

    for edge in self.edges:  §look
        node_a, node_b, weight = edge  §look
        if uf.find(node_a) != uf.find(node_b):  §take,skip
            uf.union(node_a, node_b)  §take
            edges_count += 1  §take
            tree_weight += weight  §take

    if edges_count != len(self.nodes) - 1:
        return None
    return tree_weight  §end` : `
components = UnionFind(n)  §sort
tree = []  §sort
for edge in sorted(edges, key=lambda edge: edge[2]):  §sort,look
    a, b, weight = edge  §look
    if components.join(a, b):  §take,skip
        tree.append(edge)  §take
if len(tree) < n - 1:
    return []
return tree  §end`,
  };

  // 400 points in nine towns with some space between them. The edges lead to near points, and their weight is the length.
  // When nine groups are left, they are exactly the nine towns (checked for both sizes of the map).
  const LANDS = new Map();
  function country(w, h, n = 400) {
    if (LANDS.has(w)) return LANDS.get(w);
    const rand = rng(w > 500 ? 40 : 11), T = spread(9, w - 130, h - 120, rand, 40).map(([x, y]) => {
      const r = (0.062 + 0.036 * rand()) * Math.sqrt(w * h), turn = 2 * Math.PI * rand();
      return [[x + 65, y + 60, r], ...[turn, turn + 1.6 + 2.6 * rand()].map((a) => [x + 65 + 0.95 * r * Math.cos(a), y + 60 + 0.95 * r * Math.sin(a), (0.45 + 0.35 * rand()) * r])];
    }), all = T.flat().reduce((s, q) => s + q[2] ** 2, 0), P = [], town = [];
    for (let d = 1.15 * Math.sqrt((Math.PI * all) / n), tries = 0; P.length < n; tries++) {
      let r = all * rand(), i = 0;
      const discs = T.flatMap((q, c) => q.map((z) => [...z, c]));
      while ((r -= discs[i][2] ** 2) > 0) i++;
      const [a, b, s, c] = discs[i], u = 2 * Math.PI * rand(), z = s * Math.sqrt(rand()), x = a + z * Math.cos(u), y = b + z * Math.sin(u);
      if (tries % 400 === 399) d *= 0.96;
      if (x < 12 || x > w - 12 || y < 12 || y > h - 12 || P.some((p, v) => Math.hypot(p[0] - x, p[1] - y) < (town[v] === c ? d : 2.2 * d))) continue;
      P.push([x, y]); town.push(c);
    }
    const E = nearEdges(P, 0.5 * w).sort((p, q) => p[2] - q[2]), J = joins(n, E);
    LANDS.set(w, { n, P, E, J, hue: colours(n, E, J, 6, rand) });
    return LANDS.get(w);
  }
  // The six colours of the groups, and a grey one for points that are still alone.
  const SEVEN = [0, 1, 2, 3, 5, 6, 7].map((i) => `var(--vz-c${i})`);
  const put = (lines, sets) => { const all = sets.flatMap((list, l) => list.map((q) => [...q.slice(0, 4), q[4] + 7 * l, q[5], q[6]])); lines.set({ ends: all.flatMap((q) => q.slice(0, 4)), kind: all.map((q) => q[4]), from: all.map((q) => q[5]), to: all.map((q) => q[6]) }); };
  const clear = (...lines) => lines.forEach((q) => q && q.set({ ends: [], kind: [], from: [], to: [] }));

  /* Kruskal's algorithm. First view: the six edges of the text in the order of their weights. Second view (English page):
     400 points whose groups grow together, up to the number of groups that the reader chooses. */
  register("kruskal", (fig) => {
    const small = narrow(fig), W = small ? 420 : 560, R = small ? 18 : 20, AT = small ? five(72, 40, 276, 156) : five(122, 40, 316, 164), ROW = small ? 268 : 276, CW = small ? 60 : 78, GAP = small ? 6 : 8, H = ROW + 72, LONG = 1.25, TONES = ["var(--vz-c0)", "var(--vz-c1)", "var(--vz-c2)", "var(--vz-c3)", "var(--vz-c6)"];
    const WM = small ? 420 : 760, HM = small ? 400 : 370;
    const ui = frame(fig, { title: t("Kruskal's algorithm, edge by edge", "Mitkä kaaret tulevat puuhun?"), split: true, tabs: FI ? null : [["five", "Five nodes"], ["many", "400 points"]], tab: "five", onTab: (v) => { view = v; open(); } });
    const board = new Board(ui, W, H, { min: 0 }), pool = new Pool(board, TONES, { width: 2 * R + 20, tint: 20, edge: 56 }), show = facts(ui.stage), program = new Program(ui, KRUSKAL_CODE), X = (i) => W / 2 + (CW + GAP) * (i - 2.5);
    let view = "five", player = null, weights = FIVE.map((q) => q[2]), drops = [], map = null, under = null, net = null, groups = 1;

    /* --- five nodes */
    function film1() {
      const order = range(6).sort((a, b) => weights[a] - weights[b] || a - b), S = joins(5, order.map((e) => FIVE[e])).steps, next = range(5, () => []), number = range(5), taken = [], F = [{ p: "sort", order, i: -1, taken: [], sum: 0, hold: 2.8 }];
      let sum = 0;
      drops = AT.map((p, v) => [...p, ...p, v, -1, -1]);
      order.forEach((e, i) => {
        const [a, b] = FIVE[e], s = S.find((q) => q.e === i), k = F.length + 1;
        F.push({ p: "look", order, i, e, taken: [...taken], sum, hold: 1.2 });
        if (s) {
          const from = number[a] === s.large ? a : b, to = from === a ? b : a;
          drops.push(...flood(next, (u, v) => [AT[u], AT[v]], [from, to, e], s.large, { at: k - 1 + 0.1, first: 0.28, each: 0.16 }).lines);
          for (const v of s.nodes) number[v] = s.large;
          next[a].push([b, e]); next[b].push([a, e]);
          taken.push(e);
          sum += weights[e];
          F.push({ p: "take", order, i, e, sizes: s.nodes.length, taken: [...taken], sum, hold: 1.9 });
        } else F.push({ p: "skip", order, i, e, cycle: [...wayTo(next, a, b), a], taken: [...taken], sum, hold: 2.4 });
      });
      F.push({ p: "end", order, i: 6, taken: [...taken], sum });
      return tell(F);
    }
    function draw(f, instant) {
      if (view === "many") { drawMany(f, instant); return; }
      const L = [], i = player ? player.i : 0, E = FIVE.map(([a, b], e) => [a, b, weights[e]]), G = graph({ at: AT, edges: E, r: R, f: 17, name }), place = (e) => f.order.indexOf(e), out = (e) => place(e) < f.i && !f.taken.includes(e);
      pour(board, pool, drops, i, instant ? 0 : LONG);
      L.push(...G.edges((e, a, b) => {
        const now = e === f.e && f.p !== "end", hit = f.p === "skip" && uses(f.cycle, a, b);
        return now && f.p === "look" ? { c: "is-cur is-bold", g: 0.2 } : now && f.p === "take" ? { c: "is-ok is-bold", g: 0.2 } : now ? { c: "is-bad is-bold", g: 0.2 } : hit ? { c: "is-cur is-bold is-flow", g: 0.15 } : f.taken.includes(e) ? { c: `is-bold ${f.p === "end" ? "is-ok" : "is-strong"}`, o: f.p === "end" ? 1 : 0.85 } : { c: "is-axis is-dash", o: out(e) ? 0.8 : 1 };
      }));
      L.push(...G.weights((e) => ({ c: `is-pick ${e === f.e && f.p !== "end" ? (f.p === "take" ? "is-ok is-f" : f.p === "skip" ? "is-bad is-f" : "is-cur is-f") : out(e) ? "is-slot" : ""}`, f: 14, w: 30, h: 24, say: t(`edge ${dashed(e)}, weight ${weights[e]}`, `kaari ${dashed(e)}, paino ${weights[e]}`) })));
      L.push(...G.nodes((v) => ({ c: f.p === "look" && FIVE[f.e].includes(v) ? "is-cur" : f.p === "skip" && f.cycle.includes(v) ? "is-cur" : "" })));
      // The edges in the order of their weights.
      f.order.forEach((e, j) => {
        const now = j === f.i, on = f.taken.includes(e), gone = out(e) || (now && f.p === "skip"), c = now ? (f.p === "take" ? "is-ok is-f" : f.p === "skip" ? "is-bad" : "is-cur is-f") : on ? "is-ok" : gone ? "is-slot" : "", light = now && f.p !== "skip" ? "is-on-fill" : "";
        L.push({ k: `c${e}`, t: "cell", x: X(j), y: ROW, w: CW, h: 50, r: 9, c, g: now ? 0.2 : 0, z: now ? 0.7 : 0.3, hop: 14 }, { k: `cn${e}`, t: "text", x: X(j), y: ROW - 10, s: dashed(e), f: small ? 14 : 15, c: `is-num ${light}`, o: gone && !now ? 0.5 : 1, hop: 14 }, { k: `cw${e}`, t: "text", x: X(j), y: ROW + 12, s: String(weights[e]), f: 14, c: light || "", o: gone && !now ? 0.6 : 1, hop: 14 });
        if (gone) L.push({ k: `cx${e}`, t: "line", x: X(j) - CW / 2 + 12, y: ROW - 6, x2: X(j) + CW / 2 - 12, y2: ROW - 14, c: "is-bad", o: now ? 1 : 0.7, g: 0 });
      });
      if (f.i >= 0 && f.i < 6) L.push({ k: "at", t: "line", x: X(f.i), y: ROW + 50, x2: X(f.i), y2: ROW + 31, head: 8, c: "is-cur" }, { k: "an", t: "text", x: X(f.i), y: ROW + 60, s: "edge", f: 14, c: "is-code is-cur" });
      board.draw(L, instant);
      program.set(f.p);
      show([[t("edges of the tree", "kaaria puussa"), f.taken.length], [t("components", "komponentteja"), 5 - f.taken.length], [t("sum", "paino"), f.sum, f.p === "end" ? "is-ok" : ""]]);
      ui.setCaption(say(f));
    }
    // Each edge takes two steps: the look at its nodes and the decision. After the first edge of a kind, both share a caption.
    function tell(F) {
      const seen = new Set();
      let was = "";
      F.forEach((f, i) => {
        const what = f.p === "look" ? F[i + 1].p : f.p, fresh = !seen.has(what);
        if (f.p === "sort") f.en = "The edges are sorted by their weights, and we go through them from the cheapest to the most expensive one. At first, every node is a component of its own.";
        else if (f.p === "end") f.en = "All nodes are connected now, and no other spanning tree is cheaper. You can click a weight to make this edge more expensive.";
        else if (what === "take") f.en = !fresh ? (was === "skip" ? "This edge joins two different components again, and we take it." : "The next edge joins two different components as well, and we take it.") : f.p === "look" ? "The cheapest edge comes first. Are its two nodes already connected?" : "No, they belong to **different components**. The edge goes into the tree, and both components get the same colour.";
        else f.en = !fresh ? "The nodes of this edge are already connected. It would only close another cycle, so we leave it out." : f.p === "look" ? `What about the edge ${dashed(f.e)}? Are its two nodes already connected?` : "Yes, they belong to the same component. The edge would only close a **cycle**, so we leave it out.";
        if (f.p !== "look") { seen.add(what); was = what; }
      });
      return F;
    }
    function say(f) {
      if (f.p === "sort") return t(f.en, "Aluksi jokainen solmu on omassa komponentissaan. Kaaret ovat painojärjestyksessä, ja algoritmi käy ne läpi vasemmalta oikealle.");
      if (f.p === "end") return t(f.en, `Puussa on nyt ${f.taken.length} kaarta, ja sen paino on **${f.sum}**. Voit kasvattaa kaaren painoa klikkaamalla sitä.`);
      const d = dashed(f.e), w = weights[f.e];
      if (f.p === "look") return t(f.en, `Seuraava kaari on ${d}, jonka paino on ${w}. Ovatko sen solmut jo samassa komponentissa?`);
      if (f.p === "take") return t(f.en, `Solmut olivat **eri komponenteissa**, joten kaari ${d} tulee puuhun ja komponentit yhdistyvät.`);
      return t(f.en, `Solmut ovat jo samassa komponentissa. Kaari ${d} aiheuttaisi **syklin**, joten se ei tule mukaan.`);
    }

    /* --- 400 points. The clock of the board is the number of edges in the tree. */
    function layers() {
      const { n, P, E, J, hue } = map, number = range(n), size = Array(n).fill(1), inside = range(n, () => []), wide = [], lines = [], dots = P.map((p) => [...p, ...p, 6, -1, -1]);
      J.steps.forEach((s, i) => {
        const [a, b] = E[s.e], line = [...P[a], ...P[b]], h = hue[s.large], first = size[s.large] === 1 ? [s.large] : [];
        size[s.large] += size[s.small];
        for (const v of [...s.nodes, ...first]) { number[v] = s.large; dots.push([...P[v], ...P[v], h, i + 1, i + 1]); }
        // A line with a new colour first gets a cover, so that nothing of its old colour shines through at its sides.
        for (const q of inside[s.small]) { wide.push([...q, h, i + 1, i + 1]); lines.push([...q, 14 + h, i + 1, i + 1], [...q, h, i + 1, i + 1]); }
        inside[s.large].push(...inside[s.small], line);
        for (const list of [wide, lines]) list.push([...line, h, i + 0.1, i + 1]);
      });
      return { wide, lines, dots };
    }
    function film2() {
      const { n, J } = map, last = n - groups, K = 58, at = [...new Set([...range(K, (j) => Math.round(n - n ** (1 - j / (K - 1)))), n - 9])].filter((m) => m < last).concat(last).sort((x, y) => x - y);
      return at.map((m, j) => ({ m, look: m ? J.steps[m - 1].e + 1 : 0, last: j === at.length - 1, hold: j ? 0.32 : 3, paper: n - m === 9 && groups === 1 }));
    }
    function drawMany(f, instant) {
      const { n, E } = map, k = n - f.m, L = [];
      board.clock(f.m + 0.09, instant ? 0 : 0.4);
      board.draw(L, instant);
      show([["groups", k, f.last ? "is-ok" : ""], ["edges of the tree", f.m], ["edges so far", `${comma(f.look)} of ${comma(E.length)}`]]);
      ui.setCaption(sayMany(f));
    }
    const sayMany = (f) => (f.m === 0 ? `The nodes are ${map.n} villages, and the weight of an edge is its length. The algorithm therefore starts with the shortest edges.`
      : !f.last ? "Many small groups grow at the same time, mostly inside the towns. The long edges between the towns only come at the very end."
        : map.n - f.m === 1 ? "Only one group is left, and its edges form the **minimum spanning tree**. With the slider, you can stop the algorithm earlier."
          : "If we stop early, the components divide the villages into **groups**. Villages that are close to each other end up in the same one.");
    function open() {
      const many = view === "many";
      beside(ui, !many);
      board.size(many ? WM : W, many ? HM : H);
      board.svg.style.maxWidth = `${Math.round(1.35 * (many ? WM : W))}px`;
      if (stopAt) stopAt.el.hidden = !many;
      back.hidden = many;
      clearTimeout(pool.wait);
      if (!many) { clear(under, net); replay(player, film1()); return; }
      pool.set([]);
      map = map || country(WM, HM);
      under = under || new Lines(board, [...SEVEN.map((c) => [mix(c, 23), small ? 12 : 14]), [mix("var(--fg)", 14, "transparent"), 0.8]], { light: 0, order: true });
      net = net || new Lines(board, [...SEVEN.map((c) => [mix(c, 82), small ? 2 : 2.2]), ...SEVEN.map((c) => [c, small ? 5.4 : 6.4]), ...SEVEN.map((c) => [mix(c, 23), small ? 3.6 : 3.8])], { light: 0.25, order: true });
      const { wide, lines, dots } = layers();
      put(under, [wide, map.E.map(([a, b]) => [...map.P[a], ...map.P[b], 0, -1, -1])]);
      put(net, [lines, dots]);
      replay(player, film2());
    }
    player = film(fig, film1(), 1000, draw, (f) => (view === "many" ? sayMany(f) : say(f)));
    board.pick((key) => { const e = +key.slice(1); weights = weights.map((w, i) => (i === e ? (w % 9) + 1 : w)); player.pause(); swap(player, film1()); });
    const T = tools(ui), back = T.button(t("Weights from the text", "Tekstin painot"), () => { weights = FIVE.map((q) => q[2]); replay(player, film1()); });
    const stopAt = FI ? null : T.slider("Stop when this many groups are left", { min: 1, max: 40, value: 1 }, (v) => { groups = v; if (view === "many") { player.pause(); swap(player, film2()); } });
    if (stopAt) stopAt.el.hidden = true;
    player.playWhenVisible();
  });

  // The graph of `exchange-edge`. With its first tree on the right, there are three exchanges, and the last one doesn't change the sum.
  const TEN = [[0, 1, 2], [1, 2, 5], [0, 3, 1], [1, 4, 7], [1, 5, 9], [2, 5, 1], [2, 6, 9], [3, 4, 6], [4, 5, 7], [5, 6, 8], [3, 7, 8], [4, 7, 4], [4, 8, 6], [5, 8, 6], [6, 9, 3], [7, 8, 6], [8, 9, 4]];
  const TEN_AT = [[0.16, 0], [0.52, 0.02], [0.88, 0], [0, 0.5], [0.34, 0.48], [0.68, 0.52], [1, 0.5], [0.16, 1], [0.5, 1], [0.86, 1]];

  /* The proof of the chapter. On the left are the components of Kruskal's algorithm, and on the right is any other spanning
     tree with the same edges so far. Each edge that it doesn't have replaces another one, until both trees are the same. */
  register("exchange-edge", (fig) => {
    const small = narrow(fig), N = 10, W = small ? 420 : 760, R = small ? 13.5 : 16, PW = small ? 152 : 290, PH = small ? 214 : 194, TOP = 48, LONG = 1.2, HUES = [0, 1, 2, 3, 5, 6].map((i) => `var(--vz-c${i})`);
    const AT = [small ? 26 : 38, small ? 242 : 432].map((x) => TEN_AT.map(([u, v]) => (small ? [x + v * PW, TOP + u * PH] : [x + u * PW, TOP + v * PH]))), ROW = TOP + PH + (small ? 48 : 56), CW = small ? 20 : 34, STEP = small ? 23 : 40, BAR = ROW + (small ? 58 : 62), UNIT = small ? 6.9 : 12, LEFT = small ? 70 : 150, H = BAR + 44;
    const ui = frame(fig, { title: "Exchanging one edge for another" }), board = new Board(ui, W, H, { min: 0 }), pool = new Pool(board, HUES, { width: 2 * R + (small ? 12 : 16), tint: 20, edge: 56 });
    const G = AT.map((at, p) => graph({ at, edges: TEN, r: R, f: small ? 13 : 15, key: `p${p}` })), called = (e) => `${TEN[e][0]}–${TEN[e][1]}`, edgeOf = (u, v) => TEN.findIndex(([a, b]) => (a === u && b === v) || (a === v && b === u)), sum = (T) => T.reduce((s, e) => s + TEN[e][2], 0);
    // All edges in the order of their weights, the ones that the algorithm takes, and the components after each of them.
    const ORDER = range(TEN.length).sort((a, b) => TEN[a][2] - TEN[b][2] || a - b), J = joins(N, ORDER.map((e) => TEN[e])), TREE = J.steps.map((s) => ORDER[s.e]), PART = [range(N)], hue = colours(N, TEN, J, 6, rng(4));
    for (const s of J.steps) PART.push(PART[PART.length - 1].map((c) => (c === s.small ? s.large : c)));
    const X = (i) => W / 2 + STEP * (i - 8);
    let rand = rng(1), drops = [], player = null, now = { from: 6, tree: [...TREE.slice(0, 6), 9, 10, 15], choice: new Map() };

    // Any spanning tree with the first s edges of the algorithm, but without the next one.
    function other(s) {
      for (;;) {
        const U = new UnionFind(N), T = [...TREE.slice(0, s), ...shuffle(range(TEN.length).filter((e) => !TREE.slice(0, s + 1).includes(e)), rand)].filter((e) => U.join(...TEN[e])).sort((a, b) => a - b);
        if (T.join() !== [...now.tree].sort((a, b) => a - b).join()) return T;
      }
    }
    function FILM({ from, tree, choice }) {
      const F = [], next = neighbours(N, []), take = (e) => { const [a, b] = TEN[e]; next[a].push([b, e]); next[b].push([a, e]); };
      let T = tree;
      drops = AT.flatMap((at) => [...TREE.slice(0, from).map((e) => [...at[TEN[e][0]], ...at[TEN[e][1]], hue[PART[from][TEN[e][0]]], -1, -1]), ...at.map((p, v) => [...p, ...p, hue[PART[from][v]], -1, -1])]);
      TREE.slice(0, from).forEach(take);
      F.push({ p: "look", s: from, T, e: TREE[from], hold: 4 });
      for (let s = from; s < N - 1; s++) {
        const e = TREE[s], [a, b] = TEN[e], { large } = J.steps[s];
        if (T.includes(e)) F.push({ p: "same", s, T, e, hold: 1.8 });
        else {
          const way = wayTo(neighbours(N, T.map((x) => TEN[x])).map((l) => l.map(([u, i]) => [u, T[i]])), a, b), on = way.slice(1).map((v, i) => edgeOf(way[i], v)), cross = range(on.length).filter((i) => PART[s][way[i]] !== PART[s][way[i + 1]]);
          const k = cross.find((i) => on[i] === choice.get(s)) ?? cross[0], c = on[k], swapped = T.map((x) => (x === c ? e : x)), q = { s, T, e, a, b, way, on, c, k, first: k === cross[0], free: cross.map((i) => on[i]) };
          F.push({ p: "add", ...q, hold: 2.6 }, { p: "out", ...q, hold: 4.4 }, { p: "swap", ...q, T: swapped, old: T, hold: 3.4 });
          T = swapped;
        }
        // The two components become one, on both sides.
        const start = PART[s][a] === large ? a : b, end = start === a ? b : a;
        for (const at of AT) drops.push(...flood(next, (u, v) => [at[u], at[v]], [start, end, e], hue[large], { at: F.length - 1.9, first: 0.3, each: 0.16 }).lines);
        take(e);
      }
      F.push({ p: "end", s: N - 1, T });
      F.find((f) => f.p === "out").paper = true;
      return tell(F);
    }
    function draw(f, instant) {
      const L = [], done = f.p === "same" || f.p === "swap", ours = TREE.slice(0, f.s), pos = f.p === "end" ? 99 : ORDER.indexOf(f.e), cyc = f.p === "add" || f.p === "out", mine = f.p !== "end" && f.e;
      pour(board, pool, drops, player ? player.i : 0, instant ? 0 : LONG);
      L.push({ k: "h0", t: "text", x: AT[0][small ? 4 : 1][0], y: 12, s: "Kruskal’s algorithm", f: small ? 13.5 : 14.5, c: "is-strong" }, { k: "h1", t: "text", x: AT[1][small ? 4 : 1][0], y: 12, s: f.p === "end" ? "the same tree" : "another spanning tree", f: small ? 13.5 : 14.5, c: f.p === "end" ? "is-ok" : "is-strong" });
      // On the left: our edges so far, and the next one.
      const pick = (e) => (TREE.includes(e) ? "is-pick" : ""), tell = (e) => `edge ${called(e)}, weight ${TEN[e][2]}`;
      L.push(...G[0].edges((e) => (e === mine ? { c: `${pick(e)} is-bold ${done ? "is-ok" : "is-cur"}`, g: 0.22, say: tell(e) } : ours.includes(e) ? { c: `${pick(e)} is-bold ${f.p === "end" ? "is-ok" : "is-strong"}`, o: 0.85, say: tell(e) } : f.p === "out" && e === f.c ? { c: "is-bad is-dash", o: 1 } : { c: `${pick(e)} is-axis is-dash`, o: 1, say: tell(e) })));
      // On the right: the other tree. The rest of the graph is only there as a faint drawing.
      L.push(...G[1].edges((e) => {
        const free = cyc && f.free.includes(e);
        if (e === mine && !done) return cyc ? { c: "is-cur is-bold is-flow", g: 0.22 } : { c: "is-axis is-dash", o: 0.7 };
        if (e === mine) return { c: "is-ok is-bold", g: 0.22 };
        if (f.p === "out" && e === f.c) return { c: "is-bad is-bold is-pick", g: 0.2, delay: instant ? 0 : 0.32 * (f.first ? f.k : 0), say: `edge ${called(e)}, falls out` };
        if (cyc && f.on.includes(e)) return { c: `is-bold ${f.p === "add" ? "is-cur is-flow" : "is-strong"} ${free ? "is-pick" : ""}`, o: f.p === "add" ? 1 : 0.85, g: f.p === "add" ? 0.12 : 0, say: free ? `edge ${called(e)}, take this one out` : undefined };
        return f.T.includes(e) ? { c: `is-bold ${f.p === "end" ? "is-ok" : "is-strong"}`, o: 0.85 } : { c: "is-axis is-dash", o: 0.45 };
      }));
      // The light goes from node a along the old way, up to the edge that falls out.
      if (f.p === "out" && f.first) range(f.k, (i) => { const { mid, ...l } = G[1].line(f.way[i], f.way[i + 1]); L.push({ k: `run${i}`, t: "line", ...l, c: "is-cur is-bold is-flow", g: 0.2, start: [l.x, l.y], delay: instant ? 0 : 0.32 * i, time: 0.32, ease: "lin" }); });
      // The edge a–b comes from the left, and the edge that falls out leaves the drawing.
      if (f.p === "swap") { const { mid, ...l } = G[1].line(...TEN[f.c]); L.push({ k: "fall", t: "line", ...l, y: l.y + (small ? 60 : 90), y2: l.y2 + (small ? 72 : 112), c: "is-bad is-bold", o: 0, time: 0.8, ease: "in", start: [l.x, l.y], g: 0 }); }
      const cell = { f: small ? 11.5 : 13, w: small ? 18 : 24, h: small ? 17 : 20 };
      L.push(...G[0].weights((e) => ({ ...cell, c: `${pick(e)} ${e === mine ? (done ? "is-ok is-f" : "is-cur is-f") : f.p === "out" && e === f.c ? "is-bad" : ours.includes(e) ? "" : "is-slot"}`, say: tell(e) })));
      L.push(...G[1].weights((e) => (f.T.includes(e) || (cyc && e === mine) ? { ...cell, c: e === mine ? (done ? "is-ok is-f" : cyc ? "is-cur is-f" : "") : f.p === "out" && e === f.c ? "is-bad is-f is-pick" : cyc && f.free.includes(e) ? "is-pick" : "", delay: !instant && f.p === "out" && e === f.c && f.first ? 0.32 * f.k : 0, say: cyc && f.free.includes(e) ? `edge ${called(e)}, take this one out` : tell(e) } : false)));
      L.push(...G[0].nodes((v) => ({ c: mine !== false && TEN[f.e] && TEN[f.e].slice(0, 2).includes(v) && !done ? "is-cur" : "" })), ...G[1].nodes((v) => ({ c: f.p === "add" ? (f.way.includes(v) ? "is-cur" : "") : f.p === "out" && f.first && f.way.indexOf(v) >= 0 && f.way.indexOf(v) <= f.k ? "is-cur" : "" })));
      // All edges in the order of their weights. The algorithm goes through them from left to right.
      ORDER.forEach((e, i) => {
        const gone = i < pos && !ours.includes(e), out = f.p === "out" && e === f.c;
        L.push({ k: `o${e}`, t: "cell", x: X(i), y: ROW, w: CW, h: small ? 22 : 26, r: small ? 5 : 6, s: String(TEN[e][2]), f: small ? 12 : 14, c: `${pick(e)} ${e === mine ? (done ? "is-ok is-f" : "is-cur is-f") : ours.includes(e) ? "is-ok" : out ? "is-bad is-f" : gone ? "is-slot" : ""}`, g: e === mine || out ? 0.18 : 0, z: e === mine || out ? 0.6 : 0.2, say: tell(e) });
      });
      const under = (k, e, c) => L.push({ k, t: "text", x: X(ORDER.indexOf(e)), y: ROW + (small ? 21 : 25), s: called(e), f: small ? 12.5 : 13.5, c });
      if (f.p !== "end") under("oa", f.e, done ? "is-ok" : "is-cur");
      if (f.p === "out") under("oc", f.c, "is-bad");
      // The sum before and after. Only one block is another one.
      const bar = (key, T, last, y, c, text) => {
        let x = LEFT;
        for (const e of [...ORDER.filter((q) => T.includes(q) && q !== last), ...(last === undefined ? [] : [last])]) { const w = TEN[e][2] * UNIT; L.push({ k: `${key}${e}`, t: "cell", x: x + w / 2, y, w: w - 2, h: 13, r: 3, c: `is-f ${e === last ? c : "is-c7"}`, o: e === last ? 1 : 0.55, g: 0, z: 0.1 }); x += w; }
        L.push({ k: `${key}t`, t: "text", x: LEFT - 12, y, s: text, f: 13, a: "end" }, { k: `${key}n`, t: "text", x: x + 10, y, s: String(sum(T)), f: 15, a: "start", c: "is-strong is-num" });
      };
      if (f.p === "out" || f.p === "swap") { bar("b", f.old || f.T, f.c, BAR, "is-bad", "before"); bar("n", f.p === "swap" ? f.T : f.T.map((x) => (x === f.c ? f.e : x)), f.e, BAR + 22, done ? "is-ok" : "is-cur", "after"); } else bar("b", f.T, undefined, BAR, "", "sum");
      // The edge a–b flies from one drawing into the other.
      if (f.p === "add" && !instant) { const { mid, ...l } = G[0].line(f.a, f.b), { mid: m2, ...l2 } = G[1].line(f.a, f.b); board.draw([...L.filter(Boolean), { k: "fly", t: "line", ...l, c: "is-cur is-bold", g: 0.2 }], false); L.push({ k: "fly", t: "line", ...l2, c: "is-cur is-bold", g: 0.2, time: 0.7, ease: "io" }); }
      board.draw(L.filter(Boolean), instant);
      ui.setCaption(f.en);
    }
    // The first exchange is told step by step, and the later ones share a caption.
    function tell(F) {
      let rounds = 0, equal = false;
      for (const f of F) {
        const ab = f.e === undefined ? "" : called(f.e), c = f.c === undefined ? "" : called(f.c);
        if (f.p === "add") rounds++;
        if (f.p === "look") f.en = f.s ? `The algorithm is about to take the edge **${ab}**. The spanning tree on the right contains all edges that we've taken so far, but not this one.` : `The algorithm is about to take its first edge, **${ab}**. The spanning tree on the right doesn't contain it.`;
        else if (f.p === "same") f.en = "The tree on the right already contains the next edge, so nothing needs to change.";
        else if (f.p === "end") f.en = "The tree on the right has turned into ours, and its sum has never grown on the way. This works for any spanning tree, so none of them can be cheaper than ours.";
        else if (f.p === "swap" && sum(f.old) === sum(f.T) && !equal) { f.en = `The edges ${c} and ${ab} have the same weight, so this exchange doesn't change the sum.`; equal = true; }
        else if (rounds > 1) f.en = "The same works for the next edge: it closes a cycle, and another edge that isn't cheaper can go.";
        else if (f.p === "add") f.en = "If we add this edge to the tree on the right, we get a **cycle**. One of the other edges on it can therefore go.";
        else if (f.p === "out") f.en = `The edge **${c}** on this cycle also connects two different components. The algorithm hasn't come to it yet, so it can't be cheaper than ${ab}.`;
        else f.en = `We exchange ${c} for ${ab} and have a spanning tree again. Its sum can only have become smaller or stayed the same.`;
      }
      return F;
    }
    player = film(fig, FILM(now), 1000, draw, (f) => f.en);
    board.pick((key) => {
      const m = /^(?:p(\d)[ew]|o)(\d+)$/.exec(key);
      if (!m) return;
      const e = +m[2], f = player.frames[player.i];
      if (m[1] === "1") {
        // Another edge between two components falls out.
        now.choice.set(f.s, e);
        const F = FILM(now);
        player.pause();
        swap(player, F, F.findIndex((q) => q.p === "swap" && q.s === f.s));
        return;
      }
      const s = TREE.indexOf(e);
      now = { from: s, tree: other(s), choice: new Map() };
      replay(player, FILM(now));
    });
    const T = tools(ui);
    T.button("Another tree", () => { const { s } = player.frames[player.i], from = Math.min(s, N - 2); now = { from, tree: other(from), choice: new Map() }; replay(player, FILM(now)); });
    T.button("Another edge", () => { const from = (now.from + 1) % (N - 1); now = { from, tree: other(from), choice: new Map() }; replay(player, FILM(now)); });
    player.playWhenVisible();
  });

  const PRIM_CODE = {
    cpp: `
queue.push({0, 0});  §start
while (!queue.empty()) {
    auto [weight, node] = queue.top();  §pop
    queue.pop();  §pop
    if (visited[node]) {  §seen
        continue;  §skip
    }
    visited[node] = true;  §visit
    sum += weight;  §visit
    for (Edge edge : graph.edges(node)) {  §edge
        if (!visited[edge.b]) {  §edge
            queue.push({edge.weight, edge.b});  §push
        }
    }
}
return sum;  §end`,
    python: `
queue = [(0, 0)]  §start
visited = [False] * graph.size()  §start
total = 0  §start
while len(queue) > 0:
    weight, node = heapq.heappop(queue)  §pop
    if visited[node]:  §seen
        continue  §skip
    visited[node] = True  §visit
    total += weight  §visit
    for next, next_weight in graph.edges(node):  §edge
        if not visited[next]:  §edge
            heapq.heappush(queue, (next_weight, next))  §push
return total  §end`,
  };

  /* Prim's algorithm. First view: the five nodes of the text, with all pairs of the heap. Second view: the 400 points of
     `kruskal`, where the tree grows from the point that the reader clicks. */
  register("prim", (fig) => {
    const small = narrow(fig), W = small ? 420 : 560, R = small ? 18 : 20, AT = small ? five(72, 40, 276, 150) : five(122, 40, 316, 160), CW = small ? 53 : 60, GAP = small ? 5 : 8, ROW = small ? 268 : 262, OLD = ROW + (small ? 62 : 48), H = OLD + 30, LEFT = small ? 2 : 82, WM = small ? 420 : 760, HM = small ? 400 : 370, B = 12;
    const ui = frame(fig, { title: "A tree that grows from one node", split: true, tabs: [["five", "Five nodes"], ["many", "400 points"]], tab: "five", onTab: (v) => { view = v; open(); } });
    const board = new Board(ui, W, H, { min: 0 }), pool = new Pool(board, ["var(--vz-c2)"], { width: 2 * R + 20, tint: 20, edge: 56 }), show = facts(ui.stage), program = new Program(ui, PRIM_CODE);
    let view = "five", player = null, weights = FIVE.map((q) => q[2]), start = 0, drops = [], map = null, ice = null, both = false, layers = null;

    /* --- five nodes. A pair of the heap is { w, v, e, id }, where e is the edge that brought it. */
    const before = (p, q) => p.w - q.w || p.v - q.v, pair = (q) => `(${q.w},\u00a0${q.v})`;
    function film1() {
      const next = neighbours(5, FIVE), F = [], seen = [], tree = [], out = [];
      let heap = [{ w: 0, v: start, e: -1, id: 0 }], id = 1, sum = 0;
      drops = [];
      const add = (p, more) => F.push({ p, heap: [...heap], seen: [...seen], tree: [...tree], out: [...out], sum, ...more });
      add("start", { hold: 3 });
      while (heap.length) {
        heap.sort(before);
        const q = heap[0];
        add("pop", { q, hold: 2 });
        heap = heap.slice(1);
        if (seen.includes(q.v)) { out.push({ ...q, old: true }); add("skip", { q, hold: 2.4 }); continue; }
        seen.push(q.v);
        out.push(q);
        sum += q.w;
        if (q.e >= 0) tree.push(q.e);
        const at = F.length - 0.9, from = q.e < 0 ? q.v : FIVE[q.e][0] + FIVE[q.e][1] - q.v;
        drops.push(q.e < 0 ? [...AT[q.v], ...AT[q.v], 0, at, at] : [...AT[from], ...AT[q.v], 0, at, at + 0.5]);
        const fresh = next[q.v].filter(([u]) => !seen.includes(u)).map(([u, e]) => ({ w: weights[e], v: u, e, id: id++ }));
        heap = [...heap, ...fresh].sort(before);
        add("visit", { q, fresh, hold: 3 });
      }
      add("end");
      return tell(F);
    }
    function draw(f, instant) {
      if (view === "many") { drawMany(f, instant); return; }
      const L = [], G = graph({ at: AT, edges: FIVE.map(([a, b], e) => [a, b, weights[e]]), r: R, f: 17 }), leads = (e) => FIVE[e].slice(0, 2).filter((v) => f.seen.includes(v)).length === 1, now = f.p === "pop" ? f.q.e : -1, top = f.heap[0];
      const least = f.p !== "pop" && top && top.e >= 0 && leads(top.e) ? top.e : now, late = (i) => (instant ? 0 : 0.45 + 0.12 * i);
      pour(board, pool, drops, player ? player.i : 0, instant ? 0 : 1);
      L.push(...G.edges((e) => (f.tree.includes(e) ? { c: "is-ok is-bold", g: f.p === "visit" && f.q.e === e ? 0.22 : 0 } : e === now && !leads(e) ? { c: "is-bad is-dash", o: 0.9 } : leads(e) ? { c: `is-cur ${e === least ? "is-bold is-flow" : ""}`, o: e === least ? 1 : 0.8, g: e === least ? 0.26 : 0.08 } : { c: "is-axis is-dash" })));
      L.push(...G.weights((e) => ({ c: `is-pick ${f.tree.includes(e) ? "is-ok" : leads(e) ? (e === now ? "is-cur is-f" : "is-cur") : "is-slot"}`, f: 14, w: 30, h: 24, say: `edge ${dashed(e)}, weight ${weights[e]}` })));
      L.push(...G.nodes((v) => ({ c: `is-pick ${f.seen.includes(v) ? "is-ok" : ""} ${f.p === "visit" && f.q.v === v ? "is-f" : (f.p === "pop" && f.q.v === v && !f.seen.includes(v)) || (f.p === "start" && v === start) ? "is-cur" : ""}`, g: f.p === "visit" && f.q.v === v ? 0.25 : 0, say: `begin at node ${v}` })));
      // The heap in the order of its pairs, and below it the pairs that came out.
      const X = (i) => LEFT + CW / 2 + (CW + GAP) * i, title = (k, y, s, c) => L.push(small ? { k, t: "text", x: LEFT, y: y - 29, s, f: 13.5, a: "start", c } : { k, t: "text", x: LEFT - 14, y, s, f: 14, a: "end", c });
      title("tq", ROW, "queue", "is-code");
      title("to", OLD, "popped", "");
      if (!f.heap.length) L.push({ k: "none", t: "text", x: LEFT + 4, y: ROW, s: "empty", f: 14, a: "start" });
      f.heap.forEach((q, i) => {
        const fresh = f.fresh ? f.fresh.findIndex((z) => z.id === q.id) : -1, mid = q.e < 0 ? AT[q.v] : G.on(FIVE[q.e][0], FIVE[q.e][1], 0.5), up = f.p === "pop" && q.id === f.q.id;
        L.push({ k: `q${q.id}`, t: "cell", x: X(i), y: ROW - (up ? (small ? 3 : 9) : 0), w: CW, h: 32, r: 8, s: pair(q), f: small ? 13 : 14, c: `is-mono ${up ? "is-cur is-f" : "is-cur"}`, g: up ? 0.2 : 0, z: up ? 1 : 0.5, start: fresh >= 0 ? mid : undefined, delay: fresh >= 0 ? late(fresh) : 0, time: fresh >= 0 ? 0.55 : undefined, ease: fresh >= 0 ? "io" : undefined });
      });
      f.out.forEach((q, i) => {
        L.push({ k: `q${q.id}`, t: "cell", x: X(i), y: OLD, w: CW, h: 32, r: 8, s: pair(q), f: small ? 13 : 14, c: `is-mono ${q.old ? "is-slot" : "is-ok"}`, g: 0, z: 0.3, o: q.old ? 0.75 : 1 });
        if (q.old) L.push({ k: `x${q.id}`, t: "line", x: X(i) - CW / 2 + 6, y: OLD + 4, x2: X(i) + CW / 2 - 6, y2: OLD - 4, c: "is-bad", g: 0, delay: f.p === "skip" && f.q.id === q.id && !instant ? 0.4 : 0 });
      });
      board.draw(L, instant);
      program.set(...{ start: ["start"], pop: ["pop", "seen"], skip: ["skip"], visit: ["visit", "edge", ...(f.fresh && f.fresh.length ? ["push"] : [])], end: ["end"] }[f.p]);
      show([["nodes in the tree", f.seen.length], ["sum", f.sum, f.p === "end" ? "is-ok" : ""], ["pairs in the heap", f.heap.length]]);
      ui.setCaption(f.en);
    }
    // The first two nodes and the first pair that we skip are told step by step.
    function tell(F) {
      let nodes = 0, skips = 0;
      F.forEach((f, i) => {
        const { q } = f, old = f.p === "skip" || (f.p === "pop" && F[i + 1].p === "skip");
        if (f.p === "start") f.en = `We start at node ${start}. In every pair, the first number is the weight of an edge, and the second one is the node to which this edge leads.`;
        else if (f.p === "end") f.en = "The heap is empty, and the sum is the same as with Kruskal's algorithm. You can click a node to start there, or a weight to change it.";
        else if (old) f.en = skips ? "This pair also leads to a node inside the tree, and we skip it." : f.p === "pop" ? `The next pair leads to node ${q.v}. But this node is already part of the tree.` : "We **skip** this pair, since its edge doesn't lead out of the tree any more.";
        else if (nodes === 0) f.en = `Node ${q.v} becomes the first node of the tree, and all of its edges go into the heap.`;
        else if (nodes === 1) f.en = f.p === "pop" ? `The smallest pair in the heap is now **${pair(q)}**. It belongs to the cheapest edge that leads out of the tree.` : `Node ${q.v} is part of the tree now. Its edges to nodes outside the tree go into the heap as well.`;
        else f.en = "The cheapest edge that leads out of the tree always comes next, and the tree grows by one node every time.";
        if (f.p === "visit") nodes++;
        if (f.p === "skip") skips++;
      });
      return F;
    }

    /* --- 400 points. The clock of the board is the number of edges in the tree. */
    function grow(from) {
      const { n, P, E } = map, next = neighbours(n, E), at = Array(n).fill(-1), taken = [], out = new Set();
      const join = (v, i) => { at[v] = i; for (const [u, e] of next[v]) if (at[u] < 0) out.add(e); else out.delete(e); };
      join(from, 0);
      while (taken.length < n - 1) {
        // E is in the order of the lengths, so the smallest number is the shortest edge.
        const e = Math.min(...out), [a, b] = E[e], v = at[a] < 0 ? a : b;
        taken.push([e, v === a ? b : a, v]);
        join(v, taken.length);
      }
      // An edge leads out of the tree from the moment at which its first end is there, until its second end is there too.
      const seam = E.map(([a, b]) => { const u = at[a] < at[b] ? a : b, v = u === a ? b : a; return [...P[u], ...P[v], at[u], at[v]]; });
      return { from, taken, at, seam, sum: taken.reduce((s, [e]) => s + E[e][2], 0), same: taken.filter(([e]) => map.kruskal.has(e)).length };
    }
    function film2() {
      const last = map.n - 1, at = [...new Set([...range(52, (j) => Math.round((last * j) / 51)), last])];
      return at.map((m, j) => ({ m, last: j === at.length - 1, hold: j ? 0.3 : 2.6 }));
    }
    function paint() {
      const { n, P, E } = map, tone = (i) => Math.min(B - 1, Math.floor((B * i) / n)), wide = [], thin = [], dots = P.map((p) => [...p, ...p, B, -1, -1]);
      ice.taken.forEach(([, u, v], i) => {
        const q = [...P[u], ...P[v], tone(i), i + 0.1, i + 1];
        wide.push(q); thin.push(q);
        dots.push([...P[v], ...P[v], tone(i), i + 1, i + 1]);
      });
      dots.push([...P[ice.from], ...P[ice.from], 0, -1, -1]);
      set(layers.under, [...E.map(([a, b]) => [...P[a], ...P[b], B, -1, -1]), ...(both ? [...map.kruskal].map((e) => [...P[E[e][0]], ...P[E[e][1]], B + 1, -1, -1]) : []), ...(both ? [] : wide)]);
      set(layers.net, [...thin, ...dots.map((q) => [...q.slice(0, 4), q[4] + B, q[5], q[6]])]);
    }
    const set = (q, list) => q.set({ ends: list.flatMap((z) => z.slice(0, 4)), kind: list.map((z) => z[4]), from: list.map((z) => z[5]), to: list.map((z) => z[6]) });
    let was = 0;
    function drawMany(f, instant) {
      const { P } = map, [x, y] = P[ice.from], old = Math.min(was, f.m);
      set(layers.seam, ice.seam.filter((q) => q[4] <= f.m && q[5] > f.m).map((q) => [...q.slice(0, 4), 0, q[4] > old && !instant ? q[4] : -1, q[4] > old && !instant ? Math.min(f.m, q[4] + 3) : -1]));
      was = f.m;
      board.clock(f.m + 0.09, instant ? 0 : 0.34);
      board.draw([{ k: "map", t: "area", x: 0, y: 0, w: WM, h: HM, c: "is-pick is-line is-soft", o: 0, say: "another point" }, { k: "from", t: "dot", x, y, r: 9, c: "is-cur is-line", g: 0.2 }], instant);
      const out = ice.seam.filter((q) => q[4] <= f.m && q[5] > f.m).length;
      show([["points in the tree", f.m + 1], ["edges that lead out", out], ["in both trees", f.last ? `${ice.same} of ${map.n - 1}` : "–", f.last ? "is-ok" : ""]]);
      ui.setCaption(sayMany(f));
    }
    const sayMany = (f) => (f.m === 0 ? "The tree starts at the marked point. You can click any other point to start there."
      : !f.last ? "The **shortest edge that leads out** of the tree always comes next. This means that the tree usually fills a whole town before it moves on to another one."
        : both ? "Both algorithms have chosen the same edges. Since all edges have different lengths here, there's only one minimum spanning tree."
          : "The tree has reached all points, and its edges are the same as with Kruskal's algorithm. The colour shows in which order they came.");
    function open() {
      const many = view === "many";
      beside(ui, !many);
      board.size(many ? WM : W, many ? HM : H);
      board.svg.style.maxWidth = `${Math.round(1.35 * (many ? WM : W))}px`;
      for (const b of [another, lay]) b.hidden = !many;
      back.hidden = many;
      clearTimeout(pool.wait);
      if (!many) { if (layers) clear(...Object.values(layers)); replay(player, film1()); return; }
      pool.set([]);
      if (!map) {
        const land = country(WM, HM);
        map = { ...land, kruskal: new Set(land.J.steps.map((s) => s.e)) };
        ice = grow(near(0.12 * WM, 0.8 * HM));
      }
      layers = layers || {
        under: new Lines(board, [...range(B, (i) => [mix(ramp(i / (B - 1)), 24), small ? 11 : 13]), [mix("var(--fg)", 14, "transparent"), 0.8], [mix("var(--vz-c0)", 62), small ? 7 : 8.5]], { light: 0, order: true }),
        seam: new Lines(board, [[mix("var(--vz-cur)", 58, "transparent"), 1.3]], { light: 0 }),
        net: new Lines(board, [...range(B, (i) => [mix(ramp(i / (B - 1)), 85), small ? 2 : 2.2]), ...range(B, (i) => [ramp(i / (B - 1)), small ? 5.4 : 6.2]), ["var(--vz-c7)", small ? 4.4 : 5]], { light: 0.35, order: true }),
      };
      paint();
      replay(player, film2());
    }
    const near = (x, y) => { let best = 0; map.P.forEach((p, v) => { if (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(map.P[best][0] - x, map.P[best][1] - y)) best = v; }); return best; };
    const from = (v) => { ice = grow(v); was = 0; paint(); replay(player, film2()); };
    player = film(fig, film1(), 1000, draw, (f) => (view === "many" ? sayMany(f) : f.en));
    board.pick((key, event) => {
      if (key === "map") { if (event && event.clientX) from(near(...board.at(event))); else from(Math.floor(400 * Math.random())); return; }
      const e = +key.slice(1);
      if (key[0] === "n") { start = e; replay(player, film1()); return; }
      weights = weights.map((w, i) => (i === e ? (w % 9) + 1 : w));
      player.pause();
      swap(player, film1());
    });
    const T = tools(ui), back = T.button("Weights from the text", () => { weights = FIVE.map((q) => q[2]); start = 0; replay(player, film1()); }), another = T.button("Another start", () => from(Math.floor(map.n * Math.random())));
    const lay = T.button("Kruskal's tree", (b) => { both = !both; b.setAttribute("aria-pressed", String(both)); paint(); player.go(player.i, true); });
    lay.setAttribute("aria-pressed", "false");
    another.hidden = lay.hidden = true;
    player.playWhenVisible();
  });

  // Two ways to draw a maze with these rooms. Each one gives the doors in the order in which they open, as [room, room, moment].
  // Kruskal's algorithm has one moment for each wall, and `stay` has the walls that it leaves as [room, room, moment].
  function carve(rows, cols, deep, seed) {
    const n = rows * cols, rand = rng(seed), walls = [], stay = [], doors = [];
    range(n, (v) => { if ((v + 1) % cols) walls.push([v, v + 1]); if (v + cols < n) walls.push([v, v + cols]); });
    const end = walls.length;
    let J = null;
    if (deep) {
      const near = neighbours(n, walls), seen = new Uint8Array(n), stack = [0];
      seen[0] = 1;
      while (stack.length) {
        const v = stack[stack.length - 1], free = near[v].filter(([u]) => !seen[u]);
        if (!free.length) { stack.pop(); continue; }
        const [u] = free[Math.floor(rand() * free.length)];
        seen[u] = 1;
        doors.push([v, u, ((doors.length + 1) * end) / n]);
        stack.push(u);
      }
    } else {
      shuffle(walls, rand);
      J = joins(n, walls);
      const taken = new Set(J.steps.map((s) => s.e));
      walls.forEach(([a, b], i) => (taken.has(i) ? doors : stay).push([a, b, i + 1]));
    }
    const next = neighbours(n, doors);
    return { rows, cols, n, walls, doors, stay, J, next, end, dead: next.filter((l) => l.length === 1).length, rand };
  }

  /* A maze as a spanning tree of a grid. The clock of the board is the number of walls that the program has looked at. The
     corridors are wide lines in a block of stone. The light comes from the upper left, so each corridor has a shadow at this
     side and a bright edge at the other one. */
  register("maze-tree", (fig) => {
    const small = narrow(fig), W = small ? 420 : 760, ROWS = small ? 26 : 18, COLS = small ? 16 : 28, Q = small ? 18 : 23.2, WIDE = 0.68 * Q, DARK = 0.11 * Q, FLOOR = WIDE - DARK, X0 = (W - Q * COLS) / 2 + Q / 2, Y0 = 10 + Q / 2, H = Math.ceil(Q * ROWS + 22), B = 14, at = (v) => [X0 + Q * (v % COLS), Y0 + Q * Math.floor(v / COLS)];
    const ui = frame(fig, { title: "A maze from a spanning tree" }), board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage), HUES = [0, 1, 2, 3, 5, 6].map((i) => `var(--vz-c${i})`), floor = (c, share) => mix(c, share, "var(--vz-floor)");
    const stone = new Lines(board, [["var(--vz-stone-dark)", Q + 2.2], ["var(--vz-stone-lit)", Q + 1.4], ["var(--vz-stone)", Q + 1]], { light: 0 });
    const flash = new Lines(board, [[mix("var(--vz-stone-lit)", 35, "#fff"), 0.19 * Q]], { fade: 26, light: 0.8 }), cover = new Lines(board, [["var(--vz-stone)", 0.25 * Q]], { light: 0 });
    const rock = new Lines(board, [["var(--vz-stone-lit)", WIDE + 0.6], ["var(--vz-stone-dark)", WIDE], ["var(--vz-floor-dim)", FLOOR]], { light: 0 });
    const paintOf = () => (deep ? range(B, (i) => floor(ramp(i / (B - 1)), 62)) : HUES.map((c) => floor(c, 52)));
    const ground = new Lines(board, range(B, (i) => [i < 6 ? floor(HUES[i], 52) : "var(--vz-floor)", FLOOR]), { fade: 7, light: 0.3, order: true });
    const wood = new Lines(board, [[mix("var(--fg)", 78, "transparent"), small ? 1.1 : 1.4], ["var(--fg)", small ? 3.2 : 4.2]], { light: 0 });
    const thread = new Lines(board, [["var(--fig)", 0.42 * Q], ["var(--fg)", 0.23 * Q]], { fade: 16, light: 0.8 });
    let deep = false, seed = 5, M = null, tree = false, ends = [], open = false, player = null, forPaper = false;
    const GCOLS = 2 * COLS + 1, GROWS = 2 * ROWS + 1;
    const roomToGrid = (v) => (2 * Math.floor(v / COLS) + 1) * GCOLS + (2 * (v % COLS) + 1);
    const gpu = workerStage(fig, board.wrap, LABYRINTH_WORKER, {
      id: "maze-tree", plain: true,
      label: "3D stone maze carving. Drag to orbit, double-click to reset, click any two rooms to see the unique path between them.",
      onMessage(m) {
        if (m.type === "picked" && m.hit && M) {
          const r = Math.max(0, Math.min(ROWS - 1, Math.floor((m.hit.r - 1) / 2)));
          const c = Math.max(0, Math.min(COLS - 1, Math.floor((m.hit.c - 1) / 2)));
          const v = r * COLS + c;
          last();
          if (open && v !== ends[0]) { ends = [ends[0], v]; open = false; } else { ends = [v]; open = true; }
          wind(M.end);
          draw(player.frames[player.i], false);
        }
      },
      onFail() { if (player) { paint(); draw(player.frames[player.i], true); } },
    });
    if (gpu) {
      gpu.own.style.setProperty("--w", W);
      gpu.own.style.setProperty("--h", H);
      gpu.resize();
      let drag = null;
      gpu.hit.addEventListener("pointerdown", (e) => { if (e.button) return; try { gpu.hit.setPointerCapture(e.pointerId); } catch {} drag = { x: e.clientX, y: e.clientY, far: false }; gpu.hit.classList.add("is-held"); });
      gpu.hit.addEventListener("pointermove", (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.far && Math.hypot(dx, dy) < 5) return;
        Object.assign(drag, { x: e.clientX, y: e.clientY, far: true });
        gpu.tell({ type: "turn", by: [-dx / 230, dy / 230] });
      });
      const drop = (e) => {
        if (!drag) return;
        if (!drag.far && e.type === "pointerup") {
          const rect = gpu.own.getBoundingClientRect();
          gpu.tell({ type: "pick", at: [e.clientX - rect.left, e.clientY - rect.top] });
        }
        drag = null; gpu.hit.classList.remove("is-held");
      };
      gpu.hit.addEventListener("pointerup", drop); gpu.hit.addEventListener("pointercancel", drop);
      gpu.hit.addEventListener("dblclick", () => gpu.tell({ type: "home" }));
      gpu.hit.addEventListener("keydown", (e) => {
        const d = { ArrowLeft: [0.16, 0], ArrowRight: [-0.16, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
        if (!d && e.key !== "Escape") return;
        if (!d && document.fullscreenElement) return;
        e.preventDefault(); e.stopPropagation();
        gpu.tell(d ? { type: "turn", by: d } : { type: "home" });
      });
      V.onPaper(() => { forPaper = true; if (M && player) { paint(); draw(player.frames[player.i], true); } }, true);
      addEventListener("afterprint", () => { forPaper = false; if (M && player) { paint(); draw(player.frames[player.i], true); } });
    }
    const use3D = () => !!(gpu && gpu.alive && !forPaper);

    function wayGridCells() {
      if (ends.length !== 2) return [];
      const rooms = wayTo(M.next, ...ends), out = [];
      for (let i = 0; i < rooms.length; i++) {
        const g = roomToGrid(rooms[i]);
        if (i) {
          const prev = roomToGrid(rooms[i - 1]);
          out.push((prev + g) >> 1);
        }
        out.push(g);
      }
      return out;
    }
    function treeSegments3D() {
      if (!tree) return [];
      const out = [];
      for (const [a, b, i] of M.doors) {
        out.push(2 * (a % COLS) + 1, 2 * Math.floor(a / COLS) + 1, 2 * (b % COLS) + 1, 2 * Math.floor(b / COLS) + 1, i, i + 7);
      }
      return out;
    }
    function upload3D() {
      const { n, doors, stay, J, end } = M, gn = GCOLS * GROWS;
      const wallOpenT = new Float32Array(gn).fill(1e9);
      const wallFlashT = new Float32Array(gn).fill(-1);
      for (let v = 0; v < n; v++) wallOpenT[roomToGrid(v)] = -1;
      for (const [a, b, i] of doors) wallOpenT[(roomToGrid(a) + roomToGrid(b)) >> 1] = i;
      for (const [a, b, i] of stay) wallFlashT[(roomToGrid(a) + roomToGrid(b)) >> 1] = i;

      const ev = [];
      if (deep) {
        ev.push(roomToGrid(0), 0, -1);
        doors.forEach(([a, b, i], j) => {
          const v = j / Math.max(1, n - 1), ga = roomToGrid(a), gb = roomToGrid(b);
          ev.push((ga + gb) >> 1, v, i - 0.5, gb, v, i);
        });
      } else {
        const own = colours(n, M.walls, J, 6, M.rand), lastH = own[J.number[0]], hue = own.map((h) => (h === lastH ? 1 : h === 1 ? lastH : h));
        const number = range(n), size = Array(n).fill(1), next = range(n, () => []);
        for (const s of J.steps) {
          const [a, b] = M.walls[s.e], from = number[a] === s.large ? a : b, to = from === a ? b : a, h = hue[s.large];
          const t0 = s.e + 1;
          if (size[s.large] === 1) ev.push(roomToGrid(from), h, t0);
          ev.push((roomToGrid(from) + roomToGrid(to)) >> 1, h, t0);
          const each = Math.min(4.5, 42 / Math.sqrt(Math.max(1, s.nodes.length)));
          const q = [[to, t0 + 3]], seen = new Set([from, to]);
          for (let qi = 0; qi < q.length; qi++) {
            const [u, tu] = q[qi];
            ev.push(roomToGrid(u), h, tu);
            for (const [w] of next[u]) if (!seen.has(w)) {
              seen.add(w);
              ev.push((roomToGrid(u) + roomToGrid(w)) >> 1, h, tu + each * 0.5);
              q.push([w, tu + each]);
            }
          }
          for (const v of s.nodes) number[v] = s.large;
          size[s.large] += size[s.small];
          next[a].push([b, 0]); next[b].push([a, 0]);
        }
      }
      gpu.tell({
        type: "scene", mode: "carve", cols: GCOLS, rows: GROWS, deep,
        wallOpenT, wallFlashT, colorEvents: new Float32Array(ev),
        treeSegs: treeSegments3D(),
        way: wayGridCells(), wayFrom: end + 20, wayTo: end + 120,
        beacons: ends.map((v, i) => ({ p: roomToGrid(v), kind: i ? "end" : "start" })),
        clock: 0, snapWalls: true,
      });
    }

    function FILM() {
      M = carve(ROWS, COLS, deep, seed);
      ends = [0, M.n - 1];
      open = false;
      paint();
      const K = 44;
      return [...range(K + 1, (i) => ({ p: i ? "run" : "start", at: (M.end * i) / K, hold: i ? 0.4 : 3.2 })), { p: "way", at: M.end }];
    }
    const give = (lines, list) => lines.set({ ends: list.flatMap((q) => q.slice(0, 4)), kind: list.map((q) => q[4]), from: list.map((q) => q[5]), to: list.map((q) => q[6]) });
    function paint() {
      if (use3D()) { upload3D(); return; }
      const { n, doors, stay, J, end } = M, P = range(n, at), S = [], R = [], G = [];
      ground.kinds = [...paintOf(), ...range(B, () => "var(--vz-floor)")].slice(0, B).map((c) => [c, FLOOR]);
      for (const [k, off] of [[0, 0.9], [1, -0.3], [2, 0.5]]) {
        for (let y = 0; y < ROWS; y++) S.push([X0 + off, Y0 + Q * y + off, X0 + Q * (COLS - 1) + off, Y0 + Q * y + off, k, -1, -1]);
        for (const x of [X0, X0 + Q * (COLS - 1)]) S.push([x + off, Y0 + off, x + off, Y0 + Q * (ROWS - 1) + off, k, -1, -1]);
      }
      give(stone, S);
      // The rooms and the doors: first the bright edge, then the shadow, and then the floor.
      [[0, 0.5], [1, 0], [2, DARK / 2]].forEach(([k, off]) => {
        for (const [x, y] of P) R.push([x + off, y + off, x + off, y + off, k, -1, -1]);
        for (const [a, b, i] of doors) R.push([P[a][0] + off, P[a][1] + off, P[b][0] + off, P[b][1] + off, k, i, i + 7]);
      });
      give(rock, R);
      const Z = P.map(([x, y]) => [x + DARK / 2, y + DARK / 2]);
      if (deep) { G.push([...Z[0], ...Z[0], 0, -1, -1]); doors.forEach(([a, b, i], j) => G.push([...Z[a], ...Z[b], Math.min(B - 1, Math.floor((B * j) / n)), i - 1, i + 1])); } else {
        // The colour of the larger area flows into the smaller one. At the end, the whole maze is turquoise.
        const own = colours(n, M.walls, J, 6, M.rand), last = own[J.number[0]], hue = own.map((h) => (h === last ? 1 : h === 1 ? last : h)), number = range(n), size = Array(n).fill(1), next = range(n, () => []);
        for (const s of J.steps) {
          const [a, b] = M.walls[s.e], from = number[a] === s.large ? a : b, to = from === a ? b : a, h = hue[s.large];
          if (size[s.large] === 1) G.push([...Z[from], ...Z[from], h, s.e + 1, s.e + 1]);
          G.push(...flood(next, (u, v) => [Z[u], Z[v]], [from, to, 0], h, { at: s.e + 1, first: 7, each: Math.min(6, 60 / Math.sqrt(s.nodes.length)) }).lines);
          for (const v of s.nodes) number[v] = s.large;
          size[s.large] += size[s.small];
          next[a].push([b, 0]); next[b].push([a, 0]);
        }
      }
      give(ground, G);
      // A wall that stays lights up for a moment, and then the stone covers the light.
      const bars = (from, to) => stay.map(([a, b, i]) => { const x = (P[a][0] + P[b][0]) / 2, y = (P[a][1] + P[b][1]) / 2, z = 0.36 * Q; return b === a + 1 ? [x, y - z, x, y + z, 0, i + from, i + to] : [x - z, y, x + z, y, 0, i + from, i + to]; });
      give(flash, bars(0, 0));
      give(cover, bars(20, 40));
      give(wood, tree ? [...doors.map(([a, b, i]) => [...P[a], ...P[b], 0, i, i + 7]), ...P.map((p) => [...p, ...p, 1, -1, -1])] : []);
      wind(end);
    }
    // The only way between the two ends, as a light that runs from the first one to the second one.
    function wind(from, quick = false) {
      if (use3D()) {
        gpu.tell({
          type: "way", way: wayGridCells(),
          from: quick ? -1 : from + 20, to: quick ? -1 : from + 120,
          beacons: ends.map((v, i) => ({ p: roomToGrid(v), kind: i ? "end" : "start" })),
          treeSegs: treeSegments3D(),
        });
        return ends.length === 2 ? wayTo(M.next, ...ends).length - 1 : 0;
      }
      const way = ends.length === 2 ? wayTo(M.next, ...ends).map(at) : [], m = Math.max(1, way.length - 1);
      give(thread, [0, 1].flatMap((k) => way.slice(1).map((p, i) => [...way[i], ...p, k, quick ? -1 : from + 20 + (100 * i) / m, quick ? -1 : from + 20 + (100 * (i + 1)) / m])));
      return m;
    }
    function draw(f, instant) {
      const done = f.p === "way", L = [], fallen = M.doors.filter((d) => d[2] <= f.at).length, areas = M.n - fallen;
      if (use3D()) {
        if (done && !instant) gpu.tell({ type: "clock", to: M.end + 12, seconds: 0 });
        gpu.tell({ type: "clock", to: done ? M.end + 190 : f.at, seconds: instant ? 0 : done ? 1.7 : 0.42 });
        board.draw([], true);
      } else {
        if (done && !instant) board.clock(M.end + 12, 0);
        board.clock(done ? M.end + 190 : f.at, instant ? 0 : done ? 1.7 : 0.42);
        if (done) ends.forEach((v, i) => { const [x, y] = at(v); L.push({ k: `end${i}`, t: "dot", x, y, r: 0.4 * Q, c: `is-grab is-f ${i ? "is-ok" : "is-cur"}`, g: 0.3, z: 0.6, say: `${i ? "end" : "start"} of the way, row ${Math.floor(v / COLS) + 1}, column ${(v % COLS) + 1}` }); });
        board.draw(L, instant);
      }
      const steps = done && ends.length === 2 ? wayTo(M.next, ...ends).length - 1 : 0;
      show([[deep ? "rooms visited" : "areas", comma(deep ? fallen + 1 : areas)], ["walls that fell", `${comma(fallen)} of ${comma(M.walls.length)}`], ["dead ends", done ? M.dead : "–", done ? "is-ok" : ""], ["steps on the way", steps || "–"]]);
      ui.setCaption(done && ends.length < 2 ? "The way starts in this room. Now click a second one." : say(f));
    }
    function say(f) {
      if (f.p === "start") return deep ? "Depth-first search can draw a maze, too. It starts in the first room and always opens a wall to a neighbour that it hasn't visited yet." : "At first, there's a wall between any two neighbouring rooms. The program goes through all of these walls in a random order.";
      if (f.p === "run") return deep ? "The search moves on into new rooms for as long as it can. In a dead end, it returns to the last room with an unvisited neighbour. The colour shows the order of the rooms." : "A wall falls only if the rooms on both sides **aren't connected** yet, and their areas then get the same colour. All other walls light up briefly and stay.";
      return `${deep ? "With depth-first search, a maze gets longer corridors and fewer dead ends." : "All rooms are connected, and the open doors form a **spanning tree** of the grid."} You can click any two rooms to see the only way between them.`;
    }
    player = film(fig, FILM(), 1000, draw, say);
    // The first click chooses the start, and the second one the end. In between, the way follows the mouse.
    const room = (x, y) => { const c = Math.round((x - X0) / Q), r = Math.round((y - Y0) / Q); return c < 0 || r < 0 || c >= COLS || r >= ROWS ? -1 : r * COLS + c; };
    function last() { if (player.playing) player.pause(); if (player.i < player.frames.length - 1) swap(player, player.frames); }
    let held = -1;
    board.svg.addEventListener("click", (e) => {
      const v = room(...board.at(e));
      if (v < 0 || held >= 0 || e.target.closest(".is-grab")) return;
      last();
      if (open && v !== ends[0]) { ends = [ends[0], v]; open = false; } else { ends = [v]; open = true; }
      wind(M.end);
      draw(player.frames[player.i], false);
    });
    board.svg.addEventListener("pointermove", (e) => {
      if (!open || held >= 0 || e.pointerType !== "mouse") return;
      const v = room(...board.at(e)), start = ends[0];
      if (v < 0 || v === start) return;
      ends = [start, v];
      wind(M.end, true);
      ends = [start];
    });
    board.drag((key, x, y, phase) => {
      const i = +key.slice(3);
      if (phase === "start") { held = i; return; }
      if (phase === "end") { setTimeout(() => { held = -1; }); return; }
      const v = room(x, y);
      if (v < 0 || v === ends[i] || v === ends[1 - i]) return;
      ends[i] = v;
      wind(M.end, true);
      draw(player.frames[player.i], true);
    });
    const T = tools(ui);
    T.toggle("", [["kruskal", "Kruskal"], ["deep", "Depth-first search"]], "kruskal", (k) => { deep = k === "deep"; replay(player, FILM()); });
    T.button("Another maze", () => { seed = 1 + Math.floor(1e6 * Math.random()); replay(player, FILM()); });
    const show2 = T.button("Tree", (b) => { tree = !tree; b.setAttribute("aria-pressed", String(tree)); if (use3D()) wind(M.end, true); else { paint(); player.go(player.i, true); } });
    show2.setAttribute("aria-pressed", "false");
    player.playWhenVisible();
  });
})();
