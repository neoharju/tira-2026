/* Graph figures of chapter 16 (the ones of chapter 8 are in viz-search.js, of chapter 13 in viz-directed.js, of
   chapter 14 in viz-weights.js and of chapter 15 in viz-union.js). Every animation replays the course's
   Python code step by step, using the same edge insertion order (and thus the
   same adjacency lists), so the visiting orders and printed output match the
   material exactly. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V) return;
  const { register, Scene, Player, VarsPanel, frame } = V;

  /* ------------------------------------------------------------ helpers */
  const eid = (a, b, dir) => (dir ? `${a}>${b}` : (String(a) < String(b) ? `${a}-${b}` : `${b}-${a}`));
  const list = (xs) => xs.join(", ").replace(/, ([^,]*)$/, " ja $1");

  // Where a node's sub label goes when the figure does not say: below the node,
  // unless a straight edge leaves downwards (then above, or right if both).
  function autoSubPos(G, id) {
    const [x, y] = G.pos[id];
    let down = false;
    let up = false;
    for (const [a, b, , bend] of G.edges) {
      if (bend) continue;
      const other = String(a) === id ? String(b) : String(b) === id ? String(a) : null;
      if (other == null) continue;
      const [ox, oy] = G.pos[other];
      if (Math.abs(ox - x) < Math.abs(oy - y) * 1.2) { if (oy > y) down = true; else up = true; }
    }
    return !down ? "below" : !up ? "above" : "right";
  }

  // Graph definition: { w, h, dir, pos: {id: [x, y]}, edges: [[a, b, w?, bend?]] }
  function makeState(G, o = {}) {
    const nodes = Object.entries(G.pos).map(([id, [x, y]]) => ({
      id, x, y,
      label: (o.label && o.label[id] != null) ? o.label[id] : (G.labels && G.labels[id] != null ? G.labels[id] : id),
      cls: (o.cls && o.cls[id]) || o.defaultCls || "",
      sub: o.sub && o.sub[id],
      subPos: (o.subPos && o.subPos[id]) || G.subPos || (o.sub && o.sub[id] != null ? autoSubPos(G, id) : "below"),
      badge: o.badge && o.badge[id],
      badgeCls: o.badgeCls && o.badgeCls[id],
      click: !!o.click,
      r: G.r,
    }));
    const edges = G.edges.map(([a, b, w, bend]) => {
      const id = eid(a, b, G.dir);
      return {
        id, a: String(a), b: String(b), dir: !!G.dir,
        bend: (o.bend && o.bend[id] != null) ? o.bend[id] : (bend || 0),
        label: (o.elabel && o.elabel[id] != null) ? o.elabel[id] : (w != null && !o.noWeights ? w : null),
        cls: (o.ecls && o.ecls[id]) || o.defaultEcls || "",
        loff: (G.loff && G.loff[id]) || 0,
      };
    });
    return { nodes: nodes.concat(o.extraNodes || []), edges: edges.concat(o.extraEdges || []), marks: o.marks || [] };
  }

  function sceneFor(ui, G) {
    const sc = new Scene(ui.stage, { w: G.w, h: G.h, r: G.r || 19 });
    return sc;
  }

  /* ================================================ Chapter 16: flows */

  const FLOWG = { w: 430, h: 240, dir: true, pos: { 1: [45, 120], 2: [175, 45], 3: [175, 195], 4: [325, 45], 5: [325, 195] },
    edges: [[1, 2, 4], [1, 3, 6], [2, 3, 8], [2, 4, 3], [3, 5, 4], [4, 5, 5]] };
  const FLOW_FINAL = { "1>2": 4, "1>3": 3, "2>3": 1, "2>4": 3, "3>5": 4, "4>5": 3 };

  // Flow particles moving along edges in proportion to the flow.
  function particles(sc, flows) {
    if (V.reduced.matches) return () => {};
    const g = sc.gOver;
    const dots = [];
    for (const [id, f] of Object.entries(flows)) {
      const eo = sc.edges.get(id);
      if (!eo || !f) continue;
      for (let i = 0; i < f; i++) {
        const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        c.setAttribute("r", "3.2");
        c.setAttribute("class", "vz-dot");
        g.appendChild(c);
        dots.push({ c, eo, off: i / f });
      }
    }
    let raf = 0;
    let visible = true;
    const t0 = performance.now();
    const tick = (now) => {
      const t = (now - t0) / 2600;
      for (const d of dots) {
        const len = d.eo.line.getTotalLength();
        const p = d.eo.line.getPointAtLength(((t + d.off) % 1) * len);
        d.c.setAttribute("cx", p.x);
        d.c.setAttribute("cy", p.y);
      }
      if (visible) raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; cancelAnimationFrame(raf); if (visible) raf = requestAnimationFrame(tick); });
    io.observe(sc.svg);
    return () => { io.disconnect(); cancelAnimationFrame(raf); dots.forEach((d) => d.c.remove()); };
  }

  register("flow", (fig) => {
    const G = FLOWG;
    const ui = frame(fig, { title: "Maksimivirtaus" });
    const sc = sceneFor(ui, G);
    const elabel = {};
    const ecls = {};
    for (const [a, b, c] of G.edges) { const id = eid(a, b, true); elabel[id] = `${FLOW_FINAL[id]}/${c}`; if (FLOW_FINAL[id] === c) ecls[id] = "done"; }
    sc.set(makeState(G, { elabel, ecls, cls: { 1: "cur", 5: "cur" } }), true);
    particles(sc, FLOW_FINAL);
    ui.setCaption("Merkintä x/c: kaaren kapasiteetti on c ja siitä on käytetty x. Solmusta 1 lähtee ja solmuun 5 saapuu virtaus 7; muissa solmuissa tuleva ja lähtevä virtaus on yhtä suuri. Täyteen käytetyt kaaret on korostettu.");
  });

  // Residual network: forward capacity and the reverse edge.
  function residualState(cap, o = {}) {
    const pos = FLOWG.pos;
    const edges = [];
    const labels = {};
    for (const [a, b] of FLOWG.edges) {
      edges.push([a, b, null, -0.2]);
      edges.push([b, a, null, -0.2]);
      labels[eid(a, b, true)] = cap[`${a}>${b}`];
      labels[eid(b, a, true)] = cap[`${b}>${a}`];
    }
    return makeState({ ...FLOWG, pos, edges }, { elabel: labels, ...o });
  }
  const capInit = () => {
    const c = {};
    for (const [a, b, w] of FLOWG.edges) { c[`${a}>${b}`] = w; c[`${b}>${a}`] = 0; }
    return c;
  };
  register("residual", (fig) => {
    const ui = frame(fig, { title: "Verkko Ford-Fulkerson-algoritmille" });
    const sc = new Scene(ui.stage, { w: FLOWG.w, h: FLOWG.h });
    const cap = capInit();
    const ecls = {};
    for (const [a, b] of FLOWG.edges) ecls[eid(b, a, true)] = "ghost";
    sc.set(residualState(cap, { ecls }), true);
    ui.setCaption("Jokaista kaarta kohden on vastakkaiseen suuntaan kulkeva kaari, jonka kapasiteetti on aluksi 0.");
  });

  register("ford-fulkerson", (fig) => {
    const ui = frame(fig, { title: "Ford-Fulkerson-algoritmi" });
    const sc = new Scene(ui.stage, { w: FLOWG.w, h: FLOWG.h });
    const vars = new VarsPanel(ui.side, "Tila");
    const cap = capInit();
    const nodes = ["1", "2", "3", "4", "5"];
    let total = 0;
    const frames = [];
    const snap = (cap2, cap, ecls = {}, cls = {}) => {
      const e2 = { ...ecls };
      for (const k of Object.keys(cap)) if (cap[k] === 0 && !e2[k]) e2[k] = "ghost";
      frames.push({ st: residualState(cap, { ecls: e2, cls }), cap: cap2, vars: [{ k: "virtaus", v: String(total) }] });
    };
    snap("Alussa virtaus on 0. Etsitään täydennyspolkuja, joissa jokaisen kaaren kapasiteetti on positiivinen.", { ...cap });
    // Depth-first search over nodes 1..n like MaximumFlow.add_flow.
    for (;;) {
      const seen = new Set();
      const path = [];
      const dfs = (node, flow) => {
        if (seen.has(node)) return 0;
        seen.add(node);
        if (node === "5") return flow;
        for (const next of nodes) {
          const c = cap[`${node}>${next}`] || 0;
          if (c > 0) {
            const inc = dfs(next, Math.min(flow, c));
            if (inc > 0) { path.unshift([node, next]); return inc; }
          }
        }
        return 0;
      };
      const add = dfs("1", Infinity);
      if (!add) break;
      const ecls = {};
      const cls = { 1: "cur", 5: "cur" };
      for (const [a, b] of path) { ecls[`${a}>${b}`] = "path"; cls[b] = cls[b] || "act"; }
      const verts = ["1"].concat(path.map(([, b]) => b));
      snap(`Täydennyspolku ${verts.join(" → ")}: pienin kapasiteetti polulla on ${add}.`, { ...cap }, ecls, cls);
      for (const [a, b] of path) { cap[`${a}>${b}`] -= add; cap[`${b}>${a}`] += add; }
      total += add;
      const e2 = {};
      for (const [a, b] of path) { e2[`${a}>${b}`] = "done"; e2[`${b}>${a}`] = "done"; }
      snap(`Polun kaarten kapasiteetit pienenevät ${add}:llä ja vastakkaisten kaarten kasvavat ${add}:llä. Virtaus on nyt ${total}.`, { ...cap }, e2, cls);
    }
    const reach = new Set(["1"]);
    const q = ["1"];
    for (let i = 0; i < q.length; i++) for (const v of nodes) if ((cap[`${q[i]}>${v}`] || 0) > 0 && !reach.has(v)) { reach.add(v); q.push(v); }
    const cls = {};
    for (const v of reach) cls[v] = "done";
    frames.push({ st: residualState(cap, { cls, ecls: Object.fromEntries(Object.entries(cap).filter(([, c]) => c === 0).map(([k]) => [k, "ghost"])), marks: [{ id: "reach", type: "hull", nodes: [...reach], cls: "cut", pad: 8 }] }),
      cap: `Täydennyspolkua ei enää löydy, joten maksimivirtaus on ${total}. Alkusolmusta pääsee enää solmuihin ${list([...reach].sort())}.`, vars: [{ k: "virtaus", v: String(total), cls: "ok" }] });
    new Player(fig, { frames, interval: 1800, apply: (f, i, instant) => { sc.set(f.st, instant); ui.setCaption(f.cap); vars.set(f.vars); } });
  });

  register("min-cut", (fig, { mode }) => {
    const ui = frame(fig, { title: mode === "reach" ? "Maksimivirtaus ja minimileikkaus" : "Minimileikkaus" });
    if (mode === "reach") {
      const sc = new Scene(ui.stage, { w: FLOWG.w, h: FLOWG.h });
      const cap = { "1>2": 0, "2>1": 4, "1>3": 3, "3>1": 3, "2>3": 7, "3>2": 1, "2>4": 0, "4>2": 3, "3>5": 0, "5>3": 4, "4>5": 2, "5>4": 3 };
      const ecls = {};
      for (const [k, c] of Object.entries(cap)) if (c === 0) ecls[k] = "ghost";
      sc.set(residualState(cap, { cls: { 1: "solid", 2: "done", 3: "done" }, ecls, marks: [{ id: "r", type: "hull", nodes: ["1", "2", "3"], cls: "cut", pad: 8 }] }), true);
      ui.setCaption("Maksimivirtauksen jälkeen alkusolmusta pääsee positiivisia kaaria pitkin solmuihin 1, 2 ja 3. Näistä lähtevät alkuperäiset kaaret 2 → 4 ja 3 → 5 on käytetty kokonaan.");
      return;
    }
    const sc = new Scene(ui.stage, { w: FLOWG.w, h: FLOWG.h });
    sc.set(makeState(FLOWG, { ecls: { "2>4": "bad", "3>5": "bad" }, marks: [{ id: "x1", type: "cross", edge: "2>4", size: 7 }, { id: "x2", type: "cross", edge: "3>5", size: 7 }] }), true);
    ui.setCaption("Kun kaaret 2 → 4 ja 3 → 5 poistetaan, solmusta 1 ei pääse solmuun 5. Leikkauksen paino on 3 + 4 = 7, mikä on yhtä suuri kuin maksimivirtaus.");
  });

  // A network where depth-first augmenting paths are slow (Z = 40 for the demo).
  register("flow-slow", (fig) => {
    const Z = 40;
    const G = { w: 400, h: 205, dir: true, pos: { 1: [45, 102], 2: [200, 38], 3: [200, 167], 4: [355, 102] },
      edges: [[1, 2, "Z"], [1, 3, "Z"], [2, 3, 1], [2, 4, "Z"], [3, 4, "Z"]] };
    let tab = "bad";
    const ui = frame(fig, { title: "Täydennyspolkujen valinta",
      tabs: [["bad", "Huono valinta"], ["bfs", "Edmonds-Karp"]], tab, onTab: (t) => { tab = t; build(); } });
    const sc = sceneFor(ui, G);
    const vars = new VarsPanel(ui.side, `Tila (Z = ${Z})`);
    let player = null;
    function build() {
      const flow = { "1>2": 0, "1>3": 0, "2>3": 0, "2>4": 0, "3>4": 0 };
      const frames = [];
      let paths = 0;
      const lbl = () => ({ "1>2": `${flow["1>2"]}/Z`, "1>3": `${flow["1>3"]}/Z`, "2>3": `${flow["2>3"]}/1`, "2>4": `${flow["2>4"]}/Z`, "3>4": `${flow["3>4"]}/Z` });
      const snap = (cap, ecls = {}) => frames.push({ st: makeState(G, { elabel: lbl(), ecls, cls: { 1: "cur", 4: "cur" } }), cap, vars: [{ k: "polkuja", v: String(paths) }, { k: "virtaus", v: String(flow["2>4"] + flow["3>4"]) }] });
      snap(tab === "bad"
        ? "Jos polut valitaan huonosti, jokainen polku kulkee keskimmäisen kaaren kautta ja lisää virtausta vain 1:llä."
        : "Edmonds-Karp-algoritmi valitsee aina polun, jossa on mahdollisimman vähän kaaria (leveyshaku).");
      if (tab === "bad") {
        for (let i = 0; i < 2 * Z; i++) {
          paths++;
          if (i % 2 === 0) {
            flow["1>2"]++; flow["2>3"]++; flow["3>4"]++;
            snap(`Polku ${paths}: 1 → 2 → 3 → 4 lisää virtausta 1:llä.`, { "1>2": "path", "2>3": "path", "3>4": "path" });
          } else {
            flow["1>3"]++; flow["2>3"]--; flow["2>4"]++;
            snap(`Polku ${paths}: 1 → 3 → 2 → 4 kulkee vastakkaista kaarta 3 → 2, joka peruu keskimmäisen kaaren virtauksen, ja lisää virtausta 1:llä.`, { "1>3": "path", "2>3": "act", "2>4": "path" });
          }
        }
        frames[frames.length - 1].cap = `Maksimivirtaus 2Z = ${2 * Z} vaati ${paths} täydennyspolkua!`;
      } else {
        paths = 1; flow["1>2"] = Z; flow["2>4"] = Z;
        snap(`Polku 1 → 2 → 4 lisää virtausta Z = ${Z}:llä.`, { "1>2": "path", "2>4": "path" });
        paths = 2; flow["1>3"] = Z; flow["3>4"] = Z;
        snap(`Polku 1 → 3 → 4 lisää virtausta Z:llä. Maksimivirtaus 2Z = ${2 * Z} saatiin vain kahdella polulla.`, { "1>3": "path", "3>4": "path" });
      }
      if (!player) player = new Player(fig, { frames, interval: 900, apply: (f, i, instant) => { sc.set(f.st, instant); ui.setCaption(f.cap); vars.set(f.vars); } });
      else player.setFrames(frames);
    }
    build();
  });

  // Bipartite matching and the corresponding flow network.
  register("matching", (fig, { mode }) => {
    const L = { 1: 40, 2: 105, 3: 170, 4: 235 };
    const R = { 5: 72, 6: 137, 7: 202 };
    const E = [[1, 6], [2, 6], [3, 5], [3, 7], [4, 6], [4, 7]];
    const M = ["1-6", "3-5", "4-7"];
    const bip = { w: 440, h: 275, pos: {}, edges: E };
    for (const [v, y] of Object.entries(L)) bip.pos[v] = [125, y];
    for (const [v, y] of Object.entries(R)) bip.pos[v] = [310, y];
    if (mode !== "flow") {
      const ui = frame(fig, { title: "Kaksijakoisen verkon maksimiparitus" });
      const sc = sceneFor(ui, bip);
      const ecls = {};
      for (const [a, b] of E) ecls[eid(a, b)] = M.includes(eid(a, b)) ? "path" : "";
      sc.set(makeState(bip, { ecls, cls: { 1: "act", 3: "act", 4: "act", 5: "act", 6: "act", 7: "act" } }), true);
      ui.setCaption("Maksimiparitus sisältää 3 kaarta: 1–6, 3–5 ja 4–7. Jokainen solmu kuuluu enintään yhteen kaareen.");
      return;
    }
    const ui = frame(fig, { title: "Paritus maksimivirtauksena" });
    const flowPos = { s: [30, 137] , t: [410, 137] };
    for (const [v, y] of Object.entries(L)) flowPos[v] = [140, y];
    for (const [v, y] of Object.entries(R)) flowPos[v] = [290, y];
    const sc = new Scene(ui.stage, { w: 440, h: 275 });
    const s1 = makeState(bip, {});
    const flowG = { w: 440, h: 275, dir: true, pos: flowPos, labels: { s: "", t: "" },
      edges: Object.keys(L).map((v) => ["s", v]).concat(E).concat(Object.keys(R).map((v) => [v, "t"])) };
    const s2 = makeState(flowG, { cls: { s: "solid", t: "solid" }, sub: { s: "alku", t: "loppu" } });
    const used = { "s>1": 1, "s>3": 1, "s>4": 1, "1>6": 1, "3>5": 1, "4>7": 1, "6>t": 1, "5>t": 1, "7>t": 1 };
    const ecls3 = {};
    for (const k of Object.keys(used)) ecls3[k] = "path";
    const s3 = makeState(flowG, { cls: { s: "solid", t: "solid" }, ecls: ecls3, sub: { s: "alku", t: "loppu" } });
    const frames = [
      { st: s1, cap: "Kaksijakoinen verkko: vasemman ja oikean ryhmän välillä on kaaria." },
      { st: s2, cap: "Lisätään alkusolmu ja loppusolmu ja suunnataan kaaret vasemmalta oikealle. Jokaisen kaaren kapasiteetti on 1." },
      { st: s3, cap: "Maksimivirtaus on 3, ja virtauksen käyttämät keskimmäiset kaaret 1–6, 3–5 ja 4–7 muodostavat maksimiparituksen." },
    ];
    new Player(fig, { frames, interval: 1900, apply: (f, i, instant) => { sc.set(f.st, instant); ui.setCaption(f.cap); } });
  });
})();
