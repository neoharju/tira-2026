/* Figures for Part V, chapter 39: the heap of glibc, an arena, size classes, the
   caches of two threads, empty spans and wasted bytes, the way of a page to the
   flash, group commit, the queue of an SSD, the two rings of io_uring, and a
   buffer pool that reads many pages at once.
   The figures run the algorithms of the chapter on small examples. What is a
   model and not a measurement says so in its caption. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame, reduced } = V;
  const { Board, Points, tools, rng, shuffle, facts, chart, curve, bracket, onView, plural, comma, range } = V.kit;

  /* Runs a list of steps, one after another. A new list stops the old one, and all
     steps that are left are done at once, so the state is always complete. */
  function script(draw) {
    let left = [], timer = 0;
    const finish = () => { clearTimeout(timer); const rest = left; left = []; rest.forEach((f) => f()); return rest.length; };
    const next = (ms) => { if (!left.length) return; left.shift()(); draw(false); timer = setTimeout(next, ms, ms); };
    return {
      run(steps, ms) { if (finish()) draw(true); left = steps; if (reduced.matches) { finish(); draw(true); } else next(ms); },
      finish() { if (finish()) draw(true); },
      get busy() { return left.length > 0; },
    };
  }

  /* ============================================ where is the memory after free? */
  register("malloc-heap", (fig) => {
    const W = 820, H = 306, U = 32, X0 = 34, Y = 90, BH = 56, YL = 230, CACHE = 3, KEEP = 2, GROW = 4, COUNT = 12, MAX = 23, B = 1008;
    let chunks, top, cache, name, say, moved;
    const ui = frame(fig, { title: "A heap that only shrinks at its end" });
    const board = new Board(ui, W, H, { min: 700 });
    const show = facts(ui.stage);
    const used = () => chunks.filter((c) => c.s === "used");
    const size = () => chunks.reduce((a, c) => a + c.n, 0) + top;

    // A small heap with the rules of glibc: first the list of the thread, then the smallest free chunk that is large enough, then the end of the heap.
    function malloc() {
      if (cache.length) { cache.pop().s = "used"; moved.cache++; return; }
      const free = chunks.filter((c) => c.s === "free").sort((a, b) => a.n - b.n)[0];
      if (free) {
        const at = chunks.indexOf(free);
        moved.bins++;
        if (free.n === 1) { free.s = "used"; return; }
        free.n--;
        chunks.splice(at, 0, { k: ++name, n: 1, s: "used" });
        return;
      }
      if (!top) { top += GROW; moved.grow += GROW; }
      top--;
      chunks.push({ k: ++name, n: 1, s: "used" });
    }
    function free(c) {
      if (cache.length < CACHE) { c.s = "cache"; cache.push(c); moved.cache++; return; }
      c.s = "free"; moved.bins++;
      let at = chunks.indexOf(c);
      if (chunks[at + 1] && chunks[at + 1].s === "free") c.n += chunks.splice(at + 1, 1)[0].n;
      if (at && chunks[at - 1].s === "free") { chunks[at - 1].n += c.n; chunks.splice(at, 1); c = chunks[--at]; }
      if (at < chunks.length - 1) return;
      top += c.n; chunks.pop();                       // it touches the free end of the heap
      if (top > KEEP) { moved.back += top - KEEP; top = KEEP; }
    }
    function reset() {
      chunks = []; cache = []; top = 0; name = 0; moved = { cache: 0, bins: 0, grow: 0, back: 0 };
      for (let i = 0; i < COUNT; i++) malloc();
      say = "The program uses 12 blocks of 1000 bytes. Click on a block to free it. (In this small model, the list of the thread has room for 3 chunks, and at most 2 chunks stay free at the end.)";
    }
    function draw(instant) {
      const list = [], total = size(), end = X0 + total * U, live = used(), lastUsed = live[live.length - 1];
      list.push({ k: "nh", t: "text", x: X0, y: Y - 46, s: "the heap", a: "start", c: "is-strong", f: 13.5 }, { k: "ns", t: "text", x: X0 + MAX * U, y: Y - 46, s: "memory of the system", a: "end", c: "", f: 12.5, o: total > MAX - 7 ? 0 : 1 });
      range(MAX).forEach((i) => list.push({ k: `g${i}`, t: "cell", x: X0 + (i + 0.5) * U, y: Y, w: U - 5, h: BH - 6, r: 6, c: "is-ghost bd-flat", o: 0.5 }));
      list.push({ k: "heap", t: "area", x: X0 - 3, y: Y - BH / 2 - 5, w: total * U + 6, h: BH + 10, r: 9, c: "is-c5" });
      let x = X0;
      const place = new Map();
      for (const c of chunks) {
        const w = c.n * U, mid = x + w / 2;
        place.set(c, mid);
        const tone = c.s === "used" ? "is-c5 is-pick" : c.s === "cache" ? "is-c1" : "is-c0";
        list.push({ k: `c${c.k}`, t: "cell", x: mid, y: Y, w: w - 3, h: BH, r: 6, s: c.s === "used" ? c.k : "", f: 12.5, c: `is-mono ${tone}`, o: c.s === "used" ? 1 : 0.8, g: 0, z: c.s === "used" ? 0.4 : 0.05 });
        list.push({ k: `h${c.k}`, t: "cell", x: x + 5.5, y: Y, w: 3.5, h: BH - 16, r: 1.5, c: `${tone.replace(" is-pick", "")} is-f is-thin bd-flat` });
        if (c.n > 1) list.push({ k: `s${c.k}`, t: "text", x: mid + 3, y: Y, s: `${comma(c.n * B)} bytes`, c: "is-c0", f: 12.5 });
        x += w;
      }
      if (top) list.push({ k: "top", t: "text", x: x + (top * U) / 2, y: Y, s: "free", c: "is-tick" });
      if (lastUsed) list.push({ k: "last", t: "text", x: place.get(lastUsed) + 11, y: Y + BH / 2 + 16, s: "the last block", c: "is-strong is-over", f: 11.5, a: "end" });
      list.push({ k: "start", t: "line", x: X0 - 5, y: Y - 40, x2: X0 - 5, y2: Y + 40, c: "is-bold is-axis" });
      list.push({ k: "end", t: "line", x: end + 5, y: Y - 40, x2: end + 5, y2: Y + 40, c: "is-cur is-bold" }, { k: "endt", t: "text", x: end + 13, y: Y - 40, s: "the end", a: "start", c: "is-cur" });
      // The two kinds of lists. Each entry points to its chunk.
      list.push({ k: "lt", t: "text", x: X0, y: YL + 34, s: "the list of the thread", a: "start", c: "is-c1", f: 13 }, { k: "lc", t: "text", x: X0 + 210, y: YL + 34, s: "the common lists", a: "start", c: "is-c0", f: 13 });
      range(CACHE).forEach((i) => list.push({ k: `ts${i}`, t: "cell", x: X0 + 24 + i * 54, y: YL, w: 48, h: 36, r: 8, c: "is-slot bd-flat" }));
      range(6).forEach((i) => list.push({ k: `cs${i}`, t: "cell", x: X0 + 210 + 45 + i * 96, y: YL, w: 90, h: 36, r: 8, c: "is-slot bd-flat" }));
      const entry = (c, lx, w, text, tone) => {
        const cx = place.get(c);
        list.push({ k: `a${c.k}`, t: "line", x: lx, y: YL - 19, x2: cx, y2: Y + BH / 2 + 3, q: [(lx + cx) / 2, YL - 58], c: tone, o: 0.75, head: 7, start: [cx, Y + BH / 2] });
        list.push({ k: `e${c.k}`, t: "cell", x: lx, y: YL, w, h: 32, r: 7, s: text, f: 12, c: `is-mono ${tone}`, start: [cx, Y], hop: 14, g: 0, z: 0.4 });
      };
      cache.forEach((c, i) => entry(c, X0 + 24 + i * 54, 46, comma(B), "is-c1"));
      chunks.filter((c) => c.s === "free").forEach((c, i) => entry(c, X0 + 210 + 45 + i * 96, 86, comma(c.n * B), "is-c0"));
      board.draw(list, instant);
      show([["the program uses", `${comma(live.length * 1000)} bytes`, "is-ok"], ["the process has", `${comma(total * B)} bytes`, total * B > 3 * live.length * 1000 + 3 * B ? "is-bad" : ""]]);
      ui.setCaption(play.busy ? `${say.now || ""}` : typeof say === "string" ? say : say.end());
    }
    const play = script(draw);
    const act = (now, list, end, ms = 130) => { moved = { cache: 0, bins: 0, grow: 0, back: 0 }; say = { now, end }; play.run(list, ms); };
    const freeAll = (keep, now, end) => { play.finish(); const list = used().filter(keep); act(now, list.length ? list.map((c) => () => free(c)) : [() => {}], end); };
    const T = tools(ui);
    T.button("Free all but the last", () => freeAll((_, i, a) => i < a.length - 1, "One `free` after another …", () => (used().length === 1 && size() > 6 ? `A single block is in use, and the heap **hasn't become shorter**, since memory can only go back at its end.${cache.length ? ` ${plural(cache.length, "chunk")} went to the list of the thread, and the others have merged into a large one.` : ""}` : "Only the last block is in use now.")), "is-primary");
    T.button("Free the last one", () => freeAll((_, i, a) => i === a.length - 1, "", () => (moved.back ? `Now the end of the heap is free, and glibc **gives ${comma(moved.back * B)} bytes back** to the system.${cache.length ? ` The ${plural(cache.length, "chunk")} in the list of the thread ${cache.length === 1 ? "stays" : "stay"} where ${cache.length === 1 ? "it is" : "they are"}.` : ""}` : moved.cache ? "This chunk went to the list of the thread. As far as the heap is concerned, it's **still in use**, and nothing goes back." : used().length ? "The heap gives nothing back, since only a little memory is free at its end." : "All blocks are free.")));
    T.button("Free every second one", () => freeAll((_, i) => i % 2 === 0, "One `free` after another …", () => (moved.back ? `The heap was able to give ${comma(moved.back * B)} bytes back.` : "**Nothing goes back** to the system. Every free chunk lies between two blocks in use and can't merge with another one. A request for 2000 bytes wouldn't fit into any of them.")));
    T.button("Allocate 12 blocks", () => {
      play.finish();
      const n = COUNT - used().length;
      if (!n) { say = "The program already has its 12 blocks. Free some of them first."; draw(true); return; }
      act("One `malloc` after another …", range(n, () => malloc), () => (moved.grow ? `The lists didn't contain enough chunks, and the heap had to **grow** by ${comma(moved.grow * B)} bytes.` : `The heap **didn't have to grow**. ${moved.cache ? `${plural(moved.cache, "block")} came from the list of the thread` : "No block came from the list of the thread"}, and ${moved.bins ? `${moved.bins} from the common lists` : "the others from the free end"}.`));
    });
    board.pick((k) => {
      play.finish();
      const c = chunks.find((q) => `c${q.k}` === k);
      if (!c || c.s !== "used") return;
      act("", [() => free(c)], () => (c.s === "cache" ? "This chunk went into the **list of the thread**, where the next `malloc` of the same size will find it." : moved.back ? `The chunk was at the **end of the heap**, and ${comma(moved.back * B)} bytes go back to the system.` : "The list of the thread is full, and this chunk went to the **common lists**. If one of its neighbours is free as well, the two of them merge."));
    });
    reset();
    draw(true);
  });

  /* ============================================ an arena */
  register("bump-arena", (fig) => {
    const W = 860, H = 452, N = 15, COLS = 13, ROWS = 7, HC = 28, HX = 26, HY = 238, AX = 468, AC = 23, AY = [252, 314, 376];
    const rand = rng(39), spots = shuffle(range(COLS * ROWS), rand), other = new Set(spots.slice(0, 48)), hole = spots.slice(48);
    let docs = 0, place, arena, calls, read, say, state = "empty";
    const ui = frame(fig, { title: "A document in the heap and in an arena" });
    const board = new Board(ui, W, H, { min: 740 });
    // The nodes in the order in which a parser builds them: a node, then everything below it.
    const order = [];
    (function visit(i, d) { if (i >= N) return; order.push({ i, d }); visit(2 * i + 1, d + 1); visit(2 * i + 2, d + 1); })(0, 0);
    const node = order.map(({ i, d }) => ({ x: 430 + (i + 1 - 2 ** d - (2 ** d - 1) / 2) * (420 / 2 ** d), y: 32 + d * 38, up: (i - 1) >> 1, i }));
    const rankOf = new Map(order.map(({ i }, r) => [i, r]));
    const heapAt = (p) => [HX + (p % COLS + 0.5) * HC, HY + (Math.floor(p / COLS) + 0.5) * HC];
    const arenaAt = (b, j) => [AX + (j + 0.5) * AC, AY[b]];
    const blockRow = (b) => Math.log2(b.size) - 2;
    function fresh() { place = []; arena = { blocks: [], at: 0 }; calls = { malloc: 0, free: 0, amalloc: 0, afree: 0 }; read = 0; }
    function build() {   // one node: a call of malloc on the left, a step of the pointer on the right
      const r = place.length;
      calls.malloc++;
      let b = arena.blocks[arena.blocks.length - 1];
      if (!b || arena.at === b.size) { b = { size: b ? 2 * b.size : 4 }; arena.blocks.push(b); arena.at = 0; calls.amalloc++; }
      place.push({ r, heap: hole[(docs * 7 + r * 5) % hole.length], b, j: arena.at++, alive: true });
    }
    function draw(instant) {
      const list = [];
      node.forEach((n, r) => { if (n.i) { const p = node[rankOf.get(n.up)]; list.push({ k: `t${r}`, t: "line", x: p.x, y: p.y, x2: n.x, y2: n.y, c: "", o: place[r] ? 0.9 : 0.3 }); } });
      node.forEach((n, r) => list.push({ k: `n${r}`, t: "dot", x: n.x, y: n.y, r: 11, s: r + 1, f: 10.5, c: place[r] && place[r].alive ? (read === r + 1 ? "is-on" : "") : "is-slot", ...(place[r] && place[r].alive ? { v: r / (N - 1) } : {}), g: read === r + 1 || (state === "build" && r === place.length - 1) ? 1 : 0, z: 0.3 }));
      list.push({ k: "nl", t: "text", x: HX, y: HY - 24, s: "new and delete", a: "start", c: "is-strong", f: 14 }, { k: "nr", t: "text", x: AX, y: HY - 24, s: "the arena", a: "start", c: "is-strong", f: 14 });
      list.push({ k: "cl", t: "text", x: HX + COLS * HC, y: HY - 24, s: `malloc ${calls.malloc}   free ${calls.free}`, a: "end", c: "is-num" }, { k: "cr", t: "text", x: AX + 16 * AC, y: HY - 24, s: `malloc ${calls.amalloc}   free ${calls.afree}`, a: "end", c: "is-num" });
      range(COLS * ROWS).forEach((p) => { const [x, y] = heapAt(p); list.push({ k: `h${p}`, t: "cell", x, y, w: HC - 4, h: HC - 4, r: 5, c: other.has(p) ? "is-c7 bd-flat" : "is-slot bd-flat", o: other.has(p) ? 0.55 : 1 }); });
      arena.blocks.forEach((b) => {
        const row = blockRow(b), y = AY[row];
        list.push({ k: `b${b.size}`, t: "area", x: AX - 4, y: y - 17, w: b.size * AC + 8, h: 34, r: 8, c: "is-c5" });
        range(b.size).forEach((j) => list.push({ k: `s${b.size}-${j}`, t: "cell", x: arenaAt(row, j)[0], y, w: AC - 4, h: 24, r: 4, c: "is-slot bd-flat" }));
      });
      const b = arena.blocks[arena.blocks.length - 1];
      if (b) { const row = blockRow(b), x = AX + arena.at * AC; list.push({ k: "at", t: "line", x, y: AY[row] + 38, x2: x, y2: AY[row] + 19, c: "is-cur is-bold", head: 8 }, { k: "att", t: "text", x: x + (arena.at > 10 ? -8 : 8), y: AY[row] + 32, s: "the next free byte", a: arena.at > 10 ? "end" : "start", c: "is-cur" }); }
      else [4, 8, 16].forEach((n, i) => list.push({ k: `b${n}`, t: "area", x: AX - 4, y: AY[i] - 17, w: n * AC + 8, h: 34, r: 8, c: "is-dash is-line", o: 0.5 }));
      // The way of the program when it reads the tree.
      for (let r = 1; r < read; r++) {
        const [x, y] = heapAt(place[r - 1].heap), [x2, y2] = heapAt(place[r].heap), a = place[r - 1], q = place[r], [ax, ay] = arenaAt(blockRow(a.b), a.j), [qx, qy] = arenaAt(blockRow(q.b), q.j);
        list.push({ k: `wl${r}`, t: "line", x, y, x2, y2, c: "is-cur", start: [x, y], o: r === read - 1 ? 1 : 0.55 }, { k: `wr${r}`, t: "line", x: ax, y: ay, x2: qx, y2: qy, c: "is-cur", start: [ax, ay], o: r === read - 1 ? 1 : 0.55 });
      }
      place.forEach((q, r) => {
        const [x, y] = heapAt(q.heap), [ax, ay] = arenaAt(blockRow(q.b), q.j), from = [node[r].x, node[r].y], now = (state === "build" && r === place.length - 1) || read === r + 1;
        if (q.alive) list.push({ k: `l${docs}-${r}`, t: "cell", x, y, w: HC - 5, h: HC - 5, r: 5, s: r + 1, f: 11, v: r / (N - 1), c: "is-mono", start: from, hop: 20, g: now ? 1 : 0, z: now ? 0.9 : 0.35 });
        if (q.kept !== false) list.push({ k: `a${docs}-${r}`, t: "cell", x: ax, y: ay, w: AC - 4, h: 25, r: 4, s: r + 1, f: 10.5, v: r / (N - 1), c: "is-mono", start: from, hop: 20, g: now ? 1 : 0, z: now ? 0.9 : 0.35 });
      });
      board.draw(list, instant);
      ui.setCaption(say);
    }
    const play = script(draw);
    const T = tools(ui);
    const doBuild = () => {
      play.finish();
      if (state === "built") throwAway(true);
      const again = docs > 0;
      docs++; place = []; read = 0; calls = { malloc: 0, free: 0, amalloc: 0, afree: 0 };
      state = "build"; say = "Every node requires a block. On the left, `malloc` finds a free place somewhere in the heap, while the arena on the right merely **moves its pointer** forward.";
      play.run([...range(N, () => build), () => { state = "built"; say = again && calls.amalloc === 0 ? "This time, the arena **didn't need any new block**, since its largest one has room for the whole document. On the left, there were 15 calls of `malloc` again." : `This took 15 calls of \`malloc\` on the left, and the nodes are spread over the heap. The arena took only ${calls.amalloc} blocks, each of them **twice as large** as the one before.`; }], 210);
    };
    const throwAway = (quick) => {
      if (state === "empty") return;
      read = 0;
      const right = () => { place.forEach((q) => { q.kept = false; }); calls.afree = arena.blocks.length - 1; arena.blocks = arena.blocks.slice(-1); arena.at = 0; };
      const steps = [() => { right(); say = "The arena is done after a **single step**. On the left, we must visit every node and call `free` for it."; }, ...range(N, (i) => () => { place[i].alive = false; calls.free++; })];
      steps.push(() => { state = "empty"; place = []; say = "Both documents are gone. On the left, this took **15 calls** of `free`. On the right, the pointer simply went back to the start, and the largest block stays for the next document."; });
      if (quick) { steps.forEach((f) => f()); return; }
      play.run(steps, 190);
    };
    T.button("Build a document", doBuild, "is-primary");
    T.button("Read it", () => {
      play.finish();
      if (state !== "built") { say = "There's no document. Build one first."; draw(true); return; }
      read = 0; say = "We read the nodes in the order of the tree. On the left, the next one can be anywhere in the heap. On the right, it directly follows the last one, often **in the same cache line**.";
      play.run(range(N, () => () => { read++; }), 230);
    });
    T.button("Throw it away", () => { play.finish(); if (state === "empty") { say = "There's no document. Build one first."; draw(true); return; } throwAway(); });
    fresh();
    range(N).forEach(build); docs = 1; state = "built";
    say = "This is the same document twice, in the heap and in an arena. The colours show the order in which its nodes were built.";
    draw(true);
  });

  /* ============================================ from an address to its span */
  register("size-class-span", (fig) => {
    const W = 872, H = 500, BIT = 18, BX = 150, BY = 52, RX = 26, RY = 176, RC = 25, SPAN = 37, SX = 476, SY = 176, SW = 46, SH = 45, CX = 262, CY = 408, CW = 9.4, CH = 8.4, N = 32, BLOCK = 2048, BASE = 0x2a400000;
    let used, list0, freshAt, picked, step = 3, apart = false, say;
    const ui = frame(fig, { title: "The size behind an address" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const spanAt = (i) => [RX + (i % 8 + 0.5) * RC, RY + (Math.floor(i / 8) + 0.5) * RC], blockAt = (b) => [SX + (b % 8 + 0.5) * SW, SY + (Math.floor(b / 8) + 0.5) * SH];
    // Some other spans of the region are in use, each one with another size of its blocks.
    const TONE = ["is-c2", "is-c3", "is-c6", "is-c0", "is-c4"], busy = new Map([1, 2, 3, 5, 6, 9, 10, 12, 13, 17, 18, 21, 22, 26, 29, 30, 33].map((i, j) => [i, TONE[(j * 7 + (j >> 1)) % 5]]));
    function reset() { list0 = [13, 5, 18, 9, 2]; freshAt = 24; used = new Set(range(freshAt).filter((b) => !list0.includes(b))); picked = 11; }
    const bitX = (i) => BX + i * BIT + (i > 9 ? 10 : 0) + (i > 15 ? 10 : 0) + BIT / 2;
    function draw(instant) {
      const list = [], address = BASE + SPAN * 65536 + picked * BLOCK, bits = address.toString(2).padStart(32, "0"), [bx, by] = blockAt(picked);
      const PART = [{ a: 0, b: 9, c: "is-c1", s: "the start of the region" }, { a: 10, b: 15, c: "is-c0", s: `span ${SPAN}` }, { a: 16, b: 31, c: "is-c5", s: `byte ${comma(picked * BLOCK)} of the span` }];
      list.push({ k: "p", t: "text", x: BX - 34, y: BY, s: "p", a: "end", c: "is-num", f: 16 }, { k: "dots", t: "text", x: BX - 12, y: BY, s: "…", c: "is-num" });
      [...bits].forEach((v, i) => { const q = PART.findIndex((r) => i <= r.b), on = step > q; list.push({ k: `b${i}`, t: "cell", x: bitX(i), y: BY, w: BIT - 2.5, h: 27, r: 4, s: v, f: 12, c: `is-mono ${on ? PART[q].c : ""}`, o: on || step === 0 ? 1 : 0.6, g: 0 }); });
      PART.forEach((q, i) => { if (step > i) list.push(...bracket(`br${i}`, bitX(q.a) - BIT / 2 + 2, bitX(q.b) + BIT / 2 - 2, BY - 22, q.s, { c: q.c, f: 12.5 })); });
      // The region with its 64 spans.
      list.push({ k: "region", t: "area", x: RX - 6, y: RY - 6, w: 8 * RC + 12, h: 8 * RC + 12, r: 10, c: step > 0 ? "is-c1" : "" }, { k: "nr", t: "text", x: RX - 4, y: RY - 20, s: "a region of 4 MB, 64 spans", a: "start", c: "is-strong", f: 12.5 });
      range(64).forEach((i) => {
        const [x, y] = spanAt(i), desc = i === 0 && !apart, me = i === SPAN;
        list.push({ k: `s${i}`, t: "cell", x, y, w: RC - 4, h: RC - 4, r: 4, c: me ? `is-c5 ${step > 1 ? "is-f" : ""}` : desc ? "is-c1" : busy.has(i) ? `${busy.get(i)} bd-flat` : "is-slot bd-flat", o: me || desc ? 1 : busy.has(i) ? 0.6 : 1, g: me && step === 2 ? 1 : 0, z: me ? 0.5 : 0.1 });
      });
      // The descriptions: together in span 0, or each at the start of its span.
      range(64).forEach((i) => {
        const [x, y] = spanAt(apart ? i : 0), dx = apart ? -RC / 2 + 5 : -8.4 + (i % 8) * 2.4, dy = apart ? -RC / 2 + 5 : -8.4 + Math.floor(i / 8) * 2.4, me = i === SPAN;
        list.push({ k: `d${i}`, t: "cell", x: x + dx, y: y + dy, w: apart ? 5 : 1.9, h: apart ? 5 : 1.9, r: 0.8, c: `${me ? "is-c0" : "is-c1"} is-f is-thin bd-flat`, z: me ? 0.7 : 0.2 });
      });
      // The description of our span.
      const [dx, dy] = spanAt(apart ? SPAN : 0), DX = 262, DY = RY - 6;
      list.push({ k: "card", t: "area", x: DX, y: DY, w: 176, h: 150, r: 12, c: step > 1 ? "is-c0" : "" }, { k: "cn", t: "text", x: DX + 14, y: DY + 20, s: `the description of span ${SPAN}`, a: "start", c: step > 1 ? "is-c0" : "is-strong", f: 12 });
      [["size of a block", comma(BLOCK)], ["blocks in use", used.size], ["first free block", list0.length ? list0[0] : "none"], ["first new block", freshAt < N ? freshAt : "none"]].forEach(([a, v], r) => list.push({ k: `ca${r}`, t: "text", x: DX + 14, y: DY + 50 + r * 26, s: a, a: "start", c: "" }, { k: `cv${r}`, t: "text", x: DX + 162, y: DY + 50 + r * 26, s: v, a: "end", c: "is-num" }));
      // The span itself.
      list.push({ k: "span", t: "area", x: SX - 6, y: SY - 6, w: 8 * SW + 12, h: 4 * SH + 12, r: 10, c: step > 2 ? "is-c5" : "" }, { k: "nsp", t: "text", x: SX - 4, y: SY - 20, s: `span ${SPAN}: 64 KB, 32 blocks`, a: "start", c: "is-strong", f: 12.5 });
      if (step > 2) list.push({ k: "w2", t: "line", x: (bitX(23) + bitX(24)) / 2, y: BY + 16, x2: bx, y2: by - SH / 2 + 1, q: [bx, BY + 60], c: "is-c5", head: 9, start: [(bitX(23) + bitX(24)) / 2, BY + 16] });
      range(N).forEach((b) => {
        const [x, y] = blockAt(b), isFree = list0.includes(b), isNew = b >= freshAt, me = b === picked && step > 2;
        list.push({ k: `k${b}`, t: "cell", x, y, w: SW - 5, h: SH - 6, r: 7, s: b, f: 12.5, c: `is-mono is-pick ${me ? "is-cur is-thick" : isFree ? "is-c2" : isNew ? "is-ghost" : "is-c5"}`, o: isNew && !me ? 0.65 : 1, g: me ? 1 : 0, z: me ? 0.8 : isFree || isNew ? 0.05 : 0.3 });
      });
      list0.forEach((b, i) => {
        const [x, y] = blockAt(b), px = x - SW / 2 + 9, py = y + SH / 2 - 11;
        list.push({ k: `f${b}`, t: "dot", x: px, y: py, r: 3.4, c: "is-c2 is-f bd-flat" });
        if (i + 1 < list0.length) { const [x2, y2] = blockAt(list0[i + 1]), down = Math.sign(y2 - y) || 1; list.push({ k: `n${b}`, t: "line", x: px, y: py, x2: x2 - 8, y2: y2 - down * 15, q: [(px + x2) / 2 + (y2 === y ? 0 : 14), (py + y2) / 2 + (y2 === y ? 24 : 0)], c: "is-c2", head: 7, start: [px, py] }); }
      });
      // The way from the three parts of the address.
      if (step > 0) list.push({ k: "w0", t: "line", x: bitX(4), y: BY + 16, x2: RX + 4 * RC, y2: RY - 32, q: [RX + 4 * RC, BY + 40], c: "is-c1", head: 9, start: [bitX(4), BY + 16] });
      if (step > 1) list.push({ k: "w1", t: "line", x: (bitX(12) + bitX(13)) / 2, y: BY + 16, x2: DX + 88, y2: DY - 5, q: [DX + 88, BY + 50], c: "is-c0", head: 9, start: [(bitX(12) + bitX(13)) / 2, BY + 16] }, { k: "w3", t: "line", x: dx + (apart ? -7 : 10), y: dy + (apart ? -8 : 2), x2: DX - 3, y2: DY + 24, q: [(dx + DX) / 2 + 10, dy - 6], c: "is-c0 is-dash", start: [dx, dy] });
      // The L1 cache: 64 sets with 8 places. Where do the 64 descriptions want to be?
      list.push({ k: "nl", t: "text", x: CX, y: CY - 17, s: "the L1 cache: 64 sets, each with room for 8 lines", a: "start", c: "is-strong", f: 12.5 });
      list.push({ k: "l1", t: "area", x: CX - 5, y: CY - 5, w: 64 * CW + 10, h: 8 * CH + 10, r: 7, c: "" });
      range(64).forEach((i) => { if (i % 8 === 0) list.push({ k: `v${i}`, t: "line", x: CX + i * CW, y: CY, x2: CX + i * CW, y2: CY + 8 * CH, c: "is-hair is-grid" }); });
      range(64).forEach((i) => {
        const [fx, fy] = spanAt(apart ? i : 0), fits = !apart || i >= 56, set = apart ? 0 : (2 * i) % 64, way = apart ? i - 56 : Math.floor(i / 32);
        const x = fits ? CX + (set + 0.5) * CW : CX - 104 + (i % 8) * 10.4, y = fits ? CY + (7.5 - way) * CH : CY + 5 + Math.floor(i / 8) * 9;
        list.push({ k: `l${apart ? "a" : "t"}${i}`, t: "cell", x, y, w: CW - 2, h: CH - 1.6, r: 1.6, c: `${fits ? (i === SPAN ? "is-c0" : "is-c1") : "is-bad"} is-f is-thin bd-flat`, start: [fx, fy], delay: instant ? 0 : i * 0.016, z: 0.3, o: fits ? 1 : 0.75 });
      });
      if (apart) list.push({ k: "no", t: "text", x: CX - 110, y: CY - 17, s: "56 have no place", a: "start", c: "is-bad", f: 12.5 }, { k: "set", t: "text", x: CX + 18, y: CY + 8 * CH + 16, s: "all of them want set 0", a: "start", c: "is-bad", f: 12.5 });
      else list.push({ k: "set", t: "text", x: CX, y: CY + 8 * CH + 16, s: "the 64 descriptions use 32 different sets, and all of them fit", a: "start", c: "is-ok", f: 12.5 });
      board.draw(list, instant);
      ui.setCaption(play.busy ? ["We have an address `p` and want to know the size of its block.", "The upper bits are the start of the **region**, since all regions begin at a multiple of 4 MB.", `The next 6 bits are the number of the **span**. Its description contains the size of the blocks: ${comma(BLOCK)} bytes.`, "The last 16 bits are the place **inside the span**."][step] : say);
    }
    const play = script(draw);
    const route = (end, last) => { play.finish(); say = end; step = 0; play.run([() => {}, () => { step = 1; }, () => { step = 2; }, () => { step = 3; }, ...(last ? [last] : [])], 700); };
    const T = tools(ui);
    T.button("Allocate a block", () => {
      play.finish();
      if (!list0.length && freshAt === N) { say = "The span is full, and the heap would take a new one now. Free a block first."; draw(true); return; }
      const old = list0.length > 0;
      picked = old ? list0.shift() : freshAt++; used.add(picked); step = 3;
      say = old ? `We take the first block of the list, which is block ${picked}. From now on, the description points to the **next free block**.` : `The list is empty, and we take block ${picked}, which **nobody has used** before.`;
      draw(false);
    }, "is-primary");
    T.button("Free this block", () => {
      if (!used.has(picked)) { play.finish(); say = `Block ${picked} is already free. Click on a blue block.`; draw(true); return; }
      const b = picked;
      route(`Block ${b} is now the first one of the list. Its first 8 bytes contain the **address of the next free block**.`, () => { used.delete(b); list0.unshift(b); });
    });
    T.toggle("The descriptions", [["together", "in the first span"], ["apart", "at the start of each span"]], "together", (k) => { play.finish(); apart = k === "apart"; say = apart ? "All descriptions begin at a multiple of 64 KB, and therefore belong to the **same set** of the L1 cache. Only 8 of the 64 can stay there." : "The descriptions are next to each other, one every 128 bytes. They belong to many different sets, and **all of them fit** into the L1 cache."; draw(false); });
    board.pick((k) => { const b = +k.slice(1); if (k[0] !== "k") return; picked = b; route(`The last 16 bits are the place **inside the span**. ${comma(b * BLOCK)} / ${comma(BLOCK)} = ${b}, which makes this block ${b}. ${used.has(b) ? "It's in use." : list0.includes(b) ? "It's free and waits in the list." : "Nobody has used it yet."}`); });
    reset();
    say = "The address `p` consists of three parts: the region, the span, and the place in the span. Click on a block to see its address.";
    draw(true);
    onView(fig, () => { if (!play.busy && picked === 11 && !apart) route("The last 16 bits are the place **inside the span**. We know the size now, although it isn't written in front of the block. Click on another block to see its address."); });
  });

  /* ============================================ when does a thread need the lock? */
  register("thread-caches", (fig) => {
    const W = 860, H = 424, M = 4, TX = [22, 452], TW = 386, PY = 70, MY = 168, HY = [320, 366], SHELF = 4, HOLD = 8, TONE = ["is-c5", "is-c0"];
    let two = true, prog, mags, common, calls, locks, visit, next, say;
    const ui = frame(fig, { title: "Two threads and their magazines" });
    const board = new Board(ui, W, H, { min: 760 });
    const show = facts(ui.stage);
    const other = (t) => 1 - t, name = (t) => `Thread ${t + 1}`;
    const magazine = (n, tone) => range(n, () => ({ k: ++next, tone }));   // `tone`: the thread whose core has the lines of the block
    function reset(cached = [[2, 0], [2, 0]], held = [2, 2]) {
      next = 0; calls = 0; locks = 0; visit = null;
      common = range(4, () => magazine(M, 7));
      mags = cached.map((q, t) => q.map((n) => magazine(n, t)));   // [the loaded one, the spare one]
      prog = held.map((n, t) => magazine(n, t));
    }
    const takeOne = () => { const m = common.pop() || magazine(M, 7); locks++; return m; };
    const giveOne = (m) => { if (!m.length) return false; common.unshift(m); locks++; return true; };
    function allocate(t) {
      calls++; visit = null;
      const q = mags[t];
      let how = "It comes from the magazine in use.";
      if (!q[0].length) {
        if (two && q[1].length) { [q[0], q[1]] = [q[1], []]; how = "The magazine in use was empty, and the thread **changed to the other one**."; }
        else { q[0] = takeOne(); visit = t; how = `${two ? "Both magazines were" : "The magazine was"} empty, and the thread **took the lock** to get ${M} blocks from the common heap.`; }
      }
      const b = q[0].pop(), far = b.tone === other(t);
      b.tone = t; prog[t].push(b);
      return `${name(t)} allocates a block. ${how}${far ? " (Its lines are still in the cache of the other core.)" : ""}`;
    }
    function free(t) {
      calls++; visit = null;
      const q = mags[t], b = prog[t].shift();
      let how = "It goes into the magazine in use.";
      if (q[0].length === M) {
        if (two) { const gave = giveOne(q[1]); if (gave) visit = t; [q[0], q[1]] = [[], q[0]]; how = gave ? `Both magazines were full, and the thread **took the lock** to give one of them to the common heap.` : "The magazine in use was full, and the thread **changed to the other one**."; }
        else { giveOne(q[0]); q[0] = []; visit = t; how = `The magazine was full, and the thread **took the lock** to give its ${M} blocks to the common heap.`; }
      }
      b.tone = t; q[0].push(b);
      return `${name(t)} frees a block. ${how}`;
    }
    const slot = (t, m, i) => [TX[t] + 16 + (two ? m * 184 : 92) + 21 + i * 41, MY];
    function draw(instant) {
      const list = [], block = (b, x, y, more) => list.push({ k: `b${b.k}`, t: "cell", x, y, w: 35, h: 32, r: 7, s: b.k, f: 11.5, c: `is-mono ${b.tone < 2 ? TONE[b.tone] : ""} ${more || ""}`, hop: 10, g: 0, z: 0.5 });
      [0, 1].forEach((t) => {
        const x = TX[t];
        list.push({ k: `nt${t}`, t: "text", x: x + 2, y: 20, s: name(t).toLowerCase(), a: "start", c: `${TONE[t]} is-strong`, f: 14 }, { k: `np${t}`, t: "text", x: x + TW - 2, y: 20, s: "blocks in use", a: "end", c: "" });
        list.push({ k: `pa${t}`, t: "area", x, y: PY - 33, w: TW, h: 54, r: 12, c: TONE[t] });
        range(HOLD).forEach((i) => list.push({ k: `ps${t}-${i}`, t: "cell", x: x + 28 + i * 47, y: PY - 7, w: 38, h: 35, r: 8, c: "is-slot bd-flat" }));
        range(2).forEach((m) => {
          if (!two && m) return;
          const mx = x + (two ? m * 184 : 92) + 8;
          list.push({ k: `ma${t}-${m}`, t: "area", x: mx, y: MY - 27, w: 172, h: 54, r: 10, c: m ? "is-dash" : "is-cur" }, { k: `mn${t}-${m}`, t: "text", x: mx + 86, y: MY + 42, s: m ? "the other magazine" : "the magazine in use", c: m ? "" : "is-cur", f: 12 });
          range(M).forEach((i) => { const [sx, sy] = slot(t, m, i); list.push({ k: `ms${t}-${m}-${i}`, t: "cell", x: sx, y: sy, w: 37, h: 34, r: 7, c: "is-slot bd-flat" }); });
          mags[t][m].forEach((b, i) => block(b, ...slot(t, m, i)));
        });
        prog[t].forEach((b, i) => block(b, x + 28 + i * 47, PY - 7));
        list.push({ k: `up${t}`, t: "line", x: x + (two ? 80 : 172), y: MY - 32, x2: x + (two ? 80 : 172), y2: PY + 30, c: "", head: 8, o: 0.8 }, { k: `dn${t}`, t: "line", x: x + (two ? 112 : 204), y: PY + 30, x2: x + (two ? 112 : 204), y2: MY - 32, c: "", head: 8, o: 0.8 });
        list.push({ k: `upt${t}`, t: "text", x: x + (two ? 72 : 164), y: (MY + PY) / 2 - 1, s: "allocate", a: "end", c: "" }, { k: `dnt${t}`, t: "text", x: x + (two ? 120 : 212), y: (MY + PY) / 2 - 1, s: "free", a: "start", c: "" });
      });
      // The lock moves to the thread that needs it.
      const open = visit == null, lx = open ? W / 2 : TX[visit] + (visit ? 40 : TW - 40), ly = 246;
      if (!open) list.push({ k: "way", t: "line", x: TX[visit] + TW / 2, y: MY + 54, x2: TX[visit] + TW / 2, y2: HY[0] - 31, c: "is-bad is-bold", head: 10 });
      list.push({ k: "lock", t: "cell", x: lx, y: ly + 6, w: 34, h: 26, r: 6, c: `${open ? "" : "is-bad is-f is-on"}`, z: 0.8 });
      list.push({ k: "bow1", t: "line", x: lx - 9, y: ly - 6, x2: lx + (open ? 15 : 9), y2: ly - (open ? 14 : 6), q: [lx + (open ? -4 : 0), ly - (open ? 34 : 30)], c: open ? "is-bold" : "is-bad is-bold" });
      list.push({ k: "lt", t: "text", x: lx + (visit === 0 ? -28 : 28), y: ly + 6, s: open ? "the lock is free" : `${name(visit).toLowerCase()} has the lock`, a: visit === 0 ? "end" : "start", c: open ? "" : "is-bad is-strong" });
      list.push({ k: "heap", t: "area", x: TX[0], y: HY[0] - 26, w: W - 2 * TX[0], h: 98, r: 14, c: open ? "" : "is-bad" }, { k: "nh", t: "text", x: TX[0] + 2, y: HY[0] - 41, s: "the common heap", a: "start", c: "is-strong", f: 14 });
      range(8).forEach((j) => range(M).forEach((i) => list.push({ k: `hs${j}-${i}`, t: "cell", x: TX[0] + 40 + (j % SHELF) * 202 + i * 41, y: HY[Math.floor(j / SHELF)] - 1, w: 37, h: 34, r: 7, c: "is-slot bd-flat" })));
      common.slice(-8).reverse().forEach((m, j) => m.forEach((b, i) => block(b, TX[0] + 40 + (j % SHELF) * 202 + i * 41, HY[Math.floor(j / SHELF)] - 1)));
      board.draw(list, instant);
      const cached = mags.flat(2).length;
      show([["calls", calls], ["with the lock", calls ? `${locks} (${Math.round((100 * locks) / calls)} %)` : locks, locks * 4 > calls && calls > 4 ? "is-bad" : calls > 4 ? "is-ok" : ""], ["free blocks in the caches", cached]]);
      ui.setCaption(play.busy || !say.end ? say.now : say.end());
    }
    const play = script(draw);
    const single = (t, f) => {
      play.finish();
      if (f === allocate && prog[t].length === HOLD) say = { now: `${name(t)} already has ${HOLD} blocks. Free one of them first.` };
      else if (f === free && !prog[t].length) say = { now: `${name(t)} has no block that it could free.` };
      else say = { now: f(t) };
      draw(false);
    };
    const T = tools(ui);
    // Two calls of allocate and two calls of free in turn, for a cache that is full.
    T.button("The difficult case", () => {
      play.finish(); reset([[M, two ? M : 0], [2, 0]], [2, 2]);
      say = { now: `The ${two ? "magazines of thread 1 are" : "magazine of thread 1 is"} full. The program now frees two blocks, allocates two, frees two, and so on.` };
      draw(false);
      const steps = range(17, (i) => () => { (i % 4 === 3 || i % 4 === 0 ? free : allocate)(0); });
      say.end = () => (two ? `Thread 1 needed the lock **only ${locks === 1 ? "once" : `${locks} times`}** for ${calls} calls. Whenever a magazine is full or empty, the other one still has room or blocks for the next calls.` : `Thread 1 needed the lock **${locks} times** for ${calls} calls. Its magazine is constantly on the edge between full and empty, and every second call must go to the common heap.`);
      play.run([() => {}, ...steps], 620);
    }, "is-primary");
    T.button("Thread 2 frees what thread 1 allocates", () => {
      play.finish(); reset([[M, 0], [0, 0]], [0, 0]);
      say = { now: "Thread 1 allocates blocks and hands them over to thread 2, which frees them." };
      draw(false);
      const steps = range(24, () => [() => { allocate(0); }, () => { visit = null; prog[1].push(prog[0].pop()); }, () => { free(1); }]).flat();
      say.end = () => `The blocks go **round in a circle**: thread 2 gives its full magazines to the common heap, where thread 1 gets them again. Only ${locks} of the ${calls} calls needed the lock.`;
      play.run([() => {}, ...steps], 330);
    });
    [0, 1].forEach((t) => { T.button(`${name(t)}: allocate`, () => single(t, allocate)); T.button(`${name(t)}: free`, () => single(t, free)); });
    T.toggle("Magazines", [["two", "two for each thread"], ["one", "only one"]], "two", (k) => { play.finish(); two = k === "two"; reset(); say = { now: two ? "Every thread has two magazines again." : "Now every thread has a single magazine. Try the difficult case again." }; draw(false); });
    reset();
    say = { now: "Every thread keeps some free blocks in its magazines and only needs the lock when it goes to the common heap. (The colour of a block shows which core has its cache lines.)" };
    draw(true);
  });

  /* ============================================ which spans can go back? */
  register("span-fragmentation", (fig) => {
    const W = 872, H = 498, S = 24, SPAN = 65536, X0 = 26, Y0 = 34, GX = 103.5, GY = 74, SW = 96, SH = 60, CX = 64, CY = 312, CW = 400, CH = 122, BX = 560, BY = 330, BW = 286;
    const SIZES = [64, 112, 256, 512, 1024, 2048, 4096, 8192], name = (b) => (b < 1024 ? `${b} bytes` : `${b / 1024} KB`);
    let size = 112, k = 10, cloud, order, last = -1;
    const ui = frame(fig, { title: "Spans that could go back to the system" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const points = new Points(board, [X0, Y0, 8 * GX, 3 * GY], { palette: ["var(--vz-c5)", "color-mix(in srgb, var(--fg-faint) 34%, transparent)", "transparent"], size: 1, arc: 0 });
    // The slider is a scale for the blocks that are left: 100 %, 10 %, 1 % …
    const share = () => (k === 0 ? 0 : 1 - 10 ** (-k / 10)), percent = (f) => `${(100 * f).toFixed(f > 0.9985 ? 2 : f > 0.985 ? 1 : 0)} %`;
    function make() {   // each block has a random number: it is free as soon as the share is larger
      const rand = rng(size), per = Math.floor(SPAN / size), cols = Math.max(1, Math.round(Math.sqrt((per * (SW - 6)) / (SH - 6)))), rows = Math.ceil(per / cols);
      const cw = (SW - 6) / cols, ch = (SH - 6) / rows, n = per * S, x = new Float32Array(n), y = new Float32Array(n), u = new Float32Array(n), dot = new Float32Array(n).fill(Math.min(cw, ch) * 0.82);
      for (let s = 0; s < S; s++) for (let i = 0; i < per; i++) { const j = s * per + i; x[j] = ((s % 8) * GX + 3 + ((i % cols) + 0.5) * cw) / (8 * GX); y[j] = (Math.floor(s / 8) * GY + 3 + (Math.floor(i / cols) + 0.5) * ch) / (3 * GY); u[j] = rand(); }
      cloud = { per, n, x, y, u, dot };
      order = range(S, (s) => { let max = 0; for (let i = 0; i < per; i++) max = Math.max(max, u[s * per + i]); return max; });   // from which share on is the span empty?
    }
    function draw(instant) {
      const f = share(), { per, n, u } = cloud, list = [], empty = order.map((m) => m < f), gone = empty.filter(Boolean).length;
      let used = 0;
      const c = new Uint8Array(n);
      for (let i = 0; i < n; i++) { const on = u[i] >= f; used += on; c[i] = on ? 0 : empty[Math.floor(i / per)] ? 2 : 1; }
      points.set({ x: cloud.x, y: cloud.y, c, size: cloud.dot }, { instant: true });
      range(S).forEach((s) => list.push({ k: `s${s}`, t: "area", x: X0 + (s % 8) * GX, y: Y0 + Math.floor(s / 8) * GY, w: SW, h: SH, r: 8, c: empty[s] ? "is-dash is-line" : "is-c5", o: empty[s] ? 0.6 : 1 }));
      range(S).forEach((s) => { if (empty[s]) list.push({ k: `g${s}`, t: "text", x: X0 + (s % 8) * GX + SW / 2, y: Y0 + Math.floor(s / 8) * GY + SH / 2, s: "goes back", c: "is-ok", f: 12 }); });
      list.push({ k: "n", t: "text", x: X0, y: Y0 - 18, s: `24 spans of 64 KB, each with ${comma(per)} blocks`, a: "start", c: "is-strong", f: 13 });
      // The probability that a span is empty, for all sizes. The scale is the one of the slider.
      const X = (v) => CX + (v / 40) * CW, Y = (p) => CY + CH - p * CH, at = (v, b) => (1 - 10 ** (-v / 10)) ** Math.floor(SPAN / b);
      [0, 0.5, 1].forEach((p) => list.push({ k: `gy${p}`, t: "line", x: CX, y: Y(p), x2: CX + CW, y2: Y(p), c: p ? "is-hair is-grid" : "is-axis" }, { k: `ty${p}`, t: "text", x: CX - 9, y: Y(p), s: `${100 * p} %`, a: "end", c: "is-tick" }));
      [[0, "0 %"], [10, "90 %"], [20, "99 %"], [30, "99.9 %"], [40, "99.99 %"]].forEach(([v, s]) => list.push({ k: `tx${v}`, t: "text", x: X(v), y: CY + CH + 15, s, c: "is-tick" }));
      list.push({ k: "cn", t: "text", x: CX, y: CY - 20, s: "the probability that a span is empty", a: "start", c: "is-strong", f: 12.5 }, { k: "cx", t: "text", x: CX + CW, y: CY + CH + 34, s: "blocks that the program has freed", a: "end", f: 12 });
      SIZES.forEach((b) => list.push(...curve(`q${b}`, range(41, (v) => [X(v), Y(at(v, b))]), b === size ? "is-cur is-bold" : "is-hair", { o: b === size ? 1 : 0.55, g: b === size ? 0.3 : 0 })));
      const p = at(k, size);
      list.push({ k: "vl", t: "line", x: X(k), y: Y(0), x2: X(k), y2: Y(p), c: "is-cur is-dash" }, { k: "pt", t: "dot", x: X(k), y: Y(p), r: 6.5, c: "is-cur is-f is-on", z: 0.8 });
      // What the program uses, and what stays.
      const all = S * SPAN, bars = [["the program uses", used * size, "is-c5"], ["spans that have to stay", (S - gone) * SPAN, "is-c0"]];
      bars.forEach(([s, v, tone], i) => { const y = BY + i * 60; list.push({ k: `bn${i}`, t: "text", x: BX, y: y - 18, s, a: "start", c: "is-strong", f: 12.5 }, { k: `bv${i}`, t: "text", x: BX + BW, y: y - 18, s: `${comma(v / 1024)} KB`, a: "end", c: "is-num" }, { k: `bb${i}`, t: "area", x: BX, y: y - 6, w: BW, h: 18, r: 6, c: "is-soft" }, { k: `bf${i}`, t: "area", x: BX, y: y - 6, w: Math.max(1, (BW * v) / all), h: 18, r: 6, c: `${tone} bd-solid` }); });
      board.draw(list, instant);
      const kb = p > 0.001 ? `${(100 * p).toFixed(p > 0.1 ? 0 : 1)} %` : p === 0 ? "0 %" : "almost 0 %";
      ui.setCaption(k === 0 ? `The program uses all of its blocks of ${name(size)}. Let it free some of them, at random places.` : `The program has freed ${percent(f)} of its blocks, and ${gone === 0 ? "**none of the 24 spans** is empty" : gone === S ? "**all of the spans** are empty" : `**${gone} of the 24 spans** ${gone === 1 ? "is" : "are"} empty`}. For this, all ${comma(per)} blocks of a span must be free, which has a probability of ${kb}.`);
      last = gone;
    }
    const T = tools(ui);
    const S1 = T.slider("The program frees", { min: 0, max: 40, value: k, format: () => percent(share()) }, (v) => { k = v; S1.input.nextSibling.textContent = percent(share()); draw(false); });
    T.slider("Size of the blocks", { min: 0, max: SIZES.length - 1, value: SIZES.indexOf(size), format: (i) => name(SIZES[i]) }, (i) => { size = SIZES[i]; make(); draw(false); });
    make();
    draw(true);
  });

  /* ============================================ the best size classes */
  register("size-classes", (fig) => {
    const W = 860, H = 424, N = 56, X0 = 44, BW = 13.8, YB = 300, TALL = 236, GY = 374, GX = 200, GW = 520, UNIT = 16;
    // A histogram with some favourite sizes, in steps of 16 bytes.
    const rand = rng(4), PEAK = { 3: 60, 5: 100, 9: 38, 13: 74, 14: 30, 21: 88, 27: 26, 33: 52, 34: 20, 41: 34, 50: 44, 55: 16 };
    const count = range(N, (i) => (PEAK[i] || 0) + Math.round(rand() * 7 * Math.exp(-i / 60)) + 1);
    let lines = [8, 16, 32, 55], best = false, held = null;
    const ui = frame(fig, { title: "Size classes for one program" });
    const board = new Board(ui, W, H, { min: 740 });
    const X = (i) => X0 + (i + 0.5) * BW, name = (i) => comma((i + 1) * UNIT), up = (i) => lines.find((l) => l >= i);
    const asked = count.reduce((a, c, i) => a + c * (i + 1), 0);
    const cost = (list) => count.reduce((a, c, i) => a + c * (list.find((l) => l >= i) + 1), 0);
    // The dynamic program of the chapter: B(j, k) is the smallest number of bytes in blocks for the sizes up to j with k classes.
    function dynamic(k) {
      const sum = [0]; count.forEach((c) => sum.push(sum[sum.length - 1] + c));
      let row = range(N, (j) => (j + 1) * sum[j + 1]);
      const from = [];
      for (let m = 1; m < k; m++) {
        const now = [...row], f = range(N, () => -1);
        for (let j = 1; j < N; j++) for (let i = 0; i < j; i++) { const v = row[i] + (j + 1) * (sum[j + 1] - sum[i + 1]); if (v < now[j]) { now[j] = v; f[j] = i; } }
        from.unshift(f); row = now;
      }
      const list = [N - 1];
      for (const f of from) { const i = f[list[0]]; if (i < 0) break; list.unshift(i); }
      return list;
    }
    function draw(instant) {
      const list = [], total = cost(lines), waste = 1 - asked / total;
      list.push({ k: "yn", t: "text", x: X0, y: 20, s: "how often the program asks for each size", a: "start", c: "is-strong", f: 13 }, { k: "ax", t: "line", x: X0 - 4, y: YB, x2: X0 + N * BW + 4, y2: YB, c: "is-axis" });
      // Each bar throws a shadow up to its class: the width is the waste of one block, and the height is the number of blocks.
      count.forEach((c, i) => { const h = c * TALL / 104, l = up(i); if (l > i) list.push({ k: `w${i}`, t: "area", x: X(i) + BW / 2 - 2, y: YB - h, w: (l - i) * BW, h, r: 2, c: "is-bad bd-solid", o: PEAK[i] ? 0.24 : 0.12, g: 0 }); });
      count.forEach((c, i) => { const h = c * TALL / 104; list.push({ k: `b${i}`, t: "cell", x: X(i), y: YB - h / 2, w: BW - 4, h, r: 2.5, c: `${lines.includes(i) ? "is-ok" : "is-c5"} is-f is-thin bd-flat` }); });
      lines.forEach((l, j) => {
        const x = X(l) + BW / 2 - 1, end = l === N - 1;
        list.push({ k: `l${j}`, t: "line", x, y: 36, x2: x, y2: YB + 8, c: `is-cur is-bold`, g: held === j ? 0.8 : 0.2 }, { k: `h${j}`, t: "cell", x, y: YB + 18, w: 40, h: 22, r: 11, s: name(l), f: 11, c: `is-mono is-cur ${end ? "" : "is-grab"} ${held === j ? "is-f is-on" : ""}`, z: 0.7, g: held === j ? 1 : 0 });
      });
      list.push({ k: "gn", t: "text", x: GX - 14, y: GY, s: "all blocks", a: "end", c: "is-strong", f: 13 }, { k: "gu", t: "area", x: GX, y: GY - 13, w: GW * (1 - waste), h: 26, r: 5, c: "is-c5 bd-solid" }, { k: "gw", t: "area", x: GX + GW * (1 - waste), y: GY - 13, w: Math.max(1, GW * waste), h: 26, r: 5, c: "is-bad bd-solid" });
      list.push({ k: "g1", t: "text", x: GX, y: GY + 26, s: "used", a: "start", c: "is-c5" }, { k: "g2", t: "text", x: GX + GW + 14, y: GY, s: `${(100 * waste).toFixed(1)} % waste`, a: "start", c: "is-bad is-strong", f: 14 });
      board.draw(list, instant);
      ui.setCaption(best ? `These are the **best ${lines.length} classes** for this program, with a waste of ${(100 * waste).toFixed(1)} %. ${lines.every((l) => PEAK[l]) ? "All of them are" : plural(lines.filter((l) => PEAK[l]).length, "class is", "classes are")} right at one of the high bars, where a large number of blocks waste nothing.` : `A block has the size of the next line on the right, and the red part is wasted. With these ${lines.length} classes, the waste is **${(100 * waste).toFixed(1)} %**. You can move the lines.`);
    }
    const T = tools(ui);
    T.button("Find the best places", () => { lines = dynamic(lines.length); best = true; draw(false); }, "is-primary");
    T.button("Add a class", () => {
      if (lines.length === 12) return;
      // It goes into the middle of the widest gap.
      const gaps = lines.map((l, j) => [l - (j ? lines[j - 1] : -1), j]).sort((a, b) => b[0] - a[0]), [g, j] = gaps[0];
      if (g < 2) return;
      lines.splice(j, 0, lines[j] - Math.floor(g / 2)); best = false; draw(false);
    });
    T.button("Remove a class", () => { if (lines.length === 1) return; lines.splice(Math.floor((lines.length - 1) / 2), 1); best = false; draw(false); });
    board.drag((key, x, _, phase) => {
      const j = +key.slice(1);
      held = phase === "end" ? null : j; best = false;
      const lo = j ? lines[j - 1] + 1 : 0, hi = lines[j + 1] - 1;
      lines[j] = Math.max(lo, Math.min(hi, Math.round((x + 1 - X0) / BW - 1)));
      draw(false);
    });
    draw(true);
  });

  /* ============================================ which version survives? */
  register("page-cache", (fig) => {
    const W = 860, H = 392, X = [20, 236, 452, 668], BW = 172, Y0 = 48, RH = 48, NAME = ["A", "B", "C", "D"], TONE = ["is-c5", "is-c3", "is-c2", "is-c6", "is-c1", "is-c0"], TURN = [0, 2, 1, 3];
    const PLACE = ["the program", "the page cache", "the cache of the SSD", "the flash"];
    let prog, cache, ssd, flash, newest, turn = 0, lostAll = 0, direct = false, dead, waits, say;
    const ui = frame(fig, { title: "Four places for a page" });
    const board = new Board(ui, W, H, { min: 760 });
    const show = facts(ui.stage);
    function reset() { prog = [1, 1, 1, 1]; cache = range(4, () => ({ v: 1, dirty: false })); ssd = [0, 0, 0, 0]; flash = [1, 1, 1, 1]; newest = 1; dead = []; waits = false; }
    const yOf = (r) => Y0 + 34 + r * RH;
    function draw(instant) {
      const list = [], from = { cache: X[0], ssd: X[1], flash: X[2], ...(direct ? { ssd: X[0] } : {}) };
      PLACE.forEach((n, b) => {
        const off = dead.includes(b);
        list.push({ k: `n${b}`, t: "text", x: X[b] + 2, y: Y0 - 18, s: n, a: "start", c: off ? "is-bad is-strong" : "is-strong", f: 13.5 }, { k: `a${b}`, t: "area", x: X[b], y: Y0, w: BW, h: 4 * RH + 20, r: 14, c: off ? "is-bad is-dash" : b === 3 ? "is-ok" : b === 0 && waits ? "is-cur" : "", o: direct && b === 1 ? 0.4 : 1 });
        range(4).forEach((r) => list.push({ k: `s${b}-${r}`, t: "cell", x: X[b] + BW / 2, y: yOf(r), w: 150, h: 37, r: 8, c: "is-slot bd-flat", o: off ? 0.15 : 1 }));
      });
      if (waits) list.push({ k: "wait", t: "text", x: X[0] + BW - 10, y: Y0 - 18, s: "waits", a: "end", c: "is-cur is-strong" });
      dead.forEach((b) => list.push({ k: `x${b}`, t: "text", x: X[b] + BW / 2, y: Y0 + 2 * RH + 10, s: b === 0 && dead.length === 1 ? "crashed" : "no power", c: "is-bad is-strong", f: 15 }));
      range(4).forEach((r) => {
        const cell = (b, v, start, more = "") => list.push({ k: `p${b}-${r}-${v}`, t: "cell", x: X[b] + BW / 2, y: yOf(r), w: 148, h: 35, r: 8, s: `${NAME[r]}, version ${v}${b === 1 && cache[r].dirty ? ", dirty" : ""}`, f: 12.5, c: `${TONE[(v - 1) % 6]} ${more}`, ...(start != null ? { start: [start + BW / 2, yOf(r)], hop: 14 } : {}), g: more ? 0.6 : 0, z: 0.5 });
        if (prog[r]) cell(0, prog[r], prog[r] === newest || !cache[r] ? null : X[1]);
        if (cache[r]) { cell(1, cache[r].v, cache[r].dirty ? from.cache : X[3], cache[r].dirty ? "is-thick" : ""); }
        if (ssd[r]) cell(2, ssd[r], from.ssd);
        cell(3, flash[r], from.flash);
      });
      // The ways between the boxes.
      const arrow = (k, a, b, on) => list.push({ k, t: "line", x: X[a] + BW + 6, y: Y0 + 2 * RH + 10, x2: X[b] - 6, y2: Y0 + 2 * RH + 10, c: on ? "is-cur is-bold" : "", head: 9, o: on ? 1 : 0.6 });
      if (direct) list.push({ k: "over", t: "line", x: X[0] + BW - 20, y: Y0 + 4 * RH + 24, x2: X[2] + 20, y2: Y0 + 4 * RH + 24, q: [(X[0] + BW + X[2]) / 2, Y0 + 4 * RH + 62], c: "is-cur is-bold", head: 9 }, { k: "overt", t: "text", x: X[1] + BW / 2, y: Y0 + 4 * RH + 58, s: "O_DIRECT", c: "is-cur is-code" });
      else { arrow("w1", 0, 1); arrow("w2", 1, 2); }
      arrow("w3", 2, 3);
      if (!direct) list.push(...bracket("k1", X[0] + 4, X[0] + BW - 4, Y0 + 4 * RH + 36, "lost if the program crashes", { up: false, c: "is-bad", f: 12 }));
      list.push(...bracket("k2", X[0] + 4, X[2] + BW - 4, Y0 + 4 * RH + 82, "lost if the power fails", { up: false, c: "is-bad", f: 12 }), ...bracket("k3", X[3] + 4, X[3] + BW - 4, Y0 + 4 * RH + 82, "safe", { up: false, c: "is-ok", f: 12 }));
      board.draw(list, instant);
      const open = range(4).filter((r) => prog[r] > flash[r]).length;
      show([["versions that are not in the flash yet", open, open ? "is-c0" : "is-ok"], ["lost versions", lostAll, lostAll ? "is-bad" : ""]]);
      ui.setCaption(say);
    }
    const play = script(draw);
    const alive = () => { play.finish(); if (dead.length) restart(true); };
    // After a crash, the program reads its pages again: from the page cache, or from the SSD.
    function restart() {
      dead = [];
      range(4).forEach((r) => { const v = cache[r] ? cache[r].v : ssd[r] || flash[r]; if (!cache[r] && !direct) cache[r] = { v, dirty: false }; prog[r] = v; });
    }
    const T = tools(ui);
    T.button("write", () => {
      alive();
      const r = TURN[turn++ % 4];
      play.run([() => {
        prog[r] = ++newest;
        say = direct ? `The program changes page ${NAME[r]}. Now, \`write\` returns when the SSD has the page, but this page may still be in the **cache of the SSD** rather than in the flash.`
          : `The program changes page ${NAME[r]}, and \`write\` **returns immediately**. The kernel has only copied the page into the page cache, and the SSD hasn't seen it yet.`;
      }, () => {
        if (direct) { cache[r] = null; if (ssd[r]) flash[r] = ssd[r]; ssd[r] = prog[r]; } else cache[r] = { v: prog[r], dirty: true };
      }], 750);
    }, "is-primary");
    T.button("30 seconds later", () => {
      alive();
      const dirty = range(4).filter((r) => cache[r] && cache[r].dirty), old = range(4).filter((r) => ssd[r]);
      if (!dirty.length && !old.length) { say = "There's no dirty page, and nothing happens. Write a page first."; draw(false); return; }
      play.run([() => { old.forEach((r) => { flash[r] = ssd[r]; ssd[r] = 0; }); dirty.forEach((r) => { ssd[r] = cache[r].v; cache[r].dirty = false; }); say = `${dirty.length ? "The kernel **writes the dirty pages** to the SSD, which first puts them into its own cache." : ""}${old.length ? `${dirty.length ? " What was there before is in the flash by now." : "In the meantime, the SSD has **written its cache** to the flash."}` : ""}`; }], 100);
    });
    T.button("fdatasync", () => {
      alive();
      play.run([() => { waits = true; say = "The program **must wait**. The kernel writes the dirty pages to the SSD, and then tells the SSD to empty its cache."; range(4).forEach((r) => { if (cache[r] && cache[r].dirty) { if (ssd[r]) flash[r] = ssd[r]; ssd[r] = cache[r].v; cache[r].dirty = false; } }); }, () => { range(4).forEach((r) => { if (ssd[r]) { flash[r] = ssd[r]; ssd[r] = 0; } }); }, () => { waits = false; say = "Everything is **in the flash** now, and `fdatasync` returns. From now on, no crash can delete these versions."; }], 1900);
    });
    const fail = (boxes, text) => {
      alive();
      const before = [...prog];
      play.run([() => { dead = boxes; prog = [0, 0, 0, 0]; if (boxes.length > 1) { cache = [null, null, null, null]; ssd = [0, 0, 0, 0]; } say = text; }, () => {
        restart();
        const lost = range(4).filter((r) => prog[r] < before[r]);
        lostAll += lost.length;
        say = `The program starts again and reads its pages ${boxes.length > 1 ? "from the flash" : direct ? "from the SSD" : "from the page cache, which belongs to the kernel"}. ${lost.length ? `**${lost.length === 1 ? `Page ${NAME[lost[0]]} is` : `${lost.map((r) => NAME[r]).join(" and ").replace(/ and (?=.* and )/g, ", ")} are`} old now**: ${lost.map((r) => `${NAME[r]} has version ${prog[r]} rather than ${before[r]}`).join(", ")}.` : "**No version is lost.**"}`;
      }], 2800);
    };
    T.button("The program crashes", () => fail([0], "The program **crashes**, and its own memory is gone."));
    T.button("The power fails", () => fail([0, 1, 2], "The **power fails**, and everything except the flash is gone."));
    T.toggle("Direct I/O", [[0, "off"], [1, "on"]], 0, (v) => { alive(); direct = !!v; range(4).forEach((r) => { if (cache[r] && cache[r].dirty) ssd[r] = cache[r].v; }); cache = direct ? [null, null, null, null] : range(4, (r) => ({ v: ssd[r] || flash[r], dirty: false })); say = direct ? "With `O_DIRECT`, the page cache isn't used at all. The SSD takes the bytes **directly from the memory** of the program." : "The program uses the page cache again."; draw(false); });
    reset();
    say = "The program works with four pages, which are all in the flash. Write a few new versions, and then let the program crash or the power fail.";
    draw(true);
  });

  /* ============================================ who waits for which sync? */
  register("group-commit", (fig) => {
    const W = 872, H = 424, T = 24, X0 = 92, TW = 760, Y0 = 34, RH = 296, YS = 356;
    let n = 16, sync = 2, mode = "group", film;
    const ui = frame(fig, { title: "One sync for many records" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const X = (t) => X0 + (t / T) * TW;
    /* Each thread adds a record, waits until it is safe, thinks for a moment, and adds the next one.
       One thread at a time writes: the leader takes all records that wait, or only one of them. */
    function simulate() {
      const rand = rng(17), pause = () => 0.05 + rand() * 0.3, add = range(n, () => 0.05 + rand() * 0.9), records = [], syncs = [], waiting = [];
      add[0] = 0.02;
      let free = 0;
      for (let turn = 0; turn < 4000; turn++) {
        // Who adds next, and when can the next sync begin?
        const next = Math.min(...add), begin = waiting.length ? Math.max(free, waiting[0].add) : Infinity;
        if (next < begin) { if (next > T) break; const t = add.indexOf(next); const r = { t, add: next }; add[t] = Infinity; records.push(r); waiting.push(r); continue; }
        if (begin > T) break;
        const group = mode === "group" ? waiting.splice(0) : waiting.splice(0, 1), end = begin + sync;
        syncs.push({ begin, end, n: group.length });
        group.forEach((r) => { r.sync = syncs.length - 1; r.begin = begin; r.end = end; add[r.t] = end + pause(); });
        free = end + 0.03;
      }
      return { records, syncs };
    }
    function draw(now, _, instant) {
      const list = [], rh = RH / Math.max(n, 5), h = Math.min(24, rh - 2.5), Y = (t) => Y0 + (t + 0.5) * rh, live = !instant && player && player.playing, glide = live ? { time: 0.32, ease: "lin" } : {};
      list.push({ k: "nt", t: "text", x: X0 - 14, y: Y0 - 14, s: "threads", a: "end", c: "is-strong", f: 12.5 }, { k: "ns", t: "text", x: X0 - 14, y: YS, s: "syncs", a: "end", c: "is-strong", f: 12.5 });
      range(n).forEach((t) => { list.push({ k: `t${t}`, t: "text", x: X0 - 14, y: Y(t), s: t + 1, a: "end", c: "is-tick" }, { k: `r${t}`, t: "line", x: X0, y: Y(t), x2: X0 + TW, y2: Y(t), c: "is-hair is-grid" }); });
      range(7).forEach((i) => list.push({ k: `x${i}`, t: "text", x: X(i * 4), y: YS + 32, s: i ? `${i * 4} ms` : "0", c: "is-tick" }));
      list.push({ k: "ax", t: "line", x: X0, y: YS + 20, x2: X0 + TW, y2: YS + 20, c: "is-axis" });
      const tone = (s) => (s % 2 ? "is-c0" : "is-c5"), bar = (k, a, b, y, high, c, more) => { const end = Math.min(b, now); if (end <= a) return; const x = X(a), x2 = X(end); list.push({ k, t: "area", x, y: y - high / 2, w: Math.max(1.5, x2 - x), h: high, r: Math.min(4, high / 3), c, ...glide, ...more }); };
      film.records.forEach((r, i) => {
        const begin = r.begin == null ? T + 1 : r.begin, c = r.sync == null ? "is-c7" : tone(r.sync);
        bar(`w${i}`, r.add, Math.min(begin, T), Y(r.t), h * 0.42, `${c} bd-solid`, { o: 0.3 });
        if (begin < now) bar(`s${i}`, begin, Math.min(r.end, T), Y(r.t), h, `${c} bd-solid`, { o: 0.88 });
      });
      film.syncs.forEach((q, i) => {
        if (q.begin >= now) return;
        bar(`y${i}`, q.begin, Math.min(q.end, T), YS, 26, `${tone(i)} bd-solid`);
        const w = X(Math.min(q.end, T)) - X(q.begin);
        if (now >= q.end - 0.01 && w > 13) list.push({ k: `yn${i}`, t: "cell", x: X(q.begin) + w / 2, y: YS, w: 24, h: 22, r: 4, s: q.n, f: w > 20 ? 12 : 10, c: "is-mono is-bare is-f", g: 0 });
      });
      list.push({ k: "now", t: "line", x: X(now), y: Y0 - 8, x2: X(now), y2: YS + 20, c: "is-cur is-bold", ...glide });
      board.draw(list, instant);
      const safe = film.records.filter((r) => r.end != null && r.end <= now), done = film.syncs.filter((q) => q.end <= now), wait = safe.length ? safe.reduce((a, r) => a + r.end - r.add, 0) / safe.length : 0;
      show([["records that are safe", safe.length], ["syncs", done.length], ["records for each sync", done.length ? (safe.length / done.length).toFixed(1) : "–", mode === "group" && done.length > 2 ? "is-ok" : ""], ["average wait", safe.length ? `${wait.toFixed(1)} ms` : "–", mode === "group" || !safe.length ? "" : "is-bad"]]);
      // The mean over all pairs of a small and a large group.
      ui.setCaption(say(now));
    }
    function say(f) {
      const k = film.syncs.filter((q) => q.end <= f).length, even = film.syncs.slice(0, film.syncs.length & ~1), pairs = Math.round(even.reduce((a, q) => a + q.n, 0) / Math.max(1, even.length));
      if (!f) return `${n === 1 ? "One thread writes" : `${n} threads write`} to the same log, and a sync takes ${sync} ms. (This is a model, and you can change both numbers.)`;
      if (n === 1) return mode === "one" ? "With a single thread, there's never a second record that could wait." : "With a single thread, every group consists of one record, and group commit is no help at all.";
      if (mode === "one") return "Every record has **its own sync**, and the others must wait for their turn. The thin bars show how long a record waits, and the thick ones show its sync.";
      return k === 0 ? "The first leader only writes **its own record**. While it waits for the disk, the other threads add theirs."
        : k < 3 ? `The second group contains **${plural(film.syncs[1] ? film.syncs[1].n : 0, "record")}**, which arrived while the first leader was waiting for the disk.`
        : `**Two groups take turns**: while one of them waits for its sync, the other one collects. With ${n} threads, a sync therefore covers about ${plural(pairs, "record")} rather than ${n}.`;
    }
    let player = null;
    film = simulate();
    player = new Player(fig, { frames: range(T + 1), interval: 340, say, apply: draw });
    const again = () => { film = simulate(); player.go(0); player.play(); };
    const tool = tools(ui);
    tool.toggle("Each sync is for", [["group", "all records that wait"], ["one", "one record"]], mode, (m) => { mode = m; again(); });
    tool.slider("Threads", { min: 1, max: 16, value: n }, (v) => { n = v; film = simulate(); player.pause(); if (player.i < T) player.go(T); else draw(T, T, false); });
    tool.slider("A sync takes", { min: 0.5, max: 5, step: 0.5, value: sync, format: (v) => `${v} ms` }, (v) => { sync = v; film = simulate(); player.pause(); if (player.i < T) player.go(T); else draw(T, T, false); });
    player.playWhenVisible();
  });

  /* ============================================ what does a deeper queue bring? */
  register("queue-depth", (fig) => {
    // From calibration/week39_numbers.cpp: [[depth, reads per second, average time in µs], …]. Until we have measured them, the figure is a model.
    const CURVE = null;
    const W = 872, H = 452, CHIPS = 16, READ = 60, REST = 12, STEP = 12, FILM = 40, DEPTH = range(9, (i) => 2 ** i), Y0 = 50, RH = 23.4, XC = 418, GX = 548, GW = 292, GH = 128, GY = [54, 262];
    let level = 0, film;
    const ui = frame(fig, { title: "Reads in flight and busy chips" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    /* The model of an SSD: a read needs one chip for 60 µs, and 12 µs for everything else. As soon as a
       read is done, the program starts the next one, so the number of reads in flight stays the same. */
    function simulate(depth, reads, frames) {
      const rand = rng(depth + 5), free = new Float64Array(CHIPS), all = [], shots = [];
      const start = (t) => { const chip = Math.floor(rand() * CHIPS), arrive = t + REST / 2, begin = Math.max(arrive, free[chip]), end = begin + READ; free[chip] = end; return { k: all.length, chip, t, arrive, begin, end, back: end + REST / 2 }; };
      const flying = range(depth, () => { const r = start(rand() * REST); all.push(r); return r; });
      let sum = 0, now = 0;
      for (let i = 0; i < reads; i++) {
        let j = 0;
        for (let q = 1; q < flying.length; q++) if (flying[q].back < flying[j].back) j = q;
        const r = flying[j]; now = r.back; sum += r.back - r.t;
        flying[j] = start(now); all.push(flying[j]);
      }
      if (frames) for (let f = 0; f < frames; f++) { const t = 4 * READ + f * STEP; shots.push({ t, reads: all.filter((r) => r.t <= t && r.back > t), done: all.filter((r) => r.back <= t && r.back > 4 * READ).length }); }
      return { rate: reads / now * 1e6, mean: sum / reads, shots };
    }
    const curveOf = CURVE || DEPTH.map((d) => { const q = simulate(d, 3000 + 12 * d); return [d, q.rate, q.mean]; });
    const thousands = (v) => `${comma(v / 1000)}k`;
    function draw(shot, i, instant) {
      const list = [], depth = DEPTH[level], live = !instant && player && player.playing, glide = live ? { time: 0.2, ease: "lin" } : {};
      list.push({ k: "n0", t: "text", x: 26, y: 18, s: "the program", a: "start", c: "is-strong", f: 13 }, { k: "n1", t: "text", x: XC - 34, y: 18, s: "reads that wait", a: "end", c: "", f: 12.5 }, { k: "n2", t: "text", x: XC, y: 18, s: "16 chips", c: "is-strong", f: 13 });
      list.push({ k: "prog", t: "area", x: 24, y: Y0 - 14, w: 42, h: CHIPS * RH + 4, r: 12, c: "is-c5" });
      const wait = range(CHIPS, () => []), busy = new Array(CHIPS).fill(null), way = [];
      shot.reads.forEach((r) => { if (shot.t < r.arrive || shot.t >= r.end) way.push(r); else if (shot.t < r.begin) wait[r.chip].push(r); else busy[r.chip] = r; });
      const Y = (c) => Y0 + c * RH;
      range(CHIPS).forEach((c) => {
        list.push({ k: `l${c}`, t: "line", x: 76, y: Y(c), x2: XC - 28, y2: Y(c), c: "is-hair is-grid" }, { k: `c${c}`, t: "cell", x: XC, y: Y(c), w: 48, h: RH - 4, r: 5, c: busy[c] ? "is-c0" : "", g: 0, z: busy[c] ? 0.4 : 0.1 });
        const pitch = Math.min(11.5, 296 / Math.max(1, wait[c].length));
        wait[c].sort((a, b) => a.begin - b.begin).forEach((r, j) => list.push({ k: `r${r.k}`, t: "dot", x: XC - 36 - j * pitch, y: Y(c), r: 4.4, c: "is-c7 is-f bd-flat", ...glide }));
        if (busy[c]) { const u = (shot.t - busy[c].begin) / READ; list.push({ k: `u${c}`, t: "area", x: XC - 21, y: Y(c) + RH / 2 - 6, w: 42 * Math.max(0.06, u), h: 2.6, r: 1.3, c: "is-c0 bd-solid" }, { k: `r${busy[c].k}`, t: "dot", x: XC, y: Y(c) - 1.5, r: 5, c: "is-c0 is-f is-on", g: 0.5, ...glide }); }
      });
      way.forEach((r, j) => list.push({ k: `r${r.k}`, t: "dot", x: 45, y: Y0 + (r.k * 0.618034 % 1) * (CHIPS - 1) * RH, r: 4.4, c: "is-c5 is-f bd-flat", ...glide, hop: 0 }));
      // The two curves.
      const now = curveOf[level], top = Math.max(...curveOf.map((q) => q[1])), long = Math.max(...curveOf.map((q) => q[2]));
      const nice = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 3, 5, 10].map((m) => m * p).find((m) => m >= v); };
      const ax = [{ k: "a", ys: [0, nice(top)], f: thousands, name: "reads per second", c: "is-c5", v: 1 }, { k: "b", ys: [0, nice(long)], f: (v) => (v ? `${comma(v)} µs` : "0"), name: "the average time of a read", c: "is-c0", v: 2 }];
      ax.forEach((q, r) => {
        const g = chart({ k: q.k, x: GX, y: GY[r], w: GW, h: GH, xs: [1, 256], ys: q.ys, logx: true, xt: [1, 4, 16, 64, 256], yt: [q.ys[1] / 2, q.ys[1]], yf: q.f, xname: r ? "reads in flight (queue depth)" : "" });
        list.push(...g.shapes, { k: `gn${r}`, t: "text", x: GX, y: GY[r] - 20, s: q.name, a: "start", c: `${q.c} is-strong`, f: 13 });
        list.push(...curve(`k${r}`, curveOf.map((p) => [g.X(p[0]), g.Y(p[q.v])]), `${q.c} is-bold`, { g: 0.15 }));
        list.push({ k: `v${r}`, t: "line", x: g.X(depth), y: GY[r] + GH, x2: g.X(depth), y2: g.Y(now[q.v]), c: `${q.c} is-dash` }, { k: `p${r}`, t: "dot", x: g.X(depth), y: g.Y(now[q.v]), r: 7, c: `${q.c} is-f is-on`, z: 0.8 });
        const first = level < 2;   // above the point: there the curve is never in the way
        list.push({ k: `t${r}`, t: "text", x: g.X(depth) + (first ? -5 : -10), y: g.Y(now[q.v]) - (first ? 19 : 13), s: r ? `${comma(now[2])} µs` : comma(Math.round(now[1] / 100) * 100), a: first ? "start" : "end", c: "is-num is-over", f: 13.5 });
      });
      board.draw(list, instant);
      ui.setCaption(say());
    }
    // One caption for the whole film, with the mean number of chips that work.
    function say() {
      const depth = DEPTH[level], work = Math.round(film.reduce((a, s) => a + s.reads.filter((r) => s.t >= r.begin && s.t < r.end).length, 0) / film.length);
      return level === 0 ? "With a single read in flight, **only one chip works**, and the other 15 have nothing to do. (This is a model, in which a read keeps a chip busy for 60 µs.)"
        : level < 4 ? `With ${depth} reads in flight, about **${work} of the 16 chips** are busy. We get more reads per second, and a read takes ${curveOf[level][2] < 1.25 * curveOf[0][2] ? "hardly any longer than alone" : "a bit longer than alone"}.`
        : level < 6 ? `About **${work} of the 16 chips** are busy now. Some reads want a chip that is already working and must wait, but all in all we get more of them.`
        : `${work === CHIPS ? "**All of the chips** are busy" : `About **${work} of the 16 chips** are busy`}, and more reads in flight hardly help. They only wait longer in front of the chips.`;
    }
    let player = null;
    const film0 = () => { film = simulate(DEPTH[level], 700 + 30 * DEPTH[level], FILM).shots; };
    film0();
    player = new Player(fig, { frames: film, interval: 230, say, apply: draw });
    tools(ui).slider("Reads in flight", { min: 0, max: 8, value: 0, format: (i) => String(2 ** i) }, (v) => { level = v; film0(); player.setFrames(film); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ the two rings of io_uring */
  register("uring-rings", (fig) => {
    const W = 860, H = 512, N = 8, C = [[218, 262], [642, 262]], R = 82, WHO = { prog: "is-c5", kern: "is-c0" }, PY = 34, KY = 484, BX = (b) => 392 + b * 38 - 38;
    // What is left in the rings from the last round. The positions never go back: place = position % 8.
    const OLD = ["page 40", "page 41", "page 8", "page 22", "page 9", "page 40", "page 17", "page 30"], WANT = [7, 3, 12];
    let early = false;
    const ui = frame(fig, { title: "The two queues of io_uring" });
    const board = new Board(ui, W, H, { min: 760 });
    const base = { sh: 13, st: 13, ch: 13, ct: 13, sq: OLD.map((s) => ({ s, old: true })), cq: range(N, () => ({ s: "old", old: true })), ssd: [], buf: [null, null, null], act: null };
    function frames() {
      const list = [], push = (more) => list.push({ ...(list[list.length - 1] || base), act: null, ...more }), sq = (n) => range(N, (i) => { const j = WANT.findIndex((_, q) => (13 + q) % N === i); return j >= 0 && j < n ? { s: `page ${WANT[j]}`, id: j } : base.sq[i]; });
      const cq = (ids) => range(N, (i) => { const j = ids.findIndex((_, q) => (13 + q) % N === i); return j >= 0 ? { s: `read ${ids[j]}`, id: ids[j] } : base.cq[i]; });
      push({ say: "Both queues are ring buffers with 8 places. The program moves the two blue positions, and the kernel moves the two orange ones. (The pale entries are old ones from the last round.)" });
      if (!early) {
        push({ sq: sq(1), act: "write", say: "The program writes an entry for page 7 into the place at the tail, which is 13 mod 8 = 5. The kernel **doesn't know** about it yet." });
        push({ sq: sq(3), act: "write", say: "Two more entries follow, for the pages 3 and 12." });
        push({ st: 16, act: "st", say: "Only now does the program **move the tail**, once for all three entries. This store has the order `release`, so whoever sees the new tail sees the entries as well." });
        push({ act: "enter", say: "A **single system call** tells the kernel that there are three new entries. The same call can also wait for the first result." });
        push({ sh: 16, ssd: [0, 1, 2], act: "sh", say: "The kernel takes all entries between the head and the tail. Moving the head **frees these places** for the program, and the SSD now reads three pages at once." });
        push({ ssd: [0, 2], buf: [null, 1, null], cq: cq([1]), act: "result", say: "Page 3 is the **first to arrive**. The SSD has written it directly into the buffer of the program, and the kernel adds the result to the completion queue, with the number of the read." });
        push({ ct: 14, act: "ct", say: "The kernel moves the tail of the completion queue, and the program can **see the result**." });
        push({ ch: 14, act: "ch", say: "The program takes the result and moves the head, which requires **no system call**. From now on, the buffer belongs to the program again." });
        push({ ssd: [], buf: [0, 1, 2], cq: cq([1, 2, 0]), ct: 16, act: "ct", say: "The other two pages arrive later, and not in the order in which we asked for them. Their **numbers** tell us which read is which." });
        push({ ch: 16, act: "ch", say: "The program takes both results. All three reads are done, and they required only **one system call**." });
      } else {
        push({ st: 14, act: "st", bad: true, say: "The program moves the tail **too early**. At place 5, there's still an old entry from the last round." });
        push({ sh: 14, ssd: [-1], act: "sh", bad: true, say: "A thread of the kernel sees the new tail at once and takes the entry at place 5. The SSD now reads **page 40** rather than page 7." });
        push({ sq: sq(1), act: "write", bad: true, say: "Now the program writes its entry for page 7, but this is **too late**. The kernel has already moved the head and won't look at this place again." });
        push({ ssd: [], buf: [-1, null, null], cq: cq([0]).map((e, i) => (i === 5 ? { ...e, wrong: true } : e)), ct: 14, act: "ct", bad: true, say: "The program gets a result for the **old entry**, and nobody reads page 7. Without the `release`, the CPU or the compiler could swap the two writes, with the same outcome." });
      }
      return list;
    }
    const spot = (r, i, d = R) => { const a = -Math.PI / 2 + ((i % N) / N) * 2 * Math.PI; return [C[r][0] + d * 1.12 * Math.cos(a), C[r][1] + d * Math.sin(a)]; };
    function draw(f, _, instant) {
      const list = [], old = "is-slot bd-flat";
      list.push({ k: "prog", t: "area", x: 20, y: PY - 26, w: W - 40, h: 56, r: 14, c: "is-c5" }, { k: "np", t: "text", x: 40, y: PY + 2, s: "the program", a: "start", c: "is-c5 is-strong", f: 14.5 });
      list.push({ k: "kern", t: "area", x: 20, y: KY - 46, w: W - 40, h: 60, r: 14, c: "is-c0" }, { k: "nk", t: "text", x: 40, y: KY - 16, s: "the kernel and the SSD", a: "start", c: "is-c0 is-strong", f: 14.5 });
      [["the submission", "queue"], ["the completion", "queue"]].forEach(([a, b], r) => list.push({ k: `n${r}`, t: "text", x: C[r][0], y: C[r][1] - 9, s: a, c: "is-strong", f: 13 }, { k: `m${r}`, t: "text", x: C[r][0], y: C[r][1] + 9, s: b, c: "is-strong", f: 13 }));
      C.forEach(([x, y], r) => list.push({ k: `ring${r}`, t: "path", d: `M${x} ${y - R}A${R * 1.12} ${R} 0 1 1 ${x - 0.1} ${y - R}`, c: "is-axis", g: 0 }));
      // The entries of both rings.
      [f.sq, f.cq].forEach((ring, r) => ring.forEach((e, i) => {
        const [x, y] = spot(r, i), head = r ? f.ch : f.sh, tail = r ? f.ct : f.st, open = range(tail - head, (q) => (head + q) % N).includes(i);
        list.push({ k: `s${r}-${i}`, t: "cell", x, y, w: 60, h: 34, r: 9, c: open ? "is-cur" : old, g: 0, z: 0.1 });
        const from = e.old ? null : r ? [f.act === "result" || f.act === "ct" ? 560 : x, KY - 30] : [x, PY + 10];
        list.push({ k: `e${r}-${i}-${e.old ? "old" : e.id}${e.wrong ? "w" : ""}`, t: "cell", x, y, w: 56, h: 30, r: 7, s: e.old && r ? "" : e.s, f: 11.5, c: `${e.old ? (r ? "is-slot bd-flat" : "is-c7 bd-flat") : e.wrong || (f.bad && !r) ? "is-bad" : r ? "is-c0" : "is-c5"}`, o: e.old ? (r ? 0.75 : 0.62) : 1, ...(from ? { start: from } : {}), g: 0, z: e.old ? 0.05 : 0.5 });
      }));
      // The four positions stand outside of their rings.
      const flag = (k, r, pos, who, other, act) => {
        const same = pos % N === other % N, shift = same ? (k[1] === "t" ? 0.16 : -0.16) : 0, a = -Math.PI / 2 + ((pos % N) / N) * 2 * Math.PI + shift * 2, d = 158, on = f.act === act;
        const x = C[r][0] + d * 1.12 * Math.cos(a), y = C[r][1] + d * 0.93 * Math.sin(a), [tx, ty] = spot(r, pos, R + 22);
        list.push({ k: `l${k}`, t: "line", x: x + (tx - x) * 0.22, y: y + (ty - y) * 0.22, x2: tx, y2: ty, c: `${WHO[who]} ${on ? "is-bold" : ""}`, head: 8 });
        list.push({ k: `f${k}`, t: "cell", x, y, w: 62, h: 25, r: 12, s: `${k[1] === "t" ? "tail" : "head"} ${pos}`, f: 12, c: `is-mono ${WHO[who]} ${on ? "is-f is-on" : ""}`, g: on ? 1 : 0, z: on ? 0.9 : 0.5 });
      };
      flag("sh", 0, f.sh, "kern", f.st, "sh"); flag("st", 0, f.st, "prog", f.sh, "st");
      flag("ch", 1, f.ch, "prog", f.ct, "ch"); flag("ct", 1, f.ct, "kern", f.ch, "ct");
      // The buffers of the program, and the pages that the SSD reads.
      list.push({ k: "nb", t: "text", x: 560, y: PY + 2, s: "buffers", a: "end", c: "" });
      range(3).forEach((b) => list.push({ k: `b${b}`, t: "cell", x: 610 + b * 84, y: PY + 2, w: 78, h: 34, r: 8, c: "is-slot bd-flat" }));
      f.buf.forEach((v, b) => { if (v != null) list.push({ k: `d${b}`, t: "cell", x: 610 + b * 84, y: PY + 2, w: 74, h: 30, r: 7, s: v < 0 ? "page 40" : `page ${WANT[v]}`, f: 12, c: v < 0 ? "is-bad" : "is-ok", start: [470 + b * 90, KY - 16], z: 0.6 }); });
      f.ssd.forEach((v) => list.push({ k: `p${v}`, t: "cell", x: 470 + Math.max(0, v) * 90, y: KY - 16, w: 82, h: 34, r: 8, s: v < 0 ? "page 40" : `page ${WANT[v]}`, f: 12.5, c: v < 0 ? "is-bad" : "is-c0", start: spot(0, 13 + Math.max(0, v)), z: 0.6 }));
      if (f.act === "enter") list.push({ k: "enter", t: "line", x: W / 2, y: PY + 36, x2: W / 2, y2: KY - 54, c: "is-cur is-wide", head: 13, start: [W / 2, PY + 36], g: 0.8 }, { k: "entert", t: "cell", x: W / 2, y: 262, w: 128, h: 30, r: 15, s: "io_uring_enter", f: 12.5, c: "is-mono is-cur is-f is-on", z: 0.9 });
      board.draw(list, instant);
      ui.setCaption(f.say);
    }
    const player = new Player(fig, { frames: frames(), interval: 2600, apply: draw });
    tools(ui).toggle("The program moves the tail", [[0, "after the entry"], [1, "before the entry"]], 0, (v) => { early = !!v; player.setFrames(frames()); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ a buffer pool with many reads */
  register("pool-batch", (fig) => {
    const W = 872, H = 470, X0 = 108, TW = 11.4, READ = 8, WRITE = 12, COPY = 1, LIST = [4, 17, 9, 23, 5, 31, 12, 28], HIT = [4, 9, 5], MISS = [17, 23, 31, 12, 28], VICTIM = { 17: 8, 31: 3 }, TONE = { 17: "is-c5", 23: "is-c1", 31: "is-c6", 12: "is-c3", 28: "is-c0" };
    const YA = 122, YB = 178, LANE = 13, YP = 372, END = 66;
    let again = false;
    const ui = frame(fig, { title: "One list of pages for two pools" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const X = (t) => X0 + t * TW;
    // Both pools do the same work: five reads and two writes. A read takes 8 steps of time in this model, and a write 12.
    const one = []; let t0 = 0;
    MISS.forEach((p) => { if (VICTIM[p]) { one.push({ a: t0, b: t0 + WRITE, w: VICTIM[p], p }); t0 += WRITE; } one.push({ a: t0, b: t0 + READ, p }); t0 += READ; });
    const reads = MISS.map((p, i) => ({ a: COPY, b: COPY + READ + [0, 0.6, 0.2, 0.9, 0.4][i], p })), writes = [17, 31].map((p, i) => ({ a: COPY, b: COPY + WRITE + i, w: VICTIM[p] }));
    const ready = Math.max(...reads.map((r) => r.b)), TIMES = [0, 1, 5, 10, 14, ...one.map((q) => q.b).filter((t) => t > 14)];
    function draw(t, _, instant) {
      const list = [];
      list.push({ k: "nl", t: "text", x: X0 - 14, y: 34, s: "the list", a: "end", c: "is-strong", f: 13 });
      LIST.forEach((p, i) => { const hit = HIT.includes(p); list.push({ k: `p${p}`, t: "cell", x: X0 + 32 + i * 84, y: 34, w: 60, h: 34, r: 8, s: p, f: 13.5, c: `is-mono ${hit ? "is-ok" : TONE[p]}`, sub: hit ? "in the pool" : "missing", g: 0, z: 0.3 }); });
      // The two time lines.
      const bar = (k, q, y, h, lit) => { if (q.a >= t) return; const end = Math.min(q.b, t), w = (end - q.a) * TW; list.push({ k, t: "area", x: X(q.a) + 1, y: y - h / 2, w: Math.max(2, w - 2), h, r: 4, c: q.w ? "is-c7 bd-solid" : `${TONE[q.p]} bd-solid`, o: q.w ? 0.75 : 0.92, g: lit && q.b > t - 0.01 ? 0.4 : 0 }); if (q.b <= t && h > 20) list.push({ k: `${k}t`, t: "cell", x: X((q.a + q.b) / 2), y, w: q.w ? 100 : 74, h: 20, r: 4, s: q.w ? `write ${q.w}` : `read ${q.p}`, f: 12, c: "is-bare is-f", g: 0 }); };
      [["one after", "another", YA], ["all together", "", YB + 3.5 * LANE]].forEach(([a, b, y], i) => list.push({ k: `ta${i}`, t: "text", x: X0 - 14, y: b ? y - 8 : y, s: a, a: "end", c: "is-strong", f: 13 }, b && { k: `tb${i}`, t: "text", x: X0 - 14, y: y + 8, s: b, a: "end", c: "is-strong", f: 13 }));
      list.push({ k: "ra", t: "area", x: X0, y: YA - 17, w: END * TW, h: 34, r: 7, c: "is-soft" }, { k: "rb", t: "area", x: X0, y: YB - LANE / 2 - 2, w: END * TW, h: 7 * LANE + 4, r: 7, c: "is-soft" });
      one.forEach((q, i) => bar(`o${i}`, q, YA, 30, true));
      if (t >= COPY) list.push({ k: "copy", t: "area", x: X(0) + 1, y: YB - LANE / 2, w: COPY * TW - 2, h: 7 * LANE - 1, r: 3, c: "is-cur bd-solid" });
      reads.forEach((q, i) => bar(`r${i}`, q, YB + i * LANE, LANE - 2.5, true));
      writes.forEach((q, i) => bar(`w${i}`, q, YB + (5 + i) * LANE, LANE - 2.5, true));
      if (t > ready) { const x = X(ready); list.push({ k: "work", t: "area", x: x + 4, y: YB - LANE / 2, w: (Math.min(t, END) - ready) * TW - 4, h: 5 * LANE - 2, r: 6, c: "is-ok" }); if (t > 28) list.push({ k: "workt", t: "text", x: x + (Math.min(t, END) - ready) * TW / 2, y: YB + 2 * LANE, s: "the program works with its pages", c: "is-ok is-strong", f: 13 }); }
      list.push({ k: "now", t: "line", x: X(t), y: YA - 24, x2: X(t), y2: YB + 6.6 * LANE + 8, c: "is-cur is-bold" }, { k: "nowt", t: "text", x: X(t) + (t > 55 ? -8 : 8), y: YA - 30, s: `${Math.round(t * 10)} µs`, a: t > 55 ? "end" : "start", c: "is-cur is-num" });
      // What the second pool has at this time: its write buffers, its frames, and the file.
      const buf = writes.filter((q) => t >= COPY && q.b > t), BX = 146, FX = 376, DX = 782;
      list.push({ k: "nb", t: "text", x: BX, y: YP - 38, s: "the write buffers", c: "is-strong", f: 13 }, { k: "nf", t: "text", x: FX + 136, y: YP - 38, s: "the frames of the pool", c: "is-strong", f: 13 }, { k: "nd", t: "text", x: DX, y: YP - 38, s: "the file", c: "is-strong", f: 13 });
      range(2).forEach((i) => list.push({ k: `bs${i}`, t: "cell", x: BX - 36 + i * 72, y: YP, w: 66, h: 44, r: 9, c: "is-slot bd-flat" }));
      range(5).forEach((i) => list.push({ k: `fs${i}`, t: "cell", x: FX + i * 66, y: YP, w: 60, h: 44, r: 9, c: "is-slot bd-flat" }));
      list.push({ k: "file", t: "area", x: DX - 72, y: YP - 26, w: 144, h: 52, r: 12, c: "" });
      // The two old pages in the file: they have their new bytes when the write is done.
      writes.forEach((q, i) => { const done = q.b <= t, bad = again && i === 1; list.push({ k: `file${i}`, t: "cell", x: DX - 34 + i * 68, y: YP, w: 60, h: 38, r: 8, s: q.w, f: 13.5, c: `is-mono ${done ? "is-ok" : bad ? "is-bad is-thick" : "is-c7"}`, o: done || bad ? 1 : 0.6, sub: done ? "new bytes" : "old bytes", g: 0, z: 0.2 }); });
      const OLDP = [8, 40, 3, 22, 14];
      MISS.forEach((p, i) => {
        const x = FX + i * 66, here = t >= reads[i].b;
        if (t < COPY) list.push({ k: `old${i}`, t: "cell", x, y: YP, w: 58, h: 40, r: 8, s: OLDP[i], f: 13.5, c: `is-mono ${VICTIM[p] ? "is-c7" : ""}`, sub: VICTIM[p] ? "dirty" : "clean", g: 0, z: 0.3 });
        else list.push({ k: `new${i}`, t: "cell", x, y: YP, w: 58, h: 40, r: 8, s: here ? p : "…", f: 13.5, c: `is-mono ${TONE[p]}`, o: here ? 1 : 0.45, sub: here ? "ready" : `reads ${p}`, start: here ? [DX, YP] : [x, YP], g: 0, z: here ? 0.5 : 0.1 });
      });
      buf.forEach((q) => { const i = writes.indexOf(q); list.push({ k: `buf${i}`, t: "cell", x: BX - 36 + i * 72, y: YP, w: 62, h: 40, r: 8, s: q.w, f: 13.5, c: "is-mono is-c7 is-f", sub: "is written", start: [FX + (i ? 2 : 0) * 66, YP], g: 0, z: 0.6 }, { k: `bl${i}`, t: "line", x: BX - 36 + i * 72, y: YP + 42, x2: DX - 34 + i * 68, y2: YP + 42, q: [(BX + DX) / 2, YP + 96 + i * 14], c: "is-c7 is-dash", head: 9 }); });
      if (again) {
        const x = FX - 76;
        list.push({ k: "ax", t: "cell", x, y: YP, w: 60, h: 42, r: 8, s: 3, f: 14, c: "is-mono is-ok is-thick is-on", start: [BX + 36, YP], hop: 24, sub: "page 3 again", z: 0.9 }, { k: "al", t: "line", x: BX + 70, y: YP, x2: x - 33, y2: YP, c: "is-ok is-bold", head: 10, start: [BX + 70, YP] });
      }
      board.draw(list, instant);
      ui.setCaption(say(t));
    }
    function say(t) {
      return again ? "Page 3 is needed again while its write is **still in flight**. The file may still contain the old bytes, and the pool copies the page from the write buffer."
        : t === 0 ? "The program wants eight pages, five of which are missing. Five old pages must leave the pool, two of them dirty. (In this model, a read takes 80 µs and a write 120 µs.)"
        : t === 1 ? "The first pool begins by writing page 8, which is dirty. The second pool copies both dirty pages into its write buffers and **starts everything at once**."
        : t === 5 ? "The first pool is still waiting for a write that the program **doesn't even need**. Meanwhile, the SSD does all of the work for the second pool in parallel."
        : t === 10 ? "The second pool has **all of its pages**, and the program can work, although two writes are still in flight. The first pool hasn't read a single page yet."
        : t === 14 ? "By now, the writes of the second pool are done as well, and nobody had to wait for them."
        : t < t0 ? "The first pool does **one thing after the other**, and the program must wait for all of it."
        : `The first pool took **${t0 * 10} µs**, and the second one ${Math.round(ready * 10)} µs, for the same five reads and two writes.`;
    }
    const player = new Player(fig, { frames: TIMES, interval: 1900, say, apply: (t, i, instant) => { if (t !== 10) again = false; draw(t, i, instant); } });
    tools(ui).button("Ask for page 3 again", () => { player.pause(); const i = TIMES.indexOf(10); if (player.i !== i) player.go(i); setTimeout(() => { again = true; draw(10, i, false); }, reduced.matches ? 0 : 500); });
    player.playWhenVisible();
  });
})();
