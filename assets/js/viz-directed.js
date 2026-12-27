/* Figures for chapter 13: directed graphs. An edge is a road on which light can only run in one direction. Small points
   move slowly along it, and a bright line grows along it when the algorithm uses it. Several figures put the nodes into a
   row, where the edges become arcs: those that point forwards are above the row, and the others are below it.
   digraph, topo, toposort, dag-paths, coin-dag, scc and kosaraju are also on Finnish pages, where the nodes have the
   numbers 1 to n and the code is another one. `strong` is only there. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, reduced } = V;
  const { Board, Lines, Points, Pool, Program, graph, t, inPython, tools, facts, film, swap, replay, pointer, curve, rng, shuffle, range, ramp, plural, comma, num, onView } = V.kit;

  const FI = V.lang === "fi";
  const narrow = (fig) => fig.clientWidth < 560;
  const name = (v) => String(t(v, v + 1));
  const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${t("and", "ja")} ${xs[xs.length - 1]}`);
  const turnedRound = (edges) => edges.map(([a, b, ...more]) => [b, a, ...more]);
  // The number of steps from the start to each node, or -1 if there's no path.
  function steps(G, start) {
    const far = G.at.map(() => -1), queue = [start];
    far[start] = 0;
    for (const v of queue) for (const u of G.next[v]) if (far[u] < 0) { far[u] = far[v] + 1; queue.push(u); }
    return far;
  }
  // The lines of a Pool that cover the nodes of each group: from the middle of the group to each of its nodes, and around it.
  const middle = (at, group) => [0, 1].map((i) => group.reduce((s, v) => s + at[v][i], 0) / group.length);
  const areas = (at, groups, from = 0, to = 0) => groups.flatMap((g, c) => { const m = middle(at, g); return [...g.map((v) => [...m, ...at[v], c, from, to]), ...(g.length > 2 ? g.map((v, i) => [...at[v], ...at[g[(i + 1) % g.length]], c, from, to]) : [])]; });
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

  /* ------------------------------------------------ edges with a direction */
  const FIVE = [[0, 1], [1, 3], [1, 4], [2, 0], [3, 0], [3, 4]];
  const fiveAt = (x, y, w, h) => [[x, y], [x + 0.6 * w, y], [x, y + h], [x + 0.6 * w, y + h], [x + w, y + h / 2]];

  // The light goes from one node to everything that we can reach from there.
  register("digraph", (fig, { mode }) => {
    if (mode === "scc") { exam(fig); return; }
    const small = narrow(fig), W = small ? 420 : 640, ROW = small ? 290 : 312, R = small ? 23 : 26;
    const at = small ? fiveAt(70, 56, 270, 144) : fiveAt(150, 60, 350, 164);
    const make = (edges) => graph({ at, edges, r: R, f: small ? 18 : 20, directed: true, name });
    const G = make(FIVE), H = make(turnedRound(FIVE));
    const ui = frame(fig, { title: t("Everything that we can reach from a node", "Mihin solmusta pääsee?") });
    const board = new Board(ui, W, FI ? ROW - 26 : ROW + 34, { min: 0 }), show = small ? facts(ui.stage) : () => {};
    let from = 0, turned = false, run = 0, timer = 0, stop = () => {};

    function draw({ light = true, turn = 0, instant = false } = {}) {
      const L = [], N = turned ? H : G, far = steps(N, from), wait = (k) => (instant ? 0 : 0.62 * k), there = (v) => far[v] >= 0;
      const lit = (v) => light && there(v), rest = light && !turn, degrees = [[t("outdegree", "lähtöaste"), N.next[from].length], [t("indegree", "tuloaste"), N.next.filter((q) => q.includes(from)).length]];
      L.push(...N.edges((e, a) => ({ o: rest && !there(a) ? 0.45 : 1 }), turn), ...(turn ? [] : N.drift((e, a) => (light && there(a) ? false : { o: rest ? 0.4 : 0.9 }))));
      if (light) L.push(...N.way(`w${run}-`, N.at.flatMap((_, v) => (there(v) ? N.next[v].map((u) => [v, u]) : [])), (i, a) => ({ delay: wait(far[a]), time: instant ? 0 : 0.62 })));
      L.push(...N.nodes((v) => ({ c: `is-pick ${v === from ? "is-cur is-f" : lit(v) ? "is-cur" : ""}`, o: rest && !there(v) ? 0.5 : 1, g: v === from ? 0.3 : lit(v) ? 0.1 : 0, z: v === from ? 0.6 : 0.4, delay: light && far[v] > 0 ? wait(far[v]) - 0.12 : 0, say: `${t("node", "solmu")} ${name(v)}` })));
      if (!small) {      // the two degrees stand beside the node, where no edge goes
        const [x, y] = at[from], left = from === 0 || from === 2, X = x + (left ? -R - 14 : R + 14), Y = y + (from === 1 ? -22 : from === 3 ? 20 : 0);
        degrees.forEach(([s, n], i) => L.push({ k: `deg${i}`, t: "text", x: X, y: Y - 9 + 18 * i, s: `${s} ${n}`, a: left ? "end" : "start", f: 13.5, c: "is-cur", time: 0.01 }));
      }
      if (!FI) {         // the list that the function returns
        const w = small ? 58 : 66, X = (W - 5 * w) / 2 + (small ? 38 : 44), word = (yes) => (inPython() ? (yes ? "True" : "False") : String(yes));
        L.push({ k: "vn", t: "text", x: X - 12, y: ROW, s: "visited", a: "end", f: small ? 13 : 14, c: "is-code" });
        at.forEach((_, v) => L.push({ k: `v${v}`, t: "cell", x: X + w * (v + 0.5), y: ROW, w: w - 6, h: 34, r: 8, s: word(v === from || lit(v)), f: 14, c: `is-mono ${v === from || lit(v) ? "is-cur" : ""}`, sub: v, delay: light && far[v] > 0 ? wait(far[v]) : 0, g: 0, z: 0.3 }));
      }
      board.draw(L, instant);
      show(degrees.map(([s, n]) => [s, n]));
      ui.setCaption(say(far));
    }
    function say(far) {
      const v = name(from), yes = range(5).filter((u) => far[u] > 0), n = yes.length, all = list(yes.map(name)), many = n > 1 ? "s" : "";
      if (turned) return n
        ? t(`All of the edges are **turned round** now, and the light from node ${v} reaches the node${many} ${all}. In the original graph, ${n > 1 ? "these are exactly the nodes" : "this is the only node"} from which we can get to node ${v}.`, `Kaikki kaaret on nyt **käännetty**, ja valo kulkee solmusta ${v} ${n > 1 ? "solmuihin" : "solmuun"} ${all}. Alkuperäisessä verkossa ${n > 1 ? "näistä solmuista" : "tästä solmusta"} pääsee siis solmuun ${v}.`)
        : t(`All of the edges are **turned round** now, and none of them leaves node ${v}. This means that no edge leads to node ${v} in the original graph.`, `Kaikki kaaret on nyt **käännetty**, eikä solmusta ${v} lähde yhtään kaarta. Alkuperäisessä verkossa solmuun ${v} ei siis johda yhtään kaarta.`);
      const no = range(5).filter((u) => far[u] < 0), more = run < 2 ? t(" You can also start at another node.", " Voit valita myös muita solmuja.") : "";
      return n
        ? t(`The light can only follow the arrows. From node ${v}, ${no.length ? `it reaches the node${many} ${all}, but there's no way to ${no.length > 1 ? "the nodes" : "node"} ${list(no.map(name))}` : "it reaches all of the others"}.${more}`, `Valo voi kulkea vain nuolten suuntaan. Solmusta ${v} se pääsee ${n > 1 ? "solmuihin" : "solmuun"} ${all}${no.length ? `, mutta ei solmuun ${list(no.map(name))}` : ", eli kaikkiin muihin solmuihin"}.${more}`)
        : t(`No edge leaves node ${v}, which means that there's no way out of it.`, `Solmusta ${v} ei lähde yhtään kaarta, joten siitä ei pääse muihin solmuihin.`);
    }
    // First only the chosen node is bright, and then the light leaves it.
    function light(after = 0.2) {
      clearTimeout(timer);
      stop();
      run++;
      if (reduced.matches) { draw({ instant: true }); return; }
      draw({ light: false });
      timer = setTimeout(() => draw(), 1000 * after);
    }
    function choose(v) { if (v === from && run) return; from = v; light(); }
    board.hover((key, moved = true) => { if (moved && key[0] === "n") choose(+key.slice(1)); });
    board.pick((key) => { from = +key.slice(1); light(); });
    const T = tools(ui);
    T.button(t("Turn round all edges", "Käännä kaikki kaaret"), () => {
      clearTimeout(timer);
      stop();
      run++;
      stop = during(0.9, (u) => draw({ light: false, turn: u, instant: true }), () => { turned = !turned; light(0.15); });
    });
    inPython(() => draw({ instant: true }));
    draw({ light: reduced.matches, instant: true });
    V.onPaper(() => { clearTimeout(timer); stop(); draw({ instant: true }); });
    onView(fig, () => { if (!run) light(0.5); });
  });

  // The model exam: a graph with five nodes and three strongly connected components.
  function exam(fig) {
    const small = narrow(fig), W = small ? 420 : 600, at = small ? fiveAt(70, 62, 280, 146) : fiveAt(110, 66, 380, 160), KIND = [1, 1, 0, 1, 2];
    const G = graph({ at, edges: FIVE, r: small ? 23 : 26, f: small ? 18 : 20, directed: true, name });
    const ui = frame(fig, { title: t("Three strongly connected components", "Kolme vahvasti yhtenäistä komponenttia") });
    const board = new Board(ui, W, small ? 268 : 292, { min: 0 }), pool = new Pool(board, ["var(--vz-c0)", "var(--vz-c1)", "var(--vz-c2)"], { width: small ? 72 : 82 });
    const inside = FIVE.filter(([a, b]) => KIND[a] === KIND[b]);
    pool.set(areas(at, [[2], [0, 1, 3], [4]]));
    board.draw([...G.edges(), ...G.drift((e, a, b) => (KIND[a] === KIND[b] ? false : "")), ...G.way("w", inside, () => ({ c: `is-c1 is-bold is-flow`, start: null, time: 0 })), ...G.nodes((v) => ({ c: `is-c${KIND[v]}`, g: 0.08 }))], true);
    ui.setCaption(t("Since the nodes 0, 1 and 3 are on a cycle, we can get from any of them to the other two. No edge leads to node 2, and none leaves node 4, which makes them components of their own.", "Solmut 1, 2 ja 4 ovat syklillä, joten jokaisesta niistä pääsee kahteen muuhun. Solmuun 3 ei johda yhtään kaarta, ja solmusta 5 ei lähde yhtään kaarta."));
  }

  /* ------------------------------------------------ only one way out */
  /* All numbers with four digits, and from each of them a line to the four digits in the middle of its square. The circle of
     a part is in its middle, and each step of distance is one ring further out. First each branch gets a share of the angle
     by its size. Then, again and again, each number moves towards the one after it and the ones before it, and away from
     neighbours that are too close. The order on a ring always stays the same, so no lines cross. */
  const MANY = 10000, TURN = 2 * Math.PI, square = (x) => Math.floor((x * x) / 100) % MANY;
  function rivers(holes) {
    const next = range(MANY, square), before = next.map(() => []), dist = new Int32Array(MANY), size = new Int32Array(MANY).fill(1), angle = new Float64Array(MANY), part = new Int32Array(MANY), seen = new Int32Array(MANY), ring = new Uint8Array(MANY), circles = [];
    for (let s = 0; s < MANY; s++) {
      let v = s;
      while (!seen[v]) { seen[v] = s + 1; v = next[v]; }
      if (seen[v] !== s + 1) continue;
      const c = [v];
      for (let u = next[v]; u !== v; u = next[u]) c.push(u);
      const least = c.indexOf(Math.min(...c));
      circles.push([...c.slice(least), ...c.slice(0, least)]);
      for (const u of c) ring[u] = 1;
    }
    next.forEach((u, v) => { if (!ring[v]) before[u].push(v); });
    const parts = circles.map((circle) => {
      const all = circle.slice();
      for (let i = 0; i < all.length; i++) for (const u of before[all[i]]) { dist[u] = dist[all[i]] + 1; all.push(u); }
      for (let i = all.length - 1; i >= circle.length; i--) size[next[all[i]]] += size[all[i]];
      return { circle, all, rows: [] };
    }).sort((a, b) => b.all.length - a.all.length);
    const near = (x) => x - TURN * Math.round(x / TURN), share = (v) => size[v] ** 0.75, want = new Float64Array(MANY);
    parts.forEach(({ circle, all, rows }, k) => {
      const hole = holes[k];
      const place = (v, lo, hi) => {
        if (dist[v]) angle[v] = (lo + hi) / 2;
        (rows[dist[v]] = rows[dist[v]] || []).push(v);
        const line = [];
        [...before[v]].sort((a, b) => size[b] - size[a]).forEach((u, i) => ((i + v) % 2 ? line.unshift(u) : line.push(u)));      // the largest branch is in the middle
        const sum = line.reduce((s, u) => s + share(u), 0);
        for (const u of line) { const w = ((hi - lo) * share(u)) / sum; place(u, lo, lo + w); lo += w; }
      };
      circle.forEach((v, i) => { const half = Math.PI / circle.length; angle[v] = 2 * half * i; place(v, angle[v] - half, angle[v] + half); });
      for (const v of all) part[v] = k;
      for (let round = 0; round < 60; round++) for (let d = 1; d < rows.length; d++) {
        const row = rows[d], n = row.length, far = 5 / (hole + d), least = Math.min(1.2 / (hole + d), (0.98 * TURN) / n);
        const gap = (i) => (n < 2 ? TURN : (angle[row[(i + 1) % n]] - angle[row[i]] + 2 * TURN) % TURN);
        row.forEach((v, i) => {
          const after = gap(i), prior = gap((i + n - 1) % n);
          let g = near(angle[next[v]] - angle[v]), w = 1;
          for (const u of before[v]) { const c = (1.5 * size[u]) / size[v]; g += near(angle[u] - angle[v]) * c; w += c; }
          if (after < far || prior < far) { g += 0.4 * (Math.max(0, far - prior) - Math.max(0, far - after)); w += 0.8; }
          want[v] = angle[v] + (0.8 * g) / w;
        });
        for (let pass = 0; pass < 6 && n > 1; pass++) for (let j = 0; j < n; j++) {
          const i = (pass + round) % 2 ? n - 1 - j : j, v = row[i], u = row[(i + 1) % n], push = least - (want[u] - want[v] + (i === n - 1 ? TURN : 0));
          if (push > 0) { want[v] -= push / 2; want[u] += push / 2; }
        }
        for (const v of row) angle[v] = want[v];
      }
    });
    return { next, dist, size, angle, part, parts };
  }

  register("middle-square", (fig) => {
    const small = narrow(fig), W = small ? 420 : 860, H = small ? 612 : 452, STEP = small ? 1.9 : 2.5, ROW = H - 24, F = small ? 11 : 11.5;
    // For each part: the angle in degrees, the middle of its circle, and the radius of the circle in steps.
    const SPOTS = small
      ? [[0, 108, 240, 19], [270, 356, 134, 9], [180, 332, 280, 19], [90, 262, 494, 8], [180, 46, 508, 8], [90, 180, 516, 19], [90, 322, 520, 8], [0, 384, 494, 8]]
      : [[90, 320, 134, 19], [180, 787, 76, 9], [90, 642, 312, 19], [90, 66, 322, 8], [90, 168, 346, 8], [180, 292, 334, 19], [90, 412, 322, 8], [0, 492, 346, 8]];
    const { next, dist, size, angle, part, parts } = rivers(SPOTS.map((q) => q[3]));
    const X = new Float64Array(MANY), Y = new Float64Array(MANY);
    for (let v = 0; v < MANY; v++) { const [a, x, y, hole] = SPOTS[part[v]], r = STEP * (hole + dist[v]), b = angle[v] + (a * Math.PI) / 180; X[v] = x + r * Math.cos(b); Y[v] = y + r * Math.sin(b); }
    const ui = frame(fig, { title: "Where all 10,000 numbers end up" });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);
    // The streams: the colour says how far it is to the circle, and the width how many numbers flow through.
    const TONES = 6, WIDE = 5, land = new Lines(board, range(TONES * WIDE, (i) => [ramp((Math.floor(i / WIDE) + 0.4) / TONES), [0.8, 1.2, 2, 3.2, 5][i % WIDE]]));
    const path = new Lines(board, [["var(--fg)", 2.6]], { fade: 0.5 });
    {
      const order = parts.flatMap((p) => p.all).sort((a, b) => size[a] - size[b]), ends = [], kind = [];
      for (const v of order) {
        const p = parts[part[v]], tone = Math.min(TONES - 1, Math.floor((dist[v] / 70) * TONES)), wide = Math.min(WIDE - 1, Math.floor((Math.log(size[v]) / Math.log(6291)) ** 1.5 * WIDE));
        if (dist[v] || p.circle.length > 1) { ends.push(X[v], Y[v], X[next[v]], Y[next[v]]); kind.push(tone * WIDE + (dist[v] ? wide : 3)); }
      }
      for (const [k, p] of parts.entries()) if (p.circle.length === 1) loop(k).forEach((q) => { ends.push(...q); kind.push(3); });
      land.set({ ends, kind });
    }
    // The circle of a number that comes after itself: a ring from the number to the number.
    function loop(k) {
      const [, x, y, hole] = SPOTS[k], v = parts[k].circle[0], a = Math.atan2(Y[v] - y, X[v] - x), r = hole * STEP, at = (i) => [x + r * Math.cos(a + (TURN * i) / 24), y + r * Math.sin(a + (TURN * i) / 24)];
      return range(24, (i) => [...at(i), ...at(i + 1)]);
    }
    let start = 1234, player = null, walk = [], hot = -1, now = null;

    function film1() {
      walk = [start];
      while (dist[walk[walk.length - 1]]) walk.push(next[walk[walk.length - 1]]);
      const first = walk.length - 1, k = part[start], n = parts[k].circle.length;
      for (let i = 0; i < Math.max(n, 2); i++) walk.push(next[walk[walk.length - 1]]);
      const ends = [], from = [], to = [];
      for (let i = 1; i < walk.length; i++) {
        const a = walk[i - 1], b = walk[i], lines = a === b ? loop(k) : [[X[a], Y[a], X[b], Y[b]]];
        lines.forEach((q, j) => { ends.push(...q); from.push(i - 1 + j / lines.length); to.push(i - 1 + (j + 1) / lines.length); });
      }
      path.set({ ends, kind: from.map(() => 0), from, to });
      const fast = Math.min(1, 60 / first);      // a long way is faster
      return walk.map((x, i) => ({ i, first, hold: i === 0 ? 9 : i > first ? 5 : i < 6 ? 6 - i * 0.7 : fast }));
    }
    function draw(f, instant) {
      now = f;
      const L = [], at = walk[f.i], k = part[at], pace = instant ? 0 : Math.min(0.7, 0.12 * (f.hold || 1)), n = small ? 6 : 11, w = small ? 62 : 68, lo = Math.max(0, f.i - n + 1), X0 = (W - (Math.min(n, walk.length) - 1) * w) / 2;
      board.clock(f.i, pace);
      parts.forEach((p, j) => {
        const [, x, y, hole] = SPOTS[j], r = hole * STEP;
        p.circle.forEach((v) => {
          const inside = p.circle.length > 1 ? [x + (X[v] - x) * (1 - 20 / r), y + (Y[v] - y) * (1 - 20 / r)] : [x, y];
          L.push({ k: `c${v}`, t: "text", x: inside[0], y: inside[1], s: String(v), f: F, c: `is-num ${j === k && f.i >= f.first ? "is-cur" : ""}` });
        });
      });
      L.push({ k: "at", t: "dot", x: X[at], y: Y[at], r: 5, c: "is-cur is-f", g: 0.3, z: 0.4, time: pace || 0.01, ease: "lin" });
      for (let i = lo; i <= f.i; i++) L.push({ k: `w${i}`, t: "cell", x: X0 + (i - lo) * w, y: ROW, w: w - 6, h: 32, r: 8, s: String(walk[i]), f: small ? 15 : 16, c: `is-mono ${i === f.i ? "is-cur is-f" : i >= f.first ? "is-ok" : ""}`, start: [X0 + (i - lo) * w + 20, ROW], time: Math.max(0.09, pace), ease: "out", g: i === f.i ? 0.1 : 0, z: 0.3 });
      if (hot >= 0) L.push({ k: "hr", t: "dot", x: X[hot], y: Y[hot], r: 4.5, c: "is-ring", g: 0, time: 0.01 }, { k: "hc", t: "cell", x: Math.max(26, Math.min(W - 26, X[hot])), y: Y[hot] + (Y[hot] < 34 ? 24 : -22), w: 48, h: 23, r: 7, s: String(hot), f: 13.5, c: "is-mono", g: 0, z: 1, time: 0.01 });
      board.draw(L, instant);
      show([["steps before the circle", f.first], ["numbers in the circle", parts[k].circle.length], ["numbers that end there", comma(parts[k].all.length)]]);
      ui.setCaption(say(f, k));
    }
    function say(f, k) {
      const c = parts[k].circle, long = c.length > 1, ring = [...c, c[0]].join(" → "), all = parts[k].all.length, many = all === 1 ? "No other number leads there." : `${comma(all)} of the 10,000 numbers end up ${long ? "in this circle" : `at ${c[0]}`}.`;
      if (f.i < f.first) return `A line leads from every number to the one that comes after it. We start at ${start} and follow the light.`;
      if (!f.first) return long ? `${start} is itself a part of the circle ${ring}. ${many}` : `The number after ${start} is again ${start}. ${many}`;
      return `After **${plural(f.first, "step")}**, the light arrives at ${long ? `the circle ${ring}` : `${c[0]} and stays there`}. ${many} You can click on any place in the picture.`;
    }
    player = film(fig, film1(), 120, draw, (f) => say(f, part[walk[f.i]]));
    const T = tools(ui), field = T.text("Number", { value: "1234", max: 4, width: 4.5, clean: (v) => v.replace(/\D/g, "") }, (v) => { if (v !== "") go(+v, true); });
    function go(x, typed = false) { start = x; if (!typed) field.set(String(x)); replay(player, film1()); }
    T.button("1234", () => go(1234));
    T.button("6239", () => go(6239));
    T.button("Random", () => go(Math.floor(Math.random() * MANY)));
    // A click takes the closest number.
    const nearest = (x, y, reach) => { let best = -1, least = reach * reach; for (let v = 0; v < MANY; v++) { const d = (X[v] - x) ** 2 + (Y[v] - y) ** 2; if (d < least) { least = d; best = v; } } return best; };
    board.svg.addEventListener("click", (e) => { const v = nearest(...board.at(e), 14); if (v >= 0) go(v); });
    const point = (v) => { if (v === hot) return; hot = v; board.svg.classList.toggle("bd-click", v >= 0); if (!player.playing) draw(now, true); };
    board.svg.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") point(nearest(...board.at(e), 9)); });
    board.svg.addEventListener("pointerleave", () => point(-1));
    player.playWhenVisible();
  });

  /* Two walkers on a path that leads into a circle, like the letter ρ. A longer path goes up and down in columns on the left. The nodes of the path are 0 … tail - 1. */
  register("walkers", (fig) => {
    const small = narrow(fig), W = small ? 420 : 640, H = 378, GAP = small ? 40 : 48, SIDE = small ? 47 : 62, FLOOR = H - 22, WIDE = small ? 52 : 77, MOST = small ? 86 : 118;
    const ui = frame(fig, { title: "The length of a circle", split: true });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
int cycle_length(const std::vector<int>& next, int start) {
    int slow = next[start];  §slow1
    int fast = next[next[start]];  §fast1
    while (slow != fast) {  §both
        slow = next[slow];  §slow
        fast = next[next[fast]];  §fast
    }
    int length = 1;  §one
    for (int node = next[slow]; node != slow; node = next[node]) {  §one,go
        length++;  §go
    }
    return length;  §end
}`,
      python: `
def cycle_length(next, start):
    slow = next[start]  §slow1
    fast = next[next[start]]  §fast1
    while slow != fast:  §both
        slow = next[slow]  §slow
        fast = next[next[fast]]  §fast
    length = 1  §one
    node = next[slow]  §one
    while node != slow:  §go
        length += 1  §go
        node = next[node]  §go
    return length  §end`,
    });
    let tail = 4, ring = 12, player = null, timer = 0, S = null;

    // The places of all nodes for this path and this circle.
    function shape() {
      const n = tail + ring, big = ring === 1 ? 0 : Math.max(38, Math.min(MOST, (ring * SIDE) / TURN)), side = ring === 1 ? GAP : 2 * big * Math.sin(Math.PI / ring), r = Math.min(small ? 13 : 16.5, side * 0.38), cy = 44 + MOST, cx = 0, at = [], column = [];
      const aside = 0.76 * GAP;
      let col = 0, y = cy + (small ? 30 : 32) - GAP, down = 1;
      for (let j = tail - 1; j >= 0; j--) {        // from the circle back to the start
        y += down * GAP;
        if (y > FLOOR - 18 || y < 36) { y -= down * GAP; col++; down = -down; }
        at[j] = [cx - big - aside - col * WIDE, y];
        column[j] = col;
      }
      for (let j = 0; j < ring; j++) { const a = Math.PI + (TURN * j) / ring; at[tail + j] = [cx + big * Math.cos(a), cy + big * Math.sin(a)]; }
      const left = Math.min(...at.map((q) => q[0])) - (small ? 40 : 46), right = big + r + (ring === 1 ? 60 : 44), move = W / 2 - (left + right) / 2;
      for (const q of at) q[0] += move;
      return { n, r, big, at, cx: cx + move, cy, alone: (v) => !small || column[v] === col, next: (v) => (v === n - 1 ? tail : v + 1), inside: (v) => v >= tail };
    }
    const behind = (f, s) => (s - f + ring) % ring;      // the number of steps from fast to slow in the circle
    function steps1() {
      S = shape();
      const F = [{ p: "start", slow: 0, fast: 0, k: 0, hold: 5 }];
      let slow = 0, fast = 0, k = 0;
      do {
        k++;
        const first = k === 1, pace = k < 5 ? 2.2 : k < 9 ? 1.5 : 1;
        slow = S.next(slow); F.push({ p: "slow", slow, fast, k, first, hold: pace });
        fast = S.next(fast); F.push({ p: "half", slow, fast, k, first, hold: 0.7 * pace });
        fast = S.next(fast); F.push({ p: "fast", slow, fast, k, first, hold: slow === fast ? 1.5 : pace * 1.1 });
      } while (slow !== fast);
      F.push({ p: "met", slow, fast, k, hold: 6 });
      for (let i = 1, node = S.next(slow); i <= ring; i++, node = S.next(node)) F.push({ p: "go", slow, fast, node, k, length: i, hold: i === 1 ? 3 : 1.3 });
      F.push({ p: "end", slow, fast, node: slow, k, length: ring });
      return F;
    }
    const angle = (v) => Math.PI + (TURN * (v - tail)) / ring;
    function draw(f, instant) {
      const L = [], { n, r, big, at, cx, cy, next, inside, alone } = S, both = f.p !== "start" && inside(f.slow) && inside(f.fast), counting = f.length != null, met = f.p === "met" || counting, wait = Math.max(0.12, Math.min(0.4, 0.17 * (f.hold || 1)));
      for (let v = 0; v < n; v++) {
        const w = next(v), [x, y] = at[v], [x2, y2] = at[w], on = counting && inside(v) && behind(f.slow, v) < f.length;
        if (v === w) { L.push({ k: `e${v}`, t: "path", d: `M${x + 6} ${y - r - 3}A17 17 0 1 1 ${x + r + 5} ${y + 2}`, head: 9, c: on ? "is-ok is-bold is-flow" : "" }); continue; }
        if (inside(v) && ring < 4) {               // a part of the circle itself
          const a = angle(v) + (r + 2) / big, b = angle(v) + TURN / ring - (r + 5) / big;
          L.push({ k: `e${v}`, t: "path", d: `M${cx + big * Math.cos(a)} ${cy + big * Math.sin(a)}A${big} ${big} 0 ${b - a > Math.PI ? 1 : 0} 1 ${cx + big * Math.cos(b)} ${cy + big * Math.sin(b)}`, head: 9, c: on ? "is-ok is-bold is-flow" : "" });
          continue;
        }
        const d = Math.hypot(x2 - x, y2 - y), far = inside(v) ? big / Math.cos(Math.PI / ring) : 0, m = angle(v) + Math.PI / ring, q = inside(v) ? [cx + far * Math.cos(m), cy + far * Math.sin(m)] : [(x + x2) / 2, (y + y2) / 2];
        const cut = (px, py, o) => { const l = Math.hypot(q[0] - px, q[1] - py) || d; return [px + ((q[0] - px) / l) * o, py + ((q[1] - py) / l) * o]; }, s = cut(x, y, r + 1), e = cut(x2, y2, r + 4), tip = Math.min(9, 0.6 * Math.hypot(e[0] - s[0], e[1] - s[1]));
        L.push({ k: `e${v}`, t: "line", x: s[0], y: s[1], x2: e[0], y2: e[1], q, head: tip, c: on ? "is-ok is-bold is-flow" : "", time: 0.4, ease: "io" });
      }
      at.forEach(([x, y], v) => L.push({ k: `n${v}`, t: "dot", x, y, r, s: String(v), f: r < 12 ? 10.5 : 14, c: counting && inside(v) && behind(f.slow, v) <= f.length ? "is-ok" : "", g: 0, z: 0.3, time: 0.4, ease: "io" }));
      // The arc inside of the circle goes from fast to slow. When the last walker counts, it goes from slow to node.
      const gap = both ? behind(f.fast, f.slow) : 0, far = big - r - 11, span = counting ? f.length : gap;
      if ((both || counting) && span && far > 16) {
        const a = angle(counting ? f.slow : f.fast), pts = range(41, (i) => { const b = a + ((TURN * span) / ring) * (i / 40) * (counting && span === ring ? 0.985 : 1); return [cx + far * Math.cos(b), cy + far * Math.sin(b)]; });
        L.push(...curve("arc", pts, counting ? "is-ok is-bold" : "is-c0 is-bold", { time: wait, ease: "io", g: 0.08 }));
      }
      if (big && (both || counting)) {
        const room = far > 40;
        L.push({ k: "num", t: "text", x: cx, y: cy - (room ? 6 : 0), s: String(counting ? f.length : gap), f: room ? 42 : 22, c: `is-num ${met ? "is-ok" : "is-c0"}` });
        if (room) L.push({ k: "word", t: "text", x: cx, y: cy + 25, s: counting ? "length" : `step${gap === 1 ? "" : "s"} behind`, f: 13, c: counting ? "is-code" : "" });
      }
      // The walkers. Their names are outside of the circle, or on the left side of the path.
      const label = (v, up) => { const [x, y] = at[v]; if (!inside(v) || !big) return [x - r - 9, y + up, "end"]; const a = angle(v), c = Math.cos(a), s = Math.sin(a), d = big + r + 9; return [cx + d * c, cy + (d + 5 + Math.abs(up)) * s + up, c > 0.35 ? "start" : c < -0.35 ? "end" : "middle"]; };
      // If both are on the same node, there's a ring of the first one around the second one.
      const same = !counting && f.slow === f.fast, walker = (k, v, c, text, up = 0, more = 1.5) => {
        const [x, y] = at[v], [a, b, anchor] = label(v, up);
        L.push({ k, t: "dot", x, y, r: r + more, s: String(v), f: r < 12 ? 10.5 : 14, c: `${c} is-f`, g: 0.3, z: 0.7, time: wait, ease: "io" });
        if (text && (inside(v) || alone(v))) L.push({ k: `${k}-n`, t: "text", x: a, y: b, a: anchor, s: text, f: small ? 12 : 13.5, c: `is-code ${c}`, time: wait, ease: "io" });
      };
      if (!(counting && f.node === f.slow)) walker("slow", f.slow, met ? "is-ok" : "is-cur", f.p === "met" ? "" : "slow", same ? -8 : 0, same ? 5 : 1.5);
      if (counting) walker("node", f.node, "is-ok", f.node === f.slow ? "node == slow" : "node"); else walker("fast", f.fast, met ? "is-ok" : "is-c0", f.p === "met" ? "slow == fast" : "fast", same && !met ? 8 : 0);
      board.draw(L, instant);
      show([["rounds", f.k], ["steps of slow", f.k], ["steps of fast", f.p === "slow" ? 2 * f.k - 2 : f.p === "half" ? 2 * f.k - 1 : 2 * f.k], ["length", counting ? f.length : "–", f.p === "end" ? "is-ok" : ""]]);
      program.set(...(f.p === "slow" ? [f.first ? "slow1" : "slow"] : f.p === "half" || f.p === "fast" ? [f.first ? "fast1" : "fast"] : f.p === "met" ? ["both"] : f.p === "go" ? [f.length === 1 ? "one" : "go"] : f.p === "end" ? ["end"] : []));
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.p === "start") return `Both walkers start at node 0. In every round, \`slow\` takes one step and \`fast\` takes two.`;
      if (f.p === "met") return `After **${plural(f.k, "round")}**, both walkers stand on the same node.`;
      if (f.p === "go") return "To find the length of the circle, we go round it once more and count the steps.";
      if (f.p === "end") return `The circle has the length **${ring}**. The program only had to remember the four variables \`slow\`, \`fast\`, \`node\` and \`length\`.`;
      return S.inside(f.slow) && S.inside(f.fast) ? "Both walkers are in the circle now. Since `fast` comes only **one step closer** to `slow` in every round, it can't jump over it." : "`fast` is the first one to arrive at the circle, and goes round it until `slow` has arrived as well.";
    }
    player = film(fig, steps1(), 200, draw, say);
    const T = tools(ui), change = () => { clearTimeout(timer); swap(player, steps1(), reduced.matches ? 1e9 : 0); if (!reduced.matches) timer = setTimeout(() => player.play(), 900); };
    T.slider("Path before the circle", { min: 0, max: 20, value: 4 }, (v) => { tail = v; change(); });
    T.slider("Circle", { min: 1, max: 24, value: 12 }, (v) => { ring = v; change(); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------ the nodes in a row */
  const SIX = [[0, 1], [1, 2], [2, 5], [3, 0], [3, 4], [4, 1], [4, 2]];
  const GOOD = [[3, 0, 4, 1, 2, 5], [3, 4, 0, 1, 2, 5]];      // the only two orders in which no edge points backwards
  const sixAt = (x, y, w, h) => range(6, (v) => [x + (w / 2) * (v % 3), y + h * Math.floor(v / 3)]);
  const places = (order) => { const p = []; order.forEach((v, i) => { p[v] = i; }); return p; };
  /* The edges as arcs, for nodes that stand in a row with this distance. Neighbours have a straight line. All bends are
     negative, so an arc that points backwards hangs below the row by itself. With u = 0 all lines are straight. */
  const arcs = (edges, at, gap, u = 1, more = 14) => edges.map(([a, b]) => { const d = (at[b][0] - at[a][0]) / gap, far = Math.abs(d); return [a, b, null, -u * (d < 0 ? 1 : Math.max(0, Math.min(1, (far - 1) / 0.6))) * (14 + more * far)]; });

  // A drawing whose nodes move into a row. There the reader can change the order, and all 720 orders are points below it.
  register("topo", (fig, { mode }) => {
    const small = narrow(fig), plain = FI && mode !== "line", W = small ? 420 : 640, R = small ? 19 : 22, GAP = small ? 66 : 96, X0 = (W - 5 * GAP) / 2, MID = small ? 118 : 128, H = 2 * MID;
    const CELL = small ? 10 : 7.6, PER = small ? 3 : 6, SPACE = small ? 14 : 12, FX = (W - PER * 12 * CELL - (PER - 1) * SPACE) / 2, TALL = 10 * CELL + 30;
    const DRAWN = sixAt(small ? 78 : 140, MID - 60, small ? 264 : 360, 120);
    const ui = frame(fig, { title: plain ? "Suunnattu syklitön verkko" : t("Looking for a topological order", "Mihin järjestykseen solmut voi asettaa?") });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);
    const backward = (order) => { const p = places(order); return SIX.filter(([a, b]) => p[a] > p[b]); };
    // The orders have the numbers 0 to 719, sorted like the words in a dictionary.
    const rank = (order) => { const left = range(6); let r = 0; order.forEach((v, i) => { const j = left.indexOf(v); r = r * (6 - i) + j; left.splice(j, 1); }); return r; };
    const unrank = (r) => { const d = [], left = range(6); for (let i = 1; i <= 6; i++) { d.unshift(r % i); r = Math.floor(r / i); } return d.map((j) => left.splice(j, 1)[0]); };
    const spot = (r) => { const b = Math.floor(r / 120), q = r % 120; return [FX + (b % PER) * (12 * CELL + SPACE) + ((q % 12) + 0.5) * CELL, H + Math.floor(b / PER) * TALL + 6 + (Math.floor(q / 12) + 0.5) * CELL]; };
    const field = plain ? null : new Points(board, [0, H, W, (6 / PER) * TALL], { palette: [...range(7, (i) => `color-mix(in srgb, var(--vz-bad) ${22 + 13 * i}%, var(--fig))`), "var(--vz-ok)"], size: small ? 7.2 : 5.6, under: true });
    let order = range(6), row = false, all = false, held = -1, hand = null, grip = [0, 0], pos = DRAWN.map((p) => [...p]), mix = 0, busy = false, stop = () => {}, player = null;

    const goal = () => { const p = places(order); return DRAWN.map((q, v) => (row ? [X0 + GAP * p[v], MID] : [...q])); };
    function draw() {
      const L = [], p = places(order), bad = (a, b) => row && p[a] > p[b];
      const G = graph({ at: pos, edges: arcs(SIX, pos, GAP, mix), r: R, f: small ? 16 : 18, directed: true, curved: true, name });
      L.push(...G.edges((e, a, b) => (bad(a, b) ? { c: "is-bad is-bold is-flow", g: 0.12 } : "")), ...G.drift((e, a, b) => (bad(a, b) ? false : "")));
      L.push(...G.nodes((v) => ({ c: `${row ? "is-grab" : ""} ${v === held ? "is-cur is-f" : ""}`, g: v === held ? 0.25 : 0, z: v === held ? 0.9 : 0.4, say: t(`node ${name(v)}, at place ${p[v] + 1} of 6`, `solmu ${name(v)}, paikka ${p[v] + 1}/6`) })));
      if (all) {
        range(6, (v) => { const [x, y] = spot(120 * v); L.push({ k: `f${v}`, t: "dot", x: x + 5.5 * CELL, y: y + 9.5 * CELL + 15, r: 8.5, s: name(v), f: 11, g: 0, z: 0.2 }); });
        const [x, y] = spot(rank(order));
        L.push({ k: "here", t: "dot", x, y, r: small ? 7.5 : 6.4, c: "is-ring is-cur is-grab", g: 0.2, z: 1, say: order.map(name).join(", ") });
      }
      board.draw(L, true);
    }
    function tell() {
      const back = backward(order), n = back.length;
      if (plain && !row) show([["solmuja", 6], ["kaaria", SIX.length]]); else show([[t("edges that point backwards", "taaksepäin osoittavia kaaria"), row ? n : "–", !row ? "" : n ? "is-bad" : "is-ok"], ...(plain ? [] : [[t("topological orders", "topologisia järjestyksiä"), t("2 of 720", "2/720")]])]);
      ui.setCaption(say(row, order));
    }
    function say(row, order) {
      const back = backward(order), n = back.length, edges = back.map(([a, b]) => `${name(a)} → ${name(b)}`);
      if (!row) return plain ? "Kaaret eivät muodosta sykliä, joten verkolla on ainakin yksi topologinen järjestys." : t("The edge from 3 to 0 means that step 3 must come before step 0. We're looking for an order of the six steps in which every edge points forwards.", "Kaari solmusta 4 solmuun 1 tarkoittaa, että solmun 4 täytyy olla järjestyksessä ennen solmua 1.");
      if (all) return t("Every point is one of the 720 orders, with a block for each of the six first nodes. The more edges point backwards, the redder the point. Only **two orders** have no such edge.", "Jokainen piste on yksi 720 järjestyksestä, ja sen alla on järjestyksen ensimmäinen solmu. Piste on sitä punaisempi, mitä useampi kaari osoittaa taaksepäin. Vain **kahdessa järjestyksessä** tällaisia kaaria ei ole.");
      if (n) return n === 1 ? t(`The edge ${edges[0]} points backwards, which means that this isn't a topological order.`, `Tässä järjestyksessä kaari ${edges[0]} osoittaa taaksepäin, joten järjestys ei ole topologinen.`) : t(`In this order, **${n} edges** point backwards: ${list(edges)}.`, `Tässä järjestyksessä **${n} kaarta** osoittaa taaksepäin: ${list(edges)}.`);
      return order[1] === GOOD[1][1]
        ? t("This is the other topological order. Since there's no edge between the nodes 0 and 4, they can change places.", "Tämä on toinen topologinen järjestys. Solmut 1 ja 5 voivat vaihtaa paikkaa, koska niiden välillä ei ole kaarta.")
        : t("This is a **topological order**: every edge points from the left to the right. You can drag the nodes to other places.", "Tämä on **topologinen järjestys**: kaikki kaaret kulkevat vasemmalta oikealle. Solmuja voi siirtää muihin paikkoihin.");
    }
    // All nodes go to their places, and the lines follow them. A node that the reader holds stays in the hand.
    function fly(seconds, instant) {
      const from = pos.map((p) => [...p]), was = mix, to = goal();
      stop();
      busy = true;
      const at = (u) => { pos = to.map((q, v) => (v === held ? [...hand] : q.map((z, i) => from[v][i] + (z - from[v][i]) * u))); mix = was + (+row - was) * u; draw(); };
      if (instant) { at(1); busy = false; } else stop = during(seconds, at, () => { busy = false; });
      tell();
    }
    function touch() { if (player) { player.touched = true; player.pause(); } }
    // An order of the reader is shown at the last step, and the film itself stays as it is.
    let own = null, pace = 1.1;
    function choose(next, seconds = 0.6) {
      if (!player) { order = next; fly(seconds); return; }
      own = next;
      pace = seconds;
      swap(player, steps);
      own = null;
    }

    board.drag((key, x, y, phase) => {
      if (key === "here") { if (phase === "move") near(x, y); return; }
      if (phase === "start") { touch(); held = +key.slice(1); hand = [...pos[held]]; grip = [hand[0] - x, hand[1] - y]; }
      if (phase === "end") { held = -1; choose(order, 0.25); return; }
      const X = (z) => Math.max(X0 - 26, Math.min(X0 + 5 * GAP + 26, z)), Y = (z) => Math.max(MID - 34, Math.min(MID + 34, z));
      hand = [X(x + grip[0]), Y(y + grip[1])];
      pos[held] = [...hand];
      const i = Math.max(0, Math.min(5, Math.round((hand[0] - X0) / GAP)));
      if (order[i] !== held) { const rest = order.filter((v) => v !== held); rest.splice(i, 0, held); order = rest; fly(0.24); } else if (!busy) draw();
    });
    // The order whose point is closest to this place.
    function near(x, y, reach = 1e9) {
      let best = -1, least = reach;
      for (let r = 0; r < 720; r++) { const [a, b] = spot(r), d = Math.hypot(a - x, b - y); if (d < least) { least = d; best = r; } }
      if (best >= 0 && best !== rank(order)) choose(unrank(best), 0.35);
    }
    const press = (e) => { const [x, y] = board.at(e); if (all && held < 0 && y > H - 4) near(x, y, 14); };
    board.svg.addEventListener("pointerdown", press);
    board.svg.addEventListener("pointermove", (e) => { if (e.buttons === 1 && e.pointerType === "mouse") press(e); });

    const T = tools(ui);
    if (plain) {
      const names = ["Aseta solmut riviin", "Takaisin kuvaan"], b = T.button(names[0], () => { row = !row; order = range(6); b.textContent = names[+row]; fly(0.9); });
      fly(0, true);
      return;
    }
    const steps = [{ row: false, order: range(6), hold: 1.4 }, ...(FI ? [] : [{ row: true, order: range(6), hold: 1.7 }]), { row: true, order: GOOD[0] }];
    player = film(fig, steps, 2200, (f, instant) => { row = f.row; order = own || f.order; held = -1; fly(own ? pace : 1.1, instant); }, (f) => say(f.row, f.order));
    T.button(t("Next topological order", "Seuraava topologinen järjestys"), () => choose(row && !backward(order).length ? GOOD[+(order[1] === GOOD[0][1])] : GOOD[0], 0.7));
    T.button(t("All 720 orders", "Kaikki 720 järjestystä"), (b) => {
      all = !all;
      b.setAttribute("aria-pressed", String(all));
      board.size(W, all ? H + (6 / PER) * TALL : H);
      if (!all) { field.clear(); tell(); draw(); return; }
      const at = range(720, spot), n = range(720, (r) => backward(unrank(r)).length);
      field.set({ x: at.map(([x]) => x / W), y: at.map(([, y]) => (y - H) / ((6 / PER) * TALL)), c: n.map((k) => (k ? k - 1 : 7)), size: n.map((k) => (k ? 1 : 1.5)), delay: range(720, (r) => r / 1100) }, { time: 0.7 });
      if (row) { touch(); tell(); draw(); } else choose(GOOD[0]);
    });
    player.playWhenVisible();
  });

  // A small number at the left top side of a node: how many others the node is waiting for, or its state.
  const badge = (k, [x, y], r, s, more) => ({ k, t: "cell", x: x - 0.82 * r, y: y - 0.86 * r, w: 21, h: 19, r: 9.5, s: String(s), f: 13, g: 0, z: 0.8, ...more });
  // The edges as arcs above the cells of a list, from the middle of one cell to the middle of another one.
  const above = (edges, x, y, gap, more) => edges.map(([a, b], i) => { const d = Math.abs(x[b] - x[a]) / gap, s = x[b] > x[a] ? 1 : -1; return { k: `z${a}-${b}`, t: "line", x: x[a] + 5 * s, y, x2: x[b] - 6 * s, y2: y - 1, q: [(x[a] + x[b]) / 2, y - 12 - 25 * d], head: 9, start: [x[a] + 5 * s, y], time: 0.5, ease: "io", ...more(i, a, b) }; });

  // The list `order` is the result and the queue at the same time. Each edge that is used makes a number smaller by 1.
  function kahn(fig) {
    const small = narrow(fig), W = small ? 420 : 640, H = small ? 366 : 374, R = small ? 20 : 23, BOX = small ? 40 : 46, X0 = (W - 6 * BOX) / 2 + (small ? 30 : 34), ROW = H - 86;
    const VIEW = [["dag", "Six steps"], ["cycle", "With a cycle"], ["many", "60 steps"]], AT = sixAt(small ? 70 : 130, 50, small ? 280 : 380, small ? 112 : 116);
    const ui = frame(fig, { title: "Steps that wait for others", split: true, tabs: VIEW, tab: "dag", onTab: (v) => { view = v; open(); } });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
std::vector<int> topological_order(const Graph& graph) {
    int n = graph.size();
    std::vector<int> waiting(n);
    for (int node = 0; node < n; node++) {
        for (int next : graph.neighbours(node)) {  §count
            waiting[next]++;  §count
        }
    }
    std::vector<int> order;
    for (int node = 0; node < n; node++) {
        if (waiting[node] == 0) {  §first
            order.push_back(node);  §first
        }
    }
    for (int i = 0; i < order.size(); i++) {  §loop
        for (int next : graph.neighbours(order[i])) {  §edge
            waiting[next]--;  §edge
            if (waiting[next] == 0) {  §edge
                order.push_back(next);  §push
            }
        }
    }
    return order;  §end
}`,
      python: `
def topological_order(graph):
    n = graph.size()
    waiting = [0] * n
    for node in range(n):
        for next in graph.neighbours(node):  §count
            waiting[next] += 1  §count
    order = []
    for node in range(n):
        if waiting[node] == 0:  §first
            order.append(node)  §first
    for node in order:  §loop
        for next in graph.neighbours(node):  §edge
            waiting[next] -= 1  §edge
            if waiting[next] == 0:  §edge
                order.append(next)  §push
    return order  §end`,
    });
    let view = "dag", player = null, G = null;
    const place = (i) => X0 + BOX * (i + 0.5);

    // The real algorithm, with a picture after each step.
    function steps1() {
      const edges = view === "cycle" ? [...SIX, [2, 4]] : SIX, waiting = Array(6).fill(0), order = [], used = new Set(), F = [];
      G = graph({ at: AT, edges, r: R, f: small ? 17 : 19, directed: true });
      const snap = (more) => F.push({ waiting: [...waiting], order: [...order], used: new Set(used), i: -1, now: [], fresh: [], ...more });
      snap({ p: "start", hold: 1.6 });
      for (let node = 0; node < 6; node++) {
        for (const next of G.next[node]) waiting[next]++;
        if (G.next[node].length) snap({ p: "count", now: G.next[node].map((next) => [node, next]), hold: node ? 0.75 : 1.1 });
      }
      for (let node = 0; node < 6; node++) if (waiting[node] === 0) order.push(node);
      snap({ p: "first", fresh: [...order], hold: 2.1 });
      for (let i = 0; i < order.length; i++) {
        const node = order[i], free = [], still = [];
        for (const next of G.next[node]) (waiting[next] === 1 ? free : still).push(next);
        snap({ p: "take", i, free, still, hold: 1.2 });
        for (const next of G.next[node]) {
          waiting[next]--;
          used.add(G.find(node, next));
          if (waiting[next] === 0) order.push(next);
          snap({ p: "edge", i, free, still, now: [[node, next]], fresh: waiting[next] === 0 ? [next] : [], hold: waiting[next] === 0 ? 1.7 : 1.3 });
        }
      }
      snap({ p: "end", i: order.length, hold: 1 });
      return F;
    }
    function draw(f, instant) {
      const L = [], node = f.i >= 0 && f.p !== "end" ? f.order[f.i] : -1, stuck = f.p === "end" && f.order.length < 6, all = f.p === "end" && !stuck, inList = (v) => f.order.includes(v), late = instant ? 0 : f.p === "edge" ? 0.5 : 0, onCycle = (v) => stuck && !inList(v) && v !== 5;
      L.push(...G.edges((e, a, b) => (onCycle(a) && onCycle(b) ? { c: "is-bad is-bold is-flow", g: 0.12 } : { o: f.used.has(e) ? 0.22 : 1 })), ...G.drift((e, a, b) => (f.used.has(e) || (onCycle(a) && onCycle(b)) ? false : { o: 0.8 })));
      L.push(...G.way(`w${f.i}-`, f.now, { time: 0.5, c: `is-cur is-bold ${f.p === "count" ? "" : "is-flow"}` }));
      L.push(...G.nodes((v) => ({ c: v === node ? "is-cur is-f" : inList(v) ? "is-done" : stuck ? "is-bad" : "", g: v === node ? 0.28 : onCycle(v) ? 0.16 : 0, delay: f.fresh.includes(v) ? late : 0 })));
      if (f.p !== "start") AT.forEach((q, v) => {
        const n = f.waiting[v], hit = f.now.some((e) => e[1] === v);
        if (inList(v) && !f.fresh.includes(v)) return;
        L.push(badge(`b${v}`, q, R, n, { c: n === 0 ? "is-ok is-f" : stuck ? "is-bad is-f" : hit ? "is-cur" : "is-c3", delay: hit && !instant ? 0.42 : 0 }));
      });
      if (f.p === "count") L.push({ k: "bn", t: "text", x: AT[0][0] - 0.82 * R, y: 11, s: "waiting", f: 12.5, c: "is-code" });
      // The list, its places, and the arrow that runs through it.
      L.push({ k: "ln", t: "text", x: X0 - 12, y: ROW, s: "order", a: "end", f: small ? 13 : 14, c: "is-code" });
      range(6, (i) => L.push({ k: `s${i}`, t: "cell", x: place(i), y: ROW, w: BOX - 5, h: BOX - 5, r: 8, c: "is-slot", sub: i, g: 0, z: 0 }));
      if (all) L.push(...above(SIX, places(f.order).map(place), ROW - BOX / 2, BOX, (i) => ({ c: "is-ok is-bold is-flow", g: 0.1, delay: instant ? 0 : 0.12 * i })));
      f.order.forEach((v, i) => { const fresh = f.fresh.includes(v); L.push({ k: `o${v}`, t: "cell", x: place(i), y: ROW, w: BOX - 5, h: BOX - 5, r: 8, s: String(v), f: 16, c: i === f.i ? "is-cur is-f" : all ? "is-ok" : "is-done", o: i < f.i && !all && !stuck ? 0.55 : 1, g: i === f.i ? 0.2 : 0, z: 0.5, ...(fresh ? { start: [...AT[v], 2 * R, 2 * R], delay: late, time: 0.6, ease: "io", hop: 14 } : {}) }); });
      if (f.i >= 0 && !(inPython() && f.p === "end")) L.push(...pointer(inPython() ? "node" : "i", place(Math.min(f.i, 5) + (f.i > 5 ? 0.9 : 0)), ROW + BOX / 2 + 14, "is-cur"));
      board.draw(L, instant);
      program.set(...({ count: ["count"], first: ["first"], take: ["loop"], edge: f.fresh.length ? ["edge", "push"] : ["edge"], end: ["end"] }[f.p] || []));
      show([["nodes in the list", `${f.order.length} of 6`, stuck ? "is-bad" : all ? "is-ok" : ""], ["used edges", `${f.used.size} of ${G.edges().length}`]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const them = (xs) => `node${xs.length > 1 ? "s" : ""} ${list(xs)}`;
      if (f.p === "start") return "The edge from 3 to 0 means that step 3 must come before step 0. In other words, node 0 is waiting for node 3.";
      if (f.p === "count") return "We start by going through all of the edges and counting, for every node, **how many others it's waiting for**.";
      if (f.p === "first") return "Node 3 isn't waiting for any other node, which makes it the first one in the list.";
      if (f.p === "end") return f.order.length === 6 ? "All six nodes are in the list, and every edge points from the left to the right. We've found a topological order." : "The loop has reached the end of the list, which contains only **2 of the 6 nodes**. The nodes 1, 2 and 4 are waiting for each other in a cycle, and node 5 is waiting for node 2.";
      if (f.i) return "The loop goes through the rest of the list in the same way. As soon as a number reaches 0, its node goes to the end of the list.";
      const free = f.free.length > 1 ? `The ${them(f.free)} were only waiting for this one, and go to the end of the list.` : `Node ${f.free[0]} was only waiting for this one, and goes to the end of the list.`;
      return `The loop starts with node **3** and follows its edges. ${free}${f.still.length ? ` Node ${f.still[0]} still has to wait for another one.` : ""}`;
    }

    /* Sixty steps, and some workers who can do one step in each round. The film shows for each round who does what, which
       steps are finished, and which ones are in the list and have to wait for a worker. */
    let workers = 4, seed = 5, D = null;
    const COLOURS = ["is-c0", "is-c1", "is-c2", "is-c3", "is-c5", "is-c6", "is-c7", "is-cur"], SIZES = small ? [4, 6, 6, 7, 6, 7, 6, 7, 6, 5] : [4, 6, 7, 6, 7, 6, 7, 6, 6, 5], BAY = H - 16;
    function build() {
      const rand = rng(seed), at = [], layer = [], edges = [], rows = [];
      SIZES.forEach((n, k) => { rows.push(range(n, (j) => { at.push([26 + (k * (W - 52)) / 9 + (rand() - 0.5) * (small ? 4 : 14), 22 + ((j + 0.5) * (H - 74)) / n + (rand() - 0.5) * 10]); layer.push(k); return at.length - 1; })); });
      at.forEach(([, y], v) => {        // the steps before a step are in one of the two layers on its left, and at about the same height
        if (!layer[v]) return;
        const near = [...rows[layer[v] - 1], ...(layer[v] > 1 && rand() < 0.3 ? rows[layer[v] - 2] : [])].sort((a, b) => Math.abs(at[a][1] - y) - Math.abs(at[b][1] - y)).slice(0, 3);
        for (const a of shuffle(near, rand).slice(0, rand() < 0.45 ? 1 : 2)) edges.push([a, v]);
      });
      D = graph({ at, edges, r: small ? 8.5 : 10, f: 12, directed: true, name: String });
    }
    function rounds(k) {
      const n = D.at.length, waiting = Array(n).fill(0), done = new Set(), out = [];
      D.next.forEach((q) => q.forEach((v) => waiting[v]++));
      const order = range(n).filter((v) => !waiting[v]);
      for (let i = 0; done.size < n;) {
        const run = order.slice(i, i + k), before = [...waiting], ready = order.slice(i + k), old = new Set(done);
        i += run.length;
        for (const v of run) { done.add(v); for (const u of D.next[v]) if (--waiting[u] === 0) order.push(u); }
        out.push({ run, waiting: before, ready, done: old });
      }
      return out;
    }
    function steps2() {
      const all = rounds(workers), none = { run: [], ready: [], waiting: all[0].waiting, done: new Set() };
      return [{ ...none, round: 0, hold: 1.4 }, ...all.map((f, i) => ({ ...f, round: i + 1, hold: i < 2 ? 1.1 : 0.72 })), { run: [], ready: [], waiting: Array(D.at.length).fill(0), done: new Set(range(D.at.length)), round: all.length, end: true }];
    }
    function drawMany(f, instant) {
      const L = [], r = D.at.length && (small ? 8.5 : 10), last = f.round > 1 && !f.end ? player.frames[player.i - 1].run : [];
      L.push(...D.edges((e, a) => ({ c: f.done.has(a) ? "is-done is-hair" : "is-hair", o: f.done.has(a) ? 0.55 : 1, head: 7 })), ...D.way(`m${f.round}-`, last.flatMap((a) => D.next[a].map((b) => [a, b])), { c: "is-cur", head: 7, g: 0, time: 0.3 }));
      L.push(...D.nodes((v) => ({ c: f.done.has(v) ? "is-done is-f" : f.run.includes(v) ? "is-cur is-f" : f.ready.includes(v) || (!f.end && !f.waiting[v]) ? "is-ok" : "", s: f.done.has(v) || f.run.includes(v) ? "" : String(f.waiting[v]), g: f.run.includes(v) ? 0.2 : 0 })));
      range(workers, (w) => { const v = f.run[w], [x, y] = v == null ? [W / 2 + (w - (workers - 1) / 2) * 26, BAY] : D.at[v]; L.push({ k: `wk${w}`, t: "dot", x, y, r: v == null ? 7 : r + 4, c: `${COLOURS[w]} ${v == null ? "" : "is-ring"}`, g: v == null ? 0 : 0.3, z: 1, time: 0.32, ease: "io" }); });
      L.push({ k: "wn", t: "text", x: W / 2 - (workers / 2) * 26 - 8, y: BAY, s: "workers", a: "end", f: 13 });
      range(workers, (w) => { if (f.run[w] != null) L.push({ k: `ws${w}`, t: "dot", x: W / 2 + (w - (workers - 1) / 2) * 26, y: BAY, r: 7, c: "is-slot", g: 0, z: 0 }); });
      board.draw(L, instant);
      show([["rounds", f.round], ["finished steps", `${f.done.size} of 60`, f.end ? "is-ok" : ""], ["steps that wait for a worker", f.ready.length]]);
      ui.setCaption(sayMany(f));
    }
    function sayMany(f) {
      if (!f.end) return "The number in a node is again `waiting`. In every round, each of the workers takes the next step from the list and finishes it.";
      const least = rounds(60).length;
      return `With **${plural(workers, "worker")}**, all steps are finished after ${f.round} rounds. ${f.round > least ? `Even with 60 workers, it would take ${least} rounds,` : "More workers wouldn't make it any faster,"} since there's a path of ${least} steps in which every step waits for the one before it.`;
    }
    function open() {
      const many = view === "many";
      ui.side.style.display = many ? "none" : "";
      const languages = ui.head.querySelector(".code-switch");      // the Finnish pages have only Python
      if (languages) languages.style.display = many ? "none" : "";
      T.box.hidden = !many;
      if (many) build();
      replay(player, many ? steps2() : steps1());
    }
    player = film(fig, steps1(), 900, (f, instant) => (f.round == null ? draw : drawMany)(f, instant), (f) => (f.round == null ? say : sayMany)(f));
    const T = tools(ui);
    T.slider("Workers", { min: 1, max: 8, value: 4 }, (v) => { workers = v; if (view === "many") swap(player, steps2()); });
    T.button("Another graph", () => { seed++; open(); });
    T.box.hidden = true;
    inPython(() => { if (view !== "many") draw(player.frames[player.i], true); });
    player.playWhenVisible();
  }

  // A depth-first search with three states. A node goes into the list when everything behind it is already there.
  register("toposort", (fig, { mode }) => {
    if (mode === "kahn") { kahn(fig); return; }
    const small = narrow(fig), W = small ? 420 : 640, H = small ? 336 : 346, R = small ? 20 : 23, BOX = small ? 42 : 48, X0 = (W - 6 * BOX) / 2 + (small ? 30 : 34), ROW = H - 46;
    const AT = sixAt(small ? 48 : 76, 50, small ? 212 : 330, small ? 112 : 118), TX = small ? 356 : 550, TW = small ? 96 : 122, FLOOR = small ? 200 : 206, DEEP = small ? 28 : 29;
    const ui = frame(fig, { title: t("The order in which the nodes are finished", "Missä järjestyksessä solmut valmistuvat?"), split: true, tabs: [["dag", t("Without a cycle", "Ei sykliä")], ["cycle", t("With a cycle", "Verkossa sykli")]], tab: "dag", onTab: (v) => { view = v; replay(player, search()); } });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
// Returns false if there's a cycle.
bool visit(const Graph& graph, int node, std::vector<int>& state,
           std::vector<int>& order) {
    if (state[node] == 1) {  §one
        return false;  §one
    }
    if (state[node] == 2) {  §two
        return true;  §two
    }
    state[node] = 1;  §enter
    for (int next : graph.neighbours(node)) {  §loop
        if (!visit(graph, next, state, order)) {  §loop
            return false;
        }
    }
    state[node] = 2;  §finish
    order.push_back(node);  §finish
    return true;  §finish
}

std::vector<int> state(steps.size());  §start
std::vector<int> order;  §start
bool possible = true;  §start
for (int node = 0; node < steps.size(); node++) {  §call
    possible = possible && visit(steps, node, state, order);  §call
}
std::ranges::reverse(order);  §turn`,
      python: FI ? `
def visit(self, node):
    if self.state[node] == 1:  §one
        self.cycle = True  §one
        return  §one
    if self.state[node] == 2:  §two
        return  §two

    self.state[node] = 1  §enter
    for next_node in self.graph[node]:  §loop
        self.visit(next_node)  §loop

    self.state[node] = 2  §finish
    self.order.append(node)  §finish

def create(self):
    self.state = {}  §start
    for node in self.nodes:  §start
        self.state[node] = 0  §start

    self.order = []  §start
    self.cycle = False  §start

    for node in self.nodes:  §call
        if self.state[node] == 0:  §call
            self.visit(node)  §call

    if self.cycle:
        return None
    else:
        self.order.reverse()  §turn
        return self.order  §end` : `
# Returns False if there's a cycle.
def visit(graph, node, state, order):
    if state[node] == 1:  §one
        return False  §one
    if state[node] == 2:  §two
        return True  §two
    state[node] = 1  §enter
    for next in graph.neighbours(node):  §loop
        if not visit(graph, next, state, order):  §loop
            return False
    state[node] = 2  §finish
    order.append(node)  §finish
    return True  §finish

state = [0] * steps.size()  §start
order = []  §start
possible = True  §start
for node in range(steps.size()):  §call
    possible = possible and visit(steps, node, state, order)  §call
order.reverse()  §turn`,
    });
    let view = "dag", player = null, G = null;
    const place = (i) => X0 + BOX * (i + 0.5);

    // The real algorithm, with a picture after each step.
    function search() {
      const state = Array(6).fill(0), order = [], stack = [], F = [];
      let calls = 0, later = false;
      G = graph({ at: AT, edges: view === "cycle" ? [...SIX, [2, 4]] : SIX, r: R, f: small ? 17 : 19, directed: true, name });
      const snap = (p, more) => F.push({ p, state: [...state], order: [...order], stack: [...stack], calls, later, ...more });
      function visit(node) {
        calls++;
        stack.push(node);
        if (state[node] === 1) { snap("cycle", { hold: 3 }); return false; }
        if (state[node] === 2) { snap("old", { hold: stack.length > 1 ? 1.3 : 0.9 }); stack.pop(); return true; }
        state[node] = 1;
        snap("enter", { hold: calls < 3 ? 1.5 : 1 });
        for (const next of G.next[node]) if (!visit(next)) return false;
        state[node] = 2;
        order.push(node);
        stack.pop();
        snap("finish", { fresh: node, hold: order.length === 1 ? 1.9 : 1.2 });
        return true;
      }
      snap("start", { hold: 1.8 });
      let possible = true;
      for (let node = 0; node < 6; node++) if (!FI || !state[node]) { possible = possible && visit(node); later = true; }
      if (possible) { snap("full", { hold: 2.6 }); order.reverse(); snap("turned"); }
      return F;
    }
    function draw(f, instant) {
      const L = [], top = f.stack[f.stack.length - 1], loop = f.p === "cycle" ? f.stack.slice(f.stack.indexOf(top)) : [], path = f.stack.slice(1).map((b, i) => [f.stack[i], b]), red = (a, b) => loop.some((v, i) => v === a && loop[i + 1] === b);
      L.push(...G.edges((e, a) => ({ o: f.state[a] === 2 ? 0.4 : 1 })), ...G.drift((e, a) => (f.state[a] === 2 ? false : { o: 0.8 })));
      L.push(...G.way("w", path, (i, a, b) => ({ c: red(a, b) ? "is-bad is-bold is-flow" : f.p === "old" && i === path.length - 1 ? "is-done is-bold" : "is-cur is-bold", g: 0.15 })));
      L.push(...G.nodes((v) => { const s = f.state[v]; return { c: loop.includes(v) ? "is-bad is-f" : v === top && s === 1 ? "is-cur is-f" : s === 1 ? "is-cur" : s === 2 ? "is-done is-f" : "", g: loop.includes(v) ? 0.2 : s === 1 ? 0.22 : 0, delay: !instant && f.p === "enter" && f.stack.length > 1 && v === top ? 0.3 : 0 }; }));
      AT.forEach((q, v) => { const s = f.state[v]; L.push(badge(`b${v}`, q, R, s, { c: loop.includes(v) ? "is-bad" : s === 1 ? "is-cur" : s === 2 ? "is-done" : "", delay: !instant && f.p === "enter" && f.stack.length > 1 && v === top ? 0.3 : 0 })); });
      L.push({ k: "bn", t: "text", x: AT[0][0] - 0.82 * R, y: 11, s: t("state", "tila"), f: 12.5 });
      // The calls that haven't ended yet, one above the other.
      L.push({ k: "floor", t: "line", x: TX - TW / 2 - 4, y: FLOOR, x2: TX + TW / 2 + 4, y2: FLOOR, c: "is-axis" }, { k: "fn", t: "text", x: TX, y: FLOOR + 16, s: t("call stack", "kutsupino"), f: 13 });
      f.stack.forEach((v, i) => { const y = FLOOR - 3 - DEEP * (i + 0.5); L.push({ k: `t${i}`, t: "cell", x: TX, y, w: TW, h: DEEP - 4, r: 7, s: `visit(${name(v)})`, f: small ? 13 : 14, c: `is-mono ${loop.includes(v) && i >= f.stack.indexOf(top) ? "is-bad" : i < f.stack.length - 1 ? "is-cur" : f.p === "old" ? "is-done" : "is-cur is-f"}`, start: [TX, y - 26], time: 0.28, ease: "out", g: 0, z: 0.4 }); });
      // The list and its edges.
      L.push({ k: "ln", t: "text", x: X0 - 12, y: ROW, s: "order", a: "end", f: small ? 13 : 14, c: "is-code" });
      range(6, (i) => L.push({ k: `s${i}`, t: "cell", x: place(i), y: ROW, w: BOX - 5, h: BOX - 5, r: 8, c: "is-slot", sub: i, g: 0, z: 0 }));
      const done = f.p === "turned", turn = { time: done ? 0.9 : 0.5, ease: "io" };
      if (done || f.p === "full") L.push(...above(SIX, places(f.order).map(place), ROW - BOX / 2, BOX, (i) => ({ c: done ? "is-ok is-bold is-flow" : "is-c0 is-bold", g: 0.1, delay: instant || done ? 0 : 0.1 * i, ...(done ? turn : {}) })));
      f.order.forEach((v, i) => L.push({ k: `o${v}`, t: "cell", x: place(i), y: ROW, w: BOX - 5, h: BOX - 5, r: 8, s: name(v), f: 17, c: done ? "is-ok" : "is-done", g: 0, z: 0.5, ...(v === f.fresh ? { start: [...AT[v], 2 * R, 2 * R], time: 0.6, ease: "io", hop: 10 } : turn) }));
      board.draw(L, instant);
      program.set(...({ start: ["start"], enter: ["enter"], old: f.stack.length > 1 ? ["two"] : ["two", "call"], finish: ["finish"], cycle: ["one"], full: ["turn"], turned: ["turn", "end"] }[f.p]));
      const yes = f.p === "cycle" ? FI : !FI;
      show([[t("calls of `visit`", "kutsuja").replace(/`/g, ""), f.calls], [t("calls on the stack", "kutsuja pinossa"), f.stack.length], [t("possible", "self.cycle"), inPython() ? (yes ? "True" : "False") : String(yes), f.p === "cycle" ? "is-bad" : ""]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const all = f.stack.length, v = f.stack[all - 1];
      if (f.p === "start") return t("At first, every node has the state 0. We start with the call for node 0.", "Aluksi jokaisen solmun tila on 0. Ensimmäinen haku alkaa solmusta 1.");
      if (!FI && f.later && f.p !== "full" && f.p !== "turned") return "The remaining calls work in the same way. If a node already has the state **2**, everything behind it is in the list, and its call ends at once.";
      if (f.p === "enter") return t(f.order.length ? "The search goes on along the next edge." : "The search follows the edges as far as it can. A node with the state **1** isn't finished yet, and all of these nodes are on the call stack.", "Haku etenee kaaria pitkin niin pitkälle kuin mahdollista. Kun solmun tila on **1**, sen käsittely on kesken, ja solmu on kutsupinossa.");
      if (f.p === "finish") return t("Once everything behind a node is finished, the node itself gets the state **2** and goes to the end of the list.", "Kun kaikki solmusta lähtevät kaaret on käyty läpi, solmun tilaksi tulee **2** ja solmu lisätään listan loppuun.");
      if (f.p === "old") return `Solmun ${name(v)} tila on jo 2. Kaikki sen jälkeen tulevat solmut ovat listalla, joten kutsu päättyy heti.`;
      if (f.p === "cycle") { const a = name(f.stack[all - 2]), b = name(v); return t(`Node ${b} still has the state **1**, which means that its call hasn't ended yet. There must be a path from ${b} to ${a}, and the edge ${a} → ${b} closes a **cycle**.`, `Solmun ${b} tila on **1**, eli sen käsittely on vielä kesken. Solmusta ${b} on siis polku solmuun ${a}, ja kaari ${a} → ${b} sulkee **syklin**. Topologista järjestystä ei ole.`); }
      if (f.p === "full") return t("All nodes are in the list now. Every edge points backwards, since the node at its end was finished first. We therefore turn the list round.", "Kaikki solmut ovat nyt listalla. Jokainen kaari osoittaa taaksepäin, koska kaaren loppusolmu on valmistunut aiemmin. Siksi lista käännetään ympäri.");
      return t("Now every edge points from the left to the right, and the list is a **topological order**.", "Nyt jokainen kaari osoittaa vasemmalta oikealle, ja lista on **topologinen järjestys**.");
    }
    player = film(fig, search(), 900, draw, say);
    inPython(() => draw(player.frames[player.i], true));
    player.playWhenVisible();
  });

  /* ------------------------------------------------ paths in a graph without cycles */
  // All paths from a to b, in the order in which a depth-first search finds them.
  function allPaths(next, a, b) {
    const out = [], path = [a];
    (function go(v) { if (v === b) { out.push([...path]); return; } for (const u of next[v]) { path.push(u); go(u); path.pop(); } })(a);
    return out;
  }
  const arrows = (path) => path.map(name).join(" → ");

  // The nodes stand in a topological order, and each of them passes its number on to the next ones.
  function countPaths(fig) {
    const small = narrow(fig), W = small ? 420 : 640, R = small ? 18 : 22, GAP = small ? 62 : 94, X0 = small ? 86 : 104, MID = small ? 108 : 116, CELL = MID + (small ? 50 : 58), H = CELL + 32, ORDER = GOOD[0], PLACE = places(ORDER);
    const ui = frame(fig, { title: "The number of paths to every node", split: true, tabs: [["paths", "Number of paths"], ["longest", "Longest path"]], tab: "paths", onTab: (v) => { view = v; first = -1; mode.set(use = "show"); mode.el.children[2].hidden = view === "longest"; program.show(view); open(); } });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage), at = range(6, (v) => [X0 + GAP * PLACE[v], MID]);
    const program = new Program(ui, {
      cpp: { paths: `
long long count_paths(const Graph& graph, int start, int end) {
    std::vector<long long> paths(graph.size());
    paths[start] = 1;  §start
    for (int node : topological_order(graph)) {  §flow
        for (int next : graph.neighbours(node)) {  §flow
            paths[next] += paths[node];  §flow
        }
    }
    return paths[end];  §end
}`, longest: `
std::vector<int> longest(graph.size());  §start
for (int node : topological_order(graph)) {  §flow
    for (int next : graph.neighbours(node)) {  §flow
        longest[next] = std::max(longest[next], longest[node] + 1);  §flow
    }
}` },
      python: { paths: `
def count_paths(graph, start, end):
    paths = [0] * graph.size()
    paths[start] = 1  §start
    for node in topological_order(graph):  §flow
        for next in graph.neighbours(node):  §flow
            paths[next] += paths[node]  §flow
    return paths[end]  §end`, longest: `
longest = [0] * graph.size()  §start
for node in topological_order(graph):  §flow
    for next in graph.neighbours(node):  §flow
        longest[next] = max(longest[next], longest[node] + 1)  §flow` },
    });
    let view = "paths", edges = [...SIX], start = 3, end = 2, use = "show", first = -1, asked = false, player = null, G = null, base = 0;

    // The real algorithm. After it, the paths to the node `end` are shown, one after the other.
    function steps1() {
      const n = Array(6).fill(0), win = Array(6).fill(-1), F = [], long = view === "longest";
      G = graph({ at, edges: arcs(edges, at, GAP), r: R, f: small ? 16 : 18, directed: true });
      if (!long) n[start] = 1;
      F.push({ p: "start", n: [...n], win: [...win], hold: 1.7 });
      for (const node of ORDER) {
        const flow = G.next[node].map((next) => [node, next, long ? n[node] + 1 : n[node]]);
        for (const [, next, x] of flow) if (!long) n[next] += x; else if (x > n[next]) { n[next] = x; win[next] = node; }
        F.push({ p: "flow", node, flow, n: [...n], win: [...win], hold: flow.length ? 2 : 1.1 });
      }
      base = F.length;
      const last = { node: -1, n: [...n], win: [...win] };
      if (long) {
        const path = [end];
        while (win[path[0]] >= 0) path.unshift(win[path[0]]);
        F.push({ ...last, p: "long", path });
      } else {
        const all = allPaths(G.next, start, end);
        if (all.length > 1) all.forEach((path, i) => F.push({ ...last, p: "path", path, i, all, hold: all.length > 6 ? 0.8 : 1.5 }));
        F.push({ ...last, p: "all", all });
      }
      return F;
    }
    // A number on its way along an arc. `hop` makes it follow the arc, and it stops shortly before the end.
    function chip([a, b, x]) {
      const bend = -arcs([[a, b]], at, GAP)[0][3], u = bend ? 0.75 : 0.5;
      return { k: `c${a}-${b}`, t: "cell", x: at[a][0] + (at[b][0] - at[a][0]) * u, y: MID - 4 * bend * u * (1 - u), w: small ? 25 : 29, h: small ? 18 : 20, r: 10, s: view === "longest" ? String(x) : `+${x}`, f: small ? 12 : 13, c: "is-cur is-f", g: 0.2, z: 0.9, start: [...at[a]], hop: 4 * bend * u * u / 4, time: 0.6, ease: "io" };
    }
    function draw(f, instant) {
      const L = [], long = view === "longest", lit = f.p === "all" ? f.all.flatMap((p) => p.slice(1).map((b, i) => [p[i], b])) : (f.path || []).slice(1).map((b, i) => [f.path[i], b]), on = new Set(lit.flat()), done = f.p !== "start" && f.p !== "flow", good = long || f.n[end] ? "is-ok" : "is-bad", complete = (v) => done || (f.p === "flow" && PLACE[v] <= PLACE[f.node]);
      const unique = [...new Set(lit.map(String))].map((q) => q.split(",").map(Number));
      L.push(...G.edges((e, a, b) => (long && f.win[b] === a && !(f.p === "long" && lit.length) ? { c: "is-ok is-bold" } : { o: done ? 0.55 : 1 })), ...G.drift(() => (done ? false : { o: 0.8 })));
      if (f.flow) L.push(...G.way(`f${f.node}-`, f.flow.map((q) => q.slice(0, 2)), { time: 0.6 }));
      L.push(...G.way(f.p === "path" ? `p${f.i}-` : "p", unique, (i, a) => ({ c: f.p === "path" ? "is-c0 is-bold is-flow" : "is-ok is-bold is-flow", time: 0.3, delay: instant ? 0 : f.p === "all" ? 0 : 0.28 * f.path.indexOf(a) })));
      L.push(...G.nodes((v) => ({ c: `is-pick ${v === first ? "is-cur is-f" : v === f.node ? "is-cur is-f" : f.p === "path" && on.has(v) ? "is-c0" : done && (on.has(v) || v === end) ? good : ""}`, o: first >= 0 && PLACE[v] < PLACE[first] ? 0.45 : 1, g: v === f.node || v === first ? 0.28 : 0, say: `node ${v}, ${long ? "longest path" : "paths"} ${f.n[v]}` })));
      if (f.flow) L.push(...f.flow.map(chip));
      // The numbers. A number is complete when the loop comes to its node.
      L.push({ k: "pn", t: "text", x: X0 - R - 10, y: CELL, s: view, a: "end", f: small ? 12.5 : 14, c: "is-code" });
      range(6, (v) => { const fresh = f.flow && f.flow.some((q) => q[1] === v); L.push({ k: `p${v}`, t: "cell", x: at[v][0], y: CELL, w: small ? 40 : 46, h: small ? 32 : 36, r: 8, s: String(f.n[v]), f: small ? 16 : 18, c: `is-mono ${v === f.node ? "is-cur" : done && v === end ? `${good} is-f` : complete(v) ? "is-done" : ""}`, o: f.n[v] || complete(v) ? 1 : 0.55, g: 0, z: 0.4, delay: fresh && !instant ? 0.55 : 0 }); });
      board.draw(L, instant);
      program.set(f.p === "start" ? "start" : f.p === "flow" ? "flow" : "end");
      show(long ? [["longest path to node " + end, plural(f.n[end], "edge"), done ? "is-ok" : ""], ["edges", edges.length]] : [["start", start], ["end", end], ["paths", done ? f.n[end] : "–", done ? good : ""]]);
      ui.setCaption(asking() ? ask() : say(f));
    }
    // While the reader adds an edge, the caption asks for its two ends.
    const asking = () => use === "edge" && (asked || first >= 0);
    const ask = () => (first < 0 ? "At which node should the edge begin? If the two nodes already have an edge, it disappears." : `And where should it end? It can only lead to a node on the right side of node ${first}, which rules out a cycle.`);
    function say(f) {
      const long = view === "longest";
      if (f.p === "start") return long ? "At first, the longest path to every node has 0 edges, since it consists only of the node itself." : `There's one path from node ${start} to itself, namely the one without any edges. Node ${start} therefore begins with 1.`;
      if (f.p === "flow") return long ? "Every node sends its number **plus 1** along its edges. A node keeps the largest number that arrives, and the edge that brought it stays bright." : "The loop goes from the left to the right, and every node **adds its number to the next ones**. Since all edges to a node come from the left, its number is complete when the loop arrives there.";
      if (f.p === "long") return f.path.length > 1 ? `Following the bright edges backwards from node ${end}, we find the longest path: ${arrows(f.path)}. It has **${plural(f.path.length - 1, "edge")}**.` : `No edge leads to node ${end}, which means that its longest path has no edges.`;
      const n = f.all.length;
      return n ? `There ${n === 1 ? "is" : "are"} **${plural(n, "path")}** from node ${start} to node ${end}. You can click on another node to see the paths to it.` : `There's no path from node ${start} to node ${end}.`;
    }
    function open() { replay(player, steps1()); }
    // Shows the new numbers, and then the paths to the end node.
    function again() {
      const F = steps1();
      if (reduced.matches) { swap(player, F); return; }
      swap(player, F, Math.min(base, F.length - 1));
      if (base < F.length - 1) player.play();
    }
    player = film(fig, steps1(), 900, draw, say);
    board.pick((key) => {
      const v = +key.slice(1);
      if (use === "show") { end = v; again(); } else if (use === "start") { start = v; if (!allPaths(G.next, v, end).length) end = 5; open(); } else if (first < 0 || PLACE[v] <= PLACE[first]) { player.touched = true; player.pause(); first = v === first ? -1 : v; draw(player.frames[player.i], true); } else {
        const e = edges.findIndex(([a, b]) => a === first && b === v);
        if (e >= 0) edges.splice(e, 1); else edges.push([first, v]);
        first = -1;
        asked = false;
        end = v;
        again();
      }
    });
    const T = tools(ui), mode = T.toggle("A click on a node", [["show", "shows its paths"], ["start", "makes it the start"], ["edge", "adds an edge"]], "show", (v) => { use = v; first = -1; asked = true; player.touched = true; player.pause(); draw(player.frames[player.i], true); });
    player.playWhenVisible();
  }

  // The Finnish page counts from the other side: a method asks the next nodes and stores each result in a dictionary.
  function countFrom(fig) {
    const small = narrow(fig), W = small ? 420 : 640, H = small ? 282 : 292, R = small ? 20 : 23, ROW = H - 36, END = 2;
    const AT = sixAt(small ? 48 : 76, 50, small ? 212 : 330, small ? 112 : 118), TX = small ? 357 : 548, TW = small ? 104 : 134, FLOOR = small ? 198 : 206, DEEP = small ? 28 : 29, PAIR = small ? 54 : 62, X0 = small ? 84 : 158;
    const ui = frame(fig, { title: "Montako polkua on solmuun 3?", split: true }), board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);
    const program = new Program(ui, { python: `
def count_from(self, node):
    if node in self.result:  §known
        return self.result[node]  §known

    path_count = 0  §call
    for next_node in self.graph[node]:  §add
        path_count += self.count_from(next_node)  §add

    self.result[node] = path_count  §store
    return path_count  §store

def count_paths(self, x, y):
    self.result = {y: 1}  §start
    return self.count_from(x)  §start` });
    const G = graph({ at: AT, edges: SIX, r: R, f: small ? 17 : 19, directed: true, name });
    let start = 3, player = null;
    function steps1() {
      const result = new Map([[END, 1]]), count = [], stack = [], F = [];
      let calls = 0;
      const snap = (p, more) => F.push({ p, calls, result: [...result], count: [...count], stack: [...stack], ...more });
      function from(node) {
        calls++;
        stack.push(node);
        if (result.has(node)) { snap("known", { hold: 1.5 }); stack.pop(); return result.get(node); }
        count[node] = 0;
        snap("call", { hold: calls < 3 ? 1.5 : 1.1 });
        for (const next of G.next[node]) { const x = from(next); count[node] += x; snap("add", { flow: [next, node, x], hold: 1.3 }); }
        result.set(node, count[node]);
        snap("store", { fresh: node, hold: 1.3 });
        stack.pop();
        return count[node];
      }
      snap("start", { hold: 2.2 });
      const n = from(start), all = allPaths(G.next, start, END);
      if (n > 1) all.forEach((path, i) => snap("path", { path, i, all, hold: 1.6 }));
      snap("end", { all });
      return F;
    }
    function draw(f, instant) {
      const L = [], top = f.stack[f.stack.length - 1], res = new Map(f.result), after = f.p === "path" || f.p === "end", lit = f.p === "path" ? [f.path] : f.p === "end" ? f.all : [], on = new Set(lit.flat()), pairs = [...new Set(lit.flatMap((p) => p.slice(1).map((b, i) => `${p[i]},${b}`)))].map((q) => q.split(",").map(Number));
      L.push(...G.edges(() => ({ o: after ? 0.55 : 1 })), ...G.drift(() => (after ? false : { o: 0.8 })));
      if (!after) L.push(...G.way("w", f.stack.slice(1).map((b, i) => [f.stack[i], b]), (i) => ({ c: f.p === "known" && i === f.stack.length - 2 ? "is-done is-bold" : "is-cur is-bold", g: 0.15 })));
      L.push(...G.way(f.p === "path" ? `p${f.i}-` : "p", pairs, (i, a) => ({ c: f.p === "path" ? "is-c0 is-bold is-flow" : "is-ok is-bold is-flow", time: 0.3, delay: instant || f.p === "end" ? 0 : 0.28 * f.path.indexOf(a) })));
      L.push(...G.nodes((v) => ({ c: `is-pick ${after ? (on.has(v) ? (f.p === "path" ? "is-c0" : "is-ok") : "") : v === top && f.p !== "known" ? "is-cur is-f" : f.stack.includes(v) && f.p !== "known" || f.stack.slice(0, -1).includes(v) ? "is-cur" : res.has(v) ? "is-done" : ""}`, g: !after && v === top ? 0.25 : 0, say: `solmu ${name(v)}` })));
      AT.forEach((q, v) => { const busy = f.stack.includes(v) && !res.has(v), n = res.has(v) ? res.get(v) : busy ? f.count[v] : null; if (n != null) L.push(badge(`b${v}`, q, R, n, { c: busy ? "is-cur" : v === END ? "is-ok is-f" : "is-done is-f", delay: !instant && f.flow && f.flow[1] === v ? 0.5 : 0 })); });
      // The result of a call goes back along the edge.
      if (f.flow) { const [a, b, x] = f.flow, u = 0.62; L.push({ k: `c${a}-${b}`, t: "cell", x: AT[a][0] + (AT[b][0] - AT[a][0]) * u, y: AT[a][1] + (AT[b][1] - AT[a][1]) * u, w: 29, h: 20, r: 10, s: `+${x}`, f: 13, c: "is-c3 is-f", g: 0.2, z: 0.9, start: [...AT[a]], time: 0.55, ease: "io" }); }
      L.push({ k: "floor", t: "line", x: TX - TW / 2 - 4, y: FLOOR, x2: TX + TW / 2 + 4, y2: FLOOR, c: "is-axis" }, { k: "fn", t: "text", x: TX, y: FLOOR + 16, s: "kutsupino", f: 13 });
      f.stack.forEach((v, i) => { const y = FLOOR - 3 - DEEP * (i + 0.5); L.push({ k: `t${i}`, t: "cell", x: TX, y, w: TW, h: DEEP - 4, r: 7, s: `count_from(${name(v)})`, f: small ? 11.5 : 13.5, c: `is-mono ${i < f.stack.length - 1 ? "is-cur" : f.p === "known" ? "is-done" : "is-cur is-f"}`, start: [TX, y - 26], time: 0.28, ease: "out", g: 0, z: 0.4 }); });
      // The dictionary. A pair gets its place when it's stored.
      L.push({ k: "rn", t: "text", x: X0 - 12, y: ROW, s: "result", a: "end", f: small ? 13 : 14, c: "is-code" });
      f.result.forEach(([v, n], i) => L.push({ k: `r${v}`, t: "cell", x: X0 + (PAIR + 5) * i + PAIR / 2, y: ROW, w: PAIR, h: 34, r: 8, s: `${name(v)}: ${n}`, f: 15, c: `is-mono ${f.p === "known" && v === top ? "is-done is-f" : after && v === start ? "is-ok is-f" : "is-done"}`, g: 0, z: 0.4, ...(v === f.fresh ? { start: [...AT[v]], time: 0.55, ease: "io", hop: 8 } : {}) }));
      board.draw(L, instant);
      program.set(...({ known: ["known"], call: ["call"], add: ["add"], store: ["store"], start: ["start"] }[f.p] ? [f.p] : []));
      show([["lähtösolmu", name(start)], ["kohdesolmu", name(END)], ["kutsuja", f.calls], ["polkuja", after ? res.get(start) : "–", after ? "is-ok" : ""]]);
      ui.setCaption(say(f, top, res));
    }
    function say(f, v, res) {
      if (f.p === "start") return `Lasketaan polut solmusta ${name(start)} solmuun 3. Sanakirjassa on aluksi vain solmu 3, koska siitä on yksi polku itseensä.`;
      if (f.p === "known") return `Solmun ${name(v)} polkujen määrä on jo sanakirjassa, joten sitä ei lasketa uudestaan.`;
      if (f.p === "store") return `Kaikki solmusta ${name(v)} lähtevät kaaret on käyty läpi, joten polkujen määrä ${res.get(v)} tallennetaan sanakirjaan.`;
      if (f.p === "path") return `Polku ${f.i + 1}/${f.all.length}: ${arrows(f.path)}.`;
      if (f.p === "end") { const n = f.all.length; return `Solmusta ${name(start)} on **${n} ${n === 1 ? "polku" : "polkua"}** solmuun 3. Voit valita myös toisen lähtösolmun.`; }
      return "Metodi käy läpi kaikki solmusta lähtevät kaaret ja laskee yhteen, montako polkua seuraavista solmuista on.";
    }
    player = film(fig, steps1(), 900, draw);
    board.pick((key) => { start = +key.slice(1); replay(player, steps1()); });
    player.playWhenVisible();
  }
  register("dag-paths", (fig) => { if (FI) countFrom(fig); else countPaths(fig); });

  // The sums are the nodes and the coins are the edges, so a path from 0 to the target is a sequence of coins.
  register("coin-dag", (fig) => {
    const small = narrow(fig), W = small ? 420 : 640, MID = small ? 104 : 118, CELL = MID + (small ? 46 : 52), ROW = CELL + (small ? 52 : 58), H = ROW + 28, COINS = [1, 3, 4], KIND = { 1: "is-c0", 3: "is-c1", 4: "is-c2" }, HIGH = small ? { 1: 0, 3: 40, 4: 68 } : { 1: 0, 3: 46, 4: 80 };
    const ui = frame(fig, { title: t("Every path is a way to pay", "Kolikot verkon kaarina") }), board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);
    let target = 6, player = null, G = null, GAP = 0, R = 0, X0 = 0, edges = [];

    // The real calculation: the number of ways for a sum comes from the sums before the last coin.
    function steps1() {
      X0 = small ? 74 : 84;
      GAP = Math.min(small ? 62 : 92, (W - X0 - (small ? 24 : 30)) / target);
      X0 += (W - X0 - (small ? 24 : 30) - GAP * target) / 2;
      R = Math.min(small ? 17 : 20, GAP * 0.36);
      edges = range(target + 1).flatMap((a) => COINS.filter((c) => a + c <= target).map((c) => [a, a + c, null, -HIGH[c]]));
      G = graph({ at: range(target + 1, (v) => [X0 + GAP * v, MID]), edges, r: R, f: R < 13 ? 11 : 16, directed: true });
      const ways = [1, ...Array(target).fill(0)], F = [{ p: "start", ways: [...ways], sum: 0, hold: 2.4 }];
      for (let sum = 1; sum <= target; sum++) {
        const from = COINS.filter((c) => c <= sum);
        for (const c of from) ways[sum] += ways[sum - c];
        F.push({ p: "sum", ways: [...ways], sum, from, hold: target > 7 ? 1.3 : 2.2 });
      }
      const all = allPaths(G.next, 0, target);
      all.forEach((path, i) => F.push({ p: "way", ways: [...ways], sum: target, path, coins: path.slice(1).map((v, j) => v - path[j]), i, n: all.length, hold: all.length > 40 ? 0.7 : all.length > 12 ? 1.2 : 2.1 }));
      return F;
    }
    function draw(f, instant) {
      const L = [], way = f.p === "way", coin = (e) => edges[e][1] - edges[e][0], on = new Set(f.path || []);
      L.push(...G.edges((e, a, b) => { const now = f.p === "sum" && b === f.sum; return { c: `${KIND[coin(e)]} ${now ? "is-bold" : ""}`, o: way ? 0.2 : f.p === "start" || b <= f.sum ? now ? 1 : 0.62 : 0.3, head: GAP < 40 ? 7 : 10 }; }));
      if (f.p === "sum") f.from.forEach((c) => {        // the numbers come along the arcs, and they stop in front of the node
        const a = f.sum - c, u = !HIGH[c] ? 0.5 : GAP > 70 ? 0.72 : c === 3 ? 0.62 : 0.66, y = HIGH[c] ? MID - 4 * HIGH[c] * u * (1 - u) : GAP < 80 ? MID + 20 : MID;
        L.push({ k: `c${f.sum}-${c}`, t: "cell", x: X0 + GAP * (a + c * u), y, w: Math.max(22, 13 + 8 * String(f.ways[a]).length), h: 19, r: 9.5, s: String(f.ways[a]), f: 12.5, c: `${KIND[c]} is-f`, g: 0.2, z: 0.9, start: [X0 + GAP * a, MID], hop: 4 * HIGH[c] * u * u / 4, time: 0.6, ease: "io" });
      });
      if (way) L.push(...G.way(`w${f.i}-`, f.path, (i) => ({ c: `${KIND[f.coins[i]]} is-bold is-flow`, head: GAP < 40 ? 7 : 10, time: 0.22, delay: instant ? 0 : 0.2 * i })));
      L.push(...G.nodes((v) => ({ c: f.p === "sum" && v === f.sum ? "is-cur is-f" : way && on.has(v) ? "is-cur" : f.p === "start" && !v ? "is-cur is-f" : "", o: way && !on.has(v) ? 0.5 : 1, g: v === f.sum && !way ? 0.25 : 0 })));
      // The number of ways below each sum.
      L.push({ k: "wn", t: "text", x: X0 - (small ? 27 : 34), y: CELL, s: t("ways", "tapoja"), a: "end", f: 13 });
      f.ways.forEach((n, v) => { if (v > f.sum && !way) return; L.push({ k: `w${v}`, t: "cell", x: X0 + GAP * v, y: CELL, w: Math.min(small ? 38 : 44, GAP - 4), h: small ? 28 : 32, r: 7, s: String(n), f: GAP < 40 ? 12 : small ? 15 : 17, c: `is-mono ${v === f.sum ? (way ? "is-ok is-f" : "is-cur") : "is-done"}`, g: 0, z: 0.4, delay: f.p === "sum" && v === f.sum && !instant ? 0.55 : 0 }); });
      // The coins of this path. Each of them falls when the light has gone along its edge.
      L.push({ k: "cn", t: "text", x: X0 - (small ? 27 : 34), y: ROW, s: t("coins", "kolikot"), a: "end", f: 13 });
      if (way) f.coins.forEach((c, i) => L.push({ k: `q${f.i}-${i}`, t: "dot", x: X0 + (small ? 26 : 38) * i, y: ROW, r: small ? 12 : 16, s: String(c), f: small ? 13 : 16, c: `${KIND[c]} is-f`, g: 0.06, z: 0.6, start: [X0 + GAP * f.path[i + 1], MID + R], time: 0.35, ease: "in", delay: instant ? 0 : 0.2 * i + 0.14 }));
      else COINS.forEach((c, i) => L.push({ k: `kind${c}`, t: "dot", x: X0 + (small ? 26 : 38) * i, y: ROW, r: small ? 12 : 16, s: String(c), f: small ? 13 : 16, c: KIND[c], g: 0, z: 0.5 }));
      board.draw(L, instant);
      show(way ? [[t("sum", "summa"), target], [t("path", "polku"), t(`${comma(f.i + 1)} of ${comma(f.n)}`, `${f.i + 1}/${f.n}`)], [t("coins", "kolikot"), f.coins.join(", "), "is-ok"]] : [[t("sum", "summa"), f.sum], [t("ways", "tapoja"), f.ways[f.sum], "is-ok"]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.p === "start") return t("Every sum is a node, and the coins 1, 3 and 4 are the edges. There's one way to pay the sum 0, which is to take no coin at all.", "Jokainen summa on solmu, ja kolikot 1, 3 ja 4 ovat kaaria. Summasta 0 pääsee siis summiin 1, 3 ja 4. Summan 0 voi muodostaa yhdellä tavalla: ilman kolikoita.");
      if (f.p === "way") return t(f.n === 1 ? `There's only one path from 0 to ${target}, and only one way to pay this sum.` : `Every path from 0 to ${target} is one way to pay the sum ${target}, and there are **${comma(f.n)}** of them. The coins below belong to the bright path.`, `Polku ${f.path.join(" → ")} tarkoittaa ${f.coins.length > 1 ? "kolikoita" : "kolikkoa"} **${f.coins.join(", ")}**. Summan ${target} voi muodostaa ${f.n === 1 ? "vain yhdellä tavalla" : `${comma(f.n)} tavalla`}.`);
      const kinds = f.from, sum = kinds.map((c) => f.ways[f.sum - c]);
      return kinds.length === 1
        ? t("For a small sum, the last coin can only be 1. The number of ways is therefore the same as for the sum before it.", `Summan ${f.sum} viimeinen kolikko voi olla vain 1, joten tapoja on yhtä monta kuin summassa ${f.sum - 1}.`)
        : t("From the sum 3 on, there are several choices for the last coin. We **add up the numbers** that arrive along the edges.", `Summan ${f.sum} viimeinen kolikko voi olla ${kinds.length === 2 ? "1 tai 3" : "1, 3 tai 4"}, joten tapoja on ${sum.join(" + ")} = **${f.ways[f.sum]}**.`);
    }
    player = film(fig, steps1(), 900, draw, say);
    tools(ui).slider(t("Sum", "Summa"), { min: 1, max: small ? 10 : 12, value: 6 }, (v) => { target = v; swap(player, steps1()); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------ strongly connected components */
  /* The light that leaves a node and follows the arrows. Everything that it reaches gets bright, and `miss` is the class of
     the nodes that it can't reach. `wave` is the number of this light, so that a new one grows from its beginning. */
  function spread(G, from, wave, { light = true, instant = false, miss = "" } = {}) {
    const far = steps(G, from), on = (v) => far[v] >= 0, wait = (k) => (instant ? 0 : 0.55 * k), end = wait(Math.max(...far));
    return [
      ...G.edges((e, a) => ({ o: light && !on(a) ? 0.45 : 1 })), ...G.drift((e, a) => (light && on(a) ? false : { o: light ? 0.4 : 0.9 })),
      ...(light ? G.way(`w${wave}-`, G.at.flatMap((_, v) => (on(v) ? G.next[v].map((u) => [v, u]) : [])), (i, a) => ({ delay: wait(far[a]), time: instant ? 0 : 0.55 })) : []),
      ...G.nodes((v) => ({ c: `is-pick ${v === from ? "is-cur is-f" : !light ? "" : on(v) ? "is-cur" : miss}`, o: light && !on(v) && !miss ? 0.5 : 1, g: v === from ? 0.3 : light && on(v) ? 0.1 : 0, z: v === from ? 0.6 : 0.4, delay: !light ? 0 : on(v) ? Math.max(0, wait(far[v]) - 0.12) : end, say: `${t("node", "solmu")} ${name(v)}` })),
    ];
  }
  // A light that starts again when the reader points at another node. draw(light, instant, wave) draws the figure.
  function lamp(fig, board, choose, draw) {
    let wave = 0, timer = 0, last = null;
    const light = (after) => { clearTimeout(timer); wave++; if (reduced.matches) { draw(true, true, wave); return; } draw(false, false, wave); timer = setTimeout(() => draw(true, false, wave), 1000 * after); };
    board.hover((key, moved = true) => { if (!moved || key === last) return; last = key; choose(key); light(0.15); });
    board.pick((key) => { last = key; choose(key); light(0.15); });
    draw(reduced.matches, true, 0);
    V.onPaper(() => { clearTimeout(timer); draw(true, true, ++wave); });
    onView(fig, () => { if (!wave) light(0.6); });
  }

  // Two graphs with the same nodes. In the left one, the light always comes to all of them.
  register("strong", (fig) => {
    const small = narrow(fig), W = small ? 420 : 640, H = small ? 240 : 262, R = small ? 21 : 25, wide = small ? 104 : 150, tall = small ? 116 : 130, X = small ? [52, 262] : [92, 398];
    const make = (x, edges, key) => graph({ at: [[x, 44], [x + wide, 44], [x, 44 + tall], [x + wide, 44 + tall]], edges, r: R, f: small ? 17 : 19, directed: true, name, key });
    const L = make(X[0], [[0, 1], [1, 3], [3, 2], [2, 0]], "l"), Q = make(X[1], [[0, 1], [0, 2], [1, 3], [3, 2]], "r");
    const ui = frame(fig, { title: "Pääseekö kaikkiin solmuihin?" }), board = new Board(ui, W, H, { min: 0 });
    let from = 1;
    lamp(fig, board, (key) => { from = +key.slice(2); }, (light, instant, wave) => {
      board.draw([...spread(L, from, wave, { light, instant, miss: "is-bad" }), ...spread(Q, from, wave, { light, instant, miss: "is-bad" }), { k: "mid", t: "line", x: W / 2, y: 24, x2: W / 2, y2: 64 + tall, c: "is-axis" },
        { k: "lt", t: "text", x: X[0] + wide / 2, y: H - 22, s: "vahvasti yhtenäinen", f: small ? 13 : 14, c: "is-ok" }, { k: "rt", t: "text", x: X[1] + wide / 2, y: H - 22, s: "ei vahvasti yhtenäinen", f: small ? 13 : 14, c: "is-bad" }], instant);
      const v = name(from), no = range(4).filter((u) => steps(Q, from)[u] < 0).map(name);
      ui.setCaption(no.length ? `Valo lähtee molemmissa verkoissa solmusta ${v}. Vasemmassa verkossa se pääsee kaikkiin solmuihin, mutta oikeassa verkossa se ei pääse ${no.length > 1 ? "solmuihin" : "solmuun"} ${list(no)}.` : `Solmusta ${v} valo pääsee molemmissa verkoissa kaikkiin solmuihin. Oikeassa verkossa muista solmuista ei kuitenkaan pääse takaisin solmuun ${v}.`);
    });
  });

  const SEVEN = [[0, 1], [0, 3], [1, 0], [1, 4], [2, 1], [2, 6], [4, 3], [5, 2], [5, 4], [6, 5]];
  const sevenAt = (x, y, w, h) => [[x, y], [x + 0.4 * w, y], [x + 0.8 * w, y], [x, y + h], [x + 0.4 * w, y + h], [x + 0.8 * w, y + h], [x + w, y + h / 2]];
  const KINDS = ["is-c0", "is-c1", "is-c2", "is-c3"], TONES = range(4, (k) => `var(--vz-c${k})`);
  // The components as in the chapter: a search for the order in which the nodes are finished, and then a search in the reversed graph.
  function components(next) {
    const n = next.length, back = next.map(() => []), order = [], seen = new Set(), comp = Array(n).fill(-1);
    next.forEach((q, v) => q.forEach((u) => back[u].push(v)));
    const visit = (v) => { seen.add(v); for (const u of next[v]) if (!seen.has(u)) visit(u); order.push(v); };
    for (let v = 0; v < n; v++) if (!seen.has(v)) visit(v);
    let count = 0;
    for (const v of [...order].reverse()) {
      if (comp[v] >= 0) continue;
      const stack = [v];
      comp[v] = count;
      while (stack.length) for (const u of back[stack.pop()]) if (comp[u] < 0) { comp[u] = count; stack.push(u); }
      count++;
    }
    return { comp, order, count, back, groups: range(count, (c) => range(n).filter((v) => comp[v] === c)) };
  }
  /* The lines of a Pool that cover each component: they connect all of its nodes, but they leave out the ways that come too
     close to another node. kind(c) is the colour of the component c, and when(c) has the two moments of its lines. */
  function cover(at, groups, near, kind, when = () => [0, 0]) {
    const far = ([x, y], [x1, y1], [x2, y2]) => { const dx = x2 - x1, dy = y2 - y1, u = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - x1 - u * dx, y - y1 - u * dy); };
    return groups.flatMap((g, c) => g.flatMap((a) => g.filter((b) => b === a || at.every((p, v) => g.includes(v) || far(p, at[a], at[b]) > near)).map((b) => [...at[a], ...at[b], kind(c), ...when(c)])));
  }

  /* The way from the graph to the graph of its components. `s` is 0 in the drawing, 1 when each component is a single node,
     and 2 when these nodes stand in a row. The reader can add edges, and the components flow together. */
  register("scc", (fig, { mode }) => {
    const small = narrow(fig), W = small ? 420 : 640, H = small ? 262 : 312, R = small ? 20 : 24, BIG = small ? 35 : 43, AT = small ? sevenAt(56, 58, 296, 146) : sevenAt(104, 70, 420, 172), LETTERS = ["B", "A", "D", "C"];
    const TITLE = { graph: "Mihin solmusta pääsee?", components: "Vahvasti yhtenäiset komponentit", condense: "Komponentit solmuina" };
    const ui = frame(fig, { title: FI ? TITLE[mode] || TITLE.condense : "Groups with a way back", tabs: FI || mode ? null : [["small", "Seven nodes"], ["web", "The web in 1999"]], tab: "small", onTab: (v) => { web = v === "web"; open(); } });
    const board = new Board(ui, W, H, { min: 0 });
    if (mode === "graph") {
      const G = graph({ at: AT, edges: SEVEN, r: R, f: small ? 17 : 19, directed: true, name });
      let from = 0;
      lamp(fig, board, (key) => { from = +key.slice(1); }, (light, instant, wave) => {
        board.draw(spread(G, from, wave, { light, instant }), instant);
        const far = steps(G, from), yes = range(7).filter((v) => far[v] > 0).map(name);
        ui.setCaption(yes.length ? `Solmusta ${name(from)} pääsee ${yes.length > 1 ? "solmuihin" : "solmuun"} ${list(yes)}. Voit valita myös muita solmuja.` : `Solmusta ${name(from)} ei lähde yhtään kaarta, joten siitä ei pääse muihin solmuihin.`);
      });
      return;
    }
    const pool = new Pool(board, TONES, { width: 2 * BIG }), show = facts(ui.stage);
    let web = false, edges = [], C = null, colour = [], s = 0, first = -1, added = null, bends = [], player = null, f = null, stop = () => {}, cloud = null;

    // The colour of a component is the one of the first component that is a part of it.
    const G0 = graph({ at: AT, edges: SEVEN, directed: true }), START = components(G0.next);
    function find(list) {
      edges = list;
      C = components(range(7, (v) => edges.filter((e) => e[0] === v).map((e) => e[1])));
      colour = C.groups.map((g) => Math.min(...g.map((v) => START.comp[v])));
      const M = C.groups.map((g) => middle(AT, g));
      bends = edges.map(([a, b], e) => [aside(AT, a, b, R, edges.slice(0, e).some((q) => q[0] === b && q[1] === a) ? -1 : 1), aside(C.comp.map((c) => M[c]), a, b, BIG, 1)]);
    }
    // A new edge can have a node in its way. Then its line has to bend, and it goes round this node on the outer side.
    function aside(at, a, b, r, side) {
      const [x1, y1] = at[a], [x2, y2] = at[b], d = Math.hypot(x2 - x1, y2 - y1);
      let bend = 0;
      if (d) for (const [x, y] of at) {
        const u = ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / d ** 2, off = ((x - x1) * (y1 - y2) + (y - y1) * (x2 - x1)) / d;
        if (u < 0.1 || u > 0.9 || Math.abs(off) > r + 5) continue;
        const way = Math.abs(off) > 1 ? -Math.sign(off) : side * (y1 < H / 2 ? -1 : 1) * Math.sign(x2 - x1);
        bend = (off + way * (r + 13)) / (4 * u * (1 - u));
      }
      return bend;
    }
    const rowAt = () => { const gap = small ? 94 : 158; return range(C.count, (c) => [W / 2 + (c - (C.count - 1) / 2) * gap, H / 2 + (small ? 24 : 30)]); };
    const label = (c) => (FI ? LETTERS[c] : C.groups[c].join(", "));

    function draw(instant) {
      const L = [], one = Math.min(1, s), row = Math.max(0, s - 1), M = C.groups.map((g) => middle(AT, g)), Q = rowAt(), mix = (p, q, u) => p.map((z, i) => z + (q[i] - z) * u);
      const at = AT.map((p, v) => (s <= 1 ? mix(p, M[C.comp[v]], one) : mix(M[C.comp[v]], Q[C.comp[v]], row))), inner = ([a, b]) => C.comp[a] === C.comp[b], fade = Math.max(0, 1 - 1.5 * one);
      const G = graph({ at, edges: s <= 1 ? edges.map(([a, b], e) => { const bend = bends[e][0] * (1 - one) + bends[e][1] * one; return bend ? [a, b, null, bend] : [a, b]; }) : arcs(edges.filter((e) => !inner(e)), at, small ? 94 : 158, row, small ? 18 : 24), r: R + (BIG - R) * one, f: small ? 17 : 19, directed: true, curved: s > 1, name });
      L.push(...G.edges((e, a, b) => (inner([a, b]) ? (fade ? { o: fade } : false) : "")), ...G.drift((e, a, b) => (inner([a, b]) && (f.lit || s) ? false : "")));
      if (f.lit && fade) L.push(...G.way("w", edges.filter(inner), (i, a) => ({ c: `${KINDS[colour[C.comp[a]]]} is-bold is-flow`, o: fade, g: 0.1, ...(instant ? { start: null, time: 0 } : { time: 0.5 }) })));
      if (one < 0.9) L.push(...G.nodes((v) => ({ r: R, c: `is-pick ${v === first ? "is-cur is-f" : f.lit && (f.pool || C.groups[C.comp[v]].length > 1) ? KINDS[colour[C.comp[v]]] : ""}`, o: Math.min(1, (0.95 - one) / 0.35), g: v === first ? 0.3 : 0, say: `${t("node", "solmu")} ${name(v)}` })));
      if (one > 0.6) C.groups.forEach((g, c) => { const [x, y] = at[g[0]]; L.push({ k: `big${c}`, t: "dot", x, y, r: BIG - 1, s: g.length > 4 ? "" : label(c), f: FI ? (small ? 20 : 24) : small ? 14 : 17, c: KINDS[colour[c]], o: (one - 0.6) / 0.4, g: 0.1, z: 0.5 }); if (g.length > 4) [g.slice(0, 4), g.slice(4)].forEach((q, i) => L.push({ k: `long${c}-${i}`, t: "text", x, y: y - 9 + 19 * i, s: `${q.join(", ")}${i ? "" : ","}`, f: small ? 13 : 15, c: "is-strong", o: (one - 0.6) / 0.4 })); 
        // Below A there are two edges, so its nodes stand above it until the row begins.
        if (FI) { const s1 = `{${g.map(name).join(", ")}}`, o = (one - 0.6) / 0.4, up = c === 1; L.push({ k: `set${c}`, t: "text", x, y: y + BIG + 14, s: s1, f: 13.5, o: up ? o * Math.max(0, 2 * row - 1) : o }); if (up && row < 0.5) L.push({ k: `top${c}`, t: "text", x, y: y - BIG - 12, s: s1, f: 13.5, o: o * (1 - 2 * row) }); }
      });
      if (FI && f.pool && one < 0.5) C.groups.forEach((g, c) => { const x = small ? [385, 115, 174, 56][c] : [566, 188, 272, 104][c], y = small ? [58, 12, 251, 251][c] : [80, 15, 299, 299][c]; L.push({ k: `let${c}`, t: "text", x, y, s: LETTERS[c], f: small ? 17 : 20, c: `is-strong ${KINDS[colour[c]]}`, o: 1 - 2 * one }); });
      board.draw(L, instant);
      return at;
    }
    // Shows a step. The nodes move with the areas, so each picture of a move is drawn on its own.
    function apply(next, instant) {
      const before = f, was = s;
      f = next;
      stop();
      const areas = (from, to) => pool.set(f.pool ? cover(placed, C.groups, s ? 0 : BIG + R + 2, (c) => colour[c], () => [from, to]) : []);
      let placed = AT;
      const move = (u) => { s = was + (f.s - was) * u; placed = draw(true); areas(0, 0); };
      if (instant || was !== f.s) { if (instant) { s = f.s; placed = draw(true); areas(0, 0); } else stop = during(1.1 * Math.abs(f.s - was), move); }
      else {
        draw(false);
        if (f.pool && !(before && before.pool && before.id === f.id)) { board.clock(0); areas(0.08, 1); board.clock(1, 0.8); } else areas(0, 0);
      }
      show([[t("nodes", "solmuja"), 7], [t("edges", "kaaria"), edges.length], [t("components", "komponentteja"), f.lit ? C.count : "–"]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const groups = C.groups.filter((g) => g.length > 1), alone = C.groups.filter((g) => g.length === 1).flat().sort((a, b) => a - b);
      if (first >= 0) return `Where should the new edge from node ${first} lead?`;
      if (f.p === "graph") return "In this graph, we can get from node 1 to node 4, for example, but there's no way back.";
      if (f.p === "lit") return groups.length ? `On the bright edges, we can go round in a circle. ${groups.length > 1 ? "Nodes of the same colour" : `The nodes ${list(groups[0])}`} can all reach each other.` : "";
      if (f.p === "areas") {
        if (FI) return "Komponentit ovat A = {1, 2}, B = {3, 6, 7}, C = {4} ja D = {5}. Komponentin sisällä jokaisesta solmusta pääsee kaikkiin muihin solmuihin.";
        const what = added && added.fewer ? `The new edge ${added.a} → ${added.b} closes a cycle, which has joined some of the components into one.` : added ? `The new edge ${added.a} → ${added.b} doesn't close a cycle, and the components are still the same.` : "";
        return what || `These are the **strongly connected components**.${alone.length ? ` The node${alone.length > 1 ? "s" : ""} ${list(alone)} ${alone.length > 1 ? "are components" : "is a component"} of ${alone.length > 1 ? "their" : "its"} own.` : ""} A click on two nodes adds a new edge.`;
      }
      if (f.p === "one") return t("Every component has become a single node. The edges inside of the components are gone, while all of the others remain.", "Nyt jokainen komponentti on yksi solmu. Komponenttien sisäiset kaaret ovat kadonneet, ja muut kaaret ovat jäljellä.");
      return C.count === 1 ? "There's only one component, which leaves us with a single node." : t("The graph of the components has **no cycle**. We can therefore put its nodes into a topological order, in which every edge points from the left to the right.", "Komponenteista muodostuva verkko on **syklitön**. Siksi solmut voi asettaa topologiseen järjestykseen, jossa kaikki kaaret kulkevat vasemmalta oikealle.");
    }
    let id = 0;
    function film5() {
      id++;
      const all = [{ p: "graph", s: 0, hold: 1.6 }, { p: "lit", s: 0, lit: true, hold: 2.4 }, { p: "areas", s: 0, lit: true, pool: true, hold: 2.6, paper: true }, { p: "one", s: 1, lit: true, pool: true, hold: 2 }, { p: "row", s: 2, lit: true, pool: true }];
      return (mode === "components" ? [all[2]] : FI ? all.slice(2) : all).map((q) => ({ ...q, id }));
    }
    function open() {
      const T5 = T && T.box;
      if (T5) T5.hidden = web;
      player.bar.hidden = web;
      first = -1;
      if (web) { stop(); player.touched = true; player.pause(); pool.set([]); onWeb(); return; }
      if (cloud) cloud.clear();
      s = 0;
      f = null;
      replay(player, film5());
    }

    /* The pages of 1999: each point is 100,000 of them. There are 560 points in the component, 440 with a way into it, 440 to
       which it leads, and the others. The reader points at one of the four parts, and the light goes from there to all that
       it can reach. */
    const MX = W / 2, MY = small ? 100 : 118, CORE = small ? 60 : 82, WING = small ? 104 : 156, GAP = small ? 12 : 16, LOW = MY + CORE + (small ? 30 : 34), PARTS = ["core", "in", "out", "rest"];
    let crowd = null, part = "in", wave = 0;
    const half = (x) => { const u = (Math.abs(x - MX) - CORE - GAP) / WING; return u < 0 || u > 1 ? -1 : CORE * (0.42 + 0.56 * u); };      // the wings of the bow tie get wider
    function scatter() {
      const rand = rng(12), out = [], add = (n, kind, take) => { const own = []; while (own.length < n) { let best = null, most = -1; for (let i = 0; i < 6;) { const p = take(); if (!p) continue; i++; let d = 1e9; for (const q of own) d = Math.min(d, (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2); if (d > most) { most = d; best = p; } } own.push([...best, kind]); } out.push(...own); };
      add(560, 0, () => { const a = TURN * rand(), r = CORE * Math.sqrt(rand()); return [MX + r * Math.cos(a), MY + r * Math.sin(a)]; });
      for (const side of [-1, 1]) add(440, side < 0 ? 1 : 2, () => { const x = MX + side * (CORE + GAP + WING * rand()), y = MY + (2 * rand() - 1) * CORE; return Math.abs(y - MY) < half(x) ? [x, y] : null; });
      add(590, 3, () => { const x = 6 + (W - 12) * rand(), y = 6 + (LOW - 22) * rand(), h = half(x); return Math.hypot(x - MX, y - MY) > CORE + 11 && (h < 0 || Math.abs(y - MY) > h + 9) && !(h < 0 && Math.abs(x - MX) < CORE + WING && Math.abs(y - MY) < 0.5 * CORE) ? [x, y] : null; });
      return out;
    }
    const REACH = { in: [0, 1, 2], core: [0, 2], out: [2], rest: [3] };
    function onWeb(again) {
      if (!crowd) crowd = scatter();
      if (!cloud) cloud = new Points(board, [0, 0, W, H], { palette: ["var(--vz-c0)", "var(--vz-c1)", "var(--vz-c2)", "var(--fg-mute)", ...range(4, (i) => `color-mix(in srgb, ${["var(--vz-c0)", "var(--vz-c1)", "var(--vz-c2)", "var(--fg-mute)"][i]} 26%, var(--fig))`)], size: small ? 2.9 : 3.9, under: true });
      const on = REACH[part], own = PARTS.indexOf(part), L = [], rand = rng(5), pick = (k) => { const q = crowd.filter((p) => p[2] === k); return q[Math.floor(rand() * q.length)]; };
      cloud.set({ x: crowd.map((p) => p[0] / W), y: crowd.map((p) => p[1] / H), c: crowd.map((p) => (on.includes(p[2]) ? p[2] : 4 + p[2])), size: crowd.map((p) => (p[2] === own ? 1.12 : 1)) }, { time: 0.6 });
      // Streams of light in the directions in which there are links. They come together between the parts.
      for (const [a, b] of [[1, 0], [0, 2]]) if (on.includes(a) && on.includes(b)) range(small ? 14 : 22, (i) => {
        const p = pick(a), q = pick(b), late = a === 0 && own === 1 ? 0.75 : 0.1, l = { t: "line", x: p[0], y: p[1], x2: q[0], y2: q[1], q: [(p[0] + q[0]) / 2, MY + 0.35 * (p[1] + q[1] - 2 * MY)] };
        L.push({ ...l, k: `s${wave}-${a}-${i}`, c: "is-cur is-flow", w: 1.6, o: 0.42, g: 0.12, start: [p[0], p[1]], time: 0.8, ease: "io", delay: late + 0.02 * i }, { ...l, k: `r${wave}-${a}-${i}`, c: "is-drift is-flow" });
      });
      const other = LOW + (small ? 46 : 54), lit4 = on.includes(3);
      const box = { core: [MX, 2 * CORE], in: [MX - CORE - GAP - WING / 2, WING], out: [MX + CORE + GAP + WING / 2, WING] }, TEXT = { core: ["56 million", "the component"], in: ["44 million", small ? "have a way in" : "have a way into it"], out: ["44 million", small ? "it leads here" : "it leads to them"] };
      for (const k of ["in", "core", "out"]) {
        const [x, w] = box[k], c = KINDS[PARTS.indexOf(k)], lit = on.includes(PARTS.indexOf(k));
        L.push({ k, t: k === "core" ? "dot" : "cell", x, y: MY, r: k === "core" ? CORE + 4 : 8, w, h: 2 * CORE, c: "is-pick is-bare", g: 0, z: 0, say: `${TEXT[k][0]} pages, ${TEXT[k][1]}` });
        L.push({ k: `${k}1`, t: "text", x, y: LOW, s: TEXT[k][0], f: small ? 14 : 17, c: `is-strong ${lit ? c : ""}`, o: lit ? 1 : 0.75 }, { k: `${k}2`, t: "text", x, y: LOW + (small ? 17 : 20), s: TEXT[k][1], f: small ? 12 : 13.5, o: lit ? 1 : 0.75 });
      }
      L.push({ k: "rest", t: "cell", x: MX, y: other + 1, w: small ? 300 : 340, h: 26, r: 8, c: "is-pick is-bare", g: 0, z: 0, say: "The other pages" }, { k: "rest1", t: "text", x: MX, y: other, s: small ? "the others have no way in or out" : "the others have no way in either direction", f: small ? 12 : 13.5, c: lit4 ? "is-strong" : "", o: lit4 ? 1 : 0.8 });
      board.draw(L, !again);
      show([["pages", "about 200 million"], ["one point", "100,000 pages"]]);
      ui.setCaption({
        in: "From the pages on the left side, we can get into the **strongly connected component** in the middle, and from there to the right side. There's no way back, however.",
        core: "Any of the 56 million pages in the component can reach all of the others. There's also a way to the right side, but none to the left side.",
        out: "The component leads to the pages on the right side, but there's no way back from there.",
        rest: "From the remaining pages, there's no way into the component, and it doesn't lead to them either.",
      }[part]);
    }
    function from(key) { if (!PARTS.includes(key) || key === part) return; part = key; wave++; onWeb(true); }
    let T = null;
    find([...SEVEN]);
    player = film(fig, film5(), 1000, apply, say);
    if (!FI) {
      board.hover((key, moved = true) => { if (web && moved) from(key); });
      board.pick((key) => {
        if (web) { from(key); return; }
        const v = +key.slice(1), old = C.count;
        player.touched = true;
        player.pause();
        if (first < 0 || v === first || edges.some(([a, b]) => a === first && b === v)) { first = v === first ? -1 : v; draw(true); ui.setCaption(say(f)); return; }
        added = { a: first, b: v };
        first = -1;
        find([...edges, [added.a, added.b]]);
        added.fewer = C.count < old;
        swap(player, film5(), 2);
      });
      T = tools(ui);
      T.button("Again", () => { added = null; find([...SEVEN]); first = -1; swap(player, film5(), 2); });
    }
    player.playWhenVisible();
  });

  /* Two searches. The first one writes down the order in which it finishes the nodes. Then the list and all edges turn
     round, and each search in the second part finds exactly one component. */
  register("kosaraju", (fig) => {
    const small = narrow(fig), W = small ? 420 : 640, H = FI ? (small ? 294 : 316) : small ? 364 : 392, R = small ? 20 : 23, BOX = small ? 40 : 46, X0 = small ? 126 : (W - 7 * BOX) / 2 + 42, ROW = small ? 234 : 252, LOW = ROW + (small ? 78 : 86);
    const AT = small ? sevenAt(50, 60, 300, 118) : sevenAt(76, 64, 484, 126);
    const ui = frame(fig, { title: t("Finding the components with two searches", "Kaksi hakua löytää komponentit"), split: true, tabs: FI ? null : [["small", "Seven nodes"], ["many", "300 nodes"]], tab: "small", onTab: (v) => { many = v === "many"; open(); } });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage), pool = new Pool(board, TONES, { width: 2 * R + (small ? 20 : 24) }), WALL = R + (small ? 10 : 12);
    const CODE = {
      cpp: `
std::vector<int> components(const Graph& graph) {
    std::vector<int> order = finish_order(graph);  §order
    std::ranges::reverse(order);  §reverse
    Graph backwards = reversed(graph);  §turn
    std::vector<int> component(graph.size(), -1);  §ready
    int count = 0;  §ready
    for (int start : order) {  §next
        if (component[start] != -1) {  §next,skip
            continue;  §skip
        }
        std::vector<int> stack = {start};  §new
        component[start] = count;  §new
        while (!stack.empty()) {  §find
            int node = stack.back();  §find
            stack.pop_back();  §find
            for (int next : backwards.neighbours(node)) {  §find
                if (component[next] == -1) {  §find
                    component[next] = count;  §find
                    stack.push_back(next);  §find
                }
            }
        }
        count++;  §closed
    }
    return component;  §end
}`,
      python: FI ? `
def visit(self, node, phase):
    if node in self.visited:  §seen
        return  §seen
    self.visited.add(node)  §enter1,enter2

    if phase == 1:  §enter1
        graph = self.graph  §enter1
    if phase == 2:  §enter2
        graph = self.reverse  §enter2

    for next_node in graph[node]:  §enter1,enter2
        self.visit(next_node, phase)  §enter1,enter2

    if phase == 1:  §finish
        self.order.append(node)  §finish

def count_components(self):
    self.visited = set()  §start
    self.order = []  §start

    for node in self.nodes:  §start,first
        self.visit(node, 1)  §start,first

    self.order.reverse()  §reverse
    self.visited.clear()  §reverse

    count = 0  §turn
    for node in self.order:  §turn,skip,new
        if node not in self.visited:  §skip,new
            count += 1  §new
            self.visit(node, 2)  §new,closed

    return count  §end` : `
def components(graph):
    order = finish_order(graph)  §order
    order.reverse()  §reverse
    backwards = reversed_graph(graph)  §turn
    component = [-1] * graph.size()  §ready
    count = 0  §ready
    for start in order:  §next
        if component[start] != -1:  §next,skip
            continue  §skip
        stack = [start]  §new
        component[start] = count  §new
        while len(stack) > 0:  §find
            node = stack.pop()  §find
            for next in backwards.neighbours(node):  §find
                if component[next] == -1:  §find
                    component[next] = count  §find
                    stack.append(next)  §find
        count += 1  §closed
    return component  §end`,
    };
    const versions = (code, a, b) => ({ yes: code, no: code.replace(a, b) });      // without turning round the edges, one line is different
    const program = new Program(ui, { cpp: versions(CODE.cpp, "reversed(graph)", "graph"), python: FI ? versions(CODE.python, "graph = self.reverse", "graph = self.graph") : versions(CODE.python, "reversed_graph(graph)", "graph") });
    let many = false, turning = true, player = null, stop = () => {};
    const look = { at: AT, r: R, f: small ? 17 : 19, directed: true, name }, G = graph({ ...look, edges: SEVEN }), B = graph({ ...look, edges: turnedRound(SEVEN) });
    const place = (i) => X0 + BOX * (i + 0.5), now = () => (turning ? B : G);

    /* The real algorithm, with a picture after each step. `found` has the edges on which the present search has come to its
       nodes, and `closed` the number of components that are complete. */
    function run() {
      const n = 7, seen = new Set(), order = [], stack = [], F = [], comp = Array(n).fill(-1);
      let count = 0, found = [], pos = -1, back = 0, closed = 0;
      const snap = (p, more) => F.push({ p, order: [...order], stack: [...stack], seen: new Set(seen), comp: [...comp], found: [...found], count, pos, back, closed, ...more });
      snap("start", { hold: 1.8 });
      const visit = (v) => {
        seen.add(v); stack.push(v);
        snap("enter", { hold: seen.size < 3 ? 1.3 : 0.9 });
        for (const u of G.next[v]) if (!seen.has(u)) visit(u);
        stack.pop(); order.push(v);
        snap("finish", { fresh: v, hold: order.length < 3 ? 1.5 : 0.9 });
      };
      for (let v = 0; v < n; v++) if (!seen.has(v)) visit(v);
      seen.clear();
      order.reverse();
      back = 1;
      snap("reverse", { hold: 3.4 });
      back = 2;
      snap("turn", { hold: 3.4 });
      const next = now().next;
      for (const start of order) {
        pos++;
        if (comp[start] >= 0) { snap("skip", { hold: 0.9 }); continue; }
        found = [];
        comp[start] = count;
        snap("new", { hold: 1.6 });
        const find = (v, more) => { if (more.length) { found.push(...more.map((u) => [v, u])); snap("find", { hold: 1.1 }); } };
        if (FI) (function go(v) { for (const u of next[v]) if (comp[u] < 0) { comp[u] = count; find(v, [u]); go(u); } })(start);
        else for (const wait = [start]; wait.length;) { const v = wait.pop(), more = next[v].filter((u) => comp[u] < 0); for (const u of more) { comp[u] = count; wait.push(u); } find(v, more); }
        closed = ++count;
        snap("closed", { hold: count < 2 ? 3.4 : 2.4, last: range(n).filter((v) => comp[v] === count - 1) });
      }
      snap("end");
      return F;
    }
    function draw(f, instant) {
      stop();
      if (many) { drawMany(f, instant); return; }
      if (f.p === "turn" && turning && !instant) stop = during(1.15, (u) => paint(f, true, u)); else paint(f, instant, f.back > 1 && turning ? 1 : 0);
      if (!instant && f.p === "closed") { areas(f, 0.1, 1); board.clock(0); board.clock(1, 0.7); } else areas(f, 0, 0);
      program.set(...(FI ? { start: ["start"], enter: ["enter1"], finish: ["finish"], reverse: ["reverse"], turn: ["turn"], new: ["new"], find: ["enter2"], closed: ["closed"], skip: ["skip"], end: ["end"] }
        : { start: ["order"], enter: ["order"], finish: ["order"], reverse: ["reverse"], turn: ["turn", "ready"], new: ["new"], find: ["find"], closed: ["closed"], skip: ["skip"], end: ["end"] })[f.p]);
      ui.setCaption(say(f));
      show([[t("count", "count"), f.back ? f.count + (FI && (f.p === "new" || f.p === "find") ? 1 : 0) : "–"]]);
    }
    // The soft colour around the components that are complete. The newest one grows.
    function areas(f, from, to) {
      const old = f.p === "closed" ? f.closed - 1 : f.closed;
      pool.set(cover(AT, range(f.closed, (c) => range(7).filter((v) => f.comp[v] === c)), WALL + R + 2, (c) => c, (c) => (c < old ? [0, 0] : [from, to])));
    }
    function paint(f, instant, turn) {
      const L = [], N = turn === 1 ? B : G, moving = turn > 0 && turn < 1, part = f.back ? 2 : 1, top = f.stack[f.stack.length - 1], done = f.p === "end", home = (v) => f.comp[v] >= 0 && f.comp[v] < f.closed;
      const inner = (a, b) => f.comp[a] >= 0 && f.comp[a] === f.comp[b] && home(a), own = f.count - (f.p === "closed" ? 1 : 0);
      L.push(...(moving ? G : N).edges((e, a, b) => (inner(a, b) ? { c: `${KINDS[f.comp[a]]} is-bold`, g: 0 } : { o: part === 2 && home(a) && home(b) && !done ? 0.45 : 1 }), moving ? turn : 0));
      if (!moving) L.push(...N.drift((e, a, b) => (inner(a, b) || (part === 2 && home(a)) ? false : { o: 0.9 })));
      if (part === 1) L.push(...G.way("w", f.stack.slice(1).map((b, i) => [f.stack[i], b]), { g: 0.15 }));
      // The edges of the present search, and a wall where an edge leads into a component that is complete.
      if (["new", "find", "closed"].includes(f.p)) L.push(...N.way(`s${own}-`, f.found, { c: `${KINDS[own]} is-bold is-flow`, g: 0.2, time: 0.45 }));
      if (part === 2 && !moving && !done) for (const [a, b] of N === B ? turnedRound(SEVEN) : SEVEN) if (home(b) && !home(a) && f.comp[a] !== f.comp[b]) {
        const [x, y] = AT[b], d = Math.hypot(AT[a][0] - x, AT[a][1] - y), ux = (AT[a][0] - x) / d, uy = (AT[a][1] - y) / d, X = x + WALL * ux, Y = y + WALL * uy, s = small ? 9 : 11;
        L.push({ k: `wall${a}-${b}`, t: "line", x: X - s * uy, y: Y + s * ux, x2: X + s * uy, y2: Y - s * ux, c: "is-bad is-wide", start: [X, Y, X, Y], g: 0.15, time: 0.3, delay: instant || f.p !== "closed" ? 0 : 0.5 });
      }
      L.push(...G.nodes((v) => { const c = f.comp[v], here = part === 2 && f.pos >= 0 && f.order[f.pos] === v && !done; return { c: part === 1 ? (v === top ? "is-cur is-f" : f.stack.includes(v) ? "is-cur" : f.order.includes(v) ? "is-done" : "") : c < 0 ? "" : `${KINDS[c]} ${here && f.p !== "skip" ? "is-f" : ""}`, g: part === 1 ? (f.stack.includes(v) ? 0.22 : 0) : here ? 0.2 : 0, delay: instant ? 0 : f.p === "enter" && v === top && f.stack.length > 1 || f.p === "find" && f.found.some(([, u]) => u === v) ? 0.3 : 0 }; }));
      if (!FI && part === 2) AT.forEach((q, v) => { if (f.comp[v] >= 0) L.push(badge(`b${v}`, q, R, f.comp[v], { ...(v === 6 ? { x: q[0] + 0.82 * R } : {}), c: KINDS[f.comp[v]], delay: instant ? 0 : f.p === "find" ? 0.35 : 0 })); });
      L.push({ k: `name${turn === 1 ? 2 : 1}`, t: "text", x: W - 8, y: 13, s: FI ? (turn === 1 ? "self.reverse" : "self.graph") : turn === 1 ? "backwards" : "graph", a: "end", f: small ? 13 : 14, c: "is-code" });

      // The list. After the first part, it turns round as well.
      L.push({ k: "on", t: "text", x: X0 - 12, y: ROW, s: "order", a: "end", f: small ? 13 : 14, c: "is-code" });
      range(7, (i) => L.push({ k: `s${i}`, t: "cell", x: place(i), y: ROW, w: BOX - 5, h: BOX - 7, r: 8, c: "is-slot", g: 0, z: 0 }));
      f.order.forEach((v, i) => L.push({ k: `o${v}`, t: "cell", x: place(i), y: ROW, w: BOX - 5, h: BOX - 7, r: 8, s: name(v), f: small ? 16 : 17, c: part === 1 ? "is-done" : f.comp[v] >= 0 ? KINDS[f.comp[v]] : f.p === "reverse" || f.p === "turn" ? (i ? "is-done" : "is-done is-f") : "", o: part === 2 && i < f.pos && !done ? 0.5 : 1, g: 0, z: 0.5, ...(v === f.fresh ? { start: [...AT[v], 2 * R, 2 * R], time: 0.55, ease: "io", hop: 8 } : f.p === "reverse" ? { time: 0.95, ease: "io", hop: 7 * (3 - i) } : { time: 0.3 }) }));
      if (f.pos >= 0 && !done) L.push({ k: "ptr", t: "line", x: place(f.pos), y: ROW + BOX / 2 + 13, x2: place(f.pos), y2: ROW + BOX / 2 - 2, head: 8, c: "is-cur", time: 0.3 }, { k: "ptn", t: "text", x: place(f.pos), y: ROW + BOX / 2 + 23, s: t("start", "node"), f: small ? 12.5 : 13.5, c: "is-code is-cur", time: 0.3 });
      if (!FI) {
        const given = part === 2 && f.p !== "reverse";
        L.push({ k: "cn", t: "text", x: X0 - 12, y: LOW, s: "component", a: "end", f: small ? 13 : 14, c: "is-code", o: given ? 1 : 0.45 });
        range(7, (v) => { const c = f.comp[v]; L.push({ k: `c${v}`, t: "cell", x: place(v), y: LOW, w: BOX - 5, h: BOX - 7, r: 8, s: given ? num(c) : "", f: small ? 16 : 17, c: !given ? "is-slot" : c < 0 ? "is-ghost" : KINDS[c], sub: v, g: 0, z: given && c >= 0 ? 0.5 : 0, delay: instant ? 0 : f.p === "find" ? 0.35 : 0 }); });
      }
      board.draw(L, instant);
    }
    const arrow = ([a, b]) => `${name(a)} → ${name(b)}`;
    function sayMany(f) {
      if (f.p === "start" || f.p === "first" || f.p === "listed") return "The first search goes through the whole graph. The bars below are the nodes in the order in which they're finished.";
      if (f.p === "turn") return turning ? "We turn round the list and all of the edges." : "We turn round the list, while the edges stay as they are.";
      if (f.wrong) return `Since the edges weren't turned round, the searches only find ${f.count} groups, the largest of which has ${f.most} nodes. But the graph has ${net.size.length} components, none of which has more than ${Math.max(...net.size)} nodes.`;
      if (f.p === "done") return `There are ${f.count} components. ${f.groups} of them have two or more nodes, while every grey node is a component of its own.`;
      return "Every search of the second part finds one component. The program then moves on to the next node in the list that doesn't have one yet.";
    }
    function say(f) {
      const first = name(f.order[f.pos] ?? f.order[0]);
      if (f.p === "start") return t("The first search gives us the order in which the nodes are finished.", "Ensimmäinen vaihe selvittää, missä järjestyksessä solmujen käsittely päättyy.");
      if (f.p === "enter" || f.p === "finish") return t("The search follows the edges as far as it can. When a node is finished, it goes to the end of the list.", "Syvyyshaku etenee kaaria pitkin niin pitkälle kuin mahdollista. Kun solmun käsittely päättyy, solmu lisätään listan loppuun.");
      if (f.p === "reverse") return t(`Node ${first} was finished last, which means that **no edge leads into its component** from another one. We turn the list round and start with this node.`, `Solmu ${first} lisättiin listalle viimeisenä, joten sen komponenttiin **ei johda kaaria** muista komponenteista. Nyt lista käännetään, ja solmu ${first} on listalla ensimmäisenä.`);
      if (f.p === "turn") return turning ? t(`We also turn round all of the edges. The components remain the same, but **no edge leaves the component** of node ${first} any more.`, `Toinen vaihe käyttää **käänteistä verkkoa**. Komponentit ovat samat, mutta solmun ${first} komponentista ei enää lähde kaaria muihin komponentteihin.`) : t(`This time, the edges stay as they are, and we can still get from node ${first} to all of the others.`, `Kaaria ei käännetä, joten solmusta ${first} pääsee edelleen kaikkiin muihin solmuihin.`);
      if (f.p === "new" || f.p === "find") return t(f.count ? `Node ${first} doesn't have a component yet, and the next search starts from there.` : `Node ${first} doesn't have a component yet, so we start a search from there. Everything that it finds gets the number 0.`, `Solmussa ${first} ei ole vielä käyty, joten siitä alkaa uusi haku. ${turning ? "Kaikki sen löytämät solmut kuuluvat samaan komponenttiin." : "Se käy läpi kaikki solmut, joihin solmusta pääsee."}`);
      if (f.p === "skip") return t("The next node in the list already has a component.", `Solmussa ${first} on jo käyty, joten siirrytään seuraavaan solmuun.`);
      if (f.p === "closed") {
        const c = f.count - 1, own = (v) => f.comp[v] === c, E = (turning ? turnedRound(SEVEN) : SEVEN), into = E.filter(([a, b]) => own(b) && f.comp[a] < 0), out = E.filter(([a, b]) => own(a) && !own(b)), who = list(f.last.map(name)), more = f.last.length > 1;
        if (!turning) return t("Since the edges weren't turned round, the search also gets from one component into the others. **All nodes receive the same number.**", "Kun kaaria ei käännetä, haku pääsee komponentista toiseen. Siksi **kaikki solmut** tulevat samaan komponenttiin.");
        if (!c) return t(`The search has found the nodes ${who}. The edges ${list(into.map(arrow))} now lead into this component, and **there's no way out of it**.`, `Haku löysi solmut ${who}. Kaaret ${list(into.map(arrow))} johtavat nyt tähän komponenttiin, joten **siitä ei pääse muualle**.`);
        const ends = [...new Set(out.map((e) => e[1]))].sort((a, b) => a - b), two = out.length > 1;
        return t(`${more ? `The nodes ${who} are the next component.` : `Node ${who} is a component of its own.`} From there, we only get to ${ends.length > 1 ? "nodes that already have" : "a node that already has"} a component.`, `${more ? `Solmut ${who} muodostavat seuraavan komponentin.` : `Solmu ${who} on yksinään komponentti.`} ${two ? "Siitä lähtee kaaria" : "Siitä lähtee kaari"} ${ends.length > 1 ? "solmuihin" : "solmuun"} ${list(ends.map(name))}, mutta ${ends.length > 1 ? "niissä" : "siinä"} on jo käyty.`);
      }
      return turning ? t("The list now contains the component of every node. For this, each of the two searches has looked at every edge only once.", "Verkossa on neljä vahvasti yhtenäistä komponenttia. Kumpikin haku käy läpi jokaisen kaaren vain kerran.") : t("This result is wrong: the graph has four strongly connected components.", "Tulos on väärä, koska verkossa on neljä vahvasti yhtenäistä komponenttia.");
    }

    /* 300 nodes. An edge is a thin line with a thick end, and the list is a row of 300 small bars. Some of the edges go in
       both directions, because otherwise nearly all components would be single nodes. */
    const N = 300, PAD = small ? 8 : 12, FLOOR = H - (small ? 74 : 80), BX = small ? 58 : 66, BW = W - BX - PAD, BY = H - 46, KIND = ["var(--vz-edge)", "var(--vz-cur)", "var(--vz-done)", ...[0, 1, 2, 3, 5, 6].map((k) => `var(--vz-c${k})`), "var(--fg-mute)"];
    let net = null, web = null, bars = null, dots = null, seed = 3;
    function plant() {
      const rand = rng(seed), at = [], links = [];
      while (at.length < N) {      // the best of twelve places is the one that is farthest from the others
        let best = null, most = -1;
        range(12, () => { const p = [PAD + (W - 2 * PAD) * rand(), PAD + (FLOOR - 2 * PAD) * rand()], d = Math.min(1e9, ...at.map((q) => (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2)); if (d > most) { most = d; best = p; } });
        at.push(best);
      }
      const far = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
      for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) {      // two nodes are neighbours if no other one is between them
        const d = far(at[a], at[b]), m = [(at[a][0] + at[b][0]) / 2, (at[a][1] + at[b][1]) / 2];
        if (d < 3600 && at.every((q, i) => i === a || i === b || 4 * far(q, m) >= d)) links.push([a, b]);
      }
      for (;;) {
        const edges = shuffle([...links], rand).slice(0, 410).flatMap(([a, b]) => { const u = rand(); return u < 0.25 ? [[a, b], [b, a]] : u < 0.625 ? [[a, b]] : [[b, a]]; }), next = range(N, () => []);
        for (const [a, b] of edges) next[a].push(b);
        const C = components(next), size = C.groups.map((g) => g.length), big = Math.max(...size);
        if (big < 55 || big > 120 || size.filter((q) => q > 1).length < 22) continue;
        return { at, edges, next, back: C.back, links, size };
      }
    }
    // The groups that the searches in the second part find, if they go along the edges `way`. The largest one has the first colour, groups that are close to each other have different ones, and single nodes are grey.
    function groupsOf(order, way) {
      const comp = Array(N).fill(-1), size = [], by = [], used = Array(6).fill(0), tone = [];
      for (const start of order) {
        if (comp[start] >= 0) continue;
        const wait = [start], c = size.length;
        size.push(1); comp[start] = c;
        while (wait.length) for (const u of way[wait.pop()]) if (comp[u] < 0) { comp[u] = c; size[c]++; wait.push(u); }
      }
      range(size.length, (c) => { by[c] = new Set(); tone[c] = size[c] < 2 ? 9 : -1; });
      for (const [a, b] of net.links) { by[comp[a]].add(comp[b]); by[comp[b]].add(comp[a]); }
      range(size.length).filter((c) => size[c] > 1).sort((a, b) => size[b] - size[a]).forEach((c, i) => {
        const free = range(5, (q) => q + 1).filter((q) => ![...by[c]].some((o) => tone[o] === q + 3)), best = i ? (free.length ? free : [1]).reduce((a, b) => (used[b] < used[a] ? b : a)) : 0;
        used[best]++;
        tone[c] = best + 3;
      });
      return { comp, size, tone };
    }
    function runMany() {
      if (!net) net = plant();
      const { next, size } = net, state = Array(N).fill(0), order = [], stack = [], F = [], SHORT = 0.075;
      let events = 0, count = 0, most = 0;
      const snap = (p, more) => F.push({ p, state: [...state], order: [...order], stack: [...stack], pos: -1, count, most, hold: SHORT, ...more });
      snap("start", { hold: 1.2 });
      const visit = (v) => {
        state[v] = 1; stack.push(v);
        if (++events % 6 === 0) snap("first");
        for (const u of next[v]) if (!state[u]) visit(u);
        state[v] = 2; stack.pop(); order.push(v);
        if (++events % 6 === 0) snap("first");
      };
      for (let v = 0; v < N; v++) if (!state[v]) visit(v);
      snap("listed", { hold: 1.6 });
      order.reverse();
      snap("turn", { back: true, hold: 3 });
      state.fill(0);
      const way = turning ? net.back : next, all = groupsOf(order, way);
      let found = 0;
      net.comp = all.comp;
      order.forEach((start, pos) => {
        if (state[start]) return;
        const wait = [start];
        let own = 1;
        const give = (v) => { state[v] = all.tone[count]; if (++found % 3 === 0) snap("second", { back: true, pos }); };
        give(start);
        while (wait.length) for (const u of way[wait.pop()]) if (!state[u]) { give(u); own++; wait.push(u); }
        count++;
        most = Math.max(most, own);
        if (own > 40) snap("second", { back: true, pos, hold: 1.6, big: own });
      });
      snap("done", { back: true });
      F[F.length - 1].wrong = !turning;
      F[F.length - 1].groups = size.filter((q) => q > 1).length;
      return F;
    }
    function drawMany(f, instant) {
      if (f.p === "turn" && !instant) stop = during(1.5, (u) => paintMany(f, u)); else paintMany(f, 1, instant);
      show([["nodes", N], ["edges", net.edges.length], ["components", f.back ? f.count : "–"], ["largest one", f.back ? f.most : "–"]]);
      ui.setCaption(sayMany(f));
    }
    function paintMany(f, u, instant) {
      const { at, edges } = net, turned = turning && f.back ? (f.p === "turn" ? u : 1) : 0, ends = [[], []], kind = [[], []], path = new Set(f.stack.slice(1).map((b, i) => `${f.stack[i]},${b}`)), dot = small ? 3.4 : 4.4;
      const c = Math.cos(Math.PI * turned), s = Math.sin(Math.PI * turned), z = 1 - 0.3 * s;
      for (const [a, b] of edges) {
        const [x1, y1] = at[a], [x2, y2] = at[b], mx = (x1 + x2) / 2, my = (y1 + y2) / 2, d = Math.hypot(x2 - x1, y2 - y1), h = Math.max(3, d / 2 - dot - 1), ux = (x2 - x1) / d, uy = (y2 - y1) / d, vx = (ux * c - uy * s) * z, vy = (ux * s + uy * c) * z, k = Math.min(small ? 4.5 : 6, h);
        const own = path.has(`${a},${b}`) ? 1 : f.back && f.state[a] > 2 && f.state[a] < 9 && f.state[a] === f.state[b] && net.comp[a] === net.comp[b] ? f.state[a] : 0;
        ends[0].push(mx - h * vx, my - h * vy, mx + h * vx, my + h * vy);
        ends[1].push(mx + (h - k) * vx, my + (h - k) * vy, mx + h * vx, my + h * vy);
        kind[0].push(2 * own);
        kind[1].push(2 * own + 1);
      }
      web.set({ ends: ends.flat(), kind: kind.flat() });
      dots.set({ x: at.map((p) => p[0] / W), y: at.map((p) => p[1] / H), c: [...f.state], size: f.state.map((q, v) => (q === 1 ? 1.25 : q === 0 ? 0.85 : 1) * (v === f.stack[f.stack.length - 1] ? 1.5 : 1)) }, { time: 0.18, instant });
      // The bars turn like a stick around the middle of the list.
      const flip = f.p === "turn" ? u : 1, w = BW / N, mid = BX + BW / 2, E = [], K = [];
      f.order.forEach((v, i) => { const from = f.p === "turn" ? N - 1 - i : i, x0 = BX + w * (from + 0.5) - mid, x = f.p === "turn" ? x0 * Math.cos(Math.PI * flip) : x0, y = f.p === "turn" ? 0.07 * x0 * Math.sin(Math.PI * flip) : 0; E.push(mid + x, BY + y - 11, mid + x, BY + y + 11); K.push(f.back && f.p !== "turn" ? f.state[v] : 2); });
      bars.set({ ends: E, kind: K });
      const L = [{ k: "on", t: "text", x: BX - 10, y: BY, s: "order", a: "end", f: small ? 13 : 14, c: "is-code" }, { k: "base", t: "line", x: BX, y: BY + 16, x2: BX + BW, y2: BY + 16, c: "is-axis" }];
      if (f.pos >= 0) { const x = BX + w * (f.pos + 0.5); L.push({ k: "ptr", t: "line", x, y: BY + 34, x2: x, y2: BY + 18, head: 8, c: "is-cur", time: 0.06 }); }
      board.draw(L, instant);
    }
    function open() {
      ui.side.style.display = many ? "none" : "";
      const code = ui.head.querySelector(".code-switch");
      if (code) code.style.display = many ? "none" : "";
      fresh.hidden = !many;
      stop();
      if (many && !web) {
        web = new Lines(board, KIND.flatMap((c, i) => [[i ? c : `color-mix(in srgb, ${c} 62%, transparent)`, i ? 1.5 : 1.1], [c, small ? 2.8 : 3.6]]), { light: 0 });
        bars = new Lines(board, KIND.map((c) => [c, small ? BW / N + 0.25 : 1.5]), { light: 0 });
        dots = new Points(board, [0, 0, W, H], { palette: KIND, size: small ? 6.4 : 8.4, under: true });
      }
      pool.set([]);
      if (!many && web) { web.set({ ends: [], kind: [] }); bars.set({ ends: [], kind: [] }); dots.clear(); }
      board.draw([], true);
      replay(player, many ? runMany() : run());
    }
    const T = tools(ui);
    T.toggle(t("Edges", "Kaaret"), [["yes", t("turned round", "käännetty")], ["no", t("not turned round", "ei käännetty")]], "yes", (v) => {
      turning = v === "yes";
      program.show(v);
      const F = many ? runMany() : run(), at = F.findIndex((f) => f.p === "turn");
      swap(player, F, reduced.matches ? F.length - 1 : at);
      if (!reduced.matches) player.play();
    });
    const fresh = T.button("Another graph", () => { if (!many) return; seed += 7; net = null; replay(player, runMany()); });
    fresh.hidden = true;
    player = film(fig, run(), 760, draw, (f) => (many ? sayMany : say)(f));
    inPython(() => draw(player.frames[player.i], true));
    player.playWhenVisible();
  });

  /* ------------------------------------------------ the names on a map */
  // The lines of a small map: contour lines, a river and a lake. All places are from 0 to 1.
  function country(W, H) {
    const hills = [[0.13, 0.22, 0.17, 1], [0.9, 0.3, 0.15, 0.85], [0.74, 0.92, 0.17, 0.9], [0.2, 0.86, 0.17, 0.95], [0.4, 0.06, 0.12, 0.5], [0.52, 0.8, 0.1, 0.3], [0.34, 0.5, 0.09, 0.16], [0.86, 0.62, 0.09, 0.2]], size = Math.min(W, H);
    const river = [[0.7, 5 / H], [0.715, 0.1], [0.69, 0.22], [0.7, 0.33], [0.62, 0.43], [0.52, 0.53], [0.46, 0.64], [0.465, 0.78], [0.44, 0.9], [0.455, 1 - 5 / H]], lake = [[0.5, 0.52, 0.56, 0.49, 0.15], [0.56, 0.49, 0.62, 0.45, 0.115]];
    const high = (x, y) => hills.reduce((s, [a, b, r, z]) => s + z * Math.exp(-((x - a * W) ** 2 + (y - b * H) ** 2) / (2 * (r * (W + H) / 2) ** 2)), 0);
    const thin = [], thick = [], water = [], STEP = 7, LEVEL = 0.13;
    for (let y = 0; y < H; y += STEP) for (let x = 0; x < W; x += STEP) {      // the lines of the same height, cell by cell
      const X = Math.min(W, x + STEP), Y = Math.min(H, y + STEP), P = [[x, y], [X, y], [X, Y], [x, Y]], z = P.map((p) => high(...p));
      for (let l = 1; l * LEVEL < 1.3; l++) {
        const at = l * LEVEL, cut = [];
        range(4, (i) => { const j = (i + 1) % 4; if (z[i] < at !== z[j] < at) { const u = (at - z[i]) / (z[j] - z[i]); cut.push(P[i][0] + (P[j][0] - P[i][0]) * u, P[i][1] + (P[j][1] - P[i][1]) * u); } });
        for (let i = 0; i + 3 < cut.length; i += 4) (l % 4 ? thin : thick).push(cut.slice(i, i + 4));
      }
    }
    const spline = (p) => p.slice(1).flatMap((_, i) => range(8, (j) => { const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]], at = (u) => [0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u ** 3)); return [...at(j / 8), ...at((j + 1) / 8)]; }));
    for (const [x, y, x2, y2] of spline(river)) water.push([x * W, y * H, x2 * W, y2 * H, 6]);
    for (const [x, y, x2, y2, w] of lake) water.push([x * W, y * H, x2 * W, y2 * H, Math.round(w * size)]);
    return { thin, thick, water, wet: (x, y) => water.some(([x1, y1, x2, y2, w]) => { const dx = x2 - x1, dy = y2 - y1, u = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - x1 - u * dx, y - y1 - u * dy) < w / 2 + 9; }) };
  }

  /* Each name stands on the left or on the right side of its village (0 and 1, as in the chapter), and two names must not
     touch each other. If one side of a name covers one side of another name, the first choice forces the second name to
     its other side. So the choices are the nodes of a directed graph, and the program finds its components. */
  const TREES = "Maple Alder Linden Birch Cedar Rowan Hazel Elm Willow Oak Ash Pine Beech Larch Aspen Holly Spruce Poplar Juniper Walnut Olive Laurel Acacia Yew Cherry Plum".split(" ");
  register("map-labels", (fig) => {
    const small = narrow(fig), W = small ? 420 : 640, H = small ? 460 : 400, TALL = small ? 20 : 21, GAP = 8, DOT = 5, wide = (s) => Math.round((small ? 6.9 : 7.5) * s.length + (small ? 10 : 12));
    const PLACES = small ? [[339, 35], [85, 377], [81, 211], [325, 419], [83, 80], [160, 67], [270, 436], [228, 175], [177, 382], [334, 298], [223, 369], [284, 316], [231, 333], [169, 192], [313, 159], [258, 48], [170, 352], [80, 340]]
      : [[160, 206], [88, 369], [153, 58], [248, 76], [526, 206], [104, 197], [567, 87], [66, 39], [258, 343], [549, 333], [190, 240], [383, 316], [346, 78], [325, 324], [134, 225], [409, 98], [483, 330], [491, 84]];
    const ui = frame(fig, { title: "Names that don't cover each other", tabs: [["map", "The map"], ["graph", "The graph"]], tab: "map", onTab: (v) => { view = v; open(); } });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);

    // The land lies below everything else, and the signs above it. They are elements of the page, so that they can turn in space.
    const land = country(W, H), widths = [...new Set(land.water.map((q) => q[4]))], ink = (share) => `color-mix(in srgb, var(--fg) ${share}%, transparent)`, blue = (share) => `color-mix(in srgb, var(--vz-cur) ${share}%, var(--fig))`;
    const ground = new Lines(board, [[ink(8), 0.9], [ink(14), 1.1], ...widths.map((w) => [blue(42), w + 2]), ...widths.map((w) => [blue(17), w])], { light: 0 });
    const LAND = { ends: [...land.thin, ...land.thick, ...land.water.map((q) => q.slice(0, 4)), ...land.water.map((q) => q.slice(0, 4))].flat(), kind: [...land.thin.map(() => 0), ...land.thick.map(() => 1), ...land.water.map((q) => 2 + widths.indexOf(q[4])), ...land.water.map((q) => 2 + widths.length + widths.indexOf(q[4]))] };
    ground.set(LAND);
    const layer = document.createElement("div"), sheet = document.createElement("div");
    layer.className = "map-signs";
    layer.style.cssText = `--w:${W};--h:${H};--tall:${TALL};--f:${small ? 12.5 : 13}`;
    layer.setAttribute("aria-hidden", "true");
    layer.appendChild(sheet);
    board.wrap.appendChild(layer);

    let towns = [], arrows = [], marked = new Set(), first = -1, no = false, turnedOver = null, run = 0, seed = 1, still = false, view = "map";
    const calm = () => still || reduced.matches;
    const wait = (s) => new Promise((done) => setTimeout(done, 1000 * s));
    const box = (v, side) => { const { x, n } = towns[v]; return side ? [x - DOT, x + GAP + n] : [x - GAP - n, x + DOT]; };
    const hit = (a, side, b, other) => { if (Math.abs(towns[a].y - towns[b].y) >= TALL) return false; const [p, q] = box(a, side), [r, s] = box(b, other); return p < s && r < q; };
    const pairs = () => { const L = []; towns.forEach((p, a) => towns.forEach((q, b) => { if (a < b && hit(a, p.side, b, q.side)) L.push([a, b]); })); return L; };

    function plant(name, x, y, side = 1) {
      const signs = [0, 1].map((k) => { const el = document.createElement("div"); el.textContent = name; sheet.appendChild(el); el.dataset.side = k; return el; });
      const p = { name, x, y, side, n: wide(name), signs };
      towns.push(p);
      move(p);
      return p;
    }
    function move(p) { for (const el of p.signs) el.style.cssText = `--x:${p.x.toFixed(1)};--y:${p.y.toFixed(1)};--n:${p.n}`; }
    // The sign turns over like the page of a book: its old side rises up to the middle, and its new side comes down.
    function flip(v, side) {
      const p = towns[v], [old, now] = [p.signs[p.side], p.signs[side]], up = p.side ? -90 : 90;
      if (p.side === side) return;
      p.side = side;
      if (calm()) return;
      const turn = (deg) => ({ transform: `perspective(${small ? 280 : 330}px) rotateY(${deg}deg)`, visibility: "visible", zIndex: 5 });
      old.animate([turn(0), turn(up)], { duration: 230, easing: "cubic-bezier(.5,0,.9,.6)" });
      now.animate([{ visibility: "hidden" }, { visibility: "hidden" }], { duration: 230 });
      now.animate([turn(-up), turn(0)], { duration: 330, delay: 230, easing: "cubic-bezier(.1,.5,.3,1)" });
    }
    function draw(instant) {
      if (view !== "map") return [];
      const bad = pairs(), red = new Set(bad.flat()), L = [];
      towns.forEach((p, v) => p.signs.forEach((el, k) => { el.className = `map-sign ${k ? "is-right" : "is-left"} ${k === p.side ? "" : "is-away"} ${red.has(v) || (no && v === first) ? "is-bad" : marked.has(v) && !no ? "is-cur" : ""} ${v === first ? "is-f" : ""}`; }));
      L.push({ k: "frame", t: "area", x: 0.5, y: 0.5, w: W - 1, h: H - 1, r: 10, c: "is-line" });
      // An arrow is above its two villages. If there's another one on the way back, that one is below them.
      arrows.forEach(([a, b, bad2], i) => {
        const p = towns[a], q = towns[b], d = Math.hypot(q.x - p.x, q.y - p.y) || 1, ux = (q.x - p.x) / d, uy = (q.y - p.y) / d, low = ux < 0 && arrows.some(([p2, q2]) => p2 === b && q2 === a), bend = Math.min(26, 0.3 * d) * (ux < 0 && !low ? -1 : 1), qx = (p.x + q.x) / 2 + uy * bend * 1.6, qy = (p.y + q.y) / 2 - ux * bend * 1.6, l1 = Math.hypot(qx - p.x, qy - p.y), l2 = Math.hypot(q.x - qx, q.y - qy);
        L.push({ k: `a${run}-${i}`, t: "line", x: p.x + (9 * (qx - p.x)) / l1, y: p.y + (9 * (qy - p.y)) / l1, x2: q.x - (11 * (q.x - qx)) / l2, y2: q.y - (11 * (q.y - qy)) / l2, q: [qx, qy], head: 10, c: `${bad2 ? "is-bad" : "is-cur"} is-bold is-flow`, start: [p.x, p.y], time: 0.4, ease: "io", g: 0.2 });
      });
      towns.forEach((p, v) => L.push({ k: `d${v}`, t: "dot", x: p.x, y: p.y, r: 4.6, c: `is-f ${red.has(v) ? "is-bad" : marked.has(v) ? (no ? "is-bad" : "is-cur") : "is-town"}`, g: marked.has(v) ? 0.25 : 0, z: 0.3 }));
      towns.forEach((p, v) => { const [l, r] = box(v, p.side); L.push({ k: `s${v}`, t: "cell", x: (l + r) / 2, y: p.y, w: r - l, h: TALL, c: "is-pick is-bare", g: 0, z: 0, say: `${p.name}, name on the ${p.side ? "right" : "left"}${red.has(v) ? ", overlaps" : ""}` }); });
      towns.forEach((p, v) => L.push({ k: `v${v}`, t: "dot", x: p.x, y: p.y, r: 12, c: "is-grab is-bare", g: 0, z: 0, say: `village ${p.name}, ${Math.round(p.x)}, ${Math.round(p.y)}` }));
      board.draw(L, instant);
      const left = towns.filter((p) => !p.side).length;
      show([["names", towns.length], ["overlaps", bad.length, bad.length ? "is-bad" : "is-ok"], ["on the left", left], ["on the right", towns.length - left], ["turned over", turnedOver ?? "–"]]);
      return bad;
    }

    /* The graph of the choices. The nodes 0 to n - 1 are the sides on which the names are now, and node v + n is the other
       side of the name v. With this order, the rule of the chapter leaves a name where it is if nothing forces it. */
    function choices() {
      const n = towns.length, next = range(2 * n, () => []), side = (c) => (c < n ? towns[c].side : 1 - towns[c - n].side);
      for (let a = 0; a < 2 * n; a++) for (let b = 0; b < 2 * n; b++) if (a % n !== b % n && hit(a % n, side(a), b % n, side(b))) next[a].push((b + n) % (2 * n));
      return { n, next, side, other: (c) => (c + n) % (2 * n), C: components(next) };
    }
    // The shortest path from one choice to another one, or null.
    function way(next, a, b) {
      const from = new Map([[a, -1]]), path = [b];
      for (const v of from.keys()) for (const u of next[v]) if (!from.has(u)) from.set(u, v);
      if (!from.has(b)) return null;
      while (path[0] !== a) path.unshift(from.get(path[0]));
      return path;
    }
    const sideName = (s) => (s ? "right" : "left"), naming = (vs) => list(vs.map((v) => towns[v].name));

    // Turns over names one after the other. A step is [village, the pairs of villages on the way to it].
    async function turn(steps, after) {
      const own = run;
      turnedOver = 0;
      for (const [v, links] of steps) {
        if (links.length) { arrows = [...arrows, ...links.map(([a, b]) => [a, b, false])]; if (!calm()) { draw(false); await wait(0.34); if (own !== run) return; } }
        marked.add(v);
        flip(v, 1 - towns[v].side);
        turnedOver++;
        if (!calm()) { draw(false); await wait(0.42); if (own !== run) return; }
      }
      after();
    }
    // Chooses the sides of all names again.
    function settle(more) {
      stopAll();
      const G = choices(), { n, C } = G, comp = C.comp, stuck = range(n).filter((v) => comp[v] === comp[v + n]);
      if (stuck.length) { dead(G, stuck); return; }
      const wrong = range(n).filter((v) => comp[v] < comp[v + n]).sort((a, b) => comp[a + n] - comp[b + n]), steps = [], done = new Set();
      const go = (v, links) => { done.add(v); steps.push([v, links]); for (const u of wrong) if (!done.has(u) && hit(v, 1 - towns[v].side, u, towns[u].side)) go(u, [[v, u]]); };
      for (const v of wrong) if (!done.has(v)) go(v, []);
      turn(steps, async () => { const own = run; if (!calm() && steps.length) { await wait(0.6); if (own !== run) return; } arrows = []; marked.clear(); draw(false); ui.setCaption(more(steps.map((q) => q[0]))); });
    }
    // Two paths, from one side of a name to the other side and back.
    function dead(G, stuck) {
      const loops = stuck.map((v) => { const p = way(G.next, v, v + G.n), q = way(G.next, v + G.n, v); return { v, p, q, long: p.length + q.length }; }), { v, p, q } = loops.reduce((a, b) => (b.long < a.long ? b : a));
      const path = [...p, ...q.slice(1)].map((c) => c % G.n);
      arrows = path.slice(1).map((b, i) => [path[i], b, true]);
      marked = new Set(path);
      first = v;
      no = true;
      draw(false);
      ui.setCaption(`There's no solution any more. A path leads from “${towns[v].name} on the ${sideName(towns[v].side)}” to “${towns[v].name} on the ${sideName(1 - towns[v].side)}” and back again, which rules out **both sides**.`);
    }
    // The reader has clicked a name. It goes to its other side, and the path shows what this forces.
    async function force(v) {
      stopAll();
      const { n, next, side } = choices(), start = v + n, circle = way(next, start, v), own = run, name1 = towns[v].name, goal = sideName(1 - towns[v].side);
      first = v;
      if (!circle) {
        const from = new Map([[start, -1]]);
        for (const c of from.keys()) for (const u of next[c]) if (!from.has(u)) from.set(u, c);
        const back = (c) => { const up = from.get(c); return up < 0 ? [] : [...(up < n ? back(up) : []), [up % n, c % n]]; }, steps = [...from.keys()].filter((c) => c >= n).map((c) => [c - n, back(c)]);
        turn(steps, () => { draw(false); const others = steps.slice(1).map((q) => q[0]); ui.setCaption(others.length ? `${name1} is on the ${goal} now. This has forced ${plural(others.length, "other name")} to turn over: ${naming(others)}.` : `${name1} is on the ${goal} now, and none of the other names had to turn over.`); });
        return;
      }
      // The path comes back to the name, but to its other side. Everything on it turns over, and then back again.
      const before = towns.map((p) => p.side), path = circle.map((c) => c % n);
      turnedOver = 0;
      if (!calm()) for (let i = 0; i < path.length - 1; i++) {
        if (i) { arrows = [...arrows, [path[i - 1], path[i], true]]; draw(false); await wait(0.36); if (own !== run) return; }
        marked.add(path[i]);
        flip(path[i], side(circle[i]));
        draw(false);
        await wait(0.45);
        if (own !== run) return;
      }
      arrows = path.slice(1).map((b, i) => [path[i], b, true]);
      marked = new Set(path);
      no = true;
      draw(false);
      ui.setCaption(`${name1} can't be on the ${goal}. By way of ${naming([...new Set(path.slice(1, -1))])}, this choice would force the name to be on the ${sideName(before[v])}.`);
      if (!calm()) { await wait(1.3); if (own !== run) return; }
      before.forEach((s, u) => flip(u, s));
      draw(false);
    }
    function stopAll() { run++; arrows = []; marked = new Set(); first = -1; no = false; }
    function reset() {
      stopAll();
      for (const p of towns) p.signs.forEach((el) => el.remove());
      towns = [];
      turnedOver = null;
      more.disabled = false;
      PLACES.forEach(([x, y], i) => plant(TREES[i], x, y));
      draw(true);
      ui.setCaption("All of the names are on the right side of their villages, with some of them covering each other.");
    }
    const solved = (turned) => (turned.length ? `${plural(turned.length, "name has", "names have")} turned over, and none of them overlap any more. A click moves a name to its other side, which can force others to do the same.` : "None of the names overlap, and everything can stay as it is.");
    function choose() { settle(solved); }
    const point = (c) => { if (player.i < 2) player.go(4); node = c; drawChoices(player.frames[player.i], false); };
    board.pick((key) => { const v = +key.slice(1); if (view === "map") force(v); else { player.pause(); point(v === node ? -1 : v); } });
    board.hover((key, moved = true) => { if (view === "graph" && moved && key[0] === "n" && player.i > 1 && +key.slice(1) !== node) { player.pause(); point(+key.slice(1)); } });
    let held = null;
    board.drag((key, x, y, phase) => {
      const p = towns[+key.slice(1)];
      if (!p) return;
      if (phase === "start") { stopAll(); held = [p.x - x, p.y - y]; }
      p.x = Math.max(p.n + GAP + 4, Math.min(W - p.n - GAP - 4, x + held[0]));
      p.y = Math.max(TALL / 2 + 3, Math.min(H - TALL / 2 - 3, y + held[1]));
      move(p);
      const bad = draw(true);
      if (phase === "end") settle((turned) => (turned.length ? `${plural(turned.length, "name has", "names have")} turned over, and none of them overlap any more.` : "None of the names had to turn over."));
      else ui.setCaption(bad.length ? `${plural(bad.length, "pair")} of names overlap${bad.length === 1 ? "s" : ""} here.` : "None of the names overlap here.");
    });
    const T = tools(ui);
    T.button("Choose the sides", choose);
    const more = T.button("Add a village", (b) => {
      const name1 = TREES[towns.length], n = wide(name1), rand = rng(100 + seed++);
      let best = null, most = -1;
      for (let i = 0; i < 60 && !(best && i > 14); i++) { const x = n + 14 + (W - 2 * n - 28) * rand(), y = 16 + (H - 32) * rand(), d = Math.min(...towns.map((p) => Math.hypot(p.x - x, 1.6 * (p.y - y)))); if (!land.wet(x, y) && d > most) { most = d; best = [Math.round(x), Math.round(y)]; } }
      stopAll();
      const messy = pairs().length > 0, p = plant(name1, ...best);
      if (!calm()) p.signs[1].animate([{ transform: "translateY(-26px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.2,.7,.3,1)" });
      b.disabled = towns.length === TREES.length;
      settle((turned) => `The new village is called ${name1}. ${turned.length ? `${plural(turned.length, "name has", "names have")} turned over${messy ? ", and none of them overlap any more" : " to make room for it"}.` : "None of the names had to turn over."}`);
    });
    T.button("Again", () => reset());

    /* The graph of the nine villages in the chapter. A row of the map stands above the part of the graph that belongs to it:
       `Maple*` is the name on the left side, and `*Maple` the one on the right side. */
    const NINE = [["Maple", 11, 0], ["Alder", 19, 0], ["Linden", 21, 0], ["Birch", 5, 1], ["Cedar", 10, 1], ["Rowan", 19, 1], ["Hazel", 15, 2], ["Elm", 23, 2], ["Willow", 25, 2]], CW = small ? 10 : 11.4, LANE = 140, TOP = 5;
    const columns = ([word, x], side) => (side ? [x, x + word.length + 1] : [x - word.length - 1, x]), overlap = (a, i, b, j) => { const [p, q] = columns(NINE[a], i), [r, l] = columns(NINE[b], j); return NINE[a][2] === NINE[b][2] && p <= l && r <= q; };
    const rules = [];
    range(9, (a) => range(9, (b) => [0, 1].forEach((i) => [0, 1].forEach((j) => { if (a !== b && overlap(a, i, b, j)) rules.push([2 * a + i, 2 * b + 1 - j]); }))));
    const PART = components(range(18, (c) => rules.filter((e) => e[0] === c).map((e) => e[1]))), chosen = (c) => PART.comp[c] > PART.comp[c ^ 1], word = (c) => (c % 2 ? `*${NINE[c >> 1][0]}` : `${NINE[c >> 1][0]}*`);
    /* Each component has a column, and the later ones are further to the right. If a column has two nodes, the upper one is in
       the row of its neighbour in the next column. An edge over two columns is an arc above or below the others. */
    const LOOK = [[[1], [3, 4], [5, 2], [0]], [[10], [8, 7], [6, 9], [11]], [[13], [15, 16], [17, 14], [12]]], COL = small ? [48, 156, 264, 372] : [86, 242, 398, 554], BOX = small ? [68, 25] : [84, 26], spot = [];
    LOOK.forEach((lane, y) => lane.forEach((group, x) => group.forEach((c, i) => { spot[c] = [COL[x], TOP + LANE * y + 84 + (group.length < 2 ? 0 : i ? 30 : -30)]; })));
    const N = graph({ at: spot, box: BOX, f: small ? 13 : 14.5, name: word, directed: true, edges: rules.map(([a, b]) => { const far = spot[b][0] - spot[a][0]; return [a, b, null, !far ? 9 : far < 1.5 * (COL[1] - COL[0]) ? 0 : a === LOOK[a < 6 ? 0 : 2][0][0] ? -35 : 35]; }) });
    // The rows of the map as in the text: a name that is written later covers the letters below it.
    const written = (sides) => NINE.map(([, , r], v) => { const [from] = columns(NINE[v], sides[v]), own = [...word(2 * v + sides[v])].map((z, i) => (NINE.some((q, u) => u > v && q[2] === r && (([p, l]) => from + i >= p && from + i < l + (sides[u] ? 0 : 1))(columns(q, sides[u]))) ? " " : z)); return { from: from + (sides[v] ? 0 : 1), text: own.join("").trimEnd() }; });
    let node = -1, player = null;
    function drawChoices(f, instant) {
      if (view !== "graph") return;
      const L = [], X = (W - 32 * CW) / 2, y = (r) => TOP + LANE * r + 13, late = f.p === "choice", reach = node < 0 ? null : steps({ at: spot, next: N.next }, node), bad = reach && reach[node ^ 1] >= 0 ? way(N.next, node, node ^ 1) : null, on = (c) => (bad ? bad.includes(c) : reach ? reach[c] >= 0 : false);
      const sides = NINE.map((_, v) => (late && chosen(2 * v) ? 0 : 1));
      written(sides).forEach(({ from, text }, v) => { const r = NINE[v][2]; L.push({ k: `m${v}`, t: "text", x: X + CW * from, y: y(r), a: "start", s: text, f: CW / 0.6, c: `is-code ${late && !sides[v] ? "is-cur" : "is-strong"}`, time: 0.7, ease: "io", delay: instant || !late ? 0 : 0.35 * r + 0.05 * v }); });
      if (f.p !== "map") {
        if (f.p !== "nodes") L.push(...N.edges((e, a, b) => ({ o: reach ? 0.3 : late && !chosen(a) ? 0.4 : 1, ...(f.p === "edges" ? { start: [...spot[a]], time: 0.7, delay: instant ? 0 : 0.03 * e } : {}), c: late && !reach && chosen(a) && chosen(b) ? "is-ok" : "" })));
        if (bad) L.push(...N.way(`w${node}-`, bad, (i) => ({ c: "is-bad is-bold is-flow", delay: instant ? 0 : 0.35 * i, g: 0.2 })));
        else if (reach) L.push(...N.way(`w${node}-`, rules.filter(([a]) => reach[a] >= 0), (i, a) => ({ c: "is-cur is-bold is-flow", delay: instant ? 0 : 0.35 * reach[a], g: 0.2 })));
        L.push(...N.nodes((c) => ({ c: `is-mono is-pick ${on(c) ? (bad ? "is-bad" : "is-cur") : late && chosen(c) ? "is-ok" : ""} ${c === node ? "is-f" : ""}`, o: (reach && !on(c)) || (late && !chosen(c) && !on(c)) ? 0.55 : 1, ...(f.p === "nodes" ? { start: [X + CW * NINE[c >> 1][1], y(NINE[c >> 1][2]), 20, 20], time: 0.7, delay: instant ? 0 : 0.04 * c } : {}), say: `${NINE[c >> 1][0]} on the ${sideName(c % 2)}` })));
        // Each component has one number, between its two nodes or at the corner of its only one.
        if (f.p === "parts" || late) LOOK.flat().forEach((group) => { const [c, d] = group, [x, y0] = spot[c], lit = group.some(on); L.push(badge(`p${PART.comp[c]}`, spot[c], 0, PART.comp[c], { x: d == null ? x - BOX[0] / 2 + 1 : x - (small ? 26 : 33), y: d == null ? y0 - BOX[1] / 2 - 2 : (y0 + spot[d][1]) / 2, w: 22, c: lit ? (bad ? "is-bad" : "is-cur") : late && chosen(c) ? "is-ok" : "is-done", o: (reach && !lit) || (late && !chosen(c) && !lit) ? 0.55 : 1 })); });
      }
      board.draw(L, instant);
      show([["nodes", 18], ["edges", rules.length], ["components", f.p === "parts" || late ? PART.count : "–"]]);
      ui.setCaption(bad ? `A path leads from ${word(node)} to ${word(node ^ 1)}: ${bad.map(word).join(" → ")}. This means that ${NINE[node >> 1][0]} **can't be on the ${sideName(node % 2)}**.`
        : reach ? `${word(node)} forces ${reach.some((d) => d > 0) ? list(range(18).filter((c) => reach[c] > 0).map(word)) : "nothing else"}. Since there's no path to ${word(node ^ 1)}, this side is possible.`
        : STORY.find((q) => q.p === f.p).cap);
    }
    const STORY = [
      { p: "map", hold: 1.3, cap: "This is the map from the text, with all of the names on the right side. The star is the village: *Maple is on the right side of its village, and Maple* on the left side." },
      { p: "nodes", hold: 1, cap: "Every village gets two nodes, one for each side of its name." },
      { p: "edges", hold: 1.6, cap: "*Maple and Alder* would cover each other. Therefore, *Maple forces *Alder, and Alder* forces Maple*. Every such pair gives us two edges." },
      { p: "parts", hold: 1.7, cap: "The nodes are now in the order of their components. The small numbers come from the function `components`, and no edge ever leads to a smaller number." },
      { p: "choice", hold: 1, cap: "For every village, the program chooses the side whose **component comes later**. In this case, these are the two columns on the right, and no edge leads out of them." },
    ];
    function open() {
      stopAll();
      node = -1;
      layer.hidden = view !== "map";
      T.box.hidden = view !== "map";
      player.bar.hidden = view === "map";
      board.draw([], true);
      board.size(W, view === "map" ? H : TOP + 3 * LANE + 2);
      ground.set(view === "map" ? LAND : { ends: [], kind: [] });
      if (view === "map") { player.pause(); reset(); } else replay(player, STORY);
    }
    player = film(fig, STORY, 2400, drawChoices);
    player.touched = true;
    player.bar.hidden = true;
    reset();
    V.onPaper(() => { if (view === "map" && pairs().length) { still = true; choose(); still = false; } });
    onView(fig, async () => { const own = run; await wait(1.4); if (own === run && view === "map" && !reduced.matches) choose(); });
  });
})();
