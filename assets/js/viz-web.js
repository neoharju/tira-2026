/* Figures for chapters 21 and 22: text search (the inverted index, intersections
   with galloping and SIMD, BM25, MaxScore, varints and Roaring bitmaps) and
   PageRank (the random surfer, power iteration, push and pull, the order of the
   nodes, forward push). Each figure runs the algorithm of the chapter's C++ code on
   small data, so the numbers in the captions are those of the algorithm. The
   figures are drawn with the kit (viz-kit.js).
   Part III pages load this file through the `viz` list in _config.yml. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame, reduced } = V;
  const { Board, Points, Lines, tools, facts, chart, curve, bracket, rng, range, comma, plural } = V.kit;

  const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  const letters = (s, f = 12.5) => 0.61 * f * s.length;     // the width of a text in the monospace font

  /* =================================================== chapter 21: text search */

  /* -------------------------------------------------- the inverted index */
  register("inverted-index", (fig) => {
    const W = 872, H = 420, X0 = 100, YW = 54, YD = 124, YP = [190, 218, 246], YO = 296, YA = [328, 366], YN = 402;
    const TONE = ["is-c5", "is-c0", "is-c1", "is-c3", "is-c6", "is-c2", "is-c7"];   // the colour of a term
    const texts = ["Red shoes, red socks.", "Running shoes!", "Red running shoes"];
    const ui = frame(fig, { title: "An index for three documents" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    let ix, query = "shoes", soft = false;

    // The two steps of build_index: the postings in the order of the documents, and then a counting sort by term.
    function build() {
      const ids = new Map(), last = [], posts = [], words = [];
      texts.forEach((text, d) => [...text.matchAll(/[A-Za-z0-9]+/g)].forEach((m, j, all) => {
        const term = m[0].toLowerCase(), fresh = !ids.has(term);
        if (fresh) { ids.set(term, ids.size); last.push(-1); }
        const t = ids.get(term), more = last[t] >= 0 && posts[last[t]].d === d;
        if (!more) { last[t] = posts.length; posts.push({ t, d, f: 0 }); }
        words.push({ d, j, t, term, fresh, more, p: last[t], f: ++posts[last[t]].f, text: m[0], tail: text.slice(m.index + m[0].length, all[j + 1] ? all[j + 1].index : text.length).trim() });
      }));
      const terms = [...ids.keys()], count = terms.map((_, t) => posts.filter((p) => p.t === t).length), offset = [0];
      count.forEach((c, t) => offset.push(offset[t] + c));
      const next = offset.slice();
      posts.forEach((p) => { p.at = next[p.t]++; });
      // The places of the words, of the terms and of the postings.
      const size = texts.map((_, d) => words.filter((w) => w.d === d).reduce((a, w) => a + 24 + letters(w.text) + 8 * w.tail.length, 22)), spare = (W - 28 - size[0] - size[1] - size[2]) / 3;
      const sheets = range(3, (d) => ({ x: size.slice(0, d).reduce((a, b) => a + b, 0) + d * (spare + 14), w: size[d] + spare }));
      const at = sheets.map((q) => q.x + 14);
      for (const w of words) { w.w = 18 + letters(w.text); w.x = at[w.d] + w.w / 2; at[w.d] += w.w + 6 + 8 * w.tail.length; }
      const TP = Math.min(193, (W - X0) / terms.length), PP = Math.min(96.5, (W - X0) / posts.length);
      ix = { words, terms, posts, count, offset, sheets, tw: TP - 10, pw: PP - 12, tx: (t) => X0 + (t + 0.5) * TP - 5, px: (p) => X0 + (p + 0.5) * PP - 6, edge: (p) => X0 + p * PP - 6 };
      const n = words.length;
      return [...range(n + 1, (read) => ({ read, hold: read < 3 ? 1.7 : 1 })), { read: n, step: "count", hold: 2 }, { read: n, step: "offset", hold: 2 }, ...[1, 2, 3].filter((k) => k < posts.length).map((placed) => ({ read: n, step: "place", placed, hold: placed < 2 ? 2 : 1 })), { read: n, step: "place", placed: posts.length, hold: 2 }, { read: n, step: "find", placed: posts.length }];
    }

    function draw(f, _, instant) {
      const { words, terms, posts, count, offset, sheets, tw, pw, tx, px, edge } = ix, n = words.length;
      const now = !f.step && f.read ? words[f.read - 1] : null, find = f.step === "find", hit = find ? terms.indexOf(query) : -1, sorted = f.step === "offset" || f.step === "place" || find;
      const list = [], wait = (s) => (instant ? 0 : s), name = (k, y, s, on = true) => list.push({ k, t: "text", x: X0 - 24, y, s, a: "end", c: on ? "is-strong" : "", o: on ? 1 : 0.6 });
      const mine = (d) => hit >= 0 && posts.some((p) => p.t === hit && p.d === d);

      sheets.forEach((q, d) => {
        list.push({ k: `s${d}`, t: "area", x: q.x, y: 2, w: q.w, h: 82, r: 12, c: `is-soft ${mine(d) ? TONE[hit] : ""}` }, { k: `sn${d}`, t: "text", x: q.x + 14, y: 20, s: `document ${d}`, a: "start", c: (now && now.d === d) || mine(d) ? "is-strong" : "" });
      });
      words.forEach((w, i) => {
        const cur = w === now, read = i < f.read;
        list.push({ k: `w${w.d}-${w.j}`, t: "cell", x: w.x, y: YW, w: w.w, h: 32, r: 7, s: w.text, f: 12.5, c: `is-mono ${TONE[w.t]} ${cur || w.t === hit ? "is-f" : ""}`, o: cur || w.t === hit ? 1 : read ? 0.5 : 1, g: cur || w.t === hit ? 0.3 : 0, z: cur ? 0.6 : 0 });
        if (w.tail) list.push({ k: `wt${w.d}-${w.j}`, t: "text", x: w.x + w.w / 2 + 3, y: YW + 3, s: w.tail, a: "start", c: "is-code" });
      });

      // The dictionary. A new word becomes a new entry, and a word that is there already flies to its entry.
      name("nd", YD, "dictionary");
      terms.forEach((term, t) => {
        const from = words.find((w) => w.t === t), known = words.indexOf(from) < f.read, on = (now && now.t === t) || t === hit;
        list.push({ k: `ts${t}`, t: "cell", x: tx(t), y: YD, w: tw, h: 34, r: 8, c: "is-slot bd-flat" });
        if (known) list.push({ k: `t${t}`, t: "cell", x: tx(t), y: YD, w: tw, h: 34, r: 8, s: `${term} → ${t}`, f: Math.min(13, 1.5 * tw / (term.length + 4)), c: `is-mono is-pick ${TONE[t]} ${on && find ? "is-f" : ""}`, o: find && hit >= 0 && !on ? 0.5 : 1, start: [from.x, YW, from.w, 32], g: on ? 0.3 : 0, z: on ? 0.5 : 0, say: `${term}, id ${t}. Enter shows its documents.` });
        if (f.step === "count") list.push({ k: `n${t}`, t: "text", x: tx(t), y: YD + 28, s: plural(count[t], "posting"), c: TONE[t], delay: wait(0.5), start: [tx(t), YP[0]] });
      });
      if (now && !now.fresh) list.push({ k: `fly${f.read}`, t: "cell", x: tx(now.t), y: YD, w: tw, h: 34, r: 8, s: `${now.term} → ${now.t}`, f: Math.min(13, 1.5 * tw / (now.term.length + 4)), c: `is-mono is-pick ${TONE[now.t]}`, start: [now.x, YW, now.w, 32], g: 0.3, z: 0.8 });

      // The postings in the order of the documents: the id of the term, the document, and how many times.
      if (!find) {
        ["term", "document", "count"].forEach((s, r) => name(`np${r}`, YP[r], s, f.read > 0));
        posts.forEach((p, k) => {
          const made = words.findIndex((w) => w.p === k) < f.read, cur = now && now.p === k, times = words.slice(0, f.read).filter((w) => w.p === k).length, gone = f.placed > k;
          const src = !instant && cur && !now.more ? { start: [tx(p.t), YD, 30, 20], delay: 0.38 } : {}, o = gone ? 0.3 : 1;
          list.push({ k: `ps${k}`, t: "cell", x: px(k), y: YP[1], w: pw + 6, h: 84, r: 9, c: "is-slot bd-flat" });
          if (!made) return;
          list.push({ k: `p0-${k}`, t: "cell", x: px(k), y: YP[0], w: pw, h: 22, r: 6, s: p.t, c: `is-mono is-f ${TONE[p.t]}`, o, g: f.step === "count" ? 0.25 : cur && !now.more ? 0.3 : 0, ...src },
            { k: `p1-${k}`, t: "cell", x: px(k), y: YP[1], w: pw, h: 28, r: 6, s: p.d, f: 14, c: `is-mono ${TONE[p.t]}`, o, g: cur && !now.more ? 0.3 : 0, ...src },
            { k: `p2-${k}`, t: "cell", x: px(k), y: YP[2], w: pw, h: 22, r: 6, s: `×${times}`, c: `is-mono ${TONE[p.t]} ${cur && now.more ? "is-f" : ""}`, o, g: cur ? 0.3 : 0, z: cur && now.more ? 0.8 : 0, ...src });
        });
      }

      // The arrays of the index. The counts become the lengths of the lists.
      name("no", YO, "offset", sorted); name("na", YA[0], "docs", sorted); name("nf", YA[1], "freqs", sorted);
      if (sorted) terms.forEach((term, t) => {
        const x = edge(offset[t]), w = edge(offset[t + 1]) - x, on = t === hit;
        list.push({ k: `a${t}`, t: "area", x: x + 2, y: YO + 13, w: w - 4, h: 76, r: 10, c: `${TONE[t]} ${on ? "" : "is-soft"}`, o: find && hit >= 0 && !on ? 0.4 : 1, start: [tx(t) - 20, YD + 18, 40, 6], delay: wait(0.09 * t) }, { k: `an${t}`, t: "text", x: x + w / 2, y: YN, s: term, c: TONE[t], f: Math.min(12, 1.7 * w / term.length), o: find && hit >= 0 && !on ? 0.4 : 1, start: [tx(t), YD + 28], delay: wait(0.09 * t) });
      });
      posts.forEach((_, k) => YA.forEach((y, r) => list.push({ k: `as${r}-${k}`, t: "cell", x: px(k), y, w: pw, h: r ? 26 : 32, r: 7, c: "is-slot bd-flat", o: sorted ? 0.8 : 1 })));
      if (sorted) offset.forEach((v, t) => list.push({ k: `o${t}`, t: "text", x: edge(v), y: YO, s: v, c: find && hit >= 0 && (t === hit || t === hit + 1) ? `is-num ${TONE[hit]}` : "is-num", o: find && hit >= 0 && t !== hit && t !== hit + 1 ? 0.4 : 1, start: [tx(Math.min(t, terms.length - 1)), YD + 28], delay: wait(0.09 * t) }));
      const old = f.placed === posts.length ? Math.min(3, posts.length - 1) : f.placed - 1;
      posts.forEach((p, k) => {
        if (!(k < f.placed)) return;
        const cur = f.step === "place" && k >= old, on = p.t === hit, src = instant || !cur ? {} : { delay: 0.17 * (k - old), hop: 16 };
        [[YP[1], p.d, 32, 15], [YP[2], `×${p.f}`, 26, 12]].forEach(([y, s, h, size], r) => list.push({ k: `v${r}-${k}`, t: "cell", x: px(p.at), y: YA[r], w: pw, h, r: 7, s, f: size, c: `is-mono ${TONE[p.t]} ${on ? "is-f" : ""}`, o: find && hit >= 0 && !on ? 0.4 : 1, g: cur || on ? 0.3 : 0, z: cur ? 0.6 : 0, start: [px(k), y, pw, r ? 22 : 28], ...src }));
      });
      // A search: from the dictionary to the list, and from the list to the documents.
      if (hit >= 0) {
        const x = (edge(offset[hit]) + edge(offset[hit + 1])) / 2;
        list.push({ k: `go${hit}`, t: "line", x: tx(hit), y: YD + 22, x2: x, y2: YO - 14, q: [tx(hit), YO - 50], head: 10, c: `is-bold is-flow ${TONE[hit]}` });
        posts.forEach((p) => { if (p.t === hit) list.push({ k: `b${hit}-${p.d}`, t: "cell", x: sheets[p.d].x + sheets[p.d].w - 30, y: 21, w: 36, h: 22, r: 11, s: `×${p.f}`, f: 12, c: `is-mono is-f ${TONE[hit]}`, start: [px(p.at), YA[0]], delay: wait(0.35 + 0.12 * p.d), g: 0.3, z: 0.2 }); });
      }
      board.draw(list, instant);

      ui.setCaption(say(f));
    }
    // Only the first word of its kind gets a long caption.
    function say(f) {
      const { words, terms, posts, offset } = ix, now = !f.step && f.read ? words[f.read - 1] : null, first = (kind) => words.findIndex(kind) === f.read - 1, hit = terms.indexOf(query);
      if (!f.step && !now) return "We want to know which documents contain a given word. To this end, we read the three documents once, from the first word to the last.";
      if (now && now.fresh) return first((w) => w.fresh) ? `“${now.term}” is a new term. The dictionary gives it the next free id, **${now.t}**, and its first posting says that it occurs once in document ${now.d}.` : `“${now.term}” is new as well and gets the id **${now.t}**.`;
      if (now && now.more) return first((w) => w.more) ? `“${now.term}” occurs in this document once more. Rather than adding a new posting, we increase the count of the last one to **${now.f}**.` : `“${now.term}” occurs once more in this document, which only changes the count.`;
      if (now) return first((w) => !w.fresh && !w.more) ? `“${now.term}” already has an id. But document ${now.d} is new for this term, which means that we need another posting.` : `“${now.term}” gets a posting for document ${now.d}.`;
      if (f.step === "count") return "All of the words have been read. Since the postings are in the order of the documents, the terms are mixed. We count how many postings belong to every term.";
      if (f.step === "offset") return "These counts are the lengths of the lists. A prefix sum turns them into the array `offset`, which tells us where the list of every term begins.";
      if (f.step === "place" && f.placed < posts.length) { const p = posts[f.placed - 1]; return `${f.placed === 1 ? "Now every posting moves to the next free place in the list of its term. The first" : f.placed === 2 ? "The second" : "The third"} one belongs to **${terms[p.t]}** and goes to place ${p.at}.`; }
      if (f.step === "place") return "The others follow in the same order. For this reason, the documents in every list are sorted, although we never sorted them.";
      if (hit >= 0) { const docs = posts.filter((q) => q.t === hit).map((q) => q.d); return `**${query}** has the id ${hit}, and its list goes from \`offset[${hit}]\` = ${offset[hit]} up to \`offset[${hit + 1}]\` = ${offset[hit + 1]}. We've found ${docs.length > 1 ? "documents" : "document"} ${andList(docs)} without reading any text.`; }
      return query ? `**${query}** isn't in the dictionary. A single search in the hash map is enough to know that no document contains it.` : "You can type a word or click on one in the dictionary.";
    }

    const player = new Player(fig, { frames: build(), interval: 1000, say: (f) => say(f), apply: (f, i, instant) => {
      draw(f, i, instant && !soft);
      const w = ix.words[f.read - 1], t = ix.terms.indexOf(query), p = ix.posts[(f.placed || 1) - 1];
      board.follow(f.read === 0 ? 0 : !f.step ? (w.x + ix.px(w.p)) / 2 : f.step === "place" && f.placed < ix.posts.length ? (ix.px(f.placed - 1) + ix.px(p.at)) / 2 : f.step === "find" && t >= 0 ? ix.px((ix.offset[t] + ix.offset[t + 1] - 1) / 2) : 0, instant);
    } });
    const T = tools(ui);
    const look = (word) => { query = word; player.pause(); if (player.i < player.frames.length - 1) player.go(player.frames.length - 1); else draw(player.frames[player.i], player.i, false); };
    const box = T.text("Find the word", { value: query, max: 12, width: 8, clean: (v) => v.toLowerCase().replace(/[^a-z0-9]/g, "") }, look);
    let count = 0;                                          // the dictionary has places for three new words
    T.text("Document 1 (3 words)", { value: texts[1], max: 26, width: 15, clean: (v) => { count = 0; return v.replace(/[A-Za-z0-9]+[^A-Za-z0-9]*/g, (m) => (++count > 3 ? "" : m)); } }, (v) => {
      texts[1] = v.trim();
      const end = player.i === player.frames.length - 1, frames = build();
      soft = true;
      player.i = end ? frames.length - 1 : 0;
      player.setFrames(frames, true);
      soft = false;
    });
    board.pick((k) => { const word = ix.terms[+k.replace(/^t/, "")]; if (word) { box.set(word); look(word); } });
    player.playWhenVisible();
  });

  /* ------------------------------------------- a merge and galloping, side by side */
  register("intersect-gallop", (fig) => {
    const W = 872, H = 402, N = 128, X0 = 82, Y0 = 356, YT = 66, P = (W - X0 - 8) / N;
    const ui = frame(fig, { title: "A merge and galloping" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });

    // b is a staircase: the height of a step is the value. Like in a real posting list, the gaps are small here and large there.
    const b = [], dice = rng(5);
    for (let i = 0, v = 3; i < N; i++) { b.push(v); v += 1 + Math.floor(dice() ** 1.6 * (4 + 5 * (1 + Math.sin(i / 10)))); }
    const X = (j) => X0 + (j + 0.5) * P, Y = (v) => Y0 - (v / b[N - 1]) * (Y0 - YT), low = (x) => { let j = 0; while (j < N && b[j] < x) j++; return j; };
    const missing = range(N - 1).find((j) => j >= 70 && b[j + 1] > b[j] + 2), FIRST = [b[21], b[missing] + 1, b[116]];   // the second value isn't in b
    let a = FIRST.slice(), run, soft = false;

    // The merge: one comparison in each round of the loop.
    function merge() {
      const looks = [];
      for (let i = 0, j = 0; i < a.length && j < N;) { looks.push({ i, j, hit: a[i] === b[j] }); if (a[i] < b[j]) i++; else if (b[j] < a[i]) j++; else { i++; j++; } }
      return looks;
    }
    // Galloping, as in the chapter: jumps of 1, 2, 4, 8 …, and then a binary search in the last jump.
    function gallop() {
      const looks = [];
      let lo = 0;
      a.forEach((x, i) => {
        let hi = lo, step = 1, last = -1;
        while (hi < N) {
          looks.push({ i, at: hi, kind: "jump", from: last });
          last = hi;
          if (b[hi] >= x) break;
          lo = hi + 1; hi += step; step *= 2;
        }
        let first = lo, len = Math.min(hi, N) - lo;
        const over = hi >= N ? last : -1;             // the last jump went past the end of b
        while (len > 0) {
          const half = len >> 1, mid = first + half;
          looks.push({ i, at: mid, kind: "search", lo: first, hi: first + len, over });
          if (b[mid] < x) { first = mid + 1; len -= half + 1; } else len = half;
        }
        lo = first;
        if (lo < N) looks.push({ i, at: lo, kind: "check", hit: b[lo] === x, over });
      });
      return looks;
    }
    // One comparison of both in each frame (or a few, if a is long). When one of them is ready, the other one goes on in larger steps.
    function build() {
      run = { m: merge(), g: gallop() };
      const M = run.m.length, G = run.g.length, both = Math.min(M, G), rest = Math.max(M, G), one = Math.ceil(both / 40), big = Math.max(one, Math.ceil((rest - both) / 10)), at = [];
      for (let c = 0; c < both; c += one) at.push(c);
      for (let c = both; c < rest + big; c += big) at.push(Math.min(c, rest));
      // The film waits where the text says something new: at the start, at the last jump, at the first look of a binary search and at its end.
      const slow = (q, next) => (!q ? 6 : one > 1 ? 1 : q.kind === "check" ? 3.5 : next && next.kind === "search" && q.kind === "jump" ? 3 : 1);
      return at.map((c) => ({ m: Math.min(c, M), g: Math.min(c, G), hold: c > G ? 1 : c === G ? 4 : slow(run.g[c - 1], run.g[c]) }));
    }

    function draw(f, i, instant) {
      const { m, g } = run, few = a.length <= 8, list = [], M = m.length, G = g.length, now = f.g && f.g <= G ? g[f.g - 1] : null, end = f.m === M && f.g === G;
      const walk = f.m ? m[f.m - 1] : { j: 0, i: 0 }, cur = now && f.g < G ? now : null;
      // The counters.
      [["merge", "is-c5", f.m, 96, 108], ["galloping", "is-c0", f.g, 356, 130]].forEach(([s, c, n, x, w], q) => list.push({ k: `cn${q}`, t: "dot", x, y: 24, r: 7, c: `is-f ${c}`, g: 0 }, { k: `ct${q}`, t: "text", x: x + 16, y: 24, s, a: "start", c: "is-strong", f: 13.5 }, { k: `cv${q}`, t: "text", x: x + w, y: 24, s: n, a: "end", c: `is-num ${c}`, f: 21 }, { k: `cu${q}`, t: "text", x: x + w + 8, y: 25, s: n === 1 ? "comparison" : "comparisons", a: "start" }));
      // The staircase. The merge puts a blue mark on each step that it looks at, and galloping fills the step.
      b.forEach((v, j) => list.push({ k: `b${j}`, t: "area", x: X(j) - P / 2 + 0.7, y: Y(v), w: P - 1.4, h: Y0 - Y(v), r: 1.5, c: "is-c7 bd-solid", o: 0.32 }));
      const seen = new Set(g.slice(0, f.g).map((q) => q.at));
      for (const j of seen) list.push({ k: `g${j}`, t: "area", x: X(j) - P / 2 + 0.7, y: Y(b[j]), w: P - 1.4, h: Y0 - Y(b[j]), r: 1.5, c: "is-c0 bd-solid", o: 0.85, start: [X(j) - P / 2 + 0.7, Y0, P - 1.4, 0] });
      const steps = f.m ? walk.j + 1 : 0;
      for (let j = 0; j < steps; j++) list.push({ k: `m${j}`, t: "area", x: X(j) - P / 2 + 0.2, y: Y(b[j]) - 2, w: P - 0.4, h: 4, r: 2, c: "is-c5 bd-solid", delay: instant ? 0 : Math.max(0, j - (m[Math.max(0, (i && player ? player.frames[i - 1].m : 0) - 1)] || walk).j) * 0.03 });
      list.push({ k: "base", t: "line", x: X0, y: Y0 + 1, x2: W - 8, y2: Y0 + 1, c: "is-axis" }, { k: "nb", t: "text", x: W - 8, y: Y0 + 34, s: `b: ${N} sorted values`, a: "end", c: "is-strong" }, few && { k: "na", t: "text", x: 40, y: 24, s: "a", c: "is-strong", f: 13.5 });

      // The values of a are heights: the place of a value is where its line meets the stairs.
      const found = (k) => { const q = g.slice(0, f.g).find((e) => e.i === k && e.kind === "check"), p = m.slice(0, f.m).find((e) => e.i === k && (e.hit || b[e.j] > a[k])); return q ? (q.hit ? "is-ok" : "is-bad") : p ? (p.hit ? "is-ok" : "is-bad") : ""; };
      const level = a.map((v) => Y(v));
      if (few) for (let k = level.length - 2; k >= 0; k--) level[k] = Math.max(level[k], level[k + 1] + 26);
      a.forEach((v, k) => {
        const j = Math.min(N - 1, low(v)), res = found(k), on = cur && cur.i === k, tone = res || (on ? "is-c0" : "is-c7");
        list.push({ k: `l${k}`, t: "line", x: few ? 66 : X0, y: Y(v), x2: X(j) - (few ? 9 : 4), y2: Y(v), c: `${tone} is-dash ${on ? "is-bold" : "is-hair"}`, o: on || res ? 0.9 : 0.6 });
        if (few) list.push({ k: `v${k}`, t: "cell", x: 40, y: level[k], w: 46, h: 23, r: 7, s: v, f: 12.5, c: `is-mono ${tone} ${on ? "is-f" : ""}`, g: on ? 0.3 : 0, z: 0.4 });
      });
      // The jumps for the value of the moment, and pale the ones before. The last one can go past the end of b.
      const hop = (q, c) => (q.kind === "jump" ? q.from >= 0 && [q.from, X(q.at), Y(b[q.at]) - 7, q.at - q.from] : q.over >= 0 && (!c || g[c - 1].over !== q.over || g[c - 1].i !== q.i) ? [q.over, W - 4, Y(b[N - 1]) - 6, 0] : null);
      const tags = [], taken = a.map((v) => [[few ? 66 : X0, Y(v)], [X(Math.min(N - 1, low(v))), Y(v)]]);
      g.forEach((q, c) => {
        const mine = cur && q.i === cur.i, to = c < f.g || mine ? hop(q, c) : null;
        if (!to) return;
        const [p, x2, y2, s] = to, x1 = X(p), y1 = Y(b[p]) - 7, d = x2 - x1, top = Math.min(y1, y2) - 10 - Math.min(80, d * 0.42), bend = [(x1 + x2) / 2 - d * 0.12, top], on = (u, z) => (1 - u) ** 2 * [x1, y1][z] + 2 * u * (1 - u) * bend[z] + u * u * [x2, y2][z];
        taken.push(range(17, (e) => [on(e / 16, 0), on(e / 16, 1)]));
        if (c >= f.g) return;
        list.push({ k: `j${c}`, t: "line", x: x1, y: y1, x2, y2, q: bend, c: `is-c0 ${mine ? "is-bold" : ""}`, o: mine ? 1 : 0.42, head: d < 16 ? 0 : d < 30 ? 6 : 8, start: [x1, y1] });
        if (mine && s && d > 22) tags.push([`j${c}t`, (x1 + x2) / 2 - d * 0.06, on(0.5, 1) - 11, s]);
      });
      // A number stands above its jump, and it moves a bit where a line would go through it. Between very many lines, there is no number.
      const lines = (x, y, w) => taken.filter((p) => p.some(([px, py], e) => e && Math.min(p[e - 1][0], px) < x + w && Math.max(p[e - 1][0], px) > x - w && Math.min(p[e - 1][1], py) < y + 5.5 && Math.max(p[e - 1][1], py) > y - 5.5)).length;
      for (const [k, x, y, s] of tags) {
        const w = 2 + 4 * String(s).length, best = [[0, 0], [0, 3], [-5, 2], [5, 2], [0, -4], [-5, -3], [5, -3], [0, -8], [-9, 4], [9, 4], [-7, -7], [7, -7], [0, 24], [0, -13], [-15, 6], [15, 6]].map(([dx, dy]) => [x + dx, y + dy, lines(x + dx, y + dy, w)]).reduce((p, q) => (q[2] < p[2] ? q : p));
        if (!best[2]) list.push({ k, t: "text", x: best[0], y: best[1], s, c: "is-num is-c0", f: 12 });
      }
      if (cur && cur.kind === "search") { const x1 = X(cur.lo) - P / 2, x2 = X(cur.hi - 1) + P / 2; list.push(...bracket("rg", x1, x2, Y0 + 14, "", { up: false, c: "is-c0" }), { k: "rgt", t: "text", x: x1 - 10, y: Y0 + 15, s: "binary search", a: "end", c: "is-c0" }); }
      if (cur) list.push({ k: "probe", t: "cell", x: X(cur.at), y: (Y(b[cur.at]) + Y0) / 2, w: P + 1, h: Y0 - Y(b[cur.at]) + 2, r: 2, c: "is-c0 is-f", g: 0.3, z: 0.4 });
      a.forEach((v, k) => { const j = Math.min(N - 1, low(v)), res = found(k); list.push({ k: `h${k}`, t: "dot", x: X(j), y: Y(v), r: few ? 7 : 3.5, c: `is-f is-grab ${res || "is-c7"}`, g: res && few ? 0.2 : 0, z: 0.5, say: `the value ${v} of a. Enter takes it.` }); });
      if (f.m && f.m < M) list.push({ k: "walk", t: "dot", x: X(walk.j), y: Y(b[walk.j]) - 9, r: 6, c: "is-f is-c5", g: 0.3, z: 0.8, time: instant ? 0 : 0.4, ease: "lin" });
      board.draw(list, instant);

      ui.setCaption(say(f));
    }
    // The first search gets a caption for every part of it, the others get one.
    function say(f) {
      const M = run.m.length, G = run.g.length, q = f.g && f.g < G ? run.g[f.g - 1] : null, x = q && a[q.i], here = q && b[q.at], same = (hit) => run.g.findIndex((r) => r.kind === "check" && r.hit === hit) === f.g - 1;
      if (!f.m && !f.g) return "We look for the values of `a` in the long list `b`, drawn as a flight of stairs. The merge (blue) climbs one step at a time, whereas galloping (orange) jumps.";
      if (f.m === M && f.g === G) return M > G ? `The merge looks at every value on its way and needs **${M} comparisons**. Galloping gets by with **${G}** and never reads the grey steps. You can drag the values of \`a\` along the stairs.` : `With ${a.length} values in \`a\`, the jumps are short, and every value requires a binary search as well. Galloping needs **${G} comparisons**, compared to only **${M}** for the merge.`;
      if (!q) return "Galloping is finished, while the merge still climbs one step after another.";
      if (f.m === M && f.g > M) return "The merge is finished, while galloping still works on its many short jumps.";
      if (a.length > 5) return "For every value of `a`, galloping needs a few jumps and a binary search. The merge climbs the stairs only once.";
      if (q.kind === "check") return q.hit ? `**${x}** is in both lists.${same(true) ? " The next search starts right here, since the next value of `a` is larger." : ""}` : `**${x}** isn't in \`b\`${same(false) ? `: the search ends at ${here}, which is already larger` : " either"}.`;
      if (q.over >= 0) return "This time, the last jump goes past the end of `b`. The binary search takes place in the rest of the list.";
      if (q.i) return `The search for **${x}** works in the same way. It begins with short jumps again.`;
      if (q.kind === "search") return "A binary search in the last jump finds the right step.";
      return here < x ? `Galloping looks for **${x}** and jumps twice as far every time, until the value is no longer too small.` : `This value isn't smaller than **${x}** any more. The step that we're looking for must be somewhere in the last jump.`;
    }

    let player = null;
    player = new Player(fig, { frames: build(), interval: 440, say: (f) => say(f), apply: (f, i, instant) => { draw(f, i, instant && !soft); if (!soft) board.follow(f.g ? X(run.g[f.g - 1].at) : 0, instant); } });
    // After a change, the figure shows the result at once.
    const change = () => { const frames = build(); soft = true; player.i = frames.length - 1; player.setFrames(frames, true); soft = false; };
    const T = tools(ui);
    T.button("Start again", () => { player.pause(); player.go(0); player.play(); }, "is-primary");
    T.slider("Values in a", { min: 1, max: 40, value: 3 }, (n) => {
      const d = rng(n);
      a = n === FIRST.length ? FIRST.slice() : range(n, (k) => { const j = Math.min(N - 2, Math.floor((k + 0.2 + 0.6 * d()) * N / n)); return b[j] + (d() < 0.4 ? 1 : 0); });
      a = [...new Set(a)].sort((p, q) => p - q);
      change();
    });
    board.drag((k, x) => {
      const i = +k.slice(1), u = Math.max(0, Math.min(N - 0.01, (x - X0) / P)), j = Math.floor(u), v = b[j] + (u - j > 0.5 && b[j] + 1 !== b[j + 1] ? 1 : 0);
      const v2 = Math.max(i ? a[i - 1] + 1 : 0, Math.min(i < a.length - 1 ? a[i + 1] - 1 : b[N - 1], v));
      if (v2 !== a[i]) { a[i] = v2; change(); }
    });
    player.playWhenVisible();
  });

  /* ----------------------------------- all pairs of two registers, with rotations */
  register("simd-intersect", (fig) => {
    const W = 872, H = 420, LX = 84, YA = 46, YB = 94;
    const FIRST = [[3, 8, 11, 15, 21, 24, 30, 37, 41, 44, 48, 52, 58, 60, 63, 70, 72, 75, 79, 84, 88, 90, 93, 97], [2, 5, 6, 8, 21, 30, 33, 35, 37, 40, 41, 46, 52, 55, 57, 60, 63, 66, 69, 72, 77, 79, 85, 88]];
    const ui = frame(fig, { title: "Comparing all pairs of two registers" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    let [a, b] = FIRST, L = 8, LW = 60, CW = 52, seed = 1, passes, soft = false;
    const laneX = (i) => LX + i * LW + CW / 2;

    // The loop of the chapter: compare, turn b by one lane, compare again …, then the mask, the shuffle and the store.
    function build() {
      const out = [], frames = [];
      let ia = 0, ib = 0;
      passes = [];
      while (passes.length < 3 && ia + L <= a.length && ib + L <= b.length) {
        const va = a.slice(ia, ia + L), vb = b.slice(ib, ib + L), hits = va.map((v) => vb.indexOf(v)), at = passes.length, before = out.length;
        va.forEach((v, i) => { if (hits[i] >= 0) out.push(v); });
        const move = va[L - 1] < vb[L - 1] ? "a" : va[L - 1] > vb[L - 1] ? "b" : "both";
        passes.push({ ia, ib, va, vb, turn: hits.map((j, i) => (j < 0 ? -1 : (j - i + L) % L)), lanes: range(L).filter((i) => hits[i] >= 0), mask: hits.reduce((m, j, i) => m + (j >= 0 ? 2 ** i : 0), 0), before, out: out.slice(), move });
        if (!at) frames.push({ at, r: -1, hold: 2.4 }, ...range(L, (r) => ({ at, r, hold: !r ? 2 : passes[0].turn.includes(r) ? 1.4 : 0.8 })), ...["mask", "pack", "store", "last"].map((step) => ({ at, r: L - 1, step, hold: 2.2 })));
        else frames.push(...["fast", "pack", "store", "last"].map((step) => ({ at, r: L - 1, step, hold: 1.3 })));   // the later blocks: all turns in one frame
        if (move !== "b") ia += L;
        if (move !== "a") ib += L;
      }
      return frames;
    }

    function draw(f, _, instant) {
      const p = passes[f.at], RH = L === 8 ? 29 : 58, YM = YB + RH * L + 12, YP = YM + 48, RX = LX + L * LW + 34, list = [], wait = (s) => (instant ? 0 : s), step = f.step || "turn", fast = step === "fast";
      const done = step === "last", packed = step === "pack" || step === "store" || done, bits = step === "mask" || packed, late = f.at && step === "pack" ? 0.45 : 0, name = (k, y, s, o = 1) => list.push({ k, t: "text", x: LX - 18, y, s, a: "end", c: "is-strong", o });
      // Everything in one column is in the same lane.
      range(L).forEach((i) => list.push({ k: `lane${i}`, t: "area", x: laneX(i) - CW / 2 - 1, y: 18, w: CW + 2, h: YP + 4, r: 10, c: "is-c7 is-soft" }, { k: `ln${i}`, t: "text", x: laneX(i), y: 8, s: i ? i : "lane 0", c: "is-tick" }));
      name("na", YA, "a"); name("nb", YB, "b");
      // The two lists. The first lanes are in the registers, and the next values wait at the right.
      for (const [q, v, from, y, tone] of [["a", a, p.ia, YA, "is-c5"], ["b", b, p.ib, YB, "is-c0"]]) v.forEach((x, n) => {
        const i = n - from, hit = q === "a" && !fast && i >= 0 && i < L && p.turn[i] >= 0 && p.turn[i] <= f.r, hot = q === "b" && !fast && i >= 0 && i < L && p.turn[i] === 0 && f.r >= 0, last = done && i === L - 1;
        if (i < -L || laneX(i) > W - 20) return;
        list.push({ k: `${q}${n}`, t: "cell", x: laneX(i), y, w: CW, h: q === "a" ? 34 : 28, r: 7, s: x, f: 14, c: `is-mono ${last ? "is-cur is-f" : hit || hot ? "is-ok is-f" : tone}`, o: i < 0 ? 0 : i >= L ? 0.35 : 1, g: last || (hit && p.turn[i] === f.r && step === "turn") || (hot && f.r === 0) ? 0.3 : 0, z: last ? 0.6 : 0 });
      });
      // The register of b after each turn. Each value moves one lane to the left, and the first one flies to the end.
      for (let r = 1; r <= f.r; r++) range(L).forEach((i) => {
        const v = p.vb[(i + r) % L], hit = p.turn[i] === r, y = YB + RH * r, now = r === f.r && step === "turn";
        list.push({ k: `t${f.at}-${r}-${i}`, t: "cell", x: laneX(i), y, w: CW, h: L === 8 ? 24 : 34, r: 6, s: v, f: 13, c: `is-mono ${hit ? "is-ok is-f" : "is-c0"}`, o: hit || now ? 1 : 0.42, start: [laneX(i === L - 1 ? 0 : i + 1), y - RH, CW, 24], hop: i === L - 1 ? 26 : 0, delay: fast ? wait(0.3 + 0.08 * r) : 0, g: hit && now ? 0.3 : 0, z: hit && now ? 0.8 : i === L - 1 && now ? 0.5 : 0 });
      });
      if (!done && f.r > 0 && L === 8) list.push({ k: "turns", t: "text", x: LX - 18, y: YB + RH * f.r, s: `turn ${f.r}`, a: "end", c: "" });
      // The OR of all comparisons: a green cell falls down its column and becomes a bit.
      name("nm", YM, "mask", bits ? 1 : 0.45); name("np", YP, "packed", packed ? 1 : 0.45);
      range(L).forEach((i) => {
        const on = p.turn[i] >= 0, k = p.lanes.indexOf(i);
        list.push({ k: `ms${i}`, t: "cell", x: laneX(i), y: YM, w: CW, h: 24, r: 6, c: "is-slot bd-flat" }, { k: `ps${i}`, t: "cell", x: laneX(i), y: YP, w: CW, h: 32, r: 7, c: "is-slot bd-flat" });
        if (bits) list.push({ k: `m${f.at}-${i}`, t: "cell", x: laneX(i), y: YM, w: CW, h: 24, r: 6, s: on ? 1 : 0, f: 13, c: `is-mono ${on ? "is-ok is-f" : "is-c7"}`, o: on ? 1 : 0.6, start: [laneX(i), YB + RH * Math.max(0, p.turn[i])], delay: wait(on ? 0 : 0.1), g: on && step === "mask" ? 0.3 : 0 });
        if (packed && k >= 0) list.push({ k: `p${f.at}-${k}`, t: "cell", x: laneX(k), y: YP, w: CW, h: 32, r: 7, s: p.va[i], f: 14, c: "is-mono is-ok is-f", start: [laneX(i), YA], hop: 12, delay: wait(late + 0.12 * k), g: step === "pack" ? 0.3 : 0, z: step === "pack" ? 0.6 : 0 }, { k: `pl${f.at}-${k}`, t: "text", x: laneX(k), y: YP + 26, s: `from ${i}`, f: 11, delay: wait(late + 0.12 * k + 0.25) });
        if (packed && i >= p.lanes.length) list.push({ k: `x${f.at}-${i}`, t: "cell", x: laneX(i), y: YP, w: CW, h: 32, r: 7, s: "any", f: 11.5, c: "is-ghost", o: 0.6, delay: wait(late + 0.3) });
      });
      // The numbers at the right, and the output.
      const pairs = step === "turn" || !fast ? (f.r + 1) * L : L * L, was = fast ? 0 : f.r * L;
      list.push({ k: "pn", t: "text", x: RX, y: YB + 62, s: `${done ? L * L : pairs}`, a: "start", c: "is-num is-cur", f: 32, from: f.r >= 0 && !instant && (step === "turn" || fast) ? was : null, time: fast ? 0.9 : f.r >= 0 && step === "turn" ? 0.4 : null }, { k: "pt", t: "text", x: RX, y: YB + 90, s: `of ${L * L} pairs compared`, a: "start" });
      list.push({ k: "pi", t: "text", x: RX, y: YB + 110, s: `with ${plural(done || fast ? L : f.r + 1, "instruction")}`, a: "start" });
      const stored = step === "store" || done ? p.out : p.out.slice(0, p.before), lines = Math.max(1, Math.ceil(stored.length / 8));
      list.push({ k: "no", t: "text", x: RX, y: YP - 10 - 34 * lines, s: `out: ${plural(stored.length, "value")}`, a: "start", c: "is-strong" });
      stored.forEach((v, n) => list.push({ k: `o${n}`, t: "cell", x: RX + 15 + (n % 8) * 33, y: YP - 34 * (lines - 1 - Math.floor(n / 8)), w: 29, h: 28, r: 6, s: v, f: 12.5, c: "is-mono is-ok", start: [laneX(n - p.before), YP], hop: 24, delay: n >= p.before && step === "store" ? wait(0.1 * (n - p.before)) : 0, g: n >= p.before && step === "store" ? 0.3 : 0 }));
      board.draw(list, instant);

      ui.setCaption(say(f));
    }
    function say(f) {
      const p = passes[f.at], eq = p.lanes.filter((i) => p.turn[i] === f.r).map((i) => p.va[i]);
      if (f.at) return "The next blocks go through exactly the same steps, no matter how many of the values match. There's no branch that the CPU must guess.";
      if (f.r < 0) return `Both lists are sorted, and we load ${L} values of each of them. But a SIMD instruction can only compare a lane of \`a\` with the same lane of \`b\`.`;
      if (!f.step && !f.r) return eq.length ? `The first comparison finds **${andList(eq)}**, which ${eq.length > 1 ? "happen to be in the same lanes" : "happens to be in the same lane"} of both registers.` : "The first comparison finds nothing, since the values in the same lane are always different.";
      if (!f.step) return `We rotate \`b\` by one lane and compare again. After ${L - 1} rotations, every value of \`b\` has been in every lane.`;
      if (f.step === "mask") return "The OR of all comparisons gives us the **mask**. It has a 1 in every lane whose value of `a` is also somewhere in `b`.";
      if (f.step === "pack") return p.lanes.length ? `The mask selects one of ${2 ** L} shuffles from a table, which moves the matching values to the front.` : "The mask is 0, which means that there's nothing to move to the front.";
      if (f.step === "store") return `A single store writes all ${L} lanes. But the output only grows by the number of matches, and the next store writes over the rest.`;
      return p.move === "both" ? "Both blocks end with the same value, which means that both of them are finished." : `The block of \`${p.move}\` ends with the smaller value and can't have any more matches. We load the next ${L} values of \`${p.move}\`.`;
    }

    const player = new Player(fig, { frames: build(), interval: 1000, say: (f) => say(f), apply: (f, i, instant) => { draw(f, i, instant && !soft); board.follow(f.step === "store" ? W : 0, instant); } });
    const again = () => { soft = true; player.setFrames(build()); soft = false; if (!reduced.matches) player.play(); };
    const T = tools(ui);
    T.button("Other values", () => {
      const d = rng(seed++), some = () => { const v = []; let x = 1 + Math.floor(d() * 4); while (v.length < 24) { v.push(x); x += 1 + Math.floor(d() * 5); } return v; };
      a = some(); b = some();
      again();
    }, "is-primary");
    T.toggle("Register", [["8", "8 lanes (AVX2)"], ["4", "4 lanes (SSE)"]], "8", (k) => { L = +k; LW = L === 8 ? 60 : 96; CW = LW - 8; again(); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------ the term factor of BM25 */
  register("bm25-curve", (fig) => {
    const W = 872, H = 404, CX = 46, CW = 470, YT = 34, YB = 330, F = 12, SX = [614, 706, 798], SW = 66;
    const DOCS = [[0.5, "short", "is-c5", "half of the average"], [1, "average", "is-c1", ""], [2, "long", "is-c0", "double"]];
    const ui = frame(fig, { title: "The value of another occurrence" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    let k1 = 1.2, b = 0.75, moved = "", held = false;
    const factor = (f, len) => (f ? (f * (k1 + 1)) / (f + k1 * (1 - b + b * len)) : 0);

    function draw(f, _, instant) {
      const top = Math.max(3, k1 + 1.35), list = [], limit = k1 + 1;
      const ax = chart({ x: CX, y: YT, w: CW, h: YB - YT, xs: [0, F + 0.4], ys: [0, top], xt: range(F / 2, (i) => 2 * i + 2), yt: range(Math.floor(top) + 1), xname: "f, how often the word is in the document" });
      list.push(...ax.shapes, { k: "sb", t: "line", x: SX[0] - 44, y: YB, x2: SX[2] + 44, y2: YB, c: "is-axis" });
      // No curve and no pile reaches the limit.
      list.push({ k: "lim", t: "line", x: CX, y: ax.Y(limit), x2: SX[2] + 44, y2: ax.Y(limit), c: "is-dash is-c7" }, { k: "limt", t: "text", x: CX + 8, y: ax.Y(limit) - 17, s: `k₁ + 1 = ${limit.toFixed(1)}`, a: "start", c: "is-strong" });
      DOCS.forEach(([len, name, tone, note], q) => {
        const at = (n) => ax.Y(factor(n, len)), x = SX[q], now = at(f);
        list.push(...curve(`c${q}`, range(49, (i) => { const u = F * (i / 48) ** 1.6; return [ax.X(u), at(u)]; }), `${tone} is-bold`, { o: 0.75 }));
        for (let n = 1; n <= F; n++) if (n !== f) list.push({ k: `d${q}-${n}`, t: "dot", x: ax.X(n), y: at(n), r: 3, c: `is-f ${tone} bd-flat`, o: n < f ? 1 : 0.55 });
        list.push({ k: `h${q}`, t: "line", x: ax.X(f) + 11, y: now, x2: x - SW / 2, y2: now, c: `${tone} is-dash is-hair`, o: 0.55 });
      });
      // One block for each occurrence: its height is what this occurrence adds.
      DOCS.forEach(([len, name, tone, note], q) => {
        const at = (n) => ax.Y(factor(n, len)), x = SX[q];
        for (let n = 1; n <= f; n++) {
          const y1 = at(n - 1), y2 = at(n), h = y1 - y2, more = factor(n, len) - factor(n - 1, len);
          if (h > 0.4) list.push({ k: `s${q}-${n}`, t: "cell", x, y: (y1 + y2) / 2, w: SW, h: Math.max(0.8, h - 1.6), r: Math.min(5, h / 3), s: h > 17 ? `+${more.toFixed(2)}` : "", f: 11.5, c: `is-mono ${tone} ${n === f ? "is-f" : ""}`, start: [ax.X(n), y2, 12, 12], g: n === f && q === 1 ? 0.3 : 0, z: n === f ? 0.5 : 0, delay: instant ? 0 : 0.08 * q });
        }
        list.push({ k: `v${q}`, t: "text", x, y: at(f) - ax.Y(limit) < 25 ? ax.Y(limit) - 13 : at(f) - 13, s: factor(f, len).toFixed(2), c: `is-num ${tone}`, f: 14 });
        list.push({ k: `n${q}`, t: "text", x, y: YB + 16, s: name, c: "is-strong" }, { k: `l${q}`, t: "area", x: x - 21 * len, y: YB + 29, w: 42 * len, h: 9, r: 4.5, c: `${tone} bd-solid`, o: 0.8 }, note && { k: `m${q}`, t: "text", x, y: YB + 52, s: note, f: 11 });
        list.push({ k: `p${q}`, t: "dot", x: ax.X(f), y: at(f), r: 8, c: `is-f is-grab ${tone}`, g: q === 1 ? 0.3 : 0.25, z: 0.6, say: `${name} document, f = ${f}, factor ${factor(f, len).toFixed(2)}` });
      });
      board.draw(list.filter(Boolean), instant);

      ui.setCaption(say(f));
    }
    function say(f) {
      const limit = (k1 + 1).toFixed(1);
      if (moved === "b" && b === 0) return "With b = 0, the length of a document doesn't matter at all, and the three curves coincide.";
      if (moved === "b" && b === 1) return "With b = 1, only the ratio of f and the length counts. Four occurrences in the long document are worth as much as a single one in the short document.";
      if (moved === "k" && k1 === 0) return "With k₁ = 0, only the first occurrence counts, whatever the length of the document.";
      if (moved === "k") return k1 < 1.2 ? `With a smaller k₁, the curves flatten earlier and further occurrences are worth almost nothing. The limit is now ${limit}.` : `With a larger k₁, it takes longer until the curves flatten. The limit is now ${limit}.`;
      if (moved === "b") return `With b = ${b.toFixed(2)}, the length matters ${b < 0.75 ? "less and the curves move closer together" : "more and the curves move apart"}.`;
      if (f === 1) return `The word occurs only once. In a document of average length, this is worth **${factor(1, 1).toFixed(2)}**. In a long document it's worth less, since such a document has more of every word.`;
      return `Every further occurrence adds less than the one before. The curves approach ${limit} but never get there, no matter how often the word occurs.`;
    }

    const player = new Player(fig, { frames: range(F, (i) => ({ f: i + 1, hold: i ? (i < 4 ? 1.6 : 1) : 3 })), interval: 800, say: ({ f }) => say(f), apply: ({ f }, i, instant) => { if (!instant) moved = ""; draw(f, i, instant); if (!held) board.follow(f < 3 ? 0 : W, instant); } });
    const change = (what, set) => (v) => { set(v); moved = Math.abs(what === "k" ? k1 - 1.2 : b - 0.75) < 0.01 ? "" : what; player.pause(); player.touched = true; draw(player.i + 1, 0, false); };
    const T = tools(ui);
    T.slider("k₁", { min: 0, max: 3, step: 0.1, value: k1, format: (v) => v.toFixed(1) }, change("k", (v) => { k1 = v; }));
    T.slider("b", { min: 0, max: 1, step: 0.05, value: b, format: (v) => v.toFixed(2) }, change("b", (v) => { b = v; }));
    board.drag((k, x) => { const f = Math.max(1, Math.min(F, Math.round((x - CX) / CW * (F + 0.4)))); if (f !== player.i + 1) { player.pause(); held = true; player.go(f - 1); held = false; } });
    player.playWhenVisible();
  });

  /* ----------------------------------------------------------- MaxScore */
  register("maxscore", (fig) => {
    const W = 872, H = 394, N = 24, U = 16.2, Y0 = 350, X0 = 98, P = 20.4, XC = 690;
    // Three terms with their postings (document, impact), sorted by their largest impact.
    const TERMS = [
      { name: "ba", tone: "is-c3", post: [[0, 2], [1, 3], [2, 1], [3, 2], [4, 3], [6, 2], [7, 1], [8, 2], [9, 3], [10, 1], [11, 2], [13, 1], [14, 3], [15, 2], [16, 1], [17, 3], [19, 2], [20, 2], [21, 1], [22, 3], [23, 1]] },
      { name: "kuto", tone: "is-c1", post: [[1, 5], [6, 6], [11, 4], [14, 6], [17, 3], [22, 5]] },
      { name: "rimi", tone: "is-c0", post: [[9, 9], [20, 8]] },
    ];
    const max = TERMS.map((t) => Math.max(...t.post.map((p) => p[1]))), bound = [0], all = TERMS.reduce((a, t) => a + t.post.length, 0);
    max.forEach((m, t) => bound.push(bound[t] + m));
    const ui = frame(fig, { title: "MaxScore with three query words" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    let K = 2, look = -1, soft = false;
    const X = (d) => X0 + (d + 0.5) * P, Y = (v) => Y0 - v * U, best = () => (K === 1 ? "the best document" : `the best ${["", "", "two", "three"][K]}`), top = () => (K === 1 ? best() : `one of ${best()}`);

    // The algorithm of task 4, one document at a time. Each step of it is a frame.
    function build() {
      const frames = [], cur = [0, 0, 0], used = new Set();
      let heap = [], theta = 0, first = 0, at = null;
      const snap = (o) => frames.push({ heap: heap.slice(), theta, first, used: new Set(used), d: at ? at.d : -1, parts: at ? at.parts.slice() : [], ...o });
      const doc = (t) => (cur[t] < TERMS[t].post.length ? TERMS[t].post[cur[t]] : null);
      const seen = new Set(), once = (what) => !seen.has(what) && seen.add(what), many = ["", "document", "two documents", "three documents"][K];
      snap({ hold: 2, cap: `We look for the best ${many} for three words. The height of a bar is the impact of a posting, and the list with the smallest impacts lies at the bottom.` });
      for (;;) {
        const d = Math.min(...range(3 - first, (i) => (doc(first + i) ? doc(first + i)[0] : Infinity)));
        if (d === Infinity) break;
        at = { d, parts: [] };
        let score = 0, stop = false;
        for (let t = first; t < 3; t++) if (doc(t) && doc(t)[0] === d) { score += doc(t)[1]; at.parts.push([t, doc(t)[1]]); used.add(`${t}-${d}`); cur[t]++; }
        const start = score, names = andList(at.parts.map(([t]) => `**${TERMS[t].name}**`)), full = heap.length === K;
        if (!first) snap({ sum: score, cap: full && score <= theta ? `Document **${d}** only has ${plural(score, "point")}, which isn't more than θ. We go on.` : `The ${d ? "next" : "first"} candidate is document **${d}**. It has ${plural(score, "point")} from ${names}.` });
        for (let t = first - 1; t >= 0; t--) {
          const rest = bound[t + 1], can = score + rest > theta;
          if (t === first - 1) snap({ sum: score, rest, stop: !can, cap: !can ? `Document **${d}** only has ${plural(start, "point")}. Even with ${rest} more, it wouldn't beat θ, and we skip it without a search.` : once("look") ? `Document **${d}** has ${plural(start, "point")} from the upper lists. With up to ${rest} more from below, it could still beat θ, and we must look there as well.` : `Document **${d}** has ${plural(start, "point")} and could still beat θ with the ${first > 1 ? "lists" : "list"} below.` });
          if (!can) { stop = true; if (t < first - 1) snap({ sum: score, rest, stop: true, cap: `Even with ${rest} more points, the document wouldn't beat θ. We can stop here.` }); break; }
          const from = doc(t) ? doc(t)[0] : N - 1;
          while (doc(t) && doc(t)[0] < d) cur[t]++;
          const hit = doc(t) && doc(t)[0] === d;
          if (hit) { score += doc(t)[1]; at.parts.push([t, doc(t)[1]]); used.add(`${t}-${d}`); }
          snap({ sum: score, rest: bound[t], seek: [t, from], cap: hit ? `Galloping finds the document in the list of **${TERMS[t].name}**. Now it has ${plural(score, "point")}${score > theta ? "" : ", which isn't enough"}.` : `The list of **${TERMS[t].name}** doesn't contain this document.` });
        }
        if (stop || (full && score <= theta)) continue;
        const out = full ? heap[K - 1] : null, was = theta, old = first;
        heap = [...(full ? heap.slice(0, K - 1) : heap), { d, s: score, parts: at.parts.slice() }].sort((a, b) => b.s - a.s || a.d - b.d);
        if (heap.length === K) { theta = heap[K - 1].s; while (first < 3 && bound[first + 1] <= theta) first++; }
        at = null;
        const less = first === old ? "" : first < 2 ? ` A document that only contains **${TERMS[0].name}** can't get in any more, and we stop reading this list.` : ` Now even ${andList(range(first, (t) => `**${TERMS[t].name}**`))} together aren't enough, and we stop reading ${first - old > 1 ? "both of these lists" : `the list of **${TERMS[first - 1].name}** as well`}.`;
        snap({ rise: theta > was, cap: (out ? `Document ${d} takes the place of document ${out.d}${theta > was ? `, which raises θ to **${theta}**` : ", but θ doesn't change"}.` : theta === was ? `So far, this is ${top()}.` : K === 1 ? "This is the best document so far. Its score is the threshold **θ**, and a new document needs more points to get in." : `We now have ${many}. The lowest score among them is the threshold **θ**, and a new document needs more points to get in.`) + less });
        if (first === 3) break;
      }
      at = null;
      snap({ end: true, cap: `The upper lists are finished, and ${K === 1 ? "the best document is" : `${best()} are documents`} ${andList(heap.map((h) => h.d))}. We only used **${used.size} of the ${all} postings**. You can click on a document to see why it was skipped.` });
      return frames;
    }

    function draw(f, _, instant) {
      const list = [], CW = 42, HP = 50, XH = W - 26 - (K - 1) * HP, wait = (s) => (instant ? 0 : s), chosen = f.end && look >= 0 ? look : -1;
      const parts = chosen >= 0 ? TERMS.map((t, i) => [i, (t.post.find((p) => p[0] === chosen) || [0, 0])[1]]).reverse().filter((p) => p[1]) : f.parts, d = chosen >= 0 ? chosen : f.d, sum = parts.reduce((a, p) => a + p[1], 0);
      // Each document is a column. The one of the moment has a light band.
      range(N).forEach((n) => list.push({ k: `d${n}`, t: "area", x: X(n) - P / 2 + 0.5, y: Y(bound[3]) - 6, w: P - 1, h: bound[3] * U + 8, r: 5, c: "is-c5 is-soft", o: n === d ? 1 : 0 }));
      // The water: everything below θ can't get in.
      const y = Y(f.theta);
      list.push({ k: "water", t: "area", x: X0 - 4, y, w: W - X0 + 4, h: Y0 - y, r: 0, c: "is-c5 is-soft", o: 1 }, { k: "water2", t: "area", x: X0 - 4, y, w: W - X0 + 4, h: Y0 - y, r: 0, c: "is-c5 is-soft", o: 0.7 });
      // The lists. A list begins at the height of the points that all lists below it can give.
      TERMS.forEach((term, t) => {
        const under = t < f.first, mid = Y((bound[t] + bound[t + 1]) / 2);
        list.push({ k: `e${t}`, t: "line", x: X0 - 4, y: Y(bound[t + 1]), x2: X(N - 1) + 14, y2: Y(bound[t + 1]), c: "is-hair is-axis" });
        list.push({ k: `n${t}`, t: "text", x: X0 - 14, y: mid - 9, s: term.name, a: "end", c: `is-strong ${term.tone}`, f: 14 }, { k: `m${t}`, t: "text", x: X0 - 14, y: mid + 8, s: under ? "only searched" : `at most ${max[t]}`, a: "end", f: 11.5 });
        term.post.forEach(([n, v]) => {
          const used = f.used.has(`${t}-${n}`), now = n === f.d && parts.some((p) => p[0] === t);
          list.push({ k: `p${t}-${n}`, t: "cell", x: X(n), y: Y(bound[t] + v / 2), w: P - 5, h: v * U - 1.5, r: 4, s: v, f: 11, c: `is-mono ${term.tone} ${used ? "is-f" : ""}`, o: used || (!under && !f.end) ? 1 : 0.45, g: now ? 0.3 : 0, z: now ? 0.5 : 0 });
        });
      });
      list.push({ k: "base", t: "line", x: X0 - 4, y: Y0 + 0.5, x2: W, y2: Y0 + 0.5, c: "is-axis" }, { k: "surf", t: "line", x: X0 - 4, y, x2: W, y2: y, c: "is-cur is-bold", o: f.theta ? 1 : 0.4 }, { k: "th", t: "text", x: 612, y: y - 12, s: `θ = ${f.theta}`, a: "start", c: "is-num is-cur", f: 14 });
      range(N).forEach((n) => list.push({ k: `t${n}`, t: "text", x: X(n), y: Y0 + 14, s: n, c: n === d ? "is-tick is-cur" : "is-tick" }));
      list.push({ k: "tn", t: "text", x: X0 - 14, y: Y0 + 14, s: "document", a: "end", f: 11.5 });

      // The score of the document of the moment, and the most that the other lists can add.
      const pile = (doc, ps, x, bright, rest) => {
        let h = 0;
        for (const [t, v] of ps) { list.push({ k: `s${doc}-${t}`, t: "cell", x, y: Y(h + v / 2), w: CW, h: v * U - 1.5, r: 5, s: v, f: 12.5, c: `is-mono is-f ${TERMS[t].tone}`, start: [X(doc), Y(bound[t] + v / 2), P - 5, v * U - 1.5], g: bright ? 0.3 : 0, z: bright ? 0.5 : 0 }); h += v; }
        // The total stands on the pile, or beside it where the water would go through the number.
        const over = (f.theta - h) * U, side = bright && !rest && over > 4 && over < 20;
        list.push({ k: `v${doc}`, t: "text", x: side ? x + CW / 2 + 8 : x, y: rest ? Y(h + rest / 2) : side ? Y(h) + 7 : Y(h) - 12, s: rest ? `≤ ${h + rest}` : h, a: side ? "start" : "middle", c: "is-num", f: rest ? 13 : 15, delay: wait(bright ? 0.3 : 0) });
        return h;
      };
      if (d >= 0) {
        const rest = chosen < 0 && f.rest ? f.rest : 0, h = pile(d, parts, XC, true, rest);
        if (rest) list.push({ k: `g${d}`, t: "cell", x: XC, y: Y(h + rest / 2), w: CW, h: rest * U - 2, r: 5, c: `is-ghost ${f.stop ? "is-bad" : ""}`, start: [XC, Y(h), CW, 0], delay: wait(0.3) });
      }
      f.heap.forEach((q, j) => { if (q.d !== chosen) pile(q.d, q.parts, XH + j * HP, false); list.push({ k: `h${j}`, t: "text", x: XH + j * HP, y: Y0 + 14, s: `doc ${q.d}`, c: "is-tick" }); });
      list.push({ k: "cn", t: "text", x: XC, y: Y0 + 32, s: d >= 0 ? `document ${d}` : "candidate", c: "is-strong" }, { k: "hn", t: "text", x: XH + (K - 1) * HP / 2, y: Y0 + 32, s: K === 1 ? "best" : `best ${K}`, c: "is-strong" });
      // A search in a list that is under water: one jump over the postings that nobody reads.
      if (f.seek && chosen < 0) { const [t, n] = f.seek, y1 = Y(bound[t + 1]) - 3; if (n < d) list.push({ k: `j${d}-${t}`, t: "line", x: X(n), y: y1, x2: X(d), y2: y1, q: [(X(n) + X(d)) / 2, y1 - 14 - (d - n) * 2.4], head: 9, c: "is-cur is-bold", start: [X(n), y1] }); }
      if (f.end) range(N).forEach((n) => list.push({ k: `c${n}`, t: "area", x: X(n) - P / 2, y: Y(bound[3]) - 6, w: P, h: bound[3] * U + 28, r: 5, c: "is-line is-soft is-pick", say: `document ${n}` }));
      board.draw(list, instant);
      const skipped = chosen >= 0 && TERMS.some((t, i) => t.post.some((p) => p[0] === chosen) && !f.used.has(`${i}-${chosen}`)), mine = f.heap.some((q) => q.d === chosen);
      ui.setCaption(chosen < 0 ? f.cap : mine ? `Document **${chosen}** has ${plural(sum, "point")} and is ${top()}.` : !sum ? `Document **${chosen}** contains none of the three words.` : `Document **${chosen}** has ${plural(sum, "point")}, which isn't more than θ = ${f.theta}. ${skipped ? "We skipped it without knowing its full score, and rightly so." : "We read all of its postings."}`);
    }

    const player = new Player(fig, { frames: build(), interval: 1500, apply: (f, i, instant) => { look = -1; draw(f, i, instant && !soft); board.follow(f.end ? W : X(Math.max(0, f.d)), instant); } });
    const T = tools(ui);
    T.toggle("Find the best", [["1", "1"], ["2", "2"], ["3", "3"]], "2", (k) => { K = +k; soft = true; player.setFrames(build()); soft = false; if (!reduced.matches) player.play(); });
    board.pick((k) => { const f = player.frames[player.i]; if (f.end && k[0] === "c") { look = +k.slice(1); draw(f, player.i, false); } });
    player.playWhenVisible();
  });

  /* ------------------------------------------------- varint and Stream VByte */
  register("varint", (fig) => {
    const W = 872, H = 398, X0 = 92, YI = 28, YG = 74, YB = 146, YC = 222, YM = 320, BP = 22, MP = 38.6, TONE = ["is-c5", "is-c2", "is-c3", "is-c6", "is-c1"];
    const ui = frame(fig, { title: "A posting list in fewer bytes" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const hex = (x) => x.toString(16).toUpperCase().padStart(2, "0"), raw = (v) => range(4, (b) => Math.floor(v / 256 ** b) % 256);
    let ids = [3, 130, 134, 600, 17000], format = "varint", gaps, coded, svb, soft = false;

    function build() {
      gaps = ids.map((x, k) => (k ? x - ids[k - 1] : x));
      // 7 bits in each byte, the lowest first. The highest bit says that another byte follows.
      coded = gaps.map((x) => { const out = []; while (x >= 128) { out.push((x % 128) + 128); x = Math.floor(x / 128); } out.push(x); return out; });
      // Stream VByte: whole bytes, and the four lengths in a control byte of their own.
      const len = gaps.slice(0, 4).map((x) => (x < 256 ? 1 : x < 65536 ? 2 : x < 16777216 ? 3 : 4)), data = len.flatMap((n, k) => raw(gaps[k]).slice(0, n).map((x, b) => ({ x, k, b })));
      svb = { len, data, control: len.reduce((c, n, k) => c + (n - 1) * 4 ** k, 0) };
      if (format === "svb") return ["gaps", "length", "data", "mask", "lanes", "sum"].map((step) => ({ step }));
      const list = [{ step: "ids" }, { step: "gaps" }];
      gaps.forEach((_, n) => { if (n === 0 || coded[n].length > 1) list.push({ step: "bits", n }); list.push({ step: "code", n, hold: n && coded[n].length < 2 ? 0.7 : 1 }); });
      return [...list, { step: "end", n: gaps.length }];
    }
    const memX = (n) => X0 + (n + 0.5) * MP, idX = (k) => X0 + 118 + k * 144, gapX = (k) => idX(k) - 72, laneX = (k, b) => X0 + k * 193 + (b + 0.5) * 46;
    const bitX = (i, split) => (split ? X0 + 770 - (i + 0.5) * BP - Math.floor(i / 7) * 13 : X0 + 770 - (i + 0.5) * 24);
    const codeX = (j, b) => X0 + j * 193 + (b === 7 ? 11 : 38 + (6 - b) * BP);

    function draw(f, _, instant) {
      const list = [], wait = (s) => (instant ? 0 : s), sv = format === "svb", step = f.step, n = f.n == null ? -1 : f.n, name = (k, y, s, on = true) => list.push({ k, t: "text", x: X0 - 18, y, s, a: "end", c: on ? "is-strong" : "", o: on ? 1 : 0.55 });
      const back = step === "end" || step === "sum";
      name("ni", YI, "ids"); name("ng", YG, "gaps", step !== "ids");
      ids.forEach((x, k) => {
        const off = sv && k === 4, now = k === n;
        list.push({ k: `i${k}`, t: "cell", x: idX(k), y: YI, w: 110, h: 30, r: 8, s: comma(x), f: 14, c: `is-mono ${step === "ids" || (back && !off) ? TONE[k] : "is-c7"} ${back && !off ? "is-f" : ""}`, o: off ? 0.35 : step === "ids" || back ? 1 : 0.6, g: back && !off ? 0.3 : 0, delay: back ? wait(0.18 * k) : 0 });
        if (step === "ids") return;
        if (k && !off) list.push({ k: `a${k}`, t: "line", x: idX(k - 1) + 16, y: YI + 18, x2: gapX(k) - 30, y2: YG - 17, c: "is-c7", o: 0.7 }, { k: `o${k}`, t: "line", x: gapX(k) + 30, y: YG - 17, x2: idX(k) - 16, y2: YI + 19, head: 6, c: "is-c7", o: 0.7 });
        list.push({ k: `g${k}`, t: "cell", x: gapX(k), y: YG, w: 106, h: 30, r: 8, s: `${k ? "+" : ""}${comma(gaps[k])}`, f: gaps[k] > 1e7 ? 12.5 : 14, c: `is-mono ${TONE[k]} ${now ? "is-f" : ""} ${sv ? "" : "is-pick"}`, o: off ? 0.35 : !sv && n >= 0 && k !== n && !back ? 0.65 : 1, start: [idX(k), YI, 110, 30], g: now ? 0.3 : 0, z: now ? 0.5 : 0, delay: step === "gaps" ? wait(0.1 * k) : 0, say: `gap ${gaps[k]}. Enter shows its bytes.` });
      });
      // The memory. As 32-bit integers, five numbers take 20 bytes.
      name("nm", YM, "memory");
      range(20).forEach((q) => list.push({ k: `m${q}`, t: "cell", x: memX(q), y: YM, w: 34, h: 32, r: 6, c: "is-slot bd-flat" }));
      const label = (k, from, to, s, c) => list.push({ k, t: "text", x: (memX(from) + memX(to)) / 2, y: YM + 27, s, c, f: 11.5 });
      if (!sv && (step === "ids" || step === "gaps")) (step === "ids" ? ids : gaps).forEach((v, k) => {
        raw(v).forEach((x, b) => list.push({ k: `r${k}-${b}`, t: "cell", x: memX(4 * k + b), y: YM, w: 34, h: 32, r: 6, s: hex(x), f: 12, c: `is-mono ${x ? TONE[k] : "is-c7"}`, o: x ? 1 : 0.45, start: [step === "ids" ? idX(k) : gapX(k), step === "ids" ? YI : YG, 34, 28], delay: wait(0.03 * (4 * k + b)), g: 0 }));
        label(`rl${k}`, 4 * k, 4 * k + 3, comma(v), TONE[k]);
      });

      if (!sv) {
        // The bits of the number of the moment. They break into groups of 7, and the lowest group goes first.
        const last = step === "end", at = last ? gaps.length - 1 : n, on = at >= 0, v = on ? gaps[at] : 0, digits = on ? Math.max(1, Math.floor(Math.log2(Math.max(1, v))) + 1) : 0, split = step === "code" || last, bytes = on ? coded[at] : [], bit = (i) => Math.floor(v / 2 ** i) % 2;
        name("nb", YB, "bits", on); name("nc", YC, "bytes", split);
        range(32).forEach((i) => list.push({ k: `b${i}`, t: "cell", x: bitX(i, split), y: YB, w: 19, h: 32, r: 5, s: on ? bit(i) : "", f: 12.5, c: `is-mono ${!on ? "is-slot bd-flat" : i < digits ? `${TONE[at]} ${bit(i) ? "is-f" : ""}` : split && i < 7 * bytes.length ? TONE[at] : "is-c7 bd-flat"}`, o: !on ? 1 : i < digits ? 1 : split && i < 7 * bytes.length ? 0.75 : 0.3, g: 0 }));
        range(4).forEach((j) => list.push({ k: `cs${j}`, t: "cell", x: X0 + j * 193 + 90, y: YC, w: 186, h: 42, r: 9, c: "is-slot bd-flat", o: split && j < bytes.length ? 1 : 0.5 }));
        if (split) bytes.forEach((x, j) => {
          const more = x >= 128;
          range(7).forEach((b) => list.push({ k: `c${at}-${j}-${b}`, t: "cell", x: codeX(j, b), y: YC, w: 19, h: 32, r: 5, s: bit(7 * j + b), f: 12.5, c: `is-mono ${TONE[at]} ${bit(7 * j + b) ? "is-f" : ""}`, start: [bitX(7 * j + b, true), YB], delay: wait(0.25 + 0.2 * j), g: 0 }));
          list.push({ k: `f${at}-${j}`, t: "cell", x: codeX(j, 7), y: YC, w: 21, h: 32, r: 5, s: more ? 1 : 0, f: 13, c: `is-mono ${more ? "is-c0 is-f" : "is-c7"}`, start: [codeX(j, 7), YC - 34], delay: wait(0.55 + 0.2 * j), g: more && !last ? 0.3 : 0, z: 0.5 }, { k: `ft${at}-${j}`, t: "text", x: codeX(j, 7) - 9, y: YC + 32, s: more ? "1: more follows" : "0: the last byte", a: "start", c: more ? "is-c0" : "", f: 11.5, delay: wait(0.55 + 0.2 * j) });
        });
        // The finished bytes.
        let used = 0;
        coded.forEach((q, k) => {
          if (k < n || (k === n && split) || last) { q.forEach((x, j) => list.push({ k: `v${k}-${j}`, t: "cell", x: memX(used + j), y: YM, w: 34, h: 32, r: 6, s: hex(x), f: 13, c: `is-mono ${TONE[k]} ${k === n ? "is-f" : ""}`, start: [codeX(j, 3), YC, 150, 32], delay: wait(k === n ? 0.95 + 0.2 * j : 0), g: k === n ? 0.3 : 0 })); label(`vl${k}`, used, used + q.length - 1, comma(gaps[k]), TONE[k]); }
          used += q.length;
        });
        if (last) list.push({ k: "end", t: "text", x: memX(19) + 17, y: YM + 28, s: `${used} bytes rather than 20`, a: "end", c: "is-ok", f: 14 });
      } else {
        const L = { gaps: 0, length: 1, data: 2, mask: 3, lanes: 4, sum: 5 }[step], q = svb;
        name("nb", YB, "register"); name("nc", YC, L < 3 ? "lengths" : "shuffle", L > 0);
        range(4).forEach((k) => range(4).forEach((b) => {
          const x = raw(L === 5 ? ids[k] : gaps[k])[b], need = b < q.len[k], at = q.data.findIndex((d) => d.k === k && d.b === b);
          list.push({ k: `s${k}-${b}`, t: "cell", x: laneX(k, b), y: YB, w: 42, h: 34, r: 6, c: "is-slot bd-flat" });
          if (L < 2) list.push({ k: `e${k}-${b}`, t: "cell", x: laneX(k, b), y: YB, w: 42, h: 34, r: 6, s: hex(x), f: 14, c: `is-mono ${need ? TONE[k] : "is-c7"} ${need && L === 1 ? "is-f" : ""}`, o: need ? 1 : L ? 0.3 : 0.55, start: [gapX(k), YG, 60, 30], delay: wait(0.05 * k), g: 0 });
          if (L > 3) list.push({ k: `h${k}-${b}`, t: "cell", x: laneX(k, b), y: YB, w: 42, h: 34, r: 6, s: hex(x), f: 14, c: `is-mono ${need || x ? `${TONE[k]} is-f` : "is-c7"}`, o: need || x ? 1 : 0.45, start: need ? [memX(1 + at), YM, 34, 32] : [laneX(k, b), YC, 42, 26], hop: need ? 14 : 0, delay: wait(L === 4 ? 0.06 * (4 * k + b) : 0.18 * k), g: need && L === 4 ? 0.3 : 0, z: L === 4 && need ? 0.6 : 0 });
          if (L > 2) list.push({ k: `k${k}-${b}`, t: "cell", x: laneX(k, b), y: YC, w: 42, h: 26, r: 6, s: need ? 1 + at - 1 : "–", f: 13, c: `is-mono ${need ? "is-c0" : "is-c7"}`, o: need ? 1 : 0.55, start: [memX(0), YM, 34, 32], delay: wait(L === 3 ? 0.02 * (4 * k + b) : 0), g: 0 });
        }));
        if (L < 3) range(4).forEach((k) => list.push({ k: `cs${k}`, t: "cell", x: laneX(k, 1.5), y: YC, w: 186, h: 30, r: 7, c: "is-slot bd-flat" }));
        if (L === 1 || L === 2) range(4).forEach((k) => list.push({ k: `n${k}`, t: "cell", x: laneX(k, 1.5), y: YC, w: 186, h: 30, r: 7, s: `${(q.len[k] - 1).toString(2).padStart(2, "0")}:  ${plural(q.len[k], "byte")}`, f: 13, c: "is-mono is-c0", start: [laneX(k, 1.5), YB, 186, 34], delay: wait(L === 1 ? 0.1 * k : 0), g: 0 }));
        if (L === 4 || L === 5) range(4).forEach((k) => list.push({ k: `w${k}`, t: "text", x: laneX(k, 1.5), y: YB - 28, s: L === 5 ? comma(ids[k]) : comma(gaps[k]), c: `is-num ${TONE[k]}`, delay: wait(L === 4 ? 0.5 : 0.18 * k), from: L === 5 && !instant ? gaps[k] : null, time: L === 5 ? 0.6 : null }));
        if (L > 0) { list.push({ k: "ctl", t: "cell", x: memX(0), y: YM, w: 34, h: 32, r: 6, s: hex(q.control), f: 13, c: "is-mono is-c0 is-f", start: [laneX(1, 3.5), YC, 60, 30], delay: wait(L === 1 ? 0.55 : 0), g: L === 1 || L === 3 ? 0.3 : 0, z: L === 3 ? 0.6 : 0 }); label("cl", 0, 0, "control", "is-c0"); }
        if (L > 1) q.data.forEach((d, j) => list.push({ k: `d${d.k}-${d.b}`, t: "cell", x: memX(1 + j), y: YM, w: 34, h: 32, r: 6, s: hex(d.x), f: 13, c: `is-mono ${TONE[d.k]}`, start: [laneX(d.k, d.b), YB, 42, 34], hop: 10, delay: wait(L === 2 ? 0.07 * j : 0), g: 0 }));
        if (L > 2) q.data.forEach((_, j) => list.push({ k: `dj${j}`, t: "text", x: memX(1 + j), y: YM + 27, s: j, c: "is-code", f: 11.5 }));
        if (L > 1) list.push({ k: "end", t: "text", x: memX(19) + 17, y: YM + 28, s: `${q.data.length + 1} bytes for four numbers`, a: "end", c: "is-ok", f: 14, delay: wait(L === 2 ? 0.5 : 0) });
      }
      board.draw(list, instant);

      ui.setCaption(say(f));
    }
    function say(f) {
      const { step, n = -1 } = f, v = gaps[n] || 0, q = coded[n] || [], digits = Math.floor(Math.log2(Math.max(1, v))) + 1, total = coded.reduce((a, c) => a + c.length, 0), first = coded.findIndex((c) => (c.length > 1) === (q.length > 1)) === n;
      if (format === "svb") return {
        gaps: "Stream VByte codes four numbers at a time. These are the first four gaps as 32-bit integers, with the lowest byte first.",
        length: "A number needs 1 to 4 bytes, which means that 2 bits are enough for its length. All four lengths fit into a single **control byte**.",
        data: "Of the numbers themselves, only the necessary bytes are stored, without any flags. In the real format, all of the control bytes come first.",
        mask: "To decode them, we load all of these bytes at once. The control byte selects a shuffle from a table, which says where every byte goes. A dash (–) stands for a zero.",
        lanes: "A single `pshufb` moves all of the bytes to their places, without a loop and without a branch.",
        sum: "A prefix sum in the register turns the gaps back into ids.",
      }[step];
      if (step === "ids") return "This word occurs in five documents. As 32-bit integers, their ids take up 20 bytes, many of which are zeros.";
      if (step === "gaps") return "Since the ids are increasing, we can store the first one and then only the **gaps**. These numbers are smaller, although as 32-bit integers they still take up 20 bytes.";
      if (step === "bits") return n ? `**${comma(v)}** has ${plural(digits, "binary digit")}, which is too many for a single byte.` : `**${comma(v)}** only has ${plural(digits, "binary digit")}. The other ${32 - digits} bits are zeros that we don't want to store.`;
      if (step === "code" && q.length === 1) return first ? `Since **${comma(v)}** fits into 7 bits, a single byte is enough. Its highest bit, the flag, is 0.` : `**${comma(v)}** fits into a single byte as well.`;
      if (step === "code") return first ? `We cut the bits into groups of 7 and begin with the lowest group. A flag of 1 says that another byte follows, which gives us ${q.length} bytes for **${comma(v)}**.` : `**${comma(v)}** takes up ${q.length} bytes. All of them have the flag 1 except for the last one.`;
      return `The list now takes up ${total < 20 ? "only " : ""}**${plural(total, "byte")}** rather than 20. But since the length of a number is hidden in its flags, the decoder must look at one byte after another.`;
    }

    const player = new Player(fig, { frames: build(), interval: 2100, say: (f) => say(f), apply: (f, i, instant) => { draw(f, i, instant && !soft); board.follow(f.step === "bits" ? W : 0, instant); } });
    const T = tools(ui);
    T.toggle("Format", [["varint", "Varint"], ["svb", "Stream VByte"]], format, (k) => { format = k; soft = true; player.setFrames(build()); soft = false; if (!reduced.matches) player.play(); });
    T.text("Document ids", { value: ids.join(" "), max: 46, width: 17, clean: (v) => v.replace(/[^0-9 ]/g, "") }, (v) => {
      const list = [...new Set((v.match(/\d+/g) || []).slice(0, 5).map((x) => Math.min(2 ** 28 - 1, +x)))].sort((p, q) => p - q);
      while (list.length < 5) list.push((list.length ? list[list.length - 1] : 0) + 5);
      ids = list;
      const at = player.i, last = at === player.frames.length - 1, frames = build();
      soft = true; player.i = last ? frames.length - 1 : Math.min(at, frames.length - 1); player.setFrames(frames, true); soft = false;
    });
    board.pick((k) => { const to = player.frames.findIndex((f) => f.n === +k.slice(1)); if (to >= 0) { player.pause(); player.go(to); } });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------ Roaring containers */
  register("roaring", (fig) => {
    const W = 872, H = 392, U = 65536, COLS = 512, FX = 8, FY = 70, FW = 856, FH = 214, BX = 78, KB8 = 210, YB = [318, 346, 374];
    const KIND = [["array", "is-c5"], ["bitmap", "is-c1"], ["run", "is-c3"]];
    // The chunks of a set: the root of the share of values, and the length of a run as a power of 10. The sliders use the same two numbers.
    const CHUNKS = [[0.1, 0], [0.25, 0], [0.63, 0], [0.63, 3.3], [0.175, 1], [0.995, 0], [0, 0], [0.41, 0]].map(([share, long]) => ({ share, long }));
    const ui = frame(fig, { title: "The smallest container for every chunk" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const cloud = new Points(board, [FX, FY, FW, FH], { palette: ["var(--vz-c5)", "var(--vz-c1)", "var(--vz-c3)", "transparent"], size: 1.9, arc: 0.05 });
    const show = facts(ui.stage);

    // Random values, or runs of about `run` values with random gaps between them.
    function values(count, run, seed) {
      const dice = rng(seed), out = new Uint16Array(count);
      let n = 0;
      if (run <= 1) { for (let x = 0; x < U && n < count; x++) if (dice() * (U - x) < count - n) out[n++] = x; return out; }
      const long = [];
      for (let left = count; left > 0; left -= long[long.length - 1]) long.push(Math.min(left, 1 + Math.floor(dice() * 2 * run)));
      const start = long.map(() => Math.floor(dice() * (U - count + 1))).sort((p, q) => p - q);
      long.forEach((len, i) => { for (let j = 0; j < len; j++, n++) out[n] = start[i] + n; });
      return out;
    }
    function measure(q, k) {
      q.count = Math.round(q.share ** 2 * U);
      q.v = values(q.count, Math.round(10 ** q.long), 21 + k);
      q.runs = 0;
      for (let i = 0; i < q.count; i++) if (!i || q.v[i] !== q.v[i - 1] + 1) q.runs++;
      q.bytes = [2 * q.count, 8192, 4 * q.runs];
      q.best = !q.count ? -1 : q.count <= 4096 && q.bytes[0] <= q.bytes[2] ? 0 : q.bytes[1] <= q.bytes[2] ? 1 : 2;
      q.size = q.best < 0 ? 0 : q.bytes[q.best];
    }
    CHUNKS.forEach(measure);
    const size = (b) => (b >= 1000 ? `${(b / 1024).toFixed(1).replace(".0", "")} KB` : plural(b, "byte"));

    // Each value of the chunk is a point. A point that isn't needed waits, invisible, at the place of another one.
    function points(q, time) {
      const all = cloud.stage ? U : Math.max(1, q.count), x = new Float32Array(all), y = new Float32Array(all), c = new Uint8Array(all), delay = new Float32Array(all), big = new Float32Array(all).fill(1 + 0.9 * Math.max(0, 1 - q.count / 8192));
      for (let i = 0; i < all; i++) {
        const on = i < q.count, v = q.count ? q.v[on ? i : i % q.count] : i;
        x[i] = ((v % COLS) + 0.5) / COLS; y[i] = (Math.floor(v / COLS) + 0.5) / (U / COLS);
        c[i] = on ? q.best : 3; delay[i] = v / U * 0.6;
      }
      cloud.set({ x, y, c, delay, size: big }, { time, instant: !time });
    }

    function draw(k, instant, time) {
      const q = CHUNKS[k], list = [{ k: "field", t: "area", x: FX - 3, y: FY - 3, w: FW + 6, h: FH + 6, r: 6 }];
      CHUNKS.forEach((p, i) => list.push({ k: `c${i}`, t: "cell", x: 57 + i * 108.3, y: 24, w: 100, h: 32, r: 8, s: `chunk ${i}`, f: 13, c: `is-pick ${p.best < 0 ? (i === k ? "is-c7" : "is-ghost") : KIND[p.best][1]} ${i === k ? "is-f" : ""}`, g: i === k ? 0.3 : 0, z: i === k ? 0.5 : 0, say: `chunk ${i}, ${p.best < 0 ? "empty" : KIND[p.best][0]}, ${size(p.size)}` }, { k: `cu${i}`, t: "text", x: 57 + i * 108.3, y: 52, s: p.best < 0 ? "no container" : `${KIND[p.best][0]}, ${size(p.size)}`, f: 11.5, c: i === k ? "is-strong" : "" }));
      list.push({ k: "line", t: "text", x: FX + FW, y: FY + FH + 14, s: `each line is ${COLS} of the 65,536 values`, a: "end", c: "is-tick" });
      list.push({ k: "kb", t: "line", x: BX + KB8, y: YB[0] - 16, x2: BX + KB8, y2: YB[2] + 14, c: "is-dash is-c1" }, { k: "kbt", t: "text", x: BX + KB8, y: YB[0] - 24, s: "8 KB", c: "is-tick is-c1" });
      KIND.forEach(([name, tone], j) => {
        const bytes = q.bytes[j], over = bytes > 16384, w = Math.max(2, Math.min(2 * KB8, bytes / 8192 * KB8)), win = j === q.best, end = BX + (over ? w + 26 : Math.max(w, 0));
        list.push({ k: `n${j}`, t: "text", x: BX - 12, y: YB[j], s: name, a: "end", c: win ? "is-strong" : "" });
        list.push({ k: `b${j}`, t: "cell", x: BX + w / 2, y: YB[j], w, h: 19, r: Math.min(5, w / 2), c: `${tone} ${win ? "is-f" : ""}`, o: q.best < 0 ? 0.25 : win ? 1 : 0.7, g: win ? 0.3 : 0, z: win ? 0.4 : 0 });
        if (over) [0, 1].forEach((p) => list.push({ k: `o${j}-${p}`, t: "cell", x: BX + w + 8 + 11 * p, y: YB[j], w: 8 - 3 * p, h: 19, r: 2, c: tone, o: 0.6 - 0.25 * p, g: 0 }));
        const why = [q.count > 4096 ? "2 bytes each, but at most 4096 values" : "2 bytes for each value", "1024 words of 64 bits", `4 bytes for each of ${plural(q.runs, "run")}`][j], at = Math.max(end + 12, bytes < 8192 && bytes > 8192 - 3600 ? BX + KB8 + 12 : 0, bytes < 8192 && end + 12 > BX + KB8 - 210 ? BX + KB8 + 12 : 0);
        list.push({ k: `s${j}`, t: "text", x: at, y: YB[j], s: size(bytes), a: "start", c: `is-num ${win ? "is-ok" : ""}`, f: 13 }, { k: `w${j}`, t: "text", x: at + letters(size(bytes), 13) + 12, y: YB[j], s: why, a: "start" });
      });
      board.draw(list, instant);
      points(q, instant ? 0 : time);

      const n = CHUNKS.reduce((a, p) => a + p.count, 0), sum = CHUNKS.reduce((a, p) => a + p.size, 0);
      show([["values in the whole set", comma(n)], ["as 32-bit integers", size(4 * n)], ["in containers", size(sum), "is-ok"]]);
      ui.setCaption(say(k));
    }
    function say(k) {
      const q = CHUNKS[k], holes = U - q.count;
      return (k ? "" : "A set is divided into chunks of 65,536 values, and every chunk gets a container of its own. ") + (q.best < 0 ? "This chunk contains no values at all and doesn't get a container."
        : q.count === 4096 && q.best < 2 && q.runs > 2048 ? "With 4096 values, an array takes up 8 KB, which is as much as a bitmap. An array therefore never contains more values than this."
        : q.best === 0 ? `This one only contains **${plural(q.count, "value")}**, for which an array with 2 bytes per value is the smallest.`
        : q.best === 1 ? `The **${comma(q.count)} values** are spread all over the chunk. A bitmap has a bit for every possible value and always takes up 8 KB.`
        : holes < 4000 && q.runs > 20 ? `Almost all of the values are here. The ${comma(holes)} missing ones divide them into **${plural(q.runs, "run")}**, for which we only store the start and the length.`
        : `The **${plural(q.count, "value")}** form ${q.runs > 1 ? `only **${comma(q.runs)} runs**` : "a **single run**"}. No matter how long a run is, we only store its start and its length.`);
    }

    let last = 0, count = null, length = null;
    const player = new Player(fig, { frames: range(CHUNKS.length), interval: 2600, say: (k) => say(k), apply: (k, _, instant) => { draw(k, instant, 1.3); if (count) { count.set(CHUNKS[k].share); length.set(CHUNKS[k].long); } } });
    const T = tools(ui);
    // The sliders change the chunk that is open. The next picture waits until the screen has shown the last one.
    const change = (set) => (v) => {
      const k = player.i;
      set(CHUNKS[k], v); player.pause(); player.touched = true;
      if (!last) last = requestAnimationFrame(() => { last = 0; measure(CHUNKS[k], k); draw(k, false, 0.7); });
    };
    count = T.slider("Values", { min: 0, max: 1, step: 0.005, value: CHUNKS[0].share, format: (v) => comma(Math.round(v * v * U)) }, change((q, v) => { q.share = +v; }));
    length = T.slider("Length of a run", { min: 0, max: 3.6, step: 0.05, value: 0, format: (v) => (v < 0.05 ? "random" : `≈ ${comma(Math.round(10 ** v))}`) }, change((q, v) => { q.long = +v; }));
    board.pick((k) => { player.pause(); player.go(+k.slice(1)); });
    player.playWhenVisible();
  });

  /* ===== chapter 22: PageRank */

  // The small web of the next two figures. F has no links, G and H only link to each other, and nobody links to I and J.
  const WEB = {
    name: [..."ABCDEFGHIJ"], out: [[1, 2], [2, 3], [0], [2, 4], [2, 5, 6], [], [7], [6], [0, 2], [2, 5]],
    at: [[118, 106], [278, 76], [236, 222], [398, 136], [408, 284], [290, 340], [546, 268], [546, 100], [62, 250], [142, 342]],
  };
  function rankStep(x, d, out = WEB.out) {
    const n = x.length, lost = x.reduce((a, v, u) => a + (out[u].length ? 0 : v), 0), y = new Array(n).fill((1 - d + d * lost) / n);
    out.forEach((list, u) => list.forEach((v) => { y[v] += (d * x[u]) / list.length; }));
    return y;
  }
  // The mean of the last two steps also exists for d = 1, where the rank moves between G and H for ever.
  function pageRank(d) { let x = WEB.name.map(() => 1 / WEB.name.length), y = x; for (let k = 0; k < 900; k++) { x = y; y = rankStep(x, d); } return x.map((v, i) => (v + y[i]) / 2); }
  // A link as a bow, from the edge of one circle to the edge of the other one.
  function bow([x0, y0], [x1, y1], r0, r1, bend) {
    const q = [(x0 + x1) / 2 - (y1 - y0) * bend, (y0 + y1) / 2 + (x1 - x0) * bend], a = Math.hypot(q[0] - x0, q[1] - y0), b = Math.hypot(q[0] - x1, q[1] - y1);
    return { x: x0 + ((q[0] - x0) * r0) / a, y: y0 + ((q[1] - y0) * r0) / a, x2: x1 + ((q[0] - x1) * r1) / b, y2: y1 + ((q[1] - y1) * r1) / b, q };
  }
  const circle = (x, y, r) => `M${(x - r).toFixed(1)} ${y}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0`;
  const webLinks = (radius, look = () => null) => WEB.out.flatMap((list, u) => list.map((v) => ({ k: `l${u}-${v}`, t: "line", ...bow(WEB.at[u], WEB.at[v], radius[u] + 3, radius[v] + 5, WEB.out[v].includes(u) ? 0.15 : 0.05), head: 8, c: "is-c7", o: 0.55, ...look(u, v) })));

  /* ------------------------------------------------------- random surfer */
  register("random-surfer", (fig) => {
    const W = 872, H = 408, N = WEB.name.length, M = 10000, CORE = 14, R = 104, BX = 676, BW = 124, turn = 2.399963;
    const STEPS = { one: [...range(11), 20, 50, 100, 200, 500, 1000, 2000, 5000, M], many: [...range(9), 10, 14, 20, 35, 60, 100] };
    const ui = frame(fig, { title: "A random surfer on ten pages" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const cloud = new Points(board, [0, 0, W, H], { palette: ["var(--vz-c0)", "var(--vz-c5)", "transparent", "var(--fg)", "var(--vz-c7)"], size: 1.9, arc: 0.16 });
    const show = facts(ui.stage);
    let mode = "one", d = 0.85, from = 0, all = false, exact, walk, frames, soft = false;
    const late = Float32Array.from({ length: M + 1 }, rng(5));

    // One surfer: the pages in the order of the walk, and the number of earlier visits to the same page.
    function wander() {
      const dice = rng(590), page = new Uint8Array(M + 1), link = new Uint8Array(M + 1), index = new Uint16Array(M + 1), seen = new Array(N).fill(0);
      page[0] = from;
      for (let k = 1; k <= M; k++) {
        const list = WEB.out[page[k - 1]];
        link[k] = list.length && dice() < d ? 1 : 0;
        page[k] = link[k] ? list[Math.floor(dice() * list.length)] : Math.floor(dice() * N);
        index[k] = seen[page[k]]++;
      }
      return { page, link, index };
    }
    // Many surfers. They all look the same, so a point may take the place of any surfer of its page: then it also flies along a link when a picture skips some steps.
    function swarm() {
      let state = 88172645;
      const dice = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
      let page = Uint8Array.from({ length: M }, (_, s) => (all ? from : s % N)), point = page;
      const list = [{ page, link: new Uint8Array(M).fill(1) }], link = new Uint8Array(M), last = STEPS.many[STEPS.many.length - 1];
      for (let t = 1; t <= last; t++) {
        const next = new Uint8Array(M);
        for (let s = 0; s < M; s++) { const o = WEB.out[page[s]]; link[s] = o.length && dice() < d ? 1 : 0; next[s] = link[s] ? o[Math.floor(dice() * o.length)] : Math.floor(dice() * N); }
        if (STEPS.many.includes(t)) {
          const queue = range(N, () => []), rest = [], open = [], f = { page: new Uint8Array(M), link: new Uint8Array(M) }, put = (p, s) => { f.page[p] = next[s]; f.link[p] = link[s]; };
          for (let s = M - 1; s >= 0; s--) queue[page[s]].push(s);
          for (let p = 0; p < M; p++) { const q = queue[point[p]]; if (q.length) put(p, q.pop()); else open.push(p); }
          queue.forEach((q) => rest.push(...q));
          open.forEach((p, i) => put(p, rest[i]));
          list.push(f); point = f.page;
        }
        page = next;
      }
      return list;
    }
    function build() {
      exact = pageRank(d);
      walk = mode === "one" ? wander() : swarm();
      return STEPS[mode].map((n, i) => ({ n, i, hold: !n ? 2.4 : mode === "many" ? 1.6 : n > 10 ? 1.4 : n === 1 || !walk.link[n] ? 1.7 : 1 }));
    }

    // How far the shares of one surfer are from the PageRank after n steps.
    const gap = (n) => { const c = new Array(N).fill(0); for (let k = 1; k <= n; k++) c[walk.page[k]]++; return c.reduce((a, v, i) => a + Math.abs(v / n - exact[i]), 0); };
    function draw(f, instant) {
      const one = mode === "one", n = f.n, now = one ? walk : walk[f.i], count = new Array(N).fill(0), fast = one ? n > 10 : n > 8;
      if (one) for (let k = 1; k <= n; k++) count[now.page[k]]++; else for (let p = 0; p < M; p++) count[now.page[p]]++;
      const whole = one ? n : M, share = count.map((c) => (whole ? c / whole : 0)), scale = one ? Math.max(8, n) : M;
      const ring = (part) => Math.sqrt(CORE * CORE + R * R * part), wide = count.map((c) => ring(c / scale)), fit = wide.map((r, v) => Math.min(1, 92 / r, (H - 3 - WEB.at[v][1]) / r, (WEB.at[v][1] - 3) / r, (WEB.at[v][0] - 3) / r)), radius = wide.map((r, v) => r * fit[v]);

      // The points fill a ring around the name of their page. The area of the ring is the share of the page.
      const x = new Float32Array(M + 1), y = new Float32Array(M + 1), c = new Uint8Array(M + 1), size = new Float32Array(M + 1).fill(1), delay = new Float32Array(M + 1), used = new Array(N).fill(0);
      const put = (i, v, j) => { const r = Math.sqrt(CORE * CORE + ((j + 0.5) / scale) * R * R) * fit[v], a = j * turn + v; x[i] = (WEB.at[v][0] + r * Math.cos(a)) / W; y[i] = (WEB.at[v][1] + r * Math.sin(a)) / H; };
      const before = one && f.i ? STEPS.one[f.i - 1] : 0;
      for (let i = 0; i < M; i++) {
        const k = i + 1;
        if (!one) { put(i, now.page[i], used[now.page[i]]++); c[i] = n ? now.link[i] : 4; delay[i] = late[i]; }
        else if (k <= n) { put(i, now.page[k], now.index[k]); c[i] = now.link[k]; delay[i] = k > before ? (0.95 * (k - before)) / Math.max(1, n - before) : 0; }
        else { x[i] = WEB.at[now.page[k - 1]][0] / W; y[i] = WEB.at[now.page[k - 1]][1] / H; c[i] = 2; }
      }
      cloud.size = one ? Math.max(1.9, Math.min(8, 0.8 * Math.sqrt((Math.PI * R * R) / Math.max(1, n)))) : 1.9;
      const at = one ? now.page[n] : 0;
      x[M] = (WEB.at[at][0] + 10) / W; y[M] = (WEB.at[at][1] - 11) / H; c[M] = one ? 3 : 2; size[M] = 12 / cloud.size;
      cloud.set({ x, y, c, size, delay }, { time: fast || !one ? 1.15 : 0.75, instant });

      const last = one && n && !fast && now.link[n] ? `${now.page[n - 1]}-${now.page[n]}` : "", top = Math.max(0.25, 1.12 * Math.max(...exact)), list = [];
      WEB.at.forEach(([px, py], v) => {
        list.push({ k: `s${v}`, t: "cell", x: px, y: py, w: 2 * radius[v], h: 2 * radius[v], r: radius[v], c: "is-c7 bd-flat", o: 0.3 });
        list.push({ k: `t${v}`, t: "path", d: circle(px, py, ring(exact[v]) + 2), c: "is-dash", o: 0.8 });
      });
      list.push(...webLinks(radius, (u, v) => (`${u}-${v}` === last ? { c: "is-c5 is-bold is-flow", o: 1 } : null)));
      WEB.at.forEach(([px, py], v) => list.push({ k: `p${v}`, t: "cell", x: px, y: py, w: 25, h: 25, r: 12.5, s: WEB.name[v], f: 13, c: `is-pick ${one && v === at ? "is-cur is-f" : "is-c7"}`, g: one && v === at ? 0.3 : 0, say: `page ${WEB.name[v]}. Enter starts here.` }));

      // The same shares as bars, and a mark for the PageRank.
      list.push({ k: "bt", t: "text", x: BX - 24, y: 16, s: one ? "time on the page" : "surfers on the page", a: "start" }, { k: "bl", t: "cell", x: 800, y: 16, w: 3, h: 15, r: 1.5, c: "is-c7 is-f", g: 0 }, { k: "bm", t: "text", x: W - 4, y: 16, s: "PageRank", a: "end" });
      WEB.name.forEach((name, v) => {
        const by = 44 + 32 * v, w = Math.max(1.5, Math.min(1, share[v] / top) * BW), m = BX + (exact[v] / top) * BW;
        list.push({ k: `bn${v}`, t: "text", x: BX - 24, y: by, s: name, a: "start", c: "is-strong" }, { k: `bg${v}`, t: "cell", x: BX + BW / 2, y: by, w: BW, h: 18, r: 5, c: "is-slot bd-flat" });
        list.push({ k: `b${v}`, t: "cell", x: BX + w / 2, y: by, w, h: 18, r: Math.min(5, w / 2), c: "is-c5 is-f", o: share[v] ? 1 : 0, g: one && v === at ? 0.3 : 0 }, { k: `m${v}`, t: "cell", x: m, y: by, w: 3, h: 24, r: 1.5, c: "is-c7 is-f", g: 0 });
        list.push({ k: `v${v}`, t: "text", x: W - 4, y: by, s: whole ? `${(100 * share[v]).toFixed(1)} %` : "–", a: "end", c: "is-num", f: 12.5 });
      });
      [["is-c5", "came along a link"], ["is-c0", "came by a jump"], ["", "size by the PageRank"]].forEach(([tone, s], j) => list.push(tone ? { k: `k${j}`, t: "dot", x: BX + 6, y: 364 + 17 * j, r: 4.5, c: `${tone} is-f`, g: 0 } : { k: `k${j}`, t: "path", d: circle(BX + 6, 364 + 17 * j, 6), c: "is-dash", o: 0.9 }, { k: `kt${j}`, t: "text", x: BX + 20, y: 364 + 17 * j, s, a: "start" }));
      board.draw(list, instant);

      const off = share.reduce((a, v, i) => a + Math.abs(v - exact[i]), 0);
      show([["steps", comma(n), "is-cur"], ["total difference to the PageRank", whole ? `${(100 * off).toFixed(1)} %` : "–"]]);
      ui.setCaption(say(f));
    }
    // One surfer: the jumps are told one by one, the links only once.
    function say({ n, i }) {
      if (mode === "one") {
        if (!n) return `We follow a surfer who starts on page **${WEB.name[from]}**. With probability **${d.toFixed(2)}**, the next step takes a random link of the page. Otherwise, the surfer jumps to a random page.`;
        const last = walk.page[n - 1], here = WEB.name[walk.page[n]];
        if (n <= 10 && walk.link[n]) return walk.link.slice(1, n).includes(1) ? "The surfer follows one link after another." : `The surfer follows a link to **${here}** and leaves a point on this page.`;
        if (n <= 10) return WEB.out[last].length ? `The surfer gets bored on ${WEB.name[last]} and **jumps** to a random page, which is ${here} this time.` : `Since ${WEB.name[last]} has no links, the surfer must **jump** to a random page.`;
        if (n === 20) return "The size of a page now shows how much time the surfer has spent on it. The dashed circles are the sizes that follow from the PageRank.";
        if (d === 1 && n >= 500) return "G and H only link to each other. Without any jumps, the surfer never gets out again.";
        if (n < M) return d === 0 ? "The surfer never follows a link, and the shares of all pages become more and more similar." : "With more steps, the shares get closer to the PageRank. But this doesn't happen steadily: since the steps are random, the difference sometimes grows again.";
        return `After **${comma(n)} steps**, the shares are still ${(100 * gap(n)).toFixed(1)} % away from the PageRank. For a difference ten times smaller, we'd need about a hundred times as many steps.`;
      }
      const links = walk[i].link.reduce((a, v) => a + v, 0);
      if (!n) return all ? `All of the **10,000 surfers** start on page ${WEB.name[from]}.` : "Now **10,000 surfers** walk at the same time. At the start, there are 1000 of them on every page.";
      if (n === 1) return !links ? `${all && from === 5 ? "F has no links, which means that all" : "All"} of the surfers **jump** to a random page.` : links === M ? "All of the surfers follow a link." : `In the first step, **${comma(links)}** of the surfers follow a link, while the others jump to a random page.`;
      if (d === 0) return "Nobody follows a link. The links therefore don't matter, and every page gets the same share.";
      if (n < 10) return "A page grows if more surfers arrive than leave. Only two links lead to A, but one of them is the only link of C, where many of the surfers are.";
      if (d === 1) return "Nobody gets bored any more. Since G and H only link to each other, the surfers who get there never leave, and in the end almost all of them are there.";
      return "All of the surfers are still moving, but on every page as many arrive as leave. The shares hardly change any more: they are the **PageRank**.";
    }

    let wait = 0;
    const player = new Player(fig, { frames: build(), interval: 900, say: (f) => say(f), apply: (f, i, instant) => { draw(f, instant && !soft); board.follow(mode === "one" && f.n < 11 ? WEB.at[walk.page[f.n]][0] : i < (mode === "one" ? 13 : 9) ? 300 : W, instant); } });
    const again = (keep) => { const at = keep ? player.i : 0; frames = build(); soft = true; player.i = Math.min(at, frames.length - 1); player.setFrames(frames, keep); soft = false; if (!keep && !reduced.matches) player.play(); };
    const T = tools(ui);
    T.toggle("Surfers", [["one", "1"], ["many", "10,000"]], mode, (k) => { mode = k; all = false; from = 0; again(); });
    T.slider("Follow a link with probability", { min: 0, max: 1, step: 0.01, value: d, format: (v) => (+v).toFixed(2) }, (v) => { d = +v; if (!wait) wait = requestAnimationFrame(() => { wait = 0; again(true); }); });
    board.pick((k) => { from = +k.slice(1); all = true; again(); });
    player.playWhenVisible();
  });

  /* ----------------------------------------------------- power iteration */
  register("power-iteration", (fig) => {
    const W = 872, H = 408, N = WEB.name.length, R = 104, EPS = 1e-9, LAST = 350, CX = 634, CW = 226, CY = 46, CH = 300, LINES = [0.5, 0.85, 0.95, 0.99];
    const at = WEB.at.map(([x, y]) => [8 + 0.94 * x, y - 10]), area = (p) => R * Math.sqrt(Math.max(0, p));
    // The rank of a page stands beside it, where no link is in the way: above, below or at the right. The jumps have a place of their own.
    const SIDE = [[0, -1], [0, -1], [0, 1], [1, 0], [0, 1], [0, 1], [0, 1], [0, -1], [0, 1], [0, 1]], POOL = [452, 354];
    const ui = frame(fig, { title: "The ranks after every step" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    let d = 0.85, run, sel = -1, soft = false;

    // The place on a link where a drop waits: near the middle, or nearer to its own page if another drop comes from the other side.
    function halfway(u, v) {
      const two = WEB.out[v].includes(u), t = two ? 0.31 : 0.45, [ax, ay] = at[u], [bx, by] = at[v], { q } = bow(at[u], at[v], 0, 0, two ? 0.15 : 0.05), on = (a, m, b) => (1 - t) ** 2 * a + 2 * t * (1 - t) * m + t * t * b;
      return [on(ax, q[0], bx), on(ay, q[1], by)];
    }
    // All steps until the change is below 1e-9.
    const RUNS = new Map();
    function iterate(d) {
      if (RUNS.has(d)) return RUNS.get(d);
      const x = [WEB.name.map(() => 1 / N)], change = [0];
      while (x.length < 3000) {
        const last = x[x.length - 1], y = rankStep(last, d);
        change.push(y.reduce((a, v, i) => a + Math.abs(v - last[i]), 0));
        x.push(y);
        if (change[change.length - 1] < EPS) break;
      }
      const r = { x, change, steps: x.length - 1 };
      if (RUNS.size > 60) RUNS.clear();
      RUNS.set(d, r);
      return r;
    }
    function build() {
      run = iterate(d);
      const last = Math.min(run.steps, LAST);
      return [{ k: 0, hold: 1.6 }, { k: 1, send: true, hold: 2 }, ...[1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50, 80, 120, 200].filter((k) => k < last).map((k) => ({ k, hold: k === 1 ? 2 : k < 4 ? 1.3 : 1 })), { k: last, end: true }];
    }
    const code = (v) => (v >= 0.00995 ? v.toPrecision(2) : v.toExponential(1)), small = (v) => code(v).replace(/e-(\d+)/, (_, n) => ` · 10⁻${[...n].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[c]).join("")}`);

    function draw(f, instant) {
      const { k, send } = f, x = run.x[send ? 0 : k], old = run.x[Math.max(0, k - 1)], wait = (s) => (instant ? 0 : s), list = [];
      const lost = old[5], base = k ? (1 - d + d * lost) / N : 0, radius = x.map((p) => Math.max(12, area(p)));
      const empty = send ? WEB.name.map(() => 12) : radius, pale = (v) => sel >= 0 && v !== sel && !WEB.out[v].includes(sel);
      list.push(...webLinks(empty, (u, v) => ({ ...(send || v === sel ? { c: "is-c5 is-bold is-flow", o: 1 } : { o: sel >= 0 ? 0.2 : 0.5 }), ...bow(at[u], at[v], empty[u] + 3, empty[v] + 5, WEB.out[v].includes(u) ? 0.15 : 0.05) })));
      // The rank on its way. The area of a drop is what goes along the link, or what goes to the jumps. At its end, a drop is under the new circle of the page.
      const drop = (key, from, to, part, c, more) => list.push({ k: key, t: "cell", x: to[0], y: to[1], w: 2 * area(part), h: 2 * area(part), r: area(part), c, start: [...from, 2 * area(part), 2 * area(part)], g: 0, ...more });
      if (k && sel < 0) WEB.out.forEach((to, u) => to.forEach((v) => {
        const part = (d * old[u]) / to.length;
        if (send) drop(`f${u}-${v}`, at[u], halfway(u, v), part, "is-c5 is-f", { s: area(part) > 17 ? part.toFixed(3) : "", f: area(part) > 20 ? 11.5 : 10.5, delay: wait(0.05 * u), g: 0.2 });
        else drop(k === 1 ? `f${u}-${v}` : `f${u}-${v}-${k}`, at[u], at[v], part, "is-c5 is-f", { time: 0.7, ease: "io" });
      }));
      if (k && sel < 0) WEB.name.forEach((_, v) => {
        if (send) drop(`b${v}`, at[v], POOL, v === 5 ? old[v] : (1 - d) * old[v], "is-c0 is-f", { time: 0.7, ease: "io", delay: wait(0.05 * v) });
        else drop(`b${v}-${k}`, k === 1 ? POOL : at[(v + 3) % N], at[v], base, "is-c0 is-f", { time: 0.7, ease: "io" });
      });
      if (send) {
        // The pool is a circle, and it only gets wider where a circle would need too much space. Its area is right in both cases.
        const r = area(N * base), h = 2 * Math.min(50, r), w = h + Math.max(0, (Math.PI * (r * r - 2500)) / h), x = POOL[0] + (w - h) / 50, y = POOL[1], big = r > 44, word = (k, dy, s, f) => list.push({ k, t: "cell", x, y: y + dy, w: 74, h: 18, r: 4, s, f, c: "is-bare is-f", delay: wait(0.55), g: 0 });
        list.push({ k: "pool", t: "cell", x, y, w, h, r: h / 2, c: "is-c0 is-f", start: [...POOL, 4, 4], delay: wait(0.4), g: 0.3 });
        word("poolv", big ? -9 : 0, (N * base).toFixed(3), 14);
        if (big) word("poolt", 10, "for all pages", 11.5); else list.push({ k: "pools", t: "text", x: x + w / 2 + 9, y, s: "for all pages", a: "start", delay: wait(0.4) });
      }
      at.forEach(([px, py], v) => {
        if (send) { list.push({ k: `e${v}`, t: "cell", x: px, y: py, w: 24, h: 24, r: 12, s: WEB.name[v], f: 13, c: "is-slot bd-flat" }); return; }
        // The rim of a page is what comes from the jumps, and all of it is orange if no link leads to the page.
        const r = radius[v], inner = k ? r * Math.sqrt(Math.max(0, 1 - base / x[v])) : r, o = pale(v) ? 0.35 : 1, plain = inner < 3, w = 2 * (plain || pale(v) ? r : inner), late = k ? wait(0.45) : 0, far = Math.max(r, k ? area(old[v]) + 3 : 0);
        if (k) list.push({ k: `o${v}`, t: "path", d: circle(px, py, Math.max(12, area(old[v])) + 2.5), c: "is-dash", o: 0.9 });
        if (k && !pale(v)) list.push({ k: `j${v}-${k}`, t: "cell", x: px, y: py, w: 2 * r, h: 2 * r, r, c: "is-c0 is-f bd-flat", o, start: [px, py, 24, 24], delay: late, g: 0 });
        list.push({ k: `d${v}-${k}`, t: "cell", x: px, y: py, w, h: w, r: w / 2, s: WEB.name[v], f: 14, c: `is-pick is-f ${!k ? "is-c7" : plain ? "is-c0" : "is-c5"}`, o, start: k ? [px, py, 20, 20] : null, delay: late, g: v === sel ? 0.3 : 0, say: `page ${WEB.name[v]}, rank ${x[v].toFixed(3)}. Enter shows where it comes from.` });
        list.push({ k: `v${v}`, t: "text", x: px + SIDE[v][0] * (far + 8), y: py + SIDE[v][1] * (far + 11), s: x[v].toFixed(3), a: SIDE[v][0] ? "start" : "middle", c: "is-num", f: 12, o, ...(k && !instant ? { from: +old[v].toFixed(3), time: 0.7, ease: "out" } : {}) });
      });

      // The change after each step, on a logarithmic scale.
      const ax = chart({ x: CX, y: CY, w: CW, h: CH, xs: [0, LAST], ys: [EPS, 1], logy: true, xt: [0, 100, 200, 300], yt: [1, 1e-3, 1e-6, 1e-9], yf: (v) => (v === 1 ? "1" : v.toExponential(0)), xname: "steps", yname: "change per step" });
      list.push(...ax.shapes);
      const trace = (r, to) => { const n = Math.min(LAST, r.steps, to), p = []; for (let i = 0; i <= 24; i++) { const s = 1 + (n - 1) * (i / 24) ** 1.5, a = Math.floor(s), b = Math.min(r.steps, a + 1); p.push([ax.X(s), ax.Y(Math.max(EPS, r.change[a] * (r.change[b] / r.change[a]) ** (s - a)))]); } return p; };
      const own = trace(run, LAST), foot = own[24];
      const across = (y) => { const i = own.findIndex((p) => p[1] >= y); return i < 1 ? NaN : own[i - 1][0] + ((own[i][0] - own[i - 1][0]) * (y - own[i - 1][1])) / (own[i][1] - own[i - 1][1]); };
      LINES.forEach((q, j) => {
        // A name disappears where the curve of the reader would go through it.
        const r = iterate(q), p = trace(r, LAST), end = p[24], on = Math.abs(q - d) < 0.001, x = end[0] + [7, 7, -17, -9][j], y = j === 3 ? end[1] - 15 : CY + CH - 12, wide = j ? 24 : 38, left = j > 1 ? x - wide : x;
        const hit = !on && ((across(y - 7) < left + wide + 1 && across(y + 7) > left - 1) || (foot[1] - y < 16 && foot[0] > left - 5 && foot[0] < left + wide + 5));
        list.push(...curve(`c${j}`, p, "is-c7", { o: 0.5 }), { k: `ct${j}`, t: "text", x, y, s: j ? String(q) : "d = 0.5", a: j > 1 ? "end" : "start", c: on ? "is-c5" : "", f: 11.5, o: hit ? 0 : 1 });
      });
      if (k) {
        const n = send ? 1 : k;
        list.push(...curve("cc", own, "is-c5", { o: 0.35 }));
        if (n > 1) list.push(...curve("cn", trace(run, n), "is-c5 is-bold"));
        if (!send) list.push({ k: "cp", t: "dot", x: ax.X(n), y: ax.Y(Math.max(EPS, run.change[n])), r: 5.5, c: "is-c5 is-f", g: 0.3 });
      }
      board.draw(list, instant);

      const factor = k > 1 ? run.change[k] / run.change[k - 1] : 0;
      show([["step", send ? 1 : k, "is-cur"], ["change", k && !send ? code(run.change[k]) : "–"], ["compared with the step before", factor ? `× ${factor.toFixed(2)}` : "–"]]);
      if (sel >= 0 && !send) {
        const from = range(N).filter((u) => WEB.out[u].includes(sel)), names = from.map((u) => `${((d * old[u]) / WEB.out[u].length).toFixed(3)} from ${WEB.name[u]}`);
        ui.setCaption(k ? `Page **${WEB.name[sel]}** has received ${andList([...names, `${base.toFixed(3)} from the jumps`])}. This adds up to about **${x[sel].toFixed(3)}**.` : `Page **${WEB.name[sel]}** starts with the rank 0.1, like all of the other pages.`);
        return;
      }
      ui.setCaption(say(f));
    }
    function say({ k, send, end }) {
      if (!k) return "We start with the same rank for every page, **0.1**. The area of a page shows its rank.";
      if (send) return `Every page sends **${Math.round(100 * d)} %** of its rank along its links, in equal parts. The rest is spread over all of the pages, and so is the rank of F, which has no links.`;
      if (k === 1) return "What arrives is the new rank, with the part from the jumps as an orange rim. The differences to the old ranks (dashed) add up to the **change**.";
      if (end) return run.steps > LAST ? `After ${LAST} steps, the change is still ${small(run.change[k])}. With d = ${d.toFixed(2)}, it takes **${comma(run.steps)} steps** to get below 10⁻⁹.` : `After **${k} steps**, the change is below 10⁻⁹, and we stop. According to the bound log ε / log d, it could have taken ${Math.ceil(Math.log(EPS) / Math.log(d))} steps.`;
      return k < 9 ? "Every further step does the same with the new ranks. The pages soon stop growing and shrinking." : `The pages look the same after every step. In the chart, however, the change is still getting smaller, by a factor of about ${d.toFixed(2)} per step.`;
    }

    let wait = 0;
    const player = new Player(fig, { frames: build(), interval: 1300, say: (f) => say(f), apply: (f, _, instant) => { sel = -1; draw(f, instant && !soft); board.follow(f.send ? POOL[0] : f.k < 9 ? 300 : W, instant); } });
    const T = tools(ui);
    T.slider("Damping d", { min: 0.3, max: 0.99, step: 0.01, value: d, format: (v) => (+v).toFixed(2) }, (v) => {
      d = Math.round(100 * v) / 100;
      if (!wait) wait = requestAnimationFrame(() => { wait = 0; const end = player.i === player.frames.length - 1, i = player.i, frames = build(); soft = true; player.i = end ? frames.length - 1 : Math.min(i, frames.length - 1); player.setFrames(frames, true); soft = false; });
    });
    board.pick((key) => { const v = +key.slice(1).split("-")[0]; player.pause(); player.touched = true; sel = sel === v ? -1 : v; draw(player.frames[player.i], false); });
    player.playWhenVisible();
  });

  /* ----------------------------------------------------------- push or pull */
  register("push-pull", (fig) => {
    const W = 872, H = 420, N = 12, PITCH = 33, LEFT = [28, 468], XT = 72, YT = 300, GLASS = 60, TONE = ["is-c5", "is-c0", "is-c2", "is-c1"], NAME = [..."ABCDEFGHIJKL"];
    const OUT = [[6, 11], [3, 5, 7], [3, 5, 8], [5, 8], [2, 8, 11], [3, 9, 10], [7, 8], [3, 6], [0, 1, 4], [0, 3, 8], [0, 3], [3, 6]], INTO = range(N, (v) => range(N).filter((u) => OUT[u].includes(v)));
    const ui = frame(fig, { title: "Push and pull with several threads" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    let threads = 2, sel = -1, soft = false;

    // The ranks x after three steps, and what goes along each link in the next one.
    let x = range(N, () => 1 / N);
    for (let k = 0; k < 3; k++) x = rankStep(x, 0.85, OUT);
    const y = rankStep(x, 0.85, OUT), base = 0.15 / N, part = (u) => (0.85 * x[u]) / OUT[u].length, scale = (GLASS - 3) / Math.max(...x, ...y);
    const who = (page) => Math.floor((page * threads) / N), step = (page) => page % (N / threads);
    const cx = (side, i) => LEFT[side] + (i + 0.5) * PITCH;

    // Two threads that add to the same page in the same step both read the old value, and the last one to write wins.
    function races() {
      const lost = new Set();
      range(N).forEach((v) => range(N / threads).forEach((s) => { const both = INTO[v].filter((u) => step(u) === s), keep = both[(v + s) % both.length]; both.forEach((u) => { if (u !== keep) lost.add(`${u}-${v}`); }); }));
      return lost;
    }
    const build = () => { lost = races(); return [{ s: -1 }, ...range(N / threads, (s) => ({ s })), { s: N / threads, end: true }]; };
    let lost;

    function draw(f, instant) {
      const list = [], wait = (q) => (instant ? 0 : q), top = [], text = (k, tx, ty, s, c = "", more = {}) => list.push({ k, t: "text", x: tx, y: ty, s, c, ...more });
      const focus = sel >= 0;
      [0, 1].forEach((side) => {
        const pull = side === 1, X = (i) => cx(side, i);
        text(`t${side}`, LEFT[side], 14, pull ? "Pull" : "Push", "is-strong", { a: "start", f: 15 });
        text(`c${side}`, LEFT[side] + 48, 14, pull ? "y[v] = base + d * sum" : "y[v] += share", "is-code", { a: "start", f: 12.5 });
        text(`rx${side}`, LEFT[side] - 10, XT + GLASS / 2, "x", "is-strong"); text(`ry${side}`, LEFT[side] - 10, YT + GLASS / 2, "y", "is-strong");
        // A thread owns the pages that it handles: the ranks x with push, the new ranks y with pull.
        range(threads, (t) => list.push(...bracket(`w${side}-${t}`, X((t * N) / threads) - 13, X(((t + 1) * N) / threads - 1) + 13, pull ? YT + GLASS + 28 : XT - 26, `thread ${t + 1}`, { up: !pull, c: TONE[t], f: 12 })));
        const lines = [], pieces = [];
        OUT.forEach((to, u) => to.forEach((v) => {
          const page = pull ? v : u, now = step(page) === f.s, on = focus ? v === sel : now;
          lines.push({ k: `l${side}-${u}-${v}`, t: "line", x: X(u), y: XT + GLASS + 2, x2: X(v), y2: YT - 3, c: on ? `${TONE[who(page)]} is-bold is-flow` : "is-c7 is-thin", o: on ? 1 : focus || (f.s >= 0 && !f.end) ? 0.16 : 0.34, z: on ? 1 : 0 });
        }));
        lines.sort((a, b) => a.z - b.z).forEach((l) => { l.z = 0; list.push(l); });
        NAME.forEach((name, i) => {
          const own = TONE[who(i)], active = pull ? !focus && INTO.some((from, v) => step(v) === f.s && from.includes(i)) : step(i) === f.s && !focus, h = x[i] * scale;
          list.push({ k: `gx${side}-${i}`, t: "area", x: X(i) - 14, y: XT, w: 28, h: GLASS, r: 4 });
          list.push({ k: `x${side}-${i}`, t: "cell", x: X(i), y: XT + GLASS - h / 2 - 1, w: 24, h, r: 3, c: `${pull ? "is-c7" : own} ${active ? "is-f" : ""}`, g: active && !pull ? 0.3 : 0, z: active && !pull ? 0.4 : 0 });
          text(`nx${side}-${i}`, X(i), XT - 10, name, active ? "is-strong" : "", { f: 12.5 });

          const done = pull ? step(i) <= f.s : true, here = pull && step(i) === f.s && !focus, race = !pull && !focus && INTO[i].some((u) => step(u) === f.s && lost.has(`${u}-${i}`));
          list.push({ k: `gy${side}-${i}`, t: "area", x: X(i) - 14, y: YT, w: 28, h: GLASS, r: 4, c: pull ? own : "", o: pull ? 0.6 : 1 });
          if (race) list.push({ k: `r${i}`, t: "cell", x: X(i), y: YT + GLASS / 2, w: 33, h: GLASS + 7, r: 6, c: "is-bad", g: 0.3, delay: wait(0.45) });
          let level = YT + GLASS - 1;
          if (done) { list.push({ k: `b${side}-${i}`, t: "area", x: X(i) - 12, y: level - base * scale, w: 24, h: base * scale, r: 1, c: "is-c7", o: 1 }); level -= base * scale + 0.6; }
          // The additions in the order of time. Each one stays as a layer in the colour of its thread.
          const from = INTO[i].slice().sort((a, b) => (pull ? a - b : step(a) - step(b) || a - b));
          let gone = 0;
          from.forEach((u, q) => {
            const page = pull ? i : u, key = `${u}-${i}`, tall = part(u) * scale, start = [X(u), XT + GLASS - 2, 12, 12];
            if (step(page) > f.s) return;
            const late = step(page) === f.s ? wait(0.05 * (pull ? q : OUT[u].indexOf(i))) : 0;
            if (!pull && lost.has(key)) { pieces.push({ k: `z${key}`, t: "cell", x: X(i) + 13 * (gone++) - 6.5 * (from.filter((o) => lost.has(`${o}-${i}`) && step(o) <= f.s).length - 1), y: YT + GLASS + 34, w: 11, h: 11, r: 3, c: "is-bad is-f", start, delay: late, g: step(u) === f.s ? 0.3 : 0 }); return; }
            pieces.push({ k: `s${side}-${key}`, t: "cell", x: X(i), y: level - tall / 2, w: 24, h: Math.max(2, tall - 0.8), r: 2, c: `${TONE[who(page)]} is-f`, start, delay: late, g: here || (!pull && step(u) === f.s) ? 0.3 : 0 });
            level -= tall;
          });
          text(`ny${side}-${i}`, X(i), YT + GLASS + 13, name, race || here ? "is-strong" : "", { f: 12.5 });
          top.push({ k: `h${side}-${i}`, t: "area", x: X(i) - 16, y: YT - 2, w: 32, h: GLASS + 24, r: 5, c: "is-line is-soft is-pick", say: `page ${name}, ${plural(INTO[i].length, "link")} lead to it. Enter shows them.` });
        });
        list.push(...pieces);
      });
      const hits = [...lost].filter((key) => step(+key.split("-")[0]) <= f.s), gone = hits.reduce((a, key) => a + part(+key.split("-")[0]), 0), n = N / threads;
      if (hits.length) text("zl", LEFT[0] - 6, YT + GLASS + 34, "lost", "is-bad", { a: "end", f: 11.5 });
      board.draw([...list, ...top], instant);

      show([["steps", `${Math.max(0, Math.min(n, f.s + 1))} of ${n}`, "is-cur"], ["additions lost with push", hits.length, hits.length ? "is-bad" : ""], ["sum of y with push", f.end ? (1 - gone).toFixed(3) : "–", f.end ? (gone ? "is-bad" : "is-ok") : ""], ["with pull", f.end ? "1.000" : "–", f.end ? "is-ok" : ""]]);
      if (focus) {
        const by = range(threads, (t) => INTO[sel].filter((u) => who(u) === t).length), writers = by.filter((c) => c).length;
        ui.setCaption(`${INTO[sel].length === 1 ? "One link leads" : `${INTO[sel].length} links lead`} to **${NAME[sel]}**. ${threads === 1 ? "With a single thread, it hardly matters which direction we take." : `With push, ${writers > 1 ? `**${writers} threads** write to this page` : `only thread ${by.findIndex((c) => c) + 1} writes to this page, which is mere luck`}. With pull, it's always thread ${who(sel) + 1}, no matter where the links come from.`}`);
        return;
      }
      ui.setCaption(say(f));
    }
    // The first race gets a longer caption than the others.
    function say(f) {
      const at = (key) => step(+key.split("-")[0]), hits = [...lost].filter((key) => at(key) <= f.s), now = hits.filter((key) => at(key) === f.s), pages = andList([...new Set(now.map((key) => +key.split("-")[1]))].map((v) => `**${NAME[v]}**`));
      if (f.s < 0) return "The old ranks x are at the top and the new ranks y at the bottom. With **push**, a thread sends the rank of a page along its links. With **pull**, it collects what arrives at a page.";
      if (threads === 1) return f.end ? "A single thread never loses anything. Push reads x in order and writes all over y, while pull reads all over x and writes y in order." : "With push, the thread spreads the rank of one page over other pages. With pull, it adds up what one page receives.";
      if (f.end) return `In this run, push has lost ${plural(hits.length, "addition")}, and the ranks only add up to **${(1 - hits.reduce((a, key) => a + part(+key.split("-")[0]), 0)).toFixed(2)}**. With pull, every page is written by a single thread. We can't lose anything, even without atomics.`;
      if (!now.length) return "With push, the threads happen to write to different pages this time. With pull, they always do.";
      const more = now.length > 1 ? "additions are" : "addition is", who = threads === 2 ? "both threads" : "several threads";
      return hits.length === now.length ? `With push, ${who} add to ${pages} at the same moment. This is a **data race**, and ${now.length > 1 ? "some of the additions are" : "one of the additions is"} lost. With pull, a thread only writes to its own pages.` : `Again, ${who} add to ${pages} at the same moment, and ${now.length > 1 ? "some" : "one"} ${more} lost.`;
    }

    const player = new Player(fig, { frames: build(), interval: 1900, say: (f) => say(f), apply: (f, _, instant) => {
      sel = -1; draw(f, instant && !soft);
      // On a phone, only one side fits. It is the left one while an addition gets lost there.
      const race = threads === 1 ? f.s % 2 === 0 : [...lost].some((key) => step(+key.split("-")[0]) === f.s);
      board.follow(f.end || (f.s >= 0 && !race) ? W : 0, instant);
    } });
    const T = tools(ui);
    T.toggle("Threads", [[1, "1"], [2, "2"], [4, "4"]], threads, (k) => { threads = +k; soft = true; player.setFrames(build()); soft = false; if (!reduced.matches) player.play(); });
    board.pick((key) => { const v = +key.split("-")[1]; player.pause(); player.touched = true; sel = sel === v ? -1 : v; draw(player.frames[player.i], false); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------- the order of the pages */
  register("spy-reorder", (fig) => {
    const W = 872, H = 400, N = 4096, MX = 28, MY = 50, MW = 552, MH = 336, BX = 626, BW = 240, WAYS = 8, SETS = 2;
    const ORDER = [["random", "Random"], ["bfs", "Breadth-first"], ["deg", "By in-degree"]], KEYS = ORDER.map(([k]) => k), STEPS = 28;
    const ui = frame(fig, { title: "The cache misses of a pull step" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const cloud = new Points(board, [MX, MY, MW, MH], { palette: ["color-mix(in srgb, var(--vz-c7) 55%, transparent)", "var(--vz-bad)", "var(--vz-ok)"], size: 1.7, arc: 0.06 });
    const show = facts(ui.stage);

    // A small version of web_graph (cpp/week22): sites of 1 to 200 pages, and 80 % of the links stay inside the site.
    const src = [], dst = [];
    (() => {
      const dice = rng(42), start = [], seen = new Set();
      for (let v = 0; v < N;) { start.push(v); v += Math.max(1, Math.min(N - v, 200, Math.ceil(2 / (1 - dice()) ** (1 / 1.2)))); }
      start.push(N);
      for (let s = 0; s + 1 < start.length; s++) for (let a = start[s], b = start[s + 1], u = a; u < b; u++) {
        const links = dice() < 0.15 ? 0 : 1 + Math.floor(-Math.log(1 - dice()) * 6);
        for (let k = 0; k < links; k++) {
          let t;
          if (dice() < 0.8 && b - a > 1) {   // the home page of the site, a page nearby, or any page of the site
            const q = dice();
            if (q < 0.25) t = a;
            else if (q < 0.75) { const far = 1 + Math.floor(-Math.log(1 - dice()) * 8); t = Math.max(a, Math.min(b - 1, dice() < 0.5 ? u - far : u + far)); } else t = a + Math.floor(dice() * (b - a));
          } else if (dst.length && dice() < 0.5) t = dst[Math.floor(dice() * dst.length)]; else t = Math.floor(dice() * N);
          if (t !== u && !seen.has(u * N + t)) { seen.add(u * N + t); src.push(u); dst.push(t); }
        }
      }
    })();
    const M = src.length, id = {};
    (() => {
      const dice = rng(3), all = range(N, () => []), into = new Array(N).fill(0), random = range(N), page = new Array(N), bfs = new Array(N).fill(-1), deg = new Array(N);
      for (let i = N - 1; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [random[i], random[j]] = [random[j], random[i]]; }
      random.forEach((x, v) => { page[x] = v; });
      src.forEach((u, e) => { all[u].push(dst[e]); all[dst[e]].push(u); into[dst[e]]++; });
      let next = 0;
      for (const s of page) {
        if (bfs[s] >= 0) continue;
        const queue = [s];
        bfs[s] = next++;
        for (let h = 0; h < queue.length; h++) for (const w of all[queue[h]].sort((a, b) => random[a] - random[b])) if (bfs[w] < 0) { bfs[w] = next++; queue.push(w); }
      }
      page.slice().sort((a, b) => into[b] - into[a] || random[a] - random[b]).forEach((v, i) => { deg[v] = i; });
      Object.assign(id, { random, bfs, deg });
    })();

    // The reads x[u] of a pull step in a cache of 2 sets with 8 lines each (LRU), as in simulated_misses. A line has 8 values.
    function simulate(id) {
      const rows = range(N, () => []), x = new Float32Array(M), y = new Float32Array(M), row = new Uint16Array(M), hit = new Uint8Array(M), reads = new Uint32Array(N + 1), misses = new Uint32Array(N + 1), held = new Int16Array((N + 1) * SETS * WAYS);
      for (let e = 0; e < M; e++) { row[e] = id[dst[e]]; rows[row[e]].push(e); x[e] = (id[src[e]] + 0.5) / N; y[e] = (row[e] + 0.5) / N; }
      const tag = new Int16Array(SETS * WAYS).fill(-1), used = new Array(SETS * WAYS).fill(0);
      let clock = 0, lost = 0;
      rows.forEach((list, v) => {
        for (const e of list.sort((a, b) => x[a] - x[b])) {
          const line = id[src[e]] >> 3, base = (line % SETS) * WAYS;
          let at = -1, old = base;
          for (let w = base; w < base + WAYS; w++) { if (tag[w] === line) at = w; if (used[w] < used[old]) old = w; }
          if (at < 0) { lost++; at = old; tag[at] = line; } else hit[e] = 1;
          used[at] = ++clock;
        }
        reads[v + 1] = clock; misses[v + 1] = lost; held.set(tag, (v + 1) * SETS * WAYS);
      });
      held.fill(-1, 0, SETS * WAYS);
      // A point is grey until the clock comes to its row. Then it's a hit or a miss.
      return { x, y, row, c: hit.map((v) => 1 + v), size: Float32Array.from(hit, (v) => 1 + 0.3 * v), at: y, reads, misses, held, rate: lost / clock };
    }
    const done = {}, run = (key) => done[key] || (done[key] = simulate(id[key])), was = { c: new Uint8Array(M), size: new Float32Array(M).fill(1) }, pc = (v) => `${(100 * v).toFixed(1)} %`;
    let shown = "", timed = false;

    // The picture after the first `row` rows of the pull step.
    function paint(key, row, { seconds = 0, instant = false, all = false } = {}) {
      const r = run(key), j = KEYS.indexOf(key), y = MY + (row / N) * MH, list = [], move = { time: seconds || null };
      if (shown !== key) {                                   // the numbers change, and all points fly to their new places
        board.clock(row / N);
        cloud.set({ x: r.x, y: r.y, c: r.c.map((v, e) => (r.row[e] < row ? v : 0)), size: r.size.map((v, e) => (r.row[e] < row ? v : 1)) }, { time: 1.4, instant });
        shown = key;
        timed = false;
      } else {
        if (!timed) cloud.set({ x: r.x, y: r.y, c: r.c, size: r.size, at: r.at, was });
        timed = true;
        board.clock(row / N, seconds);
      }
      list.push({ k: "field", t: "area", x: MX - 3, y: MY - 3, w: MW + 6, h: MH + 6, r: 6 }, { k: "strip", t: "area", x: MX - 3, y: 22, w: MW + 6, h: 16, r: 4 });
      list.push({ k: "xn", t: "text", x: MX - 14, y: 30, s: "x", c: "is-strong" }, { k: "xt", t: "text", x: MX, y: 10, s: "the ranks that the step reads, blue where they are in the cache", a: "start", f: 12 });
      // The lines in the cache, and what they mean for the rows below.
      const open = row > 0 && row < N;
      range(SETS * WAYS, (w) => { const line = r.held[row * SETS * WAYS + w]; if (line < 0 || !row) return; const px = MX + ((line + 0.5) * 8 * MW) / N; if (open) list.push({ k: `g${w}`, t: "line", x: px, y: 38, x2: px, y2: y, c: "is-c5 is-hair", o: 0.32, ...move }); list.push({ k: `h${w}`, t: "cell", x: px, y: 30, w: 4, h: 14, r: 1.5, c: "is-c5 is-f", g: 0, ...move }); });
      list.push({ k: "sweep", t: "cell", x: MX + MW / 2, y, w: MW + 6, h: 2.6, r: 1.3, c: "is-c7 is-f", g: 0, ...move });
      if (open) list.push({ k: "vt", t: "text", x: MX + MW + 8, y: Math.max(MY + 6, Math.min(MY + MH - 6, y)), s: "page v", a: "start", f: 12, ...move });

      list.push({ k: "bt", t: "text", x: BX + 22, y: 30, s: "reads that miss the cache", a: "start", c: "is-strong" });
      ORDER.forEach(([k, name], i) => {
        const by = 84 + 62 * i, now = i === j, known = i < j || all || (now && row > 0), v = !known ? 0 : now && !all ? r.misses[row] / Math.max(1, r.reads[row]) : run(k).rate, w = Math.max(2, v * (BW - 24));
        list.push({ k: `n${k}`, t: "text", x: BX + 22, y: by - 18, s: name, a: "start", c: now ? "is-strong" : "" }, { k: `u${k}`, t: "area", x: BX + 22, y: by - 7, w: BW - 24, h: 17, r: 4 });
        if (known) list.push({ k: `b${k}`, t: "cell", x: BX + 22 + w / 2, y: by + 1.5, w, h: 17, r: 4, c: `is-bad ${now ? "is-f" : ""}`, g: now ? 0.3 : 0, ...move });
        list.push({ k: `v${k}`, t: "text", x: BX + BW - 2, y: by - 18, s: known ? pc(v) : "–", a: "end", c: `is-num ${now && known ? "is-strong" : ""}`, f: 13 });
      });
      [["is-bad", "a miss"], ["is-ok", "a hit"], ["is-c7", "not read yet"]].forEach(([tone, s], i) => list.push({ k: `k${i}`, t: "dot", x: BX + 27, y: 282 + 20 * i, r: 4.5, c: `${tone} is-f`, g: 0 }, { k: `kt${i}`, t: "text", x: BX + 40, y: 282 + 20 * i, s, a: "start" }));
      list.push({ k: "hand", t: "area", x: MX - 3, y: Math.max(MY - 3, y - 12), w: MW + 6, h: 24, r: 4, c: "is-line is-soft is-grab", say: "the row that the pull step has reached", ...move });
      board.draw(list, instant);
      show([["pages", comma(N)], ["links", comma(M)], ["x", "512 cache lines"], ["cache", "16 lines"], ["links read", comma(r.reads[row]), "is-cur"]]);
    }

    // One run through the rows for each order. At the end, the picture goes back to the best one.
    const frames = [...KEYS.flatMap((key) => range(STEPS + 1, (q) => ({ key, q, hold: q === 0 ? 17 : q === STEPS ? 26 : 1 }))), { key: "bfs", q: STEPS, all: true }];
    function say({ key, q, all }) {
      const rate = pc(run(key).rate);
      if (all) return "The breadth-first order avoids many of the misses, while the order by in-degree hardly helps. A much larger graph gives us nearly the same numbers. You can drag the line.";
      if (key === "random") return q === 0 ? "Every point is a link. Its row is the page v that we compute, and its column is the page whose rank we read. Since the pages have **random numbers**, the points are everywhere."
        : q < STEPS ? "A pull step computes one row after another. The blue marks are the parts of x in the cache, and every read that goes somewhere else is a miss."
        : `With random numbers, **${rate}** of the reads miss the cache.`;
      if (key === "bfs") return q === 0 ? "Now the pages are numbered by a **breadth-first search** over the links. The numbers of linked pages are closer together, and so are the points."
        : q < STEPS ? "Rows that follow each other often read the same part of x, which is then still in the cache."
        : `Now only **${rate}** of the reads miss the cache. Most of the hits are at the edges of the shape, where the search found new pages and gave them consecutive numbers.`;
      return q === 0 ? "This order begins with the pages that have the most incoming links. The first rows therefore contain most of the points."
        : q < STEPS ? "The reads of a page still go to all parts of x, since its number says nothing about the pages that link to it."
        : `With this order, **${rate}** of the reads miss the cache, hardly fewer than with random numbers.`;
    }
    let T = null;
    const player = new Player(fig, { frames, interval: 100, say: (f) => say(f), apply: (f, _, instant) => { if (T) T.set(f.key); ui.setCaption(say(f)); paint(f.key, Math.round((N * f.q) / STEPS), { seconds: instant ? 0 : 0.1, instant, all: f.all }); if (f.q < 2 || f.q === STEPS) board.follow(f.q === STEPS ? W : 0, instant); } });
    T = tools(ui).toggle("Numbering", ORDER, "random", (key) => { player.pause(); player.touched = true; player.go(frames.findIndex((f) => f.key === key && f.q === STEPS)); });
    board.drag((_, x, y) => { player.pause(); player.touched = true; const row = Math.max(1, Math.min(N, Math.round(((y - MY) / MH) * N))); ui.setCaption(say({ key: shown, q: row < N ? 1 : STEPS })); paint(shown, row, { seconds: 0.05 }); });
    // Without motion, the figure shows the three results at once.
    if (reduced.matches) player.go(frames.length - 1, true);
    player.playWhenVisible();
  });

  /* -------------------------------------------------------- forward push */
  // A web of 4,000 pages on a map. Its sites are islands of 4 to 170 pages. 86 % of the links stay in the site, and most of the others go to a site nearby.
  function largeWeb(W, H, N = 4000) {
    const dice = rng(2), sizes = [], site = [], x = new Float32Array(N), y = new Float32Array(N), of = new Uint8Array(N), start = new Int32Array(N + 1), target = [];
    for (let n = 0; n < N;) { sizes.push(Math.max(4, Math.min(N - n, 170, Math.ceil(9 / (1 - dice()) ** (1 / 1.3))))); n += sizes[sizes.length - 1]; }
    for (const n of sizes.sort((a, b) => b - a)) {           // the largest site first, and each at a place with enough room
      const r = 2.75 * Math.sqrt(n) + 1;
      let best = null, room = -1e9;
      for (let q = 0; q < 900 && (room < 0 || room > 7); q++) {
        const a = r + dice() * (W - 2 * r), b = r + dice() * (H - 2 * r);
        let far = 1e9;
        for (const s of site) { far = Math.min(far, Math.hypot(s.x - a, s.y - b) - s.r - r); if (far < room) break; }
        if (far > room) { room = far; best = { x: a, y: b, r, n }; }
      }
      site.push(best);
    }
    let v = 0;
    site.forEach((s, i) => { s.first = v; for (let k = 0; k < s.n; k++, v++) { const a = 2.399963 * k, r = k ? (s.r - 1) * Math.sqrt((k + 0.35) / s.n) : 0, off = k ? 2 : 0; x[v] = s.x + r * Math.cos(a) + off * (dice() - 0.5); y[v] = s.y + r * Math.sin(a) + off * (dice() - 0.5); of[v] = i; } });
    const near = site.map((s) => range(site.length).sort((a, b) => Math.hypot(site[a].x - s.x, site[a].y - s.y) - Math.hypot(site[b].x - s.x, site[b].y - s.y)).slice(1, 7));
    for (let u = 0; u < N; u++) {
      const s = site[of[u]], links = dice() < 0.12 ? 0 : 1 + Math.floor(-Math.log(1 - dice()) * 3.4), seen = new Set([u]);
      for (let k = 0; k < links; k++) {                      // the first page of a site gets more links than the others
        const q = dice(), o = q < 0.86 ? s : site[dice() < 0.85 ? near[of[u]][Math.floor(dice() * 6)] : Math.floor(dice() * site.length)], t = o.first + (dice() < (q < 0.86 ? 0.23 : 0.6) ? 0 : Math.floor(dice() * o.n));
        if (!seen.has(t)) { seen.add(t); target.push(t); }
      }
      start[u + 1] = target.length;
    }
    return { N, W, H, x, y, start, target, M: target.length, sites: site.length };
  }
  // The same forward push as in the small web. It writes down each push (the page, and what it added to the estimate), the state after it, and when each page got its first rank.
  function spread({ N, M, start, target }, s, eps, d) {
    const r = new Float64Array(N), waits = new Uint8Array(N), queue = [s], gain = [], touched = new Int32Array(N).fill(-1), pushed = new Int32Array(N).fill(-1), log = [[0, 0, 1]];
    let updates = 0, sure = 0, seen = 1;
    r[s] = 1;
    touched[s] = 0;
    for (let k = 0; k < queue.length; k++) {
      const u = queue[k], a = start[u], n = start[u + 1] - a, x = r[u], share = (d * x) / Math.max(1, n);
      waits[u] = 0; r[u] = 0; gain.push((1 - d) * x); sure += (1 - d) * x;
      if (pushed[u] < 0) pushed[u] = k;
      for (let e = 0; e < Math.max(1, n); e++) {
        const v = n ? target[a + e] : s;
        r[v] += share; updates++;
        if (touched[v] < 0) { touched[v] = k; seen++; }
        if (!waits[v] && r[v] >= eps * Math.max(1, start[v + 1] - start[v])) { waits[v] = 1; queue.push(v); }
      }
      log.push([updates, sure, seen]);
    }
    return { queue, gain, touched, pushed, log, K: queue.length };
  }

  register("forward-push", (fig) => {
    const W = 872, H = 420, COLS = 12, ROWS = 5, N = COLS * ROWS, D = 0.85, CORE = 9.5, R = 62, QY = 345, BY = 404;
    const ui = frame(fig, { title: "The rank that starts at one page", tabs: [["small", "Small web"], ["large", "Large web"]], tab: "small", onTab: (q) => open(q) });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    let tab = "small", seed = 27, eps = 0.02, frames, exact, soft = false;

    // A web of 60 pages. Most links go to pages nearby, and two pages have no links.
    const at = [], out = [];
    (() => {
      const dice = rng(35);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) at.push([44 + c * 71 + (r % 2 ? 14 : -10) + (dice() - 0.5) * 24, 34 + r * 66 + (dice() - 0.5) * 22]);
      for (let u = 0; u < N; u++) {
        const near = range(N).sort((a, b) => Math.hypot(at[a][0] - at[u][0], at[a][1] - at[u][1]) - Math.hypot(at[b][0] - at[u][0], at[b][1] - at[u][1])).slice(1, 7), q = dice(), k = q < 0.05 ? 0 : q < 0.25 ? 1 : q < 0.62 ? 2 : q < 0.9 ? 3 : 4, to = new Set();
        while (to.size < k) to.add(near[Math.floor(dice() * near.length)]);
        out.push([...to]);
      }
    })();
    const limit = (u) => eps * Math.max(1, out[u].length);

    function build() {
      // Forward push. A page without links gives its rank back to the seed.
      const p = new Array(N).fill(0), r = new Array(N).fill(0), queue = [seed], waits = new Set(queue), touched = new Set(queue), log = [];
      let updates = 0;
      const snap = (u, before) => log.push({ u, before, p: p.slice(), r: r.slice(), queue: queue.slice(), touched: touched.size, updates });
      r[seed] = 1;
      snap(-1, 0);
      while (queue.length) {
        const u = queue.shift(), x = r[u], to = out[u].length ? out[u] : [seed];
        waits.delete(u);
        r[u] = 0; p[u] += (1 - D) * x;
        for (const v of to) { r[v] += (D * x) / to.length; updates++; touched.add(v); if (!waits.has(v) && r[v] >= limit(v)) { waits.add(v); queue.push(v); } }
        snap(u, x);
      }
      // The exact ranks, by power iteration.
      let y = new Array(N).fill(1 / N);
      for (let k = 0; k < 200; k++) { const next = new Array(N).fill(0); next[seed] = 1 - D; y.forEach((v, u) => { const to = out[u].length ? out[u] : [seed]; to.forEach((w) => { next[w] += (D * v) / to.length; }); }); y = next; }
      exact = y;
      // One picture for each of the first pushes, and then for more and more pushes at once.
      const last = log.length - 1, stops = range(Math.min(9, last + 1));
      for (let k = 8, more = 1.3; k < last; more *= 1.3) stops.push((k = Math.min(last, Math.ceil(k + more))));
      return stops.map((k, i) => ({ ...log[k], k, last: k === last, done: log.slice(i ? stops[i - 1] + 1 : k + 1, k + 1), hold: k < 3 ? 2.4 : k < 9 ? 1.5 : k === last ? 3 : 1.2 }));
    }

    function draw(f, instant) {
      const list = [], wait = (s) => (instant ? 0 : s), ring = (v) => Math.sqrt(CORE * CORE + R * R * v), has = at.map((_, v) => f.p[v] + f.r[v] > 0), wide = at.map((_, v) => (has[v] ? ring(f.p[v] + f.r[v]) : 4)), pushed = new Set(f.done.map((q) => q.u)), waits = new Set(f.queue), one = f.done.length === 1;
      // A large page near the border moves inwards, so that all of it can be seen. Two pages that would cover each other move apart, the smaller one further.
      const inside = ([x, y], v) => [Math.min(W - wide[v] - 8, Math.max(wide[v] + 8, x)), Math.min(326 - wide[v], Math.max(wide[v] + 8, y))], pos = at.map(inside);
      for (let n = 0; n < 24; n++) pos.forEach((_, v) => { for (let u = 0; u < v; u++) {
        const dx = pos[v][0] - pos[u][0], dy = pos[v][1] - pos[u][1], far = Math.hypot(dx, dy) || 1, sum = wide[u] + wide[v], over = (sum + 4 - far) / far;
        if (over > 0) { const a = (over * wide[v]) / sum, b = (over * wide[u]) / sum; pos[u] = inside([pos[u][0] - dx * a, pos[u][1] - dy * a], u); pos[v] = inside([pos[v][0] + dx * b, pos[v][1] + dy * b], v); }
      } });
      const lines = [];
      out.forEach((to, u) => to.forEach((v) => { const on = pushed.has(u); lines.push({ on, k: `l${u}-${v}`, t: "line", ...bow(pos[u], pos[v], wide[u] + 2, wide[v] + 4, out[v].includes(u) ? 0.12 : 0.04), head: on ? 8 : 6, c: on ? "is-c5 is-bold is-flow" : "is-c7 is-thin", o: on ? 1 : has[u] ? 0.45 : 0.22 }); }));
      // A page without links gives its rank back to the seed. If it is the seed itself, this is a loop.
      const loop = ([x, y], r) => ({ x: x + r * 0.88, y: y - r * 0.48, x2: x + (r + 3) * 0.88, y2: y + (r + 3) * 0.48, q: [x + r + 52, y] });
      pushed.forEach((u) => { if (!out[u].length) lines.push({ on: 1, k: `b${u}`, t: "line", ...(u === seed ? loop(pos[u], wide[u] + 3) : bow(pos[u], pos[seed], wide[u] + 2, wide[seed] + 4, 0.2)), head: 8, c: "is-c5 is-bold is-dash" }); });
      list.push(...lines.sort((a, b) => a.on - b.on).map(({ on, ...l }) => l));
      pos.forEach(([x, y], v) => { if (!has[v]) list.push({ k: `o${v}`, t: "dot", x, y, r: 4, c: "is-c7", o: 0.55, g: 0 }); });
      // What goes along each link in this picture. The drops end under the circles of the pages.
      const flow = new Map();
      f.done.forEach(({ u, before }, i) => { const to = out[u].length ? out[u] : [seed]; to.forEach((v) => { const e = flow.get(100 * u + v) || { u, v, i, sum: 0 }; e.sum += (D * before) / to.length; flow.set(100 * u + v, e); }); });
      flow.forEach(({ u, v, i, sum }) => { if (u !== v) list.push({ k: `f${f.k}-${u}-${v}`, t: "dot", x: pos[v][0], y: pos[v][1], r: R * Math.sqrt(sum), c: "is-c5 is-f", start: pos[u], time: 0.75, ease: "io", delay: wait((0.3 * i) / f.done.length), g: 0 }); });
      // The green part of a page is its estimate, and the blue ring is its residual. It is bright while the page waits in the queue.
      pos.forEach(([px, py], v) => {
        if (!has[v]) return;
        const r = wide[v], inner = ring(f.p[v]), late = pushed.has(v) ? 0 : wait(0.45), cur = one && f.u === v;
        if (r - inner > 0.4) list.push({ k: `r${v}`, t: "cell", x: px, y: py, w: 2 * r, h: 2 * r, r, c: `is-c5 ${waits.has(v) ? "is-f" : ""}`, start: [px, py, 8, 8], delay: late, g: waits.has(v) ? 0.25 : 0 });
        list.push({ k: `p${v}`, t: "cell", x: px, y: py, w: 2 * inner, h: 2 * inner, r: inner, s: v, f: 11.5, c: f.p[v] ? "is-ok is-f" : "is-c7", start: [px, py, 8, 8], delay: late, g: cur ? 0.3 : 0, z: cur ? 0.4 : 0 });
        if (v === seed) list.push({ k: "seed", t: "path", d: circle(px, py, r + 5), c: "is-dash", o: 0.9 });
      });
      // The queue, and the whole rank as one bar.
      list.push({ k: "qt", t: "text", x: 8, y: QY, s: "queue", a: "start", c: "is-strong" });
      if (!f.queue.length) list.push({ k: "qe", t: "text", x: 62, y: QY, s: "empty", a: "start" });
      f.queue.slice(0, 23).forEach((v, i) => list.push({ k: `q${v}`, t: "cell", x: 76 + 32 * i, y: QY, w: 28, h: 24, r: 6, s: v, f: 12, c: `is-c5 ${i ? "" : "is-f"}`, start: [...pos[v], 28, 24], delay: wait(0.5), g: i ? 0 : 0.3 }));
      if (f.queue.length > 23) list.push({ k: "qm", t: "text", x: 76 + 32 * 23 - 10, y: QY, s: `+${f.queue.length - 23}`, a: "start", c: "is-num" });
      const left = f.r.reduce((a, v) => a + v, 0), sure = 1 - left, x0 = 8, len = W - 16, cut = x0 + len * sure;
      list.push({ k: "bp", t: "cell", x: (x0 + cut) / 2, y: BY, w: Math.max(1, cut - x0), h: 18, r: 4, c: "is-ok is-f", o: sure > 0.001 ? 1 : 0, g: 0, delay: wait(0.1) }, { k: "br", t: "cell", x: (cut + x0 + len) / 2 + 1, y: BY, w: x0 + len - cut - 2, h: 18, r: 4, c: "is-c5 is-f", g: 0, delay: wait(0.1) });
      list.push({ k: "bpt", t: "text", x: x0, y: BY - 23, s: `estimates p: ${sure.toFixed(2)}`, a: "start", c: "is-ok" }, { k: "brt", t: "text", x: x0 + len, y: BY - 23, s: `residuals r: ${left.toFixed(2)}`, a: "end", c: "is-c5" });
      pos.forEach(([px, py], v) => { const r = Math.max(13, wide[v]); list.push({ k: `h${v}`, t: "area", x: px - r, y: py - r, w: 2 * r, h: 2 * r, r: r, c: "is-line is-soft is-pick", say: `page ${v}${has[v] ? `, estimate ${f.p[v].toFixed(3)}, residual ${f.r[v].toFixed(3)}` : ""}. Enter makes it the seed.` }); });
      board.draw(list, instant);

      show([["pushes", f.k, "is-cur"], ["link updates", f.updates], ["pages touched", `${f.touched} of ${N}`]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const u = f.u, n = u >= 0 ? out[u].length : 0, top = (l) => range(N).filter((v) => l[v] > 1e-12).sort((a, b) => l[b] - l[a]).slice(0, 5);
      if (!f.k) return `All of the rank starts as the **residual** (blue) of page ${seed}, which is the seed. You can click on another page to make it the seed.`;
      if (f.last && !out[seed].length) return `The queue is empty after **${plural(f.k, "push", "pushes")}**. Since page ${seed} has no links, its rank always comes back and never reaches another page.`;
      if (f.last) {
        const best = top(exact), right = top(f.p).filter((v) => best.includes(v)).length;
        return `The queue is empty after **${plural(f.k, "push", "pushes")}**, since every residual is below its limit. We've ${f.touched <= N / 2 ? "only " : ""}touched **${f.touched} of the ${N} pages**. ${best.length < 5 ? `The rank of page ${seed} can't get any further.` : right === 5 ? "The five largest estimates belong to the five pages with the highest ranks." : `Of the five highest ranks, ${["none", "only one", "two", "three", "four"][right]} ${right === 1 ? "is" : "are"} among the five largest estimates.`}`;
      }
      if (f.k === 1) return `Page ${seed} is pushed. It keeps 15 % of its residual as its **estimate** (green)${n ? ` and sends the other 85 % along its ${n === 1 ? "link" : "links"}` : ", and the other 85 % comes back, since it has no links"}.`;
      if (f.done.length === 1 && !n) return `Page ${u} has no links. It keeps 15 % of its residual, and the rest goes back to the seed.`;
      if (f.k === 2) return `The next page in the queue is page ${u}. A page gets into the queue when its residual reaches the limit, which is ε times the number of its links.`;
      return f.done.length === 1 ? "All of the pages in the queue are pushed in the same way." : "With every push, the estimates grow and less of the rank is still on its way.";
    }

    /* The large web. The clock of the board runs through all pushes. A page turns blue at the moment of its first rank and
       green at the moment of its first push, when its links grow too. The largest estimates are circles of the board. */
    const FRAMES = 44, BOX = [6, 4, 860, 312], RL = 36, FAR = 9;
    let web = null, run, home = 796, tiny = 1e-4, est, upTo, tops, links, wave, pages, done, moved = 0;
    const moment = (k) => 0.03 + 0.97 * (k / run.K) ** 0.42, count = (u) => Math.min(run.K, Math.floor(run.K * Math.max(0, (u - 0.03) / 0.97) ** (1 / 0.42)));
    const nearest = (x, y) => { let best = 0, least = Infinity; for (let v = 0; v < web.N; v++) { const d = (BOX[0] + web.x[v] - x) ** 2 + (BOX[1] + web.y[v] - y) ** 2; if (d < least) { least = d; best = v; } } return best; };
    function flood() {
      run = spread(web, home, tiny, D);
      const { N, start, target, x, y } = web, on = new Float32Array(N), go = new Float32Array(N), ends = [], from = [], to = [];
      for (let v = 0; v < N; v++) {
        on[v] = run.touched[v] < 0 ? FAR : moment(run.touched[v]);
        go[v] = run.pushed[v] < 0 ? FAR : moment(run.pushed[v]);
        if (go[v] < FAR) for (let e = start[v]; e < start[v + 1]; e++) { ends.push(BOX[0] + x[v], BOX[1] + y[v], BOX[0] + x[target[e]], BOX[1] + y[target[e]]); from.push(go[v]); to.push(go[v] + 0.05); }
      }
      est = new Float64Array(N);
      run.queue.forEach((u, k) => { est[u] += run.gain[k]; });
      tops = [...new Set(run.queue)].filter((u) => RL * Math.sqrt(est[u]) > 2).sort((a, b) => est[b] - est[a]).slice(0, 60);
      est.fill(0);
      upTo = 0;
      board.clock(0);
      wave.set({ ends, kind: new Array(from.length).fill(0), from, to });
      pages.set({ x: web.px, y: web.py, c: web.one, size: web.wide, at: on, was: { c: web.zero, size: web.plain } });
      done.set({ x: web.px, y: web.py, c: web.zero, at: go });
    }
    function drawLarge(i, instant) {
      const clock = (i / (FRAMES - 1)) * 1.08, k = count(clock), [updates, sure, seen] = run.log[k], end = k === run.K, list = [], x0 = 8, len = W - 16, most = Math.max(web.M, run.log[run.K][0]), quick = instant ? {} : { time: 0.1 };
      board.clock(clock, instant ? 0 : 0.1);
      if (k < upTo) { est.fill(0); upTo = 0; }
      for (; upTo < k; upTo++) est[run.queue[upTo]] += run.gain[upTo];
      tops.forEach((v) => { const r = RL * Math.sqrt(est[v]); if (r > 1.4) list.push({ k: `e${v}`, t: "cell", x: BOX[0] + web.x[v], y: BOX[1] + web.y[v], w: 2 * r, h: 2 * r, r, c: "is-ok", g: 0, ...quick }); });
      const px = BOX[0] + web.x[home], py = BOX[1] + web.y[home], r = RL * Math.sqrt(est[home]) + 6, one = x0 + (len * web.M) / most, bar = Math.max(1, (len * updates) / most), cut = x0 + len * sure;
      list.push({ k: "seed-large", t: "dot", x: px, y: py, r, c: "is-c0 is-ring is-grab", g: i ? 0 : 0.3, say: `the seed, page ${home}`, ...quick });
      list.push({ k: "ut", t: "text", x: x0, y: 336, s: `link updates: ${comma(updates)}`, a: "start", c: "is-strong" }, { k: "um", t: "text", x: one - 6, y: 336, s: `one step of power iteration: ${comma(web.M)}`, a: "end" });
      list.push({ k: "ub", t: "area", x: x0, y: 347, w: len, h: 12, r: 4 }, { k: "ud", t: "cell", x: x0 + bar / 2, y: 353, w: bar, h: 12, r: 4, c: "is-c7 is-f", g: 0, ...quick }, { k: "ul", t: "line", x: one, y: 330, x2: one, y2: 363, c: "is-c7 is-bold" });
      list.push({ k: "bp", t: "cell", x: (x0 + cut) / 2, y: BY, w: Math.max(1, cut - x0), h: 18, r: 4, c: "is-ok is-f", o: sure > 0.001 ? 1 : 0, g: 0, ...quick }, { k: "br", t: "cell", x: (cut + x0 + len) / 2 + 1, y: BY, w: Math.max(1, x0 + len - cut - 2), h: 18, r: 4, c: "is-c5 is-f", g: 0, ...quick });
      list.push({ k: "bpt", t: "text", x: x0, y: BY - 23, s: `estimates p: ${sure.toFixed(2)}`, a: "start", c: "is-ok" }, { k: "brt", t: "text", x: x0 + len, y: BY - 23, s: `residuals r: ${(1 - sure).toFixed(2)}`, a: "end", c: "is-c5" });
      board.draw(list, instant);
      show([["pushes", comma(k), "is-cur"], ["pages touched", `${comma(seen)} of ${comma(web.N)}`], ["most link updates for this ε", comma(Math.round(1 / ((1 - D) * tiny)))]]);
      ui.setCaption(sayLarge(i));
    }
    function sayLarge(i) {
      const k = i < FRAMES - 1 ? 0 : run.K, [updates, , seen] = run.log[run.K];
      if (!i) return `This web has ${comma(web.N)} pages in ${web.sites} sites. All of the rank starts at the page with the ring, which is the seed. You can drag it to another page.`;
      if (!k) return "A page turns blue when the first rank arrives and green when it's pushed. The area of a green circle is its estimate.";
      return seen === 1 ? "This page has no links. All of its rank stays there, and we don't touch any other page."
        : `**${plural(k, "push", "pushes")}** have ${seen < web.N / 2 ? "only " : ""}touched **${comma(seen)} of the ${comma(web.N)} pages**, with ${updates < web.M ? "fewer link updates than a single step" : `as many link updates as ${(updates / web.M).toFixed(1)} steps`} of power iteration. The limit for this work depends on ε but not on the size of the web.`;
    }

    function open(q) {
      tab = q;
      if (q === "large" && !web) {
        web = largeWeb(BOX[2], BOX[3]);
        const { N, M, x, y, start, target } = web, ends = [];
        Object.assign(web, { px: x.map((v) => v / BOX[2]), py: y.map((v) => v / BOX[3]), one: new Uint8Array(N).fill(1), zero: new Uint8Array(N), plain: new Float32Array(N).fill(1), wide: new Float32Array(N).fill(1.5) });
        for (let v = 0; v < N; v++) for (let e = start[v]; e < start[v + 1]; e++) ends.push(BOX[0] + x[v], BOX[1] + y[v], BOX[0] + x[target[e]], BOX[1] + y[target[e]]);
        web.ends = ends;
        links = new Lines(board, [["color-mix(in srgb, var(--vz-edge) 24%, transparent)", 0.6]]);
        wave = new Lines(board, [["color-mix(in srgb, var(--vz-c5) 75%, transparent)", 1]], { fade: 0.05 });
        pages = new Points(board, BOX, { palette: ["color-mix(in srgb, var(--vz-c7) 75%, transparent)", "var(--vz-c5)"], size: 2, under: true });
        done = new Points(board, BOX, { palette: ["var(--vz-ok)"], size: 3, under: true });
      }
      if (q === "large") { links.set({ ends: web.ends, kind: web.kind || (web.kind = new Array(web.M).fill(0)) }); flood(); } else if (web) { links.set({ ends: [], kind: [] }); wave.set({ ends: [], kind: [] }); pages.clear(); done.clear(); }
      slider.set(Math.log10(q === "large" ? tiny : eps));
      player.interval = q === "large" ? 100 : 1200;
      player.setFrames(q === "large" ? range(FRAMES, (i) => ({ i, hold: i ? 1 : 22 })) : frames);
      if (!reduced.matches) player.play(); else if (q === "large") player.go(FRAMES - 1, true);
    }

    let wait = 0;
    const player = new Player(fig, { frames: (frames = build()), interval: 1200, say: (f, i) => (tab === "small" ? say(f) : sayLarge(i)), apply: (f, i, instant) => {
      const seek = (x) => board.follow(x < 330 ? 0 : x, instant);     // on a phone, the seed is in the picture
      if (tab === "small") { draw(f, instant && !soft); seek(at[seed][0]); return; }
      drawLarge(i, instant && !soft);
      if ((!i || i === FRAMES - 1) && performance.now() - moved > 400) seek(BOX[0] + web.x[home]);
    } });
    const small = (keep) => { frames = build(); soft = true; if (keep) player.i = frames.length - 1; player.setFrames(frames, keep); soft = false; }, large = () => { flood(); player.go(FRAMES - 1, true); };
    const slider = tools(ui).slider("ε", { min: -5, max: -1, step: 0.1, value: Math.log10(eps), format: (v) => Number((10 ** v).toPrecision(1)).toString() }, (v) => {
      const e = Number((10 ** v).toPrecision(1));
      if (tab === "large") tiny = e; else eps = e;
      if (!wait) wait = requestAnimationFrame(() => { wait = 0; if (tab === "large") { player.pause(); large(); } else small(true); });
    });
    board.pick((key) => { seed = +key.slice(1); small(); if (!reduced.matches) player.play(); });
    // In the large web, the seed can be dragged, and a click moves it to another page.
    board.drag((_, x, y, phase) => { moved = performance.now(); const v = nearest(x, y); if (phase === "start" || v === home) return; home = v; player.pause(); player.touched = true; large(); });
    board.svg.addEventListener("click", (e) => { if (tab !== "large" || performance.now() - moved < 250) return; const [x, y] = board.at(e); if (y > BOX[1] + BOX[3]) return; home = nearest(x, y); flood(); player.touched = true; player.setFrames(player.frames); if (reduced.matches) player.go(FRAMES - 1, true); else player.play(); });
    player.playWhenVisible();
  });
})();
