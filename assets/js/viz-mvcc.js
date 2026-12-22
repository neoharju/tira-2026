/* Figures for Part IV, chapter 32: latch coupling in a B+ tree, the B-link tree,
   MVCC version chains and snapshots, the first updater, garbage collection, and
   write skew.
   The small examples run the algorithms of the chapter's C++ code. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V) return;
  const { register, Player, frame, h, s } = V;

  /* -------------------------------------------------------------- helpers */
  function toolbar(ui) {
    const tools = h("div", { class: "viz-tools" });
    ui.main.after(tools);
    return tools;
  }
  function button(tools, text, onClick, cls = "") {
    const b = h("button", { type: "button", class: `viz-btn is-text ${cls}`, text });
    b.addEventListener("click", onClick);
    tools.appendChild(b);
    return b;
  }
  function toggle(tools, label, options, value, onChange) {
    const group = h("span", { class: "ix-ctl is-wrap" });  // the name stays with its first button
    tools.appendChild(group);
    if (label) group.appendChild(h("span", { class: "viz-label", text: label }));
    const buttons = options.map(([key, text]) => {
      const b = h("button", { type: "button", class: "viz-btn is-text", text, "aria-pressed": String(key === value) });
      b.addEventListener("click", () => {
        buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        onChange(key);
      });
      group.appendChild(b);
      return b;
    });
    return buttons;
  }
  function slider(tools, label, { min, max, step, value, format }, onInput) {
    const out = h("span", { class: "viz-label st-val" });
    const input = h("input", { type: "range", class: "viz-range st-slider", min, max, step, value, "aria-label": label });
    const show = () => {
      const lo = +input.min, hi = +input.max;
      input.style.setProperty("--p", `${hi > lo ? ((input.value - lo) / (hi - lo)) * 100 : 0}%`);
      out.textContent = format(+input.value);
    };
    input.addEventListener("input", () => { show(); onInput(+input.value); });
    input.addEventListener("keydown", (e) => e.stopPropagation());  // the arrow keys move the slider, not the player
    tools.append(h("span", { class: "ix-ctl" }, h("span", { class: "viz-label", text: label }), input, out));
    show();
    input.setValue = (v) => { input.value = v; show(); };
    return input;
  }
  function rng(seed) {  // mulberry32: the same numbers on every visit
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const fx = (v) => (+v).toFixed(1);
  const seg = (g, x1, y1, x2, y2, cls) => s("line", { x1: fx(x1), y1: fx(y1), x2: fx(x2), y2: fx(y2), class: cls }, g);
  const label = (g, x, y, text, cls = "st-lbl", anchor = "middle") => {
    const t = s("text", { x: fx(x), y: fx(y), class: cls, "text-anchor": anchor }, g);
    t.textContent = text;
    return t;
  };
  const rect = (g, x, y, w, hh, cls, rx = 4) => s("rect", { x: fx(x), y: fx(y), width: fx(Math.max(0, w)), height: fx(Math.max(0, hh)), rx, class: cls }, g);
  const svgBox = (parent, W, H, cls = "") => {
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: `st-svg ${cls}`, role: "img", "aria-hidden": "true" });
    parent.appendChild(svg);
    return svg;
  };
  const arrow = (g, x1, y1, x2, y2, cls) => {  // a line with a small head at (x2, y2)
    seg(g, x1, y1, x2, y2, cls);
    const a = Math.atan2(y2 - y1, x2 - x1), k = 5;
    s("path", { d: `M${fx(x2)} ${fx(y2)}L${fx(x2 - k * Math.cos(a - 0.45))} ${fx(y2 - k * Math.sin(a - 0.45))}L${fx(x2 - k * Math.cos(a + 0.45))} ${fx(y2 - k * Math.sin(a + 0.45))}Z`, class: `${cls} en-head` }, g);
  };
  const panel = (title, note, ...children) => h("div", { class: "viz-panel" }, h("div", { class: "viz-panel-head" }, h("span", { text: title }), note ? h("span", { text: note }) : null), ...children);
  const cells = (values, cls = () => "", name = null) =>
    h("div", { class: "st-cells" }, name ? h("span", { class: "st-rowname", text: name }) : null,
      ...values.map((v, i) => h("span", { class: `st-cell ${cls(i, v) || ""}`, text: v == null ? "" : String(v) })));
  const stats = (pairs) => h("div", { class: "en-stats" }, ...pairs.map(([k, v, cls]) => h("span", {}, k, h("b", { class: cls || "", text: String(v) }))));
  const kv = (pairs) => h("div", { class: "st-kv" }, ...pairs.flatMap(([k, v]) => [h("span", { text: k }), h("b", { text: String(v) })]));
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const hex = (v, n = 8) => (v >>> 0).toString(16).toUpperCase().padStart(n, "0");

  /* ============================ chapter 32: concurrency control and MVCC */

  /* ------------------------------------------- latch coupling in a tree */
  // Nodes of at most 3 keys; the C++ rules: a leaf splits before the insert,
  // keeps (count + 1) / 2 keys, and its largest key goes up as the separator.
  function lcTree() {
    return {
      r: { keys: [20, 40], kids: ["A", "B", "C"] },
      A: { keys: [8, 14], kids: ["a0", "a1", "a2"] }, B: { keys: [26, 32], kids: ["b0", "b1", "b2"] }, C: { keys: [48], kids: ["c0", "c1"] },
      a0: { keys: [2, 5, 8] }, a1: { keys: [11, 14] }, a2: { keys: [17, 20] }, b0: { keys: [23, 26] }, b1: { keys: [29, 32] },
      b2: { keys: [35, 38, 40] }, c0: { keys: [44, 48] }, c1: { keys: [52, 60] },
    };
  }
  const LC_CAP = 3;
  register("latch-crabbing", (fig) => {
    let mode = "find", full = false;
    function make() {
      const tree = lcTree(), fr = [];
      const latches = new Map();
      let rootLatch = null, most = 0;
      const snap = (cur, cap, extra = {}) => {
        most = Math.max(most, latches.size);
        fr.push({ tree: JSON.parse(JSON.stringify(tree)), latches: new Map(latches), rootLatch, cur, cap, most, ...extra });
      };
      const childOf = (id, k) => tree[id].kids[tree[id].keys.filter((x) => x < k).length];
      const key = mode === "find" ? 29 : full ? 36 : 30;
      const isLeaf = (id) => !tree[id].kids;
      const safe = (id) => tree[id].keys.length < LC_CAP;
      function pessimistic(prefix) {
        rootLatch = "X";
        snap(null, `${prefix}Take root_latch exclusively: the root may split.`);
        let id = "r";
        latches.set(id, "X");
        const held = [id];
        const releaseAbove = () => {
          while (held.length > 1) latches.delete(held.shift());
          rootLatch = null;
        };
        if (safe(id)) { releaseAbove(); snap(id, `The root has room for one more key: it is safe. Release root_latch.`); }
        else snap(id, "The root is full: keep root_latch.");
        while (!isLeaf(id)) {
          const c = childOf(id, key);
          latches.set(c, "X");
          held.push(c);
          if (safe(c)) {
            const above = held.length - 1;
            releaseAbove();
            snap(c, `Latch ${isLeaf(c) ? "the leaf" : `node ${c}`} exclusively. It has room: it is **safe**, so nothing above it can change. Release the ${above === 1 ? "latch" : `${above} latches`} above it.`);
          } else snap(c, `Latch ${isLeaf(c) ? "the leaf" : `node ${c}`} exclusively. It is **full**: it may split, so keep the latches above it.`);
          id = c;
        }
        const leaf = tree[id];
        if (leaf.keys.length < LC_CAP) {
          leaf.keys = [...leaf.keys, key].sort((a, b) => a - b);
          snap(id, `Put ${key} into the leaf.`, { hit: id });
        } else {
          const parent = held[held.length - 2];
          const keep = Math.ceil(leaf.keys.length / 2), right = leaf.keys.slice(keep), sep = leaf.keys[keep - 1];
          leaf.keys = leaf.keys.slice(0, keep);
          const nid = `${id}′`;
          tree[nid] = { keys: right };
          const p = tree[parent];
          const at = p.kids.indexOf(id);
          p.kids.splice(at + 1, 0, nid);
          p.keys.splice(at, 0, sep);
          const half = key <= sep ? leaf : tree[nid];
          half.keys = [...half.keys, key].sort((a, b) => a - b);
          snap(id, `The leaf is full: it **splits**. A new leaf gets ${right.join(", ")}, the separator ${sep} goes into node ${parent}, which we still hold, and ${key} goes into its half.`, { hit: key <= sep ? id : nid, split: nid });
        }
        for (const x of held) latches.delete(x);
        rootLatch = null;
        snap(null, `Release the latches. At most ${plural(most, "latch", "latches")} were held at the same time.`);
      }
      if (mode === "find") {
        rootLatch = "S";
        snap(null, `Find ${key}. Take root_latch shared, so that the root cannot change while we latch it.`);
        latches.set("r", "S");
        snap("r", "Latch the root shared.");
        rootLatch = null;
        snap("r", "Now release root_latch.");
        let id = "r";
        while (!isLeaf(id)) {
          const c = childOf(id, key);
          latches.set(c, "S");
          snap(c, `Latch the child ${isLeaf(c) ? "(the leaf)" : c} shared, **before** releasing its parent.`, { both: [id, c] });
          latches.delete(id);
          snap(c, `Release ${id === "r" ? "the root" : `node ${id}`}. Other threads can pass it now.`);
          id = c;
        }
        snap(id, `${key} is in the leaf. Release its latch. Never more than 2 latches at the same time.`, { hit: id });
        latches.delete(id);
        snap(null, "Done: no latch is held.");
      } else if (mode === "pessimistic") {
        pessimistic(`Insert ${key}. `);
      } else {
        rootLatch = "S";
        snap(null, `Optimistic insert of ${key}. Take root_latch shared.`);
        latches.set("r", "S");
        rootLatch = null;
        snap("r", "Latch the root shared, and release root_latch: an insert that does not split changes only the leaf.");
        let id = "r";
        while (!isLeaf(id)) {
          const c = childOf(id, key);
          latches.set(c, isLeaf(c) ? "X" : "S");
          latches.delete(id);
          snap(c, isLeaf(c) ? "The child is the leaf: latch it **exclusively**, and release its parent." : `Latch node ${c} shared, and release its parent.`);
          id = c;
        }
        if (tree[id].keys.length < LC_CAP) {
          tree[id].keys = [...tree[id].keys, key].sort((a, b) => a - b);
          snap(id, `The leaf has room: put ${key} into it.`, { hit: id });
          latches.delete(id);
          snap(null, "Done. Only shared latches above the leaf: other inserts and finds could pass the root at the same time.");
        } else {
          latches.delete(id);
          snap(null, "The leaf is full and would split, but we hold only its latch. Release it and **start again** with exclusive latches.");
          pessimistic("Again, pessimistically. ");
        }
      }
      return fr;
    }
    const ui = frame(fig, { title: "Latch coupling in a B+ tree" });
    ui.stage.classList.add("is-plain");
    const W = 640, H = 236;
    const svg = svgBox(ui.stage, W, H, "en-crab");
    const tools = toolbar(ui);
    toggle(tools, "Operation", [["find", "find"], ["pessimistic", "insert, safe nodes"], ["optimistic", "optimistic insert"]], mode, (v) => { mode = v; player.setFrames(make()); });
    toggle(tools, "Leaf", [[false, "has room"], [true, "is full"]], full, (v) => { full = v; player.setFrames(make()); });
    function layout(tree) {
      const leaves = [];
      for (const m of tree.r.kids) for (const l of tree[m].kids) leaves.push(l);
      const pos = {};
      const lw = (W - 20) / leaves.length;
      leaves.forEach((l, i) => { pos[l] = { x: 10 + lw * (i + 0.5), y: 196, w: Math.min(lw - 6, 66) }; });
      for (const m of tree.r.kids) {
        const xs = tree[m].kids.map((l) => pos[l].x);
        pos[m] = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: 112, w: 66 };
      }
      pos.r = { x: W / 2, y: 40, w: 66 };
      return pos;
    }
    const player = new Player(fig, {
      frames: make(), interval: 1500,
      apply: (f) => {
        svg.textContent = "";
        const pos = layout(f.tree);
        for (const id of Object.keys(f.tree)) {
          if (!f.tree[id].kids) continue;
          for (const c of f.tree[id].kids) seg(svg, pos[id].x, pos[id].y + 13, pos[c].x, pos[c].y - 13, "st-edge");
        }
        for (const [id, n] of Object.entries(f.tree)) {
          const p = pos[id];
          const latch = f.latches.get(id);
          rect(svg, p.x - p.w / 2, p.y - 13, p.w, 26, `en-tnode${f.cur === id ? " is-cur" : ""}${f.hit === id ? " is-hit" : ""}${f.split === id ? " is-new" : ""}${latch ? ` has-${latch}` : ""}`, 5);
          label(svg, p.x, p.y, n.keys.join(" "), "en-tnodelbl");
          if (latch) {
            s("circle", { cx: fx(p.x + p.w / 2 - 2), cy: fx(p.y - 13), r: 8, class: `en-latch is-${latch}` }, svg);
            label(svg, p.x + p.w / 2 - 2, p.y - 13, latch, "en-latchlbl");
          }
        }
        rect(svg, W / 2 - 150, 6, 74, 18, `en-rootlatch${f.rootLatch ? ` has-${f.rootLatch}` : ""}`, 4);
        label(svg, W / 2 - 113, 15, `root_latch${f.rootLatch ? ` ${f.rootLatch}` : ""}`, "en-sub");
        label(svg, W - 8, 15, `latches held now: ${f.latches.size}, at most: ${f.most}`, "en-sub", "end");
        ui.setCaption(f.cap);
      },
    });
  });

  /* -------------------------------------------------- the B-link tree */
  register("blink-tree", (fig) => {
    const S0 = { p: [20], leaves: [{ id: "L1", keys: [5, 12, 16, 18], high: 20 }, { id: "L2", keys: [25, 30], high: "∞" }] };
    const S1 = { p: [20], leaves: [{ id: "L1", keys: [5, 12], high: 14 }, { id: "L1′", keys: [16, 18], high: 20, fresh: true }, { id: "L2", keys: [25, 30], high: "∞" }] };
    const S2 = { p: [14, 20], leaves: S1.leaves.map((l) => ({ ...l, fresh: false })) };
    const frames = [
      { st: S0, cap: "A parent and two leaves of a B-link tree. Every leaf has a **high key**, the largest key that it may hold, and a link to its right sibling. A reader looks for **18**." },
      { st: S0, reader: "P", cap: "The reader reads the parent: 18 ≤ 20, so it goes to the first leaf. It releases the parent and holds no latch on the way: it holds one latch at a time." },
      { st: S1, reader: "gap", writer: "L1", cap: "Before the reader arrives, a writer splits the first leaf: 16 and 18 move to a new right sibling, which gets the old high key 20 and the old right link. The old leaf gets the high key 14 and links to the new leaf. The parent does not know about the new leaf yet." },
      { st: S1, reader: "L1", cap: "The reader arrives at its leaf. 18 is not there, but 18 > 14, the high key: the leaf has split since the parent was read." },
      { st: S1, reader: "L1′", move: true, cap: "So the reader **moves right** along the link, and finds 18 in the new leaf. It needed no latch coupling to get there." },
      { st: S2, writer: "P", cap: "Later the writer adds the separator 14 and the new leaf to the parent. New searches go to the right leaf directly." },
    ];
    const ui = frame(fig, { title: "Moving right in a B-link tree" });
    ui.stage.classList.add("is-plain");
    const W = 640, H = 170;
    const svg = svgBox(ui.stage, W, H, "en-blink");
    new Player(fig, {
      frames, interval: 2600,
      apply: (f) => {
        svg.textContent = "";
        const n = f.st.leaves.length, lw = 150, gap = (W - n * lw) / (n + 1);
        const lx = (i) => gap + i * (lw + gap);
        const px = W / 2 - 60;
        rect(svg, px, 14, 120, 28, `en-tnode${f.reader === "P" ? " is-cur" : ""}${f.writer === "P" ? " has-X" : ""}`, 5);
        label(svg, px + 60, 28, `parent: ${f.st.p.join(" ")}`, "en-tnodelbl");
        const kids = f.st.p.length + 1;
        for (let i = 0; i < kids; i++) {
          const leaf = f.st.p.length === 1 ? (i === 0 ? 0 : n - 1) : i;
          seg(svg, px + 20 + (i * 80) / Math.max(1, kids - 1), 42, lx(leaf) + lw / 2, 88, "st-edge");
        }
        f.st.leaves.forEach((l, i) => {
          const x = lx(i);
          const cur = f.reader === l.id;
          rect(svg, x, 88, lw, 34, `en-tnode${cur ? (f.move ? " is-hit" : " is-cur") : ""}${l.fresh ? " is-new" : ""}${f.writer === l.id ? " has-X" : ""}`, 5);
          label(svg, x + lw / 2 - 18, 105, l.keys.join(" "), "en-tnodelbl");
          rect(svg, x + lw - 40, 92, 34, 26, "en-high", 4);
          label(svg, x + lw - 23, 105, String(l.high), "en-highlbl");
          if (i + 1 < n) arrow(svg, x + lw + 2, 105, lx(i + 1) - 4, 105, `en-link${f.move && i === 0 ? " is-on" : ""}`);
          label(svg, x + lw / 2, 134, l.id, "en-sub");
        });
        label(svg, lx(0), 154, "high key in the box on the right of each leaf", "en-sub", "start");
        if (f.reader === "gap") label(svg, lx(0) + lw / 2, 76, "reader on its way", "en-keylbl");
        ui.setCaption(f.cap);
      },
    });
  });

  /* ---------------------------------------------- version chains */
  // The script: [what, ...]. A version is {v, c, w}: value, commit (0: pending), writer.
  register("mvcc-chains", (fig) => {
    const steps = [];
    const chains = { A: [{ v: 100, c: 1 }], B: [{ v: 50, c: 1 }], C: [{ v: 70, c: 2 }] };
    const txns = [];
    let last = 2;
    const snap = (cap, extra = {}) => steps.push({ chains: JSON.parse(JSON.stringify(chains)), txns: JSON.parse(JSON.stringify(txns)), last, cap, ...extra });
    const txn = (name) => txns.find((t) => t.name === name);
    const begin = (name) => txns.push({ name, snap: last, commit: null });
    const see = (t, k) => {
      for (const v of chains[k]) if (v.c === 0 ? v.w === t.name : v.c <= t.snap) return v;
      return null;
    };
    snap("Three keys with their version chains, newest first. Accounts A and B hold 150 together. The newest commit timestamp is 2.");
    begin("T1");
    snap("T1 begins: its snapshot is 2, the newest commit.", { focus: "T1" });
    chains.A.unshift({ v: 80, c: 0, w: "T1" });
    chains.B.unshift({ v: 70, c: 0, w: "T1" });
    snap("T1 moves 20 from A to B: two **pending** versions at the heads of the chains. Nobody else sees them, and they lock A and B against other writers.", { focus: "T1" });
    begin("T2");
    snap(`T2 begins with snapshot 2, and reads A: the pending 80 is not for it, so it sees **${see(txn("T2"), "A").v}**.`, { focus: "T2", read: ["A"] });
    last = 3;
    chains.A[0].c = 3;
    chains.B[0].c = 3;
    txn("T1").commit = 3;
    snap("T1 commits: timestamp 3 goes to both of its versions, and only then the newest commit becomes 3.", { focus: "T1" });
    begin("T3");
    snap(`T3 begins with snapshot 3, and reads A: **${see(txn("T3"), "A").v}**.`, { focus: "T3", read: ["A"] });
    snap(`T2 reads B: its snapshot is still 2, so it sees **${see(txn("T2"), "B").v}**. T2 sees 100 + 50 and T3 sees 80 + 70: both see 150, one consistent moment each.`, { focus: "T2", read: ["B"] });
    chains.C.unshift({ v: null, c: 0, w: "T3" });
    snap("T3 deletes C: a pending delete.", { focus: "T3" });
    last = 4;
    chains.C[0].c = 4;
    txn("T3").commit = 4;
    snap("T3 commits at 4. A reader with snapshot 4 or later finds no value for C; readers with an older snapshot still see 70.", { focus: "T3" });
    let chosen = null;
    const ui = frame(fig, { title: "Version chains and snapshots" });
    ui.stage.classList.add("is-plain");
    const box = h("div", { class: "en-chains" });
    ui.stage.appendChild(box);
    const svg = svgBox(ui.stage, 640, 96, "en-txns");
    const tools = toolbar(ui);
    const sl = slider(tools, "Snapshot", { min: 0, max: 4, step: 1, value: 4, format: (v) => (chosen == null ? "–" : String(v)) }, (v) => { chosen = v; player.go(player.i, true); });
    const player = new Player(fig, {
      frames: steps, interval: 2600,
      apply: (f) => {
        box.textContent = "";
        const reader = f.txns.find((t) => t.name === f.focus);
        for (const k of ["A", "B", "C"]) {
          const vis = (t) => { for (const v of f.chains[k]) if (v.c === 0 ? t && v.w === t.name : t && v.c <= t.snap) return v; return null; };
          const seen = chosen != null ? vis({ name: "", snap: chosen }) : f.read && f.read.includes(k) ? vis(reader) : null;
          box.append(cells(f.chains[k].map((v) => (v.c === 0 ? `${v.v == null ? "del" : v.v} pending ${v.w}` : `${v.v == null ? "del" : v.v} @${v.c}`)), (i) => {
            const v = f.chains[k][i];
            return `${v === seen ? "is-hit" : v.c === 0 ? "is-pending" : ""}`;
          }, `key ${k}`));
        }
        svg.textContent = "";
        const X = (t) => 70 + t * 120;
        for (let t = 0; t <= 4; t++) { seg(svg, X(t), 10, X(t), 74, "en-grid"); label(svg, X(t), 86, String(t), "st-tick"); }
        label(svg, 8, 86, "time", "st-tick", "start");
        f.txns.forEach((t, i) => {
          const y = 12 + i * 20, end = t.commit ?? f.last + 0.6;
          rect(svg, X(t.snap), y, X(end) - X(t.snap), 15, `en-tbar${t.name === f.focus ? " is-cur" : ""}${t.commit ? " is-done" : ""}`, 3);
          label(svg, X(t.snap) - 6, y + 7.5, t.name, "st-tick", "end");
        });
        if (chosen != null) seg(svg, X(chosen), 6, X(chosen), 78, "en-keyline");
        ui.setCaption(chosen != null ? `${f.cap} The slider shows what a reader with snapshot **${chosen}** sees (green).` : f.cap);
        sl.setValue(chosen ?? 4);
      },
    });
  });

  /* ------------------------------------------------ first updater wins */
  register("first-updater", (fig) => {
    let scene = 1;
    function make() {
      const fr = [];
      if (scene === 1) {
        fr.push({ chain: ["900 @4"], a: "begin, snapshot 4", b: "begin, snapshot 4", cap: "Account 1 holds 900, committed at 4. A and B both begin with snapshot 4." });
        fr.push({ chain: ["800 pending A", "900 @4"], a: "write 800", b: "", hot: 0, cap: "A writes 800: a pending version at the head of the chain. It locks the key." });
        fr.push({ chain: ["800 pending A", "900 @4"], a: "", b: "write 1000: **fails**", bad: "b", cap: "B tries to write 1000. The head of the chain is pending, written by another transaction: the write fails, and B must abort. Without this rule, one of the two changes would be lost." });
        fr.push({ chain: ["800 @5", "900 @4"], a: "commit at 5", b: "abort", cap: "A commits at 5. B aborts, and the client can start it again with a new snapshot." });
      } else {
        fr.push({ chain: ["900 @4"], a: "begin, snapshot 4", b: "begin, snapshot 4", cap: "The same start: both transactions have snapshot 4." });
        fr.push({ chain: ["800 pending A", "900 @4"], a: "write 800", b: "", cap: "A writes 800." });
        fr.push({ chain: ["800 @5", "900 @4"], a: "commit at 5", b: "", cap: "A commits at 5, before B writes anything." });
        fr.push({ chain: ["800 @5", "900 @4"], a: "", b: "write 1000: **fails**", bad: "b", cap: "Now B writes. Nothing is pending, but the newest version committed at 5, after B's snapshot 4. B read 900 and would overwrite 800 without knowing it: the write fails, and B aborts. First updater wins." });
      }
      return fr;
    }
    const ui = frame(fig, { title: "First updater wins" });
    ui.stage.classList.add("is-plain");
    const box = h("div", { class: "en-chains" });
    ui.stage.appendChild(box);
    const tools = toolbar(ui);
    toggle(tools, "Case", [[1, "a pending version"], [2, "a newer commit"]], scene, (v) => { scene = v; player.setFrames(make()); });
    const player = new Player(fig, {
      frames: make(), interval: 2400,
      apply: (f) => {
        box.textContent = "";
        box.append(cells(f.chain, (i) => (f.chain[i].includes("pending") ? "is-pending" : i === 0 ? "is-hit" : ""), "account 1"));
        box.append(cells([f.a ? f.a.replace(/\*\*/g, "") : "–"], () => (f.a ? "is-cur" : "is-dim"), "A"));
        box.append(cells([f.b ? f.b.replace(/\*\*/g, "") : "–"], () => (f.bad === "b" ? "is-bad" : f.b ? "is-cur" : "is-dim"), "B"));
        ui.setCaption(f.cap);
      },
    });
  });

  /* ------------------------------------------------ garbage collection */
  register("mvcc-gc", (fig) => {
    const CH = { k1: [9, 7, 5, 2], k2: [8, 3, 1], k3: [6, 4], k4: [10, 2, 1] };  // commit timestamps, newest first
    const DEL = { k3: 6 };  // k3 was deleted at 6
    function make() {
      const fr = [];
      let chains = JSON.parse(JSON.stringify(CH));
      let active = [3, 6, 8];
      const freed = [];
      const snap = (cap, extra = {}) => fr.push({ chains: JSON.parse(JSON.stringify(chains)), active: [...active], wm: Math.min(...active), freed: [...freed], cap, ...extra });
      snap("Four version chains (commit timestamps, newest first) and three active transactions with the snapshots 3, 6 and 8. The **watermark** is the oldest snapshot: 3.");
      const round = (label2) => {
        const wm = Math.min(...active);
        for (const k of Object.keys(chains)) {
          const c = chains[k];
          const i = c.findIndex((t) => t <= wm);
          if (i < 0 || i === c.length - 1) { snap(`${k}: ${i < 0 ? "every version is newer than the watermark" : `the oldest version, ${c[i]}, is the newest at or below ${wm}`}: nothing to free.`, { key: k }); continue; }
          const gone = c.slice(i + 1);
          freed.push(...gone.map((t) => `${k}@${t}`));
          chains[k] = c.slice(0, i + 1);
          snap(`${k}: ${c[i]} is the newest version at or below the watermark ${wm}: every reader sees it or something newer. Free ${gone.join(" and ")}.`, { key: k });
        }
        const k3 = chains.k3;
        if (k3 && k3.length === 1 && DEL.k3 === k3[0] && k3[0] <= Math.min(...active)) {
          delete chains.k3;
          freed.push("k3@6");
          snap(`${label2}k3 is left with only its delete at 6, at or below the watermark: no reader sees a value of k3. The key goes.`, { key: "k3" });
        }
      };
      round("");
      active = [6, 8];
      snap("The transaction with snapshot 3 commits. The watermark moves to **6**.");
      round("");
      snap(`Freed: ${freed.length} versions. A long transaction keeps the watermark back; this is why one forgotten transaction makes a PostgreSQL table grow.`);
      return fr;
    }
    const ui = frame(fig, { title: "Garbage collection under the watermark" });
    ui.stage.classList.add("is-plain");
    const box = h("div", { class: "en-chains" });
    ui.stage.appendChild(box);
    const svg = svgBox(ui.stage, 640, 54, "en-txns");
    new Player(fig, {
      frames: make(), interval: 2100,
      apply: (f) => {
        box.textContent = "";
        for (const k of Object.keys(CH)) {
          const c = f.chains[k];
          const all = CH[k];
          box.append(cells(all.map((t) => (DEL[k] === t ? `del @${t}` : `@${t}`)), (i) => {
            const t = all[i];
            if (!c || !c.includes(t)) return "is-gone";
            return t <= f.wm && c.indexOf(t) === c.findIndex((x) => x <= f.wm) ? "is-hit" : f.key === k ? "is-cur" : "";
          }, k));
        }
        svg.textContent = "";
        const X = (t) => 40 + t * 56;
        seg(svg, X(0), 22, X(10.5), 22, "en-axisline");
        for (let t = 0; t <= 10; t++) label(svg, X(t), 38, String(t), "st-tick");
        f.active.forEach((t) => { s("circle", { cx: fx(X(t)), cy: 22, r: 6, class: "en-snapdot" }, svg); });
        seg(svg, X(f.wm), 6, X(f.wm), 30, "en-wm");
        label(svg, X(f.wm), 50, `watermark ${f.wm}`, "en-validlbl");
        ui.setCaption(f.cap);
      },
    });
  });

  /* ------------------------------------------------------- write skew */
  register("write-skew", (fig) => {
    const frames = [
      { alice: [1], bob: [1], ta: "", tb: "", cap: "Rule: at least one doctor is on call. Both are on call now (1), committed at 7." },
      { alice: [1], bob: [1], ta: "begin, snapshot 7", tb: "begin, snapshot 7", cap: "Alice and Bob each start a transaction at the same time: both have snapshot 7." },
      { alice: [1], bob: [1], ta: "read bob_on_call: 1", tb: "read alice_on_call: 1", cap: "Each reads the other doctor's key in its snapshot: the other one is on call, so it seems safe to leave." },
      { alice: ["0 pending A", 1], bob: ["0 pending B", 1], ta: "write alice_on_call = 0", tb: "write bob_on_call = 0", cap: "Each writes its own key. They write **different** keys, so first updater wins sees no conflict." },
      { alice: ["0 @8", 1], bob: ["0 @9", 1], ta: "commit at 8", tb: "commit at 9", bad: true, cap: "Both commit. Now **nobody** is on call: the rule is broken. In any serial order, the second transaction would have seen that the first doctor left, and it would have stayed. This is **write skew**: snapshot isolation allows it, serializable isolation does not." },
    ];
    const ui = frame(fig, { title: "Write skew" });
    ui.stage.classList.add("is-plain");
    const box = h("div", { class: "en-chains" });
    ui.stage.appendChild(box);
    new Player(fig, {
      frames, interval: 2600,
      apply: (f) => {
        box.textContent = "";
        const show = (v) => (typeof v === "number" ? `${v} @7` : v);
        box.append(cells(f.alice.map(show), (i) => (String(f.alice[i]).includes("pending") ? "is-pending" : i === 0 ? (f.bad ? "is-bad" : "is-hit") : ""), "alice_on_call"));
        box.append(cells(f.bob.map(show), (i) => (String(f.bob[i]).includes("pending") ? "is-pending" : i === 0 ? (f.bad ? "is-bad" : "is-hit") : ""), "bob_on_call"));
        box.append(cells([f.ta || "–"], () => (f.ta ? "is-cur" : "is-dim"), "Alice"));
        box.append(cells([f.tb || "–"], () => (f.tb ? "is-cur" : "is-dim"), "Bob"));
        ui.setCaption(f.cap);
      },
    });
  });
})();
