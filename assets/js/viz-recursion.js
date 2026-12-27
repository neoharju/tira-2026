/* Figures for chapter 7: the words for trees, the call stack, results that go up to the parent, a tree in a list, the
   queens on a chessboard and the search for them, and a calculator. Each of them runs the algorithm of the chapter.
   `tree`, `tree-recursion` and `queens` are also on the Finnish page of this chapter. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { Board, Lines, Points, Pool, Program, inPython, t, tools, facts, crown, graph, film, replay, swap, comma, plural, num, nb, range, workerStage } = V.kit;
  const QUEENS_WORKER = new URL("queens-worker.js?v=1c7a592d22", document.currentScript.src).href;

  const and = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${t("and", "ja")} ${xs[xs.length - 1]}`);
  // The mouse shows a part when it moves there. A mouse that rests, or that only crosses the stage during the film, changes nothing.
  const pointed = (board, player, fn) => board.hover((key, moved = true) => { if (moved && (!player.playing || !player.i)) fn(key); });

  /* A tree is the list of the parents, where each parent comes before its children, and a name for each node. The example
     is the tree of the chapter, in the order in which `traverse` visits the nodes. */
  const EXAMPLE = { parent: [-1, 0, 1, 1, 0, 0, 5], name: [1, 4, 3, 7, 5, 2, 6] };
  function family(parent) {
    const kids = parent.map(() => []), depth = [];
    parent.forEach((p, v) => { depth.push(p < 0 ? 0 : depth[p] + 1); if (p >= 0) kids[p].push(v); });
    const below = (v) => [v, ...kids[v].flatMap(below)];      // the subtree of v
    return { kids, depth, below, height: Math.max(...depth) };
  }
  const edgesOf = (parent) => parent.slice(1).map((p, i) => [p, i + 1]);
  /* The places of the nodes in the box [x, y, w, h]. A chain goes from one corner to the other. In any other tree, the
     leaves stand side by side, a bit further apart if they have different parents, and each parent is above the middle of
     its children. The example is symmetrical. */
  function places(parent, [x, y, w, h]) {
    const { kids, depth, height } = family(parent), X = [];
    if (kids.every((k) => k.length < 2)) return parent.map((_, v) => { const u = height ? depth[v] / height : 0.5; return [x + w * u, y + h * u]; });
    if (String(parent) === String(EXAMPLE.parent)) X.push(0.58, 0.2, 0, 0.4, 0.58, 0.96, 0.96);
    else {
      let next = 0, last = -1;      // the last leaf so far
      (function go(v) {
        const k = kids[v];
        k.forEach(go);
        if (!k.length) { if (last >= 0) next += parent[last] === parent[v] ? 1 : 1.35; X[v] = next; last = v; } else X[v] = k.length % 2 ? X[k[(k.length - 1) / 2]] : (X[k[0]] + X[k[k.length - 1]]) / 2;
      })(0);
      const wide = Math.max(3.2, next), left = (wide - next) / 2;
      X.forEach((q, v) => { X[v] = (left + q) / wide; });
    }
    return X.map((q, v) => [x + w * q, y + (height ? (h * depth[v]) / Math.max(1.6, height) : 0)]);
  }

  /* ------------------------------------------------------------------------------- tree
     All words about trees at one picture. The film goes from word to word, and the buttons go to one of them. At the end,
     the reader points at a node and sees its parent, its children and its subtree. */
  V.register("tree", (fig) => {
    const { parent, name } = EXAMPLE, { kids, depth, below, height } = family(parent), N = parent.length;
    const ui = V.frame(fig, { title: t("The parts of a tree", "Mitkä ovat puun osien nimet?") });
    const phone = fig.clientWidth < 560, R = phone ? 23 : 29, Y = phone ? [40, 140, 240] : [48, 166, 284];
    const [A, B] = phone ? [62, 366] : [118, 664], X = phone ? [228, 134, 95, 173, 228, 322, 322] : [400, 244, 172, 316, 400, 556, 556];
    const at = X.map((x, v) => [x, Y[depth[v]]]), G = graph({ at, edges: edgesOf(parent), r: R, f: phone ? 19 : 23, name: (v) => String(name[v]) });
    const SOFT = phone ? 9 : 15, board = new Board(ui, phone ? 430 : 800, phone ? 306 : 360, { min: phone ? 340 : 600 }), pool = new Pool(board, ["var(--vz-c5)"], { width: 2 * (R + SOFT) }), show = facts(ui.stage);
    const LEVEL = ["is-c5", "is-c1", "is-c6"], nodes = (list) => and(list.map((v) => name[v]));

    const STEPS = [
      { paper: true, hold: 3.6, cap: t("A tree consists of **nodes** which are connected with each other on several levels. This one has seven of them.", "Puu muodostuu **solmuista**, jotka ovat eri tasoilla. Tässä puussa on seitsemän solmua.") },
      { word: "root", hold: 3.4, cap: t("The node at the top is known as the **root**. Here it's node 1, with all other nodes below it.", "Puun ylin solmu on **juuri**. Tässä se on solmu 1, ja kaikki muut solmut ovat sen alapuolella.") },
      { word: "children", hold: 4.2, cap: t("The nodes directly below a node are its **children**. Node 1 has the children 4, 5 and 2 and is, in turn, their **parent**.", "Solmun **lapset** ovat heti sen alapuolella. Solmun 1 lapset ovat 4, 5 ja 2, ja solmu 1 on niiden **vanhempi**.") },
      { word: "leaves", hold: 3.4, cap: t("A node without children is a **leaf**. In this tree, the leaves are the nodes 3, 7, 5 and 6.", "Solmu, jolla ei ole lapsia, on **lehti**. Tämän puun lehdet ovat 3, 7, 5 ja 6.") },
      { word: "subtree", hold: 3.8, cap: t("The **subtree** of a node consists of the node itself and everything below it. For node 4, these are the nodes 4, 3 and 7.", "Solmun **alipuuhun** kuuluvat solmu itse ja kaikki sen alapuolella. Solmun 4 alipuussa ovat solmut 4, 3 ja 7.") },
      { word: "depth", hold: 4.2, cap: t("The **depth** of a node is its distance from the root in steps. The root itself has depth 0, whereas node 3 has depth 2.", "Solmun **syvyys** on askelten määrä juuresta solmuun. Juuren syvyys on 0, ja solmun 3 syvyys on 2.") },
      { word: "height", hold: 3.4, cap: t("The **height** of a tree is the largest depth of any node. Here it's 2.", "Puun **korkeus** on suurin solmun syvyys. Tässä se on 2.") },
      { v: 1, hold: 3 },
    ];
    // The place of a word next to a node: on the line of the level, or below a leaf. `far` is outside of the soft colour.
    const beside = (v, far) => { const side = R + 8 + (far ? SOFT - 2 : 0), y = Y[depth[v]]; return depth[v] === height || (v === 4 && far) ? [X[v], y + R + SOFT + 14, "middle"] : v === 1 ? [X[v] - side, y - 11, "end"] : [X[v] + side, y - 11, "start"]; };

    function draw(f, instant) {
      const L = [], v = f.v, c = {}, word = {}, edges = [], put = (u, look, text) => { c[u] = look; if (text) word[u] = text; };
      let soft = null;      // the node whose subtree has a soft colour
      if (f.paper) range(N, (u) => put(u, LEVEL[depth[u]]));
      if (f.word === "root") put(0, "is-cur is-f", t("root", "juuri"));
      if (f.word === "children") { put(0, "is-c0", t("parent", "vanhempi")); kids[0].forEach((u) => { put(u, "is-c1 is-f", t("child", "lapsi")); edges.push([0, u, "is-c1", 0]); }); }
      if (f.word === "leaves") kids.forEach((k, u) => { if (!k.length) put(u, "is-c2 is-f", t("leaf", "lehti")); });
      if (f.word === "subtree") { soft = 1; below(1).forEach((u) => put(u, u === 1 ? "is-cur is-f" : "is-cur")); }
      if (f.word === "depth") range(N, (u) => { put(u, `${LEVEL[depth[u]]} is-f`); if (u) edges.push([parent[u], u, LEVEL[depth[u]], 0.55 * depth[u]]); });
      if (f.word === "height") { put(2, "is-c3 is-f"); [1, 2].forEach((u) => edges.push([parent[u], u, "is-c3", 0])); }
      if (v != null) {
        soft = v;
        below(v).forEach((u) => put(u, "is-cur"));
        kids[v].forEach((u) => { put(u, "is-c1", t("child", "lapsi")); edges.push([v, u, "is-c1", 0]); });
        put(v, "is-cur is-f");
        if (v) { put(parent[v], "is-c0", t("parent", "vanhempi")); edges.push([parent[v], v, "is-c0", 0]); }
      }
      pool.set(soft == null ? [] : below(soft).map((u) => [...at[u === soft ? u : parent[u]], ...at[u], 0, Math.max(0, depth[u] - depth[soft] - 1), depth[u] - depth[soft]]));
      if (soft != null) { board.clock(0); board.clock(height, instant ? 0 : 0.5 * height); }

      Y.forEach((y, d) => {      // a thin line for each level, with its depth
        const on = f.word === "depth", wait = on && !instant ? 0.55 * d : 0;
        L.push({ k: `l${d}`, t: "line", x: A, y, x2: B, y2: y, c: "is-c7 is-dash", o: on ? 0.8 : 0.4, g: 0, delay: wait }, { k: `ln${d}`, t: "text", x: A - 9, y, s: t(`depth ${d}`, `syvyys ${d}`), a: "end", f: phone ? 11.5 : 13.5, c: on ? `is-strong ${LEVEL[d]}` : f.paper ? LEVEL[d] : "", o: f.word && !on ? 0.6 : 1, delay: wait });
      });
      const tall = f.word === "height", seen = !phone || f.paper || tall, bar = (k, x, y, x2, y2) => ({ k, t: "line", x, y, x2, y2, c: tall ? "is-c3 is-bold" : "is-c7", o: tall ? 1 : seen ? 0.6 : 0, g: tall ? 0.2 : 0 });      // on a phone, there is no room for it beside the words
      L.push(bar("h0", B + 6, Y[0], B + 14, Y[0]), bar("h1", B + 14, Y[0], B + 14, Y[height]), bar("h2", B + 14, Y[height], B + 6, Y[height]));
      L.push({ k: "hn", t: "text", x: phone ? 424 : B + 24, y: phone ? Y[2] + 22 : Y[1], s: t(`height ${height}`, `korkeus ${height}`), a: phone ? "end" : "start", f: phone ? 11.5 : 13.5, c: tall ? "is-strong is-c3" : "", o: !seen ? 0 : f.word && !tall ? 0.6 : 1 });

      const lit = f.word || v != null;
      L.push(...G.edges(() => ({ c: "is-c7", o: lit && f.word !== "root" ? 0.55 : 0.9 })));
      edges.forEach(([a, b, look, wait]) => { const { mid, ...l } = G.line(a, b); L.push({ k: `w${b}`, t: "line", ...l, c: `${look} is-bold is-flow`, g: 0.2, start: [l.x, l.y], time: 0.45, ease: "io", delay: instant ? 0 : wait - (wait ? 0.4 : 0) }); });
      L.push(...G.nodes((u) => ({ c: `is-pick ${c[u] || ""}`, g: c[u] && /is-f/.test(c[u]) ? 0.25 : 0, z: c[u] ? 0.8 : 0.4, delay: f.word === "depth" && !instant ? 0.55 * depth[u] : 0, say: `${t("node", "solmu")} ${name[u]}` })));
      for (const [u, s] of Object.entries(word)) { const [x, y, a] = beside(+u, soft != null && +u !== parent[soft]); L.push({ k: `t${u}-${s}`, t: "text", x, y, s, a, f: phone ? 12.5 : 14.5, c: `is-strong ${c[u].replace(" is-f", "")}` }); }

      if (f.word === "root" && !instant) {      // the tree grows out of its root
        board.draw(L.filter((q) => /^(l|h|n0|t0)/.test(q.k)), true);
        L.forEach((q) => { const u = +q.k.slice(1), child = q.k[0] === "n" ? u : q.k[0] === "e" ? u + 1 : 0; if (child) Object.assign(q, { start: at[parent[child]], delay: 0.45 * depth[child] - 0.1 }); });
      }
      board.draw(L, instant);
      words.set(f.word || "");
      ui.setCaption(f.cap || about(v) + (f.own ? "" : t(" You can point at any other node.", " Voit osoittaa myös muita solmuja.")));
      show(v == null ? [[t("nodes", "solmuja"), N], [t("leaves", "lehtiä"), kids.filter((k) => !k.length).length], [t("height", "korkeus"), height]]
        : [...(phone ? [] : [[t("node", "solmu"), name[v]], [t("parent", "vanhempi"), v ? name[parent[v]] : "–"], [t("children", "lapset"), kids[v].map((u) => name[u]).join(", ") || "–"]]), [t("depth", "syvyys"), depth[v]], [t("nodes in the subtree", "solmuja alipuussa"), below(v).length]]);
    }
    function about(v) {
      const a = name[v], k = kids[v], p = v ? name[parent[v]] : null;
      if (!v) return t(`Node ${a} is the **root**, so it has no parent. Its children are the nodes ${nodes(k)}, and its subtree is the whole tree.`, `Solmu ${a} on puun **juuri**, joten sillä ei ole vanhempaa. Sen lapset ovat ${nodes(k)}, ja sen alipuu on koko puu.`);
      if (!k.length) return t(`Node ${a} is a **leaf**. Its parent is node ${p}, and its subtree consists of nothing but the node itself.`, `Solmu ${a} on **lehti**. Sen vanhempi on solmu ${p}, ja sen alipuussa on vain solmu itse.`);
      return t(`The parent of node ${a} is node ${p}, and its ${k.length > 1 ? "children are the nodes" : "only child is node"} ${nodes(k)}. The **subtree** of node ${a} has the nodes ${nodes(below(v))}.`, `Solmun ${a} vanhempi on ${p}, ja sen ${k.length > 1 ? "lapset ovat" : "ainoa lapsi on"} ${nodes(k)}. Solmun ${a} **alipuussa** ovat solmut ${nodes(below(v))}.`);
    }

    const words = tools(ui).toggle("", [["root", t("root", "juuri")], ["children", t("children", "lapset")], ["leaves", t("leaves", "lehdet")], ["subtree", t("subtree", "alipuu")], ["depth", t("depth", "syvyys")], ["height", t("height", "korkeus")]], "", (key) => { player.touched = true; player.pause(); player.go(STEPS.findIndex((q) => q.word === key)); });
    const player = film(fig, STEPS, 1000, draw);
    const point = (key) => { player.touched = true; player.pause(); draw({ v: +key.slice(1), own: true }, false); };
    pointed(board, player, point);
    board.pick(point);
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------- call-stack
     The function `traverse` runs, and each call that hasn't ended is a card on the call stack. A card flies there from its
     node, and in the row of its children, it shows where its loop is. The cards are the way from the root to the present
     node, whose edges have light in the tree. */
  V.register("call-stack", (fig) => {
    const ui = V.frame(fig, { title: t("The calls on the stack", "Mitkä kutsut ovat vielä kesken?"), split: true });
    const phone = fig.clientWidth < 560, seven = range(7, (i) => i + 1);
    const TREES = { ours: EXAMPLE, chain: { parent: [-1, 0, 1, 2, 3, 4, 5], name: seven }, flat: { parent: [-1, 0, 0, 0, 0, 0, 0], name: seven } };
    const R = phone ? 19 : 24, BOX = phone ? [30, 30, 370, 128] : [38, 46, 318, 240], [CX, CW, OX] = phone ? [134, 248, 284] : [552, 268, 742];
    const board = new Board(ui, phone ? 430 : 860, phone ? 366 : 376, { min: phone ? 340 : 640 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
void traverse(const Node& node) {
    std::println("enter {}", node.value);  §enter
    for (const Node& child : node.children) {
        traverse(child);
    }
    std::println("leave {}", node.value);  §leave
}`, python: `
def traverse(node):
    print("enter", node.value)  §enter
    for child in node.children:
        traverse(child)
    print("leave", node.value)  §leave`,
    });
    let kind = "ours", T = null, G = null, floor = 0, pitch = 0;

    // Runs `traverse`. Each step is the beginning or the end of a call. A card is [node, finished children, child of now].
    function run() {
      const { name } = T, { kids } = T, F = [], open = [], out = [], calls = seven.length;
      let begun = 0, most = 0;
      const step = (more) => F.push({ open: open.map((q) => [...q]), out: out.slice(), begun, most, ...more });
      (function traverse(v) {
        open.push([v, 0, -1]);
        begun++;
        most = Math.max(most, open.length);
        out.push(["enter", name[v]]);
        step({ enter: v });
        const card = open[open.length - 1];
        kids[v].forEach((u, i) => { card[2] = i; traverse(u); });
        open.pop();
        out.push(["leave", name[v]]);
        if (open.length) { const below = open[open.length - 1]; below[1] = below[2] + 1; below[2] = -1; }
        step({ leave: v });
      })(0);
      const say = CAPS[kind], n = F.length;
      F.forEach((f, i) => { const own = say.first[i]; f.cap = i === n - 1 ? say.last : own || (f.enter != null && f.begun === calls && say.low) || say.many(f); f.hold = i === n - 1 ? 4.5 : own ? 3.4 : f.enter != null && f.begun === calls && say.low ? 3.2 : 0.85; });
      if (kind === "ours") F.unshift({ ...F.find((f) => f.enter === 3), paper: true, hold: 4.6, cap: t("The function has reached node 7. Since the calls for the nodes 1 and 4 haven't ended yet, there are **three calls** on the stack.", "Funktio on solmussa 7. Solmujen 1 ja 4 kutsut eivät ole vielä päättyneet, joten pinossa on **kolme kutsua**.") });
      return F;
    }
    const CAPS = {
      ours: {
        first: [
          t("The first call is for the root. After printing `enter 1`, it goes through the children 4, 5 and 2.", "Ensimmäinen kutsu koskee juurta. Se tulostaa `enter 1`, ja sen silmukka käy läpi lapset 4, 5 ja 2."),
          t("For the child 4, the function calls itself. This new call goes on **top** of the stack, while the first one waits in the middle of its loop.", "Lapsen 4 kohdalla funktio kutsuu itseään. Uusi kutsu tulee pinon **päällimmäiseksi**, ja ensimmäinen kutsu jää odottamaan silmukkansa keskelle."),
          t("Node 4 has the child 3, which leads to one more call. The cards on the stack show the way from the root to node 3.", "Solmulla 4 on lapsi 3, joten tulee vielä yksi kutsu. Pinon kortit muodostavat reitin juuresta solmuun 3."),
          t("Since node 3 has no children, its call prints `leave 3` and **ends**. The call for node 4 goes on from where it was.", "Solmulla 3 ei ole lapsia. Sen kutsu tulostaa `leave 3` ja **päättyy**, ja solmun 4 kutsu jatkuu siitä, mihin se jäi."),
        ],
        many: () => t("Every new call goes on top of the stack. When it ends, the call below it goes on with its next child.", "Jokainen uusi kutsu tulee pinon päällimmäiseksi. Kun se päättyy, sen alla oleva kutsu jatkaa seuraavasta lapsesta."),
        last: t("The first call was the last one to end, leaving the stack empty. There were never more than **three calls** on it.", "Ensimmäinen kutsu päättyi viimeisenä, ja pino on tyhjä. Siinä oli enintään **kolme kutsua** yhtä aikaa."),
      },
      chain: {
        first: [t("In this tree, each node has only one child. Every call therefore has to make another one before it can end.", "Tässä puussa jokaisella solmulla on vain yksi lapsi. Siksi jokaisen kutsun täytyy tehdä uusi kutsu, ennen kuin se voi päättyä.")],
        low: t("At the lowest node, there are **seven calls** on the stack, one for every node of the tree.", "Alimmassa solmussa pinossa on **seitsemän kutsua**, yksi jokaista puun solmua kohden."),
        many: (f) => (f.leave == null ? t("With every node, the stack gets higher.", "Pino kasvaa jokaisen solmun kohdalla.") : t("Only now can the calls end, one after the other. The last one ends first.", "Vasta nyt kutsut voivat päättyä yksi kerrallaan, viimeinen ensimmäisenä.")),
        last: t("Here the stack had room for seven calls. A chain of a million nodes would need a million of them.", "Tässä pinoon mahtui seitsemän kutsua. Jos ketjussa olisi miljoona solmua, kutsuja olisi miljoona."),
      },
      flat: {
        first: [t("In this tree, all other nodes are children of the root.", "Tässä puussa kaikki muut solmut ovat juuren lapsia.")],
        many: () => t("The call for one child ends before the call for the next one begins.", "Yhden lapsen kutsu päättyy, ennen kuin seuraavan lapsen kutsu alkaa."),
        last: t("There were seven calls here as well, but never more than **two** of them on the stack at once.", "Tässäkin kutsuja oli seitsemän, mutta pinossa niitä oli enintään **kaksi** yhtä aikaa."),
      },
    };

    function choose(key) {
      kind = key;
      T = { ...TREES[key], ...family(TREES[key].parent) };
      G = graph({ at: places(T.parent, BOX), edges: edgesOf(T.parent), r: R, f: phone ? 16 : 20, name: (v) => String(T.name[v]) });
      const tall = key === "chain";
      floor = phone ? (tall ? 430 : 336) : 334;
      pitch = tall ? (phone ? 33 : 43) : phone ? 41 : 55;
      if (phone) board.size(430, floor + 30);
    }

    function draw(f, instant) {
      const L = [], { open, out, enter, leave } = f, { kids, name } = T, top = open.length ? open[open.length - 1][0] : -1, on = new Set(open.map((q) => q[0])), begun = new Set(), ended = new Set();
      out.forEach(([what, x]) => (what === "enter" ? begun : ended).add(name.indexOf(x)));
      // The tree, with light on the way from the root to the present node.
      L.push(...G.edges(() => ({ c: "is-c7", o: 0.7 })));
      L.push(...G.way("w", open.map((q) => q[0]), () => ({ c: "is-cur is-bold is-flow", g: 0.2 })));
      L.push(...G.nodes((v) => ({ c: `is-pick ${v === top ? "is-cur is-f" : on.has(v) ? "is-cur" : ended.has(v) ? "is-done" : ""}`, g: v === top ? 0.3 : 0, z: v === top ? 1 : on.has(v) ? 0.7 : 0.4, say: `${t("node", "solmu")} ${name[v]}` })));

      // The stack. A card that has ended lifts off and fades.
      const low = floor - 4, cards = open.map((q, i) => [...q, i]);
      L.push({ k: "floor", t: "line", x: CX - CW / 2 - 8, y: floor, x2: CX + CW / 2 + 8, y2: floor, c: "is-axis" }, { k: "fn", t: "text", x: CX, y: floor + 19, s: t("call stack", "kutsupino"), f: 13.5 });
      if (leave != null) cards.push([leave, kids[leave].length, -1, open.length, true]);
      for (const [v, done, now, i, gone] of cards) {
        const y = low - pitch * (i + 0.5) + 2 - (gone ? 34 : 0), lit = v === top && !gone, n = kids[v].length, from = v === enter ? { start: [...G.at[v], 2 * R, 2 * R] } : {}, small = v === enter ? { start: G.at[v] } : {}, o = gone ? 0 : 1;
        const ch = Math.min(33, pitch - 16), cw = n ? Math.min(ch, (CW - (phone ? 116 : 128)) / n - 4) : 0, right = CX + CW / 2 - 9;
        L.push({ k: `c${v}`, t: "cell", x: CX, y, w: CW, h: pitch - 5, r: 11, c: lit ? "is-cur is-f" : "is-cur", g: lit ? 0.22 : 0.02, z: lit ? 1.1 : 0.5, o, ...from });
        L.push({ k: `ct${v}`, t: "text", x: CX - CW / 2 + 13, y, s: `traverse(${name[v]})`, a: "start", f: phone ? 13 : pitch > 50 && n < 5 ? 16 : 14.5, c: `is-code${lit ? " is-on-fill" : ""}`, o, ...small });
        kids[v].forEach((u, j) => L.push({ k: `cc${v}-${u}`, t: "cell", x: right - (cw + 4) * (n - 1 - j) - cw / 2, y, w: cw, h: ch, r: 7, s: String(name[u]), f: phone ? 12.5 : cw > 28 ? 16 : 14, c: j < done ? "is-done" : j === now ? "is-cur is-f" : "", g: 0, z: 1.4, o, ...small }));
      }

      // The lines that the program has printed.
      const cols = phone ? 2 : 1, each = 14 / cols, gap = phone ? 18.5 : 21.4, y0 = floor - gap * each + (phone ? 6 : 4);
      L.push({ k: "paper", t: "area", x: OX - 14, y: y0 - gap / 2 - 5, w: phone ? 150 : 108, h: floor - y0 + gap / 2 + 5, r: 10 }, { k: "on", t: "text", x: OX - 14 + (phone ? 75 : 54), y: floor + 19, s: t("output", "tulostus"), f: 13.5 });
      out.forEach(([what, x], i) => L.push({ k: `o${i}`, t: "text", x: OX + 70 * Math.floor(i / each), y: y0 + gap * (i % each), s: `${what} ${x}`, a: "start", f: phone ? 12.5 : 14, c: `is-code${i === out.length - 1 ? " is-cur" : ""}`, o: i === out.length - 1 ? 1 : 0.8, start: [CX, low - pitch * (open.length + (leave != null ? 0.5 : -0.5))] }));
      board.draw(L, instant);
      program.set(enter != null ? "enter" : "leave");
      ui.setCaption(f.cap);
      show([[t("calls so far", "kutsuja tähän asti"), f.begun], [t("on the stack", "pinossa nyt"), open.length, "is-cur"], [t("highest stack so far", "korkein pino tähän asti"), f.most]]);
    }

    choose("ours");
    let player = null;
    player = film(fig, run(), 1000, draw);
    tools(ui).toggle(t("Tree", "Puu"), [["ours", t("our tree", "esimerkki")], ["chain", t("a chain", "ketju")], ["flat", t("a flat tree", "matala puu")]], kind, (key) => { choose(key); replay(player, run()); });
    board.pick((key) => { const v = +key.slice(1); player.touched = true; player.pause(); player.go(player.frames.findIndex((f, i) => f.enter === v && !f.paper)); });
    player.playWhenVisible();
  });

  /* --------------------------------------------------------------------- tree-recursion
     Each call gives its result to its parent. The turquoise number at a node is its variable `result`. When a call ends, the
     number goes up along the edge as a ball, and the parent adds it, or keeps the largest one. The reader can change the
     tree, and then only the results on the way to the root change. */
  V.register("tree-recursion", (fig) => {
    const NAMES = { count: "count_nodes", height: t("height", "count_height") };
    let what = "count", clicks = "add", T = null, G = null, r = 0, player = null;
    const ui = V.frame(fig, { title: t("The results on their way up", "Mitä jokainen kutsu palauttaa?"), split: true, tabs: Object.entries(NAMES), tab: what, onTab: (key) => { what = key; program.show(key); replay(player, run()); } });
    const phone = fig.clientWidth < 560, BOX = phone ? [44, 40, 342, 206] : [112, 48, 536, 268], [R, DEEP, MOST] = phone ? [20, 3, 6] : [27, 4, 8];
    const board = new Board(ui, phone ? 430 : 760, phone ? 284 : 362, { min: phone ? 340 : 600 });
    const loop = { cpp: "    for (const Node& child : node.children) {", python: "    for child in node.children:" };
    const program = new Program(ui, {
      cpp: { count: `
int count_nodes(const Node& node) {
    int result = 1;  §begin
${loop.cpp}
        result += count_nodes(child);  §add
    }
    return result;  §end
}`, height: `
int height(const Node& node) {
    int result = 0;  §begin
${loop.cpp}
        result = std::max(result, height(child) + 1);  §add
    }
    return result;  §end
}` },
      python: { count: `
def count_nodes(node):
    result = 1  §begin
${loop.python}
        result += count_nodes(child)  §add
    return result  §end`, height: `
def ${NAMES.height}(node):
    result = 0  §begin
${loop.python}
        result = max(result, ${NAMES.height}(child) + 1)  §add
    return result  §end` },
    });

    function plant(parent, name) {
      const f = family(parent), at = places(parent, BOX), rows = {};
      at.forEach(([x], v) => (rows[f.depth[v]] ||= []).push(x));
      const near = Math.min(...Object.values(rows).flatMap((xs) => xs.sort((a, b) => a - b).slice(1).map((x, i) => x - xs[i])), 999);
      r = Math.max(phone ? 14.5 : 17, Math.min(R, 0.25 * near, (0.24 * BOX[3]) / Math.max(1, f.height)));
      // The balls that a node has got stand around it, and so far away that two of them never touch each other.
      const ball = Math.max(phone ? 11 : 10, 12.5 * r / 27), turn = (v, u) => Math.atan2(at[u][0] - at[v][0], at[u][1] - at[v][1]);
      const far = f.kids.map((k, v) => Math.max(r + 3 + ball, ...k.slice(1).map((u, i) => Math.min(r + 16 + ball, (ball + 1.5) / Math.sin(Math.abs(turn(v, u) - turn(v, k[i])) / 2)))));
      T = { parent, name, ball, far, ...f };
      G = graph({ at, edges: edgesOf(parent), r, f: Math.round(0.8 * r), name: (v) => String(name[v]) });
    }

    // Runs the function. Each step is the beginning of a call, or a result that arrives at the parent.
    function run() {
      const { kids, name } = T, F = [], open = [], ended = [], res = [], add = what === "count", told = new Set();
      const once = (key, text) => { if (told.has(key)) return null; told.add(key); return text; };
      const step = (cap, more) => F.push({ open: open.slice(), ended: ended.slice(), res: res.slice(), cap: cap || SAY.many[what], hold: cap ? 3.2 : more.from == null ? 0.8 : 1.3, ...more });
      (function call(v) {
        open.push(v);
        res[v] = add ? 1 : 0;
        step(!v ? once("root", SAY.root[what]) : !kids[v].length ? once("leaf", SAY.leaf[what](name[v])) : once("call", SAY.call(name[v])), { v });
        for (const u of kids[v]) {
          call(u);
          const had = res[v], came = add ? res[u] : res[u] + 1;
          res[v] = add ? had + came : Math.max(had, came);
          step(res[v] > had ? once("up", SAY.up[what](name[v], res[u])) : once("same", SAY.same(name[v], came, had)), { v, from: u, had });
        }
        open.pop();
        ended.push(v);
      })(0);
      step(SAY.end[what](res), { hold: 5, end: true });
      return F;
    }
    // The numbers that the root gets from its children, as a sum or as a list.
    const got = (res) => T.kids[0].map((u) => res[u] + (what === "count" ? 0 : 1));
    const SAY = {
      root: {
        count: t("The call for the root starts with the result **1**, since the root itself is one node.", "Juuren kutsun alussa `result` on **1**, koska juuri itse on yksi solmu."),
        height: t("The result starts with **0**, which is already the height of a tree with only one node.", "Aluksi `result` on **0**. Jos puussa on vain yksi solmu, tämä on jo sen korkeus."),
      },
      call: (a) => t(`Next, the function needs the result of its first child, so it calls itself for node ${a}.`, `Sitten funktio tarvitsee ensimmäisen lapsen tuloksen, joten se kutsuu itseään solmulle ${a}.`),
      leaf: {
        count: (a) => t(`Node ${a} has no children. The loop has nothing to do, and the result stays **1**.`, `Solmulla ${a} ei ole lapsia. Silmukka ei tee mitään, ja tulos on **1**.`),
        height: (a) => t(`Node ${a} has no children. The loop has nothing to do, and the result stays **0**.`, `Solmulla ${a} ei ole lapsia. Silmukka ei tee mitään, ja tulos on **0**.`),
      },
      up: {
        count: (a, x) => t(`The call returns ${x}. This number goes up to node ${a}, where it's **added** to the result.`, `Kutsu palauttaa luvun ${x}. Se siirtyy ylös solmuun ${a} ja **lisätään** siellä tulokseen.`),
        height: (a, x) => t(`The call returns ${x}. Since node ${a} is one step further up, the ${x} becomes a **${x + 1}** on its way.`, `Kutsu palauttaa luvun ${x}. Solmu ${a} on yhden askeleen ylempänä, joten matkalla luvusta ${x} tulee **${x + 1}**.`),
      },
      same: (a, x, had) => (x === had ? t(`Node ${a} keeps only the **largest** number. Another ${x} doesn't change anything.`, `Solmu ${a} pitää **suurimman** luvun. Toinen ${x} ei muuta mitään.`) : t(`Node ${a} keeps only the **largest** number. It already has ${had}, so the ${x} doesn't change anything.`, `Solmu ${a} pitää **suurimman** luvun. Sillä on jo ${had}, joten ${x} ei muuta mitään.`)),
      many: {
        count: t("Every result goes up to the parent and is added there.", "Jokainen tulos siirtyy ylös vanhemmalle ja lisätään siellä."),
        height: t("Every result gets larger by 1 on its way up. The parent keeps only the largest one.", "Jokainen tulos kasvaa yhdellä matkalla ylös, ja vanhempi pitää niistä suurimman."),
      },
      end: {
        count: (res) => { const xs = got(res); return xs.length ? t(`The root gets ${and(xs)} from its ${xs.length > 1 ? "children" : "child"}. Together with the root itself, this makes 1 + ${xs.join(" + ")} = **${res[0]}** nodes.`, `Juuri saa ${xs.length > 1 ? "lapsiltaan luvut" : "lapseltaan luvun"} ${and(xs)}, joten puussa on 1 + ${xs.join(" + ")} = **${res[0]}** solmua.`) : t("The tree has only **one** node.", "Puussa on vain **yksi** solmu."); },
        height: (res) => { const xs = got(res); return xs.length > 1 ? t(`The root gets ${and(xs)} from its children. The largest of these numbers, **${res[0]}**, is the height of the tree.`, `Juuri saa lapsiltaan luvut ${and(xs)}. Suurin niistä on puun korkeus **${res[0]}**.`) : t(`The height of the tree is **${res[0]}**.`, `Puun korkeus on **${res[0]}**.`); },
      },
    };

    // Is there room for a word from x0 to x1 at the height y? Other nodes with their numbers and the edges can be in the way.
    const free = (here, x0, x1, y, far) => x0 > 2 && x1 < board.w - 2 && G.at.every(([a, b], u) => {
      if (u === here) return true;
      if (Math.abs(b - y) < r + 8 && a + far > x0 && a - far < x1) return false;
      const [c, d] = G.at[T.parent[u]] || [a, b], q = c + ((a - c) * (y - d)) / (b - d);
      return !(y > d && y < b && q > x0 - 4 && q < x1 + 4);
    });
    function draw(f, instant) {
      const L = [], { open, ended, res, v, from, had, end, way, old, fresh } = f, { kids, name, parent } = T, add = what === "count", now = end ? -1 : v, z = r / 27, at = G.at, on = new Set(open);
      const wait = (s) => (instant ? 0 : s), side = (u) => (u && at[u][0] < at[parent[u]][0] - 2 ? -1 : 1), wide = (u) => Math.max(35 * z, res[u] > 9 ? 26 : 20), spot = (u) => [at[u][0] + side(u) * (r - 8 * z + wide(u) / 2), at[u][1] - r + 1];      // the number is on the side where no edge comes from above
      L.push(...G.edges((e, a, b) => ({ k: `e${name[b]}`, c: "is-c7", o: 0.7, ...(b === fresh ? { start: at[a] } : {}) })));
      L.push(...G.way("w", open, () => ({ c: "is-cur is-bold is-flow", g: 0.2 })));
      if (way) L.push(...way.slice(1).map((u, i) => { const { mid, ...l } = G.line(way[i], u); return { k: `up${name[way[i]]}`, t: "line", ...l, c: "is-c1 is-wide is-flow", g: 0.3, start: [l.x, l.y], time: 0.3, delay: wait(0.35 + 0.3 * i) }; }));
      L.push(...G.nodes((u) => ({ k: `n${name[u]}`, c: `is-pick ${u === now ? "is-cur is-f" : on.has(u) ? "is-cur" : ended.includes(u) ? "is-done" : ""}`, g: u === now ? 0.3 : 0, z: u === now ? 1 : 0.5, ...(u === fresh ? { start: at[parent[u]] } : {}), say: `${t("node", "solmu")} ${name[u]}${res[u] == null ? "" : `, ${t("result", "tulos")} ${res[u]}`}` })));

      // The results that a node has got. In `height`, only the largest one is bright.
      parent.forEach((p, u) => {
        if (p < 0 || !ended.includes(u)) return;
        const [x, y] = at[p], far = T.far[p] / Math.hypot(at[u][0] - x, at[u][1] - y), came = add ? res[u] : res[u] + 1, best = add || u === kids[p].find((q) => ended.includes(q) && res[q] + 1 === res[p]), run = u === from;
        L.push({ k: `b${name[u]}`, t: "dot", x: x + (at[u][0] - x) * far, y: y + (at[u][1] - y) * far, r: T.ball, s: String(came), f: Math.max(12.5, 14.5 * z), c: best ? `is-c1${run || end ? " is-f" : ""}` : "is-c7", g: run ? 0.3 : 0.04, z: run ? 1.6 : 0.8, ...(run ? { start: at[u], time: 0.6, ease: "io", ...(add ? {} : { from: res[u] }) } : {}) });
      });
      res.forEach((q, u) => {
        const [x, y] = spot(u), rise = u === v && from != null && q !== had ? { from: had, time: 0.3, delay: wait(0.55) } : way && old.get(name[u]) != null && old.get(name[u]) !== q ? { from: old.get(name[u]), time: 0.3, delay: wait(0.35 + 0.3 * Math.max(0, way.indexOf(u) - (fresh == null ? 0 : 1))) } : {};
        L.push({ k: `r${name[u]}`, t: "cell", x, y, w: wide(u), h: 29 * z, r: 9 * z, s: String(q), f: Math.max(12.5, 18 * z), c: "is-c1 is-f", g: u === now ? 0.2 : 0.05, z: 1.4, start: at[u], ...rise });
      });
      // The name of the variable, or the line of the code that changes it, with its numbers. A phone has less room.
      const here = end ? 0 : now, [x, y] = spot(here), s = side(here), gap = wide(here) / 2 + 6, f0 = phone ? 12.5 : 14;
      const line = end || from == null ? "result" : phone ? (add ? `+${res[from]}` : "max") : add ? `result += ${res[from]}` : `max(${had}, ${res[from]} + 1)`, tip = x + s * (gap + 0.61 * f0 * line.length);
      if (free(here, Math.min(tip, x + s * gap), Math.max(tip, x + s * gap), y, r + 27 * z)) L.push({ k: `rn-${from == null ? "" : name[from]}`, t: "text", x: x + s * gap, y, s: line, a: s > 0 ? "start" : "end", f: f0, c: "is-code is-c1", ...(from == null ? {} : { delay: wait(0.45) }) });
      board.draw(L, instant);
      program.set(...(end ? ["end"] : from == null ? ["begin"] : ["end", "add"]));
      ui.setCaption(f.cap);
    }

    /* ---- the reader changes the tree */
    const results = () => player.frames[player.frames.length - 1].res;
    const way = (v) => { const out = []; for (let u = v; u >= 0; u = T.parent[u]) out.push(u); return out; };
    const note = (cap) => { player.touched = true; player.pause(); ui.setCaption(cap); };
    function change(parent, name, from, tell) {
      const old = new Map(T.name.map((x, u) => [x, results()[u]])), was = results()[0];
      plant(parent, name);
      const F = run(), last = F[F.length - 1], plain = { ...last };
      Object.assign(last, { old, way: way(from), fresh: from === parent.length - 1 && !old.has(name[from]) ? from : undefined, cap: tell(was, last.res[0]) });
      if (what === "height") last.way = last.way.filter((u, i, all) => i === 0 || all.slice(0, i + 1).every((q) => old.get(name[q]) !== last.res[q]));      // as far as something has changed
      swap(player, F);
      F[F.length - 1] = plain;      // the next time, the last step says what the root gets
    }
    function grow(v) {
      const parent = [...T.parent, v], f = family(parent);
      if (f.height > DEEP || f.kids.filter((k) => !k.length).length > MOST) { note(t("There's no room for another child here.", "Tähän ei mahdu enää uutta lasta.")); return; }
      let x = 1;
      while (T.name.includes(x)) x++;
      const p = T.name[v];
      change(parent, [...T.name, x], parent.length - 1, (was, now) => (what === "count"
        ? t(`Node ${x} is a new child of node ${p}. Only the results on the way to the root have changed: each of them is now **larger by 1**.`, `Solmu ${x} on solmun ${p} uusi lapsi. Vain tulokset matkalla juureen ovat muuttuneet, ja jokainen niistä on **yhdellä suurempi**.`)
        : now > was ? t(`Node ${x} is a new child of node ${p}. Since it's deeper than all the others, the height goes from ${was} to **${now}**.`, `Solmu ${x} on solmun ${p} uusi lapsi. Se on syvemmällä kuin muut solmut, joten korkeus kasvaa luvusta ${was} lukuun **${now}**.`)
        : t(`Node ${x} is a new child of node ${p}. There are other nodes that are at least as deep, so the height is still **${now}**.`, `Solmu ${x} on solmun ${p} uusi lapsi. Se ei ole syvemmällä kuin kaikki muut solmut, joten korkeus on yhä **${now}**.`)));
    }
    function cut(v) {
      if (!v) { note(t("The root has to stay, since all other nodes are below it.", "Juuri ei voi poistua, koska kaikki muut solmut ovat sen alapuolella.")); return; }
      const gone = new Set(T.below(v)), keep = range(T.parent.length).filter((u) => !gone.has(u)), at = new Map(keep.map((u, i) => [u, i])), x = T.name[v], many = gone.size;
      change(keep.map((u) => (u ? at.get(T.parent[u]) : -1)), keep.map((u) => T.name[u]), at.get(T.parent[v]), (was, now) => {
        const head = many > 1 ? t(`Node ${x} is gone, together with its whole subtree.`, `Solmu ${x} ja koko sen alipuu ovat poissa.`) : t(`Node ${x} is gone.`, `Solmu ${x} on poissa.`);
        if (what === "count") return `${head} ${t(`The results on the way to the root are smaller by ${many}, which leaves the tree with **${now}** ${now > 1 ? "nodes" : "node"}.`, `Tulokset matkalla juureen ovat pienentyneet luvulla ${many}, ja puussa on **${now}** ${now > 1 ? "solmua" : "solmu"}.`)}`;
        return `${head} ${now < was ? t(`The height goes from ${was} to **${now}**.`, `Korkeus muuttuu luvusta ${was} lukuun **${now}**.`) : t(`The height is still **${now}**.`, `Korkeus on yhä **${now}**.`)}`;
      });
    }

    const first = () => { const F = run(); return [{ ...F[F.length - 1], paper: true }, ...F]; };      // the film begins with the finished tree
    plant(EXAMPLE.parent, EXAMPLE.name);
    player = film(fig, first(), 1000, draw);
    const X = tools(ui);
    const kind = X.toggle(t("A click", "Klikkaus"), [["add", t("adds a child", "lisää lapsen")], ["cut", t("removes a node", "poistaa solmun")]], clicks, (key) => { clicks = key; });
    X.button(t("The first tree", "Ensimmäinen puu"), () => { kind.set(clicks = "add"); plant(EXAMPLE.parent, EXAMPLE.name); swap(player, run()); });
    board.pick((key) => { const v = T.name.indexOf(+key.slice(1)); if (clicks === "add") grow(v); else cut(v); });
    player.playWhenVisible();
  });

  /* -------------------------------------------------------------------------- flat-tree
     A tree in a list. Each node stands above its place in the lists, so its parent is always further to the left, and a loop
     from the end to the beginning comes to the children first. In the other direction, a node gives its size away too
     early. In the second view, the tree is a chain, and the recursive function needs an open call for each node. */
  V.register("flat-tree", (fig) => {
    const TITLE = { loop: t("The sizes of all subtrees in one loop", "Miten yksi silmukka laskee kaikki alipuut?"), deep: t("A very deep tree", "Mitä käy, kun puu on hyvin syvä?") };
    let view = "loop", dir = "end", parent = EXAMPLE.parent.slice(), size = 1, player = null;
    const ui = V.frame(fig, { title: TITLE.loop, split: true, tabs: [["loop", t("The loop", "Silmukka")], ["deep", t("A deep tree", "Syvä puu")]], tab: view, onTab: (key) => { view = key; show(); replay(player, key === "loop" ? run() : deep(10 ** size)); } });
    const phone = fig.clientWidth < 560, N = parent.length, board = new Board(ui, phone ? 430 : 760, 398, { min: phone ? 340 : 600 });
    const code = (cpp, python) => ({ cpp: `
std::vector<int> subtree_sizes(const std::vector<int>& parent) {
    int n = parent.size();
    std::vector<int> size(n, 1);  §size
    for (${cpp}) {  §loop
        size[parent[i]] += size[i];  §add
    }
    return size;  §end
}`, python: `
def subtree_sizes(parent):
    n = len(parent)
    size = [1] * n  §size
    for i in ${python}:  §loop
        size[parent[i]] += size[i]  §add
    return size  §end` });
    const back = code("int i = n - 1; i > 0; i--", "range(n - 1, 0, -1)"), forth = code("int i = 1; i < n; i++", "range(1, n)");
    const program = new Program(ui, { cpp: { end: back.cpp, begin: forth.cpp }, python: { end: back.python, begin: forth.python } });

    /* ---- the loop. One step adds the size of node i to its parent. `late` is a parent that has given its size away. */
    function run(whole = true) {
      const F = [], S = Array(N).fill(1), { kids, below } = family(parent), passed = [], told = new Set(), from = dir === "end";
      const once = (key, cap) => { if (told.has(key)) return null; told.add(key); return cap; };
      const step = (cap, more) => F.push({ size: S.slice(), passed: passed.slice(), cap: cap || (from ? t("In every step, the size of one node is added to the size of its parent.", "Jokaisella kierroksella yhden solmun koko lisätään sen vanhemmalle.") : t("Here every size gets only as far as the parent.", "Jokainen koko pääsee vain vanhemmalle asti.")), hold: cap ? 3.4 : 1.2, code: ["loop", "add"], ...more });
      if (whole) {
        step(t("The nodes are numbered from 0 to 6 in the order of `traverse`. The list `parent` tells us which node is above each of them.", "Solmuilla on numerot 0–6 läpikäynnin järjestyksessä, ja lista `parent` kertoo, mikä solmu on kunkin solmun yläpuolella."), { usual: true, code: [], hold: 4 });
        step(t("Now every node stands above its place in the lists. Notice that the parent of a node is always further to the **left**.", "Nyt jokainen solmu on oman paikkansa yläpuolella. Solmun vanhempi on aina **vasemmalla**."), { code: [], hold: 4 });
      }
      step(t("At first, every node counts only itself, so all sizes are **1**.", "Aluksi jokainen solmu laskee vain itsensä, joten kaikki koot ovat **1**."), { code: ["size"], hold: 2.8 });
      const last = from ? 1 : N - 1;
      for (let i = from ? N - 1 : 1; from ? i >= last : i <= last; i += from ? -1 : 1) {
        const p = parent[i], had = S[p], late = passed.includes(p), x = S[i];
        S[p] += x;
        const cap = from
          ? (i === N - 1 ? t(`The loop starts at the end of the list. The parent of node ${i} is node ${p}, so the ${x} is added there.`, `Silmukka alkaa lopusta. Solmun ${i} vanhempi on solmu ${p}, joten luku ${x} lisätään sinne.`)
            : kids[i].length && once("final", t(`All children of node ${i} are further to the right, which means that its size is **final** now. The ${x} goes to node ${p}.`, `Solmun ${i} kaikki lapset ovat sen oikealla puolella, joten sen koko on nyt **valmis**. Luku ${x} siirtyy solmuun ${p}.`))
            || (i === 1 && kids[i].length ? t(`Node 1 already has the sizes of its children, so it passes a **${x}** on to the root.`, `Solmu 1 on jo saanut lastensa koot, joten se antaa juurelle luvun **${x}**.`) : null))
          : i === 1 ? t(`This time, the loop starts with node 1. Its size is still ${x}, and this is all that the root gets from it.`, `Tämä silmukka alkaa solmusta 1. Sen koko on vielä ${x}, ja tämä ${x} siirtyy juureen.`)
            : late && once("late", t(`Node ${i} passes its size on to node ${p}. But node ${p} has already given away its own, so for the root, this comes **too late**.`, `Solmun ${i} koko siirtyy solmuun ${p}, mutta solmu ${p} on jo antanut oman kokonsa eteenpäin. Juuren kannalta tämä tulee **liian myöhään**.`));
        step(cap || null, { i, had, late });
        passed.push(i);
      }
      const wrong = range(N).filter((v) => S[v] !== below(v).length);
      step(from ? t(`Now every node has the size of its own subtree, and the root has **${S[0]}**. You can click on a number in \`parent\` to give the node another parent.`, `Nyt jokaisella solmulla on oman alipuunsa koko, joten juurella on **${S[0]}**. Kun klikkaat listan \`parent\` lukua, solmu saa toisen vanhemman.`)
        : wrong.length ? t(`In this direction, a node passes on its size before its own children have been added. The root ends up with ${S[0]}, although the tree has **${N}** nodes.`, `Tässä suunnassa solmu antaa kokonsa eteenpäin ennen kuin sen omat lapset ovat ehtineet mukaan. Juuren koko on ${S[0]}, mutta puussa on **${N}** solmua.`)
          : t("Here even this direction gives the right result, since only the root has children.", "Tässä puussa myös tämä suunta antaa oikean tuloksen, koska vain juurella on lapsia."), { end: true, wrong, passed: range(N), code: ["end"], hold: 5, paper: true });
      return F;
    }

    const [X0, DX, CW, R, NAME, PY, SY, IY] = phone ? [80, 53.5, 45, 17, 49, 258, 306, 226] : [132, 94, 66, 22, 88, 254, 306, 220], TOP = 38, BOTTOM = SY + 22;
    const col = (v) => X0 + DX * v, USUAL = places(EXAMPLE.parent, phone ? [54, TOP, 322, 138] : [170, TOP, 420, 134]);
    function drawLoop(f, instant) {
      const { usual, i, size: S, had, late, passed, end, wrong = [], fresh } = f, L = [], { depth, height } = family(parent), p = i == null ? -1 : parent[i], from = dir === "end", gap = Math.min(66, 148 / Math.max(1, height)), r = Math.min(R, 6 + 0.62 * gap);
      const at = usual ? USUAL : depth.map((d, v) => [col(v), TOP + gap * d]), done = (v) => end || passed.includes(v), wait = (x) => (instant ? 0 : x);
      const light = late ? "is-bad" : "is-c1";
      // The tree. Each edge leaves its parent to the right and comes down to the child.
      const edge = (v) => { const [x, y] = at[parent[v]], [x2, y2] = at[v]; if (!usual) return { x: x + r, y, x2, y2: y2 - r, q: [x2 - 2, y] }; const d = Math.hypot(x2 - x, y2 - y), a = ((x2 - x) * r) / d, b = ((y2 - y) * r) / d; return { x: x + a, y: y + b, x2: x2 - a, y2: y2 - b, q: [(x + x2) / 2, (y + y2) / 2] }; };
      range(N, (v) => { if (!usual) L.push({ k: `g${v}`, t: "line", x: at[v][0], y: at[v][1] + r + 4, x2: col(v), y2: IY - 11, c: "is-c7", o: v === i ? 0.75 : 0.28, g: 0 }); });
      range(N - 1, (j) => L.push({ k: `e${j + 1}`, t: "line", ...edge(j + 1), c: j + 1 === fresh ? "is-c0 is-bold" : "is-c7", o: 0.75 }));
      if (i != null) { const { x, y, x2, y2, q } = edge(i); L.push({ k: `w${i}`, t: "line", x: x2, y: y2, x2: x, y2: y, q, c: `${light} is-bold is-flow`, g: 0.25, start: [x2, y2], time: 0.5, ease: "io" }); }
      range(N, (v) => L.push({ k: `n${v}`, t: "dot", x: at[v][0], y: at[v][1], r, s: String(v), f: Math.round(0.86 * r), c: v === i ? "is-cur is-f" : v === p ? "is-c0" : wrong.includes(v) ? "is-bad" : end && !v ? "is-ok" : done(v) ? "is-done" : "", g: v === i ? 0.3 : 0, z: v === i ? 1 : 0.5 }));
      if (i != null) { const { x, y } = edge(i), [a, b] = at[i], near = [x + (phone ? 14 : 17), y]; L.push({ k: `b${i}`, t: "dot", x: near[0], y: near[1], r: phone ? 11 : 13, s: String(S[i]), f: phone ? 12.5 : 15, c: `${light} is-f`, g: 0.25, z: 1.5, start: [a, b], hop: Math.max(0, 0.5 * (b - y)), time: 0.62, ease: "io" }); }

      // The two lists, with the numbers of the nodes above them.
      for (const [k, y] of [["parent", PY], ["size", SY]]) L.push({ k: `name-${k}`, t: "text", x: NAME, y, s: k, a: "end", f: phone ? 12.5 : 15, c: "is-code" });
      range(N, (v) => {
        const now = v === i, to = v === p;
        L.push({ k: `i${v}${now ? "-now" : ""}`, t: "text", x: col(v), y: IY, s: now ? `i = ${v}` : String(v), f: now ? (phone ? 13 : 15) : to ? 14.5 : 12.5, c: now ? "is-code is-strong is-cur" : to ? "is-strong is-c0" : "" });
        L.push({ k: `p${v}`, t: "cell", x: col(v), y: PY, w: CW, h: phone ? 36 : 38, r: 9, s: num(parent[v]), f: phone ? 16 : 18, c: `${v ? "is-pick" : ""} ${now || v === fresh ? "is-c0 is-f" : ""}`, g: now ? 0.15 : 0, z: now ? 0.9 : 0.4, say: `parent[${v}] = ${parent[v]}` });
        const cls = wrong.includes(v) || (to && late) ? "is-bad is-f" : end && !v ? "is-ok is-f" : done(v) || now ? "is-c1 is-f" : "is-c1";
        L.push({ k: `s${v}`, t: "cell", x: col(v), y: SY, w: CW, h: 44, r: 10, s: String(S[v]), f: phone ? 18 : 21, c: cls, g: now || to ? 0.2 : 0.03, z: now || to ? 0.9 : 0.5, ...(to && had !== S[v] ? { from: had, time: 0.3, delay: wait(0.5) } : {}) });
      });
      // An arc for each node that has given its size to its parent, so at the end, the arcs are the edges of the tree.
      range(N - 1, (j) => {
        const v = j + 1, now = v === i;
        if (!now && !done(v)) return;
        const a = col(v), b = col(parent[v]), deep = 9 + 7 * (v - parent[v]), line = { t: "line", x: a, y: BOTTOM + 3, x2: b, y2: BOTTOM + 4, q: [(a + b) / 2, BOTTOM + 2 * deep], start: [a, BOTTOM + 3], time: 0.5, ease: "io" };
        L.push({ k: `a${v}`, ...line, ...(now ? { head: 10, c: `${light} is-bold is-flow`, g: 0.25 } : { c: "is-c1", o: 0.45, g: 0 }) });
        if (now) L.push({ k: `at${v}`, t: "dot", x: (a + b) / 2, y: BOTTOM + deep + 3, r: phone ? 11 : 13, s: String(S[v]), f: phone ? 12.5 : 15, c: `${light} is-f`, g: 0.15, z: 1.5, start: [a, SY], time: 0.35, ease: "out" });
      });
      board.draw(L, instant);
    }

    // The reader clicks on a number in `parent`. The nodes stay in the order of `traverse`, so not every node can be a parent.
    const ordered = (list) => { const way = [0]; for (let v = 1; v < list.length; v++) { while (way.length && way[way.length - 1] !== list[v]) way.pop(); if (!way.length) return false; way.push(v); } return true; };
    function hang(v) {
      const can = range(v).filter((q) => ordered(parent.map((x, j) => (j === v ? q : x))));
      if (can.length < 2) { player.touched = true; player.pause(); ui.setCaption(v === 1 ? t("Node 1 always comes directly below the root.", "Solmu 1 on aina heti juuren alapuolella.") : t(`Node ${v} can't have another parent. Otherwise the nodes would no longer be in the order of \`traverse\`.`, `Solmulla ${v} ei voi olla toista vanhempaa, koska silloin solmut eivät enää olisi läpikäynnin järjestyksessä.`)); return; }
      const q = can[(can.indexOf(parent[v]) + 1) % can.length];
      parent = parent.map((x, j) => (j === v ? q : x));
      const F = run(false), last = F[F.length - 1], plain = { ...last };
      Object.assign(last, { fresh: v, cap: `${t(`Node ${v} is now a child of node ${q}.`, `Solmu ${v} on nyt solmun ${q} lapsi.`)} ${last.wrong.length ? t(`The loop from the beginning gives the root the size ${last.size[0]}, although the tree has **${N}** nodes.`, `Alusta alkava silmukka antaa juurelle koon ${last.size[0]}, mutta puussa on **${N}** solmua.`) : q ? t(`The subtree of node ${q} has the size **${last.size[q]}**.`, `Solmun ${q} alipuun koko on **${last.size[q]}**.`) : t(`The root still has the size **${last.size[0]}**.`, `Juuren koko on yhä **${last.size[0]}**.`)}` });
      swap(player, F);
      F[F.length - 1] = plain;
    }

    /* ---- a chain of n nodes. The author's test: with 40,000 nodes, the recursive function worked. With 50,000 nodes, the
       version with `debug` crashed, and with 400,000 nodes also the one with `release`. Python stops after about 1,000
       calls. The tower is not true to scale above 10 calls. */
    const limits = () => (inPython() ? { python: 1e3 } : { debug: 5e4, release: 4e5 }), GROUND = 312, high = (c) => (c <= 10 ? 10.5 * c : 105 + 32 * Math.log10(c / 10));
    const [TX, TW, LX, RX, RW] = phone ? [84, 82, 142, 214, 200] : [226, 124, 152, 392, 334];
    function deep(n) {
      const F = [], most = Math.max(...Object.values(limits()));
      for (let k = 0; k <= 10; k++) { const went = Math.round((n * k) / 10); F.push({ n, went, open: Math.min(went, most), dead: went >= most, code: k ? ["loop", "add"] : ["size"], hold: k ? 0.24 : 1.2, cap: t(`This tree is a chain of ${comma(n)} nodes, in which each node has only one child.`, `Tässä puussa on ${comma(n)} solmua, ja jokaisella solmulla on vain yksi lapsi.`) }); }
      const last = F[F.length - 1];
      Object.assign(last, { hold: 5, code: ["end"], cap: n === 10 ? t("At the lowest node, the recursive function has **10 open calls**, one for every node. The loop is a single call for the whole tree.", "Alimmassa solmussa rekursiivisella funktiolla on **10 kutsua kesken**, yksi jokaista solmua kohden. Silmukka on yksi kutsu koko puulle.")
        : last.dead ? (inPython() ? t("After about 1,000 open calls, Python stops with a `RecursionError`. For the loop, the depth makes no difference.", "Kun noin 1 000 kutsua on kesken, Python lopettaa virheeseen `RecursionError`. Silmukka toimii samalla tavalla, oli puu kuinka syvä tahansa.") : t("A million open calls don't fit on the call stack, so the program **crashes**. For the loop, the depth makes no difference.", "Miljoona keskeneräistä kutsua ei mahdu kutsupinoon, ja ohjelma **kaatuu**. Silmukka toimii samalla tavalla, oli puu kuinka syvä tahansa."))
          : n > 5e4 ? t(`With the preset \`debug\`, ${comma(n)} open calls are too many. With \`release\`, each of them needs less memory, so the program still works.`, `Asetuksella \`debug\` ${comma(n)} keskeneräistä kutsua on liikaa. Asetuksella \`release\` jokainen kutsu tarvitsee vähemmän muistia, joten ohjelma toimii vielä.`)
            : t(`For ${comma(n)} open calls, there's still enough room on the call stack.`, `Kutsupinossa on vielä tilaa ${comma(n)} keskeneräiselle kutsulle.`) });
      return F;
    }
    function drawDeep(f, instant) {
      const { n, went, open, dead } = f, L = [], some = Math.min(n, 40), pitch = RW / some, few = some <= 10, here = Math.round((went / n) * some), tall = high(open), slices = Math.min(open, 40), each = tall / Math.max(1, slices), zone = high(Math.min(...Object.values(limits()))), calls = (c) => plural(c, t("open call", "kutsu kesken"), t("open calls", "kutsua kesken"));
      for (const [name, c] of Object.entries(limits())) L.push({ k: `z-${name}`, t: "line", x: TX - TW / 2 - 10, y: GROUND - high(c), x2: TX + TW / 2 + 10, y2: GROUND - high(c), c: "is-bad is-dash" }, { k: `zn-${name}`, t: "text", x: phone ? LX : LX - 4, y: GROUND - high(c), s: phone ? (name === "python" ? t("limit", "raja") : name) : name === "python" ? t("limit of Python", "Pythonin raja") : t(`limit with ${name}`, `raja: ${name}`), a: phone ? "start" : "end", f: 12.5, c: `is-bad${phone && name !== "python" ? " is-code" : ""}` });
      L.push({ k: "g0", t: "line", x: TX - TW / 2 - 14, y: GROUND + 1, x2: TX + TW / 2 + 14, y2: GROUND + 1, c: "is-axis" });
      range(slices, (j) => {
        const y = GROUND - each * (j + 0.5), red = dead || GROUND - y > zone;
        L.push({ k: `t${j}`, t: "cell", x: TX, y, w: TW, h: Math.max(1.6, each - (few ? 2.5 : 1)), r: few ? 4 : 1, c: red ? "is-bad is-f" : "is-cur is-f", g: j === slices - 1 ? 0.2 : 0, start: [TX, GROUND - tall - 30] });
      });
      if (dead) L.push({ k: "crash", t: "text", x: TX, y: GROUND - tall - 17, s: inPython() ? "RecursionError" : t("crash", "kaatuu"), f: phone ? 14 : 17, c: `is-strong is-bad${inPython() ? " is-code" : ""}` });
      for (const [k, x, name, c] of [["l", TX, t("with recursion", "rekursiolla"), open], ["r", RX + RW / 2, t("with the loop", "silmukalla"), 1]]) L.push({ k: `t${k}`, t: "text", x, y: GROUND + 24, s: name, f: phone ? 13 : 14.5 }, { k: `c${k}-${dead && c > 1}`, t: "text", x, y: GROUND + 47, s: dead && c > 1 ? (phone ? t("too many", "liikaa") : t(`too many for ${comma(n)} nodes`, `liikaa ${comma(n)} solmulle`)) : calls(c), f: phone ? 13 : 16, c: `is-strong ${dead && c > 1 ? "is-bad" : "is-cur"}` });
      // The chain above its list `size`. The recursive function goes down, and the loop comes from the end.
      const x = (j) => RX + pitch * (j + 0.5), y = (j) => 50 + (188 * (j + 0.5)) / some, r = few ? (phone ? 7 : 11) : 2.6;
      L.push({ k: "chain", t: "line", x: x(0), y: y(0), x2: x(some - 1), y2: y(some - 1), c: "is-c7", o: 0.8 });
      range(some, (j) => {
        const begun = j < here, added = j >= some - here, on = here && j === some - here;
        L.push({ k: `d${j}`, t: "dot", x: x(j), y: y(j), r, c: begun ? "is-cur is-f" : "", g: j === here - 1 ? 0.2 : 0, z: 0.4 });
        L.push({ k: `s${j}`, t: few ? "cell" : "area", x: few ? x(j) : RX + pitch * j, y: few ? GROUND - 17 : GROUND - 33, w: pitch - (few ? 3 : 1), h: 32, r: few ? 6 : 1.5, ...(few ? { s: String(added ? n - j : 1), f: phone ? 12 : 16 } : {}), c: on ? `is-c1 is-f${few ? "" : " bd-solid"}` : added ? `is-c1${few ? " is-f" : " bd-solid"}` : few ? "is-c1" : "", o: few || added ? 1 : 0.4, g: on ? 0.25 : 0 });
      });
      if (!few) L.push({ k: "s-first", t: "text", x: RX, y: GROUND - 46, s: comma(went === n ? n : 1), a: "start", f: 13.5, c: "is-strong is-c1" }, { k: "s-last", t: "text", x: RX + RW, y: GROUND - 46, s: "1", a: "end", f: 13.5, c: "is-strong is-c1" });
      board.draw(L, instant);
    }

    function draw(f, instant) {
      (f.n ? drawDeep : drawLoop)(f, instant);
      program.show(f.n ? "end" : dir);
      program.set(...f.code);
      ui.setCaption(f.cap);
    }
    player = film(fig, run(), 1000, draw);
    const X = tools(ui);
    const way = X.toggle(t("The loop goes", "Silmukka kulkee"), [["end", t("from the end", "lopusta alkuun")], ["begin", t("from the beginning", "alusta loppuun")]], dir, (key) => { dir = key; replay(player, run(false)); });
    const reset = X.button(t("The first tree", "Ensimmäinen puu"), () => { way.set(dir = "end"); parent = EXAMPLE.parent.slice(); swap(player, run(false)); });
    const slider = X.slider(t("Nodes", "Solmuja"), { min: 1, max: 6, value: size, format: (k) => comma(10 ** k) }, (k) => { size = k; if (view === "deep") swap(player, deep(10 ** k)); });
    function show() {
      ui.head.querySelector(".viz-title").textContent = TITLE[view];
      way.el.hidden = reset.hidden = view !== "loop"; slider.el.hidden = view === "loop";
    }
    show();
    board.pick((key) => hang(+key.slice(1)));
    inPython(() => { if (view === "deep") { const { i } = player; swap(player, deep(10 ** size), i); } });
    player.playWhenVisible();
  });

  /* ---------------------------------------------------------------------------- queens
     The search of the chapter, with all boards that it visits, in their order. `columns` has the column of the queen in each
     row, `dead` has the columns of the next row where the new queen can reach another one, and `kids` are the boards with
     one more queen. */
  function searchTree(n) {
    const B = [], columns = [], isFree = (column) => columns.every((x, i) => x !== column && Math.abs(x - column) !== columns.length - i);
    (function visit(parent) {
      const me = { id: B.length, parent, columns: columns.slice(), dead: [], kids: [] };
      B.push(me);
      if (columns.length === n) return me.id;
      for (let column = 0; column < n; column++) {
        if (!isFree(column)) { me.dead.push(column); continue; }
        columns.push(column);
        me.kids.push(visit(me.id));
        columns.pop();
      }
      return me.id;
    })(-1);
    return B;
  }
  const meets = ([a, b], [c, d]) => a === c || b === d || Math.abs(a - c) === Math.abs(b - d);      // two different squares
  const WAYS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];

  /* The two solutions for n = 4, and what each queen can reach. In the second view, the reader puts queens on a board of
     their own, and next to it, all solutions are small boards. Those with the same queens stay bright. */
  function queens(fig) {
    const TITLE = { two: t("The squares that a queen can reach", "Mitä ruutuja kuningatar uhkaa?"), own: t("The solutions that are still possible", "Mitkä ratkaisut ovat vielä mahdollisia?") };
    const phone = fig.clientWidth < 560, W = phone ? 430 : 860, H = phone ? 252 : 376;
    let view = "two", n = 8, mine = [[0, 2], [2, 1]], player = null;
    const ui = V.frame(fig, { title: TITLE.two, tabs: [["two", t("Two solutions", "Kaksi ratkaisua")], ["own", t("Your own board", "Oma ruudukko")]], tab: view, onTab: (key) => { view = key; show(); player.touched = true; if (key === "two") swap(player, STEPS, 0); else swap(player, [{ own: true }]); } });
    const board = new Board(ui, W, H, { min: phone ? 300 : 640 }), list = facts(ui.stage);
    const dots = new Points(board, [0, 0, W, 600], { palette: ["var(--vz-c3)", "color-mix(in srgb, var(--vz-c7) 45%, transparent)"], size: 1, arc: 0 });
    const ALL = new Map(range(5, (i) => [i + 4, searchTree(i + 4).filter((b) => b.columns.length === i + 4).map((b) => b.columns)]));
    const TWO = ALL.get(4).map((c) => c.map((x, row) => [row, x]));
    let forPaper = false;
    const gpu = workerStage(fig, board.wrap, QUEENS_WORKER, {
      id: "queens", plain: false,
      label: t("3D chessboard with queens. Drag to orbit, double-click to reset, click a square to place or inspect a queen.", "3D-shakkilauta kuningattarineen. Pyöritä vetämällä, kaksoisklikkaa palauttaaksesi, klikkaa ruutua."),
      onMessage(m) {
        if (m.type === "hovered" && view === "two" && m.hit && (!player.playing || !player.i)) {
          const { b, r, c } = m.hit, row = TWO[b].findIndex((z) => z[0] === r && z[1] === c);
          if (row >= 0) point(`p${b}-${row}`);
        } else if (m.type === "picked" && m.hit) {
          const { b, r, c } = m.hit;
          if (view === "two") {
            const row = TWO[b].findIndex((z) => z[0] === r && z[1] === c);
            if (row >= 0) point(`p${b}-${row}`);
          } else {
            const i = mine.findIndex((z) => z[0] === r && z[1] === c);
            if (i < 0) mine = [...mine, [r, c]]; else mine = mine.filter((_, j) => j !== i);
            swap(player, [{ own: true }]);
          }
        }
      },
      onFail() { if (player) { const f = player.frames[player.i]; if (f) (f.own ? drawOwn : drawTwo)(f, true); } },
    });
    if (gpu) {
      let held = null;
      gpu.hit.addEventListener("pointerdown", (e) => { if (e.button) return; try { gpu.hit.setPointerCapture(e.pointerId); } catch {} held = { x: e.clientX, y: e.clientY, far: false }; gpu.hit.classList.add("is-held"); });
      gpu.hit.addEventListener("pointermove", (e) => {
        const rect = gpu.own.getBoundingClientRect();
        if (held) {
          const dx = e.clientX - held.x, dy = e.clientY - held.y;
          if (!held.far && Math.hypot(dx, dy) < 5) return;
          Object.assign(held, { x: e.clientX, y: e.clientY, far: true });
          gpu.tell({ type: "turn", by: [-dx / 230, dy / 230] });
        } else if (e.pointerType === "mouse") {
          gpu.tell({ type: "hover", at: [e.clientX - rect.left, e.clientY - rect.top] });
        }
      });
      const drop = (e) => {
        if (!held) return;
        if (!held.far && e.type === "pointerup") {
          const rect = gpu.own.getBoundingClientRect();
          gpu.tell({ type: "pick", at: [e.clientX - rect.left, e.clientY - rect.top] });
        }
        held = null; gpu.hit.classList.remove("is-held");
      };
      gpu.hit.addEventListener("pointerup", drop); gpu.hit.addEventListener("pointercancel", drop);
      gpu.hit.addEventListener("pointerleave", () => { if (!held) gpu.tell({ type: "hover", at: null }); });
      gpu.hit.addEventListener("dblclick", () => gpu.tell({ type: "home" }));
      gpu.hit.addEventListener("keydown", (e) => {
        const d = { ArrowLeft: [0.16, 0], ArrowRight: [-0.16, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
        if (!d && e.key !== "Escape") return;
        if (!d && document.fullscreenElement) return;
        e.preventDefault(); e.stopPropagation();
        gpu.tell(d ? { type: "turn", by: d } : { type: "home" });
      });
      V.onPaper(() => { forPaper = true; const f = player && player.frames[player.i]; if (f) (f.own ? drawOwn : drawTwo)(f, true); }, true);
      addEventListener("afterprint", () => { forPaper = false; const f = player && player.frames[player.i]; if (f) (f.own ? drawOwn : drawTwo)(f, true); });
    }
    const use3D = () => !!(gpu && gpu.alive && !forPaper);

    // The squares of a board in two tones, with the numbers of the rows and of the columns.
    const spot = ([x, y, side, m], [row, column]) => [x + (side * (column + 0.5)) / m, y + (side * (row + 0.5)) / m];
    function squares(k, B, look) {
      const [x, y, side, m] = B, q = side / m, f = phone ? 11.5 : 13, L = [];
      range(m, (row) => range(m, (column) => {
        const [a, b] = spot(B, [row, column]), { c = "", o = 1, ...more } = look([row, column]) || {};
        L.push({ k: `${k}${row}-${column}`, t: "cell", x: a, y: b, w: q - (q > 50 ? 4 : 3), h: q - (q > 50 ? 4 : 3), r: Math.min(9, 0.16 * q), c: c || ((row + column) % 2 ? "is-c7" : ""), o: c ? o : o * ((row + column) % 2 ? 0.62 : 1), g: 0, z: 0.35, ...more });
      }));
      range(m, (i) => L.push({ k: `${k}r${i}`, t: "text", x: x - 7, y: y + q * (i + 0.5), s: String(i), a: "end", f }, { k: `${k}c${i}`, t: "text", x: x + q * (i + 0.5), y: y + side + 13, s: String(i), f }));
      return L;
    }
    const queen = (k, B, at, more = {}) => { const [x, y] = spot(B, at), q = B[2] / B[3]; return crown(k, x, y + 0.02 * q, 0.52 * q, "is-c3", { z: 1.1, ...more }); };

    /* ---- the two solutions. `see` is the queen whose squares have light: [board, row]. */
    const PAIR = phone ? [[28, 14, 180, 4], [240, 14, 180, 4]] : [[104, 20, 292, 4], [482, 20, 292, 4]];
    const every = (m) => range(m * m, (i) => [Math.floor(i / m), i % m]), reach = (at, m) => every(m).filter((q) => String(q) !== String(at) && meets(at, q));
    const STEPS = [
      { paper: true, hold: 3.8, cap: t("There are exactly **two ways** to place four queens on this board without any of them being able to reach another one.", "Neljä kuningatarta voi sijoittaa tälle ruudukolle täsmälleen **kahdella tavalla** niin, että ne eivät uhkaa toisiaan.") },
      { see: [0, 0], hold: 3.8, cap: t("A queen can move any number of squares along a row, a column or a diagonal. The squares that this one can reach are **blue**.", "Kuningatar voi liikkua rivillä, sarakkeessa ja vinorivillä niin pitkälle kuin haluaa. Tämän kuningattaren uhkaamat ruudut ovat **sinisiä**.") },
      ...[1, 2, 3].map((row) => ({ see: [0, row], hold: 1.6, cap: t("None of the other queens stands on a blue square.", "Sinisissä ruuduissa ei ole muita kuningattaria.") })),
      { mirror: true, hold: 5, cap: t("The second way is the **mirror image** of the first one. You can point at any queen to see which squares it can reach.", "Toinen tapa on ensimmäisen **peilikuva**. Kun osoitat kuningatarta, näet ruudut, joita se uhkaa.") },
    ];
    function drawTwo(f, instant) {
      const L = [], { see, mirror } = f, wait = (x) => (instant ? 0 : x);
      if (use3D()) {
        const boards3D = TWO.map((Q, b) => {
          const at = see && see[0] === b ? Q[see[1]] : null, dim = see && !at ? 0.85 : 0;
          const tiles = [], rays = [];
          if (at) {
            tiles.push({ r: at[0], c: at[1], kind: "gold" });
            for (const q of reach(at, 4)) tiles.push({ r: q[0], c: q[1], kind: "cur" });
            WAYS.forEach(([dr, dc]) => {
              let m = 0;
              while (at[0] + dr * (m + 1) >= 0 && at[0] + dr * (m + 1) < 4 && at[1] + dc * (m + 1) >= 0 && at[1] + dc * (m + 1) < 4) m++;
              if (m) rays.push({ r0: at[0], c0: at[1], r1: at[0] + dr * m, c1: at[1] + dc * m, bad: false });
            });
          }
          const queens3D = Q.map(([r, c]) => ({ r, c, glow: at && at[0] === r && at[1] === c ? 1 : 0.18, state: at && at[0] === r && at[1] === c ? 1 : 0, dim }));
          return { n: 4, dim, queens: queens3D, tiles, rays, pairs: [] };
        });
        gpu.tell({ type: "scene", scene: { mode: "two", n: 4, phone, mirror: mirror ? 1 : 0, boards: boards3D }, instant });
        dots.clear();
        board.draw([], true);
        ui.setCaption(f.cap);
        return;
      }
      TWO.forEach((Q, b) => {
        const B = PAIR[b], k = "ab"[b], at = see && see[0] === b ? Q[see[1]] : null, far = (q) => Math.max(Math.abs(q[0] - at[0]), Math.abs(q[1] - at[1])), lit = new Set(at ? reach(at, 4).map(String) : []), o = see && !at ? 0.5 : 1;
        L.push(...squares(k, B, (q) => (at && String(q) === String(at) ? { c: "is-c3", g: 0.3, z: 0.8 } : lit.has(String(q)) ? { c: "is-cur", g: 0.06, delay: wait(0.07 * far(q)) } : { o })));
        const [x, y, side] = B, q = side / 4;
        L.push({ k: `${k}l`, t: "text", x: x + side / 2, y: y + side + (phone ? 34 : 38), s: t(`columns ${Q.map((p) => p[1]).join(", ")}`, `sarakkeet ${Q.map((p) => p[1]).join(", ")}`), f: phone ? 13 : 15, c: "is-strong", o });
        if (at) WAYS.forEach(([a, c], i) => {
          let m = 0;
          while (at[0] + a * (m + 1) >= 0 && at[0] + a * (m + 1) < 4 && at[1] + c * (m + 1) >= 0 && at[1] + c * (m + 1) < 4) m++;
          if (!m) return;
          const [px, py] = spot(B, at), [ex, ey] = spot(B, [at[0] + a * m, at[1] + c * m]);
          L.push({ k: `ray${i}`, t: "line", x: px + 0.36 * q * c, y: py + 0.36 * q * a, x2: ex + 0.18 * q * c, y2: ey + 0.18 * q * a, c: "is-cur is-bold", o: 0.85, g: 0.25, start: [px, py], time: 0.4 });
        });
        Q.forEach((p, row) => L.push(...queen(`${k}q${row}`, B, p, { o })));
        range(16, (i) => { const p = [Math.floor(i / 4), i % 4], row = Q.findIndex((z) => String(z) === String(p)); if (row < 0) return; const [a, c] = spot(B, p); L.push({ k: `p${b}-${row}`, t: "area", x: a - q / 2, y: c - q / 2, w: q, h: q, r: 8, c: "is-pick is-line is-soft", say: t(`queen in row ${p[0]} and column ${p[1]}`, `kuningatar rivillä ${p[0]} ja sarakkeessa ${p[1]}`) }); });
      });
      if (mirror) { const x = (PAIR[0][0] + PAIR[0][2] + PAIR[1][0]) / 2 - (phone ? 6 : 6), [, y, side] = PAIR[0]; L.push({ k: "mirror", t: "line", x, y: y - 6, x2: x, y2: y + side + 6, c: "is-c1 is-dash", o: 0.9, start: [x, y - 6], time: 0.6 }); }
      dots.clear();
      board.draw(L, instant);
      ui.setCaption(f.cap);
    }

    /* ---- the reader's own board */
    const OWN = phone ? [64, 14, 306] : [64, 20, 312], SMALL = phone ? [20, 372, 390, 172] : [440, 14, 396, 322];
    function drawOwn(instant) {
      const L = [], B = [...OWN, n], q = OWN[2] / n, all = ALL.get(n), k = mine.length, on = (p) => mine.some((z) => String(z) === String(p));
      const pairs = [], bad = new Set();      // two queens that can reach each other, without a third one between them
      mine.forEach((a, i) => WAYS.slice(0, 8).forEach(([dy, dx]) => { for (let m = 1; m < n; m++) { const j = mine.findIndex((z) => z[0] === a[0] + dy * m && z[1] === a[1] + dx * m); if (j < 0) continue; if (j > i) pairs.push([a, mine[j]]); bad.add(String(a)); break; } }));
      const free = every(n).filter((p) => !on(p) && !mine.some((z) => meets(z, p)));
      const left = all.map((c) => mine.every(([row, column]) => c[row] === column)), possible = left.filter(Boolean).length, done = k === n && !pairs.length;
      const open = new Set(free.map(String));
      if (use3D()) {
        const tiles = [];
        range(n, (r) => range(n, (c) => {
          const p = [r, c], key = String(p);
          if (bad.has(key)) tiles.push({ r, c, kind: "bad" });
          else if (on(p)) tiles.push({ r, c, kind: done ? "ok" : "gold" });
          else if (!open.has(key)) tiles.push({ r, c, dim: 0.72 });
        }));
        const queens3D = mine.map(([r, c]) => {
          const isBad = bad.has(`${r},${c}`);
          return { r, c, glow: isBad ? 1.0 : done ? 0.9 : 0.35, state: isBad ? 2 : done ? 3 : 0, dim: 0 };
        });
        gpu.tell({ type: "scene", scene: { mode: "own", n, phone, mirror: 0, boards: [{ n, dim: 0, queens: queens3D, tiles, rays: [], pairs }] }, instant });
      } else {
        L.push(...squares("a", B, (p) => (bad.has(String(p)) ? { c: "is-bad", g: 0.1 } : on(p) ? { c: done ? "is-ok" : "is-c3", g: 0.08 } : { o: open.has(String(p)) ? 1 : 0.34 })));
        pairs.forEach(([a, b]) => { const [x1, y1] = spot(B, a), [x3, y3] = spot(B, b), m = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])), dx = (0.38 * (x3 - x1)) / m, dy = (0.38 * (y3 - y1)) / m, [x, y, x2, y2] = [x1 + dx, y1 + dy, x3 - dx, y3 - dy]; L.push({ k: `x${a}-${b}`, t: "line", x, y, x2, y2, c: "is-bad is-wide", g: 0.3, start: [x, y], time: 0.3 }); });
        mine.forEach((p) => L.push(...queen(`q${p[0]}-${p[1]}-`, B, p)));
        range(n, (row) => range(n, (column) => { const [x, y] = spot(B, [row, column]); L.push({ k: `h${row}-${column}`, t: "area", x: x - q / 2, y: y - q / 2, w: q, h: q, r: 5, c: "is-pick is-line is-soft", say: t(`row ${row}, column ${column}${on([row, column]) ? ", a queen" : ""}`, `rivi ${row}, sarake ${column}${on([row, column]) ? ", kuningatar" : ""}`) }); }));
      }

      // All solutions as small boards.
      const [bx, by, bw, bh] = SMALL;
      let cols = 1, size = 0;
      for (let c = 1; c <= all.length; c++) { const z = Math.min(bw / c, bh / Math.ceil(all.length / c), phone ? 120 : 150); if (z >= size) { size = z; cols = c; } }
      const rows = Math.ceil(all.length / cols), x0 = bx + (bw - cols * size) / 2, y0 = by + (bh - rows * size) / 2, w = 0.86 * size, X = [], Y = [], C = [], Z = [];
      all.forEach((c, i) => {
        const x = x0 + size * (i % cols) + 0.07 * size, y = y0 + size * Math.floor(i / cols) + 0.07 * size;
        L.push({ k: `s${i}`, t: "area", x, y, w, h: w, r: Math.min(8, 0.1 * w), c: `is-pick ${left[i] ? (done ? "is-ok" : "is-c3") : ""}`, o: left[i] ? 1 : 0.4, say: t(`solution ${i + 1}`, `ratkaisu ${i + 1}`) });
        c.forEach((column, row) => { X.push((x + (w * (column + 0.5)) / n) / W); Y.push((y + (w * (row + 0.5)) / n) / 600); C.push(left[i] ? 0 : 1); Z.push((left[i] ? 0.62 : 0.5) * (w / n)); });
      });
      L.push({ k: "sl", t: "text", x: bx + bw / 2, y: by + bh + (phone ? 14 : 24), s: t(`the ${all.length} solutions`, `kaikki ${all.length} ratkaisua`), f: phone ? 13 : 15 });
      dots.set({ x: X, y: Y, c: C, size: Z }, { time: 0.5, instant });
      board.draw(L, instant);
      list([[t("queens", "kuningattaria"), t(`${k} of ${n}`, `${k}/${n}`), "is-cur"], [t("free squares", "vapaita ruutuja"), free.length], [t("solutions with these queens", "ratkaisuja, joissa ne ovat"), possible, possible ? "is-ok" : "is-bad"]]);
      ui.setCaption(tell(pairs, possible, all.length, done));
    }
    const NUMBERS = t("no one two three four five six seven eight nine", "nolla yksi kaksi kolme neljä viisi kuusi seitsemän kahdeksan yhdeksän").split(" "), first = (k) => (NUMBERS[k] ? NUMBERS[k][0].toUpperCase() + NUMBERS[k].slice(1) : String(k));      // for the beginning of a sentence
    function tell(pairs, possible, total, done) {
      const k = mine.length;
      if (pairs.length > 1) return t(`${first(pairs.length)} pairs of queens can reach each other.`, `${first(pairs.length)} kuningatarparia uhkaa toisiaan.`);
      if (pairs.length) {
        const [[a, b], [c, d]] = pairs[0], rows = [Math.min(a, c), Math.max(a, c)];
        return a === c ? t(`Two queens stand in row ${a}, so they can reach each other.`, `Rivillä ${a} on kaksi kuningatarta, joten ne uhkaavat toisiaan.`)
          : b === d ? t(`The queens in the rows ${rows[0]} and ${rows[1]} stand in the same **column**, so they can reach each other.`, `Rivien ${rows[0]} ja ${rows[1]} kuningattaret ovat samassa **sarakkeessa**, joten ne uhkaavat toisiaan.`)
            : t(`The queens in the rows ${rows[0]} and ${rows[1]} stand on the same **diagonal**, so they can reach each other.`, `Rivien ${rows[0]} ja ${rows[1]} kuningattaret ovat samalla **vinorivillä**, joten ne uhkaavat toisiaan.`);
      }
      if (!k) return t(`There are **${total}** ways to place ${n} queens on this board. You can click on a square to place the first one.`, `Tälle ruudukolle voi sijoittaa ${n} kuningatarta **${total}** eri tavalla. Ruudun klikkaus lisää kuningattaren.`);
      if (done) return t(`All ${n} queens are on the board, and none of them can reach another one. This is one of the **${total} solutions**.`, `Kaikki ${n} kuningatarta ovat ruudukossa, eivätkä ne uhkaa toisiaan. Tämä on yksi **${total} ratkaisusta**.`);
      if (!possible) return t("None of these queens can reach another one, and yet **no solution** contains all of them. From here, the board can't be finished.", "Nämä kuningattaret eivät uhkaa toisiaan, mutta **missään ratkaisussa** ei ole niitä kaikkia. Tästä ruudukkoa ei voi täydentää.");
      return k === 1 ? t(`Of the ${total} solutions, **${possible}** ${possible > 1 ? "have" : "has"} a queen on this square.`, `Ruudukossa on yksi kuningatar. Ratkaisuja on ${total}, ja niistä **${possible}** sisältää tämän kuningattaren.`)
        : t(`Of the ${total} solutions, **${possible}** ${possible > 1 ? "have" : "has"} ${k > 2 ? "all" : "both"} of these queens.`, `Ruudukossa on ${NUMBERS[k]} kuningatarta. Ratkaisuja on ${total}, ja niistä **${possible}** sisältää ne ${k > 2 ? "kaikki" : "molemmat"}.`);
    }

    player = film(fig, STEPS, 1000, (f, instant) => (f.own ? drawOwn(instant) : drawTwo(f, instant)));
    const T = tools(ui), size = T.slider(t("Size of the board", "Ruudukon koko"), { min: 4, max: 8, value: n, format: (v) => `${v} × ${v}` }, (v) => { n = v; mine = []; if (view === "own") swap(player, [{ own: true }]); });
    const clear = T.button(t("Clear the board", "Tyhjennä ruudukko"), () => { mine = []; swap(player, [{ own: true }]); });
    function show() {
      ui.head.querySelector(".viz-title").textContent = TITLE[view];
      size.el.hidden = clear.hidden = view !== "own";
      if (view === "two") list([]);
      const curH = view === "own" && phone ? 570 : H;
      board.size(W, curH);
      if (gpu && gpu.alive) {
        gpu.own.style.setProperty("--w", W);
        gpu.own.style.setProperty("--h", curH);
        gpu.own.classList.toggle("is-queens-own", view === "own");
        gpu.own.classList.toggle("is-phone", phone);
        gpu.resize();
      }
    }
    show();
    const point = (key) => { const [b, row] = key.slice(1).split("-").map(Number), at = TWO[b][row], c = reach(at, 4).length; player.touched = true; player.pause(); drawTwo({ see: [b, row], cap: t(`The queen in row ${at[0]} and column ${at[1]} can reach **${c} squares**. There's no other queen on any of them.`, `Rivin ${at[0]} ja sarakkeen ${at[1]} kuningatar uhkaa **${c} ruutua**, eikä niissä ole toista kuningatarta.`) }, false); };
    pointed(board, player, (key) => { if (key[0] === "p") point(key); });
    board.pick((key) => {
      if (key[0] === "p") { point(key); return; }
      if (key[0] === "s") mine = ALL.get(n)[+key.slice(1)].map((column, row) => [row, column]);
      else { const at = key.slice(1).split("-").map(Number), i = mine.findIndex((z) => String(z) === String(at)); if (i < 0) mine = [...mine, at]; else mine = mine.filter((_, j) => j !== i); }
      swap(player, [{ own: true }]);
    });
    player.playWhenVisible();
  }

  /* The search itself. For n = 4, the whole tree has room: each board has one queen more than the one above it, and a red
     end below a board is a column of the next row that isn't free. For a larger board, there's one large board whose queens
     move, and the tree is a thin picture. There, each board has the place that it would have in the tree of all boards with
     one queen in each row, so the grey parts are the ones that the search leaves out. */
  function queensSearch(fig) {
    const phone = fig.clientWidth < 560, W = phone ? 430 : 860, H = 402, TALL = 506;
    let view = "tree", n = 8, player = null;
    const ui = V.frame(fig, { title: t("The search for all solutions", "Miten haku löytää kaikki ratkaisut?"), split: true, tabs: [["tree", t("The whole tree", "Koko puu")], ["large", t("A larger board", "Suurempi ruudukko")]], tab: view, onTab: (key) => { view = key; show(); replay(player, key === "tree" ? small() : large()); } });
    const board = new Board(ui, W, H, { min: phone ? 340 : 640 }), list = facts(ui.stage), TREES = new Map(), treeOf = (m) => { if (!TREES.has(m)) TREES.set(m, searchTree(m)); return TREES.get(m); };
    const all = new Lines(board, [["var(--border-strong)", 0.7]]), seen = new Lines(board, [["var(--vz-c1)", 1.1], ["var(--vz-ok)", 1.8]], { fade: 0.004, light: 0 });
    const program = new Program(ui, {
      cpp: `
for (int column = 0; column < n; column++) {
    if (is_free(columns, column)) {  §free
        columns.push_back(column);  §push
        result += count_queens(n, columns);  §push
        columns.pop_back();  §pop
    }
}`, python: t(`
for column in range(n):
    if is_free(columns, column):  §free
        columns.append(column)  §push
        result += count_queens(n, columns)  §push
        columns.pop()  §pop`, `
for col in range(n):
    attacks = [attack(queen, (row, col)) for queen in queens]  §free
    if not any(attacks):  §free
        result += count(n, row + 1, queens + [(row, col)])  §push`),
    });
    const wayTo = (B, id) => { const out = []; for (let b = id; b >= 0; b = B[b].parent) out.unshift(b); return out; };
    const solved = (B, id, m) => B.slice(0, id + 1).filter((b) => b.columns.length === m).length;

    /* ---- the whole tree for n = 4 */
    const FOUR = treeOf(4), S = phone ? 44 : 48, CELL = S / 4, STEP = phone ? 64 : 130, LEFT = phone ? 55 : 132, PLACE = [];
    let leaves = 0;
    (function place({ id, kids, columns }) {      // six boards with two queens stand side by side
      if (columns.length === 2) PLACE[id] = LEFT + STEP * leaves++;
      kids.forEach((k) => place(FOUR[k]));
      if (columns.length < 2) PLACE[id] = (PLACE[kids[0]] + PLACE[kids[kids.length - 1]]) / 2;
      if (columns.length > 2) PLACE[id] = PLACE[FOUR[id].parent];
    })(FOUR[0]);
    for (const b of FOUR) if (b.columns.length > 2) PLACE[b.id] = PLACE[b.parent];
    const spot = ({ id, columns }) => [PLACE[id], 36 + 84 * columns.length];
    function small() {
      const F = [], told = new Set(), once = (key, cap) => { if (told.has(key)) return null; told.add(key); return cap; };
      const many = t("The search goes down as far as it can. Then it goes back to the last board on which there's still something to try.", "Haku etenee alaspäin niin kauan kuin mahdollista ja palaa sitten viimeiseen ruudukkoon, jossa on vielä jotain kokeiltavaa.");
      F.push({ all: true, paper: true, hold: 4.6, cap: t("Every board has one queen more than the board above it. The search visits **17 boards** and finds two solutions.", "Jokaisessa ruudukossa on yksi kuningatar enemmän kuin sen yläpuolella. Haku käy läpi **17 ruudukkoa** ja löytää kaksi ratkaisua.") });
      for (const b of FOUR) {
        const k = b.columns.length, column = b.columns[k - 1], here = t(`There's now a queen in column ${column} of row ${k - 1}.`, `Rivillä ${k - 1} on nyt kuningatar sarakkeessa ${column}.`), next = b.kids.length ? FOUR[b.kids[0]].columns[k] : -1;
        const own = !k ? t("The search starts with the empty board. In row 0, the first free column is 0.", "Haku alkaa tyhjästä ruudukosta. Rivillä 0 ensimmäinen vapaa sarake on 0.")
          : k === 4 ? t("All four queens have found a place, so this is a **solution**. The search counts it and goes back.", "Kaikilla neljällä kuningattarella on paikka, joten tämä on **ratkaisu**. Haku laskee sen mukaan ja palaa takaisin.")
            : next < 0 ? `${here} ${t(`In row ${k}, **no column** is free, so the search goes back.`, `Rivillä ${k} **mikään sarake** ei ole vapaa, joten haku palaa takaisin.`)}` : `${here} ${t(`In row ${k}, the first free column is ${next}.`, `Rivillä ${k} ensimmäinen vapaa sarake on ${next}.`)}`;
        const cap = !k ? own : k === 4 ? once("solution", own) : next < 0 ? once("dead", own) : b.id === 1 ? t("In the first row, the search takes column 0. In the next row, the columns 0 and 1 are **red**, since this queen can reach them.", "Ensimmäisellä rivillä haku valitsee sarakkeen 0. Seuraavalla rivillä sarakkeet 0 ja 1 ovat **punaisia**, koska tämä kuningatar uhkaa niitä.") : null;
        F.push({ id: b.id, own: cap ? null : own, cap: cap || many, hold: cap ? 3.8 : 1, code: b.id ? ["free", "push"] : [] });
        if (b.id === 2) F.push({ id: 1, back: 2, cap: t("The search goes back to the board above, where column 3 is still free.", "Haku palaa yläpuolella olevaan ruudukkoon. Siellä sarake 3 on vielä vapaa."), hold: 3, code: ["pop"] });
      }
      F.push({ all: true, end: true, hold: 5, cap: t("There are 4 · 4 · 4 · 4 = 256 ways to put one queen into each row. Because of the red ends, the search has visited only **17 boards**.", "Jokaiselle riville voi sijoittaa yhden kuningattaren 4 · 4 · 4 · 4 = 256 tavalla. Punaisten päiden ansiosta haku kävi läpi vain **17 ruudukkoa**.") });
      return F;
    }
    function drawSmall(f, instant) {
      const L = [], { id, back, all: whole } = f, last = whole ? FOUR.length - 1 : back ?? id, way = whole ? [] : wayTo(FOUR, id), on = new Set(way);
      const slot = (b, column) => spot(b)[0] + CELL * (column - 1.5);
      if (!phone) range(5, (k) => { if (whole || k <= FOUR[id].columns.length || FOUR.slice(0, last + 1).some((b) => b.columns.length === k)) L.push({ k: `t${k}`, t: "text", x: 14, y: 36 + 84 * k, s: plural(k, t("queen", "kuningatar"), t("queens", "kuningatarta")), a: "start", f: 12.5 }); });
      for (const b of FOUR) {
        if (b.id > last) break;
        const [x, y] = spot(b), k = b.columns.length, win = k === 4, now = b.id === id, lit = on.has(b.id), pale = !whole && !lit && !win, o = pale ? 0.42 : 1, up = b.parent >= 0 ? FOUR[b.parent] : null, from = up ? [slot(up, b.columns[k - 1]), spot(up)[1] + S / 2] : [x, y];
        if (up) L.push({ k: `e${b.id}`, t: "line", x: from[0], y: from[1] + 2, x2: x, y2: y - S / 2 - 1, c: lit ? "is-cur is-bold is-flow" : win && whole ? "is-ok" : "is-c7", o: lit || (win && whole) ? 1 : pale ? 0.45 : 0.75, g: lit ? 0.25 : 0, start: from, time: 0.3 });
        // The columns of the next row that the search has tried so far and that aren't free.
        const until = !lit || whole ? 4 : now && !back ? (b.kids.length ? FOUR[b.kids[0]].columns[k] : 4) : now ? FOUR[back].columns[k] + 1 : FOUR[way[k + 1]].columns[k];
        b.dead.filter((c) => c < until).forEach((c, i) => L.push({ k: `d${b.id}-${c}l`, t: "line", x: slot(b, c), y: y + S / 2 + 2, x2: slot(b, c), y2: y + S / 2 + 9, c: "is-bad", o }, { k: `d${b.id}-${c}`, t: "dot", x: slot(b, c), y: y + S / 2 + 11, r: phone ? 3.2 : 3.6, c: "is-bad is-f", g: now ? 0.15 : 0, z: 0.4, o, delay: now && !instant ? 0.3 + 0.07 * i : 0 }));
        const grow = up ? { start: [...from, 8, 8], time: 0.35 } : {}, corner = [x - S / 2, y - S / 2];
        L.push({ k: `b${b.id}`, t: "cell", x, y, w: S + 5, h: S + 5, r: 7, c: `is-pick ${win ? "is-ok" : lit ? "is-cur" : ""}`, g: now ? 0.3 : win ? 0.12 : 0, z: now ? 1 : 0.5, o, ...grow, say: k ? t(`board with queens in the columns ${b.columns.join(", ")}`, `ruudukko, jossa kuningattaret ovat sarakkeissa ${b.columns.join(", ")}`) : t("empty board", "tyhjä ruudukko") });
        L.push({ k: `g${b.id}`, t: "path", d: range(16).filter((i) => (Math.floor(i / 4) + i) % 2).map((i) => `M${corner[0] + CELL * (i % 4)} ${corner[1] + CELL * Math.floor(i / 4)}h${CELL}v${CELL}h${-CELL}Z`).join(""), c: "is-c7 is-fill", o: 1.2 * o, delay: instant ? 0 : up && now ? 0.25 : 0 });
        b.columns.forEach((c, row) => L.push({ k: `q${b.id}-${row}`, t: "dot", x: corner[0] + CELL * (c + 0.5), y: corner[1] + CELL * (row + 0.5), r: 0.34 * CELL, c: "is-c3 is-f", g: now && row === k - 1 ? 0.3 : 0.02, z: 0.9, o, ...(up ? { start: from, time: 0.35 } : {}) }));
      }
      all.set({ ends: [] }); seen.set({ ends: [] });
      board.draw(L, instant);
      list([[t("boards", "ruudukoita"), last + 1], [t("solutions", "ratkaisuja"), solved(FOUR, last, 4), "is-ok"]]);
    }

    /* ---- a larger board */
    const BIG = phone ? [104, 12, 236] : [64, 18, 318], [TX, TY, TW, TH] = phone ? [14, 292, 402, 196] : [456, 24, 388, 330];
    const inTree = (columns, m) => { let a = 0, w = 1; for (const c of columns) { w /= m; a += c * w; } return [TX + TW * (a + w / 2), TY + (TH * columns.length) / m]; };
    function large() {
      const B = treeOf(n), N = B.length, F = [], ways = n ** n, first = B.findIndex((b) => b.columns.length === n), pick = new Set([...range(12), first, N - 1]), every = Math.ceil(N / 210);
      for (let i = 12; i < N; i += every) pick.add(i);
      const ids = [...pick].filter((i) => i < N).sort((a, b) => a - b), rest = Math.max(0.09, Math.min(0.3, 18 / ids.length));
      ids.forEach((id, i) => F.push({ large: true, id, hold: id === first ? 3.4 : i ? (i < 12 ? 0.5 : rest) : 5, code: id ? ["free", "push"] : [], cap: !id ? t("The grey tree has a place for every way to put one queen into each row. As soon as two queens can reach each other, the search leaves out everything below.", "Harmaassa puussa on paikka jokaiselle tavalle sijoittaa joka riville yksi kuningatar. Haku jättää osan väliin heti, kun kaksi kuningatarta uhkaa toisiaan.") : id === first ? t(`After ${comma(first + 1)} boards, the search has found the first **solution**.`, `Haku on löytänyt ensimmäisen **ratkaisun** käytyään läpi ${comma(first + 1)} ruudukkoa.`) : t("The queens in the upper rows rarely move, whereas the ones below them move all the time.", "Ylimpien rivien kuningattaret siirtyvät harvoin ja alempien rivien kuningattaret usein.") }));
      Object.assign(F[F.length - 1], { hold: 5, end: true, best: B.findLastIndex((b) => b.columns.length === n), code: [], cap: t(`There are ${comma(ways)} ways to put one queen into each row. The search has visited only **${comma(N)} boards**, leaving out the grey parts of the tree.`, `Jokaiselle riville voi sijoittaa yhden kuningattaren ${comma(ways)} tavalla. Haku kävi läpi vain **${comma(N)} ruudukkoa** ja jätti väliin puun harmaat osat.`) });
      // The upper levels of the tree of all boards, whose lower levels are so narrow that each of them is a straight line,
      // and the lines of the boards that the search visits.
      const E = [], ends = [], kind = [], from = [], to = [];
      let level = [[]];
      for (let k = 1; n ** k <= 800; k++) { const down = []; for (const c of level) for (let x = 0; x < n; x++) { down.push([...c, x]); E.push(...inTree(c, n), ...inTree([...c, x], n)); } level = down; }
      for (const c of level) { const [x, y] = inTree(c, n); E.push(x, y, x, TY + TH); }
      B.forEach((b) => { if (b.parent < 0) return; ends.push(...inTree(B[b.parent].columns, n), ...inTree(b.columns, n)); kind.push(b.columns.length === n ? 1 : 0); from.push(b.id / N); to.push((b.id + 0.7) / N); });
      F.lines = { all: { ends: E }, seen: { ends, kind, from, to } };
      return F;
    }
    let shown = null;
    function drawLarge(f, instant) {
      const { id, end, best } = f, F = player ? player.frames : null, L = [], B = treeOf(n), b = B[best ?? id], k = b.columns.length, win = k === n, [x, y, side] = BIG, q = side / n, at = (row, column) => [x + q * (column + 0.5), y + q * (row + 0.5)];
      const { lines } = F && F.lines ? F : { lines: null };
      if (lines && shown !== lines) { shown = lines; all.set(lines.all); seen.set(lines.seen); board.clock(0); }
      board.clock(end ? 1.05 : (id + 1) / B.length, instant || end ? 0 : 0.09);
      const dead = new Set(b.dead);
      range(n, (row) => range(n, (column) => { const [a, c] = at(row, column), red = row === k && dead.has(column), here = b.columns[row] === column; L.push({ k: `c${row}-${column}`, t: "cell", x: a, y: c, w: q - 3, h: q - 3, r: 0.16 * q, c: win && here ? "is-ok" : red ? "is-bad" : (row + column) % 2 ? "is-c7" : "", o: red ? 0.8 : win && here ? 1 : (row + column) % 2 ? 0.55 : 0.9, g: 0, z: 0.3 }); }));
      range(n, (i) => L.push({ k: `r${i}`, t: "text", x: x - 7, y: y + q * (i + 0.5), s: String(i), a: "end", f: phone ? 11.5 : 13 }, { k: `s${i}`, t: "text", x: x + q * (i + 0.5), y: y + side + 13, s: String(i), f: phone ? 11.5 : 13 }));
      b.columns.forEach((column, row) => { const [a, c] = at(row, column); L.push(...crown(`q${row}`, a, c + 0.02 * q, 0.52 * q, "is-c3", { z: 1.1, g: 0.1 })); });
      wayTo(B, id).slice(1).forEach((j, i) => { if (end) return; const [x1, y1] = inTree(B[B[j].parent].columns, n), [x2, y2] = inTree(B[j].columns, n); L.push({ k: `w${i}`, t: "line", x: x1, y: y1, x2, y2, c: `${win ? "is-ok" : "is-cur"} is-bold`, g: 0.3 }); });
      if (!end) { const [a, c] = inTree(b.columns, n); L.push({ k: "now", t: "dot", x: a, y: c, r: 5, c: `${win ? "is-ok" : "is-cur"} is-f`, g: 0.3 }); }
      board.draw(L, instant);
      list([[t("boards", "ruudukoita"), comma(id + 1)], [phone ? t("ways", "tapoja") : t("ways with one queen in each row", "tapoja, joissa joka rivillä on kuningatar"), comma(n ** n)], [t("solutions", "ratkaisuja"), solved(B, id, n), "is-ok"]]);
    }

    function draw(f, instant) {
      if (f.large) drawLarge(f, instant); else { shown = null; drawSmall(f, instant); }
      program.set(...(f.code || []));
      ui.setCaption(f.own && player && !player.playing ? f.own : f.cap);
    }
    player = film(fig, small(), 1000, draw);
    const size = tools(ui).slider(t("Size of the board", "Ruudukon koko"), { min: 5, max: 8, value: n, format: (v) => `${v} × ${v}` }, (v) => { n = v; if (view === "large") swap(player, large()); });
    function show() { size.el.hidden = view !== "large"; board.size(W, view === "large" && phone ? TALL : H); }
    show();
    board.pick((key) => { const id = +key.slice(1); player.touched = true; player.pause(); player.go(player.frames.findIndex((f) => f.id === id && f.back == null)); });
    player.playWhenVisible();
  }

  V.register("queens", (fig, { mode }) => (mode === "search" ? queensSearch : queens)(fig));

  /* ------------------------------------------------------------------- expression-tree
     Each number and each operator falls out of the text into the tree, so a node is always below its place in the text, and
     the part of the text above a subtree is the part that it stands for. An operator has to wait in the text until its right
     side is complete. Then the values go up to the root. */
  V.register("expression-tree", (fig) => {
    const EXAMPLES = ["2 * (3 + 4) - 10 / 5", "10 - 4 - 3", "2 * 3 + 4", "2 * (3 + 4)"];
    const ui = V.frame(fig, { title: t("From a formula to a tree", "Miten lausekkeesta tulee puu?") });
    const phone = fig.clientWidth < 560, W = phone ? 430 : 860, H = phone ? 366 : 410, MOST = phone ? 13 : 15, [LOW, CHAR, GAP, TALL, FONT] = phone ? [27, 9.6, 4, 36, 17] : [44, 12.5, 8, 44, 22], ROW = phone ? 30 : 36, TOP = phone ? 98 : 118;
    const board = new Board(ui, W, H, { min: phone ? 340 : 640 }), pool = new Pool(board, ["var(--vz-c5)"], { width: phone ? 54 : 78 });
    let player = null, P = null, fits = true;      // P is the formula on the stage. The text in the field can be too long for it.

    /* The parser of the chapter, with one method for each of its three rules. It also notes each step. If something is
       missing in the text, it puts a question mark there and goes on, so the reader sees the gap in the tree too. */
    class Reader {
      constructor(text) {
        this.T = (text.match(/[\d.]+|[-+*/()]/g) || []).map((q) => ({ s: q, kind: /[\d.]/.test(q) ? "number" : /[()]/.test(q) ? q : "operator" }));
        Object.assign(this, { at: 0, steps: [], nodes: new Map(), wrong: null });
        let open = 0;
        for (const q of this.T) {
          if (q.kind === "(") open++;
          if (q.kind === ")" && --open < 0) { open = 0; q.bad = q.extra = true; }
          if (q.kind === "number" && !/^(\d+\.?\d*|\.\d+)$/.test(q.s)) q.bad = true;
        }
      }
      next() { while (this.T[this.at] && this.T[this.at].extra) { this.blame("extra"); this.at++; } return this.T[this.at]; }
      see(kind, ...symbols) { const q = this.next(); return !!q && q.kind === kind && (!symbols.length || symbols.includes(q.s)); }
      blame(why) { if (!this.wrong) this.wrong = { why, at: this.at, before: (this.T[this.at] || {}).s }; }
      gap(s, kind, why) { this.next(); this.blame(why); this.T.splice(this.at, 0, { s, kind, bad: true }); }
      read(type) { this.steps.push({ type, at: this.at }); return this.at++; }
      sum() { let left = this.product(); while (this.see("operator", "+", "-")) left = this.join(left, () => this.product()); return left; }
      product() {
        let left = this.factor();
        for (;;) {
          if (this.see("number") || this.see("(")) this.gap("?", "operator", "operator");
          if (!this.see("operator", "*", "/", "?")) return left;
          left = this.join(left, () => this.factor());
        }
      }
      factor() {
        if (this.see("(")) {
          const from = this.read("open"), part = this.sum();
          if (!this.see(")")) this.gap(")", ")", "close");
          part.outer = [from, this.read("close")];
          return part;
        }
        if (!this.see("number")) this.gap("?", "number", "number");
        if (this.T[this.at].bad && this.T[this.at].s !== "?") this.blame("form");
        const v = this.read("number");
        return this.keep({ v, s: this.T[v].s, parts: [], range: [v, v], value: parseFloat(this.T[v].s) });
      }
      join(left, rest) {
        const v = this.read("operator");
        if (left.parts.length) this.steps[this.steps.length - 1].left = left.outer || left.range;
        const right = rest(), a = left.value, b = right.value, s = this.T[v].s, end = (q, i) => (q.outer || q.range)[i];
        this.steps.push({ type: "build", at: v });
        return this.keep({ v, s, parts: [left.v, right.v], range: [end(left, 0), end(right, 1)], value: s === "+" ? a + b : s === "-" ? a - b : s === "*" ? a * b : s === "/" ? a / b : NaN });
      }
      keep(node) { this.nodes.set(node.v, node); return node; }
    }
    // A value with at most three decimals. A very large one is written like 3.3e9.
    const show = (x) => (Number.isNaN(x) ? "nan" : Math.abs(x) === Infinity ? (x > 0 ? "inf" : "−inf") : Math.abs(x) >= 1e7 ? x.toExponential(1).replace("+", "").replace("-", "−").replace(".", t(".", ",")) : num(+x.toFixed(3)).replace(".", t(".", ",")));
    const exact = (x) => !Number.isFinite(x) || (Math.abs(x) < 1e7 && Math.abs(x - +x.toFixed(3)) < 1e-9);
    const width = (s) => Math.max(LOW, CHAR * s.length + (phone ? 10 : 18));

    function plant(text) {
      const R = new Reader(text), root = R.sum().v;
      R.next();
      const { T, nodes } = R, depth = new Map([[root, 0]]), up = new Map();
      (function go(v) { nodes.get(v).parts.forEach((u) => { depth.set(u, depth.get(v) + 1); up.set(u, v); go(u); }); })(root);
      const sizes = T.map((q) => width(q.s)), total = sizes.reduce((a, b) => a + b + GAP, -GAP), k = Math.min(phone ? 1.1 : 1.2, (W - 24) / total), tall = Math.max(...depth.values()), gap = Math.min(phone ? 78 : 92, (H - TOP - (phone ? 34 : 46)) / Math.max(1, tall)), r = Math.min(phone ? 17 : 23, 0.4 * gap);
      let x = (W - k * total) / 2;
      const X = sizes.map((w) => { const mid = x + (k * w) / 2; x += k * (w + GAP); return mid; });
      const order = [];
      (function go(v) { nodes.get(v).parts.forEach(go); if (nodes.get(v).parts.length) order.push(v); })(root);      // the order in which `evaluate` finishes
      return { R, T, root, nodes, depth, up, k, r, X, sizes: sizes.map((w) => k * w), order, wrong: R.wrong, place: (v) => [X[v], TOP + gap * depth.get(v)] };
    }
    const part = ([a, b]) => { const out = P.T.slice(a, b + 1).map((q) => q.s); return out.join(" ").replace(/\( /g, "(").replace(/ \)/g, ")"); };
    const sentence = (v) => { const { s, parts, value } = P.nodes.get(v), [a, b] = parts.map((u) => show(P.nodes.get(u).value)); return nb(`${a} ${s === "-" ? "−" : s} ${b[0] === "−" ? `(${b})` : b} ${exact(value) ? "=" : "≈"} **${show(value)}**`); };

    // The steps of the film: the parser reads the text, and then the values go up.
    function run() {
      const { R, T, nodes, order, root, wrong } = P, F = [], have = new Set(), waits = [], values = new Set(), told = new Set();
      const once = (key, cap) => { if (told.has(key)) return null; told.add(key); return cap; };
      const step = (cap, more) => F.push({ have: new Set(have), waits: waits.slice(), values: new Set(values), cap: cap || t("As the program reads on, the tree grows **from the bottom to the top**.", "Ohjelma lukee eteenpäin, ja puu kasvaa **alhaalta ylöspäin**."), hold: cap ? 3.2 : 1.1, ...more });
      R.steps.forEach(({ type, at, left }, i) => {
        const s = T[at].s, next = R.steps[i + 1];
        if (type === "operator") waits.push(at);
        if (type === "number") have.add(at);
        if (type === "build") { waits.splice(waits.indexOf(at), 1); have.add(at); }
        step(type === "number" ? once("number", t("The program reads the formula from left to right. Every number becomes a **leaf** of the tree.", "Ohjelma lukee lausekkeen vasemmalta oikealle. Luvusta tulee puun **lehti**."))
          : type === "open" ? once("open", t("The part inside the parentheses is a formula of its own, which the program reads in the same way.", "Sulkeiden sisällä on oma lausekkeensa, ja ohjelma lukee sen samalla tavalla."))
            : type === "close" ? once("close", next && next.type === "build" ? t(`The part inside the parentheses is complete. This gives the \`${T[next.at].s}\` both of its sides.`, `Sulkeiden sisällä oleva osa on valmis, joten nyt operaattorilla \`${T[next.at].s}\` on molemmat puolensa.`) : t("The part inside the parentheses is complete.", "Sulkeiden sisällä oleva osa on valmis."))
              : type === "build" ? once("build", t(`Now both sides of the \`${s}\` are complete, so it becomes a node with two children.`, `Nyt operaattorin \`${s}\` molemmat puolet ovat valmiit, joten siitä tulee solmu, jolla on kaksi lasta.`))
                : left ? once("left", t(`The part \`${part(left)}\` is complete and becomes the **left side** of the \`${s}\`.`, `Osa \`${part(left)}\` on valmis, ja siitä tulee operaattorin \`${s}\` **vasen puoli**.`)) : once("wait", t("An operator has to **wait** until its right side is complete.", "Operaattori joutuu **odottamaan**, kunnes sen oikea puoli on valmis.")), { now: type === "build" ? null : at, fresh: at });
      });
      if (wrong) { step(trouble(wrong), { end: true, hold: 5 }); return F; }
      order.forEach((v, i) => {
        values.add(v);
        step(v === root ? t(`The root has the value of the whole formula: ${sentence(v)}.`, `Juurella on koko lausekkeen arvo: ${sentence(v)}.`) : i ? t(`For the next node, we get the value ${sentence(v)}.`, `Seuraavan solmun arvo on ${sentence(v)}.`) : t(`The value of a node depends only on its two children. Here it's ${sentence(v)}.`, `Solmun arvo riippuu vain sen kahdesta lapsesta. Tässä se on ${sentence(v)}.`), { calc: v, hold: i && v !== root ? 2.4 : 3.2 });
      });
      const last = F[F.length - 1];
      F.push({ ...last, now: null, fresh: null, calc: null, end: true, hold: 5, cap: Math.abs(nodes.get(root).value) < Infinity ? t(`The value of the formula is **${show(nodes.get(root).value)}**. You can point at any node to see which part of the text belongs to it.`, `Lausekkeen arvo on **${show(nodes.get(root).value)}**. Kun osoitat solmua, näet siihen kuuluvan osan tekstistä.`)
        : t("Here something is divided by 0. In C++, this gives `inf` or `nan`, whereas in Python it's an error.", "Tässä jaetaan nollalla. C++:ssa tulos on `inf` tai `nan`, ja Pythonissa tästä tulee virhe.") });
      return F;
    }
    function trouble({ why, before }) {
      if (!P.T.some((q) => q.s !== "?")) return t("The formula is empty. It can contain numbers, the operators `+`, `-`, `*` and `/`, and parentheses.", "Lauseke on tyhjä. Siinä voi olla lukuja, operaattorit `+`, `-`, `*` ja `/` sekä sulkeita.");
      if (why === "number") return before ? t(`Before the \`${before}\`, a number is missing.`, `Merkin \`${before}\` edestä puuttuu luku.`) : t("At the end, a number is missing.", "Lopusta puuttuu luku.");
      if (why === "operator") return t(`Before the \`${before}\`, an operator is missing.`, `Merkinnän \`${before}\` edestä puuttuu operaattori.`);
      if (why === "close") return t("One opening parenthesis has no closing one.", "Yhdeltä alkavalta sulkeelta puuttuu loppuva sulje.");
      if (why === "extra") return t("One closing parenthesis has no opening one.", "Yhdeltä loppuvalta sulkeelta puuttuu alkava sulje.");
      return t(`This isn't a number: \`${before}\`.`, `Tämä ei ole luku: \`${before}\`.`);
    }

    // The letter * is small and stands high in its line, so it's a larger text of its own in the middle of the shape.
    const star = (q) => (q.s !== "*" ? [q] : [{ ...q, s: "" }, { k: `${q.k}s`, t: "text", x: q.x, y: q.y + 0.4 * q.f, s: "*", f: 1.75 * q.f, c: /is-f/.test(q.c) ? "is-on-fill" : "is-strong", o: q.o, z: q.z, ...(q.start ? { start: [q.start[0], q.start[1] + 0.4 * q.f] } : {}) }]);

    function draw(f, instant) {
      const L = [], { have, waits, values, now, fresh, calc, end, own } = f, { T, X, sizes, nodes, up, root, r, k, place } = P, wait = (x) => (instant ? 0 : x), all = end || own != null, leafH = Math.min(TALL, 2 * r), lit = own != null ? nodes.get(own).range : calc != null ? nodes.get(calc).range : null;
      // The text.
      T.forEach((q, i) => {
        const inside = lit && i >= lit[0] && i <= lit[1], read = have.has(i) || (now != null && i < now) || now == null, paren = q.kind === "(" || q.kind === ")";
        const c = q.bad ? "is-bad" : i === now ? "is-cur is-f" : waits.includes(i) ? "is-c0" : inside ? (own != null ? "is-cur" : "is-c1") : "";
        L.push(...star({ k: `t${i}`, t: "cell", x: X[i], y: ROW, w: sizes[i], h: k * TALL, r: 9, s: q.s === "-" ? "−" : q.s, f: k * FONT, c, g: i === now ? 0.25 : q.bad ? 0.1 : 0, z: i === now ? 1 : 0.4, o: c || all || calc != null ? (paren && !c ? 0.6 : lit && !inside ? 0.45 : 1) : read ? 0.4 : 1 }));
      });
      // The tree.
      const low = (v) => (nodes.get(v).parts.length ? r : leafH / 2);
      pool.set(own == null ? [] : (function go(v) { return nodes.get(v).parts.flatMap((u) => [[...place(v), ...place(u), 0, P.depth.get(v), P.depth.get(u)], ...go(u)]); })(own).concat([[...place(own), ...place(own), 0, 0, 0]]));
      if (own != null) { board.clock(P.depth.get(own)); board.clock(20, instant ? 0 : 1.2); }
      for (const v of have) nodes.get(v).parts.forEach((u) => {
        const [x, y] = place(v), [x2, y2] = place(u), d = Math.hypot(x2 - x, y2 - y), up1 = low(u) + 2, hot = v === calc;
        const a = { x: x + ((x2 - x) * (r + 1)) / d, y: y + ((y2 - y) * (r + 1)) / d }, b = nodes.get(u).parts.length ? { x2: x2 - ((x2 - x) * up1) / d, y2: y2 - ((y2 - y) * up1) / d } : { x2: x2 - (Math.sign(x2 - x) * Math.min(sizes[u] / 2 - 6, Math.abs(((x2 - x) / (y2 - y)) * up1))), y2: y2 - up1 };
        L.push({ k: `e${u}`, t: "line", ...a, ...b, c: hot ? "is-c1 is-bold" : "is-c7", o: hot ? 1 : 0.75, g: hot ? 0.2 : 0, ...(v === fresh ? { start: [x, y], delay: wait(0.3), time: 0.35 } : {}) });
      });
      for (const v of have) {
        const q = nodes.get(v), [x, y] = place(v), op = q.parts.length > 0, bad = T[v].bad, c = bad ? "is-bad" : v === calc ? "is-cur is-f" : v === own ? "is-cur is-f" : op ? "is-c0" : "", drop = v === fresh ? { start: op ? [X[v], ROW] : [X[v], ROW, sizes[v], k * TALL] } : {}, common = { k: `n${v}`, x, y, s: q.s === "-" ? "−" : q.s, c: `is-pick ${c}`, g: v === calc || v === own ? 0.25 : 0, z: 0.8, say: part(q.range), ...drop };
        L.push(...(op ? star({ ...common, t: "dot", r, f: 1.15 * r }) : [{ ...common, t: "cell", w: Math.max(sizes[v], 2 * r), h: leafH, r: 9, f: Math.min(k * FONT, 0.95 * r) }]));
      }
      // The values of the operators. In the present step, the values of the children go up to their parent.
      const fz = Math.max(12.5, Math.min(17, 0.75 * r)), box = (s) => Math.max(1.5 * fz + 6, 0.62 * fz * s.length + 13);
      for (const v of values) {
        const s = show(nodes.get(v).value), [x, y] = place(v), p = up.get(v), side = p != null && place(p)[0] > x ? -1 : 1, w = box(s);
        L.push({ k: `v${v}`, t: "cell", x: x + side * (0.62 * r + w / 2), y: y - 0.95 * r, w, h: 1.62 * fz, r: 8, s, f: fz, c: `${!Number.isFinite(nodes.get(v).value) ? "is-bad" : v === root ? "is-ok" : "is-c1"} is-f`, g: v === root && end ? 0.25 : 0.06, z: 1.5, ...(v === calc ? { start: [x, y], delay: wait(0.65) } : {}) });
      }
      if (calc != null) nodes.get(calc).parts.forEach((u) => {
        const s = show(nodes.get(u).value), [x, y] = place(calc), [x2, y2] = place(u), d = Math.hypot(x2 - x, y2 - y), ux = (x2 - x) / d, uy = (y2 - y) / d, w = box(s), far = Math.min(0.5 * d, r + 6 + Math.abs(ux) * (w / 2) + Math.abs(uy) * 0.75 * fz);
        L.push({ k: `b${u}`, t: "cell", x: x + ux * far, y: y + uy * far, w, h: 1.5 * fz, r: 0.75 * fz, s, f: 0.94 * fz, c: "is-c1 is-f", g: 0.2, z: 1.6, start: [x2, y2], time: 0.6, ease: "io" });
      });
      board.draw(L, instant);
      ui.setCaption(f.cap);
    }

    function point(v) {
      const q = P.nodes.get(v), last = player.frames[player.frames.length - 1], bad = P.wrong, leaf = !q.parts.length;
      player.touched = true;
      player.pause();
      draw({ ...last, calc: null, own: v, cap: leaf && P.T[v].bad ? (q.s === "?" ? t("Here a number is missing.", "Tästä puuttuu luku.") : t(`This isn't a number: \`${q.s}\`.`, `Tämä ei ole luku: \`${q.s}\`.`)) : leaf ? t("Every number is a **leaf**, since it has no parts of its own.", "Jokainen luku on **lehti**, koska sillä ei ole omia osia.") : v === P.root && !bad ? t(`The root stands for the whole formula, whose value is **${show(q.value)}**.`, `Juuri vastaa koko lauseketta, ja sen arvo on **${show(q.value)}**.`) : bad ? t(`This subtree stands for the part \`${part(q.range)}\`.`, `Tämä alipuu vastaa osaa \`${part(q.range)}\`.`) : t(`This subtree stands for the part \`${part(q.range)}\`, whose value is **${show(q.value)}**.`, `Tämä alipuu vastaa osaa \`${part(q.range)}\`, ja sen arvo on **${show(q.value)}**.`) }, false);
    }

    P = plant(EXAMPLES[0]);
    const first = () => { const F = run(), last = F[F.length - 1]; return [{ ...last, paper: true, hold: 4.6, cap: t(`The numbers are the leaves of the tree. At the root, we find the value of the whole formula: **${show(P.nodes.get(P.root).value)}**.`, `Luvut ovat puun lehdet, ja juurella on koko lausekkeen arvo: **${show(P.nodes.get(P.root).value)}**.`) }, ...F]; };
    player = film(fig, first(), 1000, draw);
    const X = tools(ui), clean = (v) => v.replace(/[×·]/g, "*").replace(/[÷:]/g, "/").replace(/[−–]/g, "-").replace(/,/g, ".").replace(/[^\d.+\-*/() ]/g, "");
    const field = X.text(t("Formula", "Lauseke"), { value: EXAMPLES[0], max: 32, width: phone ? 14.5 : 15, clean }, (text) => {
      examples.set(EXAMPLES.includes(text) ? text : "");
      const many = (text.match(/[\d.]+|[-+*/()]/g) || []);
      fits = many.length <= MOST && many.every((q) => q.length < 7);
      if (!fits) { player.touched = true; player.pause(); ui.setCaption(many.length > MOST ? t(`The figure has room for ${MOST} numbers, operators and parentheses.`, `Kuvaan mahtuu ${MOST} lukua, operaattoria ja suljetta.`) : t("This number is too long for the figure.", "Tämä luku on liian pitkä kuvaan.")); return; }
      P = plant(text);
      swap(player, run());
    });
    const examples = X.toggle("", EXAMPLES.map((q) => [q, q]), EXAMPLES[0], (text) => { field.set(text); fits = true; P = plant(text); replay(player, run()); });
    field.input.addEventListener("keydown", (e) => { if (e.key === "Enter" && fits) replay(player, run()); });
    pointed(board, player, (key) => point(+key.slice(1)));
    board.pick((key) => point(+key.slice(1)));
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ tree-depths
     Information flows in two directions in tree recursion: parameters (`depth`) travel DOWN from the root,
     and return values (`height`) travel UP from the leaves. Also shows `collect_depths` filling & sorting `depths`. */
  V.register("tree-depths", (fig) => {
    const phone = fig.clientWidth < 560, W = phone ? 430 : 820, H = phone ? 392 : 368;
    const { parent, name } = EXAMPLE, { kids, depth, height } = family(parent), N = parent.length;
    const subH = Array(N).fill(0);
    for (let v = N - 1; v >= 0; v--) subH[v] = kids[v].length ? 1 + Math.max(...kids[v].map((u) => subH[u])) : 0;
    let mode = "collect", player = null, picked = -1;
    const ui = V.frame(fig, {
      title: t("Down as a parameter, up as a return value", "Mikä kulkee alas ja mikä palaa ylös?"), split: true,
      tabs: [["collect", t("Collect depths", "Kerää syvyydet")], ["both", t("Down & up", "Alas ja ylös")]],
      tab: mode,
      onTab(k) { mode = k; picked = -1; program.show(k); replay(player, make()); },
    });
    const board = new Board(ui, W, H, { min: phone ? 340 : 600 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: {
        collect: `
void collect_depths(const Node& node, int depth, std::vector<int>& depths) {
    depths.push_back(depth);  §push
    for (const Node& child : node.children) {
        collect_depths(child, depth + 1, depths);  §down
    }
}
std::ranges::sort(depths);  §sort`,
        both: `
int walk(const Node& node, int depth) {  §down
    int h = 0;
    for (const Node& child : node.children) {
        h = std::max(h, walk(child, depth + 1) + 1);  §up
    }
    return h;  §up
}`,
      },
      python: {
        collect: `
def collect_depths(node, depth, depths):
    depths.append(depth)  §push
    for child in node.children:
        collect_depths(child, depth + 1, depths)  §down
depths.sort()  §sort`,
        both: `
def walk(node, depth):  §down
    h = 0
    for child in node.children:
        h = max(h, walk(child, depth + 1) + 1)  §up
    return h  §up`,
      },
    });
    const BOX = phone ? [78, 36, 306, 198] : [188, 48, 444, 224];
    const AT = places(parent, BOX), R = phone ? 20 : 25;
    const G = graph({ at: AT, edges: edgesOf(parent), r: R, f: phone ? 16 : 20, name: (v) => String(name[v]) });

    function make() {
      const F = [], seen = [], returned = [], list = [];
      (function dfs(v) {
        seen.push(v);
        list.push({ id: v, d: depth[v] });
        F.push({
          p: "down", v, from: parent[v], seen: seen.slice(), returned: returned.slice(), list: list.slice(),
          code: mode === "collect" ? (v ? ["down", "push"] : ["push"]) : ["down"],
          hold: v === 0 ? 2.4 : 1.25,
          cap: v === 0
            ? t("The call for the root gets the parameter `depth = 0`.", "Juurelle annetaan parametriksi `depth = 0`.")
            : t(`On the way **down**, every step adds 1 to the parameter \`depth\`.`, `Siirryttäessä **alas** solmusta ${name[parent[v]]} solmuun ${name[v]} parametri kasvaa yhdellä: \`depth = ${depth[v]}\`.`),
        });
        for (const u of kids[v]) dfs(u);
        returned.push(v);
        if (mode === "both") {
          F.push({
            p: "up", v, to: parent[v], seen: seen.slice(), returned: returned.slice(), list: list.slice(),
            code: ["up"], hold: 1.2,
            cap: parent[v] >= 0
              ? t(`On the way back **up**, every node returns the height of its subtree to its parent.`, `Solmu ${name[v]} palauttaa alipuunsa korkeuden **${subH[v]}** **ylös** vanhemmalle ${name[parent[v]]}.`)
              : t(`From the results of its children, the root gets the height of the whole tree, which is **${height}**.`, `Juuri saa kaikki paluuarvot, ja puun korkeus on **${height}**.`),
          });
        }
      })(0);
      if (mode === "collect") {
        const sorted = [...list].sort((a, b) => a.d - b.d || a.id - b.id);
        F.push({
          p: "sort", v: -1, seen: seen.slice(), returned: returned.slice(), list: sorted,
          code: ["sort"], paper: true, hold: 4.5,
          cap: t("Every call has added its depth to the same list `depths`, which is sorted at the end. You can click on any node to see its values.", "Kaikki kutsut lisäsivät samaan `depths`-listaan, ja järjestäminen antaa **`[0, 1, 1, 1, 2, 2, 2]`**. Klikkaa solmua tutkiaksesi sitä."),
        });
      } else {
        F[F.length - 1].paper = true;
      }
      return F;
    }

    function draw(f, instant) {
      const L = [], seen = new Set(f.seen), ret = new Set(f.returned), focus = picked >= 0 ? picked : f.v;
      const LEVEL = ["is-c5", "is-c1", "is-c6"];
      // Faint horizontal depth guides (clear of node depth badges on the left)
      const gLeft = BOX[0] - R - (phone ? 26 : 32), gRight = BOX[0] + BOX[2] + R + (phone ? 26 : 32);
      for (let d = 0; d <= height; d++) {
        const y = BOX[1] + (BOX[3] * d) / Math.max(1.6, height);
        L.push({ k: `dl${d}`, t: "line", x: gLeft, y, x2: gRight, y2: y, c: "is-c7 is-dash", o: 0.35, g: 0 });
        L.push({ k: `dt${d}`, t: "text", x: gLeft - 6, y, a: "end", s: `d=${d}`, f: 11.5, c: "is-code" });
      }
      L.push(...G.edges(() => ({ c: "is-c7", o: 0.65 })));
      if (f.p === "down" && f.from >= 0) {
        L.push(...G.way("dn", [f.from, f.v], { c: "is-cur is-wide is-flow", g: 0.3, time: 0.45 }));
      } else if (f.p === "up" && f.to >= 0) {
        L.push(...G.way("up", [f.v, f.to], { c: "is-c1 is-wide is-flow", g: 0.3, time: 0.45 }));
      }
      L.push(...G.nodes((v) => {
        const now = v === focus, on = seen.has(v);
        return { c: `is-pick ${now ? "is-cur is-f" : on ? LEVEL[depth[v]] : ""}`, g: now ? 0.3 : 0, z: now ? 0.9 : 0.45, say: t(`node ${name[v]}, depth ${depth[v]}, height ${subH[v]}`, `solmu ${name[v]}, syvyys ${depth[v]}`) };
      }));
      // Parameter pills (blue, left of node) and return pills (turquoise, right of node)
      for (let v = 0; v < N; v++) {
        const [x, y] = AT[v];
        if (seen.has(v)) {
          L.push({ k: `dp${v}`, t: "cell", x: x - R - 13, y: y - 10, w: 22, h: 20, r: 6, s: String(depth[v]), f: 12, c: "is-cur is-f", g: v === f.v && f.p === "down" ? 0.25 : 0.04, z: 0.8, start: parent[v] >= 0 ? AT[parent[v]] : [x, y - 24] });
        }
        if (mode === "both" && ret.has(v)) {
          L.push({ k: `hp${v}`, t: "cell", x: x + R + 13, y: y + 10, w: 22, h: 20, r: 6, s: String(subH[v]), f: 12, c: "is-c1 is-f", g: v === f.v && f.p === "up" ? 0.25 : 0.04, z: 0.8, start: [x, y + 24] });
        }
      }

      // Bottom/right `depths` list (in collect mode) or Legend (in both mode)
      if (mode === "collect") {
        const cw = phone ? 44 : 48, gap = 6, ly = phone ? 326 : 326, lx0 = (W - (N * cw + (N - 1) * gap)) / 2 + cw / 2;
        L.push({ k: "dn-lbl", t: "text", x: lx0 - cw / 2 - 12, y: ly, a: "end", s: "depths", f: 13.5, c: "is-code" });
        for (let i = 0; i < N; i++) L.push({ k: `ds${i}`, t: "cell", x: lx0 + i * (cw + gap), y: ly, w: cw, h: 36, r: 8, c: "is-slot" });
        f.list.forEach((item, i) => {
          L.push({ k: `dv${item.id}`, t: "cell", x: lx0 + i * (cw + gap), y: ly, w: cw - 4, h: 32, r: 7, s: String(item.d), f: 16, c: `${LEVEL[item.d]} is-f`, g: item.id === f.v ? 0.25 : 0.04, z: 0.6, start: AT[item.id], hop: 16, time: 0.55, ease: "io" });
        });
      } else {
        const ly = 326, lx1 = phone ? 28 : 196, lx2 = phone ? 28 : 444, ly2 = phone ? 358 : 326;
        L.push({ k: "leg1", t: "cell", x: lx1 + 12, y: ly, w: 24, h: 20, r: 6, s: "d", f: 12, c: "is-cur is-f" });
        L.push({ k: "leg1t", t: "text", x: lx1 + 32, y: ly, a: "start", s: t("parameter (flows down ↓)", "parametri (alas ↓)"), f: 13.5, c: "is-cur" });
        L.push({ k: "leg2", t: "cell", x: lx2 + 12, y: ly2, w: 24, h: 20, r: 6, s: "h", f: 12, c: "is-c1 is-f" });
        L.push({ k: "leg2t", t: "text", x: lx2 + 32, y: ly2, a: "start", s: t("return value (flows up ↑)", "paluuarvo (ylös ↑)"), f: 13.5, c: "is-c1" });
      }

      board.draw(L, instant);
      program.set(...(f.code || []));
      show(picked >= 0
        ? [[t("node", "solmu"), name[picked]], [t("depth ↓", "syvyys ↓"), depth[picked], "is-cur"], [t("height ↑", "korkeus ↑"), subH[picked]]]
        : [[t("visited", "käyty"), `${f.seen.length} / ${N}`], [t("max depth", "suurin syvyys"), height]]);
      ui.setCaption(picked >= 0 ? t(`Node **${name[picked]}** gets the depth ${depth[picked]} from above and returns the height ${subH[picked]} to its parent.`, `Solmu **${name[picked]}** saa ylhäältä arvon **depth = ${depth[picked]}** ja palauttaa korkeuden **${subH[picked]}**.`) : f.cap);
    }

    player = film(fig, make(), 1000, (f, instant) => { picked = -1; draw(f, instant); });
    board.pick((key) => { if (key[0] !== "n") return; picked = +key.slice(1); player.touched = true; player.pause(); draw(player.frames[player.i], false); });
    player.playWhenVisible();
  });
})();
