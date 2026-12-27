/* Figures for chapters 29 and 30: tries, radix trees and routing tables, and the indexes for places on a map. The
   algorithms are the ones of the chapters' C++ code: the insert of the adaptive radix tree, the search in a Node16,
   DIR-24-8 with shorter addresses, the build by key ranges, Morton and Hilbert keys, hexagons, the packed R-trees and
   their queries. They run in the browser each time the reader changes something. Times are measurements of the chapters. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame, reduced } = V;
  const { Board, Points, Lines, tools, rng, shuffle, ramp, facts, chart, curve, bracket, plural, comma, range } = V.kit;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // The same colour from strong (100) to pale (0), as the renderer wants it.
  const mix = (c, share, base = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${base})`;
  const KINDS = range(8, (i) => `var(--vz-c${i})`);
  const hex = (v) => v.toString(16).toUpperCase().padStart(2, "0");

  /* ============================================ chapter 29: one set of keys in three trees */
  register("art-insert", (fig) => {
    const W = 872, H = 382, KEYS = ["3A7F", "3A72", "3A90", "C105", "3A75", "3A7B", "3A70", "C1A0", "3AE4", "7000", "3A7D", "C1A9"], N = KEYS.length;
    const VIEWS = [["plain", "plain trie"], ["lazy", "lazy expansion"], ["art", "path compression, Node4/16"]];
    const LEAF = 24, WIDE = 144, SMALL = { 4: 56, 16: 160 };                  // bytes: a node with 16 pointers has a header of 16 bytes, as in art.hpp
    const LY = (d) => 82 + 65 * d, BASE = 354, PER = 0.125, TONE = ["is-c0", "is-c1", "is-c2", "is-c3"], WORDS = ["no", "one", "two", "three", "four"];
    const ui = frame(fig, { title: "Twelve keys in a trie" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);

    // Each leaf has its place from the start, in the order of the keys. So nothing has to move aside when a key arrives.
    const PLACE = {};
    let left = 48;
    for (const g of [["3A70", "3A72", "3A75", "3A7B", "3A7D", "3A7F"], ["3A90"], ["3AE4"], ["7000"], ["C105"], ["C1A0", "C1A9"]]) {
      const w = Math.max(76, 45 * g.length + 4);
      g.forEach((k, i) => { PLACE[k] = left + w / 2 + 45 * (i - (g.length - 1) / 2); });
      left += w;
    }
    const mid = (id) => { const x = KEYS.filter((k) => k.startsWith(id)).map((k) => PLACE[k]); return (Math.min(...x) + Math.max(...x)) / 2; };

    // The tree of some keys. The name of a node is the prefix of its keys, and `at` is the digit on which it branches.
    function build(view, keys) {
      const nodes = [], leaves = [];
      (function go(list, d, from) {
        if (list.length === 1 && (view !== "plain" || d === 4)) { leaves.push({ key: list[0], d, from }); return; }
        let at = d;
        if (view === "art") while (list.every((k) => k[at] === list[0][at])) at++;
        const kids = [...new Set(list.map((k) => k[at]))].sort(), id = list[0].slice(0, at), cap = view === "art" && kids.length <= 4 ? 4 : 16;
        nodes.push({ id, at, from, kids, cap, bytes: view === "art" ? SMALL[cap] : WIDE });
        for (const c of kids) go(list.filter((k) => k[at] === c), at + 1, { id, at, c });
      })(keys.slice().sort(), 0, null);
      return { nodes, leaves, bytes: nodes.reduce((a, v) => a + v.bytes, LEAF * keys.length), slots: nodes.reduce((a, v) => a + v.cap, 0), used: nodes.reduce((a, v) => a + v.kids.length, 0) };
    }
    let order = KEYS, view = "plain", trees, stack;
    function prepare() {
      trees = {}; stack = {};
      for (const [v] of VIEWS) {
        trees[v] = [null, ...range(N, (i) => build(v, order.slice(0, i + 1)))];
        stack[v] = [...new Set(trees[v].flatMap((t) => (t ? t.nodes.map((q) => q.id) : [])))];     // in the order in which the nodes were made
      }
    }
    prepare();

    // Where a node lies, and where its slots are. In a plain node, a digit is the number of its slot. A small node has a header, and its digits are sorted.
    function form(v, art) {
      const c = mid(v.id), y = LY(v.at), pitch = !art ? 4.25 : v.cap === 4 ? 18 : 13.4, head = art ? 38 : 0, w = head + v.cap * pitch + (art ? 3 : 0), x = c - w / 2;
      return { c, y, x, w, pitch, slot: (i) => x + head + pitch * (i + 0.5), of: (d) => x + head + pitch * ((art ? v.kids.indexOf(d) : parseInt(d, 16)) + 0.5) };
    }

    function draw(f, _, instant) {
      const { n, walk } = f, T = trees[f.view][n], art = f.view === "art", key = order[n - 1], list = [], lines = [], boxes = [], marks = [];
      const at = new Map(T.nodes.map((v) => [v.id, { v, ...form(v, art) }])), path = T.nodes.filter((v) => key.startsWith(v.id)), before = new Set(n > 1 ? trees[f.view][n - 1].nodes.map((v) => v.id) : []);
      const moves = walk && !instant, late = (j) => (moves ? 0.1 + 0.17 * j : 0), last = late(path.length), step = (id) => path.findIndex((v) => v.id === id);

      // The keys that wait, and the leaves. A key keeps its cell all the time.
      list.push({ k: "wait", t: "text", x: 0, y: 18, s: "keys", a: "start", c: "is-strong" });
      order.forEach((k, i) => {
        const x = 70 + 48.5 * i, leaf = i < n && T.leaves.find((q) => q.key === k), now = walk && i === n - 1, was = walk && n > 1 && trees[f.view][n - 1].leaves.find((q) => q.key === k), wait = leaf && (now || (was && was.d !== leaf.d)) ? last : 0;
        list.push({ k: `w${k}`, t: "cell", x, y: 18, w: 43, h: 24, r: 6, s: leaf ? k : "", c: "is-slot is-mono" });
        if (f.view === "plain") list.push({ k: `x${k}`, t: "cell", x: PLACE[k], y: LY(4), w: 42, h: 24, r: 6, c: "is-slot", o: 0.7 });
        marks.push({ k: `l${k}`, t: "cell", x: leaf ? PLACE[k] : x, y: leaf ? LY(leaf.d) : 18, w: 42, h: 24, r: 6, s: k, c: `is-mono ${now ? "is-cur is-f" : leaf ? "" : i === n ? "is-cur is-pick" : "is-pick"}`, say: `insert ${k} next`, delay: wait, time: wait && moves ? 0.55 : null, ease: "io", hop: now ? 26 : 0, g: now ? 0.3 : 0, z: now ? 0.7 : 0.2 });
      });

      // The nodes with their slots, and the line from a slot to its child.
      const top = T.nodes[0] || { id: key, at: 0 }, tx = T.nodes.length ? at.get(top.id).c : PLACE[key], ty = LY(top.at);
      list.push({ k: "root", t: "text", x: tx, y: ty - 35, s: "root", c: "is-strong", delay: last });
      lines.push({ k: "rootl", t: "line", x: tx, y: ty - 27, x2: tx, y2: ty - (T.nodes.length ? 13 : 14), c: "is-line", head: 7, delay: last });
      const link = (id, from, d, foot) => {
        const p = at.get(from.id), x = p.of(from.c), y = p.y + 11, x2 = T.leaves.some((q) => q.key === id) ? PLACE[id] : at.get(id).c, y2 = LY(d) - foot, q = [x2, y + 0.35 * (y2 - y)], j = step(from.id), hot = walk && key.startsWith(from.id + from.c);
        lines.push({ k: `e${id}`, t: "line", x, y, x2, y2, q, delay: before.has(id) || !moves ? 0 : late(j + 1), start: before.size ? [x, y] : undefined, o: 0.85 });
        if (hot) lines.push({ k: `p${n}${f.view}${id}`, t: "line", x, y, x2, y2, q, c: "is-cur is-bold", start: [x, y], time: moves ? 0.22 : null, ease: "lin", delay: late(j + 0.4), g: 0.3 });
        // The digits that this node skips lie on the line, each on the level where a plain trie has a node for it.
        if (art && id.length < 4) for (let s = from.id.length + 1; s < id.length; s++) {
          const u = (LY(s) - y) / (y2 - y), t = (Math.sqrt(0.49 + 1.2 * u) - 0.7) / 0.6;
          marks.push({ k: `u${id.slice(0, s)}-${id[s]}`, t: "cell", x: x2 + (1 - t) ** 2 * (x - x2), y: LY(s), w: 19, h: 19, r: 5, s: id[s], c: `is-mono ${TONE[s]}`, delay: before.has(id) ? 0 : last, g: 0 });
        }
      };
      T.nodes.forEach((v) => {
        const q = at.get(v.id), j = step(v.id), hot = walk && j >= 0, wait = hot ? late(j) : 0, h = art ? 26 : 20;
        boxes.push({ k: `f${v.id}`, t: "area", x: q.x - 3, y: q.y - h / 2, w: q.w + 6, h, r: 6, c: hot ? "is-cur" : "", delay: wait });
        if (art) boxes.push({ k: `h${v.id}`, t: "cell", x: q.x + 18, y: q.y, w: 33, h: 20, r: 5, s: v.id || "–", sub: `Node${v.cap}`, subAt: "above", c: `is-mono ${hot ? "is-cur" : "is-c7"}`, g: 0, delay: wait });
        for (let i = 0; i < v.cap; i++) if (art ? i >= v.kids.length : !v.kids.some((c) => parseInt(c, 16) === i)) boxes.push({ k: `o${v.id}-${i}`, t: "area", x: q.slot(i) - (art ? q.pitch / 2 - 1 : 1.6), y: q.y - (art ? 10 : 6.5), w: art ? q.pitch - 2 : 3.2, h: art ? 20 : 13, r: art ? 4 : 1, c: "bd-solid", tone: "var(--vz-edge)", o: art ? 0.38 : 0.62, delay: wait });
        for (const c of v.kids) {
          const on = hot && key[v.at] === c;
          boxes.push({ k: `u${v.id}-${c}`, t: "cell", x: q.of(c), y: q.y, w: art ? q.pitch - 1.6 : 4, h: art ? 20 : 13, r: art ? 4 : 1, s: art ? c : "", f: 11.5, c: `is-mono is-f ${on ? "is-cur" : TONE[v.at]}`, delay: wait, g: on ? 0.2 : 0 });
          if (on && !art) marks.push({ k: `c${n}${v.id}`, t: "cell", x: q.of(c), y: q.y + 20, w: 16, h: 16, r: 4.5, s: c, f: 11.5, c: "is-mono is-cur is-f", start: [q.of(c), q.y], delay: wait, g: 0, z: 0.3 });
        }
      });
      T.nodes.forEach((v) => { if (v.from) link(v.id, v.from, v.at, art ? 14 : 11); });
      T.leaves.forEach((q) => { if (q.from) link(q.key, q.from, q.d, 13); });
      range(4).forEach((d) => list.push({ k: `d${d}`, t: "text", x: 0, y: LY(d), s: `digit ${d}`, a: "start", c: TONE[d] }));

      // The memory of the three trees, with one block for each node and one for all leaves.
      list.push({ k: "bt", t: "text", x: 808, y: 18, s: "bytes", c: "is-strong" });
      VIEWS.forEach(([v], i) => {
        const x = 764 + 44 * i, on = v === f.view, Q = trees[v][n], low = LEAF * n * PER, o = on ? 1 : 0.45, wait = moves ? last + 0.35 : 0;
        let y = BASE - low;
        boxes.push({ k: `m${v}`, t: "cell", x, y: BASE - low / 2, w: 36, h: low - 1.2, r: 2, c: "is-c7 is-f", o, g: 0, z: 0, delay: wait });
        for (const id of stack[v]) {
          const q = Q.nodes.find((e) => e.id === id), h = q ? q.bytes * PER : 0;
          if (!q) continue;
          boxes.push({ k: `n${v}-${id}`, t: "cell", x, y: y - h / 2, w: 36, h: h - 1.6, r: 3, c: `${TONE[q.at]} is-f`, o, g: 0, z: 0, delay: wait, start: on ? [mid(id), LY(q.at), 70, 20] : [x, y - h / 2 - 30] });
          y -= h;
        }
        list.push({ k: `b${v}`, t: "text", x, y: y - 11, s: comma(Q.bytes), c: `is-num ${on ? "" : "is-c7"}`, f: 12, delay: wait, from: moves && n > 1 ? trees[v][n - 1].bytes : null, time: moves ? 0.4 : null }, { k: `v${v}`, t: "text", x, y: BASE + 13, s: v === "art" ? "ART" : v, c: on ? "is-strong" : "" });
      });
      board.draw([...lines, ...boxes, ...list, ...marks], instant);
      show([["inner nodes", T.nodes.length], ["slots in use", T.nodes.length ? `${T.used} of ${T.slots}` : "0"], ["bytes", comma(T.bytes)]]);
      ui.setCaption(f.cap);
    }

    // The caption of a step: what the walk of its key meets, with the whole explanation only for the first key of a kind.
    function say({ n, walk, view: v }, first) {
      const T = trees[v][n], P = trees.plain[n];
      if (!walk) return v === "plain" ? `In the plain trie, the twelve keys require **${T.nodes.length} nodes** with 16 slots each. Only ${T.used} of these ${T.slots} slots are in use.`
        : v === "lazy" ? `With **lazy expansion**, a key becomes a leaf as soon as it's the only one on its path. This leaves ${T.nodes.length} of the ${P.nodes.length} nodes.`
        : order === KEYS ? `**Path compression** also removes the nodes with a single child, which leaves ${T.nodes.length} nodes. With a small Node4 for up to 4 children, the tree takes up ${comma(T.bytes)} bytes rather than ${comma(P.bytes)}.`
        : "Although the keys came in another order, **the tree is the same**: a node exists exactly at the positions where the keys branch.";
      const key = order[n - 1];
      if (n === 1) return v === "plain" ? `Every node reads one digit of the key. The first key, **${key}**, therefore requires four nodes, all of them with a single child.` : `The first key, **${key}**, is still alone. The root simply points to its leaf, without any inner node.`;
      if (v === "plain") return "The next keys share the nodes of the digits that they have in common. New nodes are only necessary where a key leaves the paths of the others.";
      const old = trees[v][n - 1], path = T.nodes.filter((q) => key.startsWith(q.id)), fresh = path.filter((q) => !old.nodes.some((p) => p.id === q.id)).length, node = path[path.length - 1], c = key[node.at];
      const name = node.id ? `the node ${node.id}` : "the root", Name = name[0].toUpperCase() + name.slice(1);
      if (!fresh && old.nodes.find((q) => q.id === node.id).cap < node.cap) return `**Case 1, and the node is full.** ${Name} already has 4 children. It must grow into a Node16 before **${key}** can become its child.`;
      if (!fresh) return !first("child") ? `${v === "art" ? "**Case 1** again: " : ""}**${key}** becomes a new child of ${name}.` : v === "art" ? `**Case 1, a new child.** ${Name} has no child for ${c}, and **${key}** becomes a leaf there.` : `${Name} has no child for ${c}, and **${key}** becomes a leaf there${node.at < 3 ? ", without any nodes for the rest of its digits" : ""}.`;
      const below = v === "art" && old.nodes.find((q) => q.id.length > node.id.length && q.id.startsWith(node.id));
      if (below) return first("path") ? `**Case 3, a path splits.** All of the keys below the node ${below.id} start with ${below.id}, but **${key}** doesn't. A new Node4 above this node branches on digit ${node.at}, while the old node remains unchanged.` : `**Case 3** again: a new Node4 above the node ${below.id} branches on digit ${node.at}.`;
      const met = old.leaves.find((q) => q.key.startsWith(node.id)).key;
      if (v === "art") return first("leaf") ? `**Case 2, a leaf with another key.** The walk ends at the leaf ${met}. A new Node4 takes its place, branching on digit ${node.at}, the first one at which the two keys differ.` : `**Case 2** again: a new Node4 separates **${key}** from the leaf ${met}.`;
      if (fresh > 1 && first("leaf")) return `The walk ends at the leaf ${met}. Since both keys start with ${node.id}, they only separate after **${WORDS[fresh]} new nodes**, and only the last one has two children.`;
      return `${fresh > 1 ? WORDS[fresh][0].toUpperCase() + WORDS[fresh].slice(1) + " new nodes separate" : "One new node separates"} **${key}** from the leaf ${met}.`;
    }

    // Twelve inserts, and then what the tree needs. After the plain trie, the film goes on to the other two trees.
    function film(v) {
      const seen = new Set(), first = (what) => !seen.has(what) && !!seen.add(what);
      return [...range(N, (i) => ({ n: i + 1, view: v, walk: true, hold: i ? 1 : 1.5 })), ...VIEWS.filter(([q]) => q === v || v === "plain").map(([q]) => ({ n: N, view: q, hold: 2 }))].map((f) => ({ ...f, cap: say(f, first) }));
    }
    let T = null, soft = false;
    const player = new Player(fig, { frames: film(view), interval: 2200, apply(f, i, instant) { if (T) T.set(f.view); draw(f, i, instant && !soft); if (!soft) board.follow(f.walk ? PLACE[order[f.n - 1]] : W, instant); } });
    // Another film from the step i on. The shapes fly to it.
    function change(i) { soft = true; player.touched = true; player.i = i; player.setFrames(film(view), true); soft = false; }
    T = tools(ui);
    T.button("Another order", () => { order = shuffle(KEYS.slice(), Math.random); prepare(); change(0); if (!reduced.matches) player.play(); }, "is-primary");
    T.set = T.toggle("Tree", VIEWS, view, (v) => { view = v; change(Math.min(player.i, N)); }).set;
    board.pick((k) => { const { n } = player.frames[player.i], next = k.slice(1); order = [...order.slice(0, n), next, ...order.slice(n).filter((q) => q !== next)]; prepare(); change(player.i); player.go(player.i + 1); });
    player.playWhenVisible();
  });

  /* ------------------------------------------- the four kinds of nodes */
  register("art-nodes", (fig) => {
    const W = 872, H = 398, DX = 92, P = 5, ROW = 64, SHADES = 24;
    // The layout of each kind in bytes, as in art.hpp: a header of 16 bytes, then the key bytes or the index, then the pointers.
    const NODES = [{ name: "Node4", room: 4, bytes: 56, keys: 4, ptr: 24, y: 28 }, { name: "Node16", room: 16, bytes: 160, keys: 16, ptr: 32, y: 70 }, { name: "Node48", room: 48, bytes: 656, keys: 256, ptr: 272, y: 116 }, { name: "Node256", room: 256, bytes: 2064, keys: 0, ptr: 16, y: 202 }];
    const ui = frame(fig, { title: "The four kinds of nodes" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    const show = facts(ui.stage);
    const spot = (v, at) => [DX + P * ((at % ROW) + 0.5), v.y + P * (Math.floor(at / ROW) + 0.5)];
    const kind = (c) => NODES.findIndex((v) => c <= v.room), rate = (v, c) => v.bytes / c, num = (x) => (x < 100 ? String(+x.toFixed(1)) : comma(x));

    // Every point is a byte. The ground has all bytes of the four nodes, and the bytes in use fly from node to node above it.
    const ground = new Points(board, [0, 0, W, H], { palette: [mix(KINDS[7], 62), mix(KINDS[3], 34), mix(KINDS[5], 34)], size: 3.6, ground: true });
    const used = new Points(board, [0, 0, W, H], { palette: [...range(SHADES, (i) => ramp(i / (SHADES - 1)))], size: 4.4, arc: 0.12 });
    {
      const x = [], y = [], c = [];
      for (const v of NODES) for (let i = 0; i < v.bytes; i++) { const [a, b] = spot(v, i); x.push(a / W); y.push(b / H); c.push(i < 16 ? 0 : i < 16 + v.keys ? 1 : 2); }
      ground.set({ x, y, c });
    }

    // The bytes of the children in the order in which they come. A Node48 keeps the first 16 sorted, because a Node16 was copied into it.
    const BYTES = shuffle(range(256), rng(11)), first = BYTES.slice(0, 16).sort((a, b) => a - b), COLOR = BYTES.map((b) => Math.min(SHADES - 1, Math.floor((b / 256) * SHADES)));
    // The places of the key byte and of the pointer of child j in a node with c children.
    function places(c) {
      const t = kind(c), v = NODES[t], have = BYTES.slice(0, c), sorted = t < 2 ? have.slice().sort((a, b) => a - b) : null;
      return have.map((b, j) => {
        const at = t < 2 ? sorted.indexOf(b) : t === 3 ? b : j < 16 ? first.indexOf(b) : j;
        return { key: t < 2 ? 16 + at : t === 2 ? 16 + b : -1, ptr: v.ptr + 8 * at };
      });
    }

    const TX = chart({ k: "ax", x: 496, y: 62, w: 356, h: 262, xs: [2, 256], ys: [8, 1100], logx: true, logy: true, xt: [2, 4, 16, 48, 256], yt: [8, 32, 128, 512], xname: "children" });
    const teeth = NODES.flatMap((v, i) => [[i ? NODES[i - 1].room + 1 : 2, v], [v.room, v]]).map(([c, v]) => [TX.X(c), TX.Y(rate(v, c))]);
    let count = 0, was = -1;

    function draw(c, instant, quick) {
      const t = kind(c), v = NODES[t], at = places(c), list = [], x = [], y = [], col = [], size = [], delay = [], grown = was >= 0 && t !== was;
      for (let j = 0; j < 256; j++) for (let i = 0; i < 9; i++) {
        const q = at[j], off = q ? (i < 8 ? q.ptr + i : q.key) : 0, [a, b] = q && off >= 0 ? spot(v, off) : q ? spot(v, q.ptr) : [spot(NODES[3], 16 + 8 * BYTES[j])[0], -14];
        x.push(a / W); y.push(b / H); col.push(COLOR[j]); size.push(!q || off < 0 ? 0 : 1); delay.push(grown ? Math.min(1, j / Math.max(8, c)) : 0);
      }
      used.set({ x, y, c: col, size, delay }, { time: quick ? 0.55 : grown ? 1.25 : 0.8, instant });
      was = t; count = c;

      // The names of the kinds, and a frame around the one that holds the children.
      const rows = Math.ceil(v.bytes / ROW);
      list.push({ k: "frame", t: "area", x: DX - 7, y: v.y - 7, w: ROW * P + 14, h: rows * P + 14, r: 7, c: "is-cur is-line" });
      NODES.forEach((q, i) => {
        const on = i === t, mid = q.y + P / 2 + (i < 2 ? 0 : 8);
        list.push({ k: `n${i}`, t: "text", x: 0, y: mid, s: q.name, a: "start", c: on ? "is-cur" : "is-strong", f: 13.5, o: on ? 1 : 0.75 }, { k: `b${i}`, t: "text", x: 0, y: mid + 16, s: `${comma(q.bytes)} bytes`, a: "start", f: 11.5, o: on ? 1 : 0.75 });
      });
      // How the node finds the child that came last: from its key byte, or from its place in the index, to its pointer.
      const e = at[c - 1], [px, py] = spot(v, e.ptr);
      list.push({ k: "ptr", t: "area", x: px - 5, y: py - 5, w: 8 * P + 5, h: 10, r: 4, c: "is-cur is-line" });
      if (e.key >= 0) { const [kx, ky] = spot(v, e.key), down = py > ky + 1; list.push({ k: "key", t: "dot", x: kx, y: ky, r: 5, c: "is-cur is-ring", g: 0 }, { k: "way", t: "line", x: kx, y: ky + (down ? 6 : -6), x2: px + 17, y2: py - 7, q: down ? [px + 17, ky + 4] : [(kx + px + 17) / 2, ky - 26], c: "is-cur", head: 7 }); }

      // The chart, with the point of this node on both curves.
      list.push(...TX.shapes, ...curve("one", [[TX.X(2), TX.Y(1032)], [TX.X(256), TX.Y(rate(NODES[3], 256))]], "is-c0 is-line"));
      // One tooth for each kind. The one of this node is bright.
      curve("art", teeth, "is-c5", { g: 0 }).forEach((q, i) => list.push(i % 2 ? { ...q, o: 0.4 } : { ...q, c: `is-c5 ${i / 2 === t ? "is-bold" : ""}`, o: i / 2 === t ? 1 : 0.55 }));
      list.push({ k: "yn", t: "text", x: TX.X(2) - 8, y: 34, s: "bytes per child", a: "start", f: 12.5, c: "is-strong" }, { k: "onet", t: "text", x: TX.X(7.6), y: TX.Y(400), s: "always a Node256", a: "start", c: "is-c0" }, { k: "artt", t: "text", x: TX.X(2.1), y: TX.Y(10.6), s: "the smallest kind", a: "start", c: "is-c5" });
      const X = TX.X(c), a = TX.Y(rate(v, c)), b = TX.Y(rate(NODES[3], c));
      if (t < 3) list.push({ k: "gap", t: "line", x: X, y: a, x2: X, y2: b, c: "is-dash is-c7" }, { k: "p1", t: "dot", x: X, y: b, r: 5.5, c: "is-c0 is-f", g: 0.2 });
      list.push({ k: "p0", t: "dot", x: X, y: a, r: 7.5, c: "is-c5 is-f", g: 0.3, z: 0.6 });
      [[num(rate(v, c)), 34, `in a ${v.name}`, "is-c5", 84], [num(rate(NODES[3], c)), 22, "in a Node256", "is-c0", 146]].forEach(([s, f, what, tone, y], i) => { if (!i || t < 3) list.push({ k: `v${i}`, t: "text", x: W - 6, y, s, a: "end", c: `is-num ${tone}`, f }, { k: `w${i}`, t: "text", x: W - 6, y: y + 12 + f / 2.4, s: what, a: "end" }); });
      list.push({ k: "grab", t: "area", x: TX.X(2) - 14, y: 54, w: 384, h: 280, c: "is-line is-soft is-grab is-across", say: `${c} children` });
      [["is-c7", "header"], ["is-c3", "key bytes or index"], ["is-c5", "pointers"]].forEach(([tone, s], i) => list.push({ k: `l${i}`, t: "dot", x: DX + [2, 74, 214][i], y: H - 12, r: 3.6, c: `${tone} is-f`, g: 0, o: 0.75 }, { k: `lt${i}`, t: "text", x: DX + [11, 83, 223][i], y: H - 12, s, a: "start", f: 11.5 }));
      board.draw(list, instant);
      show([["children", c, "is-cur"], ["the node", `${v.name}, ${comma(v.bytes)} bytes`], ["empty places for children", v.room - c]]);
      ui.setCaption(say({ c }));
    }

    // One caption for each kind, because the numbers stand in the chart and change with every child.
    function say({ c }) {
      const t = kind(c), v = NODES[t];
      if (c === 256) return `A full Node256 takes up only ${num(rate(v, c))} bytes per child. The most expensive node is one with 49 children: it has just outgrown a Node48 and requires ${num(rate(v, 49))} bytes per child.`;
      if (t === 0) return "Every dot is a byte, and a row is as long as a cache line. A **Node4** contains up to four key bytes in order, followed by the pointers in the same order.";
      if (t === 1) return "A Node4 has no room for a fifth child. Its keys and pointers are therefore copied into a **Node16** with the same layout, whose 16 key bytes fit into one SSE register.";
      if (t === 2) return "With the 17th child, the node becomes a **Node48**. It has an index with a position for every possible byte, and `index[b]` tells us which of the 48 pointers belongs to the byte `b`.";
      return "With the 49th child, the node becomes a **Node256**. An index is no longer necessary, since the byte itself is the position of the pointer.";
    }

    // The slider goes through all numbers up to 49, and then in larger steps.
    const STOPS = [...range(48, (i) => i + 2), ...range(30, (i) => Math.round(49 * (256 / 49) ** ((i + 1) / 30)))], back = (c) => STOPS.reduce((best, v, i) => (Math.abs(v - c) < Math.abs(STOPS[best] - c) ? i : best), 0);
    let slide = null;
    const player = new Player(fig, { frames: [2, 3, 4, 5, 8, 12, 16, 17, 24, 36, 48, 49, 90, 160, 256].map((c) => ({ c, hold: [2, 5, 17, 49].includes(c) ? 2 : 1 })), interval: 1500, say, apply({ c }, i, instant) { draw(c, instant); if (slide) slide.set(back(c)); board.follow(i % 2 ? W : 0, instant); } });
    const T = tools(ui), take = (c) => { player.pause(); player.touched = true; if (c !== count) draw(c, false, true); };
    T.button("Add a child", () => { take(Math.min(256, count + 1)); slide.set(back(count)); }, "is-primary");
    slide = T.slider("Children", { min: 0, max: STOPS.length - 1, value: back(count), format: (q) => String(back(count) === q ? count : STOPS[q]) }, (q) => take(STOPS[q]));
    board.drag((_, x) => { take(clamp(Math.round(2 * 128 ** ((x - TX.X(2)) / (TX.X(256) - TX.X(2)))), 2, 256)); slide.set(back(count)); });
    player.playWhenVisible();
  });

  /* ----------------------------------- a byte among 16, and its place */
  register("node16-simd", (fig) => {
    const W = 872, H = 372, LX = 120, LW = 47, KEYS = [0x05, 0x13, 0x2a, 0x40, 0x5c, 0x7f, 0x80, 0x9b, 0xc4, 0xe0, 0xfd], OLD = [0x9b, 0x37, 0x00, 0xff, 0x5c], ALL = [...KEYS, ...OLD], COUNT = KEYS.length;
    const TOP = 40, LOW = 152, KY = 180, BY = 214, CY = 254, MY = 292, X = (i) => LX + LW * (i + 0.5);
    const ui = frame(fig, { title: "A search in a Node16" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    let b = 0x9b, place = false, flip = true, soft = false;
    const x80 = (v) => v ^ 0x80, signed = (v) => (v < 128 ? v : v - 256);

    // The steps of find16_sse and lower16_sse. `view` says how the columns show the bytes: as they are, as the signed compare reads them, or flipped.
    function steps() {
      const last = ["set", "cmp", "mask", "count", "end"];
      if (!place) return ["keys", ...last].map((s) => ({ s, view: "raw" }));
      return [{ s: "keys", view: "raw" }, { s: "signed", view: "signed" }, ...(flip ? [{ s: "flip", view: "flip" }] : []), ...last.map((s) => ({ s, view: flip ? "flip" : "signed" }))];
    }
    const ORDER = ["keys", "signed", "flip", "set", "cmp", "mask", "count", "end"];

    // After the step f: what the compare sees in a byte, the lanes that it finds, and the answer.
    function result(f) {
      const past = (s) => ORDER.indexOf(f.s) >= ORDER.indexOf(s), see = (v) => (f.view === "raw" ? v : f.view === "flip" ? signed(x80(v)) : signed(v)), hit = (v) => (place ? see(v) < see(b) : v === b);
      const bits = ALL.map((v, i) => hit(v) && (i < COUNT || !past("count"))), ones = bits.filter(Boolean).length;
      return { past, see, hit, bits, ones, answer: place ? ones : bits.indexOf(true), right: place ? KEYS.filter((v) => v < b).length : KEYS.indexOf(b) };
    }

    function draw(f, _, instant) {
      const { past, see, hit, bits, ones, answer, right } = result(f), list = [], raw = f.view === "raw", code = (v) => hex(f.view === "flip" ? x80(v) : v);
      const zero = raw ? LOW : (TOP + LOW) / 2, unit = (LOW - TOP) / 256, Y = (v) => zero - v * unit, truth = (v) => (place ? v < b : v === b), wait = (s) => (instant ? 0 : s);

      // Everything in one column is in the same lane. Only the first ones have keys.
      ALL.forEach((_, i) => list.push({ k: `lane${i}`, t: "area", x: X(i) - LW / 2 + 1.5, y: 30, w: LW - 3, h: MY - 12, r: 8, c: "is-c7 is-soft", o: i < COUNT ? 1 : 0.35 }, { k: `i${i}`, t: "text", x: X(i), y: LOW + 6.5, s: String(i), f: 10.5, c: "is-tick" }));
      list.push(...bracket("in", X(0) - 21, X(COUNT - 1) + 21, 24, `count = ${COUNT}`, { f: 12.5, c: past("count") ? "is-cur" : "" }), ...bracket("out", X(COUNT) - 21, X(15) + 21, 24, "old bytes, not in use", { f: 12.5 }));

      // The bytes as columns, and the byte b as a line through all of them.
      list.push({ k: "zero", t: "line", x: LX, y: zero, x2: W, y2: zero, c: "is-axis" }, { k: "zt", t: "text", x: LX - 8, y: zero, s: "0", a: "end", c: "is-tick" });
      list.push({ k: "how", t: "text", x: 0, y: TOP + 8, s: raw ? "the values" : "as signed", a: "start", c: "is-strong" }, { k: "how2", t: "text", x: 0, y: TOP + 24, s: raw ? "of the bytes" : f.view === "flip" ? "after the flip" : "numbers", a: "start" });
      ALL.forEach((v, i) => {
        const y = Y(see(v)), used = i < COUNT, on = past("cmp") && hit(v), bad = place && used && past("cmp") && hit(v) !== truth(v);
        list.push({ k: `v${i}`, t: "cell", x: X(i), y: (y + zero) / 2, w: 24, h: Math.max(2, Math.abs(zero - y)), r: 3, c: `is-f ${bad ? "is-bad" : on ? "is-ok" : "is-c7"}`, o: used ? 1 : 0.35, g: on && used && f.s === "cmp" ? 0.25 : 0, z: 0 });
      });
      list.push({ k: "bl", t: "line", x: LX - 4, y: Y(see(b)), x2: W, y2: Y(see(b)), c: "is-cur is-bold", g: 0.25 });

      // The two registers. The copies of b come from the byte at the left.
      const names = f.view === "flip" ? ["keys ^ 0x80", "b ^ 0x80"] : ["keys", "b"];
      [[names[0], KY], [past("set") ? names[1] : "", BY], [place ? "less than b" : "equal", CY], ["mask", MY]].forEach(([s, y], i) => list.push({ k: `n${i}`, t: "text", x: LX - 10, y, s, a: "end", c: "is-strong", o: i < 2 || past(["cmp", "mask"][i - 2]) ? 1 : 0.5 }));
      ALL.forEach((v, i) => {
        const used = i < COUNT, on = past("cmp") && hit(v), bad = place && used && past("cmp") && hit(v) !== truth(v);
        for (const [k, y] of [["sb", BY], ["sc", CY], ["sm", MY]]) list.push({ k: `${k}${i}`, t: "cell", x: X(i), y, w: 40, h: k === "sm" ? 26 : 28, r: 6, c: "is-slot bd-flat" });
        list.push({ k: `k${i}`, t: "cell", x: X(i), y: KY, w: 40, h: 30, r: 6, s: code(v), f: 13.5, c: `is-mono is-pick ${bad ? "is-bad" : on && used ? "is-ok" : used ? "" : "is-ghost"}`, g: 0, say: `take ${hex(v)} as b` });
        if (past("set")) list.push({ k: `b${i}`, t: "cell", x: X(i), y: BY, w: 40, h: 28, r: 6, s: code(b), f: 13.5, c: "is-mono is-cur", start: [LX - 62, BY, 40, 28], hop: 14, delay: wait(0.03 * i), g: f.s === "set" ? 0.2 : 0 });
        if (past("cmp")) list.push({ k: `c${i}`, t: "cell", x: X(i), y: CY, w: 40, h: 28, r: 6, s: hit(v) ? "FF" : "00", f: 13.5, c: `is-mono ${hit(v) ? (bad ? "is-bad is-f" : used ? "is-ok is-f" : "is-c3 is-f") : "is-c7"}`, o: hit(v) ? 1 : 0.55, start: [X(i), BY], delay: wait(0.1), g: hit(v) && f.s === "cmp" ? 0.3 : 0 });
        if (past("mask")) list.push({ k: `m${i}`, t: "cell", x: X(i), y: MY, w: 26, h: 26, r: 13, s: bits[i] ? "1" : "0", f: 14, c: `is-mono ${bits[i] ? (bad ? "is-bad is-f" : used ? "is-ok is-f" : "is-c3 is-f") : "is-bare"}`, o: bits[i] ? 1 : used ? 0.7 : 0.4, start: [X(i), CY], delay: wait(0.05), g: bits[i] && f.s === "mask" ? 0.3 : 0 });
      });
      if (!past("set")) list.push({ k: "b", t: "cell", x: LX - 32, y: BY, w: 44, h: 30, r: 7, s: hex(b), f: 14, c: "is-mono is-cur is-f", g: 0.3, z: 0.6 }, { k: "bt", t: "text", x: LX - 62, y: BY, s: "b", a: "end", c: "is-strong" });
      if (past("count")) list.push({ k: "cut", t: "line", x: X(COUNT) - LW / 2, y: MY - 19, x2: X(COUNT) - LW / 2, y2: MY + 19, c: "is-cur is-bold", start: [X(COUNT) - LW / 2, MY - 19], time: wait(0.35) || null });

      // The answer: the zeros before the first 1, or the number of ones.
      if (f.s === "end") {
        const ay = MY + 58, tone = answer === right ? "is-ok" : "is-bad", gap = (i) => LX + LW * i;
        if (!place && answer > 0) list.push(...bracket("zeros", X(0) - 18, X(answer - 1) + 18, MY + 22, plural(answer, "zero"), { up: false, f: 13, c: "is-ok" }));
        if (place && ones && bits.lastIndexOf(true) === ones - 1) list.push(...bracket("ones", X(0) - 18, X(ones - 1) + 18, MY + 22, plural(ones, "one"), { up: false, f: 13, c: "is-ok" }));
        if (answer < 0) list.push({ k: "ans", t: "cell", x: LX + 60, y: ay, w: 120, h: 30, r: 9, s: "not in the node", f: 13, c: "is-c7 is-f", start: [LX + 60, MY], g: 0 });
        else {
          const x = place ? gap(answer) : X(answer);
          list.push({ k: "to", t: "line", x, y: ay - 16, x2: x, y2: place ? KY - 19 : MY + 15, c: `${tone} is-bold`, start: [x, ay - 16], time: wait(0.4) || null, delay: wait(0.25), g: 0.3 }, { k: "ans", t: "cell", x: clamp(x, LX + 34, W - 36), y: ay, w: 68, h: 30, r: 9, s: `place ${answer}`, f: 13.5, c: `is-f ${tone}`, start: [x, MY], z: 0.6, g: 0.3 });
          if (answer !== right) list.push({ k: "good", t: "line", x: gap(right), y: KY - 19, x2: gap(right), y2: ay - 16, c: "is-ok is-dash is-bold" }, { k: "goodt", t: "cell", x: gap(right), y: ay, w: 82, h: 30, r: 9, s: `right: ${right}`, f: 13, c: "is-ok" });
        }
      }
      list.push({ k: "drag", t: "area", x: LX, y: TOP - 8, w: W - LX, h: LOW - TOP + 14, c: "is-line is-soft is-grab", say: `the byte b, now ${hex(b)}` });
      board.draw(list, instant);

      // The loop of ScalarSearch stops at the first key that is not less than b.
      const loop = (q) => Math.min(COUNT, KEYS.filter((v) => v < q).length + 1);
      show([["compares", past("cmp") ? 1 : 0], ["in a loop", loop(b)], ["in a loop, average of all bytes", (range(256, loop).reduce((a, v) => a + v, 0) / 256).toFixed(1)]]);
      ui.setCaption(say(f));
    }

    function say(f) {
      const { bits, answer, right } = result(f), s = f.s;
      const B = `0x${hex(b)}`, lanes = range(16).filter((i) => bits[i]), old = lanes.filter((i) => i >= COUNT), below = KEYS.filter((v) => v < b).length;
      if (s === "keys") return place ? `Where does ${B} belong in this node? To answer this, we must count the key bytes that are less than ${B}.` : `This Node16 has ${COUNT} children. Its ${COUNT} key bytes are in order, while the ${16 - COUNT} places after them still contain old bytes. We look for the byte ${B}.`;
      if (s === "signed") return "SSE2 has no compare for unsigned bytes. It treats the bytes from 0x80 on as **negative numbers**, which come before all of the others.";
      if (s === "flip") return "An XOR with 0x80 **flips the top bit** of every byte. The signed numbers are now in the same order in which the bytes were before.";
      if (s === "set") return `One register contains all 16 bytes of the node, and another one contains 16 copies of ${place && flip ? `${B} ^ 0x80` : B}.`;
      if (s === "cmp") return place ? `A single compare gives 0xFF in every lane whose byte is less than b.${flip ? "" : " Without the flip, some of these lanes are **wrong**."}` : `A single compare gives 0xFF in every lane with two equal bytes. ${!lanes.length ? "Here, there's no such lane." : lanes.length < 2 ? `Here, this is only lane ${lanes[0]}${old.length ? ", which doesn't contain a key at all" : ""}.` : `Here, these are the lanes ${lanes.slice(0, -1).join(", ")} and ${lanes[lanes.length - 1]}, although lane ${old[0]} doesn't contain a key at all.`}`;
      if (s === "mask") return "`_mm_movemask_epi8` collects the top bits of the 16 lanes in a number, with lane 0 as its lowest bit.";
      if (s === "count") return `The AND with \`(1u << ${COUNT}) - 1\` only keeps the bits of the ${COUNT} keys. The old bytes can no longer lead to a wrong answer.`;
      if (!place) return `${answer < 0 ? `The mask is 0, which tells us that **${B} isn't in the node**.` : `\`std::countr_zero\` counts the zeros before the first 1, and we learn that **${B} is at place ${answer}**.`} In our measurement, such a search took 1.45 ns, compared to 17 ns for the loop.`;
      return answer === right ? `\`std::popcount\` counts the ones, and we learn that **${B} belongs at place ${answer}**. In our measurement, such a search took 1.04 ns, compared to 16 ns for the loop.` : `The count is ${answer}, although ${below} of the keys are less than ${B}. Since the compare puts the bytes from 0x80 on before all others, **the place is wrong**.`;
    }

    const player = new Player(fig, { frames: steps(), interval: 2400, say, apply(f, i, instant) { draw(f, i, instant && !soft); if (!soft) board.follow(ORDER.indexOf(f.s) > 3 ? X(8) : 0, instant); } });
    // A change keeps the step, or the last step if the film gets longer or shorter.
    function change() {
      const s = player.frames[player.i].s, film = steps(), i = film.findIndex((f) => f.s === s);
      player.touched = true; soft = true;
      player.i = i < 0 ? film.length - 1 : i;
      player.setFrames(film, true);
      soft = false;
    }
    const T = tools(ui);
    T.toggle("Search", [["find", "where is b?"], ["place", "where does b belong?"]], "find", (v) => { place = v === "place"; sign(); player.i = 0; change(); if (!reduced.matches) player.play(); });
    T.toggle("Top bit", [["flip", "flip it"], ["no", "don't flip"]], "flip", (v) => { flip = v === "flip"; change(); });
    const buttons = T.box.lastElementChild.querySelectorAll("button"), sign = () => buttons.forEach((q) => { q.disabled = !place; });
    sign();
    const slide = T.slider("b", { min: 0, max: 255, value: b, format: (v) => `0x${hex(v)}` }, (v) => take(v)), take = (v) => { b = v; slide.set(v); change(); };
    board.pick((k) => take(ALL[+k.slice(1)]));
    board.drag((_, x, y) => {
      const { view } = player.frames[player.i], u = (LOW - TOP) / 256, v = clamp(Math.round(view === "raw" ? (LOW - y) / u : ((TOP + LOW) / 2 - y) / u), view === "raw" ? 0 : -128, view === "raw" ? 255 : 127), byte = view === "raw" ? v : view === "flip" ? v + 128 : v & 255;
      if (byte !== b) take(byte);
    });
    player.playWhenVisible();
  });

  /* ------------------- the longest prefix of an address, in two reads */
  register("lpm-dir", (fig) => {
    const W = 872, H = 352, LX = 50, U = 3.2, E = 8 * U, TY = 226, GY = 298, EACH = 8, HOPS = "ABCDEFG", TONE = { A: 7, B: 5, C: 1, D: 3, E: 0, F: 6, G: 2 };
    const ui = frame(fig, { title: "A routing table for addresses of 8 bits" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const X = (a) => LX + U * a, bits = (a) => a.toString(2).padStart(8, "0"), entry = (e) => X(8 * e) + E / 2;
    // The routes of an address space of 8 bits, from the shortest to the longest. Each one covers 2^(8 - length) addresses.
    const ROUTES = [["", "A"], ["01", "B"], ["011", "C"], ["1010", "G"], ["01101", "D"], ["011011", "E"], ["1111111", "G"], ["01101111", "F"]]
      .map(([p, hop], i) => ({ i, hop, len: p.length, name: `${p}/${p.length}`, from: parseInt(p.padEnd(8, "0"), 2), n: 2 ** (8 - p.length), y: 188 - 21 * Math.max(0, p.length - 1) }));
    let on = ROUTES.map(() => true), a = 0b01101110, soft = false, fallen = "", done = [];          // done: the groups of the finished tables
    const best = (q) => ROUTES.findLast((r) => on[r.i] && q >= r.from && q < r.from + r.n) || null;

    // A binary trie has a node for every prefix of a route. A lookup reads the root and one node for each bit that it can follow.
    function trieReads(q) {
      let depth = 0;
      for (const r of ROUTES) if (on[r.i]) { let d = 0; while (d < r.len && ((q ^ r.from) >> (7 - d)) % 2 === 0) d++; depth = Math.max(depth, d); }
      return depth + 1;
    }

    // The film builds the tables like the constructor of Lpm: a frame has the entries after its step.
    function film() {
      const first = Array(32).fill(null), groups = [], out = [];
      const save = (s, r) => out.push({ s, r, hold: { routes: 1.8, open: 1.3, look: 1.8 }[s] || 1, first: [...first], groups: groups.map((g) => ({ ...g, cells: [...g.cells] })) });
      save("routes");
      for (const r of ROUTES) if (on[r.i]) {
        const e = r.from >> 3;
        if (r.len <= 5) for (let j = 0; j < r.n / 8; j++) first[e + j] = r;
        else {
          let g = groups.find((q) => q.e === e);
          if (!g) { g = { e, id: groups.length, cells: Array(8).fill(first[e]), old: first[e] }; groups.push(g); first[e] = g; save("open", r); }
          for (let j = 0; j < r.n; j++) g.cells[(r.from & 7) + j] = r;
        }
        save("fill", r);
      }
      save("look");
      save("rain");
      done = groups;
      return out;
    }

    // The packets of the last step, eight for each address.
    const rain = new Points(board, [0, 0, W, H], { palette: [...HOPS].map((c) => KINDS[TONE[c]]), size: 3.1, arc: 0 });
    const rand = rng(5), PX = range(256 * EACH, (i) => X((i >> 3) + 0.15 + 0.7 * rand()) / W), PY = PX.map(() => rand()), PD = PX.map(() => rand());
    function pour(there, instant) {
      const key = there ? on.join() : "";
      if (key === fallen && !instant) return;
      const row = range(256, best);
      rain.set({
        x: PX, y: PY.map((v, i) => (there ? (row[i >> 3] ? row[i >> 3].y : TY) - 5.5 + 11 * v : -12) / H),
        c: PX.map((_, i) => (row[i >> 3] ? HOPS.indexOf(row[i >> 3].hop) : 0)), size: PX.map((_, i) => (there && row[i >> 3] ? 1 : 0)), delay: PD.map((v) => (fallen || !there ? v * 0.3 : v)),
      }, { time: fallen || !there ? 0.8 : 1.7, instant });
      fallen = key;
    }

    function draw(f, i, instant) {
      const list = [], hit = best(a), bx = X(a) + U / 2, look = f.s === "look" || f.s === "rain", beam = look || f.s === "routes", wait = (s) => (instant ? 0 : s), before = i > 0 ? player.frames[i - 1] : null, now = f.s === "fill" || f.s === "open" ? f.r : null;
      const group = f.groups.find((g) => g.e === a >> 3), tone = (r) => (r ? `is-c${TONE[r.hop]}` : "is-c7");

      // The routes, the longest on top. So a packet that falls from above lands on the longest route of its address.
      list.push({ k: "long", t: "text", x: 0, y: ROUTES[7].y, s: "longest", a: "start", f: 12 }, { k: "short", t: "text", x: 0, y: ROUTES[0].y - 21, s: "shortest", a: "start", f: 12 }, { k: "arrow", t: "line", x: 20, y: ROUTES[0].y - 34, x2: 20, y2: ROUTES[7].y + 14, c: "is-c7", head: 7, g: 0 });
      for (const r of ROUTES) {
        const w = U * r.n, here = on[r.i], mine = now === r || (beam && hit === r), dim = now && now !== r, text = `${r.name} → ${r.hop}`, say = `${here ? "remove" : "add"} the route ${r.name} to ${r.hop}`;
        list.push({ k: `r${r.i}`, t: "cell", x: X(r.from) + w / 2, y: r.y, w: Math.max(2.4, w - 1), h: 17, r: Math.min(5, w / 3), c: `is-pick ${here ? `${tone(r)} ${f.s === "rain" ? "" : "is-f"}` : "is-ghost"}`, o: dim ? 0.4 : 1, g: mine ? 0.3 : 0, z: mine ? 0.5 : 0, say });
        // The name stands next to its route, on the side where the line of the packet doesn't go through it.
        const tw = 7.3 * text.length, right = X(r.from + r.n) + 7, left = X(r.from) - 7 - tw, start = r.len === 2 || r.len === 7 ? left : right, other = start === left ? right : left;
        let x = r.len ? start : 0;
        if (r.len && beam && (!hit || r.y < hit.y) && bx > x - 6 && bx < x + tw + 6) x = other > LX && other + tw < W ? other : bx - 9 - tw;
        list.push({ k: `l${r.i}`, t: "cell", x: x + tw / 2, y: r.y, w: tw, h: 17, s: text, f: 12, c: "is-bare is-mono is-pick", o: dim || !here ? 0.4 : 1, say });
      }

      // The first table, one entry for each value of the first 5 bits, and a group for each entry with longer routes.
      list.push(...["first", "table"].map((s, j) => ({ k: `tn${j}`, t: "text", x: 0, y: TY - 7 + 15 * j, s, a: "start", c: "is-strong" })), { k: "track", t: "area", x: LX - 2, y: TY - 15, w: 32 * E + 4, h: 30, r: 6, c: "is-c7 is-soft" });
      const cell = (k, x, y, what, more) => { if (what) list.push({ k: `${k}-${what.cells ? `g${what.id}` : what.i}`, t: "cell", x, y, w: E - 2.4, h: 26, r: 5, s: what.cells ? `g${what.id}` : what.hop, f: 13, c: what.cells ? "is-cur" : `${tone(what)} is-f`, g: 0, ...more }); };
      if (before && now) before.first.forEach((q, e) => { if (q && q !== f.first[e] && !(q.cells && f.first[e].id === q.id)) cell(`t${e}`, entry(e), TY, q, { s: "" }); });
      f.first.forEach((q, e) => cell(`t${e}`, entry(e), TY, q, now === q && f.s === "fill" ? { start: [X(now.from) + (U * now.n) / 2, now.y, U * now.n, 17], delay: wait(0.012 * (e - (now.from >> 3))), hop: 0, g: 0.2 } : f.s === "open" && q && q.cells && q.e === now.from >> 3 ? { g: 0.3 } : look && e === a >> 3 ? { g: 0.3, z: 0.7 } : null));
      for (const g of f.groups) {
        const gx = clamp(entry(g.e) - 4 * E, LX, X(256) - 8 * E), at = (j) => gx + E * (j + 0.5), old = before && now && before.groups.find((q) => q.e === g.e), fresh = f.s === "open" && now.from >> 3 === g.e;
        list.push({ k: `gt${g.e}`, t: "area", x: gx - 2, y: GY - 15, w: 8 * E + 4, h: 30, r: 6, c: "is-c7 is-soft" });
        [-1, 1].forEach((s) => list.push({ k: `z${g.e}${s}`, t: "line", x: entry(g.e) + s * (E / 2 - 2), y: TY + 14, x2: gx + 4 * E + s * 4 * E, y2: GY - 16, c: group === g && look ? "is-cur" : "is-c7", start: [entry(g.e) + s * (E / 2 - 2), TY + 14], g: 0 }));
        list.push({ k: `gn${g.e}`, t: "text", x: gx + 4 * E, y: GY + 27, s: `group ${g.id}, one entry for each address`, f: 12 });
        if (old) old.cells.forEach((q, j) => { if (q !== g.cells[j]) cell(`c${g.e}-${j}`, at(j), GY, q, { s: "" }); });
        g.cells.forEach((q, j) => cell(`c${g.e}-${j}`, at(j), GY, q, fresh ? { start: [entry(g.e), TY, E - 2.4, 26], delay: wait(0.25 + 0.04 * j), g: 0.15 } : now === q && f.s === "fill" ? { start: [X(now.from) + (U * now.n) / 2, now.y, U * now.n, 17], delay: wait(0.05 * j), g: 0.25 } : look && group === g && j === (a & 7) ? { g: 0.35, z: 0.7 } : null));
        if (look && group === g) list.push({ k: "ring2", t: "area", x: at(a & 7) - E / 2 - 1.5, y: GY - 16.5, w: E + 3, h: 33, r: 7, c: "is-cur is-line is-thick", g: 0.3 });
      }

      // The packet, and the bits of its address.
      list.push({ k: "sky", t: "area", x: LX - 14, y: 0, w: W - LX + 14, h: 27, c: "is-line is-soft is-grab", say: `the packet, address ${bits(a)}` });
      if (beam) list.push({ k: "beam", t: "line", x: bx, y: 20, x2: bx, y2: hit ? hit.y - 9 : TY - 16, c: "is-cur is-bold", start: [bx, 20], g: 0.3 });
      list.push({ k: "packet", t: "dot", x: bx, y: 13, r: 7.5, c: "is-cur is-f is-grab", o: beam ? 1 : 0.4, g: beam ? 0.3 : 0, z: 0.7 }, { k: "name", t: "text", x: bx + (bx < 780 ? 14 : -14), y: 13, s: bits(a), a: bx < 780 ? "start" : "end", c: "is-num is-cur", o: beam ? 1 : 0.4 });
      if (look) list.push({ k: "down", t: "line", x: bx, y: hit ? hit.y + 10 : TY - 16, x2: bx, y2: TY - 17, c: "is-cur is-dash", start: [bx, hit ? hit.y + 10 : TY - 16], g: 0 }, { k: "ring", t: "area", x: entry(a >> 3) - E / 2 - 1.5, y: TY - 16.5, w: E + 3, h: 33, r: 7, c: "is-cur is-line is-thick", g: 0.3 });
      const bit = (j) => LX + 11 + 25 * j + (j > 4 ? 12 : 0);
      [...bits(a)].forEach((s, j) => list.push({ k: `b${j}`, t: "cell", x: bit(j), y: GY, w: 22, h: 26, r: 5, s, f: 14, c: `is-mono ${look && (j < 5 || group) ? "is-cur" : ""}`, o: look ? (j < 5 || group ? 1 : 0.5) : 0.4, g: 0 }));
      list.push(...bracket("hi", bit(0) - 11, bit(4) + 11, GY + 17, look ? `entry ${a >> 3}` : "first 5 bits", { up: false, f: 12, c: look ? "is-cur" : "" }), ...bracket("lo", bit(5) - 11, bit(7) + 11, GY + 17, !look ? "last 3 bits" : group ? `place ${a & 7}` : "not read", { up: false, f: 12, c: look && group ? "is-cur" : "" }));
      board.draw(list, instant);
      pour(f.s === "rain", instant);

      
      show([["longest match", hit ? `${hit.name} → ${hit.hop}` : "no route", "is-cur"], ["reads in the tables", reads(a)], ["in a binary trie", trieReads(a)], ["on average", `${mean(reads)} and ${mean(trieReads)}`]]);
      ui.setCaption(say(f));
    }

    const mean = (fn) => (range(256).reduce((s, q) => s + fn(q), 0) / 256).toFixed(2), reads = (q) => (done.some((g) => g.e === q >> 3) ? 2 : 1);
    function say(f) {
      const r = f.r, group = f.groups.find((g) => g.e === a >> 3);
      if (f.s === "routes") return "Every bar is a route, covering all of the addresses that start with its prefix. A packet goes to the next hop of the **longest prefix** that contains its address.";
      if (f.s === "open") return f.groups.length < 2 ? `With more than 5 bits, the route \`${r.name}\` only covers a part of entry ${r.from >> 3}. This entry therefore gets a **group** of 8 entries, which start as copies of its old hop.` : `The route \`${r.name}\` requires a group as well, since it only covers a part of entry ${r.from >> 3}.`;
      if (f.s === "fill" && r.len > 5) return r.n === 1 ? `The route \`${r.name}\` covers a single address and fills a single entry of the group.` : `The ${r.n} addresses of the route \`${r.name}\` fill ${r.n} entries of the group with ${r.hop}.`;
      if (f.s === "fill" && !r.len) return "We fill the first table from the shortest route to the longest. Its 32 entries stand for 8 addresses each, and all of them get the hop A of the route `/0`.";
      if (f.s === "fill") return "Longer routes overwrite the entries of the shorter ones that contain them. This is exactly what we want, since **the longest prefix wins**.";
      if (f.s === "look") return `${group ? `Entry ${a >> 3} points to group ${group.id}, in which the last 3 bits choose the entry. This lookup requires **two reads**` : `Entry ${a >> 3} already contains the answer. This lookup requires **a single read**`}, compared to ${plural(trieReads(a), "node")} in a binary trie.`;
      return `Here are ${comma(256 * EACH)} packets, ${EACH} for every address, which fall onto the longest route below them. A lookup requires **${mean(reads)} reads** on average, compared to ${mean(trieReads)} in a binary trie.`;
    }

    let player = null;
    player = new Player(fig, { frames: film(), interval: 1900, say, apply(f, i, instant) { draw(f, i, instant && !soft); if (!soft) board.follow(f.r ? X(f.r.from + f.r.n / 2) : i ? X(a) : 0, instant); } });
    function change(i) {
      const next = film();
      player.touched = true; soft = true;
      player.i = Math.min(i, next.length - 1);
      player.setFrames(next, true);
      soft = false;
    }
    // While the tables are built, a new address goes straight to its lookup.
    function take(v) { a = v; slide.set(v); const n = player.frames.length, i = player.i; change(i === 0 || i >= n - 2 ? i : n - 2); }
    const T = tools(ui);
    T.button("Send packets", () => { player.touched = true; fallen = ""; pour(false, true); player.go(player.frames.length - 1); }, "is-primary");
    const slide = T.slider("Address", { min: 0, max: 255, value: a, format: bits }, take);
    T.button("All routes", () => { on = on.map(() => true); change(player.frames.length + 9); });
    // A click on a route removes it or brings it back.
    board.pick((k) => { const n = player.frames.length, i = player.i, r = +k.slice(1); on[r] = !on[r]; change(i === 0 ? 0 : i >= n - 1 ? 99 : film().length - 2); });
    board.drag((_, x) => { const v = clamp(Math.floor((x - LX) / U), 0, 255); if (v !== a) take(v); });
    player.playWhenVisible();
  });

  /* -------------------------------- the groups of keys and the threads */
  register("art-build", (fig) => {
    const W = 872, H = 402, LX = 80, U = 7.9, P = U / 2, ROWS = 9, N = 200 * ROWS, T = 4, BIG = 2, STEP = 7, HI = ROWS * P;
    const IN = 30, MID = 104, LANE = (t) => 192 + 50 * t, AXIS = 371, X = (u) => LX + U * u;
    const ui = frame(fig, { title: "Four threads build a tree" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const colors = range(16, (g) => ramp(g / 15)), names = ["one thread for each group", "large groups split again"];
    // Below, the keys of a thread are dim until it has built them. The second cloud lights them when the clock passes.
    const keys = new Points(board, [0, 0, W, H], { palette: [...colors, ...colors.map((c) => mix(c, 38))], size: 3.5, arc: 0.1 });
    const built = new Points(board, [0, 0, W, H], { palette: colors, size: 3.9 });
    const rand = rng(12), first = range(N, () => rand()).sort((a, b) => a - b), second = range(N, () => rand()), input = shuffle(range(N), rng(3));
    let share = 70, split = false, soft = false, plans = [], jobOf = [], rank = [], light = null;

    /* The model. All keys are 100 units of work. Grouping them takes 10 units, and splitting a group again a tenth of its
       size, and both are shared by the threads. The next free thread takes the next group, as with schedule(dynamic, 1). */
    function plan(again) {
      const size = range(16, (g) => (g === BIG ? share : (100 - share) / 15)), cut = again && share > 100 / (2 * T), start = 10 / T + (cut ? share / 10 / T : 0), free = Array(T).fill(start);
      const jobs = size.flatMap((s, g) => (cut && g === BIG ? range(16, (sub) => ({ g, sub, size: s / 16 })) : [{ g, sub: -1, size: s }]));
      let sum = 0;
      for (const j of jobs) { j.t = free.indexOf(Math.min(...free)); j.at = free[j.t]; free[j.t] += j.size; j.from = Math.round((N * sum) / 100); sum += j.size; j.to = Math.round((N * sum) / 100); }
      return { jobs, cut, start, free, end: Math.max(...free), speed: 100 / Math.max(...free) };
    }
    function film() {
      plans = [plan(false), plan(true)];
      const p = plans[+split], out = [{ s: "input", t: 0, hold: 2.5 }, { s: "group", t: 10 / T, hold: 2.5 }];
      if (p.cut) out.push({ s: "split", t: p.start, hold: 2.5 });
      for (let t = p.start + STEP; t < p.end - 1; t += STEP) out.push({ s: "run", t, hold: out[out.length - 1].s === "run" ? 1 : 2.4 });
      out.push({ s: "end", t: p.end, hold: 2 });
      // The keys lie in the order of their first digits. A second split orders the keys of the large group by the next digit.
      const big = p.jobs.filter((j) => j.g === BIG), from = big[0].from, to = big[big.length - 1].to, inner = range(to - from, (i) => from + i).sort((a, b) => second[a] - second[b]);
      rank = range(N);
      if (p.cut) inner.forEach((k, i) => { rank[k] = from + i; });
      jobOf = new Array(N);
      p.jobs.forEach((j) => { for (let i = j.from; i < j.to; i++) jobOf[i] = j; });
      // The place and the moment of each key in the lane of its thread.
      const x = [], y = [], c = [], at = [];
      for (let i = 0; i < N; i++) { const j = jobOf[i], [a, b] = inLane(j, i - j.from); x.push(a / W); y.push(b / H); c.push(tint(j)); at.push(j.at + (a - X(j.at)) / U); }
      light = { x, y, c, at };
      return out;
    }
    const tint = (j) => (j.sub < 0 ? j.g : j.sub), inStrip = (r, y) => [LX + P * (Math.floor(r / ROWS) + 0.5), y + P * ((r % ROWS) + 0.5 - ROWS / 2)];
    const inLane = (j, i) => [X(j.at) + P * (Math.floor(i / ROWS) + 0.5), LANE(j.t) + P * ((i % ROWS) + 0.5 - ROWS / 2)];

    function draw(f, i, instant) {
      const p = plans[+split], list = [], before = i ? player.frames[i - 1].t : 0, run = f.s === "run" || f.s === "end", secs = instant ? 0 : run ? 0.95 : 0.7, line = { time: secs || null, ease: "lin" };
      const x = [], y = [], c = [], delay = [];
      for (let k = 0; k < N; k++) {
        const r = f.s === "input" || f.s === "group" ? k : rank[k], j = jobOf[r], here = run && j.at < f.t - 0.01, own = f.s === "input" || f.s === "group" ? j.g : tint(j);
        const [a, b] = here ? inLane(j, r - j.from) : f.s === "input" ? inStrip(input[k], IN) : inStrip(r, MID);
        x.push(a / W); y.push(b / H); c.push(here ? 16 + tint(j) : own); delay.push(run ? 0 : (0.5 * a) / W);
      }
      keys.set({ x, y, c, delay }, { time: run ? 0.6 : 1.2, instant });
      if (light) { built.clear(); built.set(light, { instant: true }); light = null; }      // after the other cloud, so it's drawn above it
      if (instant || i === 0) board.clock(f.t, 0); else { board.clock(before, 0); board.clock(f.t, secs); }

      // The input and the groups.
      range(T, (t) => list.push({ k: `in${t}`, t: "area", x: X(25 * t) + 1, y: IN - HI / 2 - 3, w: 25 * U - 2, h: HI + 6, r: 6, c: "is-c7 is-soft" }));
      [["input", "4 quarters", IN], ["groups", "by first digit", MID]].forEach(([s, sub, q]) => list.push({ k: `n${s}`, t: "text", x: 0, y: q - 7, s, a: "start", c: "is-strong", f: 13.5 }, { k: `m${s}`, t: "text", x: 0, y: q + 9, s: sub, a: "start", f: 11 }));
      const groups = plans[0].jobs;
      groups.forEach((j) => { const a = X(j.from / 18), w = X(j.to / 18) - a, large = j.g === BIG && share > 100 / (2 * T); list.push({ k: `g${j.g}`, t: "area", x: a + 0.8, y: MID - HI / 2 - 3, w: Math.max(2, w - 1.6), h: HI + 6, r: 5, c: `is-soft ${large ? "is-cur" : "is-c7"}` }); if (w > 9) list.push({ k: `d${j.g}`, t: "text", x: a + w / 2, y: MID - HI / 2 - 12, s: large && w > 190 ? `${hex(j.g).slice(1)}, with ${share} % of the keys` : hex(j.g).slice(1), c: large ? "is-num is-cur" : "is-num", f: 12.5, o: f.s === "input" ? 0.35 : 1 }); });

      // A lane for each thread. All lanes have the same axis of time, and 1 % of the keys takes one unit.
      range(T, (t) => {
        list.push({ k: `l${t}`, t: "area", x: LX, y: LANE(t) - HI / 2 - 2, w: 100 * U, h: HI + 4, r: 6, c: "is-c7 is-soft" }, { k: `lt${t}`, t: "text", x: 0, y: LANE(t), s: `thread ${t + 1}`, a: "start", c: "is-strong", f: 13 });
        if (f.t > 0) list.push({ k: `gr${t}`, t: "area", x: LX, y: LANE(t) - HI / 2, w: U * Math.min(f.t, p.start), h: HI, r: 4, c: "is-c7", start: [LX, LANE(t) - HI / 2, 0.5, HI], ...line });
        const w = U * (f.t - p.free[t]);
        if (run && w > 3) list.push({ k: `w${t}`, t: "area", x: X(p.free[t]) + 1, y: LANE(t) - HI / 2, w: w - 1, h: HI, r: 4, c: "is-bad is-dash", start: [X(p.free[t]) + 1, LANE(t) - HI / 2, 0.5, HI], ...line });
        // At the end, the line of the other variant stands next to the word and not in it.
        let wx = X(p.free[t]) + w / 2;
        const line2 = f.s === "end" && p.cut !== plans[+!split].cut ? X(plans[+!split].end) : -99;
        if (Math.abs(wx - line2) < 56) wx = line2 + (line2 < wx ? 56 : -56);
        if (run && w > 64 && wx - 50 > X(p.free[t]) - (f.s === "end" ? 0 : 30) && wx + 50 < X(f.t) + (f.s === "end" ? 0 : 30)) list.push({ k: `wt${t}`, t: "text", x: wx, y: LANE(t), s: f.s === "end" ? `waits for ${(p.end - p.free[t]).toFixed(1)}` : "waits", c: "is-bad", f: 13, ...line });
      });
      if (run) for (const j of p.jobs) if (j.at < f.t - 0.01 && U * j.size > 11) list.push({ k: `j${j.g}-${j.sub}`, t: "text", x: X(j.at + j.size / 2), y: LANE(j.t) - HI / 2 - 8, s: hex(j.g).slice(1) + (j.sub < 0 ? "" : hex(j.sub).slice(1)), c: "is-num", f: 11, delay: secs * 0.6 });
      list.push({ k: "axis", t: "line", x: LX, y: AXIS, x2: X(100), y2: AXIS, c: "is-axis" }, ...range(6, (q) => ({ k: `t${q}`, t: "text", x: X(20 * q) + (q === 5 ? -10 : 0), y: AXIS + 11, s: String(20 * q), c: "is-tick" })), { k: "an", t: "text", x: 0, y: AXIS + 11, s: "time", a: "start" });
      // A moment is a line in each lane, so that it doesn't go through the names between the lanes.
      const moment = (k, time, more) => range(T, (t) => list.push({ k: `${k}${t}`, t: "line", x: X(time), y: LANE(t) - HI / 2 - 1, x2: X(time), y2: t === T - 1 ? AXIS : LANE(t) + HI / 2, ...more }));
      moment("now", f.t, { c: "is-cur is-bold", o: f.t > 0 ? 1 : 0, g: 0.15, ...line });
      if (f.s === "end") {
        const other = plans[+!split].end, side = other < p.end ? -1 : 1, to = other > 78 ? -1 : side, late = instant ? 0 : 0.9;
        list.push({ k: "nowl", t: "line", x: X(p.end), y: LANE(0) - HI / 2 - 34, x2: X(p.end), y2: LANE(0) - HI / 2 - 18, c: "is-cur is-bold", delay: late, g: 0 }, { k: "nowt", t: "text", x: X(p.end) - 9 * side, y: LANE(0) - HI / 2 - 27, s: p.end.toFixed(1), a: side < 0 ? "start" : "end", c: "is-num is-cur", f: 15, delay: late });
        if (p.cut || plans[+!split].cut) moment("alt", other, { c: "is-c0 is-dash", delay: late });
        if (p.cut || plans[+!split].cut) list.push({ k: "altl", t: "line", x: X(other), y: LANE(0) - HI / 2 - 34, x2: X(other), y2: LANE(0) - HI / 2 - 18, c: "is-c0", delay: late }, { k: "altt", t: "text", x: X(other) + 9 * to, y: LANE(0) - HI / 2 - 27, s: `${other.toFixed(1)} ${split ? "without the split" : "with a second split"}`, a: to < 0 ? "end" : "start", c: "is-strong is-c0", f: 13, delay: late });
      }
      board.draw(list, instant);
      show([["time", f.t.toFixed(1), "is-cur"], ["one thread for each group", `${plans[0].speed.toFixed(2)}×`], ["split again", `${plans[1].speed.toFixed(2)}×`]]);
      ui.setCaption(say(f));
    }

    function say(f) {
      const p = plans[+split], waiting = p.free.filter((t) => t < f.t - 0.5).length, large = share > 100 / (2 * T);
      if (f.s === "input") return `The dots are keys, coloured by their first digit, and ${share} % of them start with the digit 2. Every one of the 4 threads gets a quarter of the input.`;
      if (f.s === "group") return "All of the threads **group** the keys by their first digit. In this model, this takes a tenth of the time that one thread requires for the whole tree.";
      if (f.s === "split") return "Group 2 contains more than n / (2T) keys, which is 12.5 % of them. All of the threads therefore **split it again** by the next digit, into 16 small groups.";
      if (f.s === "run") return waiting && !split && large ? `All of the other groups are finished. ${["", "One thread", "Two threads", "Three threads"][waiting]} must now **wait** for the one that builds group 2.` : "Whenever a thread is free, it takes the next group, sorts it and builds its subtree.";
      const speed = `**${p.speed.toFixed(1)} times faster**`;
      if (!large) return `Since no group is much larger than the others, 4 threads are ${speed} than one.`;
      if (split) return `With the large group shared by all of the threads, the build is ${speed} than with one thread.${share === 70 ? " For 4,000,000 keys, we measured a factor of 2.3–2.9." : ""}`;
      return `Since a single thread must build the large group, 4 threads are only ${speed} than one.${share === 70 ? " For 4,000,000 keys, we measured a factor of 1.32." : ""}`;
    }

    let player = null;
    player = new Player(fig, { frames: film(), interval: 1000, say, apply(f, i, instant) { draw(f, i, instant && !soft); if (!soft) board.follow(X(f.t), instant); } });
    function change(run) {
      player.touched = true;
      const last = player.i === player.frames.length - 1, next = film();
      player.i = last ? next.length - 1 : Math.min(player.i, next.length - 2);
      if (run && !reduced.matches) { player.i = 1; player.setFrames(next, true); player.play(); return; }
      soft = true; player.setFrames(next, true); soft = false;
    }
    const tool = tools(ui);
    tool.toggle("Groups", [["once", names[0]], ["again", names[1]]], "once", (v) => { split = v === "again"; change(true); });
    tool.slider("Keys with the digit 2", { min: 7, max: 90, value: share, format: (v) => `${v} %` }, (v) => { share = v; change(false); });
    player.playWhenVisible();
  });

  /* --------------------------------------------- the keys of two curves */
  // The place of a cell on the Z-order curve, and on the Hilbert curve through a grid of n * n cells (n is a power of 2).
  const zKey = (x, y) => range(16).reduce((d, i) => d + (((x >> i) & 1) + 2 * ((y >> i) & 1)) * 4 ** i, 0);
  function hKey(n, x, y) {
    let d = 0;
    for (let s = n >> 1; s > 0; s >>= 1) {
      const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
      d += s * s * ((3 * rx) ^ ry);
      if (!ry) { if (rx) { x = n - 1 - x; y = n - 1 - y; } [x, y] = [y, x]; }
    }
    return d;
  }

  /* ---------------------------------------- a box, and its runs of keys */
  register("sfc-ranges", (fig) => {
    const W = 872, H = 432, N = 16, C = 20, X0 = 24, Y0 = 9, SIDE = N * C, ALL = N * N, NX = 12, NU = 848 / ALL, NY = 384, PX = 398, PW = W - PX - 4, MAX = 10, TONES = [5, 0, 2, 1, 3, 6];
    const CURVES = { z: { name: "Z-order", key: zKey }, h: { name: "Hilbert", key: (x, y) => hKey(N, x, y) } };
    for (const c of Object.values(CURVES)) { c.cells = []; c.of = range(ALL, (i) => { const x = i % N, y = Math.floor(i / N), k = c.key(x, y); c.cells[k] = [x, y]; return k; }); }
    const ui = frame(fig, { title: "A box on a space-filling curve" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const at = ([x, y]) => [X0 + C * (x + 0.5), Y0 + C * (N - 0.5 - y)], keyX = (k) => NX + NU * k;
    let curve = "z", box = { x: 5, y: 3, w: 6, h: 5 }, soft = false, grip = null;

    // The runs of consecutive keys among the cells of a box.
    function runs(c, b) {
      const keys = [];
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) keys.push(c.of[y * N + x]);
      keys.sort((p, q) => p - q);
      const out = [];
      for (const k of keys) if (out.length && out[out.length - 1][1] === k - 1) out[out.length - 1][1] = k; else out.push([k, k]);
      return out;
    }
    // How often each number of ranges comes up, over all places of a box of this size.
    const cache = new Map();
    function places(id, w, h) {
      const name = `${id} ${w} ${h}`;
      if (!cache.has(name)) {
        const count = [];
        let sum = 0, n = 0;
        for (let y = 0; y + h <= N; y++) for (let x = 0; x + w <= N; x++) { const r = runs(CURVES[id], { x, y, w, h }).length; count[r] = (count[r] || 0) + 1; sum += r; n++; }
        cache.set(name, { count, mean: sum / n, n });
      }
      return cache.get(name);
    }
    // The part of the line from cell p to cell q that is inside the box.
    function clip(p, q) {
      const [ax, ay] = at(p), [bx, by] = at(q), l = X0 + C * box.x, r = l + C * box.w, b = Y0 + C * (N - box.y), t = b - C * box.h;
      let s = 1;
      if (bx > r) s = Math.min(s, (r - ax) / (bx - ax)); if (bx < l) s = Math.min(s, (l - ax) / (bx - ax));
      if (by > b) s = Math.min(s, (b - ay) / (by - ay)); if (by < t) s = Math.min(s, (t - ay) / (by - ay));
      return [ax + s * (bx - ax), ay + s * (by - ay)];
    }

    function draw(pos, _, instant) {
      const list = [], c = CURVES[curve], mine = runs(c, box), low = mine[0][0], high = mine[mine.length - 1][1], runOf = new Array(ALL).fill(-1);
      mine.forEach(([a, b], j) => { for (let k = a; k <= b; k++) runOf[k] = j; });
      const old = player && !soft ? Math.min(pos, player.frames[Math.max(0, player.i - 1)].pos) : pos, tone = (j) => `is-c${TONES[j % TONES.length]}`, wait = (k) => (instant || soft || k < old ? 0 : 0.42 * ((k - old) / 16));

      // The grid, and the curve through all cells. Its pieces inside the box have colours.
      list.push({ k: "grid", t: "area", x: X0 - 1, y: Y0 - 1, w: SIDE + 2, h: SIDE + 2, r: 8, c: "is-c7 is-soft" });
      for (let i = 0; i <= 16; i += 4) if (i % 16) list.push({ k: `gv${i}`, t: "line", x: X0 + C * i, y: Y0, x2: X0 + C * i, y2: Y0 + SIDE, c: i === 8 ? "is-axis" : "is-grid" }, { k: `gh${i}`, t: "line", x: X0, y: Y0 + C * i, x2: X0 + SIDE, y2: Y0 + C * i, c: i === 8 ? "is-axis" : "is-grid" });
      [0, 5, 10, 15].forEach((v) => list.push({ k: `tx${v}`, t: "text", x: at([v, 0])[0], y: Y0 + SIDE + 11, s: String(v), c: "is-tick" }, { k: `ty${v}`, t: "text", x: X0 - 7, y: at([0, v])[1], s: String(v), a: "end", c: "is-tick" }));
      list.push({ k: "tx", t: "text", x: at([2.5, 0])[0], y: Y0 + SIDE + 11, s: "x", c: "is-strong" }, { k: "ty", t: "text", x: X0 - 7, y: at([0, 2.5])[1], s: "y", a: "end", c: "is-strong" });
      for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) { const k = c.of[y * N + x], [cx, cy] = at([x, y]); list.push({ k: `c${x}-${y}`, t: "area", x: cx - 9, y: cy - 9, w: 18, h: 18, r: 4, c: `${tone(runOf[k])} is-soft`, o: k < pos ? 1 : 0.45, delay: wait(k) }); }
      for (let k = 0; k < ALL - 1; k++) {
        const [x, y] = at(c.cells[k]), [x2, y2] = at(c.cells[k + 1]), j = runOf[k], inside = j >= 0 && runOf[k + 1] === j, past = k < pos;
        list.push({ k: `s${k}`, t: "line", x, y, x2, y2, c: inside ? `${tone(j)} ${past ? "is-wide" : ""}` : "is-c7", o: inside ? (past ? 1 : 0.6) : past ? 0.75 : 0.3, delay: wait(k), g: 0 });
      }
      mine.forEach(([a, b], j) => {
        for (const [name, k, next] of [["in", a, a - 1], ["out", b, b + 1]]) if (next >= 0 && next < ALL) { const [x, y] = at(c.cells[k]), [x2, y2] = clip(c.cells[k], c.cells[next]); list.push({ k: `${name}${j}`, t: "line", x, y, x2, y2, c: `${tone(j)} ${k < pos ? "is-wide" : ""}`, o: k < pos ? 1 : 0.6, delay: wait(k), g: 0 }); }
      });
      const bx = X0 + C * box.x, by = Y0 + C * (N - box.y - box.h);
      list.push({ k: "box", t: "area", x: bx - 1, y: by - 1, w: C * box.w + 2, h: C * box.h + 2, r: 6, c: "is-cur is-line is-grab", say: "the box" }, { k: "corner", t: "dot", x: bx + C * box.w, y: by, r: 7, c: "is-cur is-f is-grab", g: 0.25, z: 0.6, say: "the corner of the box" });

      // The same pieces on the line of all keys.
      list.push({ k: "track", t: "area", x: NX - 2, y: NY - 13, w: NU * ALL + 4, h: 26, r: 5, c: "is-c7 is-soft" });
      mine.forEach(([a, b], j) => {
        const seen = clamp(pos - a, 0, b + 1 - a), w = NU * (b + 1 - a), run = instant || soft ? null : 0.4;
        list.push({ k: `r${j}`, t: "cell", x: keyX(a) + w / 2, y: NY, w: Math.max(2.6, w - 0.8), h: 20, r: Math.min(4, w / 3), c: tone(j) });
        if (seen) list.push({ k: `f${j}`, t: "cell", x: keyX(a) + (NU * seen) / 2, y: NY, w: Math.max(2.6, NU * seen - 0.8), h: 20, r: Math.min(4, w / 3), c: `${tone(j)} is-f`, start: [keyX(a), NY, 1, 20], time: run, delay: wait(a), g: pos < ALL && a >= old ? 0.25 : 0 });
      });
      list.push({ k: "now", t: "line", x: keyX(pos), y: NY - 15, x2: keyX(pos), y2: NY + 15, c: "is-cur is-bold", o: pos > 0 && pos < ALL ? 1 : 0, g: 0.3, time: instant || soft ? null : 0.45, ease: "lin" });
      [0, 64, 128, 192, 255].forEach((k) => list.push({ k: `k${k}`, t: "text", x: keyX(k) + (k === 255 ? -4 : k ? 0 : 3), y: NY - 22, s: k ? String(k) : "key 0", a: k ? null : "start", c: "is-tick" }));
      const cells = box.w * box.h, span = high - low + 1, mid = (keyX(low) + keyX(high + 1)) / 2, text = `one range from ${low} to ${high}: ${plural(span, "cell")}, ${span - cells} outside the box`, half = 3.4 * text.length;
      list.push({ k: "one", t: "path", d: `M${keyX(low)} ${NY + 16}v7H${keyX(high + 1)}v-7`, c: "is-c7" }, { k: "onet", t: "text", x: clamp(mid, NX + half, NX + NU * ALL - half), y: NY + 36, s: text });

      // For all places of a box of this size, how many ranges it needs. The column of this place is blue.
      list.push({ k: "pt", t: "text", x: PX, y: 14, s: `all ${places("z", box.w, box.h).n} places of a ${box.w} × ${box.h} box`, a: "start", c: "is-strong", f: 14 });
      const most = Math.max(14, places("z", box.w, box.h).count.length, places("h", box.w, box.h).count.length) - 1, bar = PW / most, barX = (r) => PX + bar * (r - 0.5);
      ["z", "h"].forEach((id, row) => {
        const p = places(id, box.w, box.h), base = 158 + 148 * row, here = runs(CURVES[id], box).length, top = Math.max(...p.count.filter(Boolean)), cur = id === curve;
        list.push({ k: `hn${id}`, t: "text", x: PX, y: base - 104, s: CURVES[id].name, a: "start", c: cur ? "is-strong is-cur" : "is-strong", f: 15 }, { k: `ha${id}`, t: "line", x: PX, y: base, x2: PX + PW, y2: base, c: "is-axis" });
        for (let r = 1; r <= most; r++) {
          const v = p.count[r] || 0, tall = v ? Math.max(3, (78 * v) / top) : 0, on = r === here;
          if (v) list.push({ k: `h${id}${r}`, t: "cell", x: barX(r), y: base - tall / 2, w: Math.min(30, bar * 0.76), h: tall, r: 3, c: on ? "is-cur is-f" : "is-c7", from: "bottom", g: on && cur ? 0.25 : 0 });
          list.push({ k: `l${id}${r}`, t: "text", x: barX(r), y: base + 10, s: String(r), c: on ? "is-num is-cur" : "is-tick", f: on ? 12.5 : 10.5 });
        }
        list.push({ k: `m${id}`, t: "line", x: barX(p.mean), y: base - 88, x2: barX(p.mean), y2: base, c: "is-c0 is-dash" }, { k: `mt${id}`, t: "text", x: barX(p.mean) + (barX(p.mean) > W - 130 ? -7 : 7), y: base - 90, s: `${p.mean.toFixed(2)} on average`, a: barX(p.mean) > W - 130 ? "end" : "start", c: "is-strong is-c0", f: 13 });
      });
      board.draw(list, instant && !soft);
      show([["cells", cells], ["ranges on the Z-order curve", runs(CURVES.z, box).length, curve === "z" ? "is-cur" : ""], ["on the Hilbert curve", runs(CURVES.h, box).length, curve === "h" ? "is-cur" : ""]]);
      ui.setCaption(say({ pos }));
    }

    function say({ pos }) {
      const { name } = CURVES[curve], cells = box.w * box.h, mean = (id) => places(id, box.w, box.h).mean.toFixed(2);
      if (!pos) return "The curve visits all of the 256 cells, and the position of a cell on the curve is its **key**. In the lower part of the figure, the same keys are on a line.";
      if (pos < ALL) return "We follow the curve from cell to cell. Whenever it enters the box, a new **range** of keys begins, and this range ends when the curve leaves the box.";
      return `On the ${name} curve, the ${cells} cells of this box form **${plural(runs(CURVES[curve], box).length, "range")}** of keys. Averaged over all places of such a box, it's ${mean("z")} ranges on the Z-order curve and ${mean("h")} on the Hilbert curve.`;
    }

    let player = null;
    player = new Player(fig, { frames: range(17, (i) => ({ pos: 16 * i, hold: i ? 1 : 6 })), interval: 480, say, apply({ pos }, i, instant) { draw(pos, i, instant); board.follow(pos < ALL ? 0 : W, instant); } });
    const again = () => { soft = true; player.touched = true; draw(player.frames[player.i].pos, player.i, false); soft = false; };
    const T = tools(ui);
    T.toggle("Curve", [["z", "Z-order"], ["h", "Hilbert"]], "z", (v) => { curve = v; again(); board.follow(0); });
    const wide = T.slider("Width", { min: 1, max: MAX, value: box.w }, (v) => resize(v, box.h)), high = T.slider("Height", { min: 1, max: MAX, value: box.h }, (v) => resize(box.w, v));
    function resize(w, h) { box = { x: Math.min(box.x, N - w), y: Math.min(box.y, N - h), w, h }; wide.set(w); high.set(h); again(); }
    board.drag((key, px, py, phase) => {
      const x = (px - X0) / C, y = N - (py - Y0) / C;
      if (phase === "start") grip = [x - box.x, y - box.y];
      const next = key === "corner" ? { ...box, w: clamp(Math.round(x) - box.x, 1, Math.min(MAX, N - box.x)), h: clamp(Math.round(y) - box.y, 1, Math.min(MAX, N - box.y)) } : { ...box, x: clamp(Math.round(x - grip[0]), 0, N - box.w), y: clamp(Math.round(y - grip[1]), 0, N - box.h) };
      if (next.x !== box.x || next.y !== box.y || next.w !== box.w || next.h !== box.h) { box = next; wide.set(box.w); high.set(box.h); again(); }
    });
    player.playWhenVisible();
  });

  /* ------------------------------------- the bits of a Morton key */
  register("morton-bits", (fig) => {
    const W = 872, H = 372, N = 16, C = 21, MX = 524, MY = 10, SIDE = N * C, BX = 84, BW = 46, ALL = N * N, SHADES = 32;
    const ROW = { x: 46, even: 116, key: 180, odd: 244, y: 314 }, col = (i) => BX + BW * (7.5 - i), bit = (v, i) => (v >> i) & 1;
    const ui = frame(fig, { title: "The Morton key of a point" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const at = ([x, y]) => [MX + C * (x + 0.5), MY + C * (N - 0.5 - y)], cells = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) cells[zKey(x, y)] = [x, y];
    let px = 5, py = 3, soft = false;

    // The whole curve is grey. The clock of the board stands at the key, and lights the curve up to it.
    const road = range(ALL - 1, (k) => [...at(cells[k]), ...at(cells[k + 1])]).flat();
    new Lines(board, [[mix("var(--vz-edge)", 60), 1.4]]).set({ ends: road, kind: range(ALL - 1, () => 0) });
    new Lines(board, range(SHADES, (i) => [ramp(i / (SHADES - 1)), 4.2]), { fade: 0.004 }).set({ ends: road, kind: range(ALL - 1, (k) => Math.floor((SHADES * k) / ALL)), from: range(ALL - 1, (k) => k / ALL), to: range(ALL - 1, (k) => (k + 1) / ALL) });

    const STEPS = ["start", "x", "y", "p3", "p2", "p1", "p0", "back"];
    function draw(s, _, instant) {
      const step = STEPS.indexOf(s), key = zKey(px, py), list = [], wait = (t) => (instant || soft ? 0 : t), hasX = step >= 1, hasY = step >= 2, level = s[0] === "p" ? +s[1] : s === "back" ? 0 : 4, pair = s[0] === "p" ? level : -1;

      // The number x falls through its mask into the even places of the key, and y rises through its mask into the odd ones.
      for (let i = 0; i < 8; i++) list.push({ k: `n${i}`, t: "text", x: col(i), y: 14, s: String(i), c: "is-tick" });
      [["x", ROW.x, `x = ${px}`, "is-strong is-c5"], ["even", ROW.even, "mask 0x55", ""], ["key", ROW.key, "key", "is-strong"], ["odd", ROW.odd, "mask 0xAA", ""], ["y", ROW.y, `y = ${py}`, "is-strong is-c0"]].forEach(([k, y, t, c]) => list.push({ k: `t${k}`, t: "text", x: BX - 12, y, s: t, a: "end", c, f: c ? 15 : 12.5 }));
      for (const [name, v, tone, low, mask, side] of [["x", px, "is-c5", 0, "even", 1], ["y", py, "is-c0", 1, "odd", -1]]) {
        const there = name === "x" ? hasX : hasY, now = s === name;
        for (let i = 0; i < 8; i++) {
          const open = i % 2 === low;
          list.push({ k: `${mask}${i}`, t: "cell", x: col(i), y: ROW[mask], w: 40, h: 24, r: 5, s: open ? "1" : "0", f: 12.5, c: `is-mono ${open ? tone : "is-bare"}`, o: open ? 1 : 0.5, g: 0 });
          if (i > 3) { list.push({ k: `${name}${i}`, t: "text", x: col(i), y: ROW[name], s: "0", c: "is-num", o: 0.35, f: 15 }); continue; }
          const b = bit(v, i), from = [col(i), ROW[name]], to = [col(2 * i + low), ROW.key];
          if (now) list.push({ k: `w${name}${i}`, t: "line", x: from[0], y: from[1] + 20 * side, x2: to[0], y2: ROW[mask] - 16 * side, c: tone, head: 7, start: [from[0], from[1] + 20 * side], delay: wait(0.1 * i), g: 0 }, { k: `d${name}${i}`, t: "line", x: to[0], y: ROW[mask] + 14 * side, x2: to[0], y2: to[1] - 24 * side, c: tone, start: [to[0], ROW[mask] + 14 * side], delay: wait(0.1 * i + 0.2), g: 0 });
          list.push({ k: `${name}${i}`, t: "cell", x: from[0], y: from[1], w: 40, h: 36, r: 8, s: s === "back" ? "" : String(b), f: 17, c: s === "back" ? "is-slot" : `is-mono is-pick ${tone} ${b ? "is-f" : ""}`, g: 0, say: `bit ${i} of ${name}, now ${b}` });
          if (there) list.push({ k: `k${name}${i}`, t: "cell", x: to[0], y: to[1], w: 42, h: 44, r: 9, s: String(b), f: 20, c: `is-mono ${tone} ${b ? "is-f" : ""}`, start: [from[0], from[1], 40, 36], hop: 0, delay: wait(0.1 * i), z: 0.4, g: now || pair === i ? 0.3 : 0, o: pair >= 0 && pair !== i ? 0.45 : 1 });
          if (s === "back") list.push({ k: `b${name}${i}`, t: "cell", x: from[0], y: from[1], w: 40, h: 36, r: 8, s: String(b), f: 17, c: `is-mono is-pick ${tone} ${b ? "is-f" : ""}`, start: [to[0], to[1], 42, 44], hop: 0, delay: wait(0.1 * i), g: 0.2, say: `bit ${i} of ${name}, now ${b}` });
        }
      }
      for (let i = 0; i < 8; i++) if (!(i % 2 ? hasY : hasX)) list.push({ k: `slot${i}`, t: "cell", x: col(i), y: ROW.key, w: 42, h: 44, r: 9, c: "is-slot", g: 0 });
      if (hasY) list.push({ k: "value", t: "text", x: BX + 8 * BW + 8, y: ROW.key, s: `= ${key}`, a: "start", c: "is-num is-cur", f: 17, delay: wait(0.4) });
      if (pair >= 0) list.push({ k: "pair", t: "area", x: col(2 * pair + 1) - 25, y: ROW.key - 27, w: BW + 50, h: 54, r: 12, c: "is-cur is-line", g: 0.3 });

      // On the map, each pair of bits from the top chooses a quadrant of the quadrant before.
      list.push({ k: "map", t: "area", x: MX - 3, y: MY - 3, w: SIDE + 6, h: SIDE + 6, r: 8, c: "is-c7 is-line is-grab is-across", say: `the map, the point is at ${px}, ${py}` });
      for (let l = 3; l >= level; l--) {
        const size = 2 ** l, x0 = (px >> l) << l, y0 = (py >> l) << l, ux = (px >> (l + 1)) << (l + 1), uy = (py >> (l + 1)) << (l + 1);
        list.push({ k: `f${l}`, t: "area", x: MX + C * x0, y: MY + C * (N - y0 - size), w: C * size, h: C * size, r: Math.min(6, 3 + l), c: `is-cur ${l === pair ? "" : "is-line"}`, start: [MX + C * ux, MY + C * (N - uy - 2 * size), 2 * C * size, 2 * C * size], g: l === pair ? 0.3 : 0 });
        // The names of the four quadrants. Around the last four cells there's more room for them.
        if (l === pair) for (let q = 0; q < 4; q++) {
          const mine = q === 2 * bit(py, l) + bit(px, l), out = l ? 0.5 : 1.35, sx = q % 2 ? 1 : -1, sy = q > 1 ? -1 : 1, w = l > 1 ? 34 : 26;
          list.push({ k: `q${q}`, t: "cell", x: clamp(MX + C * (ux + size * (1 + out * sx)), MX + 14, MX + SIDE - 14), y: clamp(MY + C * (N - uy - size * (1 - out * sy)), MY + 11, MY + SIDE - 11), w, h: l > 1 ? 24 : 18, r: 6, s: q.toString(2).padStart(2, "0"), c: `is-mono ${mine ? "is-cur is-f" : ""}`, f: l > 1 ? 15 : 12, g: 0 });
        }
      }
      const [cx, cy] = at([px, py]), left = px > 11;
      list.push({ k: "vx", t: "line", x: cx, y: cy + 8, x2: cx, y2: MY + SIDE, c: "is-c5 is-dash" }, { k: "vy", t: "line", x: MX, y: cy, x2: cx - 8, y2: cy, c: "is-c0 is-dash" });
      list.push({ k: "lx", t: "text", x: cx, y: MY + SIDE + 13, s: String(px), c: "is-num is-c5", f: 14 }, { k: "ly", t: "text", x: MX - 9, y: cy, s: String(py), a: "end", c: "is-num is-c0", f: 14 });
      list.push({ k: "point", t: "dot", x: cx, y: cy, r: 8, c: "is-cur is-f is-grab", g: 0.3, z: 0.7, say: `the point ${px}, ${py}` });
      if (hasY && pair < 0) list.push({ k: "tag", t: "cell", x: cx + (left ? -44 : 44), y: cy + (cy < 30 ? 17 : -17), w: 58, h: 22, r: 7, s: `key ${key}`, f: 12.5, c: "is-cur", g: 0 });
      board.draw(list, instant && !soft);
      board.clock(hasY ? key / ALL : 0, instant && !soft ? 0 : soft ? 0.35 : 0.9);
      show([["x", px.toString(2).padStart(4, "0")], ["y", py.toString(2).padStart(4, "0")], ["key", hasY ? `${key.toString(2).padStart(8, "0")} = ${key}` : "–", "is-cur"]]);
      ui.setCaption(say(s));
    }

    function say(s) {
      const key = zKey(px, py), pair = +s[1];
      if (s === "start") return `The coordinates x = ${px} and y = ${py} have 4 bits each. The key of this point must therefore have 8 bits, with a place for every bit of x and y.`;
      if (s === "x") return "`pdep` puts the bits of x, in order, into the places where the **mask** has a 1. For the mask 0x55, these are the even places.";
      if (s === "y") return `A second \`pdep\` puts the bits of y into the odd places, and an OR joins the two numbers. The result is the **Morton key** ${key}, the position of the point on the curve.`;
      if (s === "back") return "`pext` does the opposite: it takes the bits of the key at the 1 bits of the mask and packs them at the bottom. This gives us x and y back.";
      const where = `${bit(py, pair) ? "upper" : "lower"} ${bit(px, pair) ? "right" : "left"}`, bits = `${bit(py, pair)}${bit(px, pair)}`;
      return pair === 3 ? `The top two bits of the key are ${bits}. They tell us that the point is in the **${where} quadrant** of the map.` : pair ? `The next two bits are ${bits}, which stands for the **${where}** quadrant of this quadrant.` : `The last two bits are ${bits}, which stands for the **${where}** one of the last four cells.`;
    }

    let player = null;
    player = new Player(fig, { frames: STEPS, interval: 2400, say, apply(s, i, instant) { draw(s, i, instant); board.follow(/^p\d/.test(s) ? W : 0, instant); } });
    function take(x, y) {
      if (x === px && y === py) return;
      px = x; py = y; sx.set(x); sy.set(y); player.touched = true; player.pause();
      soft = true; draw(player.frames[player.i], player.i, true); soft = false;
    }
    const T = tools(ui), sx = T.slider("x", { min: 0, max: 15, value: px }, (v) => take(v, py)), sy = T.slider("y", { min: 0, max: 15, value: py }, (v) => take(px, v));
    board.pick((k) => { const q = k.replace(/^b(?=[xy])/, ""), i = +q[1]; take(q[0] === "x" ? px ^ (1 << i) : px, q[0] === "y" ? py ^ (1 << i) : py); });
    board.drag((_, x, y) => take(clamp(Math.floor((x - MX) / C), 0, N - 1), clamp(Math.floor(N - (y - MY) / C), 0, N - 1)));
    player.playWhenVisible();
  });

  /* ----------------------------------- rings of squares and of hexagons */
  // A circle as a path of short lines, without the parts outside of the box [x, y, w, h].
  function hoop(cx, cy, r, [x, y, w, h]) {
    let d = "", was = false;
    for (let i = 0; i <= 120; i++) {
      const a = (i / 60) * Math.PI, px = cx + r * Math.cos(a), py = cy + r * Math.sin(a), is = px >= x && px <= x + w && py >= y && py <= y + h;
      if (is) d += `${was ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`;
      was = is;
    }
    return d;
  }

  register("hex-cells", (fig) => {
    const W = 872, H = 416, S = 28, CY = 198, KMAX = 5, HALF = [184, 153], DOTS = 1700;
    const SIDE = Math.sqrt((2 * S * S) / (3 * Math.sqrt(3))), WIDE = Math.sqrt(3) * SIDE;           // hexagons with the area of a square
    const V = (r) => 0.1 + (0.8 * r) / KMAX, SHADE = range(KMAX + 1, (r) => ramp(V(r)));
    // The cell of a place: the nearest centre. For hexagons, we round three coordinates whose sum is 0.
    function hexOf(x, y) {
      const r = y / (1.5 * SIDE), q = x / WIDE - r / 2, s = -q - r;
      let [a, b, c] = [q, r, s].map(Math.round);
      const [da, db, dc] = [Math.abs(a - q), Math.abs(b - r), Math.abs(c - s)];
      if (da > db && da > dc) a = -b - c; else if (db > dc) b = -a - c;
      return [a, b];
    }
    const SHAPES = [
      { id: "s", name: "squares", cx: 214, step: S, of: (x, y) => [Math.round(x / S), Math.round(y / S)], at: ([i, j]) => [S * i, S * j], far: (i, j) => Math.max(Math.abs(i), Math.abs(j)), size: (k) => (2 * k + 1) ** 2, rule: "(2k + 1)²", corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [(S / 2) * x, (S / 2) * y]), cells: [] },
      { id: "h", name: "hexagons", cx: 658, step: WIDE, of: hexOf, at: ([q, r]) => [WIDE * (q + r / 2), 1.5 * SIDE * r], far: (q, r) => (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2, size: (k) => 1 + 3 * k * (k + 1), rule: "1 + 3k(k + 1)", corners: range(6, (i) => [SIDE * Math.cos(((2 * i + 1) * Math.PI) / 6), SIDE * Math.sin(((2 * i + 1) * Math.PI) / 6)]), cells: [] },
    ];
    for (const g of SHAPES) {
      for (let j = -5; j <= 5; j++) for (let i = -9; i <= 9; i++) if (Math.abs(g.at([i, j])[0]) <= 6 * g.step + 1) g.cells.push([i, j]);
      g.has = new Set(g.cells.map(String));
      // The part of the area of all cells within k steps that is in a circle with the same area.
      g.round = range(KMAX + 1, (k) => {
        const r2 = (g.size(k) * S * S) / Math.PI, step = ((k + 1) * S) / 80;
        let all = 0, inside = 0;
        for (let x = step / 2; x < 80 * step; x += step) for (let y = step / 2; y < 80 * step; y += step) if (g.far(...g.of(x, y)) <= k) { all++; if (x * x + y * y <= r2) inside++; }
        return inside / all;
      });
    }

    const ui = frame(fig, { title: "Rings of squares and hexagons" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    let p = [4, -3], held = 0;

    // The same orders of a city on both grids: groups around some centres, and the rest anywhere.
    const rand = rng(21), normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()), CENTRES = [[10, 0, 44], [-98, 56, 24], [88, -78, 28], [110, 84, 22], [-75, -88, 26]], orders = [];
    while (orders.length < DOTS) {
      const [cx, cy, s] = CENTRES[Math.floor(rand() ** 1.5 * CENTRES.length)], q = rand() < 0.72 ? [cx + s * normal(), cy + s * normal()] : [(2 * rand() - 1) * HALF[0], (2 * rand() - 1) * HALF[1]];
      if (SHAPES.every((g) => g.has.has(String(g.of(...q))))) orders.push(q);
    }
    const cellOf = SHAPES.map((g) => orders.map((q) => g.of(...q)));
    const dots = new Points(board, [0, 0, W, H], { palette: [...SHADE, mix(KINDS[7], 55)], size: 2.8, arc: 0, under: true });
    const X = SHAPES.flatMap((g) => orders.map((q) => (g.cx + q[0]) / W)), Y = SHAPES.flatMap(() => orders.map((q) => (CY + q[1]) / H));
    const poly = (g, cell, s) => { const [x, y] = g.at(cell); return `M${g.corners.map(([a, b]) => `${(g.cx + x + s * a).toFixed(1)} ${(CY + y + s * b).toFixed(1)}`).join("L")}Z`; };
    // The borders of all cells, each one once.
    {
      const ends = [], seen = new Set();
      for (const g of SHAPES) for (const c of g.cells) g.corners.forEach((a, i) => {
        const b = g.corners[(i + 1) % g.corners.length], [x, y] = g.at(c), e = [g.cx + x + a[0], CY + y + a[1], g.cx + x + b[0], CY + y + b[1]], key = `${Math.round(e[0] + e[2])} ${Math.round(e[1] + e[3])}`;
        if (!seen.has(key)) { seen.add(key); ends.push(...e); }
      });
      new Lines(board, [[mix("var(--vz-edge)", 75), 1]]).set({ ends, kind: range(ends.length / 4, () => 0) });
    }

    function draw(k, _, instant) {
      const list = [], c = [], count = [];
      SHAPES.forEach((g, side) => {
        const home = g.of(...p), dist = ([i, j]) => g.far(i - home[0], j - home[1]), rings = range(k + 1, () => ""), [hx, hy] = g.at(home), X0 = g.cx + hx, Y0 = CY + hy, box = [g.cx - 206, CY - 178, 412, 356];
        for (const q of g.cells) if (dist(q) <= k) rings[dist(q)] += poly(g, q, 0.95);
        let n = 0;
        for (const q of cellOf[side]) { const r = dist(q); c.push(r <= k ? r : KMAX + 1); n += r <= k; }
        count.push(n);
        rings.forEach((d, r) => { if (d) list.push({ k: `${g.id}r${r}`, t: "path", d, c: "is-fill", v: V(r) }, { k: `${g.id}b${r}`, t: "path", d, v: V(r), o: 0.8, g: 0 }); });

        // The circle with the same area, and the distances to the nearest and the farthest cells of the last ring.
        const radius = Math.sqrt((g.size(k) * S * S) / Math.PI), ring = hoop(X0, Y0, radius, box);
        if (k && ring) list.push({ k: `${g.id}o`, t: "path", d: ring, c: "is-cur is-dash" });
        if (k) {
          const last = g.cells.map((q) => [q, dist(q)]).filter(([, r]) => r === k).map(([q]) => { const [x, y] = g.at(q); return { x, y, d: Math.hypot(x - hx, y - hy) / g.step }; }), name = (d) => (Math.abs(d - Math.round(d)) < 0.005 ? String(Math.round(d)) : d.toFixed(2));
          const ends = k === 1 ? last : [Math.min, Math.max].map((f) => { const d = f(...last.map((q) => q.d)); return last.filter((q) => Math.abs(q.d - d) < 0.01).sort((a, b) => b.x - a.x || a.y - b.y)[0]; });
          ends.forEach((q, i) => list.push({ k: `${g.id}l${i}`, t: "line", x: X0, y: Y0, x2: g.cx + q.x, y2: CY + q.y, c: q.d > k + 0.01 ? "is-bad is-bold" : "is-strong is-bold", start: [X0, Y0], g: 0 }, { k: `${g.id}e${i}`, t: "dot", x: g.cx + q.x, y: CY + q.y, r: 3.4, c: q.d > k + 0.01 ? "is-bad is-f" : "is-c7 is-f", g: 0 }));
          const named = k === 1 ? [ends.find((q) => q.d < 1.01 && q.x > hx + 1 && Math.abs(q.y - hy) < 1), ends.find((q) => q.d > 1.01 && q.x > hx && q.y < hy)] : ends;
          named.filter(Boolean).forEach((q, i) => { const s = 1 + 26 / Math.max(20, q.d * g.step), w = name(q.d).length > 1 ? 40 : 24; list.push({ k: `${g.id}d${i}`, t: "cell", x: g.cx + hx + (q.x - hx) * s, y: CY + hy + (q.y - hy) * s, w, h: 20, r: 6, s: name(q.d), f: 13, c: `is-mono ${q.d > k + 0.01 ? "is-bad is-f" : "is-c7 is-f"}`, g: 0 }); });
        }
        list.push({ k: `${g.id}n`, t: "text", x: g.cx, y: 9, s: g.name, c: "is-strong", f: 15 }, { k: `${g.id}s`, t: "text", x: g.cx, y: H - 26, s: `${g.rule} = ${plural(g.size(k), "cell")}`, c: "is-num is-cur", f: 15 }, { k: `${g.id}q`, t: "text", x: g.cx, y: H - 7, s: k ? `${(100 * g.round[k]).toFixed(0)} % of the area is in the circle` : "the cell of the point", f: 12.5 });
        list.push({ k: `${g.id}map`, t: "area", x: box[0], y: box[1], w: box[2], h: box[3], c: "is-line is-soft is-grab is-across", say: `the point on the ${g.name}` }, { k: `${g.id}p`, t: "dot", x: g.cx + p[0], y: CY + p[1], r: 7, c: "is-cur is-f is-grab", g: 0.35, z: 0.8 });
      });
      board.draw(list, instant);
      dots.set({ x: X, y: Y, c }, { time: 0.45, instant });
      show([["steps", `k = ${k}`, "is-cur"], ["orders in the squares", comma(count[0])], ["orders in the hexagons", comma(count[1])]]);
      ui.setCaption(say(k));
    }

    function say(k) {
      const [s, h] = SHAPES, near = (Math.hypot(Math.ceil(k / 2) + Math.floor(k / 2) / 2, (Math.floor(k / 2) * Math.sqrt(3)) / 2)).toFixed(2).replace(".00", "");
      if (k === 0) return "Both maps show the same orders in a city, and the cells of both grids have the same area. The blue point lies in one square and in one hexagon.";
      if (k === 1) return "A square has 4 neighbours at distance 1 and 4 more at distance 1.41. A hexagon only has 6 neighbours, **all of them at distance 1**.";
      if (k === KMAX) return `Both circles have the same area as the cells. The hexagons **come closer to a circle**, with only ${(100 - 100 * h.round[k]).toFixed(0)} % of their area outside, compared to ${(100 - 100 * s.round[k]).toFixed(0)} % for the squares.`;
      if (k > 2) return `In a ring of squares, the farthest centre is always **1.41 times** as far away as the nearest one. In a ring of hexagons, this factor is at most ${(2 / Math.sqrt(3)).toFixed(2)}.`;
      return `Within ${k} steps, there are ${s.size(k)} squares and ${h.size(k)} hexagons. In the outer ring, the distance of a centre is between ${k} and ${(k * Math.SQRT2).toFixed(2)} for the squares, and between ${near} and ${k} for the hexagons.`;
    }

    const player = new Player(fig, { frames: range(KMAX + 1), interval: 2400, say, apply(k, i, instant) { draw(k, i, instant); board.follow(k % 2 ? W : 0, instant); } });
    board.drag((key, x, y, phase) => {
      const g = SHAPES[key[0] === "h" ? 1 : 0];
      if (phase === "start") held = player.touched = true;
      const q = [clamp(x - g.cx, -HALF[0] + 8, HALF[0] - 8), clamp(y - CY, -HALF[1] + 8, HALF[1] - 8)];
      if (held && SHAPES.every((s) => s.has.has(String(s.of(...q))))) { p = q; player.pause(); draw(player.i, 0, false); }
    });
    player.playWhenVisible();
  });

  /* ------------------------------------------------ points and R-trees */
  // The 20 towns of the generated map (x and y in km from a corner south-west of Finland, and 1000 people).
  const TOWNS = [[385, 72, 670], [372, 74, 310], [327, 222, 250], [392, 88, 245], [428, 610, 215], [240, 111, 200], [435, 303, 147], [534, 377, 125], [427, 162, 120], [222, 234, 83], [490, 149, 80], [642, 345, 78], [575, 170, 73], [360, 168, 68], [229, 405, 68], [282, 358, 65], [443, 775, 65], [512, 240, 52], [494, 107, 51], [544, 524, 36]];
  // 70 % of the points are near a town, and the others are spread over the country, with fewer in the north.
  // On the small maps, the towns are `wide` times wider than in the benchmarks.
  function country(n, seed, wide, keep = () => true) {
    const rand = rng(seed), all = TOWNS.reduce((s, t) => s + t[2], 0), out = [];
    while (out.length < n) {
      let p;
      if (rand() < 0.7) {
        let u = rand() * all, t = 0;
        while (u > TOWNS[t][2]) u -= TOWNS[t++][2];
        const r = wide * (2 + 0.285 * Math.sqrt(TOWNS[t][2])) * Math.sqrt(-2 * Math.log(1 - rand())), a = 2 * Math.PI * rand();
        p = [TOWNS[t][0] + r * Math.cos(a), TOWNS[t][1] + r * Math.sin(a)];
      } else { const y = 1150 * (1 - Math.sqrt(rand())), west = 80 + 0.25 * y; p = [west + rand() * (720 - 0.18 * y - west), y]; }
      if (p[0] >= 0 && p[0] < 800 && p[1] >= 0 && p[1] < 1200 && keep(p)) out.push(p);
    }
    return out;
  }
  const FANOUT = 8, meets = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
  // Boxes are [min x, min y, max x, max y]. The levels of a tree go from the leaves up, and `order` gives the order for packing.
  function pack(points, order) {
    const levels = [];
    let items = points.map(([x, y]) => [x, y, x, y]);
    do {
      const list = order(items, levels.length), nodes = [];
      for (let i = 0; i < list.length; i += FANOUT) { const kids = list.slice(i, i + FANOUT), b = kids.map((k) => items[k]); nodes.push({ kids, box: [Math.min(...b.map((q) => q[0])), Math.min(...b.map((q) => q[1])), Math.max(...b.map((q) => q[2])), Math.max(...b.map((q) => q[3]))] }); }
      levels.push(nodes);
      items = nodes.map((q) => q.box);
    } while (items.length > 1);
    return levels;
  }
  // The order of str_build: sort by x, cut into slices, and sort each slice by y (the centres of the boxes, then the ids).
  function tiles(items) {
    const ids = range(items.length), by = (a) => (p, q) => items[p][a] + items[p][a + 2] - items[q][a] - items[q][a + 2];
    if (items.length <= FANOUT) return ids;
    const slice = FANOUT * Math.ceil(Math.sqrt(Math.ceil(items.length / FANOUT))), out = [];
    ids.sort((p, q) => by(0)(p, q) || by(1)(p, q) || p - q);
    for (let i = 0; i < ids.length; i += slice) out.push(...ids.slice(i, i + slice).sort((p, q) => by(1)(p, q) || by(0)(p, q) || p - q));
    return out;
  }
  // The nodes that a range query reads, as [level, number]: the root, and every node whose box meets the query.
  function reads(levels, q) {
    const out = [];
    let now = [0];
    for (let l = levels.length - 1; l >= 0; l--) { const next = []; for (const i of now) { out.push([l, i]); if (l) for (const k of levels[l][i].kids) if (meets(levels[l - 1][k].box, q)) next.push(k); } now = next; }
    return out;
  }

  /* ------------------------------------------- one map, three packings */
  register("str-pack", (fig) => {
    const W = 872, H = 428, N = 2048, U = 0.3, TOP = 24, SHADES = 32, CX = [146, 436, 726];
    const ui = frame(fig, { title: "Three ways to pack the same points" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const points = country(N, 7, 5), shuffled = shuffle(range(N), rng(4)), curve = points.map(([x, y]) => hKey(4096, Math.floor((x / 1200) * 4096), Math.floor((y / 1200) * 4096)));
    const TREES = [
      { name: "Sort-Tile-Recursive", levels: pack(points, tiles) },
      { name: "Hilbert order", levels: pack(points, (items, l) => (l ? range(items.length) : range(N).sort((a, b) => curve[a] - curve[b] || a - b))) },
      { name: "random order", levels: pack(points, (items, l) => (l ? range(items.length) : shuffled)) },
    ];
    const NODES = TREES[0].levels.reduce((s, l) => s + l.length, 0), X = (m, x) => CX[m] + U * (x - 400), Y = (y) => TOP + U * (1200 - y);
    for (const t of TREES) {
      t.order = t.levels[0].flatMap((q) => q.kids); t.rank = [];
      t.order.forEach((p, i) => { t.rank[p] = i; });
      const area = t.levels[0].map(({ box: [a, b, c, d] }) => (c - a) * (d - b)).sort((p, q) => p - q), half = area.length / 2;
      t.median = (area[half - 1] + area[half]) / 2;
    }
    let at = [330, 190], size = 60;

    // The lines through the points in the order of each tree, and the boxes of its nodes. All of them have a moment.
    const road = new Lines(board, range(SHADES, (i) => [ramp(i / (SHADES - 1)), 1.3]), { fade: 0.002 });
    const boxes = new Lines(board, [...range(24, (i) => [ramp(i / 23), 1.1]), [mix("var(--fg)", 80), 1.6], [mix("var(--fg)", 88), 2.4], [mix(KINDS[7], 45), 1], [mix(KINDS[0], 88), 1.3]], { fade: 0.002 });
    const dots = new Points(board, [0, 0, W, H], { palette: [...range(SHADES, (i) => ramp(i / (SHADES - 1))), mix(KINDS[7], 85)], size: 2.9, arc: 0, under: true });
    const PX = TREES.flatMap((_, m) => points.map((p) => X(m, p[0]) / W)), PY = TREES.flatMap(() => points.map((p) => Y(p[1]) / H)), NONE = { ends: [-9, -9, -9, -9], kind: [0] };
    const roads = { ends: [], kind: [], from: [], to: [] }, frames = { ends: [], kind: [], from: [], to: [] };
    TREES.forEach((t, m) => {
      t.first = [];                                       // the place of each level in the list of boxes
      for (let i = 0; i + 1 < N; i++) { const p = points[t.order[i]], q = points[t.order[i + 1]]; roads.ends.push(X(m, p[0]), Y(p[1]), X(m, q[0]), Y(q[1])); roads.kind.push(Math.floor((SHADES * i) / N)); roads.from.push((0.38 * i) / N); roads.to.push((0.38 * (i + 1)) / N); }
      t.levels.slice(0, -1).forEach((level, l) => { t.first[l] = frames.kind.length / 4; level.forEach(({ box: [a, b, c, d] }, i) => {
        const u = l ? 0.8 + 0.1 * l : 0.4 + (0.38 * i) / level.length, p = [X(m, a), Y(d)], q = [X(m, c), Y(b)];
        for (const e of [[p[0], p[1], q[0], p[1]], [q[0], p[1], q[0], q[1]], [q[0], q[1], p[0], q[1]], [p[0], q[1], p[0], p[1]]]) { frames.ends.push(...e); frames.kind.push(l ? 23 + l : Math.floor((24 * i) / level.length)); frames.from.push(u); frames.to.push(u + 0.012); }
      }); });
    });
    // The boxes in the last step: the nodes that the query reads are orange, and they are drawn after the others.
    function answer(counts) {
      const read = new Set(counts.flatMap((list, m) => list.filter(([l]) => l < TREES[m].first.length).map(([l, j]) => TREES[m].first[l] + j))), ends = [], kind = [];
      for (const hit of [false, true]) for (let i = 0; i < frames.kind.length / 4; i++) if (read.has(i) === hit) { for (let e = 16 * i; e < 16 * i + 16; e++) ends.push(frames.ends[e]); kind.push(...Array(4).fill(hit ? 27 : 26)); }
      return { ends, kind };
    }

    const mean = new Map();
    function average() {
      if (!mean.has(size)) { const rand = rng(9), qs = range(400, () => { const [x, y] = points[Math.floor(N * rand())]; return [x - size / 2, y - size / 2, x + size / 2, y + size / 2]; }); mean.set(size, TREES.map((t) => qs.reduce((s, q) => s + reads(t.levels, q).length, 0) / qs.length)); }
      return mean.get(size);
    }

    const STEPS = [{ s: "points", t: 0, hold: 1.5 }, { s: "slices", t: 0, hold: 1.7 }, { s: "order", t: 0.4, secs: 3.2, hold: 2.2 }, { s: "leaves", t: 0.86, secs: 2.6, hold: 1.8 }, { s: "nodes", t: 1, secs: 1, hold: 1.4 }, { s: "query", t: 1 }];
    let layer = "", colored = "";
    const query = () => [at[0] - size / 2, at[1] - size / 2, at[0] + size / 2, at[1] + size / 2], ask = () => TREES.map((t) => reads(t.levels, query()));        // the nodes that the query reads in each tree
    function draw(f, i, instant) {
      const list = [], q = query(), asks = f.s === "query", counts = ask(), avg = asks ? average() : null;
      const want = f.s === "order" ? "road" : asks ? `${at} ${size}` : i > 2 ? "boxes" : "none";
      if (want !== layer) {
        road.set(want === "road" ? roads : NONE);
        boxes.set(asks ? answer(counts) : want === "boxes" ? frames : NONE);
        layer = want;
      }
      if (instant || !f.secs) board.clock(f.t, 0); else { board.clock(STEPS[i - 1].t, 0); board.clock(f.t, f.secs); }
      if (f.s !== colored || instant) {
        colored = f.s;
        const c = TREES.flatMap((t, m) => points.map((_, p) => (f.s === "points" || asks ? SHADES : f.s === "slices" && !m ? 2 * Math.floor(t.rank[p] / 128) : Math.floor((SHADES * t.rank[p]) / N))));
        dots.set({ x: PX, y: PY, c, size: asks ? c.map(() => 0.7) : null }, { time: 0.8, instant });
      }

      TREES.forEach((t, m) => {
        list.push({ k: `n${m}`, t: "text", x: CX[m], y: 9, s: t.name, c: "is-strong", f: 15 });
        if (f.s === "slices" && !m) for (let j = 1; j < 16; j++) { const x = X(0, Math.min(...t.order.slice(128 * j, 128 * j + 128).map((p) => points[p][0]))); list.push({ k: `cut${j}`, t: "line", x, y: TOP + 30, x2: x, y2: Y(0) + 4, c: "is-strong is-hair", start: [x, TOP + 30], delay: instant ? 0 : 0.03 * j, g: 0, o: 0.8 }); }
        if (asks) {
          if (counts[m].length < 80) for (const [l, j] of counts[m]) if (l < t.levels.length - 1) { const [a, b, cc, d] = t.levels[l][j].box; list.push({ k: `r${m}-${l}-${j}`, t: "area", x: X(m, a) - 1, y: Y(d) - 1, w: U * (cc - a) + 2, h: U * (d - b) + 2, r: 2, c: "is-c0 is-soft", o: clamp(24 / counts[m].length, 0.4, 1) }); }
          const l = X(m, q[0]), r = X(m, q[2]), hi = Y(q[3]), lo = Y(q[1]);
          [[l, hi, r, hi], [r, hi, r, lo], [r, lo, l, lo], [l, lo, l, hi]].forEach(([x, y, x2, y2], e) => list.push({ k: `e${m}${e}`, t: "line", x, y, x2, y2, c: "is-cur is-bold", g: e ? 0 : 0.3 }));
          list.push({ k: `q${m}`, t: "area", x: l - 12, y: hi - 12, w: U * size + 24, h: U * size + 24, c: "is-line is-soft is-grab", say: "the query box" });
          list.push({ k: `c${m}`, t: "text", x: CX[m], y: Y(0) + 17, s: `${counts[m].length} nodes read`, c: "is-num is-c0", f: 17 }, { k: `a${m}`, t: "text", x: CX[m], y: Y(0) + 36, s: `${avg[m].toFixed(1)} on average`, f: 12.5 });
        } else list.push({ k: `a${m}`, t: "text", x: CX[m], y: Y(0) + 36, s: f.s === "leaves" ? `median box ${comma(Math.round(t.median))} km²` : "", f: 12.5 }, { k: `s${m}`, t: "text", x: CX[m], y: Y(0) + 18, s: i < 3 ? `${comma(N)} points` : i === 3 ? `${t.levels[0].length} leaves` : `${t.levels.map((l) => l.length).join(" + ")} nodes`, c: "is-num", f: 13.5 });
        list.push({ k: `m${m}`, t: "area", x: CX[m] - 122, y: TOP - 4, w: 244, h: 1200 * U + 8, r: 8, c: "is-c7 is-line", o: 0.45 });
      });
      board.draw(list, instant);
      show([["nodes in each tree", NODES], ["points in a node", FANOUT], ["query box", `${size} × ${size} km`]]);
      ui.setCaption(say(f));
    }

    function say({ s }) {
      if (s === "points") return `All three maps contain the same ${comma(N)} points. Since a leaf has room for 8 of them, we must choose which points go together.`;
      if (s === "slices") return "The colours show the order of the points. STR sorts them by x and cuts them into 16 **slices** of 128 points. The other maps use the Hilbert order and a random order.";
      if (s === "order") return "STR then sorts every slice by y. The line visits the points in the order in which they're packed.";
      if (s === "leaves") return `Every 8 consecutive points become a **leaf** with a box around them. With the random order, the median box is **${Math.round(TREES[2].median / TREES[0].median)} times as large** as with STR.`;
      if (s === "nodes") return `The boxes of the leaves are packed in the same way. This gives us ${TREES[0].levels[1].length} nodes on the next level, then ${TREES[0].levels[2].length}, and finally the root.`;
      const n = ask().map((l) => l.length);
      return `A query must read every node whose box it meets: ${n[0]} nodes with STR, ${n[1]} with the Hilbert order and **${n[2]}** with the random order. For 4,000,000 points, we counted 89, 84 and 368,503.`;
    }

    const player = new Player(fig, { frames: STEPS, interval: 1900, say, apply(f, i, instant) { draw(f, i, instant); board.follow({ order: W / 2, leaves: W, nodes: W / 2 }[f.s] || 0, instant); } });
    const T = tools(ui), again = () => { player.touched = true; player.pause(); const n = STEPS.length - 1; if (player.i === n) draw(STEPS[n], n, false); else player.go(n); };
    T.button("Move the query", () => { const [x, y] = points[Math.floor(Math.random() * N)]; at = [clamp(x, 60, 740), clamp(y, 40, 1100)]; again(); }, "is-primary");
    T.slider("Width of the query", { min: 20, max: 200, step: 10, value: size, format: (v) => `${v} km` }, (v) => { size = v; again(); });
    board.drag((key, x, y) => { at = [clamp((x - CX[+key[1]]) / U + 400, 10, 790), clamp(1200 - (y - TOP) / U, 10, 1190)]; draw(STEPS[STEPS.length - 1], STEPS.length - 1, false); });
    player.playWhenVisible();
  });

  /* --------------------------------- two queries on a packed R-tree */
  register("rtree-query", (fig) => {
    const W = 872, H = 424, N = 1536, U = W / 445, MAP = 155 * U, AX = 78, AW = 616, FAR = 726, AY = 402, LEAF = 0;
    const X = (x) => U * (x - 195), Y = (y) => U * (205 - y);
    const ui = frame(fig, { title: "A query in an R-tree" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const points = country(N, 1, 4, ([x, y]) => x > 197 && x < 638 && y > 52 && y < 203), levels = pack(points, tiles), top = levels.length - 1, NODES = levels.reduce((s, l) => s + l.length, 0);
    let near = true, q = [536, 94], k = 10, wide = 70, soft = false, reach = 1;          // reach: the end of the axis of distances

    const lines = new Lines(board, [[mix("var(--vz-edge)", 70), 0.9], [mix("var(--vz-edge)", 95), 1.3], [mix("var(--vz-edge)", 95), 2]]);
    const rect = (b) => [X(b[0]) - 1.5, Y(b[3]) - 1.5, U * (b[2] - b[0]) + 3, U * (b[3] - b[1]) + 3];
    { const ends = [], kind = []; levels.slice(0, top).forEach((level, l) => level.forEach(({ box }) => { const [x, y, w, h] = rect(box); ends.push(x, y, x + w, y, x + w, y, x + w, y + h, x + w, y + h, x, y + h, x, y + h, x, y); kind.push(l, l, l, l); })); lines.set({ ends, kind }); }
    const dots = new Points(board, [0, 0, W, H], { palette: [mix(KINDS[7], 62), KINDS[7], KINDS[2]], size: 3.4, arc: 0, under: true }), PX = points.map((p) => X(p[0]) / W), PY = points.map((p) => Y(p[1]) / H);

    // For the picture of the tree: each node stands above its leaves.
    const span = levels.map((l) => l.map(() => null));
    (function walk(l, i, from) { let at = from; if (l) for (const j of levels[l][i].kids) at = walk(l - 1, j, at); else at++; span[l][i] = [from, at]; return at; })(top, 0, 0);

    /* The 10 nearest points, best first. An item is a node (l >= 0) or a point (l = -1) with its distance from q. In each
       step the nearest item leaves the queue, and with equal distances a node comes before a point, then the smaller id. */
    const far = (b) => Math.hypot(Math.max(b[0] - q[0], 0, q[0] - b[2]), Math.max(b[1] - q[1], 0, q[1] - b[3]));
    function nearest() {
      let queue = [{ l: top, i: 0, d: far(levels[top][0].box) }], tests = 1;
      const read = [], found = [], told = new Set(), film = [{ s: "start", front: 0, queue, read: [], found: [], tests, hold: 3 }];
      while (found.length < k && queue.length) {
        const take = queue[0];
        queue = queue.slice(1);
        if (take.l < 0) found.push(take);
        else {
          read.push(take);
          for (const i of levels[take.l][take.i].kids) queue.push(take.l ? { l: take.l - 1, i, d: far(levels[take.l - 1][i].box) } : { l: -1, i, d: Math.hypot(points[i][0] - q[0], points[i][1] - q[1]) });
          tests += levels[take.l][take.i].kids.length;
          queue.sort((a, b) => a.d - b.d || (b.l >= 0) - (a.l >= 0) || a.i - b.i);
        }
        // The first node, the first leaf and the first point stay longer. The steps up to this point have captions of their own.
        const s = take.l < 0 ? "point" : take.l ? "node" : "leaf", first = !told.has(s), early = told.size < 3;
        told.add(s);
        film.push({ s, early, take, front: take.d, queue, read: [...read], found: [...found], tests, hold: first ? 2.6 : 1 });
      }
      Object.assign(film[film.length - 1], { s: "answer", hold: 2 });
      return film;
    }
    // A range query goes down level by level, and visits the children whose boxes meet the query.
    function ranges() {
      const h = wide * 0.6, b = [q[0] - wide / 2, q[1] - h / 2, q[0] + wide / 2, q[1] + h / 2], film = [{ s: "box", b, read: [], tested: [], found: [], tests: 0, hold: 2.6 }], read = [];
      let now = [0], tests = 0;
      for (let l = top; l >= 0; l--) {
        read.push(...now.map((i) => ({ l, i })));
        const kids = now.flatMap((i) => levels[l][i].kids), hit = kids.filter((i) => (l ? meets(levels[l - 1][i].box, b) : meets([...points[i], ...points[i]], b)));
        tests += kids.length;
        film.push({ s: l ? "level" : "leaves", b, l, from: now.length, read: [...read], tested: l ? kids.map((i) => ({ l: l - 1, i, ok: hit.includes(i) })) : [], hits: hit.length, found: l ? [] : hit.map((i) => ({ l: -1, i })), tests, hold: 2.6 });
        now = hit;
      }
      return film;
    }
    function film() {
      const f = near ? nearest() : ranges();
      if (near) reach = Math.max(4, 1.5 * f[f.length - 1].front);
      return f;
    }

    // The places of the items on the axis of distances. Items at the same distance stand above each other, and the ones beyond the end of the axis are at the right.
    const axis = (d) => AX + (AW * d) / reach, key = (t) => (t.l < 0 ? `p${t.i}` : `n${t.l}-${t.i}`);
    function places(queue) {
      const at = new Map(), last = [-99, -99, -99, -99, -99], out = queue.filter((t) => t.d > reach);
      for (const t of queue) if (t.d <= reach) {
        const w = t.l < 0 ? 9 : 11 + 2.5 * t.l, x = axis(t.d), rows = t.l < 0 ? [0, 1] : [2, 3, 4], r = rows.find((j) => last[j] <= x - w / 2) ?? rows.reduce((a, b) => (last[a] <= last[b] ? a : b));
        last[r] = x + w / 2 + 1.5;
        at.set(key(t), [x, AY - [11, 22, 38, 55, 72][r], w]);
      }
      out.forEach((t, j) => at.set(key(t), [FAR + 6 + 11 * (j % 13), AY - 72 + 12 * Math.floor(j / 13), t.l < 0 ? 6 : 8]));
      return { at, out: out.length };
    }

    function draw(f, i, instant) {
      const list = [], hot = instant || soft, qx = X(q[0]), qy = Y(q[1]), color = new Array(N).fill(0), here = (t) => { const [x, y, w, h] = t.l < 0 ? [X(points[t.i][0]) - 3, Y(points[t.i][1]) - 3, 6, 6] : rect(levels[t.l][t.i].box); return [x + w / 2, y + h / 2, w, h]; };
      list.push({ k: "map", t: "area", x: 0.5, y: 0.5, w: W - 1, h: MAP, r: 8, c: "is-c7 is-line is-grab is-across", say: near ? "the query point" : "the query box" });
      if (near) {
        const now = places(f.queue), before = i ? places(player.frames[i - 1].queue).at : null, from = f.take && before && before.get(key(f.take)), r = U * f.front;
        for (const t of f.read) { const [x, y, w, h] = rect(levels[t.l][t.i].box), fresh = t === f.take; list.push({ k: `r${key(t)}`, t: "area", x, y, w, h, r: 3, c: "is-cur", o: t.l === top ? 0.25 : fresh ? 1 : 0.7, start: fresh && from ? [from[0] - 7, from[1] - 7, 14, 14] : null, g: fresh && t.l === LEAF ? 0.25 : 0 }); }
        for (const t of f.queue) if (t.l >= 0) { const [x, y, w, h] = rect(levels[t.l][t.i].box); list.push({ k: `w${key(t)}`, t: "area", x, y, w, h, r: 3, c: t.l === LEAF ? "is-c0" : "is-c0 is-line", o: [1, 0.75, 0.55, 0.3][t.l], delay: hot ? 0 : 0.35 }); } else color[t.i] = 1;

        // The queue: every item stands at its distance from the query point.
        list.push({ k: "ax", t: "line", x: AX, y: AY, x2: AX + AW, y2: AY, c: "is-axis" }, { k: "t1", t: "text", x: 0, y: AY - 38, s: "boxes", a: "start", c: "is-strong is-c0" }, { k: "t2", t: "text", x: 0, y: AY - 16, s: "points", a: "start", c: "is-strong" }, { k: "t3", t: "text", x: 0, y: AY + 13, s: "distance", a: "start" });
        const step = [1, 2, 5, 10, 20, 50].find((s) => reach / s <= 8) || 100;
        for (let d = 0; d <= reach; d += step) list.push({ k: `x${d}`, t: "text", x: axis(d), y: AY + 13, s: `${d}${d ? "" : " km"}`, c: "is-tick" });
        list.push({ k: "bin", t: "area", x: FAR - 6, y: AY - 84, w: W - FAR + 6, h: 90, r: 7, c: "is-c7 is-soft" }, { k: "bint", t: "text", x: (FAR - 6 + W) / 2, y: AY + 13, s: now.out ? `${now.out} ${now.out === 1 ? "is" : "are"} farther away` : "farther away" });
        for (const t of f.queue) { const [x, y, w] = now.at.get(key(t)), fresh = !before || !before.has(key(t)); list.push(t.l < 0 ? { k: key(t), t: "dot", x, y, r: w / 2, c: "is-c7 is-f", start: here(t).slice(0, 2), delay: hot ? 0 : 0.35, g: 0 } : { k: key(t), t: "cell", x, y, w, h: w, r: 2.5, c: "is-c0 is-f", start: fresh ? here(t) : null, delay: hot ? 0 : 0.35, hop: 0, g: 0 }); }
        list.push({ k: "front", t: "line", x: axis(f.front), y: AY - 86, x2: axis(f.front), y2: AY, c: "is-cur is-bold", g: 0.3 }, { k: "frontt", t: "text", x: axis(f.front) + 7, y: AY - 80, s: i ? `${f.front.toFixed(1)} km` : "", a: "start", c: "is-num is-cur", f: 12.5 });
        if (r > 3) list.push(qx - r > 2 && qx + r < W - 2 && qy - r > 2 && qy + r < MAP - 2 ? { k: "ring", t: "dot", x: qx, y: qy, r, c: "is-cur is-ring", g: 0 } : { k: "hoop", t: "path", d: hoop(qx, qy, r, [1, 1, W - 2, MAP - 1]), c: "is-cur" });
        for (const t of f.found) { const [x, y] = here(t); color[t.i] = 2; list.push({ k: `a${t.i}`, t: "dot", x, y, r: 5, c: "is-ok is-f", start: t === f.take && from ? from.slice(0, 2) : null, g: t === f.take ? 0.35 : 0, z: t === f.take ? 0.6 : 0 }); }
        list.push({ k: "q", t: "dot", x: qx, y: qy, r: 6.5, c: "is-cur is-f is-grab", g: 0.35, z: 0.8, say: "the query point" });
      } else {
        const [x, y, x2, y2] = [X(f.b[0]), Y(f.b[3]), X(f.b[2]), Y(f.b[1])], tested = new Map(f.tested.map((t) => [key(t), t.ok])), read = new Set(f.read.map(key)), seen = new Set(player ? player.frames.slice(1, i + 1).flatMap((g) => g.tested.map(key)) : []);
        for (const t of f.read) { const [a, b, w, h] = rect(levels[t.l][t.i].box); list.push({ k: `r${key(t)}`, t: "area", x: a, y: b, w, h, r: 3, c: t.l === f.l ? "is-cur" : "is-cur is-line", o: t.l === f.l ? 0.9 : 0.35, g: 0 }); }
        for (const t of f.tested) { const [a, b, w, h] = rect(levels[t.l][t.i].box); list.push({ k: `w${key(t)}`, t: "area", x: a, y: b, w, h, r: 3, c: t.ok ? "is-ok" : "is-c0 is-dash is-line", o: t.ok ? 1 : 0.7, delay: hot ? 0 : 0.25, g: 0 }); }
        for (const t of f.found) color[t.i] = 2;
        [[x, y, x2, y], [x2, y, x2, y2], [x2, y2, x, y2], [x, y2, x, y]].forEach(([a, b, c, d], e) => list.push({ k: `e${e}`, t: "line", x: clamp(a, 1, W - 1), y: clamp(b, 1, MAP), x2: clamp(c, 1, W - 1), y2: clamp(d, 1, MAP), c: "is-cur is-bold", g: e ? 0 : 0.35 }));
        // The tree. A box that doesn't meet the query cuts off everything below it.
        for (let l = top; l >= 0; l--) {
          const row = AY - 78 + 24 * (top - l), unit = (W - AX - 24) / span[top][0][1];
          list.push({ k: `lt${l}`, t: "text", x: 0, y: row, s: l === top ? "root" : l ? `level ${l}` : "leaves", a: "start", c: "is-strong" });
          levels[l].forEach((_, j) => {
            const [a, b] = span[l][j], id = `${l}-${j}`, ok = tested.get(`n${id}`), done = read.has(`n${id}`);
            list.push({ k: `c${id}`, t: "area", x: AX + 24 + unit * a + 0.5, y: row - 9, w: unit * (b - a) - 1, h: 18, r: l ? 4 : 1.5, c: done ? "is-cur bd-solid" : ok ? "is-ok bd-solid" : seen.has(`n${id}`) ? "is-c0" : "is-c7 is-soft", o: done || ok || seen.has(`n${id}`) ? 1 : 0.8, delay: hot ? 0 : ok !== undefined ? 0.25 : 0 });
          });
        }
      }
      board.draw(list, instant && !soft);
      dots.set({ x: PX, y: PY, c: color, size: color.map((c) => [0.9, 1.1, 1.9][c]) }, { time: 0.4, instant: hot });
      show([["nodes read", `${f.read.length} of ${NODES}`, "is-cur"], ["points found", f.found.length], ["boxes and points tested", f.tests], ["with a scan", comma(N)]]);
      ui.setCaption(say(f));
    }

    function say(f) {
      if (f.s === "start") return "The search keeps nodes and points in a queue, ordered by their distance from the query point. At the start, the queue only contains the root.";
      if (f.s === "answer") return `Point number ${f.found.length} leaves the queue at ${f.front.toFixed(1)} km, and the search ends. It has only read **${f.read.length} of ${NODES} nodes**, since all of the other boxes are farther away.`;
      if (f.early && f.s === "node") return `The nearest item is a node${f.front ? "" : " whose box contains the query point"}. The search **reads this node** and puts its children into the queue, with distances of their own.`;
      if (f.early && f.s === "leaf") return `This node is a **leaf**, and its ${levels[LEAF][f.take.i].kids.length} children are points. They go into the same queue.`;
      if (f.early) return "The nearest item is now a **point**. This is the first answer, since everything else in the queue is at least as far away.";
      if (near) return "The nearest item always leaves the queue first. If it's a node, its children go into the queue. If it's a point, it's **the next answer**, since nothing else can be nearer.";
      if (f.s === "box") return `The query is a box of ${wide} × ${Math.round(wide * 0.6)} km. The rows under the map are the levels of the tree, with every node above its leaves.`;
      if (f.s === "level") return f.l === top ? `The query reads the root and tests the boxes of its ${f.tested.length} children. ${f.hits === f.tested.length ? "**All of them** meet the query." : `${f.hits > 1 ? `**${f.hits} of them** meet` : f.hits ? "**Only one of them** meets" : "**None of them** meets"} the query, and the others are skipped together with everything below them.`}` : `On the next level, the query tests ${plural(f.tested.length, "box", "boxes")}, and **${f.hits}** of them ${f.hits === 1 ? "meets" : "meet"} it.`;
      return `In the leaves, the boxes are points, and ${f.hits} of them lie in the query box. The query has read **${f.read.length} of ${NODES} nodes** and tested ${f.tests} boxes and points, compared to ${comma(N)} for a scan.`;
    }

    let player = null;
    player = new Player(fig, { frames: film(), interval: 950, say, apply(f, i, instant) { draw(f, i, instant); if (!soft) board.follow(X(q[0]), instant); } });
    // A new query goes straight to its last step, and a new kind of query starts from the beginning.
    function change(begin) {
      const next = film();
      player.touched = true; soft = !begin;
      player.i = begin ? 0 : next.length - 1;
      player.setFrames(next, true);
      soft = false;
      if (begin && !reduced.matches) player.play(); else if (begin) player.go(next.length - 1, true);
    }
    const T = tools(ui);
    T.toggle("Query", [["near", "nearest points"], ["range", "range"]], "near", (v) => { near = v === "near"; able(); change(true); });
    const count = T.slider("k", { min: 1, max: 20, value: k }, (v) => { k = v; change(false); }), width = T.slider("Box width", { min: 10, max: 200, step: 5, value: wide, format: (v) => `${v} km` }, (v) => { wide = v; change(false); });
    const able = () => { for (const [s, off] of [[count, !near], [width, near]]) { s.input.disabled = off; s.input.parentElement.style.opacity = off ? 0.4 : 1; } };
    able();
    board.drag((_, x, y) => { q = [clamp(195 + x / U, 197, 638), clamp(205 - y / U, 52, 203)]; change(false); });
    player.playWhenVisible();
  });

  /* --------------------------------------- eight boxes in four compares */
  register("rtree-simd", (fig) => {
    const W = 872, H = 352, U = 3.3, MX = 50, MY = 6, MW = 100, MH = 80, LX = 520, LW = 44, X = (x) => MX + U * x, Y = (y) => MY + U * (MH - y), lane = (i) => LX + LW * (i + 0.5);
    const BOXES = [[74, 36, 94, 58], [52, 44, 80, 66], [5, 24, 21, 48], [27, 60, 46, 76], [27, 18, 46, 36], [51, 4, 83, 20]], OLD = [[32, 40, 46, 55], [84, 64, 97, 77]], EMPTY = [Infinity, Infinity, -Infinity, -Infinity];
    const ROWS = [50, 92, 134, 176], AND = 228, BITS = 270, STEPS = ["node", "a", "b", "c", "d", "and", "mask"];
    const ui = frame(fig, { title: "Eight boxes and one query" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    let q = { x: 38, y: 30, w: 28, h: 24 }, old = false, soft = false, grip = null;
    const slots = () => [...BOXES, ...(old ? OLD : [EMPTY, EMPTY])];
    // The four compares of the node test, in the order of the code. Each one has the value of the slot and the value of the query.
    const TESTS = [["min_x <= q.max_x", "q.max_x", (b) => b[0], (r) => r.x + r.w, (v, r) => v <= r], ["q.min_x <= max_x", "q.min_x", (b) => b[2], (r) => r.x, (v, r) => r <= v], ["min_y <= q.max_y", "q.max_y", (b) => b[1], (r) => r.y + r.h, (v, r) => v <= r], ["q.min_y <= max_y", "q.min_y", (b) => b[3], (r) => r.y, (v, r) => r <= v]];
    const passes = (t, b, r = q) => TESTS[t][4](TESTS[t][2](b), TESTS[t][3](r));
    // The scalar loop stops at the first compare of a slot that fails.
    const scalar = (r) => slots().reduce((s, b) => { let n = 1; while (n < 4 && passes(n - 1, b, r)) n++; return s + n; }, 0);

    // Each box is the smallest one around its 8 points.
    const rand = rng(8), inside = BOXES.flatMap(([a, b, c, d]) => range(8, (i) => [i === 0 ? a : i === 1 ? c : a + (c - a) * (0.1 + 0.8 * rand()), i === 2 ? b : i === 3 ? d : b + (d - b) * (0.1 + 0.8 * rand())]));
    const dots = new Points(board, [0, 0, W, H], { palette: [mix(KINDS[7], 80), KINDS[2]], size: 4, arc: 0 });

    function draw(s, _, instant) {
      const step = STEPS.indexOf(s), list = [], all = slots(), done = (t) => step > t, wait = (t) => (instant || soft ? 0 : t), and = all.map((b) => range(4).every((t) => passes(t, b))), out = all.map((b) => range(4).some((t) => done(t) && !passes(t, b)));
      const [x, y, x2, y2] = [X(q.x), Y(q.y + q.h), X(q.x + q.w), Y(q.y)], L = X(0), R = X(MW), TOP = Y(MH), LOW = Y(0);

      // Each compare removes the boxes that are completely on one side of the query.
      list.push({ k: "map", t: "area", x: L, y: TOP, w: R - L, h: LOW - TOP, r: 6, c: "is-c7 is-line" });
      [[x2, TOP, R - x2, LOW - TOP], [L, TOP, x - L, LOW - TOP], [L, TOP, R - L, y - TOP], [L, y2, R - L, LOW - y2]].forEach(([a, b, w, h], t) => { if (done(t) && w > 0.5 && h > 0.5) list.push({ k: `cut${t}`, t: "area", x: a, y: b, w, h, r: 4, c: "is-bad is-soft", o: step === t + 1 ? 1 : 0.45, start: soft ? null : [[x2, TOP, 1, h], [x, TOP, 1, h], [L, y, w, 1], [L, y2, w, 1]][t] }); });
      list.push({ k: "bx", t: "area", x, y: LOW + 4, w: x2 - x, h: 54, c: "is-cur is-soft", o: 1 }, { k: "by", t: "area", x: 0, y, w: MX - 4, h: y2 - y, c: "is-cur is-soft" });

      // The boxes, and their shadows on the two axes.
      all.forEach((b, i) => {
        if (b === EMPTY) return;
        const tone = step === 6 ? (and[i] ? (i > 5 ? "is-bad" : "is-ok") : "is-c7 is-line") : out[i] ? "is-bad is-line is-dash" : i > 5 ? "is-c7 is-dash" : "is-c7", dim = out[i] || (step === 6 && !and[i]) ? 0.45 : 1;
        list.push({ k: `b${i}`, t: "area", x: X(b[0]), y: Y(b[3]), w: U * (b[2] - b[0]), h: U * (b[3] - b[1]), r: 4, c: tone, o: dim }, { k: `n${i}`, t: "text", x: X(b[0]) + 11, y: Y(b[3]) + 13, s: String(i), c: "is-num", f: 15, o: dim });
        const side = (ok, known) => (!known ? "is-c7" : ok ? "is-ok" : "is-bad"), sx = side(passes(0, b) && passes(1, b), step >= 2 || (step === 1 && !passes(0, b))), sy = side(passes(2, b) && passes(3, b), step >= 4 || (step === 3 && !passes(2, b)));
        list.push({ k: `x${i}`, t: "line", x: X(b[0]), y: LOW + 9 + 6.4 * i, x2: X(b[2]), y2: LOW + 9 + 6.4 * i, c: `${sx} is-bold`, g: 0 }, { k: `y${i}`, t: "line", x: MX - 9 - 5.4 * i, y: Y(b[1]), x2: MX - 9 - 5.4 * i, y2: Y(b[3]), c: `${sy} is-bold`, g: 0 });
      });
      list.push({ k: "tx", t: "text", x: R + 8, y: LOW + 30, s: "x", c: "is-strong" }, { k: "ty", t: "text", x: 22, y: LOW + 14, s: "y", c: "is-strong" });
      list.push({ k: "query", t: "area", x, y, w: x2 - x, h: y2 - y, r: 3, c: "is-cur is-grab", say: "the query box" });
      [[x, y, x2, y], [x2, y, x2, y2], [x2, y2, x, y2], [x, y2, x, y]].forEach(([a, b, c, d], e) => list.push({ k: `e${e}`, t: "line", x: a, y: b, x2: c, y2: d, c: "is-cur is-bold", g: e ? 0 : 0.3 }));
      list.push({ k: "corner", t: "dot", x: x2, y, r: 6.5, c: "is-cur is-f is-grab", g: 0.3, z: 0.6, say: "the corner of the query box" });

      // One column for each slot, and one row for each compare.
      const num = (v) => (v === Infinity ? "∞" : v === -Infinity ? "−∞" : String(Math.round(v)));
      list.push({ k: "slot", t: "text", x: LX - 10, y: 14, s: "slot", a: "end", c: "is-strong" });
      all.forEach((b, i) => list.push({ k: `l${i}`, t: "area", x: lane(i) - LW / 2 + 1.5, y: 1, w: LW - 3, h: BITS + 18, r: 8, c: "is-c7 is-soft", o: i < 6 ? 1 : 0.45 }, { k: `s${i}`, t: "text", x: lane(i), y: 14, s: String(i), c: "is-num", f: 14, o: i < 6 ? 1 : 0.6 }));
      TESTS.forEach(([code, name, get, of], t) => {
        list.push({ k: `c${t}`, t: "text", x: LX - 10, y: ROWS[t] - 7, s: code, a: "end", c: `is-code ${step === t + 1 ? "is-cur" : ""}`, f: 12, o: step >= t + 1 || !step ? 1 : 0.55 }, { k: `v${t}`, t: "text", x: LX - 10, y: ROWS[t] + 9, s: `${name} = ${num(of(q))}`, a: "end", f: 11.5, o: step >= t + 1 || !step ? 1 : 0.55 });
        all.forEach((b, i) => { const ok = passes(t, b); list.push({ k: `r${t}-${i}`, t: "cell", x: lane(i), y: ROWS[t], w: 38, h: 30, r: 6, s: num(get(b)), f: 13.5, c: `is-mono ${done(t) ? (ok ? "is-ok is-f" : "is-bad") : ""}`, o: i < 6 || done(t) ? 1 : 0.6, delay: wait(0.03 * i), g: step === t + 1 && ok ? 0.2 : 0 }); });
      });
      list.push({ k: "tand", t: "text", x: LX - 10, y: AND, s: "all four", a: "end", c: "is-strong", o: step > 4 ? 1 : 0.5 }, { k: "tbit", t: "text", x: LX - 10, y: BITS, s: "mask", a: "end", c: "is-strong", o: step > 5 ? 1 : 0.5 });
      all.forEach((b, i) => {
        const bad = and[i] && i > 5;
        if (step > 4) list.push({ k: `a${i}`, t: "cell", x: lane(i), y: AND, w: 38, h: 28, r: 6, s: and[i] ? "true" : "false", f: 11.5, c: and[i] ? (bad ? "is-bad is-f" : "is-ok is-f") : "is-c7", o: and[i] ? 1 : 0.6, start: [lane(i), ROWS[3]], delay: wait(0.03 * i), g: and[i] && step === 5 ? 0.3 : 0 });
        else list.push({ k: `a-${i}`, t: "cell", x: lane(i), y: AND, w: 38, h: 28, r: 6, c: "is-slot bd-flat" });
        if (step > 5) list.push({ k: `m${i}`, t: "cell", x: lane(i), y: BITS, w: 27, h: 27, r: 13.5, s: and[i] ? "1" : "0", f: 14, c: `is-mono ${and[i] ? (bad ? "is-bad is-f" : "is-ok is-f") : "is-bare"}`, o: and[i] ? 1 : 0.6, start: [lane(i), AND], delay: wait(0.03 * i), g: and[i] ? 0.3 : 0 });
        else list.push({ k: `m-${i}`, t: "cell", x: lane(i), y: BITS, w: 27, h: 27, r: 13.5, c: "is-slot bd-flat" });
      });
      if (step > 5) { const hits = range(8).filter((i) => and[i]); list.push({ k: "visit", t: "text", x: LX + 4 * LW, y: BITS + 42, s: hits.length ? `visit ${hits.length === 1 ? `slot ${hits[0]}` : `the slots ${hits.slice(0, -1).join(", ")} and ${hits[hits.length - 1]}`}` : "nothing to visit", c: `is-strong ${hits.some((i) => i > 5) ? "is-bad" : "is-ok"}`, f: 15 }); }
      board.draw(list, instant && !soft);
      dots.set({ x: inside.map((p) => X(p[0]) / W), y: inside.map((p) => Y(p[1]) / H), c: inside.map((p) => (step === 6 && p[0] >= q.x && p[0] <= q.x + q.w && p[1] >= q.y && p[1] <= q.y + q.h ? 1 : 0)), size: inside.map((_, j) => (out[j >> 3] ? 0.7 : 1)) }, { time: 0.4, instant: instant || soft });
      let sum = 0, n = 0;
      for (let a = 0; a <= MW - q.w; a += 4) for (let b = 0; b <= MH - q.h; b += 4) { sum += scalar({ ...q, x: a, y: b }); n++; }
      show([["compares with AVX2", 4, "is-cur"], ["with the scalar loop", scalar(q)], ["on average, for all places of the query", (sum / n).toFixed(1)]]);
      ui.setCaption(say(s));
    }

    function say(s) {
      if (s === "node") return `This node has 8 slots, and 6 of them are in use. The other two ${old ? "still contain the boxes of old children" : "contain the **empty box**, with min = +∞ and max = −∞"}.`;
      if (s === "a") return "With a single compare for all slots, we reject the boxes that start to the right of the query.";
      if (s === "b") return "The second compare rejects the boxes that end to the left of the query. All boxes that pass both compares overlap with the query on the x axis.";
      if (s === "c") return "Two similar compares follow for y. The first one rejects the boxes above the query.";
      if (s === "d") return "The last compare rejects the boxes below the query.";
      if (s === "and") return "The AND of the four results only leaves the boxes that overlap with the query **on both axes**.";
      if (old && OLD.some((b) => TESTS.every((_, t) => passes(t, b)))) return "The box of an old child also meets the query, which leaves **a wrong bit** in the mask. With such slots, we would need a mask of the count, as in the Node16.";
      return `The movemask instruction collects the results in a mask of 8 bits, and the query visits its 1 bits. ${old ? "The old boxes don't meet the query here, but at another place they would." : "The empty boxes have failed by themselves, and no mask of the count is necessary."}`;
    }

    const player = new Player(fig, { frames: STEPS, interval: 2300, say, apply(s, i, instant) { draw(s, i, instant); if (!soft) board.follow(i ? W : 0, instant); } });
    const again = () => { player.touched = true; player.pause(); soft = true; draw(player.frames[player.i], player.i, false); soft = false; };
    tools(ui).toggle("Unused slots", [["empty", "empty boxes"], ["old", "old boxes"]], "empty", (v) => { old = v === "old"; if (player.i < 6) player.i = 6; soft = true; player.setFrames(STEPS, true); again(); });
    board.drag((key, px, py, phase) => {
      const x = (px - MX) / U, y = MH - (py - MY) / U;
      if (phase === "start") grip = [x - q.x, y - q.y];
      q = key === "corner" ? { ...q, w: clamp(x - q.x, 5, MW - q.x), h: clamp(y - q.y, 5, MH - q.y) } : { ...q, x: clamp(x - grip[0], 0, MW - q.w), y: clamp(y - grip[1], 0, MH - q.h) };
      again();
    });
    player.playWhenVisible();
  });
})();
