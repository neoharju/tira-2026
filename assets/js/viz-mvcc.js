/* Figures for chapter 32: latch coupling in a B+ tree, the links of a B-link tree, and a store with versions (snapshot
   reads, first updater wins, garbage collection, write skew). The trees and the store follow the rules of cpp/week32:
   btree.hpp and mvcc.hpp. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame } = V;
  const { Board, tools, facts, range, plural, rng } = V.kit;

  /* ------------------------------------------- latch coupling in a B+ tree */
  register("latch-crabbing", (fig) => {
    // Nodes have room for 3 keys. A leaf that splits keeps the first half of its keys, and a copy of its largest key goes up. In an inner node, the middle key goes up.
    const ROOM = 3, W = 868, H = 318, Y = { top: 20, r: 82, in: 166, leaf: 262 }, KEYS = { room: [29, 30], full: [38, 36], both: [8, 9] };
    const plant = () => ({
      r: { keys: [20, 40], kids: ["A", "B", "C"] },
      A: { keys: [5, 10, 15], kids: ["a0", "a1", "a2", "a3"] }, B: { keys: [26, 32], kids: ["b0", "b1", "b2"] }, C: { keys: [50], kids: ["c0", "c1"] },
      a0: { keys: [2, 5] }, a1: { keys: [6, 8, 10] }, a2: { keys: [12, 15] }, a3: { keys: [17, 20] },
      b0: { keys: [23, 26] }, b1: { keys: [29, 32] }, b2: { keys: [35, 38, 40] }, c0: { keys: [44, 50] }, c1: { keys: [55, 60] },
    });
    let mode = "find", leaf = "room", film = [];
    const ui = frame(fig, { title: "The latches on the way down" });
    const board = new Board(ui, W, H, { min: 720 }), show = facts(ui.stage);

    function build() {
      const T = plant(), held = new Map(), feet = new Map(), F = [], others = [], rand = rng(11), key = KEYS[leaf][mode === "find" ? 0 : 1];
      const child = (n, k) => T[n].kids[T[n].keys.filter((x) => x < k).length], isLeaf = (n) => n !== "top" && !T[n].kids, full = (n) => T[n].keys.length === ROOM;
      let most = 0, waited = 0, born = 0;
      // A latch is a badge. The badge that a thread has just taken off is the next one that it puts on.
      const take = (n, x) => { const used = new Set([...held.values()].map((q) => q.foot)), old = [...feet].reverse().find(([f]) => !used.has(f)), foot = old ? old[0] : feet.size; feet.delete(foot); feet.set(foot, n); held.set(n, { x, foot }); most = Math.max(most, held.size); };
      const drop = (...ns) => ns.forEach((n) => held.delete(n));
      const snap = (say, more = {}) => {
        // The finds of other threads: a new one in each step, and each moves down by one node if no writer has its next node.
        const x = (n) => held.has(n) && held.get(n).x;
        for (const o of others) {
          if (o.done) { o.gone = true; continue; }
          const next = o.at === "wait" ? (x("top") || x("r") ? null : "r") : isLeaf(o.at) ? "end" : child(o.at, o.key);
          o.stuck = next === null || (next !== "end" && !!x(next));
          if (o.stuck) waited++; else if (next === "end") o.done = true; else { o.from = o.at; o.at = next; }
        }
        if (born < 14) others.push({ id: born++, key: [44, 12, 52, 24, 17, 58, 3, 45, 13, 25][Math.floor(rand() * 10)], at: "wait", stuck: false });
        F.push({ say, key, tree: JSON.parse(JSON.stringify(T)), held: new Map([...held].map(([n, q]) => [n, { ...q }])), feet: new Map(feet), most, waited, others: others.filter((o) => !o.gone).map((o) => ({ ...o })), ...more });
      };
      const name = (n) => (n === "r" ? "root" : isLeaf(n) ? "leaf" : "child");

      function exclusive(again) {
        take("top", true);
        snap(again ? "The second attempt starts from the top, this time with **exclusive** latches." : "An insert changes the tree. Its latches must therefore be **exclusive** (X), and only one thread at a time can hold them. The first one is `root_latch`.", { hold: 1.3 });
        let n = "r", path = ["r"];
        take("r", true);
        snap("The thread latches the root, and all other finds must now wait in front of it.");
        drop("top");
        snap("The root has room for one more key, which makes it **safe**. Even if a child splits, there won't be a new root, and the thread can release `root_latch`.", { hold: 1.3 });
        while (!isLeaf(n)) {
          const c = child(n, key), up = [...path];
          take(c, true); path.push(c);
          if (full(c)) snap(isLeaf(c) ? `The leaf is **full** and must split, which gives its parent a new key. The thread therefore keeps the ${up.length > 1 ? "two latches" : "latch"} above it.` : "The child is **full**. If it splits, the root receives a new key, and the thread must keep the latch of the root.", { now: c, hold: 1.4 });
          else {
            snap(isLeaf(c) ? "The leaf has room as well. Its parent won't receive a new key, and the thread can release it." : "The child has room for one more key. Since nothing above it can change, the thread releases the root, and the other finds go on.", { now: c });
            drop(...up); path = [c];
            snap(isLeaf(c) ? "The leaf has room as well. Its parent won't receive a new key, and the thread can release it." : "The child has room for one more key. Since nothing above it can change, the thread releases the root, and the other finds go on.");
          }
          n = c;
        }
        if (!full(n)) { T[n].keys = [...T[n].keys, key].sort((a, b) => a - b); snap(`The thread inserts ${key} into the leaf.`, { now: n, fresh: key }); }
        else {
          // insert_into_path: split the leaf, put the key into its half, and go up with the separator.
          const cut = (q, up) => { const r = `${q}+`, k = T[q].keys, m = T[q].kids ? Math.floor(k.length / 2) : Math.ceil(k.length / 2) - 1, sep = k[m]; T[r] = T[q].kids ? { keys: k.slice(m + 1), kids: T[q].kids.slice(m + 1) } : { keys: k.slice(m + 1) }; T[q].keys = k.slice(0, T[q].kids ? m : m + 1); if (T[q].kids) T[q].kids = T[q].kids.slice(0, m + 1); return { sep, r, up }; };
          const put = (q, sep, r) => { const i = T[q].keys.filter((x) => x < sep).length; T[q].keys.splice(i, 0, sep); T[q].kids.splice(i + 1, 0, r); };
          const s = cut(n), p = path[path.length - 2], half = key <= s.sep ? n : s.r;
          T[half].keys = [...T[half].keys, key].sort((a, b) => a - b);
          if (!full(p)) { put(p, s.sep, s.r); snap(`The leaf splits, and ${key} goes into its half. The parent receives the separator ${s.sep}. Since the thread holds both latches, nobody can see the tree in between.`, { now: n, fresh: key, up: [[s.sep, n]], hold: 1.8 }); }
          else {
            const q = cut(p), g = path[path.length - 3];
            put(s.sep < q.sep ? p : q.r, s.sep, s.r); put(g, q.sep, q.r);
            snap(`The leaf splits, and its separator ${s.sep} goes up. The parent is full and splits as well, sending its middle key ${q.sep} to the root. The thread still holds all three latches.`, { now: n, fresh: key, up: [[s.sep, n], [q.sep, p]], hold: 2 });
          }
        }
        held.clear();
        snap(`The insert is finished. The thread held at most **${plural(most, "latch", "latches")}** at a time, and the other finds waited ${plural(waited, "step")} in total.`, { hold: 2 });
      }

      snap(`A thread wants to ${mode === "find" ? "find" : "insert"} **${key}**. The grey points are the finds of other threads, which go through the tree at the same time.`, { hold: 1.6 });
      if (mode === "safe") exclusive();
      else {
        take("top", false);
        snap(mode === "find" ? "The thread starts with `root_latch`, which prevents anybody else from making a new root. This latch is **shared** (S), and other threads can hold it as well." : "An optimistic insert goes down like a find, with **shared** latches (S). It simply assumes that the leaf has room.", { hold: 1.3 });
        take("r", false); snap("The thread latches the root, and only then does it release `root_latch`.");
        drop("top"); snap("The thread latches the root, and only then does it release `root_latch`.");
        let n = "r";
        while (!isLeaf(n)) {
          const c = child(n, key), x = isLeaf(c) && mode !== "find";
          take(c, x);
          snap(x ? "Only the latch of the leaf is **exclusive** (X), since nothing else changes in most cases." : n === "r" ? "The thread latches the child **before** it releases the root. In between, there's no moment at which somebody else could split the child." : "The same happens one level further down: the leaf is latched first, and then its parent is released.", { now: c, paper: n === "r" });
          drop(n);
          snap(x ? "Only the latch of the leaf is **exclusive** (X), since nothing else changes in most cases." : n === "r" ? "The thread latches the child **before** it releases the root. In between, there's no moment at which somebody else could split the child." : "The same happens one level further down: the leaf is latched first, and then its parent is released.");
          n = c;
        }
        if (mode === "find") { snap(`The leaf contains ${key}.`, { now: n, fresh: key }); held.clear(); snap(`The thread never held more than **${plural(most, "latch", "latches")}** at a time, and no other find had to wait.`, { hold: 2 }); }
        else if (!full(n)) { T[n].keys = [...T[n].keys, key].sort((a, b) => a - b); snap(`The leaf has room, and ${key} goes into it.`, { now: n, fresh: key }); held.clear(); snap(waited ? `The insert is finished. Other finds only had to wait at this leaf, ${plural(waited, "step")} in total.` : "The insert is finished, and no other find had to wait.", { hold: 2 }); }
        else { snap("The leaf is **full** and must split. This would require the latch of the parent, which the thread has already released.", { now: n, hold: 1.4 }); held.clear(); snap("The thread gives up, releases the leaf and starts again. With nodes of 64 keys, this happens to about one insert in 45."); exclusive(true); }
      }
      return F;
    }

    function draw(i, instant) {
      const f = film[i], T = f.tree, L = [], old = i ? film[i - 1] : null, leaves = [], inner = T.r.kids;
      for (const n of inner) leaves.push(...T[n].kids);
      const at = { top: [W / 2, Y.top], r: [W / 2, Y.r] }, pitch = W / leaves.length, LW = 78, KW = 23, wide = (n) => (n === "top" ? 92 : 80);
      leaves.forEach((n, j) => { at[n] = [pitch * (j + 0.5), Y.leaf]; });
      for (const n of inner) at[n] = [T[n].kids.reduce((a, c) => a + at[c][0], 0) / T[n].kids.length, Y.in];
      const colour = (n) => (f.held.has(n) ? (f.held.get(n).x ? "is-c0" : "is-c5") : ""), slot = (n, j) => at[n][0] + (j - 1) * (KW + 1.5), top = (n) => at[n][1] - 17, leg = (n, j) => slot(n, 0) - 12 + (j * (3 * KW + 3)) / Math.max(1, T[n].kids.length - 1);
      // The links from a node to its children, and the way of the thread.
      L.push({ k: "e-top", t: "line", x: at.top[0], y: Y.top + 12, x2: at.r[0], y2: top("r"), c: "is-axis" });
      for (const n of ["r", ...inner]) T[n].kids.forEach((c, j) => { const on = f.held.has(n) && f.held.has(c); L.push({ k: `e${c}`, t: "line", x: leg(n, j), y: at[n][1] + 17, x2: at[c][0], y2: top(c), c: on ? `is-bold ${colour(c)}` : "is-axis" }); });
      L.push({ k: "top", t: "cell", x: at.top[0], y: Y.top, w: wide("top"), h: 24, r: 7, s: "root_latch", f: 11.5, c: `is-mono ${colour("top")}`, g: 0 });
      for (const n of ["r", ...inner, ...leaves]) {
        const [x, y] = at[n], isNew = old && !old.tree[n], from = isNew && n.replace("+", ""), w = T[n].kids ? 80 : LW;
        L.push({ k: `n${n}`, t: "area", x: x - w / 2, y: y - 17, w, h: 34, r: 8, c: `${colour(n)} ${f.now === n || f.held.has(n) ? "" : "bd-flat"}`, g: f.held.has(n) ? 0.25 : 0, ...(isNew ? { start: [at[from][0] - w / 2, y - 17] } : {}) });
        for (let j = 0; j < ROOM; j++) if (j >= T[n].keys.length) L.push({ k: `f${n}${j}`, t: "cell", x: slot(n, j), y, w: KW, h: 24, r: 5, c: "is-ghost", o: 0.45 });
      }
      for (const n of ["r", ...inner]) T[n].keys.forEach((v, j) => { const up = f.up && f.up.find((u) => u[0] === v), had = old && ["r", ...old.tree.r.kids].some((q) => old.tree[q].keys.includes(v)); L.push({ k: `s${v}`, t: "cell", x: slot(n, j), y: at[n][1], w: KW, h: 24, r: 5, s: v, f: 12, c: `is-mono ${up ? "is-cur is-f" : ""}`, g: up ? 0.3 : 0, ...(up && !had ? { start: [at[up[1]][0], at[up[1]][1]], delay: instant ? 0 : 0.35 } : up ? { delay: instant ? 0 : 0.35 } : {}) }); });
      for (const n of leaves) T[n].keys.forEach((v, j) => { const me = f.fresh === v; L.push({ k: `k${v}`, t: "cell", x: slot(n, j), y: Y.leaf, w: KW, h: 24, r: 5, s: v, f: 12, c: `is-mono ${me ? "is-ok is-f" : ""}`, g: me ? 0.3 : 0, ...(me && mode !== "find" ? { start: [at[n][0], Y.leaf - 52] } : {}) }); });
      // The other finds. One that has to wait stands above the node.
      const line = f.others.filter((o) => o.at === "wait" && !o.done);
      f.others.forEach((o) => {
        let x, y;
        if (o.at === "wait") { const j = line.indexOf(o); x = at.r[0] + 66 + 17 * j; y = Y.r - 36; }
        else { const mates = f.others.filter((q) => q.at === o.at && !q.done), j = mates.indexOf(o); x = at[o.at][0] + wide(o.at) / 2 - 4 - 13 * Math.max(0, j); y = at[o.at][1] + (o.done ? 38 : 21); }
        L.push({ k: `o${o.id}`, t: "dot", x, y, r: 5.5, c: o.stuck ? "is-c3 is-f" : "is-c7 is-f", o: o.done ? 0 : 1, g: 0, time: 0.5, ...(o.at === "wait" ? { start: [x + 46, y - 20] } : {}) });
      });
      if (line.some((o) => o.stuck)) L.push({ k: "wt", t: "text", x: at.r[0] + 66 + 17 * line.length + 2, y: Y.r - 36, a: "start", s: line.length > 1 ? "wait" : "waits", c: "is-c3 is-strong", f: 12.5 });
      // The latches of the thread.
      f.feet.forEach((n, foot) => {
        const q = f.held.get(n), on = q && q.foot === foot, last = i === film.length - 1;
        if (!at[n]) return;
        const x = at[n][0] - wide(n) / 2 - (n === "top" ? 11 : 7.5), y = at[n][1] - (n === "top" ? 0 : 15);
        if (last && !on) return;
        L.push({ k: `foot${foot}`, t: "dot", x: on ? x : n === "top" ? x - 24 : x - 3, y: on || n === "top" ? y : y - 22, r: on ? 10.5 : 6, s: on ? (q.x ? "X" : "S") : "", f: 12, c: on ? `${q.x ? "is-c0" : "is-c5"} is-f` : "is-ghost", g: on && f.now === n ? 0.3 : 0, hop: on ? 12 : 0, time: 0.5, o: on ? 1 : 0.6 });
      });
      board.draw(L, instant);
      const here = f.now || [...f.held.keys()].pop() || "r";
      board.follow(at[here] ? at[here][0] : W / 2, instant);
      show([["latches of the thread", String(f.held.size)], ["other finds have waited", plural(f.waited, "step"), f.waited ? "" : "is-ok"]]);
      ui.setCaption(f.say);
    }
    film = build();
    const player = new Player(fig, { frames: film, interval: 1500, apply: (f, i, instant) => draw(i, instant) });
    const T = tools(ui), again = () => { film = build(); player.setFrames(film); player.go(0, true); player.play(); };
    T.toggle("Operation", [["find", "Find"], ["safe", "Insert, safe nodes"], ["hope", "Optimistic insert"]], mode, (m) => { mode = m; again(); });
    T.toggle("The leaf", [["room", "has room"], ["full", "is full"], ["both", "and its parent are full"]], leaf, (v) => { leaf = v; again(); });
    player.playWhenVisible();
  });

  /* ----------------------------------------------------- the B-link tree */
  register("blink-tree", (fig) => {
    const W = 868, H = 300, LY = 206, PY = 50, KW = 36, ROOM = 4, HW = 42, NW = ROOM * (KW + 3) + HW + 16;
    const START = [{ id: 1, keys: [5, 12, 16, 18], high: 20 }, { id: 2, keys: [25, 30, 36], high: 40 }, { id: 3, keys: [45, 52], high: "∞" }];
    let key = 18, links = true, film = [];
    const ui = frame(fig, { title: "A split in front of the reader" });
    const board = new Board(ui, W, H, { min: 720 });
    function build() {
      const F = [], old = START, first = old[0], keep = Math.ceil(first.keys.length / 2), sep = first.keys[keep - 1];
      const split = [{ id: 1, keys: first.keys.slice(0, keep), high: sep }, { id: 4, keys: [14, ...first.keys.slice(keep)], high: first.high }, ...old.slice(1)];
      const way = [20, 40].filter((s) => s < key).length, goal = old[way], from = split.find((q) => q.id === goal.id), there = from.keys.includes(key), right = split[split.indexOf(from) + 1];
      const add = (say, more) => F.push({ leaves: old, seps: [20, 40], say, ...more });
      add(links ? `A reader looks for **${key}**. Every leaf has a link to its right sibling and, at its right end, a **high key**: the largest key that may be in this leaf.` : `A reader looks for **${key}**, this time in leaves without links and high keys.`, { hold: 1.5 });
      add(`The reader starts at the parent. Since ${way < 2 ? `${key} isn't larger than ${[20, 40][way]}` : `${key} is larger than 40`}, the key must be in leaf ${way + 1}.`, { reader: "p", look: way });
      add("It releases the parent and goes down. On the way, it doesn't hold any latch.", { reader: "way", to: goal.id });
      add(`Meanwhile, a writer inserts 14 into leaf 1, which is full and must split. The upper half moves to a new leaf${links ? `, and the old leaf gets the high key **${sep}**. The parent doesn't know this yet` : ", which the parent doesn't know yet"}.`, { leaves: split, reader: "way", to: goal.id, writer: 1, fresh: 14, hold: 1.9 });
      if (there) add(`The reader arrives and finds ${key}. ${goal.id === 1 ? "This key has stayed in the old leaf." : "The split happened in another leaf, and the reader doesn't notice it."}`, { leaves: split, reader: goal.id, hit: true, hold: 1.4 });
      else if (links) {
        add(`The reader arrives, but ${key} isn't here. However, ${key} is larger than the high key ${sep}, which tells the reader that the leaf was split in the meantime.`, { leaves: split, reader: goal.id, high: goal.id, hold: 1.7 });
        add(`It follows the link to the right and finds **${key}** in the new leaf.`, { leaves: split, reader: right.id, along: goal.id, hit: true, hold: 1.4 });
      } else add(`The reader arrives, but ${key} isn't here. It reports that there's no such key, although ${key} has been in the tree the whole time.`, { leaves: split, reader: goal.id, miss: true, hold: 1.7 });
      add(links ? `Finally, the writer adds the separator ${sep} and the new leaf to the parent. From now on, searches go directly to the right leaf. You can click on another key to find it.` : there ? `Finally, the writer adds the separator ${sep} to the parent. Nothing went wrong this time, but other keys aren't so lucky. You can click on one.` : `The writer only adds the separator ${sep} to the parent now, which is too late for this reader. Without links, a reader requires latch coupling.`, { leaves: split, seps: [sep, 20, 40], up: sep, reader: there || !links ? goal.id : right.id, hit: there || links, miss: !there && !links, hold: 1.6 });
      return F;
    }
    function draw(i, instant) {
      const f = film[i], L = [], n = f.leaves.length, full = n === 3 ? NW : 205, gap = n === 3 ? 60 : 15, w = links ? full : full - HW, tile = n === 3 ? KW : 34, x0 = (W - n * full - (n - 1) * gap) / 2 + (full - w) / 2;
      const X = (j) => x0 + j * (full + gap), at = (id) => f.leaves.findIndex((q) => q.id === id), PX = W / 2, PW = 3 * 43 + 14, sx = (j) => PX - 43 + 43 * j;
      // The parent and its links. The leaf without an entry in the parent hangs only on its neighbour.
      const known = f.leaves.filter((q) => q.id !== 4 || f.seps.length === 3);
      known.forEach((q, j) => { const on = f.look === j || (f.reader === "way" && f.to === q.id); L.push({ k: `e${q.id}`, t: "line", x: PX - PW / 2 + 12 + (j * (PW - 24)) / (known.length - 1), y: PY + 20, x2: X(at(q.id)) + w / 2, y2: LY - 24, c: on ? "is-c5 is-bold" : "is-axis" }); });
      L.push({ k: "p", t: "area", x: PX - PW / 2, y: PY - 20, w: PW, h: 40, r: 9, c: f.reader === "p" ? "is-c5" : f.up ? "is-c0" : "bd-flat", g: f.reader === "p" ? 0.3 : 0 }, { k: "pn", t: "text", x: PX - PW / 2 - 12, y: PY, a: "end", s: "parent", c: "is-strong", f: 13 });
      for (let j = f.seps.length; j < 3; j++) L.push({ k: `ps${j}`, t: "cell", x: sx(j), y: PY, w: 38, h: 28, r: 6, c: "is-ghost", o: 0.5 });
      f.seps.forEach((v, j) => { const up = v === f.up; L.push({ k: `s${v}`, t: "cell", x: sx(j), y: PY, w: 38, h: 28, r: 6, s: v, f: 14, c: `is-mono ${up ? "is-c0 is-f" : ""}`, g: up ? 0.3 : 0, ...(up ? { start: [X(0) + w - 30, LY], hop: 30, time: 0.7 } : {}) }); });
      f.leaves.forEach((q, j) => {
        const x = X(j), me = f.reader === q.id, tone = me ? (f.miss ? "is-bad" : "is-c5") : f.writer === q.id || (f.writer && q.id === 4) ? "is-c0" : "bd-flat";
        L.push({ k: `n${q.id}`, t: "area", x, y: LY - 24, w, h: 48, r: 10, c: tone, g: tone === "bd-flat" ? 0 : 0.25, ...(q.id === 4 && f.writer ? { start: [X(0), LY - 24] } : {}) });
        L.push({ k: `nn${q.id}`, t: "text", x: x + w / 2, y: LY + 40, s: q.id === 4 ? "new leaf" : `leaf ${q.id}`, f: 13 });
        for (let s = q.keys.length; s < ROOM; s++) L.push({ k: `f${q.id}-${s}`, t: "cell", x: x + 9 + tile / 2 + s * (tile + 3), y: LY, w: tile, h: 32, r: 7, c: "is-ghost", o: 0.45 });
        q.keys.forEach((v, s) => { const hit = v === key && me && f.hit, want = v === key; L.push({ k: `k${v}`, t: "cell", x: x + 9 + tile / 2 + s * (tile + 3), y: LY, w: tile, h: 32, r: 7, s: v, f: 14, c: `is-mono is-pick ${hit ? "is-ok is-f" : v === f.fresh ? "is-c0 is-f" : want ? "is-c5" : ""}`, g: hit || v === f.fresh ? 0.3 : 0, ...(v === f.fresh ? { start: [X(0) + w / 2, LY - 90], delay: instant ? 0 : 0.45 } : {}), say: `find ${v}` }); });
        if (!links) return;
        const hot = f.high === q.id;
        L.push({ k: `h${q.id}`, t: "cell", x: x + w - 26, y: LY, w: 38, h: 32, r: 7, s: q.high, f: 14, c: `is-mono is-c3 ${hot ? "is-f" : ""}`, g: hot ? 0.3 : 0, sub: "", ...(q.id === 4 && f.writer ? { start: [X(0) + w - 26, LY] } : {}) });
        if (j < n - 1) { const on = f.along === q.id, y = LY + 10; L.push({ k: `l${q.id}`, t: "line", x: x + w + 1, y, x2: X(j + 1) - 2, y2: y, head: 8, c: on ? "is-c5 is-bold" : "is-thick" }); }
      });
      if (links) L.push({ k: "hn", t: "text", x: X(0) + w - 26, y: LY - 38, s: "high key", c: "is-c3", f: 12.5 });
      // The reader and the writer.
      const j = f.reader === "p" ? null : at(f.reader === "way" ? f.to : f.reader), rx = f.reader === "p" ? PX + PW / 2 + 40 : f.reader === "way" ? (PX + X(j) + w / 2) / 2 : j >= 0 && f.reader ? X(j) + 52 : PX + PW / 2 + 130, ry = f.reader === "p" ? PY : f.reader === "way" ? (PY + 20 + LY - 24) / 2 : f.reader ? LY - 52 : PY;
      if (f.writer || f.up) L.push({ k: "w", t: "cell", x: f.up ? PX - PW / 2 - 110 : X(0) + 40, y: f.up ? PY : LY - 52, w: 62, h: 28, r: 14, s: "writer", f: 13, c: "is-c0 is-f", g: 0, start: [X(0) + 40, LY - 120] });
      L.push({ k: "r", t: "cell", x: rx, y: ry, w: 92, h: 28, r: 14, s: `reader: ${key}`, f: 13, c: `${f.miss ? "is-bad" : "is-c5"} is-f`, g: 0.3, time: 0.6 });
      board.draw(L, instant);
      board.follow(rx, instant);
      ui.setCaption(f.say);
    }
    film = build();
    const player = new Player(fig, { frames: film, interval: 2300, apply: (f, i, instant) => draw(i, instant) });
    const again = () => { film = build(); player.setFrames(film); player.go(0, true); player.play(); };
    tools(ui).toggle("Leaves", [["yes", "With links and high keys"], ["no", "Without them"]], "yes", (v) => { links = v === "yes"; again(); });
    board.pick((k) => { const q = /^k(\d+)$/.exec(k); if (q) { key = +q[1]; again(); } });
    player.playWhenVisible();
  });

  /* --------------------------------------------------- a small store with versions
     The rules are those of mvcc.hpp. The clock of the store is the time axis of the picture: a version begins where its transaction commits. */
  class Store {
    constructor(last) { this.q = { now: 0, last, commits: [], chains: {}, txns: [] }; this.ids = 0; }
    at(t) { this.q.now = t; return this; }
    begin(name, c) { const t = { name, c, snap: this.q.last, from: this.q.now, to: null, end: "" }; this.q.txns.push(t); return t; }
    see(t, key) { return Store.see(this.q, t, key); }
    // Why a write has to fail: "pending", "newer", or nothing if it's fine.
    refuse(t, key) { const top = (this.q.chains[key] || [])[0]; return !top ? "" : top.at == null ? (top.by === t.name ? "" : "pending") : top.ts > t.snap ? "newer" : ""; }
    put(t, key, value, force) {
      const why = force ? "" : this.refuse(t, key);
      if (!why) (this.q.chains[key] = this.q.chains[key] || []).unshift({ id: ++this.ids, value, by: t.name, c: t.c, born: this.q.now, at: null, ts: 0 });
      return why;
    }
    commit(t) {
      const ts = ++this.q.last;
      this.q.commits.push({ ts, at: this.q.now, c: t.c });
      for (const chain of Object.values(this.q.chains)) if (chain[0] && chain[0].at == null && chain[0].by === t.name) { chain[0].ts = ts; chain[0].at = this.q.now; }
      t.to = this.q.now; t.end = "commit";
      return ts;
    }
    abort(t) { for (const k of Object.keys(this.q.chains)) this.q.chains[k] = this.q.chains[k].filter((v) => v.at != null || v.by !== t.name); t.to = this.q.now; t.end = "abort"; }
    load(values) { const t = { name: "", snap: this.q.last }; for (const [k, v] of Object.entries(values)) this.put(t, k, v); this.commit(t); }
    copy() { return JSON.parse(JSON.stringify(this.q)); }
    // Goes along the chain from the newest version and says for each version why it's taken or not.
    static walk(q, t, key) {
      const notes = [];
      for (const v of q.chains[key] || []) {
        const ok = v.at == null ? v.by === t.name : v.ts <= t.snap;
        notes.push({ v, ok, note: v.at == null ? (ok ? "its own" : "pending") : `${v.ts} ${ok ? "≤" : ">"} ${t.snap}` });
        if (ok) break;
      }
      return notes;
    }
    static see(q, t, key) { const last = Store.walk(q, t, key).pop(); return last && last.ok && last.v.value != null ? last.v.value : null; }
  }
  // The picture: a lane for each key, a bar for each version, a line for each commit (L), and a row for each transaction (T).
  function lanes(q, { x0, u, y, names, h = 32, top, foot, rows, gone = "deleted", show = (v) => String(v), end = 0, gap = 15, inset = 12, font = 14.5, until, tell = false }, marks = new Map()) {
    const L = [], T = [], X = (t) => x0 + t * u, right = X(q.now + end);
    for (const c of q.commits) L.push({ k: `c${c.ts}`, t: "line", x: X(c.at), y: top + 11, x2: X(c.at), y2: foot, c: "is-grid", from: 0 }, { k: `cn${c.ts}`, t: "dot", x: X(c.at), y: top, r: 11, s: c.ts, f: 12.5, c: `${c.c || "is-c7"} is-f`, g: 0 });
    for (const [key, yy] of Object.entries(y)) {
      const chain = q.chains[key] || [], named = (v, s) => (tell && v === chain[0] ? `${names[key] || key}: ${s}` : s);      // on a phone, the names at the left can be out of sight
      if (until) L.push({ k: `r${key}`, t: "area", x: X(0), y: yy - h / 2 - 3, w: X(until) - X(0), h: h + 6, r: 11, c: "is-soft", o: 0.5 });
      L.push({ k: `n${key}`, t: "text", x: x0 - 14, y: yy, a: "end", s: names[key] || key, c: "is-strong", f: 14 });
      chain.forEach((v, i) => {
        const m = marks.get(v.id) || {}, newer = i ? chain[i - 1] : null;
        if (v.at == null) {
          const word = v.value == null ? "delete" : show(v.value), w = 78 + 8.6 * word.length, x = X(v.born), up = yy - h / 2 - 17;
          L.push({ k: `v${v.id}`, t: "cell", x: x + w / 2, y: up, w, h: 25, r: 8, c: `${v.c} ${m.c || ""}`, g: 0, start: [x + w / 2, up - 18] });
          L.push({ k: `w${v.id}`, t: "text", x: x + 11, y: up, a: "start", s: word, c: "is-num is-strong", f: 13.5 }, { k: `m${v.id}`, t: "text", x: x + w - 10, y: up, a: "end", s: "pending", f: 12 });
          return;
        }
        const from = X(v.at), to = newer && newer.at != null ? X(newer.at) - gap : right, w = Math.max(10, to - from), dead = v.value == null;
        L.push({ k: `v${v.id}`, t: "cell", x: from + w / 2, y: yy, w, h, r: 9, c: m.c || (dead ? "is-ghost" : ""), g: m.g || 0, o: m.o == null ? 1 : m.o });
        if (newer && newer.at != null) L.push({ k: `l${v.id}`, t: "line", x: X(newer.at) - 1, y: yy, x2: to + 1.5, y2: yy, head: 7, c: "is-c7 is-thick", o: m.o == null ? 1 : m.o });
        if (w > 24) L.push({ k: `w${v.id}`, t: "text", x: from + inset, y: yy, a: "start", s: named(v, dead ? gone : show(v.value)), c: dead ? "" : "is-num is-strong", f: dead ? font - 1.5 : font, o: m.o == null ? 1 : m.o });
        L.push({ k: `m${v.id}`, t: "text", x: from + w - 11, y: yy, a: "end", s: m.note || "", c: m.ok ? "is-ok is-strong" : "", f: 13 });
      });
    }
    q.txns.forEach((t, i) => {
      const yy = rows[i] == null ? rows[rows.length - 1] : rows[i], to = t.to == null ? right : X(t.to), w = Math.max(24, to - X(t.from));
      T.push({ k: `t${i}`, t: "cell", x: X(t.from) + w / 2, y: yy, w, h: 23, r: 11.5, s: w > 74 ? `snapshot ${t.snap}` : w > 28 ? t.snap : "", f: 13, c: `${t.c} ${t.to == null ? "is-f" : ""}`, g: 0, start: [X(t.from) + 12, yy, 24, 23] });
      T.push({ k: `tn${i}`, t: "text", x: X(t.from) - 8, y: yy, a: "end", s: t.name, c: `${t.c} is-strong`, f: 13.5 });
      if (t.end === "abort") T.push({ k: `ta${i}`, t: "text", x: to + 9, y: yy, a: "start", s: "aborted", c: "is-bad is-strong is-over", f: 13 });
    });
    return { L, T, X, right };
  }

  /* ---------------------------------------------- snapshot reads in the chains */
  register("mvcc-chains", (fig) => {
    const W = 868, H = 388, KEYS = ["A", "B", "C"], G = { x0: 56, u: 62, y: { A: 92, B: 160, C: 228 }, names: {}, top: 22, foot: 372, rows: [356, 328, 300], end: 0.5, until: 12.6, tell: fig.clientWidth < 560 };
    const S = new Store(0), F = [], heard = { T2: {}, T3: {} };
    const add = (say, more = {}) => F.push({ q: S.copy(), say, heard: JSON.parse(JSON.stringify(heard)), ...more });
    const read = (t, ...keys) => { for (const k of keys) heard[t.name][k] = S.see(t, k); };
    S.at(0.35).load({ A: 100, B: 50 }); S.at(1.35).load({ C: 70 }); S.at(2);
    add("Time runs to the right. Every bar is a version of a key, from its commit to the next version. The accounts A and B contain 150 in total.", { hold: 1.5 });
    const T1 = S.at(2.5).begin("T1", "is-c0"); S.at(3.6);
    add("T1 begins. The newest commit is 2, and this number is its **snapshot**. The transaction sees the versions that its line crosses.", { who: "T1", keys: KEYS });
    S.at(3.6); S.put(T1, "A", 80); S.put(T1, "B", 70); S.at(5.0);
    add("T1 moves 20 from A to B, adding a new version of both. These versions are still **pending**, and only T1 can see them.", { hold: 1.2 });
    const T2 = S.at(5.4).begin("T2", "is-c5"); S.at(6.4); read(T2, "A");
    add("T2 also begins with snapshot 2 and reads A. Since the newest version is pending, T2 can't see it and continues to the next one, which is **100**.", { who: "T2", keys: ["A"], hold: 1.5 });
    S.at(6.8).commit(T1); S.at(7.3);
    add("T1 commits. Its two versions get the timestamp 3 and are now the newest versions of A and B.", { hold: 1.1 });
    const T3 = S.at(7.6).begin("T3", "is-c1"); S.at(8.8); read(T3, "A", "B");
    add("T3 begins with snapshot 3. It reads **80** in A and **70** in B.", { who: "T3", keys: ["A", "B"], hold: 1.2 });
    S.at(9.1); read(T2, "B");
    add("T2 only reads B now, but its snapshot is still 2. The newest version has the timestamp 3, and T2 continues to the next one, which is **50**. Its sum is 150 as well.", { who: "T2", keys: ["B"], hold: 1.6 });
    S.at(9.2); S.put(T3, "C", null); S.at(10.2);
    add("T3 deletes C. This adds another version, which merely says that the key is deleted.");
    S.at(10.5).commit(T3); S.at(12.1);
    add("T3 commits, and the delete gets the timestamp 4. T2 still sees 70 in C, while a transaction that begins now doesn't see C at all.", { who: "T2", keys: ["C"], hold: 1.4 });
    add("", { free: true });
    let snap = 2;
    const ui = frame(fig, { title: "Versions and snapshots" });
    const board = new Board(ui, W, H, { min: 720 }), show = facts(ui.stage), sum = (h) => (h.A == null ? "–" : h.B == null ? `${h.A} + …` : `${h.A} + ${h.B} = ${h.A + h.B}`);
    const mine = () => ({ name: "you", snap, c: "is-c6" }), end = F[F.length - 1].q, cut = [0, ...end.commits.map((c) => c.at)];
    // Your line stands in the middle of the time in which a transaction with this snapshot could have begun.
    let line = null;
    const middle = (s) => Math.max(s ? cut[s] + 0.82 : 0, (cut[s] + (cut[s + 1] == null ? end.now + 0.5 : cut[s + 1])) / 2);
    function draw(f, instant) {
      const reader = f.free ? mine() : f.who && f.q.txns.find((t) => t.name === f.who), marks = new Map(), keys = f.free ? KEYS : f.keys || [];
      const seen = {};
      for (const k of keys) for (const w of Store.walk(f.q, reader, k)) { marks.set(w.v.id, { note: w.note, ok: w.ok, c: w.ok ? `${reader.c} is-ring` : "", g: w.ok ? 0.3 : 0 }); if (w.ok) seen[k] = w.v.value; }
      const { L, T, X, right } = lanes(f.q, G, marks), dots = [];
      if (reader) {
        const x = f.free ? X(line == null ? middle(snap) : line) : X(reader.from), y1 = f.free ? G.y.C + 36 : G.rows[f.q.txns.indexOf(reader)] - 11;
        L.push({ k: `s${reader.name}`, t: "line", x, y: G.top + 16, x2: x, y2: y1, c: `${reader.c} is-bold` });
        for (const k of keys) if (seen[k] !== undefined) dots.push({ k: `d${k}`, t: "dot", x, y: G.y[k], r: 6, c: `${reader.c} is-f`, g: 0.3 });
        if (f.free) dots.push({ k: "grip", t: "cell", x: Math.max(62, Math.min(W - 58, x)), y: G.y.C + 36, w: 112, h: 28, r: 14, s: `snapshot ${snap}`, f: 13.5, c: "is-c6 is-f is-grab", g: 0.3, say: "move your snapshot in time" });
      }
      board.draw([...L, ...T, ...dots], instant);
      board.follow(reader && f.free ? X(line == null ? middle(snap) : line) : right - 90, instant);
      const you = f.free ? Object.fromEntries(KEYS.map((k) => [k, Store.see(f.q, mine(), k)])) : null;
      show(you ? [["A + B in your snapshot", you.A == null ? "nothing yet" : sum(you), you.A == null ? "" : "is-ok"]] : [["A + B for T2", sum(f.heard.T2), f.heard.T2.B != null ? "is-ok" : ""], ["A + B for T3", sum(f.heard.T3), f.heard.T3.B != null ? "is-ok" : ""]]);
      ui.setCaption(!you ? f.say : `You can move the line to any moment. A transaction that begins there has the snapshot **${snap}**. ${you.A == null ? "All versions were committed later, and it doesn't see any of them." : `It sees A\u00a0=\u00a0${you.A}, B\u00a0=\u00a0${you.B} and ${you.C == null ? (snap < 2 ? "no C yet" : "no C, since this key was deleted") : `C\u00a0=\u00a0${you.C}`}.`}`);
    }
    const player = new Player(fig, { frames: F, interval: 2300, apply: (f, i, instant) => draw(f, instant) });
    const sl = tools(ui).slider("Your snapshot", { min: 0, max: end.last, step: 1, value: snap }, (v) => { snap = v; line = null; player.pause(); player.go(F.length - 1); draw(F[F.length - 1]); });
    board.drag((k, x) => {
      if (k !== "grip") return;
      line = Math.max(0.02, Math.min(end.now + 0.4, (x - G.x0) / G.u));
      snap = end.commits.filter((c) => c.at <= line).length;
      sl.set(snap);
      draw(F[F.length - 1], true);
    });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------ first updater wins */
  register("first-updater", (fig) => {
    const W = 868, H = 296, G = { x0: 96, u: 64, y: { acc: 118 }, names: { acc: "account 1" }, h: 40, top: 22, foot: 268, rows: [248, 218, 188], end: 0.5, until: 11.9, show: (v) => `${v} €` };
    let kind = "pending", film = [];
    const ui = frame(fig, { title: "Two transactions and one account" });
    const board = new Board(ui, W, H, { min: 720 });
    function build() {
      const S = new Store(3), F = [], add = (say, more = {}) => F.push({ q: S.copy(), say, ...more }), rule = kind !== "none";
      S.at(0.35).load({ acc: 1000 }); S.at(1);
      add("The account contains 1000 €. This version was committed at 4.");
      const A = S.at(1.6).begin("A", "is-c0"), B = S.at(2.3).begin("B", "is-c5"); S.at(3.4);
      add("A wants to take out 100 €, while B wants to pay in 100 €. Both of them have the snapshot 4 and read 1000 €.", { read: ["A", "B"], hold: 1.5 });
      S.at(3.4).put(A, "acc", 900); S.at(4.6);
      add("A writes 900 €. As long as this version is **pending**, it also acts as a lock on the account.", { hold: 1.1 });
      if (kind !== "pending") { S.at(4.9).commit(A); S.at(5.5); add("A commits at 5, before B has written anything."); }
      S.at(kind === "pending" ? 5.3 : 5.8);
      const why = S.refuse(B, "acc"), when = S.q.now;
      if (rule) {
        S.at(when + 1);
        add(why === "pending" ? "B wants to write 1100 €. However, the newest version is pending and belongs to A, and the write **fails**." : "B wants to write 1100 €. Nothing is pending, but the newest version has the timestamp 5. The account has changed since the snapshot of B, and the write **fails**.", { tried: when, why, hold: 1.7 });
        S.at(when + 1.2).abort(B);
        if (kind === "pending") { S.at(6.9).commit(A); S.at(7.2); add("B must abort, while A continues and commits at 5."); } else { S.at(7.2); add("B must abort."); }
        const C = S.at(8.05).begin("B again", "is-c5"); S.at(9.1);
        add("The client of B tries again. The new transaction has the snapshot 5 and therefore reads 900 €.", { read: ["B again"], hold: 1.2 });
        S.at(9.2).put(C, "acc", 1000); S.at(9.6).commit(C); S.at(11.4);
        add("It writes 1000 € and commits at 6. This is the correct result, with both changes in the account.", { good: true, hold: 1.4 });
      } else {
        S.put(B, "acc", 1100, true); S.at(7.4);
        add("Without the rule, nothing stops B from writing 1100 €. This transaction read 1000 € at the beginning and knows nothing about A.", { hold: 1.3 });
        S.at(7.7).commit(B); S.at(11.4);
        add("B commits at 6. A has taken out 100 €, but this change is **lost**. The account should contain 1000 €.", { bad: true, hold: 1.6 });
      }
      return F;
    }
    function draw(f, instant) {
      const marks = new Map(), top = f.q.chains.acc[0], who = (f.read || []).map((n) => f.q.txns.find((t) => t.name === n));
      if (who.length) marks.set(f.q.chains.acc.find((v) => v.at != null && v.ts <= who[0].snap).id, { c: who.length > 1 ? "is-ring" : `${who[0].c} is-ring`, g: 0.3 });
      if (f.good) marks.set(top.id, { c: "is-ok is-ring", ok: true, note: "correct", g: 0.3 });
      if (f.bad) marks.set(top.id, { c: "is-bad is-ring", note: "should be 1000 €", g: 0.3 });
      if (f.why === "newer") marks.set(top.id, { c: "is-ring", note: "5 > 4" });
      const { L, T, X, right } = lanes(f.q, G, marks);
      for (const t of who) L.push({ k: `s${t.name}`, t: "line", x: X(t.from) + 6, y: G.y.acc, x2: X(t.from) + 6, y2: G.rows[f.q.txns.indexOf(t)] - 11, c: `${t.c} is-bold` }, { k: `d${t.name}`, t: "dot", x: X(t.from) + 6, y: G.y.acc, r: 6, c: `${t.c} is-f`, g: 0.3 });
      if (f.tried != null) {
        const x = X(f.tried) + 20, y = f.why === "pending" ? G.y.acc - 68 : G.y.acc - 38;
        L.push({ k: "try", t: "cell", x, y, w: 116, h: 26, r: 8, s: "1100 €  fails", f: 13, c: "is-bad is-f", g: 0.3, start: [x, G.rows[1]], time: 0.6 }, { k: "tl", t: "line", x, y: G.rows[1] - 12, x2: x, y2: y + 15, head: 8, c: "is-bad is-bold", delay: instant ? 0 : 0.2 });
      }
      board.draw([...L, ...T], instant);
      board.follow(right - 120, instant);
      ui.setCaption(f.say);
    }
    film = build();
    const player = new Player(fig, { frames: film, interval: 2300, apply: (f, i, instant) => draw(f, instant) });
    tools(ui).toggle("When B writes,", [["pending", "A is still active"], ["newer", "A has committed"], ["none", "there's no rule"]], kind, (v) => { kind = v; film = build(); player.setFrames(film); player.go(0, true); player.play(); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------ garbage collection */
  register("mvcc-gc", (fig) => {
    // Which keys each commit writes. Key 5 is deleted by commit 9.
    const WRITES = [[1, 3], [2, 4], [1, 5], [3], [1, 2], [4], [3, 6], [1], [-5], [1, 2], [3], [4, 6], [1, 2], [3], [1, 4], [6], [2]];
    const W = 868, H = 372, KEYS = range(6, (i) => i + 1), Y = Object.fromEntries(KEYS.map((k) => [k, 62 + 34 * (k - 1)]));
    const G = { x0: 58, u: 43, y: Y, names: Object.fromEntries(KEYS.map((k) => [k, `key ${k}`])), h: 25, top: 20, foot: 247, rows: [341, 315, 289, 315, 289], end: 0.4, gap: 11, inset: 5, font: 12.5, until: 18.6 }, LINE = 0.62;      // a line stands a little after its commit
    const S = new Store(0), F = [];
    let freed = 0;
    const fill = (store, n) => { while (store.q.last < n) { const ts = store.q.last + 1, t = { name: "w", snap: store.q.last }; store.at(ts); for (const k of WRITES[ts - 1]) store.put(t, Math.abs(k), k < 0 ? null : ts); store.commit(t); } }, until = (n) => fill(S, n);
    const low = (q) => Math.min(...q.txns.filter((t) => t.to == null).map((t) => t.snap), q.last);
    // Task 6: the versions below the newest one with a timestamp <= the watermark, and a delete that is alone.
    const garbage = (q, wm = low(q)) => Object.values(q.chains).flatMap((chain) => { const i = chain.findIndex((v) => v.ts <= wm), dead = i < 0 ? [] : chain.slice(i + 1); return i === 0 && chain[0].value == null ? [chain[0], ...dead] : dead; }).map((v) => v.id);
    const add = (say, more = {}) => F.push({ q: S.copy(), say, freed, ...more });
    const sweep = () => { const dead = new Set(garbage(S.q)); freed += dead.size; for (const k of KEYS) S.q.chains[k] = (S.q.chains[k] || []).filter((v) => !dead.has(v.id)); return dead.size; };
    const start = (at, name, c) => S.at(at).begin(name, c);
    until(5); const T1 = start(5 + LINE, "T1", "is-c0");
    until(7); const T2 = start(7 + LINE, "T2", "is-c5");
    until(9); const T3 = start(9 + LINE, "T3", "is-c1"); S.at(11);
    add("Three transactions are active, reading the versions that their lines cross. The number in a bar is its commit timestamp.", { hold: 1.4 });
    add("T1 has the oldest snapshot, which is 5. This is the **watermark**. Since new transactions begin on the right, nobody will ever read to the left of this line again.", { wm: true, hold: 1.6 });
    add("In every chain, the newest version at or below the watermark must stay, together with all versions after it. The ones before it can go.", { wm: true, dead: garbage(S.q), hold: 1.5 });
    sweep();
    const done = (t, at) => { t.to = at; t.end = "commit"; };      // a transaction that only reads
    until(10); done(T2, 10.7); until(11); done(T3, 11.7); until(12);
    const T4 = start(12 + LINE, "T4", "is-c6"); until(13); S.at(14.2);
    add("The store continues to make new versions. T2 and T3 have committed, and T4 has begun. T1, however, is still open.", { wm: true, hold: 1.2 });
    until(16); start(16 + LINE, "T5", "is-c2"); until(17); S.at(18.2);
    const many = Object.values(S.q.chains).flat().length;
    add(`After 17 commits, there are ${many} versions of only 6 keys. The garbage collection runs again and again without freeing any of them, since the watermark is still 5.`, { wm: true, bad: true, hold: 1.7 });
    done(T1, 18.2);
    add("T1 finally commits. The oldest snapshot now belongs to T4, and the watermark moves to 12.", { wm: true, hold: 1.1 });
    const dead = garbage(S.q);
    add(`This frees ${dead.length} versions at once. The newest version of key 5 is a delete. Since nobody can see the older one any more, the whole key disappears.`, { wm: true, dead, hold: 1.7 });
    sweep();
    add(`Only ${Object.values(S.q.chains).flat().length} versions are left.`, { wm: true });
    // The last step belongs to the reader: every version is there again.
    const E = new Store(0);
    E.ids = 1000;
    fill(E, 17);
    E.at(18.2);
    E.q.txns = [{ name: "T1", c: "is-c0", snap: 5, from: 5 + LINE, to: null, end: "" }, { name: "T2", c: "is-c5", snap: 9, from: 9 + LINE, to: null, end: "" }, { name: "T3", c: "is-c1", snap: 14, from: 14 + LINE, to: null, end: "" }];
    F.push({ q: E.q, free: true, wm: true, say: "" });

    const ui = frame(fig, { title: "Old versions and old transactions" });
    const board = new Board(ui, W, H, { min: 720 }), show = facts(ui.stage);
    function draw(f, instant) {
      const q = f.q, wm = low(q), active = q.txns.filter((t) => t.to == null), marks = new Map(), dead = new Set(f.free ? garbage(q) : f.dead || []);
      const seen = new Map(), lost = [];
      for (const t of active) for (const k of KEYS) { const w = Store.walk(q, t, k).pop(); if (w && w.ok && !seen.has(w.v.id)) seen.set(w.v.id, t); }
      for (const chain of Object.values(q.chains)) chain.forEach((v, i) => {
        if (dead.has(v.id)) marks.set(v.id, { c: "is-ghost", o: 0.75 });
        else if (seen.has(v.id)) marks.set(v.id, { c: `${seen.get(v.id).c}`, g: 0 });
        else if (i && f.free) { marks.set(v.id, { c: "is-c3", g: 0 }); lost.push(v.id); }
      });
      const { L, T, X } = lanes(q, { ...G, gone: "del" }, marks), D = [];
      if (f.wm) L.unshift({ k: "past", t: "area", x: X(-0.1), y: 40, w: X(wm + LINE) - X(-0.1), h: 231, r: 10, c: "is-soft is-c7", o: 0.9 });
      active.forEach((t) => {
        const i = q.txns.indexOf(t), first = f.wm && t.snap === wm, x = X(t.snap + LINE);
        L.push({ k: `s${t.name}`, t: "line", x, y: 40, x2: x, y2: G.rows[i] - 11, c: `${t.c} ${first ? "is-wide" : "is-bold"}` });
        for (const k of KEYS) { const w = Store.walk(q, t, k).pop(); if (w && w.ok && w.v.value != null) D.push({ k: `d${t.name}-${k}`, t: "dot", x, y: Y[k], r: 4.5, c: `${t.c} is-f`, g: 0 }); }
      });
      if (f.free) for (const s of T) if (/^t\d$/.test(s.k)) { s.c += " is-grab"; s.say = `move the start of ${q.txns[+s.k[1]].name}`; }
      if (f.wm) D.push({ k: "wm", t: "text", x: X(wm + LINE) - 10, y: 259, a: "end", s: `watermark ${wm}`, c: "is-strong", f: 13 });
      board.draw([...L, ...T, ...D], instant);
      board.follow(f.free ? X(wm + LINE) : X(q.now) - 160, instant);
      const n = Object.values(q.chains).flat().length;
      show(f.free ? [["versions", String(n)], ["the gc can free", String(dead.size), dead.size ? "is-ok" : ""], ["nobody reads", String(lost.length), "is-warn"]] : [["versions in the store", String(n - (f.dead ? f.dead.length : 0)), f.bad ? "is-bad" : ""], ["freed", String(f.freed + (f.dead ? f.dead.length : 0)), f.dead ? "is-ok" : ""]]);
      ui.setCaption(f.free ? `You can move the start of every transaction. The dashed versions can go. ${lost.length ? "The yellow ones must stay, although nobody can read them, since our garbage collection only looks at the watermark." : "All of the others are still needed."}` : f.say);
    }
    const player = new Player(fig, { frames: F, interval: 2500, apply: (f, i, instant) => draw(f, instant) });
    board.drag((k, x) => {
      const f = F[F.length - 1], m = /^t(\d)$/.exec(k);
      if (!m || player.i !== F.length - 1) return;
      const t = f.q.txns[+m[1]];
      t.snap = Math.max(0, Math.min(17, Math.round((x - G.x0) / G.u - LINE)));
      t.from = t.snap + LINE;
      draw(f);
    });
    player.playWhenVisible();
  });

  /* -------------------------------------------------------------- write skew */
  register("write-skew", (fig) => {
    const W = 868, H = 312, G = { x0: 128, u: 63, y: { Alice: 82, Bob: 148 }, names: {}, h: 34, top: 22, foot: 296, rows: [232, 204], end: 0.4, until: 11.3, tell: fig.clientWidth < 560 };
    let kind = "both", film = [];
    const ui = frame(fig, { title: "Two doctors on call" });
    const board = new Board(ui, W, H, { min: 720 }), show = facts(ui.stage);
    function build() {
      const S = new Store(6), F = [], add = (say, more = {}) => F.push({ q: S.copy(), say, ...more }), C = { Alice: "is-c0", Bob: "is-c5" };
      S.at(0.35).load({ Alice: "on call", Bob: "on call" }); S.at(1.2);
      add("The hospital has a rule that at least one doctor must be on call. Tonight, both of them are.");
      if (kind === "both") {
        const a = S.at(1.7).begin("Alice", C.Alice), b = S.at(2.8).begin("Bob", C.Bob); S.at(4);
        add("Alice and Bob open the app at the same time, and both transactions get the snapshot 7. Alice's transaction checks that Bob is on call, and vice versa.", { reads: [["Alice", "Bob"], ["Bob", "Alice"]], hold: 1.7 });
        S.at(4.3); S.put(a, "Alice", "off"); S.at(4.8); S.put(b, "Bob", "off"); S.at(6.3);
        add("Since the other doctor is on call, both transactions take their own doctor off. They write different keys, which isn't a conflict for first updater wins.", { hold: 1.5 });
        S.at(6.9).commit(a); S.at(8.3).commit(b); S.at(10.9);
        add("Both of them commit, and now **nobody** is on call. This is known as **write skew**.", { hold: 1.6 });
      } else {
        const [p, r] = kind === "Alice" ? ["Alice", "Bob"] : ["Bob", "Alice"];
        const a = S.at(1.7).begin(p, C[p]); S.at(3);
        add(`This time, ${p}'s transaction runs alone. Since ${r} is on call, ${p} can go off.`, { reads: [[p, r]] });
        S.at(3.2); S.put(a, p, "off"); S.at(5); S.at(5.1).commit(a); S.at(5.5);
        add("It commits at 8.");
        const b = S.at(6.3).begin(r, C[r]); S.at(7.7);
        add(`${r}'s transaction only begins afterwards. It has the snapshot 8, in which ${p} is already off.`, { reads: [[r, p]], hold: 1.4 });
        S.at(8.3).commit(b); S.at(10.9);
        add(`${r} must therefore stay on call, and the rule holds. Since the two transactions gave a different result when they ran at the same time, snapshot isolation isn't **serializable**.`, { hold: 1.6 });
      }
      return F;
    }
    function draw(f, instant) {
      const marks = new Map(), D = [], q = f.q;
      for (const chain of Object.values(q.chains)) chain.forEach((v, i) => { if (v.at != null) marks.set(v.id, { c: v.value === "off" ? "is-ghost" : i === 0 || chain[0].at == null ? "is-ok" : "", g: 0 }); });
      const { L, T, X, right } = lanes(q, G, marks);
      for (const [who, key] of f.reads || []) {
        const i = q.txns.findIndex((t) => t.name === who), t = q.txns[i], x = X(t.from) + 12;
        L.push({ k: `s${who}`, t: "line", x, y: G.rows[i] - 11, x2: x, y2: G.y[key] + 17, head: 9, c: `${t.c} is-bold` });
      }
      // How many doctors are on call after each commit.
      const on = (ts) => Object.values(q.chains).filter((chain) => { const v = chain.find((w) => w.at != null && w.ts <= ts); return v && v.value === "on call"; }).length;
      D.push({ k: "cn", t: "text", x: G.x0 - 14, y: 278, a: "end", s: "doctors on call", f: 13 });
      D.push({ k: "rn", t: "area", x: X(0), y: 278 - 15.5, w: X(G.until) - X(0), h: 31, r: 11, c: "is-soft", o: 0.5 });
      const steps = q.commits.filter((c, i) => !i || on(c.ts) !== on(q.commits[i - 1].ts));
      steps.forEach((c, i) => { const n = on(c.ts), x = X(c.at), to = i + 1 < steps.length ? X(steps[i + 1].at) - 4 : right; D.push({ k: `on${c.ts}`, t: "cell", x: (x + to) / 2, y: 278, w: to - x, h: 25, r: 8, s: n === 0 ? "nobody" : n, f: 14, c: n ? "is-ok" : "is-bad is-f", g: n ? 0 : 0.3 }); });
      board.draw([...L, ...T, ...D], instant);
      board.follow(right - 120, instant);
      const last = on(q.last);
      show([["the rule", last ? "holds" : "is broken", last ? "is-ok" : "is-bad"]]);
      ui.setCaption(f.say);
    }
    film = build();
    const player = new Player(fig, { frames: film, interval: 2500, apply: (f, i, instant) => draw(f, instant) });
    tools(ui).toggle("The transactions run", [["both", "at the same time"], ["Alice", "Alice first"], ["Bob", "Bob first"]], kind, (v) => { kind = v; film = build(); player.setFrames(film); player.go(0, true); player.play(); });
    player.playWhenVisible();
  });

})();
