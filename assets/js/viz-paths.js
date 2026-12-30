/* Figures for chapter 18: compressed sparse row, Dijkstra with old keys in the heap, d-ary heaps, the smallest of
   8 keys with AVX-512, and distances with versions. Each of them runs the algorithm of the chapter on small data. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame } = V;
  const { Board, tools, facts, range, comma, plural, rng, shuffle } = V.kit;

  // The line of an arc between two nodes, without the parts inside the circles. `bend` moves its middle to the side.
  function arc([x1, y1], [x2, y2], r, bend = 0) {
    const d = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / d, ny = (x2 - x1) / d, qx = (x1 + x2) / 2 + 2 * bend * nx, qy = (y1 + y2) / 2 + 2 * bend * ny;
    const cut = (x, y, far) => { const e = Math.hypot(qx - x, qy - y); return [x + ((qx - x) / e) * far, y + ((qy - y) / e) * far]; };
    const [a, b] = cut(x1, y1, r + 2), [c, e] = cut(x2, y2, r + 6);
    return { x: a, y: b, x2: c, y2: e, ...(bend ? { q: [qx, qy] } : {}), mid: [(x1 + x2) / 2 + bend * nx, (y1 + y2) / 2 + bend * ny], n: [nx, ny] };
  }

  /* ----------------------------------------------- compressed sparse row */
  register("csr", (fig) => {
    // A counting sort of 8 arcs by their start node.
    const ARCS = [[2, 0, 4], [0, 1, 2], [3, 4, 1], [0, 2, 5], [2, 3, 3], [1, 3, 6], [4, 0, 2], [2, 1, 1]], N = 5, M = ARCS.length, W = 868, H = 376;
    const P = [[36, 66], [206, 40], [44, 206], [212, 204], [128, 322]], KIND = [5, 0, 2, 1, 6], X = (i) => 334 + 68 * i, R = 18;
    const offset = [0], place = [];
    for (let u = 0; u < N; u++) offset.push(offset[u] + ARCS.filter((a) => a[0] === u).length);
    const free = offset.slice();
    for (const [u] of ARCS) place.push(free[u]++);
    const ui = frame(fig, { title: "Building a compressed sparse row (CSR) graph" });
    const board = new Board(ui, W, H, { min: 660 });
    let chosen = 2;
    const F = [{ p: "start", hold: 2.6 }, ...ARCS.map((_, i) => ({ p: "count", i, hold: i ? 0.7 : 2 })), { p: "sum", hold: 3.2 }, ...ARCS.map((_, i) => ({ p: "place", i, hold: i < 2 ? 2.4 : 1 })), { p: "read" }];
    function draw(f, instant) {
      const L = [], sorted = f.p !== "start" && f.p !== "count", placed = f.p === "place" ? f.i + 1 : f.p === "read" ? M : 0, now = f.p === "count" || f.p === "place" ? ARCS[f.i] : null, read = f.p === "read";
      const c = (u) => `is-c${KIND[u]}`;
      ARCS.forEach(([u, v, w], e) => {
        const g = arc(P[u], P[v], R, (u === 0 && v === 2) || (u === 2 && v === 0) ? 13 : 0), on = read ? u === chosen : now ? e === f.i : false, side = g.q ? 12 : 11;
        L.push({ k: `e${e}`, t: "line", x: g.x, y: g.y, x2: g.x2, y2: g.y2, q: g.q, head: 9, c: `${c(u)}${on ? " is-bold" : ""}`, o: on || (!read && !now) ? 1 : 0.4, g: on ? 0.3 : 0 });
        const [mx, my] = u === 2 && v === 0 ? [g.mid[0] - 1, g.mid[1] + 34] : g.mid;      // the arc from 4 to 0 is close to its middle
        L.push({ k: `ew${e}`, t: "text", x: mx + g.n[0] * side, y: my + g.n[1] * side, s: String(w), c: on ? "is-num" : "is-tick", f: on ? 14 : 12 });
      });
      P.forEach(([x, y], u) => { const on = read ? u === chosen : now ? u === now[0] : false; L.push({ k: `n${u}`, t: "dot", x, y, r: R, s: String(u), f: 15, c: `${c(u)} is-pick${on ? " is-f" : ""}`, g: on ? 0.3 : 0, z: 0.4, say: `node ${u}` }); });
      // The arcs in the order of the input.
      for (const [y, s] of [[24, "from"], [50, "to"], [76, "weight"], [152, "offset"], [270, "target"], [302, "weight"]]) L.push({ k: `la${y}`, t: "text", x: 290, y, a: "end", s, c: y > 100 ? "is-code" : "", f: y > 100 ? 13 : 12 });
      ARCS.forEach((a, i) => {
        const on = now && i === f.i, off = (f.p === "place" && i < f.i) || read;
        a.forEach((v, q) => L.push({ k: `l${i}-${q}`, t: "cell", x: X(i), y: 24 + 26 * q, w: 56, h: 23, r: 5, s: String(v), f: 13, c: q ? (on ? `${c(a[0])}` : "") : `${c(a[0])}${on ? " is-f" : ""}`, o: off ? 0.3 : 1, g: on && !q ? 0.3 : 0, z: 0.2 }));
      });
      // The array `offset`: first the counts, one place to the right, and then their prefix sums.
      for (let j = 0; j <= N; j++) {
        const count = f.p === "start" ? 0 : ARCS.slice(0, f.p === "count" ? f.i + 1 : M).filter((a) => a[0] + 1 === j).length, hot = f.p === "count" && now[0] + 1 === j, sel = read && (j === chosen || j === chosen + 1);
        L.push({ k: `oi${j}`, t: "text", x: X(j), y: 129, s: String(j), c: "is-tick" });
        if (hot) L.push({ k: `fly${f.i}`, t: "cell", x: X(j), y: 152, w: 40, h: 22, r: 5, c: `${c(now[0])} is-f`, start: [X(f.i), 24], g: 0.1 });
        L.push({ k: `o${j}`, t: "cell", x: X(j), y: 152, w: 58, h: 29, r: 7, s: String(sorted ? offset[j] : count), f: 15, c: hot ? `${c(now[0])} is-f` : sorted && j < N ? `${c(j)}${sel ? " is-f" : ""}` : sel ? "is-c7 is-f" : "", g: hot || sel || (f.p === "sum") ? 0.3 : 0, z: 0.4, delay: instant ? 0 : f.p === "sum" ? 0.16 * j : hot ? 0.3 : 0, o: read && !sel ? 0.4 : 1 });
      }
      // Each node gets its own range in the two arrays.
      if (sorted) for (let j = 0; j <= N; j++) {
        const x = X(offset[j]) - 31, sel = read && (j === chosen || j === chosen + 1), wait = f.p === "sum" ? 0.16 * j + 0.2 : 0;
        L.push({ k: `ol${j}`, t: "line", x: X(j), y: 169, x2: x, y2: 246, q: [(X(j) + 3 * x) / 4, 205], head: 8, c: j < N ? `${c(j)}${sel ? " is-bold" : ""}` : `is-c7${sel ? " is-bold" : ""}`, o: read && !sel ? 0.25 : 0.9, start: [X(j), 169], delay: instant ? 0 : wait, g: 0 });
        if (j < N) L.push({ k: `rg${j}`, t: "area", x, y: 252, w: 68 * (offset[j + 1] - offset[j]) - 6, h: 68, r: 9, c: c(j), o: read && j !== chosen ? 0.35 : 1, start: [x, 252, 1, 68], delay: instant ? 0 : wait + 0.1, g: 0, z: 0 });
      }
      for (let i = 0; i < M; i++) { L.push({ k: `ti${i}`, t: "text", x: X(i), y: 331, s: String(i), c: "is-tick" }); if (!sorted) L.push({ k: `ts${i}`, t: "cell", x: X(i), y: 270, w: 56, h: 27, r: 6, c: "is-slot" }, { k: `ws${i}`, t: "cell", x: X(i), y: 302, w: 56, h: 27, r: 6, c: "is-slot" }); }
      ARCS.slice(0, placed).forEach(([u, v, w], i) => {
        const x = X(place[i]), hot = read ? u === chosen : i === f.i, o = read && u !== chosen ? 0.35 : 1;
        L.push({ k: `t${i}`, t: "cell", x, y: 270, w: 56, h: 27, r: 6, s: String(v), f: 14, c: `${c(u)}${hot ? " is-f" : ""}`, start: [X(i), 50], time: 0.6, ease: "io", hop: 6, g: hot ? 0.3 : 0, z: 0.5, o }, { k: `w${i}`, t: "cell", x, y: 302, w: 56, h: 27, r: 6, s: String(w), f: 14, c: `${c(u)}${hot ? " is-f" : ""}`, start: [X(i), 76], time: 0.6, ease: "io", hop: 6, g: hot ? 0.3 : 0, z: 0.5, o });
      });
      // The next free place of each node.
      if (f.p === "sum" || f.p === "place") for (let u = 0; u < N; u++) {
        const at = offset[u] + ARCS.slice(0, placed).filter((a) => a[0] === u).length, full = at === offset[u + 1], x = X(full ? at - 1 : at), late = f.p === "place" && now[0] === u && !instant ? 0.45 : 0;
        L.push({ k: `nx${u}`, t: "line", x, y: 357, x2: x, y2: 340, head: 7, c: `${c(u)} is-bold`, o: full ? 0 : 1, delay: late, g: 0.1 }, { k: `nt${u}`, t: "text", x, y: 367, s: `next[${u}]`, c: `is-code ${c(u)}`, f: 11, o: full ? 0 : 1, delay: late });
      }
      board.draw(L, instant);
      board.follow(f.p === "start" ? 0 : f.p === "count" ? X(now[0] + 1) : f.p === "sum" ? X(2) : X(f.p === "place" ? place[f.i] : offset[chosen]), instant);
      ui.setCaption(say(f));
    }
    function say(f) {
      const now = ARCS[f.i || 0], a = offset[chosen], b = offset[chosen + 1], more = "Click any vertex to inspect its slice.";
      if (f.p === "start") return "Edges arrive in arbitrary order. To pack each vertex's outgoing edges contiguously, we first count out-degrees.";
      if (f.p === "count") return f.i ? "Remaining edges increment their source vertex's shifted degree count." : `Edge (${now[0]} → ${now[1]}) increments \`offset[${now[0] + 1}]\`; counts are stored shifted one slot right.`;
      if (f.p === "sum") return "An exclusive prefix sum turns degree counts into start indices: vertex `u`'s adjacency slice now begins at `offset[u]` in `target` and `weight`.";
      if (f.p === "place") return f.i ? "Each remaining edge writes into its source vertex's next cursor slot." : `In a second pass, edge (${now[0]} → ${now[1]}) writes to \`next[${now[0]}]\` = ${place[0]} and advances the cursor.`;
      return b - a > 1 ? `Vertex ${chosen}'s outgoing edges sit contiguously at indices \`offset[${chosen}]\` = ${a} through \`offset[${chosen + 1}] - 1\` = ${b - 1}. ${more}` : `Vertex ${chosen} has a single outgoing edge at index \`offset[${chosen}]\` = ${a} (next slice starts at \`offset[${chosen + 1}]\` = ${b}). ${more}`;
    }
    const player = new Player(fig, { frames: F, interval: 900, say: (f) => say(f), apply: (f, i, instant) => draw(f, instant) });
    board.pick((key) => { if (!/^n\d$/.test(key)) return; chosen = +key.slice(1); player.pause(); player.touched = true; if (player.i === F.length - 1) draw(F[F.length - 1], false); else player.go(F.length - 1, false); });
    draw(F[0], true);
    player.playWhenVisible();
  });

  /* ------------------------------------------- Dijkstra with lazy deletion */
  register("dijkstra-lazy", (fig) => {
    // The keys of the heap stand on an axis at their distance, so the smallest one is always the leftmost.
    const P = [[56, 126], [272, 46], [272, 206], [490, 126], [702, 46], [810, 160]], BELOW = [1, 0, 1, 1, 0, 1], ARCS = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 1], [2, 3], [3, 4], [4, 5]], length = [4, 1, 1, 6, 2, 5, 3, 2];
    const N = P.length, R = 19, W = 868, H = 396, AX = 58, AW = 770, AY = 334;
    const ui = frame(fig, { title: "Dijkstra's algorithm with lazy heap deletion" });
    const board = new Board(ui, W, H, { min: 660 });
    const show = facts(ui.stage);
    let F = [], top = 10;
    function run() {
      const dist = Array(N).fill(Infinity), heap = [], done = [], gone = [], out = [];
      let id = 0;
      const snap = (more) => out.push({ dist: dist.slice(), heap: heap.map((k) => ({ ...k, old: k.d !== dist[k.v] })), done: done.slice(), gone: gone.slice(), pushed: id, ...more });
      const push = (d, v, from) => { dist[v] = d; heap.push({ id: id++, d, v, from }); };
      push(0, 0, 0);
      snap({ p: "start", hold: 2.4 });
      while (heap.length) {
        heap.sort((a, b) => a.d - b.d || a.v - b.v);
        const key = heap.shift(), old = key.d !== dist[key.v], first = !gone.length;
        (old ? gone : done).push(key);
        snap({ p: old ? "skip" : "pop", key, hold: old && first ? 2.4 : old ? 1.7 : 1.1 });
        if (old) continue;
        const tries = [];
        ARCS.forEach(([u, v], e) => { if (u === key.v) { const nd = key.d + length[e], was = dist[v]; tries.push({ e, v, nd, was, good: nd < was }); if (nd < was) push(nd, v, u); } });
        if (tries.length) snap({ p: "relax", key, tries, hold: tries.some((q) => q.good && q.was < Infinity) ? 2 : 1.4 });
      }
      snap({ p: "end" });
      top = Math.max(10, ...out.flatMap((s) => s.heap.map((k) => k.d)));
      tell(out);
      return out;
    }
    const X = (d) => AX + (AW * d) / top;
    function draw(f, instant) {
      const L = [], now = f.key && f.p !== "end" ? f.key : null, tried = new Map((f.tries || []).map((q) => [q.e, q])), done = new Set(f.done.map((k) => k.v));
      ARCS.forEach(([u, v], e) => {
        const g = arc(P[u], P[v], R), q = tried.get(e);
        L.push({ k: `e${e}`, t: "line", x: g.x, y: g.y, x2: g.x2, y2: g.y2, head: 10, c: q ? (q.good ? "is-cur is-bold" : "is-bad is-bold") : "", o: q || !f.tries ? 1 : 0.55, g: q ? 0.3 : 0 });
        L.push({ k: `w${e}`, t: "cell", x: g.mid[0], y: g.mid[1], w: 27, h: 21, r: 6, s: String(length[e]), f: 13, c: `is-pick${q ? (q.good ? " is-cur" : " is-bad") : ""}`, g: 0, z: 0.2, say: `the arc from ${u} to ${v} has length ${length[e]}` });
      });
      // The axis with the heap, and the keys that came out of it.
      L.push({ k: "ax", t: "line", x: AX - 24, y: AY, x2: W - 14, y2: AY, c: "is-axis" }, { k: "axn", t: "text", x: W - 14, y: AY + 17, a: "end", s: "distance", f: 12 }, { k: "hn", t: "text", x: 8, y: AY - 84, a: "start", s: "priority-queue entries", c: "is-strong", f: 13 });
      const step = top > 20 ? 5 : top > 12 ? 2 : 1;
      for (let d = 0; d <= top; d += step) if (X(d) < W - 90) L.push({ k: `ax${d}`, t: "text", x: X(d), y: AY + 14, s: String(d), c: "is-tick" });
      if (now) L.push({ k: "front", t: "line", x: X(now.d), y: AY - 70, x2: X(now.d), y2: AY, c: `${f.p === "skip" ? "is-bad" : "is-ok"} is-dash`, g: 0.1 });
      L.push({ k: "on", t: "text", x: 8, y: H - 18, a: "start", s: "settled", c: "is-strong", f: 13 }, { k: "sn", t: "text", x: 470, y: H - 18, a: "start", s: "stale (skipped)", c: "is-strong", f: 13 });
      const level = {};
      const dot = (k, x, y, c, more) => L.push({ k: `key${k.id}`, t: "dot", x, y, r: 13, s: String(k.v), f: 13, c, ...more });
      [...f.heap].sort((a, b) => a.d - b.d || a.v - b.v).forEach((k) => { const h = (level[k.d] = (level[k.d] || 0) + 1) - 1; dot(k, X(k.d), AY - 17 - 28 * h, k.old ? "is-bad is-ghost" : "is-cur is-f", { start: P[k.from], g: k.old ? 0 : 0.2, z: 0.5, time: 0.55, ease: "io" }); });
      f.done.forEach((k, i) => dot(k, 80 + 31 * i, H - 18, "is-ok is-f", { g: k === now ? 0.3 : 0.03, z: 0.3, time: 0.6, ease: "io" }));
      f.gone.forEach((k, i) => dot(k, 572 + 31 * i, H - 18, "is-bad", { g: k === now ? 0.3 : 0, z: 0.3, time: 0.6, ease: "io" }));
      P.forEach(([x, y], v) => {
        const d = f.dist[v], hit = (f.tries || []).find((q) => q.v === v && q.good), cur = now && now.v === v && f.p !== "skip";
        L.push({ k: `n${v}`, t: "dot", x, y, r: R, s: String(v), f: 16, c: done.has(v) ? (cur ? "is-ok is-f" : "is-ok") : d < Infinity ? "is-cur" : "", g: cur ? 0.3 : 0, z: 0.5 });
        L.push({ k: `d${v}`, t: "text", x, y: y + (BELOW[v] ? 34 : -33), s: d < Infinity ? String(d) : "∞", c: `is-num${done.has(v) ? " is-ok" : hit ? " is-cur" : ""}`, f: d < Infinity ? 17 : 18 });
      });
      board.draw(L, instant);
      board.follow(now ? P[now.v][0] : f.p === "end" ? 560 : 0, instant);
      const old = f.heap.filter((k) => k.old).length;
      show([["heap pushes", f.pushed], ["heap size", f.heap.length], ["stale entries", old, old ? "is-bad" : ""]]);
      ui.setCaption(f.cap);
    }
    // The captions of a run. Only the first step of its kind gets a long one.
    function tell(F) {
      const seen = new Set(), first = (what) => !seen.has(what) && seen.add(what), and = (q) => (q.length > 1 ? `Nodes ${q.map((e) => e.v).join(" and ")} are` : `Node ${q[0].v} is`);
      for (const f of F) {
        const v = f.key && f.key.v;
        if (f.p === "start") f.cap = "Labels show tentative shortest distances from source 0. Initially, the min-heap holds only `(0, node 0)`. Click any edge weight to alter it.";
        else if (f.p === "pop") {
          const tie = f.heap.find((q) => q.d === f.key.d && q.v > v);
          f.cap = first("pop") ? `Popping the sole entry settles source node ${v} at distance 0.` : first("reason") ? `Node ${v} has the minimum tentative distance. Because edge weights are non-negative, no unvisited path can improve it, so node ${v} is **settled**.` : `Node ${v} is popped and settled.${tie ? ` Node ${tie.v} ties in distance, broken by smaller vertex ID.` : ""}`;
        } else if (f.p === "skip") f.cap = first("skip") ? `Stale entry for node ${v}: its distance was already finalised via a shorter path, so we simply **discard** it.` : `Another stale heap entry for node ${v} — discarded on pop.`;
        else if (f.p === "relax") {
          const good = f.tries.filter((q) => q.good), late = good.filter((q) => q.was < Infinity), fresh = good.filter((q) => q.was === Infinity);
          if (!good.length) f.cap = `Outgoing edges from node ${v} yield no shorter paths, so nothing is pushed.`;
          else if (late.length) f.cap = first("late") ? `Relaxing through node ${v} improves node ${late[0].v}'s distance. Rather than running decrease-key, we push a fresh entry and **leave the stale one in the heap**.` : `Node ${late[0].v}'s distance improves too, pushing a fresh entry while leaving its stale entry behind.`;
          else f.cap = first("relax") ? `Relaxing outgoing edges from node ${v}: ${and(fresh)} discovered for the first time and pushed to the heap.` : `${and(fresh)} discovered and pushed to the heap.`;
        } else f.cap = `Heap empty; all shortest distances are final. ${f.gone.length ? `Of ${f.pushed} pushes, ${f.gone.length} ${f.gone.length > 1 ? "were" : "was"} stale and skipped lazily.` : "Zero stale entries occurred in this run."}`;
      }
    }
    F = run();
    const player = new Player(fig, { frames: F, interval: 1500, apply: (f, i, instant) => draw(f, instant) });
    board.pick((key) => { const q = /^w(\d)$/.exec(key); if (!q) return; length[+q[1]] = (length[+q[1]] % 9) + 1; F = run(); player.setFrames(F); player.touched = true; });
    draw(F[0], true);
    player.playWhenVisible();
  });

  /* ---------------------------------------------------------- d-ary heaps */
  register("dary-heap", (fig) => {
    // The same keys in two heaps, and the same operation on one clock. A step is one level.
    const KEYS = [12, 58, 57, 42, 40, 55, 2, 16, 43, 45, 25, 3, 44, 21, 17, 10, 20, 4, 1, 49, 51], W = 868, H = 384, X0 = [4, 446], HW = 418;
    const ui = frame(fig, { title: "Sift-down in binary versus d-ary heaps" });
    const board = new Board(ui, W, H, { min: 700 });
    const up = (d, i) => Math.floor((i - 1) / d);
    function make(d) {
      const a = [];
      for (const k of KEYS) { let i = a.length; a.push(k); while (i && a[up(d, i)] > a[i]) { const p = up(d, i); [a[p], a[i]] = [a[i], a[p]]; i = p; } }
      const n = a.length, wide = Array(n).fill(0), left = Array(n).fill(0), level = Array(n).fill(0), key = a[n - 1];
      const room = d > 2 ? 0.5 : 0;   // between the children of two keys
      for (let i = n - 1; i >= 0; i--) { wide[i] = wide[i] ? wide[i] + (i ? room : 0) : 1; if (i) wide[up(d, i)] += wide[i]; }
      for (let i = 1; i < n; i++) { const p = up(d, i); level[i] = level[p] + 1; left[i] = i === d * p + 1 ? left[p] + (p ? room / 2 : 0) : left[i - 1] + wide[i - 1]; }
      const place = range(n, (i) => [((left[i] + wide[i] / 2) * HW) / wide[0], 40 + 53 * level[i]]);
      // The states: the full heap, the last key at the top, and then one for each level that it moves down.
      const states = [{ a: a.slice(), at: -1 }], b = a.slice(0, n - 1);
      let at = 0;
      b[0] = key;
      for (;;) {
        const kids = range(d, (j) => d * at + 1 + j).filter((c) => c < n - 1), best = kids.reduce((p, c) => (p < 0 || b[c] < b[p] ? c : p), -1);
        states.push({ a: b.slice(), at, kids, best });
        if (best < 0 || b[best] >= key) break;
        [b[at], b[best]] = [b[best], b[at]];
        at = best;
      }
      return { d, n, key, min: a[0], place, states, moves: states.length - 2, w: Math.min(24, HW / wide[0] - 2) };
    }
    let trees = [make(2), make(4)];
    const steps = () => Math.max(...trees.map((t) => t.moves)) + 2;
    function draw(i, instant) {
      const L = [];
      trees.forEach((t, s) => {
        const x0 = X0[s], st = t.states[Math.min(i, t.states.length - 1)], end = i >= t.states.length - 1, levels = Math.max(0, Math.min(i - 1, t.moves)), id = `${s}-${t.d}`;
        L.push({ k: `h${s}`, t: "text", x: x0 + 4, y: 14, a: "start", s: `${t.d}-ary heap (${t.d} children/node)`, c: "is-strong", f: 14 });
        for (let c = 1; c < t.n; c++) { const [a, b] = t.place[up(t.d, c)], [x, y] = t.place[c], on = st.at >= 0 && up(t.d, c) === st.at && !end; L.push({ k: `l${id}-${c}`, t: "line", x: x0 + a, y: b + 12, x2: x0 + x, y2: y - 12, c: on ? "is-cur" : "", o: c === t.n - 1 && i ? 0 : on ? 1 : 0.6 }); }
        if (st.at >= 0 && !end && st.kids.length) { const [a, y] = t.place[st.kids[0]], b = t.place[st.kids[st.kids.length - 1]][0]; L.push({ k: `g${s}`, t: "area", x: x0 + a - t.w / 2 - 3, y: y - 16, w: b - a + t.w + 6, h: 32, r: 9, c: "is-cur", g: 0, z: 0, start: [x0 + t.place[st.at][0] - 16, t.place[st.at][1] - 16, 32, 32] }); }
        st.a.forEach((v, j) => {
          const [x, y] = t.place[j], me = v === t.key && i > 0, best = !end && st.best === j;
          L.push({ k: `k${id}-${v}`, t: "cell", x: x0 + x, y, w: t.w, h: 24, r: 6, s: String(v), f: 11, c: me ? "is-c0 is-f" : best ? "is-ok is-f" : i === 0 && j === 0 ? "is-ok is-f" : "", g: me || best ? 0.3 : 0, z: me ? 0.8 : 0.3, hop: me && i === 1 ? 26 : 0, ...(me && i === 1 ? { time: 0.7, ease: "io" } : {}) });
        });
        if (i === 1) L.push({ k: `k${id}-${t.min}`, t: "cell", x: x0 + t.place[0][0] + 92, y: 14, w: 24, h: 24, r: 6, s: String(t.min), f: 11, c: "is-ok is-f", g: 0.3, z: 0.8 });
        // The levels wait for each other. The dots are the comparisons on one level.
        const bw = 12 * t.d + 12;
        L.push({ k: `cl${s}`, t: "text", x: x0 + 4, y: 322, a: "start", s: "comparisons", f: 12.5 });
        for (let q = 0; q < t.moves; q++) {
          const x = x0 + 92 + q * (bw + 24), on = q < levels || (q === levels && i > 1 && !end), hot = q === i - 1 && !end;
          if (q) L.push({ k: `wa${id}-${q}`, t: "line", x: x - 21, y: 322, x2: x - 5, y2: 322, head: 7, c: on ? "is-cur" : "", o: on ? 1 : 0.5 });
          L.push({ k: `wb${id}-${q}`, t: "area", x, y: 309, w: bw, h: 26, r: 8, c: on ? "is-cur" : "", o: on ? 1 : 0.6, g: 0, z: 0 });
          for (let j = 0; j < t.d; j++) L.push({ k: `wd${id}-${q}-${j}`, t: "dot", x: x + 12 + 12 * j, y: 322, r: 3.8, c: on ? "is-cur is-f" : "is-slot", g: hot ? 0.3 : 0 });
        }
        L.push({ k: `ct${s}`, t: "text", x: x0 + 92, y: 358, a: "start", s: `${plural(t.moves, "level")} × ${t.d} = ${t.moves * t.d} comparisons`, c: "is-num", f: 14, o: end && i > 1 ? 1 : 0.35 });
      });
      board.draw(L, instant);
      board.follow(i === trees[1].moves + 1 ? W : 0, instant);
      ui.setCaption(say(i));
    }
    function say(i) {
      const [a, b] = trees, last = i === steps() - 1;
      if (!i) return `Both heaps store the same ${KEYS.length} keys. Increasing branching factor to ${b.d} on the right makes the tree shallower.`;
      if (i === 1) return "Extracting the minimum moves the last leaf to the root, which must now sift down to restore the heap invariant.";
      if (last) return b.d === 4 ? "Both heaps perform the same total comparisons, yet because each level depends on the previous swap, the shallower 4-ary heap has a shorter critical path." : "An 8-ary heap performs more total comparisons, yet all 8 children fit in one cache line — letting AVX-512 find their minimum in parallel.";
      if (i > b.moves) return "Sift-down has already completed on the shallower right heap while the binary heap is still descending.";
      return "At each level, we find the minimum child and swap downward if it is smaller than the sifting key.";
    }
    const frames = () => range(steps(), (i) => ({ i, hold: [2.2, 1.8, 1.8][i] || 1.1 }));
    const player = new Player(fig, { frames: frames(), interval: 1500, say: (f) => say(f.i), apply: (f, i, instant) => draw(f.i, instant) });
    tools(ui).toggle("Right branching factor", [["4", "4"], ["8", "8"]], "4", (v) => { trees = [make(2), make(+v)]; player.setFrames(frames()); player.play(); });
    draw(0, true);
    player.playWhenVisible();
  });

  /* ------------------------------------------ the smallest of 8 children */
  register("heap8-simd", (fig) => {
    // Three rounds of "swap and take the minimum". In round r, lane j meets lane j ^ FAR[r].
    const FAR = [4, 2, 1], NAMES = ["the two halves", "the quarters", "neighbouring lanes"], W = 868, H = 388, X = (j) => 164 + 89 * j, R = [84, 158, 232, 306], YB = 362, YP = 18;
    const ui = frame(fig, { title: "Branchless 8-way minimum with AVX-512" });
    const board = new Board(ui, W, H, { min: 700 });
    let keys = [7, 4, 9, 6, 2, 8, 5, 3], root = 14, rows = [];
    const F = [{ p: "load", hold: 1.6 }, ...FAR.flatMap((_, r) => [{ p: "swap", r, hold: r ? 1 : 1.7 }, { p: "min", r, hold: r ? 0.9 : 1.3 }]), { p: "mask", hold: 1.7 }, { p: "end" }];
    const start = () => { rows = [keys.slice()]; for (const far of FAR) rows.push(rows[rows.length - 1].map((v, j, a) => Math.min(v, a[j ^ far]))); };
    function draw(f, instant) {
      const L = [], done = f.p === "load" ? 0 : f.p === "swap" ? f.r : f.p === "min" ? f.r + 1 : 3, min = rows[3][0], win = keys.indexOf(min), found = f.p === "mask" || f.p === "end", end = f.p === "end";
      // The parent, and its children in one cache line.
      L.push({ k: "lp", t: "text", x: 112, y: YP, a: "end", s: "parent", c: "is-strong", f: 13 }, { k: "l0", t: "text", x: 112, y: R[0], a: "end", s: "8 children", c: "is-strong", f: 13 });
      for (let j = 0; j < 8; j++) L.push({ k: `pl${j}`, t: "line", x: X(3.5) + (j - 3.5) * 7, y: YP + 15, x2: X(j), y2: R[0] - 35, c: end && j === win ? "is-ok is-bold" : "", o: end && j === win ? 1 : 0.55, g: end && j === win ? 0.3 : 0 }, { k: `ix${j}`, t: "text", x: X(j), y: R[0] - 23, s: `child ${j}`, f: 11 });
      R.forEach((y, r) => L.push({ k: `rg${r}`, t: "area", x: X(0) - 44, y: y - 17, w: X(7) - X(0) + 88, h: 34, r: 9, c: r === done || (f.p === "swap" && r === f.r + 1) ? "is-cur" : "", o: r <= done + (f.p === "swap" ? 1 : 0) ? 1 : 0.5, g: 0, z: 0 }));
      ["", "min of 2", "min of 4", "min of 8"].forEach((s, r) => { if (r) L.push({ k: `l${r}`, t: "text", x: 112, y: R[r], a: "end", s, c: "is-strong", f: 13, o: r <= done ? 1 : 0.45 }); });
      // The lines of a round: the straight one is the lane itself, the other one comes from the swapped copy.
      FAR.forEach((far, r) => {
        const seen = r < done || (f.p === "swap" && r === f.r);
        if (!seen) return;
        for (let j = 0; j < 8; j++) for (const q of [j, j ^ far]) {
          const good = r < done && rows[r][q] === rows[r + 1][j], now = f.p === "swap" && r === f.r, back = found ? 0.4 : 1;
          L.push({ k: `b${r}-${q}-${j}`, t: "line", x: X(q), y: R[r] + 18, x2: X(j) + (now ? (q === j ? -19 : 19) : 0), y2: R[r + 1] - 18, c: now ? (q === j ? "is-c5" : "is-c0") : good ? "is-ok" : "is-axis", o: (now ? 0.9 : good ? 0.9 : 0.35) * back, start: [X(q), R[r] + 18], g: 0 });
        }
      });
      rows[0].forEach((v, j) => {
        const best = found && j === win;
        if (end && best) L.push({ k: "root", t: "cell", x: X(j), y: R[0], w: 80, h: 28, r: 7, s: String(root), f: 15, c: "is-c0 is-f", g: 0.3, z: 0.8, hop: 16 });
        else L.push({ k: `k${j}`, t: "cell", x: X(j), y: R[0], w: 80, h: 28, r: 7, s: String(v), f: 15, c: best ? "is-ok is-f" : done ? "" : "is-c5", g: best ? 0.3 : 0, z: 0.4 });
      });
      L.push(end ? { k: `k${win}`, t: "cell", x: X(3.5), y: YP, w: 80, h: 28, r: 7, s: String(min), f: 15, c: "is-ok is-f", g: 0.3, z: 0.8, hop: 16 } : { k: "root", t: "cell", x: X(3.5), y: YP, w: 80, h: 28, r: 7, s: String(root), f: 15, c: "is-c0 is-f", g: 0, z: 0.4 });
      for (let r = 1; r <= 3; r++) for (let j = 0; j < 8; j++) {
        const own = rows[r - 1][j], other = rows[r - 1][j ^ FAR[r - 1]], swap = f.p === "swap" && f.r === r - 1, half = (k, q, v, dx, c) => L.push({ k, t: "cell", x: X(j) + dx, y: R[r], w: 36, h: 28, r: 7, s: String(v), f: 14, c: `${c} is-f`, start: [X(q), R[r - 1]], time: 0.65, ease: "io", g: 0.05, z: 0.6 });
        if (swap) { half(`v${r}-${j}-a`, j, own, -20, "is-c5"); half(`v${r}-${j}-b`, j ^ FAR[r - 1], other, 20, "is-c0"); }
        else if (r <= done) L.push({ k: `v${r}-${j}-${own <= other ? "a" : "b"}`, t: "cell", x: X(j), y: R[r], w: 80, h: 28, r: 7, s: String(rows[r][j]), f: 15, c: r === done && !found ? "is-ok is-f" : "is-ok", o: found && r < 3 ? 0.5 : 1, g: r === done && !found ? 0.1 : 0, z: 0.5 });
      }
      // The mask: one bit for each lane, 1 where the minimum is equal to the key.
      L.push({ k: "lm", t: "text", x: 112, y: YB, a: "end", s: "mask", c: "is-strong", f: 13, o: found ? 1 : 0.45 });
      for (let j = 0; j < 8; j++) L.push(found ? { k: `m${j}`, t: "cell", x: X(j), y: YB, w: 34, h: 28, r: 7, s: keys[j] === min ? "1" : "0", f: 15, c: `is-mono${keys[j] === min ? " is-ok is-f" : ""}`, start: [X(j), R[3]], g: keys[j] === min ? 0.3 : 0, z: 0.4 } : { k: `ms${j}`, t: "cell", x: X(j), y: YB, w: 34, h: 28, r: 7, c: "is-slot" });
      if (end && win) L.push(...V.kit.bracket("cz", X(0) - 17, X(win - 1) + 17, YB + 22, "", { up: false }));
      board.draw(L, instant);
      board.follow(found ? X(win) : W / 2, instant);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.p === "load") return "All 8 children load into a single 512-bit vector register. Because vector minimum operates lane-wise across two registers, we reduce horizontally via shuffles.";
      if (f.p === "swap") return ["Round 1 permutes the two 4-lane halves, pairing every key (blue) with the lane 4 positions away (orange).", "Round 2 swaps adjacent 2-lane quarters.", "Round 3 swaps neighbouring odd/even lanes."][f.r];
      if (f.p === "min") return ["Lane-wise minimum retains the smaller of each pair, making both 4-lane halves identical.", "Every lane now holds the minimum of its 4-lane group.", "All 8 lanes now broadcast the **global minimum** across all 8 children."][f.r];
      if (f.p === "mask") return "Comparing the broadcast minimum against the original vector produces an 8-bit mask with a 1 at the winning lane.";
      return "`std::countr_zero` extracts the winning child's index directly; if smaller than the parent, it swaps upward.";
    }
    start();
    const player = new Player(fig, { frames: F, interval: 1700, say: (f) => say(f), apply: (f, i, instant) => draw(f, instant) });
    const rand = rng(11);
    tools(ui).button("Randomise keys", () => { keys = shuffle(range(60, (i) => i + 2), rand).slice(0, 8); root = Math.max(...keys) - Math.floor(rand() * 6) + 3; start(); player.setFrames(F); player.play(); });
    draw(F[0], true);
    player.playWhenVisible();
  });

  /* ---------------------------------------------- distances with versions */
  register("versioned", (fig) => {
    const N = 8, LAST = 4294967295, W = 868, H = 316, X = (j) => 206 + 88 * j, YV = 122, YD = 158, YR = 256;
    let tab = "one";
    const ui = frame(fig, { title: "O(1) array reset using query version stamps", tabs: [["one", "8 nodes"], ["many", "Short-query benchmark"]], tab: "one", onTab: (t) => { tab = t; open(); } });
    const board = new Board(ui, W, H, { min: 660 });
    const show = facts(ui.stage);
    // First view: what the arrays hold, and what a search reads. Each step changes the state a little.
    const steps = (() => {
      const node = range(N, () => ({ v: 0, d: 0 })), out = [];
      let q = 0, writes = 0;
      const snap = (more) => out.push({ q, writes, node: node.map((e) => ({ ...e })), ...more });
      const set = (j, d, say) => { node[j] = { v: q, d }; writes++; snap({ at: j, say, hold: out.length < 3 ? 1.5 : 1 }); };
      const next = (n, say, hold) => { q = n; writes = 1; snap({ fresh: true, say, hold }); };
      const REACH = "The search updates only vertices it actually visits; unvisited vertices retain stale versions.", STALE = "Query 2 starts at node 3; distances from query 1 stay in memory untouched and unread.";
      next(1, "Each vertex stores a distance and a **version** (the query ID that wrote it). At query 1, no version matches 1, so every entry reads as ∞.", 2.4);
      set(0, 0, "Starting at node 0 writes distance 0 tagged with query ID 1.");
      set(1, 4, REACH);
      set(3, 7, REACH);
      next(2, "Starting query 2 merely increments the query counter: old entries (version 1 ≠ 2) immediately read as ∞ with zero array writes.", 3);
      set(3, 0, STALE);
      set(5, 2, STALE);
      next(LAST, "After billions of queries, the 32-bit version counter reaches `UINT32_MAX`; nodes 0 and 1 still hold stale data from query 1.", 2.4);
      next(0, "One more increment wraps the counter to 0 — colliding with never-written entries and falsely treating their initial 0 distances as valid.", 2.8);
      next(1, "On the next query, the counter wraps back to 1, resurrecting stale distances from query 1. We must clear the version array once on wrap-around.", 3);
      return out;
    })();
    function draw(f, instant) {
      const L = [], wrap = steps.indexOf(f) > 7;
      L.push({ k: "qn", t: "text", x: 152, y: 34, a: "end", s: "current query ID", c: "is-strong", f: 13 }, { k: `q${f.q}${wrap}`, t: "cell", x: 162 + (f.q > 9 ? 80 : 33), y: 34, w: f.q > 9 ? 160 : 66, h: 40, r: 9, s: comma(f.q), f: 19, c: `${wrap ? "is-bad" : "is-cur"} is-f`, g: f.fresh ? 0.3 : 0.05, z: 0.6 });
      for (const [k, y, s] of [["lv", YV, "version"], ["ld", YD, "distance"], ["lr", YR, "effective value"]]) L.push({ k, t: "text", x: 152, y, a: "end", s, c: "is-strong", f: 13 });
      f.node.forEach((e, j) => {
        const fits = e.v === f.q, bad = fits && wrap, at = f.at === j, c = bad ? "is-bad" : fits ? "is-ok" : "";
        L.push({ k: `n${j}`, t: "text", x: X(j), y: 91, s: `node ${j}`, f: 12 });
        L.push({ k: `v${j}`, t: "cell", x: X(j), y: YV, w: 74, h: 32, r: 7, s: String(e.v), f: 15, c: `is-mono ${c}${at ? " is-f" : ""}`, o: fits ? 1 : 0.6, g: at ? 0.3 : 0, z: at ? 0.6 : 0.2 }, { k: `d${j}`, t: "cell", x: X(j), y: YD, w: 74, h: 32, r: 7, s: String(e.d), f: 15, c: `is-mono ${c}${at ? " is-f" : ""}`, o: fits ? 1 : 0.6, g: at ? 0.3 : 0, z: at ? 0.6 : 0.2 });
        L.push({ k: `a${j}`, t: "line", x: X(j), y: YD + 22, x2: X(j), y2: YR - 26, head: 8, c: bad ? "is-bad" : fits ? "is-ok" : "is-axis", o: fits ? 1 : 0.35, g: 0 });
        L.push({ k: `r${j}${fits ? "d" : "x"}`, t: "cell", x: X(j), y: YR, w: 74, h: 38, r: 9, s: fits ? String(e.d) : "∞", f: fits ? 18 : 20, c: fits ? `${c} is-f` : "is-slot", start: fits && !f.fresh ? [X(j), YD] : null, g: fits && (at || f.fresh) ? 0.3 : 0, z: 0.4 });
      });
      board.draw(L, instant);
      board.follow(f.at ? X(f.at) : 0, instant);
      show([["init writes (versioned)", f.fresh || f.writes ? 1 : 0, "is-ok"], ["init writes (plain fill)", N, "is-bad"]]);
      ui.setCaption(f.say);
    }
    // Second view: the same short queries with both arrays on one clock. A step has room for 10 writes.
    const COLS = 20, ROWS = 10, PER = 10, STEPS = 88, S = 19.6, PX = [10, 466];
    const near = (() => { const r = rng(5); return range(60, () => { const x = 1 + r() * (COLS - 2), y = 1 + r() * (ROWS - 2); return range(COLS * ROWS).map((i) => [i, Math.hypot((i % COLS) - x, Math.floor(i / COLS) - y)]).sort((a, b) => a[1] - b[1]).slice(0, 2 * PER).map((e) => e[0]); }); })();
    function state(way, t) {
      // Steps of one query: with clearing, all cells first. Then two steps for the search.
      const clear = way ? 0 : (COLS * ROWS) / PER, each = clear + 2, q = Math.floor(t / each), in1 = t % each, by = Array(COLS * ROWS).fill(-1);
      for (let p = 0; p <= q; p++) {
        const last = p === q, c = last ? Math.min(in1, clear) : clear, s = last ? Math.max(0, in1 - clear) : 2;
        if (!way) for (let i = 0; i < c * PER; i++) by[i] = -1;
        near[p].slice(0, s * PER).forEach((i) => { by[i] = p; });
      }
      return { q, by, sweep: !way && in1 < clear && t > 0 ? in1 : -1 };
    }
    function race(t, instant) {
      const L = [], st = [0, 1].map((w) => state(w, t));
      st.forEach((s, w) => {
        L.push({ k: `h${w}`, t: "text", x: PX[w], y: 14, a: "start", s: w ? "with version stamps" : "reset all nodes to ∞", c: "is-strong", f: 14 }, { k: `c${w}`, t: "text", x: PX[w] + COLS * S, y: 14, a: "end", s: plural(s.q, "query", "queries"), c: `is-num${w ? " is-ok" : ""}`, f: 16 });
        s.by.forEach((p, i) => {
          const c = i % COLS, r = Math.floor(i / COLS), now = p === s.q && s.sweep < 0, wipe = s.sweep >= 0 && Math.floor(i / PER) === s.sweep;
          L.push({ k: `z${w}-${i}`, t: "cell", x: PX[w] + S * (c + 0.5), y: 40 + S * (r + 0.5) + 6, w: 17, h: 17, r: 4, c: wipe ? "is-bad is-f" : now ? "is-ok is-f" : p >= 0 ? "is-c7" : "is-slot", o: now || wipe ? 1 : p >= 0 ? 0.55 : 1, g: wipe || now ? 0.12 : 0, z: now ? 0.4 : 0.1 });
        });
      });
      L.push({ k: "key1", t: "text", x: PX[0], y: 268, a: "start", s: "red: reset to ∞", c: "is-bad", f: 12 }, { k: "key2", t: "text", x: PX[1], y: 268, a: "start", s: "grey: stale (ignored)", f: 12 }, { k: "key3", t: "text", x: PX[1] + COLS * S, y: 268, a: "end", s: "green: active query", c: "is-ok", f: 12 });
      board.draw(L, instant);
      board.follow(t < 30 ? 0 : W, instant);
      show([["writes so far", comma(t * PER)], ["queries (full reset)", st[0].q], ["queries (versioned)", st[1].q, "is-ok"]]);
      ui.setCaption(tell(t));
    }
    const tell = (t) => (!t ? `Both arrays answer identical short queries that visit only ${2 * PER} of ${COLS * ROWS} vertices.` : t < STEPS ? `Left: every query must first sweep all ${COLS * ROWS} entries back to ∞. Right: starting a query costs a single counter increment.`
      : `Version stamping completed **${state(1, t).q}** queries versus ${state(0, t).q} with full resets — a 10× gap when clearing dominates short queries, as on road networks.`);
    const frames = () => (tab === "one" ? steps : range(STEPS + 1, (t) => ({ t, hold: t ? 0.075 : 1.2 })));
    const player = new Player(fig, { frames: steps, interval: 1700, say: (f) => f.say || tell(f.t), apply: (f, i, instant) => { if (f.say) draw(f, instant); else race(f.t, instant); } });
    function open() { player.setFrames(frames()); player.play(); }
    draw(steps[0], true);
    player.playWhenVisible();
  });
})();
