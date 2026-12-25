/* More figures for chapter 20: why a shortest path can go up and then down, two witnesses that vanish together, stall-on-demand, cells on
   several levels, and one sweep to all nodes. In most of them the height of a node is its importance, so they are drawn in three dimensions
   by a worker of their own (hierarchy-worker.js). The city, the small map and their hierarchies are those of viz-speedups.js, and all
   algorithms run in the browser. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, reduced, h } = V;
  const { Board, tools, facts, film, replay, swap, comma, range, rng, shuffle } = V.kit;
  const WORKER = new URL("hierarchy-worker.js?v=1", document.currentScript.src), noGpu = /[?&]gpu=off\b/.test(location.search);
  const narrow = (fig) => fig.clientWidth < 560, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const FONT = (() => { const s = document.querySelector("script[data-font-sans]"); return s ? new URL(s.dataset.fontSans, location.href).href : ""; })();

  /* ------------------------------------------------------------ the picture of the worker */
  // The same file as a script of the page: for the printer, and for a browser that can't give a canvas to a worker.
  let script = null;
  const load = () => (script ||= new Promise((done, fail) => { if (window.TiraHierarchy) { done(); return; } const e = h("script", { src: WORKER.href }); e.onload = done; e.onerror = fail; document.head.append(e); }));
  // The reader can print the page before a figure is in sight, and then there's no time to load the script.
  const early = () => { if (["ch-valleys", "ch-stall", "ch-cells", "ch-sweep"].some((id) => document.querySelector(`[data-viz="${id}"]`))) (window.requestIdleCallback || setTimeout)(() => load().catch(() => {}), { timeout: 5000 }); };
  if (document.readyState === "complete") early(); else addEventListener("load", early);
  // True while the page goes to the printer. No figure exists yet, so this is the first function that onPaper() calls.
  let printing = false;
  V.onPaper(() => { printing = true; });
  addEventListener("afterprint", () => { printing = false; });
  const KEYS = { cur: "--vz-cur", fwd: "--vz-c5", back: "--vz-c0", jump: "--vz-c1", ok: "--vz-ok", bad: "--vz-bad", fast: "--vz-c3", edge: "--vz-edge", card: "--fig", on: "--vz-on", fg: "--fg", mute: "--fg-mute" };
  // Any colour of the style sheet as three numbers. The browser translates it.
  const eye = (() => { let g = null; return (css) => { if (!g) { const c = h("canvas", { width: 1, height: 1 }); g = c.getContext("2d", { willReadFrequently: true }); } g.fillStyle = "#888"; g.fillStyle = css.trim(); g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255); }; })();
  const tint = (fig, dark) => { const s = getComputedStyle(fig), of = (key) => eye(s.getPropertyValue(key)); return { type: "tint", dark, ...Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, of(v)])), ramp: range(5, (i) => of(`--vz-r${i}`)) }; };
  // On paper, a picture has the colours of the light theme, on white.
  const PAPER = { type: "tint", dark: false, cur: "#2563eb", fwd: "#2a78d6", back: "#eb6834", jump: "#6250d6", ok: "#15803d", bad: "#dc2626", fast: "#e09a00", edge: "#b4bfcf", card: "#ffffff", on: "#ffffff", fg: "#0f172a", mute: "#64748b", ramp: ["#2a78d6", "#6250d6", "#c0398f", "#eb6834", "#e09a00"] };

  /* A canvas over the board `b`, which a worker draws. `tell` sends a message to it. The reader turns the picture with the pointer or
     the arrow keys, and with `picked` a click chooses a node. `heard` gets the other messages of the worker. */
  function theatre(fig, b, { label, heard, picked }) {
    fig.dataset.plain = "1";      // the renderer of the other figures has nothing to draw here
    const own = h("div", { class: "bd-own" }), hit = h("div", { class: "own-hit" }), kept = {};
    let canvas = h("canvas", { "aria-hidden": "true" }), worker = null, send = null, on = false, sheet = null;
    Object.assign(hit.style, { left: 0, top: 0, width: "100%", height: "100%" });
    own.style.setProperty("--w", b.w); own.style.setProperty("--h", b.h);
    own.append(canvas, hit); b.wrap.append(own);
    const look = () => tint(fig, document.documentElement.classList.contains("dark")), size = () => ({ type: "size", w: own.clientWidth, h: own.clientHeight, dpr: Math.min(2, devicePixelRatio || 1), unit: clamp(own.clientWidth / 700, 1, 2) }), seen = () => ({ type: "visible", on: on && !document.hidden });
    const tell = (m) => { if (m.type === "scene") { kept.scene = m; kept.go = null; } else if (m.type === "go") kept.go = m; if (send) send(m); };
    const say = (m) => { if (m.type === "drawn") canvas.style.opacity = 1; else if (m.type === "picked") { if (picked) picked(m.v); } else if (heard) heard(m); };
    function begin(plain) {
      Object.assign(canvas.style, { opacity: 0, transition: "opacity .5s" });
      const first = () => { for (const m of [{ type: "calm", on: reduced.matches }, look(), size(), kept.scene, kept.go && { ...kept.go, ms: 0 }, seen()]) if (m) send(m); };
      if (!canvas.transferControlToOffscreen || !window.Worker) { load().then(() => { send = window.TiraHierarchy.show(canvas, say, true); first(); }, () => {}); return; }
      const w = (worker = new Worker(WORKER)), off = canvas.transferControlToOffscreen();
      const end = (why) => { if (worker !== w) return; console.warn("the picture of the hierarchy:", why); w.terminate(); worker = send = null; if (plain) return; const fresh = h("canvas", { "aria-hidden": "true" }); canvas.replaceWith(fresh); canvas = fresh; begin(true); };      // the old canvas belongs to the worker
      w.onmessage = ({ data: m }) => { if (m.type === "error") end(m.message); else say(m); };
      w.onerror = (e) => { e.preventDefault(); end(e.message || "the worker didn't start"); };
      send = (m) => w.postMessage(m);
      w.postMessage({ type: "init", canvas: off, font: FONT, plain }, [off]);
      first();
    }
    begin(noGpu);
    const pass = (m) => { if (send && !sheet) send(m); };
    reduced.addEventListener("change", () => pass({ type: "calm", on: reduced.matches }));
    new ResizeObserver(() => pass(size())).observe(own);
    new IntersectionObserver((es) => { on = es[es.length - 1].isIntersecting; pass(seen()); }, { rootMargin: "80px 0px" }).observe(own);
    document.addEventListener("visibilitychange", () => pass(seen()));
    new MutationObserver(() => pass(look())).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    /* --- the reader */
    let held = null;
    hit.addEventListener("pointerdown", (e) => { if (e.button) return; try { hit.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ } held = { x: e.clientX, y: e.clientY, far: false }; hit.classList.add("is-held"); });
    hit.addEventListener("pointermove", (e) => { if (!held) return; const dx = e.clientX - held.x, dy = e.clientY - held.y; if (!held.far && Math.hypot(dx, dy) < 5) return; Object.assign(held, { x: e.clientX, y: e.clientY, far: true }); pass({ type: "turn", by: [-dx / 260, dy / 260] }); });
    const drop = (e) => { if (!held) return; if (!held.far && e.type === "pointerup") { const r = own.getBoundingClientRect(); pass({ type: "pick", at: [e.clientX - r.left, e.clientY - r.top] }); } held = null; hit.classList.remove("is-held"); };
    hit.addEventListener("pointerup", drop); hit.addEventListener("pointercancel", drop);
    hit.addEventListener("dblclick", () => pass({ type: "home" }));
    b.wrap.tabIndex = 0; b.wrap.setAttribute("role", "application"); b.wrap.setAttribute("aria-label", `${label} The arrow keys turn the picture.`);
    b.wrap.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: [0.16, 0], ArrowRight: [-0.16, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
      if ((!d && e.key !== "Escape") || e.target !== b.wrap || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!d && document.fullscreenElement) return;      // Escape leaves the full screen
      e.preventDefault(); e.stopPropagation();
      pass(d ? { type: "turn", by: d } : { type: "home" });
    });

    /* --- paper */
    V.onPaper(() => {
      if (sheet || !window.TiraHierarchy || !kept.scene) return;
      const hex = (c) => (typeof c === "string" && c[0] === "#" ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) : Array.isArray(c) ? c.map(hex) : c);
      sheet = h("canvas"); canvas.style.display = "none"; own.prepend(sheet);
      window.TiraHierarchy.paper(sheet, { w: 691, h: Math.round((691 * b.h) / b.w), dpr: 2.5, unit: 1 }, Object.fromEntries(Object.entries(PAPER).map(([k, v]) => [k, hex(v)])), kept.scene.name, kept.scene.data, { ...kept.scene.state, ...(kept.go && kept.go.to) });
    }, true);
    addEventListener("afterprint", () => { if (!sheet) return; sheet.remove(); sheet = null; canvas.style.display = ""; pass(size()); });
    return { tell, own };
  }

  /* ------------------------------------------------------------ the two maps */
  // A map in the world of the worker, where the middle of the map is the origin. The height h of a node goes from 0 to 1.
  let CITY = null, TOWN = null;
  const Q = () => V.roads;
  // The height of a node of the city is on a scale of logarithms: the last 1,000, 100 and 10 nodes of the order are always the same step higher.
  const high = (n, rank) => Math.log2(n / (n - rank)) / Math.log2(n);
  function city() {
    if (CITY) return CITY;
    const C = Q().theCity(), rank = new Int32Array(C.n), N = 256, coast = new Float32Array(5 * N);
    Q().orderOf(C).forEach((v, i) => { rank[v] = i; });
    C.lakes.forEach((l, i) => { for (let j = 0; j < N; j++) coast[i * N + j] = l.r(((j + 0.5) / N) * 2 * Math.PI); });
    for (let j = 0; j < N; j++) coast[4 * N + j] = C.river(((j + 0.5) / N) * C.H) - C.W / 2;
    const map = { W: C.W, H: C.H, n: C.n, x: Float32Array.from(C.x, (v) => v - C.W / 2), z: Float32Array.from(C.y, (v) => v - C.H / 2), h: Float32Array.from(rank, (r) => high(C.n, r)), roads: Int32Array.from(C.roads), lakes: Float32Array.from(C.lakes.flatMap((l) => [l.x - C.W / 2, l.y - C.H / 2])), coast, river: C.RW, foot: 2.1, edge: 6 };
    return (CITY = { C, map, rank, g: C.time.g, name: () => "" });
  }
  function town() {
    if (TOWN) return TOWN;
    const S = Q().SMALL, rank = []; S.order.forEach((v, i) => { rank[v] = i; });
    const map = { W: 600, H: 250, n: 12, x: Float32Array.from(S.pos, ([x]) => (x / 12 - 0.5) * 540), z: Float32Array.from(S.pos, ([, y]) => (y - 2.6) * 52), h: Float32Array.from(rank, (r) => r / 11), roads: Int32Array.from(S.edges.flatMap(([a, b]) => [a, b, a >= 3 && a <= 6 && b === a + 1 ? 2 : 1])), foot: 7, edge: 6, wide: 1.6, weights: S.edges };
    return (TOWN = { map, rank, g: S.g, S });
  }

  /* ------------------------------------------------------------ ch-valleys */
  /* The proof of the chapter for one route: as long as there's a valley, the lowest one is replaced by its shortcut, or by a witness. H is the
     hierarchy. Its arcs know their middle node. The nodes of the result are numbered 0, 1, 2, … in the order in which they join the route. */
  function bridges(route, rank, H, dist) {
    const { LOW, csr, Heap } = Q(), key = (a, b) => a * LOW + b, arc = new Map(), mid = (a, b) => { const m = H.middle.get(key(a, b)); return m == null ? -1 : m; };
    const list = [[], [], []], put = (a, b, w) => { arc.set(key(a, b), w); list[0].push(a); list[1].push(b); list[2].push(w); };
    for (let v = 0; v < rank.length; v++) { for (let e = H.up.offset[v]; e < H.up.offset[v + 1]; e++) put(v, H.up.target[e], H.up.weight[e]); for (let e = H.down.offset[v]; e < H.down.offset[v + 1]; e++) put(H.down.target[e], v, H.down.weight[e]); }
    // The path that the witness search could have found when `low` was contracted: only through nodes above it, and shortcuts that came later are taken apart.
    const around = (u, w, low, limit) => {
      const g = csr(rank.length, ...list), d = new Map([[u, 0]]), from = new Map(), heap = new Heap(); heap.push(0, u);
      while (heap.size) {
        const top = heap.pop(), v = top % LOW, l = Math.floor(top / LOW);
        if (l > d.get(v) || l > limit) continue;
        if (v === w) break;
        for (let e = g.offset[v]; e < g.offset[v + 1]; e++) { const y = g.target[e], q = l + g.weight[e]; if (rank[y] > low && !(d.get(y) <= q)) { d.set(y, q); from.set(y, v); heap.push(q, y); } }
      }
      const way = [w]; while (way[0] !== u) way.unshift(from.get(way[0]));
      for (let i = 0; i + 1 < way.length; ) { const m = mid(way[i], way[i + 1]); if (m >= 0 && rank[m] > low) way.splice(i + 1, 0, m); else i++; }
      return way;
    };
    const nodes = [], name = new Map(), at = new Map(), add = (v, T, more) => { if (!name.has(v)) { name.set(v, nodes.length); nodes.push({ id: v, at: T, ...more }); at.set(v, T); } return name.get(v); };
    route.forEach((v) => add(v, dist[v]));
    const paths = [route.map((v) => name.get(v))], steps = [], kinds = {};
    for (let p = route.slice(); ; ) {
      let i = -1;
      for (let j = 1; j + 1 < p.length; j++) if (rank[p[j]] < rank[p[j - 1]] && rank[p[j]] < rank[p[j + 1]] && (i < 0 || rank[p[j]] < rank[p[i]])) i = j;
      if (i < 0) break;
      const [u, x, w] = p.slice(i - 1, i + 2), len = arc.get(key(u, x)) + arc.get(key(x, w)), jump = arc.get(key(u, w)) === len && mid(u, w) === x, to = jump ? [u, w] : around(u, w, rank[x], len);
      if (!jump) for (let j = 1, T = at.get(u); j + 1 < to.length; j++) { T += arc.get(key(to[j - 1], to[j])); add(to[j], T, { born: steps.length, near: [name.get(u), name.get(w)] }); }
      nodes[name.get(x)].dies = steps.length;
      for (let j = 0; j + 1 < to.length; j++) kinds[`${name.get(to[j])}-${name.get(to[j + 1])}`] = jump ? "jump" : "ok";
      steps.push({ u: name.get(u), x: name.get(x), w: name.get(w), to: to.map((v) => name.get(v)), kind: jump ? "jump" : "ok", rank: rank[x], len: [arc.get(key(u, x)), arc.get(key(x, w))] });
      p.splice(i - 1, 3, ...to);
      paths.push(p.map((v) => name.get(v)));
    }
    return { nodes, paths, steps, kinds };
  }
  // The whole scene for the worker: the route from s to t on one of the maps.
  function mountain(M, H, s, t) {
    const run = Q().astar(M.g, s, t, null), B = bridges(run.path, M.rank, H, run.dist), { map } = M, small = map.n < 50, total = run.length;
    for (const q of B.nodes) Object.assign(q, { x: map.x[q.id], z: map.z[q.id], h: map.h[q.id], name: small ? String(q.id) : "", rank: comma(M.rank[q.id]) });
    for (const q of B.steps) q.text = small ? "" : `rank ${comma(q.rank)}`;
    const step = total > 3000 ? 1000 : 500, marks = small ? [...range(12, (i) => [i / 11, String(i)]), [1, "rank", 16]] : [[high(map.n, map.n - 1000), "top 1,000"], [high(map.n, map.n - 100), "top 100"], [high(map.n, map.n - 10), "top 10"]];
    const ticks = small ? B.paths[0].map((v) => [B.nodes[v].at, String(B.nodes[v].at), B.nodes[v].at === total]) : [...range(Math.floor((total - step * 0.3) / step) + 1, (i) => [i * step, comma(i * step), false]), [total, comma(total), true]];
    return { ...B, city: map, total, small, wide: small ? 520 : 600, foot: small ? 4.6 : 1.5, rope: small ? 4.5 : 3, marks, ticks, weights: map.weights, map: small ? { x: 0, y: 58, z: 4, yaw: -0.3, pitch: 0.5, half: 350, far: 1500, tall: 150, thin: { x: 5, y: 92, yaw: -0.24, pitch: 0.6, half: 352, tall: 258 } } : { x: 0, y: 12, z: 10, yaw: -0.32, pitch: 0.62, half: 404, far: 1500, tall: 122, thin: { y: 24, z: 0, yaw: -0.12, pitch: 0.88, half: 350, tall: 150 } } };
  }

  /* A step stays until its move is over and its caption is read. If several steps have the same caption, the film goes on while it's read.
     Each step has the text `say`, and `ms` for the move that leads to it. */
  function reel(list) {
    const out = list.map((f) => ({ ...f, hold: ((f.ms || 900) + 350) / 1000 }));
    for (let i = 0; i < out.length; ) { let j = i, sum = 0; while (j < out.length && out[j].say === out[i].say) sum += out[j++].hold; out[j - 1].hold += Math.max(0, 0.9 + 0.036 * out[i].say.length - sum); i = j; }
    return out;
  }
  /* The longest text of a list gets its place at once. Otherwise, the buttons below the caption would move while a film plays, or when the reader
     switches to another one. */
  function roomy(caption) {
    let says = [], wide = 0;
    const reserve = () => {
      const probe = h("div", { class: "viz-caption", "aria-hidden": "true" });
      Object.assign(probe.style, { position: "absolute", visibility: "hidden", width: `${caption.offsetWidth}px` });
      caption.after(probe);
      const most = Math.max(0, ...[...new Set(says)].map((s) => { probe.textContent = s; return Math.ceil(probe.getBoundingClientRect().height); }));
      probe.remove();
      if (most > caption.offsetHeight) caption.style.minHeight = `${most}px`;
    };
    // With a new width, viz-core.js starts again from the present caption. That happens in the next frame, so this comes in the one after it.
    new ResizeObserver(([e]) => { if (Math.abs(e.contentRect.width - wide) < 1) return; wide = e.contentRect.width; requestAnimationFrame(() => requestAnimationFrame(reserve)); }).observe(caption);
    return (list) => { says = list; reserve(); };
  }
  /* A film for a theatre. `numbers` writes the numbers of a step. The steps may come later: until then, the controls are already there, so the
     figure keeps its height. `show` plays the first film when the reader sees the figure, and each film after it at once. */
  function run(fig, ui, stage, numbers) {
    const nothing = [{}, {}], room = roomy(ui.caption);
    // In full screen, viz.css gives a height to the picture. The row of numbers below it takes its place from that height.
    const share = () => {
      ui.stage.style.removeProperty("--room");
      const row = ui.stage.querySelector(".bd-facts"), room = getComputedStyle(fig).getPropertyValue("--room").trim();
      if (row && room && document.fullscreenElement === fig) ui.stage.style.setProperty("--room", `calc(${room} - ${row.offsetHeight}px)`);
    };
    fig.addEventListener("fullscreenchange", share);
    window.addEventListener("resize", share);
    let player = null, last = -2, fresh = true;
    player = film(fig, nothing, 1000, (f, instant) => {
      if (!f.say) return;
      const at = player.i, next = at === last + 1, { say, ms, hold, facts: line, ...to } = f;
      last = at;
      stage.tell({ type: "go", to, ms: instant ? 0 : next ? ms || 900 : Math.min(500, ms || 500) });      // a jump of the reader is short
      numbers(line); ui.setCaption(say);
    });
    player.wait = () => player.setFrames(nothing);
    player.expect = room;      // captions that come later
    player.show = (frames) => {
      const steps = reel(frames);
      last = -2; room(steps.map((f) => f.say));
      if (!fresh || player.touched) { replay(player, steps); return; }
      fresh = false; player.setFrames(steps);
      if (reduced.matches) player.go(steps.length - 1, true);
      else if (printing) { player.toPaper(); addEventListener("afterprint", () => player.playWhenVisible(), { once: true }); }      // the data of this film came just now, for the printer
      else player.playWhenVisible();
    };
    return player;
  }
  const list = (words) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);
  const count = (n) => (n < 13 ? "no,one,two,three,four,five,six,seven,eight,nine,ten,eleven,twelve".split(",")[n] : comma(n));
  const phrase = (n, one, many) => `${comma(n)} ${n === 1 ? one : many}`;
  /* The hierarchy of the city. The first figure that needs it builds it in short slices, and until then the caption says how far it is. */
  function hierarchy(ui, then) {
    let waits = true;
    V.onPaper(() => { if (waits) Q().hierarchyNow(Q().theCity()); });
    Q().theHierarchy(Q().theCity(), (n) => ui.setCaption(`The city is being contracted. ${comma(n)} of its ${comma(Q().theCity().n)} nodes are done.`), (H) => { waits = false; then(H); });
  }
  // What a figure of the city shows until its film is ready. The row is always there, so that the card keeps its height.
  const about = () => [["nodes", comma(city().map.n)], ["roads", comma(city().map.roads.length / 3)]];
  // The hierarchy of a small map for a given order.
  function contract(g, order) { const K = new (Q().Contraction)(g); for (const v of order) { const add = K.shortcuts(v); K.remove(v); K.add(add); } return K.result(); }

  register("ch-valleys", (fig) => {
    const small = narrow(fig), ui = frame(fig, { title: "The valleys of a shortest path", tabs: [["town", "Small map"], ["city", "City"]], tab: "town", onTab: (q) => { tab = q; open(); } });
    const board = new Board(ui, small ? 430 : 860, small ? 340 : 440), show = facts(ui.stage), stage = theatre(fig, board, { label: "The nodes of a path on towers.", picked: (v) => { if (busy || v === route[tab][0]) return; route[tab][1] = v; open(); } });
    const T = town(), route = { town: [0, 11], city: [2179, 64] }, buttons = {}, player = run(fig, ui, stage, show);
    let tab = "town", order = T.S.order, seed = 3, high = null, busy = false;
    function frames(d) {
      const { steps, nodes, paths } = d, n = steps.length, city = tab === "city", all = { x0: 0, x1: 1, y1: Math.max(...nodes.map((q) => q.h)), names: 0, two: 0, side: 1 }, name = (v) => nodes[v].name, first = paths[0], end = paths[n], top = end.reduce((a, v) => (nodes[v].h > nodes[a].h ? v : a), end[0]);
      const valleys = first.filter((v, i) => i && i + 1 < first.length && nodes[v].h < nodes[first[i - 1]].h && nodes[v].h < nodes[first[i + 1]].h).length, where = first.filter((v, i) => i && i + 1 < first.length && nodes[v].h < nodes[first[i - 1]].h && nodes[v].h < nodes[first[i + 1]].h).map(name);
      const has = !valleys ? "no valley. There's nothing to replace." : city ? `${phrase(valleys, "valley", "valleys")}.` : `${valleys === 1 ? "a single valley, at node" : `${count(valleys)} valleys, at the nodes`} ${list(where)}.`;
      const L = [
        { ...all, side: 0, k: 0, say: city ? "On this shortest path through the city, the nodes that were contracted later have the higher towers." : `On this shortest path from node ${name(first[0])} to node ${name(first[first.length - 1])}, the height of each tower is given by the rank of its node.` },
        { ...all, k: 0, ms: 2600, say: `Seen from the side, with the travel time to the right, the path has ${has}${city ? " The scale on the left marks the last 10, 100 and 1,000 nodes of the order." : ""}` },
      ];
      const slow = city ? Math.min(2, n) : n;
      for (let i = 0; i < slow; i++) {
        const q = steps[i], { u, x, w } = q, jump = q.kind === "jump"; let win = { names: 1 };
        if (city) { const a = nodes[u].at / d.total, b = nodes[w].at / d.total, wide = Math.max(0.07, 2.4 * (b - a)), x0 = clamp((a + b) / 2 - wide / 2, 0, 1 - wide); win = { names: 1, x0, x1: x0 + wide, y1: 1.25 * Math.max(...nodes.filter((p) => p.at / d.total >= a - 1e-9 && p.at / d.total <= b + 1e-9).map((p) => p.h)) }; }
        const X = city ? " x" : `, x = ${name(x)},`, over = q.to.slice(1, -1).map(name);
        const sum = city ? "" : `${q.len[0]} + ${q.len[1]} = ${q.len[0] + q.len[1]}`, by = over.length ? `a witness through ${city ? `${count(over.length)} other ${over.length > 1 ? "nodes" : "node"}` : list(over)}` : "the edge from u to w", takes = jump ? `a shortcut${sum && ` of weight ${sum}`}` : by;
        const next = i > 1 ? `The next valley${X} is replaced by ${takes}.` : `The next valley${X} is higher than the last one, since only nodes with a higher rank can join the path. It's replaced by ${takes}.`;
        const why = i ? next : `At ${valleys > 1 ? "the lowest" : "this"} valley${city ? " x," : X} both neighbours on the path have a higher rank. Of these three nodes, x was therefore the first to be contracted.`;
        const how = i ? next : jump ? `The contraction of x added a shortcut from u to w${sum && `, whose weight is ${sum}`}. The path can take this shortcut without getting any longer.` : `When x was contracted, ${by} turned out to be just as long. The path can take this ${over.length ? "witness" : "edge"} instead, avoiding x.`;
        L.push({ ...all, ...win, k: i + 0.35, ms: city ? 1800 : 1000, say: why }, { ...all, ...win, k: i + 0.9999, ms: 1400, say: how });
      }
      for (let k = slow; k < n; ) { k += Math.min(7, n - k); L.push({ ...all, k, ms: 1500, say: "The remaining valleys disappear in the same way, from the lowest to the highest, while the length of the path stays the same." }); }
      if (n) L.push({ ...all, k: n, ms: 700, say: `After ${count(n)} ${n === 1 ? "replacement" : "replacements"}, no valley is left. The path now ${top === end[0] ? "only descends" : top === end[end.length - 1] ? "only climbs" : `climbs to ${city ? "a single top node" : `node ${name(top)}`} and descends from there`}.` });
      L.push({ ...all, side: 0, k: n, two: 1, ms: 2800, say: `A query can find this path: ${top === end[0] ? "the backward search climbs the whole path, while the forward search never leaves its start." : top === end[end.length - 1] ? "the forward search climbs the whole path, while the backward search never leaves its start." : "starting from both ends, the forward search climbs the blue part and the backward search the orange one."} You can click on another node to make it the target.` });
      return L.map((f) => ({ ...f, facts: [["nodes on the path", comma(paths[Math.min(n, Math.floor(f.k + 0.001))].length)], ["length", comma(d.total)]] }));
    }
    function set(M, H) {
      const [s, t] = route[tab], d = mountain(M, H, s, t);
      stage.tell({ type: "scene", name: "Valleys", data: d });
      player.show(frames(d));
    }
    function open() {
      buttons.order.hidden = tab === "city"; buttons.back.hidden = tab === "city" || order === T.S.order; buttons.route.hidden = tab === "town";
      if (tab === "town") { const rank = []; order.forEach((v, i) => { rank[v] = i; }); set({ ...T, rank, map: { ...T.map, h: Float32Array.from(rank, (r) => r / 11) } }, contract(T.g, order)); }
      else if (high) set(city(), high);
      else { busy = true; player.wait(); show(about()); stage.tell({ type: "scene", name: "Climb", data: empty(WILD) }); hierarchy(ui, (H) => { high = H; busy = false; if (tab === "city") open(); }); }
    }
    const tool = tools(ui);
    buttons.order = tool.button("Another order", () => { order = shuffle(range(12), rng(seed++)); open(); });
    buttons.back = tool.button("The order of the chapter", () => { order = T.S.order; open(); });
    buttons.route = tool.button("Another route", () => { if (busy) return; const { C } = city(), r = rng(100 + seed++); let s, t; do { s = Math.floor(r() * C.n); t = Math.floor(r() * C.n); } while (Math.hypot(C.x[s] - C.x[t], C.y[s] - C.y[t]) < 330); route.city = [s, t]; open(); });
    open();
  });

  /* ------------------------------------------------------------ ch-lost */
  /* The nodes v and x are in the same round. Both of them lie on a path from u to w, and the one through y is longer. Two threads look for
     witnesses at the same time, and the class Contraction of viz-speedups.js decides if they need a shortcut. */
  register("ch-lost", (fig) => {
    const small = narrow(fig), W = small ? 380 : 720, H = 336, NAME = ["u", "v", "w", "x", "y"], [U, VV, WW, X, Y] = range(5);
    const ui = frame(fig, { title: "Two witnesses in the same round", tabs: [["same", small ? "Together" : "At the same time"], ["skip", "With skip"], ["turns", "One by one"]], tab: "same", onTab: (q) => { tab = q; replay(player, frames()); } });
    const board = new Board(ui, W, H);
    let tab = "same", last = 1, player = null;
    const roads = () => [[U, VV, 2], [VV, WW, 3], [U, X, 4], [X, WW, last], [U, Y, 4], [Y, WW, 5]], weight = (a, b) => roads().find(([p, q]) => (p === a && q === b) || (p === b && q === a))[2];
    // The best path from u to w through one of these nodes.
    const best = (nodes) => nodes.map((m) => ({ m, d: weight(U, m) + weight(m, WW) })).sort((p, q) => p.d - q.d)[0];
    /* One run of the program: what each thread finds, and the distance from u to w after the round. */
    function work() {
      const E = roads(), K = new (Q().Contraction)(Q().csr(5, E.flatMap(([a, b]) => [a, b]), E.flatMap(([a, b]) => [b, a]), E.flatMap(([, , w]) => [w, w]))), skip = tab === "skip" ? Uint8Array.from([0, 1, 0, 1, 0]) : null, jump = (l) => l.some(([a, b]) => a === U && b === WW);
      const one = (m, l, free) => ({ m, d: weight(U, m) + weight(m, WW), way: best(free), jump: jump(l) }), before = best([VV, X, Y]).d, a = K.shortcuts(VV, skip), A = one(VV, a, tab === "skip" ? [Y] : [X, Y]);
      if (tab === "turns") { K.remove(VV); K.add(a); }
      const b = K.shortcuts(X, skip), B = one(X, b, tab === "same" ? [VV, Y] : [Y]), edge = tab === "turns" && A.jump ? A.d : 0;
      if (edge && edge <= B.way.d) B.way = { m: -1, d: edge };      // the shortcut of v is the witness of x
      if (tab !== "turns") { K.remove(VV); K.add(a); }
      K.remove(X); K.add(b);
      const direct = K.out[U].get(WW);
      return { A, B, before, after: Math.min(direct ? direct[0] : Infinity, best([Y]).d), edge, direct: direct ? direct[0] : 0 };
    }
    // The places of the five nodes: a graph for each thread, or a large one for both.
    const place = (cx, large) => { const half = small ? (large ? 118 : 66) : large ? 176 : 118, [v, m, x, y] = large ? [78, 136, 184, 248] : [74, 122, 164, 220]; return [[cx - half, m], [cx, v], [cx + half, m], [cx, x], [cx, y]]; };
    /* The graph. gone: nodes that aren't there any more, off: nodes that the search may not use, now: the path through this node is blue,
       wit: the path through this node is green, or red if it's the only one that is left. jump: the weight of a shortcut from u to w. */
    function graph(k, P, { gone = [], off = [], now = -1, wit = -1, jump = 0, found = false, bad = false } = {}) {
      const S = [], r = small ? 13 : 15, pale = (m) => (gone.includes(m) ? 0.5 : off.includes(m) ? 0.65 : 1), mark = bad ? "is-bad" : "is-ok";
      for (const [a, b, w] of roads()) {
        const m = a === U ? b : a, [x, y] = P[a], [x2, y2] = P[b], grey = gone.includes(m) || off.includes(m), hue = grey ? "" : m === now ? "is-cur" : m === wit ? mark : "";
        S.push({ k: `${k}e${a}${b}`, t: "line", x, y, x2, y2, c: grey ? "is-dash" : hue && `${hue} is-bold`, o: pale(m), ...(m === wit && !grey ? { start: a === U ? [x, y] : [x2, y2], time: 0.5 } : {}) });
        // The weight stands beside its edge, at a right angle to it. Below u and w there's little room, so the one of x is nearer to x.
        const [ox, oy] = a === U ? [x, y] : [x2, y2], [ix, iy] = P[m], f = m === X && small ? 0.62 : 0.5, far = 12.5 / Math.hypot(ix - ox, iy - oy), out = m === VV ? -1 : 1, dir = Math.sign(ix - ox) * out;
        S.push({ k: `${k}w${a}${b}`, t: "text", x: ox + f * (ix - ox) - (iy - oy) * far * dir, y: oy + f * (iy - oy) + (ix - ox) * far * dir, s: String(w), c: `is-num ${hue}`, f: 13.5, o: pale(m) });
      }
      if (jump) { const [x, y] = P[U], [x2, y2] = P[WW], up = 2 * (y - P[VV][1] + 29), cx = P[VV][0]; S.push({ k: `${k}j`, t: "line", x, y, x2, y2, q: [cx, y - up], c: `is-wide ${found ? "is-ok" : "is-c1"}` }, { k: `${k}jw`, t: "text", x: cx, y: y - up / 2 - 12, s: String(jump), c: `is-num is-strong ${found ? "is-ok" : "is-c1"}`, f: 14.5 }); }
      NAME.forEach((s, v) => { const [x, y] = P[v], grey = gone.includes(v) || off.includes(v); S.push({ k: `${k}n${v}`, t: "dot", x, y, r, s, f: 14, c: grey ? "is-ghost" : v === now ? "is-cur is-f" : v === wit ? mark : "", o: pale(v), g: 0 }); });
      return S;
    }
    // Rows with a bar for a length: [name, length, colour]. `more` stands behind or below them.
    function bars(k, x, y, wide, unit, rows, more) {
      const S = rows.flatMap(([s, d, c], i) => [{ k: `${k}t${i}`, t: "text", x, y: y + 24 * i, s, a: "start", f: 12.5 }, { k: `${k}b${i}`, t: "area", x: x + wide, y: y + 24 * i - 7, w: unit * d, h: 14, r: 4, c: `bd-solid ${c}`, start: [x + wide, y + 24 * i - 7, 0, 14], g: 0 }, { k: `${k}d${i}`, t: "text", x: x + wide + unit * d + 13, y: y + 24 * i, s: String(d), c: "is-num", f: 13.5 }]);
      return more ? [...S, { k: `${k}m`, t: "text", a: "start", f: 13, ...more }] : S;
    }
    // What a thread knows after a step: the path through its node, and then the best one without it.
    function finding(k, cx, q, step) {
      const x = cx - (small ? 82 : 108), y = 264, rows = [[`through ${NAME[q.m]}`, q.d, "is-cur"], [`without ${NAME[q.m]}`, q.way.d, q.jump ? "is-c7" : "is-ok"]].slice(0, step);
      return bars(k, x, y, small ? 68 : 76, small ? 6.5 : 11, rows, step > 1 && { x, y: y + 24 * 2 + 2, s: q.jump ? "no witness: shortcut" : "witness: no shortcut", c: `is-strong ${q.jump ? "is-c1" : "is-ok"}` });
    }
    const L0 = W / 4, L1 = (3 * W) / 4, MID = W / 2, PA = place(L0), PB = place(L1), PM = place(MID, true), PT = place(MID);
    const title = (k, x, s) => ({ k, t: "text", x, y: 13, s, c: "is-strong", f: 13 });
    function frames() {
      const r = work(), { A, B } = r, nice = r.after === r.before, F = [], both = "Two threads contract them at the same time, both reading the same graph. Since nobody changes the graph, there's no data race.";
      const two = (a, b, step) => [title("ta", L0, "Thread 0: contraction of v"), title("tb", L1, "Thread 1: contraction of x"), ...graph("a", PA, a), ...graph("b", PB, b), ...finding("a", L0, A, step), ...finding("b", L1, B, step)];
      const wit = (q, o = {}) => ({ now: q.m, wit: q.jump ? -1 : q.way.m, ...o });
      F.push({ say: `${A.d === B.d ? "Two paths of the same length lead from u to w, one through v and the other through x." : "The path from u to w through v is now shorter than the one through x."} ${tab === "turns" ? "This time, v is contracted before x." : "Both of these nodes belong to the same round."}`, L: [title("ta", MID, "Before the round"), ...graph("a", PM)] });
      if (tab === "turns") {
        F.push({ say: A.jump ? "When v is contracted, no other path is as short. We therefore add a shortcut." : `When v is contracted, the path through ${NAME[A.way.m]} serves as a witness and no shortcut is needed.`, L: [title("ta", MID, "Contraction of v"), ...graph("a", PT, wit(A, { jump: r.edge })), ...finding("a", MID, A, 2)] });
        F.push({ say: B.jump ? "Since v has already been removed, the witness search for x merely finds the longer path through y. We therefore add a shortcut." : `By the time x is contracted, v has already been removed. The ${B.way.m < 0 ? "shortcut that replaced v" : "path through y"} now serves as a witness.`, L: [title("ta", MID, "Contraction of x"), ...graph("a", PT, wit(B, { gone: [VV], jump: r.edge || (B.jump ? B.d : 0), found: B.way.m < 0 })), ...finding("a", MID, B, 2)] });
      } else {
        F.push({ say: both, L: two({ now: VV }, { now: X }, 1) });
        if (tab === "same") F.push({ say: A.jump ? "Since no other path is as short as the one through v, thread 0 adds a shortcut. The same path serves as a witness for x." : "Each of the two paths serves as a witness for the other one, meaning that neither thread adds a shortcut.", L: two(wit(A, { jump: A.jump ? A.d : 0 }), wit(B, { jump: B.jump ? B.d : 0 }), 2) });
        else F.push({ say: `The witness searches skip both nodes of the round, leaving only the path through y. ${B.jump ? "Since this path is longer, both threads add a shortcut." : "This path is a witness for x but not for v."}`, L: two(wit(A, { off: [X], jump: A.jump ? A.d : 0 }), wit(B, { off: [VV], jump: B.jump ? B.d : 0 }), 2) });
      }
      const after = [title("ta", MID, "After the round"), ...graph("a", PM, { gone: [VV, X], jump: r.direct, wit: nice ? -1 : Y, bad: true })], twice = tab === "skip" && A.jump && B.jump;
      F.push({ say: !nice ? "When both nodes are removed at the end of the round, the two witnesses disappear with them. Only the path through y is left."
        : tab === "turns" ? "Once x has been removed as well, only the shortcut and the path through y remain."
          : `At the end of the round, both nodes are removed. ${twice ? `Of the two ${A.d === B.d ? "equal " : ""}shortcuts between u and w, only ${A.d === B.d ? "one" : "the shorter one"} is kept.` : "The shortcut takes their place."}`, L: after });
      F.push({ say: nice ? `The distance from u to w hasn't changed.${tab === "same" ? " The mistake requires two paths of exactly the same length." : ""}` : "The distance from u to w is now too long. The hierarchy returns wrong results, even though there was no data race.", L: [...after, ...bars("a", MID - (small ? 150 : 170), 290, small ? 98 : 104, small ? 13 : 18, [["u to w before", r.before, "is-c7"], ["u to w after", r.after, nice ? "is-ok" : "is-bad"]], { x: MID - (small ? 150 : 170) + (small ? 98 : 104) + (small ? 13 : 18) * r.after + 32, y: 314, s: nice ? "right" : "wrong", c: `is-strong ${nice ? "is-ok" : "is-bad"}` })] });
      return reel(F.map((f) => ({ ...f, ms: 1000 })));
    }
    player = film(fig, frames(), 1000, (f, instant) => { board.draw(f.L, instant); ui.setCaption(f.say); });
    const says = [];      // the captions of all tabs and weights
    for (tab of ["skip", "turns", "same"]) for (last = 6; last >= 1; last--) says.push(...frames().map((f) => f.say));
    last = 1; roomy(ui.caption)(says);
    tools(ui).slider("Weight of the edge x–w", { min: 1, max: 6, value: 1 }, (v) => { last = v; const F = frames(); swap(player, F, F.length - 1); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ ch-stall */
  /* The upward search from s, without a target. With `stall`, a node whose distance is a detour isn't used any further: a higher
     neighbour already knows a shorter way to it. */
  function climb(H, s, stall) {
    const { Heap, LOW } = Q(), dist = new Map([[s, 0]]), parent = new Map([[s, -1]]), heap = new Heap(), done = [], seen = new Set();
    heap.push(0, s);
    while (heap.size) {
      const key = heap.pop(), v = key % LOW, d = Math.floor(key / LOW);
      if (seen.has(v) || d !== dist.get(v)) continue;
      seen.add(v);
      const step = { v, d, from: parent.get(v), by: -1, next: [] };
      if (stall) for (let e = H.down.offset[v], best = d; e < H.down.offset[v + 1]; e++) { const u = H.down.target[e], q = (dist.has(u) ? dist.get(u) : Infinity) + H.down.weight[e]; if (q < best) { best = q; step.by = u; step.better = q; step.w = H.down.weight[e]; } }
      done.push(step);
      if (step.by >= 0) continue;
      for (let e = H.up.offset[v]; e < H.up.offset[v + 1]; e++) { const y = H.up.target[e], q = d + H.up.weight[e]; if (!(dist.get(y) <= q)) { dist.set(y, q); parent.set(y, v); heap.push(q, y); step.next.push([y, q]); } }
    }
    return done;
  }
  const WILD = { x: 0, y: 14, z: 10, yaw: -0.3, pitch: 0.54, half: 402, far: 1500, tall: 150, thin: { y: 24, z: 0, yaw: -0.12, pitch: 0.88, half: 350 } };
  // The city with its towers, and nothing else.
  const empty = (map, more) => ({ city: city().map, small: false, map, s: -1, nodes: [], edges: [], ...more });
  // The search for the worker. A node is "ok" if its distance is right, "late" if it's a detour, and "stop" if the search didn't go on from it.
  function crown(M, H, s, stall, more) {
    const { dist } = Q().astar(M.g, s, -1, null), done = climb(H, s, stall), kind = (q) => (q.by >= 0 ? "stop" : q.d > dist[q.v] ? "late" : "ok"), gap = more.small ? 0 : 2;
    return {
      done, wrong: done.filter((q) => q.d > dist[q.v]).length, stops: done.filter((q) => q.by >= 0).length, dist,
      data: { city: M.map, small: false, map: WILD, s, ...more, nodes: done.map((q, i) => ({ v: q.v, born: i, kind: kind(q) })), edges: done.flatMap((q, i) => [...(q.from >= 0 ? [{ a: q.from, b: q.v, born: Math.max(0, i - gap), kind: kind(q) === "ok" ? "ok" : "late" }] : []), ...(q.by >= 0 && !more.small ? [{ a: q.by, b: q.v, born: i + 1, kind: "down" }] : [])]) },
    };
  }
  /* A small town v near a motorway. The village s has a country road to v, but the path through the junction u is shorter. */
  let VALLEY = null;
  function valley() {
    if (VALLEY) return VALLEY;
    const names = ["s", "a", "v", "p", "q", "u", "m"], pos = [[0.7, 4.3], [2.4, 1.9], [6.7, 4.1], [9.2, 4.5], [11.5, 3.3], [6.1, 1.3], [11.1, 0.7]], roads = [[0, 1, 2, 1], [1, 5, 3, 2], [5, 6, 4, 2], [0, 2, 9, 1], [5, 2, 2, 1], [2, 3, 3, 1], [3, 4, 3, 1], [4, 6, 5, 1]], rank = range(7);
    const map = { W: 600, H: 250, n: 7, x: Float32Array.from(pos, ([x]) => (x / 12 - 0.5) * 540), z: Float32Array.from(pos, ([, y]) => (y - 2.6) * 52), h: Float32Array.from(rank, (r) => (r + 0.35) / 6.35), roads: Int32Array.from(roads.flatMap(([a, b, , k]) => [a, b, k])), foot: 7, edge: 6, wide: 1.6 };
    const g = Q().csr(7, roads.flatMap(([a, b]) => [a, b]), roads.flatMap(([a, b]) => [b, a]), roads.flatMap(([, , w]) => [w, w]));
    return (VALLEY = { map, rank, g, names, weights: roads.map(([a, b, w]) => [a, b, w]), H: contract(g, rank) });
  }

  register("ch-stall", (fig) => {
    const small = narrow(fig), ui = frame(fig, { title: "A search that arrives by a detour", tabs: [["town", "Small map"], ["city", "City"]], tab: "town", onTab: (q) => { tab = q; open(); } });
    const board = new Board(ui, small ? 430 : 860, small ? 340 : 440), show = facts(ui.stage), stage = theatre(fig, board, { label: "A search that only goes up, from the top of one tower to the next one.", picked: (v) => { if (tab === "city" && high) { s = v; open(); } } });
    const player = run(fig, ui, stage, show);
    let tab = "town", on = false, high = null, s = 1148, seed = 1, another = null, busy = false;
    function town_() {
      const T = valley(), c = crown(T, T.H, 0, on, { small: true, names: T.names, weights: T.weights, map: { x: 0, y: 44, z: 6, yaw: -0.24, pitch: 0.46, half: 342, far: 1500, tall: 128, thin: { y: 88, yaw: -0.2, pitch: 0.56, half: 330, tall: 240 } } }), { done, data } = c, V_ = 2, U_ = 5, i = done.findIndex((q) => q.v === V_), du = done.find((q) => q.v === U_).d, dv = done[i].d, w = T.weights.find(([a, b]) => a === U_ && b === V_)[2];
      const late = done.slice(i + 1).filter((q) => q.d > c.dist[q.v]).map((q) => T.names[q.v]);
      data.reach = done.map((q, j) => ({ v: q.v, born: j, text: String(q.d), kind: q.d > c.dist[q.v] ? "late" : "ok" }));
      data.edges.push({ a: U_, b: V_, born: i + 0.2, kind: "down" });
      const n = done.length, at = done.findIndex((q) => q.v === U_) + 1, F = [
        { k: 0, say: "A country road leads from the village s to the town v, while the motorway (yellow) passes both of them. The junction u has a higher rank than the town." },
        { k: at, ms: 1500, say: "Following the motorway, the search from s has climbed to the junction u. From there the town would be close, but an upward search never goes down." },
        { k: i + 1, ms: 1500, say: `The search therefore arrives in the town on the country road, with the distance ${dv}. Through the junction, the town is only ${du} + ${w} = ${du + w} away.` },
      ];
      F.push(on ? { k: i + 2, ms: 1200, say: `With stall-on-demand, the higher neighbours of v are checked first. Since ${du} + ${w} < ${dv}, the distance of v is too long and its edges aren't relaxed.` } : { k: n + 1, ms: 1600, say: `The search nevertheless continues from v, reaching ${list(late)} by the same detour. All of this work is wasted.` });
      return [c, F];
    }
    function city_() {
      const c = crown(city(), high, s, on, {}), n = c.done.length, long = Math.max(4, Math.min(8, Math.round(n / 10)));
      const search = on ? "This upward search in the city uses stall-on-demand: the higher neighbours of a node are checked before its edges are relaxed." : "This is an upward search in the city, without a target. The nodes that were reached by a detour are red.";
      const { stops, wrong } = c;
      const end = on ? (stops ? `The search goes no further from the ${stops > 1 ? "dots" : "dot"}: a higher neighbour offers a shorter path to ${stops > 1 ? "each of them (the green lines)" : "it (the green line)"}.` : "For this start, no higher neighbour ever offers a shorter path.")
        : wrong ? `${wrong === 1 ? "One" : wrong > n / 2 ? "Most" : "Some"} of the settled nodes ${wrong > 1 ? "were" : "was"} reached by a detour. ${wrong > 1 ? "None of these can" : "This node can't"} be the top node of a shortest path from s.` : "For this start, none of the settled nodes was reached by a detour.";
      return [c, [...range(long, (i) => ({ k: i ? Math.round((i * n) / long) : 0, ms: 900, say: search })), { k: n + 6, ms: 900, say: `${end} You can click on another node to start there.` }]];
    }
    function open(end) {
      another.hidden = tab === "town";
      if (tab === "city" && !high) { busy = true; player.wait(); show(about()); stage.tell({ type: "scene", name: "Climb", data: empty(WILD) }); hierarchy(ui, (H) => { high = H; busy = false; if (tab === "city") open(); }); return; }
      const [c, F] = tab === "town" ? town_() : city_(), n = c.done.length, frames = F.map((f) => { const k = Math.min(n, Math.ceil(f.k)), seen = c.done.slice(0, k); return { ...f, facts: [["settled nodes", k], ["reached by a detour", seen.filter((q) => q.d > c.dist[q.v]).length]] }; });
      stage.tell({ type: "scene", name: "Climb", data: c.data, keep: end });
      if (end) { swap(player, reel(frames)); player.go(frames.length - 1, true); } else player.show(frames);
    }
    const tool = tools(ui);
    tool.toggle("Stall-on-demand", [["off", "off"], ["on", "on"]], "off", (v) => { on = v === "on"; if (!busy) open(true); });
    another = tool.button("Another start", () => { if (busy) return; s = Math.floor(rng(40 + seed++)() * city().C.n); open(); });
    open();
  });

  /* ------------------------------------------------------------ ch-cells */
  register("ch-cells", (fig) => {
    const small = narrow(fig), ui = frame(fig, { title: "Cells on three levels" }), board = new Board(ui, small ? 430 : 860, small ? 340 : 440), show = facts(ui.stage), M = city(), { g } = M;
    const stage = theatre(fig, board, { label: "A city that is cut into cells.", heard, picked: (road) => ask({ road }) }), jammed = [];
    const data = { city: M.map, graph: { offset: g.offset, target: g.target, weight: g.weight }, s: 1774, t: 772, jams: jammed, map: { x: 0, y: -10, z: 10, yaw: -0.3, pitch: 0.64, half: 400, far: 1500, tall: 84, thin: { y: 10, z: 0, yaw: -0.12, pitch: 0.92, half: 350, tall: 100 } } };
    const ALL = { cut: 3, w1: 1, w2: 1, w3: 1, web: 1, k: 0, way: 0, road: 0, jam: 0 }, END = { ...ALL, web: 0, way: 1, road: 1 };
    const player = run(fig, ui, stage, show);
    let info = null, was = 0, free = null, jam = null;
    const parts = (i) => [["cells", [4, 16, 64][i]], ["roads cut", comma(info.cut[2 - i])], ["boundary nodes", comma(info.border[2 - i])]], pairs = (i) => [["cells", [64, 16, 4][i]], ["distances", comma(info.pairs[i])]], query = () => [["settled nodes", comma(info.settled)], ["with Dijkstra", comma(info.plain)]], result = () => (small ? query() : [...query(), ["length", comma(info.length)]]);
    const TWO = "Near s and t, the two searches follow the roads. Further away they jump from one boundary node to the next, over cells that become larger and larger.";
    const seek = () => { const n = info.settled; return [
      { ...ALL, web: 0.12, k: Math.round(n * 0.45), ms: 1700, say: TWO, facts: query() }, { ...ALL, web: 0.12, k: n + 6, ms: 1500, say: TWO, facts: query() },
      { ...ALL, web: 0.05, k: n + 6, way: 1, ms: 1700, say: info.over.length > 1 ? `The shortest path jumps over cells of the levels ${list(info.over)}, one after another.` : info.over.length ? `The shortest path jumps over a single cell, of level ${info.over[0]}.` : "The shortest path doesn't jump over any cell.", facts: query() },
    ]; };
    const film_ = () => [
      { ...ALL, cut: 0, w1: 0, w2: 0, w3: 0, say: "We'd like to divide the city into cells that are connected by as few roads as possible.", facts: about() },
      { ...ALL, cut: 0.5, w1: 0, w2: 0, w3: 0, ms: 1500, say: "The first cut follows the river, since only a few bridges cross it.", facts: [["cells", 2], ["roads cut", info.first]] },
      { ...ALL, cut: 1, w1: 0, w2: 0, w3: 0, ms: 1500, say: "Cutting both halves once more gives the four cells of level 3, separated by walls. The two ends of a road that was cut become boundary nodes (the towers).", facts: parts(0) },
      { ...ALL, cut: 2, w1: 0, w2: 0, w3: 0, ms: 1500, say: "Each of these cells is divided into four cells of level 2, with lower walls.", facts: parts(1) },
      { ...ALL, w1: 0, w2: 0, w3: 0, ms: 1500, say: "One more round of cuts leads to the small cells of level 1. So far, the travel times haven't played any role.", facts: parts(2) },
      { ...ALL, w2: 0, w3: 0, ms: 1500, say: "Only the customization requires the travel times. Within each small cell, we compute the distances between the boundary nodes (violet), working on many cells in parallel.", facts: pairs(0) },
      { ...ALL, w3: 0, ms: 1500, say: "For the cells of level 2, the distances are computed from those of the small cells inside them.", facts: pairs(1) },
      { ...ALL, ms: 1500, say: "Likewise, the distances of level 3 are computed from those of level 2.", facts: pairs(2) },
      ...seek(),
      { ...END, ms: 2200, say: "Once each jump has been replaced by the roads inside its cell, the path is exactly as long as the one found by Dijkstra's algorithm. You can click on a road to put a traffic jam there.", facts: result() },
    ];
    // After a traffic jam: the cells that contain the road, and the query with the new distances.
    const LIES = ["it connects two cells of level 3, no cell contains it and nothing has to be customized again.", "it lies in a cell of level 3 but connects two smaller ones, only this cell is customized again.", "it lies in a cell of level 3 and in one of level 2, only these two cells are customized again.", "it lies in one cell of each level, only these three cells are customized again."];
    const again = () => { const n = info.again.length; return [
      { ...ALL, web: 0.12, jam: 1, ms: 1500, say: `${info.asked > 0 ? `The ${info.jams.length > 1 ? "new " : ""}traffic jam makes this road 10 times as slow.` : "This road is free again."} Since ${LIES[n]} The partition stays as it is.`, facts: [["cells", 84], ["customized again", n]] },
      ...seek(),
      { ...END, ms: 2200, say: `The shortest path ${info.length === was ? `still takes ${comma(was)}` : `now takes ${comma(info.length)} instead of ${comma(was)}`}, in agreement with Dijkstra's algorithm.`, facts: result() },
    ]; };
    function heard(m) {
      if (m.type !== "cells") return;
      info = m; jam.disabled = false; free.hidden = !m.jams.length;
      if (!m.asked) player.show(film_()); else if (m.jams.length) player.show(again()); else swap(player, reel(film_()));
    }
    // Another traffic jam: on this road, or in the middle of the path.
    function ask(m) { if (!info || jam.disabled) return; was = info.length; jam.disabled = true; stage.tell({ type: "jam", ...m }); }
    const tool = tools(ui);
    jam = tool.button("Traffic jam", () => ask({})); jam.disabled = true;
    free = tool.button("No traffic", () => ask({ none: true })); free.hidden = true;
    show(about()); ui.setCaption("The city is being divided into cells."); player.expect([TWO]);
    stage.tell({ type: "scene", name: "Cells", data });
    V.onPaper(() => { if (info) return; stage.tell({ type: "go", to: END, ms: 0 }); ui.setCaption("The city is divided into 4, 16 and 64 cells. The path from s to t jumps over small cells at both ends and over larger ones in the middle."); });
  });

  /* ------------------------------------------------------------ ch-sweep */
  // PHAST: the upward search from s, and then one pass over all nodes from the highest rank to the lowest.
  function phast(M, H, s) {
    const n = M.rank.length, up = climb(H, s, false), dist = new Float64Array(n).fill(Infinity), parent = new Int32Array(n).fill(-1), order = new Int32Array(n), arcs = [0];
    M.rank.forEach((r, v) => { order[n - 1 - r] = v; });
    for (const q of up) dist[q.v] = q.d;
    for (const v of order) {
      for (let e = H.down.offset[v]; e < H.down.offset[v + 1]; e++) { const u = H.down.target[e], d = dist[u] + H.down.weight[e]; if (d < dist[v]) { dist[v] = d; parent[v] = u; } }
      arcs.push(arcs[arcs.length - 1] + H.down.offset[v + 1] - H.down.offset[v]);
    }
    return { up, dist, parent, order, arcs, most: Math.max(...dist) };      // arcs[i]: so many arcs were relaxed for the first i nodes
  }
  register("ch-sweep", (fig) => {
    const small = narrow(fig), ui = frame(fig, { title: "A single sweep over all nodes" }), board = new Board(ui, small ? 430 : 860, small ? 340 : 440), show = facts(ui.stage);
    const stage = theatre(fig, board, { label: "A plane sinks through the city.", picked: (v) => { if (high) { s = v; open(); } } });
    const player = run(fig, ui, stage, show);
    let s = 1148, high = null, P = null, reach = null, seed = 1;
    const SINKS = "The plane sinks from the highest rank to the lowest. By the time it reaches a node, all nodes above are final, meaning that the arcs from them determine the travel time of this node.";
    const ROOM = { ...WILD, y: 34, thin: { ...WILD.thin, y: 48 } };      // with room for the plane above the towers
    const N = city().map.n, within = (d) => { let k = 0; for (const x of P.dist) if (x <= d) k++; return k; };
    function open() {
      P = phast(city(), high, s);
      reach.input.max = P.most; reach.set(P.most);
      stage.tell({ type: "scene", name: "Sweep", data: { city: city().map, map: ROOM, s, value: Float32Array.from(P.dist, (d) => d / P.most), parent: P.parent, order: P.order, edges: P.up.flatMap((q, i) => (q.from >= 0 ? [{ a: q.from, b: q.v, born: Math.max(0, i - 2) }] : [])) } });
      const m = P.up.length + 5, at = (k) => (k >= N ? 0 : Math.log2(N / (k + 0.5)) / Math.log2(N)), line = (k) => [["final nodes", comma(k)], ["relaxed arcs", comma(P.arcs[k])]], all = { up: m, flat: 0, limit: 1.01 };
      const F = [
        { ...all, up: 0, at: 1.04, say: "This time we're interested in the travel times from s to all nodes of the city.", facts: line(0) },
        { ...all, at: 1.04, ms: 1800, say: `The first phase is an ordinary upward search from s, which settles only ${comma(P.up.length)} nodes.`, facts: line(0) },
        ...[1, 4, 10, 30, 100, 300, 1000].map((k) => ({ ...all, at: at(k), ms: 1300, say: SINKS, facts: line(k) })),
        { ...all, at: 0, ms: 1700, say: "At the end of the sweep, every downward arc has been relaxed exactly once, without any heap.", facts: line(N) },
        { ...all, at: -0.02, flat: 1, ms: 2400, say: "The colours range from blue for short travel times to yellow for long ones. The slider marks the area that we can reach in a given time. You can also click on another node to start there.", facts: line(N) },
      ];
      player.show(F);
    }
    const tool = tools(ui);
    reach = tool.slider("Travel time", { min: 0, max: 100, value: 100, format: (v) => (P ? comma(v) : "") }, (v) => {
      if (!P) return;
      const end = player.frames.length - 1; if (player.i !== end) player.go(end); player.pause(); player.touched = true;
      stage.tell({ type: "go", to: { up: P.up.length + 5, at: -0.02, flat: 1, limit: v >= P.most ? 1.01 : v / P.most }, ms: 260 });
      show([["reachable nodes", `${comma(within(v))} of ${comma(N)}`]]);
    });
    tool.button("Another start", () => { if (!high) return; s = Math.floor(rng(60 + seed++)() * N); open(); });
    stage.tell({ type: "scene", name: "Climb", data: empty(ROOM, { lid: true, grey: true }) });
    show(about()); player.expect([SINKS]); hierarchy(ui, (H) => { high = H; open(); });
  });
})();
