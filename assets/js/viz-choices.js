/* Figures for chapter 9: trees of choices, subsets as the bits of a number, parentheses, coins, events and a sudoku.
   Each of them runs the algorithm of the chapter, and all of them are only on English pages. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame } = V;
  const { Board, tools, facts, film, swap, replay, range, Lines, Points, ramp, plural, comma, Program, pointer, crown, num, bracket } = V.kit;

  const narrow = (fig) => fig.clientWidth < 560;

  /* --------------------------------------------- three trees of choices */
  register("all-solutions", (fig) => {
    const small = narrow(fig), W = small ? 420 : 820, H = small ? 384 : 368, CX = small ? 210 : 392, TOP = 30;
    const KIND = [0, 1, 2, 3, 5, 6, 7], THINGS = [40, 25, 70, 30, 55, 60, 15, 80, 45, 35], WORD = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
    const KINDS = {
      sequences: { list: "sequence", one: "choice", size: 2, max: 6, cards: small ? 2 : 3, all: (n) => 3 ** n, times: (n) => range(n, () => 3), far: "3,486,784,401" },
      subsets: { list: "subset", one: "thing", size: 3, max: 10, cards: small ? 3 : 4, all: (n) => 2 ** n, times: (n) => range(n, () => 2), far: "1,048,576" },
      orders: { list: "items", one: "number", size: 3, max: 7, cards: 3, all: (n) => range(n).reduce((a, i) => a * (i + 1), 1), times: (n) => range(n, (i) => n - i), far: "2,432,902,008,176,640,000" },
    };
    const ui = frame(fig, {
      title: "The tree of all solutions",
      tabs: [["sequences", "Sequences"], ["subsets", "Subsets"], ["orders", "Orders"]], tab: "sequences",
      onTab(key) { kind = key; for (const k in sliders) sliders[k].el.hidden = k !== key; build(); replay(player, steps()); },
    });
    const board = new Board(ui, W, H), show = facts(ui.stage);
    const tone = (q) => (kind === "subsets" ? (q.pick ? ramp((THINGS[thing(q)] - 10) / 75) : "color-mix(in srgb, var(--vz-c7) 45%, var(--fig))") : `var(--vz-c${KIND[q.pick]})`);
    const fan = new Lines(board, [["var(--vz-c7)", 1]], { fade: 1.4, light: 0.8 }), rim = new Points(board, [0, 0, W, H], { palette: ["var(--vz-c7)"], size: 1 });
    let kind = "sequences", T = null, player = null, own = 0, mode = "";

    /* The tree of all choices. The nodes are in the order in which the program comes to them. Each node has its parent, its
       level, the choice that leads to it, and the numbers of its first and its last leaf. */
    function build() {
      const K = KINDS[kind], n = K.size, N = [{ up: -1, level: 0 }], big = n > K.cards, leaf = [];
      let wide = 0;
      (function go(v, used) {
        const node = N[v], level = node.level + 1, kids = [];
        node.a = leaf.length;
        if (node.level === n) { node.b = leaf.length; leaf.push(v); node.u = wide + 0.5; wide += 1; return; }
        for (let pick = 0; pick < (kind === "sequences" ? 3 : kind === "subsets" ? 2 : n); pick++) {
          if (kind === "orders" && used.includes(pick)) { if (!big) { (node.pale = node.pale || []).push([pick, wide + 0.18]); wide += 0.36; } continue; }
          kids.push(N.push({ up: v, level, pick }) - 1);
          go(N.length - 1, [...used, pick]);
        }
        node.b = leaf.length - 1;
        node.u = (N[kids[0]].u + N[kids[kids.length - 1]].u) / 2;
      })(0, []);
      T = { K, n, N, big, leaf, wide, count: leaf.length };
      own = 0;
      mode = "";
      if (big) spread(); else { place(); fan.set({ ends: [] }); rim.clear(); }
    }
    const way = (v) => { const out = []; for (; v > 0; v = T.N[v].up) out.unshift(v); return out; };      // from the root to a node
    // The first level of the subsets belongs to the last thing. So the leaves have the same order as the numbers 000 to 111.
    const thing = (q) => T.n - q.level, taken = (q) => kind !== "subsets" || q.pick === 1;
    const text = (q) => String(kind === "subsets" ? THINGS[thing(q)] : q.pick + 1), look = (q, f) => (kind === "subsets" ? { v: (THINGS[thing(q)] - 10) / 75, c: "" } : { c: `is-c${KIND[q.pick]}${f ? " is-f" : ""}` });

    // A small tree: the leaves are in one row, and each of them has a card with its solution.
    function place() {
      const { n, N, wide } = T, x0 = small ? 8 : 78, x1 = small ? 412 : 664, pitch = (x1 - x0) / wide, across = pitch * (kind === "orders" ? 1.6 : 1) >= n * (small ? 18 : 25) + (small ? 6 : 12);
      const tw = across ? (small ? 16 : kind === "orders" ? 27 : 23) : Math.min(30, pitch - 3), th = across ? 27 : 20, tall = across ? th + 8 : n * (th + 2) + 6, r = Math.min(n < 3 ? 18 : 15, pitch / 2 - 1.5), low = H - (small ? 34 : 10) - tall, last = low - r - 11, first = n > 1 ? 104 : 150;
      for (const q of N) { q.x = q.level ? x0 + q.u * pitch : CX; q.y = q.level ? (n > 1 ? first + ((last - first) * (q.level - 1)) / (n - 1) : first) : TOP + 17; }
      const step = n > 1 ? (last - first) / (n - 1) : 80;
      Object.assign(T, { r, step, pitch, x0, low: n > 1 ? low : first + r + 11, card: across ? { w: n * (tw + 2) + 6, h: tall, at: (i) => [(i - (n - 1) / 2) * (tw + 2), 0], tw, th } : { w: tw + 6, h: tall, at: (i) => [0, (i - (n - 1) / 2) * (th + 2)], tw, th } });
    }
    // A large tree: the levels are arcs around the root, and the last one is the rim of a fan.
    function spread() {
      const { n, N, count } = T, cx = W / 2, cy = 52, rx = small ? 200 : 392, ry = H - cy - 16, A = 1.48;
      const at = (q) => { const o = -A + (2 * A * ((q.a + q.b) / 2 + 0.5)) / count, u = (q.level / n) ** 0.9; return [cx + rx * u * Math.sin(o), cy + ry * u * Math.cos(o)]; };
      for (const q of N) [q.x, q.y] = at(q);
      const round = 1.48 * (rx + ry), kinds = [], index = new Map(), per = range(n + 1, (l) => N.filter((q) => q.level === l).length);
      const kindOf = (q) => { const w = [2.8, 1.7, 0.9][Math.min(2, Math.max(0, Math.floor(1.5 * Math.log10((per[q.level] * 90) / (round * (q.level / n))))))], k = `${tone(q)}|${w}`; if (!index.has(k)) { index.set(k, kinds.length); kinds.push([tone(q), w]); } return index.get(k); };
      const E = N.slice(1).flatMap((q) => [N[q.up].x, N[q.up].y, q.x, q.y]), kindsOf = N.slice(1).map(kindOf), S = SWEEP, moment = (i) => (S * (i + 1)) / N.length;
      const colours = [...new Set(T.leaf.map((v) => tone(N[v])))], big = Math.min(4.4, Math.max(1.5, (0.75 * round) / count));
      T.lines = { sweep: { ends: E, kind: kindsOf, from: N.slice(1).map((q, i) => Math.max(0, moment(i) - 0.7)), to: N.slice(1).map((q, i) => moment(i)) }, grow: { ends: E, kind: kindsOf, from: N.slice(1).map((q) => q.level - 1), to: N.slice(1).map((q) => q.level) } };
      const P = { x: T.leaf.map((v) => N[v].x / W), y: T.leaf.map((v) => N[v].y / H), c: T.leaf.map((v) => colours.indexOf(tone(N[v]))) };
      T.points = { sweep: { ...P, at: T.leaf.map((v) => moment(v - 1)) }, grow: { ...P, at: T.leaf.map(() => n) } };
      fan.kinds = kinds; rim.palette = colours; rim.size = big; rim.n = 0;
      T.n0 = big;
    }
    const SWEEP = 20;
    function steps() {
      if (T.big) return [...range(SWEEP, (i) => ({ p: "fan", u: i, hold: 0.55 })), { p: "fan", u: SWEEP, end: true }];
      const F = [{ p: "all", v: 0, done: 0, hold: 1.8 }];
      let done = 0;
      T.N.forEach((q, v) => { if (!v) return; const leaf = q.level === T.n; done += leaf ? 1 : 0; F.push({ p: leaf ? "leaf" : "down", v, done, hold: v < 3 ? 1.8 : v < 5 ? 1.1 : T.N.length > 20 ? 0.45 : 0.62 }); });
      F.push({ p: "end", v: T.N.length, done });
      return F;
    }

    function draw(f, instant) {
      const { K, n, N, big, leaf } = T, L = [], end = f.p === "end" || f.end, at = own || (end || f.p === "all" || big ? 0 : f.v), path = way(at), here = new Set(path);
      if (big) {
        const now = end ? mode || "grow" : "sweep";
        if (now !== mode) { mode = now; board.clock(0); fan.set(T.lines[now]); rim.set(T.points[now], { instant: true }); }
        board.clock(now === "grow" ? n + 3 : f.end ? SWEEP + 3 : f.u, instant ? 0 : now === "grow" ? 1.4 : f.end ? 1.6 : 0.55);
      }
      // The list of the program is at the root of the tree. For the subsets, each thing has its own place in it.
      const sw = big ? (small ? 26 : 32) : 34, sx = (i) => (big ? W / 2 : CX) + (i - (n - 1) / 2) * (sw + 4), y0 = big ? 24 : TOP;
      L.push({ k: "list", t: "text", x: sx(0) - sw / 2 - 12, y: y0, a: "end", s: K.list, f: small ? 13 : 15, c: "is-code" });
      for (let i = 0; i < n; i++) L.push({ k: `s${i}`, t: "area", x: sx(i) - sw / 2, y: y0 - 15, w: sw, h: 30, r: 7 });
      if (!big) {
        const { r, card, low, step } = T, foot = (q) => q.y + (!q.level ? 0 : taken(q) ? r : 6);
        for (const [v, q] of N.entries()) {
          if (v) L.push({ k: `e${v}`, t: "line", x: N[q.up].x, y: foot(N[q.up]), x2: q.x, y2: q.y - (taken(q) ? r : 6), o: v <= f.v || end ? 1 : 0.6, start: [N[q.up].x, N[q.up].y] });
          for (const [pick, u] of q.pale || []) {      // a number that has been used
            const x = T.x0 + u * T.pitch, y = q.y + Math.min(46, 0.62 * step), d = Math.hypot(x - q.x, y - q.y);
            L.push({ k: `x${v}-${pick}`, t: "line", x: q.x + ((x - q.x) / d) * r, y: q.y + ((y - q.y) / d) * r, x2: x - ((x - q.x) / d) * 9, y2: y - ((y - q.y) / d) * 9, c: "is-dash", o: 0.7 }, { k: `y${v}-${pick}`, t: "text", x, y, s: String(pick + 1), f: 12.5, o: 0.85 });
          }
        }
        path.forEach((v) => { const q = N[v], x = N[q.up].x, y = foot(N[q.up]); L.push({ k: `w${v}`, t: "line", x, y, x2: q.x, y2: q.y - (taken(q) ? r : 6), c: "is-cur is-bold", g: 0.2, start: [x, y], time: 0.3, ease: "io" }); });
        N.forEach((q, v) => {
          if (!v) return;
          const on = here.has(v), seen = v <= f.v || end, now = v === at, more = { t: "dot", x: q.x, y: q.y, g: now ? 0.3 : 0, z: on ? 0.8 : 0.35, say: `${kind === "subsets" ? `${text(q)}: ${taken(q) ? "taken" : "left out"}` : `option ${text(q)}`}`, delay: on && now ? 0.2 : 0 };
          if (!taken(q)) L.push({ k: `n${v}`, ...more, r: 6, c: `is-pick ${on ? "is-cur is-f" : seen ? "is-cur" : ""}` });
          else { const c = look(q, on); L.push({ k: `n${v}`, ...more, r, s: text(q), f: r < 12 ? 12 : 14.5, ...(on || seen ? c : { c: "" }), c: `is-pick ${on || seen ? c.c : ""}` }); }
        });
        leaf.forEach((v, i) => {
          const q = N[v], ready = end || i < f.done, y = low + card.h / 2;
          L.push({ k: `b${v}`, t: "area", x: q.x - card.w / 2, y: low, w: card.w, h: card.h, r: 7, c: `is-pick${own === v ? " is-cur" : ""}`, say: `solution ${i + 1}` });
          if (ready) way(v).forEach((p) => { const z = N[p], j = z.level - 1, [dx, dy] = card.at(j); if (taken(z)) L.push({ k: `t${v}-${j}`, t: "cell", x: q.x + dx, y: y + dy, w: card.tw, h: card.th, r: 5, s: text(z), f: card.th < 24 ? 12.5 : 14.5, ...look(z), start: [sx(j), y0], time: 0.45, ease: "io", delay: instant || v !== f.v ? 0 : 0.3, g: 0, z: 0.3 }); });
        });
        // The numbers of the nodes: with each level, they are multiplied by the number of options.
        const times = K.times(n), product = (l) => { const a = times.slice(0, l), p = a.reduce((x, y) => x * y, 1); return l > 3 ? `2⁴ = ${p}` : l > 1 ? `${a.join(" · ")} = ${p}` : String(p); };
        if (small) L.push({ k: "product", t: "text", x: CX, y: H - 14, s: product(n), f: 15, c: "is-num" });
        else for (let l = 1; l <= n; l++) {
          const y = N[leaf[0]].y - (n - l) * step;
          if (kind === "subsets") L.push({ k: `l${l}`, t: "text", x: 12, y, a: "start", s: `take ${THINGS[n - l]}?`, f: 13.5 }); else L.push({ k: `l${l}`, t: "text", x: 12, y, a: "start", s: `choice ${l}`, f: 13.5 });
          L.push({ k: `m${l}`, t: "text", x: W - 12, y, a: "end", s: product(l), f: 15, c: "is-num" });
        }
      } else if (at) {
        path.forEach((v) => { const q = N[v], p = N[q.up]; L.push({ k: `w${q.level}`, t: "line", x: p.x, y: p.y, x2: q.x, y2: q.y, c: "is-strong is-wide", g: 0.1 }); });
        path.forEach((v) => { const q = N[v], tip = q.level === n, r = small ? 10 : 12; L.push({ k: `n${q.level}`, t: "dot", x: q.x, y: q.y, g: tip ? 0.3 : 0, z: 0.8, say: "one of the solutions, can be moved", ...(taken(q) ? { r, s: text(q), f: small ? 11.5 : 13, ...look(q, true) } : { r: 6 }), c: `${tip ? "is-grab" : ""} ${taken(q) ? look(q, true).c : "is-cur is-f"}` }); });
      }
      path.forEach((v) => { const q = N[v]; if (taken(q)) L.push({ k: big ? `q${q.level}` : `q${v}`, t: "cell", x: sx(q.level - 1), y: y0, w: sw, h: 30, r: 7, s: text(q), f: 16, ...look(q, true), start: [q.x, q.y], time: 0.35, ease: "io", g: 0.05, z: 0.6 }); });
      board.draw(L, instant);
      const plenty = kind, count = big && !end ? T.leaf.filter((v) => (SWEEP * v) / N.length <= f.u).length : end ? T.count : f.done;
      show([[plenty, end ? comma(T.count) : `${comma(count)} of ${comma(T.count)}`], [`with 20 ${K.one}s`, K.far]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const { K, n, N, big, leaf, count } = T, end = f.p === "end" || f.end, many = plural(count, kind.slice(0, -1), kind), sup = [...String(n)].map((d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]).join("");
      const product = kind === "orders" ? (n < 2 ? "" : `${range(n, (i) => n - i).join(" · ")} = `) : n < 2 ? "" : big ? `${kind === "sequences" ? 3 : 2}${sup} = ` : `${K.times(n).join(" · ")} = `;
      if (own && !big) {
        const p = way(own), whole = p.length === n;
        if (kind === "subsets") return `${whole ? "This is the way to the subset" : "So far, the subset is"} {${p.filter((v) => taken(N[v])).map((v) => text(N[v])).reverse().join(", ")}}. On the left, we leave a thing out, and on the right, we take it.`;
        return `These choices lead to ${!whole ? "the beginning" : kind === "orders" ? "the order" : "the sequence"} ${p.map((v) => text(N[v])).join(" ")}.`;
      }
      if (end) return `There ${count === 1 ? "is" : "are"} ${product}**${many}**. ${big ? "You can move the point on the rim to see the choices that lead to it." : kind === "subsets" ? "Every new thing doubles this number. You can point at a subset to see its choices." : kind === "orders" ? (n > 1 ? "With each step, there's one option fewer. You can point at an order to see its choices." : "") : "Every new choice multiplies this number by 3. You can point at a sequence to see its choices."}`;
      if (big) return "The program goes through all of the solutions from left to right.";
      if (f.p === "all") return kind === "sequences" ? (n > 1 ? `For each of the ${WORD[n]} choices, we have the same **three options**.` : "There's a single choice with **three options**.") : kind === "subsets" ? `For ${n > 1 ? `each of the ${WORD[n]} things` : "this thing"}, there are **two options**: on the left, we leave it out, and on the right, we take it.` : n > 1 ? `Let's write the numbers from 1 to ${n} in a row. A number that we've **already used** can't be chosen again.` : "A single number can be written in only one order.";
      if (f.v === leaf[0]) return "With all of the choices made, the list is a **solution**.";
      if (f.v < 3 && f.p === "down") return kind === "subsets" ? "The program starts by leaving the thing out, and goes on to the next one." : "The program adds the first option to the list, and goes on to the next choice.";
      return "Now the program goes back to the last choice and takes the next option. Once there are no more options, it goes back one step further.";
    }

    const sliders = {};
    build();
    player = film(fig, steps(), 1000, (f, instant) => { if (!T.big || !f.end) own = 0; else if (!own) own = T.leaf[Math.floor(0.7 * T.count)]; draw(f, instant); }, say);
    const again = () => { player.pause(); player.touched = true; draw(player.frames[player.i], false); };
    const choose = (v) => { if (v === own) return; own = v; again(); };
    board.hover((key) => { if (!T.big && "nbt".includes(key[0]) && !player.playing) choose(+key.slice(1).split("-")[0]); });
    board.pick((key) => { if (!T.big) choose(+key.slice(1).split("-")[0]); });
    // On the rim of the fan: the leaf in the direction of the pointer.
    const near = (x, y) => { const o = Math.atan2((x - W / 2) / (small ? 200 : 392), Math.max(1, y - 52) / (H - 68)); return T.leaf[Math.max(0, Math.min(T.count - 1, Math.floor(((o + 1.48) / 2.96) * T.count)))]; };
    board.drag((key, x, y, phase) => { if (T.big && phase !== "end") { if (player.i < player.frames.length - 1) player.go(player.frames.length - 1, true); choose(near(x, y)); } });
    board.svg.addEventListener("click", (e) => { if (!T.big || e.target.closest(".is-grab")) return; const [x, y] = board.at(e); if (y < 60) return; if (player.i < player.frames.length - 1) player.go(player.frames.length - 1, true); choose(near(x, y)); });
    const tool = tools(ui);
    for (const k in KINDS) {
      sliders[k] = tool.slider(k === "sequences" ? "Choices" : k === "subsets" ? "Things" : "Numbers", { min: 1, max: KINDS[k].max, value: KINDS[k].size }, (n) => { KINDS[k].size = n; build(); swap(player, steps()); });
      sliders[k].el.hidden = k !== kind;
    }
    player.playWhenVisible();
  });

  /* ------------------------------------------- a number as a subset */
  register("masks", (fig) => {
    const small = narrow(fig), W = small ? 420 : 840, SIZE = { lift: small ? 604 : 380, bits: small ? 344 : 320 }, N = 4, ALL = 16;
    const WEIGHTS = [60, 55, 70, 30], LIMIT = 120, KIND = ["is-c0", "is-c1", "is-c6", "is-c3"], bit = (mask, i) => (mask >> i) & 1;
    const sum = (mask) => WEIGHTS.reduce((a, w, i) => a + (bit(mask, i) ? w : 0), 0), things = (mask) => range(N).filter((i) => bit(mask, i));
    const ui = frame(fig, {
      title: "A number for each subset", split: true,
      tabs: [["lift", "Boxes in a lift"], ["bits", "The operators"]], tab: "lift",
      onTab(key) {
        const on = key === "lift", b = ui.head.querySelector(".code-switch");
        tab = key;
        for (const el of [ui.side, b]) if (el) el.style.display = on ? "" : "none";
        ui.main.classList.toggle("is-split", on);
        for (const q of [show2.el, shift.el]) q.hidden = on;
        board.size(W, SIZE[key]);
        player.touched = true;
        player.setFrames(on ? count() : [{ p: "bits" }]);
      },
    });
    const board = new Board(ui, W, SIZE.lift, { min: small ? 0 : 600 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
int heaviest_load(const std::vector<int>& weights, int limit) {
    int n = weights.size();
    int best = 0;
    for (int mask = 0; mask < (1 << n); mask++) {  §mask
        int sum = 0;  §mask
        for (int i = 0; i < n; i++) {  §bit
            if ((mask >> i) & 1) {  §bit
                sum += weights[i];  §add
            }
        }
        if (sum <= limit) {  §best
            best = std::max(best, sum);  §best
        }
    }
    return best;  §end
}`,
      python: `
def heaviest_load(weights, limit):
    n = len(weights)
    best = 0
    for mask in range(1 << n):  §mask
        sum = 0  §mask
        for i in range(n):  §bit
            if (mask >> i) & 1:  §bit
                sum += weights[i]  §add
        if sum <= limit:  §best
            best = max(best, sum)  §best
    return best  §end
`,
    });
    let tab = "lift", player = null, tried = new Set(), present = 13, mask8 = 13, by = 2, operator = "right";

    // The film: the number 13 as an example, and then the program goes through all numbers. It looks at each bit of the number 1.
    function count() {
      const F = [{ p: "start", mask: 13, tried: [13], best: 0, hold: 4 }];
      let best = 0;
      for (let mask = 0; mask < ALL; mask++) {
        const seen = range(mask), all = range(mask + 1), better = sum(mask) <= LIMIT && sum(mask) > best;
        if (mask === 1) {
          F.push({ p: "mask", mask, in: [], tried: seen, best, hold: 2.2 });
          for (let i = 0; i < N; i++) F.push({ p: bit(mask, i) ? "add" : "bit", mask, i, in: things(mask).filter((q) => q <= i), tried: seen, best, hold: i ? 1.1 : 2 });
        }
        if (better) best = sum(mask);
        F.push({ p: better ? "better" : mask ? "next" : "zero", mask, tried: all, best, hold: mask < 2 ? 2.4 : mask < 4 ? 2.2 : 0.8 });
      }
      F.push({ p: "end", mask: 3, tried: range(ALL), best });
      return F;
    }

    function lift(f, instant) {
      const L = [], { mask } = f, inside = f.in || things(mask), total = inside.reduce((a, i) => a + WEIGHTS[i], 0), heavy = total > LIMIT;
      // On the left: the boxes, the bits of the number, and what each bit adds to the number.
      const X = (i) => (small ? 356 - 76 * i : 356 - 80 * i), floor = small ? 118 : 142, Z = 1.18, side = X(3) - 46, by = small ? 176 : 208;
      L.push({ k: "lw", t: "text", x: side, y: floor - 16, a: "end", s: "weights", f: 14, c: "is-code" }, { k: "floor", t: "line", x: X(3) - 36, y: floor + 1, x2: X(0) + 36, y2: floor + 1, c: "is-axis" });
      L.push({ k: "lm", t: "text", x: side, y: by, a: "end", s: "mask", f: 14, c: "is-code" });
      // On the right: the lift, and a small tower for each number that has been tried. All of them have the same scale.
      const ground = small ? 572 : 344, z = small ? 1.16 : 1.18, cx = small ? 46 : 494, bw = 52, top = ground - z * 215 - 22, line = ground - z * LIMIT;
      const bx = (m) => (small ? 96 : 552) + (small ? 20.2 : 17.4) * (m + 0.5), tw = small ? 15 : 13;
      L.push({ k: "cabin", t: "area", x: cx - 33, y: top, w: 66, h: ground - top + 3, r: 8, c: heavy ? "is-bad" : "is-line" });
      if (!small) L.push({ k: "rope", t: "line", x: cx, y: 8, x2: cx, y2: top, c: "is-axis" });
      L.push({ k: "ground", t: "line", x: bx(0) - 11, y: ground + 1, x2: bx(15) + 11, y2: ground + 1, c: "is-axis" });
      let high = ground;
      for (const i of range(N)) {
        const h = Z * WEIGHTS[i], on = inside.includes(i), say = `box ${i} with the weight ${WEIGHTS[i]}, ${on ? "taken" : "not taken"}`;
        if (on) {
          const hh = z * WEIGHTS[i];
          high -= hh;
          L.push({ k: `o${i}`, t: "area", x: X(i) - 28, y: floor - h, w: 56, h, r: 7, c: "is-pick is-ghost", say });
          L.push({ k: `x${i}`, t: "cell", x: cx, y: high + hh / 2, w: bw, h: hh - 2, r: 7, s: String(WEIGHTS[i]), f: 17, c: `is-pick is-f ${KIND[i]}`, time: 0.5, ease: "io", hop: 26, g: 0.06, z: 0.5, say });
        } else L.push({ k: `x${i}`, t: "cell", x: X(i), y: floor - h / 2, w: 56, h: h - 1, r: 7, s: String(WEIGHTS[i]), f: 17, c: `is-pick is-f ${KIND[i]}`, time: 0.5, ease: "io", hop: 26, g: 0, z: 0.5, say });
        const one = bit(mask, i), now = f.i === i;
        L.push({ k: `i${i}`, t: "text", x: X(i), y: floor + 15, s: String(i), f: 13 });
        L.push({ k: `b${i}-${one}`, t: "cell", x: X(i), y: by, w: 46, h: 42, r: 8, s: String(one), f: 22, c: `is-pick ${one ? `${KIND[i]}${now ? " is-f" : ""}` : now ? "is-cur" : ""}`, g: now ? 0.3 : 0, z: now ? 0.7 : 0.35, start: [X(i), by, 46, 2], time: 0.25, ease: "out", say: `bit ${i} is ${one}` });
        if (one) L.push({ k: `v${i}`, t: "text", x: X(i), y: by + 42, s: String(1 << i), f: 19, c: "is-num", start: [X(i), by], time: 0.35 });
        if (one && mask >> (i + 1)) L.push({ k: `p${i}`, t: "text", x: (X(i) + X(i + 1)) / 2, y: by + 42, s: "+", f: 17 });
      }
      L.push({ k: "value", t: "text", x: small ? X(3) - 92 : X(0) + 36, y: small ? by + 42 : by + 42, a: small ? "start" : "start", s: small ? `${mask} =` : `= ${mask}`, f: 21, c: "is-num is-strong" });
      if (f.i != null) L.push(...pointer("i", X(f.i), by + 60, "is-cur"));
      // The small towers. A new one comes from the lift.
      for (const m of f.tried) {
        let y = ground;
        const s1 = sum(m), over = s1 > LIMIT, best = s1 === f.best && !over && f.p !== "start", fresh = m === mask && f.p !== "end";
        for (const i of things(m)) {
          const h = z * WEIGHTS[i];
          y -= h;
          L.push({ k: `t${m}-${i}`, t: "cell", x: bx(m), y: y + h / 2, w: tw, h: h - 1.5, r: 3, c: `${KIND[i]} is-f`, o: over ? 0.4 : best || f.p === "start" ? 1 : 0.85, start: [cx, y + h / 2, bw, h], time: 0.5, ease: "io", delay: fresh && !instant ? 0.4 : 0, g: 0, z: best ? 0.6 : 0.25 });
        }
        if (over) L.push({ k: `c${m}`, t: "text", x: bx(m), y: y - 9, s: "×", f: 16, c: "is-bad", delay: fresh && !instant ? 0.8 : 0 });
        const head = s1 < 100 ? line + 7 : top;          // a low tower leaves room for the word "limit"
        L.push({ k: `h${m}`, t: "area", x: bx(m) - 9, y: head, w: 18, h: ground + 22 - head, r: 5, c: `is-pick ${m === mask ? "is-cur" : "is-line is-soft"}`, say: `the number ${m} with the weight ${s1}` });
      }
      for (let m = 0; m < ALL; m++) L.push({ k: `n${m}`, t: "text", x: bx(m), y: ground + 14, s: String(m), f: small ? 11.5 : 11, c: m === mask ? "is-strong is-cur" : f.tried.includes(m) ? "is-strong" : "" });
      const winner = f.p !== "start" && f.best && f.tried.find((m) => sum(m) === f.best);
      if (winner) L.push(...crown("win", bx(winner), ground - z * f.best - 13, 17, "is-c3"));
      L.push({ k: "limit", t: "line", x: cx - 42, y: line, x2: bx(15) + 11, y2: line, c: "is-dash is-bad" }, { k: "limit-t", t: "text", x: small ? cx + 38 : cx + 38, y: line - 11, a: "start", s: "limit", f: 13, c: "is-code is-bad" });
      board.draw(L, instant);
      program.set(...({ mask: ["mask"], zero: ["mask", "best"], bit: ["bit"], add: ["bit", "add"], better: ["best"], next: ["mask", "best"], end: ["end"] }[f.p] || []));
      show([["sum", total, heavy ? "is-bad" : ""], ["limit", LIMIT], ["best", f.p === "start" ? "–" : f.best, f.p === "end" ? "is-ok" : ""]]);
      ui.setCaption(say(f));
    }
    const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
    function say(f) {
      const { mask } = f, box = things(mask), total = sum(mask), them = box.length > 1 ? `the boxes ${list(box)}` : `the box ${list(box)} alone`, weigh = box.length > 1 ? "Together, they weigh" : "It weighs";
      if (f.p === "start") return "Each bit of the number `mask` stands for one box: if the bit i is 1, we take the box i. You can click on a box to change its bit.";
      if (f.p === "own") return mask ? `The number ${mask} stands for ${them}. ${weigh} ${total}, which is ${total > LIMIT ? "**too heavy**" : total === 115 ? "the **best** possible load" : "light enough, although there's a better load"}.` : "The number 0 stands for the **empty subset**, which leaves the lift empty.";
      if (f.p === "zero") return "The program goes through all of the numbers from 0 to 15, beginning with the **empty subset**.";
      if (f.p === "mask") return "In the number 1, only the bit 0 is 1. The program looks at the four bits one after the other.";
      if (f.p === "add") return `The bit ${f.i} is 1, so the weight ${WEIGHTS[f.i]} is added to the sum.`;
      if (f.p === "bit") return "The other three bits are 0, which means that these boxes stay where they are.";
      if (f.p === "better") return mask === 1 ? "The sum isn't above the limit, which makes 60 the **best** load so far." : `The number ${mask} stands for ${them}. ${weigh} ${total}, which is better than before.`;
      if (f.p === "end") return "The best load belongs to the number 3: together, the boxes 0 and 1 weigh 115.";
      return mask === 2 ? "The number 2 stands for the box 1 alone. It weighs 55, which is less than the best load." : "The program tries all of the other numbers in the same way. A red cross marks a load above the limit.";
    }

    /* The operators: the bits of a number move to the right, and only the last one stays. Or the bits of the number 1 move
       to the left. */
    function bits(instant) {
      const L = [], B = 8, cw = small ? 34 : 50, X = (b) => (small ? 306 - 41 * b : 700 - 62 * b), right = operator === "right", from = right ? mask8 : 1, to = right ? from >> by : (1 << by) & 255, last = (from >> by) & 1;
      const name = (k, y, text) => L.push({ k, t: "text", x: small ? 3 : X(7) - 44, y: small ? y - (k === "r0" ? 56 : 36) : y, a: small ? "start" : "end", s: text, f: small ? 14 : 15, c: "is-code" }), value = (k, y, v) => L.push({ k, t: "text", x: small ? 344 : 748, y, a: "start", s: `= ${v}`, f: small ? 18 : 20, c: "is-num is-strong" });
      const Y = small ? [92, 192, 292] : [68, 164, 260];
      range(B, (b) => L.push({ k: `i${b}`, t: "text", x: X(b), y: Y[0] - (small ? 32 : 37), s: String(b), f: 12.5, c: right && b === by ? "is-strong is-cur" : "" }));
      name("r0", Y[0], right ? "mask" : "1"); value("d0", Y[0], from);
      range(B, (b) => { const one = (from >> b) & 1, on = right && b === by; L.push({ k: `a${b}-${one}`, t: "cell", x: X(b), y: Y[0], w: cw, h: 42, r: 8, s: String(one), f: 21, c: `${right ? "is-pick" : ""} ${on ? "is-cur is-f" : one ? "is-cur" : ""}`, o: one || on || b < 4 || !right ? 1 : 0.7, g: on ? 0.2 : 0, start: [X(b), Y[0], cw, 2], time: 0.25, say: `bit ${b} is ${one}` }); });
      // Each bit moves by the same number of places. The ones that leave the row disappear, and zeros come in on the other side.
      name("r1", Y[1], right ? "mask >> i" : "1 << n"); value("d1", Y[1], to);
      const move = (b) => (right ? b - by : b + by), kept = range(B).filter((b) => move(b) >= 0 && move(b) < B), old = new Set(kept.map(move));
      range(B).filter((b) => !old.has(b)).forEach((b) => L.push({ k: `z${b}`, t: "cell", x: X(b), y: Y[1], w: cw, h: 42, r: 8, s: "0", f: 21, o: 0.55, delay: instant ? 0 : 0.3 }));
      kept.forEach((b) => { const one = (from >> b) & 1, on = right && b === by; L.push({ k: `b${b}`, t: "cell", x: X(move(b)), y: Y[1], w: cw, h: 42, r: 8, s: String(one), f: 21, c: on ? "is-cur is-f" : one ? "is-cur" : "", start: [X(b), Y[0]], time: 0.6, ease: "io", g: on ? 0.2 : 0, z: 0.4 }); });
      if (right) {
        name("r2", Y[2], "(mask >> i) & 1"); value("d2", Y[2], last);
        range(B, (b) => L.push(b ? { k: `y${b}`, t: "cell", x: X(b), y: Y[2], w: cw, h: 42, r: 8, s: "0", f: 21, o: 0.55 } : { k: `y0-${by}-${last}`, t: "cell", x: X(0), y: Y[2], w: cw, h: 42, r: 8, s: String(last), f: 21, c: last ? "is-ok is-f" : "is-ok", start: [X(0), Y[1]], time: 0.4, ease: "io", delay: instant ? 0 : 0.6, g: 0.25, z: 0.7 }));
        L.push({ k: "last", t: "area", x: X(0) - cw / 2 - 5, y: Y[1] - 27, w: cw + 10, h: Y[2] - Y[1] + 54, r: 12, c: "is-line is-ok" });
      }
      board.draw(L, instant);
      show([]);
      ui.setCaption(right
        ? `${by ? `The bits have moved ${plural(by, "place")} to the right, which makes the bit ${by} the last one.` : "The bits haven't moved, so the last one is the bit 0."} The operator \`&\` keeps only this bit. It's ${last}, so we ${last ? `**take** the thing ${by}` : `don't take the thing ${by}`}.${by === 2 && mask8 === 13 ? " You can click on any bit of `mask` to change it." : ""}`
        : by ? `Moving the bits of the number 1 by ${plural(by, "place")} to the left gives **${1 << by}**. This is the number of subsets for ${by === 1 ? "a single thing" : `${by} things`}.` : "Without a move, the number is still **1**. If there are no things, the empty subset is the only one.");
    }

    player = film(fig, count(), 1000, (f, instant) => { if (f.p === "bits") { bits(instant); return; } present = f.mask; tried = new Set(f.tried); lift(f, instant); }, (f) => (f.p === "bits" ? null : say(f)));
    function own(mask) {
      player.touched = true;
      player.pause();
      present = mask;
      tried.add(mask);
      lift({ p: "own", mask, tried: [...tried], best: Math.max(0, ...[...tried].map(sum).filter((q) => q <= LIMIT)) }, false);
    }
    board.pick((key) => {
      if (tab === "bits") { if (key[0] === "a") { mask8 ^= 1 << +key[1]; bits(false); } return; }
      if (key[0] === "h") own(+key.slice(1)); else own(present ^ (1 << +key[1]));
    });
    const tool = tools(ui);
    const show2 = tool.toggle("Operator", [["right", "mask >> i"], ["left", "1 << n"]], "right", (k) => { operator = k; bits(false); });
    const shift = tool.slider("Places", { min: 0, max: 7, value: 2 }, (v) => { by = v; bits(false); });
    for (const q of [show2.el, shift.el]) q.hidden = true;
    player.playWhenVisible();
  });

  /* ------------------------------------------- parentheses as paths */
  register("parentheses", (fig) => {
    const small = narrow(fig), W = small ? 420 : 840, H = small ? 520 : 372, X0 = small ? 42 : 84, LEN = small ? 364 : 440, GROUND = small ? 254 : 306, SWEEP = 20;
    const ui = frame(fig, {
      title: "Paths that come back to the ground", split: true,
      tabs: [["search", "The search"], ["same", "The same calls"]], tab: "search",
      onTab(key) { tab = key; player.touched = true; if (key === "same") { player.setFrames([{ p: "same" }]); } else replay(player, steps()); },
    });
    const board = new Board(ui, W, H, { min: small ? 0 : 600 }), show = facts(ui.stage);
    const TONES = 31, tones = (w) => range(TONES + 1, (i) => [i < TONES ? ramp(i / (TONES - 1)) : "var(--vz-bad)", w]);      // the last one is for the red lines
    const cloth = new Lines(board, tones(2), { fade: 1, light: 0.7 }), icons = new Lines(board, tones(1.6), { fade: 1, light: 0.7 });
    const program = new Program(ui, {
      cpp: `
int count_sequences(int missing, int depth) {
    if (depth < 0 || depth > missing) {  §no
        return 0;  §no
    }
    if (missing == 0) {  §yes
        return 1;  §yes
    }
    int opened = count_sequences(missing - 1, depth + 1);  §go,open
    int closed = count_sequences(missing - 1, depth - 1);  §go,close
    return opened + closed;  §end
}`,
      python: `
def count_sequences(missing, depth):
    if depth < 0 or depth > missing:  §no
        return 0  §no
    if missing == 0:  §yes
        return 1  §yes
    opened = count_sequences(missing - 1, depth + 1)  §go,open
    closed = count_sequences(missing - 1, depth - 1)  §go,close
    return opened + closed  §end
`,
    });
    let tab = "search", n = 6, R = null, player = null, own = -1, at = null, cloths = "";

    // Runs the function of the chapter. `calls` has the characters so far for each call, and `points` the calls with the same arguments.
    function run() {
      const calls = [], valid = [], points = new Map();
      (function go(missing, depth, text) {
        const kind = depth < 0 || depth > missing ? "no" : missing ? "go" : "yes", key = `${missing},${depth}`;
        if (!points.has(key)) points.set(key, { missing, depth, kind, from: [], first: calls.length });
        points.get(key).from.push(text);
        calls.push({ missing, depth, text, kind });
        if (kind === "yes") valid.push({ text, at: calls.length - 1 });
        if (kind !== "go") return;
        go(missing - 1, depth + 1, `${text}(`);
        go(missing - 1, depth - 1, `${text})`);
      })(n, 0, "");
      const u = LEN / n, up = u * (small ? 0.96 : 0.98);
      R = { calls, valid, points, u, up, X: (k) => X0 + k * u, Y: (d) => GROUND - d * up, large: n > 6 };
      own = -1;
      cloths = "";
    }
    const heights = (text) => { let d = 0; return [0, ...[...text].map((c) => (d += c === "(" ? 1 : -1))]; };
    const shade = (i, count) => (count < 2 ? 0.1 : (0.94 * i) / (count - 1) + 0.03), kindOf = (i, count) => Math.round((TONES - 1) * shade(i, count));

    // Many paths at the same time: each of them is a thread with its own colour and its own height, so that they don't hide each other.
    function weave(texts, moment, stubs) {
      const { up } = R, E = [], K = [], A = [], Z = [], room = Math.min(0.42 * up, texts.length > 5 ? 26 : 5 * texts.length), high = (n / 2) * up, squeeze = (high - room) / high;
      const add = (x, y, x2, y2, kind, a, z) => { E.push(x, y, x2, y2); K.push(kind); A.push(a); Z.push(z); };
      for (const [x, y, x2, y2, t] of stubs) add(x, y, x2, y2, TONES, t - 0.3, t);
      texts.forEach((text, i) => {
        const d = heights(text), off = 2 + (room * (i + 0.5)) / texts.length, t = moment(i), k = kindOf(i, texts.length), Y = (q) => GROUND - q * up * squeeze - off;
        for (let j = 1; j < d.length; j++) add(R.X(j - 1), Y(d[j - 1]), R.X(j), Y(d[j]), k, t + (0.8 * (j - 1)) / (d.length - 1) - 0.8, t + (0.8 * j) / (d.length - 1) - 0.8);
      });
      cloth.kinds = tones(texts.length > 60 ? 1 : texts.length > 5 ? 1.5 : 2.4);
      cloth.set({ ends: E, kind: K, from: A, to: Z });
    }
    // Where a call leaves the triangle: a short red line.
    const STUB = small ? 20 : 34, stub = (q, far = Math.min(0.45, STUB / R.u)) => { const k = n - q.missing, down = q.depth < 0, x = R.X(k - 1), y = R.Y(q.depth + (down ? 1 : -1)); return [x, y, x + far * R.u, y + (down ? 1 : -1) * far * R.up]; };
    // The places of the results: small mountains next to the triangle, with their text if there's room for it.
    function gallery() {
      const count = R.valid.length, cols = small ? { 2: 1, 4: 2, 6: 2, 8: 3, 10: 7, 12: 12 }[n] : { 2: 1, 4: 1, 6: 1, 8: 2, 10: 6, 12: 11 }[n], rows = Math.ceil(count / cols), [x, y, w, h] = small ? [12, 306, 396, 206] : [570, 34, 264, 322];
      const cw = Math.min(w / cols, small ? 198 : 190), ch = Math.min(h / rows, 56), text = n < 10, unit = Math.min((ch - 12) / (n / 2), (text ? (n > 6 ? 0.33 : 0.46) : 0.82) * (cw / n)), rise = Math.min((ch - 12) / (n / 2), 1.7 * unit);
      const top = small ? y : y + Math.max(0, (h - ch * rows) / 2);
      return { text, unit, rise, cw, ch, of: (i) => [x + (i % cols) * cw + 6, top + Math.floor(i / cols) * ch + ch - 6] };
    }
    function steps() {
      const { calls } = R, all = calls.length, example = { p: "example", text: `(${"()".repeat(n / 2 - 1)})`, u: 0, calls: 0, hold: 3.2 };
      if (R.large) return [example, ...range(SWEEP, (i) => ({ p: "sweep", u: i, calls: Math.max(1, Math.round((all * i) / SWEEP)), hold: 0.5 })), { p: "end", u: SWEEP, calls: all }];
      const seen = {};
      return [example, ...calls.map((c, i) => {
        const why = c.kind === "no" ? (c.depth < 0 ? "low" : "high") : c.kind === "yes" ? "yes" : i < 1 ? "start" : i <= n / 2 ? "up" : "other", first = !seen[why];
        seen[why] = 1;
        return { p: "call", i, c, why, first: first || why === "up", u: i, calls: i + 1, hold: first ? 2.6 : i <= n / 2 ? 0.7 : 0.45 };
      }), { p: "end", u: all, calls: all }];
    }

    function draw(f, instant) {
      const { u, X, Y, calls, valid, large } = R, L = [], end = f.p === "end", call = f.p === "call" ? f.c : null, top = Y(n / 2);
      const all = tab === "same", foot = GROUND + (all ? 54 : 17), left = X0 - (all ? 31 : 17), near = all ? at : call, G = gallery(), done = valid.filter((v) => v.at < f.calls).length;
      // The triangle, with a pale line for each step that stays inside.
      L.push({ k: "area", t: "path", d: `M${X(0)} ${Y(0)}L${X(n / 2)} ${top}L${X(n)} ${Y(0)}Z`, c: "is-cur is-fill" });
      for (let k = 0; k < n; k++) for (let d = k % 2; d <= Math.min(k, n - k); d += 2) for (const e of [1, -1]) if (d + e >= 0 && d + e <= n - k - 1) L.push({ k: `g${k}-${d}-${e}`, t: "line", x: X(k), y: Y(d), x2: X(k + 1), y2: Y(d + e), c: "is-hair", o: 0.6 });
      L.push({ k: "ground", t: "line", x: X(0) - 8, y: GROUND, x2: X(n) + 8, y2: GROUND, c: "is-axis" });
      for (let k = 0; k <= n; k++) L.push({ k: `x${k}`, t: "text", x: X(k), y: foot, s: String(n - k), f: 12.5, c: near && near.missing === n - k ? "is-strong is-cur" : "" });
      for (let d = 0; d <= n / 2; d++) L.push({ k: `y${d}`, t: "text", x: left, y: Y(d), s: String(d), f: 12.5, c: near && near.depth === d ? "is-strong is-cur" : "" });
      L.push({ k: "nx", t: "text", x: small ? X(n) + 8 : X0 - 17, y: small ? foot + 18 : foot, a: "end", s: "missing", f: 13, c: "is-code" }, { k: "ny", t: "text", x: small ? 6 : left, y: top - 22, a: small ? "start" : "end", s: "depth", f: 13, c: "is-code" });
      if (all) { same(L, instant); return; }

      const moment = (i) => (large ? 1 + (SWEEP * (valid[i].at + 1)) / calls.length : valid[i].at + 1.8);      // the clock begins with 0
      if (cloths !== "search") {
        const stubs = [...R.points.values()].filter((q) => q.kind === "no").map((q) => [...stub(q), large ? 1 + (SWEEP * (q.first + 1)) / calls.length : q.first + 2.2]);
        cloths = "search";
        board.clock(0);
        weave(valid.map((v) => v.text), moment, stubs);
        if (large) {
          const E = [], K = [], A = [], Z = [];
          valid.forEach((v, i) => { const [x, y] = G.of(i), d = heights(v.text), k = kindOf(i, valid.length); for (let j = 1; j <= n; j++) { E.push(x + (j - 1) * G.unit, y - d[j - 1] * G.rise, x + j * G.unit, y - d[j] * G.rise); K.push(k); A.push(moment(i) + (0.6 * (j - 1)) / n); Z.push(moment(i) + (0.6 * j) / n); } });
          icons.set({ ends: E, kind: K, from: A, to: Z });
        } else icons.set({ ends: [] });
      }
      board.clock(end ? f.u + 4 : f.p === "example" ? 0 : large ? f.u + 1 : f.i + 1.9, instant ? 0 : end ? 1.2 : large ? 0.5 : 0.45);
      // The path of this call, and its characters above it.
      const text = own >= 0 ? valid[own].text : call ? call.text : f.text || "", d = heights(text), good = own >= 0 || f.p === "example" || (call && call.kind === "yes"), bad = call && call.kind === "no" && own < 0, tile = Math.min(30, u - 5);
      for (let k = 0; k < n; k++) L.push({ k: `c${k}`, t: "area", x: X(k) + u / 2 - tile / 2, y: 14, w: tile, h: 30, r: 7 });
      [...text].forEach((ch, k) => {
        const last = bad && k === text.length - 1, c = last ? "is-bad" : good ? "is-ok" : "is-cur", far = last ? Math.min(0.45, STUB / u) : 1;
        L.push({ k: `s${k}`, t: "line", x: X(k), y: Y(d[k]), x2: X(k) + far * u, y2: Y(d[k]) + far * (Y(d[k + 1]) - Y(d[k])), c: `${c} is-wide`, g: 0.2, start: [X(k), Y(d[k])], time: 0.25, ease: "io" });
        L.push({ k: `t${k}${ch}`, t: "cell", x: X(k) + u / 2, y: 29, w: tile, h: 30, r: 7, s: ch, f: tile > 24 ? 18 : 15, c, g: 0.03, z: 0.4, start: [X(k) + u / 2, Y((d[k] + d[k + 1]) / 2)], time: 0.25, ease: "io" });
      });
      if (bad) { const [, , x, y] = stub(call); L.push({ k: "cross", t: "text", x: x + (call.depth < 0 ? 9 : 9), y: y + (call.depth < 0 ? 5 : -5), s: "×", f: 20, c: "is-bad", delay: instant ? 0 : 0.15 }); }
      else if (text || call) { const m = text.length; L.push({ k: "tip", t: "dot", x: X(m), y: Y(d[m]), r: 6, c: `${good ? "is-ok" : "is-cur"} is-f`, g: 0.3, z: 0.8, time: 0.25, ease: "io" }); }
      // The results. A new one is still in the triangle, and moves to its place in the next step.
      valid.forEach((v, i) => {
        const [x, y] = G.of(i), wide = Math.min(G.cw - 6, G.text ? n * G.unit + 14 + n * (n < 8 ? 10.3 : 8.1) : n * G.unit + 8);
        if (i >= done) { L.push({ k: `h${i}`, t: "area", x: x - 4, y: y - (n / 2) * G.rise - 4, w: wide + 4, h: (n / 2) * G.rise + 8, r: 6, c: G.text ? "" : "is-soft" }); return; }
        const here = call && call.kind === "yes" && v.at === f.i, z = heights(v.text), tone = shade(i, valid.length), on = own === i;
        L.push({ k: `h${i}`, t: "area", x: x - 4, y: y - (n / 2) * G.rise - 4, w: wide + 4, h: (n / 2) * G.rise + 8, r: 6, c: `is-pick ${on ? "is-ok" : large ? "is-line" : ""}${G.text ? "" : " is-soft"}`, say: [...v.text].map((q) => (q === "(" ? "open" : "close")).join(" ") });
        if (!large) for (let j = 0; j < n; j++) L.push({ k: `r${i}-${j}`, t: "line", ...(here ? { x: X(j), y: Y(z[j]), x2: X(j + 1), y2: Y(z[j + 1]), o: 0 } : { x: x + j * G.unit, y: y - z[j] * G.rise, x2: x + (j + 1) * G.unit, y2: y - z[j + 1] * G.rise }), v: tone, c: "is-bold", time: 0.6, ease: "io", g: 0 });
        if (G.text && !here) L.push({ k: `w${i}`, t: "text", x: x + n * G.unit + 10, y: y - (n / 4) * G.rise, a: "start", s: v.text, f: n < 8 ? 17 : 13, c: `is-code is-strong ${on ? "is-ok" : ""}`, start: [X(n / 2) - 40, 29], time: 0.6, ease: "io" });
      });
      board.draw(L, instant);
      program.set(...(call ? { go: ["go"], no: ["no"], yes: ["yes"] }[call.kind] : end ? ["end"] : f.p === "example" ? [] : ["go"]));
      show([["all sequences", comma(2 ** n)], ["valid", done, end ? "is-ok" : ""], ["calls", comma(f.calls)]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const many = R.valid.length, call = f.c;
      if (own >= 0) return `The sequence \`${R.valid[own].text}\` is **valid**. Its path never goes below the ground, and ends there.`;
      if (f.p === "end") return `There ${many === 1 ? "is **1 valid sequence**" : `are **${many} valid sequences**`}, and it took the program ${comma(R.calls.length)} calls to find ${many === 1 ? "it" : "them"}. You can point at a small path to see it in the triangle.`;
      if (f.p === "example") return `Every \`(\` is a step up, and every \`)\` is a step down. This path is back on the ground after ${n} characters, which makes the sequence **valid**.`;
      if (f.p === "sweep" || !f.first) return `At the red lines, the program stops, since a path can't come back to the ground from there. ${n > 2 ? `This spares it most of the ${comma(2 ** n)} sequences.` : ""}`.trim();      // the steps without a caption of their own
      if (f.why === "start") return `The program looks for all paths like this one. At the beginning, all ${n} characters are missing.`;
      if (f.why === "high" && !call.missing) return `Although there are no characters left, ${plural(call.depth, "parenthesis is", "parentheses are")} still open. This sequence **isn't valid**, so the call returns 0.`;
      if (f.why === "high") return `The depth is ${call.depth}, with only ${plural(call.missing, "character")} missing. The parentheses **can't all be closed** any more, so the call returns 0.`;
      if (f.why === "low") return "The depth is **negative**, since we've closed a parenthesis that was never open. The call returns 0.";
      if (f.why === "yes") return "No characters are missing, and the path is back on the ground. This sequence is **valid**, so the call returns 1.";
      return f.why === "up" ? "The program always tries a `(` first." : "The program goes back to the last choice, where it now tries a `)`.";
    }

    // The second view: how often is the function called with the same two numbers?
    function same(L, instant) {
      const { u, X, Y, points, calls } = R, most = Math.max(...[...points.values()].map((q) => q.from.length)), r = Math.min(small ? 15 : 18, 0.43 * u), G = points.get(`${at.missing},${at.depth}`), key = `same${n},${at.missing},${at.depth}`;
      if (cloths !== key) {
        const fresh = cloths;
        cloths = key;
        icons.set({ ends: [] });
        board.clock(0);
        weave(G.from, () => 1, []);
        board.clock(3, instant || !fresh ? 0 : 0.9);
      }
      const far = n > 8 ? 0.62 : Math.min(0.5, 40 / u);
      for (const q of points.values()) if (q.kind === "no") { const [x, y, x2, y2] = stub(q, far); L.push({ k: `l${q.missing},${q.depth}`, t: "line", x, y, x2, y2, c: "is-bad" }); }
      for (const q of points.values()) {
        const no = q.kind === "no", many = q.from.length, on = q.missing === at.missing && q.depth === at.depth, [x, y] = no ? stub(q, far).slice(2) : [X(n - q.missing), Y(q.depth)];
        L.push({ k: `p${q.missing},${q.depth}`, t: "dot", x, y, r: no ? (many > 99 ? 12 : Math.max(9, 0.6 * r)) : on ? r + 3 : r, s: String(many), f: no ? (n > 8 ? 10.5 : 13) : many > 99 ? 12 : r > 15 ? 17 : 13, ...(no ? { c: `is-pick is-bad${on ? " is-f" : ""}` } : { v: most > 1 ? (0.95 * Math.log(many)) / Math.log(most) : 0, c: "is-pick" }), g: on ? 0.3 : 0, z: on ? 1 : 0.5, say: `${q.missing} missing, depth ${q.depth}: ${plural(many, "call")}` });
      }
      // The beginnings that lead to this call.
      const max = small ? 10 : 11, total = G.from.length, some = total > max ? range(max - 1, (i) => Math.round((i * (total - 1)) / (max - 2))) : range(total), x = small ? 14 : 592, y = small ? 354 : 60, row = small ? 26 : 25;
      const place = (i) => (small ? [x + 200 * (i % 2), y + row + row * Math.floor(i / 2)] : [x, y + row * (i + 1)]);
      L.push({ k: "lt", t: "text", x, y, a: "start", s: `count_sequences(${num(at.missing)}, ${num(at.depth)})`, f: 14, c: "is-code is-strong" });
      some.forEach((j, i) => { const [a, b] = place(i); L.push({ k: `i${i}`, t: "line", x: a + 1, y: b, x2: a + 15, y2: b, v: shade(j, total), c: "is-wide" }, { k: `b${i}`, t: "text", x: a + 26, y: b, a: "start", s: G.from[j] || "(nothing)", f: 15, c: "is-code" }); });
      if (some.length < total) { const [a, b] = place(some.length); L.push({ k: "more", t: "text", x: a + 26, y: b, a: "start", s: `and ${total - some.length} more`, f: 13.5 }); }
      board.draw(L, instant);
      program.set("go");
      show([["calls", comma(calls.length)], ["different calls", points.size, "is-ok"]]);
      const many = G.from.length, head = !at.depth && at.missing === n ? "This one is the first call." : many === 1 ? "Only one beginning leads to this call." : `${many === 2 ? `The beginnings \`${G.from[0]}\` and \`${G.from[1]}\` both lead` : `There are ${many} beginnings that lead`} to this call, so the same work is done **${many === 2 ? "twice" : `${many} times`}**.`;
      ui.setCaption(`Each number shows how often the function is called with this value of \`missing\` and \`depth\`. ${head}${many === 2 && n === 6 ? " You can point at any other number." : ""}`);
    }

    function size(v) { n = v; run(); at = { missing: n > 4 ? n - 4 : n - 2, depth: 0 }; }
    size(6);
    player = film(fig, steps(), 1000, (f, instant) => { own = -1; draw(f, instant); }, say);
    const again = () => { player.touched = true; player.pause(); draw(player.frames[player.i], false); };
    const choose = (key) => {
      if (key[0] === "h" && own !== +key.slice(1)) { if (player.frames[player.i].p !== "end") player.go(player.frames.length - 1, true); own = +key.slice(1); again(); }
      else if (key[0] === "p") { const [missing, depth] = key.slice(1).split(",").map(Number); if (missing !== at.missing || depth !== at.depth) { at = { missing, depth }; again(); } }
    };
    board.hover((key) => { if (!player.playing) choose(key); });
    board.pick(choose);
    tools(ui).slider("Characters", { min: 2, max: 12, step: 2, value: 6 }, (v) => { size(v); if (tab === "same") again(); else swap(player, steps()); });
    player.playWhenVisible();
  });

  /* --------------------------------- the largest coin first, and the best */
  register("coins", (fig) => {
    const small = narrow(fig), W = small ? 420 : 840, SIZE = { pay: small ? 396 : 338, proof: small ? 408 : 330 }, MAX = 40;
    const SETS = [[1, 4, 5], [1, 2, 5], [1, 3, 4], [1, 10, 25], [1, 5, 10, 25]], METAL = { 3: ["is-c0", "is-c7", "is-c3"], 4: ["is-c0", "is-c1", "is-c7", "is-c3"] };
    const ui = frame(fig, {
      title: "Paying a sum with coins", split: true,
      tabs: [["pay", "Greedy and best"], ["proof", "The proof for 1, 2, 5"]], tab: "pay",
      onTab(key) {
        const on = key === "pay", b = ui.head.querySelector(".code-switch");
        tab = key;
        for (const el of [ui.side, b]) if (el) el.style.display = on ? "" : "none";
        ui.main.classList.toggle("is-split", on);
        sets.el.hidden = !on;
        other.hidden = on;
        board.size(W, SIZE[key]);
        x = on ? 8 : 13;
        slide.set(x);
        if (on) { coins = SETS[0]; sets.set("0"); swap(player, pay()); } else { coins = SETS[1]; replay(player, melt()); }
      },
    });
    const board = new Board(ui, W, SIZE.pay, { min: small ? 0 : 600 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
int greedy_coins(const std::vector<int>& coins, int x) {
    int count = 0;
    for (int i = coins.size() - 1; i >= 0; i--) {  §take
        count += x / coins[i];  §take
        x %= coins[i];  §take
    }
    return count;  §end
}`,
      python: `
def greedy_coins(coins, x):
    count = 0
    for coin in reversed(coins):  §take
        count += x // coin  §take
        x %= coin  §take
    return count  §end
`,
    });
    let tab = "pay", coins = SETS[0], x = 8, start = [2, 2, 2, 2, 2, 1, 1, 1], player = null;
    const X0 = small ? 12 : 92, X1 = small ? 408 : 746, metal = (v) => METAL[coins.length][coins.indexOf(v)];

    const greedy = (y) => { const out = []; for (let i = coins.length - 1; i >= 0; i--) { while (y >= coins[i]) { out.push(coins[i]); y -= coins[i]; } } return out; };
    // The fewest coins for each sum up to MAX, from a table. If the greedy algorithm needs just as few, we show its coins.
    function table() {
      const few = [0], last = [0];
      for (let y = 1; y <= MAX; y++) { few[y] = Infinity; for (const c of coins) if (c <= y && few[y - c] + 1 <= few[y]) { few[y] = few[y - c] + 1; last[y] = c; } }
      return few.map((n, y) => { const g = greedy(y); if (g.length === n) return g; const out = []; for (let z = y; z; z -= last[z]) out.push(last[z]); return out.sort((a, b) => b - a); });
    }
    function pay() {
      const best = table(), took = [], F = [{ p: "start", took: [], left: x, hold: 2.2 }];
      let left = x;
      for (let i = coins.length - 1; i >= 0; i--) {
        const times = Math.floor(left / coins[i]), before = left;
        for (let k = 0; k < times; k++) took.push(coins[i]);
        left %= coins[i];
        F.push({ p: "take", coin: coins[i], times, before, took: took.slice(), left, hold: 2.2 });
        if (!left) break;
      }
      F.push({ p: "best", took, left: 0, best: best[x], hold: 2.4 }, { p: "end", took, left: 0, best: best[x], paper: true });
      return F.map((f) => ({ ...f, table: best }));
    }

    /* A bar with coins. Each coin lies on a plate that is as wide as its value, so all plates together have the length of the sum. */
    function bar(L, k, list, y, u, { fresh = 0, instant, ids, lit = [], from, tall = 58, purse } = {}) {
      let at = X0;
      L.push({ k: `${k}b`, t: "area", x: X0 - 4, y: y - tall / 2 - 4, w: x * u + 8, h: tall + 8, r: 13 });
      for (let i = 1; i < x; i++) L.push({ k: `${k}m${i}`, t: "line", x: X0 + i * u, y: y - tall / 2 + 2, x2: X0 + i * u, y2: y + tall / 2 - 2, c: "is-grid" });
      list.forEach((v, i) => {
        const w = v * u, cx = at + w / 2, r = Math.min(tall / 2 - 5, w / 2 - 2.2), id = ids ? ids[i] : i, late = i >= list.length - fresh && !instant ? 0.12 * (i - list.length + fresh) : 0, on = lit.includes(id), was = from && from.get(id);
        L.push({ k: `${k}p${id}`, t: "cell", x: cx, y, w: w - 2.4, h: tall, r: Math.min(10, w / 3), c: `${metal(v)}${on ? " is-thick" : ""}`, g: on ? 0.25 : 0, z: 0.2, delay: late, time: 0.45, ease: "io", start: was || [cx, y - 46, w - 2.4, tall] });
        L.push({ k: `${k}c${id}`, t: "dot", x: cx, y, r, s: r > 6 ? String(v) : "", f: Math.min(20, Math.max(10.5, r * 1.15)), c: `${metal(v)} is-f`, g: on ? 0.3 : 0.03, z: 0.9, delay: late, time: 0.45, ease: "io", start: was ? [was[0], y] : purse ? purse(v) : [cx, y - 46] });
        at += w;
      });
    }
    function draw(f, instant) {
      if (tab === "proof") { proof(f, instant); return; }
      const L = [], u = (X1 - X0) / x, ya = small ? 106 : 78, yb = small ? 204 : 170, best = f.best || [], good = f.best && best.length === f.took.length, all = f.p === "best" || f.p === "end";
      const name = (k, y, text, n, c) => { if (small) L.push({ k, t: "text", x: X0, y: y - 43, a: "start", s: text, f: 14, c: "is-strong" }, n && { k: `${k}n`, t: "text", x: X1, y: y - 43, a: "end", s: plural(n, "coin"), f: 14, c }); else L.push({ k, t: "text", x: X0 - 16, y, a: "end", s: text, f: 15, c: "is-strong" }, n && { k: `${k}n`, t: "text", x: X1 + 14, y, a: "start", s: plural(n, "coin"), f: 15, c }); };
      // The kinds of coins that we have. The program takes its coins from here.
      const cy = small ? 18 : 18, px = (v) => (small ? 24 : X0 + 14) + 29 * coins.indexOf(v), purse = (v) => [px(v), cy];
      if (!small) L.push({ k: "np", t: "text", x: X0 - 16, y: cy, a: "end", s: "coins", f: 14, c: "is-code" });
      for (const v of coins) { const on = f.p === "take" && f.coin === v; L.push({ k: `k${v}`, t: "dot", x: px(v), y: cy, r: on ? 14 : 12, s: String(v), f: 13.5, c: `${metal(v)} is-f`, g: on ? 0.3 : 0, z: 0.4 }); if (on && !f.times) L.push({ k: "no", t: "line", x: px(v) - 12, y: cy + 12, x2: px(v) + 12, y2: cy - 12, c: "is-bad is-wide", g: 0.1, start: [px(v) - 12, cy + 12], time: 0.25, delay: instant ? 0 : 0.25 }); }
      name("na", ya, "greedy", f.took.length, all ? `is-strong ${good ? "is-ok" : "is-bad"}` : "is-strong");
      name("nb", yb, "best", best.length, "is-strong is-ok");
      bar(L, "a", f.took, ya, u, { fresh: f.p === "take" ? f.times : 0, instant, purse });
      bar(L, "b", best, yb, u, { fresh: f.p === "best" ? best.length : 0, instant, purse });
      // The part of the sum that is left is the variable x of the program.
      const a = X0 + (x - f.left) * u, left = f.left || x;
      if (f.left) L.push(...bracket("x", a + 1, X1 - 1, ya - (small ? 64 : 42), "", { c: "is-cur" }));
      L.push({ k: "xt", t: "text", x: small ? (X0 + X1) / 2 : f.left ? (a + X1) / 2 : (X0 + X1) / 2, y: small ? 18 : ya - 60, s: f.left ? `x = ${left}` : `the sum ${x}`, f: 15, c: f.left ? "is-code is-cur" : "" });
      // All sums up to 40. A red column stands where the greedy algorithm needs too many coins, and it's one step higher for each of them.
      const base = small ? 354 : 296, p = (X1 - X0) / MAX;
      L.push({ k: "ns", t: "text", x: small ? X0 : X0 - 16, y: small ? base - 62 : base - 5, a: small ? "start" : "end", s: "all sums", f: 14 });
      f.table.forEach((list, y) => {
        if (!y) return;
        const more = greedy(y).length - list.length, on = y === x, h = 9 + 10 * more, cx = X0 + (y - 0.5) * p;
        L.push({ k: `h${y}`, t: "area", x: cx - p / 2, y: base - 50, w: p, h: small ? 55 : 72, r: small ? 4 : 5, c: `is-pick ${on ? "is-cur" : "is-line is-soft"}`, say: `the sum ${y}: ${more ? `${more} too many` : "right"}` });
        L.push({ k: `s${y}`, t: "cell", x: cx, y: base - h / 2, w: p - (small ? 2 : 4), h, r: 2.5, c: more ? "is-bad is-f" : "is-ok", g: on ? 0.2 : 0, z: 0.2 });
        if (y % 5 === 0 || on || y === 1) if (on || Math.abs(y - x) > (small ? 2 : 1)) L.push({ k: `t${y}`, t: "text", x: cx, y: base + 14, s: String(y), f: 12, c: on ? "is-strong is-cur" : "" });
      });
      board.draw(L, instant);
      program.set(f.p === "take" ? "take" : f.p === "start" ? "" : "end");
      const first = f.table.findIndex((list, y) => y && greedy(y).length > list.length);
      show([["greedy", all ? f.took.length : f.took.length || "–", all && !good ? "is-bad" : ""], ["best", f.table[x].length, all ? "is-ok" : ""], ["first red sum", first > 0 ? first : `none up to ${MAX}`]]);
      ui.setCaption(say(f));
    }
    const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
    function say(f) {
      const best = f.table[x], good = best.length === greedy(x).length;
      if (f.p === "start") return `We want to pay the sum ${x} with the coins ${coins.slice(0, -1).join(", ")} and ${coins[coins.length - 1]}. Every coin is as wide as its value.`;
      if (f.p === "take") return f.times ? `The coin ${f.coin} fits **${times(f.times)}** into ${f.before}, leaving ${f.left || "nothing"}.` : `The coin ${f.coin} doesn't fit into ${f.before}.`;
      if (f.p === "best") return good ? "There's no solution with fewer coins." : `These ${best.length} coins have the same sum, which means that the greedy algorithm **hasn't found the best solution**.`;
      if (!good) return `For the sum ${x}, the greedy algorithm needs **${f.took.length} coins**, although ${best.length} are enough. The red columns show all of the sums with this problem. You can click on any of them.`;
      return `For the sum ${x}, the greedy algorithm finds a **best solution**. ${coins === SETS[1] || coins === SETS[4] ? "With these coins, it does so for every sum." : "With these coins, however, it fails for the red sums."}`;
    }

    /* The proof: we begin with any solution, and replace some of its coins with fewer ones as long as this is possible. */
    const RULES = [[[1, 1], [2]], [[2, 2, 2], [5, 1]], [[2, 2, 1], [5]]], RESTS = [[], [1], [2], [2, 1], [2, 2]];
    function melt() {
      let ids = start.map((_, i) => i), list = start.slice(), next = list.length;
      const F = [{ p: "first", list, ids, hold: 3 }], known = new Set();
      for (;;) {
        const rule = RULES.findIndex(([a]) => a.every((v) => list.filter((q) => q === v).length >= a.filter((q) => q === v).length));
        if (rule < 0) break;
        const [a, b] = RULES[rule], gone = [], isNew = !known.has(rule);
        for (const v of a) { const i = list.findIndex((q, j) => q === v && !gone.includes(j)); gone.push(i); }
        // The coins that will melt together lie next to each other.
        const mark = gone.map((i) => ids[i]);
        F.push({ p: "mark", list, ids, rule, mark, hold: isNew ? 2.6 : 0.9 });
        const rest = list.map((v, i) => [v, ids[i]]).filter((_, i) => !gone.includes(i)), born = b.map((v) => [v, next++]);
        const all = [...rest, ...born].sort((p, q) => q[0] - p[0] || p[1] - q[1]);
        list = all.map((q) => q[0]);
        ids = all.map((q) => q[1]);
        F.push({ p: "melt", list, ids, rule, mark: born.map((q) => q[1]), old: mark, hold: isNew ? 1.6 : 0.9 });
        known.add(rule);
      }
      F.push({ p: "rest", list, ids, hold: 3.4 }, { p: "done", list, ids });
      return F;
    }
    let places = new Map();      // the places of the coins in the step before
    function proof(f, instant) {
      const L = [], u = (X1 - X0) / x, ya = small ? 62 : 56, yb = small ? 160 : 148, G = greedy(x), over = f.p === "rest" || f.p === "done", from = new Map();
      if (f.old) { const old = f.old.map((id) => places.get(id)).filter(Boolean); if (old.length) for (const id of f.mark) from.set(id, [old.reduce((a, q) => a + q[0], 0) / old.length, ya, Math.max(8, old.reduce((a, q) => a + q[2], 0)), 58]); }
      const name = (k, y, text, n, c) => { if (small) L.push({ k, t: "text", x: X0, y: y - 43, a: "start", s: text, f: 14, c: "is-strong" }, { k: `${k}n`, t: "text", x: X1, y: y - 43, a: "end", s: plural(n, "coin"), f: 14, c }); else L.push({ k, t: "text", x: X0 - 16, y, a: "end", s: text, f: 15, c: "is-strong" }, { k: `${k}n`, t: "text", x: X1 + 14, y, a: "start", s: plural(n, "coin"), f: 15, c }); };
      name("na", ya, "coins", f.list.length, over ? "is-strong is-ok" : "is-strong");
      name("nb", yb, "greedy", G.length, "is-strong");
      const lit = over ? (f.p === "rest" ? f.ids.filter((_, i) => f.list[i] < 5) : []) : f.mark || [];
      bar(L, "a", f.list, ya, u, { ids: f.ids, lit, from, instant });
      bar(L, "b", G, yb, u, { instant });
      places = new Map();
      let at = X0;
      f.list.forEach((v, i) => { places.set(f.ids[i], [at + (v * u) / 2, ya, v * u - 2.4, 58]); at += v * u; });
      // Below: the three exchanges, and the five sums that can be left.
      const chip = (k, v, cx, cy, r) => L.push({ k, t: "dot", x: cx, y: cy, r, s: String(v), f: small ? 12 : 13.5, c: `${metal(v)} is-f`, g: 0, z: 0.4 });
      const r = small ? 9.5 : 12, gap = 2 * r + 2, cards = small ? [[12, 112], [130, 146], [282, 126]] : [[14, 114], [136, 172], [316, 140]], cy = small ? 252 : 252, ch = small ? 44 : 52;
      L.push({ k: "t1", t: "text", x: small ? 12 : 14, y: cy - 40, a: "start", s: "three exchanges", f: 14 });
      RULES.forEach(([a, b], i) => {
        const [cx, w] = cards[i], on = f.rule === i, wide = (a.length + b.length) * gap + 26, s0 = cx + (w - wide) / 2 + r + 1;
        L.push({ k: `r${i}`, t: "area", x: cx, y: cy - ch / 2, w, h: ch, r: 10, c: on ? "is-cur" : "" });
        a.forEach((v, j) => chip(`r${i}a${j}`, v, s0 + j * gap, cy, r));
        const ax = s0 + a.length * gap - r;
        L.push({ k: `r${i}l`, t: "line", x: ax + 2, y: cy, x2: ax + 21, y2: cy, head: 8, c: on ? "is-cur" : "" });
        b.forEach((v, j) => chip(`r${i}b${j}`, v, ax + 25 + r + j * gap, cy, r));
      });
      const rx = small ? 12 : 478, ry = small ? 348 : 252, rw = small ? 76 : 66, now = x % 5;
      L.push({ k: "t2", t: "text", x: rx, y: ry - 40, a: "start", s: "what can be left besides the fives", f: 14 });
      RESTS.forEach((list, i) => {
        const cx = rx + i * (rw + (small ? 4 : 5)), on = over && i === now;
        L.push({ k: `q${i}`, t: "area", x: cx, y: ry - ch / 2, w: rw, h: ch, r: 10, c: on ? "is-ok" : "" });
        if (!list.length) L.push({ k: "q0t", t: "text", x: cx + rw / 2, y: ry, s: "nothing", f: 12.5 });
        list.forEach((v, j) => chip(`q${i}c${j}`, v, cx + rw / 2 + (j - (list.length - 1) / 2) * gap, ry, r));
        L.push({ k: `q${i}s`, t: "text", x: cx + rw / 2, y: ry + ch / 2 + 13, s: `= ${i}`, f: 13, c: on ? "is-num is-strong is-ok" : "is-num" });
      });
      board.draw(L, instant);
      show([["sum", x], ["coins", f.list.length, over ? "is-ok" : ""], ["greedy", G.length]]);
      ui.setCaption(prove(f));
    }
    function prove(f) {
      const rest = RESTS[x % 5];
      return f.p === "first" ? `These coins have the sum ${x}. We'll replace some of them with **fewer coins** of the same sum, for as long as we can.`
        : f.p === "rest" ? `No further exchange is possible. ${rest.length ? `Besides the fives, only ${rest.length > 1 ? `the coins ${rest.join(" and ")} are` : `a ${rest[0]} is`} left, with the sum ${x % 5}.` : "There are only fives left."}`
          : f.p === "done" ? "In a best solution, no exchange is possible, so the coins besides the fives have a sum below 5. There's only one way to get each of these sums, and this is the one that the **greedy algorithm** finds."
            : ["Two coins with the value 1 can be replaced with a **2**.", "Three coins with the value 2 can be replaced with a **5 and a 1**.", "Two coins with the value 2 and one with the value 1 can be replaced with a **5**."][f.rule];
    }
    // Any coins with the sum x, but not the best ones.
    function mixed() {
      const out = [];
      for (let left = x; left;) { const v = left >= 5 && Math.random() < 0.12 ? 5 : left >= 2 && Math.random() < 0.55 ? 2 : 1; out.push(v); left -= v; }
      return out.sort((a, b) => b - a);
    }

    player = film(fig, pay(), 1000, draw, (f) => (f.table ? say : prove)(f));
    const go = () => { if (tab === "pay") swap(player, pay()); else { start = mixed(); replay(player, melt()); } };
    board.pick((key) => { if (tab !== "pay" || key[0] !== "h") return; x = +key.slice(1); slide.set(x); go(); });
    const tool = tools(ui);
    const sets = tool.toggle("Coins", SETS.map((q, i) => [String(i), q.join(" ")]), "0", (k) => { coins = SETS[+k]; go(); });
    const slide = tool.slider("Sum", { min: 1, max: MAX, value: 8 }, (v) => { x = v; go(); });
    const other = tool.button("Other coins", () => go());
    other.hidden = true;
    player.playWhenVisible();
  });

  /* ---------------------- three rules for choosing events, and why one of them always works */
  register("events", (fig) => {
    const small = narrow(fig), W = small ? 420 : 840, HOURS = 12, MOST = 9, X0 = small ? 58 : 122, X1 = small ? 390 : 746, HOUR = (X1 - X0) / HOURS, X = (h) => X0 + HOUR * h;
    const SIZE = { rules: small ? 422 : 366, why: small ? 306 : 326 };
    const EXAMPLES = { 1: [[1, 9], [2, 4], [3, 5], [4, 7], [6, 8], [7, 10]], 2: [[1, 5], [4, 6], [5, 9]], 3: [[0, 10], [1, 3], [4, 6], [7, 9]] };
    const RULES = {
      short: { name: "shortest first", head: "length", key: (e) => e.end - e.start, top: "the shortest event" },
      begin: { name: "begins first", head: "start", key: (e) => e.start, top: "the event that begins first" },
      end: { name: "ends first", head: "end", key: (e) => e.end, top: "the event that ends first" },
    }, ORDER = ["short", "begin", "end"];
    const ui = frame(fig, {
      title: "Three rules for choosing events",
      tabs: [["rules", "Three rules"], ["why", "Why the third one works"]], tab: "rules",
      onTab(key) {
        const on = key === "rules";
        tab = key;
        for (const el of [which.el, given.el, random, more]) el.hidden = !on;
        other.hidden = on;
        board.size(W, SIZE[key]);
        replay(player, on ? choose() : exchange());
      },
    });
    const board = new Board(ui, W, SIZE.rules, { min: small ? 0 : 600 }), show = facts(ui.stage);
    let tab = "rules", rule = "short", count = 0, order = null, events = make(EXAMPLES[1]), player = null;
    let pair = make([[1, 3], [2, 4], [0, 5], [3, 6], [5, 7], [7, 8], [7, 9], [2, 10], [8, 11], [10, 12]]);

    function make(list) { return list.map(([start, end]) => ({ id: count++, start, end })); }
    const name = (e) => `${e.start}–${e.end}`, meet = (p, q) => p.start < q.end && q.start < p.end, sorted = (list, key) => list.slice().sort((p, q) => key(p) - key(q));
    const listed = (list) => { const q = list.map(name); return q.length > 1 ? `${q.slice(0, -1).join(", ")} and ${q[q.length - 1]}` : q[0]; };

    // The greedy algorithm of a rule: it takes the first event that is left, and leaves out all events that overlap with it.
    function greedy(list, key) {
      const steps = [], out = new Set();
      for (const e of sorted(list, key)) {
        if (out.has(e.id)) continue;
        const gone = list.filter((q) => q !== e && !out.has(q.id) && meet(q, e));
        out.add(e.id);
        for (const q of gone) out.add(q.id);
        steps.push({ e, gone });
      }
      return steps;
    }
    // The largest number that is possible, from all subsets.
    function most(list) {
      let best = 0;
      for (let mask = 0; mask < 1 << list.length; mask++) {
        const some = list.filter((_, i) => (mask >> i) & 1);
        if (some.length > best && some.every((p, i) => some.every((q, j) => i >= j || !meet(p, q)))) best = some.length;
      }
      return best;
    }

    function choose() {
      const R = RULES[rule], steps = greedy(events, R.key), taken = [], out = [], F = [{ p: "start", taken: [], out: [], hold: 2.6 }, { p: "sort", taken: [], out: [], hold: 2 }];
      steps.forEach(({ e, gone }, i) => {
        taken.push(e);
        F.push({ p: "take", e, i, gone, taken: taken.slice(), out: out.slice(), hold: i ? 1.5 : 1.8 });
        out.push(...gone);
        if (gone.length) F.push({ p: "out", e, i, gone, taken: taken.slice(), out: out.slice(), hold: i ? 1.5 : 2 });
      });
      F.push({ p: "end", taken, out });
      const found = Object.fromEntries(ORDER.map((k) => [k, greedy(events, RULES[k].key).map((q) => q.e)])), best = most(events);
      return F.map((f) => ({ ...f, found, best }));
    }

    const hours = (L, top, bottom, y, dark = []) => { for (let h = 0; h <= HOURS; h++) L.push({ k: `g${h}`, t: "line", x: X(h), y: top, x2: X(h), y2: bottom, c: "is-hair is-grid" }, { k: `t${h}`, t: "text", x: X(h), y, s: String(h), f: 12, c: dark.includes(h) ? "is-strong is-cur" : "is-tick" }); };
    const bar = (k, e, y, h, more = {}) => ({ k, t: "cell", x: (X(e.start) + X(e.end)) / 2, y, w: HOUR * (e.end - e.start) - 3, h, r: Math.min(8, h / 2.6), s: h > 13 && 5.6 * name(e).length < HOUR * (e.end - e.start) - 4 ? name(e) : "", f: Math.max(10.5, Math.min(h > 22 ? 14 : 12.5, (HOUR * (e.end - e.start) - 6) / (0.6 * name(e).length))), g: 0, z: 0.2, time: 0.5, ease: "io", ...more });

    function draw(f, instant) {
      if (f.ours) { reason(f, instant); return; }
      const L = [], R = RULES[rule], n = events.length, LIST = small ? 216 : 212, TOP = 28, pitch = Math.min(36, LIST / n), h = Math.min(26, pitch - 5), y0 = TOP + (LIST - pitch * n) / 2;
      const rows = order || (f.p === "start" ? events : sorted(events, R.key)), at = new Map(rows.map((e, i) => [e.id, y0 + pitch * (i + 0.5)])), taken = new Set(f.taken.map((e) => e.id)), out = new Set(f.out.map((e) => e.id));
      hours(L, TOP - 4, TOP + LIST + 4, TOP + LIST + 17);
      // The time that is taken. Each event that crosses one of these bands overlaps with an event that we have.
      f.taken.forEach((e) => L.push({ k: `v${e.id}`, t: "area", x: X(e.start), y: TOP - 4, w: X(e.end) - X(e.start), h: LIST + 8, r: 6, c: "is-ok is-soft", start: [X(e.start), at.get(e.id), X(e.end) - X(e.start), 2] }));
      if (f.p !== "start") L.push({ k: "head", t: "text", x: X0 - 12, y: 12, a: "end", s: R.head, f: 13, c: "is-code is-strong" });
      for (const e of events) {
        const y = at.get(e.id), on = taken.has(e.id), off = out.has(e.id), now = f.p === "take" && f.e === e;
        L.push(bar(`e${e.id}`, e, y, h, { c: on ? "is-ok is-f" : "", g: now ? 0.3 : 0, z: on ? 0.4 : off ? 0 : 0.2, o: off ? 0.5 : 1 }));
        if (f.p !== "start") L.push({ k: `k${e.id}`, t: "text", x: X0 - 12, y, a: "end", s: String(R.key(e)), f: 14, c: on ? "is-num is-strong is-ok" : "is-num", o: off ? 0.6 : 1 });
      }
      // Below: what each of the rules finds. The row of the chosen rule fills up during the film.
      const S0 = TOP + LIST + (small ? 58 : 48), step = small ? 47 : 29;
      ORDER.forEach((k, i) => {
        const y = S0 + step * i, on = k === rule, list = on ? f.taken : f.found[k], full = !on || f.p === "end", good = list.length === f.best, c = full ? `is-strong ${good ? "is-ok" : "is-bad"}` : "is-strong";
        L.push({ k: `s${k}`, t: "area", x: X0 - 3, y: y - 13, w: X1 - X0 + 6, h: 26, r: 8, c: `is-pick ${on ? "is-cur" : ""}`, say: `the rule ${RULES[k].name}: ${plural(f.found[k].length, "event")}` });
        const say = { k: `n${k}`, t: "text", s: RULES[k].name, f: 14, c: on ? "is-strong is-cur" : "" }, num = { k: `c${k}`, t: "text", s: plural(list.length, "event"), f: 14, c };
        if (small) L.push({ ...say, x: X0, y: y - 22, a: "start" }, { ...num, x: X1, y: y - 22, a: "end" }); else L.push({ ...say, x: X0 - 12, y, a: "end" }, { ...num, x: X1 + 14, y, a: "start" });
        for (const e of list) L.push(bar(`${k}${e.id}`, e, y, 19, { c: on ? "is-ok is-f" : "is-ok", o: on ? 1 : 0.75, start: [(X(e.start) + X(e.end)) / 2, at.get(e.id), HOUR * (e.end - e.start) - 3, h] }));
      });
      // The ends of the bars can be moved, and each event has a cross that takes it away.
      for (const e of events) {
        const y = at.get(e.id), hh = Math.max(24, pitch);
        for (const [k, hour, does] of [["A", e.start, "begins"], ["B", e.end, "ends"]]) L.push({ k: `${k}${e.id}`, t: "area", x: X(hour) - (small ? 12 : 14) + (k === "A" ? 3 : -3), y: y - hh / 2, w: small ? 24 : 28, h: hh, c: "is-soft is-grab", o: 0.01, say: `the event ${name(e)} ${does} at ${hour}` });
        if (n > 2) L.push({ k: `X${e.id}`, t: "text", x: X1 + (small ? 17 : 22), y, s: "×", f: 16 }, { k: `R${e.id}`, t: "area", x: X1 + (small ? 6 : 10), y: y - hh / 2, w: 24, h: hh, r: 6, c: "is-pick is-line is-soft", o: 0.01, say: `remove the event ${name(e)}` });
      }
      board.draw(L, instant);
      const end = f.p === "end", found = f.taken.length;
      show([["found", found, end ? (found === f.best ? "is-ok" : "is-bad") : ""], ["possible", f.best]]);
      ui.setCaption(say(f));
    }
    // Taking an event and leaving out the ones that overlap with it are two steps with the same caption.
    function say(f) {
      if (f.ours) return because(f);
      const R = RULES[rule], found = f.taken.length;
      if (f.p === "start") return `We'd like to visit as many of these ${events.length} events as possible, without any overlaps.`;
      if (f.p === "sort") return `The events are sorted by their **${R.head}**, with ${R.top} at the top.`;
      if (f.p !== "end") return `${f.i ? `The next event that's still possible is ${name(f.e)}.` : `The first event in the list is ${name(f.e)}, so we **take it**.`}${f.gone.length ? ` This rules out ${listed(f.gone)}.` : ""}`;
      return found === f.best ? `The rule finds **${plural(found, "event")}**, and there's no better solution. ${rule === "end" ? "In fact, this rule always finds the largest number." : "With other events, however, it can find too few."} You can move the ends of the bars.`
        : `The rule finds only **${plural(found, "event")}**, although ${f.best} are possible. You can move the ends of the bars to see when each of the rules fails.`;
    }

    /* The exchange. The other solution takes the latest event each time, so it is as different from ours as possible. */
    function late(list) { return greedy(list, (e) => -e.start).map((q) => q.e).reverse(); }
    function exchange() {
      const ours = greedy(pair, RULES.end.key).map((q) => q.e), theirs = late(pair), F = [{ p: "two", row: theirs, done: 0, hold: 3.4 }];
      let row = theirs, free = 0, done = 0;
      ours.forEach((e, i) => {
        if (row[i] !== e) {
          F.push({ p: "mark", i, e, old: row[i], free, row, done, hold: i ? 2.4 : 3 });
          const old = row[i];
          row = row.map((q, j) => (j === i ? e : q));
          done += 1;
          F.push({ p: "swap", i, e, old, free, row, done, hold: i ? 1.6 : 2.6 });
        }
        free = e.end;
      });
      F.push({ p: "same", row, done });
      return F.map((f) => ({ ...f, ours, theirs }));
    }
    function reason(f, instant) {
      const L = [], list = sorted(pair, RULES.end.key), TOP = 14, pitch = small ? 15 : 16.5, y = new Map(list.map((e, i) => [e.id, TOP + pitch * (i + 0.5)]));
      const YA = small ? 200 : 222, YB = small ? 254 : 280, mine = new Set(f.ours.map((e) => e.id)), now = f.p === "mark" || f.p === "swap", theirs = new Set(f.theirs.map((e) => e.id));
      hours(L, TOP - 4, YB + 22, YB + 35, now ? [f.e.end] : []);
      for (const e of list) {
        const lit = now && f.e === e, gone = now && e.start < f.free, c = mine.has(e.id) ? "is-ok is-f" : theirs.has(e.id) ? "is-c0 is-f" : "";
        L.push(bar(`e${e.id}`, e, y.get(e.id), pitch - 4.5, { c, g: lit ? 0.3 : 0, z: lit ? 0.6 : 0.1, o: gone ? 0.25 : 1, s: "" }));
      }
      const label = (k, yy, text, n) => {
        if (small) text.split(" ").forEach((word, j) => L.push({ k: `${k}${j}`, t: "text", x: X0 - 8, y: yy - 8 + 16 * j, a: "end", s: word, f: 12.5, c: "is-strong" })); else L.push({ k, t: "text", x: X0 - 12, y: yy, a: "end", s: text, f: 14, c: "is-strong" });
        L.push({ k: `${k}n`, t: "text", x: X1 + (small ? 11 : 14), y: yy, a: "start", s: small ? String(n) : plural(n, "event"), f: 14, c: "is-strong" });
      };
      if (!small) L.push({ k: "le", t: "text", x: X0 - 12, y: TOP + pitch / 2, a: "end", s: "all events", f: 14 });
      label("la", YA, "best solution", f.row.length);
      label("lb", YB, "ends first", f.ours.length);
      for (const [k, yy] of [["ta", YA], ["tb", YB]]) L.push({ k, t: "area", x: X0 - 4, y: yy - 20, w: X1 - X0 + 8, h: 40, r: 10 });
      // The place that becomes free, because the new event ends earlier.
      if (f.p === "swap" && f.old.end > f.e.end) L.push({ k: "gap", t: "area", x: X(f.e.end) + 1, y: YA - 16, w: HOUR * (f.old.end - f.e.end) - 2, h: 32, r: 6, c: "is-ok is-line" });
      if (now) L.push({ k: "line", t: "line", x: X(f.e.end), y: y.get(f.e.id), x2: X(f.e.end), y2: YB + 20, c: "is-cur is-dash" });
      for (const e of f.ours) L.push(bar(`o${e.id}`, e, YB, 32, { c: "is-ok is-f", g: now && f.e === e ? 0.3 : 0 }));
      f.row.forEach((e, i) => { const own = mine.has(e.id), hot = f.p === "mark" && i === f.i; L.push(bar(`r${e.id}`, e, YA, 32, { c: `${own ? "is-ok" : "is-c0"} is-f${hot ? " is-thick" : ""}`, g: hot || (f.p === "swap" && i === f.i) ? 0.3 : 0, start: [(X(e.start) + X(e.end)) / 2, own ? YB : YA, HOUR * (e.end - e.start) - 3, 32] })); });
      board.draw(L, instant);
      show([["replaced", f.done], ["events in the upper row", f.row.length, f.p === "same" ? "is-ok" : ""]]);
      ui.setCaption(because(f));
    }
    function because(f) {
      return f.p === "two" ? "The upper row is **any solution** with as many events as possible. Step by step, we'll turn it into the solution of the rule “ends first”."
        : f.p === "mark" ? `Among ${f.i ? `the events that begin at ${f.free} or later` : "all of the events"}, ${name(f.e)} ends first. This means that it doesn't end later than ${name(f.old)}.`
          : f.p === "swap" ? `We can therefore put ${name(f.e)} in the place of ${name(f.old)}. ${f.i + 1 < f.row.length ? "The next event still fits, and the" : "The"} number of events stays the same.`
            : "Both rows are now the same, although the number of events has never changed. The rule “ends first” therefore finds **as many events as any best solution**.";
    }

    // Random events: up to `n` of them, each with a length of one to five hours.
    const one = () => { const length = 1 + Math.floor(Math.random() * 4.2), start = Math.floor(Math.random() * (HOURS - length + 1)); return [start, start + length]; };
    function fresh(n) { const list = []; while (list.length < n) { const e = one(); if (!list.some((q) => q[0] === e[0] && q[1] === e[1])) list.push(e); } return list; }

    player = film(fig, choose(), 1000, draw, say);
    const go = (own) => { if (own) given.set(""); more.disabled = events.length >= MOST; swap(player, choose()); };
    const pickRule = (k) => { rule = k; which.set(k); replay(player, choose()); };
    board.pick((key) => {
      if (tab !== "rules") return;
      if (key[0] === "R") { events = events.filter((e) => e.id !== +key.slice(1)); go(true); } else if (key[0] === "s") pickRule(key.slice(1));
    });
    // The list keeps its order while the reader moves an end. After that, the bars go to their new places.
    board.drag((key, x, _, phase) => {
      if (phase === "start") { player.pause(); order = player.i ? sorted(events, RULES[rule].key) : events; }
      const e = events.find((q) => q.id === +key.slice(1)), h = Math.round((x - X0) / HOUR);
      const next = key[0] === "A" ? { ...e, start: Math.max(0, Math.min(e.end - 1, h)) } : { ...e, end: Math.max(e.start + 1, Math.min(HOURS, h)) }, moved = next.start !== e.start || next.end !== e.end;
      if (moved) { events = events.map((q) => (q === e ? next : q)); order = order.map((q) => (q.id === e.id ? next : q)); }
      if (phase === "end") order = null;
      if (moved || phase === "end") go(moved || undefined);
    });
    const tool = tools(ui);
    const which = tool.toggle("Rule", ORDER.map((k) => [k, RULES[k].name]), "short", (k) => { rule = k; replay(player, choose()); });
    const given = tool.toggle("Example", [["1", "1"], ["2", "2"], ["3", "3"]], "1", (k) => { events = make(EXAMPLES[k]); more.disabled = false; replay(player, choose()); });
    const random = tool.button("Random events", () => { events = make(fresh(7)); go(true); });
    const more = tool.button("Add an event", () => { events = [...events, ...make([one()])]; go(true); });
    const other = tool.button("Other events", () => {
      for (let k = 0; k < 2000; k++) {
        const list = make(fresh(10)), a = greedy(list, RULES.end.key).map((q) => q.e), b = late(list);
        if (a.length === b.length && a.length > 2 && a.length < 6 && a.filter((e, i) => e !== b[i]).length > 1) { pair = list; break; }
      }
      replay(player, exchange());
    });
    other.hidden = true;
    player.playWhenVisible();
  });

  /* --------------------------------------- a sudoku: which square comes next, and what the masks say */
  register("sudoku", (fig) => {
    // The sudoku of the chapter, and ten more that were made in the way of the last exercise. Each of them has exactly one solution.
    const BOARDS = [
      ".7.8.....4.8..2..316....9...2..63......2.4......17..9...7....516..4..2.8.....1.3.", "..8..9..32....7.9.........4...1....8.3..5....6..3.....7..5..26.....7.14..62......",
      "..95.......2.6.7......4......73.8..29..2...3.1....54...8.4..16......1....7..2...9", "1....3....7..9..3....62......6....9..37...65..9.2.......5.6.4.33.8..12.5......8..",
      "7.....4.......1.....5.....66....53.81...9..65.5.3...7...376...28.6.4...34.......9", "..6....5.71..2..8...........65.8..1.4....67.....4..........312.52...4.788.1..2.46",
      ".4..1.....2.5..6.3....39..8..9..2.....2.....76..8..9.....74...2......5.425.9.....", "3...978...1....3...674..............1.9..5..2.4..7..3......42..6....2.8.7..53...1",
      "8.9....47.45.8......6..32.......469.....6....3....2..4.9..7....5.36.8.......5...3", "........9..1.73...56.........6..24.......85...32...6......9...4.8.2.7.1.2.7.3...6",
      "..3.9...2..13.2.7........49.7...8..66......8....7.....4.....5...8...9.1..5...64.7"];
    const small = narrow(fig), W = small ? 420 : 840, PITCH = 40, OX = small ? 25 : 16, OY = 12, X = (i) => OX + PITCH * ((i % 9) + 0.5) + 5 * Math.floor((i % 9) / 3), Y = (i) => OY + PITCH * (Math.floor(i / 9) + 0.5) + 5 * Math.floor(i / 27);
    const row = (i) => Math.floor(i / 9), column = (i) => i % 9, box = (i) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3), SPACE = "\u00a0", TONES = 14, COLS = 380;
    const ui = frame(fig, {
      title: "A program that solves a sudoku",
      tabs: [["search", "The search"], ["masks", "The masks"]], tab: "search",
      onTab(key) {
        const on = key === "search";
        tab = key;
        which.el.hidden = !on;
        clear.hidden = on;
        if (on) { chart(); replay(player, search()); } else { for (const q of [columns, ghost, curve0]) q.set({ ends: [], kind: [] }); swap(player, [{ p: "masks" }]); }
      },
    });
    const board = new Board(ui, W, small ? 612 : 394, { min: small ? 0 : 600 }), show = facts(ui.stage);
    let tab = "search", rule = "few", number = 0, text = BOARDS[0], runs = null, player = null, chosen = 0, mine = Array(81).fill(0), clash = null;

    /* The board with its masks, as in the class of the chapter: the bit d of a mask is 1 if the digit d is already there. */
    function state(all, own) {
      const digit = [...all].map((c, i) => (c === "." ? (own ? own[i] : 0) : +c)), rows = Array(9).fill(0), columns = Array(9).fill(0), boxes = Array(9).fill(0);
      const flip = (i, d) => { rows[row(i)] ^= 1 << d; columns[column(i)] ^= 1 << d; boxes[box(i)] ^= 1 << d; };
      digit.forEach((d, i) => { if (d) flip(i, d); });
      return { digit, flip, rows, columns, boxes, options: (i) => ~(rows[row(i)] | columns[column(i)] | boxes[box(i)]) & 0b1111111110 };
    }
    const popcount = (mask) => { let n = 0; for (let m = mask; m; m &= m - 1) n += 1; return n; }, digits = (mask) => range(9, (i) => i + 1).filter((d) => (mask >> d) & 1);

    // The function `solve` of the chapter. each(written, path) sees the board after each digit; the path has the squares in their order.
    function solve(way, each) {
      const S = state(text), path = [];
      let written = 0;
      const go = () => {
        let best = -1, fewest = 10;
        for (let i = 0; i < 81; i++) {
          if (S.digit[i]) continue;
          const n = popcount(S.options(i));
          if (n < fewest) { best = i; fewest = n; }
          if (way === "first") break;
        }
        if (fewest === 10) return true;
        const possible = S.options(best);
        for (let d = 1; d <= 9; d++) {
          if (!((possible >> d) & 1)) continue;
          S.digit[best] = d;
          S.flip(best, d);
          written += 1;
          path.push([best, d, possible]);
          if (each) each(written, path, S);
          if (go()) return true;
          path.pop();
          S.digit[best] = 0;
          S.flip(best, d);
        }
        return false;
      };
      go();
      return written;
    }
    // Is there an empty square without a possible digit? With the rule "first empty square", at least four other empty squares have to come before it.
    const stuck = (S, way) => { const empty = range(81).filter((i) => !S.digit[i]); return empty.findIndex((i) => !S.options(i)) >= (way === "few" ? 0 : 4); };

    /* Both rules run to the end. We keep the lowest and the highest number of filled squares for each part of the time,
       and the boards that the film shows. */
    function measure() {
      const empty = [...text].filter((c) => c === ".").length;
      runs = { empty, most: 1 };
      for (const way of ["few", "first"]) {
        const total = solve(way), low = [], high = [], frames = [], want = new Set(range(Math.min(total, 14), (i) => i + 1)), many = Math.min(total, way === "few" ? 190 : 150);
        for (let j = 0; j <= many; j++) want.add(Math.max(1, Math.round((j * total) / many)));
        let dead = null;               // the first such moment, and the number of digits that are written before the wrong one is taken back
        solve(way, (k, path, S) => {
          const c = Math.min(COLS - 1, Math.floor(((k - 1) * COLS) / total)), n = path.length;
          runs.most = Math.max(runs.most, popcount(path[n - 1][2]));
          low[c] = Math.min(low[c] ?? n, n);
          high[c] = Math.max(high[c] ?? n, n);
          if (dead && !dead.done && n <= dead.level) { dead.done = true; dead.lost = k - dead.k - 1; }
          const first = !dead && stuck(S, way);
          if (first) dead = { k, level: n, lost: 0 };
          if (want.has(k) || first) frames.push({ k, path: path.slice(), dead: first && dead });
        });
        runs[way] = { total, low, high, frames };
      }
    }
    const tones = range(TONES, (i) => ramp(i / (TONES - 1))), tone = (level) => Math.min(TONES - 1, Math.floor((level * TONES) / runs.empty));

    // Two drawings beside the board: the choices that led to it, and the number of filled squares over the time.
    const PX = small ? 30 : 440, PW = small ? 362 : 386, DOTS = small ? [418, 64] : [34, 84], LINE = small ? [518, 64] : [176, 164];
    const wide = small ? 4.4 : 4.8, columns = new Lines(board, [...tones.map((c) => [c, wide]), ["color-mix(in srgb, var(--vz-bad) 62%, var(--fig))", wide], ["color-mix(in srgb, var(--vz-c7) 45%, var(--fig))", wide]]);
    const ghost = new Lines(board, [["color-mix(in srgb, var(--vz-c7) 26%, var(--fig))", 1.4]]), curve0 = new Lines(board, tones.map((c) => [c, 1.7]), { fade: 0.5, light: 0.7 });
    const atTime = (k) => PX + (PW * k) / runs[rule].total, atLevel = (n) => LINE[0] + LINE[1] * (1 - n / runs.empty);
    function chart() {
      const { total, low, high } = runs[rule], ends = [], kind = [], from = [], to = [], few = total < COLS;
      let last = 0;
      for (let c = 0; c < COLS; c++) {
        if (low[c] == null) continue;
        const k = few ? Math.floor((c * total) / COLS) + 1 : ((c + 1) * total) / COLS, a = few ? last : Math.min(low[c], last), b = few ? high[c] : Math.max(high[c], last);
        // A long line gets the colour of each height that it goes through.
        const parts = few ? [[atTime(k - 1), a, atTime(k), b]] : [[atTime(k), a, atTime(k), b]];
        for (const [x, p, x2, q] of parts) {
          const n = Math.max(1, Math.ceil(Math.abs(q - p) / 5));
          for (let j = 0; j < n; j++) {
            const u = j / n, v = (j + 1) / n, l0 = p + (q - p) * u, l1 = p + (q - p) * v;
            ends.push(x + (x2 - x) * u, atLevel(l0), x + (x2 - x) * v, atLevel(l1));
            kind.push(tone((l0 + l1) / 2));
            from.push((100 * (k - 1 + (few ? u : 0))) / total);
            to.push((100 * (k - 1 + (few ? v : 1))) / total);
          }
        }
        last = few ? high[c] : low[c] === high[c] ? high[c] : (low[c] + high[c]) / 2;
      }
      ghost.set({ ends: ends.slice(), kind: kind.map(() => 0) });       // the whole way, in a pale colour
      curve0.set({ ends, kind, from, to });
    }

    function search() {
      const { total, frames } = runs[rule], F = [{ p: "start", k: 0, path: [], hold: 34 }];
      let told = false;
      for (const f of frames) {
        const [i, d, possible] = f.path[f.path.length - 1];
        if (f.k <= 2) F.push({ p: "choose", k: f.k - 1, path: f.path.slice(0, -1), i, possible, first: f.k === 1, hold: f.k === 1 ? 32 : 14 });
        const step = { k: f.k, path: f.path, i, d, dead: f.dead }, stop = f.dead && !told;
        if (f.k <= 2) F.push({ ...step, p: "write", hold: f.k === 1 ? 28 : 12 });
        if (stop) F.push({ ...step, p: "dead", hold: 38 }); else if (f.k > 2) F.push({ ...step, p: "run", hold: f.k <= 8 ? 5 : f.k <= 14 ? 3 : 1 });
        if (stop) told = true;
      }
      F.push({ p: "end", k: total, path: frames[frames.length - 1].path });
      return F;
    }

    const small3 = (mask, r) => range(3, (j) => (((mask >> (3 * r + j + 1)) & 1) ? String(3 * r + j + 1) : SPACE)).join(SPACE);
    // The small digits of an empty square: the ones that are still possible.
    function marks(L, i, mask, strong = false) {
      for (let r = 0; r < 3; r++) { const s = small3(mask, r); if (s.trim()) L.push({ k: `q${i}-${r}`, t: "text", x: X(i), y: Y(i) + 11 * (r - 1), s, f: 10.5, c: `is-code${strong ? " is-strong" : ""}` }); }
    }
    function boxes(L) { for (let b = 0; b < 9; b++) { const i = Math.floor(b / 3) * 27 + (b % 3) * 3; L.push({ k: `b${b}`, t: "area", x: X(i) - 21, y: Y(i) - 21, w: 3 * PITCH + 2, h: 3 * PITCH + 2, r: 10 }); } }

    function draw(f, instant) {
      if (f.p === "masks") { masks(instant); return; }
      const L = [], S = state(text), E = runs.empty, { total } = runs[rule], n = f.path.length, at = new Map(f.path.map(([i, d], level) => [i, [d, level]]));
      f.path.forEach(([i, d]) => { S.digit[i] = d; S.flip(i, d); });
      boxes(L);
      for (let i = 0; i < 81; i++) {
        const own = at.get(i), cell = { k: `s${i}`, t: "cell", x: X(i), y: Y(i), w: 37, h: 37, r: 7, g: 0, z: 0.15 };
        if (text[i] !== ".") L.push({ ...cell, s: text[i], f: 20, c: "" });
        else if (own) L.push({ ...cell, s: String(own[0]), f: 20, v: own[1] / (E - 1), g: f.p !== "end" && own[1] === n - 1 ? 0.3 : 0, z: 0.35 });
        else {
          const mask = S.options(i), here = f.p === "choose" && f.i === i;
          L.push({ ...cell, c: here ? "is-cur is-thick" : mask ? "is-slot" : "is-bad is-thick", g: here ? 0.3 : mask ? 0 : 0.2 });
          marks(L, i, mask, here);
        }
      }
      // The choices on the way to this board. Each column has the digits that were possible in its square.
      const ends = [], kind = [], up = DOTS[1] / runs.most;
      f.path.forEach(([, d, possible], level) => digits(possible).forEach((q, j) => {
        const x = PX + (PW * (level + 0.5)) / E, y = DOTS[0] + DOTS[1] - up * j - wide / 2;
        ends.push(x, y, x, y - up + wide + 2);
        kind.push(q === d ? tone(level) : q < d ? TONES : TONES + 1);
      }));
      columns.set({ ends, kind });
      const base = DOTS[0] + DOTS[1] + 3, low = LINE[0] + LINE[1];
      L.push({ k: "t1", t: "text", x: PX - (small ? 5 : 0), y: DOTS[0] - 14, a: "start", s: "possible digits at each choice", f: 13, c: "is-strong" }, { k: "a1", t: "line", x: PX, y: base, x2: PX + PW, y2: base, c: "is-axis" });
      let edge = PX + PW;
      for (const [name, c] of [["not tried", "is-c7"], ["tried", "is-bad"]]) {
        const len = 6.5 * name.length;
        L.push({ k: `n${name}`, t: "text", x: edge, y: DOTS[0] - 14, a: "end", s: name, f: 12 }, { k: `i${name}`, t: "line", x: edge - len - 7, y: DOTS[0] - 18.5, x2: edge - len - 7, y2: DOTS[0] - 9.5, c: `${c} is-wide`, g: 0 });
        edge -= len + 26;
      }
      L.push({ k: "t2", t: "text", x: PX - (small ? 5 : 0), y: LINE[0] - 14, a: "start", s: "filled squares", f: 13, c: "is-strong" }, { k: "a2", t: "line", x: PX, y: low, x2: PX + PW, y2: low, c: "is-axis" }, { k: "a3", t: "line", x: PX, y: LINE[0], x2: PX + PW, y2: LINE[0], c: "is-hair is-grid" });
      L.push({ k: "y0", t: "text", x: PX - 7, y: low, a: "end", s: "0", f: 11, c: "is-tick" }, { k: "y1", t: "text", x: PX - 7, y: LINE[0], a: "end", s: String(E), f: 11, c: "is-tick" }, { k: "x1", t: "text", x: PX + PW, y: low + 14, a: "end", s: `${comma(total)} digits written`, f: 12 });
      if (f.k) L.push({ k: "head", t: "dot", x: atTime(f.k), y: atLevel(n), r: 5, c: "is-cur is-f", g: 0.3, z: 0.5, time: 0.12, ease: "lin", start: [PX, low] });
      board.draw(L, instant);
      board.clock((100 * f.k) / total + (f.p === "end" ? 3 : 0), instant ? 0 : 0.12);
      show([["digits written", comma(f.k)], ["taken back", comma(f.k - n)], ["with the other rule", comma(runs[rule === "few" ? "first" : "few"].total)]]);
      ui.setCaption(tell(f));
    }
    const listed = (list) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : String(list[0]));
    function tell(f) {
      if (f.p === "masks") return null;
      const few = rule === "few", n = f.possible ? popcount(f.possible) : 0, other = comma(runs[few ? "first" : "few"].total);
      if (f.p === "start") return `In this sudoku, ${81 - runs.empty} digits are given. The small digits in an empty square are the ones that are **still possible** there.`;
      if (f.p === "choose") return few ? (n === 1 ? "The program chooses the square with the fewest possible digits. Here there's only **one**, which leaves nothing to guess." : `Now every empty square has at least **${n}** possible digits, so the program has to try them.`) : `The program chooses the first empty square, from left to right and from top to bottom. There, **${n === 1 ? "one digit is" : `${n} digits are`}** possible.`;
      if (f.p === "write") return `It writes ${popcount(f.path[f.path.length - 1][2]) > 1 ? "the smallest one," : "the digit"} ${f.d}, which is then no longer possible in the same row, column and box.`;
      if (f.p === "dead") return few ? "The red square has **no possible digit** left, which means that one of the digits is wrong. The program takes back the last one and tries another." : `The red square has **no possible digit** left, so the last digit must be wrong. The program only notices this when it gets there, ${plural(f.dead.lost, "digit")} later.`;
      if (f.p === "run") return "The colours show the order in which the squares were filled. Digits that don't lead to a solution are taken back.";
      return few ? `The sudoku is solved, and the program has written **${comma(f.k)} digits** on the way. By always taking the first empty square, it would have written ${other}.` : `The sudoku is solved, but the program has written **${comma(f.k)} digits** on the way. By always taking the square with the fewest possible digits, it would have got by with ${other}.`;
    }

    /* The three masks of one square. The reader can write digits, and the ones that aren't possible show why. */
    const TINT = ["is-c0", "is-c1", "is-c3"], BX = small ? 132 : 540, BY = small ? 412 : 62, BIT = small ? 28 : 31, DOWN = small ? 34 : 50, bx = (b) => BX + (9 - b) * BIT;
    function masks(instant) {
      const L = [], S = state(text, mine), i = chosen, given = text[i] !== ".", own = given ? 0 : mine[i], done = S.digit.every((d) => d), of = [row, column, box], X9 = 9 * PITCH + 10;
      if (own) S.flip(i, own);                     // the masks without the digit of this square
      const three = [S.rows[row(i)], S.columns[column(i)], S.boxes[box(i)]], all = three[0] | three[1] | three[2], can = given ? 0 : ~all & 0b1111111110;
      boxes(L);
      L.push({ k: "h0", t: "area", x: OX - 1, y: Y(i) - 21, w: X9 + 2, h: 42, r: 10, c: "is-c0" }, { k: "h1", t: "area", x: X(i) - 21, y: OY - 1, w: 42, h: X9 + 2, r: 10, c: "is-c1" });
      const b0 = Math.floor(box(i) / 3) * 27 + (box(i) % 3) * 3;
      L.push({ k: "h2", t: "area", x: X(b0) - 22, y: Y(b0) - 22, w: 3 * PITCH + 4, h: 3 * PITCH + 4, r: 11, c: "is-c3" });
      for (let j = 0; j < 81; j++) {
        const on = j === i, d = S.digit[j], mask = d ? 0 : S.options(j), hit = clash && clash.where.includes(j);
        L.push({ k: `s${j}`, t: "cell", x: X(j), y: Y(j), w: 37, h: 37, r: 7, s: d ? String(d) : "", f: 20, c: `is-pick ${hit ? "is-bad is-f" : on ? "is-cur is-thick" : text[j] !== "." ? "" : d ? "is-c5" : mask ? "is-slot" : "is-bad"}`, g: hit || on ? 0.3 : 0, z: 0.2, say: `row ${row(j) + 1}, column ${column(j) + 1}: ${d || "empty"}` });
        if (!d) marks(L, j, j === i ? can : mask, on);
      }
      const labels = ["row", "column", "box"], side = BX - (small ? 24 : 28), y = (r) => BY + 34 + DOWN * r;
      L.push({ k: "hd", t: "text", x: side, y: BY, a: "end", s: "digit", f: 14 });
      for (let b = 0; b < 10; b++) L.push({ k: `hd${b}`, t: "text", x: bx(b), y: BY, s: String(b), f: 13.5, c: b ? "is-num" : "is-tick" });
      labels.forEach((name, r) => {
        L.push({ k: `l${r}`, t: "text", x: side, y: y(r), a: "end", s: name, f: 14, c: `is-strong ${TINT[r]}` });
        for (let b = 0; b < 10; b++) {
          const one = (three[r] >> b) & 1, from = one && range(81).find((j) => S.digit[j] === b && of[r](j) === of[r](i) && j !== i), hit = clash && clash.d === b && one;
          L.push({ k: one ? `m${i}-${r}-${b}` : `z${r}-${b}`, t: "cell", x: bx(b), y: y(r), w: BIT - 5, h: small ? 25 : 30, r: 6, s: one ? "1" : "0", f: 14, c: one ? `${hit ? "is-bad" : TINT[r]} is-f` : "is-slot", g: hit ? 0.3 : 0, z: one ? 0.4 : 0, ...(one && from >= 0 ? { start: [X(from), Y(from), 37, 37], time: 0.5, ease: "io" } : {}) });
        }
      });
      // All three together, and the digits that are in none of them.
      L.push({ k: "sum", t: "line", x: bx(9) - BIT / 2, y: y(2.5), x2: bx(0) + BIT / 2, y2: y(2.5), c: "is-axis" }, { k: "l3", t: "text", x: side, y: y(3), a: "end", s: "together", f: 14, c: "is-strong" }, { k: "l4", t: "text", x: side, y: y(4), a: "end", s: "possible", f: 14, c: "is-strong is-ok" });
      for (let b = 0; b < 10; b++) {
        const one = (all >> b) & 1, ok = (can >> b) & 1;
        L.push({ k: `o${b}`, t: "cell", x: bx(b), y: y(3), w: BIT - 5, h: small ? 25 : 30, r: 6, s: String(one), f: 14, c: one ? "is-c7 is-f" : "is-slot", z: one ? 0.4 : 0, g: 0 });
        if (b) L.push({ k: `p${b}`, t: "cell", x: bx(b), y: y(4), w: BIT - 5, h: small ? 27 : 32, r: 6, s: ok ? String(b) : "", f: 17, c: `is-pick ${own === b ? "is-cur is-f" : ok ? "is-ok is-f" : "is-slot"}`, z: ok ? 0.5 : 0, g: ok ? 0.12 : 0, say: `${b}: ${own === b ? "written" : ok ? "possible" : "not possible"}` });
      }
      board.draw(L, instant);
      const list = digits(can), left = S.digit.filter((d) => !d).length;
      show([["possible here", given ? "–" : list.length, !given && !list.length ? "is-bad" : ""], ["empty squares", left, left ? "" : "is-ok"]]);
      ui.setCaption(clash ? `There's already a **${clash.d}** in ${listed(clash.why.map((w) => `this ${w}`))}, which rules it out here.`
        : done ? "The sudoku is **solved**. Every digit appears once in every row, in every column and in every box."
          : given ? "This digit was given from the start. You can only fill the empty squares."
            : own ? `You've written a **${own}** here. To take it back, click on it again ${small ? "in the last row" : "on the right"}.`
              : list.length ? `The digits that aren't in any of the three masks are possible here: **${listed(list)}**. You can click on one of them, or type it.` : "No digit is possible in this square, which means that at least one of your digits is **wrong**.");
    }
    function choose(i) { chosen = i; clash = null; masks(false); }
    function write(d) {
      const S = state(text, mine), i = chosen;
      clash = null;
      if (text[i] !== ".") { masks(false); return; }
      if (mine[i]) { S.flip(i, mine[i]); }
      if (!d || mine[i] === d) mine[i] = 0;
      else if ((S.options(i) >> d) & 1) mine[i] = d;
      else {
        const same = [[row, "row"], [column, "column"], [box, "box"]].filter(([of]) => range(81).some((j) => j !== i && S.digit[j] === d && of(j) === of(i)));
        clash = { d, why: same.map((q) => q[1]), where: range(81).filter((j) => j !== i && S.digit[j] === d && same.some(([of]) => of(j) === of(i))) };
      }
      masks(false);
    }
    board.pick((key) => { if (tab !== "masks") return; if (key[0] === "s") choose(+key.slice(1)); else if (key[0] === "p") write(+key.slice(1)); });
    board.hover((key) => { if (tab === "masks" && board.chosen && key[0] === "s") choose(+key.slice(1)); });
    fig.addEventListener("keydown", (e) => {
      if (tab !== "masks" || e.ctrlKey || e.metaKey || e.altKey) return;
      const d = e.key >= "0" && e.key <= "9" && e.key.length === 1 ? +e.key : e.key === "Backspace" || e.key === "Delete" ? 0 : -1;
      if (d >= 0) { e.preventDefault(); write(d); }
    });

    function start(i) {
      number = i;
      text = BOARDS[i];
      mine = Array(81).fill(0);
      clash = null;
      chosen = [...text].indexOf(".");
      measure();
    }
    start(0);
    chart();
    player = film(fig, search(), 95, draw, tell);
    const tool = tools(ui);
    const which = tool.toggle("Next square", [["few", "fewest digits"], ["first", "first empty"]], "few", (k) => { rule = k; chart(); replay(player, search()); });
    tool.button("New sudoku", () => { start((number + 1) % BOARDS.length); if (tab === "search") { chart(); replay(player, search()); } else masks(false); });
    const clear = tool.button("Clear my digits", () => { mine = Array(81).fill(0); clash = null; masks(false); });
    clear.hidden = true;
    player.playWhenVisible();
  });
})();
