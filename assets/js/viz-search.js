/* Figures for chapter 8: neighbours and paths, depth-first and breadth-first search, components, shortest paths, a maze,
   and the sliding puzzle. Each of them runs the algorithm of the chapter. All except the puzzle are also on Finnish pages.
   There the nodes have the numbers 1 to n, and here 0 to n - 1, so each name of a node comes from `name`. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, reduced } = V;
  const { Board, Pool, Program, graph, t, tools, facts, film, swap, plural, range, num, pointer, Lines, rng, ramp, replay, Points, comma, onView, workerStage } = V.kit;
  const LABYRINTH_WORKER = new URL("labyrinth-worker.js?v=789b1c7b42", document.currentScript.src).href;

  const name = (v) => t(v, v + 1);
  const and = t("and", "ja");
  const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${and} ${xs[xs.length - 1]}`);
  const sorted = (xs) => [...xs].sort((a, b) => a - b);
  // The names of the start and the end of a way, which the reader can drag. Small letters look too low in the middle of a box.
  const flag = (k, x, y) => {
    const first = k === "start", c = `is-grab ${first ? "is-cur" : "is-ok"}`;
    return [{ k, t: "cell", x, y, w: 46, h: 20, r: 7, c, g: 0.03, z: 1.2, say: first ? t("the start, can be moved", "alku, voi siirtää") : t("the end, can be moved", "loppu, voi siirtää") }, { k: `${k}-t`, t: "text", x, y: y - 1, s: first ? t("start", "alku") : t("end", "loppu"), f: 12.5, c: "is-strong" }];
  };
  const narrow = (fig) => fig.clientWidth < 560;

  // The graph of the chapter. The order of its edges is the order of the neighbours in the lists.
  const EDGES = [[0, 1], [0, 2], [0, 3], [1, 3], [1, 4], [2, 3], [3, 4]];
  const five = (x, y, w, h, more) => graph({ at: [[x, y], [x + 0.57 * w, y], [x, y + h], [x + 0.57 * w, y + h], [x + w, y + h / 2]], edges: EDGES, name: (v) => String(name(v)), ...more });

  /* --------------------------------------------- neighbours and paths */
  register("graph", (fig, { mode }) => {
    if (mode === "connected") return connected(fig);
    if (mode === "plain") return bothWays(fig);
    const G = five(128, 62, 372, 152, { r: 25, f: 20 }), N = G.at.length, M = EDGES.length, Y = 306, KIND = [0, 1, 2, 3, 6];
    const PATHS = [[0, 1, 4], [0, 3, 4], [0, 2, 3, 4], [0, 2, 3, 1, 4]];
    const NEAR = [{ p: "all", hold: 1.6 }, { p: "edges", hold: 2.4 }, { p: "node", v: 0, hold: 2.6 }, { p: "sum" }], WAYS = PATHS.map((path) => ({ p: "path", path, hold: 1.1 + 0.32 * path.length }));
    const ui = frame(fig, {
      title: t("Nodes, edges and paths", "Miten solmut liittyvät toisiinsa?"),
      tabs: [["near", t("Neighbours", "Naapurit")], ["paths", t("Paths from 0 to 4", "Polut 1 → 5")]], tab: "near",
      onTab(key) { tab = key; player.touched = true; player.setFrames(key === "near" ? NEAR.slice(2) : WAYS); if (reduced.matches) player.go(0, true); else player.play(); },
    });
    const board = new Board(ui, 640, 344, { min: 470 });
    let tab = "near", player = null, own = null;      // `own` is the path that the reader makes
    const degree = (v) => G.next[v].length;
    // The place of the word "degree" is outside of the graph, where no edge goes.
    const beside = (v) => [G.at[v][0] + (v === 4 ? 36 : 0), G.at[v][1] + (v === 4 ? 0 : v < 2 ? -40 : 41), v === 4 ? "start" : "middle"];

    function draw(f, instant) {
      const L = [], v = f.p === "node" ? f.v : -1, path = f.path || [], sum = f.p === "sum", at = (i) => 0.42 * i;
      L.push(...G.edges(() => ({ o: f.p === "all" || f.p === "edges" ? 1 : 0.5 })));
      if (f.p === "edges") L.push(...G.way("e", EDGES, (i) => ({ delay: 0.14 * i })));
      if (v >= 0) L.push(...G.way("a", G.next[v].map((u) => [v, u]), (i) => ({ delay: instant ? 0 : 0.16 * i })));
      if (sum) for (let a = 0; a < N; a++) for (const b of G.next[a]) {      // each edge has two halves, one for each of its ends
        const l = G.line(a, b), [mx, my] = l.mid, d = Math.hypot(mx - l.x, my - l.y);
        L.push({ k: `h${a}-${b}`, t: "line", x: l.x, y: l.y, x2: mx - ((mx - l.x) / d) * 3, y2: my - ((my - l.y) / d) * 3, c: `is-c${KIND[a]} is-wide`, start: [l.x, l.y], time: 0.6, ease: "io", g: 0.15 });
      }
      L.push(...G.way("p", path, (i) => ({ delay: instant ? 0 : at(i), time: 0.42 })));
      L.push(...G.nodes((u) => {
        const on = path.indexOf(u), end = on === 0 || (on > 0 && on === path.length - 1), here = u === v || end, lit = here || on > 0 || (v >= 0 && G.next[v].includes(u));
        return { c: `is-pick ${sum ? `is-c${KIND[u]}` : lit ? `is-cur${here ? " is-f" : ""}` : ""}`, g: here ? 0.3 : 0, z: lit ? 0.6 : 0.3, delay: instant || on < 1 ? 0 : at(on) - 0.1, say: `${t("node", "solmu")} ${name(u)}, ${t("degree", "aste")} ${degree(u)}` };
      }));
      for (let u = 0; u < N; u++) if (sum || u === v) { const [x, y, a] = beside(u); L.push({ k: `d${u}`, t: "text", x, y, a, s: `${t("degree", "aste")} ${degree(u)}`, f: 14, c: sum ? `is-c${KIND[u]}` : "is-cur" }); }
      if (f.wrong) { const [a, b] = f.wrong, l = G.line(a, b); L.push({ k: `x${a}-${b}`, t: "line", x: l.x, y: l.y, x2: l.x2, y2: l.y2, c: "is-bad is-bold is-dash", start: [l.x, l.y], time: 0.3 }); }
      // The row below: the edges, copies of the neighbours, the sum of the degrees, or the nodes of the path.
      const label = (text, x) => L.push({ k: `rn-${text}`, t: "text", x, y: Y, a: "end", s: text, f: 14, c: "is-strong" });
      if (f.p === "all" || f.p === "edges") {
        label(t("edges", "kaaret"), 106);
        EDGES.forEach(([a, b], i) => { const [x, y] = G.line(a, b).mid; L.push({ k: `re${i}`, t: "cell", x: 146 + 67 * i, y: Y, w: 58, h: 36, r: 9, s: `${name(a)}–${name(b)}`, f: 16, c: f.p === "edges" ? "is-cur" : "", start: [x, y], time: 0.5, ease: "io", delay: instant ? 0 : 0.14 * i, g: 0.05, z: 0.3 }); });
      } else if (v >= 0) {
        label(t(`neighbours of ${name(v)}`, `solmun ${name(v)} naapurit`), 262);
        G.next[v].forEach((u, i) => L.push({ k: `rv${v}-${u}`, t: "cell", x: 302 + 54 * i, y: Y, w: 44, h: 38, r: 9, s: String(name(u)), f: 18, c: "is-cur", start: G.at[u], time: 0.5, ease: "io", hop: 10, delay: instant ? 0 : 0.16 * i + 0.2, g: 0.05, z: 0.4 }));
      } else if (sum) {
        label(t("sum of the degrees", "asteiden summa"), 212);
        range(N).forEach((u) => {
          const [x, y] = beside(u), wait = instant ? 0 : 0.5 + 0.12 * u;
          L.push({ k: `rs${u}`, t: "cell", x: 250 + 58 * u, y: Y, w: 38, h: 38, r: 9, s: String(degree(u)), f: 18, c: `is-c${KIND[u]}`, start: [x, y], time: 0.5, ease: "io", delay: wait, g: 0.05, z: 0.4 }, { k: `rp${u}`, t: "text", x: 279 + 58 * u, y: Y, s: u < N - 1 ? "+" : "=", f: 18, c: "is-num", delay: wait });
        });
        L.push({ k: "rt", t: "cell", x: 548, y: Y, w: 52, h: 38, r: 9, s: String(2 * M), f: 18, c: "is-ok is-f", delay: instant ? 0 : 1.4, g: 0.1, z: 0.4 });
      } else if (path.length) {
        const x = (i) => 178 + 74 * i, last = path.length - 1;
        label(t("path", "polku"), 140);
        path.forEach((u, i) => {
          if (i) L.push({ k: `ra${i}`, t: "line", x: x(i) - 49, y: Y, x2: x(i) - 25, y2: Y, head: 8, c: "is-cur", start: [x(i) - 49, Y], time: 0.3, delay: instant ? 0 : Math.max(0, at(i) - 0.25) });
          L.push({ k: `rw${i}-${u}`, t: "cell", x: x(i), y: Y, w: 44, h: 38, r: 9, s: String(name(u)), f: 18, c: `is-cur${i === 0 || i === last ? " is-f" : ""}`, start: G.at[u], time: 0.5, ease: "io", hop: 10, delay: instant ? 0 : at(i), g: 0.05, z: 0.4 });
        });
        L.push({ k: "rl", t: "text", x: x(last) + 38, y: Y, a: "start", s: `${t("length", "pituus")} ${last}`, f: 14, delay: instant ? 0 : at(last) });
      }
      board.draw(L, instant);
      ui.setCaption(say(f));
    }
    function say(f) {
      const v = f.p === "node" ? f.v : -1, path = f.path || [];
      if (f.wrong) return t(`There's no edge between the nodes ${name(f.wrong[0])} and ${name(f.wrong[1])}, so the path can't go there directly.`, `Solmujen ${name(f.wrong[0])} ja ${name(f.wrong[1])} välillä ei ole kaarta, joten polku ei voi kulkea suoraan niiden välillä.`);
      if (f.p === "all") return t("This graph has five **nodes** and seven **edges**.", "Tässä verkossa on viisi **solmua** ja seitsemän **kaarta**.");
      if (f.p === "edges") return t("Every edge connects two nodes, and we can go along it in both directions.", "Jokainen kaari yhdistää kaksi solmua, ja sitä pitkin voi kulkea kumpaankin suuntaan.");
      if (f.p === "sum") return t(`Every edge has two ends. When we add up the degrees of all nodes, each edge is therefore counted **twice**, which makes 2 · ${M} = ${2 * M}.`, `Jokaisella kaarella on kaksi päätä. Kun solmujen asteet lasketaan yhteen, jokainen kaari tulee mukaan **kahdesti**, joten summa on 2 · ${M} = ${2 * M}.`);
      if (v >= 0) {
        const near = list(sorted(G.next[v]).map(name));
        return t(`Node ${name(v)} has the neighbours ${near}, which means that its **degree** is ${degree(v)}.`, `Solmun ${name(v)} naapurit ovat solmut ${near}, joten sen **aste** on ${degree(v)}.`) + (f.own ? "" : t(" You can point at any other node.", " Voit osoittaa myös muita solmuja."));
      }
      const long = path.length - 1;
      if (f.own) return long ? t(`This path has ${plural(long, "edge")}. To make it longer, click on a neighbour of node ${name(path[long])}.`, `Tällä polulla on ${plural(long, "kaari", "kaarta")}. Polku jatkuu, kun klikkaat solmun ${name(path[long])} naapuria.`) : t(`The path starts at node ${name(path[0])}. Now click on one of its neighbours.`, `Polku alkaa solmusta ${name(path[0])}. Klikkaa seuraavaksi jotain sen naapuria.`);
      return t(`This path leads from node 0 to node 4 along ${plural(long, "edge")}.`, `Tämä polku solmusta 1 solmuun 5 kulkee ${long} kaarta pitkin.`) + (path === PATHS[0] ? t(" You can also click on some nodes to make a path of your own.", " Voit myös tehdä oman polun klikkaamalla solmuja.") : "");
    }
    player = film(fig, NEAR, 1000, (f, instant) => { own = null; draw(f, instant); }, say);
    board.hover((key) => { if (tab !== "near" || key[0] !== "n") return; player.touched = true; player.pause(); draw({ p: "node", v: +key.slice(1), own: true }, false); });
    board.pick((key) => {
      const v = +key.slice(1);
      player.touched = true;
      player.pause();
      if (tab === "near") { draw({ p: "node", v, own: true }, false); return; }
      const last = own && own[own.length - 1], old = own ? own.indexOf(v) : -1;
      if (own && old < 0 && G.find(last, v) < 0) { draw({ p: "path", path: own, own: true, wrong: [last, v] }, false); return; }
      own = !own ? [v] : old >= 0 ? own.slice(0, old + 1) : [...own, v];
      draw({ p: "path", path: own, own: true }, false);
    });
    player.playWhenVisible();
  });

  // The same graph, and a colour that runs from one node over all others: there's only one component.
  function connected(fig) {
    const G = five(108, 62, 372, 152, { r: 25, f: 20 }), N = G.at.length;
    const ui = frame(fig, { title: t("The components of a graph", "Onko kaikkien solmujen välillä polku?") });
    const board = new Board(ui, 590, 280, { min: 440 }), pool = new Pool(board, ["var(--vz-c2)"], { width: 84 });
    let player = null;
    function run(start) {
      const F = [{ start, found: [start], ways: [], hold: 1.4 }], found = [start], ways = [];
      let level = [start];
      while (level.length) {
        const next = [];
        for (const v of level) for (const u of G.next[v]) if (!found.includes(u)) { found.push(u); next.push(u); ways.push([v, u, F.length]); }
        level = next;
        if (next.length) F.push({ start, found: found.slice(), ways: ways.slice(), hold: 1.2 });
      }
      pool.set([[...G.at[start], ...G.at[start], 0, 0, 0], ...ways.map(([a, b, i]) => [...G.at[a], ...G.at[b], 0, i - 1, i])]);
      return F;
    }
    function draw(f, instant) {
      const i = f.ways.length ? Math.max(...f.ways.map((w) => w[2])) : 0, all = f.found.length === N;
      board.clock(i, instant ? 0 : 0.7);
      board.draw([...G.edges(() => ({ o: 0.6 })), ...G.way("w", f.ways.map(([a, b]) => [a, b]), () => ({ c: "is-c2 is-bold is-flow", time: 0.7 })), ...G.nodes((v) => ({ c: `is-pick${f.found.includes(v) ? ` is-c2${v === f.start ? " is-f" : ""}` : ""}`, g: v === f.start ? 0.3 : 0, delay: instant || v === f.start || !f.found.includes(v) ? 0 : 0.5, say: `${t("node", "solmu")} ${name(v)}` }))], instant);
      ui.setCaption(say(f));
    }
    const say = (f) => (f.found.length === N
        ? t("There's a path between any two nodes, so the graph has only **one component**, {0, 1, 2, 3, 4}.", "Minkä tahansa kahden solmun välillä on polku, joten verkossa on vain **yksi komponentti** {1, 2, 3, 4, 5}.")
        : t(`From node ${name(f.start)}, we go to its neighbours, and from there to theirs.`, `Solmusta ${name(f.start)} siirrytään sen naapureihin ja niistä edelleen niiden naapureihin.`));
    player = film(fig, run(0), 900, draw, say);
    board.pick((key) => { const F = run(+key.slice(1)); player.touched = true; player.setFrames(F); if (reduced.matches) player.go(F.length - 1, true); else player.play(); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  }

  // The same graph, and light that goes along the edges in one direction and then in the other.
  function bothWays(fig) {
    const G = five(108, 62, 372, 152, { r: 25, f: 20 });
    const ui = frame(fig, { title: t("An undirected graph", "Suuntaamaton verkko") });
    const board = new Board(ui, 590, 280, { min: 440 });
    const say = () => t("In an undirected graph, we can go along every edge in both directions.", "Suuntaamattoman verkon kaaria voi kulkea molempiin suuntiin.");
    const player = film(fig, [{ way: 0, hold: 0.8 }, { way: 1, hold: 1.8 }, { way: 2, hold: 1.8 }, { way: 0 }], 1000, (f, instant) => {
      board.draw([...G.edges(), ...(f.way ? G.way(`w${f.way}`, EDGES.map(([a, b]) => (f.way === 1 ? [a, b] : [b, a])), () => ({ time: 0.8 })) : []), ...G.nodes()], instant);
      ui.setCaption(say());
    }, say);
    player.playWhenVisible();
  }

  /* --------------------------------------------------- depth-first search */
  register("graph-dfs", (fig) => {
    const small = narrow(fig), W = small ? 452 : 830, H = small ? 730 : 396, CX = small ? 226 : 666, FLOOR = small ? 712 : 374, CW = 300;
    const ui = frame(fig, { title: t("The way of a depth-first search", "Milloin haku palaa takaisin?"), split: true });
    const board = new Board(ui, W, H, { min: small ? 0 : 600 });
    const program = new Program(ui, {
      cpp: `
void visit(const Graph& graph, int node, std::vector<bool>& visited) {
    if (visited[node]) {
        return;  §old
    }
    visited[node] = true;  §new
    std::print("{} ", node);  §new
    for (int next : graph.neighbours(node)) {  §loop
        visit(graph, next, visited);  §loop
    }
}`,
      python: t(`
def visit(graph, node, visited):
    if visited[node]:
        return  §old
    visited[node] = True  §new
    print(node, end=" ")  §new
    for next in graph.neighbours(node):  §loop
        visit(graph, next, visited)  §loop
`, `
def visit(self, node):
    if node in self.visited:
        return  §old
    self.visited.add(node)  §new

    for next_node in self.graph[node]:  §loop
        self.visit(next_node)  §loop
`),
    });
    const GRAPHS = {
      five: five(52, 48, 366, 150, { r: 24, f: 19 }),
      chain: graph({ at: [0, 1, 2, 3, 3, 2, 1, 0].map((c, v) => [58 + 114 * c, v < 4 ? 60 : 186]), edges: range(7, (v) => [v, v + 1]), r: 24, f: 19, name: (v) => String(name(v)) }),
    };
    let which = "five", G = GRAPHS.five;

    // Runs the function of the chapter, and keeps a picture of each call.
    function search(start) {
      const F = [], visited = [], tree = [], calls = [], tried = [];
      let ids = 0;
      const snap = (p, more) => F.push({ p, visited: visited.slice(), tree: tree.slice(), calls: calls.map((c) => ({ ...c })), tried: tried.slice(), ...more });
      (function visit(node, from) {
        calls.push({ id: ids++, node, i: -1 });
        if (visited.includes(node)) { snap("old", { node, from, hold: ids < 5 ? 1.3 : 0.75 }); calls.pop(); return; }
        visited.push(node);
        if (from != null) tree.push([from, node]);
        snap("new", { node, from, hold: ids < 3 ? 2 : 1.1 });
        const call = calls[calls.length - 1];
        G.next[node].forEach((next, i) => { call.i = i; tried.push(G.find(node, next)); visit(next, node); });
        calls.pop();
        if (from != null) snap("back", { node, from, hold: F.some((f) => f.p === "back") ? 0.9 : 1.8 });
      })(start, null);
      snap("end");
      F.filter((f) => f.p === "new").pop().paper = true;
      // The first step of each kind has its own caption. The others share one on the way down, and one on the way back.
      const kinds = new Set();
      F.forEach((f) => { const kind = f.from == null ? f.p + "0" : f.p; f.first = !kinds.has(kind); kinds.add(kind); f.up = kinds.has("back"); });
      return F;
    }
    // One place more than there are nodes: a call for a visited node can lie above the calls for all of them.
    const deep = () => G.at.length + 1, step = () => (which === "five" ? 50 : 37), y = (d) => FLOOR - step() / 2 - d * step();
    function draw(f, instant) {
      const L = [], start = f.visited[0], top = f.calls[f.calls.length - 1], here = f.p === "old" ? f.from : top ? top.node : start, open = f.calls.slice(0, f.p === "old" ? -1 : undefined).map((c) => c.node), end = f.p === "end";
      const tree = new Set(f.tree.map(([a, b]) => G.find(a, b)));
      L.push(...G.edges((e) => ({ o: tree.has(e) ? 0.3 : end ? 0.4 : f.tried.includes(e) ? 0.5 : 1, c: !tree.has(e) && (end || f.tried.includes(e)) ? "is-dash" : "" })));
      L.push(...G.way("t", f.tree, (i, a, b) => (end || !open.includes(b) ? { c: `is-done is-bold${end ? " is-flow" : ""}`, g: end ? 0.2 : 0.03 } : { c: "is-cur is-wide", g: 0.2 })));
      if (f.p === "back") L.push(...G.way("b", [f.node, f.from], { c: "is-done is-wide is-flow", time: 0.45 }));
      if (f.p === "old") L.push(...G.way(`k${top.id}`, [f.from, f.node], { c: "is-bad is-wide", time: 0.25 }));
      L.push(...G.nodes((v) => {
        const seen = f.visited.includes(v), now = v === here && !end;
        return { c: `is-pick ${now ? "is-cur is-f" : open.includes(v) ? "is-cur" : seen ? "is-done" : ""}`, g: now ? 0.3 : 0, z: now ? 0.7 : 0.35, delay: !instant && f.p === "new" && v === f.node && f.from != null ? 0.25 : 0, say: t(`start at node ${name(v)}`, `aloita solmusta ${name(v)}`) };
      }));
      if (f.p === "old") { const [x, yy] = G.at[f.node]; L.push({ k: `r${top.id}`, t: "dot", x, y: yy, r: 30, c: "is-bad is-ring", delay: instant ? 0 : 0.2, g: 0.2, z: 0.5 }); }

      // The rows with the visited nodes: as a list of true and false, or as a set, and their order.
      const n = G.at.length, X = (i) => (small ? 116 : 112) + i * 44, y1 = small ? 268 : 278, y2 = small ? 322 : 340;
      L.push({ k: "nv", t: "text", x: X(0) - 30, y: y1, a: "end", s: "visited", c: "is-code", f: 13 }, { k: "no", t: "text", x: X(0) - 30, y: y2, a: "end", s: t("order", "järjestys"), f: 13 });
      const set = sorted(f.visited);
      for (let i = 0; i < n; i++) {
        const on = f.visited.includes(i), fresh = f.p === "new" && f.node;
        if (V.lang === "en") L.push({ k: `v${i}`, t: "cell", x: X(i), y: y1, w: 38, h: 32, r: 7, s: on ? "✓" : "", f: 15, sub: String(i), c: on ? (i === fresh ? "is-cur is-f" : "is-done") : "is-slot", g: i === fresh ? 0.1 : 0, z: on ? 0.3 : 0 });
        else L.push({ k: `vs${i}`, t: "cell", x: X(i), y: y1, w: 38, h: 32, r: 7, c: "is-slot" });
        L.push({ k: `os${i}`, t: "cell", x: X(i), y: y2, w: 38, h: 32, r: 7, c: "is-slot" });
      }
      const flies = (v) => ({ start: G.at[v], time: 0.55, ease: "io", hop: 12, delay: instant ? 0 : 0.35 });
      if (V.lang === "fi") set.forEach((v, i) => L.push({ k: `s${v}`, t: "cell", x: X(i), y: y1, w: 38, h: 32, r: 7, s: String(name(v)), f: 16, c: f.p === "new" && f.node === v ? "is-cur is-f" : "is-done", g: 0, z: 0.3, ...(f.p === "new" && f.node === v ? flies(v) : {}) }));
      f.visited.forEach((v, i) => L.push({ k: `o${v}`, t: "cell", x: X(i), y: y2, w: 38, h: 32, r: 7, s: String(name(v)), f: 16, c: f.p === "new" && f.node === v ? "is-cur is-f" : "is-done", g: 0, z: 0.3, ...flies(v) }));

      // The call stack: a card for each call that hasn't ended, with the neighbours of its node.
      const h = step() - 6;
      L.push({ k: "ns", t: "text", x: CX, y: y(deep() - 1) - step() / 2 - 10, s: t("call stack", "kutsupino"), c: "is-strong", f: 14 });
      for (let d = 0; d < deep(); d++) L.push({ k: `c${d}`, t: "area", x: CX - CW / 2, y: y(d) - h / 2, w: CW, h, r: 9 });
      f.calls.forEach((c, d) => {
        const old = f.p === "old" && c === top, on = c === top, fall = { start: [CX, y(d) - 34], time: 0.35, ease: "out" }, near = G.next[c.node], tag = (q) => `${q}${c.id}`;
        L.push({ k: tag("b"), t: "cell", x: CX, y: y(d), w: CW, h, r: 9, c: old ? "is-bad" : on ? "is-cur is-thick" : "is-cur", g: on ? 0.12 : 0, z: on ? 0.6 : 0.35, ...fall });
        L.push({ k: tag("t"), t: "text", x: CX - CW / 2 + 16, y: y(d), a: "start", s: `visit(${name(c.node)})`, f: 15, c: `is-code ${old ? "is-bad" : on ? "is-cur" : ""}`, start: [CX - CW / 2 + 16, y(d) - 34], time: 0.35, ease: "out" });
        if (old) { L.push({ k: tag("o"), t: "text", x: CX + CW / 2 - 16, y: y(d), a: "end", s: t("already visited", "on jo käyty"), f: 13, c: "is-bad", start: [CX + CW / 2 - 16, y(d) - 34], time: 0.35, ease: "out" }); return; }
        near.forEach((v, i) => {
          const x = CX + CW / 2 - 26 - 40 * (near.length - 1 - i);
          L.push({ k: `${tag("m")}-${i}`, t: "dot", x, y: y(d), r: h / 2 - 5, s: String(name(v)), f: 14, c: i === c.i ? (f.p === "old" && d === f.calls.length - 2 ? "is-bad is-f" : "is-cur is-f") : i < c.i ? "is-done" : "", g: i === c.i ? 0.1 : 0, z: 0.2, start: [x, y(d) - 34], time: 0.35, ease: "out" });
        });
      });
      board.draw(L, instant);
      program.set(f.p === "old" ? "old" : f.p === "new" ? "new" : f.p === "back" ? "loop" : "");
      ui.setCaption(say(f));
    }
    function say(f) {
      const a = name(f.node), b = name(f.from);
      if (f.p === "end") return t(`The search is back at the start, having found all of the nodes. The ${f.tree.length} edges that led to new nodes form a **tree**. You can click on any node to start there instead.`, `Haku on palannut alkuun ja löytänyt kaikki solmut. Ne ${f.tree.length} kaarta, jotka johtivat uuteen solmuun, muodostavat **puun**. Voit aloittaa haun toisesta solmusta klikkaamalla sitä.`);
      if (!f.first) return f.up
        ? t("On the way back, every call goes on with its remaining neighbours. As soon as there are none left, it ends.", "Paluumatkalla jokainen kutsu käy läpi vielä jäljellä olevat naapurit. Kun niitä ei enää ole, kutsu päättyy.")
        : t("The search moves on to a new node whenever there is one, leaving more and more calls waiting behind it.", "Haku siirtyy uuteen solmuun aina, kun sellainen löytyy, ja odottamaan jää yhä enemmän kutsuja.");
      if (f.p === "old") return t(`Node ${a} has already been visited, so this call ends right away.`, `Solmussa ${a} on jo käyty, joten tämä kutsu päättyy heti.`);
      if (f.p === "back") return t(`Node ${a} has no new neighbours left. Its call ends, which takes the search **back** to node ${b}.`, `Solmulla ${a} ei ole enää uusia naapureita. Sen kutsu päättyy, ja haku **palaa** solmuun ${b}.`);
      if (f.from == null) return t(`The call \`visit(${a})\` marks node ${a} as visited. It then goes through the neighbours of this node, from the first to the last.`, `Kutsu \`visit(${a})\` merkitsee solmun ${a} vierailluksi. Sitten se käy läpi solmun naapurit ensimmäisestä viimeiseen.`);
      return t(`Node ${a} is new, so the search goes on from there. Meanwhile, the call \`visit(${b})\` has to wait.`, `Solmu ${a} on uusi, joten haku jatkuu siitä. Kutsu \`visit(${b})\` jää odottamaan.`);
    }
    const player = film(fig, search(0), 850, draw, say);
    const again = (start) => { player.touched = true; player.setFrames(search(start)); if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.play(); };
    board.pick((key) => again(+key.slice(1)));
    tools(ui).toggle(t("Graph", "Verkko"), [["five", t("Five nodes", "Viisi solmua")], ["chain", t("A chain", "Ketju")]], "five", (k) => { which = k; G = GRAPHS[k]; again(0); });
    player.playWhenVisible();
  });

  /* ---------------------------------------------------------- components */
  register("components", (fig) => {
    // No line between two of these places comes near a third node, so each edge that the reader adds is easy to see.
    const small = narrow(fig), W = small ? 440 : 740, H = small ? 420 : 412, R = small ? 20 : 23, Y = small ? 316 : 322, CW = small ? 44 : 64;
    const AT = small ? [[42, 95], [115, 45], [61, 191], [250, 35], [348, 74], [199, 228], [334, 209], [397, 145]] : [[66, 105], [181, 51], [135, 186], [408, 41], [576, 88], [295, 234], [539, 225], [672, 170]];
    const N = AT.length, KIND = [0, 1, 2, 3, 6, 5, 7], kind = (c) => KIND[c % KIND.length], fi = V.lang === "fi";
    const ui = frame(fig, { title: t("A number for each component", "Mitkä solmut kuuluvat yhteen?") });
    const board = new Board(ui, W, H, { min: small ? 0 : 560 }), pool = new Pool(board, KIND.map((c) => `var(--vz-c${c})`), { width: small ? 50 : 74 }), show = facts(ui.stage);
    let edges = [[0, 1], [0, 2], [1, 2], [3, 4], [3, 5], [4, 6], [5, 6]], G = null, chosen = -1, again = false, player = null;

    // The function of the chapter. The English one has a stack, and the Finnish one is recursive.
    function search() {
      G = graph({ at: AT, edges, r: R, f: small ? 17 : 19, name: (v) => String(name(v)) });
      const F = [], of = Array(N).fill(-1), lines = [];
      let count = 0;
      const snap = (p, more) => F.push({ p, of: of.slice(), count, ways: lines.map((l) => [l.a, l.b]), ...more });
      const mark = (a, b) => { of[b] = count; lines.push({ a, b, c: count, i: F.length }); };
      snap("first", { hold: 2.2 });
      for (let start = 0; start < N; start++) {
        if (of[start] !== -1) { snap("known", { start, hold: 0.6 }); continue; }
        mark(start, start);
        snap("new", { start, fresh: [start], hold: count ? 1.5 : 2.2 });
        if (fi) (function visit(node) { for (const next of G.next[node]) if (of[next] === -1) { mark(node, next); snap("grow", { start, fresh: [next], hold: 0.9 }); visit(next); } })(start);
        else for (const stack = [start]; stack.length;) {
          const node = stack.pop(), fresh = G.next[node].filter((next) => of[next] === -1);
          for (const next of fresh) { mark(node, next); stack.push(next); }
          if (fresh.length) snap("grow", { start, fresh, hold: 1.1 });
        }
        count += 1;
      }
      snap("end");
      // An edge that didn't lead to a new node gets its colour together with the later one of its two ends.
      const when = Array(N).fill(0);
      lines.forEach((l) => { when[l.b] = l.i; });
      const rest = edges.filter(([a, b]) => !lines.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))).map(([a, b]) => ({ a, b, c: of[a], i: Math.max(when[a], when[b]) + 1 }));
      pool.set([...lines, ...rest].map(({ a, b, c, i }) => [...AT[a], ...AT[b], c % KIND.length, i - 1, i]));
      return F;
    }
    function draw(f, instant) {
      const L = [], i = player ? player.i : 0, end = f.p === "end", fresh = f.fresh || [], c = (v) => (f.of[v] < 0 ? "" : `is-c${kind(f.of[v])}`), X = (v) => W / 2 + (v - (N - 1) / 2) * (CW + (small ? 7 : 12)) + (small ? 0 : 34);
      if (again) { board.clock(0); again = false; board.clock(i, instant ? 0 : 1.1); } else board.clock(i, instant ? 0 : 0.6);
      const own = (a, b) => ({ k: `e${Math.min(a, b)}-${Math.max(a, b)}` });      // the key of an edge must not change when another one is removed
      L.push(...G.edges((e, a, b) => ({ ...own(a, b), start: AT[a], time: 0.4, c: f.of[a] >= 0 && f.of[b] >= 0 ? `${c(a)} is-bold` : "", g: 0 })));
      L.push(...G.way("w", f.ways.filter(([a, b]) => a !== b), (j, a, b) => ({ c: `${c(b)} is-wide${fresh.includes(b) ? " is-flow" : ""}`, g: fresh.includes(b) ? 0.2 : 0.04, time: 0.6 })));
      L.push(...G.nodes((v) => {
        const on = v === f.start && !end, sel = v === chosen;
        return { c: `is-pick ${sel ? "is-cur is-f" : c(v)}${on && f.of[v] >= 0 ? " is-f" : ""}`, g: sel || fresh.includes(v) ? 0.3 : 0, z: on || sel ? 0.7 : 0.35, delay: !instant && fresh.includes(v) && f.p === "grow" ? 0.4 : 0, say: t(`node ${name(v)}, degree ${G.next[v].length}`, `solmu ${name(v)}, aste ${G.next[v].length}`) };
      }));
      // The list with the number of the component of each node.
      if (!small) L.push({ k: "nl", t: "text", x: X(0) - CW / 2 - 14, y: Y, a: "end", s: t("component", "components"), c: "is-code", f: 13 });
      else L.push({ k: "nl", t: "text", x: X(0) - CW / 2, y: Y - 34, a: "start", s: t("component", "components"), c: "is-code", f: 13 });
      for (let v = 0; v < N; v++) {
        const no = f.of[v] < 0, now = fresh.includes(v);
        L.push({ k: `c${v}`, t: "cell", x: X(v), y: Y, w: CW, h: 40, r: 9, s: no ? (fi ? "" : num(-1)) : String(f.of[v] + (fi ? 1 : 0)), f: 18, sub: String(name(v)), c: no ? (fi ? "is-slot" : "") : `${c(v)}${now ? " is-f" : ""}`, g: now ? 0.3 : 0, z: now ? 0.6 : 0.25, delay: !instant && now && f.p === "grow" ? 0.45 : 0 });
      }
      if (f.start != null && !end) L.push(...pointer(t("start", "node"), X(f.start), Y + 38, f.p === "known" ? "" : "is-cur"));
      board.draw(L, instant);
      if (f.start != null) board.follow(X(f.start), instant);
      const found = f.p === "end" ? f.count : f.count + (f.start != null && f.p !== "known" ? 1 : 0);
      show([[t("components", "komponentteja"), found, end ? "is-ok" : ""], [t("edges", "kaaria"), edges.length]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const v = name(f.start);
      if (chosen >= 0) return t(`Now click on a second node. This adds an edge between it and node ${name(chosen)}, or removes the one that's already there.`, `Klikkaa nyt toista solmua. Sen ja solmun ${name(chosen)} välille lisätään kaari, tai kaari poistetaan, jos se on jo olemassa.`);
      if (f.p === "first") return t(`We go through the nodes from ${name(0)} to ${name(N - 1)}. In the list \`component\`, a **−1** stands for a node that we haven't visited yet.`, `Käydään läpi solmut 1–${N}. Sanakirja \`components\` on aluksi tyhjä, koska yksikään solmu ei ole vielä missään komponentissa.`);
      if (f.p === "known") return t("If a node already belongs to a component, there's nothing to do.", "Jos solmu kuuluu jo komponenttiin, sille ei tarvitse tehdä mitään.");
      if (f.p === "end") return t(`The graph has **${plural(f.count, "component")}**. You can click on two nodes to add an edge between them, or to remove it.`, `Verkossa on **${plural(f.count, "komponentti", "komponenttia")}**. Voit lisätä tai poistaa kaaren klikkaamalla kahta solmua.`);
      if (f.p === "new") return G.next[f.start].length
        ? t(`Node ${v} doesn't belong to any component yet, so a **new search** starts here.`, `Solmu ${v} ei ole vielä missään komponentissa, joten siitä alkaa **uusi haku**.`)
        : t(`Node ${v} doesn't belong to any component yet, so a new search starts here. Without any edges, it finds **only this node**.`, `Solmu ${v} ei ole vielä missään komponentissa, joten siitä alkaa uusi haku. Solmulla ei ole kaaria, joten haku löytää **vain tämän solmun**.`);
      return t("The search follows the edges, and every node that it finds gets the same number.", "Haku kulkee kaaria pitkin, ja jokainen sen löytämä solmu saa saman numeron.");
    }
    player = film(fig, search(), 900, draw, say);
    board.pick((key) => {
      const v = +key.slice(1);
      player.touched = true;
      player.pause();
      if (chosen < 0 || chosen === v) { chosen = chosen === v ? -1 : v; draw(player.frames[player.i], false); return; }
      const [a, b] = sorted([chosen, v]), old = edges.findIndex(([p, q]) => p === a && q === b);
      if (old >= 0) edges = edges.filter((_, i) => i !== old); else edges = [...edges, [a, b]];
      chosen = -1;
      again = true;
      swap(player, search());
    });
    player.playWhenVisible();
  });

  /* ------------------------------------------------- breadth-first search */
  register("graph-bfs", (fig) => {
    const small = narrow(fig), W = small ? 440 : 620, H = small ? 398 : 372, fi = V.lang === "fi";
    const ui = frame(fig, { title: t("Nodes that wait for their turn", "Mikä solmu on seuraavana vuorossa?"), split: true });
    const board = new Board(ui, W, H, { min: small ? 0 : 480 }), show = facts(ui.stage);
    const G = small ? five(36, 46, 366, 150, { r: 24, f: 19 }) : five(120, 46, 372, 156, { r: 25, f: 20 }), N = G.at.length;
    const loop = (kind, take, add) => `
std::vector<int> ${kind} = {start};  §start
visited[start] = true;  §start
${take}
    for (int next : graph.neighbours(node)) {  §look
        if (!visited[next]) {  §look
            visited[next] = true;  §add
            ${add}  §add
        }
    }
}`, py = (kind, take, add) => `
${kind} = [start]  §start
visited[start] = True  §start
${take}
    for next in graph.neighbours(node):  §look
        if not visited[next]:  §look
            visited[next] = True  §add
            ${add}  §add`;
    const program = new Program(ui, {
      cpp: {
        queue: loop("queue", "for (int i = 0; i < queue.size(); i++) {  §take\n    int node = queue[i];  §take", "queue.push_back(next);"),
        stack: loop("stack", "while (!stack.empty()) {  §take\n    int node = stack.back();  §take\n    stack.pop_back();  §take", "stack.push_back(next);"),
      },
      python: fi ? `
def search(self, start_node):
    visited = set()

    queue = [start_node]  §start
    visited.add(start_node)  §start

    for node in queue:  §take
        for next_node in self.graph[node]:  §look
            if next_node not in visited:  §look
                queue.append(next_node)  §add
                visited.add(next_node)  §add

    return visited` : { queue: py("queue", "for node in queue:  §take", "queue.append(next)"), stack: py("stack", "while len(stack) > 0:  §take\n    node = stack.pop()  §take", "stack.append(next)") },
    });
    let kind = "queue";

    // Both functions of the chapter: `visit_all` with a queue, and `reachable` with a stack.
    function search(start, kind) {
      const F = [], waiting = [start], seen = [start], done = [], tree = [];
      const snap = (p, more) => F.push({ p, kind, start, waiting: waiting.slice(), seen: seen.slice(), done: done.slice(), tree: tree.slice(), ...more });
      snap("start", { hold: 2 });
      while (waiting.length) {
        const node = kind === "queue" ? waiting.shift() : waiting.pop(), fresh = G.next[node].filter((next) => !seen.includes(next));
        snap("take", { node, near: fresh, hold: done.length < 2 ? 1.6 : 0.9 });
        for (const next of fresh) { seen.push(next); waiting.push(next); tree.push([node, next]); }
        snap(fresh.length ? "add" : "look", { node, fresh, near: fresh, hold: fresh.length ? 1.9 : done.length === 2 ? 1.6 : 1.1 });
        done.push(node);
      }
      snap("end");
      const last = F.map((f) => f.p).lastIndexOf("add");      // the steps after it share a caption
      F.forEach((f, i) => { f.rest = i > last && f.p !== "end"; });
      return F;
    }
    const order = (start, kind) => search(start, kind).pop().done.map(name).join(" ");
    function draw(f, instant) {
      const L = [], end = f.p === "end", queue = f.kind === "queue", fresh = f.fresh || [], late = (v) => (instant ? 0 : 0.18 * fresh.indexOf(v));
      const tree = new Set(f.tree.map(([a, b]) => G.find(a, b)));
      L.push(...G.edges((e) => ({ o: tree.has(e) ? 0.3 : end ? 0.45 : 1 })));
      L.push(...G.way("t", f.tree, (i, a, b) => (fresh.includes(b) ? { c: "is-cur is-wide", g: 0.2, delay: late(b) } : { c: "is-done is-bold", g: end ? 0.15 : 0.03 })));
      if (f.p === "add" || f.p === "look") L.push(...G.way(`l${f.node}`, G.next[f.node].filter((v) => !fresh.includes(v)).map((v) => [f.node, v]), { c: "is-cur is-dash", o: 0.8, g: 0, time: 0.3 }));      // these neighbours are known
      L.push(...G.nodes((v) => {
        const now = v === f.node && !end, c = now ? "is-cur is-f" : f.done.includes(v) ? "is-done" : f.seen.includes(v) ? "is-cur" : "";
        return { c: `is-pick ${c}`, g: now ? 0.3 : 0, z: now ? 0.7 : 0.35, delay: fresh.includes(v) ? late(v) + (instant ? 0 : 0.25) : 0, say: t(`start at node ${name(v)}`, `aloita solmusta ${name(v)}`) };
      }));

      // The queue, or the stack. We don't take the nodes out of the queue: `node` moves from its beginning to its end.
      const X = (i) => (small ? 74 : 210) + 66 * i, Y = small ? 300 : 278, row = queue ? f.seen : f.waiting, at = queue ? f.done.length : -1;
      L.push({ k: `ln${f.kind}`, t: "text", ...(small ? { x: X(0) - 28, y: Y - 38, a: "start" } : { x: X(0) - 46, y: Y, a: "end" }), s: f.kind, c: "is-code", f: 15 });
      for (let i = 0; i < N; i++) L.push({ k: `s${i}`, t: "area", x: X(i) - 28, y: Y - 22, w: 56, h: 44, r: 10 });
      row.forEach((v, i) => {
        const now = queue && i === at && !end;
        L.push({ k: `${f.kind}${v}`, t: "cell", x: X(i), y: Y, w: 56, h: 44, r: 10, s: String(name(v)), f: 20, c: now ? "is-cur is-f" : queue && i < at || end ? "is-done" : "is-cur", start: G.at[v], time: 0.55, ease: "io", hop: 14, delay: fresh.includes(v) ? late(v) + (instant ? 0 : 0.35) : 0, g: now ? 0.15 : 0.03, z: now ? 0.6 : 0.3 });
      });
      // From the end of the stack, a node goes to the row with the order of the visits.
      if (!queue) {
        const y = Y + (small ? 72 : 64), out = f.done.concat(f.node == null || end ? [] : [f.node]);
        L.push({ k: "lo", t: "text", ...(small ? { x: X(0) - 28, y: y - 31, a: "start" } : { x: X(0) - 46, y, a: "end" }), s: "order", f: 14 });
        out.forEach((v, i) => L.push({ k: `stack${v}`, t: "cell", x: X(i), y, w: 56, h: 36, r: 10, s: String(name(v)), f: 18, c: v === f.node && !end ? "is-cur is-f" : "is-done", start: [X(f.waiting.length), Y], time: 0.5, ease: "io", g: 0.03, z: 0.3 }));
      }
      if (queue && at < row.length && !end) L.push(...pointer("node", X(at), Y + 28, "is-cur"));
      board.draw(L, instant);
      program.set(...(f.p === "add" ? ["look", "add"] : [f.p]));
      const so = f.done.concat(f.node == null || end ? [] : [f.node]).map(name).join(" ") || "–";
      show(fi ? [["visited", `{${sorted(f.seen).map(name).join(", ")}}`], ["järjestys", so]] : end || !queue ? [["order with a queue", order(f.start, "queue")], ["with a stack", queue ? order(f.start, "stack") : so]] : [["order", so]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const queue = f.kind === "queue", v = name(f.node), near = (f.near || []).map(name), one = near.length === 1;
      if (f.p === "start") return queue ? t("The start goes into the queue and is marked as visited.", "Alkusolmu laitetaan jonoon ja merkitään vierailluksi.") : "The start goes on the stack and is marked as visited.";
      if (f.p === "end") return queue ? t("The queue shows the order in which we've visited the nodes, with the neighbours of the start in front. You can click on any node to start there instead.", "Jonossa solmut ovat siinä järjestyksessä, jossa haku kävi niissä. Ensin tulevat alkusolmun naapurit. Voit aloittaa haun toisesta solmusta klikkaamalla sitä.") : "Since the search always goes on with the newest node, it soon moves away from the start. Some of the start's own neighbours come last.";
      if (f.rest) return queue ? t("None of the remaining nodes has a new neighbour, and no node enters the queue twice.", "Muilla solmuilla ei ole uusia naapureita, eikä mitään solmua lisätä jonoon kahdesti.") : "None of the remaining nodes has a new neighbour, so nothing else goes on the stack.";
      if (!f.done.length && f.p === "take") return queue ? t(`The search always goes on with the node that was found **first**. At the beginning, this is node ${v}.`, `Haku jatkuu aina siitä solmusta, joka löytyi **ensin**. Alussa se on solmu ${v}.`) : `The search always goes on with the node that was found **last**. At the beginning, this is node ${v}.`;
      if (!near.length) return queue ? t(`The next node in the queue is node ${v}. It has no new neighbours.`, `Jonon seuraava solmu on ${v}. Sillä ei ole uusia naapureita.`) : `The newest node is node ${v}. It has no new neighbours.`;
      if (!f.done.length) return queue
        ? t(`${one ? `Node ${near[0]} is a new neighbour of node ${v} and goes` : `The nodes ${list(near)} are new neighbours of node ${v} and go`} to the **end** of the queue.`, `${one ? `Solmu ${near[0]} on solmun ${v} uusi naapuri, joten se lisätään` : `Solmut ${list(near)} ovat solmun ${v} uusia naapureita, joten ne lisätään`} jonon **loppuun**.`)
        : `${one ? `Node ${near[0]} is a new neighbour of node ${v} and goes` : `The nodes ${list(near)} are new neighbours of node ${v} and go`} on **top** of the stack.`;
      return queue
        ? t(`The next node in the queue is node ${v}. Its new ${one ? "neighbour" : "neighbours"} ${list(near)} ${one ? "goes" : "go"} to the end.`, `Jonon seuraava solmu on ${v}. ${one ? `Sen uusi naapuri ${near[0]} lisätään` : `Sen uudet naapurit ${list(near)} lisätään`} loppuun.`)
        : `The newest node is node ${v}. Its new ${one ? "neighbour" : "neighbours"} ${list(near)} ${one ? "goes" : "go"} on top of the stack.`;
    }
    const player = film(fig, search(0, kind), 900, draw, say);
    const again = (start) => { player.touched = true; player.setFrames(search(start, kind)); if (reduced.matches) player.go(player.frames.length - 1, true); else player.play(); };
    board.pick((key) => { if (key[0] === "n") again(+key.slice(1)); });
    if (!fi) tools(ui).toggle("The nodes wait in", [["queue", "a queue"], ["stack", "a stack"]], "queue", (k) => { kind = k; program.show(k); again(player.frames[0].start); });
    player.playWhenVisible();
  });

  /* ------------------------------------------ distances and shortest paths */
  // Breadth-first search from `start`: the distances, and for each node the one from which it was found.
  function distances(G, start) {
    const distance = Array(G.at.length).fill(-1), previous = Array(G.at.length).fill(-1), queue = [start];
    distance[start] = 0;
    for (const node of queue) for (const next of G.next[node]) if (distance[next] < 0) { distance[next] = distance[node] + 1; previous[next] = node; queue.push(next); }
    return { distance, previous, queue, far: Math.max(...distance) };
  }
  // The list that the program collects from the end to the start.
  function wayBack(previous, end) { const path = [end]; while (previous[path[path.length - 1]] >= 0) path.push(previous[path[path.length - 1]]); return path; }

  /* A graph that looks like a map of streets: places with a minimum distance, and two holes. Two places are connected if no
     third one is between them (a Gabriel graph, which has no crossing edges), and some of these edges are left out. */
  function town(turned) {
    const rand = rng(201), at = [], edges = [], hole = (x, y, more = 0) => [[286, 176, 84, 54], [540, 250, 78, 50]].some(([a, b, rx, ry]) => ((x - a) / (rx + more)) ** 2 + ((y - b) / (ry + more)) ** 2 < 1);
    for (let i = 0; i < 6000 && at.length < 120; i++) { const x = 24 + rand() * 732, y = 36 + rand() * 336; if (!hole(x, y) && at.every(([a, b]) => Math.hypot(a - x, b - y) >= 35)) at.push([Math.round(x), Math.round(y)]); }
    at.sort((p, q) => p[0] - q[0]);
    const far = (a, b) => Math.hypot(at[a][0] - at[b][0], at[a][1] - at[b][1]);
    for (let a = 0; a < at.length; a++) for (let b = a + 1; b < at.length; b++) {
      const d = far(a, b), x = (at[a][0] + at[b][0]) / 2, y = (at[a][1] + at[b][1]) / 2;
      if (d > 96 || hole(x, y, -6) || at.some((p, c) => c !== a && c !== b && Math.hypot(p[0] - x, p[1] - y) < d / 2)) continue;
      if (!at.some((_, c) => c !== a && c !== b && Math.max(far(a, c), far(b, c)) < d) || rand() < 0.4) edges.push([a, b]);
    }
    return graph({ at: turned ? at.map(([x, y]) => [y + 4, 0.84 * x + 6]) : at, edges, r: 7, name: () => "" });
  }

  register("bfs-distances", (fig) => {
    const small = narrow(fig), W = small ? 420 : 780, SIZE = { few: small ? 372 : 356, many: small ? 650 : 404 }, B = 31;
    const ui = frame(fig, {
      title: t("The distance from the start", "Kuinka kaukana solmut ovat alusta?"),
      tabs: [["few", t("Five nodes", "Viisi solmua")], ["many", t("A larger graph", "Suurempi verkko")]], tab: "few",
      onTab(key) { tab = key; player.touched = true; player.pause(); board.size(W, SIZE[key]); if (key === "few") { sea.set({ ends: [] }); tree.set({ ends: [] }); } else { T = T || town(small); paint(); } player.setFrames(key === "few" ? few() : many()); if (reduced.matches) player.go(player.frames.length - 1, true); else player.play(); },
    });
    const board = new Board(ui, W, SIZE.few), show = facts(ui.stage);
    const G = small ? five(46, 62, 324, 150, { r: 25, f: 20 }) : five(196, 62, 384, 156, { r: 26, f: 20 });
    // The colours of the distances: wide and pale below, and then the grey net and the fine lines of the search.
    const tone = (b) => ramp(b / (B - 1));
    const sea = new Lines(board, range(B, (b) => [`color-mix(in srgb, ${tone(B - 1 - b)} 30%, var(--fig))`, 27]), { light: 0 });
    const tree = new Lines(board, [["color-mix(in srgb, var(--vz-c7) 42%, var(--fig))", 1.3], ...range(B, (b) => [tone(b), 2.6])], { fade: 0.8, light: 0.5 });
    let tab = "few", player = null, end = 4, T = null, from = 0, to = 0, D = null;

    /* ------------------------------ five nodes */
    function few() {
      const F = [{ p: "start", hold: 2 }], { distance, previous, queue } = distances(G, 0), found = [0];
      for (const node of queue) {
        const fresh = queue.filter((v) => previous[v] === node);
        if (!fresh.length) continue;
        found.push(...fresh);
        F.push({ p: "found", node, fresh, hold: 3 });
      }
      F.push({ p: "all", hold: 2.2 });
      return F.concat(ending(distance, previous));
    }
    // The last part: back along the arrows, and then the list is reversed.
    function ending(distance, previous) {
      const back = wayBack(previous, end), F = [];
      for (let i = 1; i <= back.length; i++) F.push({ p: "back", path: back.slice(0, i), hold: i === 1 ? 1.8 : 1.2 });
      F.push({ p: "turn", path: back.slice().reverse() });
      return F;
    }
    function drawFew(f, instant) {
      const L = [], { distance, previous } = distances(G, 0), step = player ? player.frames.indexOf(f) : 0, known = new Set([0]);
      if (f.p === "start") known.clear(), known.add(0); else if (f.p !== "found") range(5).forEach((v) => known.add(v)); else player.frames.slice(0, step + 1).forEach((q) => (q.fresh || []).forEach((v) => known.add(v)));
      const path = f.path || [], turn = f.p === "turn", fresh = f.fresh || [], late = (v) => (instant ? 0 : 0.2 * fresh.indexOf(v)), shade = (v) => [0, 0.5, 0.92][distance[v]];
      L.push(...G.edges(() => ({ o: 0.55 })));
      if (f.p === "found") L.push(...G.way(`f${f.node}`, fresh.map((v) => [f.node, v]), (i) => ({ c: "is-cur is-bold", delay: instant ? 0 : 0.2 * i })));
      for (const v of known) if (previous[v] >= 0 && !(turn && path.includes(v))) {      // the arrow back to the node from which v was found
        const l = G.line(v, previous[v]), d = Math.hypot(l.x2 - l.x, l.y2 - l.y), on = path.includes(v) && path.includes(previous[v]);
        L.push({ k: `a${v}`, t: "line", x: l.x, y: l.y, x2: l.x2 - ((l.x2 - l.x) / d) * 4, y2: l.y2 - ((l.y2 - l.y) / d) * 4, head: 13, ...(on ? { c: "is-cur is-wide" } : { v: shade(v), c: "is-bold" }), o: path.length && !on ? 0.35 : 1, g: on ? 0.2 : 0.03, start: [l.x, l.y], time: 0.4, ease: "io", delay: fresh.includes(v) ? late(v) + (instant ? 0 : 0.7) : 0 });
      }
      if (turn) L.push(...G.way("p", path, (i) => ({ c: "is-ok is-wide is-flow", delay: instant ? 0 : 0.35 * i + 0.3 })));
      L.push(...G.nodes((v) => {
        const on = path.includes(v), now = v === f.node || (f.p === "back" && v === path[path.length - 1]);
        return { ...(turn && on ? { c: "is-pick is-ok is-f" } : known.has(v) ? { v: shade(v), c: "is-pick" } : { c: "is-pick" }), g: now || (turn && on) ? 0.3 : 0, z: now || on ? 0.7 : 0.35, delay: fresh.includes(v) ? late(v) + (instant ? 0 : 0.3) : 0, say: t(`path to node ${name(v)}`, `polku solmuun ${name(v)}`) };
      }));
      for (const v of known) { const [x, y] = G.at[v], side = v === 4 && !small; L.push({ k: `d${v}`, t: "text", x: x + (side ? 38 : 0), y: y + (side ? 0 : v < 2 ? -41 : 42), a: side ? "start" : "middle", s: `${t("distance", "etäisyys")} ${distance[v]}`, f: 14, c: path.length && !path.includes(v) ? "" : "is-strong", delay: fresh.includes(v) ? late(v) + (instant ? 0 : 0.4) : 0 }); }
      // Below the graph: the list with the distances, and later the list with the path.
      if (!path.length) {
        const X = (i) => (small ? 126 : 262) + (small ? 58 : 64) * i, Y = small ? 326 : 322;
        L.push({ k: "nd", t: "text", x: X(0) - 36, y: Y, a: "end", s: t("distance", "distances"), f: 15, c: "is-code" });
        for (let v = 0; v < 5; v++) {
          L.push({ k: `i${v}`, t: "text", x: X(v), y: Y - 33, s: String(name(v)), f: 12 }, { k: `s${v}`, t: "area", x: X(v) - 26, y: Y - 21, w: 52, h: 42, r: 10 });
          if (known.has(v)) L.push({ k: `v${v}`, t: "cell", x: X(v), y: Y, w: 52, h: 42, r: 10, s: String(distance[v]), f: 19, v: shade(v), start: G.at[v], time: 0.55, ease: "io", hop: 12, g: 0.03, z: 0.4, delay: fresh.includes(v) ? late(v) + (instant ? 0 : 0.7) : 0 });
          else if (V.lang !== "fi") L.push({ k: `u${v}`, t: "text", x: X(v), y: Y, s: "−1", f: 16, o: 0.7 });
        }
      } else {
        const X = (i) => (small ? 92 : 292) + 76 * i, Y = small ? 326 : 318, last = path.length - 1;
        L.push({ k: "np", t: "text", x: X(0) - 38, y: Y, a: "end", s: "path", f: 15, c: "is-code" });
        path.forEach((v, i) => {
          if (i && turn) L.push({ k: `r${i}`, t: "line", x: X(i) - 48, y: Y, x2: X(i) - 28, y2: Y, head: 8, c: "is-ok", start: [X(i) - 48, Y], time: 0.3, delay: instant ? 0 : 0.35 * i + 0.4 });
          L.push({ k: `c${v}`, t: "cell", x: X(i), y: Y, w: 48, h: 40, r: 10, s: String(name(v)), f: 19, c: turn ? "is-ok is-f" : "is-cur", start: G.at[v], time: 0.55, ease: "io", hop: turn && i * 2 !== last ? 26 : 12, g: 0.05, z: 0.4 });
        });
        if (turn) L.push({ k: "len", t: "text", x: X(last) + 40, y: Y, a: "start", s: `${t("length", "pituus")} ${last}`, f: 14 });
      }
      board.draw(L, instant);
      show([[t("nodes found", "löydettyjä solmuja"), `${known.size} / 5`], [t("length of the path", "polun pituus"), turn ? path.length - 1 : "–", turn ? "is-ok" : ""]]);
      ui.setCaption(sayFew(f));
    }
    function sayFew(f) {
      const v = name(f.node), e = name(end), s = name(0), { distance, previous } = distances(G, 0);
      if (f.p === "start") return t(`The search starts at node ${s}, which has the distance 0.`, `Haku alkaa solmusta ${s}, ja tämän solmun etäisyys on 0.`);
      if (f.p === "found") {
        const d = distance[f.node], near = list(f.fresh.map(name)), one = f.fresh.length === 1;
        return t(`From node ${v}, we find ${one ? "node" : "the nodes"} ${near}, with a distance of ${d} + 1 = ${d + 1}. ${one ? "It gets" : "Each of them gets"} an **arrow** back to node ${v}.`, `Solmusta ${v} löyty${one ? "y solmu" : "vät solmut"} ${near}, joten ${one ? "sen" : "niiden"} etäisyys on ${d} + 1 = ${d + 1}. ${one ? "Siitä" : "Jokaisesta"} jää **nuoli** takaisin solmuun ${v}.`);
      }
      if (f.p === "all") return t("The other nodes have no new neighbours, so now we know all of the distances.", "Muilla solmuilla ei ole uusia naapureita, joten kaikki etäisyydet ovat valmiina.");
      if (f.p === "back") return end ? t(`To find a path, we follow the arrows from node ${e} back to the start.`, `Nyt kuljetaan solmusta ${e} nuolia pitkin takaisin, kunnes ollaan alussa.`) : t("The start is also the end of the path, so there's nothing to follow.", "Alku on samalla polun loppu, joten nuolia ei tarvitse seurata.");
      // Is there another path that is just as short?
      const other = G.next[end].find((u) => u !== previous[end] && distance[u] + 1 === distance[end]);
      if (other != null) return t(`In reverse, this is a **shortest path**. The path over node ${name(other)} is just as short, but the search reached node ${e} from node ${name(previous[end])} first.`, `Kun lista käännetään, saadaan **lyhin polku**. Polku solmun ${name(other)} kautta on yhtä lyhyt, mutta haku löysi solmun ${e} ensin solmusta ${name(previous[end])}.`);
      return t("In reverse, this is a **shortest path**. You can click on another node to make it the end.", "Kun lista käännetään, saadaan **lyhin polku**. Voit valita polun toisen pään klikkaamalla solmua.");
    }

    /* ------------------------------ a larger graph */
    const nearest = (x, y) => T.at.reduce((b, p, v) => (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(T.at[b][0] - x, T.at[b][1] - y) ? v : b), 0);
    // All lines of the film: each one grows while the search goes from one distance to the next.
    function paint() {
      if (!D) { from = nearest(...(small ? [205, 90] : [102, 192])); to = nearest(...(small ? [395, 640] : [748, 140])); }
      D = distances(T, from);
      const { distance, previous, far } = D, bucket = (d) => Math.round((d / far) * (B - 1));
      let E, K, A, Z;
      const empty = () => { E = []; K = []; A = []; Z = []; }, add = (a, b, kind, u, w) => { E.push(...T.at[a], ...T.at[b]); K.push(kind); A.push(u); Z.push(w); }, give = (lines) => lines.set({ ends: E, kind: K, from: A, to: Z });
      empty();
      for (let d = far; d >= 0; d--) T.at.forEach((_, v) => {      // near colours lie on top of far ones
        if (distance[v] !== d) return;
        if (v === from) add(v, v, B - 1, 0, 0);
        for (const u of T.next[v]) if (distance[u] < d || (distance[u] === d && u < v)) add(u, v, B - 1 - bucket(d), distance[u] === d ? d : d - 1, distance[u] === d ? d + 0.6 : d);
      });
      give(sea);
      empty();
      T.at.forEach((_, v) => T.next[v].forEach((u) => { if (u < v) add(u, v, 0, -1, -1); }));
      T.at.forEach((_, v) => { if (previous[v] >= 0) add(previous[v], v, 1 + bucket(distance[v]), distance[v] - 1, distance[v]); });
      give(tree);
    }
    const many = () => [...range(D.far + 1, (d) => ({ p: "wave", d, hold: d ? 0.5 : 1.4 })), { p: "trace", d: D.far, hold: 2.6 }, { p: "way", d: D.far }];
    function drawMany(f, instant) {
      const L = [], { distance, previous, far } = D, path = f.p === "wave" ? [] : wayBack(previous, to), on = new Set(path), wave = f.p === "wave", quick = Math.min(0.05, 0.9 / path.length);
      board.clock(wave ? f.d : far + 1, instant ? 0 : wave ? 0.45 : 0.3);
      if (f.p === "trace") L.push(...T.way("b", path, (i) => ({ c: "is-strong is-wide", time: 0.12, ease: "lin", delay: instant ? 0 : 0.1 * i, g: 0.1 })));
      if (f.p === "way") L.push(...T.way("w", path.slice().reverse(), (i) => ({ c: "is-ok is-wide is-flow", time: 0.12, ease: "lin", delay: instant || f.quick ? 0 : quick * i, g: 0.2 })));
      L.push(...T.nodes((v) => {
        const d = distance[v], found = d <= f.d, front = wave && d === f.d, own = v === from || (v === to && !wave);
        return { r: own ? 10 : on.has(v) ? 8 : 7, ...(f.p === "way" && on.has(v) ? { c: "is-ok is-f" } : found ? { v: d / far } : {}), g: front ? 0.3 : 0, z: front || on.has(v) ? 0.6 : 0.25, delay: !instant && front && d ? 0.3 : 0 };
      }));
      T.at.forEach(([x, y], v) => L.push({ k: `p${v}`, t: "dot", x, y, r: 19, c: "is-pick is-bare", g: 0, z: 0, say: t(`node with the distance ${distance[v]}`, `solmu, jonka etäisyys on ${distance[v]}`) }));
      // The names of the two ends stand on the side with the most room.
      const taken = T.at.map(([x, y]) => [x, y]), end = (k, v) => {
        const [x, y] = T.at[v], w = 46, free = ([a, b]) => (a < 25 || a > W - 25 || b < 14 || b > board.h - 12 ? -99 : Math.min(...taken.map(([p, q], u) => (u === v ? 99 : Math.hypot(Math.max(0, Math.abs(p - a) - w / 2), Math.max(0, Math.abs(q - b) - 11))))));
        const spot = [[x, y - 25], [x, y + 25], [x + 38, y], [x - 38, y], [x + 30, y - 22], [x - 30, y - 22], [x + 30, y + 22], [x - 30, y + 22]].reduce((p, q) => (free(q) > free(p) + 3 ? q : p));
        taken.push(spot);
        L.push(...flag(k, ...spot));
      };
      end("start", from);
      if (!wave) end("end", to);
      board.draw(L, instant);
      show(wave ? [[t("distance", "etäisyys"), f.d], [t("nodes found", "löydettyjä solmuja"), `${distance.filter((d) => d <= f.d).length} / ${T.at.length}`]] : [[t("length of the path", "polun pituus"), path.length - 1, "is-ok"], [t("nodes", "solmuja"), T.at.length]]);
      ui.setCaption(sayMany(f));
    }
    const long = () => wayBack(D.previous, to).length - 1;
    const sayMany = (f) => (f.p === "wave" ? t("The search goes through the nodes in the order of their distance. It spreads from the start like a **wave**, with one colour for each distance.", "Haku käy solmut läpi etäisyyden mukaisessa järjestyksessä, joten se leviää alusta kuin **aalto**. Kullakin etäisyydellä on oma värinsä.")
        : f.p === "trace" ? t("Every node still has its arrow. From the end, we follow these arrows back to the start.", "Jokaisella solmulla on yhä nuolensa. Lopusta kuljetaan nuolia pitkin takaisin alkuun.")
          : t(`This is a shortest path, with ${plural(long(), "edge")}. You can point at any other node, or drag the start to another place.`, `Tämä on lyhin polku, ja siinä on ${plural(long(), "kaari", "kaarta")}. Voit osoittaa toista solmua tai raahata alun muualle.`));

    player = film(fig, few(), 900, (f, instant) => (tab === "few" ? drawFew : drawMany)(f, instant), (f) => (tab === "few" ? sayFew : sayMany)(f));
    const last = () => { player.touched = true; player.pause(); const i = player.frames.length - 1; if (player.i !== i) player.go(i, false); else drawMany({ ...player.frames[i], quick: true }, false); };
    board.hover((key) => {
      const v = +key.slice(1);
      if (tab === "many" && key[0] === "p" && !held && v !== from && v !== to && !player.playing && player.i === player.frames.length - 1) { to = v; last(); }
    });
    board.pick((key) => {
      const v = +key.slice(1);
      if (tab === "many") { if (key[0] === "p") { to = v; last(); } return; }
      end = v;
      const F = few(), first = F.findIndex((f) => f.p === "back");
      player.touched = true;
      player.i = first;
      player.soft = true; player.setFrames(F, true); player.soft = false;
      if (reduced.matches) player.go(F.length - 1, true); else player.play();
    });
    let held = false;
    board.drag((key, x, y, phase) => {
      held = phase !== "end";
      const v = nearest(x, y);
      if (phase !== "move" || v === (key === "start" ? from : to)) return;
      if (key === "start") { from = v; paint(); player.frames = many(); player.setFrames(player.frames); player.i = player.frames.length - 1; player.go(player.i, true); } else to = v;
      last();
    });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------- the maze */
  const MAZE = ["########", "#......#", "#.#.##.#", "#.##...#", "#....#.#", "########"];
  // A larger one: corridors that reach all rooms at the odd places, and a few more holes, so that there are also circles.
  function corridors(rows, cols, seed) {
    const rand = rng(seed), pick = (n) => Math.floor(rand() * n), M = range(rows, () => Array(cols).fill("#")), ends = [[1, 1]], WAYS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    M[1][1] = ".";
    while (ends.length) {
      const i = rand() < 0.8 ? ends.length - 1 : pick(ends.length), [y, x] = ends[i], ways = WAYS.filter(([a, b]) => M[y + 2 * a] && M[y + 2 * a][x + 2 * b] === "#");
      if (!ways.length) { ends.splice(i, 1); continue; }
      const [a, b] = ways[pick(ways.length)];
      M[y + a][x + b] = M[y + 2 * a][x + 2 * b] = ".";
      ends.push([y + 2 * a, x + 2 * b]);
    }
    for (let holes = Math.round((rows * cols) / 85); holes;) {
      const y = 1 + pick(rows - 2), x = 1 + pick(cols - 2), up = M[y - 1][x] + M[y + 1][x], side = M[y][x - 1] + M[y][x + 1];
      if (M[y][x] === "#" && (up + side === "..##" || up + side === "##..")) { M[y][x] = "."; holes--; }
    }
    return M.map((row) => row.join(""));
  }
  /* Both searches of the chapter, on a maze in one list. A square has the number y · width + x. For each square that we
     reach, `previous` is the square before it, and `steps` the length of this way. */
  function explored(M, start, deep) {
    const { floor, cols } = M, previous = new Map([[start, -1]]), steps = new Map([[start, 0]]), order = [], WAYS = [-cols, cols, -1, 1];
    const go = (p, next) => { previous.set(next, p); steps.set(next, steps.get(p) + 1); };
    if (deep) (function explore(p) { order.push(p); for (const w of WAYS) if (floor[p + w] && !previous.has(p + w)) { go(p, p + w); explore(p + w); } })(start);
    else { order.push(start); for (const p of order) for (const w of WAYS) if (floor[p + w] && !previous.has(p + w)) { go(p, p + w); order.push(p + w); } }
    return { order, previous, steps, far: Math.max(...steps.values()), way(p) { const out = []; if (previous.has(p)) for (let q = p; q >= 0; q = previous.get(q)) out.unshift(q); return out; } };
  }

  register("maze", (fig) => {
    const small = narrow(fig), W = small ? 420 : 780, fi = V.lang === "fi", Q = small ? 50 : 52, B = 31;
    const ui = frame(fig, { title: t("The way through a maze", "Miten labyrintin läpi pääsee?"), tabs: [["few", t("A small maze", "Pieni labyrintti")], ["many", t("A large maze", "Suuri labyrintti")]], tab: "few", onTab(key) { tab = key; turn(); } });
    const board = new Board(ui, W, 6 * Q + 18), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: { deep: `
void explore(std::vector<std::string>& maze, int y, int x) {
    if (maze[y][x] != '.') {
        return;
    }
    maze[y][x] = 'o';  §mark
    explore(maze, y - 1, x);  §w0,back
    explore(maze, y + 1, x);  §w1,back
    explore(maze, y, x - 1);  §w2,back
    explore(maze, y, x + 1);  §w3,back
}`, wide: `
for (int i = 0; i < queue.size(); i++) {
    auto [y, x] = queue[i];
    for (auto [dy, dx] : directions) {
        int next_y = y + dy;
        int next_x = x + dx;
        if (maze[next_y][next_x] == '.' && distance[next_y][next_x] == -1) {
            distance[next_y][next_x] = distance[y][x] + 1;  §flow
            queue.push_back({next_y, next_x});  §flow
        }
    }
}` },
      python: { deep: fi ? `
def explore(grid, y, x):
    if grid[y][x] != 0:
        return

    print("visit", y, x)  §mark
    grid[y][x] = 2  §mark

    explore(grid, y - 1, x)  §w0,back
    explore(grid, y + 1, x)  §w1,back
    explore(grid, y, x - 1)  §w2,back
    explore(grid, y, x + 1)  §w3,back` : `
def explore(maze, y, x):
    if maze[y][x] != ".":
        return
    maze[y][x] = "o"  §mark
    explore(maze, y - 1, x)  §w0,back
    explore(maze, y + 1, x)  §w1,back
    explore(maze, y, x - 1)  §w2,back
    explore(maze, y, x + 1)  §w3,back`, wide: `
for y, x in queue:
    for dy, dx in directions:
        next_y = y + dy
        next_x = x + dx
        if maze[next_y][next_x] == "." and distance[next_y][next_x] == -1:
            distance[next_y][next_x] = distance[y][x] + 1  §flow
            queue.append((next_y, next_x))  §flow` },
    });
    // The large maze: first the walls and the floor, then the colours of the distances, and then the way.
    const q = small ? 15 : 14, tone = (b) => ramp(b / (B - 1));
    const ground = new Lines(board, [["var(--vz-wall-rim)", q + 1.6], ["var(--vz-wall)", q + 0.4], ["var(--vz-floor-dim)", q - 2], ["var(--vz-floor)", q - 3.4]]);
    const flood = new Lines(board, range(B, (b) => [tone(b), q - 4]), { fade: 2.2, light: 0.45 });
    const light = new Lines(board, [["color-mix(in srgb, var(--vz-ok) 45%, var(--vz-floor))", q - 4], ["var(--vz-ok)", 3.6]], { fade: 1.5, light: 0.8 });
    const read = (rows) => ({ rows: rows.length, cols: rows[0].length, floor: rows.join("").split("").map((c) => c === ".") });
    const two = { few: { M: read(MAZE), start: 9, end: 38 }, many: null };
    let tab = "few", deep = fi, player = null, held = false, S = null, forPaper = false;
    const gpu = workerStage(fig, board.wrap, LABYRINTH_WORKER, {
      id: "maze", plain: false,
      label: t("3D stone labyrinth. Drag to orbit, double-click to reset, click a wall to open or close it, click a floor square to move the end.", "3D-kivilabyrintti. Pyöritä vetämällä, klikkaa seinää avataksesi tai sulkeaksesi sen."),
      onMessage(m) {
        if (m.type === "picked" && tab === "many" && m.hit) {
          const N = now(), { M, start, end } = N, p = m.hit.p, y = Math.floor(p / M.cols), x = p % M.cols;
          if (y < 1 || x < 1 || y > M.rows - 2 || x > M.cols - 2) return;
          if (!M.floor[p] || m.tag === "wall") { toggle(p); return; }
          if (m.tag === "start") { if (p !== end) { N.start = p; result(); } }
          else if (p !== start) { N.end = p; result(); }
        }
      },
      onFail() { if (tab === "many" && player) { S.painted = false; draw(player.frames[player.i], true); } },
    });
    if (gpu) {
      gpu.setActive(false);
      let drag = null;
      gpu.hit.addEventListener("pointerdown", (e) => { if (e.button) return; try { gpu.hit.setPointerCapture(e.pointerId); } catch {} drag = { x: e.clientX, y: e.clientY, far: false, shift: e.shiftKey }; gpu.hit.classList.add("is-held"); });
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
          gpu.tell({ type: "pick", at: [e.clientX - rect.left, e.clientY - rect.top], tag: drag.shift ? "start" : "click" });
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
      V.onPaper(() => { forPaper = true; if (tab === "many" && player && S) { S.painted = false; draw(player.frames[player.i], true); } }, true);
      addEventListener("afterprint", () => { forPaper = false; if (tab === "many" && player && S) { S.painted = false; draw(player.frames[player.i], true); } });
    }
    const use3D = () => !!(gpu && gpu.alive && tab === "many" && !forPaper);
    const large = (seed) => { const M = read(small ? corridors(37, 27, seed) : corridors(25, 55, seed)); return { M, start: M.cols + 1, end: M.floor.length - M.cols - 2 }; };
    const now = () => two[tab], X = (p) => (tab === "few" ? (W - 8 * Q) / 2 + Q / 2 : (W - now().M.cols * q) / 2 + q / 2) + (p % now().M.cols) * (tab === "few" ? Q : q), Y = (p) => (tab === "few" ? 12 + Q / 2 : 26 + q / 2) + Math.floor(p / now().M.cols) * (tab === "few" ? Q : q);

    /* ------------------------------ the steps */
    function film1() {
      S = explored(now().M, now().start, deep);
      if (tab === "many") return [...range(15, (i) => ({ p: "flow", u: i / 14, hold: i ? 0.55 : 1.2 })), { p: "way", u: 1 }];
      const F = [{ p: "graph", k: 0, d: -1, hold: 2.6 }], { order, previous } = S;
      if (!deep) return [...F, ...range(S.far + 1, (d) => ({ p: "flow", d, k: order.length, hold: d ? 0.8 : 1.4 })), { p: "way", d: S.far, k: order.length }];
      order.forEach((p, i) => {
        const from = previous.get(p);
        if (i && from !== order[i - 1]) F.push(homeward(order[i - 1], from, i));
        F.push({ p: "mark", at: p, k: i + 1, way: [-now().M.cols, now().M.cols, -1, 1].indexOf(p - from), hold: i ? 0.65 : 1.2 });
      });
      F.push(homeward(order[order.length - 1], now().start, order.length), { p: "way", k: order.length });
      const dead = F.findIndex((f) => f.p === "back");      // from the first dead end on, the steps share a caption
      F.forEach((f, i) => { f.later = i > dead; });
      return F;
    }
    // The search goes back from a square without new neighbours to the last one with another way.
    function homeward(from, to, k) { const run = [from]; while (run[run.length - 1] !== to) run.push(S.previous.get(run[run.length - 1])); return { p: "back", at: to, run, k, hold: 0.9 + 0.12 * run.length }; }

    function draw(f, instant) {
      const { M, start, end } = now(), way = f.p === "way" ? S.way(end) : [], L = tab === "few" ? drawFew(f, instant, M, start, end, way) : drawMany(f, instant, M, start, end, way);
      if (!use3D()) for (const [k, p] of [["start", start], ["end", end]]) L.push(...flag(k, Math.max(25, Math.min(W - 25, X(p))), Y(p) + (tab === "few" ? -Q / 2 - 3 : (q + 6) * (p < M.floor.length / 2 ? -1 : 1))));
      board.draw(L, instant);
      const done = f.p === "way", seen = tab === "many" ? (done ? S.order.length : f.count) : deep || done ? f.k : S.order.filter((p) => S.steps.get(p) <= f.d).length;
      show([[t("squares visited", "ruutuja käyty"), seen], [t("steps to the end", "askelia loppuun"), done ? (way.length ? way.length - 1 : "–") : "–", done && way.length ? "is-ok" : ""]]);
      program.set(...(f.p === "mark" ? ["mark", ...(f.way >= 0 ? [`w${f.way}`] : [])] : f.p === "back" ? [] : f.p === "flow" && f.d > 0 ? ["flow"] : []));
      ui.setCaption(say(f));
    }
    function drawFew(f, instant, M, start, end, way) {
      const L = [], S2 = Q - 7, { order, previous, steps, far } = S, on = new Set(way), stack = new Set(), tree = [], wide = !deep;
      if (deep && f.at != null) for (let p = f.at; p >= 0; p = previous.get(p)) stack.add(p);
      const seen = new Set(wide ? order.filter((p) => steps.get(p) <= f.d) : order.slice(0, f.k)), number = (p) => (wide ? steps.get(p) : order.indexOf(p) + 1), late = (p) => (instant ? 0 : f.p === "back" ? 0.09 * Math.max(0, f.run.indexOf(p)) : f.p === "way" && on.has(p) ? 0.06 * way.indexOf(p) : 0);
      const look = (p) => (on.has(p) ? { c: "is-ok is-f" } : wide ? { v: steps.get(p) / Math.max(far, 1) } : p === f.at ? { c: "is-cur is-f" } : { c: stack.has(p) ? "is-cur" : "is-done" });
      L.push({ k: "floor", t: "area", x: X(0) - Q / 2 + 8, y: Y(0) - Q / 2 + 8, w: 8 * Q - 16, h: 6 * Q - 16, r: 8, c: "is-floor" });
      M.floor.forEach((free, p) => {
        if (!free) return;
        for (const w of [1, M.cols]) if (M.floor[p + w]) {      // the edges of the graph, and the ones that the search used
          const a = previous.get(p + w) === p ? p : previous.get(p) === p + w ? p + w : -1, b = a === p ? p + w : p, used = a >= 0 && seen.has(b);
          if (used) tree.push({ k: `b${b}`, t: "line", x: X(a), y: Y(a), x2: X(b), y2: Y(b), start: [X(a), Y(a)], time: 0.25, ease: "lin", ...look(b), c: `${look(b).c || ""} is-wide`, delay: late(b), g: 0 });
          else L.push({ k: `g${p}-${p + w}`, t: "line", x: X(p), y: Y(p), x2: X(p + w), y2: Y(p + w), c: "is-bold", o: 0.7 });
        }
      });
      L.push(...tree);
      M.floor.forEach((free, p) => {
        const y = Math.floor(p / M.cols), x = p % M.cols, inner = y > 0 && x > 0 && y < M.rows - 1 && x < M.cols - 1, own = p === start || p === end, where = t(`row ${y}, column ${x}`, `rivi ${y}, sarake ${x}`);
        if (!free) return;
        L.push({ k: `n${p}`, t: "dot", x: X(p), y: Y(p), r: 5, z: 0, g: 0 });
        L.push({ k: `f${p}`, t: "area", x: X(p) - Q / 2 + 2, y: Y(p) - Q / 2 + 2, w: Q - 4, h: Q - 4, r: 8, c: `is-line is-soft ${own ? "is-grab" : inner ? "is-pick" : ""}`, say: own ? t("can be moved", "voi siirtää") : t(`floor, ${where}`, `lattia, ${where}`) });
        if (seen.has(p)) L.push({ k: `s${p}`, t: "cell", x: X(p), y: Y(p), w: S2, h: S2, r: 8, s: String(number(p)), f: 18, ...look(p), g: p === f.at || (wide && f.p === "flow" && steps.get(p) === f.d) ? 0.25 : 0, z: 0.3, delay: late(p), start: previous.get(p) >= 0 ? [X(previous.get(p)), Y(previous.get(p))] : null, time: 0.3, ease: "out" });
        else if (f.p === "way" && p === end) L.push({ k: `s${p}`, t: "cell", x: X(p), y: Y(p), w: S2, h: S2, r: 8, s: "−1", f: 17, c: "is-bad", z: 0.3 });
      });
      M.floor.forEach((free, p) => {
        const y = Math.floor(p / M.cols), x = p % M.cols, inner = y > 0 && x > 0 && y < M.rows - 1 && x < M.cols - 1;
        if (!free) L.push({ k: `w${p}`, t: "cell", x: X(p), y: Y(p), w: Q - 2, h: Q - 2, r: 7, s: inner || (y && x) ? "" : String(y || x), f: 12, c: `is-wall ${inner ? "is-pick" : ""}`, g: 0, z: 1, say: t(`wall, row ${y}, column ${x}`, `seinä, rivi ${y}, sarake ${x}`) });
      });
      if (f.p === "back") L.push(...f.run.slice(1).map((p, i) => ({ k: `r${f.run[i]}`, t: "line", x: X(f.run[i]), y: Y(f.run[i]), x2: X(p), y2: Y(p), start: [X(f.run[i]), Y(f.run[i])], c: "is-done is-wide is-flow", time: 0.09, ease: "lin", delay: instant ? 0 : 0.09 * i, g: 0.15 })));
      return L;
    }
    // All lines of the large maze. The colours have moments from 0 to 100, and the way has the moments from 101 to 111.
    function paint() {
      const { M, end } = now(), { order, previous, steps, far } = S, { cols, rows, floor } = M, n = order.length;
      let E = [], K = [], A = [], Z = [];
      const add = (a, b, kind, u, w) => { E.push(X(a), Y(a), X(b), Y(b)); K.push(kind); A.push(u); Z.push(w); }, give = (lines, timed) => { lines.set({ ends: E, kind: K, ...(timed ? { from: A, to: Z } : {}) }); E = []; K = []; A = []; Z = []; };
      for (const kind of [0, 1]) { for (let y = 0; y < rows; y++) add(y * cols, y * cols + cols - 1, kind); add(0, (rows - 1) * cols, kind); add(cols - 1, rows * cols - 1, kind); }
      for (const kind of [2, 3]) floor.forEach((free, p) => { if (!free) return; add(p, p, kind); for (const w of [1, cols]) if (floor[p + w]) add(p, p + w, kind); });
      for (let i = 0; i < E.length; i += 4) { const k = K[i / 4]; if (k === 2) { E[i + 1] -= 0.7; E[i + 3] -= 0.7; } else if (k === 3) { E[i + 1] += 0.5; E[i + 3] += 0.5; } }      // a shadow at the upper side of each corridor
      give(ground);
      const kind = (p) => Math.round((steps.get(p) / Math.max(far, 1)) * (B - 1)), when = (p, i) => (deep ? (100 * i) / (n - 1 || 1) : (100 * steps.get(p)) / Math.max(far, 1));
      order.map((p, i) => [p, i]).reverse().forEach(([p, i]) => { const a = previous.get(p), to = when(p, i); if (a < 0) add(p, p, 0, 0, 0); else add(a, p, kind(p), deep ? to - 100 / n : when(a), to); });
      order.forEach((p, i) => { for (const w of [1, -1, cols, -cols]) if (previous.has(p + w) && previous.get(p) !== p + w && previous.get(p + w) !== p && when(p + w, order.indexOf(p + w)) <= when(p, i)) add(p, p + w, kind(p), when(p, i), when(p, i) + 0.6); });      // two squares that the search found on different ways
      give(flood, true);
      const way = S.way(end), m = Math.max(1, way.length - 1);
      for (const k of [0, 1]) way.forEach((p, i) => { if (i) add(way[i - 1], p, k, 101 + (10 * (i - 1)) / m, 101 + (10 * i) / m); });
      give(light, true);
      S.painted = true;
    }
    function drawMany(f, instant, M, start, end) {
      if (use3D()) {
        if (!S.painted3D) {
          const { cols, rows, floor } = M, n = cols * rows, { order, steps, far } = S, oLen = order.length;
          const wallOpenT = new Float32Array(n), cellWhen = new Float32Array(n).fill(-1), cellVal = new Float32Array(n);
          for (let p = 0; p < n; p++) wallOpenT[p] = floor[p] ? -1 : 1e9;
          order.forEach((p, i) => {
            cellWhen[p] = deep ? (100 * i) / Math.max(1, oLen - 1) : (100 * steps.get(p)) / Math.max(1, far);
            cellVal[p] = steps.get(p) / Math.max(1, far);
          });
          gpu.tell({
            type: "scene", mode: "search", cols, rows, wallOpenT, cellWhen, cellVal,
            way: S.way(end), wayFrom: 101, wayTo: 111,
            beacons: [{ p: start, kind: "start" }, { p: end, kind: "end" }],
            clock: instant || f.quick ? (f.p === "way" ? 126 : 100 * f.u) : 0,
          });
          S.painted3D = true;
        }
        gpu.tell({ type: "clock", to: f.p === "way" ? 126 : 100 * f.u, seconds: instant || f.quick ? 0 : f.p === "way" ? 2.1 : 0.52 });
        f.count = deep ? Math.max(1, Math.round(f.u * S.order.length)) : S.order.filter((p) => S.steps.get(p) <= f.u * S.far + 1e-9).length;
        return [];
      }
      if (!S.painted) paint();
      board.clock(f.p === "way" ? 126 : 100 * f.u, instant || f.quick ? 0 : f.p === "way" ? 2.4 : 0.52);
      f.count = deep ? Math.max(1, Math.round(f.u * S.order.length)) : S.order.filter((p) => S.steps.get(p) <= f.u * S.far + 1e-9).length;
      return [["a", start, "is-cur"], ["b", end, "is-ok"]].map(([k, p, c]) => ({ k: `o${k}`, t: "dot", x: X(p), y: Y(p), r: q * 0.42, c: `${c} is-f`, g: 0.3, z: 0.5 }));
    }
    function say(f) {
      const way = f.p === "way" ? S.way(now().end) : [], n = way.length - 1, best = f.p === "way" && deep && way.length ? explored(now().M, now().start, false).steps.get(now().end) : n;
      if (f.p === "graph") return t("The squares of the floor are the nodes of a graph, with an edge between any two squares that are next to each other.", "Lattiaruudut ovat verkon solmuja, ja kahden ruudun välillä on kaari, jos ruudut ovat vierekkäin.");
      if (f.p === "way" && !way.length) return t("Now there's no way from the start to the end. The search has been everywhere it could go without getting there.", "Nyt alusta ei ole reittiä loppuun, joten haku ei koskaan pääse sinne.");
      const more = tab === "few" ? t("You can open or close a wall with a click, and drag the start and the end.", "Voit avata tai sulkea seinän klikkaamalla ruutua ja raahata alkua ja loppua.") : t("You can drag the start and the end, and open a wall with a click.", "Voit raahata alkua ja loppua ja avata seinän klikkaamalla.");
      if (f.p === "way") return !deep ? t(`The shortest way has **${plural(n, "step")}**. ${more}`, `Lyhin reitti on **${plural(n, "askel", "askelta")}**. ${more}`)
        : n > best ? t(`Depth-first search has found a way with ${plural(n, "step")}, although the **shortest** one has only ${best}. ${more}`, `Syvyyshaku löysi reitin, jossa on ${plural(n, "askel", "askelta")}, mutta **lyhimmässä** on vain ${best}. ${more}`)
          : t(`Here depth-first search has found a way with ${plural(n, "step")}, and for once, there's no shorter one. ${more}`, `Tässä syvyyshaku löysi reitin, jossa on ${plural(n, "askel", "askelta")}, eikä lyhyempää ole. ${more}`);
      if (tab === "many") return deep ? t("Depth-first search follows a single corridor until it can't go on. The colour of a square shows how long the way was that led there.", "Syvyyshaku seuraa yhtä käytävää niin kauan kuin se pääsee eteenpäin. Ruudun väri kertoo, kuinka pitkää reittiä haku tuli.") : t("Breadth-first search flows into all of the corridors at once. The colour of a square shows its distance from the start.", "Leveyshaku etenee kaikissa käytävissä samaan aikaan. Ruudun väri kertoo sen etäisyyden alusta.");
      if (f.p === "flow") return t("Breadth-first search spreads from the start in all directions. The number in a square is its **distance** from the start.", "Leveyshaku etenee alusta kaikkiin suuntiin. Ruudussa oleva luku on sen **etäisyys** alusta.");
      if (f.p === "mark" && !f.later) return t("Depth-first search goes on to the next free square for as long as it can. The numbers show the order.", "Syvyyshaku jatkaa seuraavaan vapaaseen ruutuun niin kauan kuin se pääsee. Luvut kertovat järjestyksen.");
      return f.p === "back" && f.k === S.order.length ? t("There are no new squares left. All of the calls end, and the search **goes back** to the start.", "Uusia ruutuja ei enää ole, joten kaikki kutsut päättyvät ja haku **palaa** alkuun.") : t("At a dead end, the search **goes back** to the last square that still has a new neighbour, and continues from there.", "Umpikujasta haku **palaa** viimeiseen ruutuun, jolla on vielä uusi naapuri, ja jatkuu siitä.");
    }

    /* ------------------------------ changes */
    const code = () => { const on = tab === "few" && (deep || !fi), b = ui.head.querySelector(".code-switch"); for (const el of [ui.side, b]) if (el) el.style.display = on ? "" : "none"; ui.main.classList.toggle("is-split", on); program.show(deep ? "deep" : "wide"); };
    function turn() {
      if (tab === "many" && !two.many) two.many = large(7);
      const clear = { ends: [] };
      if (tab === "few" || use3D()) { ground.set(clear); flood.set(clear); light.set(clear); }
      const curH = tab === "few" ? 6 * Q + 18 : now().M.rows * q + 52;
      board.size(W, curH);
      if (gpu && gpu.alive) {
        gpu.own.style.setProperty("--w", W);
        gpu.own.style.setProperty("--h", curH);
        gpu.setActive(tab === "many" && !forPaper);
      }
      fresh.style.display = tab === "many" ? "" : "none";
      code();
      replay(player, film1());
    }
    const result = () => { const F = film1(); F[F.length - 1].quick = true; swap(player, F); };
    function toggle(p) {
      const { M, start, end } = now(), y = Math.floor(p / M.cols), x = p % M.cols;
      if (y < 1 || x < 1 || y > M.rows - 2 || x > M.cols - 2 || p === start || p === end) return;
      M.floor[p] = !M.floor[p];
      result();
    }
    player = film(fig, film1(), 900, draw, say);
    const bar = tools(ui);
    bar.toggle(t("Search", "Haku"), (fi ? ["deep", "wide"] : ["wide", "deep"]).map((k) => [k, k === "deep" ? t("depth-first", "syvyyshaku") : t("breadth-first", "leveyshaku")]), deep ? "deep" : "wide", (k) => { deep = k === "deep"; code(); replay(player, film1()); });
    const fresh = bar.button(t("New maze", "Uusi labyrintti"), () => { two.many = large(1 + Math.floor(Math.random() * 1e6)); replay(player, film1()); });
    fresh.style.display = "none";
    code();
    board.pick((key) => { if (tab === "few" && /^[wf]\d/.test(key)) toggle(+key.slice(1)); });
    board.svg.addEventListener("click", (e) => {
      if (tab === "few" || held || e.target.closest("[data-key]")) return;
      const { M } = now(), [x, y] = board.at(e), col = Math.round((x - X(0)) / q), row = Math.round((y - Y(0)) / q);
      if (col >= 0 && row >= 0 && col < M.cols && row < M.rows) toggle(row * M.cols + col);
    });
    board.drag((key, x, y, phase) => {
      const N = now(), which = key === "start" || key === `f${N.start}` ? "start" : "end";
      if (phase !== "move") { if (phase === "start") held = which; else setTimeout(() => { held = false; }); return; }
      let best = -1, least = Infinity;
      N.M.floor.forEach((free, p) => { const d = free && p !== N[held === "start" ? "end" : "start"] ? Math.hypot(X(p) - x, Y(p) - y) : Infinity; if (d < least) { least = d; best = p; } });
      if (best < 0 || best === N[held]) return;
      N[held] = best;
      result();
    });
    player.playWhenVisible();
  });

  /* ---------------------------------------------------- the sliding puzzle */
  // All positions of the puzzle that can be solved, in the order of a breadth-first search from the solved position. A
  // position is a number with nine digits in base 9, and `next` has the numbers of the positions one move further.
  const PLACES = range(9, (i) => 9 ** (8 - i)), STEPS = range(9, (e) => [e - 3, e + 3, e % 3 ? e - 1 : -1, e % 3 < 2 ? e + 1 : -1].map((p) => (p >= 0 && p < 9 ? p : -1)));      // the empty place moves up, down, left, right
  const codeOf = (text) => [...text].reduce((sum, c) => 9 * sum + +c, 0), digit = (code, i) => Math.floor(code / PLACES[i]) % 9;
  const ALL = { size: 181440, n: 0, code: null, hole: null, next: null, distance: null, first: [0], table: null };
  function find(code) {      // the number of a position, or the free slot for it
    const { table, code: codes } = ALL;
    let slot = Math.imul(code, 0x9e3779b1) >>> 13;
    while (table[slot] >= 0 && codes[table[slot]] !== code) slot = (slot + 1) & 0x7ffff;
    return slot;
  }
  // The search in pieces. It returns true when all positions are there.
  function explorePuzzle(pieces = 9000) {
    if (!ALL.table) {
      Object.assign(ALL, { code: new Int32Array(ALL.size), hole: new Uint8Array(ALL.size), next: new Int32Array(4 * ALL.size).fill(-1), distance: new Uint8Array(ALL.size), table: new Int32Array(1 << 19).fill(-1), i: 0, n: 1 });
      ALL.code[0] = codeOf("123456780"); ALL.hole[0] = 8; ALL.table[find(ALL.code[0])] = 0;
    }
    for (const stop = Math.min(ALL.size, ALL.i + pieces); ALL.i < stop; ALL.i++) {
      const i = ALL.i, code = ALL.code[i], e = ALL.hole[i];
      for (let k = 0; k < 4; k++) {
        const p = STEPS[e][k];
        if (p < 0) continue;
        const next = code + digit(code, p) * (PLACES[e] - PLACES[p]), slot = find(next);
        if (ALL.table[slot] < 0) {
          const v = ALL.n++, d = ALL.distance[i] + 1;
          ALL.table[slot] = v; ALL.code[v] = next; ALL.hole[v] = p; ALL.distance[v] = d;
          if (ALL.first.length === d) ALL.first.push(v);
        }
        ALL.next[4 * i + k] = ALL.table[slot];
      }
    }
    return ALL.i === ALL.size;
  }
  const numberOf = (code) => { while (!explorePuzzle()); return ALL.table[find(code)]; };
  /* The searches of the chapter: `solve` from one side, and `count_moves` from both sides. `level[v]` is the round in which
     position v was visited (−1: never), `nth[v]` its number in the order of the visits, and `side[v]` is 1 for the search from the end. */
  function search(start, both) {
    const level = new Int8Array(ALL.size).fill(-1), side = new Uint8Array(ALL.size), previous = new Int32Array(ALL.size).fill(-1), counts = [both ? 2 : 1], nth = new Int32Array(ALL.size);
    level[start] = 0;
    if (!both) {
      const queue = [start];
      for (let i = 0; i < queue.length && level[0] < 0; i++) for (let k = 0; k < 4; k++) {
        const u = queue[i], v = ALL.next[4 * u + k];
        if (v >= 0 && level[v] < 0) { level[v] = level[u] + 1; previous[v] = u; nth[v] = queue.length; queue.push(v); counts[level[v]] = queue.length; }
      }
      return { level, side, previous, counts, nth, visited: queue.length, meet: null, rounds: level[0] };
    }
    if (!start) return { level, side, previous, counts: [1], nth, visited: 1, meet: null, rounds: 0 };
    level[0] = 0; side[0] = 1;
    let A = [start], B = [0], own = 0, visited = 2, rounds = 0;
    for (;;) {
      if (A.length > B.length) { [A, B] = [B, A]; own = 1 - own; }
      rounds++;
      const next = [];
      for (const u of A) for (let k = 0; k < 4; k++) {
        const v = ALL.next[4 * u + k];
        if (v < 0) continue;
        if (level[v] >= 0 && side[v] !== own) { counts[rounds] = visited; return { level, side, previous, counts, nth, visited, meet: own ? [v, u] : [u, v], rounds }; }
        if (level[v] < 0) { level[v] = rounds; side[v] = own; previous[v] = u; nth[v] = visited++; next.push(v); }
      }
      counts[rounds] = visited;
      A = next;
    }
  }

  /* Places for all positions on a map of the size [w, h]: a band for each distance. Every position has the same area, so a
     band is as large as the number of its positions, and only the first bands are a bit larger than that. */
  function bandsOf(w, h) {
    const counts = ALL.first.map((v, d) => (ALL.first[d + 1] || ALL.size) - v), x = new Float32Array(ALL.size), y = new Float32Array(ALL.size), size = new Float32Array(ALL.size), LEAST = 9, GAP = 3, BEND = 18;
    const plan = (rho) => {
      const areas = counts.map((n) => n * Math.max(rho, Math.min(13, 240 / n))), sum = areas.reduce((a, b) => a + b, 0), out = [];
      let at = 0, done = 0;
      areas.forEach((area, d) => { const q = (done + area / 2) / sum, high = Math.max(3, Math.min(h * Math.sqrt(1 - Math.abs(2 * q - 1) ** 3.4), area / LEAST)), wide = area / high; out.push({ at, wide, high, dot: Math.sqrt(area / counts[d]) }); at += wide + GAP; done += area; });
      return { out, width: at - GAP };
    };
    let lo = 0.1, hi = 3;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (plan(mid).width > w - BEND) hi = mid; else lo = mid; }
    const { out } = plan(lo), rand = rng(3), near = (width) => (rand() - 0.5) * width;      // evenly spread, but not in a pattern
    counts.forEach((n, d) => { for (let i = 0; i < n; i++) { const v = ALL.first[d] + i, u = (i + 0.5 + near(n < 100 ? 0 : 9)) / n - 0.5, b = out[d]; x[v] = BEND + b.at + b.wide * (n < 3 ? 0.5 : (i * 0.7548776662 + 0.31 + near(n < 100 ? 0 : 0.09) + 1) % 1) - BEND * (2 * u * b.high / h) ** 2; y[v] = h / 2 + u * b.high; size[v] = b.dot / out[25].dot; } });
    return { x, y, size, mid: out.map((b) => BEND + b.at + b.wide / 2), high: out.map((b) => b.high) };
  }

  register("sliding-puzzle", (fig) => {
    const small = narrow(fig), W = small ? 420 : 780, H = { play: small ? 398 : 368, all: small ? 700 : 420 }, MAP = small ? [10, 34, 374, 640] : [26, 22, 734, 360], FIRST = "273405618", TILES = "16417358678532147856", DIM = 32;
    const ui = frame(fig, { title: "The shortest solutions of a puzzle", tabs: [["play", "The puzzle"], ["all", "All positions"]], tab: "play", onTab(key) { tab = key; turn(); } });
    const board = new Board(ui, W, H.play), show = facts(ui.stage);
    const cloud = new Points(board, MAP, { palette: [...range(32, (d) => ramp(d / 31)), "color-mix(in srgb, var(--vz-c7) 24%, var(--fig))", "var(--vz-cur)", "var(--vz-ok)"], size: small ? 1.15 : 1.3, under: true });
    let tab = "play", view = "way", player = null, map = null, S = null, made = 0, turnBy = 0;

    /* ------------------------------ positions and films */
    // The first solution is written down, because the search through all positions begins only when the figure is on the screen.
    let way = [...TILES].reduce((list, tile) => { const p = [...list[list.length - 1]], a = p.indexOf("0"), b = p.indexOf(tile); [p[a], p[b]] = [p[b], p[a]]; return [...list, p.join("")]; }, [FIRST]);
    const textOf = (v) => range(9, (i) => digit(ALL.code[v], i)).join(""), at = (text) => numberOf(codeOf(text));
    // A shortest solution: from each position to one with a smaller distance.
    function solution(text) { const out = [text]; for (let v = at(text); v;) { v = Array.from(ALL.next.subarray(4 * v, 4 * v + 4)).find((u) => u >= 0 && ALL.distance[u] < ALL.distance[v]); out.push(textOf(v)); } return out; }
    const steps = () => (tab === "all" && view !== "way" ? [...range(S.rounds + 1, (k) => ({ p: "round", k, hold: k ? 0.9 : 3.4 })), { p: "met", k: S.rounds }] : way.map((text, i) => ({ p: "way", i, text, hold: i ? 1 : 3.4, paper: !i })));
    const here = () => { const f = player.frames[player.i]; return f.p === "way" ? f.text : way[0]; };

    /* ------------------------------ the drawing */
    function draw(f, instant) {
      const L = [], text = f.p === "way" ? f.text : way[0], left = f.p === "way" ? way.length - 1 - f.i : way.length - 1, hole = text.indexOf("0"), play = tab === "play";
      const q = play ? 92 : small ? 32 : 38, x0 = play ? W / 2 - q : (small ? 18 : 24) + q / 2, y0 = play ? 16 + q / 2 : 14 + q / 2, X = (p) => x0 + (p % 3) * q, Y = (p) => y0 + Math.floor(p / 3) * q, pad = play ? 7 : 4;
      if (!play) drawMap(f, instant, L);
      L.push({ k: "tray", t: "area", x: x0 - q / 2 - pad, y: y0 - q / 2 - pad, w: 3 * q + 2 * pad, h: 3 * q + 2 * pad, r: play ? 20 : 10 });
      for (let n = 1; n <= 8; n++) { const p = text.indexOf(String(n)), near = STEPS[hole].includes(p); L.push({ k: `t${n}`, t: "cell", x: X(p), y: Y(p), w: q - (play ? 7 : 4), h: q - (play ? 7 : 4), r: play ? 15 : 7, s: String(n), f: play ? 34 : 15, v: (n - 1) / 7, c: near ? "is-pick" : "", g: 0.03, z: play ? 0.9 : 0.5, say: `tile ${n}, slides into the empty place` }); }
      if (play) {      // one mark for each move that is still needed
        const a = small ? 12 : 20, y = H.play - 28, X0 = W / 2 - 15 * a;
        for (let d = 1; d <= 31; d++) L.push({ k: `m${d}`, t: "cell", x: X0 + (d - 1) * a, y, w: a - 3.5, h: 13, r: 4, ...(d <= left ? { v: d / 31 } : { c: "is-slot" }), g: d === left ? 0.3 : 0, z: d <= left ? 0.3 : 0 });
        L.push({ k: "left", t: "text", x: left ? X0 + (left - 1) * a : X0, y: y - 19, s: String(left), f: 17, c: "is-strong", from: null });
        L.push({ k: "l31", t: "text", x: X0 + 30 * a, y: y + 17, s: "31", f: 11 }, { k: "l1", t: "text", x: X0, y: y + 17, s: "1", f: 11 });
      }
      board.draw(L, instant);
      if (f.p === "way") show([["moves so far", made + f.i], ["moves still needed", left, left ? "" : "is-ok"]]);
      else show(f.p === "met" ? [["one search", comma(S.one)], ["two searches", comma(S.two), "is-ok"]] : [["round", f.k], ["positions visited", comma(S.counts[f.k])]]);
      ui.setCaption(say(f));
    }
    const spot = (v) => (small ? [MAP[0] + map.y[v], MAP[1] + map.x[v]] : [MAP[0] + map.x[v], MAP[1] + map.y[v]]);
    function drawMap(f, instant, L) {
      if (f.p === "way") { if (cloud.look !== "way") paint(); } else { if (cloud.look !== S) paint(); board.clock(f.k, instant ? 0 : 0.42); }
      const list = f.p === "met" ? S.path : way.map(at), now = f.p === "way" ? f.i : 0, met = f.p === "met";
      if (f.p !== "round") for (let i = 1; i < list.length; i++) {
        const [x, y] = spot(list[i - 1]), [x2, y2] = spot(list[i]);
        L.push({ k: `p${list[i]}`, t: "line", x, y, x2, y2, c: "is-strong is-bold", o: i <= now ? 0.35 : 1, start: [x, y], time: 0.05, ease: "lin", delay: instant || f.quick ? 0 : met || !now ? 0.05 * i : 0, g: 0.05 });
      }
      if (f.p !== "way") { const [x, y] = spot(0); L.push({ k: "goal", t: "dot", x, y, r: 7, c: "is-ok is-f", g: 0.3, z: 0.8 }); }
      const [x, y] = spot(list[now]);
      L.push({ k: "now", t: "dot", x, y, r: 7, c: "is-cur is-f", g: 0.3, z: 0.9 });
      if (met && S.meet) { const [a, b] = S.meet.map(spot); L.push({ k: "meet", t: "dot", x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, r: 9, c: "is-c3 is-f", g: 0.3, z: 1, delay: instant ? 0 : 0.3 }); }
      // The distances, below the bands (on a phone, on the right).
      L.push({ k: "axis", t: "text", ...(small ? { x: W - 8, y: 14, a: "end" } : { x: 24, y: H.all - 36, a: "start" }), s: "moves needed", f: 12 });
      let last = -99;
      map.mid.forEach((m, d) => { if (m - last < (d < 15 ? 26 : 20) && d !== 31) return; last = m; L.push({ k: `d${d}`, t: "text", ...(small ? { x: W - 8, y: MAP[1] + m, a: "end" } : { x: MAP[0] + m, y: H.all - 14 }), s: String(d), f: 11.5 }); });
    }
    // The colours of the cloud: the distances, or the two searches with a moment for each position.
    function paint() {
      const n = ALL.size, place = map.place;
      cloud.look = view === "way" ? "way" : S;
      if (view === "way") { cloud.set({ ...place, c: ALL.distance }, { time: 0.5 }); return; }
      const c = new Uint8Array(n), moment = new Float32Array(n), was = { c: new Uint8Array(n).fill(DIM), size: map.size };
      for (let v = 0; v < n; v++) { const k = S.level[v]; c[v] = 33 + S.side[v]; moment[v] = k < 0 ? 1e6 : k ? k - 1 + (S.nth[v] - S.counts[k - 1]) / Math.max(1, S.counts[k] - S.counts[k - 1]) : 0; }
      cloud.set({ ...place, size: map.lit, c, at: moment, was }, { instant: true });
    }
    function searches() {
      const start = at(way[0]), other = search(start, view !== "both");
      S = search(start, view === "both");
      S.one = view === "both" ? other.visited : S.visited; S.two = view === "both" ? S.visited : other.visited;
      const back = (v) => { const out = []; for (; v >= 0; v = S.previous[v]) out.push(v); return out; };
      S.path = S.meet ? [...back(S.meet[0]).reverse(), ...back(S.meet[1])] : back(0).reverse();
    }
    function say(f) {
      const n = way.length - 1, left = f.p === "way" ? n - f.i : n;
      if (f.p !== "way" && !n) return "The tiles are already in order, which leaves nothing to search for.";
      if (f.p === "round") return view === "both" ? "One search starts at the board's position (blue), the other one at the solved position (green). In every round, the one with the smaller level goes one step further." : "The search starts at the board's position and goes one step further in every round, until it reaches the solved one.";
      if (f.p === "met") return view === "both" ? `After ${plural(n, "round")}, the two searches have met. Together, they've visited only **${comma(S.two)}** positions, whereas a single search needs ${comma(S.one)}.` : `To find a solution with ${plural(n, "move")}, the search has visited **${comma(S.one)}** of the ${comma(ALL.size)} positions.`;
      if (!left) return tab === "play" ? "The tiles are in order. You can mix them again, and slide them yourself with a click." : "This is the solved position. No other position is more than 31 moves away from it.";
      if (tab === "all") return f.i ? `Every move leads to a **neighbouring** band, so a shortest solution goes straight to the ${small ? "top" : "left end"}.` : `Each of the ${comma(ALL.size)} points is a position, and its band shows how many moves it needs. For most of them, it's between 18 and 26. You can click on a point to put its position on the board.`;
      if (!f.i && turnBy) return turnBy < 0 ? `That was a good move. From here, the solution takes only ${plural(left, "move")}.` : `That move took us one step further away from the solution.`;
      return f.i ? "This is a solution with as few moves as possible, so every move brings the board one step closer." : `A tile next to the empty place can slide into it. From here, it takes at least **${plural(left, "move")}** to put the tiles in order. You can click on a tile to move it.`;
    }

    /* ------------------------------ changes */
    // A new position. The film is its solution, and it waits for the reader.
    function set(text, turned = 0, moves = 0) {
      way = solution(text); turnBy = turned; made = moves;
      if (tab === "all" && view !== "way") { searches(); if (turned) swap(player, steps()); else replay(player, steps()); } else swap(player, steps(), 0);
    }
    function slide(p) {
      const text = here(), hole = text.indexOf("0"), i = player.frames[player.i].p === "way" ? player.i : 0;
      if (p < 0 || !STEPS[hole].includes(p)) return;
      const next = [...text]; [next[hole], next[p]] = [next[p], next[hole]];
      const to = next.join(""), closer = ALL.distance[at(to)] - ALL.distance[at(text)];
      set(to, closer, made + i + 1);
      board.voice.textContent = `tile ${text[p]}, ${plural(way.length - 1, "move")} still needed`;
    }
    function turn() {
      player.touched = true;
      const text = here(), i = player.frames[player.i].p === "way" ? player.i : 0;
      if (tab === "all") {
        while (!explorePuzzle());
        if (!map) {      // on a phone, the bands go from the top to the bottom
          map = bandsOf(small ? MAP[3] : MAP[2], small ? MAP[2] : MAP[3]);
          const [x, y] = small ? [map.y, map.x] : [map.x, map.y];
          Object.assign(map, { place: { x: x.map((a) => a / MAP[2]), y: y.map((a) => a / MAP[3]), size: map.size }, lit: map.size.map((a) => Math.max(a, 1.5)) });
        }
      } else { cloud.clear(); cloud.look = null; view = "way"; pick.set("way"); }
      board.size(W, H[tab]);
      pick.el.style.display = tab === "all" ? "" : "none"; solve.style.display = tab === "all" ? "none" : "";
      swap(player, steps(), text === way[i] ? i : 0);
    }
    player = film(fig, steps(), 520, draw, say);
    const bar = tools(ui);
    const pick = bar.toggle("Show", [["way", "a solution"], ["one", "one search"], ["both", "two searches"]], "way", (k) => { way = way.slice(way.indexOf(here())); made = 0; turnBy = 0; view = k; if (k !== "way") searches(); replay(player, steps()); });
    const solve = bar.button("Solve", () => { if (player.i < player.frames.length - 1) player.play(); });
    bar.button("Mix", () => { while (!explorePuzzle()); set(textOf(1 + Math.floor(Math.random() * (ALL.size - 1)))); });
    bar.button("Hardest", () => set("867254301"));
    board.pick((key) => { if (key[0] === "t") slide(here().indexOf(key.slice(1))); });
    // The arrow keys slide a tile: the one that can move in this direction.
    board.wrap.setAttribute("aria-label", "A puzzle with eight tiles. The arrow keys slide a tile into the empty place.");
    board.wrap.addEventListener("keydown", (e) => {
      const hole = here().indexOf("0"), p = { ArrowUp: hole + 3, ArrowDown: hole - 3, ArrowLeft: hole % 3 < 2 ? hole + 1 : -1, ArrowRight: hole % 3 ? hole - 1 : -1 }[e.key];
      if (p == null || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); e.stopImmediatePropagation();
      fig.dispatchEvent(new Event("viz-touch"));
      slide(p);
    }, true);
    // A click on the map puts the nearest position on the board.
    board.svg.addEventListener("click", (e) => {
      if (tab !== "all" || e.target.closest("[data-key^=t]")) return;
      const [x, y] = board.at(e);
      let best = 0, least = 400;
      const [X, Y] = small ? [map.y, map.x] : [map.x, map.y];
      for (let v = 0; v < ALL.size; v++) { const d = (MAP[0] + X[v] - x) ** 2 + (MAP[1] + Y[v] - y) ** 2; if (d < least) { least = d; best = v; } }
      if (least < 400) set(textOf(best));
    });
    pick.el.style.display = "none";
    onView(fig, function piece() { if (!explorePuzzle(6000)) setTimeout(piece, 8); }, 0.1);
    player.playWhenVisible();
  });

  /* ------------------------------------------------ adjacency list vs adjacency matrix */
  register("graph-repr", (fig) => {
    const small = narrow(fig), W = small ? 430 : 840, H = small ? 560 : 356, N = 5;
    let edges = EDGES.map((e) => [...e]), sel = 3, query = "neighbours", edgePair = [0, 3], first = -1;
    const ui = frame(fig, {
      title: t("Adjacency list and adjacency matrix", "Vieruslista vai vierusmatriisi?"),
      tabs: [["neighbours", t("Find neighbours", "Etsi naapurit")], ["check", t("Check one edge", "Tarkista yksi kaari")]],
      tab: query,
      onTab(k) { query = k; first = -1; render(false); },
    });
    const board = new Board(ui, W, H, { min: small ? 340 : 620 }), show = facts(ui.stage);
    const hasEdge = (a, b) => edges.some(([u, v]) => (u === a && v === b) || (u === b && v === a));

    function render(instant) {
      const G = small ? five(54, 46, 260, 118, { r: 21, f: 17 }) : five(44, 72, 224, 174, { r: 23, f: 18 });
      // Rebuild adjacency from current `edges`
      const adj = range(N, () => []);
      for (const [a, b] of edges) { adj[a].push(b); adj[b].push(a); }
      adj.forEach((l) => l.sort((x, y) => x - y));
      const Gcur = graph({ at: G.at, edges, r: small ? 21 : 23, f: small ? 17 : 18, name: (v) => String(name(v)) });
      const L = [];
      const checkMode = query === "check", [qa, qb] = edgePair, exists = hasEdge(qa, qb);

      // Left: Graph
      L.push({ k: "t-g", t: "text", x: small ? 184 : 156, y: 20, s: t("Graph", "Verkko"), f: 14, c: "is-strong" });
      L.push(...Gcur.edges((e, a, b) => {
        const hit = checkMode ? ((a === qa && b === qb) || (a === qb && b === qa)) : (a === sel || b === sel);
        return { c: hit ? (checkMode ? "is-ok is-wide is-flow" : "is-cur is-bold") : "is-c7", o: hit ? 1 : 0.45, g: hit ? 0.25 : 0 };
      }));
      if (checkMode && !exists) {
        const l = Gcur.line(qa, qb);
        L.push({ k: "miss", t: "line", x: l.x, y: l.y, x2: l.x2, y2: l.y2, c: "is-bad is-bold is-dash", g: 0.15 });
      }
      L.push(...Gcur.nodes((v) => {
        const lit = checkMode ? (v === qa || v === qb) : (v === sel);
        const near = !checkMode && adj[sel].includes(v);
        return { c: `is-pick ${v === first ? "is-c0 is-f" : lit ? "is-cur is-f" : near ? "is-ok" : ""}`, g: lit || v === first ? 0.28 : 0, z: lit ? 0.8 : 0.4, say: t(`node ${name(v)}`, `solmu ${name(v)}`) };
      }));

      // Middle: Adjacency lists
      const lx = small ? 34 : 336, ly0 = small ? 244 : 74, rowH = small ? 34 : 44, chip = small ? 28 : 34;
      L.push({ k: "t-l", t: "text", x: lx + (small ? 72 : 96), y: small ? 210 : 20, s: t("Adjacency lists", "Vieruslistat"), f: 14, c: "is-strong" });
      for (let v = 0; v < N; v++) {
        const y = ly0 + v * rowH, active = checkMode ? v === qa : v === sel;
        L.push({ k: `lh${v}`, t: "cell", x: lx, y, w: 30, h: 30, r: 8, s: String(name(v)), f: 14, c: `is-pick ${active ? "is-cur is-f" : "is-c7"}`, z: 0.4, say: t(`row ${name(v)}`, `rivi ${name(v)}`) });
        L.push({ k: `la${v}`, t: "line", x: lx + 17, y, x2: lx + 30, y2: y, head: 6, c: active ? "is-cur" : "is-c7", o: active ? 1 : 0.5 });
        adj[v].forEach((u, j) => {
          const hit = checkMode ? (v === qa && u === qb) : (v === sel);
          const scan = checkMode && v === qa && !hit && (!exists || j < adj[v].indexOf(qb));
          L.push({ k: `lc${v}-${u}`, t: "cell", x: lx + 50 + j * (chip + 5), y, w: chip, h: 30, r: 7, s: String(name(u)), f: 14.5, c: hit ? "is-ok is-f" : scan ? "is-cur" : active ? "is-cur" : "", g: hit ? 0.25 : 0, z: hit ? 0.7 : 0.3 });
        });
      }

      // Right: Adjacency matrix (5 x 5)
      const cell = small ? 28 : 40, mx = small ? 258 : 602, my = small ? 230 : 68;
      L.push({ k: "t-m", t: "text", x: mx + (N * cell) / 2, y: small ? 210 : 20, s: t("Adjacency matrix", "Vierusmatriisi"), f: 14, c: "is-strong" });
      for (let i = 0; i < N; i++) {
        L.push({ k: `mr${i}`, t: "text", x: mx - 12, y: my + (i + 0.5) * cell, a: "end", s: String(name(i)), f: 12.5, c: (checkMode ? i === qa : i === sel) ? "is-cur is-num" : "is-code" });
        L.push({ k: `mc${i}`, t: "text", x: mx + (i + 0.5) * cell, y: my - 12, s: String(name(i)), f: 12.5, c: checkMode && i === qb ? "is-cur is-num" : "is-code" });
        for (let j = 0; j < N; j++) {
          const on = hasEdge(i, j);
          const isQ = checkMode && i === qa && j === qb, inRow = !checkMode && i === sel;
          const c = isQ ? (on ? "is-ok is-f" : "is-bad is-f") : inRow ? (on ? "is-ok is-f" : "is-cur") : on ? "is-c5" : "is-slot";
          L.push({
            k: `mx${i}-${j}`, t: "cell", x: mx + (j + 0.5) * cell, y: my + (i + 0.5) * cell, w: cell - 4, h: cell - 4, r: 6,
            s: on ? "1" : "0", f: small ? 12.5 : 15, c: `is-pick is-mono ${c}`, g: isQ || (inRow && on) ? 0.25 : 0, z: isQ ? 0.8 : on ? 0.4 : 0.15,
            say: t(`edge between ${name(i)} and ${name(j)}: ${on ? "yes" : "no"}`, `kaari ${name(i)}–${name(j)}`),
          });
        }
      }

      board.draw(L, instant);
      const listCost = checkMode ? adj[qa].length : adj[sel].length;
      show([
        [t("list entries (2m)", "listan alkioita (2m)"), 2 * edges.length, "is-ok"],
        [t("matrix cells (n²)", "matriisin soluja (n²)"), N * N],
        [t("list steps", "lista-askelia"), listCost, !checkMode ? "is-ok" : ""],
        [t("matrix steps", "matriisi-askelia"), checkMode ? 1 : N, checkMode ? "is-ok" : ""],
      ]);
      ui.setCaption(checkMode
        ? t(`Is there an edge between ${name(qa)} and ${name(qb)}? In the matrix, **a single cell** gives the answer, whereas in the list, we have to go through the neighbours of ${name(qa)}. You can click on a cell to change its edge.`, `Kaaren (${name(qa)}, ${name(qb)}) tarkistus: matriisista katsotaan **1 solu** ajassa O(1), listasta ${adj[qa].length} alkiota.`)
        : t(`To find the neighbours of node **${name(sel)}**, we only need its own list. In the matrix, we have to go through all **${N} columns** of its row. You can click on another node, or on a cell to change its edge.`, `Solmun **${name(sel)}** naapurit: vieruslista käy läpi vain **${adj[sel].length} naapuria**, kun taas matriisissa käydään läpi koko ${N}-alkioinen rivi.`));
    }

    board.pick((key) => {
      if (key.startsWith("mx")) {
        const [a, b] = key.slice(2).split("-").map(Number);
        if (a === b) return;
        if (query === "check" && !(a === edgePair[0] && b === edgePair[1])) { edgePair = [a, b]; render(false); return; }
        const idx = edges.findIndex(([u, v]) => (u === a && v === b) || (u === b && v === a));
        if (idx >= 0) edges.splice(idx, 1); else edges.push([Math.min(a, b), Math.max(a, b)]);
        render(false);
        return;
      }
      const v = +key.replace(/^\D+/, "");
      if (query === "neighbours") { sel = v; render(false); return; }
      if (first < 0) { first = v; render(false); }
      else { if (v !== first) edgePair = [first, v]; first = -1; render(false); }
    });
    const T = tools(ui);
    T.button(t("Reset graph", "Alkuperäinen verkko"), () => { edges = EDGES.map((e) => [...e]); sel = 3; edgePair = [0, 3]; first = -1; render(false); });
    render(true);
  });
})();
